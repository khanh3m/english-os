'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, page, EXAM_DET, IDBFactory } = require('../helpers/env.js');

const MIN = 60000;

function setup() {
  const b = backend();
  const { LAC } = b;
  return { ...b, ET: LAC.Constants.EventType, PT: LAC.Constants.PageType, ST: LAC.Constants.SessionStatus, SK: LAC.Constants.SessionKind };
}
const exam = (b, { detection, ...opts } = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET, ...(detection || {}) } });
const resultPage = (b, resultId, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.RESULT, resultId, detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' }, ...opts });
const sessions = (b) => b.db.getAll('sessions');
const byKind = async (b, kind) => (await sessions(b)).filter((s) => s.kind === kind);

test('phiên mới: UUID riêng, sequence tăng dần, event có đủ trường §4.6', async () => {
  const b = setup();
  const p = exam(b);
  const r = await b.tracker.ingest([p.enter(), p.mk(b.ET.PART_CHANGED, { toPart: 'Part 5' })], { tabId: 1 });
  assert.equal(r.accepted.length, 2);
  const [s] = await sessions(b);
  assert.match(s.sessionId, /^[0-9a-f-]{36}$/);
  assert.equal(s.kind, 'EXAM');
  assert.equal(s.startKind, 'NEW');
  assert.equal(s.examKey, '900001|PRACTICE|19042,19046|default');
  const evs = (await b.queue.bySession(s.sessionId)).sort((x, y) => x.sequence - y.sequence);
  assert.deepEqual(evs.map((e) => e.sequence), [1, 2, 3]);
  assert.deepEqual(evs.map((e) => e.eventType), ['PAGE_ENTERED', 'SESSION_STARTED', 'PART_CHANGED']);
  for (const e of evs) {
    for (const f of ['eventId', 'sessionId', 'sequence', 'schemaVersion', 'selectorVersion', 'eventType', 'timestamp', 'testId', 'payload', 'syncStatus']) assert.ok(e[f] != null, f);
    assert.ok('resultId' in e);
    assert.equal(e.syncStatus, 'pending');
  }
});

test('KHÔNG gộp hai phiên cùng testId cách nhau < 30 phút (điều hướng mới)', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter(), p1.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' })], { tabId: 1 });
  b.now.add(5 * MIN);
  const p2 = exam(b);
  await b.tracker.ingest([p2.enter('navigate')], { tabId: 1 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 2);
  assert.notEqual(ex[0].sessionId, ex[1].sessionId);
  assert.equal(ex.find((s) => s.status === 'INTERRUPTED').endReason, 'page_left');
});

test('reload cùng tab + cùng examKey → tiếp tục phiên (RELOAD), reloadCount++', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter(), p1.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' })], { tabId: 1 });
  b.now.add(10000);
  const p2 = exam(b);
  const r = await b.tracker.ingest([p2.enter('reload')], { tabId: 1 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 1);
  assert.equal(ex[0].status, 'ACTIVE');
  assert.equal(ex[0].reloadCount, 1);
  assert.ok(r.derived.some((d) => d.eventType === 'SESSION_RESUMED'));
});

test('reload ở TAB KHÁC → phiên mới', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter()], { tabId: 1 });
  const p2 = exam(b, { tabId: 2 });
  await b.tracker.ingest([p2.enter('reload')], { tabId: 2 });
  assert.equal((await byKind(b, 'EXAM')).length, 2);
});

test('reload với examKey khác (Part khác) → phiên mới', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter()], { tabId: 1 });
  const p2 = exam(b, { detection: { partIds: ['19042'] } });
  await b.tracker.ingest([p2.enter('reload')], { tabId: 1 });
  assert.equal((await byKind(b, 'EXAM')).length, 2);
});

