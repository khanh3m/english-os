'use strict';
/*
 * Phase 6B — WP4 (Track B): xoá kiến thức theo nhóm, lan truyền xoá lên máy chủ (C-12), xuất CSV (C-07), xoá trên máy chủ theo bộ lọc,
 * báo phiên bản thiết bị + thông báo nâng cấp (UNIT, fake-indexeddb + FakeEos, dữ liệu TỔNG HỢP).
 * Hành vi với eos-api 0.2.0 + PostgreSQL thật được kiểm ở backend/tests/wp4.test.js và backend/tests/extension.test.js (EXT8–EXT10).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDBFactory } = require('fake-indexeddb');
const { backend, clock } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 1, 2, 0, 0);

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
async function signIn(e, email, { knowledge = true } = {}) {
  await e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: PUB_KEY });
  await e.cloud.requestOtp(email);
  const r = await e.cloud.verifyOtp(email, '123456');
  e.uid = r.userId;
  e.now.add(10);
  if (knowledge) await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
}
/** Kho tổng hợp: 3 từ vựng (ngày 1..3), 2 ngữ pháp (ngày 4..5), 1 idiom (ngày 6); mỗi mục cách nhau 1 ngày. */
async function seed(b) {
  const ids = {};
  const add = async (key, item) => {
    ids[key] = (await b.tracker.saveKnowledge(item)).knowledgeId;
    b.now.add(DAY);
  };
  await add('v1', { type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } });
  await add('v2', { type: 'vocabulary', fields: { term: 'commence', meaning: 'bắt đầu' } });
  await add('v3', { type: 'vocabulary', fields: { term: 'defer', meaning: 'hoãn' } });
  await add('g1', { type: 'grammar', fields: { rule: 'Thì hiện tại hoàn thành' } });
  await add('g2', { type: 'grammar', fields: { rule: 'Câu bị động' } });
  await add('i1', { type: 'idiom', fields: { term: 'break the ice', meaning: 'phá băng' } });
  return ids;
}

// =========================================================================== bộ lọc
test('WP4-F1: bộ lọc bắt buộc ít nhất một điều kiện; loại/khoảng ngày sai bị từ chối (không bao giờ "xoá tất cả" ngầm)', () => {
  const b = backend();
  const KF = b.LAC.SessionTracker.knowledgeFilter;
  const code = (f) => {
    try {
      KF(f);
      return 'ok';
    } catch (e) {
      return e.code;
    }
  };
  assert.equal(code({}), 'filter_required');
  assert.equal(code({ types: [] }), 'filter_required');
  assert.equal(code({ types: ['ai_magic'] }), 'invalid_types');
  assert.equal(code({ types: 'vocabulary' }), 'invalid_types');
  assert.equal(code({ types: Array(11).fill('vocabulary') }), 'invalid_types');
  assert.equal(code({ from: 'abc' }), 'invalid_range');
  assert.equal(code({ from: T0 + DAY, to: T0 }), 'invalid_range');
  assert.equal(code({ from: T0, to: T0 }), 'invalid_range', 'khoảng [from, to) rỗng');
  assert.equal(code({ types: ['idiom'] }), 'ok', 'loại 1.3.0 hợp lệ');
  assert.deepEqual(KF({ types: ['grammar', 'grammar'], from: String(T0) }), { types: ['grammar'], from: T0, to: null });
});

