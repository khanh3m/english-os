'use strict';
/*
 * ADR-0007 (ĐỀ XUẤT, chưa kích hoạt) — bản cài THAM CHIẾU cho thuật toán SRS v2 "ôn sớm không giãn".
 * Chỉ dùng trong test để ghim test vector; mã chạy thật (extension/src/shared/reviewLog.js, eos.srs_replay) vẫn là v1
 * cho tới khi PO duyệt ADR-0007 và migration tiến tương ứng (G1).
 *
 * Quy tắc v2 (khác v1 DUY NHẤT ở lượt "sớm"):
 *   sớm  ⇔ mục đã có lịch (reviewCount > 0, dueAt ≠ null) VÀ effAt(e) < dueAt − 1 ngày (24 giờ tuyệt đối — không phụ thuộc múi giờ).
 *   good sớm : ghi nhận lượt (reviewCount+1, lastGrade, lastReviewId, lastReviewedAt) — intervalDays, ease, streak, dueAt GIỮ NGUYÊN.
 *   hard sớm : như good sớm, nhưng streak = 0 (tín hiệu nhớ chưa chắc; không giãn, không rút).
 *   again sớm: như v1 (interval 1 ngày, lapses+1, ease −0,20, streak 0) — "trả lời sai → điều chỉnh lịch để củng cố".
 *   status_set, lượt đúng hạn / quá hạn, mục mới: y hệt v1.
 */
const path = require('path');
const RL = require(path.join(__dirname, '..', '..', 'extension', 'src', 'shared', 'reviewLog.js'));

const DAY = RL.DAY_MS;
const effAt = (e) => (Number.isFinite(e.effectiveAt) ? e.effectiveAt : e.reviewedAt);

function isEarly(s, e) {
  return e.kind === 'graded' && s.reviewCount > 0 && Number.isFinite(s.dueAt) && effAt(e) < s.dueAt - DAY;
}

function stepV2(s, e) {
  if (!isEarly(s, e) || e.grade === 'again') return RL.step(s, e);
  const n = { ...s };
  if (e.grade === 'hard') n.streak = 0;
  n.reviewCount = s.reviewCount + 1;
  n.lastGrade = e.grade;
  n.lastReviewId = e.reviewId;
  n.lastReviewedAt = effAt(e);
  if (n.statusSet !== 'archived') n.statusSet = null;
  return n;
}

/** Phát lại theo đúng thứ tự toàn phần của v1 (RL.merge), chỉ thay hàm bước. */
function replayV2(entries, knowledgeId) {
  const list = (entries || []).filter((e) => !RL.entryError(e) && (!knowledgeId || e.knowledgeId === knowledgeId) && !e.testData);
  const { entries: ordered } = RL.merge(list);
  let s = RL.initialState();
  let early = 0;
  for (const e of ordered) {
    if (isEarly(s, e)) early++;
    s = stepV2(s, e);
  }
  const d = RL.derive(s);
  return { intervalDays: s.intervalDays, ease: s.ease100 / 100, lapses: s.lapses, streak: s.streak, reviewCount: s.reviewCount, dueAt: s.dueAt, learningStatus: d.learningStatus, masteryLevel: d.masteryLevel, early };
}

function replayV1(entries, knowledgeId) {
  const r = RL.replay(entries, knowledgeId);
  const s = r.srs;
  return s
    ? { intervalDays: s.intervalDays, ease: s.ease, lapses: s.lapses, streak: s.streak, reviewCount: s.reviewCount, dueAt: s.dueAt, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel }
    : { intervalDays: 0, ease: 2.5, lapses: 0, streak: 0, reviewCount: 0, dueAt: null, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel };
}

module.exports = { isEarly, stepV2, replayV2, replayV1 };
