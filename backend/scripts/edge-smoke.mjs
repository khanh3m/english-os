// Smoke test: chạy ĐÚNG mã eos-api trong supabase/edge-runtime (Deno) — cục bộ, không phải cloud.
// Auth/JWKS qua cổng cục bộ (Node) ở 54321; DB = eos_stack. Yêu cầu `node scripts/stack.mjs up`.
import { VERSION } from '../supabase/functions/_shared/eos/app.js';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { gateway, signIn, readyUser, uuid, event } from '../tests/helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IMAGE = 'supabase/edge-runtime:v1.82.0';
const PORT = 9010;
const env = {
  SUPABASE_URL: 'http://127.0.0.1:54321',
  EOS_DB_URL: 'postgresql://eos_api_local:eos-api-local-only@127.0.0.1:54322/eos_stack',
  EOS_ALLOWED_ORIGINS: 'http://localhost:8787',
  HTTPS_PROXY: process.env.HTTPS_PROXY || '', NO_PROXY: '127.0.0.1,localhost', DENO_CERT: '/certs/ca.crt',
};
const ca = process.env.SSL_CERT_FILE && fs.existsSync(process.env.SSL_CERT_FILE) ? process.env.SSL_CERT_FILE : null;
const g = await gateway();
const out = { image: IMAGE, results: [] };
let ok = true;
spawnSync('docker', ['rm', '-f', 'eos-edge-smoke']);
try {
  const args = ['run', '-d', '--name', 'eos-edge-smoke', '--network', 'host', '-v', `${path.join(ROOT, 'supabase', 'functions')}:/home/deno/functions:ro`];
  if (ca) args.push('-v', `${ca}:/certs/ca.crt:ro`);
  for (const [k, v] of Object.entries(env)) if (v) args.push('-e', `${k}=${v}`);
  args.push(IMAGE, 'start', '--main-service', '/home/deno/functions/eos-api', '-p', String(PORT), '-i', '127.0.0.1');
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  const base = `http://127.0.0.1:${PORT}`;
  let health = null;
  for (let i = 0; i < 90 && !health; i++) {
    try { const h = await fetch(`${base}/health`); if (h.ok) health = await h.json(); } catch { /* chờ khởi động + tải npm */ }
    if (!health) await new Promise((res) => setTimeout(res, 1000));
  }
  if (!health) throw new Error('edge-runtime không phản hồi:\n' + spawnSync('docker', ['logs', 'eos-edge-smoke'], { encoding: 'utf8' }).stderr.slice(-2000));
  const u = await readyUser(g.url);
  const call = async (m, p, b, token = u.token) => {
    const res = await fetch(base + p, { method: m, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return { status: res.status, body: await res.json() };
  };
  const checks = [
    ['GET /health', health.status === 'ok' && health.version === VERSION],
    ['GET /v1/me (JWT ES256 qua JWKS)', (await call('GET', '/v1/me')).body.userId === u.userId],
    ['GET /v1/me không token → 401', (await fetch(base + '/v1/me')).status === 401],
    ['POST /v1/sync/events → ack', await (async () => { const e = event(uuid(), 1); const r = await call('POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [e] }); return r.status === 200 && r.body.acked[0] === e.eventId; })()],
    ['đường dẫn có tiền tố /eos-api', (await fetch(base + '/eos-api/health')).status === 200],
    ['GET /v1/sync/status', (await call('GET', `/v1/sync/status?deviceId=${u.deviceId}`)).body.serverCounts.events === 1],
    ['body quá lớn → 413', (await fetch(base + '/v1/sync/events', { method: 'POST', headers: { authorization: `Bearer ${u.token}`, 'content-type': 'application/json' }, body: 'x'.repeat(1100 * 1024) })).status === 413],
  ];
  for (const [name, pass] of checks) { out.results.push({ name, pass }); ok &&= pass; }
} catch (e) {
  ok = false;
  out.error = String(e.message || e).slice(0, 2000);
} finally {
  spawnSync('docker', ['rm', '-f', 'eos-edge-smoke']);
  await g.close();
}
out.ok = ok;
console.log(JSON.stringify(out, null, 2));
process.exit(ok ? 0 : 1);
