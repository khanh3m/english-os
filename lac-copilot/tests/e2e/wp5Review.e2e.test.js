'use strict';
/*
 * E2E Phase 6C WP5 — Smart Review Engine trong side panel (tab "Ôn tập").
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP; trang làm bài STUDY4 là MOCK (không có STUDY4 thật trong test).
 *
 * Bao phủ: flashcard (chuột + bàn phím), điền từ, sửa lỗi (thử lại không ghi thêm), ghép từ, tạm dừng/tiếp tục, tải lại side panel giữa
 * phiên (lượt chưa xác nhận được gửi lại đúng reviewId → không ghi trùng), bấm liên tục, kho trống (không nhiệm vụ giả), ngoại tuyến,
 * sáng/tối × 280/400/600 px (không tràn ngang), axe-core WCAG 2.1 A/AA (THẤT BẠI nếu thiếu axe — không skip).
 * Ảnh giao diện thật → docs/phase6/wp5/.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, '..', 'docs', 'phase6', 'wp5');
fs.mkdirSync(SHOTS, { recursive: true });
const BREAK_LINE = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
const DAY = 86400000;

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

const send = (panel, msg) => panel.evaluate((m) => chrome.runtime.sendMessage(m), msg);
const seed = (panel, item) => send(panel, { type: 'LAC_SAVE_KNOWLEDGE', item });
const list = (panel) => send(panel, { type: 'LAC_LIST_KNOWLEDGE' }).then((r) => r.items);
const logAll = () => b.all('reviewLog');
/** Lượt ôn mới so với ảnh chụp trước (getAll trả theo khoá reviewId, không theo thời gian). */
const fresh = (after, before) => after.filter((e) => !before.some((x) => x.reviewId === e.reviewId));
const overflowX = (panel) => panel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function openReview(panel) {
  await panel.click('.tab[data-view="review"]');
  await panel.waitForSelector('#rv-home, #rv-session', { timeout: 5000 });
}
/** Ghi một lượt ôn "trong quá khứ" bằng chính SessionTracker (đồng hồ của tracker được lùi tạm thời trong mutex). */
async function reviewAt(knowledgeId, grade, at) {
  return b.swEval(
    ({ knowledgeId, grade, at }) =>
      self.__LAC_SW__.exclusive(async () => {
        const t = self.__LAC_SW__.tracker;
        const orig = t.now;
        t.now = () => at;
        try {
          return await t.appendReview({ knowledgeId, kind: 'graded', grade });
        } finally {
          t.now = orig;
        }
      }),
    { knowledgeId, grade, at }
  );
}

/** Bộ dữ liệu TỔNG HỢP: 5 mục mới, 1 mục quá hạn, 1 mục ôn sớm (chưa đến hạn). */
async function seedAll(panel) {
  await seed(panel, { type: 'vocabulary', fields: { term: 'resilient', meaning: 'kiên cường', partOfSpeech: 'adj', example: 'She stayed resilient after the setback.' } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'postpone', meaning: 'hoãn lại', example: 'We had to postpone the meeting until Friday.' } });
  await seed(panel, { type: 'collocation', fields: { phrase: 'make a decision', meaning: 'đưa ra quyết định', example: 'The board will make a decision next week.' } });
  await seed(panel, { type: 'errorPattern', fields: { category: 'Thì', wrong: 'He go to work every day.', right: 'He goes to work every day.', description: 'Quên chia động từ ngôi thứ ba số ít', remedy: 'Thêm -s/-es cho động từ khi chủ ngữ là ngôi thứ ba số ít.' } });
  await seed(panel, { type: 'errorPattern', fields: { category: 'Giới từ', description: 'Dùng "in" với ngày trong tuần', remedy: 'Dùng "on" với ngày: on Monday.' } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'invoice', meaning: 'hoá đơn', example: 'Please send the invoice by email.' } });
  await seed(panel, { type: 'vocabulary', fields: { term: 'deadline', meaning: 'hạn chót', example: 'The deadline is tomorrow morning.' } });
  const items = await list(panel);
  const id = (t) => items.find((k) => k.title === t).knowledgeId;
  const now = Date.now();
  await reviewAt(id('invoice'), 'good', now - 4 * DAY); // interval 1 → quá hạn 3 ngày
  await reviewAt(id('deadline'), 'good', now - 60000); // vừa ôn (hôm nay) → chưa đến hạn (ôn sớm)
  return { id, items };
}

