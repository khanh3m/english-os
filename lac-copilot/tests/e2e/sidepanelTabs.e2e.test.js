'use strict';
/*
 * E2E v0.1.1 — BUG FIX P1: chuyển tab trong Side Panel.
 * Lỗi v0.1.0: `.view { display: grid }` ghi đè thuộc tính HTML `hidden` → nội dung tab cũ vẫn hiển thị.
 * Test đo TRẠNG THÁI HIỂN THỊ THỰC TẾ (getComputedStyle display/visibility, kích thước hộp, innerText được render,
 * elementFromPoint) của mọi section (4 tab; Phase 6C WP5 thêm tab thứ 5 "Ôn tập"), không chỉ class active hay thuộc tính hidden.
 * Chạy ở Light + Dark, chiều rộng 320/360/400/600 px. Chromium thật + extension thật trên MOCK FIXTURE.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots', 'tabs');
fs.mkdirSync(SHOTS, { recursive: true });

const VIEWS = ['now', 'knowledge', 'review', 'data', 'settings']; // WP5: thêm 'review' theo đúng thứ tự trên thanh tab
// Dấu hiệu nội dung riêng của từng tab (chỉ xuất hiện trong tab đó).
const MARKERS = {
  now: ['Exam Mode', 'Tiến độ làm bài'],
  knowledge: ['Kho kiến thức (', 'E2E_KNOWLEDGE_TERM'],
  review: ['Ôn 5 phút với LAC', 'Tiến độ ôn tập'], // WP5
  data: ['Dữ liệu trên máy của bạn', 'Phiên gần đây', 'Xoá dữ liệu'], // lịch sử phiên ở tab Dữ liệu, không ở Hiện tại
  settings: ['Giao diện', 'Chẩn đoán'],
};
const WIDTHS = [280, 320, 360, 400, 480, 600]; // v0.2.0: thêm 280 và 480

let b;
let tabId;
let exam;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
  exam = await b.openStudy4(URL.practice);
  tabId = exam._lacTabId;
  await exam.waitForTimeout(1500);
});
test.after(async () => {
  if (b) await b.close();
});

/** Bấm tab và đo NGAY trong cùng tác vụ JS (không chờ) → kiểm tra phản hồi tức thì. */
async function clickAndMeasure(panel, view) {
  return panel.evaluate(
    ({ view, VIEWS }) => {
      const t0 = performance.now();
      document.querySelector(`.tab[data-view="${view}"]`).click();
      const syncMs = performance.now() - t0;
      const out = { syncMs, views: {} };
      for (const v of VIEWS) {
        const sec = document.querySelector(`section.view[data-view="${v}"]`);
        const cs = getComputedStyle(sec);
        const r = sec.getBoundingClientRect();
        out.views[v] = { display: cs.display, visibility: cs.visibility, w: r.width, h: r.height, hiddenAttr: sec.hidden };
      }
      const tab = document.querySelector(`.tab[data-view="${view}"]`);
      out.active = [...document.querySelectorAll('.tab.active')].map((x) => x.dataset.view);
      out.ariaSelected = tab.getAttribute('aria-selected');
      return out;
    },
    { view, VIEWS }
  );
}

