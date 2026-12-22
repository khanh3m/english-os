'use strict';
/*
 * E2E Phase 6C Final Remediation — CX-FS-01 / CX-FS-02 và các view còn lại của side panel: lựa chọn và nội dung CHƯA LƯU phải sống qua
 * load() nền (STATE_CHANGED, tabs.onUpdated, chu kỳ 15 giây), blur và chuyển tab; đổi tài khoản thì trạng thái của tài khoản cũ bị bỏ.
 * Chromium thật + extension thật, dữ liệu TỔNG HỢP; trang STUDY4 là MOCK. Nội dung file JSON/CSV được đọc từ file tải về thật.
 * Tài khoản đám mây được giả lập bằng cách thay phản hồi LAC_CLOUD_STATUS trong panel (không có mạng, không có token).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { launch, URL } = require('../helpers/e2e.js');

let b, p, exam, testSid, realSid;
const TD_SEL = '#view-data #backup-card input[type="checkbox"]';
const go = (view) => p.click(`.tab[data-view="${view}"]`);
/** Phát STATE_CHANGED từ service worker thật và chờ panel vẽ lại xong (renderHeader ghi lại #statusChip ở mỗi render()). */
async function background(n = 1) {
  for (let i = 0; i < n; i++) {
    await p.evaluate(() => {
      window.__drawn = false;
      const o = new MutationObserver(() => { window.__drawn = true; o.disconnect(); });
      o.observe(document.querySelector('#statusChip'), { childList: true, attributes: true, characterData: true, subtree: true });
    });
    await b.swEval(() => chrome.runtime.sendMessage({ type: 'LAC_STATE_CHANGED', tabId: null }).catch(() => {}));
    await p.waitForFunction(() => window.__drawn, null, { timeout: 5000 });
  }
}
const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur());
async function grab(click) {
  const dl = p.waitForEvent('download');
  await click();
  const f = await dl;
  const text = await fs.readFile(await f.path(), 'utf8');
  await f.delete();
  return text;
}
const exportJson = async () => JSON.parse(await grab(() => p.getByRole('button', { name: 'Xuất JSON', exact: true }).click()));
const exportCsv = () => grab(() => p.click('#export-csv'));
/** Trạng thái đám mây giả lập trong panel; null = trạng thái thật. */
async function account(id) {
  await p.evaluate((id) => {
    if (!window.__origSend) {
      window.__origSend = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = async (m, ...r) => {
        const res = await window.__origSend(m, ...r);
        if (m && m.type === 'LAC_CLOUD_STATUS' && window.__acct !== undefined && res && res.ok) {
          const reauth = window.__acct === 'REAUTH';
          const a = reauth ? null : window.__acct;
          res.status = { ...res.status, configured: true, permission: true, supabaseUrl: 'https://synthetic.invalid', signedIn: !!a, userId: a, emailMasked: a ? a + '***@example.test' : null,
            state: a ? 'synced' : reauth ? 'reauth' : 'signed_out', label: a ? 'Đã đồng bộ' : 'Chưa đăng nhập', conflicts: 0, pending: a ? { total: 0 } : null,
            account: a ? { deviceId: 'd-' + a, deviceLabel: 'Máy ' + a, consent: { activity: true, knowledge: true } } : null };
        }
        return res;
      };
    }
    if (id === undefined || id === 'REAL') delete window.__acct; else window.__acct = id;
  }, id);
  await background();
}

test.before(async () => {
  b = await launch({ deviceScaleFactor: 1 });
  await b.reset();
  await b.consent();
  // Hai phiên: một bị đánh dấu dữ liệu thử nghiệm, một thật (tổng hợp).
  const one = await b.openStudy4(URL.practice);
  for (let i = 0; i < 40 && !testSid; i++) { testSid = ((await b.all('sessions')).find((s) => s.kind === 'EXAM') || {}).sessionId; if (!testSid) await one.waitForTimeout(100); }
  await one.close();
  exam = await b.openStudy4(URL.practice);
  for (let i = 0; i < 40 && !realSid; i++) { realSid = ((await b.all('sessions')).find((s) => s.kind === 'EXAM' && s.sessionId !== testSid) || {}).sessionId; if (!realSid) await exam.waitForTimeout(100); }
  assert.ok(testSid && realSid);
  p = await b.openPanel(exam._lacTabId, { width: 400, height: 1000 });
  p.on('dialog', (d) => d.accept());
  const ok = await p.evaluate(async (sid) => {
    const s = (m) => chrome.runtime.sendMessage(m);
    const save = (term) => s({ type: 'LAC_SAVE_KNOWLEDGE', item: { type: 'vocabulary', title: term, fields: { term, meaningVi: 'nghĩa ' + term }, senseKey: '', masteryLevel: 0, note: '', tags: [] } });
    return [(await s({ type: 'LAC_FLAG_TEST_DATA', data: { sessionId: sid, testData: true } })).ok, (await save('mục-thật')).ok, (await save('mục-thử')).ok];
  }, testSid);
  assert.deepEqual(ok, [true, true, true]);
  await b.swEval(async () => {
    const db = self.__LAC_SW__.db;
    const k = (await db.getAll('knowledge')).find((x) => x.title === 'mục-thử');
    await db.write([{ type: 'put', store: 'knowledge', value: { ...k, testData: true } }]);
  });
});
test.beforeEach(() => account('REAL')); // mỗi ca bắt đầu với trạng thái đám mây thật (chưa cấu hình / chưa đăng nhập)
test.after(async () => { if (b) await b.close(); });

