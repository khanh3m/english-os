'use strict';
/*
 * E2E v0.1.1 — UI/UX: hover riêng từng nút điều khiển của Floating LAC Mascot.
 * Chromium thật + extension thật trên MOCK FIXTURE. Mascot nằm trong Shadow DOM `closed`, nên test dùng CDP
 * (DOM.getDocument pierce) để tìm nút, rồi di chuột THẬT (page.mouse) / bấm Tab THẬT và đọc opacity đã tính.
 * Không dùng forcePseudoState: :hover và :focus-visible là trạng thái thật của trình duyệt.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const DIM = 0.15;
const SETTLE = 350; // > 200 ms chuyển đổi

let b;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 2 });
});
test.after(async () => {
  if (b) await b.close();
});

/** Tìm các node trong shadow root (closed) của mascot qua CDP. */
async function mascotNodes(page) {
  const cdp = await b.ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  let host = null;
  const walk = (n) => {
    if (host) return;
    if (n.attributes) {
      const a = n.attributes;
      for (let i = 0; i < a.length; i += 2) if (a[i] === 'id' && a[i + 1] === 'lac-copilot-mascot-host') host = n;
    }
    for (const c of n.children || []) walk(c);
    for (const c of n.shadowRoots || []) walk(c);
  };
  walk(root);
  assert.ok(host, 'có host mascot');
  assert.ok(host.shadowRoots && host.shadowRoots.length, 'host có shadow root');
  const sr = host.shadowRoots[0].nodeId;
  const q = async (sel) => (await cdp.send('DOM.querySelector', { nodeId: sr, selector: sel })).nodeId;
  const nodes = { body: await q('.btn'), collapse: await q('.t-collapse'), hide: await q('.t-hide'), tools: await q('.tools') };
  for (const [k, v] of Object.entries(nodes)) assert.ok(v, `tìm thấy ${k}`);
  const style = async (nodeId) => {
    const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId });
    return Object.fromEntries(computedStyle.map((x) => [x.name, x.value]));
  };
  const center = async (nodeId) => {
    const { model } = await cdp.send('DOM.getBoxModel', { nodeId });
    const q4 = model.border;
    return { x: (q4[0] + q4[2] + q4[4] + q4[6]) / 4, y: (q4[1] + q4[3] + q4[5] + q4[7]) / 4, w: model.width, h: model.height };
  };
  return { cdp, nodes, style, center };
}

const op = async (m, k) => Number((await m.style(m.nodes[k])).opacity);
async function both(m) {
  return { collapse: await op(m, 'collapse'), hide: await op(m, 'hide') };
}

test('mascot: từng nút điều khiển mờ 0.15, chỉ sáng khi hover/focus-visible CHÍNH nút đó; hover thân mascot không làm nút sáng', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.practice);
  await p.waitForTimeout(2200); // mascot ổn định vị trí
  const m = await mascotNodes(p);

  // Thuộc tính CSS: transition opacity 200ms ease-in-out, kích thước/màu giữ nguyên, nhóm nút luôn hiển thị (không phụ thuộc hover cha)
  const sc = await m.style(m.nodes.collapse);
  assert.equal(sc['transition-property'], 'opacity');
  assert.equal(sc['transition-duration'], '0.2s');
  assert.equal(sc['transition-timing-function'], 'ease-in-out');
  assert.equal(sc.width, '20px');
  assert.equal(sc.height, '20px');
  assert.equal(sc['background-color'], 'rgb(255, 255, 255)');
  assert.equal(sc.color, 'rgb(36, 93, 202)');
  assert.equal((await m.style(m.nodes.tools)).display, 'flex');

  // 1) Chuột ở xa: cả hai nút 0.15
  await p.mouse.move(5, 5);
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: DIM }, 'mặc định');

  // 2) Hover thân mascot: không nút nào sáng
  const body = await m.center(m.nodes.body);
  await p.mouse.move(body.x, body.y, { steps: 4 });
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: DIM }, 'hover thân mascot');

  // 3) Hover nút thu gọn/mở rộng: chỉ nút đó = 1
  const cC = await m.center(m.nodes.collapse);
  const cH = await m.center(m.nodes.hide);
  await p.mouse.move(cC.x, cC.y, { steps: 4 });
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: 1, hide: DIM }, 'hover nút thu gọn');
  const clip = { x: Math.max(0, body.x - 70), y: Math.max(0, cC.y - 30), width: 170, height: 130 };
  await p.screenshot({ path: path.join(SHOTS, 'mascot-controls-hover.png'), clip });

  // 4) Hover nút ẩn (đóng): chỉ nút đó = 1, nút kia về 0.15
  await p.mouse.move(cH.x, cH.y, { steps: 4 });
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: 1 }, 'hover nút ẩn');

  // 5) Chuyển đổi mượt: ngay sau khi rời nút, opacity đang ở giữa 0.15 và 1
  await p.mouse.move(5, 5);
  await p.waitForTimeout(60);
  const mid = await op(m, 'hide');
  assert.ok(mid > DIM && mid < 1, `đang chuyển đổi (opacity=${mid})`);
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: DIM }, 'rời nút → về 0.15');
  await p.screenshot({ path: path.join(SHOTS, 'mascot-controls-idle.png'), clip });

  // 6) focus-visible độc lập: focus thân mascot rồi bấm Tab THẬT (bàn phím) → lần lượt từng nút
  await m.cdp.send('DOM.focus', { nodeId: m.nodes.body });
  await p.keyboard.press('Tab');
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: 1, hide: DIM }, 'Tab → nút thu gọn có focus-visible');
  assert.match((await m.style(m.nodes.collapse))['outline-style'], /solid/);
  await p.keyboard.press('Tab');
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: 1 }, 'Tab → nút ẩn có focus-visible');
  await p.keyboard.press('Shift+Tab');
  await p.keyboard.press('Shift+Tab'); // về thân mascot
  await p.waitForTimeout(SETTLE);
  assert.deepEqual(await both(m), { collapse: DIM, hide: DIM }, 'focus ở thân mascot không làm nút sáng');

  await p.close();
});

test('mascot: chức năng nút thu gọn/mở rộng và nút ẩn giữ nguyên (trang ngoài Exam Mode)', async () => {
  // Exam Mode mặc định luôn thu gọn (examBehavior = collapsed) nên kiểm tra thu gọn/mở rộng trên trang thông tin đề.
  const p = await b.openStudy4(URL.info);
  await p.waitForTimeout(2200);
  const size0 = (await b.overlapReport(p)).host.w;
  assert.equal(size0, 68, 'kích thước thường');
  let m = await mascotNodes(p);
  let c = await m.center(m.nodes.collapse);
  await p.mouse.click(c.x, c.y);
  await p.waitForTimeout(1200);
  assert.equal((await b.overlapReport(p)).host.w, 42, 'bấm → thu gọn');
  m = await mascotNodes(p);
  c = await m.center(m.nodes.collapse);
  await p.mouse.click(c.x, c.y);
  await p.waitForTimeout(1200);
  assert.equal((await b.overlapReport(p)).host.w, 68, 'bấm lại → mở rộng');
  m = await mascotNodes(p);
  const h = await m.center(m.nodes.hide);
  await p.mouse.click(h.x, h.y);
  await p.waitForTimeout(800);
  assert.equal((await b.overlapReport(p)).visible, false, 'nút ẩn hoạt động');
  await p.close();
});
