'use strict';
/*
 * E2E Phase 6C WP8c — Gợi ý theo luật (E0): tìm, duyệt, sửa, từ chối, làm mới nền, khởi động lại, ẩn gợi ý, mạng = 0, bố cục, axe.
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP (trang làm bài là MOCK FIXTURE). Ảnh: docs/phase6/wp8c/.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.resolve(ROOT, '..', 'docs', 'phase6', 'wp8c');
fs.mkdirSync(SHOTS, { recursive: true });
const TEXT = 'Yesterday we put off the picnic. She met the deadline, then we discussed about the menu.';
let b;
let p;
let tabId;
const errors = [];

const items = () => p.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_LIST_KNOWLEDGE' }).then((r) => r.items));
const titles = () => p.$$eval('#sg-list [id^="sg-title-"]', (xs) => xs.map((x) => x.textContent));
const idOf = (title) => p.$$eval('#sg-list .sg-item', (xs, t) => (xs.find((x) => x.querySelector('b').textContent === t) || { dataset: {} }).dataset.draft, title);
const focus = () => p.evaluate(() => document.activeElement && document.activeElement.id);
async function openKho() {
  await p.click('.tab[data-view="knowledge"]');
  await p.waitForSelector('#k-search');
}
async function openSuggest() {
  await openKho();
  if (!(await p.$('#sg-card'))) await p.click('#k-suggest');
  await p.waitForSelector('#sg-text');
}
async function search(text) {
  await p.fill('#sg-text', text);
  await p.click('#sg-run');
  await p.waitForFunction(() => document.activeElement && ['sg-note', 'sg-replace', 'sg-text'].includes(document.activeElement.id) && document.activeElement.id !== 'sg-run');
}
/** Hai lần STATE_CHANGED từ service worker thật, chờ panel vẽ lại xong. Panel cố ý không vẽ lại khi ô nhập có tiêu điểm → bỏ tiêu điểm trước. */
async function background() {
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  for (let i = 0; i < 2; i++) {
    await p.evaluate(() => {
      window.__drawn = false;
      const o = new MutationObserver(() => { window.__drawn = true; o.disconnect(); });
      o.observe(document.querySelector('#statusChip'), { childList: true, attributes: true, characterData: true, subtree: true });
    });
    await b.swEval(() => chrome.runtime.sendMessage({ type: 'LAC_STATE_CHANGED', tabId: null }).catch(() => {}));
    await p.waitForFunction(() => window.__drawn, null, { timeout: 5000 });
  }
}
async function panel(size = {}) {
  if (p) await p.close();
  p = await b.openPanel(tabId, { width: 400, height: 900, ...size });
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}

test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
  tabId = (await b.openStudy4(URL.practice))._lacTabId;
  await panel();
});
test.after(async () => {
  if (b) await b.close();
});

test('W8C-E1: mở từ Kho, dán, tìm → 3 bản nháp có nhãn, lý do, tín hiệu; không % ; chưa duyệt thì kho chưa đổi', async () => {
  await openSuggest();
  assert.equal(await focus(), 'sg-text');
  assert.equal(await p.innerText('#sg-remind'), 'Dán câu bạn tự viết. Đừng dán câu hỏi, đáp án hay transcript của STUDY4.');
  await search(TEXT);
  assert.deepEqual(await titles(), ['discuss about', 'put off', 'meet a deadline']);
  const text = await p.innerText('#sg-card');
  for (const re of [/Gợi ý chắc hơn/, /Cần bạn xem kỹ/, /Lỗi thường gặp/, /Phrasal verb/, /Nên viết “discuss the plan”/]) assert.match(text, re);
  assert.ok(!/%/.test(text));
  assert.equal((await items()).length, 0);
  assert.equal((await b.all('knowledgeDrafts')).length, 3);
});

