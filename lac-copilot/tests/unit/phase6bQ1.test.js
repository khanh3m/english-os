'use strict';
/*
 * Phase 6B Integration — kiểm thử quyết định PO Q1 (C-12 "Tự xoá theo", 2026-12-20) trên nhánh TÍCH HỢP (WP2/WP3 + WP4).
 * UNIT, fake-indexeddb + FakeEos (máy chủ giả trong tiến trình), dữ liệu TỔNG HỢP. Hành vi với eos-api 0.2.0 + PostgreSQL thật:
 * backend/tests/extension.test.js EXT10–EXT12.
 *
 * Quy tắc được kiểm:
 *  - A xoá (xoá thường, xoá theo nhóm, hoặc mục bị GỘP ở WP2) khi đồng bộ kiến thức BẬT → máy chủ có bia mộ → B tự xoá ở lần đồng bộ kế tiếp.
 *  - B ngoại tuyến: không mất gì, không lỗi; khi có mạng lại thì xoá theo.
 *  - B có SỬA CHƯA ĐỒNG BỘ: bia mộ thắng (PO chọn "tự xoá, không hỏi") — bản sửa bị máy chủ từ chối deleted_on_server, không hồi sinh.
 *  - Mục "chỉ trên máy này" (localOnly) → giữ, không hỏi.
 *  - Xoá kèm nhật ký ôn và thẻ xung đột của mục; không ghi KNOWLEDGE_DELETED trên B → không lệnh xoá ngược, không vòng lặp.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDBFactory } = require('fake-indexeddb');
const { backend, clock } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');

const T0 = Date.UTC(2026, 11, 2, 2, 0, 0);
const API = '/functions/v1/eos-api/';

function cloudEnv({ server, now, name }) {
  server.now = now;
  const b = backend({ now, name });
  const L = b.LAC;
  const authStore = new L.AuthStore(new IDBFactory(), 'lac-auth-' + b.name);
  const auth = new L.AuthClient({ store: authStore, fetchImpl: server.fetch, now, hasPermission: async () => true });
  const api = new L.ApiClient({ auth, fetchImpl: server.fetch });
  const batches = new L.BatchStore({ db: b.db, now });
  const engine = new L.SyncEngine({ queue: b.queue, batches, now, random: () => 0.5 });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store: authStore, auth, api, engine, batches, now });
  return { ...b, server, cloud };
}
async function signIn(e, email) {
  await e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: PUB_KEY });
  await e.cloud.requestOtp(email);
  e.uid = (await e.cloud.verifyOtp(email, '123456')).userId;
  e.now.add(10);
  await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
}
/** Hai thiết bị A, B cùng tài khoản; A có 3 mục, B đã kéo về đủ. */
async function pair(tag) {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: tag + 'a' });
  await signIn(a, `${tag}@example.test`);
  const ids = {};
  ids.v1 = (await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } })).knowledgeId;
  now.add(1000);
  ids.v2 = (await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'commence', meaning: 'bắt đầu' } })).knowledgeId;
  now.add(1000);
  ids.g1 = (await a.tracker.saveKnowledge({ type: 'grammar', fields: { rule: 'Câu bị động' } })).knowledgeId;
  now.add(1000);
  await a.cloud.run('push');
  const b = cloudEnv({ server, now, name: tag + 'b' });
  await signIn(b, `${tag}@example.test`);
  await b.cloud.run('pull');
  for (const k of Object.values(ids)) assert.ok(await b.db.get('knowledge', k), 'B đã có bản của mọi mục');
  return { now, server, a, b, ids };
}
const deleteRequests = (server) => server.requests('DELETE ' + API + 'v1/entities/knowledge/').length + server.requests(API + 'v1/privacy/delete-records').length;
const kDeletedEvents = async (e) => (await e.db.getAll('events')).filter((x) => x.eventType === 'KNOWLEDGE_DELETED').length;

