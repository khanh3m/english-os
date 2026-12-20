'use strict';
/*
 * Phase 6B WP2 (Track A) — chuẩn hoá & chặn trùng, gộp thủ công (UNIT, fake-indexeddb, dữ liệu TỔNG HỢP).
 * Contract C-03 (phân loại trùng) và C-04 (gộp thủ công) trong docs/phase6/PHASE6B_PARALLEL_PLAN.md.
 * Nhóm: DUP (bảng giá trị K4, hàm thuần), NEAR (gần trùng), MRG (gộp — hàm thuần + SessionTracker + đồng bộ FakeEos).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDBFactory } = require('fake-indexeddb');
const { backend, clock, loadAll } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');

const LAC = loadAll();
const KM = LAC.KnowledgeModel;
const C = LAC.Constants;
const T0 = Date.UTC(2026, 11, 20, 2, 0, 0);
const rec = (id, type, title, senseKey = '', extra = {}) => ({ knowledgeId: id, type, title, senseKey, fields: {}, ...extra });

// =========================================================================== DUP — bảng giá trị K4
const EXISTING = [
  rec('a1', 'vocabulary', 'address', 'n. địa chỉ'),
  rec('a2', 'vocabulary', 'address', 'v. giải quyết'),
  rec('b1', 'vocabulary', 'book', ''),
  rec('c1', 'phrasalVerb', 'take over', ''),
  rec('d1', 'idiom', 'give someone a hand', ''),
  rec('e1', 'collocation', 'make a decision', ''),
  rec('f1', 'vocabulary', 'schedule', ''),
];
/** [mô tả, ứng viên, kỳ vọng {exact, senseAmbiguous, otherSenses, otherTypes, near}] — id theo thứ tự. */
const K4 = [
  ['trùng mục: cùng type + khoá + senseKey (khác hoa/dấu câu/khoảng trắng)', rec(null, 'vocabulary', '  ADDRESS. ', 'N.  Địa chỉ'), { exact: 'a1', otherSenses: ['a2'] }],
  ['trùng mục qua N3: "to address" = "address"', rec(null, 'vocabulary', 'to address', 'v. giải quyết'), { exact: 'a2', otherSenses: ['a1'] }],
  ['trùng mục qua N3 mạo từ: "the book"', rec(null, 'vocabulary', 'The book', ''), { exact: 'b1' }],
  ['trùng mục qua N2: dấu nháy cong', rec(null, 'phrasalVerb', 'take   over…', ''), { exact: 'c1' }],
  ['trùng mục qua N4: placeholder sb', rec(null, 'idiom', 'Give sb a hand', ''), { exact: 'd1' }],
  ['cùng thuật ngữ, senseKey mới → cho lưu, liệt kê nghĩa', rec(null, 'vocabulary', 'address', 'n. bài diễn văn'), { otherSenses: ['a1', 'a2'] }],
  ['mục mới chưa có senseKey, mục cũ đã có → hỏi người dùng', rec(null, 'vocabulary', 'Address', ''), { senseAmbiguous: true, otherSenses: ['a1', 'a2'] }],
  ['mục mới có senseKey, mục cũ chưa có → cho lưu (không hỏi)', rec(null, 'vocabulary', 'book', 'v. đặt chỗ'), { otherSenses: ['b1'] }],
  ['cùng khoá, khác type → cảnh báo nhẹ', rec(null, 'collocation', 'take over', ''), { otherTypes: ['c1'] }],
  ['khác type qua N3 của loại kia ("to take over" là vocabulary)', rec(null, 'vocabulary', 'to take over', ''), { otherTypes: ['c1'] }],
  ['gần trùng: Levenshtein 1 (khoá ≥ 5)', rec(null, 'vocabulary', 'shedule', ''), { near: ['f1'] }],
  ['gần trùng: lemma -s', rec(null, 'vocabulary', 'books', ''), { near: ['b1'] }],
  ['gần trùng: lemma -ed', rec(null, 'vocabulary', 'scheduled', ''), { near: ['f1'] }],
  ['không liên quan', rec(null, 'vocabulary', 'invoice', ''), {}],
  ['khoá rỗng → không phân loại', rec(null, 'vocabulary', '  ...  ', ''), {}],
];

