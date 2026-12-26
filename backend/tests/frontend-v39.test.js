// Nhóm FE9 — V3.9 Daily Discovery (P8-WP2) trong Chromium thật. Không cần Postgres/GoTrue. Mạng thật bị chặn: mọi yêu cầu ra ngoài làm test
// thất bại, trừ FE9-9/10 nơi nguồn Daily được GIẢ LẬP bằng route. Ảnh chụp lưu ở docs/phase8/wp2/ khi đặt EOS_SHOTS=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import * as v38 from '../../frontend/build-v38.mjs';
import { build, unbuild, data, OUT, OUT_DEMO, REMOTE_OFF } from '../../frontend/build-v39.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { chromium } = requireExt('playwright');
const AXE = fs.readFileSync(requireExt.resolve('axe-core/axe.min.js'), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SHOTS = path.join(REPO, 'docs', 'phase8', 'wp2');
const LIST = data().lists[0], NIGHT = Date.parse('2026-12-26T15:00:00Z');     // 22:00 VN
// Bản dựng bật nguồn thật chỉ sống trong bộ nhớ của test, phục vụ qua HTTP. Không dùng file://: Chromium làm mất localStorage khi tải lại trang
// file:// nếu Playwright addInitScript có chạm localStorage (đo với trang TRỐNG: 13/80 lượt; HTTP: 0/160) — lỗi của khung test, không phải của trang.
let remoteSrv;
const PORT = Number(process.env.FE9_PORT) || 8791;
let web, browser;
test.before(async () => { web = await startFrontend({ port: PORT }); browser = await chromium.launch(); const h = build({ remote: true }); remoteSrv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(h); }).listen(PORT + 100, '127.0.0.1'); fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser?.close(); await web?.close(); remoteSrv?.close(); });

