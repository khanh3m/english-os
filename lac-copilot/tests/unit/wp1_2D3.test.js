'use strict';
/*
 * WP1.2 D3 — IDA-05-002 (EOS10): dữ liệu thuộc thế hệ đã xoá trên máy chủ không tự tải lên lại, KỂ CẢ khi đồng hồ thiết bị lệch,
 * đồng thời dữ liệu mới hợp lệ (tạo sau mốc xoá) vẫn được gửi và không có gì bị xoá khỏi máy. Máy chủ GIẢ, dữ liệu tổng hợp.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, clock, IDBFactory } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');

const MIN = 60000;
let gseq = 5000;
function env({ server, now = clock() } = {}) {
  server.now = now;
  const factory = new IDBFactory();
  const b = backend({ now, factory });
  const L = b.LAC;
  const authStore = new L.AuthStore(factory, 'lac-auth-' + b.name);
  const auth = new L.AuthClient({ store: authStore, fetchImpl: server.fetch, now, hasPermission: async () => true });
  const api = new L.ApiClient({ auth, fetchImpl: server.fetch });
  const batches = new L.BatchStore({ db: b.db, now });
  const engine = new L.SyncEngine({ queue: b.queue, batches, now, random: () => 0.5 });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store: authStore, auth, api, engine, batches, now });
  return { ...b, server, authStore, auth, api, batches, engine, cloud };
}
async function ready(e, { knowledge = false } = {}) {
  await e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: PUB_KEY });
  await e.cloud.requestOtp('d3@example.test');
  e.uid = (await e.cloud.verifyOtp('d3@example.test', '123456')).userId;
  e.now.add(10);
  await e.cloud.setConsent('activity', true);
  if (knowledge) await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
}
async function addEvents(e, n) {
  const U = e.LAC.Util;
  const sid = U.uuid();
  const recs = [];
  for (let i = 0; i < n; i++) {
    recs.push(e.queue.build({ eventId: U.uuid(), eventType: 'QUESTION_ANSWERED', ts: e.now(), payload: { qid: '4100' + i } },
      { sessionId: sid, sequence: i + 1, globalSeq: ++gseq, selectorVersion: 'test-selectors-1' }));
  }
  await e.db.write(recs.map((value) => ({ store: 'events', type: 'put', value })));
  return recs.map((r) => r.eventId);
}
const statusOf = async (e, ids) => Promise.all(ids.map(async (id) => (await e.db.get('events', id)).syncStatus));
// Thiết bị khác xoá toàn bộ dữ liệu trên máy chủ; clearedAt theo ĐỒNG HỒ MÁY CHỦ.
function wipeServer(server, uid, clearedAtServer) {
  const S = server.user(uid);
  S.events.clear();
  for (const m of Object.values(S.entities)) m.clear();
  S.generation++;
  S.clearedAt = clearedAtServer;
}

// ------------------------------------------------------------------ hàm thuần
test('D3-1: resyncCutoff hiệu chỉnh lệch đồng hồ (nhanh / chậm), cộng sai số khứ hồi theo hướng an toàn', () => {
  const { resyncCutoff } = require('../../extension/src/background/syncPolicy.js');
  const T = Date.UTC(2026, 5, 10, 12, 0, 0);
  // Máy nhanh 15 phút: máy chủ xoá lúc 12:01 (giờ máy chủ), giờ máy chủ hiện tại 12:02, giờ máy 12:17.
  const fast = resyncCutoff({ clearedAt: T + MIN, serverTime: T + 2 * MIN, t0: T + 17 * MIN, t1: T + 17 * MIN });
  assert.deepEqual(fast, { cutoff: T + 16 * MIN, mode: 'skew_corrected', skewMs: 15 * MIN });
  // Bản ghi tạo lúc 12:00 thật = 12:15 giờ máy → trước mốc; tạo lúc 12:01:30 thật = 12:16:30 giờ máy → sau mốc.
  assert.ok(T + 15 * MIN < fast.cutoff && T + 16.5 * MIN >= fast.cutoff);
  const slow = resyncCutoff({ clearedAt: T + MIN, serverTime: T + 2 * MIN, t0: T - 8 * MIN, t1: T - 8 * MIN });
  assert.deepEqual(slow, { cutoff: T - 9 * MIN, mode: 'skew_corrected', skewMs: -10 * MIN });
  const rtt = resyncCutoff({ clearedAt: T, serverTime: T + 10000, t0: T + 9000, t1: T + 11000 });
  assert.equal(rtt.cutoff, T + 1000, 'sai số nửa khứ hồi (1 s) được cộng vào mốc');
});

test('D3-2: không đo được lệch (máy chủ cũ không có serverTime, khứ hồi > 60 s, dữ liệu mâu thuẫn) → bảo thủ: mốc = giờ máy', () => {
  const { resyncCutoff } = require('../../extension/src/background/syncPolicy.js');
  const T = Date.UTC(2026, 5, 10, 12, 0, 0);
  assert.deepEqual(resyncCutoff({ clearedAt: T, serverTime: NaN, t0: T + 5, t1: T + 9 }), { cutoff: T + 9, mode: 'conservative' });
  assert.equal(resyncCutoff({ clearedAt: T, serverTime: T + 1, t0: T, t1: T + 61000 }).mode, 'conservative');
  assert.equal(resyncCutoff({ clearedAt: T + 5000, serverTime: T, t0: T, t1: T }).mode, 'conservative', 'clearedAt sau serverTime');
  assert.equal(resyncCutoff({ clearedAt: NaN, serverTime: T, t0: T, t1: T }).mode, 'conservative');
});

// ------------------------------------------------------------------ tích hợp (máy chủ giả)
test('D3-3 (IDA-05-002): thiết bị nhanh 15 phút — event tạo TRƯỚC mốc xoá không quay lại máy chủ; event tạo SAU mốc vẫn được gửi', async () => {
  const server = new FakeEos();
  server.serverClockOffsetMs = -15 * MIN; // giờ máy chủ = giờ máy − 15 phút
  const now = clock();
  const a = env({ server, now });
  await ready(a);
  const old = await addEvents(a, 2); // tạo lúc giờ máy D0 = giờ thật D0 − 15'
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'before');
  await a.cloud.run('fail'); // lô mở, chưa ack
  now.add(MIN);
  wipeServer(server, a.uid, now() - 15 * MIN); // xoá lúc D0 + 1' (giờ máy) = D0 − 14' (giờ máy chủ)
  now.add(MIN);
  const fresh = await addEvents(a, 1); // tạo sau mốc xoá (thật), thiết bị chưa biết
  now.add(MIN);
  const r = await a.cloud.run('after-delete');
  assert.equal(r.state, 'ok');
  const sent = [...server.user(a.uid).events.keys()];
  for (const id of old) assert.ok(!sent.includes(id), 'dữ liệu thế hệ cũ không bị hồi sinh dù đồng hồ máy nhanh');
  assert.deepEqual(sent, fresh, 'dữ liệu mới hợp lệ vẫn được gửi');
  assert.deepEqual(await statusOf(a, old), ['pending', 'pending'], 'không xoá khỏi máy');
  const acc = await a.authStore.account(a.uid);
  assert.equal(acc.notice.cutoffMode, 'skew_corrected');
  assert.equal(acc.notice.skewMs, 15 * MIN);
  assert.equal(acc.generationCutoff, server.user(a.uid).clearedAt + 15 * MIN, 'mốc chặn ở hệ đồng hồ của thiết bị');
});

test('D3-4: máy chủ cũ không trả serverTime → bảo thủ: mọi bản ghi đang có chỉ còn trên máy (không xoá); dữ liệu tạo SAU khi xác nhận vẫn gửi', async () => {
  const server = new FakeEos();
  server.omitServerTime = true;
  const now = clock();
  const a = env({ server, now });
  await ready(a);
  const before = await addEvents(a, 2);
  now.add(MIN);
  wipeServer(server, a.uid, now());
  now.add(MIN);
  const unaware = await addEvents(a, 1);
  now.add(MIN);
  await a.cloud.run('after-delete');
  assert.equal(server.user(a.uid).events.size, 0, 'không gửi gì thuộc trạng thái trước khi xác nhận');
  assert.deepEqual(await statusOf(a, [...before, ...unaware]), ['pending', 'pending', 'pending'], 'giữ nguyên trên máy');
  assert.equal((await a.authStore.account(a.uid)).notice.cutoffMode, 'conservative');
  now.add(MIN);
  const after = await addEvents(a, 1);
  await a.cloud.run('later');
  assert.deepEqual([...server.user(a.uid).events.keys()], after, 'dữ liệu tạo sau khi xác nhận được đồng bộ');
});

test('D3-5: kiến thức đã lên máy chủ ở thế hệ cũ → entitySync localOnly (before_server_deletion), không gửi lại kể cả khi sửa; mục mới vẫn gửi', async () => {
  const server = new FakeEos();
  server.serverClockOffsetMs = -15 * MIN;
  const now = clock();
  const a = env({ server, now });
  await ready(a, { knowledge: true });
  const kid = (await a.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'thế hệ cũ' }, masteryLevel: 1 })).knowledgeId;
  await a.cloud.run('push');
  assert.equal(server.user(a.uid).entities.knowledge.get(kid).revision, 1);
  now.add(MIN);
  wipeServer(server, a.uid, now() - 15 * MIN);
  now.add(MIN);
  await a.cloud.run('after-delete');
  const es = await a.db.get('entitySync', a.uid + '|knowledge|' + kid);
  assert.equal(es.localOnly, true);
  assert.equal(es.localOnlyReason, 'before_server_deletion');
  assert.equal(es.revision, null);
  const rec = await a.db.get('knowledge', kid);
  await a.db.write([{ store: 'knowledge', type: 'put', value: { ...rec, note: 'sửa sau khi máy chủ xoá', updatedAt: now() } }]);
  now.add(MIN);
  const kid2 = (await a.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'mục mới' }, masteryLevel: 1 })).knowledgeId;
  await a.cloud.run('later');
  assert.ok(!server.user(a.uid).entities.knowledge.has(kid), 'mục thế hệ cũ không quay lại');
  assert.ok(server.user(a.uid).entities.knowledge.has(kid2), 'mục mới được gửi');
  assert.ok(await a.db.get('knowledge', kid), 'mục cũ vẫn còn trên máy');
});
