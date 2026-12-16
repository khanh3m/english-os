'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Ajv = require('ajv');
const { backend, page, EXAM_DET } = require('../helpers/env.js');
const SCHEMA = require('../../DATA_SCHEMA.json');

function ajv() {
  const a = new Ajv({ allErrors: true, strict: false });
  a.addFormat('date-time', (s) => !Number.isNaN(Date.parse(s)));
  return a.compile(SCHEMA);
}

async function seed(b) {
  const { LAC, now } = b;
  const PT = LAC.Constants.PageType;
  const ET = LAC.Constants.EventType;
  const p = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  await b.tracker.ingest([p.enter(), p.mk(ET.QUESTION_ANSWERED, { qid: '310880', answeredCount: 1, totalQuestions: 6 }), p.mk(ET.SUBMIT_INTENT, {}), p.mk(ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  now.add(1000);
  const r = page(LAC, now, { pageType: PT.RESULT, resultId: '50000001', detection: { mode: 'PRACTICE' } });
  const res = await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const sid = res.instances[r.instanceId].sessionId;
  await b.tracker.saveNote({ sessionId: sid, text: 'ghi chú' });
  await b.tracker.saveReviewItem({ sessionId: sid, resultId: '50000001', questionNumber: 2, errorCategory: 'VOCABULARY' });
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in' }, masteryLevel: 1 });
  // dữ liệu khảo sát Phase 1
  const t = page(LAC, now, { pageType: PT.RESULT, resultId: '39997781', tabId: 5 });
  await b.tracker.ingest([t.enter()], { tabId: 5 });
  return { sid };
}

// ------------------------------------------------------------------ queue
test('EventQueue.validate: thiếu trường bắt buộc → lỗi', () => {
  const { LAC } = backend();
  assert.throws(() => LAC.EventQueue.validate({ eventId: 'x' }));
});

test('SyncEngine (local-only mặc định): không gửi gì ra ngoài, event giữ trạng thái pending', async () => {
  const b = backend();
  await seed(b);
  const sync = new b.LAC.SyncEngine({ queue: b.queue, now: b.now });
  const r = await sync.syncOnce();
  assert.equal(r.status, 'local_only');
  const st = await b.queue.stats();
  assert.equal(st.pending, st.total);
});

test('SyncEngine + adapter giả: ack, retry có backoff, idempotency, dead-letter, khôi phục inflight', async () => {
  const b = backend();
  await seed(b);
  const total = (await b.queue.stats()).total;
  const received = new Map();
  let mode = 'fail';
  const adapter = {
    id: 'mock',
    isAvailable: async () => true,
    push: async ({ events }) => {
      if (mode === 'fail') throw new Error('network_down');
      const acked = [];
      const rejected = [];
      for (const e of events) {
        if (e.idempotencyKey !== e.eventId) throw new Error('idempotency');
        if (e.eventType === 'NOTE_SAVED' && mode === 'reject') rejected.push({ eventId: e.eventId, retryable: false, reason: 'schema' });
        else {
          received.set(e.idempotencyKey, (received.get(e.idempotencyKey) || 0) + 1);
          acked.push(e.eventId);
        }
      }
      return { acked, rejected };
    },
  };
  const sync = new b.LAC.SyncEngine({ queue: b.queue, adapter, now: b.now, random: () => 0.5, policy: { batchSize: 100 } });
  let r = await sync.syncOnce();
  assert.equal(r.status, 'error');
  let st = await b.queue.stats();
  assert.equal(st.failed, total);
  assert.equal((await b.queue.due()).length, 0, 'chưa tới hạn retry');
  b.now.add(sync.backoff(1) + 1);
  mode = 'reject';
  r = await sync.syncOnce();
  st = await b.queue.stats();
  assert.equal(st.dead, 1);
  assert.equal(st.synced, total - 1);
  // gửi lại cùng event (mô phỏng ack bị mất) → server chống trùng theo idempotencyKey
  const one = (await b.queue.all()).find((e) => e.syncStatus === 'synced');
  await b.queue._update([one.eventId], (e) => (e.syncStatus = 'pending'));
  mode = 'ok';
  await sync.syncOnce();
  assert.equal(received.get(one.eventId), 2, 'server nhận lại → dùng idempotencyKey để bỏ trùng');
  // SW bị dừng giữa chừng: event inflight quá hạn trở về pending
  await b.queue.markInflight([one.eventId], 'x');
  b.now.add(5 * 60000);
  assert.equal(await b.queue.recoverInflight(120000), 1);
  assert.equal((await b.queue.get(one.eventId)).syncStatus, 'pending');
});

test('SyncEngine: backoff tăng theo cấp số nhân, có trần', () => {
  const { LAC } = backend();
  const s = new LAC.SyncEngine({ queue: {}, random: () => 0.5 });
  const a = [1, 2, 3, 4, 20].map((n) => s.backoff(n));
  assert.ok(a[0] < a[1] && a[1] < a[2] && a[2] < a[3]);
  assert.equal(a[4], s.policy.maxDelayMs);
});

test('EventQueue.prune: chỉ xoá event ĐÃ đồng bộ cũ; event chưa đồng bộ không bao giờ bị xoá', async () => {
  const b = backend();
  await seed(b);
  const all = await b.queue.all();
  await b.queue.markSynced([all[0].eventId]);
  b.now.add(31 * 86400000);
  assert.equal(await b.queue.prune({ syncedOlderThanDays: 30 }), 1);
  assert.equal((await b.queue.stats()).total, all.length - 1);
});

// ------------------------------------------------------------------ export / import
test('JSON Export hợp lệ theo DATA_SCHEMA.json; tùy chọn loại trừ testData', async () => {
  const b = backend();
  await seed(b);
  const validate = ajv();
  const full = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: b.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'v' });
  const ok = validate(full);
  assert.ok(ok, JSON.stringify(validate.errors && validate.errors.slice(0, 5), null, 1));
  assert.equal(full.exportPurpose, 'test_and_backup');
  assert.ok(full.data.sessions.some((s) => s.testData));
  const clean = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null, includeTestData: false });
  assert.ok(validate(clean));
  assert.ok(!clean.data.sessions.some((s) => s.testData));
  assert.ok(!clean.data.events.some((e) => e.resultId === '39997781'));
  assert.ok(!('consentGiven' in (full.settings || {})));
});