test('WP4-F2: xem trước chỉ đọc; xoá theo loại + khoảng ngày [from, to) trong MỘT giao dịch, mỗi mục một KNOWLEDGE_DELETED, kèm nhật ký ôn', async () => {
  const now = clock(T0);
  const b = backend({ now });
  const ids = await seed(b);
  await b.tracker.recordReview({ knowledgeId: ids.v2, grade: 'good' });
  await b.tracker.recordReview({ knowledgeId: ids.v2, grade: 'good' });
  await b.tracker.recordReview({ knowledgeId: ids.v1, grade: 'good' });
  const eventsBefore = (await b.db.getAll('events')).length;

  const pv = await b.tracker.previewKnowledgeFilter({ types: ['vocabulary'], from: T0 + DAY, to: T0 + 3 * DAY });
  assert.deepEqual(pv, { count: 2, reviews: 2, byType: { vocabulary: 2 } }, 'v2 (ngày 2) + v3 (ngày 3); v1 trước from');
  assert.equal((await b.db.getAll('knowledge')).length, 6, 'xem trước không xoá gì');
  assert.equal((await b.db.getAll('events')).length, eventsBefore, 'xem trước không ghi event');

  // Mốc to loại trừ: to = createdAt của g1 (ngày 4) → g1 KHÔNG bị xoá.
  const g1 = await b.db.get('knowledge', ids.g1);
  assert.equal((await b.tracker.previewKnowledgeFilter({ to: g1.createdAt })).count, 3);

  const r = await b.tracker.deleteKnowledgeByFilter({ types: ['vocabulary'], from: T0 + DAY });
  assert.equal(r.deleted, 2);
  assert.deepEqual(new Set(r.knowledgeIds), new Set([ids.v2, ids.v3]));
  const left = (await b.db.getAll('knowledge')).map((k) => k.knowledgeId);
  assert.deepEqual(new Set(left), new Set([ids.v1, ids.g1, ids.g2, ids.i1]), 'không đụng mục ngoài bộ lọc');
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.v2)).length, 0, 'nhật ký ôn của mục đã xoá bị xoá cùng');
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.v1)).length, 1, 'nhật ký ôn mục khác giữ nguyên');
  const del = (await b.db.getAll('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED');
  assert.deepEqual(new Set(del.map((e) => e.payload.knowledgeId)), new Set([ids.v2, ids.v3]), 'mỗi mục một event (C-12 dựa vào event này)');
  assert.equal(new Set(del.map((e) => e.eventId)).size, 2);

  assert.deepEqual(await b.tracker.deleteKnowledgeByFilter({ types: ['tip'] }), { deleted: 0, knowledgeIds: [] }, 'không khớp → không ghi gì');
  await assert.rejects(b.tracker.deleteKnowledgeByFilter({}), (e) => e.code === 'filter_required');
});

// =========================================================================== C-12
test('WP4-C12: xoá theo nhóm khi đồng bộ kiến thức BẬT → máy chủ nhận lệnh xoá (> 10 mục: một lệnh delete-records; ≤ 10: DELETE từng khoá)', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp4c12' });
  await signIn(a, 'wp4c12@example.test');
  const many = [];
  for (let i = 0; i < 12; i++) many.push((await a.tracker.saveKnowledge({ type: 'collocation', fields: { term: `make a decision ${i}` } })).knowledgeId);
  const few = [];
  for (let i = 0; i < 2; i++) few.push((await a.tracker.saveKnowledge({ type: 'tip', fields: { content: `mẹo tổng hợp ${i}` } })).knowledgeId);
  const keep = (await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'retain' } })).knowledgeId;
  now.add(1000);
  await a.cloud.run('push');
  const S = () => server.user(a.uid);
  assert.equal(S().entities.knowledge.size, 15);

  now.add(1000);
  assert.equal((await a.tracker.deleteKnowledgeByFilter({ types: ['collocation'] })).deleted, 12);
  // Lượt đầu máy chủ tạm lỗi → lệnh xoá được giữ, hiển thị "chờ", thử lại có giãn cách (không mất, không xoá lại trên máy).
  server.fault('/v1/privacy/delete-records', 'status', { status: 503 });
  now.add(1000);
  await a.cloud.run('push');
  assert.equal((await a.cloud.status()).pending.deletes, 12, 'hiển thị lệnh xoá đang chờ');
  for (const k of many) assert.ok(S().entities.knowledge.has(k));
  now.add(3600 * 1000);
  await a.cloud.run('push');
  assert.equal(server.requests('POST /functions/v1/eos-api/v1/privacy/delete-records').length, 2, 'một lần lỗi + một lần thành công');
  for (const k of many) assert.ok(!S().entities.knowledge.has(k), 'mục đã xoá không còn trên máy chủ');
  assert.equal(S().tombstones.filter((t) => t.entityType === 'knowledge').length, 12);
  assert.equal((await a.cloud.status()).pending.deletes, 0);

  now.add(1000);
  await a.tracker.deleteKnowledgeByFilter({ types: ['tip'] });
  now.add(1000);
  await a.cloud.run('push');
  assert.equal(server.requests('DELETE /functions/v1/eos-api/v1/entities/knowledge/').length, 2);
  assert.equal(server.requests('POST /functions/v1/eos-api/v1/privacy/delete-records').length, 2, 'không thêm lệnh privacy (hạn mức 5/giờ)');
  assert.ok(S().entities.knowledge.has(keep), 'mục ngoài bộ lọc còn trên máy chủ');
  assert.equal(S().entities.knowledge.size, 1);

  // Lượt kéo sau không làm mục đã xoá xuất hiện lại trên máy.
  now.add(1000);
  await a.cloud.run('pull');
  assert.deepEqual((await a.db.getAll('knowledge')).map((k) => k.knowledgeId), [keep]);
});

