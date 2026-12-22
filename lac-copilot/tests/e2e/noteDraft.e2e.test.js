'use strict';
/*
 * E2E Phase 6C Final Stabilization — CX-G1-01 / WP6-F04: ô "Ghi chú cá nhân" trong side panel (tab "Hiện tại") qua các lần
 * load() nền (STATE_CHANGED, tabs.onUpdated, chu kỳ 15 giây).
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP; trang làm bài STUDY4 là MOCK.
 *
 * Nguyên nhân gốc (CX-G1-01, ca 37 sidepanelTabs của Codex): lưu xong thì noteEditor xoá bản nháp NGAY, nhưng S.tabView chỉ
 * được làm mới ở lần load() sau; nếu người dùng quay lại "Hiện tại" trong khoảng đó, ô được dựng từ trạng thái cũ → rỗng, và
 * noteId (biến cục bộ của lần vẽ trước) mất → gõ tiếp sinh ghi chú TRÙNG. Phụ thuộc tốc độ máy nên trước đây chỉ thỉnh thoảng lộ.
 * FS-B1 tái hiện TẤT ĐỊNH bằng bộ giữ tin nhắn (installHold). FS-B2/B3: hồi quy cho ca gõ liên tục và cập nhật từ nơi khác.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, URL } = require('../helpers/e2e.js');

let b;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
});
test.after(async () => {
  if (b) await b.close();
});

const NOTE_SEL = '#view-now textarea[aria-label="Ghi chú cá nhân"]';
const settle = (panel) => panel.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60))));

async function startExamPanel() {
  const before = new Set((await b.all('sessions')).map((s) => s.sessionId));
  const page = await b.openStudy4(URL.practice);
  let sid = null;
  for (let i = 0; i < 40 && !sid; i++) {
    const s = (await b.all('sessions')).find((x) => x.kind === 'EXAM' && !before.has(x.sessionId));
    if (s) sid = s.sessionId;
    else await page.waitForTimeout(100);
  }
  assert.ok(sid, 'phiên làm bài được tạo');
  const panel = await b.openPanel(page._lacTabId, { width: 400, height: 1100 });
  await panel.waitForSelector(NOTE_SEL);
  return { page, panel, sid };
}

/**
 * Bộ giữ tin nhắn trong side panel (chỉ trong test): LAC_SAVE_NOTE bị giữ 700 ms; LAC_GET_TAB_VIEW gửi trong lúc đó đọc trạng thái
 * CŨ và ảnh chụp cũ này tiếp tục được trả cho mọi LAC_GET_TAB_VIEW trong `staleMs` sau khi lưu xong — mô phỏng service worker trả
 * chậm (đúng điều kiện máy QA chậm hơn gặp ở CX-G1-01). Không đổi dữ liệu thật: lưu vẫn được ghi đầy đủ vào IndexedDB.
 */
function installHold(panel, staleMs = 900) {
  return panel.evaluate((staleMs) => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    const T = (globalThis.__cx = { saves: 0, staleViews: 0, inflight: 0, saving: null, stale: null, staleUntil: 0 });
    chrome.runtime.sendMessage = (m, ...r) => {
      if (m && m.type === 'LAC_SAVE_NOTE') {
        T.saves++;
        T.inflight++;
        const p = new Promise((res) => setTimeout(res, 700)).then(() => orig(m, ...r));
        const gate = p.then(() => { T.staleUntil = Date.now() + staleMs; });
        T.saving = gate;
        p.finally(() => T.inflight--);
        gate.finally(() => { if (T.saving === gate) T.saving = null; });
        return p;
      }
      if (m && m.type === 'LAC_GET_TAB_VIEW') {
        if (T.saving) {
          T.staleViews++;
          const gate = T.saving;
          return orig(m, ...r).then((v) => { T.stale = v; return gate.then(() => v); });
        }
        if (T.stale && Date.now() < T.staleUntil) { T.staleViews++; return Promise.resolve(T.stale); }
      }
      return orig(m, ...r);
    };
  }, staleMs);
}
const stateChanged = () => b.swEval((t) => chrome.runtime.sendMessage({ type: t, tabId: null }).catch(() => {}), 'LAC_STATE_CHANGED');

