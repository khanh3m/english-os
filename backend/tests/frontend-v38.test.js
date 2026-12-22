// Nhóm FE8 — V3.8 Connected Dashboard (Phase 6C WP8) trong Chromium thật trên stack CỤC BỘ (gateway + GoTrue + Postgres 14 migration).
// Dữ liệu chỉ TỔNG HỢP: phiên/kết quả/kiến thức do mã extension thật đồng bộ (syncAs) + kiến thức/nhật ký ôn đẩy qua API.
// Không có thao tác remote nào. Ảnh chụp thật lưu ở docs/phase6/wp8/.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { gateway, ROOT, uuid, LOCAL_PUBLISHABLE_KEY, api, API } from './helpers.js';
import { waitForCode } from '../scripts/smtp-sink.mjs';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import { build, unbuild, BASELINE_SHA256, OUT, OUT_DEMO } from '../../frontend/build-v38.mjs';

const REPO = path.resolve(ROOT, '..');
const V36 = path.join(REPO, 'english-os-v3.6-animated-lac.html');
const V37 = path.join(REPO, 'english-os-v3.7-connected-lac.html');
const V37_SHA256 = 'e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5';
const SHOTS = path.join(REPO, 'docs', 'phase6', 'wp8');
const REST = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { backend, page: pageGen, EXAM_DET, IDBFactory } = requireExt('./tests/helpers/env.js');
const { chromium } = requireExt('playwright');
const AXE = fs.readFileSync(requireExt.resolve('axe-core/axe.min.js'), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const DAY = 86400000;
const INSTALL = '00000000-0000-4000-8000-0000000000f8';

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

async function syncAs(email) {
  // "Extension" thật (0.4.0) đồng bộ một phiên làm bài + kết quả + kiến thức cho tài khoản email.
  const factory = new IDBFactory();
  const name = 'fe8-' + uuid();
  const now = () => Date.now();
  const b = backend({ now, factory, name });
  const L = b.LAC;
  const store = new L.AuthStore(factory, 'auth-' + name);
  const auth = new L.AuthClient({ store, now, hasPermission: async () => true });
  const apiC = new L.ApiClient({ auth });
  const batches = new L.BatchStore({ db: b.db, now });
  const cloud = new L.CloudSync({ db: b.db, storage: b.storage, queue: b.queue, store, auth, api: apiC, engine: new L.SyncEngine({ queue: b.queue, batches, now }), batches, now });
  await cloud.configure({ supabaseUrl: g.url, publishableKey: LOCAL_PUBLISHABLE_KEY });
  const since = Date.now();
  await cloud.requestOtp(email);
  await cloud.verifyOtp(email, await waitForCode(email, since), { deviceLabel: 'Máy FE8' });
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
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in', meaning: 'tham gia' }, masteryLevel: 1 });
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: '<img src=x onerror="window.__xss=1">', meaning: '<b>đậm?</b>' }, masteryLevel: 0 });
  const r = await cloud.run('fe8');
  assert.equal(r.state, 'ok', JSON.stringify(r.error));
  for (const t of ['session', 'result', 'knowledge']) assert.ok(r.entities[t].acked >= 1 && r.entities[t].failed === 0, `${t}: ${JSON.stringify(r.entities[t])}`);
}

function k13(type, title, createdAt, over = {}) {
  return { knowledgeId: uuid(), type, title, fields: { term: title, meaning: 'nghĩa tổng hợp ' + title }, note: '', tags: ['fe8'], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt, updatedAt: createdAt, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed', learningStatus: 'new', ...over };
}
/** Cách đây `ms`, nhưng không lùi quá đầu ngày hôm nay giờ VN — nếu không, chạy test ngay sau nửa đêm VN (17:00Z) thì lượt ôn "vừa xong" rơi
 *  sang hôm qua và mục (hạn +1 ngày) thành "đến hạn hôm nay" một cách ĐÚNG ĐẮN, làm sai giả định của dữ liệu mẫu. */
const todayVN = (now, ms) => now - Math.min(ms, Math.floor(((now + 7 * 3600000) % 86400000) / 2));
let seq = 0;
const rev = (knowledgeId, at, over = {}) => ({ reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null, reviewedAt: at, installId: INSTALL,
  clientSeq: ++seq, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...over });

// Thêm kiến thức 1.3 + nhật ký ôn (dữ liệu tổng hợp) qua API cho cùng tài khoản.
async function seedReview(token) {
  const u = { token };
  // Phiên làm bài do extension đồng bộ → gắn hai mục kiến thức vào phiên (source.sessionId) để kiểm "kiến thức thuộc phiên".
  const sid = (await api(g.url, token, 'GET', '/v1/sessions?limit=5')).body.items[0].sessionId;
  u.deviceId = (await api(g.url, u.token, 'POST', '/v1/devices', { label: 'Máy FE8 1.3', extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId;
  const now = Date.now();
  const K = {
    due: k13('vocabulary', 'invoice', now - 30 * DAY, { source: { sessionId: sid, partLabel: 'Part 5', questionNumber: 101 } }),
    weak: k13('idiom', 'break the ice', now - 20 * DAY, { source: { sessionId: sid, partLabel: 'Part 7' } }),
    fresh: k13('phrasalVerb', 'carry out', now - 2 * DAY),
    sense1: k13('vocabulary', 'account', now - 3 * DAY, { senseKey: 'n. tài khoản' }),
    sense2: k13('vocabulary', 'account', now - 3 * DAY, { senseKey: 'n. lời giải thích', fields: { term: 'account', meaning: 'lời giải thích' } }),
    later: k13('grammar', 'present perfect', now - 25 * DAY, { fields: { pattern: 'have + V3', usage: 'kinh nghiệm' } }),
    testItem: k13('vocabulary', 'testword-hidden', now - DAY, { testData: true }),
  };
  const r = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: Object.values(K).map((record) => ({ record })) });
  assert.equal(r.body.counts.rejected, 0, r.text);
  const L = [rev(K.due.knowledgeId, now - 20 * DAY), rev(K.weak.knowledgeId, now - 4 * DAY), rev(K.weak.knowledgeId, todayVN(now, 3 * 3600000), { grade: 'again' }),
    rev(K.later.knowledgeId, now - 10 * DAY), rev(K.later.knowledgeId, now - 2 * DAY), rev(K.sense1.knowledgeId, todayVN(now, 3600000))];
  const rl = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: L });
  assert.equal(rl.body.counts.rejected, 0, rl.text);
  return { u, K };
}