async function checkExports(expectTest) {
  const j = await exportJson();
  const ids = j.data.sessions.map((s) => s.sessionId);
  assert.ok(ids.includes(realSid), 'phiên thật luôn có trong JSON');
  assert.equal(ids.includes(testSid), expectTest, `JSON ${expectTest ? 'gồm' : 'KHÔNG gồm'} phiên thử nghiệm`);
  assert.equal(j.data.sessions.some((s) => s.testData), expectTest);
  assert.equal(j.data.events.some((e) => e.sessionId === testSid), expectTest, 'event của phiên thử nghiệm đi cùng phiên');
  assert.equal(j.data.knowledge.some((k) => k.title === 'mục-thử'), expectTest);
  const csv = await exportCsv();
  assert.ok(csv.includes('mục-thật'));
  assert.equal(csv.includes('mục-thử'), expectTest, `CSV ${expectTest ? 'gồm' : 'KHÔNG gồm'} mục thử nghiệm`);
}

test('VD-1 (CX-FS-01): "Kèm dữ liệu thử nghiệm" bỏ chọn giữ nguyên qua nhiều load() nền, blur, chuyển tab; file JSON và CSV thật không có dữ liệu thử; chọn lại thì có', async () => {
  await go('data');
  await background();
  assert.equal(await p.isChecked(TD_SEL), true, 'mặc định');
  await checkExports(true);
  await p.uncheck(TD_SEL);
  await blur();
  await background(3);
  assert.equal(await p.isChecked(TD_SEL), false, 'sau 3 load() nền');
  await checkExports(false);
  for (const v of ['settings', 'knowledge', 'review', 'now', 'data']) { await go(v); await background(); }
  assert.equal(await p.isChecked(TD_SEL), false, 'sau khi đi qua mọi tab');
  await checkExports(false);
  // Phát dồn dập (gộp bởi debounce) rồi xuất ngay.
  await b.swEval(async () => { for (let i = 0; i < 8; i++) { chrome.runtime.sendMessage({ type: 'LAC_STATE_CHANGED', tabId: null }).catch(() => {}); await new Promise((r) => setTimeout(r, 60)); } });
  await checkExports(false);
  await background();
  await p.check(TD_SEL);
  await background(2);
  assert.equal(await p.isChecked(TD_SEL), true, 'lựa chọn mới cũng được giữ');
  await checkExports(true);
});

test('VD-2 (CX-FS-01): đổi tài khoản → lựa chọn, bộ lọc xoá, bản xem dữ liệu của tài khoản cũ không còn; phiên hết hạn (reauth) cùng tài khoản thì giữ', async () => {
  await go('data');
  await account('a');
  await p.uncheck(TD_SEL);
  await p.click('#kdel summary');
  await p.selectOption('#kdel-scope', 'server');
  await p.check('[data-ktype="tip"]');
  await p.getByRole('button', { name: 'Xem dữ liệu', exact: true }).click();
  await p.waitForSelector('#view-data pre.json:not([hidden])');
  await background(2);
  assert.equal(await p.isChecked(TD_SEL), false);
  assert.equal(await p.inputValue('#kdel-scope'), 'server');
  assert.equal(await p.locator('#view-data pre.json').isVisible(), true, 'bản xem dữ liệu còn mở sau load() nền');
  await account('REAUTH'); // phiên hết hạn, vẫn là người đó
  assert.equal(await p.isChecked(TD_SEL), false, 'hết hạn phiên không phải đổi tài khoản');
  await account('a');
  assert.equal(await p.isChecked(TD_SEL), false);
  await account('b');
  assert.equal(await p.isChecked(TD_SEL), true, 'tài khoản mới bắt đầu từ mặc định');
  assert.equal(await p.inputValue('#kdel-scope'), 'device', 'phạm vi xoá trên máy chủ không mang sang tài khoản khác');
  assert.equal(await p.isChecked('[data-ktype="tip"]'), false);
  assert.equal(await p.locator('#view-data pre.json').isVisible(), false);
  await checkExports(true);
  await p.uncheck(TD_SEL);
  await account(null); // đăng xuất
  assert.equal(await p.isChecked(TD_SEL), true);
  await account('REAL');
});

