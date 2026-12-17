// Nhóm TLS — kết nối DB qua TLS với CA riêng (giống pooler Supabase, CA không có trong kho CA công khai).
// Dựng Postgres TLS dùng-một-lần (postgres:17-alpine) + CA/chứng chỉ tự sinh bằng openssl; không dùng mạng ngoài.
// TLS3 chạy ĐÚNG mã eos-api trong supabase/edge-runtime (Deno) để kiểm hành vi node:tls của Deno.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { connectionConfig, normalizePem, createDb } from '../supabase/functions/_shared/eos/db.js';
import { ROOT } from './helpers.js';

const IMAGE = 'postgres:17-alpine';
const EDGE = 'supabase/edge-runtime:v1.82.0';
const NAME = 'eos-tls-test';
const PORT = 54398;
const EDGE_PORT = 9011;
const PW = 'tls-test-only';
const BASE = `postgresql://postgres:${PW}@127.0.0.1:${PORT}/postgres`;
let dir;
let ca;
let otherCa;

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr || r.stdout}`);
  return r.stdout;
}

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-tls-'));
  const o = (...a) => sh('openssl', a, { cwd: dir });
  o('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=EOS Test Root CA', '-keyout', 'ca.key', '-out', 'ca.crt');
  o('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=eos-tls', '-keyout', 'server.key', '-out', 'server.csr');
  fs.writeFileSync(path.join(dir, 'ext.cnf'), 'subjectAltName=DNS:localhost,IP:127.0.0.1\n');
  o('x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', 'ext.cnf', '-out', 'server.crt');
  o('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=Other CA', '-keyout', 'other.key', '-out', 'other.crt');
  fs.chmodSync(dir, 0o755); // mkdtemp tạo 0700 — tiến trình postgres trong container cần đọc được chứng chỉ
  for (const f of ['server.crt', 'server.key', 'ca.crt']) fs.chmodSync(path.join(dir, f), 0o644);
  ca = fs.readFileSync(path.join(dir, 'ca.crt'), 'utf8');
  otherCa = fs.readFileSync(path.join(dir, 'other.crt'), 'utf8');
  spawnSync('docker', ['rm', '-f', NAME]);
  sh('docker', ['run', '-d', '--name', NAME, '-p', `127.0.0.1:${PORT}:5432`, '-e', `POSTGRES_PASSWORD=${PW}`, '-v', `${dir}:/certs:ro`, IMAGE, 'sh', '-c',
    'cp /certs/server.key /tmp/k && chown postgres /tmp/k && chmod 600 /tmp/k && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/certs/server.crt -c ssl_key_file=/tmp/k']);
  let last;
  for (let i = 0; i < 120; i++) {
    const c = new pg.Client({ connectionString: BASE, ssl: { ca } });
    try { await c.connect(); await c.end(); return; } catch (e) { last = e; await c.end().catch(() => {}); await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error(`Postgres TLS không khởi động: ${last?.message}\n${spawnSync('docker', ['logs', NAME], { encoding: 'utf8' }).stderr.slice(-800)}`);
});

test.after(() => {
  spawnSync('docker', ['rm', '-f', NAME]);
  spawnSync('docker', ['rm', '-f', 'eos-edge-tls']);
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

async function sslOf(cfg) {
  const c = new pg.Client(cfg);
  try {
    await c.connect();
    return (await c.query('select ssl from pg_stat_ssl where pid = pg_backend_pid()')).rows[0].ssl;
  } finally {
    await c.end().catch(() => {});
  }
}

test('TLS1: connectionConfig/normalizePem — bỏ tham số TLS trong URL khi ghim CA; PEM một dòng "\\n" và CRLF; từ chối không phải PEM', () => {
  const cfg = connectionConfig('postgresql://u:p@h.example:6543/postgres?sslmode=require&uselibpqcompat=true&application_name=x', ca);
  const u = new URL(cfg.connectionString);
  assert.equal(u.searchParams.get('sslmode'), null);
  assert.equal(u.searchParams.get('uselibpqcompat'), null);
  assert.equal(u.searchParams.get('application_name'), 'x');
  assert.equal(cfg.ssl.rejectUnauthorized, true);
  assert.equal(cfg.ssl.ca, ca.trim() + '\n');
  assert.equal(normalizePem(ca.trim().replace(/\n/g, '\\n')), ca.trim() + '\n');
  assert.equal(normalizePem(ca.replace(/\n/g, '\r\n')), ca.trim() + '\n');
  assert.throws(() => normalizePem('không phải chứng chỉ'), /không phải chứng chỉ PEM/);
  assert.deepEqual(connectionConfig('postgresql://u:p@127.0.0.1/postgres?sslmode=require'), { connectionString: 'postgresql://u:p@127.0.0.1/postgres?sslmode=require' }); // loopback không CA: giữ nguyên URL (máy chủ từ xa: TLS4)
});

test('TLS2: Node — sslmode=require (pg 8) bị từ chối với CA riêng; ghim đúng CA → TLS; ghim sai CA → từ chối', async () => {
  await assert.rejects(sslOf({ connectionString: `${BASE}?sslmode=require` }), /verify|certificate/i);
  assert.equal(await sslOf(connectionConfig(`${BASE}?sslmode=require`, ca)), true);
  await assert.rejects(sslOf(connectionConfig(BASE, otherCa)), /verify|certificate/i);
  const db = createDb({ connectionString: `${BASE}?sslmode=require`, caCert: ca.trim().replace(/\n/g, '\\n') });
  try { await db.ping(); } finally { await db.end(); }
});

test('TLS3: Deno edge-runtime chạy mã eos-api — /health?deep=1 với EOS_DB_CA_CERT → database ok; không ghim CA → 503', async () => {
  const run = async (extraEnv) => {
    spawnSync('docker', ['rm', '-f', 'eos-edge-tls']);
    const env = { SUPABASE_URL: 'http://127.0.0.1:54321', EOS_DB_URL: `${BASE}?sslmode=require`, EOS_ALLOWED_ORIGINS: 'http://localhost:8787', NO_PROXY: '127.0.0.1,localhost', ...extraEnv };
    const args = ['run', '-d', '--name', 'eos-edge-tls', '--network', 'host', '-v', `${path.join(ROOT, 'supabase', 'functions')}:/home/deno/functions:ro`];
    const sysCa = process.env.SSL_CERT_FILE && fs.existsSync(process.env.SSL_CERT_FILE) ? process.env.SSL_CERT_FILE : null;
    if (sysCa) { args.push('-v', `${sysCa}:/certs/ca.crt:ro`); env.DENO_CERT = '/certs/ca.crt'; }
    if (process.env.HTTPS_PROXY) env.HTTPS_PROXY = process.env.HTTPS_PROXY;
    for (const [k, v] of Object.entries(env)) args.push('-e', `${k}=${v}`);
    args.push(EDGE, 'start', '--main-service', '/home/deno/functions/eos-api', '-p', String(EDGE_PORT), '-i', '127.0.0.1');
    sh('docker', args);
    for (let i = 0; i < 120; i++) {
      try {
        const h = await fetch(`http://127.0.0.1:${EDGE_PORT}/health`);
        if (h.ok) {
          const d = await fetch(`http://127.0.0.1:${EDGE_PORT}/health?deep=1`);
          return { status: d.status, body: await d.json() };
        }
      } catch { /* đang khởi động */ }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('edge-runtime không phản hồi: ' + spawnSync('docker', ['logs', 'eos-edge-tls'], { encoding: 'utf8' }).stderr.slice(-1500));
  };
  const pinned = await run({ EOS_DB_CA_CERT: ca.trim().replace(/\n/g, '\\n') });
  assert.equal(pinned.status, 200, JSON.stringify(pinned.body));
  assert.equal(pinned.body.database, 'ok');
  const unpinned = await run({});
  assert.equal(unpinned.status, 503);
});

test('TLS4: fail-closed — máy chủ từ xa không có CA ghim/verify-full → không kết nối (không lộ mật khẩu qua kênh rõ); /health nông vẫn chạy', async () => {
  for (const u of ['postgresql://eos_api.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
    'postgresql://eos_api.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require',
    'postgresql://eos_api.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=disable']) {
    assert.throws(() => connectionConfig(u), /EOS_DB_CA_CERT/);
  }
  assert.deepEqual(connectionConfig('postgresql://u:p@db.example.com:5432/postgres?sslmode=verify-full'),
    { connectionString: 'postgresql://u:p@db.example.com:5432/postgres?sslmode=verify-full' });
  assert.equal(connectionConfig(`${BASE}`).connectionString, BASE); // loopback: giữ hành vi cũ (stack cục bộ)
  const db = createDb({ connectionString: 'postgresql://eos_api.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres' });
  await assert.rejects(db.ping(), /EOS_DB_CA_CERT/);
  await assert.rejects(db.withUser({ sub: '00000000-0000-4000-8000-000000000001' }, async () => 1), /EOS_DB_CA_CERT/);
  await db.end();
});
