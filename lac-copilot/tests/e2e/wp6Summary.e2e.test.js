'use strict';
/*
 * E2E Phase 6C WP6 — Session Learning Summary trong side panel (tab "Hiện tại").
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP; trang làm bài STUDY4 là MOCK (không có STUDY4 thật trong test).
 *
 * Bao phủ: chấm nhỏ trên tab (không tự mở, không popup trên trang STUDY4), Xem / Bỏ qua (một lần là hết, kể cả tải lại),
 * nội dung tổng kết (nhiều loại, nhiều nghĩa, chờ bổ sung, không cụm cấm), lịch sử, "Ôn ngay" (chỉ mục của phiên, người dùng bấm),
 * xoá mục trước khi mở (không hồi sinh), phiên rỗng (LAC hỏi nhẹ + Lưu nhanh), phiên ngắn không lưu gì (không báo vụn),
 * công tắc tắt thông báo, ngoại tuyến, bàn phím, reduced motion, sáng/tối × 280/400/600 px (không tràn), axe WCAG 2.1 A/AA
 * (THẤT BẠI nếu thiếu axe — không skip), không gọi mạng ngoài. Ảnh giao diện thật → docs/phase6/wp6/.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, '..', 'docs', 'phase6', 'wp6');
fs.mkdirSync(SHOTS, { recursive: true });
const BREAK_LINE = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
const NOTICE = 'Phiên vừa rồi đã sẵn sàng để xem.';
const BANNED = ['điểm yếu', 'yếu', 'kém', 'năng lực', 'toeic', 'band', 'dự đoán', 'chưa biết', 'cần cải thiện', 'thất bại', 'lười', '%'];

let b;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
});
test.after(async () => {
  if (b) await b.close();
});

const send = (panel, msg) => panel.evaluate((m) => chrome.runtime.sendMessage(m), msg);
const seed = (panel, item) => send(panel, { type: 'LAC_SAVE_KNOWLEDGE', item });
const examSessions = async () => (await b.all('sessions')).filter((s) => s.kind === 'EXAM');
/** Mở trang làm bài (mock) → trả {page, sessionId} của phiên vừa tạo. */
async function startExam() {
  const before = new Set((await examSessions()).map((s) => s.sessionId));
  const page = await b.openStudy4(URL.practice);
  let sid = null;
  for (let i = 0; i < 40 && !sid; i++) {
    const s = (await examSessions()).find((x) => !before.has(x.sessionId));
    if (s) sid = s.sessionId;
    else await page.waitForTimeout(100);
  }
  assert.ok(sid, 'phiên làm bài được tạo');
  return { page, sid };
}
/** Đóng tab làm bài → phiên "đã dừng" (INTERRUPTED). */
async function endExam(page, sid) {
  await page.close();
  for (let i = 0; i < 40; i++) {
    const s = (await examSessions()).find((x) => x.sessionId === sid);
    if (s && s.status === 'INTERRUPTED') return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail('phiên không kết thúc sau khi đóng tab');
}
async function openNow(opts) {
  const panel = await b.openPanel(null, opts);
  await panel.waitForSelector('#view-now:not([hidden])');
  return panel;
}
/** Văn bản do LAC viết trong thẻ tổng kết (bỏ tên đề STUDY4 và tiêu đề mục do người dùng nhập). */
const lacText = (panel) =>
  panel.evaluate(() => {
    const c = document.getElementById('sum-card').cloneNode(true);
    for (const x of c.querySelectorAll('#sum-meta, .sum-items')) x.remove();
    return c.innerText;
  });

let A; // phiên chính: { sid }
let ids = {};
let baseline = null; // nội dung trang STUDY4 trước khi phiên kết thúc (kiểm không popup)

test('WP6-E0: chưa có phiên kết thúc → không chấm, không dòng thông báo; mở lần đầu không báo lịch sử', async () => {
  const panel = await openNow();
  assert.equal(await panel.locator('#sum-dot').count(), 0);
  assert.equal(await panel.locator('#sum-notice').count(), 0);
  assert.equal(await panel.locator('#sum-card').count(), 0, 'không tự mở tổng kết');
  await panel.close();
});

test('WP6-E1: kết thúc phiên có lưu kiến thức → CHỈ chấm nhỏ trên tab "Hiện tại" + một dòng; không tự mở, không popup trên STUDY4', async () => {
  A = await startExam();
  const panel = await openNow();
  await seed(panel, { type: 'vocabulary', fields: { term: 'allocate', meaningVi: 'phân bổ', example: 'We allocate the budget every quarter.' }, source: { sessionId: A.sid } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'address', meaningVi: 'địa chỉ' }, senseKey: 'noun-location', source: { sessionId: A.sid } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'address', meaningVi: 'giải quyết (vấn đề)' }, senseKey: 'verb-deal', source: { sessionId: A.sid } });
  await seed(panel, { type: 'grammar', fields: { point: 'Bị động', rule: 'be + V3' }, source: { sessionId: A.sid } });
  await seed(panel, { type: 'errorPattern', fields: { category: 'Từ loại', description: 'Dùng tính từ thay trạng từ', remedy: 'Sau động từ thường dùng trạng từ', wrong: 'He drives careful.', right: 'He drives carefully.' }, source: { sessionId: A.sid } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'tentative' }, source: { sessionId: A.sid } }); // chờ bổ sung
  await seed(panel, { type: 'vocabulary', fields: { term: 'personal', meaningVi: 'cá nhân' } }); // ngoài phiên
  ids = Object.fromEntries((await send(panel, { type: 'LAC_LIST_KNOWLEDGE' })).items.map((k) => [k.title + (k.senseKey ? '#' + k.senseKey : ''), k.knowledgeId]));
  await panel.close();
  // Trang STUDY4 khác đang mở khi phiên kết thúc → không được có hộp tổng kết nào chèn vào trang.
  const other = await b.openStudy4(URL.list);
  baseline = await other.evaluate(() => document.body.innerText.length);
  await endExam(A.page, A.sid);
  await other.waitForTimeout(800);
  const pageText = await other.evaluate(() => document.body.innerText);
  assert.doesNotMatch(pageText, /Phiên vừa rồi|tổng kết/i, 'không popup / không chèn tổng kết vào trang STUDY4');
  assert.equal(await other.evaluate(() => document.querySelectorAll('dialog[open], [role="dialog"]').length), 0);
  await other.close();
  assert.equal(b.ctx.pages().filter((p) => p.url().includes('sidepanel.html')).length, 0, 'side panel không tự mở');
  const p2 = await openNow();
  await p2.waitForSelector('#sum-dot');
  assert.equal(await p2.locator('.tab[data-view="now"] #sum-dot').count(), 1, 'chấm nằm trên tab "Hiện tại"');
  assert.match(await p2.locator('.tab[data-view="now"]').innerText(), /Hiện tại/);
  const notice = await p2.locator('#sum-notice').innerText();
  assert.ok(notice.includes(NOTICE), notice);
  assert.equal(await p2.locator('#sum-card').count(), 0, 'chưa mở tổng kết khi người dùng chưa bấm');
  assert.equal(await p2.evaluate(() => getComputedStyle(document.getElementById('sum-dot')).animationName), 'none', 'chấm tĩnh, không animation');
  await p2.screenshot({ path: path.join(SHOTS, 'notice-400-light.png'), fullPage: true });
  await p2.close();
});

