'use strict';
/* Nhóm M — Migration 0011 (Knowledge Bank 1.3, Phase 6B WP1), dữ liệu TỔNG HỢP, chỉ database cục bộ dùng-một-lần.
 *  M1 nâng cấp database CÓ DỮ LIỆU 0.2 → 0.3: 10 migration cũ giữ checksum, mọi dòng giữ nguyên, điền mặc định đúng
 *  M2 vector chuẩn hoá / senseKey / "Chờ bổ sung" / SRS dùng chung với extension (JS) — khớp 100% ở SQL
 *  M3 client 1.3 × DB 0.2: trường 1.3 bị BỎ QUA (ignoredFields) và sync_status không có capabilities → lý do client giữ lại
 *  M4 client 1.2 × DB 0.3: kéo (phép chiếu 1.2) rồi gửi lại nguyên vẹn → unchanged; không mất trường 1.3 trên máy chủ
 *  M5 hai kết nối đẩy CÙNG lượt ôn đồng thời → đúng một dòng, cả hai được ack
 *  M6 giới hạn: 10 000 lượt / mục (review_log_full), 20 000 mục / người dùng (knowledge_limit_reached)
 *  M7 phát lại SRS ở SQL bằng nhật ký đa thiết bị 60 lượt (giả ngẫu nhiên, xác định) = mô phỏng JS độc lập trong test */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
let db, bk, c;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
const VECTORS = (() => {
  const own = fs.readFileSync(path.join(ROOT, 'tests/fixtures/extension/knowledge-v13-vectors.json'));
  const up = path.resolve(ROOT, '../lac-copilot/tests/fixtures/knowledge-v13-vectors.json');
  if (fs.existsSync(up) && !own.equals(fs.readFileSync(up))) throw new Error('knowledge-v13-vectors.json lệch với bản gốc trong lac-copilot');
  return JSON.parse(own.toString('utf8'));
})();
const DAY = 86400000;
const T0 = 1797386581000;

function k13(id, type, title, over = {}) {
  return {
    knowledgeId: id, type, title, fields: { term: title, meaning: 'nghĩa tổng hợp' }, note: '', tags: [], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
function rev(id, kid, grade, at, seq, install, over = {}) {
  return { reviewId: id, knowledgeId: kid, kind: 'graded', grade, status: null, reviewedAt: at, installId: install, clientSeq: seq,
           effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...over };
}
const pushLog = (cc, uid, device, entries, batchId = L.uuid()) =>
  L.asUser(cc, uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, batchId, JSON.stringify(entries)])).rows[0].r);

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  c = await L.connect();
});
test.after(async () => {
  await c.end();
  for (const n of ['eos_k13_upgrade', 'eos_k13_old']) await bk.dropDisposable(n);
});

