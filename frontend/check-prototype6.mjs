// Kiểm tra prototype Phase 6 (WP-UX): UX-1…UX-5 trong docs/phase6/PHASE6_ACCEPTANCE_CRITERIA.md.
// Chạy: node frontend/check-prototype6.mjs [thư-mục-ảnh]   (thoát mã 1 nếu có kiểm thất bại)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { build, OUT, BASELINE_SHA256 } from './build-prototype6.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : null;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail ? ' — ' + detail : ''}`); };

// ---------- tĩnh
check('UX-1a V3.6 không đổi', sha(fs.readFileSync(path.join(ROOT, 'english-os-v3.6-animated-lac.html'))) === BASELINE_SHA256);
const html = build();
check('UX-1b bản dựng khớp file đã commit', fs.existsSync(OUT) && sha(fs.readFileSync(OUT)) === sha(Buffer.from(html)), sha(Buffer.from(html)));
const js = fs.readFileSync(path.join(ROOT, 'frontend/prototype6/proto.js'), 'utf8');
const banned = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'localStorage', 'http://', 'https://', 'EventSource', 'import('];
const hits = banned.filter((b) => js.includes(b));
check('UX-3a mã prototype không có API mạng / localStorage / URL', hits.length === 0, hits.join(', '));

// ---------- trình duyệt
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const external = [];
await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue(); external.push(u); return route.abort(); });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(OUT).href);
const shot = async (name, el) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => document.querySelector('#toast')?.classList.add('hidden')); await (el ? page.locator(el) : page).screenshot({ path: path.join(SHOTS, name + '.png') }); };
const lsKeys = () => page.evaluate(() => Object.keys(localStorage).sort());
const keys0 = await lsKeys();
const p6Text = () => page.evaluate(() => { const m = document.getElementById('p6-modal'); return document.getElementById('main').innerText + (m ? m.innerText : ''); });
const forbidden = ['%', 'bạn yếu', 'band điểm', 'xác suất:', 'độ chính xác:'];
const textOk = async (where) => { const t = await p6Text(); const f = forbidden.filter((w) => t.includes(w)); check(`UX-4 không có % / nhận xét năng lực — ${where}`, f.length === 0, f.join(', ')); };
const banner = async (where) => check(`UX-3b nhãn "Dữ liệu minh hoạ" — ${where}`, await page.locator('.p6-banner').filter({ hasText: 'DỮ LIỆU MINH HOẠ' }).count() === 1);
const map = (n) => page.locator('.p6-map button').nth(n - 1).click();

// Trang mở đầu: Kho tri thức (dashboard, chỉ đọc)
await banner('Kho tri thức');
check('UX-2.1 Knowledge Bank (dashboard)', await page.locator('#p6-list-dash .p6-card').count() >= 25);
check('Q1 dashboard không có nút ghi', await page.locator('#main .p6-fab').count() === 0);
await page.fill('.p6-search', 'dia chi');
check('Tìm bỏ dấu ("dia chi" → address n.)', (await page.locator('#p6-list-dash .p6-card').allInnerTexts()).some((t) => t.includes('address')));
await page.fill('.p6-search', '');
await textOk('Kho tri thức');
await shot('01-kho-tri-thuc');
await page.locator('#p6-list-dash .p6-card').first().click();
check('Chi tiết dạng chỉ đọc trên dashboard', await page.locator('#p6-modal').filter({ hasText: 'V3.8 chỉ đọc' }).count() === 1);
await textOk('Chi tiết (dashboard)');
await page.keyboard.press('Escape');
check('Esc đóng hộp chi tiết', await page.locator('#p6-modal').count() === 0);
check('V2 bàn phím: đóng hộp xong, focus trở về thẻ vừa mở', await page.evaluate(() => document.activeElement?.classList.contains('p6-card')));

