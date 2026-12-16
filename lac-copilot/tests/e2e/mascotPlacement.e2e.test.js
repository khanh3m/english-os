'use strict';
/*
 * E2E v0.2.0 — Mascot: tránh va chạm, quy tắc thiếu chỗ, reduced-motion, mở Side Panel.
 * Chromium thật (Playwright, headless) + extension thật trên MOCK FIXTURE — KHÔNG phải STUDY4 thật, KHÔNG phải Chrome stable.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, URL } = require('../helpers/e2e.js');

let b;
test.before(async () => {
  b = await launch({});
});
test.after(async () => {
  if (b) await b.close();
});

async function shadow(page) {
  const cdp = await b.ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  let host = null;
  const walk = (n) => {
    if (host) return;
    if (n.attributes) for (let i = 0; i < n.attributes.length; i += 2) if (n.attributes[i] === 'id' && n.attributes[i + 1] === 'lac-copilot-mascot-host') host = n;
    for (const c of n.children || []) walk(c);
    for (const c of n.shadowRoots || []) walk(c);
  };
  walk(root);
  const sr = host.shadowRoots[0].nodeId;
  const q = async (sel) => (await cdp.send('DOM.querySelector', { nodeId: sr, selector: sel })).nodeId;
  const style = async (nodeId) => Object.fromEntries((await cdp.send('CSS.getComputedStyleForNode', { nodeId })).computedStyle.map((x) => [x.name, x.value]));
  const attrs = async (nodeId) => {
    const a = (await cdp.send('DOM.getAttributes', { nodeId })).attributes;
    const o = {};
    for (let i = 0; i < a.length; i += 2) o[a[i]] = a[i + 1];
    return o;
  };
  return { cdp, q, style, attrs };
}

const PAGES = [
  ['practice', URL.practice],
  ['full', URL.full],
  ['result', URL.result('50000001')],
  ['review', URL.review('50000001')],
];
const WIDTHS = [1366, 966, 800, 600, 420, 360];

test('mascot KHÔNG BAO GIỜ đè vùng hard hoặc câu hỏi (soft) ở 4 loại trang × 6 độ rộng; thiếu chỗ → thu nhỏ/nép mép/tạm ẩn', async () => {
  await b.reset();
  await b.consent();
  const summary = [];
  for (const [name, url] of PAGES) {
    const p = await b.openStudy4(url);
    for (const w of WIDTHS) {
      await p.setViewportSize({ width: w, height: 820 });
      await p.waitForTimeout(1900); // resize debounce + 1 nhịp kiểm tra 1,5 giây
      const r = await b.overlapReport(p);
      const mode = !r.visible ? 'hidden' : r.host.x < 0 ? (r.host.w === 42 ? 'dock-mini' : 'dock') : r.host.w === 42 ? 'mini/collapsed' : 'normal';
      summary.push(`${name}@${w}:${mode}`);
      assert.deepEqual(r.hits, [], `${name}@${w}: đè vùng hard`);
      assert.deepEqual(r.softHits, [], `${name}@${w}: đè lên câu hỏi/nội dung (${mode})`);
    }
    // có chỗ trở lại → hiện lại
    await p.setViewportSize({ width: 1366, height: 820 });
    await p.waitForTimeout(1900);
    assert.equal((await b.overlapReport(p)).visible, true, `${name}: hiện lại khi đủ chỗ`);
    await p.close();
  }
  console.log('# placement ' + summary.join(' '));
});

test('mascot tránh menu thả xuống (dropdown Bootstrap) đang mở', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.info);
  await p.waitForTimeout(1600);
  const before = await b.overlapReport(p);
  assert.equal(before.visible, true);
  // dropdown phủ đúng chỗ mascot đang đứng
  await p.evaluate((h) => {
    const d = document.createElement('div');
    d.className = 'dropdown-menu show';
    d.style.cssText = `position:fixed;left:${h.x - 10}px;top:${h.y - 10}px;width:${h.w + 20}px;height:${h.h + 20}px;background:#eee;z-index:5`;
    document.body.appendChild(d);
  }, before.host);
  await p.waitForTimeout(1700);
  const after = await b.overlapReport(p);
  const dd = await p.evaluate(() => {
    const r = document.querySelector('.dropdown-menu.show').getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const over = after.visible && after.host.x < dd.x + dd.w && after.host.x + after.host.w > dd.x && after.host.y < dd.y + dd.h && after.host.y + after.host.h > dd.y;
  assert.equal(over, false, 'không đè dropdown');
  await p.close();
});

test('prefers-reduced-motion: reduce → nút điều khiển đổi opacity tức thì (transition 0s); bình thường 0.2s', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.info);
  await p.waitForTimeout(1500);
  let s = await shadow(p);
  const btn = await s.q('.t-collapse');
  assert.equal((await s.style(btn))['transition-duration'], '0.2s');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.waitForTimeout(100);
  assert.equal((await s.style(btn))['transition-duration'], '0s');
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.close();
});

test('bấm mascot (chuột thật) → chrome.sidePanel.open thành công trong Chromium (Playwright); lỗi mở → bong bóng hướng dẫn', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.info);
  await p.waitForTimeout(1500);
  const r = await b.overlapReport(p);
  await p.mouse.click(r.host.x + r.host.w / 2, r.host.y + r.host.h / 2);
  await p.waitForTimeout(1500);
  const ctxs = await b.swEval(async () => (chrome.runtime.getContexts ? (await chrome.runtime.getContexts({})).map((c) => c.contextType + ' ' + c.documentUrl) : null));
  assert.ok(Array.isArray(ctxs), 'runtime.getContexts có sẵn');
  assert.ok(ctxs.some((c) => /^SIDE_PANEL .*sidepanel\.html/.test(c)), 'side panel native đã mở: ' + JSON.stringify(ctxs));

  // Mô phỏng sidePanel.open thất bại → mascot hiện bong bóng hướng dẫn dùng biểu tượng trên thanh công cụ.
  await b.swEval(() => {
    self.__origOpen = chrome.sidePanel.open;
    chrome.sidePanel.open = () => Promise.reject(new Error('mô phỏng: không mở được'));
  });
  const p2 = await b.openStudy4(URL.info);
  await p2.waitForTimeout(1500);
  const r2 = await b.overlapReport(p2);
  await p2.mouse.click(r2.host.x + r2.host.w / 2, r2.host.y + r2.host.h / 2);
  await p2.waitForTimeout(600);
  const s2 = await shadow(p2);
  const bubble = await s2.q('.bubble');
  const cls = (await s2.attrs(bubble)).class || '';
  assert.match(cls, /\bshow\b/, 'bong bóng hướng dẫn hiển thị');
  const { outerHTML } = await s2.cdp.send('DOM.getOuterHTML', { nodeId: bubble });
  assert.match(outerHTML, /biểu tượng LAC trên thanh công cụ/);
  const diag = await b.swEval(() => chrome.storage.local.get('diagnostics'));
  assert.ok((diag.diagnostics.errors || []).some((e) => e.where === 'sidePanel.open'), 'lỗi được ghi vào chẩn đoán');
  await b.swEval(() => {
    chrome.sidePanel.open = self.__origOpen;
  });
});
