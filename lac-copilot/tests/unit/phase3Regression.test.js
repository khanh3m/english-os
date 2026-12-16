'use strict';
/*
 * v0.2.0 — Regression bổ sung cho Phase 3 §5 (ghép bài nộp ↔ kết quả) — UNIT, fake-indexeddb.
 * Các tình huống đã có test từ v0.1.x (dialog mở/huỷ/xác nhận, kết quả cũ, resultId lạ, reload/back_forward, tab khác,
 * mở lại phiên đã xong) nằm trong sessionTracker.test.js và resultMatching.test.js; file này thêm các ca còn thiếu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, page, EXAM_DET, IDBFactory } = require('../helpers/env.js');

const MIN = 60000;
function setup(opts) {
  const b = backend(opts);
  return { ...b, ET: b.LAC.Constants.EventType, PT: b.LAC.Constants.PageType };
}
const exam = (b, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET, ...(opts.detection || {}) } });
const resultPage = (b, resultId, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.RESULT, resultId, detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' }, ...opts });
const examSessions = async (b) => (await b.db.getAll('sessions')).filter((s) => s.kind === 'EXAM');

test('nhiều bài cùng testId ở 2 tab: tab A nộp → chỉ phiên A COMPLETED; phiên B (cùng đề) giữ nguyên ACTIVE', async () => {
  const b = setup();
  const A = exam(b, { tabId: 1 });
  const B = exam(b, { tabId: 2 });
  await b.tracker.ingest([A.enter()], { tabId: 1 });
  await b.tracker.ingest([B.enter()], { tabId: 2 });
  b.now.add(3 * MIN);
  await b.tracker.ingest([A.mk(b.ET.SUBMIT_INTENT, { intentId: 'a' }), A.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'a' }), A.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'a' })], { tabId: 1 });
  b.now.add(2000);
  await b.tracker.ingest([resultPage(b, '50000010', { tabId: 1 }).enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const ss = await examSessions(b);
  const sa = ss.find((s) => s.lastTabId === 1);
  const sb = ss.find((s) => s.lastTabId === 2);
  assert.equal(sa.status, 'COMPLETED');
  assert.equal(sa.resultId, '50000010');
  assert.equal(sb.status, 'ACTIVE');
  assert.equal(sb.resultId, null);
  assert.ok(sa.concurrentWith.includes(sb.sessionId));
});

test('nhiều bài cùng testId: kết quả mở ở tab KHÁC cả hai (không referrer) → không ghép vào phiên nào', async () => {
  const b = setup();
  const A = exam(b, { tabId: 1 });
  const B = exam(b, { tabId: 2 });
  await b.tracker.ingest([A.enter(), A.mk(b.ET.SUBMIT_INTENT, { intentId: 'a' })], { tabId: 1 });
  await b.tracker.ingest([B.enter(), B.mk(b.ET.SUBMIT_INTENT, { intentId: 'b' })], { tabId: 2 });
  const res = await b.tracker.ingest([resultPage(b, '50000011', { tabId: 3 }).enter('navigate', { referrerFromExam: false })], { tabId: 3 });
  assert.ok(!res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  for (const s of await examSessions(b)) assert.notEqual(s.status, 'COMPLETED');
  const r = await b.db.get('results', '50000011');
  assert.notEqual(r.origin, 'submitted');
  assert.equal(r.sessionId, null);
});

test('trình duyệt bị ngắt ĐANG nộp (SW + Chrome khởi động lại), mở kết quả sau đó ở tab mới → không tự hoàn thành', async () => {
  const factory = new IDBFactory();
  const b1 = setup({ factory, name: 'interrupt-submit' });
  const p = exam(b1, { tabId: 1 });
  await b1.tracker.ingest([p.enter(), p.mk(b1.ET.SUBMIT_INTENT, { intentId: 'x' }), p.mk(b1.ET.SUBMIT_DIALOG_OPENED, { intentId: 'x' })], { tabId: 1 });
  // Chrome đóng đột ngột; 20 phút sau mở lại (tab id mới).
  const b2 = setup({ factory, name: 'interrupt-submit', now: b1.now });
  b2.now.add(20 * MIN);
  await b2.tracker.sweep();
  let [s] = await examSessions(b2);
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'submit_unconfirmed');
  const res = await b2.tracker.ingest([resultPage(b2, '50000012', { tabId: 7 }).enter('navigate', { referrerFromExam: false })], { tabId: 7 });
  assert.ok(!res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  [s] = await examSessions(b2);
  assert.notEqual(s.status, 'COMPLETED', 'không hoàn thành chỉ vì cùng testId + gần thời gian');
  assert.equal(s.resultId, null);
});

test('reload trang kết quả đã ghép → RESULT_VIEWED, không tạo lượt nộp thứ hai, phiên vẫn 1 kết quả', async () => {
  const b = setup();
  const p = exam(b, { tabId: 1 });
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i' })], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '50000013').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  b.now.add(MIN);
  const res = await b.tracker.ingest([resultPage(b, '50000013').enter('reload')], { tabId: 1 });
  assert.ok(!res.derived.some((d) => d.eventType === 'EXAM_SUBMITTED'));
  const subs = (await b.queue.all()).filter((e) => e.eventType === 'EXAM_SUBMITTED');
  assert.equal(subs.length, 1);
  assert.equal((await b.db.getAll('results')).length, 1);
});

test('chỉ có thao tác bấm Nộp bài (chưa có trang kết quả) → phiên SUBMIT_PENDING, KHÔNG COMPLETED', async () => {
  const b = setup();
  const p = exam(b, { tabId: 1 });
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i' })], { tabId: 1 });
  const [s] = await examSessions(b);
  assert.equal(s.status, 'SUBMIT_PENDING');
  assert.equal(s.resultId, null);
});

test('testData: chỉ resultId 39997781 được gắn; kết quả sau đó (39997782, 50000014) KHÔNG phải dữ liệu kiểm thử', async () => {
  const b = setup();
  assert.deepEqual(b.LAC.Constants.KNOWN_TEST_DATA_RESULT_IDS, ['39997781']);
  for (const [i, rid] of ['39997782', '50000014'].entries()) {
    const p = exam(b, { tabId: 10 + i, testId: String(900200 + i) });
    await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, {}), p.mk(b.ET.SUBMIT_NAVIGATION, {})], { tabId: 10 + i });
    await b.tracker.ingest([resultPage(b, rid, { tabId: 10 + i, testId: String(900200 + i) }).enter('navigate', { referrerFromExam: true })], { tabId: 10 + i });
    const r = await b.db.get('results', rid);
    assert.equal(r.testData, false, rid);
  }
  for (const s of await b.db.getAll('sessions')) assert.equal(s.testData, false);
});

test('điểm quy đổi: kết quả không bao giờ có điểm TOEIC/IELTS suy ra (selector UNVERIFIED → null)', async () => {
  const b = setup();
  const cfg = b.LAC.SelectorConfig.keys;
  for (const k of ['result.toeicScore', 'result.listeningScore', 'result.readingScore']) assert.equal(cfg[k].status, 'UNVERIFIED', k);
  const p = exam(b, { tabId: 1 });
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, {}), p.mk(b.ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  await b.tracker.ingest([resultPage(b, '50000015').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const r = await b.db.get('results', '50000015');
  for (const k of ['scaledScore', 'listeningScore', 'readingScore']) {
    assert.equal(r.summary[k], null, k + ' luôn null (giao diện hiển thị "Chưa xác minh")');
    assert.notEqual(r.summary.fieldStatus[k], 'collected', k);
  }
  // Ngay cả khi bật đọc số liệu kết quả, parser cũng không suy ra điểm quy đổi.
  const { JSDOM } = require('jsdom');
  const { html } = require('../helpers/fixtures.js');
  const doc = new JSDOM(html('result-practice', { resultId: '50000015' })).window.document;
  const parsed = b.LAC.ResultParser.parseSummary(doc, new b.LAC.SelectorRegistry(b.LAC.SelectorConfig));
  assert.equal(parsed.summary.scaledScore, null);
  assert.equal(parsed.summary.fieldStatus.scaledScore, 'unverified');
});

// ---------------------------------------------------------------- Kho kiến thức (Phase 3 §6)
test('kho kiến thức: đủ danh mục Từ vựng / Ngữ pháp / Paraphrase / Lỗi sai cần ôn tập / Ghi chú cá nhân', () => {
  const b = setup();
  const labels = b.LAC.Constants.KnowledgeType.map((t) => t.label);
  for (const l of ['Từ vựng', 'Ngữ pháp', 'Paraphrase', 'Lỗi sai cần ôn tập', 'Ghi chú cá nhân']) assert.ok(labels.includes(l), l);
  // lược đồ dữ liệu sinh từ constants → nhận loại mới
  const schema = require('../../DATA_SCHEMA.json');
  assert.ok(schema.definitions.Knowledge.properties.type.enum.includes('personalNote'));
});

test('kho kiến thức: chống trùng (cùng loại + cùng tiêu đề, không phân biệt hoa thường/khoảng trắng/dấu câu cuối); sửa mục cũ vẫn được', async () => {
  const b = setup();
  const a = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'Commute' } });
  await assert.rejects(b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: '  commute. ' } }), (e) => e.code === 'duplicate_knowledge');
  // cùng tiêu đề nhưng KHÁC loại → được phép
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'commute' } });
  // sửa chính mục đó (cùng knowledgeId) → không bị coi là trùng
  await b.tracker.saveKnowledge({ knowledgeId: a.knowledgeId, type: 'vocabulary', fields: { term: 'commute', meaningVi: 'đi làm hằng ngày' }, masteryLevel: 2 });
  const all = await b.db.getAll('knowledge');
  assert.equal(all.length, 2);
  assert.equal(all.find((k) => k.knowledgeId === a.knowledgeId).fields.meaningVi, 'đi làm hằng ngày');
  // lần lưu trùng bị từ chối không ghi event / không tạo bản ghi
  const evs = (await b.queue.all()).filter((e) => e.eventType === 'KNOWLEDGE_SAVED');
  assert.equal(evs.length, 3);
});

test('kho kiến thức: tiêu đề cho Paraphrase / Lỗi sai / Ghi chú cá nhân; mục không tiêu đề không bị chặn trùng', async () => {
  const b = setup();
  const p = await b.tracker.saveKnowledge({ type: 'paraphrase', fields: { original: 'in spite of', paraphrase: 'despite' } });
  const e = await b.tracker.saveKnowledge({ type: 'errorPattern', fields: { category: 'Nhầm thì', description: 'Dùng hiện tại đơn thay vì HTHT' } });
  const n = await b.tracker.saveKnowledge({ type: 'personalNote', fields: { content: 'Part 7: đọc câu hỏi trước\nrồi mới đọc đoạn văn' } });
  assert.equal((await b.db.get('knowledge', p.knowledgeId)).title, 'in spite of');
  assert.equal((await b.db.get('knowledge', e.knowledgeId)).title, 'Nhầm thì');
  assert.equal((await b.db.get('knowledge', n.knowledgeId)).title, 'Part 7: đọc câu hỏi trước');
  await b.tracker.saveKnowledge({ type: 'personalNote', fields: { content: '' } });
  await b.tracker.saveKnowledge({ type: 'personalNote', fields: { content: '' } });
  assert.equal((await b.db.getAllByIndex('knowledge', 'byType', 'personalNote')).length, 3);
});

test('kho kiến thức: lưu bền qua khởi động lại service worker; xoá thì mất thật, không tự khôi phục', async () => {
  const factory = new IDBFactory();
  const b1 = setup({ factory, name: 'k-persist' });
  const a = await b1.tracker.saveKnowledge({ type: 'grammar', fields: { point: 'Câu điều kiện loại 2' }, note: 'ghi chú của tôi' });
  const b2 = setup({ factory, name: 'k-persist' });
  const k = await b2.db.get('knowledge', a.knowledgeId);
  assert.equal(k.note, 'ghi chú của tôi');
  await b2.tracker.deleteKnowledge(a.knowledgeId);
  const b3 = setup({ factory, name: 'k-persist' });
  assert.equal(await b3.db.get('knowledge', a.knowledgeId), undefined);
  // lưu lại cùng tiêu đề sau khi xoá → được (không còn bản trùng)
  await b3.tracker.saveKnowledge({ type: 'grammar', fields: { point: 'Câu điều kiện loại 2' } });
});
