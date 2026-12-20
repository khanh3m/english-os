// Tích hợp đầu-cuối CỤC BỘ: mã thật của extension v0.3.0 (SessionTracker, EventQueue, SyncEngine, CloudSync, AuthClient, ApiClient,
// IndexedDB giả lập bằng fake-indexeddb) ↔ gateway cục bộ (GoTrue thật + eos-api + PostgreSQL thật). Đăng nhập bằng mã OTP thật
// (SMTP giả cục bộ). Chỉ dữ liệu TỔNG HỢP. Không có kết nối nào ra ngoài máy.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { gateway, ROOT, uuid, LOCAL_PUBLISHABLE_KEY, api, legacyBuild010 } from './helpers.js';
import { waitForCode } from '../scripts/smtp-sink.mjs';

const EXT_ROOT = path.resolve(ROOT, '..', 'lac-copilot');
const require = createRequire(path.join(EXT_ROOT, 'package.json'));
const { backend, page, EXAM_DET, IDBFactory } = require('./tests/helpers/env.js');

let g;
test.before(async () => { g = await gateway(); });
test.after(async () => { await g?.close(); });

/** Một "extension" trong Node: cùng các module của service worker, fetch thật tới gateway. */
function extension({ factory = new IDBFactory(), name = 'ext-' + uuid(), fetchImpl } = {}) {
  const now = () => Date.now();
  const b = backend({ now, factory, name });
  const L = b.LAC;
  const authStore = new L.AuthStore(factory, 'lac-auth-' + name);
  const f = fetchImpl || ((...a) => fetch(...a));
  const auth = new L.AuthClient({ store: authStore, fetchImpl: f, now, hasPermission: async (o) => o === g.url });
  const apiClient = new L.ApiClient({ auth, fetchImpl: f });
  const batches = new L.BatchStore({ db: b.db, now });
  const engine = new L.SyncEngine({ queue: b.queue, batches, now });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store: authStore, auth, api: apiClient, engine, batches, now });
  return { ...b, authStore, auth, apiClient, batches, engine, cloud, factory, name };
}

async function signIn(x, email) {
  await x.cloud.configure({ supabaseUrl: g.url, publishableKey: LOCAL_PUBLISHABLE_KEY });
  const since = Date.now();
  await x.cloud.requestOtp(email);
  const code = await waitForCode(email, since);
  const r = await x.cloud.verifyOtp(email, code, { deviceLabel: 'Máy test ' + x.name.slice(0, 8) });
  x.uid = r.userId;
  return r;
}

