// Tích hợp đầu-cuối CỤC BỘ: mã thật của extension v0.3.0 (SessionTracker, EventQueue, SyncEngine, CloudSync, AuthClient, ApiClient,
// IndexedDB giả lập bằng fake-indexeddb) ↔ gateway cục bộ (GoTrue thật + eos-api + PostgreSQL thật). Đăng nhập bằng mã OTP thật
// (SMTP giả cục bộ). Chỉ dữ liệu TỔNG HỢP. Không có kết nối nào ra ngoài máy.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { gateway, ROOT, uuid, LOCAL_PUBLISHABLE_KEY, api, legacyBuild010, superDb } from './helpers.js';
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

test('EXT8 (WP4) nhật ký ôn hai thiết bị: A ôn → B kéo lượt ôn + phát lại SRS giống A; B ôn tiếp → A hội tụ; không xung đột, không gửi lặp', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const { knowledgeId } = await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'agenda ' + uuid().slice(0, 6), meaningVi: 'chương trình nghị sự' } });
  await A.tracker.recordReview({ knowledgeId, grade: 'good' });
  await sleep(2);
  await A.tracker.recordReview({ knowledgeId, grade: 'hard' });
  const ra = await A.cloud.run('a1');
  assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
  assert.equal(ra.entities.review_log.acked, 2, 'hai lượt ôn của A lên máy chủ sau mục cha');
  const token = (await A.authStore.get('session')).accessToken;
  assert.equal((await api(g.url, token, 'GET', '/v1/sync/changes/review-log?after=0')).body.items.length, 2);

  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  const rb = await B.cloud.run('b1');
  assert.equal(rb.state, 'ok', JSON.stringify(rb.error));
  assert.equal(rb.pulled.review_log.applied, 2);
  const kA = await A.db.get('knowledge', knowledgeId);
  let kB = await B.db.get('knowledge', knowledgeId);
  assert.equal((await B.db.getAllByIndex('reviewLog', 'byKnowledge', knowledgeId)).length, 2);
  assert.deepEqual(kB.srs, kA.srs, 'SRS phát lại trên B trùng A');
  assert.equal(kB.learningStatus, kA.learningStatus);
  assert.deepEqual(kB.mastery, kA.mastery);
  assert.deepEqual(await B.cloud.conflicts(), []);
  const rb2 = await B.cloud.run('b2');
  assert.equal((rb2.entities.knowledge || {}).pushed || 0, 0, 'phát lại không làm mục "bẩn" giả');
  assert.equal((rb2.entities.review_log || {}).pushed || 0, 0, 'lượt ôn kéo về không bị gửi ngược lên');

  await sleep(2);
  await B.tracker.recordReview({ knowledgeId, grade: 'again' });
  const rb3 = await B.cloud.run('b3');
  assert.equal(rb3.entities.review_log.acked, 1);
  const ra2 = await A.cloud.run('a2');
  assert.equal(ra2.state, 'ok', JSON.stringify(ra2.error));
  assert.equal(ra2.pulled.review_log.applied, 1, 'A nhận đúng một lượt ôn mới (của B)');
  const kA2 = await A.db.get('knowledge', knowledgeId);
  kB = await B.db.get('knowledge', knowledgeId);
  assert.equal(kA2.srs.reviewCount, 3);
  assert.deepEqual(kA2.srs, kB.srs, 'hai thiết bị hội tụ cùng SRS');
  assert.equal(kA2.srs.lastGrade, 'again');
  assert.deepEqual(await A.cloud.conflicts(), []);
  assert.deepEqual(await B.cloud.conflicts(), []);
  assert.equal((await api(g.url, token, 'GET', '/v1/sync/changes/review-log?after=0')).body.items.length, 3, 'máy chủ có đúng 3 lượt, không trùng');
});

