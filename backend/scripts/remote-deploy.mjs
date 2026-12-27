#!/usr/bin/env node
// ENGLISH OS — deploy Edge Function `eos-api` lên dự án dev qua Supabase CLI (bundle phía máy chủ, --use-api) (Phase 5B).
//
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs check                       # chỉ đọc: điều kiện trước deploy
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs deploy --confirm <ref>      # GHI: chỉ sau khi người dùng phê duyệt
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke                       # chỉ đọc: /health, /health?deep=1, 401
//   node scripts/remote-deploy.mjs rollback --to 0.1.0 --dry-run                    # cục bộ: dựng + kiểm mã bản cũ, KHÔNG gọi mạng
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs rollback --to 0.1.0 --confirm <ref>   # GHI: quay lại bản cũ, cần phê duyệt
//
// Không đọc/in giá trị secret. Chỉ in TÊN secret. PAT do proxy mạng gắn vào api.supabase.com; CLI nhận một token giữ chỗ
// đúng định dạng (proxy ghi đè header Authorization). Không đặt secret, không đổi Auth, không chạy migration.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION, MIN_DB_VERSION } from '../supabase/functions/_shared/eos/app.js';
import { semverCmp } from '../supabase/functions/_shared/eos/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.supabase.com';
const EXPECTED = { ref: 'jtcpsngwjogwugbesmiu', name: 'english-os-dev', region: 'eu-west-1' };
const SLUG = 'eos-api';
const FN_URL = `https://${EXPECTED.ref}.supabase.co/functions/v1/${SLUG}`;
const REQUIRED_SECRETS = ['EOS_DB_URL', 'EOS_ALLOWED_ORIGINS'];
// Thiếu EOS_DB_CA_CERT không chặn deploy: db.js fail-closed (không kết nối kênh rõ) → /health?deep=1 = 503 cho tới khi đặt.
const CA_SECRET = 'EOS_DB_CA_CERT';
const PLACEHOLDER_TOKEN = 'sbp_' + '0'.repeat(40); // không phải token thật — proxy thay header

const REF = process.env.SUPABASE_PROJECT_REF || EXPECTED.ref;
// IDA-06-002: trước đây ghi cứng 0.2.0 / 10 → chặn deploy ngay sau G1. Bảng này PHẢI khớp central-db/scripts/remote.mjs
// EXPECTED_BY_MIGRATIONS (test backend/tests/wp1_2_ops.test.js kiểm). eos-api 0.1.0 chạy được với các trạng thái này (đã test
// local với DB 12 migration; 0.2.0 với DB 14 migration — 0014 chỉ đổi thân hàm thuần srs_replay); trạng thái lạ (18+, lệch phiên bản) → chặn. eos-api 0.2.0 thêm điều kiện dbStateOkForBackend.
export const DB_STATES = Object.freeze({ 10: '0.2.0', 11: '0.3.0', 12: '0.3.1', 13: '0.3.2', 14: '0.3.3', 15: '0.3.4', 16: '0.3.5', 17: '0.3.6' });
export function dbStateOk(r) {
  return !!r && Object.prototype.hasOwnProperty.call(DB_STATES, r.n) && DB_STATES[r.n] === r.v;
}
// WP4: bản backend sắp deploy (VERSION, đọc từ mã nguồn) cần DB ≥ MIN_DB_VERSION — eos-api 0.2.0 trên DB 10/0.2.0 bị chặn
// (thứ tự phát hành DB 0.3 → backend 0.2). DB 0.3.0/0.3.1 chạy được nhưng route của 0013 trả 503 → cảnh báo không chặn.
export function dbStateOkForBackend(r) {
  return dbStateOk(r) && (r.n < 14 || r.algo === '2') && semverCmp(r.v, MIN_DB_VERSION) >= 0;
}
export const FULL_DB_VERSION = '0.3.6';
// /health của function đang chạy: chấp nhận các bản đã biết (0.1.0 đang chạy trên dev; 0.2.0 sau khi deploy bản này).
export const KNOWN_BACKEND_VERSIONS = Object.freeze(['0.1.0', '0.2.0', VERSION]);
// Bản có thể quay lại. Mã lấy từ Git theo commit ĐÃ DEPLOY và mã băm cây ghim sẵn (không tin nhãn VERSION: nhiều commit cùng ghi 0.1.0).
// dbStates: trạng thái DB được phép. 17/0.3.6 đã kiểm với đúng mã này: docs/phase6/tdr14-evidence/deployed-010-on-036.txt.
export const ROLLBACK_TARGETS = Object.freeze({
  '0.1.0': Object.freeze({ commit: 'fa3f4a4077d9a0d0e5a1c1fafb4a43dcdd42294a', tree: '94b3198bff4207facc7dc6ba57f40dfdcad7feb5', dbStates: DB_STATES }),
});
if (REF !== EXPECTED.ref) die(`Từ chối: project ref "${REF}" không phải dự án dev đã xác nhận (${EXPECTED.ref}).`);