test('trang mở ra đã có đáp án → phiên mới RESTORED_STATE + linkCandidates, không gộp', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter(), p1.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' })], { tabId: 1 });
  b.now.add(20 * MIN);
  const p2 = exam(b, { detection: { answeredCount: 3 } });
  await b.tracker.ingest([p2.enter('navigate')], { tabId: 1 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 2);
  const restored = ex.find((s) => s.startKind === 'RESTORED_STATE');
  assert.ok(restored);
  assert.equal(restored.linkCandidates[0].reason, 'restored_answers');
});

test('nút Khôi phục STUDY4 → ghi linkCandidates tới phiên bị gián đoạn, không gộp', async () => {
  const b = setup();
  const p1 = exam(b);
  await b.tracker.ingest([p1.enter(), p1.mk(b.ET.PAGE_LEFT, {})], { tabId: 1 });
  b.now.add(MIN);
  const p2 = exam(b);
  await b.tracker.ingest([p2.enter(), p2.mk(b.ET.STUDY4_RESTORE_CLICKED, {})], { tabId: 1 });
  const s2 = (await byKind(b, 'EXAM')).find((s) => s.status === 'ACTIVE');
  assert.equal(s2.study4RestoreUsed, true);
  assert.equal(s2.linkCandidates.length, 1);
  assert.equal(s2.linkCandidates[0].reason, 'study4_restore');
});

test('nhiều tab cùng mở một đề → hai phiên song song, đánh dấu concurrentWith hai chiều', async () => {
  const b = setup();
  const a = exam(b, { tabId: 1 });
  const c = exam(b, { tabId: 2 });
  await b.tracker.ingest([a.enter()], { tabId: 1 });
  b.now.add(5000);
  await b.tracker.ingest([c.enter()], { tabId: 2 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 2);
  const [x, y] = ex;
  assert.ok(x.concurrentWith.includes(y.sessionId));
  assert.ok(y.concurrentWith.includes(x.sessionId));
  assert.ok(ex.every((s) => s.status === 'ACTIVE'));
});

test('submit → hủy hộp xác nhận: không ghi EXAM_SUBMITTED, phiên quay về ACTIVE', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  const intent = p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1', answeredCount: 2 });
  await b.tracker.ingest([intent, p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' })], { tabId: 1 });
  let [s] = await sessions(b);
  assert.equal(s.status, 'SUBMIT_PENDING');
  await b.tracker.ingest([p.mk(b.ET.SUBMIT_CANCELED, { intentId: 'i1', reason: 'dialog_closed' })], { tabId: 1 });
  [s] = await sessions(b);
  assert.equal(s.status, 'ACTIVE');
  assert.equal(s.submit.intents[0].outcome, 'canceled');
  const evs = await b.queue.all();
  assert.ok(!evs.some((e) => e.eventType === 'EXAM_SUBMITTED'));
});

test('submit → điều hướng → trang kết quả mới cùng tab: EXAM_SUBMITTED (high) + phiên COMPLETED', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(5 * MIN);
  await b.tracker.ingest(
    [p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' }), p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide' })],
    { tabId: 1 }
  );
  b.now.add(2000);
  const r = resultPage(b, '50000001');
  const res = await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  assert.ok(res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  const es = (await byKind(b, 'EXAM'))[0];
  assert.equal(es.status, 'COMPLETED');
  assert.equal(es.resultId, '50000001');
  assert.equal(es.submit.intents[0].outcome, 'confirmed');
  const sub = (await b.queue.all()).find((e) => e.eventType === 'EXAM_SUBMITTED');
  assert.equal(sub.payload.confidence, 'high');
  assert.equal(sub.resultId, '50000001');
  const result = await b.db.get('results', '50000001');
  assert.equal(result.origin, 'submitted');
  assert.equal(result.sessionId, es.sessionId);
  assert.equal(result.summaryStatus, 'not_collected');
  assert.equal(result.summary.correctCount, null, 'không có dữ liệu → null, không phải 0');
});