test('EXT9 (WP4) ôn ĐỒNG THỜI cùng một mục trên hai máy (ngoại tuyến) → tự hợp nhất dẫn xuất, không xung đột giả; sửa NỘI DUNG đồng thời vẫn là xung đột', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const { knowledgeId } = await A.tracker.saveKnowledge({ type: 'collocation', fields: { term: 'meet a deadline ' + uuid().slice(0, 6), meaningVi: 'kịp hạn chót' } });
  assert.equal((await A.cloud.run('a0')).state, 'ok');
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  assert.equal((await B.cloud.run('b0')).state, 'ok');
  assert.ok(await B.db.get('knowledge', knowledgeId));

  // Cả hai ôn khi chưa đồng bộ với nhau.
  await A.tracker.recordReview({ knowledgeId, grade: 'good' });
  await sleep(3);
  await B.tracker.recordReview({ knowledgeId, grade: 'again' });
  assert.equal((await A.cloud.run('a1')).state, 'ok');
  const rb1 = await B.cloud.run('b1');
  assert.equal(rb1.state, 'ok', JSON.stringify(rb1.error));
  assert.equal(rb1.entities.knowledge.conflicts, 1, 'tiền đề: đẩy knowledge của B bị máy chủ từ chối vì revision cũ');
  assert.deepEqual(await B.cloud.conflicts(), [], 'nhưng chỉ khác dẫn xuất → tự hợp nhất khi kéo, không hỏi người dùng');
  for (let i = 0; i < 2; i++) {
    assert.equal((await A.cloud.run('a' + (i + 2))).state, 'ok');
    assert.equal((await B.cloud.run('b' + (i + 2))).state, 'ok');
  }
  const kA = await A.db.get('knowledge', knowledgeId);
  const kB = await B.db.get('knowledge', knowledgeId);
  assert.equal(kA.srs.reviewCount, 2);
  assert.deepEqual(kA.srs, kB.srs, 'hội tụ: cùng SRS phát lại từ cùng 2 lượt ôn');
  assert.equal(kA.learningStatus, kB.learningStatus);
  assert.deepEqual(kA.mastery, kB.mastery);
  assert.deepEqual(await A.cloud.conflicts(), []);
  assert.deepEqual(await B.cloud.conflicts(), []);

  // Sửa nội dung đồng thời: vẫn là xung đột thật (không tự gộp nội dung).
  const okA = await A.db.get('knowledge', knowledgeId);
  await A.db.write([{ store: 'knowledge', type: 'put', value: { ...okA, note: 'ghi chú của A', updatedAt: Date.now() } }]);
  const okB = await B.db.get('knowledge', knowledgeId);
  await B.db.write([{ store: 'knowledge', type: 'put', value: { ...okB, note: 'ghi chú của B', updatedAt: Date.now() } }]);
  assert.equal((await A.cloud.run('a9')).state, 'ok');
  assert.equal((await B.cloud.run('b9')).state, 'ok');
  const cs = await B.cloud.conflicts();
  assert.equal(cs.length, 1, 'khác nội dung → người dùng chọn');
  assert.equal((await B.db.get('knowledge', knowledgeId)).note, 'ghi chú của B', 'không ghi đè bản trên máy');
});

test('EXT10 (WP4, C-12) xoá một mục trên A khi đồng bộ kiến thức BẬT → máy chủ xoá (bia mộ) → B nhận bia mộ, TỰ xoá cục bộ kèm nhật ký ôn (PO 2026-12-20); không hồi sinh; xoá khi TẮT đồng bộ không lan truyền', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const t = uuid().slice(0, 6);
  const k1 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice ' + t, meaningVi: 'hoá đơn' } })).knowledgeId;
  const k2 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'receipt ' + t, meaningVi: 'biên lai' } })).knowledgeId;
  await A.tracker.recordReview({ knowledgeId: k1, grade: 'good' });
  assert.equal((await A.cloud.run('a1')).state, 'ok');
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  assert.equal((await B.cloud.run('b1')).state, 'ok');
  assert.equal((await B.db.getAllByIndex('reviewLog', 'byKnowledge', k1)).length, 1);

  await A.tracker.deleteKnowledge(k1);
  const ra = await A.cloud.run('a2');
  assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
  assert.deepEqual({ status: ra.serverDeletes.status, deleted: ra.serverDeletes.deleted }, { status: 'ok', deleted: 1 });
  const token = (await A.authStore.get('session')).accessToken;
  assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${k1}?clientSchema=1.3.0`)).status, 410, 'máy chủ: bia mộ');
  assert.equal((await api(g.url, token, 'GET', '/v1/sync/changes/review-log?after=0')).body.items.length, 0, 'nhật ký ôn trên máy chủ đi theo');

  const rb = await B.cloud.run('b2');
  assert.equal(rb.state, 'ok');
  // C-12 (PO 2026-12-20): B nhận bia mộ → TỰ XOÁ theo (không thẻ hỏi), được thông báo.
  assert.deepEqual(await B.cloud.conflicts(), [], 'không có thẻ hỏi');
  assert.equal(await B.db.get('knowledge', k1), undefined, 'B tự xoá theo');
  assert.equal((await B.cloud.status()).remoteKnowledgeDeletes.count, 1);
  assert.equal((await B.db.getAllByIndex('reviewLog', 'byKnowledge', k1)).length, 0, 'bia mộ thắng: nhật ký ôn trên B cũng xoá');
  for (const x of [A, B]) {
    assert.equal((await x.cloud.run('again')).state, 'ok');
    assert.equal(await x.db.get('knowledge', k1), undefined, 'không hồi sinh');
  }
  assert.ok(await B.db.get('knowledge', k2), 'mục khác không bị đụng');

  // Không hồi tố: xoá khi đồng bộ kiến thức TẮT → chỉ trên máy (như hộp xác nhận lúc đó), bật lại không gửi lệnh xoá.
  await A.cloud.setConsent('knowledge', false);
  await A.tracker.deleteKnowledge(k2);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  const ra3 = await A.cloud.run('a3');
  assert.equal(ra3.serverDeletes.deleted, 0);
  assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${k2}?clientSchema=1.3.0`)).status, 200, 'k2 vẫn trên máy chủ');
});