test('WP6-E2: bấm "Xem" (bàn phím) → tổng kết mô tả: thời lượng, 6 mục theo nhóm, nhiều nghĩa, lỗi sai, chờ bổ sung; chấm tắt; không cụm cấm', async () => {
  const panel = await openNow();
  await panel.waitForSelector('#sum-open');
  await panel.focus('#sum-open');
  await panel.keyboard.press('Enter');
  await panel.waitForSelector('#sum-card[data-session]');
  assert.equal(await panel.evaluate(() => document.activeElement && document.activeElement.id), 'sum-card-title', 'focus chuyển tới tiêu đề tổng kết');
  const txt = await panel.locator('#sum-card').innerText();
  assert.match(txt, /Phiên vừa rồi/);
  assert.match(txt, /Bạn đã lưu 6 mục trong phiên này — có 1 lỗi sai bạn tự ghi lại\./);
  assert.match(txt, /address — địa chỉ/);
  assert.match(txt, /address — giải quyết \(vấn đề\)/);
  assert.match(txt, /Chờ bổ sung/);
  assert.match(txt, /1 mục chờ bổ sung chưa vào ôn/);
  assert.match(txt, /Có thể ôn: 5 mục mới\./);
  assert.match(txt, /LAC chỉ tóm tắt những gì bạn làm, không chấm điểm\./);
  assert.match(txt, /mã phiên [0-9a-f]{8}/);
  // WP6-F03: thẻ ghi rõ cả giờ bắt đầu và giờ kết thúc của phiên.
  assert.match(txt, /Bắt đầu \d{2}:\d{2}[^·]* · kết thúc \d{2}:\d{2}[^·]* · mã phiên/);
  assert.doesNotMatch(txt, /personal/, 'mục ngoài phiên không lẫn vào');
  const lac = (await lacText(panel)).toLowerCase();
  assert.deepEqual(BANNED.filter((p) => lac.includes(p)), [], 'không cụm suy luận / không phần trăm');
  assert.equal(await panel.locator('#sum-dot').count(), 0, 'đã xem → chấm tắt');
  assert.equal(await panel.locator('#sum-notice').count(), 0);
  await panel.screenshot({ path: path.join(SHOTS, 'summary-400-light.png'), fullPage: true });
  await panel.close();
});

