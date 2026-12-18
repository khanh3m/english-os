// Kiểm tra prototype Phase 6 — WP-UX V2. Gồm:
//   • đủ 47 kiểm của V1 (giữ nguyên ID; kiểm nào phải đổi cách đo vì UI V2 đổi được ghi trong ADJUSTED),
//   • kiểm của V2 bước đầu (a11y, bàn phím, 280 px, extension dò phím tắt),
//   • hồi quy QA-UX-01…05 và kiểm UI/UX, Smart Review, mascot, sáng/tối, giảm chuyển động, độ đọc.
// Chạy: [AXE_CORE=<axe.min.js>] node frontend/check-prototype6.mjs [thư-mục-ảnh]   (thoát mã 1 nếu có kiểm thất bại)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { build, OUT, BASELINE_SHA256, V1_FILE, V1_SHA256 } from './build-prototype6.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : null;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail: String(detail) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail ? ' — ' + detail : ''}`); };
// Kiểm V1 giữ ID nhưng đổi cách đo vì giao diện V2 thay đổi (theo yêu cầu PO).
const ADJUSTED = {
  'Chi tiết dạng chỉ đọc trên dashboard': 'tìm câu "Trang web chỉ để xem" thay cho nhãn kỹ thuật "V3.8 chỉ đọc" đã bỏ; thêm điều kiện không có nút Xoá',
  'Đoán loại theo luật (take over → Phrasal verb)': 'đọc giá trị ô chọn Loại (select) thay cho hàng chip',
  'K2 Lưu nhanh ≤ 3 thao tác (mở → gõ → Enter)': 'đọc số đo qua p6.metrics() vì dòng số đo đã rời khỏi giao diện người dùng',
  'Xoá có hộp xác nhận nêu phạm vi đồng bộ': 'tìm "các thiết bị khác" thay cho thuật ngữ kỹ thuật "bia mộ" đã bỏ',
  'UX-2.5 Smart Review': 'thêm điều kiện có nút "Bắt đầu Flashcard" trong bảng 6 chế độ',
  'E0 tạo gợi ý từ đoạn mẫu tự viết': 'nút đổi tên "Gợi ý theo luật" → "Tìm gợi ý"',
  'Mục bị từ chối không được gợi ý lại': 'nút đổi tên "Gợi ý theo luật" → "Tìm gợi ý"',
  'Ít dữ liệu → "LAC cần thêm dữ liệu"': 'nút quay lại đổi tên "Đủ dữ liệu" → "Đã học 6 tuần"',
  'UX-5 side panel 280/400/600 px không tràn ngang (5 tab × 3 bề rộng)': 'quét 6 tab (thêm tab Ôn) + Lưu nhanh × 3 bề rộng × sáng/tối',
};

// ---------------------------------------------------------------- tĩnh
const V36 = fs.readFileSync(path.join(ROOT, 'english-os-v3.6-animated-lac.html'), 'utf8');
check('UX-1a V3.6 không đổi', sha(Buffer.from(V36)) === BASELINE_SHA256);
const html = build();
check('UX-1b bản dựng khớp file đã commit', fs.existsSync(OUT) && sha(fs.readFileSync(OUT)) === sha(Buffer.from(html)), sha(Buffer.from(html)));
check('V2 bản V1 đã duyệt (18237b2) giữ nguyên để so sánh', fs.existsSync(V1_FILE) && sha(fs.readFileSync(V1_FILE)) === V1_SHA256);
const js = fs.readFileSync(path.join(ROOT, 'frontend/prototype6/proto.js'), 'utf8');
const AUDIO = ['speechSynthesis', 'new Audio', 'AudioContext', 'getUserMedia'];
const banned = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'localStorage', 'http://', 'https://', 'EventSource', 'import(', ...AUDIO];
const hits = banned.filter((b) => js.includes(b));
check('UX-3a mã prototype không có API mạng / localStorage / URL', hits.length === 0, hits.join(', '));
const tail = html.slice(html.indexOf('Prototype Phase 6 — Personal Knowledge Bank'));
check('V2 Smart Review: không gọi API âm thanh / micro trong bản dựng', html.includes('Prototype Phase 6 — Personal Knowledge Bank') && !AUDIO.some((b) => tail.includes(b)));
const BREAK = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
check('V2 câu nhắc nghỉ dùng nguyên văn câu đã chốt trong V3.6', V36.includes(BREAK) && js.includes(`'${BREAK}'`));

// ---------------------------------------------------------------- trình duyệt
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const external = [];
await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue(); external.push(u); return route.abort(); });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(OUT).href);
const shot = async (name, el) => {
  if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.querySelector('#toast')?.classList.add('hidden'));
  await (el ? page.locator(el) : page).screenshot({ path: path.join(SHOTS, name + '.png') });
};
const lsKeys = () => page.evaluate(() => Object.keys(localStorage).sort());
const keys0 = await lsKeys();
const M = () => page.evaluate(() => p6.metrics());
const p6Text = () => page.evaluate(() => { const m = document.getElementById('p6-modal'); return document.getElementById('main').innerText + (m ? m.innerText : ''); });
const forbidden = ['%', 'bạn yếu', 'band điểm', 'xác suất:', 'độ chính xác:'];
const techLabels = ['V3.8', '(Q1)', 'PV-LIST', 'COL-LIST', 'ERR-', 'bia mộ', 'v0.4', 'Thao tác:', 'demo-1', 'ruleId', 'senseKey', 'tombstone'];
const textOk = async (where, v1 = true) => {
  const t = await p6Text();
  const f = forbidden.filter((w) => t.includes(w)); if (v1) check(`UX-4 không có % / nhận xét năng lực — ${where}`, f.length === 0, f.join(', '));
  const g = techLabels.filter((w) => t.includes(w)); check(`V2 không có nhãn kỹ thuật / số đo QA — ${where}`, g.length === 0 && (v1 || f.length === 0), [...f, ...g].join(', '));
};
const banner = async (where) => check(`UX-3b nhãn "Dữ liệu minh hoạ" — ${where}`, await page.locator('.p6-banner').filter({ hasText: 'DỮ LIỆU MINH HOẠ' }).count() === 1);
const map = (n) => page.locator('.p6-map button').nth(n - 1).click();
const mood = () => page.locator('.p6-frame .p6-fhead .lac-art').getAttribute('data-mood');
const lacMsg = () => page.evaluate(() => document.querySelector('.p6-frame .lac-message')?.textContent || '');
const cards = (c) => page.locator(`#p6-list-${c} .p6-card`);
const closeSheet = () => page.locator('.p6-sheet button', { hasText: 'Xong' }).click();