test('EXT11 (WP4) xoá theo nhóm: > 10 mục trên máy → MỘT lệnh delete-records; xoá trên máy chủ theo loại → máy ra lệnh giữ bản cục bộ, không thẻ hỏi; báo phiên bản + thông báo nâng cấp', async () => {
  const getRec = () => superDb(async (c) => (await c.query(`select value from eos.db_meta where key = 'extension_recommended_version'`)).rows[0].value);
  const setRec = (v) => superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'extension_recommended_version'`, [v]));
  const before = await getRec();
  try {
    const email = `ext-${uuid()}@example.test`;
    const A = extension();
    await signIn(A, email);
    await sleep(5);
    await A.cloud.setConsent('knowledge', true);
    await sleep(5);
    const C = A.LAC.Constants;
    const deviceId = (await A.cloud.status()).account.deviceId;
    // Giả lập thiết bị đã đăng ký từ bản cũ rồi được cập nhật: máy chủ còn ghi 0.3.1; máy chủ khuyến nghị đúng bản đang chạy.
    await superDb((c) => c.query(`update eos.devices set extension_version = '0.3.1', schema_version = '1.2.0' where device_id = $1`, [deviceId]));
    await setRec(C.EXTENSION_VERSION);
    const t = uuid().slice(0, 6);
    const colls = [];
    for (let i = 0; i < 11; i++) colls.push((await A.tracker.saveKnowledge({ type: 'collocation', fields: { term: `meet a deadline ${t} ${i}` } })).knowledgeId);
    const idiom = (await A.tracker.saveKnowledge({ type: 'idiom', fields: { term: 'once in a blue moon ' + t, meaning: 'hiếm khi' } })).knowledgeId;
    const keep = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'quota ' + t, meaningVi: 'hạn ngạch' } })).knowledgeId;
    const r1 = await A.cloud.run('a1');
    assert.equal(r1.state, 'ok', JSON.stringify(r1.error));
    const dev = await superDb(async (c) => (await c.query('select extension_version, schema_version from eos.devices where device_id = $1', [deviceId])).rows[0]);
    assert.deepEqual(dev, { extension_version: C.EXTENSION_VERSION, schema_version: C.SCHEMA_VERSION }, 'PATCH /v1/devices/{id} thật');
    assert.equal((await A.cloud.status()).account.upgrade, null, 'đã đúng bản khuyến nghị');
    const token = (await A.authStore.get('session')).accessToken;
    assert.equal((await api(g.url, token, 'GET', `/v1/sync/status?deviceId=${deviceId}`)).body.upgradeRecommended, false);

    // Xoá theo nhóm trên máy (11 mục > 10) → một lệnh /v1/privacy/delete-records.
    assert.equal((await A.tracker.deleteKnowledgeByFilter({ types: ['collocation'] })).deleted, 11);
    const r2 = await A.cloud.run('a2');
    assert.equal(r2.state, 'ok', JSON.stringify(r2.error));
    assert.deepEqual({ status: r2.serverDeletes.status, deleted: r2.serverDeletes.deleted }, { status: 'ok', deleted: 11 });
    for (const k of colls) assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${k}?clientSchema=1.3.0`)).status, 410);
    const pr = await superDb(async (c) => (await c.query(`select count(*)::int n from eos.privacy_requests p join eos.devices d on d.user_id = p.user_id where d.device_id = $1 and p.request_type = 'delete_selected'`, [deviceId])).rows[0].n);
    assert.equal(pr, 1, 'một lệnh xoá chọn lọc (không 11 lệnh)');

    // Xoá trên máy chủ theo loại (không xoá trên máy) → lượt kéo sau: máy ra lệnh GIỮ bản trên máy, không thẻ hỏi (C-12, PO 2026-12-20).
    const del = await A.cloud.deleteServerKnowledge({ types: ['idiom'] }, 'DELETE_KNOWLEDGE_SELECTION');
    assert.equal(del.deleted, 1);
    assert.ok(await A.db.get('knowledge', idiom), 'dữ liệu trên máy giữ nguyên');
    assert.equal((await A.cloud.run('a3')).state, 'ok');
    assert.deepEqual(await A.cloud.conflicts(), [], 'người dùng đã chọn giữ trên máy → không hỏi lại');
    assert.ok(await A.db.get('knowledge', idiom), 'dữ liệu trên máy ra lệnh vẫn giữ (đúng hộp xác nhận)');
    assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${keep}?clientSchema=1.3.0`)).status, 200, 'mục khác không bị đụng');

    // Máy chủ khuyến nghị bản mới hơn → chỉ thông báo, đồng bộ vẫn chạy.
    await setRec('0.9.0');
    const r4 = await A.cloud.run('a4');
    assert.equal(r4.state, 'ok');
    assert.deepEqual((await A.cloud.status()).account.upgrade, { recommended: true, version: '0.9.0' });
  } finally {
    await setRec(before);
  }
});

test('EXT12 (Phase 6B tích hợp WP2 × WP3 × WP4, C-12) A gộp thủ công + đánh dấu đã thuộc; B NGOẠI TUYẾN và có SỬA CHƯA ĐỒNG BỘ trên mục bị gộp → có mạng lại: B tự xoá mục bị gộp (bia mộ thắng), nhận nội dung gộp + trạng thái; không hồi sinh, không lệnh xoá ngược', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const t = uuid().slice(0, 6);
  const keep = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'schedule ' + t, meaning: 'lịch trình', example: 'Check the schedule.' } })).knowledgeId;
  const drop = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'shedule ' + t, meaning: 'lịch', example: 'A typo.' } })).knowledgeId;
  const st = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'agenda ' + t, meaning: 'chương trình nghị sự' } })).knowledgeId;
  assert.equal((await A.cloud.run('a1')).state, 'ok');
  let offline = false;
  const B = extension({ fetchImpl: (...a) => (offline ? Promise.reject(new TypeError('Failed to fetch')) : fetch(...a)) });
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  assert.equal((await B.cloud.run('b1')).state, 'ok');
  for (const k of [keep, drop, st]) assert.ok(await B.db.get('knowledge', k));

  // A: gộp thủ công (WP2) + đánh dấu đã thuộc (WP3, nhật ký status_set) → đồng bộ.
  const pv = await A.tracker.previewKnowledgeMerge({ keepId: keep, dropId: drop });
  await A.tracker.mergeKnowledge({ keepId: keep, dropId: drop, keepUpdatedAt: pv.keepUpdatedAt, dropUpdatedAt: pv.dropUpdatedAt });
  await A.tracker.setLearningStatus({ knowledgeId: st, status: 'mastered' });
  const ra = await A.cloud.run('a2');
  assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
  assert.equal(ra.serverDeletes.deleted, 1, 'mục bị gộp → lệnh xoá máy chủ');
  const token = (await A.authStore.get('session')).accessToken;
  assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${drop}?clientSchema=1.3.0`)).status, 410);

  // B: sửa mục bị gộp khi chưa biết (chưa đồng bộ) + ngoại tuyến.
  await B.tracker.saveKnowledge({ knowledgeId: drop, type: 'vocabulary', fields: { term: 'shedule ' + t, meaning: 'lịch (sửa trên B)', example: 'A typo.' } });
  offline = true;
  const off = await B.cloud.run('b-offline');
  assert.equal(off.state, 'offline');
  assert.ok(await B.db.get('knowledge', drop), 'ngoại tuyến: không mất gì');
  offline = false;
  const rb = await B.cloud.run('b2');
  assert.equal(rb.state, 'ok', JSON.stringify(rb.error));
  assert.equal(await B.db.get('knowledge', drop), undefined, 'bia mộ thắng bản sửa chưa đồng bộ (PO Q1)');
  assert.deepEqual(await B.cloud.conflicts(), []);
  assert.equal((await B.cloud.status()).remoteKnowledgeDeletes.count, 1);
  assert.deepEqual((await B.db.get('knowledge', keep)).fields, (await A.db.get('knowledge', keep)).fields, 'B nhận nội dung gộp');
  assert.equal((await B.db.get('knowledge', st)).learningStatus, 'mastered', 'B nhận trạng thái "đã thuộc" qua nhật ký status_set');
  assert.equal((await B.db.getAll('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED').length, 0, 'B không ghi lệnh xoá');

  // Không hồi sinh, không vòng lặp: nhiều lượt nữa trên cả hai máy; máy chủ chỉ có MỘT bia mộ, mục không quay lại.
  for (let i = 0; i < 2; i++) for (const x of [A, B]) assert.equal((await x.cloud.run('again' + i)).state, 'ok');
  assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${drop}?clientSchema=1.3.0`)).status, 410);
  const tomb = await superDb(async (c) => (await c.query(`select count(*)::int n from eos.data_tombstones where user_id = $1 and entity_type = 'knowledge'`, [A.uid])).rows[0].n);
  assert.equal(tomb, 1);
  for (const x of [A, B]) assert.equal(await x.db.get('knowledge', drop), undefined);
  assert.equal((await B.cloud.status()).remoteKnowledgeDeletes.count, 1, 'không đếm lại');
});

test('EXT13 (Phase 6C WP5) luồng ôn của side panel (ReviewService + reviewId do giao diện sinh) trên hai thiết bị NGOẠI TUYẾN, B lệch đồng hồ +2 ngày → hợp nhất, kẹp effectiveAt, cùng hàng đợi ôn; gửi lại reviewId không tạo lượt mới; đồng ý tắt/bật; xoá giữa lúc ôn không hồi sinh', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const t = uuid().slice(0, 6);
  const k1 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'postpone' + t, meaningVi: 'hoãn lại', example: `We had to postpone${t} the meeting.` } })).knowledgeId;
  const k2 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice' + t, meaningVi: 'hoá đơn' } })).knowledgeId;
  assert.equal((await A.cloud.run('a0')).state, 'ok');
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  assert.equal((await B.cloud.run('b0')).state, 'ok');
  assert.ok(await B.db.get('knowledge', k1));
  const token = (await A.authStore.get('session')).accessToken;
  const serverLog = async () => (await api(g.url, token, 'GET', '/v1/sync/changes/review-log?after=0')).body.items.map((x) => x.record);

  // Ngoại tuyến (không chạy đồng bộ): A ôn qua đúng đường của side panel, bấm 2 lần cùng reviewId.
  const rA = uuid();
  const a1 = await A.reviews.record({ knowledgeId: k1, grade: 'good', reviewId: rA });
  const a1b = await A.reviews.record({ knowledgeId: k1, grade: 'good', reviewId: rA });
  assert.equal(a1.duplicate, false);
  assert.equal(a1b.duplicate, true, 'bấm lặp / gửi lại → trùng, không ghi thêm');
  // B có đồng hồ chạy nhanh 2 ngày khi ôn.
  const rB = uuid();
  const origNow = B.tracker.now;
  B.tracker.now = () => Date.now() + 2 * 86400000;
  try {
    await B.reviews.record({ knowledgeId: k1, grade: 'again', reviewId: rB });
  } finally {
    B.tracker.now = origNow;
  }
  for (let i = 0; i < 2; i++) {
    const ra = await A.cloud.run('a' + (i + 1));
    assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
    const rb = await B.cloud.run('b' + (i + 1));
    assert.equal(rb.state, 'ok', JSON.stringify(rb.error));
  }
  let srv = await serverLog();
  assert.deepEqual(srv.map((e) => e.reviewId).sort(), [rA, rB].sort(), 'máy chủ có đúng 2 lượt, không trùng');
  const skewed = srv.find((e) => e.reviewId === rB);
  assert.equal(skewed.clockSkew, true, 'lượt của đồng hồ nhanh bị kẹp');
  assert.ok(skewed.effectiveAt <= Date.now() + 5 * 60000, 'effectiveAt không ở tương lai xa');
  for (const x of [A, B]) {
    const log = await x.db.getAllByIndex('reviewLog', 'byKnowledge', k1);
    assert.equal(log.length, 2);
    assert.equal(log.find((e) => e.reviewId === rB).clockSkew, true, 'bản có effectiveAt của máy chủ thắng trên cả hai máy');
  }
  const kA = await A.db.get('knowledge', k1);
  const kB = await B.db.get('knowledge', k1);
  assert.deepEqual(kA.srs, kB.srs, 'cùng SRS phát lại');
  assert.equal(kA.srs.reviewCount, 2);
  const oA = await A.reviews.overview();
  const oB = await B.reviews.overview();
  assert.deepEqual(oA.counts, oB.counts, 'cùng hàng đợi ôn trên hai thiết bị');
  assert.deepEqual(oA.progress.upcoming, oB.progress.upcoming);
  assert.deepEqual(await A.cloud.conflicts(), []);
  assert.deepEqual(await B.cloud.conflicts(), []);

  // Gửi lại reviewId đã đồng bộ (vd. side panel tải lại) → trùng, không có lượt đẩy mới.
  assert.equal((await B.reviews.record({ knowledgeId: k1, grade: 'again', reviewId: rB })).duplicate, true);
  const rb3 = await B.cloud.run('b3');
  assert.equal((rb3.entities.review_log || {}).pushed || 0, 0);
  await assert.rejects(B.reviews.record({ knowledgeId: k1, grade: 'good', reviewId: rB }), (e) => e.code === 'review_id_conflict', 'cùng reviewId khác điểm → xung đột, không ghi đè');

  // Đồng ý đồng bộ kiến thức TẮT: ôn vẫn được trên máy, không gửi lên; BẬT lại → lượt đó mới được gửi.
  await A.cloud.setConsent('knowledge', false);
  await sleep(5);
  const rC = uuid();
  await A.reviews.record({ knowledgeId: k2, grade: 'good', reviewId: rC });
  const ra4 = await A.cloud.run('a4');
  assert.equal(ra4.state, 'local_only', 'không còn đồng ý nào → chỉ lưu trên máy, không gọi máy chủ');
  assert.equal(((ra4.entities || {}).review_log || {}).pushed || 0, 0, 'đồng ý tắt → không gửi nhật ký ôn');
  assert.equal((await serverLog()).length, 2);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const ra5 = await A.cloud.run('a5');
  assert.equal(ra5.state, 'ok', JSON.stringify(ra5.error));
  srv = await serverLog();
  assert.ok(srv.some((e) => e.reviewId === rC), 'bật lại → lượt ôn lúc tắt được gửi (không mất)');
  assert.equal(srv.length, 3);

  // Xoá giữa lúc ôn: A xoá k1 và đồng bộ; B (chưa đồng bộ) vẫn ôn k1 ngoại tuyến → bia mộ thắng, không hồi sinh, không lượt mồ côi.
  await A.tracker.deleteKnowledge(k1);
  assert.equal((await A.cloud.run('a6')).state, 'ok');
  const rD = uuid();
  await B.reviews.record({ knowledgeId: k1, grade: 'good', reviewId: rD });
  for (let i = 0; i < 2; i++) {
    assert.equal((await B.cloud.run('b' + (i + 6))).state, 'ok');
    assert.equal((await A.cloud.run('a' + (i + 7))).state, 'ok');
  }
  assert.equal(await B.db.get('knowledge', k1), undefined, 'B tự xoá theo bia mộ');
  assert.equal((await B.db.getAllByIndex('reviewLog', 'byKnowledge', k1)).length, 0);
  assert.equal(await A.db.get('knowledge', k1), undefined, 'không hồi sinh trên A');
  assert.equal((await api(g.url, token, 'GET', `/v1/entities/knowledge/${k1}?clientSchema=1.3.0`)).status, 410);
  srv = await serverLog();
  assert.equal(srv.filter((e) => e.knowledgeId === k1).length, 0, 'máy chủ không giữ lượt ôn của mục đã xoá');
  await assert.rejects(B.reviews.record({ knowledgeId: k1, grade: 'good', reviewId: uuid() }), (e) => e.code === 'unknown_knowledge');
  const ov = await B.reviews.overview();
  assert.equal(ov.counts.eligible, 1, 'hàng đợi chỉ còn mục hợp lệ');
});

test('EXT14 (Phase 6C WP6) tổng kết phiên × hai thiết bị: B xoá mục của phiên S → A tự xoá theo → tổng kết S trên A bớt mục, không hồi sinh, không báo lại; B nhận kiến thức có sessionId lạ → KHÔNG sinh tổng kết; lọc ôn theo phiên chỉ còn mục hợp lệ', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await A.storage.updateSettings({ consentGiven: true });
  const PT = A.LAC.Constants.PageType;
  const ET = A.LAC.Constants.EventType;
  const SA = new A.LAC.SummaryService({ db: A.db, storage: A.storage, offsetMinutes: 420 });
  await SA.list(); // mốc "since" của thông báo: chỉ phiên kết thúc SAU mốc này mới được báo
  await sleep(5);
  // Phiên luyện đề S trên A (event thô như PageMonitor), lưu 2 mục trong phiên rồi rời trang.
  const p = page(A.LAC, A.now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  const start = Date.now();
  const sid = (await A.tracker.ingest([p.enter()], { tabId: 1 })).instances[p.instanceId].sessionId;
  const t = uuid().slice(0, 6);
  const k1 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate' + t, meaningVi: 'phân bổ' }, source: { sessionId: sid } })).knowledgeId;
  const k2 = (await A.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'commute' + t, meaningVi: 'đi làm' }, source: { sessionId: sid } })).knowledgeId;
  await sleep(20);
  const end = Date.now();
  await A.tracker.ingest([p.mk(ET.PAGE_LEFT, { reason: 'pagehide', time: { visibleMs: end - start, estimatedFocusedMs: end - start, visibleIntervals: [[start, end]], focusIntervals: [[start, end]] } })], { tabId: 1 });
  let sum = await SA.get(sid);
  assert.equal(sum.saved.total, 2);
  assert.equal(sum.phase, 'ended');
  const l0 = await SA.list();
  assert.equal(l0.pending && l0.pending.sessionId, sid, 'A: một thông báo cho phiên S');
  assert.equal((await SA.ack(sid)).ok, true);
  assert.equal((await A.cloud.run('a1')).state, 'ok');

  // B: cùng tài khoản, kéo kiến thức về. B KHÔNG có phiên S → không có tổng kết S, không thông báo.
  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  await B.storage.updateSettings({ consentGiven: true });
  const SB = new B.LAC.SummaryService({ db: B.db, storage: B.storage, offsetMinutes: 420 });
  await SB.list();
  assert.equal((await B.cloud.run('b1')).state, 'ok');
  const kB = await B.db.get('knowledge', k1);
  assert.ok(kB, 'B nhận mục của A');
  assert.equal(kB.source && kB.source.sessionId, sid, 'B giữ sessionId gốc nhưng không có phiên S');
  assert.equal(await SB.get(sid), null, 'B không có phiên S → không tổng kết (không dựng phiên từ kiến thức)');
  const lb = await SB.list();
  assert.equal(lb.items.some((x) => x.sessionId === sid), false);
  assert.equal(lb.pending, null, 'B không bị báo');

  // B tự lưu một mục gắn phiên riêng của B (sB) → A kéo về: A không có sB → không tổng kết sB, tổng kết S không đổi.
  const pB = page(B.LAC, B.now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  const sB = (await B.tracker.ingest([pB.enter()], { tabId: 7 })).instances[pB.instanceId].sessionId;
  assert.notEqual(sB, sid);
  const k3 = (await B.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice' + t, meaningVi: 'hoá đơn' }, source: { sessionId: sB } })).knowledgeId;
  // B xoá k1 (mục thuộc phiên S) khi đồng bộ kiến thức BẬT → bia mộ.
  await B.tracker.deleteKnowledge(k1);
  assert.equal((await B.cloud.run('b2')).state, 'ok');
  assert.equal((await A.cloud.run('a2')).state, 'ok');
  assert.equal(await A.db.get('knowledge', k1), undefined, 'A tự xoá theo bia mộ (C-12)');
  const k3A = await A.db.get('knowledge', k3);
  assert.ok(k3A, 'A nhận mục mới của B');
  assert.equal(k3A.source && k3A.source.sessionId, sB, 'sessionId lạ thật sự đi qua đồng bộ (test không rỗng)');
  sum = await SA.get(sid);
  assert.equal(sum.saved.total, 1, 'tổng kết S trên A tính lại từ nguồn gốc: còn 1 mục');
  assert.deepEqual(sum.saved.items.map((x) => x.knowledgeId), [k2]);
  assert.equal(sum.reviewable.total, 1);
  assert.equal(await SA.get(sB), null, 'sessionId lạ từ thiết bị khác → không tổng kết');
  const la = await SA.list();
  assert.equal(la.items.some((x) => x.sessionId === sB), false);
  assert.equal(la.pending, null, 'đồng bộ không làm thông báo lặp lại');

  // Lọc ôn theo phiên S trên A: chỉ k2 (k3 của phiên khác, k1 đã xoá).
  const plan = await A.reviews.start({ mode: 'mix', early: true, filter: { sessionId: sid } });
  assert.deepEqual([...new Set(plan.session.items.map((x) => x.knowledgeId))], [k2]);
  assert.equal(plan.session.filter.sessionId, sid);

  // Không hồi sinh sau thêm một vòng đồng bộ trên cả hai máy.
  for (const x of [A, B]) assert.equal((await x.cloud.run('again')).state, 'ok');
  assert.equal(await A.db.get('knowledge', k1), undefined);
  assert.equal(await B.db.get('knowledge', k1), undefined);
  assert.equal((await SA.get(sid)).saved.total, 1);
  assert.deepEqual(await A.cloud.conflicts(), []);
  assert.deepEqual(await B.cloud.conflicts(), []);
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

test('W8C-13 (WP8c): mục gợi ý theo luật đã duyệt → máy chủ → máy thứ hai đủ provenance (JS và SQL cùng nhận); bản nháp và mục bị từ chối không rời máy', async () => {
  const email = `ext-${uuid()}@example.test`;
  const A = extension();
  await signIn(A, email);
  await sleep(5);
  await A.cloud.setConsent('knowledge', true);
  await sleep(5);
  const r = await A.suggestions.run({ text: 'We put off the trip. She met the deadline. We discussed about the menu. I give up. They laid off two men.' });
  const d = Object.fromEntries(r.drafts.map((x) => [x.title, x.draftId]));
  await A.suggestions.edit({ draftId: d['put off'], title: 'put off', fields: { meaningVi: 'hoãn lại' } });
  const acc = await A.suggestions.accept({ draftIds: [d['put off'], d['meet a deadline'], d['discuss about']] });
  assert.equal(acc.saved, 3);
  await A.suggestions.reject({ draftId: d['give up'] });
  const ra = await A.cloud.run('a1');
  assert.equal(ra.state, 'ok', JSON.stringify(ra.error));
  assert.equal(ra.entities.knowledge.acked, 3);
  const token = (await A.authStore.get('session')).accessToken;
  const server = JSON.stringify((await api(g.url, token, 'GET', '/v1/sync/changes/knowledge?after=0')).body);
  assert.ok(server.includes('discuss about'));
  assert.ok(!/give up|lay off/.test(server), 'bản nháp / mục bị từ chối không lên máy chủ');

  const B = extension();
  await signIn(B, email);
  await sleep(5);
  await B.cloud.setConsent('knowledge', true);
  const rb = await B.cloud.run('b1');
  assert.equal(rb.state, 'ok', JSON.stringify(rb.error));
  for (const { knowledgeId } of acc.results) {
    const [a, c] = [await A.db.get('knowledge', knowledgeId), await B.db.get('knowledge', knowledgeId)];
    for (const f of ['type', 'title', 'fields', 'origin', 'provenance', 'reviewState']) assert.deepEqual(c[f], a[f], f);
  }
  assert.equal((await B.db.getAll('rejectedSuggestions')).length + (await B.db.getAll('knowledgeDrafts')).length, 0);
  assert.deepEqual(await B.cloud.conflicts(), []);
});