test('WP6-E3: tải lại / khởi động lại service worker → không báo lại; lịch sử mở lại được bằng bàn phím', async () => {
  let panel = await openNow();
  await b.stopServiceWorker(panel);
  await panel.close();
  panel = await openNow();
  await panel.waitForSelector('#sum-history-toggle');
  assert.equal(await panel.locator('#sum-dot').count(), 0, 'đã xem trước khi khởi động lại → không chấm');
  await panel.focus('#sum-history-toggle');
  await panel.keyboard.press('Enter');
  await panel.waitForSelector('#sum-history');
  assert.equal(await panel.getAttribute('#sum-history-toggle', 'aria-expanded'), 'true');
  // WP6-F03: dòng lịch sử dùng cùng cách ghi mốc như thẻ — bắt đầu VÀ kết thúc (không còn chỉ một mốc dễ nhầm).
  const hist = await panel.locator('#sum-history').innerText();
  assert.match(hist, /bắt đầu \d{2}:\d{2}[^·]* · kết thúc (\d{2}:\d{2}|đang học)/);
  const short = A.sid.slice(0, 8);
  await panel.focus('#sum-h-' + short);
  await panel.keyboard.press('Enter');
  await panel.waitForSelector(`#sum-card[data-session="${short}"]`);
  await panel.click('#sum-close');
  await panel.waitForFunction(() => !document.getElementById('sum-card'));
  await panel.close();
});

test('WP6-E4: "Ôn ngay" (người dùng bấm) → tab Ôn tập chỉ với mục của phiên; lượt ôn chỉ cho mục thuộc phiên', async () => {
  const panel = await openNow();
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-review-now');
  const before = (await b.all('reviewLog')).length;
  assert.equal(before, 0, 'mở tổng kết không ghi lượt ôn nào');
  await panel.click('#sum-review-now');
  await panel.waitForSelector('#rv-card');
  assert.equal(await panel.locator('.tab[data-view="review"]').getAttribute('aria-selected'), 'true');
  const sess = await panel.evaluate(() => chrome.storage.local.get('lac.reviewSession').then((x) => x['lac.reviewSession']));
  const knowledge = await b.all('knowledge');
  const inSession = new Set(knowledge.filter((k) => k.source && k.source.sessionId === A.sid).map((k) => k.knowledgeId));
  assert.ok(sess.items.length >= 1 && sess.items.length <= 5, 'tối đa 5 mục mới / phiên ôn');
  assert.ok(sess.items.every((i) => inSession.has(i.knowledgeId)), 'chỉ mục của phiên');
  assert.ok(sess.items.every((i) => i.knowledgeId !== ids.personal && i.knowledgeId !== ids.tentative), 'không mục ngoài phiên / chờ bổ sung');
  assert.ok(sess.items.every((i) => !i.early), 'mục vừa lưu là mục mới, không phải ôn sớm');
  await panel.click('#rv-pause');
  await panel.waitForSelector('#rv-session-filter');
  assert.match(await panel.locator('#rv-session-filter').innerText(), /Chỉ mục đã lưu trong phiên/);
  await panel.click('#rv-discard');
  await panel.waitForSelector('#rv-home');
  assert.equal((await b.all('reviewLog')).length, 0, 'tạm dừng / bỏ phiên trước khi chấm → không ghi gì');
  await panel.click('#rv-f-session-clear');
  await panel.waitForFunction(() => !document.getElementById('rv-session-filter'));
  await panel.close();
});

