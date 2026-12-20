'use strict';
/*
 * E2E Phase 6B WP2 (Track A) — chặn trùng / hỏi nghĩa / gộp thủ công trong tab Kho.
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP (không dùng dữ liệu STUDY4 thật; trang làm bài là MOCK FIXTURE).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots', 'wp2');
fs.mkdirSync(SHOTS, { recursive: true });

let b;
let tabId;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
  const exam = await b.openStudy4(URL.practice);
  tabId = exam._lacTabId;
  await exam.waitForTimeout(800);
});
test.after(async () => {
  if (b) await b.close();
});

const list = (panel) => panel.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_LIST_KNOWLEDGE' }).then((r) => r.items));
async function openKho(panel) {
  await panel.click('.tab[data-view="knowledge"]');
  await panel.waitForFunction(() => document.getElementById('view-knowledge').innerText.includes('Kho kiến thức ('), null, { timeout: 3000 });
}
async function fillForm(panel, { term, sense, meaning }) {
  await panel.click('#view-knowledge button:text("+ Thêm")');
  await panel.waitForSelector('#k-sense');
  const inputs = await panel.$$('#view-knowledge .card .view input');
  await inputs[0].fill(term); // Từ / cụm từ
  await panel.fill('#k-sense', sense);
  const vi = await panel.$$('#view-knowledge .card .view input');
  await vi[2].fill(meaning); // Nghĩa tiếng Việt (vocabulary: term, partOfSpeech, meaningVi, example)
}

test('WP2-E1: trùng mục bị chặn kèm "Mở để bổ sung"; cùng thuật ngữ chưa ghi nghĩa → hỏi, chọn "nghĩa mới" thì lưu', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  const seed = (item) => panel.evaluate((item) => chrome.runtime.sendMessage({ type: 'LAC_SAVE_KNOWLEDGE', item }), item);
  assert.equal((await seed({ type: 'vocabulary', fields: { term: 'address', meaningVi: 'địa chỉ' }, senseKey: 'n. địa chỉ' })).ok, true);
  assert.equal((await seed({ type: 'vocabulary', fields: { term: 'schedule', meaningVi: 'lịch trình' } })).ok, true);
  assert.equal((await seed({ type: 'vocabulary', fields: { term: 'shedule', meaningVi: 'lịch', example: 'Câu tự viết.' }, tags: ['gõ-sai'] })).ok, true);
  await panel.reload();
  await openKho(panel);

  await fillForm(panel, { term: 'The address.', sense: 'N. địa chỉ', meaning: 'bản trùng' });
  await panel.click('#k-save');
  await panel.waitForFunction(() => (document.getElementById('k-dup') || {}).innerText?.includes('đã có trong kho'), null, { timeout: 3000 });
  assert.ok(await panel.$('#k-dup button:text("Mở để bổ sung")'));
  assert.equal((await list(panel)).length, 3, 'không lưu bản trùng');

  await panel.fill('#k-sense', '');
  await panel.click('#k-save');
  await panel.waitForSelector('#k-new-sense', { timeout: 3000 });
  const q = await panel.innerText('#k-dup');
  assert.match(q, /address \(n\. địa chỉ\)/);
  assert.match(q, /nghĩa mới hay cùng nghĩa/);
  assert.equal((await list(panel)).length, 3, 'chưa lưu khi đang hỏi');
  await panel.click('#k-new-sense');
  await panel.waitForFunction(() => !document.getElementById('k-sense'), null, { timeout: 3000 });
  assert.equal((await list(panel)).length, 4, 'người dùng chọn nghĩa mới → lưu');
  await panel.close();
});

test('WP2-E2: gộp thủ công — xem trước (nói rõ phạm vi xoá), xác nhận → còn một mục, thẻ và ví dụ được hợp nhất; 280 px không tràn ngang', async () => {
  const panel = await b.openPanel(tabId, { width: 280, height: 900 });
  await openKho(panel);
  const items = await list(panel);
  const shedule = items.find((k) => k.title === 'shedule');
  const schedule = items.find((k) => k.title === 'schedule');
  await panel.click(`button[aria-label="Gộp “shedule” với mục khác"]`);
  await panel.waitForSelector('#k-merge-with');
  const opts = await panel.$$eval('#k-merge-with option', (o) => o.map((x) => x.textContent));
  assert.ok(opts[1] === "★ schedule", 'mục gần trùng được đề xuất đầu danh sách');
  await panel.selectOption('#k-merge-with', schedule.knowledgeId);
  await panel.waitForSelector('#k-merge-confirm', { timeout: 3000 });
  const scope = await panel.innerText('#k-merge-scope');
  assert.match(scope, /sẽ bị xoá sau khi gộp/);
  assert.match(scope, /các thiết bị khác/);
  const overflow = await panel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `không tràn ngang ở 280 px (${overflow}px)`);
  await panel.screenshot({ path: path.join(SHOTS, 'merge-preview-280.png'), fullPage: false });
  await panel.click('#k-merge-confirm');
  await panel.waitForFunction(() => !document.getElementById('k-merge'), null, { timeout: 3000 });
  const after = await list(panel);
  assert.equal(after.length, 3);
  assert.equal(after.some((k) => k.knowledgeId === shedule.knowledgeId) || after.some((k) => k.knowledgeId === schedule.knowledgeId), true);
  const kept = after.find((k) => k.knowledgeId === schedule.knowledgeId || k.knowledgeId === shedule.knowledgeId);
  assert.deepEqual(kept.tags, ['gõ-sai']);
  assert.equal(kept.fields.example, 'Câu tự viết.');
  assert.equal(after.filter((k) => ['schedule', 'shedule'].includes(k.title)).length, 1, 'chỉ còn một mục sau khi gộp');
  await panel.close();
});