let ids;
test('WP5-E0: kho trống → không tạo nhiệm vụ giả; chỉ gợi ý lưu mục mới', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  const txt = await panel.locator('#view-review').innerText();
  assert.match(txt, /Kho kiến thức chưa có mục nào để ôn/);
  assert.equal(await panel.locator('[id^="rv-start-"]').count(), 0, 'không có nút bắt đầu khi kho trống');
  assert.ok(await panel.locator('#rv-open-qc').isVisible());
  assert.match(txt, /0\s+lượt ôn hôm nay/);
  assert.doesNotMatch(txt, /%/, 'không có phần trăm năng lực');
  await panel.screenshot({ path: path.join(SHOTS, 'empty-400-light.png'), fullPage: true });
  await panel.close();
});

test('WP5-E1: trang tổng quan — nhóm ôn, 5 chế độ dùng được + "Nghe và đoán từ" là concept (vô hiệu)', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  ids = (await seedAll(panel)).id;
  await openReview(panel);
  const txt = await panel.locator('#rv-home').innerText();
  assert.match(txt, /mục đến hạn hôm nay \(trong đó 1 mục quá hạn\)/);
  const groups = await panel.locator('.rv-groups').innerText();
  assert.match(groups, /1\s+Quá hạn/);
  assert.match(groups, /5\s+Mới/);
  for (const m of ['flash', 'cloze', 'fix', 'match', 'mix']) assert.equal(await panel.locator('#rv-start-' + m).isEnabled(), true, m);
  const listen = panel.locator('.rv-mode[data-mode="listen"]');
  assert.match(await listen.innerText(), /Concept — chưa hoạt động/);
  assert.equal(await listen.locator('button').isDisabled(), true);
  assert.match(await panel.locator('#rv-start-flash').innerText(), /6 thẻ/); // 1 quá hạn + 5 mới
  assert.equal(await panel.locator('#rv-early-flash').count(), 1, 'có lựa chọn ôn sớm cho mục chưa đến hạn');
  // ADR-0007 (PO): ngưỡng ôn sớm 24 giờ được giải thích rõ trên giao diện; câu cũ "mỗi lượt vẫn vào lịch ôn" đã bỏ.
  const rule = await panel.locator('#rv-early-rule').innerText();
  assert.match(rule, /sớm hơn hạn quá 24 giờ được ghi lại nhưng không làm giãn lịch ôn/);
  assert.match(rule, /“Chưa nhớ” thì LAC đưa mục về ôn sớm hơn/);
  assert.match(rule, /dưới 24 giờ tới hạn được tính như ôn đúng hạn/);
  assert.doesNotMatch(txt, /mỗi lượt vẫn vào lịch ôn/);
  await panel.close();
});

