// ENGLISH OS V3.7 (trang web) — kiểm tra bằng Chromium thật (Playwright) trên stack CỤC BỘ: gateway (GoTrue + eos-api + PostgreSQL)
// + máy chủ tĩnh localhost:8787. Dữ liệu học tập do mã extension thật (Node + fake-indexeddb) đồng bộ lên. Chỉ dữ liệu tổng hợp.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { gateway, ROOT, uuid, LOCAL_PUBLISHABLE_KEY } from './helpers.js';
import { waitForCode } from '../scripts/smtp-sink.mjs';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import { build, replacements, BASELINE_SHA256 } from '../../frontend/build-v37.mjs';

const REPO = path.resolve(ROOT, '..');
const V36 = path.join(REPO, 'english-os-v3.6-animated-lac.html');
const V37 = path.join(REPO, 'english-os-v3.7-connected-lac.html');
const SHOTS = path.join(REPO, 'docs', 'phase5', 'screenshots');
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { backend, page: pageGen, EXAM_DET, IDBFactory } = requireExt('./tests/helpers/env.js');
// F-08: backend không khai báo playwright — dùng bản của lac-copilot (cùng phiên bản đã khoá trong lac-copilot/package-lock.json).
const { chromium } = requireExt('playwright');

let g, web, browser;
test.before(async () => {
  g = await gateway();
  web = await startFrontend();
  browser = await chromium.launch();
  fs.mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => {
  await browser?.close();
  await web?.close();
  await g?.close();
});

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('FE1 V3.6 không đổi; V3.7 = V3.6 + đúng các thay thế đã liệt kê; bản dựng tái lập được', () => {
  assert.equal(sha(fs.readFileSync(V36)), BASELINE_SHA256);
  const v37 = fs.readFileSync(V37, 'utf8');
  assert.equal(v37, build(), 'file V3.7 trong repo khớp bản dựng từ nguồn');
  // Đảo ngược các thay thế → phải thu lại ĐÚNG từng byte V3.6.
  const css = fs.readFileSync(path.join(REPO, 'frontend/src/connected.css'), 'utf8');
  const js = fs.readFileSync(path.join(REPO, 'frontend/src/connected.js'), 'utf8');
  let back = v37;
  for (const [a, b] of replacements(css, js)) back = back.replace(b, () => a);
  assert.equal(sha(Buffer.from(back, 'utf8')), BASELINE_SHA256);
  assert.ok(v37.includes('Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!'), 'giữ nguyên câu nghỉ');
  // Mã trang có thể nhắc tiền tố "sb_secret_" trong logic TỪ CHỐI khoá bí mật, nhưng không được chứa GIÁ TRỊ khoá/JWT nào.
  assert.ok(!/sb_secret_[A-Za-z0-9_-]{16,}|eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(js), 'không có khoá bí mật trong mã trang');
  assert.ok(!/service_role/.test(js), 'không tham chiếu vai trò service_role');
});

async function syncAs(email) {
  // "Extension" thật đồng bộ một phiên làm bài + kiến thức cho tài khoản email.
  const factory = new IDBFactory();
  const name = 'fe-' + uuid();
  const now = () => Date.now();
  const b = backend({ now, factory, name });
  const L = b.LAC;
  const store = new L.AuthStore(factory, 'auth-' + name);
  const auth = new L.AuthClient({ store, now, hasPermission: async () => true });
  const api = new L.ApiClient({ auth });
  const batches = new L.BatchStore({ db: b.db, now });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store, auth, api, engine: new L.SyncEngine({ queue: b.queue, batches, now }), batches, now });
  await cloud.configure({ supabaseUrl: g.url, publishableKey: LOCAL_PUBLISHABLE_KEY });
  const since = Date.now();
  await cloud.requestOtp(email);
  await cloud.verifyOtp(email, await waitForCode(email, since), { deviceLabel: `Máy "A" & 'B' onerror=x` });
  await new Promise((r) => setTimeout(r, 5));
  await cloud.setConsent('activity', true);
  await cloud.setConsent('knowledge', true);
  await new Promise((r) => setTimeout(r, 5));
  const PT = L.Constants.PageType;
  const ET = L.Constants.EventType;
  const p = pageGen(L, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  await b.tracker.ingest([p.enter(), p.mk(ET.QUESTION_ANSWERED, { qid: '310880', answeredCount: 1, totalQuestions: 6 }), p.mk(ET.SUBMIT_INTENT, {}), p.mk(ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  const rp = pageGen(L, now, { pageType: PT.RESULT, resultId: String(50000000 + Math.floor(Math.random() * 999999)), detection: { mode: 'PRACTICE' } });
  await b.tracker.ingest([rp.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in' }, masteryLevel: 1 });
  // Dữ liệu người dùng có ký tự HTML: phải hiển thị dạng chữ, không bao giờ thực thi.
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: '<img src=x onerror="window.__xss=1">' }, masteryLevel: 0 });
  const r = await cloud.run('fe');
  assert.equal(r.state, 'ok', JSON.stringify(r.error));
  for (const t of ['session', 'result', 'knowledge']) assert.ok(r.entities[t].acked >= 1 && r.entities[t].failed === 0, `${t}: ${JSON.stringify(r.entities[t])}`);
}

async function webSignIn(pg, email) {
  await pg.click('button[data-page="account"]');
  // Cấu hình công khai (URL + khoá publishable) được nhớ trong localStorage → lần sau chỉ cần đăng nhập.
  await pg.waitForSelector('#eosc-url, #eosc-email');
  if (await pg.locator('#eosc-url').count()) {
    await pg.fill('#eosc-url', g.url);
    await pg.fill('#eosc-key', LOCAL_PUBLISHABLE_KEY);
    await pg.click('text=Lưu cấu hình');
  }
  const since = Date.now();
  await pg.fill('#eosc-email', email);
  await pg.click('text=Gửi mã đăng nhập');
  await pg.waitForSelector('#eosc-otp');
  await pg.fill('#eosc-otp', await waitForCode(email, since));
  await pg.click('#main button.primary:has-text("Đăng nhập")');
  await pg.waitForSelector('#eosc-name');
}

test('FE2 trang V3.7 trong Chromium: prototype giữ nguyên; đăng nhập OTP; lịch sử thật; "—" khi chưa có dữ liệu; không XSS; chỉ gọi origin cho phép', async () => {
  const email = `fe-${uuid()}@example.test`;
  await syncAs(email);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  const origins = new Set();
  const errors = [];
  pg.on('request', (r) => origins.add(new URL(r.url()).origin));
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(web.url);
  await pg.waitForSelector('.eosc-home');
  assert.match(await pg.textContent('.eosc-home'), /Chưa kết nối máy chủ/);
  assert.match(await pg.textContent('#nav'), /KẾT NỐI · ENGLISH OS CLOUD/);
  await pg.screenshot({ path: path.join(SHOTS, 'v37-home.png') });
  // Prototype V3.6 vẫn hoạt động và vẫn ghi rõ là dữ liệu mẫu.
  await pg.click('button[data-page="vocab"]');
  assert.match(await pg.textContent('#main'), /DEMO/);
  // Chưa đăng nhập → trang lịch sử không hiện số giả.
  await pg.click('button[data-page="history"]');
  assert.match(await pg.textContent('#main'), /Chưa đăng nhập/);
  await webSignIn(pg, email);
  await pg.waitForSelector('#eosc-account .eosc-row');
  assert.match(await pg.textContent('#eosc-account'), /ĐÃ BẬT/);
  assert.ok((await pg.textContent('#eosc-account')).includes(`Máy "A" & 'B' onerror=x`), 'tên thiết bị hiển thị dạng chữ');
  assert.equal(await pg.evaluate(() => window.__xss), undefined, 'không thực thi mã từ dữ liệu máy chủ');
  await pg.screenshot({ path: path.join(SHOTS, 'v37-account.png'), fullPage: true });
  await pg.click('button[data-page="history"]');
  await pg.waitForSelector('#eosc-history .home-stats');
  const hist = await pg.textContent('#eosc-history');
  assert.match(hist, /Mock TOEIC Test A/, 'phiên thật từ extension');
  assert.match(hist, /take part in/, 'kiến thức thật từ extension');
  assert.ok(hist.includes('<img src=x onerror="window.__xss=1">'), 'nội dung HTML hiển thị dạng chữ');
  assert.equal(await pg.locator('#eosc-history img').count(), 0, 'không chèn phần tử từ dữ liệu');
  assert.equal(await pg.evaluate(() => window.__xss), undefined);
  assert.match(hist, /Không suy ra hay dự đoán điểm TOEIC/);
  await pg.screenshot({ path: path.join(SHOTS, 'v37-history.png'), fullPage: true });
  // Token không nằm trong localStorage (chỉ cấu hình công khai), không nằm trong URL.
  const ls = await pg.evaluate(() => JSON.stringify(localStorage));
  assert.ok(!/access_token|accessToken|refresh/i.test(ls));
  assert.ok(!/token/i.test(pg.url()));
  // Tài khoản mới, chưa có dữ liệu → "—", không phải 0.
  await pg.evaluate(() => EOSC.signOut());
  await pg.click('button[data-page="account"]');
  await webSignIn(pg, `fe-empty-${uuid()}@example.test`);
  await pg.click('button[data-page="history"]');
  await pg.waitForSelector('#eosc-history .home-stats');
  const stats = await pg.$$eval('#eosc-history .home-stat strong', (n) => n.map((x) => x.textContent));
  assert.deepEqual(stats, ['—', '—', '—']);
  assert.match(await pg.textContent('#eosc-history'), /Chưa có phiên nào được đồng bộ/);
  for (const o of origins) assert.ok([web.url.replace('localhost', '127.0.0.1'), web.url, g.url].includes(o), 'origin ngoài danh sách: ' + o);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE3 mở bằng file:// → cảnh báo rõ ràng, phần prototype vẫn chạy', async () => {
  const ctx = await browser.newContext();
  const pg = await ctx.newPage();
  await pg.goto('file://' + V37);
  await pg.click('button[data-page="account"]');
  assert.match(await pg.textContent('#main'), /Đang mở bằng file:\/\//);
  await pg.click('button[data-page="home"]');
  assert.match(await pg.textContent('#main'), /Hello/);
  await ctx.close();
});

test('FE4 máy chủ tĩnh: chỉ 127.0.0.1, CSP giới hạn connect-src, không phục vụ file khác', async () => {
  const r = await fetch(web.url + '/');
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /connect-src 'self' https:\/\/\*\.supabase\.co http:\/\/127\.0\.0\.1:54321 http:\/\/localhost:54321/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  for (const p of ['/../CLAUDE.md', '/backend/.local/jwk.json', '/%2e%2e/CLAUDE.md', '/.env']) assert.equal((await fetch(web.url + p)).status, 404, p);
  assert.equal((await fetch(web.url + '/', { method: 'POST' })).status, 405);
});