test('M1: nâng cấp DB có dữ liệu 0.2 → 0.3.5 (0011 + 0012 + 0013 + 0014 + 0015 + 0016) — checksum 10 migration cũ không đổi; mọi dòng giữ nguyên; điền mặc định; RLS bảng mới', async () => {
  const all = db.listMigrations();
  assert.equal(all.length, 16); // WP1.2: + 0012 (ổn định hoá); WP4: + 0013 (đồng bộ Knowledge 1.3); ADR-0007: + 0014 (SRS v2)
  const ten = all.slice(0, 10);
  await db.resetDb('eos_k13_upgrade', { migrateAll: false, ...quiet });
  assert.equal(await db.migrate('eos_k13_upgrade', { to: '20261217000100', ...quiet }), 10);
  const u = await L.connect(urlFor('eos_k13_upgrade'));
  try {
    // Dữ liệu "như dev hiện tại": 300 mục 1.0–1.2, có thẻ, có trùng lịch sử, mastery khác nhau, một bia mộ.
    const { uid, device } = await L.syncReadyUser(u);
    const recs = [];
    const types = ['vocabulary', 'grammar', 'collocation', 'paraphrase', 'tip', 'errorPattern', 'personalNote'];
    for (let i = 0; i < 300; i++) {
      recs.push({
        knowledgeId: F.uuid(), type: types[i % 7], title: i % 50 === 0 ? 'Trùng lịch sử' : `thuật ngữ ${i}`, fields: { term: `t${i}`, meaningVi: 'x' },
        note: '', tags: i % 10 ? [] : ['TOEIC'], errorCategory: null, mastery: { level: i % 6, label: null, reviewCount: i % 3, lastReviewedAt: null },
        origin: 'user', testData: false, createdAt: T0 + i, updatedAt: T0 + i, schemaVersion: i % 50 === 0 ? '1.1.0' : '1.2.0',
      });
    }
    for (let i = 0; i < recs.length; i += 50) {
      const r = await L.pushEntities(u, uid, device, 'knowledge', L.wrap(recs.slice(i, i + 50)));
      assert.equal(r.counts.rejected, 0, JSON.stringify(r.rejected));
    }
    await L.asUser(u, uid, (q) => q.query(`select eos.delete_my_records('knowledge', array[$1])`, [recs[299].knowledgeId]));
    const cols = `knowledge_id, type, title, title_key, fields, note, error_category, source_session_id, mastery_level, mastery_label,
                  mastery_review_count, origin, test_data, schema_version, client_created_at, client_updated_at, revision, source_device_id`;
    const before = (await u.query(`select ${cols} from eos.knowledge_entries order by knowledge_id`)).rows;
    const tagsBefore = (await u.query('select count(*)::int n from eos.knowledge_entry_tags')).rows[0].n;
    const sums = (await u.query('select version, sha256 from supabase_migrations.eos_migration_checksums order by version')).rows;

    assert.equal(await db.migrate('eos_k13_upgrade', quiet), 6, 'chỉ áp 0011 + 0012 + 0013 + 0014 + 0015 + 0016');
    const after = (await u.query(`select ${cols} from eos.knowledge_entries order by knowledge_id`)).rows;
    assert.equal(after.length, 299);
    assert.deepEqual(after, before, 'mọi cột 1.2 của mọi dòng giữ nguyên từng giá trị');
    assert.equal((await u.query('select count(*)::int n from eos.knowledge_entry_tags')).rows[0].n, tagsBefore, 'thẻ giữ nguyên');
    assert.deepEqual((await u.query('select version, sha256 from supabase_migrations.eos_migration_checksums where version < $1 order by version', ['20261218000000'])).rows, sums,
      'checksum 10 migration cũ không đổi');
    assert.deepEqual(sums.map((s) => s.sha256), ten.map((m) => m.sha), 'checksum lưu = checksum file (không sửa migration đã áp)');
    const d = (await u.query(`select count(*) filter (where learning_status = 'reviewing')::int rv, count(*) filter (where mastery_level >= 4)::int m4,
      count(*) filter (where sense_key = '' and context is null and provenance is null)::int dflt,
      count(*) filter (where normalized_key = eos.knowledge_normalized_key(type, title))::int nk from eos.knowledge_entries`)).rows[0];
    assert.equal(d.rv, d.m4, 'mastery ≥ 4 → reviewing (giống KnowledgeModel.upgrade)');
    assert.equal(d.dflt, 299, 'cột 1.3 nhận mặc định');
    assert.equal(d.nk, 299, 'normalized_key được sinh cho dòng cũ');
    assert.equal((await u.query(`select count(*)::int n from eos.data_tombstones`)).rows[0].n, 1, 'bia mộ giữ nguyên');
    assert.equal((await u.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.5');
    // Client 0.3.1 vẫn đẩy được bản ghi 1.2 sau nâng cấp; mục đã xoá không hồi sinh.
    const re = await L.pushEntities(u, uid, device, 'knowledge', L.wrap([recs[299]]));
    assert.equal(re.rejected[0].reason, 'deleted_on_server');
    const other = await L.createUser(u);
    assert.equal(await L.asUser(u, other, async (q) => (await q.query('select count(*)::int n from eos.knowledge_review_log')).rows[0].n, { commit: false }), 0);
    const st = await L.asUser(u, uid, async (q) => (await q.query('select eos.sync_status($1) s', [device])).rows[0].s, { commit: false });
    // WP1.1 F-09: ngay sau G1 CHƯA có backend 0.2 / extension 0.4.0 → không được đề xuất nâng cấp.
    assert.equal(st.upgradeRecommended, false, 'chưa có bản phát hành tương thích → không đề xuất nâng cấp');
    assert.equal(st.recommendedExtensionVersion, null);
    assert.equal((await u.query(`select value from eos.db_meta where key = 'extension_recommended_version'`)).rows[0].value, '', 'mặc định rỗng sau nâng cấp');
    assert.equal(st.capabilities.knowledgeSchema, '1.3.0');
  } finally { await u.end(); }
});

test('M2: vector dùng chung JS ↔ SQL — chuẩn hoá N1–N4, senseKey, "Chờ bổ sung", SRS (100% khớp)', async () => {
  for (const [type, input, want] of VECTORS.normalize) {
    assert.equal((await c.query('select eos.knowledge_normalized_key($1, $2) k', [type, input])).rows[0].k, want, `${type} ${JSON.stringify(input)}`);
  }
  for (const [input, want] of VECTORS.senseKey) assert.equal((await c.query('select eos.knowledge_sense_key($1) k', [input])).rows[0].k, want);
  for (const [r, want] of VECTORS.readiness) {
    assert.equal((await c.query('select eos.knowledge_review_readiness($1, $2, $3, $4) k', [r.type, r.title, r.fields, r.learningStatus || 'new'])).rows[0].k, want, JSON.stringify(r));
  }
  for (const [seq, iv, ease, lapses, streak, status, dueDay] of VECTORS.srs.cases) {
    const es = [...seq].map((ch, j) => rev(`00000000-0000-4000-8000-${String(j + 1).padStart(12, '0')}`, F.uuid(), { g: 'good', a: 'again', h: 'hard' }[ch], T0 + j * DAY, j + 1, '00000000-0000-4000-8000-000000000500'));
    const r = (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus], [iv, ease, lapses, streak, status], seq);
    // SRS v2 (ADR-0007): lượt ôn sớm không dời hạn → hạn = lượt đầu + dueDay ngày (vector ghi sẵn), không phải lượt cuối + iv.
    assert.equal(r.srs.dueAt, es[0].reviewedAt + dueDay * DAY, `${seq} dueAt`);
  }
});

test('M3: client 1.3 × DB 0.2 — trường 1.3 bị bỏ qua (không lưu) và sync_status không có capabilities → client phải giữ lại', async () => {
  await db.resetDb('eos_k13_old', { migrateAll: false, ...quiet });
  await db.migrate('eos_k13_old', { to: '20261217000100', ...quiet });
  const o = await L.connect(urlFor('eos_k13_old'));
  try {
    const { uid, device } = await L.syncReadyUser(o);
    const st = await L.asUser(o, uid, async (q) => (await q.query('select eos.sync_status($1) s', [device])).rows[0].s, { commit: false });
    assert.equal(st.capabilities, undefined, 'DB 0.2 không báo capabilities → client 1.3 coi knowledgeSchema < 1.3');
    const r = await L.pushEntities(o, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'vocabulary', 'address', { senseKey: 'n. địa chỉ' })]));
    assert.equal(r.counts.accepted, 1);
    assert.deepEqual(r.ignoredFields[0].fields.sort(), ['context', 'learningStatus', 'provenance', 'reviewState', 'senseKey'],
      'DB 0.2 BỎ QUA trường 1.3 → nếu client gửi, senseKey sẽ mất trên máy chủ (đây là lý do server_schema_outdated)');
    const idiom = await L.pushEntities(o, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'idiom', 'break the ice')]));
    assert.equal(idiom.rejected[0].reason, 'invalid_field:type', 'DB 0.2 không nhận loại mới');
  } finally { await o.end(); }
});