// Bản đồ 7 màn hình
await map(2);
check('UX-2.2 Quick Capture mở, con trỏ ở ô Thuật ngữ', await page.evaluate(() => document.activeElement && document.activeElement.id === 'p6-cap-title'));
await banner('Side panel');
await page.keyboard.type('take over');
check('Đoán loại theo luật (take over → Phrasal verb)', (await page.locator('#p6-cap-types .on').innerText()).includes('Phrasal'));
await page.keyboard.press('Enter');
check('Trùng mục bị chặn', await page.locator('.p6-sheet').filter({ hasText: 'Mục này đã có trong kho' }).count() === 1);
await page.locator('.p6-sheet button[aria-label^="Đóng"]').click();
await map(2);
await page.keyboard.type('address');
await page.keyboard.press('Enter');
check('Cùng thuật ngữ khác nghĩa → hỏi "nghĩa mới hay cùng nghĩa"', await page.locator('.p6-sheet').filter({ hasText: 'nghĩa mới hay cùng nghĩa' }).count() === 1);
await page.locator('.p6-sheet button[aria-label^="Đóng"]').click();
await page.locator('.p6-fab').click();
await page.keyboard.type('agenda');
await shot('02-luu-nhanh', '.p6-frame');
await page.keyboard.press('Enter');
const meas = await page.locator('.p6-sheet').innerText();
const m = meas.match(/(\d+) thao tác/);
check('K2 Lưu nhanh ≤ 3 thao tác (mở → gõ → Enter)', m && +m[1] <= 3, m ? m[1] + ' thao tác' : 'không đọc được');
await shot('03-da-luu', '.p6-frame');
await page.locator('.p6-sheet button', { hasText: 'Xong' }).click();

await map(3);
check('UX-2.3 Knowledge Detail + các nghĩa khác', await page.locator('.p6-sheet').filter({ hasText: 'Các nghĩa khác' }).count() === 1);
await textOk('Chi tiết (side panel)');
await shot('04-chi-tiet', '.p6-frame');
await page.locator('.p6-sheet button', { hasText: 'Xoá' }).first().click();
check('Xoá có hộp xác nhận nêu phạm vi đồng bộ', await page.locator('.p6-sheet [role=alertdialog]').filter({ hasText: 'bia mộ' }).count() === 1);
await page.locator('.p6-sheet button', { hasText: 'Giữ lại' }).click();
await page.keyboard.press('Escape');

await map(4);
check('UX-2.4 Session Summary: chỉ chấm thông báo, không tự mở', (await page.locator('.p6-tabs .p6-dot').count()) === 1 && (await page.locator('.p6-fbody').filter({ hasText: 'Phiên vừa rồi đã sẵn sàng' }).count()) === 1 && (await page.locator('.p6-fbody .card').count()) === 0);
await page.locator('.p6-fbody button', { hasText: 'Xem' }).click();
check('Tóm tắt phiên mở khi người dùng bấm', await page.locator('.p6-fbody .card').filter({ hasText: 'Phiên vừa rồi' }).count() === 1);
await shot('05-tom-tat-phien', '.p6-frame');

await map(5);
check('UX-2.5 Smart Review', await page.locator('.p6-fbody').filter({ hasText: 'Ôn 5 phút với LAC' }).count() === 1);
await page.locator('.p6-fbody button', { hasText: 'Bắt đầu' }).click();
await page.keyboard.press(' ');
await shot('06-on-5-phut', '.p6-frame');
await page.keyboard.press('3');
check('Ôn: lật bằng phím cách, chấm bằng phím 3, lịch ôn tới hiện ra', await page.locator('.p6-fbody').filter({ hasText: 'lần ôn tới' }).count() === 1);
await page.locator('.p6-fbody button', { hasText: 'Dừng' }).click();

await map(6);
check('UX-2.6 Knowledge Progress', await page.locator('.p6-stack').count() === 1 && await page.locator('.p6-bars svg').count() === 2);
check('Đủ dữ liệu → có nhận xét mô tả', await page.locator('#main').filter({ hasText: 'Tuần này bạn thêm' }).count() === 1);
await textOk('Tiến độ kho');
{
  // Hồi quy: lớp .bar của V3.6 (height:8px) từng đè chiều cao cột SVG → cột dẹt.
  const hs = await page.locator('.p6-bars rect.p6bar').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  check('Biểu đồ cột: chiều cao cột theo dữ liệu (không bị CSS baseline đè)', hs.length > 0 && new Set(hs.map(Math.round)).size > 2, hs.map(Math.round).join(','));
}
await shot('07-tien-do');
await page.locator('.p6-seg button', { hasText: 'Người dùng mới' }).click();
check('Ít dữ liệu → "LAC cần thêm dữ liệu"', await page.locator('#main').filter({ hasText: 'LAC cần thêm dữ liệu' }).count() === 1);
await page.locator('.p6-seg button', { hasText: 'Đủ dữ liệu' }).click();