test('WP5-E2: Flashcard bằng bàn phím — Space lật, 1/2/3 chấm; bấm liên tục không ghi trùng; xong → câu nhắc nghỉ nguyên văn', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  const before = (await logAll()).length;
  await panel.click('#rv-start-flash');
  await panel.waitForSelector('#rv-card');
  assert.match(await panel.locator('#rv-session').innerText(), /thẻ 1\/6/);
  // Chưa lật → phím 3 không ghi gì
  await panel.keyboard.press('3');
  await panel.waitForTimeout(150);
  assert.equal((await logAll()).length, before);
  assert.equal(await panel.locator('#rv-card').evaluate((e) => e === document.activeElement), true, 'thẻ được focus');
  await panel.keyboard.press('Space');
  await panel.waitForSelector('#rv-card.flipped');
  // Bấm liên tục 3 lần → đúng 1 lượt
  await panel.keyboard.press('3');
  await panel.keyboard.press('3');
  await panel.keyboard.press('3');
  await panel.waitForFunction(() => /thẻ 2\/6/.test(document.getElementById('rv-session').innerText));
  await panel.waitForTimeout(300);
  let log = await logAll();
  assert.equal(log.length, before + 1, 'bấm liên tục chỉ ghi một lượt');
  // Các thẻ còn lại bằng chuột
  for (let i = 2; i <= 6; i++) {
    await panel.click('#rv-card');
    await panel.click(i % 2 ? '#rv-g-good' : '#rv-g-hard');
    if (i < 6) await panel.waitForFunction((n) => new RegExp(`thẻ ${n}/6`).test(document.getElementById('rv-session').innerText), i + 1);
  }
  await panel.waitForSelector('#rv-done');
  log = await logAll();
  assert.equal(log.length, before + 6);
  assert.equal(new Set(log.map((e) => e.reviewId)).size, log.length, 'reviewId duy nhất');
  assert.match(await panel.locator('#rv-done').innerText(), /Bạn đã ôn 6 thẻ/);
  assert.match(await panel.locator('#rv-done').innerText(), /Lần ôn tới sớm nhất/);
  await panel.waitForFunction((t) => document.getElementById('rv-say') && document.getElementById('rv-say').textContent === t, BREAK_LINE, { timeout: 4000 });
  // Sau phiên: không còn mục đến hạn → câu "nghỉ cũng được", không trách
  assert.match(await panel.locator('#rv-home').innerText(), /Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn\./);
  assert.match(await panel.locator('#rv-progress').innerText(), /7\s+lượt ôn hôm nay \(7 mục\)/); // 6 lượt vừa ôn + 1 lượt hạt giống của "deadline"
  assert.doesNotMatch(await panel.locator('#view-review').innerText(), /%/);
  await panel.close();
});

test('WP5-E3: tạm dừng → tải lại side panel → tiếp tục; lượt chưa xác nhận được gửi lại ĐÚNG reviewId (không trùng, không mất)', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  // Ôn sớm (lựa chọn của người dùng) — mọi mục đều chưa đến hạn sau E2
  await panel.click('#rv-early-flash');
  await panel.waitForSelector('#rv-card');
  assert.match(await panel.locator('#rv-session').innerText(), /thẻ ôn sớm/);
  assert.match(await panel.locator('#rv-session').innerText(), /Ôn sớm — thẻ này chưa đến hạn\./);
  assert.match(await panel.locator('#rv-session').innerText(), /hơn 24 giờ mới tới hạn, lượt này được ghi lại nhưng không làm giãn lịch ôn/, 'ADR-0007: giải thích ngưỡng 24 giờ trên thẻ');
  const before = (await logAll()).length;
  // Mất phản hồi: lượt được GHI ở service worker nhưng side panel không nhận được xác nhận
  await panel.evaluate(() => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    // Mọi xác nhận REVIEW_RECORD đều bị "mất" cho tới khi tải lại (giao diện tự thử lại khi bấm tiếp — cũng mất).
    chrome.runtime.sendMessage = (m, ...r) => {
      const p = orig(m, ...r);
      if (m && m.type === 'LAC_REVIEW_RECORD') return p.then(() => ({ ok: false, error: 'timeout' }));
      return p;
    };
  });
  await panel.keyboard.press('Space');
  await panel.keyboard.press('3');
  await panel.waitForTimeout(400);
  const stored = await panel.evaluate(() => chrome.storage.local.get('lac.reviewSession').then((x) => x['lac.reviewSession']));
  const pend = stored.items.find((x) => x.pending);
  assert.ok(pend && pend.reviewId && pend.grade === 'good', 'lượt đang chờ được lưu kèm reviewId trước khi gửi');
  assert.equal((await logAll()).length, before + 1, 'service worker đã ghi');
  await panel.reload();
  await panel.waitForSelector('body[data-ready="1"]');
  await openReview(panel);
  await panel.waitForSelector('#rv-card');
  await panel.waitForTimeout(300);
  let log = await logAll();
  assert.equal(log.length, before + 1, 'gửi lại sau tải lại → trùng → không ghi thêm');
  assert.equal(log.filter((e) => e.reviewId === pend.reviewId).length, 1);
  assert.match(await panel.locator('#rv-session').innerText(), /thẻ 2\//, 'tiếp tục đúng thẻ kế tiếp');
  // Tạm dừng → đóng hẳn side panel → mở lại → "Tiếp tục"
  await panel.click('#rv-pause');
  await panel.waitForSelector('#rv-resume');
  await panel.close();
  const p2 = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(p2);
  assert.match(await p2.locator('#rv-resume-box').innerText(), /Phiên đang tạm dừng: Flashcard/);
  await p2.click('#rv-resume');
  await p2.waitForSelector('#rv-card');
  assert.match(await p2.locator('#rv-session').innerText(), /thẻ 2\//);
  await p2.click('#rv-card');
  await p2.click('#rv-g-again');
  await p2.waitForTimeout(300);
  log = await logAll();
  assert.equal(log.length, before + 2);
  await p2.click('#rv-pause');
  await p2.waitForSelector('#rv-discard');
  await p2.click('#rv-discard');
  await p2.waitForSelector('#rv-home');
  assert.equal(await p2.locator('#rv-resume-box').count(), 0);
  assert.equal((await logAll()).length, before + 2, 'bỏ phiên không xoá lượt đã chấm');
  await p2.close();
});

