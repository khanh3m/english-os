/*
 * LAC AI Copilot — SessionSummary (Phase 6C WP6 — Session Learning Summary). Hàm THUẦN: không IndexedDB, không mạng, không AI.
 *
 * Bản tổng kết được TÍNH LẠI mỗi lần từ dữ liệu gốc (phiên + kết quả + kho kiến thức + nhật ký ôn) — không lưu bản sao nào,
 * nên không thể lệch với dữ liệu thật: mục bị xoá (kể cả xoá theo từ thiết bị khác) biến mất khỏi tổng kết, mục sửa hiện bản mới.
 *
 * Chỉ thống kê MÔ TẢ những gì đã có:
 *   • thời lượng hợp lệ = hợp các khoảng tab hiển thị của mọi instance trong phiên (không cộng trùng nhiều tab); không có khoảng → null ("—");
 *   • số mục người dùng đã lưu TRONG phiên (knowledge.source.sessionId === phiên), theo nhóm; số "lỗi sai" (errorPattern) tự lưu;
 *   • số mục ôn được (dùng ReviewEngine WP5 — cùng luật loại trừ: bản nháp, bị từ chối, lưu trữ, chờ bổ sung, testData);
 *   • số câu người dùng đánh dấu trên STUDY4 (chỉ số đếm, không nội dung câu hỏi);
 *   • kết quả (đúng / sai / bỏ qua / tổng) CHỈ khi: người dùng tự nhập, hoặc LAC đã đọc trang kết quả VÀ công tắc
 *     "Thu thập tóm tắt kết quả" hiện vẫn bật. Không phần trăm, không quy đổi điểm.
 * KHÔNG suy luận điểm yếu / năng lực từ thời lượng, số câu sai hay metadata phiên (PRD §6). Danh sách cụm cấm: BANNED_PHRASES.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const req = (p) => (typeof require === 'function' ? require(p) : null);
  const C = LAC.Constants || req('./constants.js');
  const KM = LAC.KnowledgeModel || req('./knowledgeModel.js');
  const RE = LAC.ReviewEngine || req('./reviewEngine.js');
  const TA = LAC.TimeAccumulator || req('./timeAccumulator.js');

  const SK = C.SessionKind;
  const ST = C.SessionStatus;
  const LIMITS = Object.freeze({ itemsShown: 20, historyMax: 30, noticeMinMs: 60000, ackedMax: 200 });
  /** Cụm từ KHÔNG BAO GIỜ xuất hiện trong bản tổng kết (kiểm tự động — tiêu chí L3). So không phân biệt hoa thường. */
  const BANNED_PHRASES = Object.freeze(['điểm yếu', 'yếu', 'kém', 'năng lực', 'toeic', 'band', 'dự đoán', 'chưa biết', 'cần cải thiện', 'thất bại', 'lười', '%']);
  const SUMMARY_KINDS = Object.freeze([SK.EXAM, SK.REVIEW, SK.VISIT]);

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const isMs = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const nonNegInt = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

  /** Phiên đã kết thúc (nộp bài / rời trang / mất tín hiệu / đã đóng)? Phiên đang chạy → chưa có tổng kết hoàn chỉnh. */
  function phaseOf(s) {
    if (!s) return 'invalid';
    if (s.status === ST.COMPLETED) return 'completed';
    if (s.status === ST.INTERRUPTED || s.status === ST.ENDED) return 'ended';
    return 'active';
  }

  /** Thời lượng hợp lệ (ms) = hợp các khoảng "tab hiển thị" của mọi instance; null nếu không có khoảng nào (dữ liệu cũ/thiếu). */
  function durationOf(s) {
    const lists = [];
    for (const inst of Object.values((s && s.instances) || {})) {
      const t = inst && inst.time;
      if (!t || !Array.isArray(t.visibleIntervals)) continue;
      const ok = t.visibleIntervals.filter((iv) => Array.isArray(iv) && iv.length === 2 && isMs(iv[0]) && isMs(iv[1]) && iv[1] >= iv[0]);
      if (ok.length) lists.push(ok);
    }
    if (!lists.length) return null;
    const ms = TA.total(TA.union(lists));
    return Number.isFinite(ms) && ms >= 0 ? ms : null;
  }

  /**
   * Kết quả phiên — chỉ khi hợp lệ và được phép dùng. Bản do người dùng tự nhập luôn dùng được; bản LAC đọc từ trang kết quả
   * chỉ dùng khi công tắc thu thập vẫn bật. Mọi số phải là số nguyên ≥ 0 và không mâu thuẫn (đúng+sai+bỏ qua ≤ tổng); sai → không hiện.
   */
  function resultOf(session, result, settings) {
    const allowCollected = !!(settings && settings.features && settings.features.collectResultSummary);
    let sum = null;
    let source = null;
    if (result && result.summaryStatus === 'manual' && result.summary) [sum, source] = [result.summary, 'manual'];
    else if (result && result.summaryStatus === 'collected' && result.summary && allowCollected) [sum, source] = [result.summary, 'collected'];
    else if (result && result.manualSummary) [sum, source] = [result.manualSummary, 'manual'];
    else if (session && session.manualResultSummary) [sum, source] = [session.manualResultSummary, 'manual'];
    if (!sum || typeof sum !== 'object') return null;
    const out = { correct: nonNegInt(sum.correctCount), wrong: nonNegInt(sum.wrongCount), skipped: nonNegInt(sum.skippedCount), total: nonNegInt(sum.totalQuestions), source };
    if (out.correct == null && out.wrong == null && out.skipped == null) return null;
    const parts = (out.correct || 0) + (out.wrong || 0) + (out.skipped || 0);
    if (out.total != null && parts > out.total) return null;
    return out;
  }

  function groupOf(type) {
    const g = C.KnowledgeGroups.find((x) => x.types.includes(type));
    return g ? { id: g.id, label: g.label } : { id: 'other', label: 'Khác' };
  }

  /** Mục kiến thức THUỘC phiên: đúng sessionId nguồn; không phải bản nháp/bị từ chối; testData chỉ thuộc phiên testData. */
  function belongs(k, s) {
    if (!k || !k.source || k.source.sessionId !== s.sessionId) return false;
    const rs = k.reviewState || C.ReviewState.CONFIRMED;
    if (rs !== C.ReviewState.CONFIRMED) return false;
    return !!k.testData === !!s.testData;
  }

  function shortId(id) {
    return String(id || '').slice(0, 8);
  }

  function titleOf(s) {
    if (s.testTitle) return String(s.testTitle).slice(0, 120);
    if (s.testId) return `Đề #${String(s.testId).slice(0, 20)}`;
    return 'Phiên học';
  }

  /**
   * Bản tổng kết đầy đủ của một phiên.
   * @param {{session, result?, knowledge: object[], reviewLog: object[], settings?, now: number, offsetMinutes?: number}} a
   */
  function build({ session, result = null, knowledge = [], reviewLog = [], settings = null, now, offsetMinutes } = {}) {
    const s = session;
    if (!s || !UUID.test(String(s.sessionId)) || !SUMMARY_KINDS.includes(s.kind)) return null;
    const raw = (knowledge || []).filter((k) => k && UUID.test(String(k.knowledgeId)));
    const mine = raw.map((k) => KM.upgrade(k)).filter((k) => belongs(k, s));
    // Ôn được: tái dùng ReviewEngine WP5 (cùng luật loại trừ). Mục testData chỉ có trong phiên testData — ở đó không đề nghị ôn.
    const plan = s.testData ? null : RE.buildPlan({ knowledge: mine, reviewLog, now, offsetMinutes });
    const reviewable = plan
      ? { total: plan.counts.eligible, due: plan.counts.due, fresh: plan.counts.new, early: plan.counts.early, incomplete: plan.excluded.incomplete || 0 }
      : { total: 0, due: 0, fresh: 0, early: 0, incomplete: 0 };
    const byGroupMap = new Map();
    for (const k of mine) {
      const g = groupOf(k.type);
      const cur = byGroupMap.get(g.id) || { id: g.id, label: g.label, count: 0 };
      cur.count++;
      byGroupMap.set(g.id, cur);
    }
    const order = C.KnowledgeGroups.map((g) => g.id);
    const byGroup = [...byGroupMap.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    // Danh sách mục (tối đa 20, mới nhất trước). Cùng thuật ngữ nhiều nghĩa → kèm nghĩa đã lưu để phân biệt (không tự tạo nghĩa).
    const sorted = [...mine].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (a.knowledgeId < b.knowledgeId ? -1 : 1));
    const titleCount = new Map();
    for (const k of mine) titleCount.set(String(k.title || '').toLowerCase(), (titleCount.get(String(k.title || '').toLowerCase()) || 0) + 1);
    const items = sorted.slice(0, LIMITS.itemsShown).map((k) => {
      const multi = (titleCount.get(String(k.title || '').toLowerCase()) || 0) > 1;
      const meaning = multi ? RE.meaningOf(k) : '';
      return {
        knowledgeId: k.knowledgeId,
        type: k.type,
        group: groupOf(k.type).id,
        title: String(k.title || '').slice(0, 160),
        sense: multi ? (meaning ? meaning.slice(0, 80) : k.senseKey ? String(k.senseKey).slice(0, 40) : '') : '',
        incomplete: KM.displayStatus ? KM.displayStatus(k) === 'incomplete' : false,
      };
    });
    const phase = phaseOf(s);
    const marked = s.kind === SK.EXAM ? Object.keys(s.markedQuestions || {}).length : null;
    return {
      sessionId: s.sessionId,
      shortId: shortId(s.sessionId),
      kind: s.kind,
      title: titleOf(s),
      testId: s.testId != null ? String(s.testId).slice(0, 20) : null,
      parts: (s.partsVisited || []).map((p) => String(p).slice(0, 30)).slice(0, 10),
      phase,
      ended: phase !== 'active',
      startedAt: isMs(s.startedAt) ? s.startedAt : null,
      endedAt: phase !== 'active' && isMs(s.endedAt) ? s.endedAt : null,
      lastSeenAt: isMs(s.lastSeenAt) ? s.lastSeenAt : null,
      durationMs: durationOf(s),
      saved: { total: mine.length, byGroup, errors: mine.filter((k) => k.type === 'errorPattern').length, items, more: Math.max(0, mine.length - items.length) },
      reviewable,
      marked,
      result: s.testData ? null : resultOf(s, result, settings),
      testData: !!s.testData,
    };
  }

  /** Thời điểm dùng để xếp lịch sử / thông báo: kết thúc, hoặc lần cuối thấy (phiên đang chạy). */
  const stampOf = (s) => (isMs(s.endedAt) ? s.endedAt : isMs(s.lastSeenAt) ? s.lastSeenAt : s.startedAt || 0);

  /**
   * Có đáng báo "Phiên vừa rồi đã sẵn sàng để xem" không: đã nộp bài, hoặc có mục đã lưu, hoặc học ≥ 1 phút.
   * Mở đề rồi rời ngay (vài giây, không lưu gì) → không báo (tránh thông báo vụn).
   */
  function noticeWorthy(sum) {
    if (!sum || !sum.ended || sum.testData) return false;
    if (sum.phase === 'completed' || sum.saved.total > 0) return true;
    return sum.durationMs != null && sum.durationMs >= LIMITS.noticeMinMs;
  }

  /**
   * Trạng thái thông báo (chrome.storage.local): { v: 1, since: ms, acked: sessionId[] }.
   * since = chỉ báo cho phiên kết thúc SAU mốc này (lần đầu cài/cập nhật WP6 → không báo lịch sử cũ).
   * acked = phiên đã xem/bỏ qua (giới hạn 200) → một phiên không bao giờ báo lại, kể cả khi mở lại rồi kết thúc lần nữa.
   */
  function normalizeNoticeState(st, now) {
    const ok = st && typeof st === 'object' && st.v === 1 && isMs(st.since) && Array.isArray(st.acked);
    if (!ok) return { v: 1, since: now, acked: [] };
    return { v: 1, since: st.since, acked: st.acked.filter((x) => UUID.test(String(x))).slice(-LIMITS.ackedMax) };
  }
  function pendingNotice(summaries, st) {
    const acked = new Set(st.acked);
    const cands = (summaries || []).filter((x) => noticeWorthy(x) && !acked.has(x.sessionId) && (x.endedAt || 0) > st.since);
    cands.sort((a, b) => b.endedAt - a.endedAt || (a.sessionId < b.sessionId ? -1 : 1));
    return cands[0] || null;
  }
  /** Xem hoặc bỏ qua: đánh dấu phiên này + mọi phiên kết thúc trước nó → không có chuỗi thông báo dồn lại. */
  function ack(st, sum) {
    const acked = [...st.acked.filter((x) => x !== sum.sessionId), sum.sessionId].slice(-LIMITS.ackedMax);
    return { v: 1, since: Math.max(st.since, sum.endedAt || 0), acked };
  }

  /** Văn bản hiển thị có chứa cụm cấm không (dùng trong test và tự kiểm khi dựng giao diện). */
  function bannedIn(text) {
    const t = String(text || '').toLowerCase();
    return BANNED_PHRASES.filter((p) => t.includes(p));
  }

  const SessionSummary = { LIMITS, BANNED_PHRASES, SUMMARY_KINDS, phaseOf, durationOf, resultOf, belongs, build, stampOf, noticeWorthy, normalizeNoticeState, pendingNotice, ack, bannedIn };
  LAC.SessionSummary = SessionSummary;
  if (typeof module !== 'undefined' && module.exports) module.exports = SessionSummary;
})(typeof globalThis !== 'undefined' ? globalThis : self);