test('WP4-C12b: đồng bộ kiến thức TẮT → xoá theo nhóm chỉ trên máy, không gửi lệnh xoá máy chủ', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp4c12b' });
  await signIn(a, 'wp4c12b@example.test', { knowledge: false });
  await a.tracker.saveKnowledge({ type: 'grammar', fields: { rule: 'Mạo từ' } });
  now.add(1000);
  await a.tracker.deleteKnowledgeByFilter({ types: ['grammar'] });
  await a.cloud.run('push');
  assert.equal(server.requests('/v1/entities/knowledge/').length + server.requests('/v1/privacy/delete-').length, 0);
  assert.equal((await a.cloud.status()).pending.deletes, 0);
});

// =========================================================================== xoá trên máy chủ theo bộ lọc
test('WP4-S1: deleteServerKnowledge — cần xác nhận, kiểm bộ lọc trước khi gọi mạng, gửi from/to RFC 3339; KHÔNG xoá dữ liệu trên máy', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp4s1' });
  await signIn(a, 'wp4s1@example.test');
  const ids = await seed(a);
  await a.cloud.run('push');
  const S = server.user(a.uid);
  assert.equal(S.entities.knowledge.size, 6);

  await assert.rejects(a.cloud.deleteServerKnowledge({ types: ['grammar'] }, 'yes'), (e) => e.code === 'invalid_request');
  await assert.rejects(a.cloud.deleteServerKnowledge({}, 'DELETE_KNOWLEDGE_SELECTION'), (e) => e.code === 'filter_required');
  await assert.rejects(a.cloud.deleteServerKnowledge({ types: ['nope'] }, 'DELETE_KNOWLEDGE_SELECTION'), (e) => e.code === 'invalid_types');
  await assert.rejects(a.cloud.deleteServerKnowledge({ from: T0 + DAY, to: T0 }, 'DELETE_KNOWLEDGE_SELECTION'), (e) => e.code === 'invalid_range');
  await assert.rejects(a.cloud.deleteServerKnowledge({ from: 'x' }, 'DELETE_KNOWLEDGE_SELECTION'), (e) => e.code === 'invalid_range');
  assert.equal(server.requests('/v1/privacy/delete-knowledge').length, 0, 'lỗi đầu vào không tốn lượt privacy');

  const r = await a.cloud.deleteServerKnowledge({ types: ['vocabulary', 'grammar'], from: T0 + DAY, to: T0 + 4 * DAY }, 'DELETE_KNOWLEDGE_SELECTION');
  assert.equal(r.deleted, 3, 'v2, v3, g1');
  const call = server.requests('/v1/privacy/delete-knowledge')[0];
  assert.deepEqual(call.body, { confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['vocabulary', 'grammar'], from: new Date(T0 + DAY).toISOString(), to: new Date(T0 + 4 * DAY).toISOString() });
  assert.equal((await a.db.getAll('knowledge')).length, 6, 'dữ liệu trên máy giữ nguyên');
  assert.ok(S.entities.knowledge.has(ids.v1) && S.entities.knowledge.has(ids.g2) && S.entities.knowledge.has(ids.i1));
});

