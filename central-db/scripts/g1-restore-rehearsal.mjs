#!/usr/bin/env node
/*
 * G1 — DIỄN TẬP KHÔI PHỤC bản sao lưu dữ liệu schema eos (WP1.1, F-03). Chạy trên máy CỦA PO (container cục bộ
 * supabase/postgres:17 ở 127.0.0.1:54322), KHÔNG chạy trong phiên Claude: bản sao lưu dev chứa 1 bài luyện E7 thật.
 *
 *   node scripts/g1-restore-rehearsal.mjs --dump <eos_data.sql> --snapshot <truoc_g1.json> --supplement <bo_sung.json>
 *        [--db eos_restore_rehearsal] [--keep]
 *
 * Đầu vào: bản dump DỮ LIỆU (plain SQL) của schema eos lấy từ english-os-dev TRƯỚC G1 — xem WP1_G1_MIGRATION_PLAN.md §1.4
 * (pg_dump 17 hoặc `supabase db dump --data-only --schema eos`). Hai JSON ảnh chụp của remote (A4). Thiếu một trong hai → CLI từ chối:
 * không so được với remote thì không được báo đạt (OPS-F01). Chỉ thử dump nạp được: thêm --dump-only, kết quả ghi rõ là CHƯA so.
 *
 * Các bước (mọi thứ trên database MỚI, dùng-một-lần, tên eos_*; từ chối nếu database đã tồn tại):
 *   1. Tạo DB, áp ĐÚNG 10 migration đã phát hành (trạng thái của dev trước G1).
 *   2. Xoá dữ liệu khởi tạo của migration (db_meta…), nạp dump với session_replication_role = replica (không chạy trigger/FK —
 *      giữ nguyên giá trị change_seq/revision như trên remote; auth.users không có trong dump).
 *   3. Ảnh chụp toàn vẹn (scripts/sql/g1-integrity-snapshot.sql) → so với --snapshot nếu có: KHỚP = bản sao lưu khôi phục được.
 *   4. Diễn tập G1 trên bản khôi phục: áp MỌI migration sau migration thứ 10 (0011 + 0012 từ WP1.2), chụp lại → phải giống
 *      bước 3; parity khoá → 0 lệch.
 * In kết quả JSON (chỉ số dòng/md5 — không có nội dung học tập). Mã thoát ≠ 0 nếu bất kỳ kiểm tra nào lệch.
 * Không bao giờ: kết nối remote, ghi đè database có sẵn, commit dump. File dump để trong central-db/backups/ (đã .gitignore).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import * as db from './db.mjs';
import { verifyG1Package, isMain } from './g1-verify-package.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const CONTAINER = process.env.EOS_DOCKER_CONTAINER || 'eosdb';
const LAST_RELEASED = '20261217000100';   // migration thứ 10 (đang có trên english-os-dev)
const LATEST_DB_VERSION = '0.3.6';        // sau mọi migration của nhánh: 0011 (0.3.0) + 0012 (0.3.1, WP1.2) + 0013 (0.3.2, WP4) + 0014 (0.3.3, SRS v2) + 0015 (0.3.4) + 0016 (0.3.5) + 0017 (0.3.6)
const SNAP_SQL = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
const SUPP_SQL = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-supplement.sql'), 'utf8');
const PARITY_SQL = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-parity-check.sql'), 'utf8');

function urlFor(name) {
  const u = new URL(ADMIN_URL);
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) throw new Error(`Từ chối: ${u.hostname} không phải máy chủ cục bộ.`);
  u.pathname = '/' + name;
  return u.toString();
}
async function q(name, sql) {
  const c = new Client({ connectionString: urlFor(name) });
  await c.connect();
  // Ảnh chụp bổ sung băm x::text: cách in ngày giờ phải giống SQL Editor (UTC, ISO), không theo cấu hình máy.
  try { await c.query(`set timezone = 'UTC'; set datestyle = 'ISO, MDY'`); return (await c.query(sql)).rows; } finally { await c.end(); }
}
/** So sâu hai giá trị JSON; trả danh sách đường dẫn lệch. */
function diff(a, b, p = '') {
  if (a === b) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => diff(a[k], b[k], p ? `${p}.${k}` : k));
  }
  return [p || '(gốc)'];
}