test('mở lại kết quả cũ (resultId đã biết) → RESULT_VIEWED, không phải bài nộp mới', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '50000001').enter('navigate')], { tabId: 1 });
  // làm đề lần 2 rồi mở lại kết quả CŨ ở cùng tab
  b.now.add(MIN);
  const p2 = exam(b);
  await b.tracker.ingest([p2.enter()], { tabId: 1 });
  b.now.add(MIN);
  const res = await b.tracker.ingest([resultPage(b, '50000001').enter('navigate')], { tabId: 1 });
  assert.ok(res.derived.some((d) => d.eventType === 'RESULT_VIEWED'));
  assert.ok(!res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.filter((s) => s.status === 'COMPLETED').length, 1);
  assert.equal((await b.db.getAll('results')).length, 1, 'resultId chống trùng kết quả');
});

test('trang kết quả do reload / back_forward → không phải bằng chứng nộp bài', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' })], { tabId: 1 });
  const res = await b.tracker.ingest([resultPage(b, '50000002').enter('back_forward')], { tabId: 1 });
  assert.ok(res.derived.some((d) => d.eventType === 'RESULT_OBSERVED'));
  assert.equal((await byKind(b, 'EXAM'))[0].status, 'SUBMIT_PENDING');
});

test('kết quả mới ở tab khác, không có referrer → RESULT_OBSERVED (không đủ bằng chứng)', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  const res = await b.tracker.ingest([resultPage(b, '50000003', { tabId: 9 }).enter('navigate', { referrerFromExam: false })], { tabId: 9 });
  assert.ok(res.derived.some((d) => d.eventType === 'RESULT_OBSERVED'));
  assert.equal((await byKind(b, 'EXAM'))[0].status, 'ACTIVE');
});

test('kết quả trùng lặp: gửi lại cùng event → duplicates; cùng resultId → 1 bản ghi kết quả', async () => {
  const b = setup();
  const r = resultPage(b, '50000004');
  const e = r.enter('navigate');
  const a1 = await b.tracker.ingest([e], { tabId: 3 });
  const a2 = await b.tracker.ingest([e], { tabId: 3 });
  assert.equal(a1.accepted.length, 1);
  assert.deepEqual(a2.duplicates, [e.eventId]);
  await b.tracker.ingest([resultPage(b, '50000004').enter('navigate')], { tabId: 4 });
  assert.equal((await b.db.getAll('results')).length, 1);
});

test('phiên COMPLETED không bao giờ được tiếp tục (reload trang đề sau khi nộp → phiên mới)', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, {}), p.mk(b.ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '50000005').enter('navigate')], { tabId: 1 });
  const p2 = exam(b);
  await b.tracker.ingest([p2.enter('reload')], { tabId: 1 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 2);
  assert.equal(ex.filter((s) => s.status === 'COMPLETED').length, 1);
});

test('bfcache: cùng instance quay lại → tiếp tục; nếu phiên đã COMPLETED → phiên mới', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.PAGE_LEFT, { persisted: true })], { tabId: 1 });
  let r = await b.tracker.ingest([p.enter('bfcache')], { tabId: 1 });
  assert.ok(r.derived.some((d) => d.eventType === 'SESSION_RESUMED'));
  assert.equal((await byKind(b, 'EXAM')).length, 1);
  await b.tracker.ingest([p.mk(b.ET.SUBMIT_INTENT, {}), p.mk(b.ET.SUBMIT_NAVIGATION, {}), p.mk(b.ET.PAGE_LEFT, { persisted: true })], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '50000006').enter('navigate')], { tabId: 1 });
  r = await b.tracker.ingest([p.enter('bfcache')], { tabId: 1 });
  const ex = await byKind(b, 'EXAM');
  assert.equal(ex.length, 2);
  assert.equal(ex.find((s) => s.status === 'ACTIVE').startKind, 'BFCACHE');
});

test('toeic-v2: chỉ tạo phiên VISIT, examStarted = null (không giả định đã bắt đầu thi)', async () => {
  const b = setup();
  const p = page(b.LAC, b.now, { pageType: b.PT.EXAM_V2, detection: { mode: 'FULL', layout: 'toeic-v2' } });
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  const [s] = await sessions(b);
  assert.equal(s.kind, 'VISIT');
  assert.equal(s.examStarted, null);
  assert.equal(s.trackingLevel, 'time_only');
});

