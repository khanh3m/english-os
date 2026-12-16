'use strict';
/*
 * E2E v0.1.1 (Phase 2.1 hardening): Chromium thật + extension thật (Load unpacked) trên MOCK FIXTURE (ctx.route).
 * KHÔNG truy cập STUDY4 thật. Không tạo lượt luyện đề nào trên tài khoản thật.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT } = require('../helpers/env.js');

const SHOTS = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const examSessions = async (b) => (await b.all('sessions')).filter((s) => s.kind === 'EXAM');

let b;
test.before(async () => {
  b = await launch({ deviceScaleFactor: 2 });
});
test.afterEach(async () => {
  for (const pg of b.ctx.pages().slice(1)) await pg.close().catch(() => {});
});
test.after(async () => {
  if (b) await b.close();
});

test('P1: hủy nộp rồi mở kết quả CŨ cùng tab → KHÔNG tự COMPLETED; người dùng xác nhận trong side panel → COMPLETED', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.practice);
  const tabId = p._lacTabId;
  await p.click('#submit-test');
  await p.click('dialog.test-confirmation [data-act="cancel"]');
  await p.waitForTimeout(2000);
  await p.goto(URL.result('59999999')); // kết quả cũ, LAC chưa từng thấy, cùng tab, điều hướng "navigate"
  await p.waitForTimeout(1500);
  const evs = await b.all('events');
  assert.ok(!evs.some((e) => e.eventType === 'EXAM_SUBMITTED'), 'không được xác nhận nộp bài');
  const obs = evs.find((e) => e.eventType === 'RESULT_OBSERVED');
  assert.ok(obs, 'ghi RESULT_OBSERVED');
  assert.equal(obs.payload.reason, 'submit_intent_canceled');
  let [es] = await examSessions(b);
  assert.notEqual(es.status, 'COMPLETED');
  assert.equal(b.state.finished.length, 0, 'không có lượt nộp nào (mock)');

  const panel = await b.openPanel(tabId);
  await panel.waitForSelector('#link-card', { timeout: 5000 });
  const txt = await panel.textContent('#link-card');
  assert.ok(txt.includes('Đây có phải bài bạn vừa nộp?'));
  assert.ok(txt.includes('Lần bấm nộp gần nhất đã bị hủy'));
  await panel.screenshot({ path: path.join(SHOTS, 'sidepanel-link-confirm-light.png'), fullPage: true });
  await panel.click(`#link-card button[data-session-id="${es.sessionId}"]`);
  await panel.waitForTimeout(800);
  [es] = await examSessions(b);
  assert.equal(es.status, 'COMPLETED');
  assert.equal(es.resultId, '59999999');
  const r = (await b.all('results')).find((x) => x.resultId === '59999999');
  assert.equal(r.origin, 'user_linked');
  assert.equal(await panel.$('#link-card'), null, 'thẻ xác nhận biến mất sau khi ghép');
  await panel.close();
  await p.close();
});

test('P1: nhập JSON từ side panel — file hợp lệ được nhập; file sai lược đồ / JSON hỏng bị từ chối, DB không đổi', async () => {
  await b.reset();
  const panel = await b.openPanel(null);
  await panel.click('button.tab[data-view="data"]');
  await panel.waitForTimeout(300);
  const count = async () => ({ s: (await b.all('sessions')).length, e: (await b.all('events')).length });
  const toast = async () => (await panel.textContent('#toast')) || '';

  const legacy = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'legacy-v0.1.0-export.json'));
  await panel.setInputFiles('input[type=file]', { name: 'ok.json', mimeType: 'application/json', buffer: legacy });
  await panel.waitForFunction(() => /Đã nhập/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  const c1 = await count();
  assert.equal(c1.s, JSON.parse(legacy).data.sessions.length);

  const bad = JSON.parse(legacy);
  bad.data.sessions = 'x';
  await panel.setInputFiles('input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  await panel.waitForFunction(() => /Không nhập/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  assert.ok((await toast()).includes('Dữ liệu không đúng lược đồ'), await toast());
  assert.deepEqual(await count(), c1);

  await panel.setInputFiles('input[type=file]', { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"format":') });
  await panel.waitForFunction(() => /không phải JSON hợp lệ/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  assert.deepEqual(await count(), c1);

  const sneaky = JSON.parse(legacy);
  sneaky.data.sessions[0].sessionId = '11111111-1111-4111-8111-111111111111';
  sneaky.data.sessions[0].password = 'x';
  await panel.setInputFiles('input[type=file]', { name: 'sneaky.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sneaky)) });
  await panel.waitForFunction(() => /Không nhập/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  assert.deepEqual(await count(), c1);
  const dump = JSON.stringify(await b.all('sessions'));
  assert.ok(!dump.includes('password'));
  assert.deepEqual(b.external, [], 'không có request ra ngoài');
  await panel.close();
});

test('P2: xoá dữ liệu khi trang làm bài đang mở (Chrome thật) → dữ liệu cũ không quay lại, theo dõi tiếp từ thời điểm xoá', async () => {
  await b.reset();
  await b.consent();
  const p = await b.openStudy4(URL.practice);
  await p.click('input[data-type="question-answer"] >> nth=1');
  await p.waitForTimeout(600);
  const before = new Set((await b.all('events')).map((e) => e.eventId));
  assert.ok(before.size > 0);
  const epoch0 = await b.swEval(() => self.__LAC_SW__.storage.getEpoch());
  const panel = await b.openPanel(null);
  await panel.click('button.tab[data-view="data"]');
  panel.once('dialog', (d) => d.accept('XOA'));
  await panel.click('button.btn.danger');
  await panel.waitForTimeout(1200);
  assert.equal(await b.swEval(() => self.__LAC_SW__.storage.getEpoch()), epoch0 + 1);
  let evs = await b.all('events');
  assert.equal(evs.filter((e) => before.has(e.eventId)).length, 0, 'không event nào trước khi xoá quay lại');
  assert.ok(!evs.some((e) => e.eventType === 'QUESTION_ANSWERED'));
  assert.ok(!evs.some((e) => e.eventType === 'PAGE_LEFT'), 'xoá dữ liệu không phát PAGE_LEFT giả');
  // khởi động lại service worker → outbox (nếu có) không đưa dữ liệu cũ trở lại
  await b.stopServiceWorker(p);
  await p.waitForTimeout(300);
  await p.click('input[data-type="question-answer"] >> nth=3');
  await p.waitForTimeout(2500);
  evs = await b.all('events');
  assert.equal(evs.filter((e) => before.has(e.eventId)).length, 0);
  assert.ok(evs.some((e) => e.eventType === 'PAGE_ENTERED' && e.payload.navType === 'after_clear'), 'phiên mới sau khi xoá');
  assert.ok(evs.some((e) => e.eventType === 'QUESTION_ANSWERED'), 'thao tác sau khi xoá vẫn được ghi');
  const boxes = await b.swEval(() => chrome.storage.local.get(null).then((all) => Object.entries(all).filter(([k]) => k.startsWith('outbox:')).map(([, v]) => v.epoch)));
  assert.ok(boxes.every((e) => e === epoch0 + 1), 'không còn outbox epoch cũ: ' + JSON.stringify(boxes));
  await panel.close();
  await p.close();
});

test('P2: thời gian học hôm nay không cộng trùng khi mở hai tab cùng lúc (Chrome thật)', async () => {
  await b.reset();
  await b.consent();
  const p1 = await b.openStudy4(URL.practice);
  const p2 = await b.openStudy4(URL.practice);
  // hai tab cùng hiển thị (headless: mọi trang đều "visible") trong ~6 giây
  await p1.waitForTimeout(6000);
  await b.swEval(() => self.__LAC_SW__.exclusive(() => Promise.resolve()));
  // ép gửi heartbeat ngay để có snapshot mới nhất
  for (const pg of [p1, p2]) await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p1.waitForTimeout(800);
  const ov = await b.swEval(() => self.LAC.Views.getOverview({ db: self.__LAC_SW__.db, storage: self.__LAC_SW__.storage, queue: self.__LAC_SW__.queue }));
  const t = ov.today;
  console.log('# today', JSON.stringify(t));
  assert.equal(t.examSessions, 2);
  assert.equal(t.intervalSessions, 2, JSON.stringify(t));
  assert.ok(t.uniqueVisibleMs < t.sessionSumVisibleMs, JSON.stringify(t));
  assert.ok(t.overlapVisibleMs > 0, 'hai tab song song → có phần trùng được loại bỏ: ' + JSON.stringify(t));
  assert.equal(t.uniqueVisibleMs + t.overlapVisibleMs, t.sessionSumVisibleMs, 'tổng từng phiên = không trùng + phần trùng');
  const panel = await b.openPanel(null);
  await panel.waitForTimeout(400);
  assert.ok((await panel.textContent('body')).includes('Hôm nay'));
  await panel.close();
  await p1.close();
  await p2.close();
});
