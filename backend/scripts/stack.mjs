// Dựng stack CỤC BỘ cho backend (chỉ dữ liệu tổng hợp, chỉ 127.0.0.1):
//   Postgres  : container supabase/postgres:17.12.0.006 sẵn có (eosdb, 127.0.0.1:54322), database eos_stack
//   Auth      : GoTrue thật supabase/gotrue:v2.199.0 (container eos-gotrue, 127.0.0.1:9999), khoá ký ES256 sinh cục bộ
//   Email     : SMTP giả (scripts/smtp-sink.mjs, 127.0.0.1:2500) — ghi mã OTP vào .local/mail
//   Migration : 10 migration của central-db áp lên eos_stack (schema auth THẬT của GoTrue, KHÔNG dùng shim)
//   Vai trò   : eos_api_local (LOGIN, NOINHERIT) là thành viên eos_api — vì vai trò là toàn cụm, eos_api giữ NOLOGIN như migration
// Dùng: node scripts/stack.mjs up | down | env
// Mật khẩu ở đây là mật khẩu CỤC BỘ dùng-một-lần cho container test, không phải bí mật thật.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import pg from 'pg';
import { generateKeyPair, exportJWK, SignJWT, importJWK } from 'jose';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LOCAL = path.join(ROOT, '.local');
const CENTRAL = path.resolve(ROOT, '..', 'central-db');
const PG_HOST = '127.0.0.1';
const PG_PORT = 54322;
const STACK_DB = 'eos_stack';
const SUPER_URL = `postgresql://supabase_admin:postgres@${PG_HOST}:${PG_PORT}/postgres`;
const GOTRUE_IMAGE = 'supabase/gotrue:v2.199.0';
const GATEWAY = 'http://127.0.0.1:54321';
const API_LOCAL_PASSWORD = 'eos-api-local-only';
const JWK_FILE = path.join(LOCAL, 'jwk.json');

const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });

async function withPg(url, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

async function ensureKey() {
  fs.mkdirSync(LOCAL, { recursive: true });
  if (fs.existsSync(JWK_FILE)) return JSON.parse(fs.readFileSync(JWK_FILE, 'utf8'));
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(privateKey)), kid: 'eos-local-es256', alg: 'ES256', use: 'sig', key_ops: ['sign', 'verify'] };
  fs.writeFileSync(JWK_FILE, JSON.stringify(jwk), { mode: 0o600 });
  return jwk;
}

// JWT service_role CỤC BỘ (ký bằng khoá cục bộ) — chỉ cho Admin API của GoTrue cục bộ trong test.
export async function localServiceKey() {
  const jwk = JSON.parse(fs.readFileSync(JWK_FILE, 'utf8'));
  const key = await importJWK({ ...jwk, key_ops: undefined, use: undefined }, 'ES256');
  return new SignJWT({ role: 'service_role' }).setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'JWT' })
    .setIssuer(`${GATEWAY}/auth/v1`).setIssuedAt().setExpirationTime('2h').sign(key);
}

export function readStackEnv() {
  return {
    SUPABASE_URL: GATEWAY,
    EOS_DB_URL: `postgresql://eos_api_local:${API_LOCAL_PASSWORD}@${PG_HOST}:${PG_PORT}/${STACK_DB}`,
    EOS_ALLOWED_ORIGINS: 'http://localhost:8787',
  };
}