test('WP6-E5: xoá một mục trước khi mở tổng kết → mục biến mất, số đếm giảm; tải lại không hồi sinh', async () => {
  let panel = await openNow();
  const r = await send(panel, { type: 'LAC_DELETE_KNOWLEDGE', knowledgeId: ids.allocate });
  assert.equal(r.ok, true);
  await panel.close();
  panel = await openNow();
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-saved');
  let txt = await panel.locator('#sum-card').innerText();
  assert.match(txt, /Bạn đã lưu 5 mục/);
  assert.doesNotMatch(txt, /allocate/);
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-saved');
  txt = await panel.locator('#sum-card').innerText();
  assert.doesNotMatch(txt, /allocate/, 'không hồi sinh');
  await panel.close();
});

test('WP6-E6: "Nghỉ thôi" → đóng tổng kết, câu nhắc nghỉ NGUYÊN VĂN V3.6; không cần làm thêm nhiệm vụ', async () => {
  const panel = await openNow();
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-rest');
  await panel.click('#sum-rest');
  await panel.waitForSelector('#sum-say');
  assert.equal(await panel.locator('#sum-say').textContent(), BREAK_LINE);
  const v36 = fs.readFileSync(path.join(ROOT, '..', 'english-os-v3.6-animated-lac.html'), 'utf8');
  assert.ok(v36.includes(BREAK_LINE), 'câu nhắc nghỉ khớp từng ký tự với V3.6');
  assert.equal(await panel.locator('#sum-card').count(), 0);
  await panel.close();
});

test('WP6-E7: phiên ngắn không lưu gì → không báo vụn; mở từ lịch sử: LAC hỏi nhẹ + Lưu nhanh (không bịa mục)', async () => {
  const E = await startExam();
  await endExam(E.page, E.sid);
  const panel = await openNow();
  await panel.waitForSelector('#sum-history-toggle');
  assert.equal(await panel.locator('#sum-dot').count(), 0, 'vài giây, không lưu gì → không chấm');
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + E.sid.slice(0, 8));
  await panel.waitForSelector('#sum-empty');
  const txt = await panel.locator('#sum-card').innerText();
  assert.match(txt, /Có điều gì bạn muốn nhớ từ bài này không\?/);
  assert.match(txt, /Không lưu gì cũng không sao/);
  assert.doesNotMatch(txt, /Có thể ôn/, 'không nhiệm vụ giả');
  await panel.screenshot({ path: path.join(SHOTS, 'empty-400-light.png'), fullPage: true });
  await panel.click('#sum-capture');
  await panel.waitForSelector('#qc-term');
  assert.equal(await panel.locator('.tab[data-view="knowledge"]').getAttribute('aria-selected'), 'true');
  await panel.close();
});

test('WP6-E8: tắt "Báo khi có tổng kết phiên" ở Cài đặt → phiên mới không chấm; bật lại → chấm; tổng kết vẫn xem lại được', async () => {
  let panel = await openNow();
  await panel.click('.tab[data-view="settings"]');
  const sw = panel.getByRole('checkbox', { name: /Báo khi có tổng kết phiên/ });
  assert.equal(await sw.isChecked(), true, 'mặc định bật');
  await sw.uncheck();
  await panel.waitForTimeout(200);
  assert.equal((await b.swEval(() => self.__LAC_SW__.storage.getSettings())).sessionSummaryNotice, false);
  await panel.close();
  const B = await startExam();
  await seed(await openNow(), { type: 'vocabulary', fields: { term: 'commute', meaningVi: 'đi làm' }, source: { sessionId: B.sid } });
  await endExam(B.page, B.sid);
  panel = await openNow();
  await panel.waitForSelector('#sum-history-toggle');
  assert.equal(await panel.locator('#sum-dot').count(), 0, 'tắt → không chấm');
  assert.equal(await panel.locator('#sum-notice').count(), 0);
  await panel.click('.tab[data-view="settings"]');
  await panel.getByRole('checkbox', { name: /Báo khi có tổng kết phiên/ }).check();
  await panel.click('.tab[data-view="now"]');
  await panel.waitForSelector('#sum-dot');
  await panel.click('#sum-dismiss');
  await panel.waitForFunction(() => !document.getElementById('sum-dot'));
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  assert.equal(await panel.locator('#sum-dot').count(), 0, '"Bỏ qua" một lần là hết');
  for (const p of b.ctx.pages()) if (p.url().includes('sidepanel.html')) await p.close();
});