for (const [i, [desc, cand, want]] of K4.entries()) {
  test(`DUP${i + 1}: ${desc}`, () => {
    const r = KM.classifyDuplicates(cand, EXISTING);
    assert.equal(r.exact ? r.exact.knowledgeId : null, want.exact || null, 'exact');
    assert.equal(r.senseAmbiguous, !!want.senseAmbiguous, 'senseAmbiguous');
    assert.deepEqual(r.otherSenses.map((x) => x.knowledgeId), want.otherSenses || [], 'otherSenses');
    assert.deepEqual(r.otherTypes.map((x) => x.knowledgeId), want.otherTypes || [], 'otherTypes');
    assert.deepEqual(r.near.map((x) => x.knowledgeId), want.near || [], 'near');
  });
}

test('DUP-X: mục đang sửa không trùng với chính nó; loại lạ / bản ghi hỏng bị bỏ qua; near tối đa 5', () => {
  assert.equal(KM.classifyDuplicates({ ...EXISTING[0] }, EXISTING).exact, null, 'excludeId = knowledgeId của ứng viên');
  assert.equal(KM.classifyDuplicates(rec(null, 'vocabulary', 'address', 'n. địa chỉ'), EXISTING, { excludeId: 'a1' }).exact, null);
  assert.equal(KM.classifyDuplicates(rec(null, 'quiz', 'address'), EXISTING).exact, null);
  const junk = [null, 7, { type: 'quiz', title: 'x' }, { type: 'vocabulary' }];
  assert.deepEqual(KM.classifyDuplicates(rec(null, 'vocabulary', 'address', 'x'), junk), { exact: null, senseAmbiguous: false, otherSenses: [], otherTypes: [], near: [] });
  const many = Array.from({ length: 9 }, (_, i) => rec('n' + i, 'vocabulary', 'market' + 's'.repeat(i % 2) + String.fromCharCode(97 + i)));
  many.push(...Array.from({ length: 8 }, (_, i) => rec('m' + i, 'vocabulary', i % 2 ? 'markets' : 'marked', String(i))));
  assert.ok(KM.classifyDuplicates(rec(null, 'vocabulary', 'market'), many).near.length <= 5);
});

test('NEAR1: Levenshtein ≤ 1 giới hạn đúng; lemma có sai số đã biết chỉ dùng để gợi ý', () => {
  assert.equal(KM.withinOneEdit('abcde', 'abcde'), true);
  assert.equal(KM.withinOneEdit('abcde', 'abXde'), true);
  assert.equal(KM.withinOneEdit('abcde', 'abde'), true);
  assert.equal(KM.withinOneEdit('abcde', 'abcdef'), true);
  assert.equal(KM.withinOneEdit('abcde', 'abXdY'), false);
  assert.equal(KM.withinOneEdit('abcde', 'abc'), false);
  assert.equal(KM.isNear('cat', 'bat'), false, 'khoá < 5 ký tự không dùng Levenshtein');
  assert.equal(KM.isNear('cats', 'cat'), true, 'lemma -s');
  assert.equal(KM.isNear('boxes', 'box'), true, 'lemma -es');
  assert.equal(KM.isNear('meeting', 'meet'), true, 'lemma -ing');
  assert.equal(KM.isNear('class', 'clas'), false, '-ss không bị bỏ s; khoá 4 ký tự không dùng Levenshtein');
  assert.equal(KM.isNear('news', 'new'), true, 'sai số đã biết (Architecture §4) — chỉ gợi ý, không chặn');
  assert.equal(KM.isNear('same', 'same'), false, 'giống hệt không phải gần trùng');
});