async function webSignIn(pg, email) {
  await pg.click('button[data-page="account"]');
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

async function axeRun(pg) {
  // Nút V3.6 có `transition: background .16s`: đo tương phản khi màu nền đang chuyển (vd. nút vừa hết active) cho kết quả của khung
  // hình trung gian. Chờ mọi CSS transition kết thúc để axe đo màu cuối cùng (hoạt ảnh lặp vô hạn của mascot không phải transition).
  await pg.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'));
  // V3.6 gán đè biến toàn cục `performance` (lỗi kế thừa, ghi ở WP8_FINDING_REGISTRY) → axe cần đối tượng gốc, chỉ hoán đổi khi chạy axe.
  await pg.evaluate((s) => { const v = window.performance; window.performance = window.__perf; try { (0, eval)(s); } finally { window.performance = v; } }, AXE);
  const res = await pg.evaluate(async () => {
    const v = window.performance; window.performance = window.__perf;
    try { return await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }); } finally { window.performance = v; }
  });
  return res.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
}
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, ...opts });
  await ctx.addInitScript(() => { window.__perf = window.performance; });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, pg, errors };
}
const go = async (pg, page, sel) => { await pg.click(`button[data-page="${page}"]`); if (sel) await pg.waitForSelector(sel); };
const shot = (pg, name, full = true) => pg.screenshot({ path: path.join(SHOTS, name), fullPage: full });

