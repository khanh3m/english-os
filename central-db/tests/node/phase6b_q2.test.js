'use strict';
/* Nhóm Q2 — Phase 6B Integration, quyết định PO Q2 "gộp 0013 vào G1" (G1 = 0011 + 0012 + 0013); PO duyệt ADR-0007 phương án A
 * (2026-12-21) mở rộng G1 = 0011 + 0012 + 0013 + 0014 (SRS v2, chỉ phát triển local — KHÔNG phải phê duyệt chạy G1 remote). Chỉ database CỤC BỘ dùng-một-lần,
 * dữ liệu TỔNG HỢP, không gọi mạng, không chạm Supabase remote.
 *  Q2-1 checksum migration đã ghim (0011, 0012, 0013) = file trong repo = sổ checksum sau khi áp; 10 migration đã phát hành không đổi
 *  Q2-2 nâng cấp CÓ DỮ LIỆU 10 → 11 → 12 → 13 → 14 → 15 → 16 → 17 từng bước: ở mỗi bước verify của remote.mjs (VERIFY_SQL + verifyChecks) đạt,
 *       ảnh chụp toàn vẹn G1 = trước nâng cấp, parity khoá = 0, chạy lại migrate = 0
 *  Q2-3 dừng ở 11 và ở 12: API mà backend 0.1 và 0.2 dùng ở trạng thái đó vẫn chạy (ingest/pull 3 tham số, pull 4 tham số,
 *       nhật ký ôn); hàm của 0013 CHƯA tồn tại (backend 0.2 chặn route bằng db_version — backend/tests/wp4 W5); áp tiếp tới 13 được
 *  Q2-4 quyền ba hàm mới của 0013: SECURITY DEFINER, search_path rỗng, chỉ authenticated EXECUTE (anon/public không), và cách ly
 *       tài khoản (A không đọc/xoá được dữ liệu của B qua cả ba hàm) */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const MIG = path.join(ROOT, 'supabase', 'migrations');
const NAME = 'eos_q2_stepwise';
const T0 = 1797386581000;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(MIG, f))).digest('hex');

// Ghim theo kế hoạch G1 (docs/phase6/WP1_G1_MIGRATION_PLAN.md §0). Đổi một byte của các file này là lỗi chặn G1.
const PINNED = {
  '20261218000100_knowledge_bank_v2.sql': 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff',
  '20261219000100_wp1_2_stabilization.sql': '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f',
  '20261221000100_knowledge_sync_v2.sql': 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc',
  '20261221000200_srs_v2_early_review.sql': '35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9',
  // 0015 (bản Codex, PO chọn 2026-12-21) — ghim từ Phase 6C Final Stabilization; sửa bằng 0016, không sửa 0015.
  '20261222000100_g1_stabilization.sql': '40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2',
  // 0016 — ghim từ Phase 6C Final Remediation (đã nghiệm thu cục bộ); sửa bằng 0017, không sửa 0016.
  '20261222000200_final_stabilization.sql': '051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc',
};
const G1_NEXT = '20261222000300_final_remediation.sql';
const STEPS = [
  { to: '20261218000100', n: 11, v: '0.3.0' },
  { to: '20261219000100', n: 12, v: '0.3.1' },
  { to: '20261221000100', n: 13, v: '0.3.2' },
  { to: '20261221000200', n: 14, v: '0.3.3' },
  { to: '20261222000100', n: 15, v: '0.3.4' },
  { to: '20261222000200', n: 16, v: '0.3.5' },
  { to: '20261222000300', n: 17, v: '0.3.6' },
];
const NEW_FNS = ['pull_review_log(bigint,integer)', 'list_my_knowledge(bigint,integer)',
  'delete_my_knowledge_by_filter(text[],timestamp with time zone,timestamp with time zone,text)'];

let db, bk, remote, c, SNAP, PARITY;
const users = [];