// ===== 1. Kho tri thức (dashboard, chỉ đọc)
await banner('Kho tri thức');
check('UX-2.1 Knowledge Bank (dashboard)', await cards('dash').count() >= 25);
check('Q1 dashboard không có nút ghi', await page.locator('#main .p6-fab').count() === 0);
await page.fill('.p6-search', 'dia chi');
check('Tìm bỏ dấu ("dia chi" → address n.)', (await cards('dash').allInnerTexts()).some((t) => t.includes('address')));
await page.fill('.p6-search', 'zzqx');
check('V2 tìm không thấy → thông báo rõ ràng', await page.locator('#p6-list-dash').filter({ hasText: 'Không thấy “zzqx” trong kho' }).count() === 1);
await page.fill('.p6-search', '');
await textOk('Kho tri thức');
check('V2 Kho: chọn loại bằng ô chọn có số đếm (9 nhóm + Tất cả), không phải hàng chip', await page.locator('#main .p6-filters select').first().locator('option').count() === 10 && await page.locator('#main .p6-filters .p6-chip').count() === 3);
{
  // QA-UX-01 — "Đến hạn hôm nay" lọc thật sự
  const total = await cards('dash').count();
  const chip = page.locator('#main .p6-chip', { hasText: 'Đến hạn hôm nay' });
  const nDue = +(await chip.locator('.n').innerText());
  const truth = (await M()).items.filter((x) => x.due).length;
  await chip.click();
  const after = await cards('dash').count();
  const pills = await cards('dash').evaluateAll((els) => els.every((e) => e.querySelector('.p6-pill.due')));
  await page.selectOption('#main .p6-listhead select', 'az');
  const afterSort = await cards('dash').count();
  check('QA-UX-01 bộ lọc "Đến hạn hôm nay" chỉ giữ mục đến hạn (không chỉ đổi thứ tự)', truth > 0 && nDue === truth && after === truth && after < total && pills && afterSort === after, `${total} mục → ${after} (đúng ${truth}); sắp xếp A–Z vẫn ${afterSort}`);
  const pressed = await chip.getAttribute('aria-pressed');
  await chip.click();
  check('QA-UX-01 chip có aria-pressed; bỏ chọn trả lại đủ danh sách', pressed === 'true' && await cards('dash').count() === total);
  await page.selectOption('#main .p6-listhead select', 'new');
  // QA-UX-02 — mục thiếu nội dung ôn ở trạng thái "Chờ bổ sung"
  await page.locator('#main .p6-chip', { hasText: 'Chờ bổ sung' }).click();
  const todo = await cards('dash').allInnerTexts();
  check('QA-UX-02 mục thiếu nghĩa hiện "Chờ bổ sung" và lọc được', todo.length === 2 && todo.every((t) => t.includes('Chờ bổ sung')) && todo.some((t) => t.includes('quarterly')) && todo.some((t) => t.includes('reach an agreement')), todo.map((t) => t.split('\n')[1]).join(', '));
  await page.locator('#main .p6-chip', { hasText: 'Chờ bổ sung' }).click();
}
await shot('01-kho-tri-thuc');
await cards('dash').first().click();
check('Chi tiết dạng chỉ đọc trên dashboard', await page.locator('#p6-modal').filter({ hasText: 'Trang web chỉ để xem' }).count() === 1 && await page.locator('#p6-modal button', { hasText: 'Xoá' }).count() === 0);
await textOk('Chi tiết (dashboard)');
await page.keyboard.press('Escape');
check('Esc đóng hộp chi tiết', await page.locator('#p6-modal').count() === 0);
check('V2 bàn phím: đóng hộp xong, focus trở về thẻ vừa mở', await page.evaluate(() => document.activeElement?.classList.contains('p6-card')));
{
  // Focus nhìn thấy được khi dùng bàn phím
  await page.locator('#main .p6-search').focus();
  await page.keyboard.press('Tab');
  const fo = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.tagName, s.outlineStyle, s.outlineWidth]; });
  await page.keyboard.press('Tab');
  const fo2 = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.className, s.outlineStyle, s.outlineWidth]; });
  check('V2 focus nhìn thấy được khi đi bằng Tab (ô chọn, chip)', fo[1] !== 'none' && fo2[1] !== 'none' && parseFloat(fo2[2]) >= 2, `${fo.join('/')} · ${fo2.join('/')}`);
}

