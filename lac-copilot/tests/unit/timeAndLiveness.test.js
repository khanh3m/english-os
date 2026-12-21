'use strict';
/*
 * v0.1.1 — Regression tests cho:
 *   P2 "Overlapping learning time": không cộng trùng thời gian khi học song song nhiều tab/cửa sổ.
 *   P2 "Stale session detection": không để phiên ACTIVE vô thời hạn; phân biệt ACTIVE/PAUSED/INTERRUPTED/STALE/COMPLETED/UNKNOWN.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, page, EXAM_DET } = require('../helpers/env.js');

const MIN = 60000;
const H = 60 * MIN;

function setup() {
  const b = backend();
  return { ...b, ET: b.LAC.Constants.EventType, PT: b.LAC.Constants.PageType, TA: b.LAC.TimeAccumulator };
}
const exam = (b, opts = {}) => page(b.LAC, b.now, { pageType: b.PT.EXAM_PRACTICE, ...opts, detection: { ...EXAM_DET } });
const fakeStorage = (settings = { consentGiven: true, trackingPaused: false }) => ({ getSettings: async () => settings, getTabState: async () => null });

/** Mô phỏng một tab học liên tục từ `from` tới `to` (có audio → toàn bộ là tập trung), gửi heartbeat mỗi phút. */
async function studyTab(b, tabId, from, to) {
  const p = exam(b, { tabId });
  b.now.set(from);
  const acc = new b.TA({ startTs: from, visible: true });
  acc.setAudio(true, from);
  await b.tracker.ingest([p.enter('navigate')], { tabId });
  return { p, acc, tabId, to };
}
async function tick(b, tabs, until) {
  for (let t = b.now() + MIN; t <= until; t += MIN) {
    b.now.set(t);
    for (const x of tabs) {
      if (t > x.to) continue;
      await b.tracker.ingest([x.p.mk(b.ET.HEARTBEAT, { time: x.acc.snapshot(t) })], { tabId: x.tabId });
    }
  }
}

// ------------------------------------------------------------------ TimeAccumulator intervals
test('TimeAccumulator: tổng các khoảng tuyệt đối = estimatedFocusedMs / visibleMs (mô phỏng ngẫu nhiên)', () => {
  const { LAC } = backend();
  const TA = LAC.TimeAccumulator;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let run = 0; run < 30; run++) {
    let t = 1_000_000;
    const a = new TA({ startTs: t, visible: true });
    for (let i = 0; i < 200; i++) {
      t += Math.floor(rnd() * 200000);
      const r = rnd();
      if (r < 0.3) a.interaction(t);
      else if (r < 0.4) a.setVisible(rnd() < 0.6, t);
      else if (r < 0.5) a.setAudio(rnd() < 0.5, t);
      else a.advance(t);
    }
    const s = a.snapshot(t + 1000);
    assert.equal(TA.total(s.focusIntervals), s.estimatedFocusedMs, 'focus run ' + run);
    assert.equal(TA.total(s.visibleIntervals), s.visibleMs, 'visible run ' + run);
    assert.equal(s.intervalsApproximate, false);
  }
});

test('TimeAccumulator: vượt maxIntervals → gộp khe nhỏ nhất, cờ intervalsApproximate, không vượt giới hạn', () => {
  const { LAC } = backend();
  const TA = LAC.TimeAccumulator;
  const a = new TA({ startTs: 0, visible: true, maxIntervals: 5 });
  let t = 0;
  for (let i = 0; i < 20; i++) {
    a.setVisible(true, t);
    t += 10000;
    a.setVisible(false, t);
    t += 5000 + i * 100;
  }
  const s = a.snapshot(t);
  assert.ok(s.visibleIntervals.length <= 5);
  assert.equal(s.intervalsApproximate, true);
  assert.ok(TA.total(s.visibleIntervals) >= s.visibleMs, 'gần đúng = cận trên, không làm mất thời gian');
});

test('TimeAccumulator.union / total: hợp khoảng chồng lấn, cắt theo ngày', () => {
  const { LAC } = backend();
  const TA = LAC.TimeAccumulator;
  const u = TA.union([[[0, 10], [20, 30]], [[5, 25]], [[40, 50]]]);
  assert.deepEqual(u, [[0, 30], [40, 50]]);
  assert.equal(TA.total(u), 40);
  assert.equal(TA.total(u, 25, 45), 10);
});

