'use strict';
/*
 * v0.4.0 — Phase 6B WP1: Knowledge schema 1.3.0 + nhật ký ôn chỉ-thêm (UNIT, fake-indexeddb, dữ liệu TỔNG HỢP).
 * Nhóm: KM (KnowledgeModel thuần), RL (ReviewLog/SRS), KT (SessionTracker), MIG (IndexedDB v2 → v3 + migration 0002),
 *       PRIV (bản nháp không rời thiết bị), SYNC (tương thích máy chủ cũ/mới, không mất trường, không hồi sinh).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDBFactory } = require('fake-indexeddb');
const { backend, clock, loadAll } = require('../helpers/env.js');
const { FakeEos, ORIGIN, PUB_KEY } = require('../helpers/fakeEos.js');
const V = require('../fixtures/knowledge-v13-vectors.json');

const LAC = loadAll();
const KM = LAC.KnowledgeModel;
const RL = LAC.ReviewLog;
const C = LAC.Constants;
const u = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 16, 2, 0, 0);

/** Bản ghi Knowledge 1.2 "như v0.3.1 đã lưu". */
function k12(id, type, title, extra = {}) {
  return {
    knowledgeId: id, type, title, fields: { term: title, meaningVi: 'nghĩa tổng hợp' }, note: '', tags: [], errorCategory: null,
    source: { sessionId: null, testId: null, resultId: null, qid: null, questionNumber: null, partLabel: null },
    mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T0, updatedAt: T0, schemaVersion: '1.2.0', ...extra,
  };
}

// =========================================================================== KM
test('KM1: chuẩn hoá N1–N4 khớp bảng vector dùng chung với SQL (0011)', () => {
  for (const [type, input, want] of V.normalize) assert.equal(KM.normalizeKey(type, input), want, `${type} ${JSON.stringify(input)}`);
  for (const [input, want] of V.senseKey) assert.equal(KM.normalizeSenseKey(input), want);
});

test('KM2: 10 loại lưu trữ thuộc 9 nhóm hiển thị; paraphrase thuộc nhóm Từ vựng, không đổi enum', () => {
  assert.equal(C.KnowledgeTypes.length, 10);
  assert.equal(C.KnowledgeGroups.length, 9);
  const all = C.KnowledgeGroups.flatMap((g) => g.types).sort();
  assert.deepEqual(all, C.KnowledgeTypes.map((t) => t.id).sort(), 'mỗi loại thuộc đúng một nhóm');
  assert.equal(KM.groupOf('paraphrase'), 'vocabulary');
  assert.equal(KM.upgrade(k12(u(1), 'paraphrase', 'deadline')).type, 'paraphrase', 'không tự đổi paraphrase → vocabulary');
  assert.deepEqual(C.KNOWLEDGE_TYPES_V13, ['phrasalVerb', 'idiom', 'insight']);
});

test('KM3: "Chờ bổ sung" dẫn xuất từ nội dung (khoá chuẩn 1.3 + khoá form cũ); insight không ôn; archived ưu tiên cao nhất', () => {
  for (const [rec, want] of V.readiness) assert.equal(KM.reviewReadiness(rec), want, JSON.stringify(rec));
  assert.equal(KM.displayStatus({ type: 'tip', title: 't', fields: {}, learningStatus: 'learning' }), 'incomplete');
  assert.equal(KM.displayStatus({ type: 'insight', title: 't', fields: {}, learningStatus: 'new' }), 'note');
  assert.deepEqual(KM.missingForReview({ type: 'errorPattern', title: 'x', fields: { wrong: 'a' } }), [['right', 'remedy']]);
  assert.ok(!Object.values(KM.REVIEW_SPEC).flat(2).includes('explanation'), '"explanation" là khoá bị cấm ở mọi tầng → không dùng');
});

test('KM4: validate — context/provenance/origin/reviewState/giới hạn/khoá nhạy cảm', () => {
  const ok = KM.upgrade(k12(u(1), 'vocabulary', 'allocate'));
  assert.deepEqual(KM.validate(ok), []);
  const bad = (patch) => KM.validate({ ...ok, ...patch });
  assert.ok(bad({ type: 'ai_magic' }).includes('invalid_knowledge_type'));
  assert.ok(bad({ title: 'x'.repeat(201) }).includes('invalid_title'));
  assert.ok(bad({ senseKey: 'N. Địa chỉ' }).includes('sense_key_not_normalized'));
  assert.ok(bad({ senseKey: 'x'.repeat(41) }).includes('invalid_sense_key'));
  assert.ok(bad({ context: { text: 'I booked a table.', authoredBy: 'user', sourceKind: 'own_sentence' } }).length === 0);
  assert.ok(bad({ context: { text: 'x', authoredBy: 'study4', sourceKind: 'own_sentence' } }).includes('invalid_context'));
  assert.ok(bad({ context: { text: 'x', authoredBy: 'user', sourceKind: 'study4_selection' } }).includes('invalid_context'), 'không có sourceKind cho nội dung STUDY4');
  assert.ok(bad({ context: { text: 'x', authoredBy: 'user', sourceKind: 'own_sentence', url: 'https://study4.com/x' } }).includes('invalid_context'), 'không lưu URL');
  assert.ok(bad({ context: { text: 'x'.repeat(501), authoredBy: 'user', sourceKind: 'own_sentence' } }).includes('invalid_context'));
  assert.ok(bad({ origin: 'ai' }).includes('invalid_origin'), "'ai' để dành cho 6D");
  assert.ok(bad({ origin: 'rules', provenance: null }).includes('missing_provenance'));
  assert.ok(bad({ origin: 'user', provenance: { generator: 'rules' } }).includes('unexpected_provenance'));
  const prov = { generator: 'rules', generatorVersion: 'e0-1', ruleId: 'pv.basic', inputHash: 'a'.repeat(64), createdAt: T0, signal: 'weak', editedByUser: false };
  assert.deepEqual(bad({ origin: 'rules', provenance: prov }), []);
  assert.ok(bad({ origin: 'rules', provenance: { ...prov, signal: 0.87 } }).includes('invalid_provenance'), 'signal không phải xác suất');
  assert.ok(bad({ origin: 'rules', provenance: { ...prov, inputText: 'văn bản gốc' } }).includes('invalid_provenance'), 'không lưu văn bản đầu vào');
  assert.ok(bad({ reviewState: 'draft' }).includes('draft_not_syncable'));
  assert.ok(bad({ fields: { correctAnswer: 'B' } }).includes('sensitive_field'));
  assert.ok(bad({ fields: { explanation: 'lời giải' } }).includes('sensitive_field'));
  assert.ok(bad({ learningStatus: 'incomplete' }).includes('invalid_learning_status'), '"Chờ bổ sung" không phải giá trị lưu');
  assert.ok(bad({ tags: Array(11).fill('t') }).includes('invalid_tags'));
});

