'use strict';
/* Nhóm H — Migration & khôi phục: áp mới, áp lặp lại, nâng cấp giữ dữ liệu, lỗi giữa chừng (rollback), phát hiện migration
 * đã áp dụng bị sửa, sửa lỗi bằng migration tiến (roll-forward), sao lưu/khôi phục logic vào DB dùng-một-lần, xác minh. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const MIG = path.join(ROOT, 'supabase', 'migrations');
let db, bk;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
const tmpMigDir = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-mig-'));
  for (const f of fs.readdirSync(MIG)) fs.copyFileSync(path.join(MIG, f), path.join(d, f));
  return d;
};

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
});
test.after(async () => {
  for (const n of ['eos_mig_fresh', 'eos_mig_upgrade', 'eos_mig_fail', 'eos_bk_src', 'eos_bk_dst']) await bk.dropDisposable(n);
});

test('H1: áp mới trên database trống → đủ 9 migration, ghi lịch sử kèm checksum', async () => {
  await db.resetDb('eos_mig_fresh', quiet);
  const c = await L.connect(urlFor('eos_mig_fresh'));
  try {
    const v = (await c.query('select count(*)::int n from supabase_migrations.schema_migrations')).rows[0].n;
    const s = (await c.query('select count(*)::int n from supabase_migrations.eos_migration_checksums')).rows[0].n;
    assert.equal(v, db.listMigrations().length);
    assert.equal(s, v);
  } finally { await c.end(); }
});

test('H2: chạy migrate lặp lại → 0 migration mới, không lỗi, không thay đổi', async () => {
  assert.equal(await db.migrate('eos_mig_fresh', quiet), 0);
  assert.equal(await db.migrate('eos_mig_fresh', quiet), 0);
});

test('H3: nâng cấp từng phần (0100–0500 → có dữ liệu → các migration còn lại) giữ nguyên dữ liệu, áp RLS và cấp change_seq cho dòng cũ', async () => {
  await db.resetDb('eos_mig_upgrade', { migrateAll: false, ...quiet });
  assert.equal(await db.migrate('eos_mig_upgrade', { to: '20261216000500', ...quiet }), 5);
  const c = await L.connect(urlFor('eos_mig_upgrade'));
  try {
    const uid = await L.createUser(c);
    await c.query('insert into eos.profiles (user_id) values ($1)', [uid]);
    const dev = (await c.query(`insert into eos.devices (user_id, label, extension_version, schema_version) values ($1, 'cũ', '0.2.0', '1.2.0') returning device_id`, [uid])).rows[0].device_id;
    await c.query(`insert into eos.knowledge_entries (user_id, knowledge_id, type, title, mastery_level, client_created_at, client_updated_at, source_device_id)
                   values ($1, gen_random_uuid(), 'tip', 'mẹo cũ', 1, now(), now(), $2)`, [uid, dev]);
    assert.equal(await db.migrate('eos_mig_upgrade', quiet), db.listMigrations().length - 5);
    assert.equal((await c.query('select count(*)::int n from eos.knowledge_entries')).rows[0].n, 1, 'dữ liệu còn nguyên sau nâng cấp');
    const seq = (await c.query('select change_seq from eos.knowledge_entries')).rows[0].change_seq;
    assert.ok(Number(seq) >= 1, 'migration 0010 cấp change_seq cho dòng có từ trước');
    const other = await L.createUser(c);
    const seen = await L.asUser(c, other, async (q) => (await q.query('select count(*)::int n from eos.knowledge_entries')).rows[0].n, { commit: false });
    assert.equal(seen, 0, 'RLS áp cho dòng có từ trước migration 0600');
    const own = await L.asUser(c, uid, async (q) => (await q.query('select count(*)::int n from eos.knowledge_entries')).rows[0].n, { commit: false });
    assert.equal(own, 1);
  } finally { await c.end(); }
});

test('H4: migration lỗi giữa chừng → rollback toàn bộ migration đó, không ghi lịch sử, dữ liệu cũ nguyên vẹn; sửa bằng migration tiến', async () => {
  await db.resetDb('eos_mig_fail', quiet);
  const c = await L.connect(urlFor('eos_mig_fail'));
  try {
    const { uid, device } = await L.syncReadyUser(c);
    await L.pushEvents(c, uid, device, [F.event(F.uuid(), 1), F.event(F.uuid(), 1)]);
    const dir = tmpMigDir();
    fs.writeFileSync(path.join(dir, '20261216009900_broken_example.sql'),
      'create table eos.should_not_exist (id int);\nalter table eos.learning_events add column temp_col int;\nselect 1 / 0;\n');
    await assert.rejects(db.migrate('eos_mig_fail', { dir, ...quiet }), /20261216009900_broken_example\.sql thất bại và đã rollback/);
    assert.equal((await c.query(`select to_regclass('eos.should_not_exist') is null as gone`)).rows[0].gone, true);
    assert.equal((await c.query(`select count(*)::int n from information_schema.columns where table_schema='eos' and column_name='temp_col'`)).rows[0].n, 0);
    assert.equal((await c.query(`select count(*)::int n from supabase_migrations.schema_migrations where version = '20261216009900'`)).rows[0].n, 0);
    assert.equal((await c.query('select count(*)::int n from eos.learning_events')).rows[0].n, 2, 'dữ liệu không bị ảnh hưởng');
    // Roll-forward: thay migration hỏng (chưa từng áp dụng) bằng bản sửa và áp lại — không reset database.
    fs.writeFileSync(path.join(dir, '20261216009900_broken_example.sql'), "comment on table eos.learning_events is 'sửa bằng migration tiến (ví dụ test)';\n");
    assert.equal(await db.migrate('eos_mig_fail', { dir, ...quiet }), 1);
    assert.equal((await c.query('select count(*)::int n from eos.learning_events')).rows[0].n, 2);
  } finally { await c.end(); }
});

test('H5: migration ĐÃ áp dụng bị sửa nội dung → runner từ chối (không bao giờ sửa migration đã áp dụng)', async () => {
  const dir = tmpMigDir();
  const f = path.join(dir, '20261216000900_analytics_views.sql');
  fs.appendFileSync(f, '\n-- sửa đổi trái phép\n');
  await assert.rejects(db.migrate('eos_mig_fresh', { dir, ...quiet }), /đã áp dụng nhưng nội dung file đã bị sửa/);
});

test('H6: sao lưu logic → khôi phục vào database MỚI → số dòng, checksum, RLS, policy, quyền hàm khớp; DB khôi phục hoạt động', async () => {
  await db.resetDb('eos_bk_src', quiet);
  const c = await L.connect(urlFor('eos_bk_src'));
  let users;
  try {
    users = [];
    for (let i = 0; i < 2; i++) {
      const u = await L.syncReadyUser(c);
      const b = F.remapIds(F.v12());
      await L.pushEvents(c, u.uid, u.device, b.data.events);
      for (const [t, k] of [['session', 'sessions'], ['result', 'results'], ['note', 'notes'], ['review_item', 'reviewItems'], ['knowledge', 'knowledge']]) {
        await L.pushEntities(c, u.uid, u.device, t, L.wrap(b.data[k]));
      }
      users.push({ ...u, events: b.data.events });
    }
  } finally { await c.end(); }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eos-bk-')), 'eos_bk_src.dump');
  const { bytes } = bk.backup('eos_bk_src', file);
  assert.ok(bytes > 1000);
  await bk.restore(file, 'eos_bk_dst');
  const a = await bk.fingerprint('eos_bk_src');
  const b = await bk.fingerprint('eos_bk_dst');
  assert.deepEqual(b, a);
  assert.ok(a.learning_events.n === 38 && a._rls_off === 0 && a._anon_exec === 0);
  // DB khôi phục vẫn idempotent: gửi lại event cũ → duplicate.
  const d = await L.connect(urlFor('eos_bk_dst'));
  try {
    const r = await L.pushEvents(d, users[0].uid, users[0].device, users[0].events);
    assert.equal(r.counts.duplicate, users[0].events.length);
    // Xuất dữ liệu theo người dùng chỉ chứa dữ liệu người đó.
    const exp = await L.asUser(d, users[0].uid, async (q) => (await q.query('select eos.export_my_data() e')).rows[0].e);
    assert.equal(exp.events.length, users[0].events.length);
    assert.ok(exp.events.every((e) => e.user_id === users[0].uid));
  } finally { await d.end(); }
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});

test('H7: rào chắn khôi phục — từ chối khôi phục đè lên database đã tồn tại hoặc tên không phải eos_*', async () => {
  await assert.rejects(bk.restore('/dev/null', 'eos_bk_src'), /đã tồn tại/);
  await assert.rejects(bk.restore('/dev/null', 'postgres'), /chỉ database mới dạng eos_/);
  await assert.rejects(db.resetDb('postgres', quiet), /chỉ database test dạng eos_/);
});