/** Trạng thái hiển thị sau khi render xong (kể cả nội dung tải bất đồng bộ). */
async function measure(panel) {
  return panel.evaluate((VIEWS) => {
    const views = {};
    for (const v of VIEWS) {
      const sec = document.querySelector(`section.view[data-view="${v}"]`);
      const cs = getComputedStyle(sec);
      const r = sec.getBoundingClientRect();
      views[v] = { display: cs.display, visibility: cs.visibility, w: r.width, h: r.height, text: sec.innerText };
    }
    // Phần tử thực sự nằm trên cùng tại giữa vùng nội dung thuộc section nào?
    const main = document.getElementById('main').getBoundingClientRect();
    const hit = document.elementFromPoint(main.left + main.width / 2, Math.min(main.top + 60, innerHeight - 5));
    const hitView = hit && hit.closest('section.view') ? hit.closest('section.view').dataset.view : null;
    const mainText = document.getElementById('main').innerText; // innerText chỉ gồm chữ ĐƯỢC RENDER
    const de = document.documentElement;
    const overflowX = de.scrollWidth > de.clientWidth + 1;
    // v0.2.0: phần tử ĐANG HIỂN THỊ bị cắt/tràn khỏi mép phải
    const clipped = [];
    for (const el of document.querySelectorAll('header *, nav *, #main *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (!el.offsetParent && cs.position !== 'fixed') continue;
      if (el.closest('details:not([open]) > :not(summary)')) continue;
      const rr = el.getBoundingClientRect();
      if (rr.width === 0 || rr.height === 0) continue;
      if (rr.right > de.clientWidth + 1 || rr.left < -1) clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}@${Math.round(rr.left)}-${Math.round(rr.right)}`);
    }
    return { views, hitView, mainText, overflowX, clipped: [...new Set(clipped)].slice(0, 8), theme: de.dataset.theme, width: innerWidth };
  }, VIEWS);
}

function assertOnlyVisible(m, view, ctx) {
  for (const v of VIEWS) {
    const s = m.views[v];
    if (v === view) {
      assert.equal(s.display, 'grid', `${ctx}: section ${v} display`);
      assert.equal(s.visibility, 'visible', `${ctx}: section ${v} visibility`);
      assert.ok(s.h > 0 && s.w > 0, `${ctx}: section ${v} có kích thước`);
    } else {
      assert.equal(s.display, 'none', `${ctx}: section ${v} phải display:none (đang ở tab ${view})`);
      assert.equal(s.h, 0, `${ctx}: section ${v} cao 0`);
    }
  }
}

function assertContent(m, view, ctx) {
  // innerText áp dụng text-transform (tiêu đề h3 viết hoa) → so sánh không phân biệt hoa thường
  const text = m.mainText.toLocaleLowerCase('vi');
  for (const [v, marks] of Object.entries(MARKERS)) {
    for (const mk of marks) {
      const k = mk.toLocaleLowerCase('vi');
      if (v === view) assert.ok(text.includes(k), `${ctx}: tab ${view} phải hiển thị "${mk}"`);
      else assert.ok(!text.includes(k), `${ctx}: tab ${view} KHÔNG được hiển thị "${mk}" (của tab ${v})`);
    }
  }
  assert.equal(m.hitView, view, `${ctx}: phần tử trên cùng thuộc tab ${view}`);
}

test('chuẩn bị dữ liệu: một mục kiến thức + phiên Exam Mode', async () => {
  const panel = await b.openPanel(tabId);
  const r = await panel.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'LAC_SAVE_KNOWLEDGE', item: { type: 'vocabulary', fields: { term: 'E2E_KNOWLEDGE_TERM', meaningVi: 'mục kiểm thử' }, masteryLevel: 2, note: '' } })
  );
  assert.equal(r.ok, true);
  await panel.close();
});

for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    test(`Side Panel ${theme} ${width}px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)`, async () => {
      await b.consent({ theme });
      const panel = await b.openPanel(tabId, { width, height: 900 });
      let m = await measure(panel);
      assert.equal(m.theme, theme);
      assert.equal(m.width, width);
      assertOnlyVisible(m, 'now', `${theme}/${width} lúc mở`);

      // Đi qua tất cả các tab theo thứ tự rồi quay ngược (bao phủ mọi cặp chuyển kề nhau)
      const order = [...VIEWS, 'data', 'review', 'knowledge', 'now', 'settings', 'review', 'now'];
      for (const view of order) {
        const ctx = `${theme}/${width} → ${view}`;
        const c = await clickAndMeasure(panel, view);
        // Phản hồi ngay: ngay trong lệnh click, trước mọi thao tác bất đồng bộ, section đúng đã hiện, section khác đã ẩn
        assert.deepEqual(c.active, [view], `${ctx}: thanh tab active`);
        assert.equal(c.ariaSelected, 'true');
        for (const v of VIEWS) {
          assert.equal(c.views[v].display, v === view ? 'grid' : 'none', `${ctx}: (đồng bộ) section ${v}`);
        }
        assert.ok(c.syncMs < 100, `${ctx}: chuyển tab đồng bộ mất ${c.syncMs.toFixed(1)} ms`);
        await panel.waitForTimeout(view === 'knowledge' || view === 'review' ? 300 : 80);
        m = await measure(panel);
        assertOnlyVisible(m, view, ctx);
        assertContent(m, view, ctx);
        assert.equal(m.overflowX, false, `${ctx}: không tràn ngang`);
        assert.deepEqual(m.clipped, [], `${ctx}: không phần tử nào bị cắt mép`);
        if (order.indexOf(view) === VIEWS.indexOf(view)) await panel.screenshot({ path: path.join(SHOTS, `${theme}-${width}-${view}.png`), fullPage: true });
      }
      await panel.close();
    });
  }
}

test('làm mới nền (STATE_CHANGED từ trang làm bài) không làm hiện lại tab đã ẩn; dữ liệu đang nhập không mất khi chuyển tab', async () => {
  await b.consent({ theme: 'light' });
  const panel = await b.openPanel(tabId, { width: 360, height: 900 });

  // Bản nháp ghi chú ở tab Hiện tại (chưa lưu)
  const ta = panel.locator('#view-now textarea').first();
  await ta.fill('BAN_NHAP_CHUA_LUU');

  // Sang tab Dữ liệu, ghi lại số sự kiện
  await panel.click('.tab[data-view="data"]');
  const count = async () => Number(await panel.locator('#view-data .stat b').first().textContent());
  const before = await count();

  // Tạo sự kiện thật ở trang làm bài → service worker phát STATE_CHANGED → side panel tự tải lại và render
  await exam.bringToFront();
  const radios = exam.locator('input[type="radio"]');
  await radios.nth(0).check();
  await radios.nth(4).check();
  let after = before;
  for (let i = 0; i < 40 && after <= before; i++) {
    await panel.waitForTimeout(150);
    after = await count();
  }
  assert.ok(after > before, `side panel đã làm mới nền (sự kiện ${before} → ${after})`);
  let m = await measure(panel);
  assertOnlyVisible(m, 'data', 'sau làm mới nền');
  assertContent(m, 'data', 'sau làm mới nền');

  // Kho kiến thức: dữ liệu có ngay sau khi chuyển tab (không phải danh sách rỗng chờ 15 giây)
  await panel.click('.tab[data-view="knowledge"]');
  await panel.waitForFunction(() => document.getElementById('view-knowledge').innerText.includes('E2E_KNOWLEDGE_TERM'), null, { timeout: 3000 });
  m = await measure(panel);
  assertOnlyVisible(m, 'knowledge', 'kho kiến thức');

  // Quay lại Hiện tại: bản nháp còn nguyên
  await panel.click('.tab[data-view="now"]');
  assert.equal(await panel.locator('#view-now textarea').first().inputValue(), 'BAN_NHAP_CHUA_LUU');
  m = await measure(panel);
  assertOnlyVisible(m, 'now', 'quay lại Hiện tại');
  await panel.close();
});