test('M4: client 1.2 × DB 0.3 — kéo phép chiếu 1.2 rồi gửi lại nguyên vẹn → unchanged; trường 1.3 không mất', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const id = F.uuid();
  const ctx = { text: 'I booked a table.', authoredBy: 'user', sourceKind: 'own_sentence' };
  const r = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(id, 'vocabulary', 'book', { senseKey: 'v. đặt chỗ', context: ctx })]));
  assert.equal(r.counts.accepted, 1);
  const pulled = await L.asUser(c, uid, async (q) => (await q.query(`select eos.pull_entities('knowledge', 0, 50) p`)).rows[0].p, { commit: false });
  const rec = pulled.items[0].record;
  assert.equal(rec.schemaVersion, '1.2.0');
  assert.ok(!('senseKey' in rec) && !('context' in rec));
  const back = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([rec], pulled.items[0].revision));
  assert.equal(back.counts.rejected, 0, JSON.stringify(back.rejected));
  const row = (await c.query('select sense_key, context, schema_version, revision from eos.knowledge_entries where knowledge_id = $1', [id])).rows[0];
  assert.deepEqual([row.sense_key, row.context, row.schema_version], ['v. đặt chỗ', ctx, '1.3.0']);
  const changed = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...rec, note: 'máy cũ', updatedAt: T0 + 9 }], row.revision));
  assert.equal(changed.counts.accepted, 1);
  const row2 = (await c.query('select sense_key, note from eos.knowledge_entries where knowledge_id = $1', [id])).rows[0];
  assert.deepEqual([row2.sense_key, row2.note], ['v. đặt chỗ', 'máy cũ']);
});