function k12(i, k) {
  return { knowledgeId: F.uuid(), type: ['vocabulary', 'grammar', 'tip'][i % 3], title: `mục ${k}.${i}`, fields: { term: `t${k}${i}` },
    note: '', tags: i % 4 ? [] : ['TOEIC'], errorCategory: null, mastery: { level: i % 6, label: null, reviewCount: 0, lastReviewedAt: null },
    origin: 'user', testData: i === 2, createdAt: T0 + i, updatedAt: T0 + i, schemaVersion: i % 5 ? '1.2.0' : '1.1.0' };
}
const snapshot = async () => (await c.query(SNAP)).rows[0].g1_snapshot;
const verify = async () => remote.verifyChecks((await c.query(remote.VERIFY_SQL)).rows[0], { stage: 'pre-5b' });
/** Bản sao thư mục migration trong thư mục tạm; file `version` có thêm một lỗi ở cuối (lỗi giữa giao dịch). File gốc không đổi. */
const faultDirs = [];
function faultDir(version) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-fault-')); faultDirs.push(d);
  for (const f of fs.readdirSync(MIG)) {
    const sql = fs.readFileSync(path.join(MIG, f), 'utf8');
    fs.writeFileSync(path.join(d, f), f.startsWith(version) ? sql + "\ndo $$ begin raise exception 'loi_gia_lap'; end $$;\n" : sql);
  }
  return d;
}
const fnExists = async (sig) => (await c.query('select to_regprocedure($1) is not null as ok', ['eos.' + sig])).rows[0].ok;

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  remote = await import(path.join(ROOT, 'scripts', 'remote.mjs'));
  SNAP = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
  PARITY = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-parity-check.sql'), 'utf8');
  await db.resetDb(NAME, { migrateAll: false, ...quiet });
  assert.equal(await db.migrate(NAME, { to: '20261217000100', ...quiet }), 10, 'trạng thái dev trước G1: 10 migration');
  c = await L.connect(urlFor(NAME));
  for (let k = 0; k < 2; k++) {
    const { uid, device } = await L.syncReadyUser(c);
    const recs = Array.from({ length: 20 }, (_, i) => k12(i, k));
    assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap(recs))).counts.rejected, 0);
    const sid = F.uuid();
    assert.equal((await L.pushEvents(c, uid, device, Array.from({ length: 4 }, (_, i) => F.event(sid, i + 1)))).acked.length, 4);
    await L.asUser(c, uid, (q) => q.query(`select eos.delete_my_records('knowledge', array[$1])`, [recs[19].knowledgeId]));
    users.push({ uid, device, recs });
  }
});
test.after(async () => {
  for (const d of faultDirs) fs.rmSync(d, { recursive: true, force: true });
  if (c) await c.end();
  await bk.dropDisposable(NAME);
});

test('Q2-1: checksum đã ghim của 0011 … 0016 = file trong repo (không sửa); repo có đúng 17 migration, 7 migration sau migration thứ 10', () => {
  for (const [f, h] of Object.entries(PINNED)) assert.equal(sha(f), h, `${f} không được sửa (checksum ghim trong kế hoạch G1)`);
  const files = db.listMigrations();
  assert.equal(files.length, 17);
  assert.deepEqual(files.filter((m) => m.version > '20261217000100').map((m) => m.file), [...Object.keys(PINNED), G1_NEXT]);
  const plan = fs.readFileSync(path.join(ROOT, '..', 'docs', 'phase6', 'WP1_G1_MIGRATION_PLAN.md'), 'utf8');
  for (const f of [...Object.keys(PINNED), G1_NEXT]) assert.ok(plan.includes(sha(f)), `kế hoạch G1 ghi SHA-256 của ${f}`);
});

