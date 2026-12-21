#!/usr/bin/env node
// ENGLISH OS — deploy Edge Function `eos-api` lên dự án dev qua Supabase CLI (bundle phía máy chủ, --use-api) (Phase 5B).
//
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs check                       # chỉ đọc: điều kiện trước deploy
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs deploy --confirm <ref>      # GHI: chỉ sau khi người dùng phê duyệt
//   NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke                       # chỉ đọc: /health, /health?deep=1, 401
//
// Không đọc/in giá trị secret. Chỉ in TÊN secret. PAT do proxy mạng gắn vào api.supabase.com; CLI nhận một token giữ chỗ
// đúng định dạng (proxy ghi đè header Authorization). Không đặt secret, không đổi Auth, không chạy migration.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
// local với DB 12 migration; 0.2.0 với DB 14 và 15 migration — 0014 chỉ đổi thân hàm thuần srs_replay; 0015 chỉ đổi thân hàm, cùng chữ ký);
// trạng thái lạ (16+, lệch phiên bản) → chặn. eos-api 0.2.0 thêm điều kiện dbStateOkForBackend.
export const DB_STATES = Object.freeze({ 10: '0.2.0', 11: '0.3.0', 12: '0.3.1', 13: '0.3.2', 14: '0.3.3', 15: '0.3.4' });
export function dbStateOk(r) {
  return !!r && Object.prototype.hasOwnProperty.call(DB_STATES, r.n) && DB_STATES[r.n] === r.v;
}
// G1-F-04: db_meta srs_algorithm_version phải = '2' từ 0014 trở đi và VẮNG trước 0014 (= remote.mjs EXPECTED_BY_MIGRATIONS.srsAlgorithm).
export function srsStateOk(r) {
  return !!r && dbStateOk(r) && (r.s ?? null) === (r.n >= 14 ? '2' : null);
}
// WP4: bản backend sắp deploy (VERSION, đọc từ mã nguồn) cần DB ≥ MIN_DB_VERSION — eos-api 0.2.0 trên DB 10/0.2.0 bị chặn
// (thứ tự phát hành DB 0.3 → backend 0.2). DB 0.3.0/0.3.1 chạy được nhưng route của 0013 trả 503 → cảnh báo không chặn.
export function dbStateOkForBackend(r) {
  return dbStateOk(r) && semverCmp(r.v, MIN_DB_VERSION) >= 0;
}
// ROUTES_DB_VERSION: mọi route của eos-api 0.2.0 chạy được (0013). FULL_DB_VERSION: đích của gói G1 (0011–0015, G1-F-04) — thấp hơn
// vẫn deploy được nhưng thiếu bản sửa G1 Stabilization (khoá xoá ↔ đồng bộ, xoá khi chưa có hồ sơ) → cảnh báo, không chặn.
export const ROUTES_DB_VERSION = '0.3.2';
export const FULL_DB_VERSION = '0.3.4';
// /health của function đang chạy: chấp nhận các bản đã biết (0.1.0 đang chạy trên dev; 0.2.0 sau khi deploy bản này).
export const KNOWN_BACKEND_VERSIONS = Object.freeze(['0.1.0', VERSION]);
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

