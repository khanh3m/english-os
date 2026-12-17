// Nhóm AUTH — xác minh JWT thật của GoTrue cục bộ (ES256/JWKS), làm mới token, đăng xuất, các token giả mạo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair } from 'jose';
import { gateway, signIn, api, mintToken, uuid, LOCAL_PUBLISHABLE_KEY } from './helpers.js';

let g;
test.before(async () => { g = await gateway(); });
test.after(async () => { await g.close(); });

test('AU1: đăng nhập OTP email 6 số (GoTrue thật + SMTP giả) → access token ES256 được backend chấp nhận', async () => {
  const u = await signIn(g.url);
  const [h] = u.token.split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'ES256');
  const r = await api(g.url, u.token, 'GET', '/v1/me');
  assert.equal(r.status, 200);
  assert.equal(r.body.userId, u.userId, 'danh tính = sub của JWT');
});

test('AU2: thiếu token → 401 auth_required + WWW-Authenticate; token rác → 401 auth_invalid', async () => {
  const a = await api(g.url, null, 'GET', '/v1/me');
  assert.equal(a.status, 401);
  assert.equal(a.body.error.code, 'auth_required');
  assert.equal(a.headers.get('www-authenticate'), 'Bearer');
  const b = await api(g.url, 'abc.def.ghi', 'GET', '/v1/me');
  assert.equal(b.body.error.code, 'auth_invalid');
  const c = await api(g.url, null, 'GET', '/v1/me', undefined, { authorization: 'Basic Zm9vOmJhcg==' });
  assert.equal(c.status, 401);
});

test('AU3: token hết hạn → auth_expired; sai iss / sai aud / role khác / sub không phải UUID / ẩn danh → auth_invalid', async () => {
  const sub = uuid();
  const iss = `${g.url}/auth/v1`;
  const expired = await mintToken({ sub, iss }, { expSec: -120, iatOffset: -3600 });
  assert.equal((await api(g.url, expired, 'GET', '/v1/me')).body.error.code, 'auth_expired');
  for (const [name, claims] of [
    ['sai iss', { sub, iss: 'https://evil.example/auth/v1' }],
    ['sai aud', { sub, iss, aud: 'other' }],
    ['role service_role', { sub, iss, role: 'service_role' }],
    ['role anon', { sub, iss, role: 'anon' }],
    ['sub không phải UUID', { sub: 'study4-user-123', iss }],
    ['ẩn danh', { sub, iss, is_anonymous: true }],
  ]) {
    const t = await mintToken(claims);
    const r = await api(g.url, t, 'GET', '/v1/me');
    assert.equal(r.status, 401, name);
    assert.equal(r.body.error.code, 'auth_invalid', name);
  }
});

test('AU4: chữ ký bằng khoá KHÁC (cùng kid) và thuật toán không cho phép (HS256, none) bị từ chối', async () => {
  const sub = uuid();
  const iss = `${g.url}/auth/v1`;
  const { privateKey } = await generateKeyPair('ES256');
  const forged = await mintToken({ sub, iss }, { key: privateKey });
  assert.equal((await api(g.url, forged, 'GET', '/v1/me')).body.error.code, 'auth_invalid');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub, iss, aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 600 })}.`;
  assert.equal((await api(g.url, none, 'GET', '/v1/me')).status, 401);
  // HS256 ký bằng JWT secret cũ của GoTrue cục bộ: backend KHÔNG bật HS256 → từ chối.
  const { SignJWT } = await import('jose');
  const hs = await new SignJWT({ sub, iss, aud: 'authenticated', role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode('local-dev-hs256-secret-not-used-for-signing-0123456789'));
  assert.equal((await api(g.url, hs, 'GET', '/v1/me')).body.error.code, 'auth_invalid');
});

test('AU5: token trong URL bị từ chối (không bao giờ đặt token trong query string)', async () => {
  const u = await signIn(g.url);
  const r = await api(g.url, u.token, 'GET', `/v1/me?access_token=${u.token}`);
  assert.equal(r.status, 400);
  assert.equal(r.body.error.reason, 'token_in_url');
});

test('AU6: refresh token xoay vòng — token mới được chấp nhận; cùng sub', async () => {
  const u = await signIn(g.url);
  const r = await fetch(`${g.url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: LOCAL_PUBLISHABLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: u.refresh }),
  });
  const s = await r.json();
  assert.equal(r.status, 200);
  assert.notEqual(s.refresh_token, u.refresh, 'refresh token xoay vòng');
  const me = await api(g.url, s.access_token, 'GET', '/v1/me');
  assert.equal(me.body.userId, u.userId);
});

test('AU7: đăng xuất → refresh token bị thu hồi (không làm mới được nữa)', async () => {
  const u = await signIn(g.url);
  const lo = await fetch(`${g.url}/auth/v1/logout`, { method: 'POST', headers: { apikey: LOCAL_PUBLISHABLE_KEY, authorization: `Bearer ${u.token}` } });
  assert.equal(lo.status, 204);
  const r = await fetch(`${g.url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST', headers: { apikey: LOCAL_PUBLISHABLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: u.refresh }),
  });
  assert.equal(r.status, 400, 'refresh sau đăng xuất phải thất bại');
});

test('AU8: log không chứa token, header Authorization, email hay sub', async () => {
  const u = await signIn(g.url);
  await api(g.url, u.token, 'GET', '/v1/me');
  await api(g.url, 'bad.token.value', 'GET', '/v1/me');
  const dump = JSON.stringify(g.logs);
  assert.ok(g.logs.length >= 2);
  assert.ok(!dump.includes(u.token) && !dump.includes('bad.token.value'));
  assert.ok(!dump.includes(u.email) && !dump.includes(u.userId));
  assert.ok(!/authorization|bearer/i.test(dump));
});
