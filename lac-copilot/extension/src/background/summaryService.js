/*
 * LAC AI Copilot — SummaryService (Phase 6C WP6 — Session Learning Summary). Chạy trong service worker.
 * Đọc sessions / results / knowledge / reviewLog (IndexedDB) → SessionSummary (hàm thuần). KHÔNG lưu bản tổng kết nào:
 * mỗi lần mở đều tính lại từ dữ liệu gốc. Chỉ lưu một trạng thái thông báo nhỏ ở chrome.storage.local (STATE_KEY):
 * { v, since, acked[] } — không chứa nội dung học tập, bị xoá cùng "Xoá dữ liệu cục bộ". Không mạng, không AI, không đồng bộ.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const req = (p) => (typeof require === 'function' ? require(p) : null);
  const SS = LAC.SessionSummary || req('../shared/sessionSummary.js');

  const STATE_KEY = 'lac.sessionSummaryNotice';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  class SummaryService {
    constructor({ db, storage, now = () => Date.now(), offsetMinutes = null } = {}) {
      this.db = db;
      this.storage = storage;
      this.now = now;
      this.offsetMinutes = offsetMinutes;
      this._tail = Promise.resolve(); // tuần tự hoá đọc-sửa-ghi trạng thái thông báo
    }

    _serial(fn) {
      const run = this._tail.then(fn, fn);
      this._tail = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    }

    async _loadState() {
      const got = await this.storage.local.get(STATE_KEY);
      const raw = got && got[STATE_KEY];
      const st = SS.normalizeNoticeState(raw, this.now());
      // Lần đầu (cài mới / cập nhật lên WP6 / sau khi xoá dữ liệu): ghi mốc "since" ngay → không báo lịch sử cũ.
      if (!raw || raw.since !== st.since || !Array.isArray(raw.acked) || raw.acked.length !== st.acked.length) await this.storage.local.set({ [STATE_KEY]: st });
      return st;
    }

    /** Dữ liệu gốc của các phiên gần nhất (≤ 30), đã nhóm sẵn mục kiến thức + nhật ký theo phiên để không quét lặp. */
    async _sources(onlyId) {
      const all = await this.db.getAll('sessions');
      let sessions = all.filter((s) => s && SS.SUMMARY_KINDS.includes(s.kind));
      if (onlyId) sessions = sessions.filter((s) => s.sessionId === onlyId);
      sessions.sort((a, b) => SS.stampOf(b) - SS.stampOf(a) || (a.sessionId < b.sessionId ? -1 : 1));
      sessions = sessions.slice(0, SS.LIMITS.historyMax);
      const ids = new Set(sessions.map((s) => s.sessionId));
      const [knowledge, reviewLog, settings] = await Promise.all([this.db.getAll('knowledge'), this.db.getAll('reviewLog'), this.storage.getSettings()]);
      const kBySession = new Map();
      const kIds = new Set();
      for (const k of knowledge) {
        const sid = k && k.source && k.source.sessionId;
        if (!sid || !ids.has(sid)) continue;
        if (!kBySession.has(sid)) kBySession.set(sid, []);
        kBySession.get(sid).push(k);
        kIds.add(k.knowledgeId);
      }
      const logByK = new Map();
      for (const e of reviewLog) {
        if (!e || !kIds.has(e.knowledgeId)) continue;
        if (!logByK.has(e.knowledgeId)) logByK.set(e.knowledgeId, []);
        logByK.get(e.knowledgeId).push(e);
      }
      return { sessions, kBySession, logByK, settings };
    }

    async _build(s, src) {
      const ks = src.kBySession.get(s.sessionId) || [];
      const log = ks.flatMap((k) => src.logByK.get(k.knowledgeId) || []);
      const result = s.resultId ? await this.db.get('results', String(s.resultId)) : null;
      return SS.build({
        session: s,
        result,
        knowledge: ks,
        reviewLog: log,
        settings: src.settings,
        now: this.now(),
        offsetMinutes: this.offsetMinutes == null ? undefined : this.offsetMinutes,
      });
    }

    static lite(x) {
      return {
        sessionId: x.sessionId,
        shortId: x.shortId,
        kind: x.kind,
        title: x.title,
        phase: x.phase,
        ended: x.ended,
        startedAt: x.startedAt,
        endedAt: x.endedAt,
        lastSeenAt: x.lastSeenAt,
        durationMs: x.durationMs,
        savedTotal: x.saved.total,
        reviewableTotal: x.reviewable.total,
        testData: x.testData,
      };
    }

    /**
     * Lịch sử tổng kết + thông báo đang chờ. notify = công tắc "Báo khi có tổng kết phiên" bật VÀ đã đồng ý theo dõi VÀ có phiên mới.
     * @returns {{ items: object[], pending: object|null, notify: boolean }}
     */
    async list() {
      return this._serial(async () => {
        const st = await this._loadState();
        const src = await this._sources(null);
        const sums = [];
        for (const s of src.sessions) {
          const x = await this._build(s, src);
          if (x) sums.push(x);
        }
        const p = SS.pendingNotice(sums, st);
        const set = src.settings || {};
        const allow = set.sessionSummaryNotice !== false && !!set.consentGiven;
        return { items: sums.map(SummaryService.lite), pending: p ? SummaryService.lite(p) : null, notify: !!(p && allow) };
      });
    }

    /** Bản tổng kết đầy đủ của một phiên; null nếu không có (đã xoá dữ liệu, sai định danh, phiên cá nhân). */
    async get(sessionId) {
      if (!UUID.test(String(sessionId))) return null;
      const src = await this._sources(sessionId);
      const s = src.sessions[0];
      return s ? this._build(s, src) : null;
    }

    /** Đã xem / bỏ qua: phiên này (và mọi phiên kết thúc trước nó) không còn báo. Idempotent. */
    async ack(sessionId) {
      if (!UUID.test(String(sessionId))) return { ok: false, error: 'invalid_session_id' };
      return this._serial(async () => {
        const st = await this._loadState();
        const s = await this.db.get('sessions', sessionId);
        if (!s) return { ok: false, error: 'unknown_session' };
        const next = SS.ack(st, { sessionId, endedAt: SS.phaseOf(s) === 'active' ? 0 : s.endedAt || 0 });
        await this.storage.local.set({ [STATE_KEY]: next });
        return { ok: true };
      });
    }
  }

  SummaryService.STATE_KEY = STATE_KEY;
  LAC.SummaryService = SummaryService;
  if (typeof module !== 'undefined' && module.exports) module.exports = SummaryService;
})(typeof globalThis !== 'undefined' ? globalThis : self);