test('KM5: upgrade 1.2 → 1.3 chỉ bổ sung mặc định, idempotent; mastery ≥ 4 → reviewing', () => {
  const old = k12(u(1), 'collocation', 'Make Something Clear', { mastery: { level: 4, label: 'Tự tin', reviewCount: 3, lastReviewedAt: T0 } });
  const up = KM.upgrade(old);
  for (const k of KM.KEYS_V12) if (k !== 'schemaVersion') assert.deepEqual(up[k], old[k], 'giữ nguyên ' + k);
  assert.equal(up.schemaVersion, '1.3.0');
  assert.equal(up.senseKey, '');
  assert.equal(up.context, null);
  assert.equal(up.provenance, null);
  assert.equal(up.reviewState, 'confirmed');
  assert.equal(up.learningStatus, 'reviewing');
  assert.equal(up.srs, null);
  assert.equal(up.normalizedKey, 'make sth clear');
  assert.deepEqual(KM.upgrade(up), up, 'idempotent');
  assert.ok(KM.isUpgraded(up));
  assert.equal(KM.upgrade(k12(u(2), 'grammar', 'x')).learningStatus, 'new');
});

test('KM6: chiếu 1.2 (toLegacy) bỏ trường 1.3; loại mới → null; mergePulled không mất trường 1.3 khi máy chủ trả hình dạng 1.2', () => {
  const local = KM.upgrade({ ...k12(u(1), 'vocabulary', 'address'), senseKey: 'n. địa chỉ', context: { text: 'My address changed.', authoredBy: 'user', sourceKind: 'own_sentence' }, origin: 'import', provenance: { generator: 'import', generatorVersion: 'csv-1', ruleId: null, inputHash: null, createdAt: T0, signal: null, editedByUser: false } });
  const legacy = KM.toLegacy(local);
  assert.deepEqual(Object.keys(legacy).sort(), [...KM.KEYS_V12].filter((k) => k in legacy).sort());
  assert.equal(legacy.schemaVersion, '1.2.0');
  assert.equal(legacy.origin, 'user', 'lược đồ 1.2 chỉ có origin user');
  assert.equal(KM.toLegacy({ ...local, type: 'idiom' }), null, 'client 1.2 không nhận loại mới');
  // Máy khác (client 1.2) sửa ghi chú → máy chủ trả hình dạng 1.2.
  const server12 = { ...legacy, note: 'sửa ở máy cũ', updatedAt: T0 + 5 };
  const merged = KM.mergePulled(local, server12);
  assert.equal(merged.note, 'sửa ở máy cũ', 'nhận thay đổi 1.2');
  assert.equal(merged.senseKey, 'n. địa chỉ');
  assert.deepEqual(merged.context, local.context);
  assert.equal(merged.origin, 'import', 'origin không bị phép chiếu 1.2 ghi đè');
  assert.deepEqual(merged.provenance, local.provenance);
  assert.equal(merged.schemaVersion, '1.3.0');
  // Máy chủ 1.3 → nhận bản máy chủ (kể cả senseKey mới), giữ srs dẫn xuất trên máy.
  const withSrs = { ...local, srs: { dueAt: T0 + DAY, intervalDays: 1, ease: 2.5, lapses: 0, streak: 1, reviewCount: 1, lastGrade: 'good', lastReviewId: u(9), lastReviewedAt: T0 } };
  const m13 = KM.mergePulled(withSrs, { ...KM.toWire(local), senseKey: 'n. địa chỉ nhà', schemaVersion: '1.3.0' });
  assert.equal(m13.senseKey, 'n. địa chỉ nhà');
  assert.deepEqual(m13.srs, withSrs.srs);
  assert.ok(!('srs' in KM.toWire(withSrs)) && !('normalizedKey' in KM.toWire(withSrs)), 'trường dẫn xuất không gửi lên máy chủ');
});

