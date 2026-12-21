#!/usr/bin/env node
// ENGLISH OS — công cụ migration TỪ XA qua Supabase Management API (Phase 5B).
//
//   node scripts/remote.mjs preflight            # chỉ đọc: xác minh dự án + database + lịch sử migration
//   node scripts/remote.mjs status               # chỉ đọc: so sánh file migration với lịch sử trên máy chủ
//   node scripts/remote.mjs apply --confirm <ref> [--to <version>]   # GHI: chỉ chạy khi người dùng đã phê duyệt
//   node scripts/remote.mjs verify [--stage pre-5b|post-5b]   # chỉ đọc: kiểm tra sau khi áp (mặc định post-5b = trạng thái dev hiện tại)
//
// Xác thực: KHÔNG đọc/ghi/in token. Trong Claude Code Cloud, proxy mạng tự gắn PAT đã lưu cho api.supabase.com
// (giá trị "proxy-injected" bên dưới chỉ là chỗ giữ, proxy ghi đè header). Ngoài cloud, đặt SUPABASE_ACCESS_TOKEN.
// Chạy với NODE_USE_ENV_PROXY=1 để fetch đi qua HTTPS_PROXY.
//
// Không bao giờ: reset, drop schema, sửa migration đã áp, xoá dòng lịch sử. Không áp supabase-compat-shim.sql.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');
const API = 'https://api.supabase.com';

// Dự án dev duy nhất được phép (xác nhận bởi người dùng). Đổi giá trị này = thay đổi phạm vi → cần phê duyệt mới.
const EXPECTED = { ref: 'jtcpsngwjogwugbesmiu', name: 'english-os-dev', region: 'eu-west-1' };
// Trạng thái hợp lệ theo số migration đã áp trên remote (verify chỉ đọc — remote có thể chưa áp migration mới nhất của repo).
// 10 = Phase 5 (db 0.2.0, 20 bảng); 11 = + 0011 Phase 6B WP1 (db 0.3.0, + knowledge_review_log); 12 = + 0012 WP1.2 (db 0.3.1,
// không thêm bảng); 13 = + 0013 WP4 (db 0.3.2, không thêm bảng — chỉ hàm đồng bộ); 14 = + 0014 SRS v2 ADR-0007 (db 0.3.3, không thêm
// bảng — chỉ thân eos.srs_replay + db_meta srs_algorithm_version); 15 = + 0015 G1 Stabilization (db 0.3.4, không thêm bảng — khoá
// xoá/nạp, ensure_profile khi xoá, khử trùng reviewId trong srs_replay, miền attemptedCount). 11–15 chỉ sau khi PO duyệt thực thi G1;
// 11, 12, 13, 14 là trạng thái trung gian hợp lệ (dừng giữa các migration tiến).
// srsAlgorithm: giá trị db_meta 'srs_algorithm_version' bắt buộc (null = khoá phải VẮNG — trước 0014) — G1-F-04.
export const EXPECTED_BY_MIGRATIONS = {
  10: { dbVersion: '0.2.0', tables: 20, srsAlgorithm: null },
  11: { dbVersion: '0.3.0', tables: 21, srsAlgorithm: null },
  12: { dbVersion: '0.3.1', tables: 21, srsAlgorithm: null },
  13: { dbVersion: '0.3.2', tables: 21, srsAlgorithm: null },
  14: { dbVersion: '0.3.3', tables: 21, srsAlgorithm: '2' },
  15: { dbVersion: '0.3.4', tables: 21, srsAlgorithm: '2' },
};

const REF = process.env.SUPABASE_PROJECT_REF || EXPECTED.ref;
if (REF !== EXPECTED.ref) die(`Từ chối: project ref "${REF}" không phải dự án dev đã xác nhận (${EXPECTED.ref}).`);
const AUTH = `Bearer ${process.env.SUPABASE_ACCESS_TOKEN || 'proxy-injected'}`;

