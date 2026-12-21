'use strict';
/*
 * E2E Phase 6B WP3 (Track A) — Quick Capture, tìm bỏ dấu + lọc nâng cao, trang chi tiết, "Ẩn mọi tính năng AI và gợi ý", bố cục 280/400/600, axe.
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP (không dùng dữ liệu STUDY4 thật; trang làm bài là MOCK FIXTURE).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots', 'wp3');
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
const seed = (panel, item) => panel.evaluate((item) => chrome.runtime.sendMessage({ type: 'LAC_SAVE_KNOWLEDGE', item }), item);
const overflowX = (panel) => panel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const visibleTitles = (panel) => panel.$$eval('#k-list .qitem .ktitle', (xs) => xs.map((x) => x.textContent.trim()));
async function openKho(panel) {
  await panel.click('.tab[data-view="knowledge"]');
  await panel.waitForFunction(() => document.getElementById('view-knowledge').innerText.includes('Kho kiến thức ('), null, { timeout: 3000 });
}

test('WP3-E1 (K1): Quick Capture ≤ 3 thao tác — bấm "＋ Lưu nhanh", gõ, Enter; đoán loại từ chữ gõ; ví dụ của bạn + gắn phiên', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  // Thao tác 1: nút ở header (mọi tab).
  await panel.click('#qcBtn');
  await panel.waitForSelector('#qc-term');
  assert.equal(await panel.evaluate(() => document.activeElement && document.activeElement.id), 'qc-term', 'con trỏ đặt sẵn ở ô Thuật ngữ');
  // Thao tác 2: gõ thuật ngữ. Thao tác 3: Enter.
  await panel.keyboard.type('take over');
  assert.equal(await panel.getAttribute('#qc-card button[data-group="phrasalVerb"]', 'aria-pressed'), 'true', 'đoán Phrasal verb từ chữ người dùng gõ');
  assert.match(await panel.innerText('#qc-guess'), /LAC đoán: Phrasal verb/);
  await panel.keyboard.press('Enter');
  await panel.waitForFunction(() => !document.getElementById('qc-card'), null, { timeout: 3000 });
  let items = await list(panel);
  const pv = items.find((k) => k.title === 'take over');
  assert.ok(pv, 'đã lưu sau 3 thao tác');
  assert.equal(pv.type, 'phrasalVerb');
  assert.equal(pv.origin, 'user');
  assert.equal(pv.context, null, 'không có ví dụ → không tạo context');
  // Chưa có nghĩa → "Chờ bổ sung" (không vào hàng ôn), hiển thị trong danh sách.
  const row = await panel.innerText(`#k-list .qitem[data-kid="${pv.knowledgeId}"]`);
  assert.match(row, /Chờ bổ sung/);

  // Lần 2: đổi loại bằng chip, có nghĩa, ví dụ của bạn, gắn vào phiên đang học (tab đề luyện mock).
  await panel.click('#qcBtn');
  await panel.waitForSelector('#qc-term');
  await panel.fill('#qc-term', 'deadline');
  await panel.click('#qc-card button[data-group="vocabulary"]');
  await panel.fill('#qc-meaning', 'hạn chót');
  await panel.fill('#qc-example', 'My own deadline is Friday.');
  assert.match(await panel.innerText('#qc-card'), /Đừng chép câu hỏi, đáp án hay transcript nhé/);
  assert.equal(await panel.isChecked('#qc-attach'), true, 'mặc định gắn vào phiên đang học');
  await panel.click('#qc-save');
  await panel.waitForFunction(() => !document.getElementById('qc-card'), null, { timeout: 3000 });
  items = await list(panel);
  const dl = items.find((k) => k.title === 'deadline');
  assert.equal(dl.type, 'vocabulary');
  assert.equal(dl.fields.meaningVi, 'hạn chót');
  assert.deepEqual(dl.context, { text: 'My own deadline is Friday.', authoredBy: 'user', sourceKind: 'own_sentence' });
  assert.ok(dl.source && dl.source.sessionId && dl.source.testId, 'gắn phiên + đề đang học');

  // Trùng mục → bị chặn, có "Mở để bổ sung".
  await panel.click('#qcBtn');
  await panel.fill('#qc-term', 'Deadline');
  await panel.click('#qc-card button[data-group="vocabulary"]');
  await panel.press('#qc-term', 'Enter');
  await panel.waitForFunction(() => (document.getElementById('qc-dup') || {}).innerText?.includes('đã có trong kho'), null, { timeout: 3000 });
  assert.ok(await panel.$('#qc-dup button:text("Mở để bổ sung")'));
  assert.equal((await list(panel)).length, 2, 'không lưu bản trùng');
  await panel.close();
});

test('WP3-E2 (K2): tìm không dấu theo tiền tố, chip nhóm có số đếm, lọc nhanh, lọc nâng cao; bộ lọc được nhớ (không nhớ từ khoá)', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  for (const item of [
    { type: 'vocabulary', fields: { term: 'address', meaningVi: 'địa chỉ' }, senseKey: 'n. địa chỉ', tags: ['part5'] },
    { type: 'vocabulary', fields: { term: 'address', meaningVi: 'giải quyết (vấn đề)' }, senseKey: 'v. giải quyết' },
    { type: 'errorPattern', fields: { category: 'Thì động từ', description: 'Dùng sai thì hiện tại hoàn thành', remedy: 'Xem dấu hiệu since/for' } },
    { type: 'collocation', fields: { phrase: 'make a decision', meaningVi: 'ra quyết định' }, tags: ['part5'] },
  ]) assert.equal((await seed(panel, item)).ok, true);
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  await openKho(panel);
  const n = (await list(panel)).length;
  assert.equal(n, 6);

  await panel.fill('#k-search', 'dia ch');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 1/6 mục', null, { timeout: 3000 });
  assert.deepEqual(await visibleTitles(panel), ['address'], '"dia ch" (không dấu, tiền tố) khớp "địa chỉ"');
  await panel.fill('#k-search', 'quyet');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 2/6 mục', null, { timeout: 3000 });
  await panel.fill('#k-search', '');
  await panel.waitForFunction(() => !document.getElementById('k-count'), null, { timeout: 3000 });

  assert.match(await panel.innerText('#view-knowledge button[data-group="vocabulary"]'), /Từ vựng \(3\)/, 'số đếm theo nhóm (address ×2 + deadline)');
  await panel.click('#view-knowledge button[data-quick="my_errors"]');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 1/6 mục', null, { timeout: 3000 });
  assert.deepEqual(await visibleTitles(panel), ['Thì động từ']);
  await panel.click('#view-knowledge button[data-quick="my_errors"]'); // bỏ chọn
  await panel.click('#view-knowledge button[data-group="collocation"]');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 1/6 mục', null, { timeout: 3000 });

  // Lọc nâng cao: thẻ part5 + bỏ chọn nhóm → 2 mục; trạng thái "Chờ bổ sung" → take over.
  await panel.click('#view-knowledge button[data-group="collocation"]');
  await panel.click('#k-adv-toggle');
  await panel.waitForSelector('#k-adv');
  await panel.selectOption('#k-adv select[aria-label="Lọc theo thẻ"]', 'part5');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 2/6 mục', null, { timeout: 3000 });
  await panel.selectOption('#k-adv select[aria-label="Lọc theo thẻ"]', '');
  await panel.click('#k-adv label:has-text("Chờ bổ sung") input');
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 1/6 mục', null, { timeout: 3000 });
  assert.deepEqual(await visibleTitles(panel), ['take over']);
  await panel.selectOption('#k-sort', 'az');

  // Nhớ bộ lọc (trạng thái, sắp xếp) sau khi mở lại panel; từ khoá không được nhớ.
  await panel.fill('#k-search', 'take');
  await panel.waitForTimeout(400);
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  await openKho(panel);
  await panel.waitForFunction(() => (document.getElementById('k-count') || {}).textContent === 'Hiển thị 1/6 mục', null, { timeout: 3000 });
  assert.equal(await panel.inputValue('#k-search'), '', 'không nhớ từ khoá');
  assert.equal(await panel.inputValue('#k-sort'), 'az');
  const stored = await b.swEval(() => chrome.storage.local.get('knowledgeFilter').then((o) => o.knowledgeFilter));
  assert.deepEqual(Object.keys(stored).sort(), ['groups', 'levelMax', 'levelMin', 'origins', 'quick', 'sort', 'statuses'], 'chỉ lưu nhóm/trạng thái/mức/nguồn/lọc nhanh/sắp xếp');
  await panel.click('#k-clear');
  await panel.waitForFunction(() => !document.getElementById('k-count'), null, { timeout: 3000 });
  await panel.close();
});

test('WP3-E3: trang chi tiết — các nghĩa khác, ví dụ của bạn, nguồn gốc (không %), học tập; Đánh dấu đã thuộc / Lưu trữ / Bỏ lưu trữ; Xoá nêu phạm vi', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openKho(panel);
  const items = await list(panel);
  const addr = items.find((k) => k.title === 'address' && k.senseKey === 'n. địa chỉ');
  await panel.click(`#k-list .qitem[data-kid="${addr.knowledgeId}"] .ktitle`);
  await panel.waitForSelector('#k-detail');
  let d = await panel.innerText('#k-detail');
  assert.match(d, /Các nghĩa khác của từ này/iu); // h3 hiển thị CHỮ HOA bằng CSS
  assert.match(d, /address \(v\. giải quyết\)/);
  assert.match(d, /Tạo ngày/);
  assert.match(d, /Lần ôn gần nhất\s*Chưa ôn/);
  assert.doesNotMatch(d, /%/, 'không hiển thị phần trăm / xác suất');
  assert.match(d, /cùng thẻ “part5”/, 'liên quan: cùng thẻ');

  await panel.click('#k-mark-mastered');
  await panel.waitForFunction(() => (document.getElementById('k-detail-status') || {}).textContent === 'Đã thuộc', null, { timeout: 3000 });
  await panel.click('#k-archive');
  await panel.waitForFunction(() => (document.getElementById('k-detail-status') || {}).textContent === 'Lưu trữ', null, { timeout: 3000 });
  await panel.click('#k-unarchive');
  await panel.waitForFunction(() => (document.getElementById('k-detail-status') || {}).textContent !== 'Lưu trữ', null, { timeout: 3000 });
  const log = (await b.all('reviewLog')).filter((e) => e.knowledgeId === addr.knowledgeId);
  assert.equal(log.length, 3, 'mỗi thao tác một mục nhật ký status_set');

  // "Ví dụ của bạn" của mục tạo bằng Quick Capture.
  const dl = items.find((k) => k.title === 'deadline');
  await panel.click(`#k-list .qitem[data-kid="${dl.knowledgeId}"] .ktitle`);
  await panel.waitForFunction(() => (document.getElementById('k-detail') || {}).innerText?.includes('Ví dụ của bạn'), null, { timeout: 3000 });
  d = await panel.innerText('#k-detail');
  assert.match(d, /My own deadline is Friday\./);
  assert.match(d, /Từ phiên học/);

  // Xoá: hộp xác nhận nêu phạm vi (chưa đăng nhập đồng bộ → chỉ máy này). Huỷ → không xoá.
  let msg = '';
  panel.once('dialog', (dg) => {
    msg = dg.message();
    dg.dismiss();
  });
  await panel.click('#k-detail-delete');
  await panel.waitForTimeout(300);
  assert.match(msg, /Xoá “deadline”\?/);
  assert.match(msg, /trên máy này/);
  assert.match(msg, /Không tự khôi phục/);
  assert.equal((await list(panel)).length, 6, 'huỷ → không xoá');
  await panel.close();
});

test('WP3-E4 (K13): "Ẩn mọi tính năng AI và gợi ý" — không đoán loại, ẩn "có thể liên quan"; nhãn 🔧 nguồn gốc vẫn hiện', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  const r = await b.swEval(
    () =>
      self.__LAC_SW__.tracker.saveKnowledge({
        type: 'tip',
        fields: { content: 'Mẹo tổng hợp: đọc câu hỏi trước' },
        origin: 'rules',
        provenance: { generator: 'rules', generatorVersion: '1.0.0', ruleId: 'test.synthetic', inputHash: '0'.repeat(64), createdAt: Date.now(), signal: 'strong', editedByUser: false },
      }),
    null
  );
  assert.ok(r.knowledgeId);
  assert.equal((await seed(panel, { type: 'vocabulary', fields: { term: 'adress', meaningVi: 'gõ sai (tổng hợp)' } })).ok, true);
  await panel.click('.tab[data-view="settings"]');
  assert.match(await panel.innerText('#k-settings'), /Ẩn mọi tính năng AI và gợi ý/);
  await panel.click('#k-settings input[type="checkbox"]');
  await panel.waitForFunction(() => document.documentElement.dataset.hideAi === '1', null, { timeout: 3000 });
  assert.equal((await b.swEval(() => self.__LAC_SW__.storage.getSettings())).hideAiFeatures, true);

  await panel.click('#qcBtn');
  await panel.waitForSelector('#qc-term');
  await panel.keyboard.type('take care of');
  assert.equal(await panel.getAttribute('#qc-card button[data-group="vocabulary"]', 'aria-pressed'), 'true', 'không đoán loại khi ẩn gợi ý');
  assert.equal(await panel.isVisible('#qc-guess'), false);
  await panel.click('#qc-card .card-head button');

  const items = await list(panel);
  const tip = items.find((k) => k.knowledgeId === r.knowledgeId);
  assert.match(await panel.innerText(`#k-list .qitem[data-kid="${tip.knowledgeId}"]`), /🔧/, 'nhãn nguồn gốc 🔧 vẫn hiện');
  const addr = items.find((k) => k.title === 'address' && k.senseKey === 'v. giải quyết');
  await panel.click(`#k-list .qitem[data-kid="${addr.knowledgeId}"] .ktitle`);
  await panel.waitForSelector('#k-detail');
  assert.doesNotMatch(await panel.innerText('#k-detail'), /có thể liên quan/, 'ẩn gợi ý gần trùng');

  // Bật lại → gợi ý "có thể liên quan" xuất hiện (đối chứng).
  await b.consent({ hideAiFeatures: false });
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  await openKho(panel);
  await panel.click(`#k-list .qitem[data-kid="${addr.knowledgeId}"] .ktitle`);
  await panel.waitForSelector('#k-detail');
  assert.match(await panel.innerText('#k-detail'), /adress · có thể liên quan/);
  await panel.close();
});

test('WP3-E5: bố cục 280 / 400 / 600 px không tràn ngang (Lưu nhanh + chi tiết + lọc nâng cao mở)', async () => {
  for (const width of [280, 400, 600]) {
    const panel = await b.openPanel(tabId, { width, height: 1000 });
    await openKho(panel);
    const items = await list(panel);
    await panel.click(`#k-list .qitem[data-kid="${items.find((k) => k.title === 'address').knowledgeId}"] .ktitle`);
    await panel.waitForSelector('#k-detail');
    await panel.click('#k-adv-toggle');
    await panel.waitForSelector('#k-adv');
    await panel.click('#qcBtn');
    await panel.waitForSelector('#qc-term');
    await panel.fill('#qc-term', 'a fairly long synthetic phrase to test wrapping');
    const ov = await overflowX(panel);
    assert.ok(ov <= 0, `không tràn ngang ở ${width} px (${ov}px)`);
    if (width !== 400) await panel.screenshot({ path: path.join(SHOTS, `kho-${width}.png`), fullPage: true });
    await panel.close();
  }
});

test('WP3-E6: axe-core — 0 vi phạm WCAG 2.1 A/AA ở tab Kho (Lưu nhanh, chi tiết, lọc nâng cao mở), sáng và tối', async () => {
  // Tích hợp 6B: axe-core là devDependency ghim phiên bản (npm ci là đủ); AXE_CORE (thư mục chứa axe.min.js) chỉ để ghi đè.
  // Không tìm thấy → THẤT BẠI, không skip (một kiểm tra a11y bị bỏ qua không bao giờ được tính là đạt).
  let axePath = process.env.AXE_CORE ? path.join(process.env.AXE_CORE, 'axe.min.js') : null;
  if (!axePath) {
    try { axePath = require.resolve('axe-core/axe.min.js'); } catch { axePath = null; }
  }
  assert.ok(axePath && fs.existsSync(axePath), 'không tìm thấy axe-core: chạy "npm ci" trong lac-copilot (hoặc đặt AXE_CORE)');
  const src = fs.readFileSync(axePath, 'utf8');
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    const panel = await b.openPanel(tabId, { width: 400, height: 1000 });
    await openKho(panel);
    const items = await list(panel);
    await panel.click(`#k-list .qitem[data-kid="${items.find((k) => k.title === 'address').knowledgeId}"] .ktitle`);
    await panel.waitForSelector('#k-detail');
    await panel.click('#k-adv-toggle');
    await panel.click('#qcBtn');
    await panel.waitForSelector('#qc-term');
    await panel.evaluate(src); // CDP evaluate (không bị CSP của trang extension chặn); chỉ trong test
    const res = await panel.evaluate(() => globalThis.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    const v = res.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
    assert.deepEqual(v, [], `axe (${theme})`);
    await panel.close();
  }
  await b.consent({ theme: 'auto' });
});