// ===== 2. Lưu nhanh
await map(2);
check('UX-2.2 Quick Capture mở, con trỏ ở ô Thuật ngữ', await page.evaluate(() => document.activeElement && document.activeElement.id === 'p6-cap-title'));
await banner('Side panel');
check('V2 Lưu nhanh: chỉ 3 trường thiết yếu hiện sẵn, trường nâng cao thu gọn', await page.evaluate(() => {
  const f = document.querySelector('.p6-sheet form'), d = f.querySelector('details.p6-more');
  const vis = [...f.querySelectorAll('input,select,textarea')].filter((e) => e.getClientRects().length && !e.closest('details'));
  return !d.open && vis.map((e) => e.id).join() === 'p6-cap-title,p6-cap-type,p6-cap-meaning';
}));
check('V2 Lưu nhanh: chọn loại bằng ô chọn 10 loại (không dùng hàng chip cuộn ngang)', await page.locator('#p6-cap-type option').count() === 10 && await page.locator('.p6-sheet .p6-chip').count() === 0);
await page.keyboard.type('take over');
check('Đoán loại theo luật (take over → Phrasal verb)', await page.locator('#p6-cap-type').inputValue() === 'phrasalVerb');
await page.keyboard.press('Enter');
check('Trùng mục bị chặn', await page.locator('.p6-sheet').filter({ hasText: 'Mục này đã có trong kho' }).count() === 1);
check('V2 mascot: trùng mục → LAC nghĩ (think)', await mood() === 'think');
await page.locator('.p6-sheet button[aria-label^="Đóng"]').click();
await map(2);
await page.keyboard.type('address');
await page.keyboard.press('Enter');
check('Cùng thuật ngữ khác nghĩa → hỏi "nghĩa mới hay cùng nghĩa"', await page.locator('.p6-sheet').filter({ hasText: 'nghĩa mới hay cùng nghĩa' }).count() === 1);
check('V2 khi hỏi nghĩa, phần "Thêm chi tiết" tự mở để ghi từ loại', await page.locator('.p6-sheet details.p6-more[open]').count() === 1);
await page.locator('.p6-sheet button[aria-label^="Đóng"]').click();
await page.locator('.p6-fab').click();
await page.keyboard.type('agenda');
const m0 = (await M()).measures.length;
await page.keyboard.press('Enter');
const meas = (await M()).measures;
check('K2 Lưu nhanh ≤ 3 thao tác (mở → gõ → Enter)', meas.length === m0 + 1 && meas[meas.length - 1].actions <= 3, meas.length ? meas[meas.length - 1].actions + ' thao tác' : 'không đọc được');
check('V2 lời thoại sau khi lưu: "LAC cất vào kho rồi nè! 🌱"', (await page.locator('.p6-sheet .p6-say').innerText()).trim() === 'LAC cất vào kho rồi nè! 🌱');
check('V2 mascot: lưu xong → LAC vui (happy)', await mood() === 'happy');
check('QA-UX-02 lưu nhanh không nghĩa → "Chờ bổ sung" (có nút Bổ sung ngay)', (await M()).items.find((x) => x.title === 'agenda')?.status === 'incomplete' && await page.locator('.p6-sheet .p6-box.todo button', { hasText: 'Bổ sung ngay' }).count() === 1);
await shot('03-da-luu-cho-bo-sung', '.p6-frame');
await closeSheet();
await page.locator('.p6-fab').click();
await page.keyboard.type('itinerary');
await page.locator('#p6-cap-meaning').fill('lịch trình chuyến đi');
await page.locator('#p6-cap-title').focus();
await shot('02-luu-nhanh', '.p6-frame');
await page.keyboard.press('Enter');
check('V2 lưu có nghĩa → mục "Mới", vào lịch ôn ngay', (await M()).items.find((x) => x.title === 'itinerary')?.status === 'new');
await shot('03-da-luu', '.p6-frame');
await closeSheet();
{
  // QA-UX-02 — "Lỗi thường gặp" thiếu cách viết đúng (V1 từng ghi right:'' rồi đưa vào ôn)
  await page.locator('.p6-fab').click();
  await page.keyboard.type('informations');
  await page.selectOption('#p6-cap-type', 'errorPattern');
  await page.locator('.p6-sheet button[type=submit]').click();
  const err = (await M()).items.find((x) => x.title === 'informations');
  check('QA-UX-02 "Lỗi thường gặp" thiếu cách viết đúng → Chờ bổ sung', err && err.type === 'errorPattern' && err.status === 'incomplete');
  await closeSheet();
  // Hàng ôn của mọi chế độ: không có mục Chờ bổ sung, mặt sau không bao giờ trống.
  const bad = [];
  for (const mode of ['flash', 'cloze', 'fix', 'match', 'mix']) {
    await page.evaluate((m) => p6.startMode(m), mode);
    const mm = await M();
    const titles = mode === 'match' ? await page.locator('.p6-match [aria-label="Từ"] button').allInnerTexts() : mm.queue.map((q) => mm.items.find((x) => x.id === q.id)?.title);
    for (const t of titles) { const it = mm.items.find((x) => x.title === t); if (!it || it.status === 'incomplete' || !it.back.trim()) bad.push(`${mode}:${t}`); }
  }
  await page.evaluate(() => p6.backToModes());
  check('QA-UX-02 hàng ôn của 5 chế độ không có mục Chờ bổ sung / mặt sau trống', bad.length === 0, bad.join(', '));
  // "Ôn ngay" không có ở mục Chờ bổ sung; gọi ôn → mở ô bổ sung; nhập nghĩa → thành mục ôn được.
  const ag = (await M()).items.find((x) => x.title === 'agenda');
  await page.evaluate((id) => p6.detail(id, 'panel'), ag.id);
  check('QA-UX-02 chi tiết mục Chờ bổ sung: không có "Ôn ngay" / "Đánh dấu đã thuộc"', await page.locator('.p6-sheet .p6-box.todo').count() === 1 && await page.locator('.p6-sheet button', { hasText: 'Ôn ngay' }).count() === 0 && await page.locator('.p6-sheet button', { hasText: 'Đánh dấu đã thuộc' }).count() === 0);
  await shot('04b-chi-tiet-cho-bo-sung', '.p6-frame');
  await page.evaluate((id) => p6.reviewOne(id), ag.id);
  check('QA-UX-02 gọi ôn mục Chờ bổ sung → mở ô bổ sung, không tạo thẻ ôn', await page.locator('.p6-sheet input[data-k=meaning]').count() === 1 && (await M()).queue.every((q) => q.id !== ag.id));
  await page.locator('.p6-sheet input[data-k=meaning]').fill('chương trình họp');
  await page.locator('.p6-sheet button', { hasText: 'Lưu thay đổi' }).click();
  const ag2 = (await M()).items.find((x) => x.id === ag.id);
  check('QA-UX-02 bổ sung nghĩa → rời "Chờ bổ sung", vào lịch ôn', ag2.status === 'new' && ag2.due && ag2.back === 'chương trình họp');
  await page.keyboard.press('Escape');
}

// ===== 3. Chi tiết
await map(3);
check('UX-2.3 Knowledge Detail + các nghĩa khác', await page.locator('.p6-sheet').filter({ hasText: 'Các nghĩa khác' }).count() === 1);
await textOk('Chi tiết (side panel)');
await shot('04-chi-tiet', '.p6-frame');
await page.locator('.p6-sheet button', { hasText: 'Xoá' }).first().click();
check('Xoá có hộp xác nhận nêu phạm vi đồng bộ', await page.locator('.p6-sheet [role=alertdialog]').filter({ hasText: 'các thiết bị khác' }).count() === 1);
await page.locator('.p6-sheet button', { hasText: 'Giữ lại' }).click();
await page.keyboard.press('Escape');