/** JSON PO lưu từ SQL Editor: UTF-8 có/không BOM, UTF-16LE (PowerShell 5.1 khi dùng ">"), dạng xuất [{ "<cột>": {…} }]. */
function readEditorJson(file, column) {
  const buf = fs.readFileSync(file);
  const text = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8');
  let v;
  try {
    v = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (Array.isArray(v) && v.length === 1) [v] = v;
    if (v && v[column]) v = v[column];
    if (typeof v === 'string') v = JSON.parse(v);
  } catch { throw new Error(`${path.basename(file)} không phải JSON của ô ${column} (sao chép lại ô kết quả trong SQL Editor).`); }
  return v;
}
export function readSnapshot(file) {
  const v = readEditorJson(file, 'g1_snapshot');
  if (!v || typeof v !== 'object' || !v.tables || !v.events_md5) throw new Error('File ảnh chụp không đúng dạng g1_snapshot (thiếu tables / events_md5).');
  return v;
}

const SUPP_TABLES = [...SUPP_SQL.matchAll(/^\s*select '([a-z_]+)'/gm)].map((m) => m[1]);
/** OPS-F01: ảnh chụp bổ sung phải có đủ đúng 16 bảng — thiếu bảng nghĩa là bảng đó không được kiểm. */
export function readSupplement(file) {
  const v = readEditorJson(file, 'g1_supplement');
  const bad = SUPP_TABLES.filter((t) => !v || !v[t] || !Number.isInteger(v[t].n) || !/^[0-9a-f]{32}$/.test(v[t].md5));
  if (bad.length || Object.keys(v).length !== SUPP_TABLES.length) throw new Error(`File ảnh chụp bổ sung không đúng dạng g1_supplement (cần đủ ${SUPP_TABLES.length} bảng, thiếu/sai: ${bad.join(', ') || '—'}).`);
  return v;
}

