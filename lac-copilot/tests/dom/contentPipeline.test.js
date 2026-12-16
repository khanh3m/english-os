'use strict';
/*
 * MOCK DOM TEST: content scripts thật (JSDOM) + service worker thật (vm, fake-indexeddb) trên mock fixtures.
 * KHÔNG phải kiểm thử trên STUDY4 thật.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS, META } = require('../helpers/fixtures.js');

const SENTINEL = /SECRET_/;

async function boot({ consent = true, settings = {} } = {}) {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  if (consent) await b.consent(settings);
  return b;
}
const types = async (b) => (await b.all('events')).sort((x, y) => x.globalSeq - y.globalSeq).map((e) => e.eventType);
const examSessions = async (b) => (await b.all('sessions')).filter((s) => s.kind === 'EXAM');
function clickEl(win, el) {
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}
function answer(win, radio) {
  // mô phỏng người dùng chọn đáp án (do NGƯỜI DÙNG, không phải LAC)
  radio.checked = true;
  radio.dispatchEvent(new win.Event('change', { bubbles: true }));
}

test('chưa đồng ý theo dõi → không lưu bất kỳ dữ liệu học tập nào; mascot vẫn hiện', async () => {
  const b = await boot({ consent: false });
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  answer(t.win, t.win.document.querySelector('input[data-type="question-answer"]'));
  await b.idle(200);
  assert.equal((await b.all('sessions')).length, 0);
  assert.equal((await b.all('events')).length, 0);
  assert.ok(t.win.document.getElementById('lac-copilot-mascot-host'));
  await b.shutdown();
});

test('trang làm bài: chọn đáp án, đổi Part, đánh dấu câu → event + tiến độ (không lưu lựa chọn)', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  const d = t.win.document;
  const radios = d.querySelectorAll('input[data-type="question-answer"]');
  answer(t.win, radios[1]); // câu 1 chọn B
  answer(t.win, radios[4]); // câu 2 chọn A
  clickEl(t.win, d.getElementById('pills-19046-tab'));
  clickEl(t.win, d.querySelectorAll('.question-number[data-markable]')[3]);
  await b.idle(500);
  const ty = await types(b);
  assert.deepEqual(ty.filter((x) => x === 'QUESTION_ANSWERED').length, 2);
  assert.ok(ty.includes('PART_CHANGED'));
  assert.ok(ty.includes('QUESTION_MARKED'));
  const [s] = await examSessions(b);
  assert.equal(s.progress.answeredCount, 2);
  assert.equal(s.progress.totalQuestions, 6);
  assert.equal(s.progress.markedCount, 1);
  assert.equal(s.currentPart, 'Part 5');
  const evs = await b.all('events');
  const ans = evs.find((e) => e.eventType === 'QUESTION_ANSWERED');
  assert.deepEqual(Object.keys(ans.payload).sort(), ['answeredCount', 'isChange', 'partLabel', 'qid', 'questionNumber', 'totalQuestions']);
  assert.ok(!JSON.stringify(evs).includes('"B"'), 'không lưu giá trị lựa chọn');
  await b.shutdown();
});

test('nộp bài rồi HỦY hộp xác nhận → SUBMIT_INTENT + SUBMIT_CANCELED, không có EXAM_SUBMITTED', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  const d = t.win.document;
  clickEl(t.win, d.getElementById('submit-test'));
  await sleep(100);
  const dlg = d.querySelector('dialog.test-confirmation');
  assert.ok(dlg, 'hộp xác nhận mock đã mở');
  clickEl(t.win, dlg.querySelector('[data-act="cancel"]'));
  await b.idle(2000);
  const ty = await types(b);
  assert.ok(ty.includes('SUBMIT_INTENT'));
  assert.ok(ty.includes('SUBMIT_DIALOG_OPENED'));
  assert.ok(ty.includes('SUBMIT_CANCELED'));
  assert.ok(!ty.includes('EXAM_SUBMITTED'));
  assert.equal((await examSessions(b))[0].status, 'ACTIVE');
  await b.shutdown();
});

test('nộp bài → điều hướng → trang kết quả mới cùng tab → EXAM_SUBMITTED, phiên COMPLETED', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 3 });
  const d = t.win.document;
  answer(t.win, d.querySelector('input[data-type="question-answer"]'));
  clickEl(t.win, d.getElementById('submit-test'));
  await sleep(100);
  clickEl(t.win, d.querySelector('dialog.test-confirmation [data-act="ok"]'));
  t.win.dispatchEvent(new t.win.Event('beforeunload'));
  await b.idle(150);
  // trình duyệt điều hướng sang trang kết quả (POST /finish/ → 302) ở CÙNG tab
  await b.open({ url: URLS.result('50000001'), fixture: 'result-practice', resultId: '50000001', tabId: 3, referrer: URLS.examPractice });
  await b.idle(300);
  const ty = await types(b);
  assert.ok(ty.includes('SUBMIT_NAVIGATION'));
  assert.ok(ty.includes('EXAM_SUBMITTED'));
  const [s] = await examSessions(b);
  assert.equal(s.status, 'COMPLETED');
  assert.equal(s.resultId, '50000001');
  const r = await b.db.get('results', '50000001');
  assert.equal(r.origin, 'submitted');
  assert.equal(r.summaryStatus, 'not_collected', 'thu thập kết quả mặc định TẮT');
  // mascot ăn mừng nhẹ, tab state cập nhật
  await b.shutdown();
});

test('bật tính năng thử nghiệm thu thập kết quả → tóm tắt kết quả + tag, không có đáp án/lời giải', async () => {
  const b = await boot({ settings: { features: { collectResultSummary: true, collectTagStats: true, collectReviewStatus: true } } });
  await b.open({ url: URLS.result('50000002'), fixture: 'result-practice', resultId: '50000002' });
  await b.open({ url: URLS.review('50000002'), fixture: 'review-practice', resultId: '50000002' });
  await b.idle(300);
  const r = await b.db.get('results', '50000002');
  assert.equal(r.summaryStatus, 'collected');
  assert.equal(r.summary.correctCount, 3);
  assert.equal(r.summary.skippedCount, 3);
  assert.equal(r.tagStats.groups[0].rows.length, 2);
  assert.equal(r.questionStatuses.total, 6);
  assert.ok(!SENTINEL.test(await b.dumpEverything()));
  await b.shutdown();
});

test('reload trang làm bài (cùng tab) → tiếp tục đúng phiên; mở ở tab thứ 2 → phiên song song', async () => {
  const b = await boot();
  await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
  await b.idle();
  await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1, navType: 'reload' });
  await b.idle();
  let ex = await examSessions(b);
  assert.equal(ex.length, 1);
  assert.equal(ex[0].reloadCount, 1);
  await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 2 });
  await b.idle();
  ex = await examSessions(b);
  assert.equal(ex.length, 2);
  assert.ok(ex.some((s) => s.concurrentWith.length === 1));
  await b.shutdown();
});

test('nút Khôi phục của STUDY4 (gán checked bằng JS, không phát change) → đếm lại tiến độ', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  clickEl(t.win, t.win.document.getElementById('restore-test-btn'));
  await b.idle(1400);
  const ty = await types(b);
  assert.ok(ty.includes('STUDY4_RESTORE_CLICKED'));
  assert.ok(ty.includes('PROGRESS_RECOUNTED'));
  assert.equal((await examSessions(b))[0].progress.answeredCount, 2);
  await b.shutdown();
});

test('trang đăng nhập / 404 / thiếu selector: không tạo phiên làm bài, không lỗi trang', async () => {
  const b = await boot();
  await b.open({ url: URLS.login, fixture: 'login' });
  await b.open({ url: URLS.result('123'), fixture: 'error-404' });
  await b.open({ url: URLS.examFull, fixture: 'exam-logged-out' });
  const t = await b.open({ url: 'https://study4.com/tests/900002/practice/?part=1', fixture: 'exam-missing-selectors' });
  await b.idle(200);
  const ex = await examSessions(b);
  assert.ok(ex.every((s) => s.testId === '900002'), 'login/404 không tạo phiên');
  const health = await b._toContent(t.id, { type: 'LAC_RUN_HEALTH_CHECK' });
  assert.equal(health.ok, true);
  assert.ok(health.health.missingRequired.includes('exam.questionWrapper'));
  if (ex.length) assert.equal(ex[0].progress.totalQuestions, null, 'không biết → null, không phải 0');
  assert.equal(b.lastPageError, undefined);
  await b.shutdown();
});

test('toeic-v2: phiên VISIT chỉ ghi thời gian, examStarted = null', async () => {
  const b = await boot();
  await b.open({ url: URLS.examV2, fixture: 'exam-full-v2' });
  await b.idle();
  const [s] = await b.all('sessions');
  assert.equal(s.kind, 'VISIT');
  assert.equal(s.examStarted, null);
  await b.shutdown();
});

test('service worker bị dừng: event nằm trong outbox, SW khởi động lại tự gom → không mất, không trùng', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  await b.idle();
  await b.stopServiceWorker();
  const d = t.win.document;
  answer(t.win, d.querySelectorAll('input[data-type="question-answer"]')[0]);
  clickEl(t.win, d.getElementById('pills-19046-tab'));
  await sleep(300);
  const outbox = [...b.local._data.keys()].filter((k) => k.startsWith('outbox:'));
  assert.equal(outbox.length, 1);
  assert.ok(b.local._data.get(outbox[0]).events.length >= 2);
  b.startServiceWorker(); // khởi động lại trên cùng IndexedDB + storage
  await b.idle(400);
  let ty = await types(b);
  assert.equal(ty.filter((x) => x === 'QUESTION_ANSWERED').length, 1);
  assert.equal(ty.filter((x) => x === 'PART_CHANGED').length, 1);
  // content script thử gửi lại (retry) → bị nhận diện trùng, không nhân đôi
  await sleep(1300);
  ty = await types(b);
  assert.equal(ty.filter((x) => x === 'QUESTION_ANSWERED').length, 1);
  await b.shutdown();
});

test('tạm dừng theo dõi → dừng ghi; bật lại → instance mới (resume_after_pause)', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  await b.idle();
  await b.sendFromExtensionPage({ type: 'LAC_UPDATE_SETTINGS', patch: { trackingPaused: true } });
  await b.idle(200);
  const before = (await b.all('events')).length;
  answer(t.win, t.win.document.querySelector('input[data-type="question-answer"]'));
  await b.idle(300);
  assert.equal((await b.all('events')).length, before);
  await b.sendFromExtensionPage({ type: 'LAC_UPDATE_SETTINGS', patch: { trackingPaused: false } });
  await b.idle(300);
  const enters = (await b.all('events')).filter((e) => e.eventType === 'PAGE_ENTERED');
  assert.equal(enters.length, 2);
  assert.ok(enters.some((e) => e.payload.navType === 'resume_after_pause'));
  await b.shutdown();
});

test('đóng tab → phiên INTERRUPTED; side panel nhận dữ liệu qua GET_TAB_VIEW / GET_OVERVIEW', async () => {
  const b = await boot();
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  await b.idle();
  const v = await b.sendFromExtensionPage({ type: 'LAC_GET_TAB_VIEW', tabId: t.id });
  assert.equal(v.ok, true);
  assert.equal(v.view.mode, 'exam');
  const ov = await b.sendFromExtensionPage({ type: 'LAC_GET_OVERVIEW' });
  assert.equal(ov.ok, true);
  await b.closeTab(t.id);
  await b.idle(200);
  assert.equal((await examSessions(b))[0].status, 'INTERRUPTED');
  await b.shutdown();
});

test('bảo mật router: trang web lạ không gửi được lệnh; content script không gọi được lệnh dành cho side panel', async () => {
  const b = await boot();
  const evil = await b._toServiceWorker({ type: 'LAC_EXPORT' }, { id: 'x', url: 'https://evil.example/', tab: { id: 9, url: 'https://evil.example/' } });
  assert.equal(evil.error, 'forbidden_sender');
  const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  const r = await t.win.chrome.runtime.sendMessage({ type: 'LAC_CLEAR_ALL' });
  assert.equal(r.error, 'extension_only');
  const r2 = await t.win.chrome.runtime.sendMessage({ type: 'LAC_UPDATE_SETTINGS', patch: { features: { collectTagStats: true } } });
  assert.equal(r2.error, 'extension_only');
  await b.shutdown();
});

test('xuất, xem và xóa dữ liệu cục bộ', async () => {
  const b = await boot();
  await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
  await b.idle();
  const ex = await b.sendFromExtensionPage({ type: 'LAC_EXPORT' });
  assert.equal(ex.bundle.format, 'lac-copilot-export');
  assert.ok(ex.bundle.data.events.length >= 2);
  const c = await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
  assert.equal(c.ok, true);
  assert.equal((await b.all('events')).length, 0);
  const imp = await b.sendFromExtensionPage({ type: 'LAC_IMPORT', text: JSON.stringify(ex.bundle) });
  assert.equal(imp.counts.events, ex.bundle.data.events.length);
  await b.shutdown();
});

test('QUÉT RÒ RỈ: sau toàn bộ luồng (cả tính năng thử nghiệm bật), không có chuỗi SECRET_* nào trong dữ liệu LAC', async () => {
  const b = await boot({ settings: { features: { collectResultSummary: true, collectTagStats: true, collectReviewStatus: true } } });
  const t = await b.open({ url: URLS.examFull, fixture: 'exam-full', tabId: 4 });
  const d = t.win.document;
  for (const r of [...d.querySelectorAll('input[data-type="question-answer"]')].filter((_, i) => i % 4 === 2)) answer(t.win, r);
  for (const a of d.querySelectorAll('#pills-tab a')) clickEl(t.win, a);
  clickEl(t.win, d.querySelector('.question-number[data-markable]'));
  d.querySelector('audio') && d.querySelector('audio').dispatchEvent(new t.win.Event('play'));
  clickEl(t.win, d.getElementById('submit-test'));
  await sleep(80);
  clickEl(t.win, d.querySelector('dialog.test-confirmation [data-act="ok"]'));
  await b.idle(200);
  await b.open({ url: URLS.result('50000009'), fixture: 'result-practice', resultId: '50000009', tabId: 4, referrer: URLS.examFull });
  const rv = await b.open({ url: URLS.review('50000009'), fixture: 'review-practice', resultId: '50000009', tabId: 4 });
  for (const a of rv.win.document.querySelectorAll('a[data-toggle="collapse"]')) clickEl(rv.win, a);
  await b.idle(500);
  const dump = await b.dumpEverything();
  for (const s of META.sentinels) assert.ok(!dump.includes(s), `rò rỉ ${s}`);
  assert.ok(!/csrfmiddlewaretoken|SECRET_UID|profile/i.test(dump));
  const health = await b._toContent(rv.id, { type: 'LAC_RUN_HEALTH_CHECK' });
  assert.ok(!SENTINEL.test(JSON.stringify(health)));
  const diag = await b.sendFromExtensionPage({ type: 'LAC_GET_DIAGNOSTICS', tabId: rv.id });
  assert.ok(!SENTINEL.test(JSON.stringify(diag)));
  await b.shutdown();
});