// ===== 4. Tóm tắt phiên
await map(4);
check('UX-2.4 Session Summary: chỉ chấm thông báo, không tự mở', (await page.locator('.p6-tabs .p6-dot').count()) === 1 && (await page.locator('.p6-fbody').filter({ hasText: 'Phiên vừa rồi đã sẵn sàng' }).count()) === 1 && (await page.locator('.p6-fbody .card').count()) === 0);
await page.locator('.p6-fbody button', { hasText: 'Xem' }).click();
check('Tóm tắt phiên mở khi người dùng bấm', await page.locator('.p6-fbody .card').filter({ hasText: 'Phiên vừa rồi' }).count() === 1);
await shot('05-tom-tat-phien', '.p6-frame');
{
  // QA-UX-04 — mỗi phiên có ID riêng; tóm tắt chỉ liệt kê mục của phiên đó
  const add = async (t) => { await page.locator('.p6-fab').click(); await page.keyboard.type(t); await page.locator('#p6-cap-meaning').fill('nghĩa minh hoạ'); await page.keyboard.press('Enter'); await closeSheet(); };
  await page.evaluate(() => { p6.closeSummary(); p6.startSession(); });
  await add('brochure');
  await page.evaluate(() => p6.endSession());
  await page.evaluate(() => p6.startSession());
  await add('voucher');
  await page.evaluate(() => p6.endSession());
  const mm = await M(), ids = mm.sessions.map((s) => s.id), labels = mm.sessions.map((s) => s.label);
  const it1 = mm.items.find((x) => x.title === 'brochure'), it2 = mm.items.find((x) => x.title === 'voucher');
  check('QA-UX-04 mỗi phiên minh hoạ có ID và nhãn riêng', ids.length === 3 && new Set(ids).size === 3 && new Set(labels).size === 3 && !!it1.sessionId && !!it2.sessionId && it1.sessionId !== it2.sessionId, ids.join(', '));
  await page.evaluate(() => { p6.tab('now'); p6.openSummary(); });
  const sum = await page.locator('.p6-fbody .card').innerText();
  check('QA-UX-04 tóm tắt phiên chỉ liệt kê mục của phiên vừa kết thúc', sum.includes('voucher') && !sum.includes('brochure') && sum.includes(labels[2]));
  await page.evaluate(() => p6.tab('bank'));
  await page.locator('.p6-fbody .p6-chip', { hasText: 'Lọc thêm' }).click();
  const opts = await page.locator('.p6-fbody .p6-adv select').nth(3).locator('option').allInnerTexts();
  await page.locator('.p6-fbody .p6-adv select').nth(3).selectOption({ label: labels[1] });
  const inS2 = await cards('panel').allInnerTexts();
  check('QA-UX-04 bộ lọc Phiên học tách được từng phiên', labels.every((l) => opts.includes(l)) && inS2.length === 1 && inS2[0].includes('brochure'), `${opts.length} lựa chọn; phiên 2 → ${inS2.length} mục`);
  await page.locator('.p6-fbody .p6-link', { hasText: 'Xoá lọc' }).click();
  await page.locator('.p6-fbody .p6-chip', { hasText: 'Lọc thêm' }).click();
}

// ===== 5. Ôn tập — Smart Review
await map(5);
check('UX-2.5 Smart Review', await page.locator('.p6-fbody').filter({ hasText: 'Ôn 5 phút với LAC' }).count() === 1 && await page.getByRole('button', { name: 'Bắt đầu Flashcard' }).count() === 1);
check('V2 Smart Review: 6 chế độ, 5 "Dùng thử được" + 1 "Concept — chưa hoạt động"', await page.locator('.p6-fbody .p6-mode').count() === 6 && await page.locator('.p6-fbody .p6-badge.live').count() === 5 && await page.locator('.p6-fbody .p6-mode.concept .p6-badge.concept').filter({ hasText: 'Concept — chưa hoạt động' }).count() === 1);
check('V2 Smart Review: "Nghe và đoán từ" chỉ là concept, nút vô hiệu', await page.locator('.p6-mode[data-mode=listen] button[disabled]').count() === 1);
await shot('06-on-tap-6-che-do', '.p6-frame');
if (SHOTS) { // ảnh đủ 6 chế độ: tạm bỏ giới hạn chiều cao khung chỉ khi chụp
  await page.evaluate(() => { const f = document.querySelector('.p6-frame'); f.style.height = 'auto'; f.querySelector('.p6-fbody').style.overflow = 'visible'; document.querySelector('.p6-banner').style.position = 'static'; });
  await shot('06a-on-tap-6-che-do-day-du', '.p6-frame');
  await page.evaluate(() => render());
}
await page.getByRole('button', { name: 'Bắt đầu Flashcard' }).click();
await page.keyboard.press(' ');
await shot('06b-flashcard', '.p6-frame');
await page.keyboard.press('3');
check('Ôn: lật bằng phím cách, chấm bằng phím 3, lịch ôn tới hiện ra', await page.locator('.p6-fbody').filter({ hasText: 'lần ôn tới' }).count() === 1);
check('V2 mascot: "Nhớ rồi" → LAC vui (happy)', await mood() === 'happy');
await page.keyboard.press(' ');
await page.keyboard.press('1');
check('V2 mascot: "Chưa nhớ" → LAC hơi bối rối (oops), không trách', await mood() === 'oops');
await page.locator('.p6-fbody button', { hasText: 'Dừng' }).click();
{
  // Điền từ: chỗ trống trong câu ví dụ của chính người dùng
  await page.evaluate(() => { p6.jump('review'); p6.startMode('cloze'); });
  const mm = await M(), it = mm.items.find((x) => x.id === mm.queue[0].id);
  const sentence = await page.locator('.p6-sentence').innerText();
  await page.locator('#p6-cloze-in').fill(it.title);
  await shot('06c-dien-tu', '.p6-frame');
  await page.keyboard.press('Enter');
  check('V2 Điền từ: câu có chỗ trống, Enter kiểm tra, đáp án đúng được chấp nhận', sentence.includes('＿＿＿') && await page.locator('.p6-cloze .p6-box.ok').count() === 1, it.title);
  await page.keyboard.press('Enter');
  await page.locator('#p6-cloze-in').fill('sai hoàn toàn');
  await page.keyboard.press('Enter');
  check('V2 Điền từ: đáp án sai → hiện đáp án đúng, LAC bối rối nhẹ (oops)', await page.locator('.p6-cloze .p6-box.warn').filter({ hasText: 'Đáp án' }).count() === 1 && await mood() === 'oops');
  // Sửa lỗi sai: phím 1/2
  await page.evaluate(() => p6.startMode('fix'));
  const opts = await page.locator('.p6-fix .p6-grades button').allInnerTexts();
  await page.keyboard.press('1');
  await shot('06d-sua-loi', '.p6-frame');
  check('V2 Sửa lỗi sai: 2 phương án, chọn bằng phím 1, có phản hồi và nút Tiếp', opts.length === 2 && await page.locator('.p6-fix [role=status]').count() === 1 && await page.locator('#p6-fix-next').count() === 1);
  // Ghép từ – nghĩa
  await page.evaluate(() => p6.startMode('match'));
  const terms = await page.locator('.p6-match [aria-label="Từ"] button').allInnerTexts();
  await page.locator('.p6-match [aria-label="Từ"] button').first().click();
  await shot('06e-ghep-tu', '.p6-frame');
  const tids = await page.locator('.p6-match [aria-label="Từ"] button').evaluateAll((els) => els.map((e) => e.dataset.id));
  for (const id of tids) {
    await page.locator(`.p6-match [aria-label="Từ"] button[data-id="${id}"]`).click();
    await page.locator(`.p6-match [aria-label="Nghĩa"] button[data-id="${id}"]`).click();
  }
  check('V2 Ghép từ và nghĩa: ghép đủ 4 cặp → hoàn thành, LAC ăn mừng (cheer)', terms.length === 4 && await page.locator('.p6-fbody').filter({ hasText: 'Ghép xong' }).count() === 1 && await mood() === 'cheer');
  await page.waitForTimeout(1900);
  check('V2 xong phiên ôn → LAC nghỉ (rest) với câu nhắc nghỉ đã chốt', await mood() === 'rest' && (await lacMsg()) === BREAK, await lacMsg());
  // Ôn hỗn hợp: trộn dạng, tối đa 10 thẻ đến hạn
  await page.evaluate(() => p6.startMode('mix'));
  const mm4 = await M(), q = mm4.queue;
  check('V2 Ôn hỗn hợp 5 phút: ≤ 10 thẻ đến hạn, trộn ≥ 2 dạng', q.length > 0 && q.length <= 10 && new Set(q.map((x) => x.kind)).size >= 2 && q.every((x) => mm4.items.find((i) => i.id === x.id).due), q.map((x) => x.kind).join(','));
  // Lật và chấm cả hàng flashcard: mặt sau luôn có chữ.
  await page.evaluate(() => p6.startMode('flash'));
  const n = (await M()).queue.length, backs = [];
  for (let i = 0; i < n; i++) { await page.keyboard.press(' '); backs.push((await page.locator('.p6-flash .t').innerText()).trim()); await page.keyboard.press('3'); }
  check('QA-UX-02 lật cả hàng flashcard: không thẻ nào có mặt sau trống', n > 0 && backs.every((b) => b.length > 0), `${n} thẻ`);
  await page.evaluate(() => p6.endReview());
}