test('W8C-E2 (W8C-11): làm mới nền khi đang gõ và đang sửa → không mất chữ, con trỏ, ô chọn', async () => {
  const id = await idOf('put off');
  await p.uncheck(`#sg-sel-${await idOf('discuss about')}`);
  await p.click(`#sg-edit-${id}`);
  assert.equal(await focus(), `sg-et-${id}`);
  await p.fill(`#sg-ef-meaningVi-${id}`, 'hoãn lại');
  await p.fill(`#sg-ef-example-${id}`, 'We put off the trip to Hue.');
  await p.fill('#sg-text', 'đang gõ dở');
  await p.evaluate(() => document.getElementById('sg-text').setSelectionRange(4, 4));
  // Đang có tiêu điểm: chữ và con trỏ giữ nguyên.
  await b.swEval(() => chrome.runtime.sendMessage({ type: 'LAC_STATE_CHANGED', tabId: null }).catch(() => {}));
  await p.waitForTimeout(600);
  assert.deepEqual(await p.evaluate(() => [document.activeElement.id, document.activeElement.selectionStart]), ['sg-text', 4]);
  // Rời ô: panel vẽ lại thật, nội dung chưa lưu vẫn còn.
  await background();
  assert.equal(await p.inputValue('#sg-text'), 'đang gõ dở');
  assert.equal(await p.inputValue(`#sg-ef-meaningVi-${id}`), 'hoãn lại');
  assert.equal(await p.isChecked(`#sg-sel-${await idOf('discuss about')}`), false);
  // Chuyển tab rồi quay lại: vẫn còn.
  await p.click('.tab[data-view="data"]');
  await openKho();
  assert.equal(await p.inputValue(`#sg-ef-example-${id}`), 'We put off the trip to Hue.');
  assert.match(await p.innerText('#sg-accept-all'), /\(2\)/);
});

test('W8C-E3: "Chấp nhận đã chọn" lưu cả phần đang sửa; mục bỏ chọn ở lại; editedByUser đúng; kho hiện 🔧', async () => {
  await p.click('#sg-accept-all');
  await p.waitForFunction(() => /Đã lưu 2 mục/.test(document.getElementById('sg-note').textContent));
  assert.deepEqual(await titles(), ['discuss about']);
  const ks = await items();
  const pv = ks.find((k) => k.title === 'put off');
  assert.deepEqual([pv.fields.meaningVi, pv.fields.example, pv.origin, pv.provenance.editedByUser], ['hoãn lại', 'We put off the trip to Hue.', 'rules', true]);
  assert.equal(ks.find((k) => k.title === 'meet a deadline').provenance.editedByUser, false);
  assert.match(await p.innerText(`#k-list .qitem[data-kid="${pv.knowledgeId}"]`), /🔧/);
});

test('W8C-E4 (W8C-5): bàn phím từ chối → tìm lại, tải lại panel, khởi động lại service worker: không quay lại', async () => {
  await p.focus(`#sg-reject-${await idOf('discuss about')}`);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /Đã từ chối/.test(document.getElementById('sg-note').textContent));
  await search(TEXT);
  assert.match(await p.innerText('#sg-note'), /Bỏ qua 1 mục bạn đã từ chối/);
  assert.deepEqual(await titles(), ['put off', 'meet a deadline']);
  await b.stopServiceWorker(p);
  await panel();
  await openSuggest();
  await search(TEXT);
  assert.deepEqual(await titles(), ['put off', 'meet a deadline']);
});

test('W8C-E5 (W8C-7): đã có trong kho → nhãn, không có nút Chấp nhận, mở được mục cũ; bấm đúp Chấp nhận → một mục', async () => {
  assert.equal(await p.$(`#sg-accept-${await idOf('put off')}`), null);
  assert.match(await p.innerText('#sg-list'), /Đã có trong kho/);
  await p.click(`#sg-open-${await idOf('put off')}`);
  await p.waitForSelector('#k-detail');
  assert.match(await p.innerText('#k-detail'), /put off/);
  await search('We set up a desk. I give up.');
  const id = await idOf('set up');
  await p.dblclick(`#sg-accept-${id}`);
  await p.waitForFunction(() => /Đã lưu 1 mục/.test(document.getElementById('sg-note').textContent));
  await background();
  assert.equal((await items()).filter((k) => k.title === 'set up').length, 1);
  assert.deepEqual(await titles(), ['give up'], 'bấm đúp không chạm sang mục kế tiếp');
});

test('W8C-E6: còn gợi ý chưa duyệt → hỏi trước khi thay; Giữ lại không mất gì; Thay thì đổi', async () => {
  await search('They call off the match.');
  assert.equal(await focus(), 'sg-replace');
  await p.click('#sg-keep');
  assert.deepEqual(await titles(), ['give up']);
  await search('They call off the match.');
  await p.click('#sg-replace');
  await p.waitForFunction(() => /tìm thấy 1/.test(document.getElementById('sg-note').textContent));
  assert.deepEqual(await titles(), ['call off']);
  await p.fill('#sg-text', '   ');
  await p.click('#sg-run');
  await p.waitForFunction(() => /Hãy dán/.test(document.getElementById('sg-note').textContent));
});

