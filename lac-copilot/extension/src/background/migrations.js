/*
 * LAC AI Copilot — Migrations (v0.2.0, schema 1.2.0)
 * Chuyển đổi DỮ LIỆU (v0.3.0 nâng DB_VERSION lên 2 chỉ để thêm store sổ sách đồng bộ; bản ghi học tập không đổi) theo từng bước có id + phiên bản.
 *
 * Nguyên tắc (Phase 3 §10):
 *  - KHÔNG xoá, KHÔNG reset dữ liệu. Mỗi bước chỉ BỔ SUNG trường mới cho bản ghi chưa có.
 *  - Chạy theo lô; mỗi lô ghi bản ghi đã chuyển + con trỏ tiến độ trong CÙNG MỘT transaction → bị gián đoạn
 *    (service worker bị dừng, trình duyệt đóng) thì lô dở dang không được ghi, lần khởi động sau chạy tiếp từ con trỏ.
 *  - Biến đổi là idempotent: chạy lại trên bản ghi đã chuyển không thay đổi gì.
 *  - Lỗi → ghi vào meta (lastError) và để nguyên dữ liệu; lần khởi động sau thử lại. Extension vẫn hoạt động vì
 *    mọi trường mới đều là tuỳ chọn (code đọc dữ liệu cũ không có trường đó).
 *  - Trong service worker, run() được gọi bên trong mutex `exclusive` → không chạy song song với ghi event.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || (typeof require === 'function' ? require('../shared/constants.js') : null);
  const U = LAC.Util || (typeof require === 'function' ? require('../shared/util.js') : null);
  const Compat = LAC.Compatibility || (typeof require === 'function' ? require('../shared/compatibility.js') : null);
  const KM = LAC.KnowledgeModel || (typeof require === 'function' ? require('../shared/knowledgeModel.js') : null);

  const META_KEY = 'migrations';

  /** Danh sách bước chuyển đổi, theo thứ tự. KHÔNG sửa/xoá bước đã phát hành — chỉ thêm bước mới. */
  const STEPS = [
    {
      id: '0001-session-compat-backfill',
      toSchema: '1.2.0',
      store: 'sessions',
      keyPath: 'sessionId',
      description: 'Bổ sung trường compat (loại đề, layout, mức hỗ trợ) cho phiên học ghi bởi v0.1.x. Không đổi trường cũ.',
      transform(s) {
        if (!s || s.compat) return null;
        const c = Compat.classifyStoredSession(s);
        if (!c) return null;
        return { ...s, compat: c };
      },
    },
    {
      // v0.4.0 (Phase 6B WP1). Chạy sau khi IndexedDB đã lên v3 (store/index mới do Db.open tạo).
      id: '0002-knowledge-v13-backfill',
      toSchema: '1.3.0',
      store: 'knowledge',
      keyPath: 'knowledgeId',
      description:
        'Bổ sung trường Knowledge 1.3 (senseKey "", context null, provenance null, reviewState confirmed, learningStatus theo mastery, ' +
        'srs null, normalizedKey) cho bản ghi 1.0–1.2. Không xoá/đổi trường cũ; origin, type (kể cả paraphrase), fields giữ nguyên.',
      transform(k) {
        if (!k || KM.isUpgraded(k)) return null;
        return KM.upgrade(k);
      },
    },
  ];

  class Migrations {
    constructor({ db, now, steps, onBatch } = {}) {
      this.db = db;
      this.now = now || (() => Date.now());
      this.steps = steps || STEPS;
      this.onBatch = onBatch || null; // chỉ dùng trong kiểm thử (mô phỏng gián đoạn)
    }

    async state() {
      const rec = await this.db.get('meta', META_KEY);
      return rec || { key: META_KEY, applied: {}, running: null, lastError: null, history: [] };
    }

    async pending() {
      const st = await this.state();
      return this.steps.filter((s) => !st.applied[s.id]).map((s) => s.id);
    }

    /**
     * Chạy các bước còn thiếu.
     * @param {{batchSize?:number, maxBatches?:number}} opts maxBatches: dừng sau N lô (mô phỏng bị ngắt giữa chừng).
     * @returns {Promise<{done:boolean, ran:string[], migrated:number, scanned:number, error?:string}>}
     */
    async run(opts = {}) {
      const batchSize = Math.max(1, opts.batchSize || 200);
      let budget = Number.isFinite(opts.maxBatches) ? opts.maxBatches : Infinity;
      const out = { done: false, ran: [], migrated: 0, scanned: 0 };
      let st;
      try {
        st = await this.state();
      } catch (e) {
        // Không mở/đọc được IndexedDB: không làm gì cả (không reset, không xoá), lần khởi động sau thử lại.
        out.error = String((e && e.message) || e).slice(0, 200);
        return out;
      }
      for (const step of this.steps) {
        if (st.applied[step.id]) continue;
        out.ran.push(step.id);
        try {
          const running = st.running && st.running.id === step.id ? st.running : { id: step.id, cursor: null, migrated: 0, scanned: 0, startedAt: this.now() };
          const all = (await this.db.getAll(step.store)).sort((a, b) => (String(a[step.keyPath]) < String(b[step.keyPath]) ? -1 : 1));
          let i = running.cursor == null ? 0 : all.findIndex((r) => String(r[step.keyPath]) > running.cursor);
          if (i < 0) i = all.length;
          while (i < all.length) {
            if (budget <= 0) return out; // bị "ngắt": con trỏ đã lưu ở lô trước
            const batch = all.slice(i, i + batchSize);
            const ops = [];
            let migrated = 0;
            for (const rec of batch) {
              const next = step.transform(rec);
              if (next) {
                ops.push({ store: step.store, type: 'put', value: next });
                migrated++;
              }
            }
            const cursor = String(batch[batch.length - 1][step.keyPath]);
            const nextRunning = { ...running, cursor, migrated: running.migrated + migrated, scanned: running.scanned + batch.length };
            const nextState = { ...st, running: nextRunning, lastError: null };
            ops.push({ store: 'meta', type: 'put', value: nextState });
            if (this.onBatch) await this.onBatch({ step: step.id, index: i, ops });
            await this.db.write(ops); // bản ghi + con trỏ: all-or-nothing
            st = nextState;
            Object.assign(running, nextRunning);
            out.migrated += migrated;
            out.scanned += batch.length;
            i += batch.length;
            budget--;
          }
          const finished = {
            ...st,
            applied: { ...st.applied, [step.id]: { toSchema: step.toSchema, doneAt: this.now(), migrated: running.migrated, scanned: running.scanned } },
            running: null,
            lastError: null,
            history: [...(st.history || []), { id: step.id, doneAt: this.now(), migrated: running.migrated, scanned: running.scanned }].slice(-20),
          };
          await this.db.write([{ store: 'meta', type: 'put', value: finished }]);
          st = finished;
        } catch (e) {
          // v0.3.1 (QA-02): làm sạch trước khi lưu vào meta (thông điệp lỗi có thể chứa email/token/URL).
          const raw = String((e && e.message) || e);
          const msg = U.scrubSensitive(raw, 200);
          out.error = msg;
          try {
            const cur = await this.state();
            await this.db.write([{ store: 'meta', type: 'put', value: { ...cur, lastError: { id: step.id, at: this.now(), message: msg } } }]);
          } catch (_) {
            /* không ghi được lỗi: bỏ qua, lần sau thử lại */
          }
          return out;
        }
      }
      out.done = true;
      return out;
    }

    /** Thông tin cho Diagnostics (không chứa dữ liệu người dùng). */
    async summary() {
      const st = await this.state();
      return {
        targetSchema: C.SCHEMA_VERSION,
        applied: Object.keys(st.applied || {}),
        pending: this.steps.filter((s) => !(st.applied || {})[s.id]).map((s) => s.id),
        running: st.running ? { id: st.running.id, scanned: st.running.scanned, migrated: st.running.migrated } : null,
        lastError: st.lastError || null,
      };
    }
  }

  Migrations.STEPS = STEPS;
  Migrations.META_KEY = META_KEY;
  LAC.Migrations = Migrations;
  if (typeof module !== 'undefined' && module.exports) module.exports = Migrations;
})(typeof globalThis !== 'undefined' ? globalThis : self);