// ===== 6. Tiến độ
await map(6);
check('UX-2.6 Knowledge Progress', await page.locator('.p6-stack').count() === 1 && await page.locator('.p6-bars svg').count() === 2);
check('V2 giữ thanh tiến độ ngang (thanh trạng thái xếp chồng nằm ngang)', await page.locator('.p6-stack').evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > r.height * 10 && getComputedStyle(e).flexDirection === 'row'; }));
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
check('V2 mascot: dữ liệu còn ít → LAC tò mò (curious)', await page.evaluate(() => document.querySelector('#main .p6-insight .lac-art')?.dataset.mood) === 'curious');
await page.locator('.p6-seg button', { hasText: 'Đã học 6 tuần' }).click();

// ===== 7. Gợi ý
await map(7);
check('UX-2.7 Gợi ý chờ duyệt + concept AI có băng rôn', await page.locator('.p6-concept .p6-ribbon').filter({ hasText: 'chưa hoạt động' }).count() === 1 && await page.locator('.p6-concept button[disabled]').count() === 1);
await page.locator('.p6-fbody button', { hasText: 'Dùng đoạn mẫu' }).click();
await page.locator('.p6-fbody button', { hasText: 'Tìm gợi ý' }).click();
const nd = await page.locator('.p6-draft').count();
check('E0 tạo gợi ý từ đoạn mẫu tự viết', nd >= 5, nd + ' gợi ý');
check('Gợi ý trùng kho được đánh dấu', await page.locator('.p6-draft').filter({ hasText: 'Đã có trong kho' }).count() >= 1);
await textOk('Gợi ý');
await shot('08-goi-y', '.p6-frame');
await page.locator('.p6-draft button', { hasText: 'Từ chối' }).first().click();
check('Từ chối → giảm 1 gợi ý', await page.locator('.p6-draft').count() === nd - 1);
await page.locator('.p6-fbody button', { hasText: 'Tìm gợi ý' }).click();
check('Mục bị từ chối không được gợi ý lại', await page.locator('.p6-draft').count() === nd - 1);
{
  // QA-UX-03 — kiểm lại và chống trùng tại thời điểm chấp nhận
  const TEXT = 'Please fill out the form. We need to figure out the cause, turn down the old offer, call off the trip, bring up the budget and look into the delay.';
  const run = async () => { await page.locator('#p6-sug-text').fill(TEXT); await page.locator('.p6-fbody button', { hasText: 'Tìm gợi ý' }).click(); };
  const count = async (t) => (await M()).items.filter((x) => x.title.toLowerCase() === t).length;
  const did = (t) => page.evaluate((t) => [...document.querySelectorAll('.p6-draft')].find((d) => d.querySelector('b').textContent.trim() === t)?.dataset.draft, t);
  const rename = async (from, to) => {
    const id = await did(from), d = page.locator(`.p6-draft[data-draft="${id}"]`);
    await d.locator('.acts button', { hasText: 'Sửa' }).click();
    await d.locator('input[aria-label="Sửa tên gợi ý"]').fill(to);
    await d.locator('.acts button', { hasText: 'Xong sửa' }).click();
    return id;
  };
  const selectOnly = async (titles) => {
    for (let k = 0; k < 30; k++) {
      const idx = await page.evaluate((T) => [...document.querySelectorAll('.p6-draft')].findIndex((d) => d.querySelector('input[type=checkbox]').checked !== T.includes(d.querySelector('b').textContent.trim())), titles);
      if (idx < 0) return; await page.locator('.p6-draft input[type=checkbox]').nth(idx).click();
    }
  };
  const bulk = () => page.locator('.p6-fbody button', { hasText: 'Chấp nhận đã chọn' }).click();
  // (a) sửa tên gợi ý thành một mục đã có trong kho rồi duyệt
  await run();
  const n0 = (await M()).items.length;
  await rename('figure out', 'take over');
  await selectOnly(['take over']);
  await bulk();
  check('QA-UX-03 sửa gợi ý thành mục đã có rồi duyệt → không thêm trùng', await count('take over') === 1 && (await M()).items.length === n0);
  // (b) hai gợi ý sửa thành cùng một tên rồi duyệt hàng loạt
  await run();
  await rename('fill out', 'hand in');
  await rename('turn down', 'hand in');
  await selectOnly(['hand in']);
  const nSel = (await M()).drafts.filter((d) => d.sel && d.title === 'hand in').length;
  await bulk();
  check('QA-UX-03 duyệt hàng loạt hai gợi ý sửa thành cùng tên → chỉ thêm 1 mục', nSel === 2 && await count('hand in') === 1);
  // (c) mục được thêm vào kho SAU khi gợi ý đã được tạo
  await run();
  const staleSel = (await M()).drafts.find((d) => d.title === 'call off')?.sel;
  await page.locator('.p6-fab').click();
  await page.keyboard.type('call off');
  await page.locator('#p6-cap-meaning').fill('huỷ bỏ');
  await page.keyboard.press('Enter');
  await closeSheet();
  await page.evaluate(() => p6.tab('suggest'));
  await selectOnly(['call off']);
  if (await page.locator('.p6-fbody button:not([disabled])', { hasText: 'Chấp nhận đã chọn' }).count()) await bulk();
  check('QA-UX-03 mục thêm vào kho sau khi tạo gợi ý → duyệt vẫn bỏ qua trùng', staleSel === true && await count('call off') === 1);
  // (d) sửa tên thành rỗng → không thêm
  await run();
  const n1 = (await M()).items.length;
  const id = await rename('bring up', '   ');
  await page.locator(`.p6-draft[data-draft="${id}"] .acts button`, { hasText: 'Chấp nhận' }).click();
  check('QA-UX-03 tên gợi ý rỗng sau khi sửa → bị từ chối, không thêm', (await M()).items.length === n1);
  // (e) gợi ý không ghi nghĩa → mục Chờ bổ sung (không thành flashcard mặt sau trống)
  const id2 = await did('look into');
  await page.locator(`.p6-draft[data-draft="${id2}"] .acts button`, { hasText: 'Chấp nhận' }).click();
  check('QA-UX-02/03 chấp nhận gợi ý chưa có nghĩa → Chờ bổ sung', (await M()).items.find((x) => x.title === 'look into')?.status === 'incomplete');
  check('QA-UX-03 mục bị bỏ qua được báo cho người dùng', (await page.locator('#toast').innerText()).length > 0);
}
{
  // QA-UX-05 — look forward to
  const L = (t) => page.evaluate((t) => p6.lint(t), t);
  const neg = ['I look forward to the meeting.', 'We look forward to your reply.', 'I look forward to lunch with you.', 'I look forward to meeting you.', 'They are looking forward to our trip.', 'She looks forward to it.', 'We look forward to a long partnership.', 'I look forward to his visit.', 'I look forward to work.', 'I look forward to the call with you.', 'Looking forward to next week!', 'We look forward to Monday.'];
  const pos = ['I look forward to meet you.', 'We look forward to hear from you.', 'I looked forward to see them.', 'I look forward to work with you.', 'We look forward to visit you soon.'];
  const fp = []; for (const t of neg) if ((await L(t)).length) fp.push(t);
  const fn = []; for (const t of pos) if (!(await L(t)).length) fn.push(t);
  check(`QA-UX-05 "look forward to" + danh từ / cụm danh từ / V-ing → không gợi ý (${neg.length} câu)`, fp.length === 0, fp.join(' | '));
  check(`QA-UX-05 "look forward to" + động từ nguyên mẫu → vẫn gợi ý (${pos.length} câu)`, fn.length === 0, fn.join(' | '));
  const sig = await L('I look forward to work with you.');
  check('QA-UX-05 từ vừa là danh từ vừa là động từ chỉ ở mức "Cần xem kỹ"', sig.length === 1 && sig[0].signal === 'weak');
  await page.locator('#p6-sug-text').fill('I look forward to the meeting and to your reply.');
  await page.locator('.p6-fbody button', { hasText: 'Tìm gợi ý' }).click();
  check('QA-UX-05 giao diện: "look forward to the meeting" không sinh gợi ý lỗi', await page.locator('.p6-draft').filter({ hasText: 'look forward' }).count() === 0);
}

