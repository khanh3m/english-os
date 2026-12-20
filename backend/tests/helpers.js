// Tiện ích test backend: chạy trên stack CỤC BỘ thật (Postgres + GoTrue + SMTP giả) — `node scripts/stack.mjs up` trước.
// Chỉ dữ liệu TỔNG HỢP. Email test dùng miền example.test (RFC 2606), không gửi thư ra ngoài.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { SignJWT, importJWK } from 'jose';
import { startGateway, LOCAL_PUBLISHABLE_KEY } from '../scripts/gateway.mjs';
import { readStackEnv, localServiceKey } from '../scripts/stack.mjs';
import { waitForCode } from '../scripts/smtp-sink.mjs';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const API = '/functions/v1/eos-api';
export const uuid = () => crypto.randomUUID();
export { LOCAL_PUBLISHABLE_KEY, localServiceKey, readStackEnv };

export async function gateway(envOverride = {}, opts = {}) {
  const logs = [];
  const g = await startGateway({ env: { ...readStackEnv(), ...envOverride }, log: (e) => logs.push(e), ...opts });
  g.logs = logs;
  return g;
}

// Ma trận tương thích (WP4, C5/C6): mã eos-api 0.1.0 NGUYÊN VẸN lấy từ git tại checkpoint WP1.2 (4c8db4c) — bản đang chạy trên dev.
// Ghi vào backend/.local (gitignore) để import 'pg'/'jose' dùng node_modules của backend. Không sửa byte nào của mã cũ.
export const LEGACY_010_REF = '4c8db4c79a6229ba5394326766abeb061dfe71d8';
const EOS_FILES = ['app.js', 'auth.js', 'config.js', 'db.js', 'errors.js', 'ratelimit.js', 'routes.js', 'validate.js'];
export async function legacyBuild010() {
  const { execFileSync } = await import('node:child_process');
  const { pathToFileURL } = await import('node:url');
  const dir = path.join(ROOT, '.local', `legacy-${LEGACY_010_REF.slice(0, 7)}`, 'eos');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of EOS_FILES) {
    const src = execFileSync('git', ['show', `${LEGACY_010_REF}:backend/supabase/functions/_shared/eos/${f}`], { cwd: ROOT, maxBuffer: 8 << 20 });
    fs.writeFileSync(path.join(dir, f), src);
  }
  const app = await import(pathToFileURL(path.join(dir, 'app.js')).href);
  if (app.VERSION !== '0.1.0') throw new Error(`legacy: mong đợi eos-api 0.1.0, thấy ${app.VERSION}`);
  return (await import(pathToFileURL(path.join(dir, 'config.js')).href)).buildFromEnv;
}

export async function signIn(base, email = `u-${uuid()}@example.test`) {
  const since = Date.now();
  const h = { apikey: LOCAL_PUBLISHABLE_KEY, 'content-type': 'application/json' };
  const r1 = await fetch(`${base}/auth/v1/otp`, { method: 'POST', headers: h, body: JSON.stringify({ email, create_user: true }) });
  if (r1.status !== 200) throw new Error(`otp ${r1.status}`);
  const code = await waitForCode(email, since);
  const r2 = await fetch(`${base}/auth/v1/verify`, { method: 'POST', headers: h, body: JSON.stringify({ type: 'email', email, token: code }) });
  const s = await r2.json();
  if (r2.status !== 200) throw new Error(`verify ${r2.status}`);
  return { email, token: s.access_token, refresh: s.refresh_token, userId: s.user.id };
}

export async function api(base, token, method, p, body, headers = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) { h['content-type'] = h['content-type'] || 'application/json'; payload = typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body); }
  const r = await fetch(base + API + p, { method, headers: h, body: payload });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: r.status, body: json, headers: r.headers, text };
}

// Người dùng sẵn sàng đồng bộ: hồ sơ + thiết bị + hai đồng ý.
export async function readyUser(base, { consent = true, label = 'Máy test' } = {}) {
  const u = await signIn(base);
  await api(base, u.token, 'PATCH', '/v1/me', { timezone: 'Asia/Ho_Chi_Minh' });
  const d = await api(base, u.token, 'POST', '/v1/devices', { label, extensionVersion: '0.3.0', schemaVersion: '1.2.0' });
  u.deviceId = d.body.deviceId;
  if (consent) {
    for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
      await api(base, u.token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-17' });
    }
  }
  return u;
}

export async function mintToken(claims, { alg = 'ES256', expSec = 600, iatOffset = 0, key } = {}) {
  const jwk = JSON.parse(fs.readFileSync(path.join(ROOT, '.local', 'jwk.json'), 'utf8'));
  const k = key || (await importJWK({ ...jwk, key_ops: undefined, use: undefined }, 'ES256'));
  const now = Math.floor(Date.now() / 1000) + iatOffset;
  return new SignJWT({ role: 'authenticated', aud: 'authenticated', ...claims })
    .setProtectedHeader({ alg, kid: jwk.kid, typ: 'JWT' }).setIssuedAt(now).setExpirationTime(now + expSec).sign(k);
}

// ---- dữ liệu tổng hợp (bản sao fixture của central-db; kiểm lệch byte như central-db/tests/lib/fixtures.js)
const FIX = path.join(ROOT, 'tests', 'fixtures', 'synthetic-v1.2.0-export.json');
const UPSTREAM = path.resolve(ROOT, '..', 'central-db', 'tests', 'fixtures', 'synthetic-v1.2.0-export.json');
export function v12() {
  const own = fs.readFileSync(FIX);
  if (fs.existsSync(UPSTREAM) && !own.equals(fs.readFileSync(UPSTREAM))) throw new Error('fixture lệch với central-db');
  return remapIds(JSON.parse(own.toString('utf8')));
}
export function remapIds(bundle) {
  const map = new Map();
  const re = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;
  return JSON.parse(JSON.stringify(bundle).replace(re, (m) => { if (!map.has(m)) map.set(m, uuid()); return map.get(m); }));
}
export function event(sessionId, seq, over = {}) {
  const id = uuid();
  const ts = over.ts || 1797386400000 + seq * 1000;
  return {
    eventId: id, sessionId, sequence: seq, globalSeq: seq, schemaVersion: '1.2.0', selectorVersion: 's4-default-2026.12.16.2',
    eventType: 'QUESTION_ANSWERED', timestamp: new Date(ts).toISOString(), ts, testId: '900001', resultId: null,
    pageType: 'EXAM_PRACTICE', instanceId: uuid(), localSeq: seq, source: 'content', payload: { qid: '310880', answeredCount: seq },
    testData: false, syncStatus: 'pending', syncAttempts: 0, nextAttemptAt: null, lastSyncError: null, syncedAt: null,
    idempotencyKey: id, createdAt: ts, ...over,
  };
}

export async function superDb(fn) {
  const c = new pg.Client({ connectionString: 'postgresql://supabase_admin:postgres@127.0.0.1:54322/eos_stack' });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}
