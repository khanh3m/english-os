// Nhóm NA — /v1/notifications và trang Thông báo V4.1. eos-api thật trên database riêng `eos_notify_api`; Chromium thật. Dữ liệu tổng hợp.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { notifyDb, makeUser } from './notify-helpers.js';
import { mintToken, readStackEnv, ROOT } from './helpers.js';

// Khoá công khai ghim sẵn: test này không cần cổng cục bộ 54321.
const JWKS = () => { const { kty, crv, x, y, kid } = JSON.parse(fs.readFileSync(path.join(ROOT, '.local', 'jwk.json'), 'utf8')); return JSON.stringify({ keys: [{ kty, crv, x, y, kid, alg: 'ES256', use: 'sig' }] }); };
import { buildFromEnv } from '../supabase/functions/_shared/eos/config.js';
import { DEFAULTS } from '../supabase/functions/_shared/eos/notifications.js';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import * as v40 from '../../frontend/build-v40.mjs';
import { build, unbuild, OUT, OUT_DEMO } from '../../frontend/build-v41.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { chromium } = requireExt('playwright');
const AXE = fs.readFileSync(requireExt.resolve('axe-core/axe.min.js'), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SHOTS = path.join(REPO, 'docs', 'mvp', 'screens');
let d, api, web, browser;
test.before(async () => {
  d = await notifyDb('eos_notify_api');
  const env = { ...readStackEnv(), EOS_DB_URL: d.url.api, EOS_JWKS_JSON: JWKS(), EOS_ALLOWED_ORIGINS: 'http://localhost:8797' };
  const b = buildFromEnv((k) => env[k], { log: () => {} });
  const srv = http.createServer(async (q, r) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const res = await b.app.handle(new Request('http://127.0.0.1' + q.url.replace('/functions/v1/eos-api', ''), { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), { clientIp: '127.0.0.1' });
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer()));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  api = { b, srv, url: `http://127.0.0.1:${srv.address().port}` };
  web = await startFrontend({ port: 8797 }); browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await web?.close(); api.srv.closeAllConnections(); api.srv.close(); await api.b.db.end(); await d?.close(); });

const token = (u) => mintToken({ sub: u.id, iss: readStackEnv().EOS_JWT_ISSUER || `${readStackEnv().SUPABASE_URL}/auth/v1`, session_id: crypto.randomUUID() });
async function call(u, m, p, body) {
  const r = await fetch(api.url + p, { method: m, headers: { ...(u ? { authorization: `Bearer ${await token(u)}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}

test('NA-1 mặc định khớp DB; đổi từng phần; múi giờ; bật chỉ khi có đồng ý VÀ tuỳ chọn; không route nào trả hay nhận email', async () => {
  const u = await makeUser(d, { consent: false, prefs: null }), other = await makeUser(d);
  const g0 = await call(u, 'GET', '/v1/notifications');
  assert.equal(g0.status, 200, JSON.stringify(g0.body)); assert.deepEqual(g0.body, { enabled: false, prefs: DEFAULTS, timezone: 'Asia/Ho_Chi_Minh', log: [] });
  await call(u, 'POST', '/v1/consent', { type: 'email_notifications', granted: true, policyVersion: 't' });
  assert.equal((await call(u, 'GET', '/v1/notifications')).body.enabled, false);
  const e = await call(u, 'PATCH', '/v1/notifications', {});
  assert.deepEqual([e.status, e.body.enabled, e.body.prefs], [200, true, DEFAULTS]);
  const p = await call(u, 'PATCH', '/v1/notifications', { studyTime: '06:30', quietEnd: '06:00', weeklyDow: 6, coachOn: false, timezone: 'Asia/Kuala_Lumpur' });
  assert.deepEqual(p.body.prefs, { ...DEFAULTS, studyTime: '06:30', quietEnd: '06:00', weeklyDow: 6, coachOn: false }); assert.equal(p.body.timezone, 'Asia/Kuala_Lumpur');
  assert.deepEqual((await call(other, 'GET', '/v1/notifications')).body.prefs, DEFAULTS);
  for (const [body, field] of [[{ email: 'a@example.test' }, 'email'], [{ userId: other.id }, 'userId'], [{ studyTime: '25:00' }, 'studyTime'], [{ studyTime: 7 }, 'studyTime'], [{ weeklyDow: 7 }, 'weeklyDow'], [{ studyOn: 1 }, 'studyOn']]) {
    const r = await call(u, 'PATCH', '/v1/notifications', body); assert.deepEqual([r.status, r.body.error.field], [400, field]);
  }
  const q = await call(u, 'PATCH', '/v1/notifications', { studyTime: '23:00', timezone: 'Asia/Tokyo' });
  assert.deepEqual([q.status, q.body.error.code], [400, 'time_in_quiet']); assert.equal((await call(u, 'GET', '/v1/notifications')).body.timezone, 'Asia/Kuala_Lumpur', 'lỗi thì không đổi nửa vời');
  for (let i = 0; i < 3; i++) assert.equal((await call(u, 'POST', '/v1/notifications/test', {})).status, 202);
  assert.equal((await call(u, 'POST', '/v1/notifications/test', {})).body.error.code, 'test_email_limit');
  const l = await call(u, 'GET', '/v1/notifications'); assert.equal(l.body.log.length, 3); assert.ok(!JSON.stringify(l.body).includes('@'));
  assert.equal((await call(null, 'GET', '/v1/notifications')).status, 401);
});

test('NA-2 DB chưa có 0018 → 503 rõ ràng; đồng ý email bị từ chối gọn, đồng ý đồng bộ vẫn ghi được', async () => {
  const u = await makeUser(d);
  await d.su.query(`update eos.db_meta set value = '0.3.6' where key = 'db_version'`);
  const env = { ...readStackEnv(), EOS_DB_URL: d.url.api, EOS_JWKS_JSON: JWKS() }, old = buildFromEnv((k) => env[k], { log: () => {} });
  try {
    const ask = async (m, p, body) => { const r = await old.app.handle(new Request('http://x' + p, { method: m, headers: { authorization: `Bearer ${await token(u)}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), { clientIp: '127.0.0.1' }); return { status: r.status, body: await r.json() }; };
    assert.deepEqual([(await ask('GET', '/v1/notifications')).body.error.code], ['db_version_unsupported']);
    assert.equal((await ask('POST', '/v1/consent', { type: 'email_notifications', granted: true, policyVersion: 't' })).status, 400);
    assert.equal((await ask('POST', '/v1/consent', { type: 'remote_sync_activity', granted: true, policyVersion: 't' })).status, 201);
  } finally { await old.db.end(); await d.su.query(`update eos.db_meta set value = '0.4.0' where key = 'db_version'`); }
});

// ---------------------------------------------------------------- giao diện
async function open({ demo = true, width = 1280, dark = false, user = null, page = 'notify' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: process.env.EOS_SHOTS ? 2 : 1 }), net = [], errors = [];
  await ctx.route(/^https?:\/\/(?!localhost:8797)/, async (r) => {
    const q = r.request(), url = new URL(q.url());
    if (!user || url.origin !== 'http://127.0.0.1:54321' || !url.pathname.startsWith('/functions/v1/eos-api')) { net.push(q.url()); return r.abort(); }
    const h = { 'access-control-allow-origin': 'http://localhost:8797', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    const x = await fetch(api.url + url.pathname + url.search, { method: q.method(), headers: { authorization: q.headers().authorization, 'content-type': 'application/json' }, body: q.postData() || undefined });
    return r.fulfill({ status: x.status, headers: { ...h, 'content-type': 'application/json' }, body: await x.text() });
  });
  const tk = user && await token(user);
  await ctx.addInitScript(([dk, t, id]) => {
    if (dk) localStorage.setItem('eos_theme_playful_v34', '"dark"');
    if (t) { localStorage.setItem('eosc_config', JSON.stringify({ supabaseUrl: 'http://127.0.0.1:54321', publishableKey: 'x'.repeat(30) })); sessionStorage.setItem('eosc_session', JSON.stringify({ accessToken: t, refreshToken: 'r', expiresAt: Date.now() + 3e6, userId: id, emailMasked: 'u-***@example.test' })); }
  }, [dark, tk, user?.id]);
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push(String(e))); pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(web.url + (demo ? '/v4.1-demo' : '/v4.1')); await pg.click(`button[data-page="${page}"]`);
  return { pg, close: async (expected = 0) => { assert.equal(errors.length, expected, errors.join('\n')); assert.deepEqual(net, []); await ctx.close(); } };
}
async function axe(pg) {
  await pg.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running')); await pg.evaluate((s) => { (0, eval)(s); }, AXE);
  return (await pg.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }))).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
}