test('resultId 39997781 (dữ liệu khảo sát Phase 1) → gắn testData cho phiên, kết quả và event', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, {}), p.mk(b.ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '39997781').enter('navigate')], { tabId: 1 });
  for (const s of await sessions(b)) assert.equal(s.testData, true, s.kind);
  assert.equal((await b.db.get('results', '39997781')).testData, true);
  const evs = await b.queue.all();
  const rv = evs.filter((e) => e.resultId === '39997781');
  assert.ok(rv.length >= 2);
  assert.ok(rv.every((e) => e.testData === true));
});

test('event không hợp lệ bị từ chối, không làm hỏng cả lô', async () => {
  const b = setup();
  const p = exam(b);
  const bad = { ...p.mk('NOT_A_TYPE', {}) };
  const badId = { ...p.mk(b.ET.PART_CHANGED, {}), eventId: 'x' };
  const orphan = page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE }).mk(b.ET.PART_CHANGED, {});
  const r = await b.tracker.ingest([p.enter(), bad, badId, orphan], { tabId: 1 });
  assert.equal(r.accepted.length, 1);
  assert.deepEqual(r.rejected.map((x) => x.reason).sort(), ['invalid_event_id', 'unknown_event_type', 'unknown_instance']);
});

test('event đến lệch thứ tự trong một lô được sắp theo localSeq', async () => {
  const b = setup();
  const p = exam(b);
  const e1 = p.enter();
  const e2 = p.mk(b.ET.PART_CHANGED, { toPart: 'Part 5' });
  const r = await b.tracker.ingest([e2, e1], { tabId: 1 });
  assert.equal(r.accepted.length, 2);
});

test('sweep: ACTIVE mất tín hiệu > 5 phút → INTERRUPTED stale; heartbeat sau đó đánh thức lại', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(6 * MIN);
  assert.equal(await b.tracker.sweep(), 1);
  let [s] = await sessions(b);
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'stale');
  await b.tracker.ingest([p.mk(b.ET.HEARTBEAT, { answeredCount: 1, totalQuestions: 6 })], { tabId: 1 });
  [s] = await sessions(b);
  assert.equal(s.status, 'ACTIVE');
  assert.equal(s.progress.answeredCount, 1);
  const hb = (await b.queue.all()).filter((e) => e.eventType === 'HEARTBEAT');
  assert.equal(hb.length, 0, 'HEARTBEAT không lưu thành event');
});

test('SUBMIT_PENDING quá 15 phút không có kết quả → INTERRUPTED submit_unconfirmed, intent unresolved', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, {})], { tabId: 1 });
  b.now.add(16 * MIN);
  await b.tracker.sweep();
  const [s] = await sessions(b);
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'submit_unconfirmed');
  assert.equal(s.submit.intents[0].outcome, 'unresolved');
});

test('đóng tab → phiên INTERRUPTED tab_closed', async () => {
  const b = setup();
  const p = exam(b, { tabId: 7 });
  await b.tracker.ingest([p.enter()], { tabId: 7 });
  await b.tracker.onTabRemoved(7);
  const [s] = await sessions(b);
  assert.equal(s.endReason, 'tab_closed');
});

test('đánh dấu / bỏ đánh dấu câu hỏi cập nhật markedQuestions và markedCount', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.QUESTION_MARKED, { qid: '310881', questionNumber: 2, markedCount: 1 }), p.mk(b.ET.QUESTION_MARKED, { qid: '310882', questionNumber: 3, markedCount: 2 })], { tabId: 1 });
  await b.tracker.ingest([p.mk(b.ET.QUESTION_UNMARKED, { qid: '310881', markedCount: 1 })], { tabId: 1 });
  const [s] = await sessions(b);
  assert.deepEqual(Object.keys(s.markedQuestions), ['310882']);
  assert.equal(s.progress.markedCount, 1);
});