// =========================================================================== RL
function entry(n, { k = u(99), dev = u(500), seq = n, at = T0 + n * DAY, grade = 'good', kind = 'graded', status = null, eff } = {}) {
  return { reviewId: u(n), knowledgeId: k, kind, grade: kind === 'graded' ? grade : null, status, reviewedAt: at, installId: dev, clientSeq: seq, ...(eff != null ? { effectiveAt: eff } : {}) };
}
function perms(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}

test('RL1: bảng giá trị SRS (vector dùng chung với SQL) — số nguyên, xác định', () => {
  assert.equal(RL.SRS_ALGORITHM_VERSION, 2, 'ADR-0007: thuật toán v2');
  for (const [seq, iv, ease, lapses, streak, status, dueDay] of V.srs.cases) {
    const es = [...seq].map((c, j) => entry(j + 1, { grade: { g: 'good', a: 'again', h: 'hard' }[c] }));
    const r = RL.replay(es, u(99));
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus], [iv, ease, lapses, streak, status], seq);
    // v2: lượt cuối có thể là ôn sớm (không dời hạn) → hạn tính từ lượt đầu theo cột dueDay của vector dùng chung với SQL.
    assert.equal(r.srs.dueAt, es[0].reviewedAt + dueDay * DAY, seq);
  }
  assert.deepEqual(RL.replay([], u(99)), { srs: null, statusSet: null, learningStatus: 'new', masteryLevel: 0, applied: 0 });
});

test('RL2: đa thiết bị — mọi hoán vị thứ tự nhận (120) cho CÙNG kết quả; cả hai lượt song song đều được tính', () => {
  const A = u(501), B = u(502);
  const es = [
    entry(1, { dev: A, seq: 1, at: T0, grade: 'good' }),
    entry(2, { dev: B, seq: 1, at: T0 + DAY, grade: 'good' }),
    entry(3, { dev: A, seq: 2, at: T0 + 2 * DAY, grade: 'again' }),
    entry(4, { dev: B, seq: 2, at: T0 + 2 * DAY, grade: 'good' }), // cùng thời điểm với #3 → so installId
    entry(5, { dev: A, seq: 3, at: T0 + 4 * DAY, grade: 'hard' }),
  ];
  const ref = JSON.stringify(RL.replay(es, u(99)));
  let n = 0;
  for (const p of perms(es)) {
    assert.equal(JSON.stringify(RL.replay(p, u(99))), ref);
    n++;
  }
  assert.equal(n, 120);
  assert.equal(JSON.parse(ref).srs.reviewCount, 5, 'không mất lượt nào');
  // Hai nguồn (mỗi máy giữ log của mình + log máy kia) hợp nhất giao hoán.
  const m1 = RL.merge(es.slice(0, 3), es.slice(2));
  const m2 = RL.merge(es.slice(2), es.slice(0, 3));
  assert.deepEqual(m1.entries, m2.entries);
  assert.equal(m1.duplicates, 1);
});

test('RL3: timestamp bằng nhau → thứ tự toàn phần (installId, clientSeq, reviewId), không ngẫu nhiên', () => {
  const a = entry(7, { dev: u(600), seq: 5, at: T0 });
  const b = entry(8, { dev: u(600), seq: 5, at: T0 }); // cùng máy, cùng seq (không nên xảy ra) → reviewId quyết định
  const c = entry(6, { dev: u(601), seq: 1, at: T0 });
  const d = entry(9, { dev: u(600), seq: 4, at: T0 });
  const sorted = [c, b, a, d].sort(RL.compare).map((e) => e.reviewId);
  assert.deepEqual(sorted, [u(9), u(7), u(8), u(6)]);
  for (const p of perms([a, b, c, d])) assert.deepEqual(p.sort(RL.compare).map((e) => e.reviewId), sorted);
});

test('RL4: lệch đồng hồ — tương lai > 5 phút bị kẹp + cờ; quá khứ xa vẫn hợp lệ; đồng hồ chạy lùi trên cùng máy không đảo thứ tự', () => {
  assert.deepEqual(RL.effectiveFor(T0 + 10 * 60000, T0), { effectiveAt: T0, clockSkew: true });
  assert.deepEqual(RL.effectiveFor(T0 + 4 * 60000, T0), { effectiveAt: T0 + 4 * 60000, clockSkew: false });
  assert.deepEqual(RL.effectiveFor(T0 - 40 * DAY, T0), { effectiveAt: T0 - 40 * DAY, clockSkew: false }, 'ôn ngoại tuyến lâu');
  // Đồng hồ máy chạy lùi 1 giờ giữa hai lượt.
  let r = RL.createEntry({ reviewId: u(1), knowledgeId: u(99), grade: 'good', now: T0, installId: u(700) });
  const r2 = RL.createEntry({ reviewId: u(2), knowledgeId: u(99), grade: 'again', now: T0 - 3600000, installId: u(700), cursor: r.cursor });
  assert.ok(r2.entry.reviewedAt > r.entry.reviewedAt);
  assert.equal(r2.entry.clientSeq, 2);
  const out = RL.replay([r2.entry, r.entry], u(99));
  assert.equal(out.srs.lastGrade, 'again', 'lượt sau vẫn là lượt sau');
  // Sau đồng bộ: effectiveAt của máy chủ được dùng → hai máy hội tụ.
  const local = { ...r.entry };
  const fromServer = { ...r.entry, effectiveAt: T0 - 1000, clockSkew: true };
  const m = RL.merge([local], [fromServer]);
  assert.equal(m.entries[0].effectiveAt, T0 - 1000);
  assert.equal(m.conflicts.length, 0);
});