test('WP5-E4: Điền từ — chỉ dùng câu của người dùng; sai → hiện đáp án, ghi "Chưa nhớ"; Enter để kiểm và đi tiếp', async () => {
  await b.reset();
  await b.consent();
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  ids = (await seedAll(panel)).id;
  await openReview(panel);
  await panel.click('#rv-start-cloze');
  await panel.waitForSelector('#rv-cloze-in');
  const sentence = await panel.locator('#rv-cloze-sentence').innerText();
  assert.match(sentence, /＿＿＿/);
  // Không tự tạo câu: câu hiển thị là một trong các câu ví dụ đã lưu
  const mine = ['She stayed resilient after the setback.', 'We had to postpone the meeting until Friday.', 'The board will make a decision next week.', 'Please send the invoice by email.'];
  assert.ok(mine.some((s) => s.replace(/\s+/g, ' ').startsWith(sentence.split('＿＿＿')[0].trim())), sentence);
  const before0 = await logAll();
  const before = before0.length;
  await panel.press('#rv-cloze-in', 'Enter'); // trống → không ghi
  await panel.waitForTimeout(150);
  assert.equal((await logAll()).length, before);
  await panel.fill('#rv-cloze-in', 'zzz');
  await panel.press('#rv-cloze-in', 'Enter');
  await panel.waitForSelector('.rv-bad');
  assert.match(await panel.locator('.rv-cloze').innerText(), /Đáp án:/);
  let log = await logAll();
  assert.equal(log.length, before + 1);
  assert.deepEqual(fresh(log, before0).map((e) => e.grade), ['again']);
  await panel.keyboard.press('Enter'); // nút "Tiếp" đang được focus
  await panel.waitForFunction(() => /thẻ 2\//.test(document.getElementById('rv-session').innerText));
  // Thẻ 2: trả lời đúng (không phân biệt hoa thường / dấu câu)
  const s2 = await panel.locator('#rv-cloze-sentence').innerText();
  const answer = s2.includes('meeting') ? 'Postpone' : s2.includes('setback') ? 'RESILIENT' : s2.includes('board') ? 'make a decision.' : 'invoice';
  await panel.fill('#rv-cloze-in', answer);
  await panel.press('#rv-cloze-in', 'Enter');
  await panel.waitForSelector('.rv-cloze .rv-ok');
  log = await logAll();
  assert.deepEqual(fresh(log, before0).map((e) => e.grade).sort(), ['again', 'good']);
  await panel.screenshot({ path: path.join(SHOTS, 'cloze-400-light.png'), fullPage: true });
  await panel.click('#rv-pause');
  await panel.close();
});

test('WP5-E5: Sửa lỗi — chọn sai → giải thích từ nội dung đã lưu; "Thử lại" không ghi thêm; dạng nhớ lại tự kiểm', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  if (await panel.locator('#rv-discard').count()) await panel.click('#rv-discard');
  await panel.waitForSelector('#rv-start-fix');
  await panel.click('#rv-start-fix');
  await panel.waitForSelector('#rv-card');
  const before0 = await logAll();
  const before = before0.length;
  for (let n = 0; n < 2; n++) {
    if (await panel.locator('#rv-opt-1').count()) {
      const opts = await panel.locator('[id^="rv-opt-"]').allInnerTexts();
      const wrongIdx = opts.findIndex((t) => t.includes('He go to'));
      await panel.keyboard.press(String(wrongIdx + 1));
      await panel.waitForSelector('#rv-retry');
      assert.match(await panel.locator('#rv-card').innerText(), /Cách viết đúng: He goes to work every day\./);
      assert.match(await panel.locator('#rv-card').innerText(), /Giải thích: .*Thêm -s\/-es/);
      await panel.click('#rv-retry');
      await panel.click(`#rv-opt-${wrongIdx === 0 ? 2 : 1}`);
      await panel.waitForFunction(() => /Thử lại: đúng rồi!/.test(document.getElementById('rv-card').innerText));
      const log = await logAll();
      assert.equal(log.length, before + n + 1, 'thử lại không ghi thêm');
      assert.ok(fresh(log, before0).some((e) => e.grade === 'again'), 'lượt đầu quyết định điểm');
      await panel.screenshot({ path: path.join(SHOTS, 'fix-choice-400-light.png'), fullPage: true });
      await panel.click('#rv-next');
    } else {
      assert.match(await panel.locator('#rv-card').innerText(), /Lỗi: Dùng "in" với ngày trong tuần/);
      await panel.click('#rv-reveal');
      assert.match(await panel.locator('#rv-card').innerText(), /Cách sửa: Dùng "on" với ngày: on Monday\./);
      await panel.keyboard.press('2');
      await panel.waitForTimeout(300);
      const log = await logAll();
      assert.equal(log.length, before + n + 1);
      assert.ok(fresh(log, before0).some((e) => e.grade === 'good'));
    }
    if (n === 0) await panel.waitForFunction(() => document.getElementById('rv-session') && /thẻ 2\//.test(document.getElementById('rv-session').innerText));
  }
  await panel.waitForSelector('#rv-done');
  await panel.close();
});

test('WP5-E6: Ghép từ — ghép sai rồi đúng → "Chưa nhớ"; ghép đúng ngay → "Nhớ rồi"; mỗi mục đúng một lượt', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  await panel.click('#rv-start-match');
  await panel.waitForSelector('.rv-match');
  const terms = await panel.locator('[id^="rv-t-"]').evaluateAll((xs) => xs.map((x) => x.id.slice(5)));
  assert.ok(terms.length >= 2 && terms.length <= 4, `số cặp ${terms.length}`);
  const before = await logAll();
  // Cặp đầu: chọn sai trước
  await panel.click('#rv-t-' + terms[0]);
  await panel.click('#rv-m-' + terms[1]);
  await panel.click('#rv-m-' + terms[0]);
  for (const id of terms.slice(1)) {
    await panel.click('#rv-t-' + id);
    await panel.click('#rv-m-' + id);
  }
  await panel.waitForSelector('#rv-done');
  const after = await logAll();
  const fresh = after.filter((e) => !before.some((x) => x.reviewId === e.reviewId));
  assert.equal(fresh.length, terms.length);
  assert.equal(fresh.find((e) => e.knowledgeId === terms[0]).grade, 'again');
  for (const id of terms.slice(1)) assert.equal(fresh.find((e) => e.knowledgeId === id).grade, 'good');
  await panel.close();
});