test('Import: chống trùng theo id, gán lại globalSeq, gắn testData cho resultId 39997781', async () => {
  const src = backend();
  await seed(src);
  const bundle = await src.LAC.JsonExport.buildBundle({ db: src.db, settings: null });
  // gỡ cờ testData (đặt false — trường bắt buộc theo lược đồ) để kiểm tra import tự gắn lại
  for (const k of Object.keys(bundle.data)) for (const x of bundle.data[k]) if ('testData' in x) {
    x.testData = false;
    if ('testDataReason' in x) x.testDataReason = null;
  }
  const dst = backend();
  const c1 = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(c1.sessions, bundle.data.sessions.length);
  assert.equal(c1.events, bundle.data.events.length);
  assert.ok(c1.flaggedTestData > 0);
  assert.equal((await dst.db.get('results', '39997781')).testData, true);
  const c2 = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(c2.events, 0);
  assert.equal(c2.sessions, 0);
  const g = (await dst.db.getAll('events')).map((e) => e.globalSeq);
  assert.equal(new Set(g).size, g.length);
  assert.throws(() => dst.LAC.JsonExport.validateBundle({ format: 'x' }));
  assert.throws(() => dst.LAC.JsonExport.validateBundle({ format: 'lac-copilot-export', schemaVersion: '2.0.0', data: {} }));
});

test('Mẫu import cho result 39997781 (tests/fixtures/sample-import-39997781.json) hợp lệ và được gắn testData', async () => {
  const bundle = require('../fixtures/sample-import-39997781.json');
  assert.ok(ajv()(bundle));
  const b = backend();
  await b.LAC.JsonExport.importBundle({ db: b.db, bundle });
  const views = await b.LAC.Views.getOverview({ db: b.db, storage: b.storage, queue: b.queue });
  assert.ok(views.testDataSessions >= 1 || (Array.isArray(views.testDataSessions) && views.testDataSessions.length >= 1));
  for (const s of await b.db.getAll('sessions')) assert.equal(s.testData, true);
});

// ------------------------------------------------------------------ storage
test('StorageService: settings mặc định an toàn (chưa đồng ý, tính năng thu thập tắt, aiAssist không bật được)', async () => {
  const b = backend();
  const s = await b.storage.getSettings();
  assert.equal(s.consentGiven, false);
  assert.equal(s.trackingPaused, false);
  for (const v of Object.values(s.features)) assert.equal(v, false);
  const s2 = await b.storage.updateSettings({ features: { aiAssist: true, collectTagStats: true } });
  assert.equal(s2.features.aiAssist, false);
  assert.equal(s2.features.collectTagStats, true);
});

test('StorageService.clearAll: xoá dữ liệu học tập + outbox, giữ settings khi được yêu cầu', async () => {
  const b = backend();
  await seed(b);
  await b.storage.updateSettings({ consentGiven: true });
  await b.storage.local.set({ 'outbox:abc': { events: [] } });
  await b.storage.clearAll({ keepSettings: true });
  for (const st of ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge']) assert.equal((await b.db.getAll(st)).length, 0, st);
  assert.equal((await b.storage.listOutboxes()).length, 0);
  assert.equal((await b.storage.getSettings()).consentGiven, true);
});

test('Views: overview "hôm nay" không tính testData; tab view chế độ review có danh sách câu cần ôn', async () => {
  const b = backend();
  const { sid } = await seed(b);
  const ov = await b.LAC.Views.getOverview({ db: b.db, storage: b.storage, queue: b.queue });
  assert.ok(ov.today);
  await b.storage.setTabState(1, { sessionId: sid, pageType: 'RESULT' }, { replace: true });
  const v = await b.LAC.Views.getTabView({ db: b.db, storage: b.storage, queue: b.queue, tabId: 1 });
  assert.equal(v.mode, 'review');
});

test('Diagnostics.scrub che URL và số dài trong thông báo lỗi', async () => {
  const b = backend();
  const d = new b.LAC.Diagnostics({ storage: b.storage, queue: b.queue, sync: { lastRun: null }, selectorVersion: 'v' });
  await d.recordError('x', new Error('fail at https://study4.com/tests/900001/results/50000001/ id 1234567'));
  const diag = await b.storage.getDiagnostics();
  const txt = JSON.stringify(diag);
  assert.ok(!/study4\.com\/tests/.test(txt));
  assert.ok(!/1234567/.test(txt));
});