async function seed(x) {
  const { LAC, now } = x;
  const PT = LAC.Constants.PageType;
  const ET = LAC.Constants.EventType;
  const p = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  await x.tracker.ingest([p.enter(), p.mk(ET.QUESTION_ANSWERED, { qid: '310880', answeredCount: 1, totalQuestions: 6 }), p.mk(ET.SUBMIT_INTENT, {}), p.mk(ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  const r = page(LAC, now, { pageType: PT.RESULT, resultId: String(50000000 + Math.floor(Math.random() * 999999)), detection: { mode: 'PRACTICE' } });
  const res = await x.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const sid = res.instances[r.instanceId].sessionId;
  await x.tracker.saveNote({ sessionId: sid, text: 'ghi chú tổng hợp' });
  await x.tracker.saveReviewItem({ sessionId: sid, resultId: r.resultId, questionNumber: 2, errorCategory: 'VOCABULARY' });
  const k = await x.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in ' + uuid().slice(0, 6) }, masteryLevel: 1 });
  return { sid, knowledgeId: k.knowledgeId };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('EXT1 luồng đầy đủ: OTP → thiết bị → đồng ý → đẩy event + thực thể → biên nhận → không xung đột giả khi kéo về', async () => {
  const x = extension();
  const email = `ext-${uuid()}@example.test`;
  await signIn(x, email);
  const st0 = await x.cloud.status();
  assert.equal(st0.state, 'local_only', 'đăng nhập nhưng chưa đồng ý → chưa đồng bộ');
  assert.ok(st0.account.deviceId, 'thiết bị do máy chủ cấp');
  await sleep(5);
  await x.cloud.setConsent('activity', true);
  await x.cloud.setConsent('knowledge', true);
  await sleep(5);
  const { knowledgeId } = await seed(x);
  // Phiên vừa kết thúc ⇒ đủ điều kiện; phiên ACTIVE (nếu có) chờ 10 phút đứng yên.
  const r = await x.cloud.run('test');
  assert.equal(r.state, 'ok', JSON.stringify(r.error));
  const events = await x.db.getAll('events');
  const eligible = events.filter((e) => e.eventType !== 'HEARTBEAT');
  const synced = events.filter((e) => e.syncStatus === 'synced');
  assert.equal(synced.length, eligible.length, 'mọi event đủ điều kiện đã có biên nhận');
  assert.equal(events.filter((e) => e.syncStatus === 'dead' || e.syncStatus === 'failed').length, 0, JSON.stringify(events.map((e) => e.lastSyncError).filter(Boolean)));
  for (const t of ['session', 'note', 'review_item', 'knowledge', 'result']) {
    assert.ok(r.entities[t] && r.entities[t].acked >= 1 && r.entities[t].failed === 0, `${t}: ${JSON.stringify(r.entities[t])}`);
  }
  const a = await x.authStore.account(x.uid);
  const st = await api(g.url, (await x.authStore.get('session')).accessToken, 'GET', `/v1/sync/status?deviceId=${a.deviceId}`);
  assert.equal(st.body.serverCounts.events, synced.length);
  assert.equal(st.body.serverCounts.knowledge, 1);
  assert.ok(st.body.serverCounts.sessions >= 1, 'phiên đã kết thúc có trên máy chủ');
  assert.equal((await x.db.getAll('entitySync')).filter((e) => e.rejectReason).length, 0, 'không bản ghi nào bị máy chủ từ chối');
  // Lượt sau: kéo về chính bản ghi của mình → không xung đột giả do khác biểu diễn (định dạng client ↔ DB).
  const r2 = await x.cloud.run('again');
  assert.equal(r2.state, 'ok');
  assert.deepEqual(await x.cloud.conflicts(), []);
  assert.equal((await x.cloud.status()).state, 'synced');
  // Lượt rảnh trên máy chủ thật: changeCursor không đổi → không gọi changes/tombstones.
  const r3 = await x.cloud.run('idle');
  assert.equal(r3.pullSkipped, true, 'lượt rảnh bỏ qua kéo về');
  assert.equal((await x.cloud.status()).label, 'Đã đồng bộ');
  assert.ok(await x.db.get('knowledge', knowledgeId));
});

test('EXT2 mất phản hồi sau commit (máy chủ thật) → cùng batchId, máy chủ phát lại biên nhận', async () => {
  let drop = 1;
  const fetchImpl = async (url, init) => {
    const res = await fetch(url, init);
    if (drop > 0 && String(url).endsWith('/v1/sync/events')) {
      drop--;
      await res.arrayBuffer();
      throw new TypeError('Failed to fetch');
    }
    return res;
  };
  const x = extension({ fetchImpl });
  await signIn(x, `ext-${uuid()}@example.test`);
  await sleep(5);
  await x.cloud.setConsent('activity', true);
  await sleep(5);
  await seed(x);
  const r1 = await x.cloud.run('t1');
  assert.equal(r1.state, 'offline');
  const [b] = await x.batches.open('events');
  assert.ok(b);
  await x.batches.update(b.batchId, { nextAttemptAt: Date.now() - 1 });
  const r2 = await x.cloud.run('t2');
  assert.equal(r2.state, 'ok');
  const done = await x.batches.get(b.batchId);
  assert.equal(done.status, 'done');
  assert.equal(done.receipt.replayed, true, 'biên nhận phát lại từ máy chủ');
  const left = (await x.db.getAll('events')).filter((e) => e.syncStatus !== 'synced' && e.eventType !== 'HEARTBEAT');
  assert.equal(left.length, 0);
});

test('EXT3 hai thiết bị cùng tài khoản: kéo về, sửa đồng thời → xung đột (không LWW), giải quyết "dùng bản máy chủ"', async () => {
  // v0.4.0 (WP1): kịch bản xung đột dùng GHI CHÚ — với backend 0.1 + DB 0011, client 0.4.0 không kéo kiến thức (xem EXT3b).
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  await A.tracker.saveNote({ text: 'ghi chú tổng hợp ' + uuid().slice(0, 6) });
  const [n] = await A.db.getAll('notes');
  assert.equal((await A.cloud.run('a1')).state, 'ok');
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  assert.equal((await B.cloud.run('b1')).state, 'ok');
  const onB = await B.db.get('notes', n.noteId);
  assert.ok(onB, 'B kéo được ghi chú của A');
  assert.deepEqual(await B.cloud.conflicts(), []);
  await B.db.write([{ store: 'notes', type: 'put', value: { ...onB, text: 'B sửa', updatedAt: Date.now() } }]);
  const onA = await A.db.get('notes', n.noteId);
  await A.db.write([{ store: 'notes', type: 'put', value: { ...onA, text: 'A sửa', updatedAt: Date.now() } }]);
  assert.equal((await B.cloud.run('b2')).state, 'ok');
  assert.equal((await A.cloud.run('a2')).state, 'ok');
  const [c] = await A.cloud.conflicts();
  assert.ok(c, 'A có xung đột');
  assert.equal(c.reason, 'revision_conflict');
  assert.equal((await A.db.get('notes', n.noteId)).text, 'A sửa', 'chưa ghi đè bản trên máy');
  await A.cloud.resolveConflict(c.id, 'server');
  assert.equal((await A.db.get('notes', n.noteId)).text, 'B sửa');
  assert.equal((await A.cloud.run('a3')).state, 'ok');
  assert.deepEqual(await A.cloud.conflicts(), []);
});

test('EXT3b ma trận: client 0.4.0 × backend 0.1 (mã 0.1.0 thật từ git) × DB 0013 — kiến thức 1.3 được GỬI đủ trường; KHÔNG kéo kiến thức (phép chiếu 1.2) → không mất trường', async () => {
  // WP4: backend trong repo đã là 0.2.0 → kịch bản backend 0.1 (bản đang chạy trên dev) dùng đúng mã 0.1.0 tại checkpoint WP1.2.
  // Extension chỉ cho phép http://127.0.0.1:54321 → tạm đóng gateway 0.2, chạy gateway 0.1.0 cùng cổng, mở lại 0.2 sau test.
  const build = await legacyBuild010();
  await g.close();
  const lg = await gateway({}, { build });
  try {
    assert.equal((await api(lg.url, null, 'GET', '/health')).body.version, '0.1.0', 'đúng là eos-api 0.1.0');
    const email = `ext-${uuid()}@example.test`;
    const A = extension();
    await signIn(A, email);
    await sleep(5);
    await A.cloud.setConsent('knowledge', true);
    await sleep(5);
    const k = await A.tracker.saveKnowledge({ type: 'idiom', fields: { term: 'break the ice ' + uuid().slice(0, 6), meaning: 'phá băng' }, senseKey: 'phá vỡ ngại ngùng',
      context: { text: 'He told a joke to break the ice.', authoredBy: 'user', sourceKind: 'own_sentence' } });
    const r = await A.cloud.run('a1');
    assert.equal(r.state, 'ok');
    assert.deepEqual(r.pulled.knowledge, { skipped: 'legacy_projection', complete: false }, 'backend 0.1 chỉ trả phép chiếu 1.2 → client 1.3 không kéo kiến thức');
    const token = (await A.authStore.get('session')).accessToken;
    const acc = await A.authStore.account(A.uid);
    const st = await api(lg.url, token, 'GET', `/v1/sync/status?deviceId=${acc.deviceId}`);
    assert.deepEqual(st.body.capabilities, { knowledgeSchema: '1.3.0', reviewLog: true, knowledgePull: 'legacy_1_2' }, 'capabilities đi xuyên backend 0.1');
    assert.equal(st.body.serverCounts.knowledge, 1, 'mục 1.3 (loại idiom) đã lên máy chủ');
    const pulled = await api(lg.url, token, 'GET', '/v1/sync/changes/knowledge?after=0&limit=50');
    assert.equal(pulled.body.items.length, 0, 'phép chiếu 1.2 ẩn loại idiom với backend 0.1');
    const B = extension();
    await signIn(B, email);
    await sleep(5);
    await B.cloud.setConsent('knowledge', true);
    assert.equal((await B.cloud.run('b1')).state, 'ok');
    assert.equal(await B.db.get('knowledge', k.knowledgeId), undefined, 'B chưa nhận (cần backend 0.2 — xem EXT3c), không nhận bản thiếu trường');
    const onA = await A.db.get('knowledge', k.knowledgeId);
    assert.equal(onA.senseKey, 'phá vỡ ngại ngùng', 'bản trên A nguyên vẹn');
  } finally { await lg.close(); g = await gateway(); }
});

test('EXT3c ma trận (WP4): client 0.4.0 × backend 0.2 × DB 0013 — capabilities client_schema → B kéo kiến thức 1.3 ĐỦ trường (loại idiom, senseKey, context, origin)', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const k = await A.tracker.saveKnowledge({ type: 'idiom', fields: { term: 'hit the books ' + uuid().slice(0, 6), meaning: 'học chăm' }, senseKey: 'ôn bài',
    context: { text: 'I need to hit the books tonight.', authoredBy: 'user', sourceKind: 'own_sentence' } });
  const ra = await A.cloud.run('a1');
  assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
  assert.equal(ra.pulled.knowledge.skipped, undefined, 'backend 0.2: client 1.3 được kéo kiến thức');
  const token = (await A.authStore.get('session')).accessToken;
  const acc = await A.authStore.account(A.uid);
  const caps = (await api(g.url, token, 'GET', `/v1/sync/status?deviceId=${acc.deviceId}`)).body.capabilities;
  assert.equal(caps.knowledgePull, 'client_schema');
  assert.equal(caps.apiVersion, '0.2.0');
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  const rb = await B.cloud.run('b1');
  assert.equal(rb.state, 'ok', JSON.stringify(rb.error));
  const onB = await B.db.get('knowledge', k.knowledgeId);
  assert.ok(onB, 'B nhận mục idiom');
  const onA = await A.db.get('knowledge', k.knowledgeId);
  for (const f of ['type', 'senseKey', 'context', 'origin', 'provenance', 'schemaVersion', 'learningStatus', 'reviewState']) {
    assert.deepEqual(onB[f], onA[f], `trường ${f} giữ nguyên qua máy chủ`);
  }
  assert.deepEqual(onB.fields, onA.fields);
  assert.deepEqual(await B.cloud.conflicts(), [], 'không xung đột giả');
  // Lượt sau của A: bản kéo về trùng băm → không xung đột, không đẩy lại.
  assert.equal((await A.cloud.run('a2')).state, 'ok');
  assert.deepEqual(await A.cloud.conflicts(), []);
});

test('EXT4 xoá toàn bộ trên máy chủ (EOS10 thật) → xác nhận thế hệ, dữ liệu cũ không quay lại, dữ liệu mới đồng bộ tiếp', async () => {
  const x = extension();
  await signIn(x, `ext-${uuid()}@example.test`);
  await sleep(5);
  await x.cloud.setConsent('activity', true);
  await sleep(5);
  await seed(x);
  assert.equal((await x.cloud.run('t1')).state, 'ok');
  await x.cloud.deleteServerAll('DELETE_ALL_MY_LEARNING_DATA');
  const acc = await x.authStore.account(x.uid);
  assert.ok(acc.generationCutoff > 0);
  assert.equal(acc.notice.kind, 'server_data_deleted');
  const token = (await x.authStore.get('session')).accessToken;
  let st = await api(g.url, token, 'GET', `/v1/sync/status?deviceId=${acc.deviceId}`);
  assert.equal(st.body.resyncRequired, false, 'đã xác nhận thế hệ mới');
  assert.equal(st.body.serverCounts.events, 0);
  await sleep(10);
  await x.cloud.setIncludeHistory(true); // kể cả khi chọn đưa lịch sử: dữ liệu trước mốc xoá vẫn không gửi lại
  await seed(x);
  assert.equal((await x.cloud.run('t2')).state, 'ok');
  st = await api(g.url, token, 'GET', `/v1/sync/status?deviceId=${acc.deviceId}`);
  const fresh = (await x.db.getAll('events')).filter((e) => e.createdAt >= acc.generationCutoff && e.eventType !== 'HEARTBEAT');
  assert.equal(st.body.serverCounts.events, fresh.length, 'chỉ dữ liệu sau mốc xoá');
});

test('EXT5 chuyển tài khoản trên cùng extension: dữ liệu của A không sang B', async () => {
  const x = extension();
  await signIn(x, `ext-a-${uuid()}@example.test`);
  const uidA = x.uid;
  await sleep(5);
  await x.cloud.setConsent('activity', true);
  await sleep(5);
  await seed(x);
  await x.cloud.signOut();
  await signIn(x, `ext-b-${uuid()}@example.test`);
  assert.notEqual(x.uid, uidA);
  await sleep(5);
  await x.cloud.setConsent('activity', true);
  await x.cloud.setIncludeHistory(true);
  assert.equal((await x.cloud.run('b')).state, 'ok');
  const acc = await x.authStore.account(x.uid);
  const st = await api(g.url, (await x.authStore.get('session')).accessToken, 'GET', `/v1/sync/status?deviceId=${acc.deviceId}`);
  assert.equal(st.body.serverCounts.events, 0, 'B không nhận event tạo trong cửa sổ của A');
  const pendingA = (await x.db.getAll('events')).filter((e) => e.syncStatus === 'pending' && e.eventType !== 'HEARTBEAT');
  assert.ok(pendingA.length > 0, 'dữ liệu của A vẫn giữ trên máy, chờ A');
});
