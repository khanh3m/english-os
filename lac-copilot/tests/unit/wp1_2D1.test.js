'use strict';
/*
 * WP1.2 nhóm D1 — Extension & lưu trữ cục bộ. Mỗi test tái hiện MỘT finding độc lập (IDA-01/02/03) bằng dữ liệu tổng hợp,
 * viết riêng (không chép probe của Antigravity). Trên mã f64d572 các test này thất bại; sau sửa phải đạt.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { backend, page, EXAM_DET, loadAll, ROOT, SRC, IDBFactory, clock } = require('../helpers/env.js');

const LAC = loadAll();
require(path.join(SRC, 'content', 'domObserver.js'));
require(path.join(SRC, 'content', 'pageMonitor.js'));
const C = LAC.Constants;
const U = LAC.Util;
const MIN = 60000;

const setup = (opts) => {
  const b = backend(opts);
  return { ...b, ET: C.EventType, PT: C.PageType };
};
const exam = (b, { detection, ...opts } = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET, ...(detection || {}) } });
const resultPage = (b, resultId, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.RESULT, resultId, detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' }, ...opts });
const examSessions = async (b) => (await b.db.getAll('sessions')).filter((s) => s.kind === 'EXAM');

// ------------------------------------------------------------------ IDA-02-002 — vòng đời IndexedDB
test('IDA-02-002: sau onversionchange (ngữ cảnh khác xoá/nâng cấp DB) kết nối được đóng và mở lại, ghi tiếp không kẹt InvalidStateError', async () => {
  const factory = new IDBFactory();
  const db = new LAC.Db(factory, 'wp12-vc-' + Date.now());
  await db.write([{ store: 'meta', type: 'put', value: { key: 'a', v: 1 } }]);
  // Ngữ cảnh khác yêu cầu xoá DB: kết nối cũ PHẢI nhường (đóng), nếu không lệnh xoá bị chặn mãi.
  const del = await new Promise((resolve) => {
    const r = factory.deleteDatabase(db.name);
    r.onsuccess = () => resolve('deleted');
    r.onerror = () => resolve('error');
    r.onblocked = () => setTimeout(() => resolve('blocked'), 50);
  });
  assert.equal(del, 'deleted', 'kết nối cũ phải đóng khi có versionchange');
  // Ghi tiếp: tự mở lại kết nối mới (DB trống sau khi bị xoá ở ngữ cảnh kia).
  await db.write([{ store: 'meta', type: 'put', value: { key: 'b', v: 2 } }]);
  assert.deepEqual(await db.get('meta', 'b'), { key: 'b', v: 2 });
  assert.equal(await db.get('meta', 'a'), undefined);
});

test('IDA-02-002: handle bị đóng bất ngờ (onversionchange gọi trực tiếp) → thao tác kế tiếp tự mở lại, không lỗi vĩnh viễn', async () => {
  const db = new LAC.Db(new IDBFactory(), 'wp12-vc2-' + Date.now());
  const h = await db.open();
  await db.write([{ store: 'meta', type: 'put', value: { key: 'x', v: 1 } }]);
  h.onversionchange({ oldVersion: 3, newVersion: 4 });
  await db.write([{ store: 'meta', type: 'put', value: { key: 'y', v: 2 } }]);
  assert.equal((await db.get('meta', 'x')).v, 1);
  assert.equal((await db.get('meta', 'y')).v, 2);
  // handle đóng mà không qua onversionchange (Chrome đóng vì lý do khác) → _tx thử lại đúng 1 lần
  const h2 = await db.open();
  h2.close();
  assert.equal(await db.count('meta'), 2);
});

test('IDA-02-002: AuthStore cũng mở lại sau onversionchange và update() tuần tự theo khoá', async () => {
  const store = new LAC.AuthStore(new IDBFactory(), 'wp12-auth-' + Date.now());
  const h = await store.open();
  h.onversionchange({});
  await Promise.all(Array.from({ length: 20 }, () => store.update('counter', (v) => ({ n: ((v && v.n) || 0) + 1 }), null)));
  assert.equal((await store.get('counter')).n, 20, '20 cập nhật đồng thời không mất lần nào');
});

// ------------------------------------------------------------------ IDA-02-003 — mất cập nhật đồng thời
test('IDA-02-003: 10 lỗi chẩn đoán ghi đồng thời đều được lưu; updateSettings đồng thời không ghi đè nhau', async () => {
  const b = setup();
  const diag = new LAC.Diagnostics({ storage: b.storage, queue: b.queue, sync: null, selectorVersion: 'x', migrations: null });
  await Promise.all(Array.from({ length: 10 }, (_, i) => diag.recordError('probe-' + i, new Error('loi ' + i))));
  const d = await b.storage.getDiagnostics();
  const ctx = (d.errors || []).map((e) => e.context || e.where || e.ctx || JSON.stringify(e));
  for (let i = 0; i < 10; i++) assert.ok(ctx.some((c) => String(c).includes('probe-' + i)), 'mất lỗi probe-' + i);

  await Promise.all([
    b.storage.updateSettings({ features: { collectTagStats: true } }),
    b.storage.updateSettings({ time: { heartbeatSec: 77 } }),
    b.storage.updateSettings({ theme: 'dark' }),
  ]);
  const s = await b.storage.getSettings();
  assert.equal(s.features.collectTagStats, true);
  assert.equal(s.features.aiAssist, false, 'aiAssist luôn bị khoá false');
  assert.equal(s.time.heartbeatSec, 77);
  assert.equal(s.theme, 'dark');
});

test('IDA-02-003: setTabState đồng thời cùng tab gộp đủ các trường; lỗi một lần cập nhật không chặn lần sau', async () => {
  const b = setup();
  await Promise.all([b.storage.setTabState(5, { health: 'ok' }), b.storage.setTabState(5, { mood: 'happy' }), b.storage.setTabState(5, { live: true })]);
  const t = await b.storage.getTabState(5);
  assert.equal(t.health, 'ok');
  assert.equal(t.mood, 'happy');
  assert.equal(t.live, true);
  await assert.rejects(b.storage._withLock(['settings'], async () => {
    throw new Error('boom');
  }));
  const s = await b.storage.updateSettings({ theme: 'light' });
  assert.equal(s.theme, 'light');
});

// ------------------------------------------------------------------ IDA-02-004 — làm sạch chẩn đoán
test('IDA-02-004: scrubSensitive che email Unicode, giá trị có khoảng trắng trong ngoặc, x-api-key, cookie, set-cookie, csrf', () => {
  const cases = [
    ['lỗi cho nguyễn.khánh@ví-dụ.vn', ['nguyễn', 'khánh']],
    ['{"password": "mat khau co cach", "ok": 1}', ['mat khau', 'co cach']],
    ["{'secret': 'gia tri bi mat'}", ['gia tri']],
    ['x-api-key: sk_synth_123456; cookie: sessionid=synth999', ['sk_synth_123456', 'synth999']],
    ['set-cookie: csrftoken=SYNTHCSRF; Path=/', ['SYNTHCSRF']],
    ['csrfmiddlewaretoken=SYNTHMW&x=1', ['SYNTHMW']],
  ];
  for (const [input, secrets] of cases) {
    const out = U.scrubSensitive(input);
    for (const sec of secrets) assert.ok(!out.includes(sec), `${input} → ${out}`);
    assert.equal(U.scrubSensitive(out), out, 'idempotent');
  }
  // không làm hỏng chuỗi chẩn đoán bình thường
  assert.equal(U.scrubSensitive('event_conflict invalid_field:timestamp HTTP 401'), 'event_conflict invalid_field:timestamp HTTP 401');
});

// ------------------------------------------------------------------ IDA-02-005 — ts cực trị
test('IDA-02-005: EventQueue.build với ts hữu hạn nhưng ngoài miền (1e16, -1, 1e20) không ném RangeError, dùng giờ hiện tại', () => {
  const now = clock();
  const q = new LAC.EventQueue({ db: null, now });
  for (const ts of [1e16, -1, 1e20, 4102444800000]) {
    const rec = q.build({ eventId: U.uuid(), eventType: 'PAGE_ENTERED', ts }, { sessionId: U.uuid(), sequence: 1, globalSeq: 1, selectorVersion: 'x' });
    assert.equal(rec.ts, now());
    assert.equal(rec.timestamp, new Date(now()).toISOString());
  }
  const ok = q.build({ eventId: U.uuid(), eventType: 'PAGE_ENTERED', ts: now() - 5000 }, { sessionId: U.uuid(), sequence: 1, globalSeq: 1, selectorVersion: 'x' });
  assert.equal(ok.ts, now() - 5000, 'ts hợp lệ giữ nguyên');
});

// ------------------------------------------------------------------ IDA-02-006 — deepMerge
test('IDA-02-006: deepMerge bỏ qua __proto__/constructor/prototype từ JSON không tin cậy', () => {
  const patch = JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"x":1}},"features":{"aiAssist":false,"__proto__":{"y":1}}}');
  const out = U.deepMerge({ features: { aiAssist: true } }, patch);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
  assert.equal(out.polluted, undefined);
  assert.equal(Object.getPrototypeOf(out.features), Object.prototype);
  assert.equal(out.features.y, undefined);
  assert.equal(out.features.aiAssist, false);
  assert.equal({}.polluted, undefined);
});

// ------------------------------------------------------------------ IDA-02-007 — cổng khởi động service worker (tĩnh + hành vi trong E2E)
test('IDA-02-007: GET_TAB_VIEW / GET_OVERVIEW / LIST_KNOWLEDGE chờ bootReady (phần cục bộ của boot) trước khi đọc', () => {
  const src = fs.readFileSync(path.join(SRC, 'background', 'service-worker.js'), 'utf8');
  for (const t of ['GET_TAB_VIEW', 'GET_OVERVIEW', 'LIST_KNOWLEDGE']) {
    const i = src.indexOf(`case M.${t}`);
    assert.ok(i > 0, t);
    const body = src.slice(i, i + 200);
    assert.match(body, /await bootReady;/, `${t} phải await bootReady`);
  }
  assert.match(src, /bootReady = local\.catch\(/, 'bootReady được gán từ phần exclusive của boot, lỗi không làm kẹt đọc');
});

// ------------------------------------------------------------------ IDA-03-001 — testData lan xuống bản ghi con
async function recordExamWithChildren(b) {
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(2000);
  await b.tracker.ingest([resultPage(b, '41000500').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const [es] = await examSessions(b);
  await b.tracker.saveNote({ sessionId: es.sessionId, text: 'ghi chú tổng hợp' });
  await b.tracker.saveReviewItem({ sessionId: es.sessionId, resultId: '41000500', questionNumber: 3, status: 'todo' });
  return es;
}

test('IDA-03-001: flagTestData(true) lan cờ tới event/ghi chú/mục ôn/kết quả; bản xuất không gồm dữ liệu thử nghiệm nhập lại được', async () => {
  const b = setup();
  const es = await recordExamWithChildren(b);
  await b.tracker.flagTestData({ sessionId: es.sessionId, testData: true });
  for (const store of ['events', 'notes', 'reviewItems']) {
    const rows = await b.db.getAllByIndex(store, 'bySession', es.sessionId);
    assert.ok(rows.length > 0, store);
    assert.ok(rows.every((r) => r.testData === true), `${store} phải mang testData`);
  }
  assert.equal((await b.db.get('results', '41000500')).testData, true);

  const bundle = await LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: 'x', includeTestData: false });
  assert.equal(bundle.data.sessions.filter((s) => s.sessionId === es.sessionId).length, 0);
  assert.equal(bundle.data.events.filter((e) => e.sessionId === es.sessionId).length, 0, 'không có event mồ côi');
  LAC.JsonExport.validateBundle(bundle);
  const clean = setup();
  const counts = await LAC.JsonExport.importBundle({ db: clean.db, bundle });
  assert.ok(counts, 'nhập lại thành công');
});

test('IDA-03-001: gỡ cờ chỉ gỡ bản ghi con được gắn vì phiên; kết quả testData vì lý do khác giữ nguyên', async () => {
  const b = setup();
  const es = await recordExamWithChildren(b);
  await b.tracker.flagTestData({ sessionId: es.sessionId, testData: true });
  // một ghi chú tạo khi phiên đang là testData
  await b.tracker.saveNote({ sessionId: es.sessionId, text: 'ghi chú khi đang test' });
  // kết quả bị gắn testData vì lý do riêng (mô phỏng khảo sát Phase 1)
  const r = await b.db.get('results', '41000500');
  r.testDataReason = 'phase1_survey_result';
  await b.db.write([{ store: 'results', type: 'put', value: r }]);
  await b.tracker.flagTestData({ sessionId: es.sessionId, testData: false });
  for (const store of ['notes', 'reviewItems']) {
    const rows = await b.db.getAllByIndex(store, 'bySession', es.sessionId);
    assert.ok(rows.every((x) => !x.testData), store);
  }
  const evs = await b.db.getAllByIndex('events', 'bySession', es.sessionId);
  assert.ok(evs.every((e) => !e.testData));
  assert.equal((await b.db.get('results', '41000500')).testData, true, 'lý do riêng không bị gỡ');
});

test('IDA-03-001 (phòng thủ lớp 2): dữ liệu cũ đã lệch (phiên testData, event con chưa gắn cờ) vẫn xuất ra file nhất quán', async () => {
  const b = setup();
  const es = await recordExamWithChildren(b);
  const s = await b.db.get('sessions', es.sessionId);
  s.testData = true;
  s.testDataReason = 'user_flag';
  await b.db.write([{ store: 'sessions', type: 'put', value: s }]); // KHÔNG lan cờ — mô phỏng dữ liệu trước WP1.2
  const bundle = await LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: 'x', includeTestData: false });
  for (const k of ['events', 'notes', 'reviewItems', 'results']) {
    assert.equal(bundle.data[k].filter((x) => x.sessionId === es.sessionId).length, 0, k);
    assert.equal(bundle.counts[k], bundle.data[k].length, 'counts khớp data: ' + k);
  }
  const clean = setup();
  await LAC.JsonExport.importBundle({ db: clean.db, bundle });
});

// ------------------------------------------------------------------ IDA-03-002 — kết quả nhập tay
test('IDA-03-002: saveManualResult kiểm tra resultId và testId — không bao giờ ghi Result có testId null', async () => {
  const b = setup();
  await assert.rejects(b.tracker.saveManualResult({ sessionId: null, resultId: 'abc', values: {} }), /invalid_result_id/);
  await assert.rejects(b.tracker.saveManualResult({ sessionId: null, resultId: '1'.repeat(16), values: {} }), /invalid_result_id/);
  await assert.rejects(
    b.tracker.saveManualResult({ sessionId: null, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } }),
    /missing_test_id/
  );
  assert.equal(await b.db.get('results', '999999999'), undefined, 'không ghi gì khi bị từ chối');
  const bundle = await LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: 'x' });
  LAC.JsonExport.validateBundle(bundle);
  // không có resultId: chỉ lưu tóm tắt vào phiên — vẫn hợp lệ
  const ok = await b.tracker.saveManualResult({ sessionId: null, resultId: null, values: { totalQuestions: 10, correctCount: 7, wrongCount: 3 } });
  assert.ok(ok.eventId);
});

test('IDA-03-002: kết quả nhập tay số lớn không chặn bài nộp thật; kết quả cũ hơn mốc thật có bằng chứng mạnh → ứng viên', async () => {
  const b = setup();
  const p0 = exam(b, { testId: '900001' });
  await b.tracker.ingest([p0.enter()], { tabId: 9 });
  const [s0] = await examSessions(b);
  await b.tracker.saveManualResult({ sessionId: s0.sessionId, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } });
  assert.equal((await b.db.get('results', '999999999')).origin, 'manual');
  b.now.add(MIN);
  const p = exam(b);
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(b.ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  b.now.add(2000);
  await b.tracker.ingest([resultPage(b, '500001').enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const es = (await examSessions(b)).find((s) => s.lastTabId === 1);
  assert.equal(es.status, 'COMPLETED', 'kết quả tự nhập không còn là rào chắn');
  assert.equal(es.resultId, '500001');
});

test('IDA-01-003: saveManualResult từ chối số liệu mâu thuẫn; manualSummary phân biệt MISSING / UNDEFINED, không bao giờ > 100%', async () => {
  const b = setup();
  await assert.rejects(b.tracker.saveManualResult({ sessionId: null, values: { totalQuestions: 100, correctCount: 150, wrongCount: 0 } }), /count_exceeds_total/);
  await assert.rejects(b.tracker.saveManualResult({ sessionId: null, values: { totalQuestions: 10, correctCount: 6, wrongCount: 5 } }), /sum_exceeds_total/);
  const FS = C.FieldStatus;
  const partial = LAC.ResultParser.manualSummary({ totalQuestions: 100, correctCount: 10, wrongCount: '', skippedCount: '' });
  assert.equal(partial.fieldStatus.attemptedAccuracy, FS.MISSING);
  const zero = LAC.ResultParser.manualSummary({ totalQuestions: 10, correctCount: 0, wrongCount: 0 });
  assert.equal(zero.fieldStatus.attemptedAccuracy, FS.UNDEFINED);
  const over = LAC.ResultParser.manualSummary({ totalQuestions: 100, correctCount: 150, wrongCount: 0 });
  assert.equal(over.overallAccuracy, null);
  const noTotal = LAC.ResultParser.manualSummary({ correctCount: 5, wrongCount: 5 });
  assert.equal(noTotal.fieldStatus.overallAccuracy, FS.MISSING);
  assert.equal(U.parsePercent('-150%'), null);
  assert.equal(U.parsePercent('100.5%'), null);
  assert.equal(U.parsePercent('0%'), 0);
  assert.equal(U.parsePercent('87,5%'), 87.5);
});

test('IDA-01-003: parseTagStats — class lạ (.incorrect) không bị coi là bỏ trống; câu không class vẫn là unanswered', () => {
  const dom = new JSDOM(`<!doctype html><body><div id="nav-overview"><table class="table table-bordered"><thead><tr><th>Phân loại câu hỏi</th></tr></thead><tbody>
    <tr><td>Tranh tả người</td><td>1</td><td>1</td><td>50%</td><td>
      <a class="result-question-item correct">1</a><a class="result-question-item incorrect">2</a><a class="result-question-item">3</a><a class="result-question-item wrong">4</a>
    </td></tr></tbody></table></div></body>`);
  const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
  const st = LAC.ResultParser.parseTagStats(dom.window.document, reg);
  const qs = (st.groups || []).flatMap((g) => g.rows || []).flatMap((r) => r.questions || []);
  const by = Object.fromEntries(qs.map((q) => [q.questionNumber, q.status]));
  if (qs.length) {
    assert.equal(by[1], 'correct');
    assert.equal(by[2], undefined, 'class lạ → không đoán');
    assert.equal(by[3], 'unanswered');
    assert.equal(by[4], 'wrong');
  }
  // kiểm trực tiếp hàm phân loại (độc lập với selector bảng)
  const mk = (cls) => {
    const a = dom.window.document.createElement('a');
    a.className = cls;
    return a;
  };
  assert.equal(LAC.ResultParser.tagQuestionStatus(mk('result-question-item correct')), 'correct');
  assert.equal(LAC.ResultParser.tagQuestionStatus(mk('result-question-item incorrect')), null);
  assert.equal(LAC.ResultParser.tagQuestionStatus(mk('result-question-item')), 'unanswered');
});

// ------------------------------------------------------------------ IDA-03-003 — đồng hồ lùi
test('IDA-03-003: đồng hồ lùi 10 phút không làm mất 3 phút học và không kéo lệch mốc tương tác', () => {
  const T0 = Date.UTC(2026, 4, 1, 1, 0, 0);
  const acc = new LAC.TimeAccumulator({ startTs: T0, visible: true });
  acc.interaction(T0 + 1000);
  acc.advance(T0 + 60000);
  const before = acc.snapshot();
  const back = T0 - 10 * MIN + 60000;
  acc.interaction(back);
  acc.interaction(back + 20000);
  acc.interaction(back + 40000);
  acc.advance(back + 60000);
  acc.interaction(back + 60000);
  acc.interaction(back + 100000);
  acc.interaction(back + 140000);
  acc.advance(back + 180000);
  const after = acc.snapshot();
  assert.ok(after.estimatedFocusedMs - before.estimatedFocusedMs >= 170000, `mất thời gian: ${after.estimatedFocusedMs - before.estimatedFocusedMs}`);
  assert.ok(acc.lastInteractionTs <= acc.lastTs, 'mốc tương tác không vượt/lệch khỏi lastTs');
  assert.ok(acc.lastTs - acc.lastInteractionTs <= 40000);
  assert.equal(after.intervalsApproximate, true);
  // các danh sách khoảng vẫn sắp xếp, không chồng lấn
  for (const list of [after.focusIntervals, after.visibleIntervals]) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i][0] > list[i - 1][1]);
  }
  // lùi rất nhỏ (≤ 1 s, lệch giữa các nguồn đồng hồ) vẫn bị bỏ qua như cũ
  const acc2 = new LAC.TimeAccumulator({ startTs: T0, visible: true });
  acc2.advance(T0 + 10000);
  acc2.advance(T0 + 9500);
  assert.equal(acc2.lastTs, T0 + 10000);
  assert.equal(acc2.snapshot().intervalsApproximate, false);
});

// ------------------------------------------------------------------ IDA-03-004 — thống kê theo ngày
test('IDA-03-004: phiên 23:45→00:30 được tính là phiên hôm nay; knowledgeCount không gồm testData', async () => {
  const today = new Date(2026, 4, 10, 9, 0, 0).getTime();
  const midnight = new Date(2026, 4, 10).getTime();
  const b = setup({ now: clock(today) });
  const start = midnight - 15 * MIN;
  const end = midnight + 30 * MIN;
  const t = { wallClockMs: 45 * MIN, visibleMs: 45 * MIN, hiddenMs: 0, interactionMs: 45 * MIN, audioMs: 0, idleMs: 0, estimatedFocusedMs: 45 * MIN, suspendedMs: 0, focusIntervals: [[start, end]], visibleIntervals: [[start, end]], intervalsApproximate: false };
  await b.db.write([
    { store: 'sessions', type: 'put', value: { sessionId: 's-mid', kind: 'EXAM', status: 'COMPLETED', startedAt: start, lastSeenAt: end, endedAt: end, testId: '900001', testData: false, instances: { i1: { instanceId: 'i1', time: t } }, time: { visibleMs: 45 * MIN, estimatedFocusedMs: 45 * MIN, audioMs: 0 } } },
    { store: 'knowledge', type: 'put', value: { knowledgeId: 'k-real', reviewState: 'confirmed', testData: false, updatedAt: midnight } },
    { store: 'knowledge', type: 'put', value: { knowledgeId: 'k-test', reviewState: 'confirmed', testData: true, updatedAt: midnight } },
  ]);
  const ov = await LAC.Views.getOverview({ db: b.db, storage: b.storage, queue: b.queue, now: today });
  assert.equal(ov.today.sessions, 1);
  assert.equal(ov.today.uniqueFocusedMs != null ? ov.today.uniqueFocusedMs : ov.learningTime.uniqueFocusedMs, 30 * MIN);
  assert.equal(ov.knowledgeCount != null ? ov.knowledgeCount : ov.today.knowledgeCount, 1);
});

test('IDA-03-004: ngày lùi giờ DST (25 giờ) tính đủ phiên 23:15–23:45 (TZ=America/New_York)', () => {
  const { execFileSync } = require('child_process');
  const code = `
    const { loadAll } = require(${JSON.stringify(path.join(__dirname, '..', 'helpers', 'env.js'))});
    const LAC = loadAll();
    const d = new Date(2026, 10, 1, 23, 50).getTime();
    const s = new Date(2026, 10, 1, 23, 15).getTime(), e = new Date(2026, 10, 1, 23, 45).getTime();
    const ses = [{ startedAt: s, lastSeenAt: e, instances: { a: { time: { focusIntervals: [[s, e]], visibleIntervals: [[s, e]] } } } }];
    const lt = LAC.Views.learningTime(ses, d);
    process.stdout.write(JSON.stringify(lt));`;
  const out = execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ: 'America/New_York' } }).toString();
  const lt = JSON.parse(out);
  assert.ok(lt, 'learningTime trả kết quả');
  assert.equal(lt.uniqueFocusedMs, 30 * MIN);
});

// ------------------------------------------------------------------ IDA-03-005 — SUBMIT_PENDING
test('IDA-03-005: đóng tab khi phiên SUBMIT_PENDING → instance kết thúc, phiên INTERRUPTED, ý định nộp UNRESOLVED', async () => {
  const b = setup();
  const p = exam(b, { tabId: 42 });
  await b.tracker.ingest([p.enter(), p.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' })], { tabId: 42 });
  let [s] = await examSessions(b);
  assert.equal(s.status, 'SUBMIT_PENDING');
  b.now.add(1000);
  await b.tracker.onTabRemoved(42);
  [s] = await examSessions(b);
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'tab_closed');
  assert.ok(Object.values(s.instances).every((i) => i.endedAt));
  assert.ok(s.submit.intents.every((it) => it.outcome !== 'pending'));
});

test('IDA-03-005: mở đề mới trên CÙNG tab khi phiên cũ SUBMIT_PENDING → phiên cũ bị gián đoạn, không có 2 phiên mở trên 1 tab', async () => {
  const b = setup();
  const p1 = exam(b, { tabId: 42 });
  await b.tracker.ingest([p1.enter(), p1.mk(b.ET.SUBMIT_INTENT, { intentId: 'i1' })], { tabId: 42 });
  b.now.add(5000);
  const p2 = exam(b, { tabId: 42 }); // điều hướng mới (navigate) tới cùng đề trên cùng tab
  await b.tracker.ingest([p2.enter()], { tabId: 42 });
  const all = await examSessions(b);
  const open = all.filter((s) => s.lastTabId === 42 && ['ACTIVE', 'SUBMIT_PENDING'].includes(s.status));
  assert.equal(open.length, 1);
  assert.equal(all.length, 2);
  const old = all.find((s) => s.sessionId !== open[0].sessionId);
  assert.equal(old.status, 'INTERRUPTED');
  assert.equal(old.endReason, 'superseded_same_tab');
  assert.ok(old.submit.intents.every((it) => it.outcome === 'unresolved'));
});

// ------------------------------------------------------------------ IDA-01-002 — route thiếu "/" cuối
test('IDA-01-002: route nhận diện đúng cả khi URL không có "/" cuối; không khớp nhầm tiền tố', () => {
  const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
  const PT = C.PageType;
  const det = (p) => LAC.PageDetector.detect({ hostname: 'study4.com', pathname: p, search: '', doc: null, registry: reg });
  assert.equal(det('/tests/900001/practice').route, 'examPractice');
  assert.equal(det('/tests/900001/practice/').route, 'examPractice');
  assert.equal(det('/tests/900001/start').route, 'examFull');
  assert.equal(det('/tests/900001/finish').route, 'examSubmit');
  assert.equal(det('/login').pageType, PT.AUTH);
  assert.equal(det('/login/').pageType, PT.AUTH);
  assert.equal(det('/tests/900001/mock/results/6001/details').route, 'review');
  assert.equal(det('/tests/900001/mock/results/6001/retake').route, 'retake');
  assert.equal(det('/tests/analytics').route, 'analytics');
  assert.equal(det('/my-account').route, 'account');
  // không khớp tiền tố dài hơn
  assert.notEqual(det('/loginx').pageType, PT.AUTH);
  assert.notEqual(det('/tests/900001/practicefoo').route, 'examPractice');
});

// ------------------------------------------------------------------ IDA-01-006 — analytics lỗi/đăng xuất
test('IDA-01-006: /tests/analytics/ có dấu hiệu lỗi 404 → ERROR; đăng xuất → AUTH; bình thường → ANALYTICS', () => {
  const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
  const PT = C.PageType;
  const { html, URLS } = require('../helpers/fixtures.js');
  const run = (fx) => {
    const dom = new JSDOM(html(fx), { url: 'https://study4.com/tests/analytics/' });
    return LAC.PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/analytics/', search: '', doc: dom.window.document, registry: reg });
  };
  assert.equal(run('analytics').pageType, PT.ANALYTICS);
  assert.equal(run('error-404').pageType, PT.ERROR);
  const lo = run('exam-logged-out');
  assert.equal(lo.pageType, PT.AUTH);
  assert.ok(URLS);
});

// ------------------------------------------------------------------ IDA-01-004 / 005 — content script
test('IDA-01-004: partLabelFor với id lạ (chứa ký tự CSS) trả null, không ném SyntaxError', () => {
  const dom = new JSDOM(`<!doctype html><body><ul id="pills-tab"><li><a class="nav-link" href="#partcontent-1">Part 1</a></li></ul>
    <div class="tab-pane active" id='partcontent-1"]'><span id="t1">x</span></div><div class="tab-pane" id="partcontent-1"><span id="t2">y</span></div></body>`);
  const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
  const obs = new LAC.DOMObserver({ registry: reg, doc: dom.window.document, win: dom.window });
  assert.equal(obs.partLabelFor(dom.window.document.getElementById('t1')), null);
  assert.equal(obs.partLabelFor(dom.window.document.getElementById('t2')), 'Part 1');
});

test('IDA-01-005: readTimeLimitMin — value rỗng / thiếu / âm → null; "120" → 120; "0" → 0', () => {
  const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
  const read = (input) => {
    const dom = new JSDOM(`<!doctype html><body><form class="test-form">${input}</form></body>`);
    const pm = new LAC.PageMonitor({
      registry: reg,
      detection: { pageType: C.PageType.EXAM_PRACTICE, testId: '900001' },
      messenger: { instanceId: 'i', nextSeq: () => 1, enqueue: async () => {} },
      settings: {},
      doc: dom.window.document,
      win: dom.window,
    });
    return pm.readTimeLimitMin();
  };
  assert.equal(read('<input name="time_limit" value="">'), null);
  assert.equal(read('<input name="time_limit">'), null);
  assert.equal(read('<input name="time_limit" value="  ">'), null);
  assert.equal(read('<input name="time_limit" value="-5">'), null);
  assert.equal(read('<input name="time_limit" value="120">'), 120);
  assert.equal(read('<input name="time_limit" value="0">'), 0);
});

// ------------------------------------------------------------------ IDA-01-001 — công cụ khảo sát DOM Phase 1
test('IDA-01-001: study4_dom_probe.js không chép value của input ẩn / mật khẩu / email / csrf / token', () => {
  const src = fs.readFileSync(path.join(ROOT, '..', 'study4_dom_probe.js'), 'utf8');
  const dom = new JSDOM(
    `<!doctype html><body><form class="test-form">
      <input type="hidden" name="csrfmiddlewaretoken" value="SYNTH_CSRF_SECRET_1">
      <input type="password" name="pw" value="SYNTH_PASSWORD_2">
      <input type="email" name="mail" value="synth3@example.invalid">
      <input type="text" name="api_key" value="SYNTH_KEY_4">
      <input type="hidden" name="nonsense" value="SYNTH_HIDDEN_5">
      <input type="checkbox" name="part" value="19042">
    </form></body>`,
    { url: 'https://study4.com/tests/900001/practice/', runScripts: 'outside-only' }
  );
  const logs = [];
  dom.window.console.log = (...a) => logs.push(a.join(' '));
  dom.window.console.table = () => {};
  dom.window.copy = (s) => logs.push(String(s));
  let ret;
  try {
    ret = dom.window.eval(src);
  } catch (e) {
    ret = { error: String(e) };
  }
  const out = JSON.stringify(ret || null) + logs.join('\n');
  for (const s of ['SYNTH_CSRF_SECRET_1', 'SYNTH_PASSWORD_2', 'synth3@example.invalid', 'SYNTH_KEY_4', 'SYNTH_HIDDEN_5']) assert.ok(!out.includes(s), 'rò rỉ ' + s);
});
