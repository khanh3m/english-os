'use strict';
/*
 * Phase 6C WP6 — Session Learning Summary: engine (hàm thuần) + SummaryService (IndexedDB giả) + lọc ôn theo phiên.
 * Chỉ dữ liệu TỔNG HỢP. Phiên được tạo qua SessionTracker thật (event thô giống PageMonitor), không ghi tay vào store.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, page, EXAM_DET, IDBFactory } = require('../helpers/env.js');

const MIN = 60000;
const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 21, 2, 0, 0);

function setup(opts = {}) {
  const b = backend(opts);
  if (!opts.now) b.now.set(T0);
  b.ET = b.LAC.Constants.EventType;
  b.PT = b.LAC.Constants.PageType;
  b.SS = b.LAC.SessionSummary;
  b.summaries = new b.LAC.SummaryService({ db: b.db, storage: b.storage, now: b.now, offsetMinutes: 420 });
  return b;
}
async function consent(b, on = true) {
  await b.storage.updateSettings({ consentGiven: on });
}
const exam = (b, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET, ...(opts.detection || {}) } });
/** Payload thời gian giống content script: một khoảng hiển thị [from, to]. */
// TimeStats ĐẦY ĐỦ như content script thật gửi (WP6-F02: khối thiếu trường bắt buộc nay bị từ chối khi ingest).
const fullTime = (o) => ({ wallClockMs: 0, visibleMs: 0, hiddenMs: 0, interactionMs: 0, audioMs: 0, idleMs: 0, estimatedFocusedMs: 0, suspendedMs: 0, ...o });
const timeOf = (from, to) => ({ time: fullTime({ wallClockMs: to - from, visibleMs: to - from, estimatedFocusedMs: to - from, visibleIntervals: [[from, to]], focusIntervals: [[from, to]] }) });