test('VD-3 (CX-FS-02): địa chỉ máy chủ + khoá chưa lưu giữ nguyên qua blur, load() nền liên tiếp, chuyển tab; không ghi vào storage/log; Huỷ thì bỏ', async () => {
  const logs = []; p.on('console', (m) => logs.push(m.text()));
  await go('settings');
  await background();
  const KEY = 'sb_publishable_NHAP_CHUA_LUU_123456';
  await p.fill('#cloud-url', 'https://nhap-chua-luu.supabase.co');
  await p.fill('#cloud-key', KEY);
  await blur();
  await background(3);
  const vals = async () => [await p.inputValue('#cloud-url'), await p.inputValue('#cloud-key')];
  assert.deepEqual(await vals(), ['https://nhap-chua-luu.supabase.co', KEY]);
  for (const v of ['data', 'knowledge', 'review', 'now', 'settings']) { await go(v); await background(); }
  assert.deepEqual(await vals(), ['https://nhap-chua-luu.supabase.co', KEY]);
  const dump = await b.swEval(async () => {
    const out = [await chrome.storage.local.get(null), await chrome.storage.session.get(null)];
    for (const d of await indexedDB.databases()) {
      const h = await new Promise((r, j) => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
      for (const s of h.objectStoreNames) out.push(await new Promise((r, j) => { const q = h.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }));
      h.close();
    }
    return JSON.stringify(out);
  });
  const web = await p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  for (const [where, text] of [['storage/IndexedDB', dump], ['web storage', web], ['console', logs.join('\n')]]) assert.ok(!text.includes('NHAP_CHUA_LUU') && !text.includes('nhap-chua-luu'), `bản nháp không được ghi vào ${where}`);
  await p.click('#cloud-cancel');
  assert.deepEqual(await vals(), ['', ''], 'Huỷ bỏ bản nháp');
  await background(2);
  assert.deepEqual(await vals(), ['', '']);
});

test('VD-4 (CX-FS-02): Lưu ghi đúng giá trị, bản nháp hết; "Đổi máy chủ" → Huỷ trở về cấu hình cũ; lưu lỗi thì giữ địa chỉ, khoá bí mật bị từ chối thì xoá khỏi ô', async () => {
  await p.evaluate(() => { chrome.permissions.request = async () => window.__grant !== false; });
  await go('settings');
  await p.fill('#cloud-url', 'https://maychutonghop.supabase.co');
  await p.fill('#cloud-key', 'sb_publishable_TONGHOP_abcdefghijkl');
  await blur();
  await background();
  // Người dùng từ chối cấp quyền → chưa lưu, nội dung còn nguyên.
  await p.evaluate(() => { window.__grant = false; });
  await p.click('#cloud-save');
  await background(2);
  assert.equal(await p.inputValue('#cloud-key'), 'sb_publishable_TONGHOP_abcdefghijkl');
  await p.evaluate(() => { window.__grant = true; });
  await p.click('#cloud-save');
  await p.waitForSelector('#cloud-email');
  const cfg = await p.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'LAC_CLOUD_STATUS' })).status);
  assert.equal(cfg.supabaseUrl, 'https://maychutonghop.supabase.co');
  await p.getByRole('button', { name: 'Đổi máy chủ' }).click();
  assert.deepEqual([await p.inputValue('#cloud-url'), await p.inputValue('#cloud-key')], ['https://maychutonghop.supabase.co', ''], 'khoá đã lưu không hiện lại');
  await p.fill('#cloud-url', 'https://khacmaychu.supabase.co');
  await blur(); await background();
  assert.equal(await p.inputValue('#cloud-url'), 'https://khacmaychu.supabase.co');
  await p.click('#cloud-cancel');
  await p.waitForSelector('#cloud-email');
  await background();
  assert.equal(await p.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'LAC_CLOUD_STATUS' })).status.supabaseUrl), 'https://maychutonghop.supabase.co', 'Huỷ không đổi cấu hình');
  await p.getByRole('button', { name: 'Đổi máy chủ' }).click();
  assert.equal(await p.inputValue('#cloud-url'), 'https://maychutonghop.supabase.co', 'mở lại không thấy bản nháp đã huỷ');
  await p.fill('#cloud-url', 'https://khacmaychu.supabase.co');
  await p.fill('#cloud-key', 'sb_secret_KHONGDUOCDUNG_abcdefgh');
  await p.click('#cloud-save');
  await p.waitForFunction(() => document.querySelector('#cloud-key') && document.querySelector('#cloud-key').value === '');
  await background();
  assert.equal(await p.inputValue('#cloud-url'), 'https://khacmaychu.supabase.co', 'lưu lỗi: địa chỉ còn để sửa');
  await p.click('#cloud-cancel');
});