test('RL5: trùng sự kiện → bỏ qua; cùng reviewId khác nội dung → xung đột, KHÔNG ghi đè, kết quả xác định', () => {
  const e = entry(1, { grade: 'good' });
  const forged = { ...e, grade: 'again' };
  const m1 = RL.merge([e], [e], [e]);
  assert.equal(m1.entries.length, 1);
  assert.equal(m1.duplicates, 2);
  const x = RL.merge([e], [forged]);
  const y = RL.merge([forged], [e]);
  assert.equal(x.conflicts.length, 1);
  assert.deepEqual(x.entries, y.entries, 'không phụ thuộc thứ tự nhận');
  assert.equal(RL.entryError({ ...e, grade: 'perfect' }), 'invalid_field:grade');
  assert.equal(RL.entryError({ ...e, extra: 1 }), 'unknown_field');
  assert.equal(RL.entryError({ ...e, clientSeq: 0 }), 'invalid_field:clientSeq');
});

test('RL6: đặt trạng thái thủ công là một mục nhật ký; lượt chấm sau thắng, trừ archived', () => {
  const es = [entry(1), entry(2, { kind: 'status_set', status: 'mastered' })];
  assert.equal(RL.replay(es, u(99)).learningStatus, 'mastered');
  assert.equal(RL.replay([...es, entry(3, { grade: 'again' })], u(99)).learningStatus, 'learning');
  const arch = [entry(1), entry(2, { kind: 'status_set', status: 'archived' }), entry(3)];
  assert.equal(RL.replay(arch, u(99)).learningStatus, 'archived');
  assert.equal(RL.replay([...arch, entry(4, { kind: 'status_set', status: null })], u(99)).learningStatus, 'learning', 'bỏ lưu trữ');
});

// =========================================================================== KT
test('KT1: nhiều nghĩa của cùng thuật ngữ — "address" (n) và (v) cùng tồn tại; cùng nghĩa bị chặn; khác loại được lưu; không tự gộp', async () => {
  const b = backend({ name: 'kt1' });
  const n = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address', meaning: 'địa chỉ' }, senseKey: 'N. địa chỉ' });
  const v = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'Address', meaning: 'giải quyết' }, senseKey: 'v. giải quyết' });
  assert.notEqual(n.knowledgeId, v.knowledgeId);
  await assert.rejects(b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address.' }, senseKey: 'n. địa chỉ' }), (e) => e.code === 'duplicate_knowledge');
  await assert.rejects(b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'to address' }, senseKey: 'v.  giải quyết' }), (e) => e.code === 'duplicate_knowledge', 'N3 + senseKey chuẩn hoá');
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', fields: { term: 'address' }, senseKey: 'v. giải quyết' }); // khác loại
  // Mục chưa phân nghĩa vẫn lưu được cạnh hai nghĩa đã có (hành vi "hỏi người dùng" thuộc WP2/WP3 — dữ liệu không chặn).
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address' } });
  const all = await b.db.getAll('knowledge');
  assert.equal(all.length, 4, 'không mục nào bị gộp hay xoá');
  const nRec = await b.db.get('knowledge', n.knowledgeId);
  assert.equal(nRec.senseKey, 'n. địa chỉ');
  assert.equal(nRec.normalizedKey, 'address');
  assert.equal(nRec.schemaVersion, '1.3.0');
});

test('KT2: sửa bằng form cũ (chỉ biết 7 loại + khoá form cũ) KHÔNG làm mất trường 1.3; origin bất biến; provenance.editedByUser', async () => {
  const b = backend({ name: 'kt2' });
  const prov = { generator: 'import', generatorVersion: 'csv-1', ruleId: null, inputHash: null, createdAt: T0, signal: null, editedByUser: false };
  const r = await b.tracker.saveKnowledge({
    type: 'vocabulary', fields: { term: 'book', meaning: 'đặt chỗ', partOfSpeech: 'v' }, senseKey: 'v. đặt chỗ',
    context: { text: 'I booked a table for four.', authoredBy: 'user', sourceKind: 'own_sentence' }, origin: 'import', provenance: prov,
  });
  // Form side panel v0.3.x: gửi đúng các khoá nó biết, không có senseKey/context/origin.
  await b.tracker.saveKnowledge({ knowledgeId: r.knowledgeId, type: 'vocabulary', fields: { term: 'book', partOfSpeech: 'v', meaningVi: 'đặt trước', example: '' }, masteryLevel: 2, note: 'sửa ở form cũ' });
  const k = await b.db.get('knowledge', r.knowledgeId);
  assert.equal(k.senseKey, 'v. đặt chỗ');
  assert.deepEqual(k.context, { text: 'I booked a table for four.', authoredBy: 'user', sourceKind: 'own_sentence' });
  assert.equal(k.fields.meaning, 'đặt chỗ', 'khoá không có trên form được giữ');
  assert.equal(k.fields.meaningVi, 'đặt trước');
  assert.equal(k.origin, 'import');
  assert.equal(k.provenance.editedByUser, true);
  assert.equal(k.note, 'sửa ở form cũ');
  // origin không đổi được sau khi tạo.
  await b.tracker.saveKnowledge({ knowledgeId: r.knowledgeId, type: 'vocabulary', fields: { term: 'book' }, origin: 'user' });
  assert.equal((await b.db.get('knowledge', r.knowledgeId)).origin, 'import');
});