test('WP6-E9: ngoại tuyến → tổng kết vẫn mở (tính trên máy), có ghi chú; không gọi mạng ngoài', async () => {
  const panel = await openNow();
  await b.ctx.setOffline(true);
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-offline');
  assert.match(await panel.locator('#sum-offline').innerText(), /ngoại tuyến/);
  await b.ctx.setOffline(false);
  assert.deepEqual(b.external, [], 'không có yêu cầu mạng ra ngoài');
  await panel.close();
});

test('WP6-E10: sáng/tối × 280/400/600 px — không tràn ngang; ảnh giao diện thật', async () => {
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    for (const width of [280, 400, 600]) {
      const panel = await openNow({ width, height: 1100 });
      await panel.click('#sum-history-toggle');
      await panel.click('#sum-h-' + A.sid.slice(0, 8));
      await panel.waitForSelector('#sum-saved');
      // The panel can replace the card after loading history. Measure all controls
      // in one render frame. Never retry a failed geometry assertion.
      const ids = ['sum-close', 'sum-rest', 'sum-review-now'];
      await panel.evaluate(() => document.fonts.ready.then(() => true));
      const layout = await panel.waitForFunction((keys) => {
        const root = document.documentElement;
        const boxes = keys.map((key) => {
          const el = document.getElementById(key);
          if (!el || getComputedStyle(el).visibility !== 'visible') return null;
          const { left, right, width, height } = el.getBoundingClientRect();
          return width && height ? { key, left, right } : null;
        });
        return boxes.every(Boolean) && { overflow: root.scrollWidth - root.clientWidth, boxes };
      }, ids, { polling: 'raf', timeout: 5000 });
      const { overflow, boxes } = await layout.jsonValue();
      await layout.dispose();
      assert.ok(overflow <= 0, `${theme}/${width} tràn ngang ${overflow}px`);
      for (const { key, left, right } of boxes) {
        assert.ok(left >= 0 && right <= width + 0.5, `${theme}/${width} #${key} [${left}, ${right}]`);
      }
      await panel.screenshot({ path: path.join(SHOTS, `summary-${width}-${theme}.png`), fullPage: true });
      await panel.close();
    }
  }
  await b.consent({ theme: 'auto' });
});

test('WP6-E10b (WP6-F04, INT-G1-R06): load() nền (STATE_CHANGED) sau khi mở tổng kết KHÔNG gỡ nút đang hiển thị; thẻ đổi vẫn được vẽ lại', async () => {
  const panel = await openNow({ width: 280, height: 1100 });
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-saved');
  // Ghi lại đối tượng DOM của các nút, đếm thông điệp gửi đi, theo dõi nút bị gỡ khỏi #view-now.
  await panel.evaluate(() => {
    const root = document.getElementById('view-now');
    const T = (globalThis.__f04 = { keep: {}, sent: [], pending: 0, removedSum: 0 });
    for (const id of ['sum-card', 'sum-close', 'sum-rest', 'sum-review-now']) T.keep[id] = document.getElementById(id);
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => {
      T.sent.push(m && m.type);
      T.pending++;
      const p = orig(m, ...r);
      Promise.resolve(p).finally(() => T.pending--);
      return p;
    };
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.removedNodes) if (n.id === 'sum-card' || (n.querySelector && n.querySelector('#sum-card'))) T.removedSum++;
    }).observe(root, { childList: true, subtree: true });
    // Một thẻ KHÁC bị làm "cũ" trên DOM → lần vẽ sau phải thay thẻ này (chứng minh vẫn cập nhật khi nội dung khác).
    const other = [...root.children].find((n) => n.id !== 'sum-card' && !n.querySelector('#sum-card'));
    other.setAttribute('data-stale', '1');
  });
  // Service worker phát STATE_CHANGED (như khi trang STUDY4 gửi dữ liệu) → side panel reload() → load() → render().
  await b.swEval((t) => chrome.runtime.sendMessage({ type: t, tabId: null }).catch(() => {}), 'LAC_STATE_CHANGED');
  await panel.waitForFunction(() => {
    const T = globalThis.__f04;
    return T.sent.includes('LAC_GET_OVERVIEW') && T.sent.includes('LAC_SUMMARY_LIST') && T.pending === 0;
  }, null, { timeout: 5000 });
  await panel.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
  const r = await panel.evaluate(() => {
    const T = globalThis.__f04;
    const same = Object.fromEntries(Object.entries(T.keep).map(([id, n]) => [id, !!n && n.isConnected && document.getElementById(id) === n]));
    return { same, removedSum: T.removedSum, stale: document.querySelectorAll('#view-now [data-stale]').length };
  });
  assert.deepEqual(r.same, { 'sum-card': true, 'sum-close': true, 'sum-rest': true, 'sum-review-now': true }, 'nút giữ nguyên đối tượng DOM sau load() nền');
  assert.equal(r.removedSum, 0, 'thẻ tổng kết không bị gỡ khỏi trang');
  assert.equal(r.stale, 0, 'thẻ có nội dung khác vẫn được vẽ lại');
  for (const id of ['#sum-close', '#sum-rest', '#sum-review-now']) {
    const box = await panel.locator(id).boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 280.5, `${id} vẫn hiển thị trong khung 280 px`);
  }
  await panel.click('#sum-close');
  await panel.waitForSelector('#sum-card', { state: 'detached' });
  await panel.close();
});

