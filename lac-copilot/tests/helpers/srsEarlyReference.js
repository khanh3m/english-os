'use strict';
/*
 * ADR-0007 (PO duyệt 2026-12-21; kích hoạt trong extension/src/shared/reviewLog.js + migration 0014) — bản cài THAM CHIẾU độc lập
 * cho hai phiên bản thuật toán SRS, chỉ dùng trong test để ghim test vector:
 *   • v1 (WP1, đã thay thế): bản sao ĐÓNG BĂNG của ReviewLog.step trước ADR-0007 — giữ để chứng minh khác biệt v1/v2 và để có
 *     tham chiếu nếu sau này cần mốc T_cutover (ADR-0007 §5). Không phụ thuộc mã chạy thật.
 *   • v2 (đang chạy): viết lại độc lập từ quy tắc ADR-0007 §4 (không gọi ReviewLog.step) → so với ReviewLog.replay và eos.srs_replay.
 * Thứ tự phát lại (ReviewLog.merge/compare) và hàm dẫn xuất (derive) dùng chung — không thuộc phạm vi thay đổi của ADR-0007.
 */
const path = require('path');
const RL = require(path.join(__dirname, '..', '..', 'extension', 'src', 'shared', 'reviewLog.js'));

const DAY = 86400000;
const MAX_IV = 3650;
const effAt = (e) => (Number.isFinite(e.effectiveAt) ? e.effectiveAt : e.reviewedAt);
const cap = (x) => Math.min(MAX_IV, x);

function isEarly(s, e) {
  return e.kind === 'graded' && s.reviewCount > 0 && Number.isFinite(s.dueAt) && effAt(e) < s.dueAt - DAY;
}

/** v1 ĐÓNG BĂNG (thuật toán WP1 — không phân biệt ôn sớm). */
function stepV1(s, e) {
  const n = { ...s };
  if (e.kind === 'status_set') {
    n.statusSet = e.status;
    return n;
  }
  const iv = s.intervalDays;
  if (e.grade === 'again') {
    n.intervalDays = 1;
    n.lapses = s.lapses + 1;
    n.ease100 = Math.max(130, s.ease100 - 20);
    n.streak = 0;
  } else if (e.grade === 'hard') {
    n.intervalDays = cap(Math.max(1, Math.floor((Math.max(iv, 1) * 120 + 50) / 100)));
    n.streak = 0;
  } else {
    n.intervalDays = cap(iv === 0 ? 1 : iv === 1 ? 3 : Math.floor((iv * s.ease100 + 50) / 100));
    n.streak = s.streak + 1;
  }
  n.reviewCount = s.reviewCount + 1;
  n.lastGrade = e.grade;
  n.lastReviewId = e.reviewId;
  n.lastReviewedAt = effAt(e);
  n.dueAt = effAt(e) + n.intervalDays * DAY;
  if (n.statusSet !== 'archived') n.statusSet = null;
  return n;
}

/** v2 (ADR-0007 §4): good/hard sớm chỉ ghi nhận (hard sớm đặt streak = 0); again và mọi lượt không sớm như v1. */
function stepV2(s, e) {
  if (e.kind === 'status_set' || !isEarly(s, e) || e.grade === 'again') return stepV1(s, e);
  const n = { ...s };
  if (e.grade === 'hard') n.streak = 0;
  n.reviewCount = s.reviewCount + 1;
  n.lastGrade = e.grade;
  n.lastReviewId = e.reviewId;
  n.lastReviewedAt = effAt(e);
  if (n.statusSet !== 'archived') n.statusSet = null;
  return n;
}

function replayWith(stepFn, entries, knowledgeId) {
  const list = (entries || []).filter((e) => !RL.entryError(e) && (!knowledgeId || e.knowledgeId === knowledgeId) && !e.testData);
  const { entries: ordered } = RL.merge(list);
  let s = RL.initialState();
  let early = 0;
  for (const e of ordered) {
    if (isEarly(s, e)) early++;
    s = stepFn(s, e);
  }
  const d = RL.derive(s);
  return { intervalDays: s.intervalDays, ease: s.ease100 / 100, lapses: s.lapses, streak: s.streak, reviewCount: s.reviewCount, dueAt: s.dueAt, learningStatus: d.learningStatus, masteryLevel: d.masteryLevel, early };
}

function replayV2(entries, knowledgeId) {
  return replayWith(stepV2, entries, knowledgeId);
}
function replayV1(entries, knowledgeId) {
  const { early, ...rest } = replayWith(stepV1, entries, knowledgeId);
  return rest;
}

/** Kết quả của MÃ CHẠY THẬT (ReviewLog.replay) ở cùng hình dạng với replayV1/V2 (không có `early`). */
function replayLive(entries, knowledgeId) {
  const r = RL.replay(entries, knowledgeId);
  const s = r.srs;
  return s
    ? { intervalDays: s.intervalDays, ease: s.ease, lapses: s.lapses, streak: s.streak, reviewCount: s.reviewCount, dueAt: s.dueAt, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel }
    : { intervalDays: 0, ease: 2.5, lapses: 0, streak: 0, reviewCount: 0, dueAt: null, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel };
}

module.exports = { isEarly, stepV1, stepV2, replayV1, replayV2, replayLive };