await map(7);
check('UX-2.7 Gợi ý chờ duyệt + concept AI có băng rôn', await page.locator('.p6-concept .p6-ribbon').filter({ hasText: 'chưa hoạt động' }).count() === 1 && await page.locator('.p6-concept button[disabled]').count() === 1);
await page.locator('.p6-fbody button', { hasText: 'Dùng đoạn mẫu' }).click();
await page.locator('.p6-fbody button', { hasText: 'Gợi ý theo luật' }).click();
const nd = await page.locator('.p6-draft').count();
check('E0 tạo gợi ý từ đoạn mẫu tự viết', nd >= 5, nd + ' gợi ý');
check('Gợi ý trùng kho được đánh dấu', await page.locator('.p6-draft').filter({ hasText: 'Đã có trong kho' }).count() >= 1);
await textOk('Gợi ý');
await shot('08-goi-y', '.p6-frame');
await page.locator('.p6-draft button', { hasText: 'Từ chối' }).first().click();
check('Từ chối → giảm 1 gợi ý', await page.locator('.p6-draft').count() === nd - 1);
await page.locator('.p6-fbody button', { hasText: 'Gợi ý theo luật' }).click();
check('Mục bị từ chối không được gợi ý lại', await page.locator('.p6-draft').count() === nd - 1);

await page.locator('.p6-tabs button', { hasText: 'Cài đặt' }).click();
await page.locator('.p6-switch', { hasText: 'Ẩn mọi tính năng AI' }).locator('input').check();
check('K13 Ẩn AI: mất tab Gợi ý và nút bản đồ số 7', await page.locator('.p6-tabs button', { hasText: 'Gợi ý' }).count() === 0 && await page.locator('.p6-map button', { hasText: 'Gợi ý' }).count() === 0);
await page.locator('.p6-switch', { hasText: 'Ẩn mọi tính năng AI' }).locator('input').uncheck();

// V2 — điều hướng tab bằng bàn phím (roving tabindex, mũi tên / Home / End)
await page.locator('.p6-tabs [role=tab]', { hasText: 'Bây giờ' }).click();
await page.keyboard.press('ArrowRight');
const tabNow = () => page.evaluate(() => [document.querySelector('.p6-tabs [aria-selected=true]')?.dataset.tab, document.activeElement?.dataset?.tab]);
const t1 = await tabNow();
await page.keyboard.press('End');
const t2 = await tabNow();
await page.keyboard.press('Home');
const t3 = await tabNow();
await page.keyboard.press('ArrowLeft');
const t4 = await tabNow();
check('V2 bàn phím: tab đổi bằng → / End / Home / ← (vòng), focus theo tab', t1.join() === 'bank,bank' && t2.join() === 'settings,settings' && t3.join() === 'now,now' && t4.join() === 'settings,settings', [t1, t2, t3, t4].map((t) => t.join('/')).join(' '));
await page.locator('.p6-tabs [role=tab]', { hasText: 'Kho' }).click();
await page.locator('.p6-fbody .p6-chip', { hasText: 'Ngữ pháp' }).focus();
await page.keyboard.press('Enter');
check('V2 bàn phím: lọc bằng Enter trên chip, focus vẫn ở chip đó sau khi vẽ lại', await page.evaluate(() => document.activeElement?.classList.contains('p6-chip') && document.activeElement.classList.contains('on') && document.activeElement.textContent.includes('Ngữ pháp')));
await page.locator('.p6-fbody .p6-chip', { hasText: 'Tất cả' }).click();
await page.locator('.p6-tabs [role=tab]', { hasText: 'Cài đặt' }).click();
check('V2 bàn phím: chỉ tab đang chọn có tabindex=0', await page.locator('.p6-tabs [role=tab][tabindex="0"]').count() === 1);