test('KT3: lưu đủ 10 loại (kể cả phrasalVerb/idiom/insight); loại lạ, origin ai, context sai bị từ chối', async () => {
  const b = backend({ name: 'kt3' });
  for (const t of C.KnowledgeTypes) await b.tracker.saveKnowledge({ type: t.id, title: 'mục ' + t.id, fields: { text: 'nội dung tự soạn' } });
  const all = await b.db.getAll('knowledge');
  assert.deepEqual(all.map((k) => k.type).sort(), C.KnowledgeTypes.map((t) => t.id).sort());
  for (const k of all) assert.deepEqual(KM.validate(k), [], k.type);
  await assert.rejects(b.tracker.saveKnowledge({ type: 'quiz', title: 'x', fields: {} }), (e) => e.code === 'invalid_knowledge_type');
  await assert.rejects(b.tracker.saveKnowledge({ type: 'idiom', title: 'x', fields: {}, origin: 'ai' }), (e) => e.code === 'invalid_origin');
  await assert.rejects(b.tracker.saveKnowledge({ type: 'idiom', title: 'y', fields: {}, context: { text: 'x', authoredBy: 'user', sourceKind: 'study4' } }), (e) => e.code === 'invalid_context');
  await assert.rejects(b.tracker.saveKnowledge({ type: 'idiom', title: 'z', fields: { transcript: 'x' } }), (e) => e.code === 'sensitive_field');
  assert.equal((await b.db.getAll('knowledge')).length, 10, 'bản ghi lỗi không được ghi');
});

test('KT4: ôn tập — mục "Chờ bổ sung"/insight không ôn được; nhật ký chỉ-thêm cập nhật srs/learningStatus; xoá mục xoá nhật ký', async () => {
  const now = clock(T0);
  const b = backend({ name: 'kt4', now });
  const inc = await b.tracker.saveKnowledge({ type: 'tip', title: 'Part 5', fields: {} });
  await assert.rejects(b.tracker.recordReview({ knowledgeId: inc.knowledgeId, grade: 'good' }), (e) => e.code === 'knowledge_incomplete');
  const ins = await b.tracker.saveKnowledge({ type: 'insight', title: 'Tôi hay quên mạo từ', fields: { text: 'x' } });
  await assert.rejects(b.tracker.recordReview({ knowledgeId: ins.knowledgeId, grade: 'good' }), (e) => e.code === 'not_reviewable');
  const ok = await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } });
  // Ôn ĐÚNG HẠN (ngày 0 → 1 → 4): ADR-0007 — lượt sớm > 24 giờ trước hạn không giãn lịch, nên chuỗi 1-3-8 cần đúng hạn.
  for (const [g, wait] of [['good', 1], ['good', 3], ['good', 1]]) {
    await b.tracker.recordReview({ knowledgeId: ok.knowledgeId, grade: g });
    now.add(wait * DAY);
  }
  const k = await b.db.get('knowledge', ok.knowledgeId);
  assert.equal(k.srs.intervalDays, 8);
  assert.equal(k.learningStatus, 'reviewing');
  assert.equal(k.mastery.level, 3);
  const log = await b.db.getAllByIndex('reviewLog', 'byKnowledge', ok.knowledgeId);
  assert.equal(log.length, 3);
  assert.deepEqual(log.map((e) => e.clientSeq).sort(), [1, 2, 3]);
  assert.equal(new Set(log.map((e) => e.installId)).size, 1);
  await b.tracker.setLearningStatus({ knowledgeId: ok.knowledgeId, status: 'archived' });
  assert.equal((await b.db.get('knowledge', ok.knowledgeId)).learningStatus, 'archived');
  await assert.rejects(b.tracker.recordReview({ knowledgeId: ok.knowledgeId, grade: 'good' }), (e) => e.code === 'not_reviewable');
  await b.tracker.deleteKnowledge(ok.knowledgeId);
  assert.equal((await b.db.getAllByIndex('reviewLog', 'byKnowledge', ok.knowledgeId)).length, 0, 'bia mộ thắng: lượt ôn của mục đã xoá không còn');
});