test('WP5-E7: xoá mục trong lúc đang ôn → thẻ được bỏ qua an toàn, không hồi sinh, không ghi lượt mồ côi', async () => {
  await b.reset();
  await b.consent();
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  ids = (await seedAll(panel)).id;
  await openReview(panel);
  await panel.click('#rv-start-flash');
  await panel.waitForSelector('#rv-card');
  const sess = await panel.evaluate(() => chrome.storage.local.get('lac.reviewSession').then((x) => x['lac.reviewSession']));
  const victim = sess.items[0].knowledgeId;
  await send(panel, { type: 'LAC_DELETE_KNOWLEDGE', knowledgeId: victim });
  await panel.click('#rv-card');
  await panel.click('#rv-g-good');
  await panel.waitForFunction(() => /thẻ 2\//.test(document.getElementById('rv-session').innerText));
  const log = await logAll();
  assert.equal(log.filter((e) => e.knowledgeId === victim).length, 0, 'không có lượt ôn cho mục đã xoá');
  assert.equal((await list(panel)).some((k) => k.knowledgeId === victim), false, 'mục không hồi sinh');
  await panel.click('#rv-pause');
  await panel.close();
});

test('WP5-E8: ngoại tuyến vẫn ôn được; ghi rõ lượt ôn lưu trên máy', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  await openReview(panel);
  if (await panel.locator('#rv-discard').count()) await panel.click('#rv-discard');
  await b.ctx.setOffline(true);
  try {
    await panel.evaluate(() => window.dispatchEvent(new Event('offline')));
    await panel.click('.tab[data-view="data"]');
    await openReview(panel);
    await panel.waitForSelector('#rv-offline');
    assert.match(await panel.locator('#rv-offline').innerText(), /Đang ngoại tuyến — bạn vẫn ôn được/);
    const before = (await logAll()).length;
    await panel.click('#rv-start-flash');
    await panel.waitForSelector('#rv-card');
    await panel.keyboard.press('Space');
    await panel.keyboard.press('1');
    await panel.waitForTimeout(300);
    assert.equal((await logAll()).length, before + 1);
    await panel.click('#rv-pause');
  } finally {
    await b.ctx.setOffline(false);
  }
  await panel.close();
});

