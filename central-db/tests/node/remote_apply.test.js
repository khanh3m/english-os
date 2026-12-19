'use strict';
/* Nhóm R — Diễn tập áp migration TỪ XA (Phase 5B): chạy đúng chuỗi SQL mà scripts/remote.mjs gửi lên Management API
 * (mỗi request = nhiều câu lệnh trong một Query message, không BEGIN/COMMIT tường minh) trên database dùng-một-lần cục bộ.
 * Không gọi mạng. Kiểm: tính nguyên tử của một request, đủ migration + lịch sử + checksum, khoá chặn áp lại,
 * lỗi giữa chừng không để lại gì, kết quả giống runner cục bộ (21 bảng, RLS, db_version). */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const L = require('../lib/db.js');

const ROOT = path.resolve(__dirname, '../..');
const NAME = 'eos_remote_rehearsal';
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
let db, bk, remote, c;

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  remote = await import(path.join(ROOT, 'scripts', 'remote.mjs'));
  await db.resetDb(NAME, { migrateAll: false, ...quiet }); // database trống + shim auth cục bộ (trên Supabase thật không dùng shim)
  c = await L.connect(urlFor(NAME));
  await c.query(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
    create table if not exists supabase_migrations.eos_migration_checksums (version text primary key, sha256 text not null, applied_at timestamptz not null default now());`);
});
test.after(async () => {
  if (c) await c.end();
  await bk.dropDisposable(NAME);
});

test('R1: một request nhiều câu lệnh là một giao dịch — lỗi ở câu sau rollback cả câu trước', async () => {
  await assert.rejects(c.query('create table supabase_migrations.eos_probe_r1 (x int);\nselect 1/0;'), /division by zero/);
  assert.equal((await c.query("select to_regclass('supabase_migrations.eos_probe_r1') is null as gone")).rows[0].gone, true);
});

test('R2: áp đủ migration bằng request từ xa → lịch sử + checksum + statements khớp file', async () => {
  const files = remote.listMigrations();
  assert.equal(files.length, db.listMigrations().length);
  for (const m of files) await c.query(remote.buildMigrationRequest(m));
  const rows = (await c.query('select h.version, h.name, h.statements[1] as sql, s.sha256 from supabase_migrations.schema_migrations h join supabase_migrations.eos_migration_checksums s using (version) order by 1')).rows;
  assert.equal(rows.length, files.length);
  rows.forEach((r, i) => {
    assert.equal(r.version, files[i].version);
    assert.equal(r.name, files[i].name);
    assert.equal(r.sha256, files[i].sha);
    assert.equal(r.sql, files[i].sql);
  });
});

test('R3: kết quả giống thiết kế — db_version 0.3.1, 21 bảng, 0 bảng thiếu RLS, anon không có USAGE, eos_api NOINHERIT', async () => {
  const r = (await c.query(`select (select value from eos.db_meta where key = 'db_version') as v,
      (select count(*)::int from pg_tables where schemaname = 'eos') as t,
      (select count(*)::int from pg_tables where schemaname = 'eos' and not rowsecurity) as nr,
      has_schema_privilege('anon', 'eos', 'usage') as anon,
      (select rolinherit from pg_roles where rolname = 'eos_api') as inh`)).rows[0];
  assert.deepEqual(r, { v: '0.3.1', t: 21, nr: 0, anon: false, inh: false });
});

test('R4: gửi lại một migration đã áp → bị khoá chặn EOS_ALREADY_APPLIED, không đổi gì', async () => {
  const [first] = remote.listMigrations();
  await assert.rejects(c.query(remote.buildMigrationRequest(first)), /EOS_ALREADY_APPLIED 20261216000100/);
  assert.equal((await c.query('select count(*)::int n from supabase_migrations.eos_migration_checksums')).rows[0].n, remote.listMigrations().length);
});

test('R5: migration lỗi giữa chừng → không còn bảng nào của nó, không có dòng lịch sử', async () => {
  const bad = { version: '20991231000000', name: 'bad', sha: 'x', sql: 'create table eos.zz_bad (x int);\nselect 1/0;' };
  await assert.rejects(c.query(remote.buildMigrationRequest(bad)), /division by zero/);
  const r = (await c.query(`select to_regclass('eos.zz_bad') is null as gone,
      (select count(*)::int from supabase_migrations.schema_migrations where version = '20991231000000') as h`)).rows[0];
  assert.deepEqual(r, { gone: true, h: 0 });
});

test('R6: thẻ dollar-quote của statements không trùng nội dung SQL (kể cả khi SQL chứa $eosmig_)', () => {
  const m = { version: '20991231000001', name: 'q', sha: 'y', sql: "select '$eosmig_abc$';" };
  const req = remote.buildMigrationRequest(m);
  const tag = /array\[(\$eosmig_[0-9a-f]{12}\$)/.exec(req)[1];
  assert.equal(m.sql.includes(tag), false);
});