// ------------------------------------------------------------------ overview: unique time
test('P2 tái hiện: hai tab học song song 1 giờ, chồng nhau 30 phút → không trùng lặp = 1g30, tổng từng phiên = 2g', async () => {
  const b = setup();
  const start = Date.UTC(2026, 11, 16, 2, 0, 0);
  const A = await studyTab(b, 1, start, start + H);
  await tick(b, [A], start + 30 * MIN);
  const Bt = await studyTab(b, 2, start + 30 * MIN, start + 90 * MIN);
  await tick(b, [A, Bt], start + 90 * MIN);
  const ov = await b.LAC.Views.getOverview({ db: b.db, storage: fakeStorage(), queue: b.queue, now: start + 2 * H });
  const t = ov.today;
  assert.equal(t.sessions, 2);
  assert.equal(t.sessionSumVisibleMs, 2 * H, 'giữ thời lượng riêng từng phiên');
  assert.equal(t.uniqueVisibleMs, 90 * MIN);
  assert.equal(t.uniqueFocusedMs, 90 * MIN);
  assert.equal(t.overlapVisibleMs, 30 * MIN);
  assert.equal(t.unverifiedLegacyVisibleMs, 0);
  assert.equal(t.concurrentSessions, 2);
  // khoảng thời gian chỉ nằm ở instance, không nhân bản vào từng event
  const evs = await b.queue.all();
  assert.ok(evs.every((e) => !e.payload.time || (!e.payload.time.focusIntervals && !e.payload.time.visibleIntervals)));
  const ss = await b.db.getAll('sessions');
  assert.ok(ss.every((s) => Object.values(s.instances).every((i) => Array.isArray(i.time.focusIntervals))));
});

test('dữ liệu cũ (v0.1.0, không có khoảng thời gian) → báo riêng unverifiedLegacy, không suy đoán trùng lặp', async () => {
  const b = setup();
  const p1 = exam(b, { tabId: 1 });
  const p2 = exam(b, { tabId: 2 });
  await b.tracker.ingest([p1.enter()], { tabId: 1 });
  await b.tracker.ingest([p2.enter()], { tabId: 2 });
  const legacy = { wallClockMs: H, visibleMs: H, hiddenMs: 0, interactionMs: 0, audioMs: 0, idleMs: 0, estimatedFocusedMs: H, suspendedMs: 0 };
  b.now.add(H);
  await b.tracker.ingest([p1.mk(b.ET.HEARTBEAT, { time: legacy })], { tabId: 1 });
  await b.tracker.ingest([p2.mk(b.ET.HEARTBEAT, { time: legacy })], { tabId: 2 });
  const ov = await b.LAC.Views.getOverview({ db: b.db, storage: fakeStorage(), queue: b.queue, now: b.now() });
  assert.equal(ov.today.uniqueVisibleMs, 0);
  assert.equal(ov.today.unverifiedLegacyVisibleMs, 2 * H);
  assert.equal(ov.today.sessionSumVisibleMs, 2 * H);
  assert.equal(ov.today.overlapVisibleMs, 0, 'không suy đoán trùng lặp khi thiếu bằng chứng');
});

test('cleanTime: bỏ khoá lạ, số âm và khoảng hỏng trong snapshot thời gian từ content script', async () => {
  const b = setup();
  const T = 1797000000000; // epoch ms hợp lệ (DATA_SCHEMA: khoảng thời gian là Unix epoch ms)
  const base = { wallClockMs: 200, visibleMs: 100.4, hiddenMs: 100, interactionMs: 50, audioMs: 0, idleMs: 10, estimatedFocusedMs: 90, suspendedMs: 0 };
  const clean = b.LAC.SessionTracker.cleanTime({
    ...base,
    evil: 1,
    password: 'x',
    focusIntervals: [[T + 1, T + 2], [T + 5, T + 3], 'x', [T], [-1, 4], [1, 2]],
    visibleIntervals: 'bad',
    perPartVisibleMs: { 'Part 1': 10, bad: -1 },
    isEstimate: 'yes',
    measuredFrom: 5,
  });
  assert.deepEqual(clean, { ...base, visibleMs: 100, focusIntervals: [[T + 1, T + 2]], visibleIntervals: [], perPartVisibleMs: { 'Part 1': 10 } },
    'khoá lạ/khoá nhạy cảm, số âm, khoảng hỏng hoặc không phải epoch, boolean sai kiểu, measuredFrom ngoài phạm vi → bị bỏ');
  // WP6-F02: thiếu / sai một trường BẮT BUỘC → cả khối bị từ chối (null), KHÔNG điền 0.
  assert.equal(b.LAC.SessionTracker.cleanTime({ ...base, idleMs: -5 }), null, 'idleMs âm → null');
  const { suspendedMs, ...noSusp } = base;
  assert.equal(b.LAC.SessionTracker.cleanTime(noSusp), null, 'thiếu suspendedMs → null');
  assert.equal(b.LAC.SessionTracker.cleanTime({ visibleMs: 100 }), null, 'payload rút gọn → null');
});

