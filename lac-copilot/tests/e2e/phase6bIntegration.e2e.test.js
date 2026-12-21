'use strict';
/*
 * E2E Phase 6B Integration — hộp thoại xác nhận nêu ĐÚNG phạm vi ảnh hưởng trên các thiết bị (C-12, quyết định PO Q1 "tự xoá theo"),
 * trên bản TÍCH HỢP (Kho WP3 + gộp WP2 + xoá theo nhóm WP4). Chromium thật + extension thật, dữ liệu TỔNG HỢP, trang làm bài là MOCK.
 *
 * Trạng thái "đã đăng nhập + bật đồng bộ kiến thức" được GIẢ LẬP ở tầng giao diện: trang side panel thứ hai bọc
 * chrome.runtime.sendMessage để câu trả lời LAC_CLOUD_STATUS báo signedIn + consent.knowledge (mọi thông điệp khác đi tới service
 * worker thật). Mục đích: kiểm câu chữ hộp thoại theo trạng thái; đồng bộ thật được kiểm ở backend EXT10–EXT12 và unit phase6bQ1.
 * Mọi hộp thoại ở trạng thái giả lập đều bị HUỶ (không có lệnh xoá nào được thực hiện).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, URL } = require('../helpers/e2e.js');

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
async function openKho(panel) {
  await panel.click('.tab[data-view="knowledge"]');
  await panel.waitForFunction(() => document.getElementById('view-knowledge').innerText.includes('Kho kiến thức ('), null, { timeout: 3000 });
}
/** Bấm nút và lấy nội dung hộp thoại (confirm/prompt), luôn HUỶ. */
async function dialogText(panel, click) {
  const got = new Promise((resolve) => panel.once('dialog', (d) => { const m = d.message(); d.dismiss().then(() => resolve(m)); }));
  await click();
  return got;
}
async function openSyncOnPanel() {
  const p = await b.ctx.newPage();
  await p.setViewportSize({ width: 400, height: 900 });
  await p.addInitScript(() => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (msg, ...rest) => {
      const r = orig(msg, ...rest);
      if (!msg || msg.type !== 'LAC_CLOUD_STATUS' || !r || typeof r.then !== 'function') return r;
      return r.then((res) => {
        const st = (res && res.status) || {};
        return { ...(res || {}), ok: true, status: {
          ...st, configured: true, signedIn: true, state: 'idle',
          account: { ...(st.account || {}), email: 'gia-lap@example.test', consent: { activity: false, knowledge: true } },
        } };
      });
    };
  });
  await p.goto(`chrome-extension://${b.extId}/src/sidepanel/sidepanel.html?tabId=${tabId}`);
  await p.waitForSelector('body[data-ready="1"]', { timeout: 10000 });
  return p;
}

test('INT-E1: đồng bộ kiến thức TẮT — xoá một mục ở trang chi tiết: hộp thoại chỉ nói "trên máy này", không nhắc máy chủ/thiết bị khác; huỷ → không xoá', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await seed(panel, { type: 'vocabulary', fields: { term: 'integrate', meaning: 'tích hợp' } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'intergrate', meaning: 'tích hợp (gõ sai)' } });
  await seed(panel, { type: 'grammar', fields: { rule: 'Câu điều kiện loại 2' } });
  await openKho(panel);
  const items = await list(panel);
  const k = items.find((x) => x.title === 'integrate');
  await panel.click(`#k-list .qitem[data-kid="${k.knowledgeId}"] .ktitle`);
  await panel.waitForSelector('#k-detail-delete');
  const msg = await dialogText(panel, () => panel.click('#k-detail-delete'));
  assert.match(msg, /sẽ bị xoá trên máy này/);
  assert.doesNotMatch(msg, /máy chủ|thiết bị khác/);
  assert.match(msg, /Không tự khôi phục/);
  assert.equal((await list(panel)).length, 3, 'huỷ → không xoá');
  await panel.close();
});

test('INT-E2: đồng bộ kiến thức BẬT (giả lập ở UI) — chi tiết, gộp (WP2) và xoá theo nhóm (WP4) đều nêu máy chủ + thiết bị khác tự xoá; "Chỉ trên máy chủ" nói rõ máy này giữ bản', async () => {
  const panel = await openSyncOnPanel();
  if (!(await list(panel)).length) {
    await seed(panel, { type: 'vocabulary', fields: { term: 'integrate', meaning: 'tích hợp' } });
    await seed(panel, { type: 'vocabulary', fields: { term: 'intergrate', meaning: 'tích hợp (gõ sai)' } });
    await seed(panel, { type: 'grammar', fields: { rule: 'Câu điều kiện loại 2' } });
  }
  await openKho(panel);
  const items = await list(panel);
  const k = items.find((x) => x.title === 'integrate');
  // 1) Xoá ở trang chi tiết (WP3).
  await panel.click(`#k-list .qitem[data-kid="${k.knowledgeId}"] .ktitle`);
  await panel.waitForSelector('#k-detail-delete');
  const one = await dialogText(panel, () => panel.click('#k-detail-delete'));
  assert.match(one, /đang bật đồng bộ kiến thức/);
  assert.match(one, /bị xoá trên máy chủ và ở các thiết bị khác khi chúng đồng bộ/);
  assert.match(one, /Nhật ký ôn của mục bị xoá theo/);
  assert.match(one, /Không tự khôi phục/);
  await panel.click('#k-detail button[aria-label="Đóng chi tiết"], #k-detail .k-close').catch(() => null);
  // 2) Gộp thủ công (WP2): phần phạm vi nêu thiết bị khác.
  await openKho(panel);
  const typo = (await list(panel)).find((x) => x.title === 'intergrate');
  await panel.click(`button[aria-label="Gộp “intergrate” với mục khác"]`);
  await panel.waitForSelector('#k-merge-with');
  await panel.selectOption('#k-merge-with', k.knowledgeId);
  await panel.waitForSelector('#k-merge-scope', { timeout: 3000 });
  assert.match(await panel.innerText('#k-merge-scope'), /các thiết bị khác/);
  assert.ok(typo);
  // 3) Xoá theo nhóm (WP4) phạm vi "Máy này".
  await panel.click('.tab[data-view="data"]');
  const card = panel.locator('#knowledge-data-card');
  await card.waitFor();
  await card.locator('#kdel summary').click();
  await card.locator('input[data-ktype="grammar"]').check();
  const grp = await dialogText(panel, () => card.locator('#kdel-run').click());
  assert.match(grp, /Đồng bộ kiến thức đang BẬT/);
  assert.match(grp, /thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng/);
  // 4) Phạm vi "Chỉ trên máy chủ": máy này GIỮ bản, thiết bị khác tự xoá.
  assert.equal(await card.locator('#kdel-scope option').count(), 2, 'đã đăng nhập → có phạm vi máy chủ');
  await card.locator('#kdel-scope').selectOption('server');
  const srv = await dialogText(panel, () => card.locator('#kdel-run').click());
  assert.match(srv, /Dữ liệu trên máy này KHÔNG bị xoá/);
  assert.match(srv, /thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng/);
  // Mọi hộp thoại đã bị huỷ → không mục nào bị xoá, không có lệnh xoá.
  assert.equal((await list(panel)).length, 3);
  assert.equal((await b.all('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED').length, 0);
  await panel.close();
});