// =========================================================================== MIG
/** Tạo IndexedDB "như v0.3.1" (DB_VERSION 2, chưa có store/index của v3). */
async function seedV2(factory, name, records) {
  const Db = LAC.Db;
  const v2 = Object.fromEntries(Object.entries(Db.STORES).filter(([s]) => !['knowledgeDrafts', 'rejectedSuggestions', 'reviewLog'].includes(s)));
  v2.knowledge = { keyPath: 'knowledgeId', indexes: [['byType', 'type']] };
  await new Promise((resolve, reject) => {
    const req = factory.open(name, 2);
    req.onupgradeneeded = () => {
      for (const [s, def] of Object.entries(v2)) {
        const st = req.result.createObjectStore(s, { keyPath: def.keyPath });
        for (const [i, kp, o] of def.indexes) st.createIndex(i, kp, o || {});
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['knowledge', 'entitySync'], 'readwrite');
      for (const r of records) tx.objectStore('knowledge').put(r);
      tx.objectStore('entitySync').put({ id: 'acc|knowledge|' + u(1), accountId: 'acc', type: 'knowledge', key: u(1), revision: 3, hash: 'h' });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

test('MIG1: IndexedDB v2 → v3 + migration 0002 — giữ 100% mục (500, tổng hợp), mặc định đúng, chạy lại không đổi gì, store mới trống', async () => {
  const factory = new IDBFactory();
  const types = ['vocabulary', 'grammar', 'collocation', 'paraphrase', 'tip', 'errorPattern', 'personalNote'];
  const recs = [];
  for (let i = 1; i <= 500; i++) {
    const r = k12(u(i), types[i % 7], 'thuật ngữ tổng hợp ' + i, { mastery: { level: i % 6, label: C.MasteryLevel[i % 6].label, reviewCount: i % 3, lastReviewedAt: null }, tags: i % 5 ? [] : ['tổng hợp'] });
    if (i % 50 === 0) r.schemaVersion = '1.0.0';
    recs.push(r);
  }
  await seedV2(factory, 'mig-v2', recs);
  const b = backend({ factory, name: 'mig-v2' });
  const conn = await b.db.open();
  assert.equal(conn.version, 3);
  for (const s of ['knowledgeDrafts', 'rejectedSuggestions', 'reviewLog']) assert.ok(conn.objectStoreNames.contains(s), s);
  const kIdx = [...conn.transaction('knowledge').objectStore('knowledge').indexNames].sort();
  assert.deepEqual(kIdx, ['byDue', 'byNormalized', 'bySession', 'byStatus', 'byType']);
  assert.equal((await b.db.get('entitySync', 'acc|knowledge|' + u(1))).revision, 3, 'sổ đồng bộ giữ nguyên');
  const m = new b.LAC.Migrations({ db: b.db });
  const r1 = await m.run({ batchSize: 64 });
  assert.equal(r1.done, true);
  const after = await b.db.getAll('knowledge');
  assert.equal(after.length, 500, 'không mất mục nào');
  const byId = new Map(after.map((x) => [x.knowledgeId, x]));
  for (const old of recs) {
    const n = byId.get(old.knowledgeId);
    for (const k of KM.KEYS_V12) if (k !== 'schemaVersion') assert.deepEqual(n[k], old[k], `${old.knowledgeId}.${k}`);
    assert.equal(n.schemaVersion, '1.3.0');
    assert.equal(n.learningStatus, old.mastery.level >= 4 ? 'reviewing' : 'new');
    assert.equal(n.reviewState, 'confirmed');
    assert.deepEqual(KM.validate(n), []);
  }
  assert.equal((await b.db.getAllByIndex('knowledge', 'byStatus', 'reviewing')).length, recs.filter((x) => x.mastery.level >= 4).length);
  assert.equal((await b.db.getAll('reviewLog')).length, 0);
  const snap = JSON.stringify(after);
  const r2 = await new b.LAC.Migrations({ db: b.db }).run();
  assert.deepEqual(r2.ran, []);
  assert.equal(JSON.stringify(await b.db.getAll('knowledge')), snap, 'idempotent');
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' });
  assert.equal(b.LAC.JsonExport.validateBundle(bundle), true);
});

test('MIG2: migration 0002 bị ngắt giữa chừng → chạy tiếp từ con trỏ, không ghi dở, kết quả như chạy một lần', async () => {
  const factory = new IDBFactory();
  const recs = Array.from({ length: 120 }, (_, i) => k12(u(i + 1), 'vocabulary', 'w' + i));
  await seedV2(factory, 'mig-int', recs);
  const b = backend({ factory, name: 'mig-int' });
  const m = new b.LAC.Migrations({ db: b.db, steps: [b.LAC.Migrations.STEPS[1]] });
  const p = await m.run({ batchSize: 50, maxBatches: 1 });
  assert.equal(p.done, false);
  assert.equal((await b.db.getAll('knowledge')).filter((x) => x.schemaVersion === '1.3.0').length, 50);
  const q = await new b.LAC.Migrations({ db: b.db, steps: [b.LAC.Migrations.STEPS[1]] }).run({ batchSize: 50 });
  assert.equal(q.done, true);
  const all = await b.db.getAll('knowledge');
  assert.equal(all.length, 120);
  assert.ok(all.every((x) => KM.isUpgraded(x)));
});

// =========================================================================== PRIV
async function seedDraft(b) {
  const secret = 'NOI-DUNG-BAN-NHAP-TONG-HOP-7731';
  await b.db.write([
    { store: 'knowledgeDrafts', type: 'put', value: { draftId: u(800), type: 'phrasalVerb', title: secret, fields: { meaning: secret }, origin: 'rules', reviewState: 'draft', createdAt: T0 } },
    { store: 'rejectedSuggestions', type: 'put', value: { id: 'r1', inputHash: 'b'.repeat(64), normalizedKey: 'put off', senseKey: '', ruleId: 'pv.basic', rejectedAt: T0 } },
  ]);
  return secret;
}

test('PRIV1: bản nháp / gợi ý bị từ chối không vào file xuất, không vào chẩn đoán; file có draft bị từ chối khi nhập; xoá cục bộ xoá cả hai store', async () => {
  const b = backend({ name: 'priv1' });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice', meaning: 'hoá đơn' } });
  const secret = await seedDraft(b);
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' });
  const text = JSON.stringify(bundle);
  assert.ok(!text.includes(secret), 'file xuất không chứa nội dung bản nháp');
  assert.ok(!text.includes('pv.basic') && !text.includes('b'.repeat(64)), 'không chứa gợi ý bị từ chối');
  assert.ok(!('knowledgeDrafts' in bundle.data) && !('rejectedSuggestions' in bundle.data));
  const diag = new b.LAC.Diagnostics({ storage: b.storage, queue: b.queue, now: b.now, selectorVersion: 'v' });
  assert.ok(!JSON.stringify(await diag.report({})).includes(secret), 'chẩn đoán không chứa bản nháp');
  // Nhập file có mục draft → từ chối toàn bộ (lược đồ chỉ nhận confirmed).
  const tampered = JSON.parse(text);
  tampered.data.knowledge[0].reviewState = 'draft';
  assert.throws(() => b.LAC.JsonExport.validateBundle(tampered), (e) => e.code === 'schema_invalid');
  await b.db.clearAll();
  assert.equal((await b.db.getAll('knowledgeDrafts')).length, 0);
  assert.equal((await b.db.getAll('rejectedSuggestions')).length, 0);
});

test('PRIV2: chính sách đồng bộ chặn reviewState ≠ confirmed ở lớp 1, kể cả khi bản ghi lọt vào store knowledge', () => {
  const P = LAC.SyncPolicy;
  const ctx = { accountId: 'a', windows: [{ accountId: 'a', scope: 'knowledge', from: 0, to: null }], consent: { knowledge: true }, serverKnowledgeSchema: '1.3.0' };
  const rec = KM.upgrade(k12(u(1), 'vocabulary', 'x', { createdAt: T0 }));
  assert.equal(P.entityDecision(ctx, 'knowledge', rec, T0).eligible, true);
  assert.deepEqual(P.entityDecision(ctx, 'knowledge', { ...rec, reviewState: 'draft' }, T0), { eligible: false, reason: 'not_confirmed' });
  assert.deepEqual(P.entityDecision(ctx, 'knowledge', { ...rec, reviewState: 'rejected' }, T0), { eligible: false, reason: 'not_confirmed' });
  assert.deepEqual(P.entityDecision({ ...ctx, serverKnowledgeSchema: '1.2.0' }, 'knowledge', rec, T0), { eligible: false, reason: 'server_schema_outdated' });
  const wire = P.toWire('knowledge', { ...rec, srs: { dueAt: T0 } });
  assert.ok(!('srs' in wire) && !('normalizedKey' in wire));
});

test('PRIV3: nhập file 1.2 (v0.3.1) → mục được nâng 1.3; nhập lại không nhân bản; nhật ký ôn trong file được nhập chỉ-thêm và srs tính lại', async () => {
  const now = clock(T0);
  const src = backend({ name: 'priv3-src', now });
  const kk = await src.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'reimburse', meaning: 'hoàn tiền' } });
  await src.tracker.recordReview({ knowledgeId: kk.knowledgeId, grade: 'good' });
  now.add(DAY);
  await src.tracker.recordReview({ knowledgeId: kk.knowledgeId, grade: 'good' });
  const b13 = await src.LAC.JsonExport.buildBundle({ db: src.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' });
  assert.equal(b13.data.reviewLog.length, 2);
  const dst = backend({ name: 'priv3-dst' });
  const c1 = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(b13)) });
  assert.equal(c1.knowledge, 1);
  assert.equal(c1.reviewLog, 2);
  assert.equal((await dst.db.get('knowledge', kk.knowledgeId)).srs.intervalDays, 3);
  const c2 = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(b13)) });
  assert.equal(c2.knowledge + c2.reviewLog, 0, 'nhập lại không nhân bản');
  // File 1.2 thuần (không có reviewLog, mục không có trường 1.3).
  const legacy = { ...JSON.parse(JSON.stringify(b13)), schemaVersion: '1.2.0', extensionVersion: '0.3.1' };
  delete legacy.data.reviewLog;
  legacy.data.knowledge = [k12(u(4321), 'paraphrase', 'deadline')];
  const dst2 = backend({ name: 'priv3-dst2' });
  await dst2.LAC.JsonExport.importBundle({ db: dst2.db, bundle: legacy });
  const k = await dst2.db.get('knowledge', u(4321));
  assert.ok(KM.isUpgraded(k));
  assert.equal(k.type, 'paraphrase');
});

