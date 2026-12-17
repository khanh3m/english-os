#!/usr/bin/env node
/*
 * ENGLISH OS Central Database — công cụ phát triển CỤC BỘ (không dùng cho production).
 *
 *   node scripts/db.mjs reset         [--db eos_test]   xoá + tạo lại database TEST dùng-một-lần, áp shim + mọi migration
 *   node scripts/db.mjs migrate       [--db eos_test] [--dir <thư mục migration>] [--to <version>]
 *   node scripts/db.mjs status        [--db eos_test]
 *   node scripts/db.mjs test-sql      [--db eos_test]   chạy các file pgTAP trong supabase/tests
 *   node scripts/db.mjs test-all                          reset + pgTAP + test Node
 *   node scripts/db.mjs export-schema [--db eos_test]   xuất schema (SQL qua pg_dump trong container + JSON từ catalog)
 *
 * An toàn:
 *   • Chỉ kết nối tới máy chủ cục bộ (127.0.0.1 / localhost) trừ khi đặt EOS_ALLOW_NON_LOCAL=1.
 *   • "reset" chỉ chấp nhận tên database dạng eos_<chữ thường/số/_>, không bao giờ "postgres".
 *   • Mỗi migration chạy trong MỘT giao dịch; lỗi → rollback toàn bộ migration đó, không ghi nhận.
 *   • Migration đã áp dụng mà nội dung file bị sửa → từ chối (không bao giờ sửa migration đã áp dụng).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');
const SQL_TESTS = path.join(ROOT, 'supabase', 'tests');
const SHIM = path.join(ROOT, 'scripts', 'supabase-compat-shim.sql');
const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const CONTAINER = process.env.EOS_DOCKER_CONTAINER || 'eosdb';

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
}
const DB = arg('db', process.env.EOS_TEST_DB || 'eos_test');

function guardLocal(u) {
  const h = new URL(u).hostname;
  if (!['127.0.0.1', 'localhost', '::1'].includes(h) && process.env.EOS_ALLOW_NON_LOCAL !== '1') {
    throw new Error(`Từ chối: ${h} không phải máy chủ cục bộ.`);
  }
}
function dbUrl(name) {
  const u = new URL(ADMIN_URL);
  u.pathname = '/' + name;
  return u.toString();
}
async function connect(name) {
  const u = dbUrl(name);
  guardLocal(u);
  const c = new Client({ connectionString: u });
  await c.connect();
  return c;
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function listMigrations(dir = MIGRATIONS) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((f) => {
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      return { file: f, version: f.slice(0, 14), name: f.slice(15, -4), sql, sha: sha256(sql) };
    });
}

async function ensureHistory(c) {
  // Tương thích bảng lịch sử của Supabase CLI (version, statements, name) + bảng checksum riêng.
  await c.query(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
    create table if not exists supabase_migrations.eos_migration_checksums (
      version text primary key, sha256 text not null, applied_at timestamptz not null default now());`);
}

export async function migrate(name = DB, { dir = MIGRATIONS, to = null, log = console.log } = {}) {
  const c = await connect(name);
  try {
    await ensureHistory(c);
    const applied = new Map((await c.query('select version, sha256 from supabase_migrations.eos_migration_checksums')).rows.map((r) => [r.version, r.sha256]));
    const files = listMigrations(dir);
    for (const m of files) {
      if (applied.has(m.version) && applied.get(m.version) !== m.sha) {
        throw new Error(`Migration ${m.file} đã áp dụng nhưng nội dung file đã bị sửa (checksum khác). Không sửa migration đã áp dụng — tạo migration mới.`);
      }
    }
    let n = 0;
    for (const m of files) {
      if (applied.has(m.version)) continue;
      if (to && m.version > to) break;
      await c.query('begin');
      try {
        await c.query(m.sql);
        await c.query('insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)', [m.version, [m.sql], m.name]);
        await c.query('insert into supabase_migrations.eos_migration_checksums (version, sha256) values ($1, $2)', [m.version, m.sha]);
        await c.query('commit');
        n++;
        log(`  ✔ ${m.file}`);
      } catch (e) {
        await c.query('rollback');
        throw new Error(`Migration ${m.file} thất bại và đã rollback: ${e.message}`);
      }
    }
    log(`Đã áp dụng ${n} migration mới (tổng ${files.length}).`);
    return n;
  } finally {
    await c.end();
  }
}

export async function resetDb(name = DB, { migrateAll = true, dir = MIGRATIONS, log = console.log } = {}) {
  if (!/^eos_[a-z0-9_]{1,40}$/.test(name)) throw new Error(`Từ chối reset "${name}": chỉ database test dạng eos_*.`);
  const admin = new Client({ connectionString: ADMIN_URL });
  guardLocal(ADMIN_URL);
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
  } finally {
    await admin.end();
  }
  const c = await connect(name);
  try {
    await c.query(fs.readFileSync(SHIM, 'utf8'));
  } finally {
    await c.end();
  }
  log(`Database test ${name} đã được tạo lại (dữ liệu tổng hợp, dùng-một-lần).`);
  if (migrateAll) await migrate(name, { dir, log });
}

async function status(name = DB) {
  const c = await connect(name);
  try {
    await ensureHistory(c);
    const applied = new Map((await c.query('select version, sha256, applied_at from supabase_migrations.eos_migration_checksums')).rows.map((r) => [r.version, r]));
    for (const m of listMigrations()) {
      const a = applied.get(m.version);
      console.log(`${a ? (a.sha256 === m.sha ? 'applied ' : 'MODIFIED') : 'pending '}  ${m.file}${a ? '  ' + a.applied_at.toISOString() : ''}`);
    }
  } finally {
    await c.end();
  }
}

function psql(name, file) {
  const u = dbUrl(name);
  guardLocal(u);
  return spawnSync(process.env.PSQL || 'psql', ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-f', file, u], { encoding: 'utf8' });
}

export async function testSql(name = DB) {
  const c = await connect(name);
  try {
    await c.query('create schema if not exists extensions; create extension if not exists pgtap with schema extensions;');
  } finally {
    await c.end();
  }
  const files = fs.readdirSync(SQL_TESTS).filter((f) => f.endsWith('.test.sql')).sort();
  const totals = { files: files.length, planned: 0, ok: 0, notOk: 0, skipped: 0, failedFiles: [] };
  for (const f of files) {
    const r = psql(name, path.join(SQL_TESTS, f));
    const out = (r.stdout || '') + (r.stderr || '');
    const plan = /^\s*1\.\.(\d+)/m.exec(out);
    const oks = out.split('\n').filter((l) => /^\s*ok \d+/.test(l));
    const notOks = out.split('\n').filter((l) => /^\s*not ok \d+/.test(l));
    const skips = oks.filter((l) => /# skip/i.test(l));
    const planned = plan ? Number(plan[1]) : 0;
    totals.planned += planned;
    totals.ok += oks.length - skips.length;
    totals.skipped += skips.length;
    totals.notOk += notOks.length;
    const fine = r.status === 0 && notOks.length === 0 && planned === oks.length && planned > 0;
    if (!fine) totals.failedFiles.push(f);
    console.log(`${fine ? '✔' : '✘'} ${f}: ${oks.length - skips.length}/${planned} ok${skips.length ? `, ${skips.length} skip` : ''}${notOks.length ? `, ${notOks.length} NOT OK` : ''}`);
    if (!fine) console.log(out.split('\n').filter((l) => /not ok|#\s+(Failed|got|expected|\s)|ERROR|psql:/.test(l)).slice(0, 40).join('\n'));
  }
  console.log(`pgTAP: ${totals.ok} pass, ${totals.notOk} fail, ${totals.skipped} skip / ${totals.planned} planned trong ${totals.files} file.`);
  return totals;
}

async function exportSchema(name = DB) {
  const outDir = path.join(ROOT, 'schema');
  fs.mkdirSync(outDir, { recursive: true });
  const dump = spawnSync('docker', ['exec', CONTAINER, 'pg_dump', '-U', 'postgres', '-d', name, '--schema-only', '--schema=eos', '--no-owner', '--no-privileges'], { encoding: 'utf8' });
  if (dump.status !== 0) throw new Error('pg_dump thất bại: ' + dump.stderr);
  const cleaned = dump.stdout.replace(/^\\(un)?restrict .*$/gm, '').replace(/\n{3,}/g, '\n\n');
  fs.writeFileSync(path.join(outDir, 'eos_schema.sql'), cleaned);
  const c = await connect(name);
  try {
    const q = async (sql) => (await c.query(sql)).rows;
    const tables = await q(`select c.relname as table, obj_description(c.oid) as comment, c.relrowsecurity as rls
                            from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='eos' and c.relkind='r' order by 1`);
    const columns = await q(`select table_name as table, column_name as column, data_type, udt_name, is_nullable='YES' as nullable,
                               column_default, is_generated='ALWAYS' as generated, ordinal_position
                             from information_schema.columns where table_schema='eos' and table_name in
                               (select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='eos' and relkind='r')
                             order by table_name, ordinal_position`);
    const constraints = await q(`select conrelid::regclass::text as table, conname as name, contype as type, pg_get_constraintdef(oid) as definition
                                 from pg_constraint where connamespace='eos'::regnamespace and conrelid <> 0 order by 1,2`);
    const indexes = await q(`select tablename as table, indexname as name, indexdef as definition from pg_indexes where schemaname='eos' order by 1,2`);
    const policies = await q(`select tablename as table, policyname as name, cmd, roles::text[] as roles, qual, with_check from pg_policies where schemaname='eos' order by 1,2`);
    const views = await q(`select c.relname as view, array_to_string(c.reloptions, ',') as options from pg_class c join pg_namespace n on n.oid=c.relnamespace
                           where n.nspname='eos' and c.relkind='v' order by 1`);
    const functions = await q(`select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer,
                                 p.provolatile as volatility, array_to_string(p.proconfig, ',') as config,
                                 has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
                                 has_function_privilege('anon', p.oid, 'execute') as anon_execute,
                                 has_function_privilege('service_role', p.oid, 'execute') as service_role_execute
                               from pg_proc p where p.pronamespace='eos'::regnamespace order by 1,2`);
    const tableGrants = await q(`select table_name as table, grantee, string_agg(privilege_type, ',' order by privilege_type) as privileges
                                 from information_schema.role_table_grants where table_schema='eos' and grantee in ('anon','authenticated','service_role')
                                 group by 1,2 order by 1,2`);
    const meta = await q(`select key, value from eos.db_meta order by key`);
    const migrations = await q(`select version, name from supabase_migrations.schema_migrations order by version`);
    const doc = { format: 'english-os-central-db-schema', dbVersion: (meta.find((m) => m.key === 'db_version') || {}).value, schema: 'eos',
      generatedFrom: 'PostgreSQL catalog of a disposable local database after applying all migrations', meta, migrations, tables, columns,
      constraints, indexes, policies, views, functions, tableGrants };
    fs.writeFileSync(path.join(outDir, 'eos_schema.json'), JSON.stringify(doc, null, 1) + '\n');
    console.log(`Đã xuất schema/eos_schema.sql và schema/eos_schema.json (${tables.length} bảng, ${views.length} view, ${functions.length} hàm).`);
  } finally {
    await c.end();
  }
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'reset') await resetDb(DB, { dir: arg('dir', MIGRATIONS) });
  else if (cmd === 'migrate') await migrate(DB, { dir: arg('dir', MIGRATIONS), to: arg('to', null) });
  else if (cmd === 'status') await status(DB);
  else if (cmd === 'test-sql') {
    const t = await testSql(DB);
    process.exitCode = t.notOk || t.failedFiles.length ? 1 : 0;
  } else if (cmd === 'export-schema') await exportSchema(DB);
  else if (cmd === 'test-all') {
    await resetDb(DB);
    const t = await testSql(DB);
    const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', path.join(ROOT, 'tests', 'node', '*.test.js')], { stdio: 'inherit', env: { ...process.env, EOS_DB_URL: dbUrl(DB) } });
    process.exitCode = t.notOk || t.failedFiles.length || r.status ? 1 : 0;
  } else {
    console.log('Dùng: node scripts/db.mjs reset|migrate|status|test-sql|test-all|export-schema [--db eos_test]');
    process.exitCode = 2;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error('LỖI:', e.message);
    process.exitCode = 1;
  });
}
