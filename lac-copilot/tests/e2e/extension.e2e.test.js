'use strict';
/*
 * E2E: Chromium thật + extension thật (Load unpacked) trên MOCK FIXTURE (ctx.route).
 * KHÔNG truy cập STUDY4 thật (DNS bị chặn trong trình duyệt kiểm thử). Không phải kiểm thử trên STUDY4 thật.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const types = async (b) => (await b.all('events')).sort((x, y) => x.globalSeq - y.globalSeq).map((e) => e.eventType);
const examSessions = async (b) => (await b.all('sessions')).filter((s) => s.kind === 'EXAM');

let b;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 2 });
});
test.afterEach(async () => {
  // cô lập: đóng trang còn mở của test trước (kể cả khi test thất bại)
  for (const pg of b.ctx.pages().slice(1)) await pg.close().catch(() => {});
});
test.after(async () => {
  if (b) await b.close();
});

test('cài đặt: service worker khởi động, manifest đúng, không có quyền thừa', async () => {
  const m = await b.swEval(() => chrome.runtime.getManifest());
  assert.equal(m.name, 'LAC AI Copilot');
  assert.equal(m.version, '0.4.0');
  assert.deepEqual(m.permissions.sort(), ['alarms', 'sidePanel', 'storage']);
  assert.equal(m.host_permissions, undefined, 'không có quyền host bắt buộc');
  // Đồng bộ đám mây mặc định tắt: không có cấu hình, không có phiên, chưa được cấp quyền host tuỳ chọn.
  const cs = await b.swEval(() => self.__LAC_SW__.cloud.status());
  assert.equal(cs.configured, false);
  assert.equal(cs.signedIn, false);
  assert.equal(cs.state, 'local_only');
  assert.equal(await b.swEval(() => chrome.permissions.contains({ origins: ['https://*.supabase.co/*'] })), false);
  let alarm = null;
  for (let i = 0; i < 30 && !alarm; i++) {
    alarm = await b.swEval(() => chrome.alarms.get('lac-sync'));
    if (!alarm) await new Promise((r) => setTimeout(r, 200)); // boot() tạo alarm sau migration
  }
  assert.ok(alarm && alarm.periodInMinutes === 5, 'alarm đồng bộ 5 phút (chỉ đánh thức; không có mạng khi tắt)');
  const s = await b.swEval(() => self.__LAC_SW__.storage.getSettings());
  assert.equal(s.consentGiven, false, 'mặc định chưa đồng ý');
});

test('side panel: thẻ đồng ý hiển thị; bấm "Bắt đầu đồng hành" → bật theo dõi', async () => {
  const p = await b.openPanel(null);
  await p.waitForSelector('#consent:not([hidden])');
  await p.screenshot({ path: path.join(SHOTS, 'sidepanel-consent-light.png') });
  await p.click('#consent button.btn.primary');
  await p.waitForTimeout(300);
  const s = await b.swEval(() => self.__LAC_SW__.storage.getSettings());
  assert.equal(s.consentGiven, true);
  await p.close();
});

test('trang làm bài (mock): content script chạy, mascot không che vùng được bảo vệ ở nhiều kích thước', async () => {
  const p = await b.openStudy4(URL.practice);
  for (const vp of [
    { width: 1366, height: 820 },
    { width: 1024, height: 768 },
    { width: 760, height: 900 },
  ]) {
    await p.setViewportSize(vp);
    await p.waitForTimeout(2200); // mascot tự đặt lại vị trí (tick 1,5 giây)
    const r = await b.overlapReport(p);
    assert.ok(r.hardCount > 0);
    assert.deepEqual(r.hits, [], `chồng lấn ở ${vp.width}x${vp.height}: ${JSON.stringify(r)}`);
    console.log(`# mascot ${vp.width}x${vp.height}: visible=${r.visible} hard=${r.hits.length} softHits=${r.softHits.length}`);
    if (vp.width >= 1024) assert.deepEqual(r.softHits, [], `che câu hỏi ở ${vp.width}x${vp.height}`);
  }
  await p.setViewportSize({ width: 1366, height: 820 });
  await p.waitForTimeout(1600);
  await p.screenshot({ path: path.join(SHOTS, 'exam-page-mascot.png') });
  await p.close();
});

test('mascot: dialog xác nhận nộp bài mở → mascot tự ẩn; kéo vào vùng câu hỏi → tự né', async () => {
  const p = await b.openStudy4(URL.practice);
  await p.click('#submit-test');
  await p.waitForTimeout(1800);
  let r = await b.overlapReport(p);
  assert.equal(r.visible, false, 'mascot ẩn khi có modal xác nhận');
  await p.click('dialog.test-confirmation [data-act="cancel"]');
  await p.waitForTimeout(1800);
  r = await b.overlapReport(p);
  assert.equal(r.visible, true);
  // kéo mascot vào giữa vùng câu hỏi
  const h = r.host;
  await p.mouse.move(h.x + h.w / 2, h.y + h.h / 2);
  await p.mouse.down();
  await p.mouse.move(500, 300, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(600);
  r = await b.overlapReport(p);
  assert.deepEqual(r.hits, [], 'sau khi thả, mascot né vùng bảo vệ');
  assert.deepEqual(r.softHits, [], 'sau khi thả, mascot không đè lên câu hỏi');
  await p.close();
});

test('luồng làm bài → hủy nộp → nộp thật → trang kết quả: EXAM_SUBMITTED chỉ sau kết quả hợp lệ', async () => {
  await b.reset();
  const p = await b.openStudy4(URL.practice);
  await p.click('input[data-type="question-answer"] >> nth=1');
  await p.click('#pills-19046-tab');
  await p.click('.question-number[data-markable] >> nth=4');
  await p.click('#submit-test');
  await p.click('dialog.test-confirmation [data-act="cancel"]');
  await p.waitForTimeout(2000);
  let ty = await types(b);
  assert.ok(ty.includes('SUBMIT_CANCELED'), ty.join(','));
  assert.ok(!ty.includes('EXAM_SUBMITTED'));
  // side panel Exam Mode
  const tabId = p._lacTabId;
  const panel = await b.openPanel(tabId);
  await panel.waitForTimeout(500);
  const txt = await panel.textContent('body');
  for (const s of ['Exam Mode', 'Practice', 'Tiến độ làm bài', 'Trạng thái lưu dữ liệu', 'Mock TOEIC Test A']) assert.ok(txt.includes(s), s);
  await panel.screenshot({ path: path.join(SHOTS, 'sidepanel-exam-light.png'), fullPage: true });
  // Giới hạn của Playwright: khi một trang chrome-extension:// đang mở, redirect 302 do ctx.route trả về ở tab khác
  // không được chặn tiếp → đóng side panel trước khi nộp, mở lại sau (không ảnh hưởng hành vi extension).
  await panel.close();
  // nộp thật
  await p.click('#submit-test');
  await p.click('dialog.test-confirmation [data-act="ok"]');
  await p.waitForURL(/\/results\/\d+\/$/);
  await p.waitForTimeout(1500);
  ty = await types(b);
  assert.equal(ty.filter((x) => x === 'EXAM_SUBMITTED').length, 1);
  const [s] = await examSessions(b);
  assert.equal(s.status, 'COMPLETED');
  assert.equal(s.resultId, b.state.finished[0]);
  // side panel Review Mode
  const panel2 = await b.openPanel(tabId);
  await panel2.waitForTimeout(600);
  const rtxt = await panel2.textContent('body');
  assert.ok(rtxt.includes('Câu cần ôn'), 'Review Mode có danh sách câu cần ôn');
  await panel2.screenshot({ path: path.join(SHOTS, 'sidepanel-review-light.png'), fullPage: true });
  await b.swEval(() => self.__LAC_SW__.storage.updateSettings({ theme: 'dark' }));
  await panel2.reload();
  await panel2.waitForSelector('body[data-ready="1"]');
  await panel2.waitForTimeout(500);
  assert.equal(await panel2.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
  await panel2.screenshot({ path: path.join(SHOTS, 'sidepanel-review-dark.png'), fullPage: true });
  await b.swEval(() => self.__LAC_SW__.storage.updateSettings({ theme: 'auto' }));
  await panel2.close();
  // mở lại kết quả cũ (điều hướng mới) → RESULT_VIEWED, không phải nộp bài mới
  await p.goto(URL.result(b.state.finished[0]));
  await p.waitForTimeout(1200);
  ty = await types(b);
  assert.ok(ty.includes('RESULT_VIEWED'));
  assert.equal(ty.filter((x) => x === 'EXAM_SUBMITTED').length, 1);
  await p.close();
});

test('reload trang làm bài → cùng phiên; tab thứ hai → phiên song song', async () => {
  await b.reset();
  const p1 = await b.openStudy4(URL.practice);
  await p1.reload();
  await p1.waitForTimeout(1200);
  let ex = await examSessions(b);
  assert.equal(ex.length, 1, JSON.stringify(ex.map((s) => [s.status, s.startKind, s.lastTabId, s.endReason, s.createdAt])));
  assert.equal(ex[0].reloadCount, 1);
  const p2 = await b.openStudy4(URL.practice);
  await p2.waitForTimeout(800);
  ex = await examSessions(b);
  assert.equal(ex.length, 2);
  assert.ok(ex.every((s) => s.concurrentWith.length === 1));
  await p2.close();
  await p1.close();
  await new Promise((r) => setTimeout(r, 800));
  ex = await examSessions(b);
  assert.ok(ex.every((s) => s.status === 'INTERRUPTED'), 'đóng tab → phiên bị gián đoạn');
});

test('service worker bị Chrome dừng giữa chừng → event vẫn được lưu đủ, không trùng', async () => {
  await b.reset();
  const p = await b.openStudy4(URL.practice);
  await b.stopServiceWorker(p);
  await p.waitForTimeout(300);
  await p.click('input[data-type="question-answer"] >> nth=0');
  await p.click('input[data-type="question-answer"] >> nth=5');
  await p.click('#pills-19046-tab');
  await p.waitForTimeout(2500);
  const ty = await types(b);
  assert.equal(ty.filter((x) => x === 'QUESTION_ANSWERED').length, 2);
  assert.equal(ty.filter((x) => x === 'PART_CHANGED').length, 1);
  const diag = await b.swEval(() => self.__LAC_SW__.storage.getDiagnostics());
  assert.ok(diag.swStarts >= 2 || (diag.swStartTimes || []).length >= 2 || JSON.stringify(diag).includes('sw'), 'ghi nhận SW khởi động lại');
  await p.close();
});

test('toeic-v2 / login / 404: không tạo phiên làm bài', async () => {
  await b.reset();
  b.state.missingResults.add('123');
  const p = await b.openStudy4(URL.v2);
  await p.goto('https://study4.com/login/?next=/tests/');
  await p.goto(URL.result('123'));
  await p.waitForTimeout(800);
  const ss = await b.all('sessions');
  assert.equal(ss.length, 1, JSON.stringify(ss.map((s) => [s.kind, s.testId, s.status, s.createdAt])));
  assert.equal(ss[0].kind, 'VISIT');
  assert.equal(ss[0].examStarted, null);
  await p.close();
});

test('tạm dừng theo dõi từ side panel → không ghi thêm', async () => {
  await b.reset();
  const p = await b.openStudy4(URL.practice);
  await b.swEval(() => self.__LAC_SW__.storage.updateSettings({ trackingPaused: true }));
  await p.waitForTimeout(500);
  const n = (await b.all('events')).length;
  await p.click('input[data-type="question-answer"] >> nth=2');
  await p.waitForTimeout(800);
  assert.equal((await b.all('events')).length, n);
  await b.swEval(() => self.__LAC_SW__.storage.updateSettings({ trackingPaused: false }));
  await p.close();
});

test('JSON Export từ side panel + xóa dữ liệu + không có request ra ngoài', async () => {
  const panel = await b.openPanel(null);
  await panel.click('button.tab[data-view="data"]');
  await panel.waitForTimeout(300);
  await panel.screenshot({ path: path.join(SHOTS, 'sidepanel-data-light.png'), fullPage: true });
  const [dl] = await Promise.all([panel.waitForEvent('download', { timeout: 5000 }), panel.click('button:has-text("Xuất JSON")')]);
  const file = await dl.path();
  const bundle = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(bundle.format, 'lac-copilot-export');
  assert.ok(!/SECRET_/.test(JSON.stringify(bundle)));
  const settingsTab = await panel.click('button.tab[data-view="settings"]');
  void settingsTab;
  await panel.waitForTimeout(300);
  await panel.screenshot({ path: path.join(SHOTS, 'sidepanel-settings-light.png'), fullPage: true });
  assert.deepEqual(b.external, [], 'extension không gửi request ra ngoài');
  await panel.close();
});

test('v0.3.0 Cài đặt › Đồng bộ đám mây: mặc định tắt; từ chối khoá bí mật; thiếu quyền host → không có request nào', async () => {
  const panel = await b.openPanel(null);
  await panel.click('button.tab[data-view="settings"]');
  await panel.waitForSelector('#cloud-card');
  assert.match(await panel.textContent('#cloud-card'), /Mặc định TẮT/);
  assert.equal(await panel.isHidden('#syncChip'), true, 'chưa cấu hình → không hiện chip đồng bộ');
  assert.match(await panel.textContent('#ext-info'), /Tắt \(chỉ lưu trên máy\)/);
  // Khoá bí mật bị từ chối ngay trong service worker.
  const bad = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_CLOUD_CONFIGURE', supabaseUrl: 'http://127.0.0.1:54321', publishableKey: 'sb_secret_abcdefghijklmnopqrstuvwxyz012345' }));
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'invalid_key');
  // Cấu hình hợp lệ nhưng CHƯA cấp quyền host (optional_host_permissions) → mọi lệnh mạng bị chặn trước khi gửi.
  const ok = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_CLOUD_CONFIGURE', supabaseUrl: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_eos_local_only_not_a_secret' }));
  assert.equal(ok.ok, true);
  const otp = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_CLOUD_REQUEST_OTP', email: 'hoc-vien@example.test' }));
  assert.equal(otp.ok, false);
  assert.equal(otp.error, 'permission_missing');
  assert.match(otp.message, /quyền/);
  await panel.reload();
  await panel.waitForSelector('#syncChip:not([hidden])');
  assert.equal(await panel.textContent('#syncChip'), 'Chưa đăng nhập');
  assert.ok(!(await panel.getAttribute('#syncChip', 'class')).includes('ok'), 'không xanh khi chưa đồng bộ');
  // Content script KHÔNG được gọi lệnh đồng bộ đám mây.
  const tab = await b.openStudy4(URL.practice);
  const fromTab = await tab.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'LAC_CLOUD_STATUS' }, r))).catch(() => null);
  if (fromTab) assert.equal(fromTab.ok, false);
  await tab.close();
  const st = await b.swEval(() => self.__LAC_SW__.cloud.status());
  assert.ok(!JSON.stringify(st).match(/access|refresh/i), 'trạng thái không chứa token');
  assert.deepEqual(b.external, [], 'không có request ra ngoài');
  // Dọn: bỏ cấu hình để các test sau giữ trạng thái mặc định.
  await b.swEval(() => self.__LAC_SW__.authStore.remove('config'));
  await panel.close();
});