// Bề rộng side panel
for (const w of [280, 400, 600]) {
  await page.locator('.p6-seg button', { hasText: `${w}px` }).click();
  for (const tab of ['Bây giờ', 'Kho', 'Tiến độ', 'Gợi ý', 'Cài đặt']) {
    await page.locator('.p6-tabs button', { hasText: tab }).click();
    const ov = await page.evaluate(() => { const b = document.querySelector('.p6-fbody'); return b.scrollWidth - b.clientWidth; });
    if (ov > 1) check(`UX-5 không tràn ngang ${w}px / ${tab}`, false, ov + 'px');
  }
  await page.locator('.p6-tabs button', { hasText: 'Kho' }).click();
  await shot(`09-side-panel-${w}`, '.p6-frame');
}
// V2 — ở 280 px mọi tab đều nhìn thấy, chip loại trong Lưu nhanh không bị cuộn khuất
await page.locator('.p6-seg button', { hasText: '280px' }).click();
const hiddenTabs = await page.evaluate(() => { const f = document.querySelector('.p6-frame').getBoundingClientRect(); return [...document.querySelectorAll('.p6-tabs [role=tab]')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > f.right + 0.5 || r.left < f.left - 0.5; }).map((b) => b.textContent); });
check('V2 bố cục 280 px: thấy đủ 6 tab, không tab nào bị khuất', hiddenTabs.length === 0, hiddenTabs.join(', '));
await page.locator('.p6-fab').click();
await page.keyboard.type('memo');
const chipOv = await page.evaluate(() => { const c = document.getElementById('p6-cap-types'); return [c.scrollWidth - c.clientWidth, c.querySelectorAll('button').length]; });
check('V2 bố cục 280 px: 9 chip loại trong Lưu nhanh xuống dòng, không cuộn khuất', chipOv[0] <= 1 && chipOv[1] === 9, `tràn ${chipOv[0]}px, ${chipOv[1]} chip`);
await shot('11-luu-nhanh-280', '.p6-frame');
await page.keyboard.press('Escape');
await page.locator('.p6-seg button', { hasText: '400px' }).click();
check('UX-5 side panel 280/400/600 px không tràn ngang (5 tab × 3 bề rộng)', !results.some((r) => r.id.startsWith('UX-5 không tràn') && !r.ok));

// Các trang V3.6 giữ nguyên vẫn có nhãn
for (const p of ['home', 'daily', 'coach', 'play']) { await page.locator(`#nav [data-page=${p}]`).click(); await banner(`trang V3.6 "${p}"`); }
const keysAfter = await lsKeys();

