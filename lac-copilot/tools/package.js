#!/usr/bin/env node
/*
 * Đóng gói 2 gói riêng (v0.1.1; v0.3.0 thêm thư mục phase5/ với tài liệu Phase 5 trong bản cài):
 *
 *  release/lac-copilot-v<ver>-install.zip   — BẢN CÀI cho người dùng
 *    lac-copilot-v<ver>/
 *      extension/                ← thư mục chọn khi "Load unpacked" (manifest.json ở gốc)
 *      README.md, INSTALL_GUIDE.md, KNOWN_LIMITATIONS.md, CHANGELOG.md, DATA_SCHEMA.json, ...
 *      docs/screenshots/
 *
 *  release/lac-copilot-v<ver>-source.zip    — TOÀN BỘ MÃ NGUỒN để chạy lại mọi bài test
 *    lac-copilot-v<ver>-source/
 *      package.json, package-lock.json, .nvmrc, extension/, tests/ (unit, dom, e2e, helpers, fixtures + generator),
 *      tools/, docs/, mọi tài liệu (.md), DATA_SCHEMA.json, STUDY4_DOM_PROBE_V1.1.js
 *    (không có node_modules/ và release/ — cài lại bằng `npm ci`, xem TESTING.md)
 *
 * Trước khi đóng gói: kiểm tra manifest + mọi file tham chiếu tồn tại + phiên bản khớp nhau.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const OUT_DIR = path.join(ROOT, 'release');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const C = require('../extension/src/shared/constants.js');
const VER = manifest.version;

const INSTALL_DOCS = [
  'README.md',
  'INSTALL_GUIDE.md',
  'TEST_REPORT.md',
  'ACCEPTANCE_FIX_REPORT.md',
  'ARCHITECTURE.md',
  'DATA_SCHEMA.json',
  'CHANGELOG.md',
  'KNOWN_LIMITATIONS.md',
  'STUDY4_DOM_PROBE_V1.1.js',
  // Phase 3 (v0.2.0)
  'PHASE3_PREFLIGHT_REPORT.md',
  'PHASE3_ACCEPTANCE_REPORT.md',
  'REAL_WORLD_TEST_CHECKLIST.md',
  'STUDY4_COMPATIBILITY_MATRIX.md',
  'PERFORMANCE_REPORT.md',
  'SECURITY_PRIVACY_REPORT.md',
  'BACKEND_INTEGRATION_CONTRACT.md',
];
// Phase 5 (v0.3.0): tài liệu ở ../docs/phase5 → thư mục phase5/ trong bản cài.
const PHASE5_DIR = path.resolve(ROOT, '..', 'docs', 'phase5');
const PHASE5_DOCS = [
  'INSTALL_GUIDE.md', 'CHANGELOG.md', 'KNOWN_LIMITATIONS.md', 'PHASE5_REAL_WORLD_CHECKLIST.md', 'SYNC_ARCHITECTURE.md',
  'SYNC_CONFLICT_MODEL.md', 'AUTHENTICATION_GUIDE.md', 'PHASE5_SECURITY_REPORT.md', 'PHASE5_TEST_REPORT.md', 'SUPABASE_SETUP_GUIDE.md',
];
// Thành phần BẮT BUỘC của gói source (để chạy lại test) — thiếu là dừng.
const SOURCE_REQUIRED = [
  'package.json',
  'package-lock.json',
  '.nvmrc',
  'TESTING.md',
  'extension/manifest.json',
  'tests/unit',
  'tests/dom',
  'tests/e2e',
  'tests/helpers',
  'tests/fixtures/generate.js',
  'tests/fixtures/generate-sample-import.js',
  'tests/fixtures/fixtures.json',
  'tools/build-schema.js',
  'tools/package.js',
  ...INSTALL_DOCS,
];
const SOURCE_EXCLUDE = /(^|[\\/])(node_modules|release|\.git|\.DS_Store|Thumbs\.db|coverage|test-results|playwright-report)([\\/]|$)/;

// ------------------------------------------------------------------ kiểm tra
if (manifest.manifest_version !== 3) throw new Error('manifest không phải MV3');
if (VER !== C.EXTENSION_VERSION || VER !== pkg.version) throw new Error(`phiên bản lệch: manifest ${VER}, constants ${C.EXTENSION_VERSION}, package.json ${pkg.version}`);
const refs = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons)];
for (const cs of manifest.content_scripts) refs.push(...cs.js);
for (const r of refs) if (!fs.existsSync(path.join(EXT, r))) throw new Error('Thiếu file: ' + r);
for (const d of SOURCE_REQUIRED) if (!fs.existsSync(path.join(ROOT, d))) throw new Error('Thiếu thành phần gói source: ' + d);
for (const d of PHASE5_DOCS) if (!fs.existsSync(path.join(PHASE5_DIR, d))) throw new Error('Thiếu tài liệu Phase 5: ' + d);
if (!pkg.devDependencies || !pkg.devDependencies.playwright) throw new Error('package.json thiếu devDependency playwright (E2E)');

function zipDir(tmp, name, out) {
  if (fs.existsSync(out)) fs.unlinkSync(out);
  // -X: bỏ thuộc tính hệ thống; thứ tự file ổn định
  execFileSync('zip', ['-r', '-X', '-9', out, name], { cwd: tmp, stdio: 'ignore' });
  return fs.statSync(out).size;
}

fs.mkdirSync(OUT_DIR, { recursive: true });

// ------------------------------------------------------------------ 1. bản cài
{
  const NAME = `lac-copilot-v${VER}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-pack-'));
  const stage = path.join(tmp, NAME);
  fs.mkdirSync(stage);
  fs.cpSync(EXT, path.join(stage, 'extension'), { recursive: true, filter: (src) => !/(^|[\\/])(\.DS_Store|Thumbs\.db)$/.test(src) });
  for (const d of INSTALL_DOCS) fs.copyFileSync(path.join(ROOT, d), path.join(stage, d));
  fs.mkdirSync(path.join(stage, 'phase5'));
  for (const d of PHASE5_DOCS) fs.copyFileSync(path.join(PHASE5_DIR, d), path.join(stage, 'phase5', d));
  const shots = path.join(ROOT, 'docs', 'screenshots');
  if (fs.existsSync(shots)) fs.cpSync(shots, path.join(stage, 'docs', 'screenshots'), { recursive: true });
  const out = path.join(OUT_DIR, `${NAME}-install.zip`);
  const size = zipDir(tmp, NAME, out);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Đã tạo ${path.relative(ROOT, out)} (${(size / 1024).toFixed(1)} KB)`);
}

// ------------------------------------------------------------------ 2. mã nguồn + bộ test
{
  const NAME = `lac-copilot-v${VER}-source`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-pack-'));
  const stage = path.join(tmp, NAME);
  fs.cpSync(ROOT, stage, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(ROOT, src);
      return rel === '' || !SOURCE_EXCLUDE.test(rel);
    },
  });
  const out = path.join(OUT_DIR, `${NAME}.zip`);
  const size = zipDir(tmp, NAME, out);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Đã tạo ${path.relative(ROOT, out)} (${(size / 1024).toFixed(1)} KB)`);
}