test('WP5-E9: sáng/tối × 280/400/600 px — không tràn ngang, nút không bị che; ảnh giao diện thật', async () => {
  await b.reset();
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    for (const width of [280, 400, 600]) {
      const panel = await b.openPanel(tabId, { width, height: 1000 });
      if (theme === 'light' && width === 280) ids = (await seedAll(panel)).id;
      await openReview(panel);
      if (await panel.locator('#rv-discard').count()) await panel.click('#rv-discard');
      await panel.waitForSelector('#rv-start-mix');
      assert.ok((await overflowX(panel)) <= 0, `${theme}/${width} trang chủ ôn tràn ngang`);
      await panel.screenshot({ path: path.join(SHOTS, `home-${width}-${theme}.png`), fullPage: true });
      await panel.click('#rv-start-flash');
      await panel.waitForSelector('#rv-card');
      await panel.click('#rv-card');
      await panel.waitForSelector('#rv-card.flipped');
      assert.ok((await overflowX(panel)) <= 0, `${theme}/${width} flashcard tràn ngang`);
      for (const g of ['again', 'hard', 'good']) {
        const box = await panel.locator('#rv-g-' + g).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 0.5, `${theme}/${width} nút ${g} nằm trong khung`);
        const top = await panel.evaluate((id) => {
          const e = document.getElementById(id);
          const r = e.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !!hit && (hit === e || e.contains(hit));
        }, 'rv-g-' + g);
        assert.ok(top, `${theme}/${width} nút ${g} không bị che`);
      }
      await panel.screenshot({ path: path.join(SHOTS, `flash-${width}-${theme}.png`), fullPage: true });
      await panel.click('#rv-pause');
      await panel.waitForSelector('#rv-discard');
      await panel.click('#rv-discard');
      await panel.waitForSelector('#rv-start-match');
      await panel.click('#rv-start-match');
      await panel.waitForSelector('.rv-match');
      assert.ok((await overflowX(panel)) <= 0, `${theme}/${width} ghép từ tràn ngang`);
      await panel.screenshot({ path: path.join(SHOTS, `match-${width}-${theme}.png`), fullPage: true });
      await panel.click('#rv-pause');
      await panel.waitForSelector('#rv-discard');
      await panel.click('#rv-discard');
      await panel.close();
    }
  }
  await b.consent({ theme: 'auto' });
});