await page.locator('.p6-tabs button', { hasText: 'Cài đặt' }).click();
await page.locator('.p6-switch', { hasText: 'Ẩn mọi tính năng AI' }).locator('input').check();
check('K13 Ẩn AI: mất tab Gợi ý và nút bản đồ số 7', await page.locator('.p6-tabs button', { hasText: 'Gợi ý' }).count() === 0 && await page.locator('.p6-map button', { hasText: 'Gợi ý' }).count() === 0);
await page.locator('.p6-switch', { hasText: 'Ẩn mọi tính năng AI' }).locator('input').uncheck();
check('V2 số đo QA chỉ nằm trong mục thu gọn "Dành cho người duyệt prototype"', await page.locator('.p6-fbody details.p6-more:not([open])').filter({ hasText: 'Dành cho người duyệt prototype' }).count() === 1 && !(await page.locator('.p6-fbody').innerText()).includes('Trung vị'));
await textOk('Cài đặt', false);

// ===== bàn phím: tab của side panel (roving tabindex)
await page.locator('.p6-tabs [role=tab]', { hasText: 'Bây giờ' }).click();
await page.keyboard.press('ArrowRight');
const tabNow = () => page.evaluate(() => [document.querySelector('.p6-tabs [aria-selected=true]')?.dataset.tab, document.activeElement?.dataset?.tab]);
const t1 = await tabNow(); await page.keyboard.press('End');
const t2 = await tabNow(); await page.keyboard.press('Home');
const t3 = await tabNow(); await page.keyboard.press('ArrowLeft');
const t4 = await tabNow();
check('V2 bàn phím: tab đổi bằng → / End / Home / ← (vòng), focus theo tab', t1.join() === 'bank,bank' && t2.join() === 'settings,settings' && t3.join() === 'now,now' && t4.join() === 'settings,settings', [t1, t2, t3, t4].map((t) => t.join('/')).join(' '));
await page.locator('.p6-tabs [role=tab]', { hasText: 'Kho' }).click();
await page.locator('.p6-fbody .p6-chip', { hasText: 'Đến hạn hôm nay' }).focus();
await page.keyboard.press('Enter');
check('V2 bàn phím: lọc bằng Enter trên chip, focus vẫn ở chip đó sau khi vẽ lại', await page.evaluate(() => document.activeElement?.classList.contains('p6-chip') && document.activeElement.getAttribute('aria-pressed') === 'true' && document.activeElement.textContent.includes('Đến hạn')));
await page.keyboard.press('Enter');
await page.locator('.p6-tabs [role=tab]', { hasText: 'Cài đặt' }).click();
check('V2 bàn phím: chỉ tab đang chọn có tabindex=0', await page.locator('.p6-tabs [role=tab][tabindex="0"]').count() === 1);