/** Phiên luyện đề: vào trang, học `mins` phút, rời trang (gián đoạn) — trả sessionId. */
async function examSession(b, { mins = 12, testId = '900001', leave = true } = {}) {
  const p = exam(b, { testId });
  const start = b.now();
  const r = await b.tracker.ingest([p.enter()], { tabId: 1 });
  const sid = r.instances[p.instanceId].sessionId;
  b.now.add(mins * MIN);
  if (leave) await b.tracker.ingest([p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(start, b.now()) })], { tabId: 1 });
  return { sid, p, start };
}
/** Nộp bài → trang kết quả: phiên COMPLETED + kết quả (chưa thu thập). */
async function submittedSession(b, { mins = 20, resultId = '50000001', marks = [] } = {}) {
  const p = exam(b);
  const start = b.now();
  const r = await b.tracker.ingest([p.enter(), ...marks.map((m) => p.mk(b.ET.QUESTION_MARKED, m))], { tabId: 1 });
  const sid = r.instances[p.instanceId].sessionId;
  b.now.add(mins * MIN);
  const evs = [p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' }), p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(start, b.now()) })];
  await b.tracker.ingest(evs, { tabId: 1 });
  b.now.add(2000);
  const rp = page(b.LAC, b.now, { pageType: b.PT.RESULT, resultId, detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' } });
  await b.tracker.ingest([rp.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  return { sid, p, evs, rp };
}
const vocab = (sid, term, meaningVi, extra = {}) => ({ type: 'vocabulary', fields: { term, meaningVi }, source: { sessionId: sid }, ...extra });

test('WP6-U1 phiên không có kiến thức: tổng kết chỉ có thời lượng thật, 0 mục, không kết quả bịa; LAC mời lưu (UI) — engine không tự tạo mục', async () => {
  const b = setup();
  await consent(b);
  const { sid } = await examSession(b, { mins: 12 });
  const x = await b.summaries.get(sid);
  assert.equal(x.saved.total, 0);
  assert.deepEqual(x.saved.byGroup, []);
  assert.deepEqual(x.saved.items, []);
  assert.equal(x.durationMs, 12 * MIN);
  assert.equal(x.result, null, 'không có dữ liệu kết quả hợp lệ → null, không phải 0');
  assert.equal(x.reviewable.total, 0);
  assert.equal(x.phase, 'ended');
  assert.equal(x.marked, 0);
});

test('WP6-U2 nhiều loại kiến thức: đếm theo nhóm, số lỗi sai tự lưu, số mục ôn được (mục chờ bổ sung tách riêng)', async () => {
  const b = setup();
  await consent(b);
  const { sid } = await examSession(b);
  await b.tracker.saveKnowledge(vocab(sid, 'allocate', 'phân bổ'));
  await b.tracker.saveKnowledge(vocab(sid, 'commute', 'đi làm'));
  await b.tracker.saveKnowledge({ type: 'grammar', fields: { point: 'Bị động', rule: 'be + V3' }, source: { sessionId: sid } });
  await b.tracker.saveKnowledge({ type: 'errorPattern', fields: { category: 'Từ loại', description: 'Dùng tính từ thay trạng từ', remedy: 'Sau động từ thường dùng trạng từ' }, source: { sessionId: sid } });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'tentative' }, source: { sessionId: sid } }); // thiếu nghĩa → chờ bổ sung
  const x = await b.summaries.get(sid);
  assert.equal(x.saved.total, 5);
  assert.equal(x.saved.errors, 1);
  const g = Object.fromEntries(x.saved.byGroup.map((y) => [y.id, y.count]));
  assert.equal(Object.values(g).reduce((a, c) => a + c, 0), 5);
  assert.equal(x.reviewable.incomplete, 1, 'mục thiếu nghĩa không vào ôn, đếm riêng');
  assert.equal(x.reviewable.total, 4);
  assert.equal(x.reviewable.fresh, 4, 'mục vừa lưu là "mới", không phải ôn sớm');
  assert.equal(x.reviewable.early, 0);
  assert.ok(x.saved.items.find((i) => i.title === 'tentative').incomplete);
});

test('WP6-U3 một thuật ngữ nhiều nghĩa (senseKey khác nhau): liệt kê đủ, kèm nghĩa ĐÃ LƯU để phân biệt; không tự tạo nghĩa', async () => {
  const b = setup();
  const { sid } = await examSession(b);
  await b.tracker.saveKnowledge(vocab(sid, 'address', 'địa chỉ', { senseKey: 'noun-location' }));
  await b.tracker.saveKnowledge(vocab(sid, 'address', 'giải quyết (vấn đề)', { senseKey: 'verb-deal' }));
  await b.tracker.saveKnowledge(vocab(sid, 'issue', 'vấn đề'));
  const x = await b.summaries.get(sid);
  const addr = x.saved.items.filter((i) => i.title === 'address');
  assert.equal(addr.length, 2);
  assert.deepEqual(addr.map((i) => i.sense).sort(), ['giải quyết (vấn đề)', 'địa chỉ'].sort());
  assert.equal(x.saved.items.find((i) => i.title === 'issue').sense, '', 'thuật ngữ một nghĩa → không thêm gì');
});

test('WP6-U4 kiến thức thuộc phiên khác / ngoài phiên không lẫn vào tổng kết', async () => {
  const b = setup();
  const a = await examSession(b, { testId: '900001' });
  const c = await examSession(b, { testId: '900002' });
  await b.tracker.saveKnowledge(vocab(a.sid, 'allocate', 'phân bổ'));
  await b.tracker.saveKnowledge(vocab(c.sid, 'commute', 'đi làm'));
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'personal', meaningVi: 'cá nhân' } }); // phiên PERSONAL
  const xa = await b.summaries.get(a.sid);
  const xc = await b.summaries.get(c.sid);
  assert.deepEqual(xa.saved.items.map((i) => i.title), ['allocate']);
  assert.deepEqual(xc.saved.items.map((i) => i.title), ['commute']);
  const list = await b.summaries.list();
  assert.ok(list.items.every((i) => i.kind !== 'PERSONAL'), 'phiên cá nhân (Lưu nhanh ngoài phiên) không có tổng kết');
});

test('WP6-U5 phiên chưa hoàn thành (đang làm bài): có tổng kết tạm, chưa "kết thúc", KHÔNG thông báo', async () => {
  const b = setup();
  await consent(b);
  await b.summaries.list(); // mốc since
  b.now.add(1000);
  const { sid } = await examSession(b, { leave: false, mins: 30 });
  const x = await b.summaries.get(sid);
  assert.equal(x.phase, 'active');
  assert.equal(x.ended, false);
  assert.equal(x.endedAt, null);
  const l = await b.summaries.list();
  assert.equal(l.pending, null);
  assert.equal(l.notify, false);
});