test('NA-3 bản dựng V4.1 khớp nguồn và đảo ngược ra đúng V4.0', () => {
  for (const [out, demo] of [[OUT, false], [OUT_DEMO, true]]) {
    const h = fs.readFileSync(out, 'utf8'); assert.equal(h, build({ demo })); assert.equal(sha(unbuild(h, { demo })), sha(fs.readFileSync(demo ? v40.OUT_DEMO : v40.OUT)));
    assert.doesNotMatch(h, /EOS_NOTIFY|SMTP_PASS|x-eos-notify-key|sb_secret_[A-Za-z0-9]/);
  }
});

test('NA-4 đăng nhập → bật → đổi giờ → lỗi giờ yên lặng giữ nguyên chỗ đang gõ → gửi thử → tắt; máy chủ thật ghi đúng; không có ô nhập email', async () => {
  const u = await makeUser(d, { consent: false, prefs: null }), { pg, close } = await open({ demo: false, user: u });
  await pg.waitForSelector('[data-v41-state="off"]'); assert.equal(await pg.locator('#v41-body input[type=email], #v41-body input[type=text]').count(), 0);
  await pg.fill('#v41-studyTime', '20:15'); await pg.click('[data-v41="on"]'); await pg.waitForSelector('[data-v41-state="on"]');
  assert.match(await pg.innerText('#v41-body'), /u-\*\*\*@example\.test/); assert.equal(await pg.evaluate(() => document.activeElement.id), 'v41-msg');
  let s = (await call(u, 'GET', '/v1/notifications')).body; assert.deepEqual([s.enabled, s.prefs.studyTime], [true, '20:15']);
  await pg.fill('#v41-studyTime', '23:00'); await pg.click('[data-v41-form] button[type=submit]'); await pg.waitForSelector('.v41-err');
  assert.match(await pg.innerText('.v41-err'), /giờ yên lặng/); assert.equal(await pg.inputValue('#v41-studyTime'), '23:00');
  await pg.fill('#v41-studyTime', '21:00'); await pg.uncheck('#v41-weeklyOn'); await pg.selectOption('#v41-timezone', 'Asia/Kuala_Lumpur'); await pg.click('[data-v41-form] button[type=submit]'); await pg.waitForSelector('.v41-ok');
  s = (await call(u, 'GET', '/v1/notifications')).body; assert.deepEqual([s.prefs.studyTime, s.prefs.weeklyOn, s.timezone], ['21:00', false, 'Asia/Kuala_Lumpur']);
  await pg.click('[data-v41="test"]'); await pg.waitForSelector('.v41-log li'); assert.match(await pg.innerText('.v41-log'), /Thư thử[\s\S]*Đang chờ gửi/);
  await pg.click('[data-v41="off"]'); await pg.waitForSelector('[data-v41-state="off"]'); assert.equal((await call(u, 'GET', '/v1/notifications')).body.enabled, false);
  await close(1); // đúng một phản hồi 400 của lần giờ yên lặng
});