// ===== bề rộng side panel 280 / 400 / 600 × sáng / tối
const TABS = ['Bây giờ', 'Kho', 'Ôn', 'Tiến độ', 'Gợi ý', 'Cài đặt'];
for (const theme of ['sáng', 'tối']) {
  if (theme === 'tối') { await page.locator('#themeSwitch').click(); await page.waitForTimeout(500); }
  for (const w of [280, 400, 600]) {
    await page.locator('.p6-seg button', { hasText: `${w}px` }).click();
    for (const tab of TABS) {
      await page.locator('.p6-tabs button', { hasText: new RegExp(`^${tab}`) }).click();
      const ov = await page.evaluate(() => { const b = document.querySelector('.p6-fbody'); return b.scrollWidth - b.clientWidth; });
      if (ov > 1) check(`UX-5 không tràn ngang ${w}px / ${tab} / ${theme}`, false, ov + 'px');
    }
    await page.evaluate(() => p6.capture('kiểm'));
    const ovc = await page.evaluate(() => { const b = document.querySelector('.p6-sheet'); return b.scrollWidth - b.clientWidth; });
    if (ovc > 1) check(`UX-5 không tràn ngang ${w}px / Lưu nhanh / ${theme}`, false, ovc + 'px');
    await page.keyboard.press('Escape');
    await page.locator('.p6-tabs button', { hasText: 'Kho' }).click();
    await shot(`09-side-panel-${w}${theme === 'tối' ? '-toi' : ''}`, '.p6-frame');
  }
  if (theme === 'tối') { await page.locator('#themeSwitch').click(); await page.waitForTimeout(500); }
}
await page.locator('.p6-seg button', { hasText: '280px' }).click();
const hiddenTabs = await page.evaluate(() => { const f = document.querySelector('.p6-frame').getBoundingClientRect(); return [...document.querySelectorAll('.p6-tabs [role=tab]')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > f.right + 0.5 || r.left < f.left - 0.5; }).map((b) => b.textContent); });
check('V2 bố cục 280 px: thấy đủ 6 tab, không tab nào bị khuất', hiddenTabs.length === 0, hiddenTabs.join(', '));
await page.locator('.p6-tabs button', { hasText: 'Kho' }).click();
const filt = await page.evaluate(() => { const c = document.querySelector('.p6-fbody .p6-filters'); const s = getComputedStyle(c); return [c.scrollWidth - c.clientWidth, s.flexWrap, s.overflowX]; });
check('V2 bố cục 280 px: bộ lọc Kho xuống dòng, không có hàng chip cuộn ngang', filt[0] <= 1 && filt[1] === 'wrap' && !['auto', 'scroll'].includes(filt[2]), filt.join(' / '));
await page.locator('.p6-fab').click();
await page.keyboard.type('memo');
await shot('11-luu-nhanh-280', '.p6-frame');
await page.keyboard.press('Escape');
await page.locator('.p6-seg button', { hasText: '400px' }).click();
check('UX-5 side panel 280/400/600 px không tràn ngang (5 tab × 3 bề rộng)', !results.some((r) => r.id.startsWith('UX-5 không tràn') && !r.ok));

// Các trang V3.6 giữ nguyên vẫn có nhãn
for (const p of ['home', 'daily', 'coach', 'play']) { await page.locator(`#nav [data-page=${p}]`).click(); await banner(`trang V3.6 "${p}"`); }
const keysAfter = await lsKeys();