test('Q1-1: A xoá → B tự xoá theo (kèm nhật ký ôn, thẻ xung đột), mục khác không bị đụng, B được thông báo', async () => {
  const { now, server, a, b, ids } = await pair('q1one');
  await b.tracker.recordReview({ knowledgeId: ids.v1, grade: 'good' });
  await b.tracker.recordReview({ knowledgeId: ids.v1, grade: 'hard' });
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v1);
  const ra = await a.cloud.run('manual');
  assert.equal(ra.serverDeletes.deleted, 1);
  assert.equal(server.user(a.uid).tombstones.length, 1);
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(await b.db.get('knowledge', ids.v1), undefined);
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.v1)).length, 0, 'nhật ký ôn (kể cả lượt chưa gửi) xoá theo');
  assert.ok(await b.db.get('knowledge', ids.v2));
  assert.ok(await b.db.get('knowledge', ids.g1));
  assert.deepEqual(await b.cloud.conflicts(), []);
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes.count, 1);
});

test('Q1-2: B NGOẠI TUYẾN lúc A xoá → lượt đồng bộ offline không mất/không hỏng gì; có mạng lại → xoá theo', async () => {
  const { now, server, a, b, ids } = await pair('q1off');
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v2);
  await a.cloud.run('manual');
  server.fault(API, 'before', { times: 1000 });
  now.add(60000);
  const off = await b.cloud.run('manual');
  assert.equal(off.state, 'offline');
  assert.ok(await b.db.get('knowledge', ids.v2), 'chưa nhận bia mộ → còn nguyên');
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes, null);
  server.faults.length = 0;
  now.add(3600000);
  const on = await b.cloud.run('manual');
  assert.notEqual(on.state, 'offline');
  assert.equal(await b.db.get('knowledge', ids.v2), undefined, 'có mạng lại → xoá theo');
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes.count, 1);
});

test('Q1-3: B có SỬA CHƯA ĐỒNG BỘ trên mục A đã xoá → bia mộ thắng: máy chủ từ chối bản sửa (deleted_on_server), B xoá theo, không hồi sinh', async () => {
  const { now, server, a, b, ids } = await pair('q1dirty');
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v2);
  await a.cloud.run('manual');
  // B sửa nội dung khi chưa biết A đã xoá (ngoại tuyến / chưa đồng bộ) + một lượt ôn chưa gửi.
  now.add(1000);
  await b.tracker.saveKnowledge({ knowledgeId: ids.v2, type: 'vocabulary', fields: { term: 'commence', meaning: 'khởi đầu (bản sửa trên B)' } });
  await b.tracker.recordReview({ knowledgeId: ids.v2, grade: 'good' });
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(await b.db.get('knowledge', ids.v2), undefined, 'bia mộ thắng bản sửa chưa đồng bộ (PO Q1)');
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.v2)).length, 0);
  assert.deepEqual(await b.cloud.conflicts(), [], 'không còn thẻ hỏi');
  assert.ok(!server.user(a.uid).entities.knowledge.has(ids.v2), 'máy chủ KHÔNG hồi sinh mục');
  assert.equal(server.user(a.uid).tombstones.filter((t) => t.entityKey === ids.v2).length, 1);
  // A kéo lại: không xuất hiện lại.
  now.add(60000);
  await a.cloud.run('manual');
  assert.equal(await a.db.get('knowledge', ids.v2), undefined);
});

test('Q1-4: mục "chỉ trên máy này" (localOnly) trên B → giữ bản, không hỏi, không gửi lên máy chủ; mục thường vẫn xoá theo', async () => {
  const { now, a, b, ids, server } = await pair('q1local');
  // Người dùng đã chọn giữ mục chỉ trên máy B (cùng cờ do thẻ "giữ trên máy" / "xoá chỉ trên máy chủ" đặt).
  await b.cloud._esPut(b.uid, 'knowledge', [{ key: ids.v1, patch: { localOnly: true } }]);
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v1);
  await a.tracker.deleteKnowledge(ids.v2);
  await a.cloud.run('manual');
  now.add(60000);
  await b.cloud.run('manual');
  assert.ok(await b.db.get('knowledge', ids.v1), 'localOnly → giữ');
  assert.equal(await b.db.get('knowledge', ids.v2), undefined, 'mục thường → xoá theo');
  assert.deepEqual(await b.cloud.conflicts(), []);
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes.count, 1);
  now.add(1000);
  await b.tracker.saveKnowledge({ knowledgeId: ids.v1, type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân phối' } });
  now.add(60000);
  await b.cloud.run('manual');
  assert.ok(!server.user(b.uid).entities.knowledge.has(ids.v1), 'sửa mục localOnly không gửi lên / không hồi sinh');
});

