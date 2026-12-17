// Nhóm HTTP — router, CORS allowlist, request ID, header bảo mật, lỗi an toàn (không lộ lỗi DB), giới hạn tốc độ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIpLimiter } from '../supabase/functions/_shared/eos/ratelimit.js';
import { gateway, readyUser, signIn, api, uuid, API } from './helpers.js';

let g;
test.before(async () => { g = await gateway({ EOS_RATE_READ_LIMIT: '5', EOS_RATE_READ_WINDOW: '60' }); });
test.after(async () => { await g.close(); });

test('HT1: /health công khai; route lạ 404; sai phương thức 405 + Allow', async () => {
  const h = await api(g.url, null, 'GET', '/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.status, 'ok');
  assert.equal((await api(g.url, null, 'GET', '/health?deep=1')).body.database, 'ok');
  assert.equal((await api(g.url, null, 'GET', '/v1/nope')).status, 404);
  const m = await api(g.url, null, 'PUT', '/v1/me', {});
  assert.equal(m.status, 405);
  assert.match(m.headers.get('allow'), /GET/);
});

test('HT2: CORS — origin trong allowlist nhận header; origin lạ KHÔNG nhận; preflight', async () => {
  const ok = await fetch(`${g.url}${API}/health`, { headers: { origin: 'http://localhost:8787' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:8787');
  const bad = await fetch(`${g.url}${API}/health`, { headers: { origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const pf = await fetch(`${g.url}${API}/v1/me`, { method: 'OPTIONS', headers: { origin: 'http://localhost:8787', 'access-control-request-method': 'GET' } });
  assert.equal(pf.status, 204);
  assert.match(pf.headers.get('access-control-allow-headers'), /authorization/);
  const pfBad = await fetch(`${g.url}${API}/v1/me`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
  assert.equal(pfBad.headers.get('access-control-allow-origin'), null);
});

test('HT3: request ID — nhận ID hợp lệ của client, thay ID không hợp lệ; header bảo mật; no-store', async () => {
  const a = await api(g.url, null, 'GET', '/health', undefined, { 'x-request-id': 'abc12345-client' });
  assert.equal(a.headers.get('x-request-id'), 'abc12345-client');
  const b = await api(g.url, null, 'GET', '/health', undefined, { 'x-request-id': '<script>' });
  assert.match(b.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  assert.equal(a.headers.get('cache-control'), 'no-store');
  assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
  const e = await api(g.url, null, 'GET', '/v1/me', undefined, { 'x-request-id': 'req-err-0001' });
  assert.equal(e.body.error.requestId, 'req-err-0001');
});

test('HT4: lỗi từ DB không lộ thông điệp/SQL/SQLSTATE; thông điệp tiếng Việt', async () => {
  const u = await signIn(g.url);
  const r = await api(g.url, u.token, 'POST', '/v1/devices', { label: 'x'.repeat(61), extensionVersion: '0.3.0', schemaVersion: '1.2.0' });
  assert.equal(r.status, 400);
  const tz = await api(g.url, u.token, 'PATCH', '/v1/me', { timezone: 'Mars/Olympus' });
  assert.equal(tz.status, 400, 'múi giờ sai → 400 từ trigger DB');
  for (const x of [r, tz]) {
    assert.ok(!/eos\.|select|violat|constraint|postgres|SQLSTATE|23514|22023|trigger/i.test(x.text), x.text);
    assert.match(x.body.error.message, /[ạ-ỹ]/);
  }
});

test('HT5: giới hạn theo người dùng (DB) → 429 + Retry-After; người dùng khác không bị ảnh hưởng', async () => {
  const a = await readyUser(g.url, { consent: false });
  const b = await signIn(g.url);
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await api(g.url, a.token, 'GET', '/v1/devices')).status);
  assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
  const last = await api(g.url, a.token, 'GET', '/v1/devices');
  assert.equal(last.status, 429);
  assert.equal(last.body.error.code, 'rate_limited');
  const ra = Number(last.headers.get('retry-after'));
  assert.ok(ra >= 1 && ra <= 60);
  assert.equal((await api(g.url, b.token, 'GET', '/v1/devices')).status, 200);
});

test('HT6: giới hạn theo IP trong bộ nhớ (best-effort, một isolate) chặn sau ngưỡng và tự mở lại sau cửa sổ', () => {
  let t = 0;
  const hit = createIpLimiter({ limit: 3, windowMs: 1000, now: () => t });
  hit('1.1.1.1'); hit('1.1.1.1'); hit('1.1.1.1');
  assert.throws(() => hit('1.1.1.1'), (e) => e.status === 429);
  hit('2.2.2.2');
  t = 1500;
  hit('1.1.1.1');
});

test('HT7: tham số phân trang có trần; UUID/khoá/ngày sai → 400 có field', async () => {
  const u = await readyUser(g.url, { consent: false });
  const big = await api(g.url, u.token, 'GET', '/v1/sync/changes/knowledge?limit=100000');
  assert.equal(big.status, 400);
  assert.equal(big.body.error.field, 'limit');
  assert.equal((await api(g.url, u.token, 'GET', '/v1/sync/status?deviceId=not-a-uuid')).body.error.field, 'deviceId');
  assert.equal((await api(g.url, u.token, 'GET', '/v1/sync/changes/session')).body.error.field, 'type');
});