test('W8C-E7 (W8C-6): JSON, CSV, chẩn đoán của panel không có bản nháp, từ chối, bộ đếm', async () => {
  assert.equal((await b.all('knowledgeDrafts')).length, 1);
  const out = await p.evaluate(async () => {
    const s = (type, x) => chrome.runtime.sendMessage({ type, ...x });
    const M = LAC.Constants.Msg;
    return JSON.stringify([await s(M.EXPORT), await s(M.EXPORT_CSV), await s(M.GET_DIAGNOSTICS)]);
  });
  assert.equal(out.split('meet a deadline').length > 2, true, 'đối chứng: cả JSON và CSV có mục đã duyệt');
  assert.ok(!/call off|discuss about|knowledgeDrafts|rejectedSuggestions|lac\.suggestions|"salt"/.test(out));
});

test('W8C-E8: ảnh + bố cục 280/400/600 px, sáng/tối, không tràn ngang; giảm chuyển động', async () => {
  await search('We put off the picnic. She met the deadline. We discussed about it. I look forward to see you. They laid off two men. He carried out a survey.');
  if (await p.$('#sg-replace')) await p.click('#sg-replace');
  await p.waitForFunction(() => /tìm thấy/.test(document.getElementById('sg-note').textContent));
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.click(`#sg-edit-${await idOf('lay off')}`);
  await p.click('#sg-stats summary');
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    await background();
    for (const width of [280, 400, 600]) {
      await p.setViewportSize({ width, height: 900 });
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${theme} ${width}`);
      const cut = await p.$$eval('#sg-card button, #sg-card input, #sg-card textarea', (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth + 0.5); }).map((x) => x.id));
      assert.deepEqual(cut, [], `${theme} ${width}`);
      await (await p.$('#sg-card')).screenshot({ path: path.join(SHOTS, `suggest-${width}-${theme}.png`) });
    }
  }
  await p.setViewportSize({ width: 400, height: 900 });
});

test('W8C-E9: axe-core — 0 vi phạm WCAG 2.1 A/AA (gợi ý, đang sửa, hỏi thay, thống kê), sáng và tối', async () => {
  const src = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  await p.click('#sg-run');
  await p.waitForSelector('#sg-ask');
  await p.evaluate(src);
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    await background();
    const v = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }).then((r) => r.violations.map((x) => x.id + ': ' + x.nodes.map((n) => n.target.join(' ')).join(' | '))));
    assert.deepEqual(v, [], theme);
  }
  await b.consent({ theme: 'auto' });
});

test('W8C-E10 (W8C-9): bật "Ẩn mọi tính năng AI và gợi ý" → màn và nút biến mất, không chạy được; mục đã duyệt vẫn có 🔧; tắt → trở lại', async () => {
  await p.click('.tab[data-view="settings"]');
  await p.click('#k-settings input[type="checkbox"]');
  await p.waitForFunction(() => document.documentElement.dataset.hideAi === '1');
  await openKho();
  assert.equal(await p.$('#sg-card'), null);
  assert.equal(await p.$('#k-suggest'), null);
  assert.equal(await p.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_SUGGEST_RUN', data: { text: 'We set up a desk.', replace: true } }).then((r) => r.error)), 'suggestions_hidden');
  assert.match(await p.innerText('#k-list'), /🔧/);
  await b.consent({ hideAiFeatures: false });
  await panel();
  await openSuggest();
  assert.ok((await titles()).length > 0, 'bản nháp cũ còn nguyên');
});

test('W8C-E11 (W8C-10, W8C-12): toàn luồng không có yêu cầu mạng nào ngoài trang mock, không lỗi console; xoá dữ liệu cục bộ → sạch', async () => {
  assert.deepEqual(b.external, []);
  assert.deepEqual(errors, []);
  await p.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_CLEAR_ALL' }));
  assert.equal((await b.all('knowledgeDrafts')).length + (await b.all('rejectedSuggestions')).length, 0);
  assert.deepEqual(await b.swEval(() => chrome.storage.local.get('lac.suggestions')), {});
  await background();
  assert.deepEqual(await titles(), []);
});