test('Q1-5: KHÔNG vòng lặp lệnh xoá và KHÔNG hồi sinh qua nhiều lượt đồng bộ của cả hai máy', async () => {
  const { now, server, a, b, ids } = await pair('q1loop');
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v1);
  await a.cloud.run('manual');
  const afterA = deleteRequests(server);
  assert.equal(afterA, 1);
  for (let i = 0; i < 4; i++) {
    now.add(3600000);
    await b.cloud.run('manual');
    now.add(3600000);
    await a.cloud.run('manual');
  }
  assert.equal(deleteRequests(server), afterA, 'B không bao giờ gửi lệnh xoá; A không gửi lại');
  assert.equal(await kDeletedEvents(b), 0, 'B không ghi KNOWLEDGE_DELETED');
  assert.equal(server.user(a.uid).tombstones.length, 1, 'một bia mộ duy nhất');
  assert.equal(await a.db.get('knowledge', ids.v1), undefined);
  assert.equal(await b.db.get('knowledge', ids.v1), undefined);
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes.count, 1, 'đếm một lần, không tăng mỗi lượt');
  // Nhập lại bản xuất CŨ của B (còn mục đã xoá) không làm mục sống lại (F-04: sổ entitySync serverDeleted).
  const old = await a.LAC.JsonExport.buildBundle({ db: a.db, settings: a.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'qa' });
  assert.equal(old.data.knowledge.some((k) => k.knowledgeId === ids.v1), false);
});

test('Q1-6 (tích hợp WP2 × WP4): GỘP thủ công trên A → mục bị gộp có bia mộ, B tự xoá mục đó và nhận nội dung gộp của mục giữ lại', async () => {
  const { now, server, a, b, ids } = await pair('q1merge');
  now.add(60000);
  const pv = await a.tracker.previewKnowledgeMerge({ keepId: ids.v1, dropId: ids.v2 });
  await a.tracker.mergeKnowledge({ keepId: ids.v1, dropId: ids.v2, keepUpdatedAt: pv.keepUpdatedAt, dropUpdatedAt: pv.dropUpdatedAt });
  await a.cloud.run('manual');
  assert.ok(server.user(a.uid).tombstones.some((t) => t.entityKey === ids.v2), 'mục bị gộp có bia mộ trên máy chủ');
  assert.ok(!server.user(a.uid).entities.knowledge.has(ids.v2));
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(await b.db.get('knowledge', ids.v2), undefined, 'B tự xoá mục bị gộp');
  const keep = await b.db.get('knowledge', ids.v1);
  const keepA = await a.db.get('knowledge', ids.v1);
  assert.deepEqual(keep.fields, keepA.fields, 'B nhận nội dung gộp của mục giữ lại');
  assert.deepEqual(await b.cloud.conflicts(), []);
  assert.equal(await kDeletedEvents(b), 0);
});

test('Q1-7: xoá theo nhóm (WP4) trên A → B xoá theo đúng các mục khớp; bia mộ của mục chưa từng có trên B không tạo gì', async () => {
  const { now, server, a, b, ids } = await pair('q1group');
  now.add(1000);
  const lone = (await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'defer', meaning: 'hoãn' } })).knowledgeId;
  await a.cloud.run('manual');
  // B chưa kéo `lone`; A xoá mọi từ vựng.
  now.add(60000);
  const r = await a.tracker.deleteKnowledgeByFilter({ types: ['vocabulary'] });
  assert.equal(r.deleted, 3);
  await a.cloud.run('manual');
  assert.equal(server.user(a.uid).tombstones.length, 3);
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(await b.db.get('knowledge', ids.v1), undefined);
  assert.equal(await b.db.get('knowledge', ids.v2), undefined);
  assert.equal(await b.db.get('knowledge', lone), undefined, 'không xuất hiện trên B');
  assert.ok(await b.db.get('knowledge', ids.g1), 'ngữ pháp không khớp bộ lọc → giữ');
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes.count, 2, 'chỉ đếm mục B thực sự có');
});