test('WP4-S2 (C-12, PO 2026-12-20): "xoá chỉ trên máy chủ" — máy ra lệnh GIỮ bản trên máy (không hỏi, không gửi lại); thiết bị khác TỰ XOÁ theo kèm nhật ký ôn và được thông báo', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp4s2a' });
  await signIn(a, 'wp4s2@example.test');
  const ids = await seed(a);
  await a.cloud.run('push');
  const b = cloudEnv({ server, now, name: 'wp4s2b' });
  await signIn(b, 'wp4s2@example.test');
  await b.cloud.run('pull');
  assert.ok(await b.db.get('knowledge', ids.i1), 'B đã có bản của idiom');
  // Lượt ôn trên B (đồng bộ nhật ký ôn giữa máy được kiểm ở backend thật — fake server không có route review-log).
  await b.tracker.recordReview({ knowledgeId: ids.i1, grade: 'good' });
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.i1)).length, 1);

  now.add(1000);
  await a.cloud.deleteServerKnowledge({ types: ['idiom'] }, 'DELETE_KNOWLEDGE_SELECTION');
  now.add(1000);
  await a.cloud.run('pull');
  assert.ok(await a.db.get('knowledge', ids.i1), 'máy ra lệnh: dữ liệu trên máy KHÔNG bị xoá (đúng hộp xác nhận)');
  assert.deepEqual((await a.cloud.conflicts()).map((c) => c.key), [], 'không hỏi lại: người dùng đã chọn giữ trên máy');
  assert.equal((await a.cloud.status()).remoteKnowledgeDeletes, null);
  // Sửa bản cục bộ cũng không làm máy chủ "hồi sinh" mục.
  now.add(1000);
  await a.tracker.saveKnowledge({ knowledgeId: ids.i1, type: 'idiom', fields: { term: 'break the ice', meaning: 'làm quen' } });
  await a.cloud.run('push');
  assert.ok(!server.user(a.uid).entities.knowledge.has(ids.i1));

  // Thiết bị khác: tự xoá theo (bia mộ thắng), kèm nhật ký ôn; không có thẻ hỏi; được thông báo; mục khác không bị đụng.
  await b.cloud.run('pull');
  assert.equal(await b.db.get('knowledge', ids.i1), undefined, 'B tự xoá theo');
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ids.i1)).length, 0, 'nhật ký ôn của mục cũng xoá');
  assert.ok(await b.db.get('knowledge', ids.v1), 'mục khác giữ nguyên');
  assert.deepEqual(await b.cloud.conflicts(), []);
  const st = await b.cloud.status();
  assert.equal(st.remoteKnowledgeDeletes.count, 1);
  // Không sinh event KNOWLEDGE_DELETED trên B → không có lệnh xoá máy chủ ngược lại.
  assert.equal((await b.db.getAll('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED').length, 0);
  const before = server.requests('/v1/entities/knowledge/').length + server.requests('/v1/privacy/delete-records').length;
  await b.cloud.run('again');
  assert.equal(server.requests('/v1/entities/knowledge/').length + server.requests('/v1/privacy/delete-records').length, before);
  // Bỏ thông báo riêng, không đụng thông báo khác.
  await b.cloud.dismissNotice('remote_knowledge_deletes');
  assert.equal((await b.cloud.status()).remoteKnowledgeDeletes, null);
});