// =========================================================================== SYNC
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
async function signInKnowledge(e, email) {
  await e.cloud.configure({ supabaseUrl: ORIGIN, publishableKey: PUB_KEY });
  await e.cloud.requestOtp(email);
  const r = await e.cloud.verifyOtp(email, '123456');
  e.uid = r.userId;
  e.now.add(10);
  await e.cloud.setConsent('knowledge', true);
  e.now.add(10);
}

test('SYNC1: máy chủ cũ (DB < 0011, không có capabilities) → GIỮ knowledge 1.3 trên máy (không mất trường), ghi chú vẫn đồng bộ; máy chủ nâng cấp → gửi đủ trường', async () => {
  const now = clock(T0);
  const server = new FakeEos({ capabilities: null });
  const a = cloudEnv({ server, now, name: 'sync1' });
  await signInKnowledge(a, 'sync1@example.test');
  const kk = await a.tracker.saveKnowledge({ type: 'idiom', fields: { term: 'break the ice', meaning: 'phá băng' }, senseKey: 'phá vỡ ngại ngùng' });
  await a.tracker.saveNote({ text: 'ghi chú tổng hợp' });
  const r = await a.cloud.run('push');
  assert.equal(server.user(a.uid).entities.knowledge.size, 0, 'không gửi tới máy chủ không lưu được 1.3');
  assert.equal(server.user(a.uid).entities.note.size, 1);
  assert.ok(r, 'lượt đồng bộ hoàn tất, không ném lỗi');
  assert.equal((await a.db.get('knowledge', kk.knowledgeId)).senseKey, 'phá vỡ ngại ngùng', 'mục vẫn nguyên trên máy');
  server.capabilities = { knowledgeSchema: '1.3.0', knowledgePull: 'client_schema', reviewLog: true };
  now.add(60000);
  await a.cloud.run('after-upgrade');
  const onServer = server.user(a.uid).entities.knowledge.get(kk.knowledgeId);
  assert.ok(onServer, 'đã gửi sau khi máy chủ nâng cấp');
  assert.equal(onServer.record.senseKey, 'phá vỡ ngại ngùng');
  assert.ok(!('srs' in onServer.record) && !('normalizedKey' in onServer.record));
});

