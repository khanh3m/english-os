#!/usr/bin/env node
/*
 * Sao lưu / khôi phục LOGIC cho database CỤC BỘ (PostgreSQL 17 trong container supabase/postgres).
 *
 *   node scripts/backup.mjs backup  --db eos_dev  --out backups/eos_dev.dump      (định dạng custom của pg_dump)
 *   node scripts/backup.mjs restore --in backups/eos_dev.dump --db eos_restore_check (CHỈ vào database MỚI, rỗng)
 *   node scripts/backup.mjs verify  --a eos_dev --b eos_restore_check                (so số dòng + checksum từng bảng eos)
 *
 * Rào chắn:
 *   • Chỉ máy chủ cục bộ. Database đích của restore phải có tên eos_* và CHƯA tồn tại (công cụ tự tạo) → không bao giờ khôi phục
 *     đè lên dữ liệu thật/đang dùng.
 *   • File dump nằm trong backups/ (đã .gitignore). KHÔNG commit dump hay bản xuất dữ liệu cá nhân.
 *   • pg_dump/pg_restore chạy BÊN TRONG container (cùng major 17 với server); dump đi qua stdin/stdout.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const CONTAINER = process.env.EOS_DOCKER_CONTAINER || 'eosdb';

function guardLocal(u) {
  const h = new URL(u).hostname;
  if (!['127.0.0.1', 'localhost', '::1'].includes(h) && process.env.EOS_ALLOW_NON_LOCAL !== '1') throw new Error(`Từ chối: ${h} không phải máy chủ cục bộ.`);
}
function dbUrl(name) {
  const u = new URL(ADMIN_URL);
  u.pathname = '/' + name;
  return u.toString();
}
async function withClient(name, fn) {
  const u = dbUrl(name);
  guardLocal(u);
  const c = new Client({ connectionString: u });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

export function backup(db, outFile) {
  guardLocal(ADMIN_URL);
  if (!/^[a-z0-9_]{1,63}$/.test(db)) throw new Error('Tên database không hợp lệ.');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const r = spawnSync('docker', ['exec', CONTAINER, 'pg_dump', '-U', 'postgres', '-d', db, '-Fc', '--no-owner'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('pg_dump thất bại: ' + r.stderr.toString());
  fs.writeFileSync(outFile, r.stdout);
  return { file: outFile, bytes: r.stdout.length };
}

export async function restore(inFile, db) {
  if (!/^eos_[a-z0-9_]{1,40}$/.test(db)) throw new Error(`Từ chối khôi phục vào "${db}": chỉ database mới dạng eos_*.`);
  const exists = await withClient('postgres', async (c) => (await c.query('select 1 from pg_database where datname = $1', [db])).rowCount > 0);
  if (exists) throw new Error(`Từ chối: database "${db}" đã tồn tại. Không bao giờ khôi phục đè lên database có sẵn.`);
  await withClient('postgres', (c) => c.query(`create database ${db}`));
  const r = spawnSync('docker', ['exec', '-i', CONTAINER, 'pg_restore', '-U', 'postgres', '-d', db, '--no-owner', '--exit-on-error'],
    { input: fs.readFileSync(inFile), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('pg_restore thất bại: ' + r.stderr.toString());
  return { db };
}

/** Số dòng + checksum nội dung của từng bảng eos (và lịch sử migration) — để xác minh khôi phục. */
export async function fingerprint(db) {
  return withClient(db, async (c) => {
    const tables = (await c.query(`select relname from pg_class where relnamespace = 'eos'::regnamespace and relkind = 'r' order by 1`)).rows.map((r) => r.relname);
    const out = {};
    for (const t of tables) {
      const r = (await c.query(`select count(*)::int n, coalesce(md5(string_agg(x::text, '|' order by x::text)), '') h from eos.${t} x`)).rows[0];
      out[t] = r;
    }
    out._migrations = (await c.query('select string_agg(version, \',\' order by version) v from supabase_migrations.schema_migrations')).rows[0].v;
    out._policies = (await c.query(`select count(*)::int n from pg_policies where schemaname = 'eos'`)).rows[0].n;
    out._rls_off = (await c.query(`select count(*)::int n from pg_class where relnamespace='eos'::regnamespace and relkind='r' and not relrowsecurity`)).rows[0].n;
    out._anon_exec = (await c.query(`select count(*)::int n from pg_proc where pronamespace='eos'::regnamespace and has_function_privilege('anon', oid, 'execute')`)).rows[0].n;
    out._auth_exec = (await c.query(`select string_agg(proname, ',' order by proname) v from pg_proc where pronamespace='eos'::regnamespace and has_function_privilege('authenticated', oid, 'execute') and prosecdef`)).rows[0].v;
    return out;
  });
}

export async function dropDisposable(db) {
  if (!/^eos_[a-z0-9_]{1,40}$/.test(db)) throw new Error('Chỉ xoá database dùng-một-lần eos_*.');
  await withClient('postgres', (c) => c.query(`drop database if exists ${db} with (force)`));
}

function arg(n) {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
async function main() {
  const cmd = process.argv[2];
  if (cmd === 'backup') console.log(backup(arg('db'), path.resolve(arg('out') || path.join(ROOT, 'backups', `${arg('db')}.dump`))));
  else if (cmd === 'restore') console.log(await restore(path.resolve(arg('in')), arg('db')));
  else if (cmd === 'verify') {
    const a = await fingerprint(arg('a'));
    const b = await fingerprint(arg('b'));
    const diff = Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    console.log(diff.length ? `KHÁC NHAU: ${diff.join(', ')}` : `Khớp hoàn toàn (${Object.keys(a).length} mục).`);
    process.exitCode = diff.length ? 1 : 0;
  } else {
    console.log('Dùng: node scripts/backup.mjs backup|restore|verify ...');
    process.exitCode = 2;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('LỖI:', e.message); process.exitCode = 1; });