test('FE8-1 bản dựng: V3.6 không đổi; V3.8 = V3.6 + thay thế liệt kê (đảo ngược ra đúng byte); V3.7 không đổi; demo tách riêng; câu nghỉ giữ nguyên', () => {
  assert.equal(sha(fs.readFileSync(V36)), BASELINE_SHA256);
  assert.equal(sha(fs.readFileSync(V37)), V37_SHA256, 'V3.7 Connected giữ nguyên');
  const v38 = fs.readFileSync(OUT, 'utf8');
  assert.equal(v38, build(), 'file V3.8 trong repo khớp bản dựng từ nguồn');
  assert.equal(sha(Buffer.from(unbuild(v38), 'utf8')), BASELINE_SHA256, 'đảo ngược → V3.6 từng byte');
  const demo = fs.readFileSync(OUT_DEMO, 'utf8');
  assert.equal(demo, build({ demo: true }));
  assert.equal(sha(Buffer.from(unbuild(demo, { demo: true }), 'utf8')), BASELINE_SHA256);
  assert.ok(!v38.includes('V38DEMO') && !v38.includes('demo.invalid'), 'bản connected KHÔNG chứa dữ liệu demo');
  assert.ok(demo.includes('V38DEMO'));
  for (const h of [v38, demo]) {
    assert.ok(h.includes(REST), 'giữ nguyên câu nghỉ V3.6');
    assert.ok(!/sb_secret_[A-Za-z0-9_-]{16,}|eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(h), 'không có khoá bí mật');
    assert.ok(!/service_role/.test(h));
  }
  // V3.8 không tự tính SRS: không có hệ số/khoảng ôn nào trong lớp V3.8 (chỉ đọc từ API).
  const js38 = fs.readFileSync(path.join(REPO, 'frontend/src/v38.js'), 'utf8');
  assert.ok(!/ease\s*[*=]|intervalDays\s*=|Math\.round\([^)]*ease/.test(js38));
  // Lớp V3.8 chỉ gọi GET (mọi EOSC.api trong v38.js).
  for (const m of js38.matchAll(/EOSC\.api\('([A-Z]+)'/g)) assert.equal(m[1], 'GET');
});

test('FE8-2 Connected: Kho/Ôn tập/Tiến độ/Lịch sử/Hôm nay từ dữ liệu thật; khớp API; chỉ GET; không dữ liệu minh hoạ; không XSS; bàn phím; axe sáng/tối; ảnh', async () => {
  const email = `fe8-${uuid()}@example.test`;
  await syncAs(email);
  const { ctx, pg, errors } = await newPage();
  await pg.goto(web.url + '/v3.8');
  assert.match(await pg.title(), /V3\.8/);
  // Chưa đăng nhập: trang dashboard không hiện số giả, có lối vào bản minh hoạ có nhãn.
  await pg.click('button[data-page="vocab"]');
  assert.equal(await pg.locator('#main [data-v38-state="demo"]').count(), 1, 'chưa kết nối máy chủ → bản mẫu có nhãn DỮ LIỆU MINH HOẠ');
  await webSignIn(pg, email);
  // Gieo thêm kiến thức 1.3 + nhật ký ôn tổng hợp bằng chính phiên của trang (không gửi thêm OTP cho cùng email).
  const { u, K } = await seedReview(await pg.evaluate(() => EOSC.st.session.accessToken));
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  const prog = (await api(g.url, u.token, 'GET', '/v1/knowledge/progress')).body;

  const calls = [];
  pg.on('request', (r) => { if (r.url().includes(API)) calls.push(`${r.method()} ${new URL(r.url()).pathname.replace(API, '')}`); });

  // ---- Hôm nay
  await go(pg, 'home', '[data-v38-metric="ov-due"]');
  assert.equal(await pg.textContent('[data-v38-metric="ov-due"] .v38-big'), String(prog.counts.due));
  assert.equal(await pg.textContent('[data-v38-metric="ov-knowledge"] .v38-big'), String(prog.totals.knowledge));
  assert.match(await pg.textContent('.welcome h1'), /^Hello, (bạn|.+)!$/);
  assert.ok(!(await pg.textContent('.welcome h1')).includes('Việt'), 'không còn tên mẫu cố định');
  assert.ok(await pg.locator('#main .v38-src-demo').count() >= 1, 'widget còn là mẫu (Daily Discovery/Play) có nhãn minh hoạ');
  assert.equal(await pg.locator('#main .home-stats').count(), 0, 'số mẫu V3.6 bị thay bằng tổng quan thật');
  await shot(pg, 'v38-home.png');

  // ---- Kho tri thức
  await go(pg, 'vocab', '.v38-card');
  const cards = await pg.locator('.v38-card').count();
  assert.equal(cards, prog.totals.knowledge, 'mỗi mục thật một thẻ (trừ mục lưu trữ); không mục dữ liệu thử');
  const kho = await pg.textContent('#v38-bank');
  assert.ok(!kho.includes('testword-hidden'), 'không trộn testData');
  assert.ok(kho.includes('<img src=x onerror="window.__xss=1">'), 'nội dung HTML hiển thị dạng chữ');
  assert.equal(await pg.locator('#main img').count(), 0);
  assert.match(kho, /\+1 nghĩa khác/, 'nhiều nghĩa theo senseKey');
  assert.match(kho, /n\. tài khoản/);
  // phím "/" → ô tìm; gõ không dấu
  await pg.locator('body').click({ position: { x: 5, y: 5 } });
  await pg.keyboard.press('/');
  assert.equal(await pg.evaluate(() => document.activeElement && document.activeElement.id), 'v38-q');
  await pg.keyboard.type('tai khoan');
  await pg.waitForFunction(() => document.querySelectorAll('.v38-card').length === 1);
  await pg.fill('#v38-q', '');
  await pg.waitForFunction((n) => document.querySelectorAll('.v38-card').length === n, cards);
  // lọc theo trạng thái "Cần củng cố"
  await pg.selectOption('.v38-sel:has-text("Trạng thái") select', 'consolidate');
  assert.deepEqual(await pg.$$eval('.v38-card .t', (n) => n.map((x) => x.textContent)), ['break the ice']);
  await pg.selectOption('.v38-sel:has-text("Trạng thái") select', 'all');
  await shot(pg, 'v38-vocab.png');
  // chi tiết: hộp thoại, Esc đóng, focus trở lại thẻ
  const card = pg.locator(`.v38-card[data-v38-id="${K.weak.knowledgeId}"]`);
  await card.focus();
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('.v38-dialog[role="dialog"][aria-modal="true"]');
  const dlg = await pg.textContent('.v38-dialog');
  assert.match(dlg, /break the ice/);
  assert.match(dlg, /Cần củng cố/);
  assert.match(dlg, /LAC Copilot/);
  assert.equal(await pg.locator('.v38-dialog input, .v38-dialog textarea, .v38-dialog [contenteditable]').count(), 0, 'chi tiết chỉ xem');
  await shot(pg, 'v38-vocab-detail.png', false);
  assert.deepEqual(await axeRun(pg), [], 'axe hộp thoại chi tiết');
  await pg.keyboard.press('Escape');
  assert.equal(await pg.locator('.v38-dialog').count(), 0);
  assert.equal(await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-v38-id')), K.weak.knowledgeId, 'focus trở lại');

  // ---- Ôn tập
  await go(pg, 'review', '[data-v38-metric="dueToday"]');
  for (const [m, k] of [['dueToday', 'dueToday'], ['overdue', 'overdue'], ['new', 'new'], ['consolidate', 'consolidate'], ['mastered', 'mastered']]) {
    assert.equal(await pg.textContent(`[data-v38-metric="${m}"] .v38-big`), String(prog.counts[k]), `metric ${m}`);
  }
  assert.equal(await pg.textContent('[data-v38-metric="upcoming7"] .v38-big'), String(prog.upcoming.reduce((s, x) => s + x.count, 0)));
  const rv = await pg.textContent('#v38-review');
  assert.match(rv, /SRS v2/);
  assert.match(rv, /24 giờ/);
  assert.match(rv, /LAC Copilot/);
  assert.equal(await pg.locator('#main .lac-companion').count(), 1, 'LAC hiện ở trang ôn tập');
  assert.equal(await pg.locator('#v38-review button:has-text("Nhớ rồi"), #v38-review button:has-text("Chưa nhớ")').count(), 0, 'không ôn tương tác trên web');
  await shot(pg, 'v38-review.png');

  // ---- Tiến độ
  await go(pg, 'skills', '[data-v38-metric="knowledge"]');
  const sk = await pg.textContent('#v38-progress');
  assert.ok(!/\d+\s*%/.test(sk), 'không phần trăm năng lực');
  assert.match(sk, /Concept/);
  assert.equal(await pg.textContent('[data-v38-metric="reviews6w"] .v38-big'), String(prog.totalReviews));
  await shot(pg, 'v38-progress.png');

  // ---- Lịch sử học
  await go(pg, 'history', '.v38-session');
  const hs = await pg.textContent('#v38-history');
  assert.match(hs, /Mock TOEIC Test A/, 'phiên thật từ extension');
  assert.match(hs, /bắt đầu .* kết thúc/);
  assert.match(hs, /Khác với tổng kết trong LAC Copilot/);
  await pg.click('.v38-session summary');
  const ses = await pg.textContent('.v38-session');
  assert.match(ses, /invoice/, 'kiến thức thuộc phiên');
  assert.match(ses, /break the ice/);
  assert.match(ses, /2 mục kiến thức/);
  await shot(pg, 'v38-history.png');

  // ---- Không dữ liệu minh hoạ trong các trang Connected; chỉ GET
  for (const [p, sel] of [['vocab', '.v38-card'], ['review', '[data-v38-metric]'], ['skills', '[data-v38-metric]'], ['history', '.v38-session']]) {
    await go(pg, p, sel);
    assert.equal(await pg.locator('#main [data-v38-state="demo"], #main .v38-src-demo').count(), 0, `${p}: không có dữ liệu minh hoạ`);
    assert.ok(await pg.locator('#main .v38-src-live').count() >= 1, `${p}: có nhãn dữ liệu thật`);
  }
  assert.ok(calls.length > 5);
  assert.deepEqual(calls.filter((c) => !c.startsWith('GET ')), [], 'dashboard chỉ đọc');
  assert.equal(await pg.evaluate(() => window.__xss), undefined);

  // ---- axe sáng + tối, ảnh tối
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await pg.click('#themeSwitch');
    for (const [p, sel] of [['home', '[data-v38-metric="ov-due"]'], ['vocab', '.v38-card'], ['review', '[data-v38-metric]'], ['skills', '[data-v38-metric]'], ['history', '.v38-session']]) {
      await go(pg, p, sel);
      assert.deepEqual(await axeRun(pg), [], `axe ${theme} ${p}`);
    }
  }
  await go(pg, 'review', '[data-v38-metric]');
  await shot(pg, 'v38-review-dark.png');
  await pg.click('#themeSwitch');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE8-3 responsive 390/768 + giảm chuyển động: không tràn ngang, spinner tắt; tài khoản trống → "—"/trống, không số giả', async () => {
  const email = `fe8-empty-${uuid()}@example.test`;
  const { ctx, pg, errors } = await newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await pg.goto(web.url + '/v3.8');
  await webSignIn(pg, email);
  for (const w of [390, 768]) {
    await pg.setViewportSize({ width: w, height: 900 });
    for (const [p, sel] of [['vocab', '.v38-empty'], ['review', '[data-v38-metric]'], ['skills', '[data-v38-metric]'], ['history', '#v38-history .home-stats'], ['home', '[data-v38-metric="ov-due"]']]) {
      await pg.evaluate((pp) => { current = pp; render(); }, p);
      await pg.waitForSelector(sel);
      const over = await pg.evaluate(() => document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth);
      assert.ok(over <= 1, `${w}px ${p}: tràn ngang ${over}px`);
    }
  }
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.evaluate(() => { current = 'review'; render(); });
  await pg.waitForSelector('[data-v38-metric]');
  assert.equal(await pg.textContent('[data-v38-metric="dueToday"] .v38-big'), '0', 'đã có nguồn thật: 0 là số thật');
  assert.match(await pg.textContent('#v38-review'), new RegExp(REST.replace(/[.*+?^${}()|[\]\\!]/g, '\\$&')), 'câu nghỉ V3.6 khi không có gì đến hạn');
  await shot(pg, 'v38-review-390.png');
  await pg.evaluate(() => { current = 'history'; render(); });
  await pg.waitForSelector('#v38-history .home-stats');
  assert.deepEqual(await pg.$$eval('#v38-history .home-stat strong', (n) => n.map((x) => x.textContent)), ['—', '—', '—'], 'thời gian chưa có → "—"');
  await pg.evaluate(() => { current = 'vocab'; render(); });
  await pg.waitForSelector('.v38-empty');
  await shot(pg, 'v38-vocab-empty-390.png');
  // giảm chuyển động: spinner không quay
  await pg.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<span class="v38-spin" id="sp"></span>'));
  assert.equal(await pg.evaluate(() => getComputedStyle(document.getElementById('sp')).animationName), 'none');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE8-4 trạng thái lỗi: hết phiên → đăng nhập lại; API không phản hồi; ngoại tuyến; DB chưa nâng cấp; chưa đăng nhập', async () => {
  const email = `fe8-err-${uuid()}@example.test`;
  const { ctx, pg } = await newPage();
  await pg.goto(web.url + '/v3.8');
  await webSignIn(pg, email);
  // DB chưa nâng cấp (503 db_version_unsupported) — giả lập phản hồi máy chủ cho riêng /knowledge/*
  await pg.route('**/v1/knowledge/progress', (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: { 'retry-after': '300' }, body: JSON.stringify({ error: { code: 'db_version_unsupported', message: 'x', retry: 'backoff' } }) }));
  await go(pg, 'review', '[data-v38-state="db_version"]');
  await shot(pg, 'v38-state-db-version.png', false);
  await pg.unroute('**/v1/knowledge/progress');
  // API không phản hồi (mạng hỏng tới máy chủ)
  await pg.route('**/v1/knowledge/**', (r) => r.abort('connectionrefused'));
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  await go(pg, 'skills', '[data-v38-state="unavailable"]');
  await pg.unroute('**/v1/knowledge/**');
  // Ngoại tuyến
  await ctx.setOffline(true);
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  await go(pg, 'vocab', '[data-v38-state="offline"]');
  await shot(pg, 'v38-state-offline.png', false);
  await ctx.setOffline(false);
  // Hết phiên: token và refresh token không còn hợp lệ → yêu cầu đăng nhập lại, không vỡ trang
  await pg.evaluate(() => { EOSC.st.session = { ...EOSC.st.session, accessToken: 'het.han.roi', refreshToken: 'khong-hop-le', expiresAt: 0 }; EOSC.st.cache = {}; });
  await go(pg, 'review', '[data-v38-state="unauthorized"]');
  assert.match(await pg.textContent('[data-v38-state="unauthorized"]'), /Đăng nhập lại/);
  await shot(pg, 'v38-state-unauthorized.png', false);
  // Đã cấu hình nhưng đăng xuất → trang dashboard yêu cầu đăng nhập, không số giả
  await pg.evaluate(() => EOSC.signOut());
  await go(pg, 'vocab', '[data-v38-state="signed_out"]');
  assert.equal(await pg.locator('.v38-card, [data-v38-metric]').count(), 0);
  await go(pg, 'history', '[data-v38-state="signed_out"]');
  await ctx.close();
});

