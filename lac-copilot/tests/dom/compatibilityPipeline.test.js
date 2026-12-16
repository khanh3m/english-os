'use strict';
/*
 * v0.2.0 — Compatibility Engine trong luồng thật: content scripts (JSDOM) + service worker (vm, fake-indexeddb).
 * MOCK DOM TEST — fixture IELTS chỉ là biến thể đổi tiêu đề của mock TOEIC, KHÔNG phải DOM IELTS thật của STUDY4.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS } = require('../helpers/fixtures.js');

async function boot(settings = {}) {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  await b.consent(settings);
  return b;
}
const ielts = (h) => h.replace(/Mock TOEIC Test A/g, 'Mock IELTS Listening Test A');
const tabState = (b, id) => b.session._data.get('tab:' + id) || {};
function answer(win, radio) {
  radio.checked = true;
  radio.dispatchEvent(new win.Event('change', { bubbles: true }));
}

test('TOEIC mock: phiên lưu compat SUPPORTED; tab state có pageState + capabilities cho side panel', async () => {
  const b = await boot();
  try {
    await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    await b.idle(250);
    const [s] = (await b.all('sessions')).filter((x) => x.kind === 'EXAM');
    assert.deepEqual(s.compat, { examFamily: 'TOEIC', section: null, layoutFamily: 'TOEIC_DEFAULT', supportLevel: 'SUPPORTED', source: 'detection' });
    const ts = tabState(b, 1);
    assert.equal(ts.detection.compat.pageState, 'PRACTICE_EXAM');
    assert.equal(ts.detection.compat.capabilities.progressCount.available, true);
    const entered = (await b.all('events')).find((e) => e.eventType === 'PAGE_ENTERED');
    assert.equal(entered.payload.detection.compat.supportLevel, 'SUPPORTED');
  } finally {
    await b.shutdown();
  }
});

test('IELTS (biến thể mock): chỉ đo thời gian, KHÔNG đếm câu/đánh dấu, KHÔNG ghi từng câu trả lời', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1, transform: ielts });
    answer(t.win, t.win.document.querySelector('input[data-type="question-answer"]'));
    await b.idle(300);
    const [s] = (await b.all('sessions')).filter((x) => x.kind === 'EXAM');
    assert.equal(s.compat.examFamily, 'IELTS');
    assert.equal(s.compat.supportLevel, 'UNVERIFIED');
    assert.equal(s.progress.totalQuestions, null);
    assert.equal(s.progress.answeredCount, null);
    const evs = await b.all('events');
    assert.equal(evs.filter((e) => e.eventType === 'QUESTION_ANSWERED').length, 0);
    assert.ok(evs.some((e) => e.eventType === 'PAGE_ENTERED'));
    assert.ok(s.time, 'vẫn có thống kê thời gian');
  } finally {
    await b.shutdown();
  }
});

test('IELTS trang kết quả: bật tính năng thử nghiệm cũng KHÔNG đọc số liệu (không áp cấu trúc TOEIC)', async () => {
  const b = await boot({ features: { collectResultSummary: true, collectTagStats: true } });
  try {
    await b.open({ url: URLS.result('50000003'), fixture: 'result-practice', resultId: '50000003', transform: ielts });
    await b.idle(300);
    const r = await b.db.get('results', '50000003');
    assert.ok(r, 'vẫn ghi nhận đã xem kết quả');
    assert.notEqual(r.summaryStatus, 'collected');
    assert.equal(r.tagStats, null);
  } finally {
    await b.shutdown();
  }
});

test('DOM hiển thị CHẬM: lúc đầu UNKNOWN (không theo dõi), khi form xuất hiện → nhận diện lại và bắt đầu phiên', async () => {
  const b = await boot();
  try {
    // form.test-form chưa có class lúc document_idle (mô phỏng render chậm)
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1, transform: (h) => h.replace('class="test-form"', 'class="test-form-pending"') });
    await b.idle(150);
    assert.equal(tabState(b, 1).pageType, 'UNKNOWN');
    assert.equal((await b.all('sessions')).length, 0, 'không coi là đang làm bài chỉ vì URL');
    t.win.document.querySelector('.test-form-pending').className = 'test-form';
    await sleep(1700); // lần thử lại thứ 2 (1.5 giây)
    await b.idle(200);
    const ts = tabState(b, 1);
    assert.equal(ts.pageType, 'EXAM_PRACTICE');
    assert.ok(ts.detection.evidence.some((e) => /^redetect:/.test(e)));
    const sessions = (await b.all('sessions')).filter((x) => x.kind === 'EXAM');
    assert.equal(sessions.length, 1);
    const entered = (await b.all('events')).filter((e) => e.eventType === 'PAGE_ENTERED');
    assert.equal(entered.length, 1);
    assert.equal(entered[0].payload.navType, 'navigate', 'giữ navType gốc');
  } finally {
    await b.shutdown();
  }
});

test('DOM không bao giờ xuất hiện → dừng thử lại sau 5 lần, không tạo phiên', async () => {
  const b = await boot();
  try {
    await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1, transform: (h) => h.replace('class="test-form"', 'class="x"') });
    await sleep(1800);
    await b.idle(100);
    assert.equal((await b.all('sessions')).length, 0);
    assert.equal(tabState(b, 1).pageType, 'UNKNOWN');
  } finally {
    await b.shutdown();
  }
});

test('chuyển trang mềm (History API, không tải lại) → kết thúc instance cũ (PAGE_LEFT soft_navigation), nhận diện trang mới', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    await b.idle(200);
    // đổi #hash (tab Part) → KHÔNG được coi là chuyển trang
    t.win.history.pushState({}, '', t.win.location.pathname + t.win.location.search + '#partcontent-19046');
    t.win.dispatchEvent(new t.win.PopStateEvent('popstate'));
    await b.idle(150);
    assert.equal((await b.all('events')).filter((e) => e.eventType === 'PAGE_LEFT').length, 0);
    // đổi pathname sang route khác → kết thúc phiên trang cũ
    t.win.history.pushState({}, '', '/tests/');
    t.win.dispatchEvent(new t.win.PopStateEvent('popstate'));
    await b.idle(250);
    const left = (await b.all('events')).filter((e) => e.eventType === 'PAGE_LEFT');
    assert.equal(left.length, 1);
    assert.equal(left[0].payload.reason, 'soft_navigation');
    assert.equal(tabState(b, 1).pageType, 'TEST_LIST');
  } finally {
    await b.shutdown();
  }
});

test('bảo mật router v0.2.0: content script CHỈ gửi được HELLO/EVENTS/TAB_STATE/OPEN_SIDE_PANEL/PING', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    for (const type of ['LAC_EXPORT', 'LAC_GET_OVERVIEW', 'LAC_LIST_KNOWLEDGE', 'LAC_GET_DIAGNOSTICS', 'LAC_GET_TAB_VIEW', 'LAC_GET_SETTINGS', 'LAC_VALIDATE_DATA', 'LAC_SYNC_NOW', 'LAC_RUN_HEALTH_CHECK', 'LAC_SAVE_KNOWLEDGE']) {
      const r = await t.win.chrome.runtime.sendMessage({ type });
      assert.equal(r.error, 'extension_only', type);
    }
    assert.equal((await t.win.chrome.runtime.sendMessage({ type: 'LAC_PING' })).ok, true);
    // tab state quá lớn → bị bỏ, không ghi vào storage.session
    const big = { pageType: 'X'.repeat(70 * 1024) };
    await t.win.chrome.runtime.sendMessage({ type: 'LAC_TAB_STATE', patch: { detection: big, mood: 'focus' } });
    const ts = tabState(b, 1);
    assert.notEqual(ts.detection && ts.detection.pageType && ts.detection.pageType.length, 70 * 1024);
    assert.equal(ts.mood, 'focus');
    // trang extension vẫn dùng được
    const v = await b.sendFromExtensionPage({ type: 'LAC_VALIDATE_DATA' });
    assert.equal(v.ok, true);
    assert.equal(v.valid, true);
    assert.ok(v.counts.sessions >= 1);
  } finally {
    await b.shutdown();
  }
});