function die(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

async function api(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN || 'proxy-injected'}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* giữ text */ }
  if (!res.ok) {
    const e = new Error(`${method} ${p} → HTTP ${res.status}: ${((json && (json.message || json.error)) || text).toString().slice(0, 300)}`);
    e.status = res.status;
    throw e;
  }
  return json;
}
const ro = (query) => api('POST', `/v1/projects/${REF}/database/query/read-only`, { query, disable_statement_timeout: false });

/** Kết quả một kiểm tra: ok=true đạt, ok=false không đạt (chặn deploy nếu blocking), ok=null không kiểm được (thiếu quyền). */
async function attempt(fn) {
  try { return await fn(); } catch (e) { if (e.status === 401 || e.status === 403) return { ok: null, detail: `không kiểm được (HTTP ${e.status} — token thiếu quyền)` }; throw e; }
}

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`git ${args[0]} thất bại: ${String(r.error?.message || r.stderr).trim().slice(0, 200)}`);
  return r.stdout;
}

/**
 * Dựng thư mục `supabase/` của bản cũ vào thư mục tạm. Đọc thẳng blob của Git nên không bị đổi xuống dòng (autocrlf) và không đụng
 * working tree. Người gọi xoá `dir`. Chỉ cục bộ, không gọi mạng.
 */