// =========================================================================== MRG — hàm thuần
test('MRG1: bản xem trước gộp — giữ id/khoá/origin của mục giữ lại, bổ sung trường trống, hợp nhất thẻ, nối ghi chú; không tự sửa mục kia', () => {
  const prov = { generator: 'import', generatorVersion: 'csv-1', createdAt: T0, editedByUser: false };
  const keep = rec('k', 'vocabulary', 'address', 'n. địa chỉ', { fields: { meaning: 'địa chỉ', example: '' }, tags: ['toeic', 'part5'], note: 'ghi chú A', origin: 'import', provenance: prov, learningStatus: 'reviewing', createdAt: T0, updatedAt: T0 });
  const drop = rec('d', 'vocabulary', 'adress', '', { fields: { meaning: 'KHÔNG lấy', example: 'Ví dụ của tôi.', partOfSpeech: 'n' }, tags: ['part5', 'mail'], note: 'ghi chú B', context: { text: 'My address is here.', authoredBy: 'user', sourceKind: 'own_sentence' }, createdAt: T0 + 1, updatedAt: T0 + 1 });
  const dropCopy = JSON.parse(JSON.stringify(drop));
  const { record, warnings, dropped } = KM.mergePreview(keep, drop);
  assert.equal(record.knowledgeId, 'k');
  assert.equal(record.title, 'address');
  assert.equal(record.senseKey, 'n. địa chỉ');
  assert.equal(record.origin, 'import');
  assert.deepEqual(record.provenance, prov);
  assert.equal(record.learningStatus, 'reviewing');
  assert.deepEqual(record.fields, { meaning: 'địa chỉ', example: 'Ví dụ của tôi.', partOfSpeech: 'n' });
  assert.deepEqual(record.tags, ['toeic', 'part5', 'mail']);
  assert.equal(record.note, 'ghi chú A\n---\nghi chú B');
  assert.deepEqual(record.context, drop.context, 'keep không có context → lấy của mục kia');
  assert.deepEqual(warnings, []);
  assert.equal(dropped.knowledgeId, 'd');
  assert.deepEqual(KM.validate(record), []);
  assert.deepEqual(drop, dropCopy, 'hàm thuần');
  // Gộp lại cùng ghi chú không nối trùng.
  assert.equal(KM.mergePreview({ ...keep, note: record.note }, drop).record.note, record.note);
});

test('MRG2: lỗi gộp (cùng mục, khác loại, thiếu) và cắt bớt có cảnh báo (thẻ > 10, ghi chú > 3.000, trường > 20)', () => {
  const a = rec('a', 'vocabulary', 'x');
  assert.throws(() => KM.mergePreview(a, { ...a }), (e) => e.code === 'merge_same_item');
  assert.throws(() => KM.mergePreview(a, rec('b', 'idiom', 'x')), (e) => e.code === 'merge_type_mismatch');
  assert.throws(() => KM.mergePreview(a, null), (e) => e.code === 'merge_not_found');
  const tags = (p) => Array.from({ length: 8 }, (_, i) => p + i);
  const f = (p, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [p + i, 'v']));
  const big = KM.mergePreview(rec('a', 'tip', 't', '', { tags: tags('a'), note: 'x'.repeat(2000), fields: f('a', 15) }), rec('b', 'tip', 't2', '', { tags: tags('b'), note: 'y'.repeat(2000), fields: f('b', 10) }));
  assert.deepEqual(big.warnings.sort(), ['fields_truncated', 'note_truncated', 'tags_truncated']);
  assert.equal(big.record.tags.length, C.KnowledgeLimits.tagsMax);
  assert.equal(big.record.note.length, C.KnowledgeLimits.noteMax);
  assert.equal(Object.keys(big.record.fields).length, C.KnowledgeLimits.fieldsMaxKeys);
  assert.deepEqual(KM.validate(big.record), []);
});

test('MRG3: mục giữ lại mặc định = nhiều lượt ôn hơn → tạo trước → id nhỏ hơn', () => {
  const a = rec('a', 'vocabulary', 'x', '', { createdAt: T0 + 5 });
  const b = rec('b', 'vocabulary', 'x', '', { createdAt: T0 });
  assert.equal(KM.defaultKeep(a, b, 3, 1).knowledgeId, 'a');
  assert.equal(KM.defaultKeep(a, b, 0, 0).knowledgeId, 'b');
  assert.equal(KM.defaultKeep({ ...a, createdAt: T0 }, b, 0, 0).knowledgeId, 'a');
});