test('WP4-S3 (C-12): đồng bộ kiến thức đã TẮT (đồng ý theo tài khoản) → không kéo bia mộ, không tự xoá; bật lại thì xoá theo', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp4s3a' });
  await signIn(a, 'wp4s3@example.test');
  await a.cloud.setConsent('activity', true);
  const ids = await seed(a);
  await a.cloud.run('push');
  const b = cloudEnv({ server, now, name: 'wp4s3b' });
  await signIn(b, 'wp4s3@example.test');
  await b.cloud.setConsent('activity', true);
  await b.cloud.run('pull');
  assert.ok(await b.db.get('knowledge', ids.v2));
  now.add(60000);
  await a.tracker.deleteKnowledge(ids.v2);
  const ra = await a.cloud.run('manual');
  assert.equal(ra.serverDeletes && ra.serverDeletes.deleted, 1, 'A lan truyền xoá lên máy chủ');
  await b.cloud.setConsent('knowledge', false);
  const tomb = server.requests('/v1/sync/tombstones').length;
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(server.requests('/v1/sync/tombstones').length, tomb, 'không kéo bia mộ khi đồng bộ kiến thức tắt');
  assert.ok(await b.db.get('knowledge', ids.v2), 'không tự xoá');
  assert.deepEqual(await b.cloud.conflicts(), []);
  await b.cloud.setConsent('knowledge', true);
  now.add(60000);
  await b.cloud.run('manual');
  assert.equal(await b.db.get('knowledge', ids.v2), undefined, 'bật lại → nhận bia mộ, xoá theo');
});

// =========================================================================== CSV
test('WP4-CSV: UTF-8 BOM, CRLF, RFC 4180, chặn công thức, enum gốc, một dòng/mục, không có bản nháp; testData theo lựa chọn', async () => {
  const now = clock(T0);
  const b = backend({ now });
  const JE = b.LAC.JsonExport;
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: '=HYPERLINK("http://x")', meaning: 'say "hi", bạn' }, note: 'dòng 1\ndòng 2', tags: ['toeic', '+part5'] });
  now.add(DAY);
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', fields: { term: 'put off', meaning: '-hoãn lại' } });
  now.add(DAY);
  const td = (await b.tracker.saveKnowledge({ type: 'tip', fields: { content: '@mẹo' } })).knowledgeId;
  await b.db.write([{ store: 'knowledge', type: 'put', value: { ...(await b.db.get('knowledge', td)), testData: true } }]);
  await b.db.write([{ store: 'knowledgeDrafts', type: 'put', value: { draftId: 'd-1', reviewState: 'draft', type: 'vocabulary', title: 'BẢN NHÁP KHÔNG XUẤT', fields: {}, createdAt: now(), updatedAt: now() } }]);

  const { csv, rows } = await JE.buildKnowledgeCsv({ db: b.db, includeTestData: false });
  assert.equal(rows, 2);
  assert.ok(csv.startsWith('\uFEFF'), 'có BOM cho Excel');
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(!csv.includes('BẢN NHÁP KHÔNG XUẤT'), 'bản nháp chỉ trên thiết bị, không xuất');
  const body = csv.slice(1);
  assert.equal(body.split('\r\n')[0], JE.CSV_COLUMNS.join(','));
  assert.ok(body.includes(`"'=HYPERLINK(""http://x"")"`), 'ô bắt đầu bằng = được thêm dấu nháy đơn và trích dẫn');
  assert.ok(body.includes('"say ""hi"", bạn"'), 'dấu phẩy/nháy kép được trích dẫn đúng RFC 4180');
  assert.ok(body.includes('"dòng 1\ndòng 2"'), 'xuống dòng trong ô được bao trong nháy kép');
  assert.ok(body.includes("'-hoãn lại"), 'ô bắt đầu bằng - được vô hiệu hoá');
  assert.ok(body.includes('toeic; +part5'), 'thẻ nối bằng "; " (chỉ ô bắt đầu bằng ký tự công thức mới bị thêm nháy)');
  assert.ok(body.includes(',phrasalVerb,'), 'type là enum gốc (không dịch nhãn)');
  assert.ok(body.includes(',user,'), 'origin là enum gốc');
  assert.ok(!body.includes('@mẹo'), 'testData bị loại khi includeTestData=false');

  const all = await JE.buildKnowledgeCsv({ db: b.db, includeTestData: true });
  assert.equal(all.rows, 3);
  assert.ok(all.csv.includes("'@mẹo"), 'ô bắt đầu bằng @ được vô hiệu hoá');
  assert.equal(JE.csvCell(null), '');
  assert.equal(JE.csvCell(3), '3');
  assert.equal(JE.csvCell({ a: 1 }), '"{""a"":1}"');
});

