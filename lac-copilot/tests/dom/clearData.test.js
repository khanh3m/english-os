'use strict';
/*
 * v0.1.1 — Regression tests cho lỗi P2 "Clear Data & Outbox Safety".
 * MOCK DOM TEST: content scripts thật (JSDOM) + service worker thật (vm, fake-indexeddb) trên mock fixtures.
 * Mục tiêu: dữ liệu trước thời điểm xoá KHÔNG BAO GIỜ quay lại, dù tin nhắn đang "bay", outbox ghi muộn,
 * hay service worker khởi động lại.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS } = require('../helpers/fixtures.js');

async function boot() {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  await b.consent();
  return b;
}
function answer(win, radio) {
  radio.checked = true;
  radio.dispatchEvent(new win.Event('change', { bubbles: true }));
}
const radios = (t) => t.win.document.querySelectorAll('input[data-type="question-answer"]');
const outboxKeys = (b) => [...b.local._data.keys()].filter((k) => k.startsWith('outbox:'));

test('tin nhắn EVENTS gửi TRƯỚC khi xoá nhưng tới SW SAU khi xoá → bị bỏ (dropped), không tái xuất hiện', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    await b.idle(200);
    const before = (await b.all('events')).map((e) => e.eventId);
    assert.ok(before.length > 0);
    b.holdEvents();
    answer(t.win, radios(t)[0]);
    await sleep(200);
    const heldIds = b.held.flatMap((h) => h.msg.events.map((e) => e.eventId));
    assert.ok(heldIds.length > 0, 'phải có event đang bay');
    const cleared = await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
    assert.equal(cleared.ok, true);
    assert.equal(cleared.dataEpoch, 1);
    assert.equal((await b.all('events')).length, 0);
    await b.releaseEvents();
    await b.idle(300);
    const after = await b.all('events');
    assert.equal(after.filter((e) => heldIds.includes(e.eventId) || before.includes(e.eventId)).length, 0, 'không event nào trước khi xoá quay lại');
    // chỉ còn phiên MỚI bắt đầu sau khi xoá (navType after_clear), không mang dữ liệu cũ
    const entered = after.filter((e) => e.eventType === 'PAGE_ENTERED');
    assert.ok(entered.every((e) => e.payload.navType === 'after_clear'));
    const [s] = (await b.all('sessions')).filter((x) => x.kind === 'EXAM');
    assert.ok(!s || s.progress.answeredCount === 0 || s.progress.answeredCount === null || s.startedAt >= Date.now() - 5000);
    const diag = b.local._data.get('diagnostics') || {};
    assert.ok((diag.droppedStaleEpoch || 0) >= heldIds.length, 'chẩn đoán ghi nhận số event bị bỏ do epoch cũ');
  } finally {
    await b.shutdown();
  }
});

test('PAGE_ENTERED đang bay đúng lúc xoá (race enqueue/flush ↔ clearAll) → không tạo lại phiên từ trước khi xoá', async () => {
  const b = await boot();
  try {
    b.holdEvents(); // giữ mọi EVENTS từ content (gồm PAGE_ENTERED đầu tiên)
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    await sleep(250);
    const heldIds = b.held.flatMap((h) => h.msg.events.map((e) => e.eventId));
    const heldTypes = b.held.flatMap((h) => h.msg.events.map((e) => e.eventType));
    assert.ok(heldTypes.includes('PAGE_ENTERED'), heldTypes.join(','));
    await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
    await b.releaseEvents();
    await b.idle(400);
    const evs = await b.all('events');
    assert.equal(evs.filter((e) => heldIds.includes(e.eventId)).length, 0, 'event gửi trước khi xoá không được ghi');
    const sessions = await b.all('sessions');
    // chỉ được phép có phiên bắt đầu SAU khi xoá (navType after_clear)
    const entered = evs.filter((e) => e.eventType === 'PAGE_ENTERED');
    assert.ok(entered.every((e) => e.payload.navType === 'after_clear'), JSON.stringify(entered.map((e) => e.payload.navType)));
    assert.ok(sessions.length <= 1);
    void t;
  } finally {
    await b.shutdown();
  }
});

test('outbox ghi trước khi xoá (có PAGE_ENTERED) bị ghi lại muộn + SW khởi động lại → không nhập lại dữ liệu cũ', async () => {
  const b = await boot();
  try {
    b.holdEvents(); // tin nhắn không tới SW → event nằm trong outbox của trang
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    answer(t.win, radios(t)[2]);
    await sleep(250);
    const keys = outboxKeys(b);
    assert.equal(keys.length, 1);
    const stale = U_clone(b.local._data.get(keys[0]));
    assert.ok(stale.events.some((e) => e.eventType === 'PAGE_ENTERED'));
    b.held = []; // các tin nhắn đó bị mất (SW bị Chrome dừng)
    b.holding = false;
    await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
    // race: một lần ghi outbox muộn (trước khi content nhận onChanged) ghi lại outbox cũ SAU khi xoá
    await b.local.set({ [keys[0]]: stale });
    await b.stopServiceWorker();
    b.startServiceWorker(); // boot → drainOutboxes
    await sleep(1500);
    await b.idle(300);
    const ids = new Set(stale.events.map((e) => e.eventId));
    const evs = await b.all('events');
    assert.equal(evs.filter((e) => ids.has(e.eventId)).length, 0, 'outbox trước khi xoá không được nhập lại');
    assert.ok(!b.local._data.has(keys[0]), 'outbox cũ bị dọn');
    assert.ok(!evs.some((e) => e.eventType === 'QUESTION_ANSWERED'), 'câu trả lời trước khi xoá không quay lại');
  } finally {
    await b.shutdown();
  }
});

test('xoá dữ liệu: settings giữ nguyên, không phát PAGE_LEFT giả, dataEpoch tăng và content script nhận epoch mới', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    await b.idle(200);
    const settingsBefore = b.local._data.get('settings');
    await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
    await b.sendFromExtensionPage({ type: 'LAC_CLEAR_ALL' });
    await b.idle(300);
    assert.equal(b.local._data.get('dataEpoch'), 2);
    assert.deepEqual(b.local._data.get('settings'), settingsBefore);
    const evs = await b.all('events');
    assert.ok(!evs.some((e) => e.eventType === 'PAGE_LEFT'), 'xoá dữ liệu không phải là rời trang');
    // event mới sau khi xoá vẫn được ghi (theo dõi tiếp tục từ thời điểm xoá)
    answer(t.win, radios(t)[0]);
    await b.idle(300);
    const after = await b.all('events');
    assert.ok(after.some((e) => e.eventType === 'QUESTION_ANSWERED'));
    const ping = await b._toContent(t.id, { type: 'LAC_PING' });
    assert.ok(ping.ok);
  } finally {
    await b.shutdown();
  }
});

function U_clone(x) {
  return JSON.parse(JSON.stringify(x));
}

test('P2 stale: mở Side Panel (GET_OVERVIEW / GET_TAB_VIEW) tự quét phiên mất tín hiệu — không phụ thuộc alarms (v0.3.0 dùng alarms chỉ cho đồng bộ)', async () => {
  const b = await boot();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    await b.idle(200);
    t.kill(); // trang "chết" đột ngột (Chrome crash), không có PAGE_LEFT
    // đẩy tín hiệu cuối về 3 giờ trước (mô phỏng thời gian trôi)
    const [s0] = (await b.all('sessions')).filter((s) => s.kind === 'EXAM');
    const old = Date.now() - 3 * 3600000;
    s0.lastSeenAt = old;
    for (const i of Object.values(s0.instances)) i.lastSeenAt = old;
    await b.db.write([{ store: 'sessions', type: 'put', value: s0 }]);
    // SW KHÔNG khởi động lại: lần quét khi boot đã qua; giả lập đã quá 60 giây kể từ lần quét trước.
    const before = b.sw.api.sweepState.count;
    b.sw.api.sweepState.lastAt = Date.now() - 61000;
    const ov = await b.sendFromExtensionPage({ type: 'LAC_GET_OVERVIEW' });
    assert.equal(b.sw.api.sweepState.count, before + 1, 'mở Side Panel kích hoạt quét');
    // trong vòng 60 giây không quét lại (giới hạn tần suất)
    await b.sendFromExtensionPage({ type: 'LAC_GET_TAB_VIEW', tabId: t.id });
    assert.equal(b.sw.api.sweepState.count, before + 1);
    assert.equal(ov.ok, true);
    const [s] = (await b.all('sessions')).filter((x) => x.kind === 'EXAM');
    assert.equal(s.status, 'INTERRUPTED');
    assert.equal(s.endReason, 'stale');
    assert.equal(s.endedAt, old);
    assert.equal(ov.overview.recent.find((r) => r.sessionId === s.sessionId).liveness, 'STALE');
    // v0.3.0: quyền alarms chỉ để đánh thức đồng bộ đám mây; quét phiên mất tín hiệu (ở trên) không dựa vào alarms.
    assert.deepEqual(require('../../extension/manifest.json').permissions.sort(), ['alarms', 'sidePanel', 'storage']);
    // event mới từ tab khác cũng kích hoạt quét (sau 60 giây)
    b.sw.api.sweepState.lastAt = Date.now() - 61000;
    await b.open({ url: URLS.examPractice, fixture: 'exam-practice' });
    await b.idle(200);
    assert.ok(b.sw.api.sweepState.count >= before + 2, 'nhận event mới kích hoạt quét');
  } finally {
    await b.shutdown();
  }
});
