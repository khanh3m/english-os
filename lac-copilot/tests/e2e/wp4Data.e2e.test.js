'use strict';
/*
 * E2E Phase 6B — WP4 (Track B): thẻ "Kho kiến thức: xuất CSV & xoá theo nhóm" ở tab Dữ liệu.
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP, mạng ngoài bị chặn (không đăng nhập đám mây → chỉ phạm vi "Máy này").
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots', 'wp4');
fs.mkdirSync(SHOTS, { recursive: true });

let b;
let tabId;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
  const exam = await b.openStudy4(URL.practice);
  tabId = exam._lacTabId;
});
test.after(async () => {
  if (b) await b.close();
});

async function seed(panel) {
  const items = [
    { type: 'vocabulary', fields: { term: '=WP4_FORMULA', meaningVi: 'ô bắt đầu bằng dấu bằng' } },
    { type: 'vocabulary', fields: { term: 'WP4_ALLOCATE', meaningVi: 'phân bổ, "chia"' } },
    { type: 'grammar', fields: { rule: 'WP4_PASSIVE' } },
  ];
  for (const item of items) {
    const r = await panel.evaluate((item) => chrome.runtime.sendMessage({ type: 'LAC_SAVE_KNOWLEDGE', item }), item);
    assert.equal(r.ok, true, JSON.stringify(r));
  }
}

test('WP4-E1: 280px — xuất CSV (BOM, chặn công thức), xem trước + xoá theo loại trên máy này (hỏi xác nhận nêu phạm vi), không tràn ngang', async () => {
  const panel = await b.openPanel(tabId, { width: 280, height: 900 });
  await seed(panel);
  await panel.locator('.tab[data-view="data"]').click();
  const card = panel.locator('#knowledge-data-card');
  await card.waitFor();

  // Xuất CSV
  const [dl] = await Promise.all([panel.waitForEvent('download'), card.locator('#export-csv').click()]);
  assert.match(dl.suggestedFilename(), /^lac-knowledge-\d{8}\.csv$/);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  assert.ok(csv.startsWith('\uFEFF'), 'BOM');
  const lines = csv.slice(1).split('\r\n').filter(Boolean);
  assert.equal(lines.length, 1 + 3, 'tiêu đề + 3 mục');
  assert.ok(csv.includes("'=WP4_FORMULA"), 'ô công thức bị vô hiệu hoá');
  assert.ok(csv.includes('"phân bổ, ""chia"""'), 'trích dẫn RFC 4180');

  // Xoá theo nhóm: chọn "Ngữ pháp", xem trước
  await card.locator('#kdel summary').click();
  await card.locator('input[data-ktype="grammar"]').check();
  await card.locator('#kdel-preview-btn').click();
  await panel.waitForFunction(() => /1 mục khớp/.test(document.getElementById('kdel-preview').textContent));
  assert.equal(await card.locator('#kdel-scope option').count(), 1, 'chưa đăng nhập đám mây → chỉ phạm vi "Máy này"');
  const wide = await panel.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(wide, false, 'không tràn ngang ở 280px khi mở form');
  await panel.screenshot({ path: path.join(SHOTS, 'data-280-knowledge-delete.png'), fullPage: true });

  // Làm mới nền (render lại) không đóng form, không mất lựa chọn
  await b.swEval(() => chrome.runtime.sendMessage({ type: 'LAC_STATE_CHANGED' }).catch(() => null));
  await panel.evaluate(() => document.querySelector('.tab[data-view="settings"]').click());
  await panel.evaluate(() => document.querySelector('.tab[data-view="data"]').click());
  await panel.waitForTimeout(200);
  assert.equal(await panel.evaluate(() => document.getElementById('kdel').open), true, 'form vẫn mở sau khi render lại');
  assert.equal(await card.locator('input[data-ktype="grammar"]').isChecked(), true, 'lựa chọn loại được giữ');
  assert.match(await panel.locator('#kdel-preview').textContent(), /1 mục khớp/);

  // Huỷ ở hộp xác nhận → không xoá gì
  let msg = '';
  panel.once('dialog', (d) => ((msg = d.message()), d.dismiss()));
  await card.locator('#kdel-run').click();
  await panel.waitForFunction(() => /Đã huỷ/.test(document.getElementById('toast').textContent));
  assert.match(msg, /Xoá 1 mục kiến thức/);
  assert.match(msg, /Chỉ xoá trên máy này/, 'hộp xác nhận nêu rõ phạm vi khi đồng bộ đang tắt');
  assert.equal((await b.all('knowledge')).length, 3);

  // Đồng ý → xoá đúng 1 mục ngữ pháp
  panel.once('dialog', (d) => d.accept());
  await card.locator('#kdel-run').click();
  await panel.waitForFunction(() => /Đã xoá 1 mục kiến thức/.test(document.getElementById('toast').textContent));
  const left = await b.all('knowledge');
  assert.deepEqual(left.map((k) => k.type).sort(), ['vocabulary', 'vocabulary']);
  const del = (await b.all('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED');
  assert.equal(del.length, 1);

  // Sau khi xoá: form vẫn mở nhưng bộ lọc được bỏ chọn → bộ lọc rỗng báo lỗi, không xoá
  await panel.waitForFunction(() => document.getElementById('kdel') && document.getElementById('kdel').open && !document.querySelector('input[data-ktype="grammar"]').checked);
  await panel.locator('#kdel-preview-btn').click();
  await panel.waitForFunction(() => /Chọn ít nhất một loại/.test(document.getElementById('kdel-preview').textContent));
  assert.equal((await b.all('knowledge')).length, 2);
  await panel.close();
});