test('SYNC2: DB 0011 + backend cũ (knowledgePull legacy) → client 1.3 KHÔNG kéo knowledge (tránh chèn bản thiếu origin thật)', async () => {
  const now = clock(T0);
  const server = new FakeEos({ capabilities: { knowledgeSchema: '1.3.0', knowledgePull: 'legacy_1_2', reviewLog: true } });
  const a = cloudEnv({ server, now, name: 'sync2' });
  await signInKnowledge(a, 'sync2@example.test');
  await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } });
  const r = await a.cloud.run('push');
  assert.deepEqual(r.pulled.knowledge, { skipped: 'legacy_projection', complete: false });
  assert.equal(server.requests('/v1/sync/changes/knowledge').length, 0);
  assert.ok(server.requests('/v1/sync/changes/note').length >= 1, 'ghi chú vẫn kéo');
  assert.equal(LAC.CloudSync.knowledgePullAllowed(null), true, 'máy chủ DB cũ (chỉ có dữ liệu 1.2) → kéo như cũ');
  assert.equal(LAC.CloudSync.knowledgePullAllowed({ knowledgeSchema: '1.3.0', knowledgePull: 'client_schema' }), true);
});

test('SYNC3: hai máy 1.3 — máy B nhận mục đủ trường 1.3; B sửa (chưa sửa ở A) → A nhận, giữ srs của A; mục đã xoá ở A không bị kéo về lại', async () => {
  const now = clock(T0);
  const server = new FakeEos();
  const a = cloudEnv({ server, now, name: 'sync3a' });
  await signInKnowledge(a, 'sync3@example.test');
  const k1 = await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address', meaning: 'địa chỉ' }, senseKey: 'n. địa chỉ', context: { text: 'Write your address here.', authoredBy: 'user', sourceKind: 'own_sentence' } });
  const k2 = await a.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'address', meaning: 'giải quyết' }, senseKey: 'v. giải quyết' });
  await a.tracker.recordReview({ knowledgeId: k1.knowledgeId, grade: 'good' });
  await a.cloud.run('push');
  const b = cloudEnv({ server, now, name: 'sync3b' });
  await signInKnowledge(b, 'sync3@example.test');
  await b.cloud.run('pull');
  const onB = await b.db.get('knowledge', k1.knowledgeId);
  assert.equal(onB.senseKey, 'n. địa chỉ');
  assert.deepEqual(onB.context, { text: 'Write your address here.', authoredBy: 'user', sourceKind: 'own_sentence' });
  assert.ok(await b.db.get('knowledge', k2.knowledgeId), 'cả hai nghĩa đều có trên máy B');
  now.add(60000);
  await b.tracker.saveKnowledge({ knowledgeId: k1.knowledgeId, type: 'vocabulary', fields: { term: 'address', meaning: 'địa chỉ (nhà)' }, note: 'sửa ở B' });
  await b.cloud.run('push');
  now.add(60000);
  const srsA = (await a.db.get('knowledge', k1.knowledgeId)).srs;
  await a.cloud.run('pull');
  const onA = await a.db.get('knowledge', k1.knowledgeId);
  assert.equal(onA.note, 'sửa ở B');
  assert.equal(onA.senseKey, 'n. địa chỉ');
  assert.deepEqual(onA.srs, srsA, 'srs dẫn xuất từ nhật ký trên máy A được giữ');
  // Xoá trên A → lượt kéo sau (B sửa tiếp) không hồi sinh mục trên A.
  await a.tracker.deleteKnowledge(k2.knowledgeId);
  now.add(60000);
  await b.tracker.saveKnowledge({ knowledgeId: k2.knowledgeId, type: 'vocabulary', fields: { term: 'address' }, note: 'B sửa mục A đã xoá' });
  await b.cloud.run('push');
  now.add(60000);
  await a.cloud.run('pull');
  assert.equal(await a.db.get('knowledge', k2.knowledgeId), undefined, 'không tự xuất hiện lại');
});