// ===== chế độ tối — 7 màn hình
await page.locator('#nav [data-page=skills]').click();
await page.locator('#themeSwitch').click();
await page.waitForTimeout(500); // chờ hiệu ứng chuyển màu 0,16s của V3.6
check('Chủ đề tối bật qua nút V3.6', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
check('Chủ đề tối: thanh trạng thái dùng bảng màu tối', await page.locator('.p6-stack span').first().evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgb(27, 100, 190)');
await shot('10-tien-do-toi');
await page.evaluate(() => p6.jump('bank')); await page.waitForTimeout(200); await shot('10-kho-toi');
for (const [k, name] of [['capture', 'luu-nhanh'], ['detail', 'chi-tiet'], ['summary', 'tom-tat-phien'], ['review', 'on-tap'], ['suggest', 'goi-y']]) {
  await page.evaluate((k) => { if (document.querySelector('.p6-sheet')) p6.close(); p6.jump(k); if (k === 'summary') p6.openSummary(); }, k);
  await page.waitForTimeout(150);
  await shot(`10-${name}-toi`, '.p6-frame');
}
await page.evaluate(() => p6.close());
await page.locator('#themeSwitch').click();
await page.waitForTimeout(300);

// ===== độ đọc: không có chữ nhỏ hơn 11 px trong các màn hình Phase 6
{
  const small = [];
  for (const k of ['bank', 'reviewWeb', 'progress', 'capture', 'review', 'suggest', 'summary']) {
    if (k === 'reviewWeb') await page.locator('#nav [data-page=review]').click();
    else await page.evaluate((k) => { if (document.querySelector('.p6-sheet')) p6.close(); p6.jump(k); }, k);
    small.push(...await page.evaluate(() => [...document.querySelectorAll('#main *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 11).map((e) => `${e.className?.baseVal ?? e.className ?? e.tagName}:${getComputedStyle(e).fontSize}`)));
  }
  check('V2 độ đọc: không có chữ < 11 px trên 7 màn hình Phase 6', small.length === 0, [...new Set(small)].slice(0, 5).join(', '));
}

// ===== tắt chuyển động của LAC (nút V3.6) → mọi biểu cảm đứng yên
await page.evaluate(() => { if (document.querySelector('.p6-sheet')) p6.close(); p6.jump('review'); });
await page.evaluate(() => p6.motion());
await page.evaluate(() => lacReact('cheer', 'kiểm', 0));
const offAnim = await page.locator('.p6-frame .lac-art .lac-motion').evaluate((e) => getComputedStyle(e).animationName);
await page.evaluate(() => p6.motion());
const onAnim = await page.locator('.p6-frame .lac-art .lac-motion').evaluate((e) => getComputedStyle(e).animationName);
check('V2 nút "Tắt chuyển động" dừng cả biểu cảm mới (cheer)', offAnim === 'none' && onAnim === 'lacJump', `tắt: ${offAnim} · bật: ${onAnim}`);
const moods = {};
for (const md of ['normal', 'happy', 'think', 'rest', 'cheer', 'oops', 'curious']) { await page.evaluate((md) => lacReact(md, 'kiểm', 0), md); moods[md] = await page.locator('.p6-frame .lac-art .lac-motion').evaluate((e) => getComputedStyle(e).animationName); }
const KF = ['lacJump', 'lacTilt', 'lacFloat', 'lacWiggle', 'lacBlink', 'lacSpark'];
check('V2 mascot: 7 trạng thái chỉ dùng keyframe có sẵn của V3.6', Object.values(moods).every((a) => KF.includes(a) && V36.includes(`@keyframes ${a}`)) && moods.cheer === 'lacJump' && moods.oops === 'lacWiggle' && moods.curious === 'lacTilt', JSON.stringify(moods));
await page.evaluate(() => lacReact('normal', 'Cùng khám phá thêm một chút tiếng Anh nhé!', 0));

// Khung desktop nhỏ (màn hình hẹp)
await page.setViewportSize({ width: 900, height: 900 });
await page.locator('#nav [data-page=study]').click();
const ov900 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('Trang side panel ở cửa sổ 900px không tràn ngang', ov900 <= 1, ov900 + 'px');
await page.setViewportSize({ width: 1440, height: 1000 });

// Web Ôn tập: chỉ đọc, liệt kê 6 chế độ có nhãn, không có nút bắt đầu (Q1)
await page.locator('#nav [data-page=review]').click();
check('V2 web Ôn tập chỉ đọc: 6 chế độ có nhãn, không có nút bắt đầu', await page.locator('#main .p6-mode').count() === 6 && await page.locator('#main .p6-mode button').count() === 0 && await page.locator('#main .p6-badge.concept').count() === 1);
await textOk('Ôn tập (web)', false);
await shot('12-on-tap-web');

// ===== a11y tự động bằng axe-core (WCAG 2.x A/AA)
let axePath = process.env.AXE_CORE || null;
if (!axePath) { try { axePath = require.resolve('axe-core/axe.min.js'); } catch { axePath = null; } }
const skipped = [];
if (!axePath || !fs.existsSync(axePath)) {
  skipped.push('V2 a11y axe-core: BỎ QUA — không tìm thấy axe-core (không tính là đạt)');
  console.log('SKIP  ' + skipped[0]);
} else {
  const axeVer = JSON.parse(fs.readFileSync(path.join(path.dirname(axePath), 'package.json'), 'utf8')).version;
  const states = [
    ['Kho (dashboard)', () => page.evaluate(() => p6.jump('bank'))],
    ['Kho lọc đến hạn + lọc thêm', () => page.evaluate(() => { p6.toggleF('dash', 'due'); p6.toggleF('dash', 'adv'); })],
    ['Chi tiết (dashboard)', async () => { await page.evaluate(() => { p6.clearF('dash'); p6.toggleF('dash', 'adv'); }); await page.locator('#main .p6-card').first().click(); }],
    ['Ôn (dashboard)', async () => { await page.keyboard.press('Escape'); await page.locator('#nav [data-page=review]').click(); }],
    ['Tiến độ', () => page.evaluate(() => p6.jump('progress'))],
    ['Tiến độ dạng bảng', () => page.evaluate(() => p6.toggleTable())],
    ['Bây giờ + tóm tắt', () => page.evaluate(() => { p6.toggleTable(); p6.jump('summary'); p6.openSummary(); })],
    ['Kho (panel)', () => page.evaluate(() => p6.tab('bank'))],
    ['Ôn — 6 chế độ', () => page.evaluate(() => p6.tab('review'))],
    ['Ôn — flashcard', () => page.evaluate(() => { p6.startMode('flash'); p6.flip(); })],
    ['Ôn — điền từ', () => page.evaluate(() => p6.startMode('cloze'))],
    ['Ôn — sửa lỗi', () => page.evaluate(() => p6.startMode('fix'))],
    ['Ôn — ghép từ', () => page.evaluate(() => p6.startMode('match'))],
    ['Tiến độ (panel)', () => page.evaluate(() => { p6.endReview(); p6.tab('progress'); })],
    ['Gợi ý', () => page.evaluate(() => { p6.tab('suggest'); p6.sample(); p6.runRules(); })],
    ['Cài đặt', () => page.evaluate(() => p6.tab('settings'))],
    ['Lưu nhanh', () => page.evaluate(() => p6.jump('capture'))],
    ['Đã lưu (Chờ bổ sung)', async () => { await page.keyboard.type('ledger'); await page.keyboard.press('Enter'); }],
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
      const v = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.id}(${x.nodes.length}: ${x.nodes[0].target.join(' ')})`));
      scanned++;
      v.forEach((x) => viol.push(`${theme}/${name}: ${x}`));
    }
  }
  await page.evaluate(() => p6.close()); await page.locator('#themeSwitch').click();
  check(`V2 a11y axe-core ${axeVer}: 0 vi phạm trên ${scanned} trạng thái (${states.length} × sáng/tối)`, viol.length === 0, viol.slice(0, 6).join(' | '));
}

check('UX-3c không có request ra ngoài file://', external.length === 0, external.slice(0, 3).join(', '));
check('Console/page không lỗi', errors.length === 0, errors.slice(0, 3).join(' | '));
const newKeys = keysAfter.filter((k) => !keys0.includes(k));
check('Prototype không tạo khoá localStorage riêng (chỉ khoá V3.6 có sẵn khi mở trang V3.6)', newKeys.every((k) => k.startsWith('eos_')), newKeys.join(', ') || 'không có khoá mới');
await ctx.close();

// ===== giảm chuyển động của hệ điều hành (prefers-reduced-motion)
{
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const ext2 = [];
  await rctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('file:') || u.startsWith('data:')) return route.continue(); ext2.push(u); return route.abort(); });
  const rp = await rctx.newPage();
  await rp.goto(pathToFileURL(OUT).href);
  await rp.evaluate(() => p6.jump('review'));
  const an = [];
  for (const md of ['normal', 'happy', 'cheer', 'oops', 'curious', 'rest']) { await rp.evaluate((md) => lacReact(md, 'kiểm', 0), md); an.push(await rp.locator('.p6-frame .lac-art .lac-motion').evaluate((e) => getComputedStyle(e).animationName)); }
  check('V2 giảm chuyển động (hệ điều hành): LAC đứng yên ở mọi biểu cảm', an.every((a) => a === 'none') && ext2.length === 0, an.join(','));
  await rctx.close();
}
await browser.close();

// ===== extension dò phím tắt (prototypes/shortcut-probe): nạp được, Chrome gán đủ 3 ứng viên trên hồ sơ sạch.
{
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

// ===== đối chiếu đủ 47 kiểm của V1
{
  const v1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/phase6/wpux/check-results.json'), 'utf8')).results;
  const now = new Map(results.map((r) => [r.id, r.ok]));
  const missing = v1.filter((r) => !now.has(r.id)).map((r) => r.id), failed = v1.filter((r) => now.get(r.id) === false).map((r) => r.id);
  check(`V1 đủ ${v1.length} kiểm của V1 được chạy lại và đạt (${Object.keys(ADJUSTED).length} kiểm đổi cách đo)`, v1.length === 47 && missing.length === 0 && failed.length === 0, [...missing.map((x) => 'thiếu: ' + x), ...failed.map((x) => 'trượt: ' + x)].join(' | '));
}

const fail = results.filter((r) => !r.ok);
console.log(`\n${results.length - fail.length}/${results.length} kiểm đạt${skipped.length ? ` · ${skipped.length} bỏ qua (không tính)` : ''}`);
if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'check-results.json'), JSON.stringify({ at: new Date().toISOString(), prototypeSha256: sha(Buffer.from(html)), adjustedV1Checks: ADJUSTED, results, skipped }, null, 1));
process.exit(fail.length ? 1 : 0);