// ------------------------------------------------------------------ stale / liveness
test('P2 tái hiện: Chrome đóng đột ngột, 3 giờ sau sweep → INTERRUPTED stale, endedAt = tín hiệu cuối (không cộng giờ ảo)', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(2 * MIN);
  await b.tracker.ingest([p.mk(b.ET.HEARTBEAT, {})], { tabId: 1 });
  const lastSeen = b.now();
  b.now.add(3 * H);
  assert.equal(b.LAC.SessionTracker.liveness((await b.db.getAll('sessions'))[0], b.now()), 'STALE', 'trước khi sweep đã hiển thị STALE');
  assert.equal(await b.tracker.sweep(), 1);
  const [s] = await b.db.getAll('sessions');
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'stale');
  assert.equal(s.endedAt, lastSeen);
  const ev = (await b.queue.all()).find((e) => e.eventType === 'SESSION_INTERRUPTED');
  assert.equal(ev.ts, lastSeen);
  const ov = await b.LAC.Views.getOverview({ db: b.db, storage: fakeStorage(), queue: b.queue, now: b.now() });
  assert.equal(ov.recent[0].liveness, 'STALE');
});

test('liveness: ACTIVE ≤ 90s · UNKNOWN (chậm) · STALE · PAUSED · INTERRUPTED · COMPLETED', () => {
  const { LAC } = backend();
  const L = LAC.SessionTracker.liveness;
  const now = 10 * H;
  const s = (o) => ({ kind: 'EXAM', status: 'ACTIVE', lastSeenAt: now, ...o });
  assert.equal(L(s({ lastSeenAt: now - 30000 }), now), 'ACTIVE');
  assert.equal(L(s({ lastSeenAt: now - 3 * MIN }), now), 'UNKNOWN');
  assert.equal(L(s({ lastSeenAt: now - 6 * MIN }), now), 'STALE');
  assert.equal(L(s({ status: 'SUBMIT_PENDING', lastSeenAt: now - 10 * MIN }), now), 'UNKNOWN');
  assert.equal(L(s({ status: 'SUBMIT_PENDING', lastSeenAt: now - 16 * MIN }), now), 'STALE');
  assert.equal(L(s({}), now, { trackingPaused: true }), 'PAUSED');
  assert.equal(L(s({ status: 'INTERRUPTED', endReason: 'stale' }), now), 'STALE');
  assert.equal(L(s({ status: 'INTERRUPTED', endReason: 'tracking_paused' }), now), 'PAUSED');
  assert.equal(L(s({ status: 'INTERRUPTED', endReason: 'tab_closed' }), now), 'INTERRUPTED');
  assert.equal(L(s({ status: 'COMPLETED' }), now), 'COMPLETED');
  assert.equal(L(s({ status: 'WEIRD' }), now), 'UNKNOWN');
  assert.equal(L({ kind: 'PERSONAL', status: 'ACTIVE' }, now), null);
});

test('PAGE_LEFT do tạm dừng theo dõi → endReason tracking_paused (PAUSED), không phải rời trang', async () => {
  const b = setup();
  const p = exam(b);
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  b.now.add(MIN);
  await b.tracker.ingest([p.mk(b.ET.PAGE_LEFT, { reason: 'tracking_paused' })], { tabId: 1 });
  const [s] = await b.db.getAll('sessions');
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.endReason, 'tracking_paused');
  assert.equal(b.LAC.SessionTracker.liveness(s, b.now()), 'PAUSED');
});

test('dữ liệu không mất khi SW/Chrome dừng đột ngột: sweep ở lần khởi động sau giữ nguyên thời gian & tiến độ', async () => {
  const b = setup();
  const start = b.now();
  const A = await studyTab(b, 1, start, start + 10 * MIN);
  await tick(b, [A], start + 10 * MIN);
  await b.tracker.ingest([A.p.mk(b.ET.HEARTBEAT, { answeredCount: 3, totalQuestions: 6 })], { tabId: 1 });
  // "Chrome đóng": tracker mới trên cùng DB, 1 ngày sau
  b.now.add(24 * H);
  const t2 = new b.LAC.SessionTracker({ db: b.db, queue: b.queue, now: b.now, selectorVersion: b.LAC.SelectorConfig.selectorVersion });
  await t2.sweep();
  const [s] = await b.db.getAll('sessions');
  assert.equal(s.status, 'INTERRUPTED');
  assert.equal(s.time.visibleMs, 10 * MIN);
  assert.equal(s.progress.answeredCount, 3);
});