test('Q2-2/Q2-3: nâng cấp có dữ liệu 10 → 11 → 12 → 13 → 14 → 15 → 16 → 17; ở MỖI bước: verify đạt, dữ liệu không đổi, parity 0, API backend 0.1/0.2 chạy, hàm 0013 chỉ có từ 13', async () => {
  const before = await snapshot();
  assert.equal(before.tables.knowledge_entries, 38, 'có dữ liệu thật để so: 2 × 19 mục kiến thức còn lại');
  assert.equal(before.tables.learning_events, 8);
  assert.deepEqual((await verify()).filter((x) => !x.ok), [], 'verify ở trạng thái 10 (pre-5b cục bộ: eos_api NOLOGIN)');
  for (const s of STEPS) {
    // Lỗi giả lập ở CUỐI file migration này → rollback nguyên tử: DB ở đúng trạng thái trước đó (không lịch sử, không đổi dữ liệu), rồi áp tiếp.
    const vBefore = (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value;
    await assert.rejects(db.migrate(NAME, { dir: faultDir(s.to), to: s.to, ...quiet }), /thất bại và đã rollback: loi_gia_lap/, `lỗi giả lập tại ${s.n}`);
    assert.equal((await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, vBefore, `rollback về ${vBefore}`);
    assert.equal((await c.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n, s.n - 1);
    assert.deepEqual((await verify()).filter((x) => !x.ok), [], `verify đạt sau rollback ở ${s.n - 1}`);
    assert.deepEqual(await snapshot(), before, `dữ liệu nguyên vẹn sau lỗi giả lập tại ${s.n}`);
    assert.equal(await db.migrate(NAME, { to: s.to, ...quiet }), 1, `áp đúng 1 migration tới ${s.to}`);
    const fails = (await verify()).filter((x) => !x.ok);
    assert.deepEqual(fails, [], `verify ở trạng thái ${s.n}/${s.v}`);
    assert.equal((await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, s.v);
    assert.deepEqual(remote.EXPECTED_BY_MIGRATIONS[s.n], { dbVersion: s.v, tables: 21 });
    assert.deepEqual(await snapshot(), before, `dữ liệu 1.2 giữ nguyên sau ${s.n}`);
    assert.equal(Number((await c.query(PARITY)).rows[0].mismatches), 0, `parity khoá = 0 sau ${s.n}`);
    for (const fn of NEW_FNS) assert.equal(await fnExists(fn), s.n >= 13, `${fn} ${s.n >= 13 ? 'có' : 'CHƯA có'} ở ${s.n}`);
    const algo = (await c.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0];
    assert.equal(algo && algo.value, s.n >= 14 ? '2' : undefined, `srs_algorithm_version ở ${s.n}`);
    // API backend 0.1 (pull 3 tham số, ingest) và 0.2 (pull 4 tham số, nhật ký ôn) ở trạng thái này.
    const u = users[0];
    const kid = u.recs[0].knowledgeId;
    const p3 = await L.asUser(c, u.uid, async (q) => (await q.query(`select eos.pull_entities('knowledge', 0, 100) as r`)).rows[0].r);
    assert.equal(p3.items.length, 19, 'pull 3 tham số (backend 0.1): 19 mục còn lại');
    const p4 = await L.asUser(c, u.uid, async (q) => (await q.query(`select eos.pull_entities('knowledge', 0, 100, '1.3.0') as r`)).rows[0].r);
    assert.equal(p4.items.length, 19, 'pull 4 tham số (backend 0.2)');
    const edit = { ...u.recs[1], note: `sửa ở ${s.n}`, updatedAt: T0 + 1000 * s.n };
    const base = p3.items.find((i) => i.key === u.recs[1].knowledgeId || (i.record && i.record.knowledgeId === u.recs[1].knowledgeId));
    const ing = await L.pushEntities(c, u.uid, u.device, 'knowledge', [{ record: edit, baseRevision: base.revision }]);
    assert.equal(ing.counts.rejected, 0, `ingest (backend 0.1/0.2) ở ${s.n}: ${JSON.stringify(ing)}`);
    const rv = await L.asUser(c, u.uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) as r',
      [u.device, F.uuid(), JSON.stringify([{ reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
        reviewedAt: T0 + s.n, installId: F.uuid(), clientSeq: s.n, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0',
        createdAt: T0 + s.n, testData: false }])])).rows[0].r);
    assert.equal(rv.counts.accepted, 1, `đẩy nhật ký ôn ở ${s.n}: ${JSON.stringify(rv)}`);
    // Ảnh chụp mới (gồm bản sửa + lượt ôn vừa ghi) làm mốc cho bước sau.
    Object.assign(before, await snapshot());
  }
  assert.equal(await db.migrate(NAME, quiet), 0, 'chạy lại: 0 migration mới');
  const sums = (await c.query(`select version, sha256 from supabase_migrations.eos_migration_checksums where version > '20261217000100' order by version`)).rows;
  assert.deepEqual(sums.map((r) => r.sha256), [...Object.values(PINNED), sha(G1_NEXT)], 'sổ checksum ghi đúng SHA đã ghim (0011 … 0016) + 0017');
});

test('Q2-4: ba hàm của 0013 — SECURITY DEFINER, search_path rỗng, chỉ authenticated EXECUTE; anon/public bị từ chối', async () => {
  for (const fn of NEW_FNS) {
    const r = (await c.query(`select p.prosecdef as definer, p.proconfig as cfg,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
        has_function_privilege('public', p.oid, 'EXECUTE') as pub
      from pg_proc p where p.oid = to_regprocedure($1)`, ['eos.' + fn])).rows[0];
    assert.deepEqual(r, { definer: true, cfg: ['search_path=""'], anon: false, auth: true, pub: false }, fn);
  }
  await assert.rejects(L.asRole(c, 'anon', (q) => q.query('select eos.pull_review_log(0, 10)')), { code: '42501' });
  await assert.rejects(L.asRole(c, 'anon', (q) => q.query('select eos.list_my_knowledge(0, 10)')), { code: '42501' });
  await assert.rejects(L.asRole(c, 'anon', (q) => q.query(`select eos.delete_my_knowledge_by_filter(array['vocabulary'], null, null, 'DELETE_KNOWLEDGE_SELECTION')`)), { code: '42501' });
});

test('Q2-4b: cách ly tài khoản qua ba hàm 0013 — A chỉ thấy/xoá dữ liệu của A; dữ liệu B nguyên vẹn', async () => {
  const [A, B] = users;
  const bBefore = await L.asUser(c, B.uid, async (q) => (await q.query(`select eos.list_my_knowledge(0, 500) as r`)).rows[0].r);
  const aList = await L.asUser(c, A.uid, async (q) => (await q.query(`select eos.list_my_knowledge(0, 500) as r`)).rows[0].r);
  const bIds = new Set(B.recs.map((r) => r.knowledgeId));
  assert.ok(aList.items.length > 0);
  assert.equal(aList.items.some((i) => bIds.has((i.record || i).knowledgeId)), false, 'A không thấy mục của B');
  const aLog = await L.asUser(c, A.uid, async (q) => (await q.query(`select eos.pull_review_log(0, 500) as r`)).rows[0].r);
  assert.equal(aLog.items.length, 7, 'A có 7 lượt ôn (một ở mỗi bước 11 … 17)');
  assert.equal(aLog.items.every((i) => (i.record || i).knowledgeId === A.recs[0].knowledgeId), true, 'A chỉ thấy lượt ôn của A');
  const del = await L.asUser(c, A.uid, async (q) => (await q.query(
    `select eos.delete_my_knowledge_by_filter(array['vocabulary','grammar','tip'], null, null, 'DELETE_KNOWLEDGE_SELECTION') as r`)).rows[0].r);
  assert.ok(del.deleted > 0, JSON.stringify(del));
  const aAfter = await L.asUser(c, A.uid, async (q) => (await q.query(`select eos.list_my_knowledge(0, 500) as r`)).rows[0].r);
  assert.equal(aAfter.items.length, 0, 'A đã xoá hết mục của mình');
  const bAfter = await L.asUser(c, B.uid, async (q) => (await q.query(`select eos.list_my_knowledge(0, 500) as r`)).rows[0].r);
  assert.deepEqual(bAfter, bBefore, 'dữ liệu của B không đổi');
});