export async function rehearse({ dump, snapshot = null, supplement = null, name = 'eos_restore_rehearsal', keep = false, log = console.log } = {}) {
  if (!/^eos_[a-z0-9_]{1,40}$/.test(name)) throw new Error(`Từ chối: "${name}" không phải database dùng-một-lần dạng eos_*.`);
  if (!dump || !fs.existsSync(dump)) throw new Error('Thiếu --dump <file> (bản dump dữ liệu schema eos).');
  if ((await q('postgres', `select 1 from pg_database where datname = '${name}'`)).length) {
    throw new Error(`Từ chối: database "${name}" đã tồn tại. Không khôi phục đè lên database có sẵn (xoá tay nếu chắc chắn).`);
  }
  // RB-04: diễn tập trên file khác bản sẽ áp là vô nghĩa → kiểm SHA-256 trước khi tạo bất kỳ database nào.
  const pkg = verifyG1Package();
  if (!pkg.ok) throw new Error(`Từ chối: gói migration trên máy này không đúng.\n  ${pkg.problems.join('\n  ')}`);
  const quiet = { log: () => {} };
  const out = { database: name, checks: [] };
  const check = (n, ok, detail) => { out.checks.push({ name: n, ok: !!ok, ...(detail ? { detail } : {}) }); log(`${ok ? '✔' : '✖'} ${n}${detail ? '  ' + JSON.stringify(detail) : ''}`); };
  try {
    await db.resetDb(name, { migrateAll: false, ...quiet });
    const n10 = await db.migrate(name, { to: LAST_RELEASED, ...quiet });
    check('áp đúng 10 migration đã phát hành (trạng thái trước G1)', n10 === 10, { applied: n10 });
    // Xoá dữ liệu khởi tạo của migration rồi nạp dump (giữ nguyên giá trị như remote).
    await q(name, `do $$ declare t text; begin
      for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'eos' loop execute 'truncate ' || t || ' cascade'; end loop; end $$`);
    const sql = 'set session_replication_role = replica;\n' + fs.readFileSync(dump, 'utf8') + '\nreset session_replication_role;\n';
    const r = spawnSync('docker', ['exec', '-i', CONTAINER, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', name],
      { input: sql, maxBuffer: 1 << 30, encoding: 'utf8' });
    check('nạp bản dump không lỗi', r.status === 0, r.status === 0 ? null : { stderr: String(r.stderr).slice(0, 400) });
    if (r.status !== 0) return out;
    const restored = (await q(name, SNAP_SQL))[0].g1_snapshot;
    out.restoredSnapshot = restored;
    check('có dữ liệu (db_meta khôi phục từ dump)', (await q(name, `select count(*)::int n from eos.db_meta`))[0].n > 0);
    check('db_version khôi phục = 0.2.0', (await q(name, `select value from eos.db_meta where key = 'db_version'`))[0]?.value === '0.2.0');
    if (snapshot) {
      const d = diff(restored, snapshot);
      check('ảnh chụp bản khôi phục KHỚP ảnh chụp remote trước G1', d.length === 0, d.length ? { lệch: d.slice(0, 20) } : null);
    } else {
      log('⚠ Không có --snapshot: chưa so được với remote (chỉ chứng minh dump nạp được).');
    }
    const supBefore = (await q(name, SUPP_SQL))[0].g1_supplement;
    if (supplement) {
      const d = diff(supBefore, supplement);
      check('16 bảng còn lại của bản khôi phục KHỚP remote trước G1 (OPS-F01)', d.length === 0, d.length ? { lệch: d.slice(0, 20) } : null);
    } else {
      log('⚠ Không có --supplement: nội dung 16 bảng còn lại chưa so được với remote.');
    }
    // Diễn tập G1 trên bản khôi phục.
    // WP1.2: G1 áp 0011 VÀ 0012 (migration tiến ổn định hoá). Số cần áp = mọi migration sau migration đã phát hành thứ 10.
    const pending = db.listMigrations().filter((m) => m.version > LAST_RELEASED);
    const nApplied = await db.migrate(name, quiet);
    check(`diễn tập: áp ${pending.map((m) => m.version.slice(-6)).join(' + ')} trên bản khôi phục`, nApplied === pending.length,
      { applied: nApplied, expected: pending.length });
    check('diễn tập: db_version sau G1 = phiên bản mới nhất', (await q(name, `select value from eos.db_meta where key = 'db_version'`))[0]?.value === LATEST_DB_VERSION);
    const after = (await q(name, SNAP_SQL))[0].g1_snapshot;
    const d2 = diff(after, restored);
    check('diễn tập: ảnh chụp sau G1 = trước G1 (dữ liệu không đổi)', d2.length === 0, d2.length ? { lệch: d2.slice(0, 20) } : null);
    const supAfter = (await q(name, SUPP_SQL))[0].g1_supplement;
    const d3 = diff(supAfter, supBefore);
    out.supplement = supBefore;
    check('diễn tập: nội dung 16 bảng còn lại không đổi (RB-08)', Object.keys(supBefore).length === 16 && d3.length === 0, d3.length ? { lệch: d3.slice(0, 20) } : null);
    const parity = (await q(name, PARITY_SQL))[0];
    check('diễn tập: parity khoá JS ↔ SQL = 0 lệch', Number(parity.mismatches) === 0, { mismatches: Number(parity.mismatches) });
    return out;
  } finally {
    out.ok = out.checks.length > 0 && out.checks.every((c) => c.ok);
    if (!keep) await q('postgres', `drop database if exists ${name} with (force)`).catch(() => {});
  }
}

if (isMain(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const snapFile = arg('snapshot');
  const suppFile = arg('supplement');
  const dumpOnly = process.argv.includes('--dump-only');
  const stop = (e) => { console.error('✖ ' + e.message); process.exit(1); };
  if (!dumpOnly && !(snapFile && suppFile)) stop(new Error('Thiếu --snapshot hoặc --supplement: không so được bản khôi phục với remote. (Chỉ thử dump nạp được: --dump-only.)'));
  Promise.resolve().then(() => rehearse({ dump: arg('dump') && path.resolve(arg('dump')),
             snapshot: snapFile ? readSnapshot(snapFile) : null, supplement: suppFile ? readSupplement(suppFile) : null,
             name: arg('db') || 'eos_restore_rehearsal', keep: process.argv.includes('--keep') }))
    .then((o) => { console.log(JSON.stringify({ ok: o.ok, comparedWithRemote: !!(snapFile && suppFile), checks: o.checks }, null, 2)); process.exit(o.ok ? 0 : 1); })
    .catch(stop);
}
