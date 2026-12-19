/*
 * LAC AI Copilot — EventQueue
 * Hàng đợi sự kiện append-only, lưu bền trong IndexedDB (store "events", keyPath eventId).
 *  - Chống trùng: eventId (UUID do nơi phát sinh tạo) là khoá chính → nhận lại cùng event là no-op.
 *  - Thứ tự: sequence (tăng dần trong từng phiên) + globalSeq (tăng dần toàn cục, unique index).
 *  - Đồng bộ: syncStatus pending → inflight → synced | failed (retry có backoff) | dead.
 *  - Khôi phục: event "inflight" quá hạn (service worker bị dừng giữa lúc đồng bộ) được trả về pending.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const SS = C.SyncStatus;

  const REQUIRED = ['eventId', 'sessionId', 'sequence', 'schemaVersion', 'selectorVersion', 'eventType', 'timestamp', 'payload', 'syncStatus'];

  class EventQueue {
    constructor({ db, now } = {}) {
      this.db = db;
      this.now = now || (() => Date.now());
    }

    /** Tạo bản ghi event chuẩn hoá (chưa ghi). */
    build(raw, { sessionId, sequence, globalSeq, testData = false, source = 'content', selectorVersion }) {
      // WP1.2 (IDA-02-005): ts ngoài [2000-01-01, 2100-01-01) (vd. 1e20) làm toISOString() ném RangeError và mất cả sự kiện;
      // ts âm/quá xa cũng là đồng hồ hỏng → dùng giờ hiện tại của service worker.
      const TS_MIN = 946684800000, TS_MAX = 4102444800000;
      const ts = Number.isFinite(raw.ts) && raw.ts >= TS_MIN && raw.ts < TS_MAX ? raw.ts : this.now();
      const rec = {
        eventId: raw.eventId,
        sessionId,
        sequence,
        globalSeq,
        schemaVersion: C.SCHEMA_VERSION,
        selectorVersion: raw.selectorVersion || selectorVersion || null,
        eventType: raw.eventType,
        timestamp: new Date(ts).toISOString(),
        ts,
        testId: raw.testId != null ? String(raw.testId) : null,
        resultId: raw.resultId != null ? String(raw.resultId) : null,
        pageType: raw.pageType || null,
        instanceId: raw.instanceId || null,
        localSeq: Number.isFinite(raw.localSeq) ? raw.localSeq : null,
        source,
        payload: raw.payload && typeof raw.payload === 'object' ? raw.payload : {},
        testData: !!testData,
        syncStatus: SS.PENDING,
        syncAttempts: 0,
        nextAttemptAt: null,
        lastSyncError: null,
        syncedAt: null,
        idempotencyKey: raw.eventId,
        createdAt: this.now(),
      };
      EventQueue.validate(rec);
      return rec;
    }

    static validate(rec) {
      for (const f of REQUIRED) {
        if (rec[f] === undefined || rec[f] === null) throw new Error(`EventQueue: thiếu trường bắt buộc "${f}"`);
      }
      if (!U.isUuid(rec.eventId)) throw new Error('EventQueue: eventId phải là UUID');
      if (!U.isUuid(rec.sessionId)) throw new Error('EventQueue: sessionId phải là UUID');
      if (!(rec.sequence >= 1)) throw new Error('EventQueue: sequence phải ≥ 1');
      if (!Object.prototype.hasOwnProperty.call(rec, 'testId')) throw new Error('EventQueue: thiếu testId');
      if (!Object.prototype.hasOwnProperty.call(rec, 'resultId')) throw new Error('EventQueue: thiếu resultId');
      return true;
    }

    async has(eventId) {
      return !!(await this.db.get('events', eventId));
    }

    async get(eventId) {
      return this.db.get('events', eventId);
    }

    async all() {
      const list = await this.db.getAll('events');
      return list.sort((a, b) => a.globalSeq - b.globalSeq);
    }

    async bySession(sessionId) {
      const list = await this.db.getAllByIndex('events', 'bySession', sessionId);
      return list.sort((a, b) => a.sequence - b.sequence);
    }

    /** Event sẵn sàng đồng bộ: pending, hoặc failed đã tới hạn retry. `filter` (v0.3.0) lọc TRƯỚC khi cắt theo limit. */
    async due(limit = 50, filter = null) {
      const now = this.now();
      const pending = await this.db.getAllByIndex('events', 'bySyncStatus', SS.PENDING);
      const failed = (await this.db.getAllByIndex('events', 'bySyncStatus', SS.FAILED)).filter(
        (e) => e.nextAttemptAt == null || e.nextAttemptAt <= now
      );
      return pending
        .concat(failed)
        .filter((e) => !filter || filter(e))
        .sort((a, b) => a.globalSeq - b.globalSeq)
        .slice(0, limit);
    }

    async _update(eventIds, mutate) {
      const ops = [];
      for (const id of eventIds) {
        const e = await this.db.get('events', id);
        if (!e) continue;
        mutate(e);
        ops.push({ store: 'events', type: 'put', value: e });
      }
      await this.db.write(ops);
      return ops.length;
    }

    markInflight(eventIds, attemptId) {
      const now = this.now();
      return this._update(eventIds, (e) => {
        e.syncStatus = SS.INFLIGHT;
        e.inflightAt = now;
        e.attemptId = attemptId;
      });
    }

    markSynced(eventIds) {
      const now = this.now();
      return this._update(eventIds, (e) => {
        e.syncStatus = SS.SYNCED;
        e.syncedAt = now;
        e.lastSyncError = null;
      });
    }

    /** @param {Array<{eventId, retryable, reason}>} rejected */
    async markFailed(rejected, { backoff, maxAttempts }) {
      const now = this.now();
      const byId = new Map(rejected.map((r) => [r.eventId, r]));
      return this._update([...byId.keys()], (e) => {
        const r = byId.get(e.eventId);
        e.syncAttempts = (e.syncAttempts || 0) + 1;
        e.lastSyncError = String(r.reason || 'unknown').slice(0, 200);
        if (r.retryable === false || e.syncAttempts >= maxAttempts) {
          e.syncStatus = SS.DEAD;
          e.nextAttemptAt = null;
        } else {
          e.syncStatus = SS.FAILED;
          e.nextAttemptAt = now + backoff(e.syncAttempts);
        }
      });
    }

    /**
     * v0.3.0: trả event về "pending" KHÔNG tính một lần thử (chờ đăng nhập lại / chờ đồng ý / lô bị bỏ để gửi lại với batchId mới).
     * Không đụng event đã synced/dead.
     */
    markPending(eventIds) {
      return this._update(eventIds, (e) => {
        if (e.syncStatus === SS.SYNCED || e.syncStatus === SS.DEAD) return;
        e.syncStatus = SS.PENDING;
        e.inflightAt = null;
        e.attemptId = null;
      });
    }

    /** Service worker bị dừng khi đang đồng bộ → trả event inflight quá hạn về pending. */
    async recoverInflight(olderThanMs = 120000) {
      const now = this.now();
      const stuck = (await this.db.getAllByIndex('events', 'bySyncStatus', SS.INFLIGHT)).filter(
        (e) => !e.inflightAt || now - e.inflightAt >= olderThanMs
      );
      return this._update(
        stuck.map((e) => e.eventId),
        (e) => {
          e.syncStatus = SS.PENDING;
          e.inflightAt = null;
          e.attemptId = null;
        }
      );
    }

    /** Dọn event đã đồng bộ cũ hơn N ngày (event chưa đồng bộ KHÔNG bao giờ bị xoá tự động). */
    async prune({ syncedOlderThanDays = 30 } = {}) {
      const cutoff = this.now() - syncedOlderThanDays * 86400000;
      const synced = await this.db.getAllByIndex('events', 'bySyncStatus', SS.SYNCED);
      const old = synced.filter((e) => e.syncedAt && e.syncedAt < cutoff);
      await this.db.write(old.map((e) => ({ store: 'events', type: 'delete', key: e.eventId })));
      return old.length;
    }

    async stats() {
      const out = { total: await this.db.count('events') };
      for (const s of Object.values(SS)) out[s] = await this.db.count('events', 'bySyncStatus', s);
      return out;
    }
  }

  EventQueue.REQUIRED = REQUIRED;
  LAC.EventQueue = EventQueue;
  if (typeof module !== 'undefined' && module.exports) module.exports = EventQueue;
})(typeof globalThis !== 'undefined' ? globalThis : self);