test('WP6-E11: axe-core — 0 vi phạm WCAG 2.1 A/AA (thông báo, tổng kết, lịch sử, phiên rỗng), sáng và tối', async () => {
  let axePath = process.env.AXE_CORE ? path.join(process.env.AXE_CORE, 'axe.min.js') : null;
  if (!axePath) {
    try { axePath = require.resolve('axe-core/axe.min.js'); } catch { axePath = null; }
  }
  assert.ok(axePath && fs.existsSync(axePath), 'không tìm thấy axe-core: chạy "npm ci" trong lac-copilot (hoặc đặt AXE_CORE)');
  const src = fs.readFileSync(axePath, 'utf8');
  const run = async (panel, label) => {
    await panel.evaluate(src);
    const res = await panel.evaluate(() => globalThis.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    assert.deepEqual(res.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`), [], `axe (${label})`);
  };
  // Một phiên mới để có dòng thông báo + chấm
  const C2 = await startExam();
  await seed(await openNow(), { type: 'collocation', fields: { phrase: 'meet a deadline', meaningVi: 'kịp hạn chót' }, source: { sessionId: C2.sid } });
  await endExam(C2.page, C2.sid);
  for (const p of b.ctx.pages()) if (p.url().includes('sidepanel.html')) await p.close();
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    const panel = await openNow({ width: 400, height: 1100 });
    if (theme === 'light') {
      await panel.waitForSelector('#sum-notice');
      await run(panel, 'light thông báo');
      await panel.click('#sum-open');
    } else {
      await panel.click('#sum-history-toggle');
      await panel.click('#sum-h-' + C2.sid.slice(0, 8));
    }
    await panel.waitForSelector('#sum-saved');
    // Nhánh tối đã mở lịch sử ở trên; chỉ bấm khi đang thu gọn (bấm lại sẽ đóng)
    if (await panel.getAttribute('#sum-history-toggle', 'aria-expanded') !== 'true') await panel.click('#sum-history-toggle');
    await panel.waitForSelector('#sum-history');
    assert.equal(await panel.getAttribute('#sum-history-toggle', 'aria-expanded'), 'true');
    await run(panel, `${theme} tổng kết + lịch sử`);
    if (theme === 'dark') await panel.screenshot({ path: path.join(SHOTS, 'history-400-dark.png'), fullPage: true });
    await panel.close();
  }
  await b.consent({ theme: 'auto' });
});

test('WP6-E12: prefers-reduced-motion — mở tổng kết, Nghỉ thôi: không lỗi console, chấm không animation', async () => {
  const panel = await b.ctx.newPage();
  const errors = [];
  panel.on('pageerror', (e) => errors.push(String(e)));
  panel.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${b.extId}/src/sidepanel/sidepanel.html`);
  await panel.waitForSelector('body[data-ready="1"]');
  await panel.click('#sum-history-toggle');
  await panel.click('#sum-h-' + A.sid.slice(0, 8));
  await panel.waitForSelector('#sum-rest');
  await panel.click('#sum-rest');
  await panel.waitForSelector('#sum-say');
  assert.deepEqual(errors, []);
  assert.ok(baseline >= 0);
  await panel.close();
});