test('VD-5 (CX-FS-02): email, mã OTP, tên thiết bị, ô xác nhận điều khoản, chẩn đoán, khung đang mở giữ qua load() nền; đổi tài khoản thì bỏ', async () => {
  await go('settings');
  await p.fill('#cloud-email', 'nguoi-hoc@example.test');
  await blur(); await background(2);
  assert.equal(await p.inputValue('#cloud-email'), 'nguoi-hoc@example.test');
  await p.evaluate(() => {
    const o = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => (m && m.type === 'LAC_CLOUD_REQUEST_OTP' ? Promise.resolve({ ok: true, emailMasked: 'n***@example.test' }) : o(m, ...r));
  });
  await p.click('#cloud-send-otp');
  await p.fill('#cloud-otp', '123456');
  await p.fill('#cloud-device-label', 'Máy ở nhà');
  const ack = p.locator('#view-settings label').filter({ hasText: 'Tôi đã đọc điều khoản STUDY4' }).locator('input');
  await ack.check();
  await p.click('#diag-section summary');
  await p.getByRole('button', { name: 'Báo cáo chẩn đoán' }).click();
  await p.waitForSelector('#diag-section pre.json:not([hidden])');
  await blur();
  await background(3);
  await go('now'); await background(); await go('settings'); await background();
  assert.deepEqual([await p.inputValue('#cloud-otp'), await p.inputValue('#cloud-device-label')], ['123456', 'Máy ở nhà']);
  assert.equal(await ack.isChecked(), true);
  assert.equal(await p.locator('#diag-section pre.json').isVisible(), true);
  await account('a');
  await account(null);
  assert.equal(await p.inputValue('#cloud-email'), '', 'email/OTP của lần trước không còn');
  assert.equal(await p.locator('#cloud-otp').count(), 0);
  await p.getByRole('button', { name: 'Đổi máy chủ' }).click();
  await p.fill('#cloud-key', 'sb_publishable_cua_phien_cu');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'cloud-key', 'ô vẫn đang có tiêu điểm khi tài khoản đổi');
  await account('b');
  assert.equal(await p.locator('#cloud-key').count(), 0, 'form máy chủ của phiên trước đóng lại');
  await account(null);
  await p.getByRole('button', { name: 'Đổi máy chủ' }).click();
  assert.equal(await p.inputValue('#cloud-key'), '', 'khoá nháp cũ không còn');
  await p.click('#cloud-cancel');
  await account('REAL');
});

test('VD-6: Kho — form "Thêm kiến thức" và "Lưu nhanh" giữ nội dung đang soạn qua load() nền, blur, chuyển tab; lưu đúng nội dung', async () => {
  await go('knowledge');
  await p.getByRole('button', { name: '+ Thêm', exact: true }).click();
  const form = p.locator('#view-knowledge .card').filter({ hasText: 'Hãy viết bằng lời của bạn' });
  await form.getByLabel('Từ / cụm từ', { exact: true }).fill('draft-word');
  await form.getByLabel('Nghĩa tiếng Việt').fill('nghĩa nháp');
  await p.fill('#k-tags', 'nhap');
  await form.getByLabel('Ghi chú thêm').fill('ghi chú nháp');
  await blur();
  await background(3);
  await go('data'); await background(); await go('knowledge'); await background();
  assert.equal(await form.getByLabel('Từ / cụm từ', { exact: true }).inputValue(), 'draft-word');
  assert.equal(await form.getByLabel('Nghĩa tiếng Việt').inputValue(), 'nghĩa nháp');
  assert.equal(await p.inputValue('#k-tags'), 'nhap');
  await p.click('#k-save');
  await p.waitForSelector('#k-list [data-kid] >> text=draft-word');
  const k = (await b.all('knowledge')).find((x) => x.title === 'draft-word');
  assert.deepEqual([k.fields.meaningVi, k.note, k.tags], ['nghĩa nháp', 'ghi chú nháp', ['nhap']]);
  await p.getByRole('button', { name: '+ Thêm', exact: true }).click();
  assert.equal(await form.getByLabel('Từ / cụm từ', { exact: true }).inputValue(), '', 'form mới trống');
  await form.getByRole('button', { name: 'Đóng' }).click();
  await p.click('#k-quick');
  await p.fill('#qc-term', 'mục-thật');
  await p.click('#qc-save');
  await p.waitForSelector('#qc-dup .card');
  await blur(); await background(2);
  assert.equal(await p.inputValue('#qc-term'), 'mục-thật');
  assert.equal(await p.locator('#qc-dup .card').count(), 1, 'cảnh báo trùng còn hiện sau load() nền');
  await p.locator('#qc-card').getByRole('button', { name: 'Đóng' }).click();
});