// =========================================================================== MRG — SessionTracker
test('MRG4: SessionTracker — kiểm trùng không ghi gì; gộp là MỘT giao dịch: lưu mục giữ lại + xoá mục kia và nhật ký ôn của nó', async () => {
  const now = clock(T0);
  const b = backend({ name: 'wp2-mrg4', now });
  const keep = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'schedule', meaning: 'lịch trình' }, tags: ['a'] });
  const drop = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'shedule', meaning: 'lịch', example: 'Câu của tôi.' }, tags: ['b'], note: 'gõ sai' });
  await b.tracker.recordReview({ knowledgeId: drop.knowledgeId, grade: 'good' });
  await b.tracker.recordReview({ knowledgeId: keep.knowledgeId, grade: 'good' });
  const evBefore = (await b.db.getAll('events')).length;
  const chk = await b.tracker.checkKnowledgeDuplicates({ type: 'vocabulary', fields: { term: 'Schedules' } });
  assert.deepEqual(chk.near.map((x) => x.knowledgeId), [keep.knowledgeId], '"schedules" ~ "schedule" (lemma); "shedule" cách 2 bước');
  assert.equal((await b.db.getAll('events')).length, evBefore, 'kiểm trùng không tạo event');
  const pv = await b.tracker.previewKnowledgeMerge({ keepId: keep.knowledgeId, dropId: drop.knowledgeId });
  assert.equal(pv.droppedReviewCount, 1);
  assert.equal(pv.record.fields.example, 'Câu của tôi.');
  assert.equal((await b.db.getAll('knowledge')).length, 2, 'xem trước không ghi');
  now.add(1000);
  const r = await b.tracker.mergeKnowledge({ keepId: keep.knowledgeId, dropId: drop.knowledgeId, keepUpdatedAt: pv.keepUpdatedAt, dropUpdatedAt: pv.dropUpdatedAt });
  assert.equal(r.droppedReviewCount, 1);
  const all = await b.db.getAll('knowledge');
  assert.deepEqual(all.map((k) => k.knowledgeId), [keep.knowledgeId]);
  assert.deepEqual(all[0].tags, ['a', 'b']);
  assert.equal(all[0].note, 'gõ sai');
  assert.equal(all[0].updatedAt, T0 + 1000);
  assert.equal(all[0].srs.reviewCount, 1, 'srs của mục giữ lại không đổi (nhật ký mục bị gộp không chuyển)');
  const logs = await b.db.getAll('reviewLog');
  assert.deepEqual([...new Set(logs.map((e) => e.knowledgeId))], [keep.knowledgeId]);
  const ev = (await b.db.getAll('events')).sort((x, y) => x.globalSeq - y.globalSeq).slice(evBefore).map((e) => [e.eventType, e.payload.knowledgeId]);
  assert.deepEqual(ev, [['KNOWLEDGE_SAVED', keep.knowledgeId], ['KNOWLEDGE_DELETED', drop.knowledgeId]]);
});