async function up() {
  if (sh('docker', ['start', 'eosdb']).status !== 0) throw new Error('Không khởi động được container eosdb');
  for (let i = 0; i < 60; i++) {
    try { await withPg(SUPER_URL, (c) => c.query('select 1')); break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  await withPg(SUPER_URL, async (c) => {
    if (!(await c.query('select 1 from pg_database where datname = $1', [STACK_DB])).rowCount) await c.query(`create database ${STACK_DB} owner postgres`);
    await c.query(`alter role supabase_auth_admin with login password 'postgres'`);
  });
  await withPg(SUPER_URL.replace('/postgres', `/${STACK_DB}`), async (c) => {
    // Mô phỏng quyền mà image supabase/postgres cấp cho schema auth ở database "postgres" (đã đối chiếu catalog của image):
    // schema auth thuộc supabase_admin; postgres có quyền trên bảng auth.* (để FK eos.profiles → auth.users hoạt động).
    await c.query('create schema if not exists auth authorization supabase_admin');
    await c.query('grant usage, create on schema auth to supabase_auth_admin');
    await c.query('grant usage on schema auth to anon, authenticated, service_role, postgres');
    await c.query('alter default privileges for role supabase_auth_admin in schema auth grant all on tables to postgres');
    await c.query('alter default privileges for role supabase_auth_admin in schema auth grant all on sequences to postgres');
    await c.query('grant all on all tables in schema auth to postgres');
    await c.query('grant create on database eos_stack to supabase_auth_admin');
  });
  const jwk = await ensureKey();
  const pub = { ...jwk };

  // SMTP giả (tách tiến trình).
  const pidFile = path.join(LOCAL, 'smtp-sink.pid');
  const running = fs.existsSync(pidFile) && sh('kill', ['-0', fs.readFileSync(pidFile, 'utf8').trim()]).status === 0;
  if (!running) {
    const out = fs.openSync(path.join(LOCAL, 'smtp-sink.log'), 'a');
    const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'smtp-sink.mjs')], { detached: true, stdio: ['ignore', out, out] });
    p.unref();
    fs.writeFileSync(pidFile, String(p.pid));
  }

  // GoTrue.
  const state = sh('docker', ['inspect', '-f', '{{.State.Running}} {{.Config.Image}}', 'eos-gotrue']).stdout.trim();
  const env = {
    PORT: '9999', GOTRUE_API_HOST: '127.0.0.1', API_EXTERNAL_URL: `${GATEWAY}/auth/v1`,
    GOTRUE_DB_DRIVER: 'postgres', GOTRUE_DB_DATABASE_URL: `postgres://supabase_auth_admin:postgres@${PG_HOST}:${PG_PORT}/${STACK_DB}?search_path=auth`,
    GOTRUE_SITE_URL: 'http://localhost:8787', GOTRUE_JWT_ISSUER: `${GATEWAY}/auth/v1`, GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_EXP: '3600',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_JWT_SECRET: 'local-dev-hs256-secret-not-used-for-signing-0123456789', GOTRUE_JWT_KEYS: JSON.stringify([pub]),
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_DISABLE_SIGNUP: 'false', GOTRUE_MAILER_AUTOCONFIRM: 'false',
    GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: 'false',
    GOTRUE_SMTP_HOST: '127.0.0.1', GOTRUE_SMTP_PORT: '2500', GOTRUE_SMTP_ADMIN_EMAIL: 'no-reply@eos.local', GOTRUE_SMTP_MAX_FREQUENCY: '1s',
    GOTRUE_MAILER_TEMPLATES_MAGIC_LINK: 'http://127.0.0.1:2501/magic_link.html', GOTRUE_MAILER_TEMPLATES_CONFIRMATION: 'http://127.0.0.1:2501/confirmation.html',
    GOTRUE_MAILER_OTP_EXP: '3600', GOTRUE_MAILER_OTP_LENGTH: '6',
    GOTRUE_RATE_LIMIT_EMAIL_SENT: '100000', GOTRUE_RATE_LIMIT_TOKEN_REFRESH: '100000', GOTRUE_RATE_LIMIT_VERIFY: '100000', GOTRUE_RATE_LIMIT_OTP: '100000',
    GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED: 'true', GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL: '10',
  };
  if (state !== `true ${GOTRUE_IMAGE}` || process.argv.includes('--recreate')) {
    sh('docker', ['rm', '-f', 'eos-gotrue']);
    const args = ['run', '-d', '--name', 'eos-gotrue', '--network', 'host'];
    for (const [k, v] of Object.entries(env)) args.push('-e', `${k}=${v}`);
    args.push(GOTRUE_IMAGE, 'auth');
    const r = sh('docker', args);
    if (r.status !== 0) throw new Error('Không chạy được GoTrue: ' + r.stderr.slice(0, 300));
  }
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch('http://127.0.0.1:9999/health')).ok) break; } catch { /* chờ */ }
    await new Promise((r) => setTimeout(r, 1000));
  }

  // Migration central-db lên eos_stack (runner kiểm checksum; KHÔNG áp shim).
  const mig = sh(process.execPath, [path.join(CENTRAL, 'scripts', 'db.mjs'), 'migrate', '--db', STACK_DB], {
    cwd: CENTRAL, env: { ...process.env, EOS_DB_ADMIN_URL: `postgresql://postgres:postgres@${PG_HOST}:${PG_PORT}/postgres` },
  });
  process.stdout.write(mig.stdout);
  if (mig.status !== 0) throw new Error('Migration thất bại: ' + mig.stderr.slice(0, 500));

  await withPg(SUPER_URL, async (c) => {
    if (!(await c.query(`select 1 from pg_roles where rolname = 'eos_api_local'`)).rowCount) {
      await c.query(`create role eos_api_local login noinherit password '${API_LOCAL_PASSWORD}'`);
    }
    await c.query('grant eos_api to eos_api_local');
    await c.query(`grant connect on database ${STACK_DB} to eos_api_local`);
  });
  console.log('Stack cục bộ sẵn sàng. Chạy cổng: node scripts/gateway.mjs  (http://127.0.0.1:54321)');
}

async function down() {
  sh('docker', ['rm', '-f', 'eos-gotrue']);
  const pidFile = path.join(LOCAL, 'smtp-sink.pid');
  if (fs.existsSync(pidFile)) { sh('kill', [fs.readFileSync(pidFile, 'utf8').trim()]); fs.rmSync(pidFile); }
  console.log('Đã dừng GoTrue và SMTP giả (database eos_stack giữ nguyên; xoá bằng tay nếu cần).');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2];
  if (cmd === 'up') await up();
  else if (cmd === 'down') await down();
  else if (cmd === 'env') console.log(Object.entries(readStackEnv()).map(([k, v]) => `${k}=${v}`).join('\n'));
  else console.log('Dùng: node scripts/stack.mjs up [--recreate] | down | env');
}
