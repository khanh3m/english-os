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

test('manifest: MV3 hợp lệ, phiên bản 0.2.0, mọi file tham chiếu tồn tại', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'LAC AI Copilot');
  assert.equal(manifest.version, '0.2.0');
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

test('manifest: quyền tối thiểu, phạm vi URL giới hạn, CSP chặn kết nối mạng', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['sidePanel', 'storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_permissions, undefined);
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  for (const cs of manifest.content_scripts) {
    assert.deepEqual(cs.matches.sort(), ['https://study4.com/tests/*', 'https://www.study4.com/tests/*']);
    assert.equal(cs.all_frames, false);
  }
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
});

test('mã nguồn: không gọi mạng, không đọc cookie/localStorage, không eval', () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /document\.cookie/, /\blocalStorage\b/, /\bsessionStorage\b/, /\beval\s*\(/, /new Function\s*\(/, /chrome\.cookies/, /importScripts\(\s*['"]https?:/];
  for (const f of files) {
    const s = src(f);
    for (const re of banned) assert.ok(!re.test(s), `${rel(f)} chứa ${re}`);
  }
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