test('FS-B1 (CX-G1-01): gõ → sang tab khác → lưu xong nhưng trạng thái còn cũ → về "Hiện tại": bản nháp còn nguyên; gõ tiếp cập nhật CÙNG ghi chú', async () => {
  const { page, panel, sid } = await startExamPanel();
  await installHold(panel);
  await panel.click(NOTE_SEL);
  await panel.keyboard.type('BAN_NHAP_CHUA_LUU');
  await panel.click('.tab[data-view="data"]'); // rời ô trước khi debounce lưu (900 ms) chạy — như ca 37 của Codex
  await panel.waitForFunction(() => globalThis.__cx.inflight === 1, null, { timeout: 5000 });
  await stateChanged(); // trang làm bài gửi sự kiện trong lúc đang lưu → load() đọc trạng thái cũ
  await panel.waitForFunction(() => globalThis.__cx.staleViews >= 1, null, { timeout: 5000 });
  await panel.waitForFunction(() => globalThis.__cx.inflight === 0 && !globalThis.__cx.saving, null, { timeout: 5000 });
  const stored = (await b.all('notes')).filter((n) => n.sessionId === sid);
  assert.deepEqual(stored.map((n) => n.text), ['BAN_NHAP_CHUA_LUU'], 'lưu trữ đã có ghi chú (dữ liệu không mất)');
  await panel.click('.tab[data-view="now"]');
  assert.equal(await panel.locator(NOTE_SEL).inputValue(), 'BAN_NHAP_CHUA_LUU', 'về "Hiện tại" trong lúc trạng thái còn cũ: ô KHÔNG rỗng');
  // Gõ tiếp ngay → phải cập nhật đúng ghi chú vừa lưu (noteId giữ nguyên), không sinh ghi chú thứ hai.
  await panel.click(NOTE_SEL);
  await panel.keyboard.press('End');
  await panel.keyboard.type(' + thêm');
  await panel.waitForFunction(() => globalThis.__cx.saves >= 2 && globalThis.__cx.inflight === 0 && !globalThis.__cx.saving, null, { timeout: 6000 });
  await panel.waitForTimeout(1000); // hết cửa sổ trạng thái cũ
  await panel.evaluate(() => document.activeElement && document.activeElement.blur());
  await stateChanged();
  await panel.waitForTimeout(500);
  assert.equal(await panel.locator(NOTE_SEL).inputValue(), 'BAN_NHAP_CHUA_LUU + thêm');
  const notes = (await b.all('notes')).filter((n) => n.sessionId === sid);
  assert.deepEqual(notes.map((n) => n.text), ['BAN_NHAP_CHUA_LUU + thêm'], 'đúng một ghi chú (không trùng)');
  await panel.close();
  await page.close();
});

test('FS-B2: gõ liên tục trong khi trang gửi STATE_CHANGED dồn dập (10 lần) → mọi ký tự vào đúng ô, một ghi chú', async () => {
  const { page, panel, sid } = await startExamPanel();
  await panel.click(NOTE_SEL);
  const words = ['một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười'];
  for (const w of words) {
    await panel.keyboard.type(w + ' ', { delay: 15 });
    await stateChanged();
    await panel.waitForTimeout(320); // > debounce reload 250 ms → mỗi vòng có một load()/render()
  }
  await panel.waitForTimeout(1300); // debounce lưu 900 ms
  await stateChanged();
  await settle(panel);
  await panel.waitForTimeout(400);
  const expected = words.join(' ') + ' ';
  const st = await panel.evaluate((sel) => ({ value: document.querySelector(sel).value, focused: document.activeElement === document.querySelector(sel) }), NOTE_SEL);
  assert.deepEqual(st, { value: expected, focused: true });
  const notes = (await b.all('notes')).filter((n) => n.sessionId === sid);
  assert.deepEqual(notes.map((n) => n.text), [expected]);
  await panel.close();
  await page.close();
});

test('FS-B3: ghi chú đã lưu được thay đổi từ nơi khác (không đang soạn) → ô cập nhật theo trạng thái mới; đang soạn thì giữ bản nháp', async () => {
  const { page, panel, sid } = await startExamPanel();
  await panel.click(NOTE_SEL);
  await panel.keyboard.type('Gốc');
  await panel.waitForTimeout(1500); // debounce lưu 900 ms + ghi
  const n0 = (await b.all('notes')).filter((n) => n.sessionId === sid);
  assert.equal(n0.length, 1);
  // Rời ô (không còn soạn) rồi một nơi khác (vd. đồng bộ) sửa ghi chú → lần vẽ sau hiển thị nội dung mới.
  await panel.evaluate(() => document.activeElement && document.activeElement.blur());
  await panel.evaluate((n) => chrome.runtime.sendMessage({ type: 'LAC_SAVE_NOTE', tabId: null, note: { noteId: n.noteId, sessionId: n.sessionId, scope: 'session', text: 'Đổi từ nơi khác' } }), n0[0]);
  await stateChanged();
  await panel.waitForFunction((sel) => document.querySelector(sel).value === 'Đổi từ nơi khác', NOTE_SEL, { timeout: 5000 });
  // Đang soạn (có chữ chưa lưu) → bản nháp KHÔNG bị ghi đè bởi trạng thái máy chủ/cục bộ.
  await panel.click(NOTE_SEL);
  await panel.keyboard.press('End');
  await panel.keyboard.type(' + nháp');
  await stateChanged();
  await settle(panel);
  await panel.waitForTimeout(350);
  assert.equal(await panel.evaluate((sel) => document.querySelector(sel).value, NOTE_SEL), 'Đổi từ nơi khác + nháp');
  await panel.waitForTimeout(1400);
  const n1 = (await b.all('notes')).filter((n) => n.sessionId === sid);
  assert.deepEqual(n1.map((n) => n.text), ['Đổi từ nơi khác + nháp'], 'vẫn một ghi chú (cùng noteId)');
  await panel.close();
  await page.close();
});