test('WP6-U6 phiên bị gián đoạn (rời trang / mất tín hiệu): tổng kết "đã dừng", thời lượng chỉ tính phần thật sự hiển thị', async () => {
  const b = setup();
  await consent(b);
  await b.summaries.list();
  b.now.add(1000);
  const p = exam(b);
  const t1 = b.now();
  const r = await b.tracker.ingest([p.enter()], { tabId: 1 });
  const sid = r.instances[p.instanceId].sessionId;
  b.now.add(5 * MIN);
  const t2 = b.now();
  b.now.add(40 * MIN); // tab ẩn 40 phút
  const t3 = b.now();
  b.now.add(3 * MIN);
  await b.tracker.ingest([p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide', time: fullTime({ wallClockMs: 48 * MIN, visibleMs: 8 * MIN, hiddenMs: 40 * MIN, estimatedFocusedMs: 5 * MIN, idleMs: 3 * MIN, visibleIntervals: [[t1, t2], [t3, b.now()]], focusIntervals: [[t1, t2]] }) })], { tabId: 1 });
  const x = await b.summaries.get(sid);
  assert.equal(x.phase, 'ended');
  assert.equal(x.durationMs, 8 * MIN, 'không tính 40 phút tab ẩn');
  const l = await b.summaries.list();
  assert.equal(l.pending.sessionId, sid);
  assert.equal(l.notify, true);
});

test('WP6-U7 dữ liệu thiếu/không hợp lệ: khoảng thời gian hỏng bị bỏ, kết quả mâu thuẫn không hiện, mục rác bị loại, không ném lỗi', () => {
  const b = setup();
  const SS = b.SS;
  const sid = '00000000-0000-4000-8000-000000000001';
  const s = { sessionId: sid, kind: 'EXAM', status: 'INTERRUPTED', startedAt: T0, endedAt: T0 + 10 * MIN, lastSeenAt: T0 + 10 * MIN, testId: '1', instances: { a: { time: { visibleIntervals: [[T0, 'x'], [T0 + 5, T0], null, [T0, T0 + 2 * MIN]] } } } };
  const knowledge = [null, 7, { knowledgeId: 'bad' }, { knowledgeId: '00000000-0000-4000-8000-000000000009', type: 'vocabulary', title: 'x', fields: { term: 'x', meaningVi: 'y' }, source: { sessionId: sid }, reviewState: 'draft' }];
  const x = SS.build({ session: s, knowledge, reviewLog: [{ junk: 1 }], now: T0 + DAY });
  assert.equal(x.durationMs, 2 * MIN);
  assert.equal(x.saved.total, 0, 'bản nháp + rác không được tính');
  // kết quả: tự nhập hợp lệ → hiện; mâu thuẫn → không; thu thập tự động khi công tắc TẮT → không
  const manual = { summaryStatus: 'manual', summary: { correctCount: 7, wrongCount: 2, skippedCount: 1, totalQuestions: 10 } };
  assert.deepEqual(SS.resultOf(s, manual, {}), { correct: 7, wrong: 2, skipped: 1, total: 10, source: 'manual' });
  assert.equal(SS.resultOf(s, { summaryStatus: 'manual', summary: { correctCount: 9, wrongCount: 5, skippedCount: 0, totalQuestions: 10 } }, {}), null);
  assert.equal(SS.resultOf(s, { summaryStatus: 'manual', summary: { correctCount: -1, wrongCount: 1.5 } }, {}), null);
  const collected = { summaryStatus: 'collected', summary: { correctCount: 5, wrongCount: 5, skippedCount: 0, totalQuestions: 10 } };
  assert.equal(SS.resultOf(s, collected, { features: { collectResultSummary: false } }), null, 'công tắc thu thập tắt → không dùng');
  assert.equal(SS.resultOf(s, collected, { features: { collectResultSummary: true } }).source, 'collected');
  assert.equal(SS.resultOf(s, { summaryStatus: 'not_collected', summary: { correctCount: null } }, {}), null);
  assert.equal(SS.build({ session: { ...s, sessionId: 'x' }, now: T0 }), null);
  assert.equal(SS.build({ session: { ...s, kind: 'PERSONAL' }, now: T0 }), null);
});

test('WP6-U8 sự kiện nộp bài / kết thúc phiên bị TRÙNG: một phiên, một tổng kết, một thông báo', async () => {
  const b = setup();
  await consent(b);
  await b.summaries.list();
  b.now.add(1000);
  const { sid, evs, rp } = await submittedSession(b);
  await b.tracker.ingest(evs, { tabId: 1 }); // gửi lại y hệt (outbox phát lại)
  await b.tracker.ingest([rp.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const exams = (await b.db.getAll('sessions')).filter((s) => s.kind === 'EXAM');
  assert.equal(exams.length, 1);
  await b.tracker.saveKnowledge(vocab(sid, 'allocate', 'phân bổ'));
  const l = await b.summaries.list();
  assert.equal(l.items.filter((i) => i.sessionId === sid).length, 1);
  assert.equal(l.pending.sessionId, sid);
  const x = await b.summaries.get(sid);
  assert.equal(x.phase, 'completed');
  assert.equal(x.saved.total, 1);
  assert.equal(x.result, null, 'kết quả chưa thu thập (mặc định tắt) → không hiện');
});

test('WP6-U9 chống thông báo lặp: xem/bỏ qua một lần là hết; mở lại phiên rồi kết thúc lần nữa không báo lại; phiên cũ hơn không dồn lại', async () => {
  const b = setup();
  await consent(b);
  await b.summaries.list();
  b.now.add(1000);
  const older = await examSession(b, { testId: '900001' });
  b.now.add(MIN);
  const newer = await examSession(b, { testId: '900002' });
  let l = await b.summaries.list();
  assert.equal(l.pending.sessionId, newer.sid, 'chỉ báo phiên mới nhất');
  assert.equal((await b.summaries.list()).pending.sessionId, newer.sid, 'gọi lại không tạo thông báo mới');
  assert.deepEqual(await b.summaries.ack(newer.sid), { ok: true });
  assert.deepEqual(await b.summaries.ack(newer.sid), { ok: true }, 'idempotent');
  l = await b.summaries.list();
  assert.equal(l.pending, null, 'phiên cũ hơn không "trồi lên" sau khi bỏ qua phiên mới');
  // mở lại phiên mới (bfcache/khôi phục) rồi rời trang lần nữa → endedAt mới nhưng đã xem → không báo
  b.now.add(5 * MIN);
  const t = b.now();
  await b.tracker.ingest([newer.p.enter('back_forward')], { tabId: 1 });
  b.now.add(2 * MIN);
  await b.tracker.ingest([newer.p.mk(b.ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(t, b.now()) })], { tabId: 1 });
  l = await b.summaries.list();
  assert.equal(l.pending, null);
  assert.ok(older.sid);
});

test('WP6-U10 khởi động lại extension: trạng thái thông báo bền (chrome.storage.local), không báo lại phiên đã xem; lần cài đầu không báo lịch sử', async () => {
  const factory = new IDBFactory();
  const local = b0local();
  const b = setup({ factory, name: 'wp6-restart', local });
  await consent(b);
  const hist = await examSession(b); // phiên có từ TRƯỚC khi WP6 chạy lần đầu
  b.now.add(MIN);
  let l = await b.summaries.list();
  assert.equal(l.pending, null, 'lần đầu: mốc since = bây giờ → không báo lịch sử cũ');
  assert.ok(l.items.some((i) => i.sessionId === hist.sid), 'nhưng vẫn xem lại được trong lịch sử');
  b.now.add(MIN);
  const s2 = await examSession(b, { testId: '900003' });
  assert.equal((await b.summaries.list()).pending.sessionId, s2.sid);
  await b.summaries.ack(s2.sid);
  await b.db.close();
  const b2 = setup({ factory, name: 'wp6-restart', local, now: b.now });
  l = await b2.summaries.list();
  assert.equal(l.pending, null, 'sau khởi động lại vẫn nhớ đã xem');
  assert.equal((await b2.summaries.get(s2.sid)).sessionId, s2.sid);
});
function b0local() {
  return require('../helpers/env.js').loadAll().StorageService.memoryArea();
}

test('WP6-U11 xoá kiến thức trước khi mở tổng kết: mục biến mất, số đếm giảm, không hồi sinh; xoá toàn bộ → không còn tổng kết', async () => {
  const b = setup();
  await consent(b);
  const { sid } = await examSession(b);
  const k1 = await b.tracker.saveKnowledge(vocab(sid, 'allocate', 'phân bổ'));
  await b.tracker.saveKnowledge(vocab(sid, 'commute', 'đi làm'));
  await b.tracker.recordReview({ knowledgeId: k1.knowledgeId, grade: 'good', reviewId: b.LAC.Util.uuid() });
  await b.tracker.deleteKnowledge(k1.knowledgeId);
  const x = await b.summaries.get(sid);
  assert.deepEqual(x.saved.items.map((i) => i.title), ['commute']);
  assert.equal(x.saved.total, 1);
  // tính lại lần nữa vẫn vậy — tổng kết không có bản sao nào để "hồi sinh" mục
  assert.equal((await b.summaries.get(sid)).saved.total, 1);
  await b.storage.clearAll();
  assert.equal(await b.summaries.get(sid), null);
  assert.deepEqual((await b.summaries.list()).items, []);
});

test('WP6-U12 consent: chưa đồng ý theo dõi → không chấm thông báo; tắt công tắc "Báo khi có tổng kết" → không chấm (vẫn xem lại được)', async () => {
  const b = setup();
  await b.summaries.list();
  b.now.add(1000);
  const { sid } = await examSession(b);
  let l = await b.summaries.list();
  assert.equal(l.pending.sessionId, sid);
  assert.equal(l.notify, false, 'consentGiven = false → không báo');
  await consent(b);
  assert.equal((await b.summaries.list()).notify, true);
  await b.storage.updateSettings({ sessionSummaryNotice: false });
  l = await b.summaries.list();
  assert.equal(l.notify, false);
  assert.ok(await b.summaries.get(sid));
  assert.equal(b.LAC.Constants.DEFAULT_SETTINGS.sessionSummaryNotice, true, 'mặc định: bật chấm nhỏ (UX §2.9)');
});

test('WP6-U13 testData không lẫn dữ liệu thật: phiên thử nghiệm không báo, không đề nghị ôn, không có kết quả; mục thử không vào phiên thật', async () => {
  const b = setup();
  await consent(b);
  await b.summaries.list();
  b.now.add(1000);
  const real = await examSession(b, { testId: '900001' });
  b.now.add(MIN);
  const fake = await examSession(b, { testId: '900002' });
  await b.tracker.saveKnowledge(vocab(fake.sid, 'mock', 'giả'));
  await b.tracker.flagTestData({ sessionId: fake.sid, testData: true });
  await b.tracker.saveKnowledge(vocab(fake.sid, 'mock2', 'giả 2')); // lưu sau khi gắn cờ → testData
  await b.tracker.saveKnowledge(vocab(real.sid, 'allocate', 'phân bổ'));
  const l = await b.summaries.list();
  assert.equal(l.pending.sessionId, real.sid, 'phiên thử nghiệm không bao giờ là thông báo');
  const xf = await b.summaries.get(fake.sid);
  assert.equal(xf.testData, true);
  assert.equal(xf.reviewable.total, 0);
  assert.equal(xf.result, null);
  const xr = await b.summaries.get(real.sid);
  assert.deepEqual(xr.saved.items.map((i) => i.title), ['allocate']);
});

test('WP6-U14 không suy luận / không nội dung STUDY4: bản tổng kết chỉ có khoá cho phép, không cụm cấm, không nội dung câu hỏi', async () => {
  const b = setup();
  const { sid } = await submittedSession(b, { mins: 3, marks: [{ qid: '310885', questionNumber: 5, partLabel: 'Part 5' }] });
  await b.tracker.saveManualResult({ sessionId: sid, resultId: '50000001', values: { correctCount: 2, wrongCount: 8, skippedCount: 0, totalQuestions: 10 } });
  const x = await b.summaries.get(sid);
  assert.deepEqual(Object.keys(x).sort(), ['durationMs', 'endedAt', 'ended', 'kind', 'lastSeenAt', 'marked', 'parts', 'phase', 'result', 'reviewable', 'saved', 'sessionId', 'shortId', 'startedAt', 'testData', 'testId', 'title'].sort());
  assert.equal(x.marked, 1, 'chỉ SỐ câu đánh dấu, không qid / nội dung');
  assert.ok(!JSON.stringify(x).includes('310885'));
  assert.deepEqual(x.result, { correct: 2, wrong: 8, skipped: 0, total: 10, source: 'manual' }, 'số đếm mô tả, không phần trăm / điểm quy đổi');
  // Cụm cấm áp cho phần LAC tự tạo; tên đề (STUDY4) và tiêu đề mục (người dùng viết) là nội dung gốc, không phải nhận xét của LAC.
  const lacPart = { ...x, title: '', saved: { ...x.saved, items: x.saved.items.map((i) => ({ ...i, title: '', sense: '' })) } };
  assert.deepEqual(b.SS.bannedIn(JSON.stringify(lacPart)), [], 'không có cụm cấm dù 8/10 câu sai');
  assert.ok(b.SS.bannedIn('Bạn yếu Part 5').includes('yếu'), 'bộ kiểm cụm cấm thật sự bắt được câu suy luận');
});

test('WP6-U15 ôn theo phiên (WP6.3): lọc sessionId chỉ đưa mục phù hợp của phiên; tách mới / đến hạn / ôn sớm; không đổi nhật ký', async () => {
  const b = setup();
  const a = await examSession(b, { testId: '900001' });
  const c = await examSession(b, { testId: '900002' });
  const k1 = await b.tracker.saveKnowledge(vocab(a.sid, 'allocate', 'phân bổ'));
  const k2 = await b.tracker.saveKnowledge(vocab(a.sid, 'commute', 'đi làm'));
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'tentative' }, source: { sessionId: a.sid } }); // chờ bổ sung
  await b.tracker.saveKnowledge(vocab(c.sid, 'other', 'phiên khác'));
  await b.tracker.recordReview({ knowledgeId: k2.knowledgeId, grade: 'good', reviewId: b.LAC.Util.uuid() }); // → hạn ngày mai
  const logBefore = (await b.db.getAll('reviewLog')).length;
  const ov = await b.reviews.overview({ filter: { sessionId: a.sid } });
  assert.equal(ov.filter.sessionId, a.sid);
  assert.equal(ov.counts.eligible, 2);
  assert.equal(ov.counts.new, 1);
  assert.equal(ov.counts.early, 1);
  const st = await b.reviews.start({ mode: 'flash', early: false, filter: { sessionId: a.sid } });
  assert.deepEqual(st.session.items.map((i) => i.knowledgeId), [k1.knowledgeId], 'mặc định chỉ mục mới/đến hạn của phiên');
  const se = await b.reviews.start({ mode: 'flash', early: true, filter: { sessionId: a.sid } });
  assert.deepEqual(se.session.items.map((i) => [i.knowledgeId, i.early]), [[k1.knowledgeId, false], [k2.knowledgeId, true]], 'ôn sớm được gắn cờ');
  assert.equal((await b.db.getAll('reviewLog')).length, logBefore, 'bắt đầu / xem không ghi nhật ký');
  // sessionId rác → bỏ qua (không lọc), không ném lỗi
  assert.deepEqual(b.LAC.ReviewEngine.normalizeFilter({ sessionId: '<script>' }), { groups: [], origins: [] });
  const x = await b.summaries.get(a.sid);
  assert.deepEqual([x.reviewable.total, x.reviewable.fresh, x.reviewable.due, x.reviewable.early], [2, 1, 0, 1]);
});

test('WP6-U16 hiệu năng: 30 phiên × 20 mục + 1.500 lượt ôn → danh sách tổng kết < 1,5 s (fake-indexeddb)', async () => {
  const b = setup();
  const sids = [];
  for (let i = 0; i < 30; i++) {
    sids.push((await examSession(b, { testId: String(910000 + i), mins: 1 })).sid);
  }
  const ks = [];
  for (let i = 0; i < 600; i++) ks.push((await b.tracker.saveKnowledge(vocab(sids[i % 30], 'term' + i, 'nghĩa ' + i))).knowledgeId);
  for (let i = 0; i < 1500; i++) await b.tracker.recordReview({ knowledgeId: ks[i % ks.length], grade: ['again', 'hard', 'good'][i % 3], reviewId: b.LAC.Util.uuid() });
  const t = Date.now();
  const l = await b.summaries.list();
  const ms = Date.now() - t;
  assert.equal(l.items.length, 30);
  assert.ok(ms < 1500, `list() mất ${ms} ms`);
});