test('MRG5: gộp bị từ chối khi dữ liệu đổi sau xem trước (merge_stale), khi thiếu mục, khi khác loại — không ghi gì', async () => {
  const now = clock(T0);
  const b = backend({ name: 'wp2-mrg5', now });
  const a = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice', meaning: 'hoá đơn' } });
  const c = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoices', meaning: 'hoá đơn (số nhiều)' } });
  const i = await b.tracker.saveKnowledge({ type: 'idiom', title: 'invoice', fields: { meaning: 'x' } });
  const pv = await b.tracker.previewKnowledgeMerge({ keepId: a.knowledgeId, dropId: c.knowledgeId });
  now.add(10);
  await b.tracker.saveKnowledge({ knowledgeId: c.knowledgeId, type: 'vocabulary', fields: { term: 'invoices', meaning: 'sửa sau khi xem trước' } });
  const snap = JSON.stringify(await b.db.getAll('knowledge'));
  const evN = (await b.db.getAll('events')).length;
  await assert.rejects(b.tracker.mergeKnowledge({ keepId: a.knowledgeId, dropId: c.knowledgeId, keepUpdatedAt: pv.keepUpdatedAt, dropUpdatedAt: pv.dropUpdatedAt }), (e) => e.code === 'merge_stale');
  await assert.rejects(b.tracker.mergeKnowledge({ keepId: a.knowledgeId, dropId: 'khong-co' }), (e) => e.code === 'merge_not_found');
  await assert.rejects(b.tracker.mergeKnowledge({ keepId: a.knowledgeId, dropId: a.knowledgeId }), (e) => e.code === 'merge_same_item');
  await assert.rejects(b.tracker.mergeKnowledge({ keepId: a.knowledgeId, dropId: i.knowledgeId }), (e) => e.code === 'merge_type_mismatch');
  assert.equal(JSON.stringify(await b.db.getAll('knowledge')), snap);
  assert.equal((await b.db.getAll('events')).length, evN);
});

test('MRG6: saveKnowledge vẫn chỉ chặn trùng mục; nghĩa mới / khác loại / gần trùng được lưu (không tự gộp)', async () => {
  const b = backend({ name: 'wp2-mrg6' });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address', meaning: 'địa chỉ' }, senseKey: 'n. địa chỉ' });
  await assert.rejects(b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'the address' }, senseKey: 'n. địa chỉ' }), (e) => e.code === 'duplicate_knowledge');
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address' } }); // senseAmbiguous → UI hỏi; dữ liệu không chặn
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', fields: { term: 'address' } });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'addresses' } });
  assert.equal((await b.db.getAll('knowledge')).length, 4);
});

// =========================================================================== MRG — đồng bộ (FakeEos đóng vai máy chủ 1.3)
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
  await e.cloud.verifyOtp(email, '123456');
  e.now.add(10);
  await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
}

test('MRG7: gộp trên máy A rồi đồng bộ → máy chủ nhận bản gộp; mục bị gộp không bị kéo về lại trên A; tín hiệu xoá (KNOWLEDGE_DELETED) có trong hàng đợi bền cho WP4', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'wp2-mrg7a' });
  await signIn(a, 'wp2-mrg7@example.test');
  const keep = await a.tracker.saveKnowledge({ type: 'collocation', fields: { term: 'make a decision', meaning: 'quyết định' } });
  const drop = await a.tracker.saveKnowledge({ type: 'collocation', fields: { term: 'make decisions', meaning: 'ra quyết định' }, tags: ['part7'] });
  await a.cloud.run('push');
  now.add(60000);
  await a.tracker.mergeKnowledge({ keepId: keep.knowledgeId, dropId: drop.knowledgeId });
  await a.cloud.run('push');
  const S = [...server.data.values()][0];
  assert.deepEqual(S.entities.knowledge.get(keep.knowledgeId).record.tags, ['part7'], 'máy chủ nhận bản gộp');
  // Máy khác sửa mục bị gộp (vẫn còn trên máy chủ cho tới khi WP4 lan bia mộ — contract C-12) → A kéo về KHÔNG hồi sinh.
  const b = cloudEnv({ server, now, name: 'wp2-mrg7b' });
  await signIn(b, 'wp2-mrg7@example.test');
  await b.cloud.run('pull');
  now.add(60000);
  await b.tracker.saveKnowledge({ knowledgeId: drop.knowledgeId, type: 'collocation', fields: { term: 'make decisions' }, note: 'B sửa' });
  await b.cloud.run('push');
  now.add(60000);
  await a.cloud.run('pull');
  assert.equal(await a.db.get('knowledge', drop.knowledgeId), undefined, 'không tự xuất hiện lại trên máy đã gộp');
  const del = (await a.db.getAll('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED').map((e) => e.payload.knowledgeId);
  assert.deepEqual(del, [drop.knowledgeId], 'tín hiệu xoá bền, cùng giao dịch với lần gộp');
});