test('service worker khởi động lại (instance tracker mới trên cùng DB) → tiếp tục đúng phiên + sequence', async () => {
  const factory = new IDBFactory();
  const name = 'sw-restart';
  const b1 = { ...backend({ factory, name }) };
  const PT = b1.LAC.Constants.PageType;
  const ET = b1.LAC.Constants.EventType;
  const p = page(b1.LAC, b1.now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  await b1.tracker.ingest([p.enter()], { tabId: 1 });
  await b1.db.close();
  const b2 = backend({ factory, name, now: b1.now });
  const r = await b2.tracker.ingest([p.mk(ET.PART_CHANGED, { toPart: 'Part 5' })], { tabId: 1 });
  assert.equal(r.accepted.length, 1);
  const [s] = await b2.db.getAll('sessions');
  const evs = (await b2.queue.bySession(s.sessionId)).map((e) => e.sequence).sort((x, y) => x - y);
  assert.deepEqual(evs, [1, 2, 3]);
  const g = (await b2.queue.all()).map((e) => e.globalSeq).sort((x, y) => x - y);
  assert.deepEqual(g, [1, 2, 3]);
});

test('hành động người dùng: ghi chú, câu cần ôn, kiến thức, nhập kết quả tay, cờ testData', async () => {
  const b = setup();
  const r = resultPage(b, '50000010');
  const res = await b.tracker.ingest([r.enter()], { tabId: 1 });
  const sid = res.instances[r.instanceId].sessionId;
  const n = await b.tracker.saveNote({ sessionId: sid, text: 'Ôn lại từ loại' });
  assert.ok(n.noteId);
  const ri = await b.tracker.saveReviewItem({ sessionId: sid, resultId: '50000010', qid: '310885', questionNumber: 5, errorCategory: 'vocabulary', note: 'nhầm nghĩa' });
  assert.equal(ri.reviewItemId, '50000010:q310885');
  const k = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'commute', meaning: 'đi làm' }, masteryLevel: 2, source: { sessionId: sid } });
  const k2 = await b.tracker.saveKnowledge({ knowledgeId: k.knowledgeId, type: 'vocabulary', fields: { term: 'commute' }, masteryLevel: 3 });
  const kr = await b.db.get('knowledge', k2.knowledgeId);
  assert.equal(kr.mastery.level, 3);
  assert.equal(kr.mastery.reviewCount, 1);
  await assert.rejects(b.tracker.saveKnowledge({ type: 'answers_bank', fields: {} }));
  await b.tracker.saveManualResult({ sessionId: sid, resultId: '50000010', values: { correctCount: 3, wrongCount: 4, skippedCount: 3, totalQuestions: 10 } });
  const result = await b.db.get('results', '50000010');
  assert.equal(result.summaryStatus, 'manual');
  assert.equal(result.summary.correctCount, 3);
  await b.tracker.flagTestData({ sessionId: sid, testData: true });
  assert.equal((await b.db.get('sessions', sid)).testData, true);
  await b.tracker.deleteKnowledge(k.knowledgeId);
  assert.equal(await b.db.get('knowledge', k.knowledgeId), undefined);
  const types = (await b.queue.all()).map((e) => e.eventType);
  for (const t of ['NOTE_SAVED', 'REVIEW_ITEM_SAVED', 'KNOWLEDGE_SAVED', 'RESULT_MANUAL_ENTRY', 'SESSION_TEST_DATA_FLAGGED', 'KNOWLEDGE_DELETED']) assert.ok(types.includes(t), t);
});

test('kiến thức không có phiên → gắn vào phiên PERSONAL duy nhất', async () => {
  const b = setup();
  await b.tracker.saveKnowledge({ type: 'grammar', fields: { point: 'Câu điều kiện loại 2' } });
  await b.tracker.saveKnowledge({ type: 'tip', fields: { tip: 'Đọc câu hỏi trước' } });
  const ps = await byKind(b, 'PERSONAL');
  assert.equal(ps.length, 1);
});
