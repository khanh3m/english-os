'use strict';
/*
 * v0.3.0 — đồng bộ đám mây với máy chủ GIẢ (tests/helpers/fakeEos.js), dữ liệu tổng hợp.
 * Kiểm các bất biến: mặc định không có yêu cầu mạng; HEARTBEAT không bao giờ gửi (DB-009); cửa sổ đồng bộ theo tài khoản;
 * lô bền giữ batchId qua mất phản hồi / service worker khởi động lại / kích hoạt đồng thời; batch_id_conflict; 413; 429/503;
 * chuyển tài khoản; làm mới token single-flight; đăng xuất; thu hồi thiết bị; thu hồi đồng ý; revision + xung đột (không LWW);
 * xoá cục bộ không bị kéo về lại; bia mộ; EOS10; xuất đám mây tiếp tục được.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, clock, IDBFactory } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');

let gseq = 1000;
function env({ server, now = clock(), factory = new IDBFactory(), name } = {}) {
  server.now = now; // máy chủ giả dùng cùng đồng hồ (hạn token)
  const b = backend({ now, factory, name });
  const L = b.LAC;
  const authStore = new L.AuthStore(factory, 'lac-auth-' + b.name);
  const auth = new L.AuthClient({ store: authStore, fetchImpl: server.fetch, now, hasPermission: async () => true });
  const api = new L.ApiClient({ auth, fetchImpl: server.fetch });
  const batches = new L.BatchStore({ db: b.db, now });
  const engine = new L.SyncEngine({ queue: b.queue, batches, now, random: () => 0.5 });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store: authStore, auth, api, engine, batches, now });
  return { ...b, server, authStore, auth, api, batches, engine, cloud };
}

async function signIn(e, email = 'hoc-vien-a@example.test') {
  await e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: PUB_KEY });
  await e.cloud.requestOtp(email);
  return e.cloud.verifyOtp(email, '123456');
}

async function addEvents(e, n, { eventType = 'QUESTION_ANSWERED' } = {}) {
  const U = e.LAC.Util;
  const sid = U.uuid();
  const recs = [];
  for (let i = 0; i < n; i++) {
    recs.push(e.queue.build({ eventId: U.uuid(), eventType, ts: e.now(), payload: { qid: '31088' + i } }, { sessionId: sid, sequence: i + 1, globalSeq: ++gseq, selectorVersion: 'test-selectors-1' }));
  }
  await e.db.write(recs.map((value) => ({ store: 'events', type: 'put', value })));
  return recs.map((r) => r.eventId);
}

const statusOf = async (e, ids) => Promise.all(ids.map(async (id) => (await e.db.get('events', id)).syncStatus));
const serverUser = (server, e) => server.user([...server.users.values()].find(Boolean) && e.uid);

async function ready(e, { activity = true, knowledge = false, email } = {}) {
  const r = await signIn(e, email);
  e.uid = r.userId;
  e.now.add(10);
  if (activity) await e.cloud.setConsent('activity', true);
  if (knowledge) await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
  return r;
}

// ------------------------------------------------------------------ mặc định tắt
test('mặc định: chưa cấu hình / chưa đăng nhập / chưa đồng ý → không có yêu cầu mạng nào, event giữ pending', async () => {
  const server = new FakeEos();
  const e = env({ server });
  const ids = await addEvents(e, 3);
  assert.equal((await e.cloud.run('test')).state, 'local_only');
  assert.equal(server.calls.length, 0, 'không cấu hình → 0 yêu cầu');
  const st = await e.cloud.status();
  assert.equal(st.state, 'local_only');
  assert.equal(st.label, 'Chỉ lưu trên thiết bị');
  await signIn(e);
  const before = server.calls.length;
  assert.equal((await e.cloud.run('test')).state, 'local_only', 'đăng nhập nhưng chưa đồng ý');
  assert.equal(server.calls.length, before, 'chưa đồng ý → không gửi gì');
  assert.equal((await e.cloud.status()).state, 'local_only', 'không hiện "đã đồng bộ" chỉ vì đã có tài khoản');
  assert.deepEqual(await statusOf(e, ids), ['pending', 'pending', 'pending']);
  assert.equal(server.user([...server.users.values()][0]).consent.remote_sync_activity, false, 'đồng ý mặc định OFF');
});

test('DB-009: HEARTBEAT không bao giờ được gửi, giữ nguyên pending (không failed/dead)', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const hb = await addEvents(e, 2, { eventType: 'HEARTBEAT' });
  const ok = await addEvents(e, 2);
  const r = await e.cloud.run('test');
  assert.equal(r.state, 'ok');
  const sent = server.requests('/v1/sync/events').flatMap((c) => c.body.events.map((x) => x.eventId));
  assert.deepEqual(sent.sort(), [...ok].sort());
  assert.deepEqual(await statusOf(e, hb), ['pending', 'pending']);
  assert.deepEqual(await statusOf(e, ok), ['synced', 'synced']);
  for (const c of server.requests('/v1/sync/events')) for (const ev of c.body.events) {
    assert.equal(ev.idempotencyKey, ev.eventId);
    assert.equal(ev.syncStatus, 'pending', 'giá trị cố định (trường bắt buộc của schema)');
    for (const k of ['syncAttempts', 'nextAttemptAt', 'attemptId', 'inflightAt', 'lastSyncError', 'syncedAt']) assert.ok(!(k in ev), 'không gửi trường sổ sách ' + k);
  }
});

test('cửa sổ đồng bộ: lịch sử trên máy trước khi bật đồng bộ chỉ gửi khi người dùng chọn "đưa cả lịch sử"', async () => {
  const server = new FakeEos();
  const e = env({ server });
  const old = await addEvents(e, 2);
  e.now.add(1000);
  await ready(e);
  const fresh = await addEvents(e, 1);
  await e.cloud.run('test');
  assert.deepEqual(await statusOf(e, old), ['pending', 'pending'], 'lịch sử không tự gửi');
  assert.deepEqual(await statusOf(e, fresh), ['synced']);
  const st = await e.cloud.status();
  assert.equal(st.pending.localOnly, 2);
  await e.cloud.setIncludeHistory(true);
  await e.cloud.run('test');
  assert.deepEqual(await statusOf(e, old), ['synced', 'synced']);
  assert.equal(server.user(e.uid).events.size, 3);
});

// ------------------------------------------------------------------ lô bền
test('mất phản hồi sau khi máy chủ commit → gửi lại CÙNG batchId + cùng payload, máy chủ phát lại biên nhận, không nhân đôi', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const ids = await addEvents(e, 5);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'after');
  const r1 = await e.cloud.run('test');
  assert.equal(r1.state, 'offline');
  assert.deepEqual(await statusOf(e, ids), Array(5).fill('pending'), 'chưa có biên nhận → chưa synced');
  const open = await e.batches.open('events');
  assert.equal(open.length, 1);
  assert.equal(server.user(e.uid).events.size, 5, 'máy chủ đã commit');
  e.now.add(open[0].nextAttemptAt - e.now() + 1);
  await e.cloud.run('test');
  const sends = server.requests('/v1/sync/events');
  assert.equal(sends.length, 2);
  assert.equal(sends[0].body.batchId, sends[1].body.batchId, 'cùng batchId');
  assert.equal(JSON.stringify(sends[0].body.events), JSON.stringify(sends[1].body.events), 'cùng payload');
  assert.deepEqual(await statusOf(e, ids), Array(5).fill('synced'));
  assert.equal(server.user(e.uid).events.size, 5);
  assert.equal((await e.batches.get(sends[0].body.batchId)).receipt.replayed, true);
});

test('service worker khởi động lại giữa chừng → lô đã ghi được gửi lại với cùng batchId', async () => {
  const server = new FakeEos();
  const now = clock();
  const factory = new IDBFactory();
  const e1 = env({ server, now, factory, name: 'sw-restart' });
  await ready(e1);
  await addEvents(e1, 3);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'before');
  await e1.cloud.run('test');
  const [b] = await e1.batches.open('events');
  // "SW mới": đối tượng mới, cùng IndexedDB.
  const e2 = env({ server, now, factory, name: 'sw-restart' });
  now.add(b.nextAttemptAt - now() + 1);
  await e2.cloud.run('restart');
  const sends = server.requests('/v1/sync/events');
  assert.equal(sends.at(-1).body.batchId, b.batchId);
  assert.equal((await e2.batches.get(b.batchId)).status, 'done');
});

test('kích hoạt đồng thời → một lượt, một lô (không gửi trùng bản ghi)', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  await addEvents(e, 4);
  await Promise.all([e.cloud.run('a'), e.cloud.run('b'), e.cloud.run('c')]);
  const sends = server.requests('/v1/sync/events');
  assert.equal(sends.length, 1);
  assert.equal(sends[0].body.events.length, 4);
});

test('batch_id_conflict → không phát lại mù: bỏ lô, gửi lại với batchId mới', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const ids = await addEvents(e, 2);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'status', { status: 409, code: 'batch_id_conflict' });
  // máy chủ giả trả retry 'never' cho mã tuỳ ý → mô phỏng đúng lớp 'diagnose'
  server.faults.at(-1).mode = 'status';
  const origFetch = server.fetch;
  let first = true;
  server.fetch = async (url, init) => {
    if (first && String(url).includes('/v1/sync/events')) {
      first = false;
      server.calls.push({ method: 'POST', path: '/v1/sync/events', body: JSON.parse(init.body) });
      return { status: 409, ok: false, headers: { get: () => null }, json: async () => ({ error: { code: 'batch_id_conflict', retry: 'diagnose' } }) };
    }
    return origFetch(url, init);
  };
  e.api.fetch = server.fetch;
  server.faults = [];
  await e.cloud.run('test');
  const sends = server.requests('/v1/sync/events');
  assert.ok(sends.length >= 2);
  assert.notEqual(sends[0].body.batchId, sends[1].body.batchId, 'batchId mới');
  assert.deepEqual(await statusOf(e, ids), ['synced', 'synced']);
  assert.equal((await e.batches.get(sends[0].body.batchId)).lastError, 'batch_id_conflict');
});

test('413 → chia đôi lô rồi gửi tiếp; giới hạn đo theo byte UTF-8', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const ids = await addEvents(e, 8);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'status', { status: 413 });
  await e.cloud.run('test');
  const sends = server.requests('/v1/sync/events');
  assert.equal(sends[0].body.events.length, 8);
  assert.equal(sends[1].body.events.length, 4, 'nửa lô');
  assert.deepEqual(await statusOf(e, ids), Array(8).fill('synced'));
  const P = e.LAC.SyncPolicy;
  assert.equal(P.utf8Bytes('é'), 2);
  const big = { eventId: 'x', payload: { t: 'é'.repeat(40000) } };
  assert.equal(P.packBatch([big]).oversized.length, 1, '80 KB UTF-8 > 64 KB dù chỉ 40k ký tự');
});

test('503 + Retry-After: lô chờ ≥ Retry-After, không tính là lỗi vĩnh viễn; quá 20 lần → dead nhưng KHÔNG xoá', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const ids = await addEvents(e, 2);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'status', { status: 503, retryAfter: 7200, times: 100 });
  const t0 = e.now();
  await e.cloud.run('test');
  const [b] = await e.batches.open('events');
  assert.ok(b.nextAttemptAt - t0 >= 7200 * 1000, 'tôn trọng Retry-After');
  assert.deepEqual(await statusOf(e, ids), ['pending', 'pending']);
  const before = server.requests('/v1/sync/events').length;
  await e.cloud.run('sớm');
  assert.equal(server.requests('/v1/sync/events').length, before, 'chưa tới hạn → không gửi');
  for (let i = 0; i < 25; i++) {
    const [ob] = await e.batches.open('events');
    if (!ob) break;
    e.now.add(ob.nextAttemptAt - e.now() + 1);
    await e.cloud.run('retry');
  }
  assert.equal((await e.batches.open('events')).length, 0);
  assert.deepEqual(await statusOf(e, ids), ['dead', 'dead'], 'dead sau 20 lần');
  assert.equal(await e.db.count('events'), 2, 'không bao giờ xoá dữ liệu chưa đồng bộ');
  assert.equal(await e.cloud.retryDead(), 2);
  assert.deepEqual(await statusOf(e, ids), ['pending', 'pending']);
});

test('backoff: 30 s ×2 có jitter, trần 6 giờ', () => {
  const { LAC } = backend();
  const s = new LAC.SyncEngine({ queue: {}, random: () => 0.5 });
  assert.equal(s.backoff(1), 30000);
  assert.equal(s.backoff(2), 60000);
  assert.equal(s.backoff(30), 6 * 3600000);
});

// ------------------------------------------------------------------ tài khoản / phiên
test('chuyển tài khoản: dữ liệu và lô của A không bao giờ được gửi bằng tài khoản B; A đăng nhập lại → gửi tiếp cùng batchId', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e, { email: 'a@example.test' });
  const uidA = e.uid;
  const idsA = await addEvents(e, 3);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'before');
  await e.cloud.run('A');
  const [batchA] = await e.batches.open('events');
  assert.equal(batchA.accountId, uidA);
  await e.cloud.signOut();
  e.now.add(1000);
  const idsGap = await addEvents(e, 1); // tạo khi KHÔNG có ai đăng nhập → lịch sử cục bộ
  e.now.add(1000);
  await ready(e, { email: 'b@example.test' });
  const uidB = e.uid;
  assert.notEqual(uidA, uidB);
  const idsB = await addEvents(e, 2);
  await e.cloud.run('B');
  const sentB = server.user(uidB).events;
  assert.deepEqual([...sentB.keys()].sort(), [...idsB].sort(), 'B chỉ nhận dữ liệu tạo trong cửa sổ của B');
  assert.equal((await e.batches.get(batchA.batchId)).status, 'open', 'lô của A giữ nguyên');
  assert.deepEqual(await statusOf(e, idsGap), ['pending']);
  // B bật "đưa lịch sử": vẫn không bao giờ gửi dữ liệu thuộc cửa sổ của A.
  await e.cloud.setIncludeHistory(true);
  await e.cloud.run('B-history');
  for (const id of idsA) assert.ok(!sentB.has(id), 'dữ liệu của A không sang B');
  assert.ok(sentB.has(idsGap[0]), 'lịch sử không thuộc tài khoản nào: chỉ gửi khi B chọn rõ');
  await e.cloud.signOut();
  e.uid = (await signIn(e, 'a@example.test')).userId;
  assert.equal(e.uid, uidA);
  e.now.add(10 * 3600000);
  await e.cloud.run('A-again');
  const lastA = server.requests('/v1/sync/events').filter((c) => c.body.batchId === batchA.batchId);
  assert.ok(lastA.length >= 1, 'gửi lại đúng lô của A');
  assert.deepEqual([...server.user(uidA).events.keys()].sort(), [...idsA].sort());
});

test('làm mới token single-flight: nhiều yêu cầu đồng thời → 1 lần gọi /token; refresh bị từ chối → cần đăng nhập lại', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  e.now.add(3600000); // access token hết hạn
  await Promise.all([e.api.request('GET', '/v1/consent'), e.api.request('GET', '/v1/consent'), e.api.request('GET', '/v1/consent')]);
  assert.equal(server.refreshCalls, 1);
  e.now.add(3600000);
  server.refresh.clear(); // refresh token bị thu hồi phía máy chủ
  await addEvents(e, 1);
  const r = await e.cloud.run('test');
  assert.equal(r.state, 'reauth');
  const st = await e.cloud.status();
  assert.equal(st.state, 'reauth');
  assert.equal(st.label, 'Cần đăng nhập lại');
  assert.equal(await e.authStore.get('session'), undefined, 'phiên bị xoá');
});

test('đăng xuất: dừng đồng bộ, xoá token, GIỮ dữ liệu cục bộ; trạng thái không chứa token', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const ids = await addEvents(e, 2);
  const st0 = await e.cloud.status();
  assert.ok(!JSON.stringify(st0).includes('at_'), 'trạng thái cho UI không chứa access token');
  assert.ok(!JSON.stringify(st0).includes('rt_'));
  assert.match(st0.emailMasked, /^\w{2}\*\*\*@example\.test$/);
  await e.cloud.signOut();
  assert.equal(await e.authStore.get('session'), undefined);
  const n = server.calls.length;
  assert.equal((await e.cloud.run('after-logout')).state, 'signed_out');
  assert.equal(server.calls.length, n);
  assert.equal(await e.db.count('events'), 2);
  assert.deepEqual(await statusOf(e, ids), ['pending', 'pending']);
  assert.equal((await e.cloud.status()).label, 'Chưa đăng nhập');
});

test('thiết bị bị thu hồi: dừng, giữ dữ liệu, không tự thử lại', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  const a = await e.authStore.account(e.uid);
  server.user(e.uid).devices.get(a.deviceId).revoked = true;
  const ids = await addEvents(e, 2);
  const r = await e.cloud.run('test');
  assert.equal(r.state, 'paused');
  assert.equal(r.error.code, 'device_revoked');
  assert.match(r.error.message, /thu hồi/);
  const n = server.calls.length;
  await e.cloud.run('again');
  assert.equal(server.calls.length, n, 'không thử lại');
  assert.deepEqual(await statusOf(e, ids), ['pending', 'pending']);
  assert.equal((await e.cloud.status()).label, 'Đã tạm dừng đồng bộ');
});

test('đồng ý bị thu hồi ở thiết bị khác → dừng ngay, không gửi', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  server.user(e.uid).consent.remote_sync_activity = false;
  await addEvents(e, 2);
  await e.cloud.run('test');
  assert.equal(server.requests('/v1/sync/events').length, 0);
  assert.equal((await e.cloud.status()).account.consent.activity, false);
});

// ------------------------------------------------------------------ thực thể
async function addKnowledge(e, phrase) {
  const r = await e.tracker.saveKnowledge({ type: 'collocation', fields: { phrase }, masteryLevel: 1 });
  return r.knowledgeId;
}

test('kiến thức: gửi kèm revision; sửa ở máy khác → máy này (chưa sửa) nhận bản mới; cả hai cùng sửa → xung đột, không LWW', async () => {
  const server = new FakeEos();
  const now = clock();
  const a = env({ server, now });
  await ready(a, { activity: false, knowledge: true, email: 'k@example.test' });
  const kid = await addKnowledge(a, 'take part in');
  await a.cloud.run('push');
  assert.equal(server.user(a.uid).entities.knowledge.get(kid).revision, 1);
  // Thiết bị thứ hai, cùng tài khoản.
  const b = env({ server, now });
  await ready(b, { activity: false, knowledge: true, email: 'k@example.test' });
  await b.cloud.run('pull');
  const onB = await b.db.get('knowledge', kid);
  assert.equal(onB.fields.phrase, 'take part in', 'máy B nhận kiến thức');
  await b.db.write([{ store: 'knowledge', type: 'put', value: { ...onB, note: 'sửa ở máy B', updatedAt: now() } }]);
  await b.cloud.run('push');
  assert.equal(server.user(a.uid).entities.knowledge.get(kid).revision, 2);
  await a.cloud.run('pull');
  assert.equal((await a.db.get('knowledge', kid)).note, 'sửa ở máy B', 'A chưa sửa → nhận bản máy chủ');
  // Cả hai cùng sửa.
  const ka = await a.db.get('knowledge', kid);
  await a.db.write([{ store: 'knowledge', type: 'put', value: { ...ka, note: 'A sửa lần 2' } }]);
  const kb = await b.db.get('knowledge', kid);
  await b.db.write([{ store: 'knowledge', type: 'put', value: { ...kb, note: 'B sửa lần 2' } }]);
  await b.cloud.run('push');
  await a.cloud.run('push');
  assert.equal(server.user(a.uid).entities.knowledge.get(kid).record.note, 'B sửa lần 2', 'không ghi đè (không LWW)');
  const conflicts = await a.cloud.conflicts();
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].reason, 'revision_conflict');
  assert.equal((await a.cloud.status()).state, 'conflict');
  assert.equal((await a.db.get('knowledge', kid)).note, 'A sửa lần 2', 'bản cục bộ giữ nguyên tới khi người dùng chọn');
  // Gộp có xác nhận.
  const merged = a.LAC.CloudSync.suggestMerge('knowledge', conflicts[0].local, server.user(a.uid).entities.knowledge.get(kid).record);
  assert.match(merged.note, /A sửa lần 2[\s\S]*B sửa lần 2/);
  await a.cloud.resolveConflict(conflicts[0].id, 'merge', merged);
  await a.cloud.run('push');
  assert.match(server.user(a.uid).entities.knowledge.get(kid).record.note, /A sửa lần 2/);
  assert.equal(server.user(a.uid).entities.knowledge.get(kid).revision, 4);
  assert.equal((await a.cloud.conflicts()).length, 0);
});

test('tiết kiệm lượt gọi: changeCursor không đổi → bỏ qua kéo về; thay đổi từ máy khác → kéo lại', async () => {
  const server = new FakeEos();
  const now = clock();
  const a = env({ server, now });
  await ready(a, { activity: false, knowledge: true, email: 'cc@example.test' });
  const kid = await addKnowledge(a, 'carry out');
  await a.cloud.run('push');                     // đẩy → bộ đếm máy chủ tăng → lượt này vẫn kéo (giá trị đầu lượt cũ)
  await a.cloud.run('settle');                   // kéo hoàn chỉnh với changeCursor hiện tại → ghi nhận
  const pulls = () => server.requests('/v1/sync/changes/').length + server.requests('/v1/sync/tombstones').length;
  const before = pulls();
  const statusBefore = server.requests('/v1/sync/status').length;
  const idle = await a.cloud.run('idle');
  assert.equal(idle.pullSkipped, true);
  assert.equal(pulls(), before, 'không gọi changes/tombstones khi không có gì mới');
  assert.equal(server.requests('/v1/sync/status').length, statusBefore + 1, 'lượt rảnh chỉ còn 1 yêu cầu trạng thái');
  assert.equal((await a.cloud.status()).state, 'synced');
  // Máy B sửa → bộ đếm tăng → A kéo lại và nhận thay đổi.
  const b = env({ server, now });
  await ready(b, { activity: false, knowledge: true, email: 'cc@example.test' });
  await b.cloud.run('pull');
  const onB = await b.db.get('knowledge', kid);
  await b.db.write([{ store: 'knowledge', type: 'put', value: { ...onB, note: 'sửa ở B', updatedAt: now() } }]);
  await b.cloud.run('push');
  const r = await a.cloud.run('after-b');
  assert.notEqual(r.pullSkipped, true);
  assert.equal((await a.db.get('knowledge', kid)).note, 'sửa ở B');
  // Bia mộ cũng làm bộ đếm tăng → không bị bỏ sót.
  await a.cloud.run('settle2');
  await b.cloud.deleteServerRecord('knowledge', kid);
  const r2 = await a.cloud.run('after-delete');
  assert.notEqual(r2.pullSkipped, true);
  // C-12 (PO 2026-12-20): bia mộ knowledge → tự xoá theo trên máy này (không còn thẻ hỏi).
  assert.equal(await a.db.get('knowledge', kid), undefined);
  assert.equal((await a.cloud.status()).remoteKnowledgeDeletes.count, 1);
});

test('xoá trên máy không bị kéo về lại; "Xoá dữ liệu cục bộ" giữ sổ entitySync (không nội dung)', async () => {
  const server = new FakeEos();
  const now = clock();
  const a = env({ server, now });
  await ready(a, { activity: false, knowledge: true });
  const kid = await addKnowledge(a, 'in charge of');
  const kept = await addKnowledge(a, 'take over');
  await a.cloud.run('push');
  await a.tracker.deleteKnowledge(kid);
  // Máy chủ có thay đổi mới cho chính bản ghi đó (từ máy khác).
  const s = server.user(a.uid).entities.knowledge.get(kid);
  server.user(a.uid).entities.knowledge.set(kid, { ...s, record: { ...s.record, note: 'máy khác' }, revision: 2, changeSeq: ++server.user(a.uid).seq });
  await a.cloud.run('pull');
  assert.equal(await a.db.get('knowledge', kid), undefined, 'không chèn lại bản đã xoá trên máy');
  // WP4 (C-12, PO duyệt 2026-12-20): xoá MỘT mục khi đồng bộ kiến thức đang bật → lệnh xoá máy chủ (bia mộ). Trước WP4: chỉ trên máy.
  assert.equal(server.user(a.uid).entities.knowledge.has(kid), false, 'C-12: mục đã xoá trên máy được xoá trên máy chủ');
  assert.equal(server.user(a.uid).entities.knowledge.has(kept), true);
  await a.storage.clearAll();
  assert.ok((await a.db.getAll('entitySync')).length >= 1, 'sổ entitySync giữ lại');
  assert.equal((await a.db.getAll('syncBatches')).length, 0, 'lô (có nội dung) bị xoá');
  assert.equal(server.user(a.uid).entities.knowledge.size, 1, 'xoá cục bộ không xoá dữ liệu máy chủ');
  // "Xoá dữ liệu cục bộ" KHÔNG phải xoá từng mục: lượt đồng bộ sau đó không sinh lệnh xoá máy chủ, không kéo lại bản đã xoá trên máy.
  await a.cloud.run('after-clear');
  assert.equal(server.user(a.uid).entities.knowledge.has(kept), true, 'CLEAR_ALL không lan truyền xoá lên máy chủ');
  assert.equal(await a.db.get('knowledge', kept), undefined, 'không tự khôi phục dữ liệu đã xoá trên máy');
});

test('bia mộ knowledge (C-12, PO 2026-12-20): bản ghi bị xoá trên máy chủ → tự xoá trên máy, không gửi lại; mục đã chọn "giữ chỉ trên máy" thì giữ', async () => {
  const server = new FakeEos();
  const a = env({ server });
  await ready(a, { activity: false, knowledge: true });
  const kid = await addKnowledge(a, 'look forward to');
  const kept = await addKnowledge(a, 'keep up with');
  await a.cloud.run('push');
  // Người dùng từng chọn giữ "kept" chỉ trên máy (localOnly) → bia mộ sau đó không xoá, không hỏi lại.
  const esId = `${a.uid}|knowledge|${kept}`;
  const es = await a.db.get('entitySync', esId);
  assert.ok(es, 'sổ entitySync có mục');
  await a.db.write([{ store: 'entitySync', type: 'put', value: { ...es, localOnly: true } }]);
  await a.cloud.deleteServerRecord('knowledge', kid);
  await a.cloud.deleteServerRecord('knowledge', kept);
  await a.cloud.run('pull');
  assert.equal(await a.db.get('knowledge', kid), undefined, 'tự xoá theo');
  assert.ok(await a.db.get('knowledge', kept), 'mục giữ chỉ trên máy không bị xoá');
  assert.deepEqual(await a.cloud.conflicts(), [], 'không có thẻ hỏi');
  const n = server.requests('/v1/sync/entities/knowledge').length;
  await a.cloud.run('again');
  assert.equal(server.requests('/v1/sync/entities/knowledge').length, n, 'không gửi lại bản đã xoá');
});

test('EOS10: xoá toàn bộ trên máy chủ (từ thiết bị khác) → bỏ lô cũ, chặn dữ liệu trước mốc xoá, xác nhận SAU khi xử lý', async () => {
  const server = new FakeEos();
  const now = clock();
  const a = env({ server, now });
  await ready(a);
  await addEvents(a, 2);
  await a.cloud.run('push');
  const oldPending = await addEvents(a, 2);
  server.fault('POST /functions/v1/eos-api/v1/sync/events', 'before');
  await a.cloud.run('fail');
  assert.equal((await a.batches.open('events')).length, 1);
  now.add(1000);
  // Thiết bị khác xoá toàn bộ.
  server.user(a.uid).events.clear();
  server.user(a.uid).generation++;
  server.user(a.uid).clearedAt = now();
  now.add(1000);
  const fresh = await addEvents(a, 1);
  now.add(3600000);
  const r = await a.cloud.run('after-delete');
  assert.equal(r.state, 'ok');
  const sent = [...server.user(a.uid).events.keys()];
  assert.deepEqual(sent, fresh, 'chỉ dữ liệu sau mốc xoá được gửi');
  for (const id of oldPending) assert.ok(!sent.includes(id), 'dữ liệu đã xoá không tự quay lại');
  assert.deepEqual(await statusOf(a, oldPending), ['pending', 'pending'], 'vẫn giữ trên máy');
  const acc = await a.authStore.account(a.uid);
  assert.equal(acc.generationCutoff, server.user(a.uid).clearedAt);
  assert.equal(acc.notice.kind, 'server_data_deleted');
  const order = server.calls.map((c) => c.path);
  const ackAt = order.findIndex((p) => p.includes('acknowledge-generation'));
  assert.ok(ackAt > 0);
  assert.equal((await a.batches.open('events')).length, 0);
  const st = await a.cloud.status();
  assert.equal(st.pending.events, 0);
  assert.equal(st.pending.localOnly >= 2, true);
});

test('xuất đám mây: phân trang, tiếp tục sau gián đoạn, đủ dữ liệu', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await ready(e);
  await addEvents(e, 7);
  await e.cloud.run('push');
  server.fault('/v1/privacy/export/knowledge_entries', 'before');
  await assert.rejects(e.cloud.startExport());
  const job = await e.authStore.get('export');
  assert.equal(job.status, 'running');
  assert.equal(job.section, 1, 'đã xong mục 1');
  await e.cloud.continueExport();
  const bundle = await e.cloud.exportBundle();
  assert.equal(bundle.format, 'english-os-cloud-export');
  assert.equal(bundle.sections.learning_events.length, 7);
  await e.cloud.clearExport();
  assert.equal(await e.cloud.exportBundle(), null);
});

test('cấu hình: từ chối khoá bí mật / service-role và địa chỉ lạ', async () => {
  const server = new FakeEos();
  const e = env({ server });
  await assert.rejects(e.cloud.configure({ supabaseUrl: 'https://evil.example.com', publishableKey: PUB_KEY }), { code: 'invalid_url' });
  await assert.rejects(e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: 'sb_secret_abcdefghijklmnopqrstuvwxyz' }), { code: 'invalid_key' });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const svc = `${b64({ alg: 'HS256' })}.${b64({ role: 'service_role' })}.sig_sig_sig`;
  await assert.rejects(e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: svc }), { code: 'secret_key_rejected' });
  assert.equal(server.calls.length, 0);
});