async function open({ url = web.url + '/v3.9', at = NIGHT, width = 1280, dark = false, route, seed = {}, ...ctxOpts } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: process.env.EOS_SHOTS ? 2 : 1, ...ctxOpts });
  const net = [], errors = [];
  await ctx.route(/^https?:\/\/(?!localhost:8\d+)/, (r) => { net.push(r.request().url()); return route ? route(r) : r.abort(); });
  if (!url.startsWith('file:')) await ctx.addInitScript(([d, s]) => { if (!localStorage.fe9) { localStorage.fe9 = 1; if (d) localStorage.setItem('eos_theme_playful_v34', '"dark"'); for (const [k, v] of Object.entries(s)) localStorage.setItem('eos_' + k, JSON.stringify(v)); } }, [dark, seed]);
  const pg = await ctx.newPage();
  if (at) await pg.clock.setFixedTime(at);
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await pg.goto(url);
  return { ctx, pg, net, errors, close: async () => { assert.deepEqual(errors, [], 'không lỗi console'); await ctx.close(); } };
}
const daily = async (pg, sel = '.d39-title') => { await pg.click('button[data-page="daily"]'); await pg.waitForSelector(sel); };
const act = (pg, a, k) => pg.locator(`[data-d39="${a}"]${k ? `[data-k="${k}"]` : ''}`).first();
const id = (pg, kind = 'article') => pg.getAttribute(`[data-d39-card="${kind}"]`, 'data-d39-id');
const state = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('eos_dailyV39')));
const overflow = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (pg, name) => { if (process.env.EOS_SHOTS) { await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); } };
async function axe(pg) {
  await pg.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'));
  await pg.evaluate((s) => { (0, eval)(s); }, AXE);
  const r = await pg.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
  return r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message || '')).slice(0, 3).join(' | ')}`);
}

test('FE9-1 bản dựng: khớp nguồn; đảo ngược ra đúng V3.8 rồi V3.6 từng byte; nguồn thật TẮT; V3.6 và V3.7 không đổi', () => {
  for (const [out, demo] of [[OUT, false], [OUT_DEMO, true]]) {
    const h = fs.readFileSync(out, 'utf8');
    assert.equal(h, build({ demo }));
    const back = unbuild(h, { demo });
    assert.equal(sha(back), sha(fs.readFileSync(demo ? v38.OUT_DEMO : v38.OUT)));
    assert.equal(sha(v38.unbuild(back, { demo })), v38.BASELINE_SHA256);
    assert.ok(h.includes(REMOTE_OFF) && !h.includes('remoteEnabled: true'));
    assert.ok(h.includes('Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!'));
    assert.equal(h.includes('D39DEMO'), demo);
  }
  assert.equal(sha(fs.readFileSync(path.join(REPO, 'english-os-v3.6-animated-lac.html'))), v38.BASELINE_SHA256);
  assert.equal(sha(fs.readFileSync(path.join(REPO, 'english-os-v3.7-connected-lac.html'))), 'e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5');
});

test('FE9-2 lần đầu: LAC hỏi chủ đề; chọn yêu thích; thẻ có nguồn, ngày đăng, link gốc; không gọi mạng; không áp lực; không "AI chọn"', async () => {
  const { pg, net, close } = await open();
  await daily(pg);
  assert.match(await pg.textContent('.d39-ask h2'), /Bạn thích chủ đề nào/);
  assert.equal(await act(pg, 'ask-done').isDisabled(), true);
  await shot(pg, 'v39-first-visit');
  await act(pg, 'topic', 'marketing').click();
  await act(pg, 'ask-done').click();
  assert.equal(await pg.locator('.d39-ask').count(), 0);
  const card = pg.locator('[data-d39-card="article"]'), cur = await id(pg), shown = LIST.items.find((x) => x.id === cur);
  assert.equal(shown.topic, 'marketing');
  const text = await card.innerText();
  for (const s of [shown.title, shown.sourceName, 'Ngày đăng', 'Vì bạn chọn Marketing', 'Trang gốc: ' + new URL(shown.url).hostname.replace('www.', '')]) assert.ok(text.includes(s), s);
  const vn = new Date(Date.parse(shown.publishedAt) + 7 * 3600000).toISOString(); assert.ok(text.includes(`${vn.slice(8, 10)}/${vn.slice(5, 7)}/${vn.slice(0, 4)}`));
  const a = card.locator('a.d39-open');
  assert.deepEqual([await a.getAttribute('href'), await a.getAttribute('target'), await a.getAttribute('rel')], [shown.url, '_blank', 'noopener noreferrer']);
  assert.equal(await card.locator('.d39-title').getAttribute('lang'), 'en');
  const all = await pg.innerText('#main');
  assert.doesNotMatch(all, /AI chọn|streak|bỏ lỡ|chuỗi ngày|Lưu vào Kho|undefined|null|NaN/i);
  assert.match(all, /danh sách thử, chưa tự cập nhật/);
  assert.deepEqual(net, []);
  await shot(pg, 'v39-daily-light');
  await close();
});

test('FE9-3 đã đọc, lưu, đổi bài, ẩn: giữ sau khi tải lại; LAC phản ứng; hết bài thì nói rõ; xem lại từ đầu', async () => {
  const { pg, close } = await open({ seed: { dailyV39: { v: 1, prefs: { asked: true, mode: 'fav', topics: ['marketing'] } } } });
  await daily(pg);
  const first = await id(pg);
  await act(pg, 'done', 'article').check();
  assert.equal(await pg.getAttribute('.d39-hero .lac-art', 'data-mood'), 'happy');
  await pg.waitForFunction(() => /Hay quá/.test(document.getElementById('d39-live').textContent));
  await act(pg, 'save', 'article').click();
  await pg.reload(); await daily(pg);
  assert.equal(await id(pg), first, 'cùng ngày giữ nguyên bài');
  assert.equal(await act(pg, 'done', 'article').isChecked(), true);
  assert.equal(await act(pg, 'save', 'article').getAttribute('aria-pressed'), 'true');
  assert.match(await pg.innerText('[data-d39-card="article"] .d39-fit'), /phút/, 'số đo vẫn còn sau khi đọc từ bộ nhớ đệm');
  await pg.click('[data-d39-open="saved"] summary');
  assert.equal(await pg.locator('.d39-list li').count(), 1);
  assert.match(await pg.innerText('.d39-list'), /đã xem/);
  await shot(pg, 'v39-saved');
  const seen = new Set([first]);
  await act(pg, 'swap', 'article').click();
  assert.equal(await pg.getAttribute('.d39-hero .lac-art', 'data-mood'), 'think');
  const hidden = await id(pg); seen.add(hidden);
  await pg.click('[data-d39-open="more-article"] summary'); await act(pg, 'hide', 'article').click();
  for (let i = 0; i < 60 && await id(pg); i++) { const x = await id(pg); assert.ok(!seen.has(x), 'không lặp bài'); seen.add(x); await act(pg, 'swap', 'article').click(); }
  assert.match(await pg.innerText('[data-d39-card="article"]'), /Mình hết bài trong chủ đề này rồi/);
  await shot(pg, 'v39-empty');
  await act(pg, 'restart', 'article').click();
  assert.ok(![first, hidden, null].includes(await id(pg)));
  await act(pg, 'unsave').click();
  assert.match(await pg.innerText('[data-d39-open="saved"]'), /Chưa có bài nào/);
  await close();
});

test('FE9-4 ngày mới: bài khác, không lặp bài đã đọc; mở trước 21:30 vẫn là danh sách tối hôm trước; quá 7 ngày → bài bền lâu, không gọi là "hôm nay"', async () => {
  const { pg, close } = await open({ seed: { dailyV39: { v: 1, prefs: { asked: true } } } });
  await daily(pg); const first = await id(pg); await act(pg, 'done', 'article').check();
  await pg.clock.setFixedTime(Date.parse('2026-12-27T03:00:00Z')); await pg.reload(); await daily(pg);
  assert.equal(await id(pg), first, 'sáng 27/12 vẫn là danh sách 26/12');
  assert.equal(await pg.locator('[data-d39-state="stale"]').count(), 0);
  await pg.clock.setFixedTime(Date.parse('2026-12-27T15:00:00Z')); await pg.reload(); await daily(pg);
  assert.notEqual(await id(pg), first);
  assert.match(await pg.innerText('[data-d39-state="stale"]'), /chưa có bài mới[\s\S]*26\/12/);
  assert.equal(await pg.getAttribute('.d39-hero .lac-art', 'data-mood'), 'rest');
  await pg.clock.setFixedTime(Date.parse('2027-01-20T15:00:00Z')); await pg.reload(); await daily(pg);
  assert.match(await pg.innerText('.d39-listline'), /Bộ bài bền lâu/);
  assert.match(await pg.innerText('[data-d39-card="article"]'), /Bài bền lâu[\s\S]*Chưa rõ/);
  await close();
});

test('FE9-5 sở thích: phút, độ khó, chủ đề chưa có nguồn, tắt tải, xoá dữ liệu có hỏi lại; bàn phím giữ đúng chỗ', async () => {
  const { pg, close } = await open({ seed: { dailyV39: { v: 1, prefs: { asked: true } } } });
  await daily(pg);
  await pg.click('[data-d39-open="prefs"] summary');
  await act(pg, 'set', 'level').selectOption('medium');
  assert.match(await pg.innerText('[data-d39-card="article"] .d39-facts'), /Vừa/);
  await act(pg, 'set', 'minutes').focus(); await act(pg, 'set', 'minutes').selectOption('5');
  assert.match(await pg.innerText('[data-d39-card="article"] .d39-fit'), /5 phút/);
  assert.equal(await pg.evaluate(() => document.activeElement.dataset.k), 'minutes', 'tiêu điểm ở lại ô vừa đổi');
  // Mở khung rồi thao tác trong cùng một nhịp (trước khi sự kiện toggle kịp đến) → khung vẫn mở.
  assert.equal(await pg.evaluate(() => { const d = document.querySelector('[data-d39-open="how"]'); d.open = true; document.querySelector('[data-d39="save"]').click(); document.querySelector('[data-d39="save"]').click(); return document.querySelector('[data-d39-open="how"]').open; }), true);
  await act(pg, 'mode', 'fav').click(); await act(pg, 'topic', 'logistics').focus(); await pg.keyboard.press('Enter');
  assert.equal(await pg.evaluate(() => document.activeElement.dataset.k), 'logistics');
  assert.match(await pg.innerText('[data-d39-card="article"]'), /chưa có nguồn tự động/);
  await shot(pg, 'v39-preferences');
  await act(pg, 'fetch').uncheck();
  assert.equal(await pg.locator('[data-d39-state="off"]').count(), 1);
  await act(pg, 'fetch-on').click();
  assert.equal((await state(pg)).prefs.fetch, true);
  await act(pg, 'save', 'audio').click();
  await act(pg, 'wipe').click(); await act(pg, 'wipe-no').click(); assert.equal(Object.keys((await state(pg)).saved).length, 1);
  await act(pg, 'wipe').click(); await act(pg, 'wipe-yes').click(); await pg.waitForSelector('.d39-ask');
  const s = await state(pg); assert.deepEqual([s.saved, s.seen, s.prefs.asked], [{}, {}, false]);
  await close();
});

test('FE9-6 bản demo (file://): đủ trạng thái đang tải, chưa có bài mới, mất mạng, lỗi, bền lâu, sang ngày mới; không gọi mạng', async () => {
  const { pg, net, close } = await open({ url: 'file://' + OUT_DEMO, at: null });
  await daily(pg); await act(pg, 'ask-auto').click();
  await pg.click('.d39-demo summary');
  const go = async (m, sel) => { await pg.evaluate((x) => D39DEMO.set(x), m); await pg.waitForSelector(sel); };
  await go('loading', '[data-d39-state="loading"][aria-busy="true"]'); assert.equal(await pg.locator('[data-d39-open="saved"]').count(), 1, 'đang tải không chặn Đã lưu'); await shot(pg, 'v39-state-loading');
  await go('stale', '[data-d39-state="stale"]'); assert.match(await pg.innerText('[data-d39-state="stale"]'), /25\/12/); assert.match(await pg.innerText('[data-d39-card="article"] .d39-tags'), /Từ danh sách 25\/12/, 'không gọi bài cũ là "Bài mới"'); assert.equal(await pg.getAttribute('.d39-hero .lac-art', 'data-mood'), 'rest'); await shot(pg, 'v39-state-stale');
  await go('offline', '[data-d39-state="offline"]'); assert.match(await pg.innerText('[data-d39-state="offline"]'), /Chưa có mạng[\s\S]*25\/12/); await shot(pg, 'v39-state-offline');
  await go('error', '[data-d39-state="error"]'); assert.ok(await id(pg), 'lỗi vẫn có bài bền lâu để đọc'); await shot(pg, 'v39-state-error');
  await go('evergreen', '.d39-title'); assert.match(await pg.innerText('.d39-listline'), /bền lâu/);
  await go('ok', '.d39-title'); const a = await id(pg);
  await pg.evaluate(() => D39DEMO.next()); await pg.waitForFunction(() => /27\/12/.test(document.querySelector('.d39-listline')?.innerText || ''));
  assert.notEqual(await id(pg), a); await shot(pg, 'v39-demo-next-day');
  assert.deepEqual(net, []); await close();
});

test('FE9-7 responsive 280–1280 sáng/tối: không tràn ngang; giảm chuyển động; axe WCAG AA ở Daily và Hôm nay', async () => {
  for (const [width, dark] of [[280, true], [390, false], [390, true], [768, false], [1280, false], [1280, true]]) {
    const { pg, close } = await open({ width, dark, reducedMotion: width === 390 ? 'reduce' : 'no-preference', seed: { dailyV39: { v: 1, prefs: { asked: false, mode: 'fav', topics: ['design'] } } } });
    await daily(pg);
    await pg.evaluate(() => document.querySelectorAll('#d39-body details').forEach((d) => { d.open = true; }));
    assert.ok(await overflow(pg) <= 0, `tràn ngang ở ${width}`);
    assert.deepEqual(await axe(pg), [], `axe Daily ${width} ${dark ? 'tối' : 'sáng'}`);
    if (width === 390) assert.equal(await pg.evaluate(() => getComputedStyle(document.querySelector('.lac-motion')).animationName), 'none');
    await act(pg, 'ask-auto').click(); await pg.evaluate(() => scrollTo(0, 0));
    await pg.evaluate(() => document.querySelectorAll('#d39-body details').forEach((d) => { d.open = false; }));
    if (dark || width < 1280) await shot(pg, `v39-daily-${width}${dark ? '-dark' : ''}`);
    await pg.click('button[data-page="home"]'); await pg.waitForSelector('[data-d39-home="article"] h3[lang="en"]');
    assert.ok(await overflow(pg) <= 0, `trang Hôm nay tràn ngang ở ${width}`);
    assert.deepEqual(await axe(pg), [], `axe Hôm nay ${width}`);
    if (width === 1280 && !dark) await shot(pg, 'v39-home');
    await close();
  }
});

test('FE9-8 Hôm nay hiện đúng bài của Daily; các trang V3.8 khác vẫn mở được; bộ nhớ đầy không vỡ', async () => {
  const { pg, close } = await open();
  await daily(pg); const t = await pg.innerText('#d39-t-article');
  await pg.click('button[data-page="home"]');
  assert.equal(await pg.innerText('[data-d39-home="article"] h3'), t);
  await pg.click('[data-d39-home="article"] button'); await pg.waitForSelector('.d39-title');
  for (const p of ['vocab', 'review', 'skills', 'coach', 'play', 'account', 'history', 'study']) { await pg.click(`button[data-page="${p}"]`); assert.ok((await pg.innerText('#main')).length > 40, p); assert.equal(await pg.locator('#d39-body').count(), 0); }
  await pg.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('q', 'QuotaExceededError'); }; });
  await daily(pg); await act(pg, 'done', 'article').check();
  assert.equal(await act(pg, 'done', 'article').isChecked(), true);
  await close();
});

const REMOTE = 'https://raw.githubusercontent.com/khanh3m/english-os-daily/main/data/';
const cors = (body, status = 200) => ({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });
test('FE9-9 bộ nối nguồn thật (bản dựng riêng cho test, mạng giả lập): tải một lần mỗi ngày, không gửi sở thích, lọc mục độc; tắt thì không còn yêu cầu nào', async () => {
  const evil = { ...LIST.items[0], id: 'e'.repeat(16), url: 'https://evil.example/x' }, xss = { ...LIST.items.find((i) => i.topic === 'marketing'), id: 'a'.repeat(16), title: '<img src=x onerror="window.__xss=1"> hello there' };
  const headers = [];
  const { pg, net, close } = await open({ url: `http://localhost:${PORT + 100}/`, seed: { dailyV39: { v: 1, prefs: { asked: true, mode: 'fav', topics: ['marketing'] } } }, route: (r) => { headers.push(r.request().headers()); return r.fulfill(cors(r.request().url().endsWith('index.json') ? { schemaVersion: 1, latest: LIST.date, dates: [LIST.date] } : { ...LIST, items: [evil, xss] })); } });
  await daily(pg); await pg.waitForFunction(() => /onerror/.test(document.getElementById('d39-t-article')?.textContent || ''));
  assert.equal(await pg.evaluate(() => window.__xss), undefined);
  assert.equal(await pg.evaluate(() => D39.lists[0].items.length), 1, 'mục trỏ ra tên miền lạ bị loại');
  assert.doesNotMatch(await pg.innerText('#main'), /danh sách thử/);
  await act(pg, 'swap', 'article').click(); await pg.reload(); await daily(pg);
  assert.deepEqual(net, [REMOTE + 'index.json', REMOTE + 'lists/2026-12-26.json'], 'đúng một lượt tải trong ngày');
  for (const h of headers) assert.ok(!h.cookie && !h.referer && !h.authorization);
  await pg.click('[data-d39-open="prefs"] summary'); await act(pg, 'fetch').uncheck();
  await pg.clock.setFixedTime(NIGHT + 86400000); await pg.reload(); await daily(pg);
  assert.equal(net.length, 2, 'đã tắt → không còn yêu cầu mạng; trạng thái: ' + JSON.stringify(await pg.evaluate(() => localStorage.eos_dailyV39)));
  assert.equal(await pg.locator('[data-d39-state="off"]').count(), 1);
  await close();
});
test('FE9-10 bộ nối nguồn thật khi hỏng: mất mạng, HTTP 500, JSON hỏng → vẫn có bài, thử lại được; có mạng lại thì tự tải', async () => {
  let mode = 'down';
  const { pg, net, close } = await open({ url: `http://localhost:${PORT + 100}/`, seed: { dailyV39: { v: 1, prefs: { asked: true } } }, route: (r) => (mode === 'down' ? r.abort('internetdisconnected') : mode === '500' ? r.fulfill(cors('x', 500)) : mode === 'bad' ? r.fulfill(cors('<html>')) : r.fulfill(cors(r.request().url().endsWith('index.json') ? { schemaVersion: 1, latest: LIST.date, dates: [LIST.date] } : LIST))) });
  await daily(pg, '[data-d39-state="offline"]'); assert.ok(await id(pg));
  const n = net.length; await pg.click('button[data-page="home"]'); await daily(pg); assert.equal(net.length, n, 'không gọi lặp khi đang lỗi');
  for (const m of ['500', 'bad']) { mode = m; await act(pg, 'retry').click(); await pg.waitForSelector('[data-d39-state="error"]'); assert.ok(await id(pg)); }
  mode = 'down'; await act(pg, 'retry').click(); await pg.waitForSelector('[data-d39-state="offline"]');
  mode = 'ok'; await pg.evaluate(() => window.dispatchEvent(new Event('online')));
  await pg.waitForFunction(() => /Danh sách ngày 26\/12/.test(document.querySelector('.d39-listline')?.innerText || ''));
  assert.equal(await pg.locator('.d39-note').count(), 0);
  await close();
});
test('FE9-11 máy chủ tĩnh: /v3.9 và /v3.9-demo; CSP chưa cho phép nguồn Daily; "/" vẫn là V3.7', async () => {
  for (const [p, re] of [['/v3.9', /V3\.9 — Learn/], ['/v3.9-demo', /V3\.9 — Bản demo/], ['/', /V3\.7/]]) { const r = await fetch(web.url + p); assert.equal(r.status, 200); assert.doesNotMatch(r.headers.get('content-security-policy'), /githubusercontent/); assert.match(await r.text(), re); }
});
