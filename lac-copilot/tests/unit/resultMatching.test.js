'use strict';
/*
 * v0.1.1 — Regression tests cho lỗi P1 "ghép nhầm kết quả" (Independent Acceptance Review).
 * Nguyên tắc: chỉ xác nhận EXAM_SUBMITTED/COMPLETED khi có ý định nộp còn hiệu lực + tín hiệu điều hướng.
 * Trường hợp mơ hồ → RESULT_OBSERVED + ứng viên, KHÔNG đổi trạng thái phiên.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, page, EXAM_DET } = require('../helpers/env.js');

const MIN = 60000;

function setup() {
  const b = backend();
  return { ...b, ET: b.LAC.Constants.EventType, PT: b.LAC.Constants.PageType };
}
const exam = (b, { detection, ...opts } = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET, ...(detection || {}) } });
const resultPage = (b, resultId, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.RESULT, resultId, detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' }, ...opts });
const examSessions = async (b) => (await b.db.getAll('sessions')).filter((s) => s.kind === 'EXAM');
const events = (b, type) => b.queue.all().then((all) => all.filter((e) => e.eventType === type));

test('P1 tái hiện: phiên ACTIVE + intent CANCELED + resultId cũ chưa biết, cùng tab/testId, navigate → KHÔNG COMPLETED', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(MIN);
  await b.tracker.ingest([p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_CANCELED, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(MIN);
  const res = await b.tracker.ingest([resultPage(b, '41000001').enter('navigate')], { tabId: 1 });
  assert.ok(!res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'), 'không được xác nhận nộp bài');
  assert.ok(res.derived.some((d) => d.eventType === 'RESULT_OBSERVED'));
  const [es] = await examSessions(b);
  assert.equal(es.status, 'ACTIVE');
  assert.equal(es.resultId, null);
  assert.equal(es.submit.intents[0].outcome, 'canceled', 'intent bị hủy giữ nguyên, không bị đổi thành confirmed');
  const [obs] = await events(b, 'RESULT_OBSERVED');
  assert.equal(obs.payload.reason, 'submit_intent_canceled');
  assert.equal(obs.payload.needsUserConfirmation, true);
  const r = await b.db.get('results', '41000001');
  assert.equal(r.origin, 'observed');
  assert.equal(r.sessionId, null);
  assert.deepEqual(r.candidateSessionIds, [es.sessionId]);
});

test('matchResult trực tiếp: canceled + same_tab → decision candidate, confidence low (không phải medium)', async () => {
  const b = setup();
  const s = { kind: 'EXAM', status: 'ACTIVE', testId: '900001', lastSeenAt: b.now(), lastTabId: 1, mode: 'PRACTICE', startedAt: b.now() - 10 * MIN, submit: { intents: [{ intentId: 'i', at: b.now() - MIN, outcome: 'canceled' }] } };
  const m = b.tracker.matchResult({ testId: '900001', resultId: '1', ts: b.now(), navType: 'navigate' }, [s], 1);
  assert.equal(m.decision, 'candidate');
  assert.equal(m.confidence, 'low');
  assert.equal(m.reason, 'submit_intent_canceled');
});

test('chỉ cùng tab + cùng testId, không có ý định nộp → ứng viên no_submit_intent, phiên giữ nguyên', async () => {
  const b = setup();
  const p = exam(b, { detection: { timeLimitMin: null } });
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(3 * MIN);
  await b.tracker.ingest([resultPage(b, '41000002').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es] = await examSessions(b);
  assert.equal(es.status, 'ACTIVE');
  assert.equal(es.resultCandidates[0].reason, 'no_submit_intent');
  assert.equal((await events(b, 'EXAM_SUBMITTED')).length, 0);
});

test('nghi tự nộp khi hết giờ (chưa xác minh): ghi lý do possible_timeout_autosubmit, KHÔNG tự xác nhận', async () => {
  const b = setup();
  const p = exam(b, { detection: { timeLimitMin: 10 } });
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(10 * MIN + 2000);
  await b.tracker.ingest([p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' })], { tabId: 1 });
  b.now.add(1500);
  await b.tracker.ingest([resultPage(b, '41000003').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es] = await examSessions(b);
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(es.resultCandidates[0].reason, 'possible_timeout_autosubmit');
  const [obs] = await events(b, 'RESULT_OBSERVED');
  assert.equal(obs.payload.candidateSessionId, es.sessionId);
});

test('intent UNRESOLVED (reload khi đang chờ nộp) → không là bằng chứng hoàn thành', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(5000);
  const p2 = exam(b);
  await b.tracker.ingest([p2.enter('reload')], { tabId: 1 }); // reload → intent unresolved
  b.now.add(5000);
  await b.tracker.ingest([resultPage(b, '41000004').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es] = await examSessions(b);
  assert.equal(es.submit.intents[0].outcome, 'unresolved');
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(es.resultCandidates[0].reason, 'submit_intent_unresolved');
});

test('intent NAVIGATED nhưng đã quá 10 phút → ứng viên submit_intent_expired', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(11 * MIN);
  await b.tracker.ingest([p.mk(b.ET.HEARTBEAT, {})], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '41000005').enter('navigate')], { tabId: 1 });
  const [es] = await examSessions(b);
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(es.resultCandidates[0].reason, 'submit_intent_expired');
});

test('dialog_open + cùng tab + referrer trang đề (race: SUBMIT_NAVIGATION chưa tới) → COMPLETED', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(3000);
  const res = await b.tracker.ingest([resultPage(b, '41000006').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  assert.ok(res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  const [es] = await examSessions(b);
  assert.equal(es.status, 'COMPLETED');
  const [sub] = await events(b, 'EXAM_SUBMITTED');
  assert.deepEqual(sub.payload.matchedBy, ['submit_intent:dialog_open', 'same_tab', 'referrer_exam_page']);
});

test('dialog_open + chỉ cùng tab (không referrer) → chưa đủ; SUBMIT_NAVIGATION đến muộn → đối soát xác nhận', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(3000);
  const nav = p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' });
  const left = p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' });
  b.now.add(500);
  await b.tracker.ingest([resultPage(b, '41000007').enter('navigate', { referrerFromExam: false })], { tabId: 1 });
  let [es] = await examSessions(b);
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(es.resultCandidates[0].reason, 'weak_navigation_evidence');
  // outbox của trang đề được gửi sau (SW đánh thức / drainOutboxes)
  const res = await b.tracker.ingest([nav, left], { tabId: 1, source: 'outbox' });
  assert.ok(res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  [es] = await examSessions(b);
  assert.equal(es.status, 'COMPLETED');
  assert.equal(es.resultId, '41000007');
  assert.equal(es.resultCandidates.length, 0);
  const [sub] = await events(b, 'EXAM_SUBMITTED');
  assert.equal(sub.payload.linkSource, 'late_reconcile');
  assert.equal(sub.payload.confidence, 'medium');
  const r = await b.db.get('results', '41000007');
  assert.equal(r.origin, 'submitted');
  assert.equal(r.sessionId, es.sessionId);
  const rs = (await b.db.getAll('sessions')).find((s) => s.kind === 'REVIEW');
  assert.equal(rs.linkedExamSessionId, es.sessionId);
});

// WP1.2 (IDA-03-002): đổi ĐẶC TẢ có chủ đích — trước đây kết quả "cũ hơn mốc" bị bỏ qua im lặng (0 ứng viên, phiên kẹt
// SUBMIT_PENDING). Nay vẫn KHÔNG tự xác nhận, nhưng bằng chứng nộp mạnh tạo đúng 1 ứng viên để người dùng xác nhận.
test('rào chắn: resultId nhỏ hơn resultId lớn nhất đã biết → không tự ghép dù có intent navigated; chỉ thành ứng viên', async () => {
  const b = setup();
  // đã biết một kết quả mới hơn
  await b.tracker.ingest([resultPage(b, '42000000').enter('navigate')], { tabId: 7 });
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(2000);
  await b.tracker.ingest([resultPage(b, '41999999').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es] = await examSessions(b);
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(es.resultId || null, null);
  assert.equal((es.resultCandidates || []).length, 1);
  assert.equal(es.resultCandidates[0].resultId, '41999999');
  assert.equal(es.resultCandidates[0].reason, 'result_id_older_than_known');
  const obs = (await events(b, 'RESULT_OBSERVED')).find((e) => e.resultId === '41999999');
  assert.equal(obs.payload.reason, 'result_id_older_than_known');
  // kết quả MỚI hơn sau đó vẫn được ghép đúng
  b.now.add(2000);
  await b.tracker.ingest([resultPage(b, '42000001').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  assert.equal((await examSessions(b))[0].resultId, '42000001');
});

test('người dùng xác nhận liên kết → COMPLETED (user_linked); không cho xác nhận lần 2 / sai đề / phiên đã xong', async () => {
  const b = setup();
  const p = exam(b, { detection: { timeLimitMin: 10 } });
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(10 * MIN);
  const r = resultPage(b, '41000010');
  await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es0] = await examSessions(b);
  const view = await b.LAC.Views.getTabView({
    db: b.db,
    queue: b.queue,
    tabId: 1,
    storage: { getTabState: async () => ({ sessionId: (await b.db.getAll('sessions')).find((s) => s.kind === 'REVIEW').sessionId }), getSettings: async () => ({}) },
  });
  assert.equal(view.mode, 'review');
  assert.equal(view.pendingLink.resultId, '41000010');
  assert.equal(view.pendingLink.candidates[0].sessionId, es0.sessionId);
  assert.equal(view.pendingLink.candidates[0].suggested, true);

  await assert.rejects(b.tracker.confirmResultLink({ resultId: '41000010', sessionId: 'nope' }), /not_exam_session/);
  const out = await b.tracker.confirmResultLink({ resultId: '41000010', sessionId: es0.sessionId });
  assert.equal(out.resultId, '41000010');
  const [es] = await examSessions(b);
  assert.equal(es.status, 'COMPLETED');
  assert.equal(es.endReason, 'user_confirmed_submission');
  const res = await b.db.get('results', '41000010');
  assert.equal(res.origin, 'user_linked');
  assert.equal(res.sessionId, es.sessionId);
  const sub = (await events(b, 'EXAM_SUBMITTED'))[0];
  assert.equal(sub.source, 'sidepanel');
  assert.equal(sub.payload.confidence, 'user_confirmed');
  assert.equal((await b.db.getAll('sessions')).find((s) => s.kind === 'REVIEW').linkedExamSessionId, es.sessionId);
  await assert.rejects(b.tracker.confirmResultLink({ resultId: '41000010', sessionId: es.sessionId }), /session_already_completed/);
  // phiên khác của đề khác không được gắn
  const q = exam(b, { testId: '900002' });
  await b.tracker.ingest([q.enter()], { tabId: 2 });
  const other = (await examSessions(b)).find((s) => s.testId === '900002');
  await b.tracker.ingest([resultPage(b, '41000011').enter('navigate')], { tabId: 5 });
  await assert.rejects(b.tracker.confirmResultLink({ resultId: '41000011', sessionId: other.sessionId }), /test_mismatch/);
});

test('luồng nộp chuẩn (intent → dialog → navigation → kết quả) vẫn là high + không tạo lượt làm bài phụ', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(5 * MIN);
  await b.tracker.ingest([p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' }), p.mk(b.ET.PAGE_LEFT, {})], { tabId: 1 });
  b.now.add(1500);
  await b.tracker.ingest([resultPage(b, '41000020').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const ex = await examSessions(b);
  assert.equal(ex.length, 1);
  assert.equal(ex[0].status, 'COMPLETED');
  assert.equal((await events(b, 'EXAM_SUBMITTED'))[0].payload.confidence, 'high');
});