// Chủ đề tối
await page.locator('#nav [data-page=skills]').click();
// Dùng nút đổi giao diện của chính V3.6 (ghi khoá eos_theme_playful_v34 của baseline).
await page.locator('#themeSwitch').click();
await page.waitForTimeout(500); // chờ hiệu ứng chuyển màu 0,16s của V3.6
check('Chủ đề tối bật qua nút V3.6', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
check('Chủ đề tối: thanh trạng thái dùng bảng màu tối', await page.locator('.p6-stack span').first().evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(27, 100, 190)');
await page.evaluate(() => document.querySelector('#toast')?.classList.add('hidden'));
await shot('10-tien-do-toi');
await page.locator('#themeSwitch').click();

// Khung desktop nhỏ (màn hình hẹp)
await page.setViewportSize({ width: 900, height: 900 });
await page.locator('#nav [data-page=study]').click();
const ov900 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('Trang side panel ở cửa sổ 900px không tràn ngang', ov900 <= 1, ov900 + 'px');

// V2 — quét a11y tự động bằng axe-core (WCAG 2.x A/AA) trên 13 trạng thái × sáng/tối.
// axe-core không phải phụ thuộc của repo: đặt AXE_CORE=<đường dẫn axe.min.js> hoặc cài axe-core cạnh script.
let axePath = process.env.AXE_CORE || null;
if (!axePath) { try { axePath = require.resolve('axe-core/axe.min.js'); } catch { axePath = null; } }
const skipped = [];
if (!axePath || !fs.existsSync(axePath)) {
  skipped.push('V2 a11y axe-core: BỎ QUA — không tìm thấy axe-core (không tính là đạt)');
  console.log('SKIP  ' + skipped[0]);
} else {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const axeVer = JSON.parse(fs.readFileSync(path.join(path.dirname(axePath), 'package.json'), 'utf8')).version;
  const states = [
    ['Kho (dashboard)', () => page.evaluate(() => p6.jump('bank'))],
    ['Chi tiết (dashboard)', () => page.locator('#main .p6-card').first().click()],
    ['Ôn (dashboard)', async () => { await page.keyboard.press('Escape'); await page.locator('#nav [data-page=review]').click(); }],
    ['Tiến độ', () => page.evaluate(() => p6.jump('progress'))],
    ['Tiến độ dạng bảng', () => page.evaluate(() => p6.toggleTable())],
    ['Bây giờ + tóm tắt', () => page.evaluate(() => { p6.jump('summary'); p6.openSummary(); })],
    ['Kho (panel)', () => page.evaluate(() => p6.tab('bank'))],
    ['Ôn đang chạy', () => page.evaluate(() => { p6.tab('review'); p6.startReview(); })],
    ['Tiến độ (panel)', () => page.evaluate(() => { p6.endReview(); p6.tab('progress'); })],
    ['Gợi ý', () => page.evaluate(() => { p6.tab('suggest'); p6.sample(); p6.runRules(); })],
    ['Cài đặt', () => page.evaluate(() => p6.tab('settings'))],
    ['Lưu nhanh', () => page.evaluate(() => p6.jump('capture'))],
    ['Chi tiết (panel)', () => page.evaluate(() => p6.jump('detail'))],
  ];
  const viol = [];
  let scanned = 0;
  for (const theme of ['sáng', 'tối']) {
    if (theme === 'tối') { await page.evaluate(() => p6.close()); await page.locator('#themeSwitch').click(); }
    for (const [name, go] of states) {
      await go(); await page.waitForTimeout(300);
      // V3.6 có hàm toàn cục performance() đè window.performance; axe cần performance.now — chỉ vá trong phiên kiểm.
      await page.evaluate(() => { if (typeof performance.now !== 'function') performance.now = () => Date.now(); });
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: axePath });
      const v = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.id}(${x.nodes.length})`));
      scanned++;
      v.forEach((x) => viol.push(`${theme}/${name}: ${x}`));
    }
  }
  await page.evaluate(() => p6.close()); await page.locator('#themeSwitch').click();
  check(`V2 a11y axe-core ${axeVer}: 0 vi phạm trên ${scanned} trạng thái (13 × sáng/tối)`, viol.length === 0, viol.slice(0, 6).join(' | '));
}

check('UX-3c không có request ra ngoài file://', external.length === 0, external.slice(0, 3).join(', '));
check('Console/page không lỗi', errors.length === 0, errors.slice(0, 3).join(' | '));
const newKeys = keysAfter.filter((k) => !keys0.includes(k));
check('Prototype không tạo khoá localStorage riêng (chỉ khoá V3.6 có sẵn khi mở trang V3.6)', newKeys.every((k) => k.startsWith('eos_')), newKeys.join(', ') || 'không có khoá mới');
await browser.close();

// V2 — extension dò phím tắt (prototypes/shortcut-probe): nạp được, Chrome gán đủ 3 ứng viên trên hồ sơ sạch.
{
  const os = await import('node:os');
  const ext = path.join(ROOT, 'prototypes/shortcut-probe');
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-probe-'));
  const pctx = await chromium.launchPersistentContext(prof, { channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  try {
    let [sw] = pctx.serviceWorkers(); if (!sw) sw = await pctx.waitForEvent('serviceworker', { timeout: 15000 });
    const pp = await pctx.newPage(); const perr = []; pp.on('pageerror', (e) => perr.push(e.message));
    await pp.goto(`chrome-extension://${sw.url().split('/')[2]}/popup.html`); await pp.waitForTimeout(400);
    const rows = await pp.locator('#rows tr').allInnerTexts();
    const perms = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
    check('V2 extension dò phím tắt: nạp được, 3 ứng viên được gán (Chromium Linux, hồ sơ sạch)', rows.length === 3 && rows.every((r) => !r.includes('chưa gán')) && perr.length === 0, rows.map((r) => r.replace('\t', ' → ')).join(' | '));
    check('V2 extension dò: không xin quyền, không host permission', !perms.permissions && !perms.host_permissions && !perms.optional_host_permissions && !perms.content_scripts);
  } finally { await pctx.close(); fs.rmSync(prof, { recursive: true, force: true }); }
}

const fail = results.filter((r) => !r.ok);
console.log(`\n${results.length - fail.length}/${results.length} kiểm đạt${skipped.length ? ` · ${skipped.length} bỏ qua (không tính)` : ''}`);
if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'check-results.json'), JSON.stringify({ at: new Date().toISOString(), prototypeSha256: sha(Buffer.from(html)), results, skipped }, null, 1));
process.exit(fail.length ? 1 : 0);