test('WP5-E10: axe-core — 0 vi phạm WCAG 2.1 A/AA (tổng quan + bộ lọc, flashcard đã lật, điền từ, sửa lỗi, ghép từ), sáng và tối', async () => {
  // Không tìm thấy axe → THẤT BẠI, không skip (một kiểm tra a11y bị bỏ qua không bao giờ được tính là đạt).
  let axePath = process.env.AXE_CORE ? path.join(process.env.AXE_CORE, 'axe.min.js') : null;
  if (!axePath) {
    try { axePath = require.resolve('axe-core/axe.min.js'); } catch { axePath = null; }
  }
  assert.ok(axePath && fs.existsSync(axePath), 'không tìm thấy axe-core: chạy "npm ci" trong lac-copilot (hoặc đặt AXE_CORE)');
  const src = fs.readFileSync(axePath, 'utf8');
  const run = async (panel, label) => {
    await panel.evaluate(src);
    const res = await panel.evaluate(() => globalThis.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    const v = res.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
    assert.deepEqual(v, [], `axe (${label})`);
  };
  for (const theme of ['light', 'dark']) {
    await b.consent({ theme });
    const panel = await b.openPanel(tabId, { width: 400, height: 1000 });
    await openReview(panel);
    await panel.click('#rv-filter-toggle');
    await panel.waitForSelector('#rv-filter');
    await run(panel, `${theme} tổng quan`);
    for (const [mode, prep] of [
      ['flash', async () => { await panel.click('#rv-card'); await panel.waitForSelector('#rv-card.flipped'); }],
      ['cloze', async () => { await panel.fill('#rv-cloze-in', 'zzz'); await panel.press('#rv-cloze-in', 'Enter'); await panel.waitForSelector('.rv-bad'); }],
      ['fix', async () => {}],
      ['match', async () => { await panel.locator('[id^="rv-t-"]').first().click(); }],
    ]) {
      await panel.click('#rv-start-' + mode);
      await panel.waitForSelector('#rv-session');
      await prep();
      await run(panel, `${theme} ${mode}`);
      if (theme === 'dark' && mode === 'cloze') await panel.screenshot({ path: path.join(SHOTS, 'cloze-400-dark.png'), fullPage: true });
      await panel.click('#rv-pause');
      await panel.waitForSelector('#rv-discard');
      await panel.click('#rv-discard');
      await panel.waitForSelector('#rv-home');
    }
    await panel.close();
  }
  await b.consent({ theme: 'auto' });
});

test('WP5-E11: prefers-reduced-motion — phiên ôn chạy bình thường, không lỗi console', async () => {
  const panel = await b.ctx.newPage();
  const errors = [];
  panel.on('pageerror', (e) => errors.push(String(e)));
  panel.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await panel.emulateMedia({ reducedMotion: 'reduce' });
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${b.extId}/src/sidepanel/sidepanel.html?tabId=${tabId}`);
  await panel.waitForSelector('body[data-ready="1"]');
  await openReview(panel);
  await panel.click('#rv-start-mix');
  await panel.waitForSelector('#rv-session');
  await panel.click('#rv-pause');
  await panel.waitForSelector('#rv-home');
  assert.deepEqual(errors, []);
  await panel.close();
});

test('WP5-E12: phiên lưu trong chrome.storage bị sửa tay / hỏng → bỏ phiên an toàn, tab Ôn vẫn mở, không ghi lượt nào', async () => {
  const panel = await b.openPanel(tabId, { width: 400, height: 900 });
  const before = (await logAll()).length;
  await panel.evaluate(() => chrome.storage.local.set({ 'lac.reviewSession': { mode: 'flash', day: 1, createdAt: Date.now(), items: [{ knowledgeId: '<script>', kind: 'flash', reviewId: 'x', grade: 'perfect', pending: true }] } }));
  await openReview(panel);
  await panel.waitForSelector('#rv-home');
  assert.equal(await panel.locator('#rv-resume-box').count(), 0);
  assert.equal(await panel.evaluate(() => chrome.storage.local.get('lac.reviewSession').then((x) => x['lac.reviewSession'] === undefined)), true, 'phiên hỏng bị xoá');
  assert.equal((await logAll()).length, before);
  await panel.close();
});

test('WP5-E13 (WP6-F04 cùng lớp, Phase 6C Final Stabilization): load() nền (STATE_CHANGED) giữa phiên flashcard KHÔNG gỡ thẻ/nút chấm; thẻ vẫn lật; chấm vẫn sang thẻ mới', async () => {
  await b.reset();
  await b.consent();
  const panel = await b.openPanel(tabId, { width: 400, height: 1000 });
  await seedAll(panel);
  await openReview(panel);
  if (await panel.locator('#rv-discard').count()) await panel.click('#rv-discard');
  await panel.click('#rv-start-flash');
  await panel.waitForSelector('#rv-card');
  await panel.click('#rv-card');
  await panel.waitForSelector('#rv-card.flipped');
  await panel.evaluate(() => {
    const root = document.getElementById('view-review');
    const T = (globalThis.__rv = { keep: {}, sent: [], pending: 0, removed: 0 });
    for (const id of ['rv-card', 'rv-g-again', 'rv-g-hard', 'rv-g-good']) T.keep[id] = document.getElementById(id);
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => {
      T.sent.push(m && m.type);
      T.pending++;
      const p = orig(m, ...r);
      Promise.resolve(p).finally(() => T.pending--);
      return p;
    };
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.removedNodes) if (n.id === 'rv-g-good' || (n.querySelector && n.querySelector('#rv-g-good'))) T.removed++;
    }).observe(root, { childList: true, subtree: true });
  });
  // Hai lần STATE_CHANGED (như trang STUDY4 gửi dữ liệu trong lúc đang ôn) → reload() → load() → render() → rvTab.draw().
  for (let i = 0; i < 2; i++) {
    await b.swEval((t) => chrome.runtime.sendMessage({ type: t, tabId: null }).catch(() => {}), 'LAC_STATE_CHANGED');
    await panel.waitForFunction((n) => globalThis.__rv.sent.filter((x) => x === 'LAC_GET_OVERVIEW').length >= n && globalThis.__rv.pending === 0, i + 1, { timeout: 5000 });
  }
  await panel.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
  const r = await panel.evaluate(() => {
    const T = globalThis.__rv;
    return { same: Object.fromEntries(Object.entries(T.keep).map(([id, n]) => [id, !!n && n.isConnected && document.getElementById(id) === n])), removed: T.removed,
      flipped: document.getElementById('rv-card').classList.contains('flipped') };
  });
  assert.deepEqual(r.same, { 'rv-card': true, 'rv-g-again': true, 'rv-g-hard': true, 'rv-g-good': true }, 'thẻ và nút chấm giữ nguyên đối tượng DOM sau load() nền');
  assert.equal(r.removed, 0, 'nút chấm không bị gỡ khỏi trang');
  assert.equal(r.flipped, true, 'thẻ vẫn ở mặt sau');
  // Nội dung đổi thì vẫn vẽ lại: chấm → sang thẻ kế tiếp (mặt trước).
  const before = (await logAll()).length;
  const front = await panel.textContent('#rv-card');
  await panel.click('#rv-g-good');
  await panel.waitForFunction((f) => { const c = document.getElementById('rv-card'); return c && !c.classList.contains('flipped') && c.textContent !== f; }, front, { timeout: 5000 });
  assert.equal((await logAll()).length, before + 1, 'đúng một lượt ôn được ghi');
  await panel.close();
});