function die(msg, code = 1) {
  console.error(`✖ ${msg}`);
  process.exit(code);
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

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

async function api(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { authorization: AUTH, 'content-type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* giữ text */
  }
  if (!res.ok) {
    const msg = (json && (json.message || json.error)) || text.slice(0, 500);
    const err = new Error(`${method} ${p} → HTTP ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

// Chỉ đọc: endpoint read-only chạy bằng supabase_read_only_user trong giao dịch read only.
const ro = (query) => api('POST', `/v1/projects/${REF}/database/query/read-only`, { query, disable_statement_timeout: false });
// Ghi: chỉ dùng trong apply (sau phê duyệt).
const rw = (query) => api('POST', `/v1/projects/${REF}/database/query`, { query, read_only: false });

async function checkProject() {
  const p = await api('GET', `/v1/projects/${REF}`);
  const ok = p.ref === EXPECTED.ref && p.name === EXPECTED.name && p.region === EXPECTED.region;
  console.log(`Dự án: ${p.name} (${p.ref}) · vùng ${p.region} · trạng thái ${p.status} · Postgres ${p.database?.version ?? '?'}`);
  if (!ok) die('Dự án không khớp tên/ref/vùng đã xác nhận — DỪNG.');
  if (p.status !== 'ACTIVE_HEALTHY') die(`Dự án không ở trạng thái ACTIVE_HEALTHY (${p.status}) — DỪNG.`);
  return p;
}

async function remoteHistory() {
  const [r] = await ro(`select
      to_regclass('supabase_migrations.schema_migrations') is not null as has_hist,
      to_regclass('supabase_migrations.eos_migration_checksums') is not null as has_sums,
      (select count(*) from pg_catalog.pg_namespace where nspname = 'eos')::int as eos`);
  let hist = [];
  let sums = [];
  if (r.has_hist) hist = await ro('select version, name from supabase_migrations.schema_migrations order by version');
  if (r.has_sums) sums = await ro('select version, sha256, applied_at from supabase_migrations.eos_migration_checksums order by version');
  return { eosExists: r.eos > 0, hasHist: r.has_hist, hasSums: r.has_sums, hist, sums };
}

// So khớp lịch sử: trả về danh sách pending hoặc dừng nếu lệch.
function reconcile(files, h) {
  const sums = new Map(h.sums.map((s) => [s.version, s.sha256]));
  const histV = new Set(h.hist.map((x) => x.version));
  const fileV = new Set(files.map((f) => f.version));
  for (const f of files) {
    if (sums.has(f.version) && sums.get(f.version) !== f.sha) die(`Checksum ${f.file} khác bản đã áp — không sửa migration đã áp; viết migration tiến mới. DỪNG.`);
    if (histV.has(f.version) !== sums.has(f.version)) die(`Lịch sử ${f.version} không nhất quán giữa schema_migrations và eos_migration_checksums. DỪNG.`);
  }
  for (const v of sums.keys()) if (!fileV.has(v)) die(`Máy chủ có migration ${v} không có trong repo. DỪNG.`);
  const foreign = h.hist.filter((x) => !fileV.has(x.version));
  if (foreign.length) console.log(`⚠ schema_migrations có ${foreign.length} dòng không thuộc ENGLISH OS: ${foreign.map((x) => x.version).join(', ')}`);
  const pending = files.filter((f) => !sums.has(f.version));
  // Áp phải liên tục: không được có migration đã áp nằm sau một migration chưa áp.
  const firstPending = pending[0]?.version;
  if (firstPending && [...sums.keys()].some((v) => v > firstPending)) die('Có migration đã áp nằm sau migration chưa áp — lịch sử lệch. DỪNG.');
  if (h.eosExists && sums.size === 0) die('Schema eos đã tồn tại nhưng không có lịch sử migration ENGLISH OS — DỪNG (không ghi đè).');
  return pending;
}

async function preflight() {
  await checkProject();
  const [r] = await ro(`select
      current_database() as db, pg_catalog.version() as version,
      (select count(*) from auth.users)::int as auth_users,
      (select pg_catalog.json_agg(json_build_object('role', rolname, 'login', rolcanlogin, 'inherit', rolinherit) order by rolname)
         from pg_catalog.pg_roles where rolname in ('anon','authenticated','service_role','eos_api')) as roles,
      (select m.admin_option from pg_catalog.pg_auth_members m join pg_catalog.pg_roles r on r.oid = m.roleid
         join pg_catalog.pg_roles u on u.oid = m.member where u.rolname = 'postgres' and r.rolname = 'authenticated') as postgres_admin_on_authenticated,
      pg_catalog.has_table_privilege('postgres', 'auth.users', 'references') as postgres_references_auth_users,
      (select rolcreaterole from pg_catalog.pg_roles where rolname = 'postgres') as postgres_createrole,
      (select pg_catalog.json_agg(p.proname order by p.proname) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'auth' and p.proname in ('uid','jwt','role')) as auth_funcs,
      (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'eos')::int as eos_relations`);
  console.log(`Database: ${r.db} · ${r.version.split(' on ')[0]}`);
  console.log(`auth.users: ${r.auth_users} · auth.{${(r.auth_funcs || []).join(',')}}`);
  console.log(`Vai trò: ${JSON.stringify(r.roles)}`);
  console.log(`postgres: admin_option trên authenticated = ${r.postgres_admin_on_authenticated} · REFERENCES auth.users = ${r.postgres_references_auth_users} · CREATEROLE = ${r.postgres_createrole}`);
  const h = await remoteHistory();
  console.log(`Schema eos: ${h.eosExists ? `CÓ (${r.eos_relations} relation)` : 'chưa có'} · bảng lịch sử: ${h.hasHist ? h.hist.length + ' dòng' : 'chưa có'} · checksum: ${h.hasSums ? h.sums.length + ' dòng' : 'chưa có'}`);
  const files = listMigrations();
  const pending = reconcile(files, h);
  const stops = [];
  for (const m of pending) if (transactionControlStatements(m.sql).length) stops.push(`${m.file} chứa lệnh điều khiển giao dịch top-level (IDA-06-003)`);
  if (r.postgres_admin_on_authenticated !== true) stops.push('postgres không có ADMIN OPTION trên authenticated');
  if (r.postgres_references_auth_users !== true) stops.push('postgres không có REFERENCES trên auth.users');
  if (r.postgres_createrole !== true) stops.push('postgres không có CREATEROLE (cần để tạo eos_api)');
  if (!['uid'].every((f) => (r.auth_funcs || []).includes(f))) stops.push('thiếu auth.uid()');
  if (stops.length) die(`Điều kiện dừng: ${stops.join('; ')}`);
  console.log(`✔ Pre-flight đạt. Migration chờ áp: ${pending.length}/${files.length}.`);
  return { files, pending };
}

async function status() {
  await checkProject();
  const h = await remoteHistory();
  const sums = new Map(h.sums.map((s) => [s.version, s]));
  for (const f of listMigrations()) {
    const s = sums.get(f.version);
    console.log(`${s ? (s.sha256 === f.sha ? 'applied ' : 'MODIFIED') : 'pending '}  ${f.file}  sha256:${f.sha.slice(0, 12)}${s ? '  ' + s.applied_at : ''}`);
  }
}

function dollarTag(sql) {
  for (;;) {
    const tag = `$eosmig_${crypto.randomBytes(6).toString('hex')}$`;
    if (!sql.includes(tag)) return tag;
  }
}

// Một request = một giao dịch ngầm định (nhiều câu lệnh trong một Query message, không có BEGIN/COMMIT tường minh):
// lỗi ở bất kỳ câu nào → Postgres rollback toàn bộ. Tính nguyên tử được kiểm bằng probe trước khi áp.
/**
 * IDA-06-003: tính nguyên tử dựa vào giao dịch NGẦM của một Query message nhiều câu lệnh (probeAtomicity kiểm). Một BEGIN/COMMIT
 * tường minh ở mức top-level sẽ kết thúc giao dịch đó sớm → lỗi ở câu sau để lại DDL dở dang. Trả danh sách câu lệnh điều khiển
 * giao dịch ở mức top-level (bỏ qua chú thích, chuỗi '…'/E'…', định danh "…" và khối $tag$…$tag$ — nơi plpgsql dùng begin/end).
 * Thận trọng có chủ đích: thân hàm chuẩn SQL "BEGIN ATOMIC … END" (không dùng $…$) cũng bị coi là vi phạm → dừng (fail-closed).
 */
export function transactionControlStatements(sql) {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const d = sql[i + 1];
    if (c === '-' && d === '-') { while (i < n && sql[i] !== '\n') i++; out += ' '; continue; }
    if (c === '/' && d === '*') {
      let depth = 1; i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') { depth++; i += 2; } else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2; } else i++;
      }
      out += ' '; continue;
    }
    if (c === "'") {
      const esc = /[eE]$/.test(out) && !/[A-Za-z0-9_][eE]$/.test(out);
      i++;
      while (i < n) {
        if (esc && sql[i] === '\\') { i += 2; continue; }
        if (sql[i] === "'") { if (sql[i + 1] === "'") { i += 2; continue; } i++; break; }
        i++;
      }
      out += ' '; continue;
    }
    if (c === '"') { i++; while (i < n && !(sql[i] === '"' && sql[i + 1] !== '"')) i += sql[i] === '"' ? 2 : 1; i++; out += ' x '; continue; }
    if (c === '$') {
      // WP12-F02: thẻ đô-la theo quy tắc định danh của Postgres — mọi ký tự ngoài ASCII (vd. $việt$) là "chữ cái".
      const m = /^\$([A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*)?\$/.exec(sql.slice(i));
      if (m && !/[A-Za-z0-9_\u0080-\uFFFF]$/.test(out)) {
        const end = sql.indexOf(m[0], i + m[0].length);
        i = end < 0 ? n : end + m[0].length;
        out += ' '; continue;
      }
    }
    out += c; i++;
  }
  const re = /^\s*(begin|commit|rollback|end|abort|savepoint|release|start\s+transaction|prepare\s+transaction)\b/i;
  return out.split(';').map((st) => st.trim()).filter((st) => re.test(st)).map((st) => st.split(/\s+/).slice(0, 3).join(' '));
}

export function buildMigrationRequest(m) {
  const bad = transactionControlStatements(m.sql);
  if (bad.length) throw new Error(`EOS_TX_CONTROL ${m.file || m.version}: migration chứa lệnh điều khiển giao dịch ở mức top-level (${bad.join(', ')}) — phá tính nguyên tử, DỪNG`);
  const tag = dollarTag(m.sql);
  return [
    `do ${tag} begin if exists (select 1 from supabase_migrations.eos_migration_checksums where version = ${lit(m.version)}) then raise exception 'EOS_ALREADY_APPLIED ${m.version}'; end if; end ${tag};`,
    m.sql,
    ';',
    `insert into supabase_migrations.schema_migrations (version, statements, name) values (${lit(m.version)}, array[${tag}${m.sql}${tag}], ${lit(m.name)});`,
    `insert into supabase_migrations.eos_migration_checksums (version, sha256) values (${lit(m.version)}, ${lit(m.sha)});`,
  ].join('\n');
}

async function probeAtomicity() {
  // Ghi thử một bảng tạm trong schema lịch sử rồi gây lỗi trong CÙNG request; nếu bảng còn → request không nguyên tử → DỪNG.
  const probe = `eos_atomicity_probe_${crypto.randomBytes(4).toString('hex')}`;
  try {
    await rw(`create table supabase_migrations.${probe} (x int);\nselect 1/0;`);
    die('Probe không báo lỗi như mong đợi — DỪNG.');
  } catch (e) {
    if (!/division by zero|22012/i.test(e.message)) throw e;
  }
  const [r] = await ro(`select to_regclass('supabase_migrations.${probe}') is null as rolled_back`);
  if (!r.rolled_back) die(`Request KHÔNG nguyên tử (bảng ${probe} còn lại; cần xoá tay bằng SQL Editor) — DỪNG, không áp migration.`);
  console.log('✔ Probe: một request = một giao dịch (lỗi → rollback toàn bộ).');
}

async function apply(confirm, to) {
  if (confirm !== EXPECTED.ref) die(`apply cần --confirm ${EXPECTED.ref} (phê duyệt rõ ràng của người dùng).`);
  const { pending } = await preflight();
  const todo = pending.filter((m) => !to || m.version <= to);
  if (!todo.length) return console.log('Không có migration nào cần áp.');
  const [who] = await rw("select current_user as u, current_setting('transaction_read_only') as ro");
  if (who.u !== 'postgres' || who.ro !== 'off') die(`Endpoint ghi chạy bằng "${who.u}" (read_only=${who.ro}), cần "postgres". PAT có thể thiếu quyền database write — DỪNG.`);
  console.log('✔ Endpoint ghi chạy bằng postgres.');
  await rw(`create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
    create table if not exists supabase_migrations.eos_migration_checksums (
      version text primary key, sha256 text not null, applied_at timestamptz not null default now());`);
  // IDA-06-003: kiểm MỌI file chờ áp trước khi gửi file đầu tiên (không dừng giữa chuỗi vì lỗi phát hiện muộn).
  for (const m of todo) {
    const bad = transactionControlStatements(m.sql);
    if (bad.length) die(`${m.file} chứa lệnh điều khiển giao dịch top-level (${bad.join(', ')}) — DỪNG trước khi áp bất kỳ file nào.`);
  }
  await probeAtomicity();
  for (const m of todo) {
    const t0 = Date.now();
    try {
      await rw(buildMigrationRequest(m));
    } catch (e) {
      die(`Migration ${m.file} THẤT BẠI (đã rollback, không có gì của file này được ghi): ${e.message}\nDừng. Sửa bằng migration tiến mới; không reset/drop.`);
    }
    const [c] = await ro(`select sha256 from supabase_migrations.eos_migration_checksums where version = ${lit(m.version)}`);
    if (!c || c.sha256 !== m.sha) die(`Không xác nhận được lịch sử của ${m.file} sau khi áp — DỪNG.`);
    console.log(`  ✔ ${m.file}  (${Date.now() - t0} ms)`);
  }
  console.log(`Đã áp ${todo.length} migration.`);
}

// Truy vấn verify (chỉ đọc). Xuất ra để test chạy được trên DB cục bộ mà không cần mạng.
export const VERIFY_SQL = `select
      (select value from eos.db_meta where key = 'db_version') as db_version,
      (select value from eos.db_meta where key = 'srs_algorithm_version') as srs_algorithm_version,
      (select count(*) from pg_catalog.pg_tables where schemaname = 'eos')::int as tables,
      (select count(*) from pg_catalog.pg_tables where schemaname = 'eos' and not rowsecurity)::int as tables_without_rls,
      (select pg_catalog.json_agg(tablename order by tablename) from pg_catalog.pg_tables where schemaname = 'eos') as table_names,
      (select count(*) from pg_catalog.pg_policies where schemaname = 'eos')::int as policies,
      pg_catalog.has_schema_privilege('anon', 'eos', 'usage') as anon_usage,
      pg_catalog.has_schema_privilege('authenticated', 'eos', 'usage') as authenticated_usage,
      (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'eos' and c.relkind in ('r', 'p', 'v', 'm') and (
         pg_catalog.has_table_privilege('authenticated', c.oid, 'INSERT') or
         pg_catalog.has_table_privilege('authenticated', c.oid, 'UPDATE') or
         pg_catalog.has_table_privilege('authenticated', c.oid, 'DELETE')))::int as authenticated_direct_write_tables,
      (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'eos' and c.relkind in ('r', 'p', 'v', 'm') and
         pg_catalog.has_table_privilege('anon', c.oid, 'SELECT'))::int as anon_select_tables,
      (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'eos' and p.prosecdef and not ('search_path=""' = any(coalesce(p.proconfig, '{}'))))::int as definer_without_empty_search_path,
      (select pg_catalog.json_build_object('login', rolcanlogin, 'inherit', rolinherit, 'super', rolsuper, 'bypassrls', rolbypassrls,
              'createrole', rolcreaterole, 'createdb', rolcreatedb, 'replication', rolreplication,
              'db_create', pg_catalog.has_database_privilege('eos_api', pg_catalog.current_database(), 'CREATE'),
              'db_connect', pg_catalog.has_database_privilege('eos_api', pg_catalog.current_database(), 'CONNECT'))
         from pg_catalog.pg_roles where rolname = 'eos_api') as eos_api,
      (select pg_catalog.json_agg(r.rolname order by r.rolname) from pg_catalog.pg_auth_members m join pg_catalog.pg_roles r on r.oid = m.roleid
         join pg_catalog.pg_roles u on u.oid = m.member where u.rolname = 'eos_api') as eos_api_member_of,
      -- WP4: trước đây 'like ''2026121%''' — bỏ sót migration từ 2026-12-20 trở đi (0013 = 20261221…) → đếm thiếu, verify báo lệch.
      (select count(*) from supabase_migrations.schema_migrations where version >= '20261216000100')::int as history_rows,
      (select count(*) from supabase_migrations.eos_migration_checksums)::int as checksum_rows`;

// Giai đoạn vai trò eos_api (WP1.1 F-03):
//   pre-5b : ngay sau khi áp migration, TRƯỚC bước đặt mật khẩu → NOLOGIN.
//   post-5b: sau Phase 5B (người dùng đã đặt mật khẩu, backend kết nối bằng eos_api) → LOGIN + CONNECT. Đây là trạng thái
//            hiện tại của english-os-dev và là mặc định (G1 chạy trên trạng thái này).
// Mọi giai đoạn: NOINHERIT, không SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION, không quyền CREATE trên database,
// chỉ là thành viên của authenticated. Không có ngoại lệ nào được nới cho giai đoạn nào.
export const VERIFY_STAGES = ['pre-5b', 'post-5b'];
export function verifyChecks(r, { stage = 'post-5b' } = {}) {
  if (!VERIFY_STAGES.includes(stage)) throw new Error(`stage không hợp lệ: ${stage} (dùng ${VERIFY_STAGES.join(' | ')})`);
  const exp = EXPECTED_BY_MIGRATIONS[r.history_rows] || { dbVersion: '?', tables: -1, srsAlgorithm: '?' };
  const a = r.eos_api && typeof r.eos_api === 'object' ? r.eos_api : null;
  const role = JSON.stringify(r.eos_api);
  const list = [
    ['số migration đã áp là trạng thái đã biết (10, 11, 12, 13, 14 hoặc 15)', !!EXPECTED_BY_MIGRATIONS[r.history_rows], r.history_rows],
    [`db_version = ${exp.dbVersion}`, r.db_version === exp.dbVersion, r.db_version],
    [exp.srsAlgorithm === null ? 'chưa có srs_algorithm_version (trước 0014)' : `srs_algorithm_version = ${exp.srsAlgorithm}`,
      (r.srs_algorithm_version ?? null) === exp.srsAlgorithm, r.srs_algorithm_version ?? null],
    [`${exp.tables} bảng trong eos`, r.tables === exp.tables, r.tables],
    ['0 bảng thiếu RLS', r.tables_without_rls === 0, r.tables_without_rls],
    ['anon không có USAGE trên eos', r.anon_usage === false, r.anon_usage],
    ['anon không SELECT được bảng/view nào', r.anon_select_tables === 0, r.anon_select_tables],
    ['authenticated không ghi trực tiếp bảng/view nào', r.authenticated_direct_write_tables === 0, r.authenticated_direct_write_tables],
    ['mọi hàm SECURITY DEFINER có search_path rỗng', r.definer_without_empty_search_path === 0, r.definer_without_empty_search_path],
    ['vai trò eos_api tồn tại', !!a, role],
    stage === 'pre-5b'
      ? ['eos_api NOLOGIN (pre-5b: trước bước đặt mật khẩu)', !!a && a.login === false, role]
      : ['eos_api LOGIN + CONNECT (post-5b: backend đã dùng vai trò này)', !!a && a.login === true && a.db_connect === true, role],
    ['eos_api NOINHERIT', !!a && a.inherit === false, role],
    ['eos_api không SUPERUSER/BYPASSRLS/CREATEROLE', !!a && a.super === false && a.bypassrls === false && a.createrole === false, role],
    ['eos_api không CREATEDB/REPLICATION', !!a && a.createdb === false && a.replication === false, role],
    ['eos_api không có quyền CREATE trên database', !!a && a.db_create === false, role],
    ['eos_api chỉ là thành viên authenticated', JSON.stringify(r.eos_api_member_of) === '["authenticated"]', JSON.stringify(r.eos_api_member_of)],
    ['số dòng checksum = số dòng lịch sử', r.checksum_rows === r.history_rows, r.checksum_rows],
  ];
  return list.map(([name, ok, value]) => ({ name, ok: !!ok, value }));
}

async function verify(stage) {
  await checkProject();
  const [r] = await ro(VERIFY_SQL);
  // Cấu hình Data API cần quyền đọc "project settings/API" của token. Token chỉ có quyền Database → không đọc được:
  // khi đó ghi nhận "cần xác nhận tay" (Dashboard → Project Settings → Data API → Exposed schemas), KHÔNG coi là đạt.
  let pg = null;
  try {
    pg = await api('GET', `/v1/projects/${REF}/postgrest`);
  } catch (e) {
    if (e.status !== 401 && e.status !== 403) throw e;
  }
  const exposed = pg ? String(pg.db_schema || '').split(',').map((s) => s.trim()) : null;
  const local = listMigrations().length;
  console.log(`Giai đoạn kiểm: ${stage}`);
  console.log(`Remote đã áp ${r.history_rows} migration; repo có ${local}.${r.history_rows < local ? ' (remote CHƯA áp migration mới nhất — cần phê duyệt riêng)' : ''}`);
  const checks = verifyChecks(r, { stage });
  let fail = 0;
  for (const { name, ok, value } of checks) {
    if (!ok) fail++;
    console.log(`${ok ? '✔' : '✖'} ${name}  (${value})`);
  }
  if (exposed) {
    const ok = !exposed.includes('eos');
    if (!ok) fail++;
    console.log(`${ok ? '✔' : '✖'} eos KHÔNG mở qua Data API  (${pg.db_schema})`);
  } else {
    console.log('⚠ eos KHÔNG mở qua Data API — token không có quyền đọc cấu hình Data API; CẦN XÁC NHẬN TAY trên Dashboard.');
  }
  console.log(`Bảng: ${(r.table_names || []).join(', ')}`);
  console.log(`Policy RLS: ${r.policies} · authenticated USAGE trên eos: ${r.authenticated_usage}`);
  if (fail) die(`${fail} kiểm tra thất bại.`);
  console.log(`✔ ${checks.length + (exposed ? 1 : 0)} kiểm tra đạt${exposed ? '' : ' (1 kiểm tra cần xác nhận tay)'}.`);
}

const [cmd, ...rest] = process.argv.slice(2);
const arg = (k) => {
  const i = rest.indexOf(k);
  return i >= 0 ? rest[i + 1] : null;
};
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const run = { preflight, status, verify: () => verify(arg('--stage') || 'post-5b'), apply: () => apply(arg('--confirm'), arg('--to')) }[cmd];
  if (!run) die('Dùng: preflight | status | verify [--stage pre-5b|post-5b] | apply --confirm <ref> [--to <version>]', 2);
  if (cmd === 'verify' && !VERIFY_STAGES.includes(arg('--stage') || 'post-5b')) die(`--stage phải là ${VERIFY_STAGES.join(' | ')}`, 2);
  run().catch((e) => die(e.message));
}