test('FE8-5 IDA-07: 001 liên kết Daily Discovery đúng; 002 LAC bấm lần hai không kẹt; 004 localStorage đầy không vỡ; 003 phím tắt bỏ qua contentEditable', async () => {
  const { ctx, pg, errors } = await newPage();
  await pg.goto(web.url + '/v3.8');
  // 001
  await go(pg, 'daily');
  const topics = await pg.evaluate(() => ({ a: disTopics[disState.a], b: disTopics[disState.b], custom: disState.custom }));
  const hrefs = await pg.$$eval('#main a.link', (n) => n.map((x) => x.getAttribute('href')));
  if (!topics.custom) {
    assert.ok(hrefs.includes(topics.a[4]), `bài đọc = URL chủ đề (${topics.a[4]}), không phải mã màu`);
    assert.ok(hrefs.some((h) => h === 'https://www.youtube.com/results?search_query=' + encodeURIComponent(topics.b[5] + ' English explanation subtitles')), 'video tìm theo từ khoá');
  }
  for (const h of hrefs) assert.match(h, /^https:\/\//, 'mọi liên kết là https');
  // 002
  await go(pg, 'home', '.welcome');
  const lac = pg.locator('[aria-label="Chào LAC"]').first();
  await lac.click();
  assert.equal(await pg.evaluate(() => lacMood), 'happy');
  await lac.click();
  assert.equal(await pg.evaluate(() => lacMood), 'normal', 'lần hai trở về bình thường, không kẹt');
  // 004 — localStorage từ chối ghi
  await pg.evaluate(() => { Storage.prototype.setItem = function () { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }; });
  const box = pg.locator('.journey-row input[type="checkbox"]').first();
  await box.check();
  assert.equal(await pg.locator('.journey-row input[type="checkbox"]').first().isChecked(), true, 'giá trị vẫn giữ trong tab');
  await pg.waitForSelector('#toast:not(.hidden)');
  assert.match(await pg.textContent('#toast'), /không cho lưu/);
  // 003 — đang gõ trong vùng contentEditable ở trang Kho (bản mẫu) → "/" không bị chiếm
  await go(pg, 'vocab');
  await pg.evaluate(() => { const d = document.createElement('div'); d.id = 'ce'; d.contentEditable = 'true'; document.getElementById('main').appendChild(d); });
  await pg.click('#ce');
  await pg.keyboard.type('a/b');
  assert.equal(await pg.textContent('#ce'), 'a/b');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE8-6 bản demo độc lập: không gọi mạng, nhãn DỮ LIỆU MINH HOẠ ở mọi trang, không nhãn "Dữ liệu thật", không ghi', async () => {
  const { ctx, pg, errors } = await newPage();
  const net = [];
  pg.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:')) net.push(u); });
  await pg.goto('file://' + OUT_DEMO);
  for (const [p, sel] of [['home', '[data-v38-metric="ov-due"]'], ['vocab', '.v38-card'], ['review', '[data-v38-metric]'], ['skills', '[data-v38-metric]'], ['history', '.v38-session'], ['account', '#main'], ['daily', '#main'], ['play', '#main']]) {
    await go(pg, p, sel);
    assert.equal(await pg.locator('#main .v38-demo-fixed').count(), 1, `${p}: banner minh hoạ`);
    assert.equal(await pg.locator('#main .v38-src-live').count(), 0, `${p}: không nhãn dữ liệu thật`);
    assert.ok(!(await pg.textContent('#main')).includes('ĐÃ KẾT NỐI · CHỈ XEM'));
    if (['home', 'vocab', 'review', 'history'].includes(p)) await shot(pg, `v38-demo-${p}.png`);
  }
  const w = await pg.evaluate(async () => { try { await EOSC.api('POST', '/v1/me', {}); return 'ghi được'; } catch (e) { return e.code; } });
  assert.equal(w, 'demo_read_only');
  assert.deepEqual(net, [], 'bản demo không gọi mạng');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE8-7 máy chủ tĩnh: /v3.8 và /v3.8-demo có CSP; "/" vẫn là V3.7', async () => {
  for (const [p, re] of [['/v3.8', /V3\.8 — Learn with LAC \(Connected\)/], ['/v3.8-demo', /V3\.8 — Bản demo/], ['/', /V3\.7 — Learn with LAC/]]) {
    const r = await fetch(web.url + p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-security-policy'), /connect-src 'self' https:\/\/\*\.supabase\.co/);
    assert.match(await r.text(), re, p);
  }
});

/* ================================================================================================================================
 * Phase 6C Final Stabilization — WP8-F01 (kiểm thực tế), WP8-QA-F01…F05 (Antigravity 9750a12). Dữ liệu tổng hợp, stack cục bộ.
 * ================================================================================================================================ */
test('FE8-8 WP8-F01 thực tế: window.performance gốc còn nguyên trên V3.8 (không workaround); V3.7 vẫn bị che (kế thừa, không sửa); trang Tiến độ mẫu vẫn chạy', async () => {
  const probe = () => ({
    type: typeof performance, native: typeof performance === 'object' && performance === window.__perf,
    now: typeof performance.now === 'function' ? Number.isFinite(performance.now()) : false,
    mark: (() => { try { performance.mark('eos-f01'); return performance.getEntriesByName('eos-f01').length === 1; } catch (_) { return false; } })(),
    observer: (() => { try { const o = new PerformanceObserver(() => {}); o.observe({ type: 'mark', buffered: true }); o.disconnect(); return true; } catch (_) { return false; } })(),
  });
  // V3.7 (không được sửa) — bằng chứng lỗi gốc: biến toàn cục performance là hàm trang của V3.6.
  {
    const { ctx, pg } = await newPage();
    await pg.goto(web.url + '/');
    const r = await pg.evaluate(probe);
    assert.equal(r.type, 'function', 'V3.7: performance bị hàm trang V3.6 che (WP8-F01 kế thừa, V3.7 giữ nguyên)');
    assert.equal(r.now, false);
    await ctx.close();
  }
  for (const route of ['/v3.8', '/v3.8-demo']) {
    const { ctx, pg, errors } = await newPage();
    await pg.goto(web.url + route);
    const r = await pg.evaluate(probe);
    assert.deepEqual(r, { type: 'object', native: true, now: true, mark: true, observer: true }, `${route}: window.performance phải là đối tượng gốc`);
    // Trang Tiến độ bản mẫu V3.6 (hàm đã đổi tên v36PerfPage) vẫn vẽ đúng, có nhãn minh hoạ.
    if (route === '/v3.8-demo') { await go(pg, 'skills', '[data-v38-metric]'); await pg.click('text=Xem bảng mẫu V3.6'); }
    else await go(pg, 'skills');
    await pg.waitForSelector('[data-v38-state="demo"]');
    assert.ok((await pg.textContent('#main')).length > 200);
    await go(pg, 'home');
    // axe chạy thẳng, KHÔNG hoán đổi window.performance như axeRun.
    await pg.evaluate((s) => (0, eval)(s), AXE);
    const res = await pg.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map((v) => v.id));
    assert.deepEqual(res, [], `${route}: axe chạy được trực tiếp và không có vi phạm`);
    assert.deepEqual(errors, [], `${route}: không lỗi console`);
    await ctx.close();
  }
});

async function webSignOut(pg) {
  await go(pg, 'account', '#eosc-name');
  await pg.click('#main button:has-text("Đăng xuất")');
  await pg.waitForSelector('#eosc-email');
}
async function seedOne(token, title, displayName) {
  const deviceId = (await api(g.url, token, 'POST', '/v1/devices', { label: 'Máy FE8 ' + title, extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId;
  for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
    const c = await api(g.url, token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-20' });
    assert.ok(c.status < 300, c.text);
  }
  const k = k13('vocabulary', title, Date.now() - DAY);
  const r = await api(g.url, token, 'POST', '/v1/sync/entities/knowledge', { deviceId, batchId: uuid(), records: [{ record: k }] });
  assert.equal(r.body.counts.rejected, 0, r.text);
  const p = await api(g.url, token, 'PATCH', '/v1/me', { displayName, timezone: 'Asia/Ho_Chi_Minh' });
  assert.equal(p.status, 200, p.text);
  return k;
}

test('FE8-9 WP8-QA-F01: đổi tài khoản A → B cùng tab — xoá tên, tìm kiếm, bộ lọc, bản mẫu, bộ nhớ đệm; yêu cầu muộn của A không ghi vào B', async () => {
  const emailA = `fe8-a-${uuid()}@example.test`;
  const emailB = `fe8-b-${uuid()}@example.test`;
  const { ctx, pg, errors } = await newPage();
  await pg.goto(web.url + '/v3.8');
  await webSignIn(pg, emailA);
  const tokA = await pg.evaluate(() => EOSC.st.session.accessToken);
  await seedOne(tokA, 'alpha-chi-cua-A', 'Nguoi Dung A');
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  // A: tên hiển thị, tìm kiếm + bộ lọc ở Kho, mở bản mẫu Tiến độ
  await go(pg, 'home', '[data-v38-metric="ov-due"]');
  await pg.waitForFunction(() => /Nguoi Dung A/.test(document.querySelector('.welcome h1').textContent));
  await go(pg, 'vocab', '.v38-card');
  await pg.fill('#v38-q', 'alpha');
  await pg.selectOption('.v38-sel:has-text("Sắp xếp") select', 'az');
  await pg.waitForFunction(() => document.querySelectorAll('.v38-card').length === 1);
  await go(pg, 'skills', '#v38-progress');
  await pg.click('text=Xem bảng mẫu V3.6');
  await pg.waitForSelector('[data-v38-state="demo"]');

  // A đăng xuất, B đăng nhập trên CÙNG tab
  await webSignOut(pg);
  assert.deepEqual(await pg.evaluate(() => ({ name: V38.displayName, q: V38.bank.q, sort: V38.bank.sort, proto: Object.keys(V38.proto).length, v38: Object.keys(EOSC.st.cache.v38 || {}).length })),
    { name: null, q: '', sort: 'new', proto: 0, v38: 0 }, 'đăng xuất → không còn trạng thái của A');
  await webSignIn(pg, emailB);
  const tokB = await pg.evaluate(() => EOSC.st.session.accessToken);
  await seedOne(tokB, 'beta-chi-cua-B', 'Nguoi Dung B');
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  await go(pg, 'home', '[data-v38-metric="ov-due"]');
  await pg.waitForFunction(() => /Nguoi Dung B/.test(document.querySelector('.welcome h1').textContent));
  assert.ok(!(await pg.textContent('#main')).includes('Nguoi Dung A'));
  await go(pg, 'vocab', '.v38-card');
  assert.equal(await pg.inputValue('#v38-q'), '', 'ô tìm kiếm của B trống');
  assert.deepEqual(await pg.$$eval('.v38-card .t', (n) => n.map((x) => x.textContent)), ['beta-chi-cua-B']);
  await go(pg, 'skills', '#v38-progress [data-v38-metric="knowledge"]');
  assert.equal(await pg.locator('[data-v38-state="demo"]').count(), 0, 'B không kế thừa lựa chọn "xem bản mẫu" của A');

  // Yêu cầu muộn: A gửi /v1/knowledge + /v1/me, trả về SAU khi B đã đăng nhập → bị bỏ.
  await webSignOut(pg);
  await webSignIn(pg, emailA);
  const tokA2 = await pg.evaluate(() => EOSC.st.session.accessToken);
  let release;
  const gate = new Promise((r) => { release = r; });
  const held = [];
  await pg.route('**/v1/**', async (r) => {
    const auth = r.request().headers().authorization || '';
    if (auth === 'Bearer ' + tokA2 && /\/v1\/(knowledge|me)$/.test(new URL(r.request().url()).pathname)) {
      held.push(r.request().url());
      await gate;
    }
    await r.continue();
  });
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  await go(pg, 'vocab', '#v38-bank');
  for (let i = 0; i < 50 && held.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(held.length >= 2, 'yêu cầu của A đang bị giữ: ' + held.join(', '));
  // Đăng xuất bằng đúng hàm của nút "Đăng xuất" (trang Tài khoản cũng gọi /v1/me của A — đang bị giữ — nên không mở trang đó).
  await pg.evaluate(() => eoscSignOut());
  await pg.waitForFunction(() => !EOSC.signedIn());
  await webSignIn(pg, emailB);
  await go(pg, 'vocab', '.v38-card');
  release();
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(await pg.$$eval('.v38-card .t', (n) => n.map((x) => x.textContent)), ['beta-chi-cua-B'], 'trang của B không bị dữ liệu A ghi đè');
  const cache = await pg.evaluate(() => { const c = EOSC.st.cache.v38 || {}; return { titles: c.bank ? [...c.bank.records.values()].map((k) => k.title) : null, name: V38.displayName, me: c.me ? c.me.data.profile.displayName : null }; });
  assert.deepEqual(cache.titles, ['beta-chi-cua-B'], 'bộ nhớ đệm của B không chứa mục của A');
  assert.notEqual(cache.name, 'Nguoi Dung A');
  assert.notEqual(cache.me, 'Nguoi Dung A');
  await go(pg, 'home', '[data-v38-metric="ov-due"]');
  await pg.waitForFunction(() => /Nguoi Dung B/.test(document.querySelector('.welcome h1').textContent));
  await pg.unroute('**/v1/**');
  await shot(pg, 'v38-account-switch.png', false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('FE8-10 WP8-QA-F02/F03/F05: tuần/tháng đúng kỳ hiện tại ("—" khi chỉ có kỳ cũ); ngày theo múi giờ hồ sơ; số liệu lạ không chèn được vào thuộc tính', async () => {
  const email = `fe8-tz-${uuid()}@example.test`;
  // Trình duyệt ở Los Angeles, hồ sơ ở Kiritimati (UTC+14): lệch ≥ 1 ngày lịch.
  const { ctx, pg, errors } = await newPage({ timezoneId: 'America/Los_Angeles' });
  await pg.goto(web.url + '/v3.8');
  await webSignIn(pg, email);
  const TZ = 'Pacific/Kiritimati';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const d = (off) => { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + off); return x.toISOString().slice(0, 10); };
  const monday = (() => { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); })();
  const oldWeek = (() => { const x = new Date(monday + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - 14); return x.toISOString().slice(0, 10); })();
  const oldMonth = (() => { const x = new Date(today.slice(0, 7) + '-01T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() - 2); return x.toISOString().slice(0, 10); })();
  const row = (k, v, ms) => ({ [k]: v, visible_union_ms: ms, approximate: false });
  const json = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  const base = { timezone: TZ, from: d(-29), to: today };
  // Kiritimati 00:00 ngày mai = 10:00 UTC hôm nay — ở Los Angeles vẫn là "hôm nay" (hoặc hôm qua): sai nếu dùng giờ trình duyệt.
  const tomorrowAt = Date.parse(d(1) + 'T00:00:00+14:00');
  const prog = { counts: { due: 0, overdue: 0, dueToday: 0, new: 0, consolidate: 0, mastered: 0 }, totals: { knowledge: 0, eligible: 0, testData: 0 },
    excluded: { incomplete: 0, archived: 0, note: 0 }, status: { new: '3" onmouseover="window.__xss=1', learning: 2, reviewing: 0, mastered: 0, incomplete: 0, archived: 0, note: 0 },
    byGroup: [{ id: 'vocabulary', label: 'Từ vựng', total: '7"><img src=x onerror="window.__xss=2">', due: 0, new: 0, consolidate: 0, mastered: 0 },
      { id: 'grammar', label: 'Ngữ pháp', total: 3, due: '1"><b>', new: 0, consolidate: 0, mastered: 0 }],
    upcoming: Array.from({ length: 7 }, (_, i) => ({ from: new Date(tomorrowAt + (i - 1) * DAY).toISOString(), count: i === 1 ? 2 : 0 })),
    weeks: [{ label: 'x', weeksAgo: 0, reviews: '1"><svg onload="window.__xss=3">', from: new Date().toISOString() }],
    trendReady: false, activeWeeks: 0, totalReviews: 0, reviewsToday: 0, itemsToday: 0, timezone: TZ, generatedAt: new Date().toISOString(), srsAlgorithmVersion: 2 };
  await pg.route('**/v1/knowledge/progress', (r) => r.fulfill(json(prog)));
  await pg.route('**/v1/knowledge/due?**', (r) => r.fulfill(json({ items: [], total: 0, hasMore: false })));
  await pg.route('**/v1/analytics/daily**', (r) => r.fulfill(json({ ...base, items: [] })));
  await pg.route('**/v1/analytics/weekly**', (r) => r.fulfill(json({ ...base, items: [row('week_start', oldWeek, 3600000)] })));
  await pg.route('**/v1/analytics/monthly**', (r) => r.fulfill(json({ ...base, items: [row('month_start', oldMonth, 7200000)] })));
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  // F02 — Lịch sử: chỉ có tuần cũ / tháng cũ → "Tuần này"/"Tháng này" là "—" (trước đây lấy dòng kỳ cũ: 1 giờ / 2 giờ)
  await go(pg, 'history', '#v38-history .home-stats');
  const stats = await pg.$$eval('#v38-history .home-stat strong', (n) => n.map((x) => x.textContent));
  assert.deepEqual(stats, ['—', '—', '—'], 'không lấy dòng của kỳ cũ');
  // ... và có dòng đúng tuần/tháng hiện tại thì hiện đúng dòng đó
  await pg.unroute('**/v1/analytics/weekly**'); await pg.unroute('**/v1/analytics/monthly**');
  await pg.route('**/v1/analytics/weekly**', (r) => r.fulfill(json({ ...base, items: [row('week_start', oldWeek, 3600000), row('week_start', monday, 1800000)] })));
  await pg.route('**/v1/analytics/monthly**', (r) => r.fulfill(json({ ...base, items: [row('month_start', oldMonth, 7200000), row('month_start', today.slice(0, 7) + '-01', 5400000)] })));
  await pg.evaluate(() => { EOSC.st.cache = {}; });
  await go(pg, 'home'); await go(pg, 'history', '#v38-history .home-stats');
  const stats2 = await pg.$$eval('#v38-history .home-stat strong', (n) => n.map((x) => x.textContent));
  const dur = (ms) => pg.evaluate((m) => eoscDur(m), ms);
  assert.deepEqual(stats2, ['—', await dur(1800000), await dur(5400000)]);
  // F03 — Ôn tập: lịch 7 ngày theo múi giờ hồ sơ
  await go(pg, 'review', '#v38-review .v38-bars');
  const labels = await pg.$$eval('#v38-review .v38-table', (t) => [...t[0].querySelectorAll('tbody tr td:first-child')].map((x) => x.textContent));
  const fmt = (ms) => new Date(ms).toLocaleDateString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
  assert.equal(labels[1], fmt(tomorrowAt), 'ngày theo múi giờ hồ sơ');
  assert.notEqual(labels[1], new Date(tomorrowAt).toLocaleDateString('vi-VN', { timeZone: 'America/Los_Angeles', day: '2-digit', month: '2-digit', year: 'numeric' }), 'không theo giờ trình duyệt');
  assert.equal(await pg.evaluate(() => V38.tz), TZ);
  // F05 — giá trị không phải số không thoát ra khỏi thuộc tính / không tạo phần tử
  await go(pg, 'skills', '#v38-progress .v38-legend');
  assert.equal(await pg.evaluate(() => window.__xss), undefined);
  assert.equal(await pg.locator('#main img, #main svg [onload], #main [onmouseover]').count(), 0);
  assert.ok(await pg.$$eval('#main .v38-stackbar span, #main .v38-hbar i', (n) => n.every((x) => !/[<>"]/.test(x.getAttribute('style') || ''))));
  assert.deepEqual(errors, []);
  await ctx.close();
});
