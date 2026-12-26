'use strict';
/* Kiểm tra tĩnh: manifest tối thiểu quyền, không có API mạng / cookie / phím / đọc giá trị input, baseline không đổi. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EXT, ROOT } = require('../helpers/env.js');

const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}
const files = walk(path.join(EXT, 'src')).filter((f) => /\.(js|html)$/.test(f));
const src = (f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const rel = (f) => path.relative(EXT, f);

test('manifest: MV3 hợp lệ, phiên bản 0.5.0, mọi file tham chiếu tồn tại', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'LAC AI Copilot');
  assert.equal(manifest.version, '0.5.0');
  assert.equal(require('../../extension/src/shared/constants.js').EXTENSION_VERSION, manifest.version, 'hằng số phiên bản khớp manifest');
  const refs = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon || {})];
  for (const cs of manifest.content_scripts) refs.push(...cs.js, ...(cs.css || []));
  for (const r of refs) assert.ok(fs.existsSync(path.join(EXT, r)), r);
  // service worker importScripts
  const sw = fs.readFileSync(path.join(EXT, manifest.background.service_worker), 'utf8');
  const imports = [...sw.matchAll(/'(\.\.?\/[^']+\.js)'/g)].map((m) => m[1]);
  assert.ok(imports.length >= 10);
  for (const i of imports) assert.ok(fs.existsSync(path.join(EXT, path.dirname(manifest.background.service_worker), i)), i);
  // side panel scripts
  const html = fs.readFileSync(path.join(EXT, manifest.side_panel.default_path), 'utf8');
  for (const m of html.matchAll(/src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(EXT, path.dirname(manifest.side_panel.default_path), m[1])), m[1]);
  assert.ok(!/<script>[^<]/.test(html), 'không có inline script (CSP)');
});

test('manifest: quyền tối thiểu, phạm vi URL giới hạn, CSP chỉ cho phép máy chủ đồng bộ (v0.3.0)', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['alarms', 'sidePanel', 'storage']);
  // Không có quyền host bắt buộc: máy chủ đồng bộ là quyền TUỲ CHỌN, người dùng cấp khi tự bật đồng bộ.
  assert.equal(manifest.host_permissions, undefined);
  // Gói phát hành (LAC_EXT_DIR) không có hai địa chỉ của stack thử.
  const devHosts = process.env.LAC_EXT_DIR ? [] : ['http://127.0.0.1:54321', 'http://localhost:54321'];
  assert.deepEqual([...manifest.optional_host_permissions].sort(), [...devHosts.map((h) => h + '/*'), 'https://*.supabase.co/*']);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  for (const cs of manifest.content_scripts) {
    assert.deepEqual(cs.matches.sort(), ['https://study4.com/tests/*', 'https://www.study4.com/tests/*']);
    assert.equal(cs.all_frames, false);
  }
  const csp = manifest.content_security_policy.extension_pages;
  const connect = /connect-src ([^;]+)/.exec(csp)[1].trim().split(/\s+/).sort();
  assert.deepEqual(connect, ["'self'", ...devHosts, 'https://*.supabase.co']);
  assert.ok(!/study4/i.test(csp), 'không bao giờ kết nối tới STUDY4');
  assert.match(csp, /script-src 'self'/);
});

// v0.3.0: CHỈ hai module của service worker được gọi mạng (fetch) — authClient (Supabase Auth) và apiClient (eos-api).
const NETWORK_MODULES = ['src/background/authClient.js', 'src/background/apiClient.js'];

test('mã nguồn: chỉ authClient/apiClient gọi mạng; không đọc cookie/localStorage, không eval', () => {
  const banned = [/XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /document\.cookie/, /\blocalStorage\b/, /\bsessionStorage\b/, /\beval\s*\(/, /new Function\s*\(/, /chrome\.cookies/, /importScripts\(\s*['"]https?:/];
  for (const f of files) {
    const s = src(f);
    for (const re of banned) assert.ok(!re.test(s), `${rel(f)} chứa ${re}`);
    if (!NETWORK_MODULES.includes(rel(f).replace(/\\/g, '/'))) assert.ok(!/\bfetch\s*\(/.test(s), `${rel(f)} gọi fetch`);
  }
  // Mạng chỉ chạy trong service worker: content script và side panel không import các module mạng.
  for (const cs of manifest.content_scripts) for (const j of cs.js) assert.ok(!NETWORK_MODULES.includes(j), j);
  const html = fs.readFileSync(path.join(EXT, manifest.side_panel.default_path), 'utf8');
  assert.ok(!/authClient|apiClient|cloudSync/.test(html), 'side panel không nạp module mạng');
  for (const m of NETWORK_MODULES) {
    const s = fs.readFileSync(path.join(EXT, m), 'utf8');
    assert.match(s, /credentials: 'omit'/, `${m}: không gửi cookie`);
    assert.ok(!/console\.(log|info|debug)/.test(s), `${m}: không ghi log`);
    assert.ok(!/[?&](access_token|token)=/.test(s), `${m}: không đặt token trong URL`);
  }
});

test('token chỉ nằm trong IndexedDB riêng của service worker (không ở chrome.storage mà content script đọc được)', () => {
  const ac = src(path.join(EXT, 'src/background/authClient.js'));
  assert.ok(!/chrome\.storage/.test(ac));
  assert.ok(!/chrome\.storage/.test(src(path.join(EXT, 'src/background/authStore.js'))));
  assert.ok(!/chrome\.storage/.test(src(path.join(EXT, 'src/background/cloudSync.js'))));
  const content = files.filter((f) => /src[\\/]content[\\/]/.test(f));
  for (const f of content) assert.ok(!/lac-auth|indexedDB/.test(src(f)), `${rel(f)} không chạm IndexedDB/lac-auth`);
});

test('content script: không đọc phím người dùng gõ, không đọc giá trị input (trừ time_limit), không dùng innerHTML để đọc', () => {
  const content = files.filter((f) => /src[\\/](content|shared)[\\/]/.test(f));
  for (const f of content) {
    const s = src(f);
    assert.ok(!/\b(e|ev|evt|event)\.(key|code|keyCode|which|charCode)\b/.test(s), `${rel(f)} đọc phím`);
    assert.ok(!/addEventListener\(\s*['"](keyup|keypress|input|beforeinput)['"]/.test(s), `${rel(f)} lắng nghe nội dung gõ`);
    const valueReads = s.match(/\.value\b(?!\s*=)/g) || [];
    assert.equal(valueReads.length, 0, `${rel(f)} đọc .value`);
    const attrValue = s.match(/getAttribute\(\s*['"]value['"]\s*\)/g) || [];
    if (attrValue.length) assert.match(rel(f), /pageMonitor\.js$/, 'chỉ pageMonitor đọc time_limit');
    assert.ok(attrValue.length <= 1);
    assert.ok(!/\.(innerHTML|outerHTML)\b(?!\s*=)/.test(s), `${rel(f)} đọc innerHTML`);
    assert.ok(!/\.(click|submit|requestSubmit)\(\)/.test(s), `${rel(f)} tự click/nộp bài`);
    assert.ok(!/\.checked\s*=[^=]/.test(s), `${rel(f)} tự sửa radio`);
    assert.ok(!/text-answerkey|answerkey/i.test(s.replace(/doNotRead[\s\S]*?\]/, '')) || /selectorConfig/.test(f), `${rel(f)} đọc đáp án`);
  }
});

test('keydown chỉ được dùng như tín hiệu "có tương tác" (không đọc nội dung phím)', () => {
  const ec = src(path.join(EXT, 'src/content/eventCollector.js'));
  assert.ok(!/\b(e|ev|event)\.(key|code|keyCode|which)\b/.test(ec));
});

test('side panel: chỉ dựng DOM bằng textContent (không innerHTML với dữ liệu)', () => {
  for (const f of files.filter((x) => /sidepanel/.test(x) && x.endsWith('.js'))) {
    const s = src(f);
    const m = s.match(/innerHTML\s*=\s*([^;]+)/g) || [];
    for (const x of m) assert.match(x, /innerHTML\s*=\s*(''|""|`<style>\$\{LAC\.LacArt\.css\}<\/style>\$\{LAC\.LacArt\.svg\}`)/, `${rel(f)}: ${x}`);
  }
});

const BASELINE_SHA256 = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';

test('ảnh LAC trong extension được trích từ đúng baseline V3.6 (sha256 ghi trong lacArt.js)', () => {
  const art = require('../../extension/src/shared/lacArt.js');
  assert.equal(art.baselineSha256, BASELINE_SHA256);
});

// File baseline nằm ngoài thư mục lac-copilot (gốc repo) nên KHÔNG có trong gói source.
// Khi chạy từ gói source: đặt LAC_BASELINE_FILE=<đường dẫn tới english-os-v3.6-animated-lac.html>
// hoặc chép file đó vào thư mục cha. Không tìm thấy file → test bị BỎ QUA (skipped), không tính là đạt.
const baselineFile = process.env.LAC_BASELINE_FILE || path.join(ROOT, '..', 'english-os-v3.6-animated-lac.html');
const baselineSkip = fs.existsSync(baselineFile)
  ? false
  : `không tìm thấy ${path.basename(baselineFile)} — đặt LAC_BASELINE_FILE để kiểm tra (xem TESTING.md)`;

test('baseline ENGLISH OS V3.6 không bị chỉnh sửa (sha256 khớp)', { skip: baselineSkip }, () => {
  const h = crypto.createHash('sha256').update(fs.readFileSync(baselineFile)).digest('hex');
  assert.equal(h, BASELINE_SHA256);
});

test('không có tài nguyên âm thanh trong extension', () => {
  const all = walk(EXT);
  assert.ok(!all.some((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f)));
  for (const f of files) assert.ok(!/new Audio\(|\.play\(\)/.test(src(f)), rel(f));
});