test('VD-7: nút trong Dữ liệu / Cài đặt / Kho không bị gỡ khi load() nền không đổi gì; dữ liệu đổi thì danh sách vẫn được làm mới', async () => {
  for (const [v, sel] of [['data', '#export-csv'], ['data', '#view-data #backup-card .btn.primary'], ['settings', '#k-settings input'], ['settings', '#diag-section .btn'], ['knowledge', '#k-quick'], ['knowledge', '#k-list .qitem .btn']]) {
    await go(v);
    await background();
    if (sel.startsWith('#diag-section') && !(await p.locator(sel).first().isVisible())) await p.click('#diag-section summary');
    await p.evaluate((s) => { window.__node = document.querySelector(s); window.__node.focus(); }, sel);
    await background(2);
    assert.deepEqual(await p.evaluate((s) => [window.__node.isConnected, document.querySelector(s) === window.__node, document.activeElement === window.__node], sel), [true, true, true], `${v} ${sel}`);
  }
  await go('knowledge');
  await b.swEval(async () => {
    const db = self.__LAC_SW__.db;
    const k = (await db.getAll('knowledge')).find((x) => x.title === 'draft-word');
    await db.write([{ type: 'put', store: 'knowledge', value: { ...k, note: 'sửa từ nơi khác', tags: ['moi'] } }]);
  });
  await background();
  assert.equal(await p.locator('#k-list [data-kid]').filter({ hasText: 'draft-word' }).filter({ hasText: 'sửa từ nơi khác' }).count(), 1);
  await p.locator('#k-list [data-kid]').filter({ hasText: 'draft-word' }).getByRole('button', { name: 'Sửa' }).click();
  assert.equal(await p.inputValue('#k-tags'), 'moi', 'nút Sửa dùng bản mới nhất (thẻ không hiện trong danh sách)');
  await p.locator('#view-knowledge .card').filter({ hasText: 'Hãy viết bằng lời của bạn' }).getByRole('button', { name: 'Đóng' }).click();
});

test('VD-8: tab "Hiện tại" (Review Mode) — số tự nhập, ghi chú câu cần ôn, số câu sắp thêm giữ qua load() nền; lưu đúng', async () => {
  const page = await b.openStudy4(URL.result(60000001));
  const old = p;
  p = await b.openPanel(page._lacTabId, { width: 400, height: 1200 });
  try {
    await p.waitForSelector('text=Tự nhập kết quả của bạn');
    const add = p.locator('#view-now input[placeholder="Số câu"]');
    await add.fill('7');
    await blur(); await background(2);
    assert.equal(await add.inputValue(), '7');
    await p.getByRole('button', { name: 'Thêm câu cần ôn' }).click();
    const note = p.locator('#view-now .qitem textarea').first();
    await note.waitFor();
    await p.click('text=Tự nhập kết quả của bạn');
    await p.getByLabel('Tổng số câu').fill('10');
    await p.getByLabel('Số câu đúng').fill('8');
    await note.fill('vì nhầm thì');
    await blur();
    await background(2);
    assert.equal(await p.getByLabel('Tổng số câu').isVisible(), true, 'khung tự nhập còn mở');
    assert.deepEqual([await p.getByLabel('Tổng số câu').inputValue(), await p.getByLabel('Số câu đúng').inputValue(), await note.inputValue()], ['10', '8', 'vì nhầm thì']);
    await p.waitForTimeout(1200);
    await background();
    const items = (await b.all('reviewItems')).filter((x) => x.questionNumber === 7);
    assert.deepEqual(items.map((x) => x.note), ['vì nhầm thì'], 'đúng một câu, ghi chú đã lưu');
    assert.equal(await note.inputValue(), 'vì nhầm thì');
    await p.getByRole('button', { name: 'Lưu kết quả tự nhập' }).click();
    await p.waitForSelector('text=Bạn tự nhập');
  } finally { await p.close(); p = old; }
});