async function check() {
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

  add('Migration đã áp là trạng thái tương thích (10/0.2.0, 11/0.3.0, 12/0.3.1, 13/0.3.2, 14/0.3.3 hoặc 15/0.3.4) và đúng thuật toán SRS', await attempt(async () => {
    const [r] = await ro(`select (select value from eos.db_meta where key = 'db_version') as v,
        (select value from eos.db_meta where key = 'srs_algorithm_version') as s,
        (select count(*)::int from supabase_migrations.eos_migration_checksums) as n`);
    out.push({ name: `DB đủ cho eos-api ${VERSION} (≥ ${MIN_DB_VERSION})`, blocking: true, ok: dbStateOkForBackend(r),
      detail: `db_version=${r.v}` + (dbStateOkForBackend(r) && semverCmp(r.v, ROUTES_DB_VERSION) < 0
        ? ` — chạy được, nhưng route cần ${ROUTES_DB_VERSION} (kéo nhật ký ôn, xoá kiến thức theo bộ lọc) sẽ trả 503 db_version_unsupported` : '')
        + (dbStateOkForBackend(r) && semverCmp(r.v, FULL_DB_VERSION) < 0
          ? ` — CẢNH BÁO: chưa ở bản G1 đầy đủ ${FULL_DB_VERSION} (thiếu bản sửa G1 Stabilization 0015)` : '') });
    return { ok: dbStateOk(r) && srsStateOk(r), detail: `db_version=${r.v} · checksum=${r.n} · srs_algorithm_version=${r.s ?? '—'}` };
  }));

  const auth = await attempt(async () => ({ ok: true, cfg: await api('GET', `/v1/projects/${REF}/config/auth`) }));
  if (auth.cfg) {
    const a = auth.cfg;
    const tok = (k) => String(a[k] || '').includes('{{ .Token }}');
    add('Auth: Email bật, anonymous tắt', { ok: a.external_email_enabled === true && a.external_anonymous_users_enabled === false, detail: `email=${a.external_email_enabled} anonymous=${a.external_anonymous_users_enabled}` });
    add('Auth: Email OTP Length = 6', { ok: a.mailer_otp_length === 6, detail: `mailer_otp_length=${a.mailer_otp_length}` });
    add('Auth: template Magic link + Confirm sign up có {{ .Token }}', { ok: tok('mailer_templates_magic_link_content') && tok('mailer_templates_confirmation_content'), detail: `magic_link=${tok('mailer_templates_magic_link_content')} confirmation=${tok('mailer_templates_confirmation_content')}` });
    add('Auth: SMTP riêng đã cấu hình (chỉ kiểm có/không)', { ok: Boolean(a.smtp_host), detail: a.smtp_host ? `có · giới hạn email/giờ=${a.rate_limit_email_sent}` : 'dùng SMTP mặc định (2 email/giờ)' }, false);
    add('Auth: đăng ký mới (tắt SAU khi tài khoản thử nghiệm đã tạo)', { ok: true, detail: `disable_signup=${a.disable_signup}` }, false);
  } else {
    add('Auth config', auth);
  }

  add('Data API không mở schema eos', await attempt(async () => {
    const pg = await api('GET', `/v1/projects/${REF}/postgrest`);
    return { ok: !String(pg.db_schema || '').split(',').map((s) => s.trim()).includes('eos'), detail: pg.db_schema };
  }));

  add('Function eos-api hiện tại', await attempt(async () => {
    const fns = await api('GET', `/v1/projects/${REF}/functions`);
    const f = fns.find((x) => x.slug === SLUG);
    return { ok: true, detail: f ? `đã có · version ${f.version} · ${f.status} · verify_jwt=${f.verify_jwt}` : 'chưa có (sẽ tạo mới)' };
  }), false);

  let blockingFail = 0;
  for (const c of out) {
    const mark = c.ok === true ? '✔' : c.ok === false ? '✖' : '⚠';
    if (c.blocking && c.ok !== true) blockingFail++;
    console.log(`${mark} ${c.name}${c.blocking ? '' : ' (không chặn)'}  — ${c.detail}`);
  }
  return blockingFail;
}

async function smoke() {
  const results = [];
  const h = await fetch(`${FN_URL}/health`);
  const hb = await h.json().catch(() => ({}));
  results.push([`GET /health → 200 ok, version ∈ {${KNOWN_BACKEND_VERSIONS.join(', ')}}`, h.status === 200 && hb.status === 'ok' && KNOWN_BACKEND_VERSIONS.includes(hb.version), `${h.status} ${JSON.stringify(hb).slice(0, 120)}`]);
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
  const cli = process.env.SUPABASE_CLI || 'supabase';
  const args = ['functions', 'deploy', SLUG, `--remote=${EXPECTED.ref}`, '--use-api', '--no-verify-jwt', '--yes', '--workdir', ROOT];
  console.log(`→ ${path.basename(cli)} ${args.join(' ')}`);
  const r = spawnSync(cli, args, { stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: PLACEHOLDER_TOKEN } });
  if (r.status !== 0) die(`CLI deploy thất bại (exit ${r.status}).`);
  const f = await api('GET', `/v1/projects/${REF}/functions/${SLUG}`);
  console.log(`Function: ${f.slug} · version ${f.version} · ${f.status} · verify_jwt=${f.verify_jwt}`);
  if (f.verify_jwt !== false) die('verify_jwt phải là false (JWT được xác minh trong hàm).');
  for (let i = 0; i < 20; i++) {
    const h = await fetch(`${FN_URL}/health`).catch(() => null);
    if (h && h.status === 200) break;
    await new Promise((res) => setTimeout(res, 3000));
  }
  const fail = await smoke();
  if (fail) die(`${fail} kiểm tra sau deploy thất bại.`);
  console.log('✔ Deploy và smoke đạt.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();

function main() {
const [cmd, ...rest] = process.argv.slice(2);
const arg = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
const run = {
  check: async () => { const n = await check(); if (n) die(`${n} điều kiện chặn chưa đạt.`); console.log('✔ Đủ điều kiện deploy.'); },
  smoke: async () => { const n = await smoke(); if (n) die(`${n} kiểm tra thất bại.`); console.log('✔ Smoke đạt.'); },
  deploy: () => deploy(arg('--confirm')),
}[cmd];
if (!run) die('Dùng: check | smoke | deploy --confirm <ref>');
run().catch((e) => die(e.message));
}
