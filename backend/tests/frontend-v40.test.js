// Nhóm FE10 — V4.0 MVP trong Chromium thật: Nghe & nhắc lại, LAC Coach. Mạng ngoài bị chặn và ghi lại. Giọng đọc được giả lập
// (Chromium trong container không có giọng); micro dùng thiết bị giả của Chromium. Ảnh: EOS_SHOTS=1 → docs/mvp/screens/.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import * as v39 from '../../frontend/build-v39.mjs';
import { build, unbuild, OUT, OUT_DEMO } from '../../frontend/build-v40.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { chromium } = requireExt('playwright');
const AXE = fs.readFileSync(requireExt.resolve('axe-core/axe.min.js'), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SHOTS = path.join(REPO, 'docs', 'mvp', 'screens');
let web, browser;
test.before(async () => { web = await startFrontend({ port: Number(process.env.FE10_PORT) || 8793 }); browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); });
test.after(async () => { await browser?.close(); await web?.close(); });

const LOCAL = [{ name: 'Local EN', lang: 'en-US', localService: true }];
async function open({ page = 'listen', demo = true, width = 1280, dark = false, voices = LOCAL, mic = true, seed = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: process.env.EOS_SHOTS ? 2 : 1, permissions: mic ? ['microphone'] : [] });
  const net = [], errors = [];
  await ctx.route(/^https?:\/\/(?!localhost:8\d+)/, (r) => { net.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(([v, d, s]) => {
    window.__said = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => v, addEventListener() {}, speak(u) { window.__u = u; window.__said.push([u.text, u.rate, u.voice.name]); }, cancel() { const u = window.__u; window.__u = null; if (u) setTimeout(() => u.onerror({}), 0); } } });
    if (!localStorage.fe10) { localStorage.fe10 = 1; if (d) localStorage.setItem('eos_theme_playful_v34', '"dark"'); for (const [k, x] of Object.entries(s)) localStorage.setItem('eos_' + k, JSON.stringify(x)); }
  }, [voices, dark, seed]);
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(web.url + (demo ? '/v4.0-demo' : '/v4.0'));
  await pg.click(`button[data-page="${page}"]`);
  return { ctx, pg, net, close: async (expected = []) => { assert.deepEqual(errors, expected, 'không lỗi console'); assert.deepEqual(net, [], 'không gọi mạng ngoài'); await ctx.close(); } };
}
const B = (pg, a, k) => pg.locator(`[data-v40="${a}"]${k ? `[data-k="${k}"]` : ''}`).first();
const text = (pg) => pg.evaluate(() => v40Cur().text);
const st = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('eos_listenV40')));
const shot = async (pg, name) => { if (process.env.EOS_SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); } };
async function axe(pg) {
  await pg.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'));
  await pg.evaluate((s) => { (0, eval)(s); }, AXE);
  const r = await pg.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
  return r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message || '')).slice(0, 3).join(' | ')}`);
}

test('FE10-1 bản dựng khớp nguồn; đảo ngược ra đúng V3.9; nguồn Daily thật vẫn TẮT; chỉ V4.0 được xin micro', async () => {
  for (const [out, demo] of [[OUT, false], [OUT_DEMO, true]]) {
    const h = fs.readFileSync(out, 'utf8');
    assert.equal(h, build({ demo }));
    assert.equal(sha(unbuild(h, { demo })), sha(fs.readFileSync(demo ? v39.OUT_DEMO : v39.OUT)));
    assert.ok(h.includes(v39.REMOTE_OFF) && !h.includes('remoteEnabled: true'));
  }
  for (const [p, mic] of [['/', '()'], ['/v3.8', '()'], ['/v3.9', '()'], ['/v4.0', '(self)']]) {
    const r = await fetch(web.url + p);
    assert.ok(r.headers.get('permissions-policy').includes('microphone=' + mic), p);
    assert.equal(r.headers.get('content-security-policy').includes('media-src'), mic !== '()', p);
  }
});

test('FE10-2 nghe → chép → so từ → câu tiếp; chữ ẩn lúc đầu; mỗi câu đếm một lần; vị trí còn sau khi tải lại; câu gõ không bị lưu', async () => {
  const { pg, close } = await open();
  const s = await text(pg);
  assert.equal(await pg.locator('[data-v40-text]').count(), 0);
  await shot(pg, 'v40-listen');
  await B(pg, 'play').click();
  assert.deepEqual(await pg.evaluate(() => window.__said), [[s, 0.85, 'Local EN']]);
  assert.match(await B(pg, 'play').innerText(), /Dừng/);
  await B(pg, 'play').click();
  assert.match(await B(pg, 'play').innerText(), /Nghe câu/);
  await B(pg, 'rate', '0.7').click(); await B(pg, 'play').click();
  assert.equal(await pg.evaluate(() => window.__said.at(-1)[1]), 0.7);
  await pg.fill('#v40-typed', s.split(' ').slice(1).join(' ') + ' zebra');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-v40-state="result"]');
  assert.equal(await pg.locator('.v40-result mark').count(), 1);
  assert.match(await pg.innerText('.v40-result'), /zebra/);
  await shot(pg, 'v40-listen-result');
  await pg.keyboard.press('Enter');
  assert.equal((await st(pg)).count, 1, 'cùng một câu không đếm hai lần');
  assert.ok(!JSON.stringify(await pg.evaluate(() => ({ ...localStorage }))).includes('zebra'));
  await B(pg, 'next').click();
  const s2 = await text(pg);
  assert.notEqual(s2, s);
  assert.equal(await pg.inputValue('#v40-typed'), '');
  assert.equal(await pg.locator('.v40-result').count(), 0);
  await pg.reload(); await pg.click('button[data-page="listen"]');
  assert.equal(await text(pg), s2);
  await B(pg, 'prev').click(); await B(pg, 'prev').click();
  assert.match(await pg.innerText('.v40-card .pill'), /8\/8/);
  await close();
});

test('FE10-3 chỉ dùng giọng trên máy: giọng trực tuyến không bao giờ được chọn; không có giọng → hướng dẫn, chữ vẫn hiện', async () => {
  const remote = { name: 'Google US English', lang: 'en-US', localService: false };
  let o = await open({ voices: [remote, { name: 'VN', lang: 'vi-VN', localService: true }] });
  assert.equal(await o.pg.locator('[data-v40-state="no-voice"]').count(), 1);
  assert.equal(await B(o.pg, 'play').isDisabled(), true);
  assert.equal(await o.pg.locator('[data-v40-text]').count(), 1);
  await shot(o.pg, 'v40-listen-no-voice');
  await o.close();
  o = await open({ voices: [remote, { name: 'UK', lang: 'en-GB', localService: true }] });
  await B(o.pg, 'play').click();
  assert.equal(await o.pg.evaluate(() => window.__said[0][2]), 'UK');
  await o.close();
});

test('FE10-4 ghi âm: phát lại được, chỉ trong tab, micro tắt khi dừng, khi sang câu và khi rời trang', async () => {
  const { pg, close } = await open();
  await pg.evaluate(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__tracks = []; navigator.mediaDevices.getUserMedia = async (c) => { const s = await g(c); window.__tracks.push(...s.getTracks()); return s; }; });
  const live = () => pg.evaluate(() => window.__tracks.filter((t) => t.readyState === 'live').length);
  await B(pg, 'rec').click();
  await pg.waitForSelector('.v40-live');
  assert.equal(await live(), 1);
  assert.equal(await B(pg, 'play').isDisabled(), true, 'không phát mẫu đè lên lúc ghi');
  await pg.waitForTimeout(700);
  await B(pg, 'rec').click();
  await pg.waitForSelector('.v40-card audio');
  assert.equal(await live(), 0);
  await pg.waitForFunction(() => document.querySelector('.v40-card audio').readyState >= 1);   // CSP cho phép phát blob:
  assert.equal(await pg.evaluate(async () => { const a = document.querySelector('.v40-card audio'); await a.play(); return a.error; }), null);
  await shot(pg, 'v40-listen-recorded');
  const url = await pg.getAttribute('.v40-card audio', 'src');
  const loads = (u) => pg.evaluate((x) => new Promise((r) => { const a = new Audio(); a.onloadedmetadata = () => r(true); a.onerror = () => r(false); a.src = x; }), u);
  assert.equal(await loads(url), true);
  await B(pg, 'next').click();
  assert.equal(await pg.locator('.v40-card audio').count(), 0);
  assert.equal(await loads(url), false, 'bản ghi cũ đã bị huỷ');
  await B(pg, 'rec').click(); await pg.waitForSelector('.v40-live');
  await pg.click('button[data-page="home"]');
  assert.equal(await live(), 0, 'rời trang thì micro tắt');
  // Rời trang trong lúc đang chờ cấp quyền: micro đến muộn phải bị tắt ngay.
  await pg.click('button[data-page="listen"]');
  await pg.evaluate(() => { const g = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => { window.__grant = r; }); return g(c); }; });
  await B(pg, 'rec').click();
  await pg.click('button[data-page="home"]');
  const before = await pg.evaluate(() => { window.__grant(); return window.__tracks.length; });
  await pg.waitForFunction((n) => window.__tracks.length > n, before);
  await pg.waitForFunction(() => window.__tracks.every((t) => t.readyState === 'ended'));
  assert.equal(await pg.evaluate(() => V40.recState), 'idle');
  await close(['Failed to load resource: net::ERR_FILE_NOT_FOUND']);   // đúng một lỗi: chính phép thử mở lại bản ghi đã huỷ ở trên
});

test('FE10-5 micro bị từ chối: nói rõ, phần nghe và chép vẫn dùng được', async () => {
  const { pg, close } = await open({ mic: false });
  await pg.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', 'NotAllowedError'); }; });
  await B(pg, 'rec').click();
  await pg.waitForSelector('[data-v40-state="mic-error"]');
  assert.equal(await B(pg, 'play').isDisabled(), false);
  await B(pg, 'next').click();
  assert.equal(await pg.locator('[data-v40-state="mic-error"]').count(), 0);
  await close();
});

test('FE10-6 câu trong Kho: lấy từ câu ví dụ; đổi tài khoản thì xoá; Kho không có câu → trạng thái trống; tiêu đề độc hiện thành chữ', async () => {
  const { pg, close } = await open();
  await B(pg, 'src', 'mine').click();
  await pg.waitForSelector('[data-v40-id^="k"]');
  assert.match(await text(pg), /invoice/);
  await pg.evaluate(() => { V40.mine = [{ id: 'kx', text: '<img src=x onerror=alert(1)> hello there you', vi: '', from: '<b>x</b>' }]; V40.shown = true; v40Paint(); });
  assert.equal(await pg.locator('.v40-card img, .v40-card .line b').count(), 0);
  await pg.evaluate(() => { EOSC.st.session = { userId: 'other' }; render(); });
  assert.equal(await pg.evaluate(() => V40.src + '|' + V40.mine), 'sample|null');
  await pg.evaluate(() => { V40.mine = []; V40.src = 'mine'; v40Paint(); });
  assert.equal(await pg.locator('[data-v40-state="empty"]').count(), 1);
  await close();
});

test('FE10-7 coach: gợi ý có số khớp API; hỏi đáp; đạt mức phút → nghỉ; máy chủ lỗi → báo lỗi, vẫn có gợi ý từ trình duyệt', async () => {
  const { pg, close } = await open({ page: 'coach' });
  await pg.waitForSelector('[data-v40-plan]');
  const due = await pg.evaluate(async () => (await EOSC.api('GET', '/v1/knowledge/progress')).counts.due);
  assert.match(await pg.innerText('[data-v40-tip="due"]'), new RegExp(`Có ${due} thẻ`));
  assert.ok(await pg.locator('[data-v40-tip]').count() <= 3);
  assert.doesNotMatch(await pg.innerText('#main'), /mô phỏng|AI Insight/);
  for (const q of ['weak', 'week', 'next']) { await B(pg, 'ask', q).click(); assert.ok((await pg.innerText(`[data-v40-answer="${q}"]`)).length > 20); }
  await shot(pg, 'v40-coach');
  await pg.fill('#v40-minutes', '5'); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-v40-tip="rest"]');
  assert.equal(await pg.locator('[data-v40-tip="practice"]').count(), 0);
  assert.equal(await pg.evaluate(() => JSON.parse(localStorage.getItem('eos_minutes'))), 5);
  await pg.evaluate(() => { EOSC.api = async () => { throw Object.assign(new Error('x'), { code: 'network' }); }; EOSC.st.cache = {}; V40.coach = null; render(); });
  await pg.waitForSelector('[data-v38-state="unavailable"]');
  assert.deepEqual(await pg.locator('[data-v40-tip]').evaluateAll((e) => e.map((x) => x.dataset.v40Tip)), ['daily', 'practice']);
  await pg.click('[data-v40-tip="practice"] button');
  assert.equal(await pg.locator('#v40-body').count(), 1);
  await close();
});

test('FE10-8 bản connected chưa đăng nhập: coach và nghe vẫn dùng được, mời đăng nhập, không có số giả; Daily đã đọc thì coach biết', async () => {
  const { pg, close } = await open({ demo: false, page: 'coach' });
  assert.equal(await pg.locator('#main [data-v40-state="signed_out"]').count(), 1);
  assert.deepEqual(await pg.locator('[data-v40-tip]').evaluateAll((e) => e.map((x) => x.dataset.v40Tip)), ['daily', 'practice']);
  await pg.click('button[data-page="daily"]'); await pg.waitForSelector('[data-d39="done"]');
  await pg.locator('[data-d39="done"]').first().click();
  await pg.click('button[data-page="coach"]');
  assert.equal(await pg.locator('[data-v40-tip="daily"]').count(), 0);
  await pg.click('button[data-page="listen"]');
  await B(pg, 'src', 'mine').click();
  assert.equal(await pg.locator('[data-v40-state="signed_out"]').count(), 1);
  for (const p of ['home', 'vocab', 'review', 'daily', 'skills', 'play', 'account', 'history', 'study']) { await pg.click(`button[data-page="${p}"]`); assert.ok((await pg.innerText('#main')).length > 40, p); assert.equal(await pg.locator('#v40-body,#v40-coach').count(), 0); }
  await close();
});

test('FE10-9 responsive 280–1280, sáng/tối: không tràn ngang, axe sạch, bàn phím giữ chỗ', async () => {
  for (const [width, dark] of [[280, true], [390, false], [768, true], [1280, false], [1280, true]]) for (const page of ['listen', 'coach']) {
    const { pg, close } = await open({ page, width, dark });
    await pg.waitForSelector(page === 'listen' ? '.v40-card' : '[data-v40-plan]');
    if (page === 'listen') { await pg.fill('#v40-typed', 'hello wrong words'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.v40-result'); }
    assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 0, `${page} ${width} tràn ngang`);
    assert.deepEqual(await axe(pg), [], `${page} ${width} ${dark}`);
    if (width !== 768) await shot(pg, `v40-${page}-${width}${dark ? '-dark' : ''}`);
    if (page === 'listen') { await B(pg, 'show').focus(); await pg.keyboard.press('Enter'); assert.equal(await pg.evaluate(() => document.activeElement.dataset.v40), 'show'); }
    await close();
  }
});

test('FE10-10 bản demo mở bằng file:// — chạy được, không cần máy chủ', async () => {
  const ctx = await browser.newContext(); const pg = await ctx.newPage(); const errs = [], net = [];
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('request', (r) => /^https?:/.test(r.url()) && net.push(r.url()));
  await pg.goto(pathToFileURL(OUT_DEMO).href);
  await pg.click('button[data-page="listen"]'); assert.equal(await pg.locator('.v40-card').count(), 1);
  await pg.click('button[data-page="coach"]'); await pg.waitForSelector('[data-v40-tip="due"]');
  assert.deepEqual([errs, net], [[], []]);
  await ctx.close();
});

test('FE10-11 gói MVP: đủ file, mã băm khớp, không có khoá; máy chủ trong gói chạy được và không sập khi hỏi bản demo không kèm', async () => {
  const os = await import('node:os'); const { execFileSync, spawn } = await import('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fe10 gói ')); let srv;
  try {
    const line = execFileSync(process.execPath, [path.join(REPO, 'tools', 'package-mvp.mjs'), '--out', tmp], { encoding: 'utf8' });
    const zip = fs.readFileSync(path.join(REPO, 'docs', 'mvp', 'package', 'english-os-mvp-rc2.zip'));
    assert.equal(line.split(' ')[0], sha(zip), 'gói đã commit đúng với mã nguồn');
    execFileSync('unzip', ['-q', path.join(tmp, 'english-os-mvp-rc2.zip'), '-d', tmp]);
    const dir = path.join(tmp, 'ENGLISH_OS_MVP');
    for (const l of fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n')) { const [h, f] = l.split('  '); const b = fs.readFileSync(path.join(dir, f)); assert.equal(sha(b), h, f); assert.doesNotMatch(b.toString('latin1'), /sbp_[a-f0-9]{20}|sb_secret_[A-Za-z0-9]{8}|eyJ[A-Za-z0-9_-]{20}\.eyJ/, f); }
    const port = (Number(process.env.FE10_PORT) || 8793) + 20;
    srv = spawn(process.execPath, ['backend/scripts/serve-frontend.mjs'], { cwd: path.join(dir, 'web'), env: { ...process.env, PORT: String(port) } });
    await new Promise((r, j) => { srv.stdout.once('data', r); srv.once('exit', j); });
    assert.equal((await fetch(`http://localhost:${port}/v3.8-demo`)).status, 404);
    assert.equal(sha(Buffer.from(await (await fetch(`http://localhost:${port}/v4.0`)).arrayBuffer())), sha(fs.readFileSync(OUT)));
  } finally { srv?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