test('NA-5 chưa đăng nhập: chỉ mời đăng nhập; không gọi máy chủ', async () => { const { pg, close } = await open({ demo: false }); await pg.waitForSelector('[data-v41-state="signed_out"]'); await close(); });

test('NA-6 responsive 280–1280, sáng/tối, axe sạch; bản demo chạy bằng file://; trang cũ vẫn mở được', async () => {
  for (const [width, dark] of [[280, true], [390, false], [768, true], [1280, false]]) {
    const { pg, close } = await open({ width, dark }); await pg.waitForSelector('[data-v41-form]');
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, `${width} tràn ngang`); assert.deepEqual(await axe(pg), [], `${width} ${dark}`); if (dark) assert.ok(await pg.evaluate(() => { const [r, g, b] = getComputedStyle(document.querySelector('#v41-body .card')).backgroundColor.match(/\d+/g).map(Number); return r + g + b < 300; }), 'đúng là giao diện tối');
    if (process.env.EOS_SHOTS) { await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(SHOTS, `v41-notify-${width}${dark ? '-dark' : ''}.png`), fullPage: true }); }
    if (width === 1280) { for (const p of ['home', 'vocab', 'review', 'daily', 'listen', 'coach', 'account', 'history', 'notify']) { await pg.click(`button[data-page="${p}"]`); assert.ok((await pg.innerText('#main')).length > 40, p); } }
    await close();
  }
  const ctx = await browser.newContext(), pg = await ctx.newPage(), net = []; pg.on('request', (r) => /^https?:/.test(r.url()) && net.push(r.url()));
  await pg.goto(pathToFileURL(OUT_DEMO).href); await pg.click('button[data-page="notify"]'); await pg.waitForSelector('[data-v41-form]'); await pg.click('[data-v41="off"]'); await pg.waitForSelector('[data-v41-state="off"]'); assert.deepEqual(net, []); await ctx.close();
});