// =========================================================================== phiên bản thiết bị + thông báo nâng cấp
test('WP4-U1: backend ≥ 0.2.0 → báo phiên bản thiết bị MỘT lần mỗi phiên bản; máy chủ khuyến nghị bản mới hơn → chỉ thông báo', async () => {
  const now = clock(T0);
  const server = new FakeEos({ capabilities: { knowledgeSchema: '1.3.0', knowledgePull: 'client_schema', reviewLog: true, apiVersion: '0.2.0', reviewLogSync: true } });
  const a = cloudEnv({ server, now, name: 'wp4u1' });
  await signIn(a, 'wp4u1@example.test');
  const C = a.LAC.Constants;
  await a.cloud.run('manual');
  const patches = () => server.requests('PATCH /functions/v1/eos-api/v1/devices/');
  assert.equal(patches().length, 1);
  assert.deepEqual(patches()[0].body, { extensionVersion: C.EXTENSION_VERSION, schemaVersion: C.SCHEMA_VERSION });
  now.add(60000);
  await a.cloud.run('manual');
  assert.equal(patches().length, 1, 'không gửi lại khi phiên bản không đổi');
  let st = await a.cloud.status();
  assert.equal(st.account.upgrade, null, 'máy chủ chưa công bố bản khuyến nghị → không thông báo');
  assert.equal(st.account.serverApiVersion, '0.2.0');

  server.recommendedExtensionVersion = '99.0.0';
  now.add(60000);
  await a.cloud.run('manual');
  st = await a.cloud.status();
  assert.deepEqual(st.account.upgrade, { recommended: true, version: '99.0.0' });
  assert.notEqual(st.state, 'error', 'không chặn đồng bộ');

  server.recommendedExtensionVersion = C.EXTENSION_VERSION;
  now.add(60000);
  await a.cloud.run('manual');
  assert.equal((await a.cloud.status()).account.upgrade, null, 'đã đủ mới → ẩn thông báo');

  server.recommendedExtensionVersion = '1.0; drop';
  now.add(60000);
  await a.cloud.run('manual');
  assert.equal((await a.cloud.status()).account.upgrade, null, 'giá trị không phải semver bị bỏ qua');
});

test('WP4-U2: backend 0.1 (không có apiVersion) → không gửi PATCH thiết bị, không đẩy nhật ký ôn', async () => {
  const now = clock(T0);
  const server = new FakeEos({ capabilities: { knowledgeSchema: '1.3.0', knowledgePull: 'client_schema', reviewLog: true } });
  const a = cloudEnv({ server, now, name: 'wp4u2' });
  await signIn(a, 'wp4u2@example.test');
  const k = await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } });
  await a.tracker.recordReview({ knowledgeId: k.knowledgeId, grade: 'good' });
  await a.cloud.run('manual');
  assert.equal(server.requests('PATCH ').length, 0);
  assert.equal(server.requests('/v1/sync/review-log').length, 0);
  assert.equal((await a.cloud.status()).pending.reviews, 0);
});