test('M5: hai kết nối đẩy CÙNG lượt ôn đồng thời → đúng một dòng; một accepted + một duplicate', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'concurrent')]));
  const c2 = await L.connect();
  try {
    const e = rev(F.uuid(), kid, 'good', Date.now() - 1000, 1, F.uuid());
    const [a, b] = await Promise.all([pushLog(c, uid, device, [e]), pushLog(c2, uid, device, [e])]);
    assert.equal(a.counts.accepted + b.counts.accepted, 1);
    assert.equal(a.counts.duplicate + b.counts.duplicate, 1);
    assert.equal((await c.query('select count(*)::int n from eos.knowledge_review_log where knowledge_id = $1', [kid])).rows[0].n, 1);
  } finally { await c2.end(); }
});

test('M6: giới hạn — 10 000 lượt / mục (review_log_full); 20 000 mục / người dùng (knowledge_limit_reached)', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'limit')]));
  // Chèn trực tiếp (vai trò quản trị của test) 9 999 lượt tổng hợp để không phải gửi 200 lô.
  await c.query(`insert into eos.knowledge_review_log (user_id, review_id, knowledge_id, kind, grade, reviewed_at, effective_at, install_id, client_seq, content_hash)
                 select $1, gen_random_uuid(), $2, 'graded', 'good', now() - interval '1 day', now() - interval '1 day', gen_random_uuid(), g, repeat('0', 64)
                 from generate_series(1, 9999) g`, [uid, kid]);
  const inst = F.uuid();
  const ok = await pushLog(c, uid, device, [rev(F.uuid(), kid, 'good', Date.now() - 500, 1, inst)]);
  assert.equal(ok.counts.accepted, 1, 'lượt thứ 10 000 được nhận');
  const full = await pushLog(c, uid, device, [rev(F.uuid(), kid, 'good', Date.now() - 400, 2, inst)]);
  assert.equal(full.rejected[0].reason, 'review_log_full');
  await c.query(`insert into eos.knowledge_entries (user_id, knowledge_id, type, title, mastery_level, client_created_at, client_updated_at)
                 select $1, gen_random_uuid(), 'tip', 'mẹo ' || g, 1, now(), now() from generate_series(1, 19999) g`, [uid]);
  const over = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'tip', 'mục 20001')]));
  assert.equal(over.rejected[0].reason, 'knowledge_limit_reached');
  const edit = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'limit', { note: 'sửa vẫn được', updatedAt: T0 + 5 })], 1));
  assert.equal(edit.counts.accepted, 1, 'sửa mục đã có không bị giới hạn chặn');
});

