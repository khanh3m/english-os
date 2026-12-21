/*
 * LAC AI Copilot — ReviewService (Phase 6C WP5 — Smart Review Engine). Chạy trong service worker.
 * Đọc knowledge + reviewLog (IndexedDB) → ReviewEngine (hàm thuần) → kế hoạch ôn / thẻ của phiên / tiến độ.
 * Ghi duy nhất qua SessionTracker.recordReview (nhật ký chỉ-thêm, một transaction, idempotent theo reviewId).
 * Không mạng, không AI. Không lưu chế độ/ôn sớm vào nhật ký (schema 1.3.0 giữ nguyên).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const req = (p) => (typeof require === 'function' ? require(p) : null);
  const RE = LAC.ReviewEngine || req('../shared/reviewEngine.js');
  const KM = LAC.KnowledgeModel || req('../shared/knowledgeModel.js');
  const U = LAC.Util || req('../shared/util.js');

  const ID_MAX = 50;

  class ReviewService {
    constructor({ db, tracker, now = () => Date.now(), offsetMinutes = null } = {}) {
      this.db = db;
      this.tracker = tracker;
      this.now = now;
      this.offsetMinutes = offsetMinutes; // null = giờ máy; số = độ lệch cố định (test)
    }

    async _plan(filter) {
      const [knowledge, reviewLog] = await Promise.all([this.db.getAll('knowledge'), this.db.getAll('reviewLog')]);
      const plan = RE.buildPlan({ knowledge, reviewLog, now: this.now(), offsetMinutes: this.offsetMinutes == null ? undefined : this.offsetMinutes, filter });
      return { plan, reviewLog };
    }

    /** Tổng quan cho tab Ôn: số theo nhóm, số thẻ từng chế độ, tiến độ. Không trả nội dung học tập. */
    async overview({ filter } = {}) {
      const { plan, reviewLog } = await this._plan(filter);
      return {
        now: plan.cal.now,
        today: plan.cal.today,
        filter: plan.filter,
        counts: plan.counts,
        excluded: plan.excluded,
        modes: RE.modeAvailability(plan),
        progress: RE.progress(plan, reviewLog),
      };
    }

    /** Bắt đầu phiên: hàng thẻ + nội dung hiển thị (chỉ trường đã lưu). */
    async start({ mode, early = false, filter } = {}) {
      const { plan } = await this._plan(filter);
      const sessionId = U.uuid();
      const q = RE.sessionQueue(plan, mode, { early: !!early, seed: sessionId });
      const byId = new Map(plan.rows.map((r) => [r.k.knowledgeId, r.k]));
      const cards = {};
      for (const it of q.items) cards[it.knowledgeId] = it.kind === 'match' ? matchCard(byId.get(it.knowledgeId)) : RE.cardOf(byId.get(it.knowledgeId), it.kind);
      return {
        session: {
          sessionId,
          mode,
          early: !!early,
          createdAt: plan.cal.now,
          day: plan.cal.today,
          filter: plan.filter,
          items: q.items,
          match: q.match ? { ids: q.match.ids, order: q.match.order } : null,
          dueCount: q.dueCount,
          newCount: q.newCount,
          earlyCount: q.earlyCount,
        },
        cards,
      };
    }

    /**
     * Nội dung thẻ hiện tại cho phiên đang dở (tải lại / mở lại side panel). Mục đã bị xoá, lưu trữ hoặc không còn đủ nội dung → null
     * (giao diện bỏ qua, không ghi gì).
     */
    async cards({ items } = {}) {
      const list = Array.isArray(items) ? items.slice(0, ID_MAX) : [];
      const out = {};
      for (const it of list) {
        if (!it || typeof it.knowledgeId !== 'string') continue;
        const raw = await this.db.get('knowledge', it.knowledgeId);
        if (!raw) {
          out[it.knowledgeId] = null;
          continue;
        }
        const k = KM.upgrade(raw);
        const entries = await this.db.getAllByIndex('reviewLog', 'byKnowledge', k.knowledgeId);
        const st = RE.itemState(k, entries, this.now());
        if (RE.eligibility(k, st.statusSet) !== 'ok') {
          out[it.knowledgeId] = null;
          continue;
        }
        out[it.knowledgeId] = it.kind === 'match' ? matchCard(k) : RE.cardOf(k, it.kind);
      }
      return out;
    }

    /** Ghi một lượt ôn (idempotent theo reviewId). Trả lịch mới để giao diện báo "lần ôn tới". */
    async record({ knowledgeId, grade, reviewId }) {
      const res = await this.tracker.recordReview({ knowledgeId, grade, reviewId });
      return { reviewId: res.reviewId, duplicate: !!res.duplicate, dueAt: res.srs ? res.srs.dueAt : null, intervalDays: res.srs ? res.srs.intervalDays : null, learningStatus: res.learningStatus };
    }
  }

  function matchCard(k) {
    if (!k || !RE.matchable(k)) return null;
    return { knowledgeId: k.knowledgeId, type: k.type, kind: 'match', term: RE.termOf(k), meaning: RE.meaningOf(k), senseKey: typeof k.senseKey === 'string' ? k.senseKey : '' };
  }

  LAC.ReviewService = ReviewService;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReviewService;
})(typeof globalThis !== 'undefined' ? globalThis : self);