export function prepareRollback(version, targets = ROLLBACK_TARGETS) {
  if (!version || !Object.prototype.hasOwnProperty.call(targets, version)) throw new Error(`rollback cần --to <phiên bản>, một trong: ${Object.keys(targets).join(', ')}.`);
  const { commit, tree } = targets[version];
  let actual;
  try { actual = git(['rev-parse', '--verify', `${commit}:backend/supabase`]).toString().trim(); } catch (e) {
    throw new Error(`Không đọc được mã ${version} (commit ${commit.slice(0, 7)}). Bản clone có thể thiếu lịch sử: chạy "git fetch --unshallow". ${e.message}`);
  }
  if (actual !== tree) throw new Error(`Mã ${version} không khớp mã băm đã ghim — không rollback.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-api-rollback-'));
  try {
    const files = [];
    // Đọc theo tree đã kiểm, không theo tên commit; `<tree>` lấy đường dẫn tương đối so với backend/supabase.
    for (const line of git(['ls-tree', '-r', '-z', '--full-tree', tree]).toString().split('\0').filter(Boolean)) {
      const m = /^100(?:644|755) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
      if (!m) throw new Error(`Mục không mong đợi trong mã ${version}: ${line}`);
      const file = path.join(dir, 'supabase', ...m[2].split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, git(['cat-file', 'blob', m[1]]));
      files.push(`supabase/${m[2]}`);
    }
    const found = /export const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(dir, 'supabase/functions/_shared/eos/app.js'), 'utf8'))?.[1];
    if (found !== version) throw new Error(`Mã đã dựng ghi phiên bản ${found}, không phải ${version}.`);
    return { dir, files, commit, tree };
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}

/** `rollback` = { version, dbStates } khi kiểm để quay lại: cấu hình Auth / Data API vẫn in nhưng KHÔNG chặn (không liên quan tới mã, và không được làm chậm khắc phục sự cố). */
async function check(rollback = null) {
  const out = [];
  const add = (name, r, blocking = true) => out.push({ name, blocking, ...r });

  const p = await api('GET', `/v1/projects/${REF}`);
  add('Dự án đúng tên/ref/vùng và ACTIVE_HEALTHY', { ok: p.name === EXPECTED.name && p.region === EXPECTED.region && p.status === 'ACTIVE_HEALTHY', detail: `${p.name} · ${p.region} · ${p.status}` });

  add('Secret bắt buộc đã đặt (chỉ kiểm TÊN)', await attempt(async () => {
    const names = (await api('GET', `/v1/projects/${REF}/secrets`)).map((s) => s.name);
    const missing = REQUIRED_SECRETS.filter((n) => !names.includes(n));
    const eos = names.filter((n) => n.startsWith('EOS_')).sort();
    out.push({ name: `Secret ${CA_SECRET} (TLS xác minh tới pooler)`, blocking: false, ok: names.includes(CA_SECRET),
      detail: names.includes(CA_SECRET) ? 'có' : 'CHƯA có → backend từ chối kết nối DB (fail-closed), /health?deep=1 sẽ 503' });
    return { ok: missing.length === 0, detail: missing.length ? `thiếu: ${missing.join(', ')} · có: ${eos.join(', ') || '(không có EOS_*)'}` : `có: ${eos.join(', ')}` };
  }));

  add('eos_api đăng nhập được, NOINHERIT, không đặc quyền', await attempt(async () => {
    const [r] = await ro(`select rolcanlogin, rolinherit, rolsuper, rolbypassrls, rolcreaterole,
        (select pg_catalog.json_agg(g.rolname order by g.rolname) from pg_catalog.pg_auth_members m join pg_catalog.pg_roles g on g.oid = m.roleid where m.member = r.oid) as member_of
        from pg_catalog.pg_roles r where rolname = 'eos_api'`);
    const ok = r && r.rolcanlogin === true && r.rolinherit === false && !r.rolsuper && !r.rolbypassrls && !r.rolcreaterole && JSON.stringify(r.member_of) === '["authenticated"]';
    return { ok, detail: r ? `login=${r.rolcanlogin} inherit=${r.rolinherit} super=${r.rolsuper} bypassrls=${r.rolbypassrls} member_of=${JSON.stringify(r.member_of)}` : 'không có vai trò eos_api' };
  }));

  add('Migration đã áp là trạng thái tương thích (10/0.2.0, 11/0.3.0, 12/0.3.1, 13/0.3.2, 14/0.3.3, 15/0.3.4, 16/0.3.5 hoặc 17/0.3.6)', await attempt(async () => {
    const [r] = await ro(`select (select value from eos.db_meta where key = 'db_version') as v,
        (select value from eos.db_meta where key = 'srs_algorithm_version') as algo,
        (select count(*)::int from supabase_migrations.eos_migration_checksums) as n`);
    if (rollback) return { ok: !!r && Object.prototype.hasOwnProperty.call(rollback.dbStates, r.n) && rollback.dbStates[r.n] === r.v, detail: `db_version=${r?.v} · checksum=${r?.n} (cho eos-api ${rollback.version})` };
    out.push({ name: `DB đủ cho eos-api ${VERSION} (≥ ${MIN_DB_VERSION})`, blocking: true, ok: dbStateOkForBackend(r),
      detail: `db_version=${r.v}` + (dbStateOkForBackend(r) && semverCmp(r.v, FULL_DB_VERSION) < 0
        ? ` — chưa đủ G1 ${FULL_DB_VERSION} (SRS v2 từ 0.3.3, ổn định xoá từ 0.3.4, khoá xoá ↔ nạp thống nhất từ 0.3.5, hết deadlock nạp ↔ nạp từ 0.3.6)` : '') });
    return { ok: dbStateOk(r), detail: `db_version=${r.v} · checksum=${r.n}` };
  }));

  const auth = await attempt(async () => ({ ok: true, cfg: await api('GET', `/v1/projects/${REF}/config/auth`) }));
  if (auth.cfg) {
    const a = auth.cfg;
    const tok = (k) => String(a[k] || '').includes('{{ .Token }}');
    add('Auth: Email bật, anonymous tắt', { ok: a.external_email_enabled === true && a.external_anonymous_users_enabled === false, detail: `email=${a.external_email_enabled} anonymous=${a.external_anonymous_users_enabled}` }, !rollback);
    add('Auth: Email OTP Length = 6', { ok: a.mailer_otp_length === 6, detail: `mailer_otp_length=${a.mailer_otp_length}` }, !rollback);
    add('Auth: template Magic link + Confirm sign up có {{ .Token }}', { ok: tok('mailer_templates_magic_link_content') && tok('mailer_templates_confirmation_content'), detail: `magic_link=${tok('mailer_templates_magic_link_content')} confirmation=${tok('mailer_templates_confirmation_content')}` }, !rollback);
    add('Auth: SMTP riêng đã cấu hình (chỉ kiểm có/không)', { ok: Boolean(a.smtp_host), detail: a.smtp_host ? `có · giới hạn email/giờ=${a.rate_limit_email_sent}` : 'dùng SMTP mặc định (2 email/giờ)' }, false);
    add('Auth: đăng ký mới (tắt SAU khi tài khoản thử nghiệm đã tạo)', { ok: true, detail: `disable_signup=${a.disable_signup}` }, false);
  } else {
    add('Auth config', auth, !rollback);
  }

  add('Data API không mở schema eos', await attempt(async () => {
    const pg = await api('GET', `/v1/projects/${REF}/postgrest`);
    return { ok: !String(pg.db_schema || '').split(',').map((s) => s.trim()).includes('eos'), detail: pg.db_schema };
  }), !rollback);

  add('Function eos-api hiện tại', await attempt(async () => {
    const fns = await api('GET', `/v1/projects/${REF}/functions`);
    const f = fns.find((x) => x.slug === SLUG);
    return { ok: rollback ? !!f : true, detail: f ? `đã có · version ${f.version} · ${f.status} · verify_jwt=${f.verify_jwt}` : rollback ? 'chưa có — không có gì để quay lại' : 'chưa có (sẽ tạo mới)' };
  }), !!rollback);

  let blockingFail = 0;
  for (const c of out) {
    const mark = c.ok === true ? '✔' : c.ok === false ? '✖' : '⚠';
    if (c.blocking && c.ok !== true) blockingFail++;
    console.log(`${mark} ${c.name}${c.blocking ? '' : ' (không chặn)'}  — ${c.detail}`);
  }
  return blockingFail;
}

async function smoke(versions = KNOWN_BACKEND_VERSIONS) {
  const results = [];
  const h = await fetch(`${FN_URL}/health`);
  const hb = await h.json().catch(() => ({}));
  results.push([`GET /health → 200 ok, version ∈ {${versions.join(', ')}}`, h.status === 200 && hb.status === 'ok' && versions.includes(hb.version), `${h.status} ${JSON.stringify(hb).slice(0, 120)}`]);
  const d = await fetch(`${FN_URL}/health?deep=1`);
  const db = await d.json().catch(() => ({}));
  results.push(['GET /health?deep=1 → database ok (eos_api qua pooler + TLS ghim CA)', d.status === 200 && db.database === 'ok', `${d.status} ${JSON.stringify(db).slice(0, 160)}`]);
  const me = await fetch(`${FN_URL}/v1/me`);
  results.push(['GET /v1/me không token → 401', me.status === 401, String(me.status)]);
  const bad = await fetch(`${FN_URL}/v1/me`, { headers: { authorization: 'Bearer not-a-jwt' } });
  results.push(['GET /v1/me token sai → 401', bad.status === 401, String(bad.status)]);
  const pre = await fetch(`${FN_URL}/v1/me`, { method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:8787', 'access-control-request-method': 'GET' } });
  results.push(['CORS preflight từ http://127.0.0.1:8787 được cho phép', pre.headers.get('access-control-allow-origin') === 'http://127.0.0.1:8787', `${pre.status} allow-origin=${pre.headers.get('access-control-allow-origin')}`]);
  let fail = 0;
  for (const [n, ok, det] of results) { if (!ok) fail++; console.log(`${ok ? '✔' : '✖'} ${n}  — ${det}`); }
  return fail;
}

async function deploy(confirm) {
  if (confirm !== EXPECTED.ref) die(`deploy cần --confirm ${EXPECTED.ref} (phê duyệt rõ ràng của người dùng).`);
  const blocking = await check();
  if (blocking) die(`${blocking} điều kiện trước deploy chưa đạt — không deploy.`);
  await release(ROOT, [VERSION]);
  console.log('✔ Deploy và smoke đạt.');
}

/** Gửi mã trong `workdir` lên function rồi kiểm: verify_jwt, chờ đúng phiên bản mới (bản cũ còn trả 200 một lúc sau deploy), smoke. */
async function release(workdir, versions) {
  const cli = process.env.SUPABASE_CLI || 'supabase';
  const args = ['functions', 'deploy', SLUG, `--remote=${EXPECTED.ref}`, '--use-api', '--no-verify-jwt', '--yes', '--workdir', workdir];
  console.log(`→ ${path.basename(cli)} ${args.join(' ')}`);
  const r = spawnSync(cli, args, { stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: PLACEHOLDER_TOKEN } });
  if (r.status !== 0) throw new Error(`CLI deploy thất bại (${r.error ? r.error.message : `exit ${r.status}`}).`);
  const f = await api('GET', `/v1/projects/${REF}/functions/${SLUG}`);
  console.log(`Function: ${f.slug} · version ${f.version} · ${f.status} · verify_jwt=${f.verify_jwt}`);
  if (f.verify_jwt !== false) throw new Error('verify_jwt phải là false (JWT được xác minh trong hàm).');
  for (let i = 0; i < 20; i++) {
    if (versions.includes(await liveVersion())) break;
    await new Promise((res) => setTimeout(res, 3000));
  }
  const fail = await smoke(versions);
  if (fail) throw new Error(`${fail} kiểm tra sau deploy thất bại.`);
}

async function liveVersion() {
  try { return (await (await fetch(`${FN_URL}/health`)).json()).version ?? null; } catch { return null; }
}

async function rollback(version, { confirm, dryRun }) {
  if (!dryRun && confirm !== EXPECTED.ref) throw new Error(`rollback cần --confirm ${EXPECTED.ref} (phê duyệt rõ ràng của người dùng), hoặc --dry-run.`);
  const p = prepareRollback(version);
  try {
    console.log(`Mã eos-api ${version}: commit ${p.commit.slice(0, 7)}, ${p.files.length} file, khớp mã băm đã ghim.`);
    if (dryRun) {
      console.log('✔ Dry-run đạt: đã dựng được mã bản cũ. Chưa gọi mạng, chưa kiểm điều kiện trên dự án, chưa deploy.');
      return;
    }
    const blocking = await check({ version, dbStates: ROLLBACK_TARGETS[version].dbStates });
    if (blocking) throw new Error(`${blocking} điều kiện chặn chưa đạt — không rollback.`);
    const live = await liveVersion();
    if (live === version) throw new Error(`Function đang chạy đã là ${version} — không có gì để quay lại.`);
    console.log(`Quay lại: ${live ?? 'không đọc được phiên bản'} → ${version}. Chỉ đổi mã function; không đổi database, secret hay dữ liệu.`);
    await release(p.dir, [version]);
    console.log(`✔ Đã quay lại ${version}, smoke đạt.`);
  } finally { fs.rmSync(p.dir, { recursive: true, force: true }); }
}

/** Chạy trực tiếp? So đường dẫn THẬT (OPS-F02): qua symlink/junction hay khác hoa-thường trên Windows trước đây thoát im lặng mã 0. */
export function isMain(argv1 = process.argv[1]) {
  if (!argv1) return false;
  const real = (p) => { try { p = fs.realpathSync.native(p); } catch { /* giữ nguyên */ } return process.platform === 'win32' ? p.toLowerCase() : p; };
  return real(fileURLToPath(import.meta.url)) === real(path.resolve(argv1));
}
if (isMain()) main();

function main() {
const [cmd, ...rest] = process.argv.slice(2);
const arg = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
const run = {
  check: async () => { const n = await check(); if (n) die(`${n} điều kiện chặn chưa đạt.`); console.log('✔ Đủ điều kiện deploy.'); },
  smoke: async () => { const n = await smoke(); if (n) die(`${n} kiểm tra thất bại.`); console.log('✔ Smoke đạt.'); },
  deploy: () => deploy(arg('--confirm')),
  rollback: () => rollback(arg('--to'), { confirm: arg('--confirm'), dryRun: rest.includes('--dry-run') }),
}[cmd];
if (!run) die('Dùng: check | smoke | deploy --confirm <ref> | rollback --to <phiên bản> (--dry-run | --confirm <ref>)');
run().catch((e) => die(e.message));
}