/** Mô phỏng tham chiếu ĐỘC LẬP (viết lại trong test theo đặc tả, không dùng mã extension). */
function refReplay(entries) {
  const s = [...entries].sort((a, b) => a.reviewedAt - b.reviewedAt || (a.installId < b.installId ? -1 : a.installId > b.installId ? 1 : 0)
    || a.clientSeq - b.clientSeq || (a.reviewId < b.reviewId ? -1 : 1));
  let iv = 0, ease = 250, lapses = 0, streak = 0, n = 0, set = null, due = null;
  for (const e of s) {
    if (e.kind === 'status_set') { set = e.status; continue; }
    // SRS v2 (ADR-0007): good/hard sớm hơn hạn quá 24 giờ chỉ được đếm (hard sớm đặt streak = 0), không đổi khoảng/hạn.
    if (e.grade !== 'again' && n > 0 && due !== null && e.reviewedAt < due - DAY) { if (e.grade === 'hard') streak = 0; }
    else {
      if (e.grade === 'again') { iv = 1; lapses++; ease = Math.max(130, ease - 20); streak = 0; }
      else if (e.grade === 'hard') { iv = Math.max(1, Math.floor((Math.max(iv, 1) * 120 + 50) / 100)); streak = 0; }
      else { iv = iv === 0 ? 1 : iv === 1 ? 3 : Math.floor((iv * ease + 50) / 100); streak++; }
      due = e.reviewedAt + iv * DAY;
    }
    n++;
    if (set !== 'archived') set = null;
  }
  const ls = set || (n === 0 ? 'new' : iv >= 30 && streak >= 2 ? 'mastered' : iv >= 7 ? 'reviewing' : 'learning');
  return { iv, ease, lapses, streak, n, ls };
}

test('M7: nhật ký 2 thiết bị, 60 lượt (giả ngẫu nhiên, có timestamp trùng, có status_set) — SQL qua ingest = mô phỏng tham chiếu', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'multi device')]));
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const devs = ['00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b'];
  const seqs = [0, 0];
  const base = Date.now() - 90 * DAY;
  const entries = [];
  for (let i = 0; i < 60; i++) {
    const d = rnd() < 0.5 ? 0 : 1;
    const at = base + Math.floor(i / 2) * DAY; // cặp lượt cùng thời điểm → thứ tự quyết định bằng installId
    const g = rnd();
    const e = rev(F.uuid(), kid, g < 0.2 ? 'again' : g < 0.35 ? 'hard' : 'good', at, ++seqs[d], devs[d]);
    if (i === 40) Object.assign(e, { kind: 'status_set', grade: null, status: 'archived' });
    if (i === 50) Object.assign(e, { kind: 'status_set', grade: null, status: null });
    entries.push(e);
  }
  // Gửi theo thứ tự ngẫu nhiên, nhiều lô, kèm gửi lặp.
  const shuffled = [...entries].sort(() => rnd() - 0.5);
  for (let i = 0; i < shuffled.length; i += 25) {
    const r = await pushLog(c, uid, device, shuffled.slice(i, i + 25));
    assert.equal(r.counts.rejected, 0, JSON.stringify(r.rejected));
  }
  const again = await pushLog(c, uid, device, shuffled.slice(0, 10));
  assert.equal(again.counts.duplicate, 10);
  const sql = await L.asUser(c, uid, async (q) => (await q.query('select eos.knowledge_srs_replay($1) r', [kid])).rows[0].r, { commit: false });
  const ref = refReplay(entries);
  assert.deepEqual([sql.srs.intervalDays, Math.round(sql.srs.ease * 100), sql.srs.lapses, sql.srs.streak, sql.srs.reviewCount, sql.learningStatus],
    [ref.iv, ref.ease, ref.lapses, ref.streak, ref.n, ref.ls]);
});
