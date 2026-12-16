#!/usr/bin/env node
/*
 * Đóng gói release/lac-copilot-v0.1.zip
 *   lac-copilot-v0.1/
 *     extension/            ← thư mục chọn khi "Load unpacked" (manifest.json ở gốc)
 *     README.md, INSTALL_GUIDE.md, TEST_REPORT.md, ARCHITECTURE.md, DATA_SCHEMA.json,
 *     CHANGELOG.md, KNOWN_LIMITATIONS.md, STUDY4_DOM_PROBE_V1.1.js
 * Trước khi đóng gói: kiểm tra manifest + mọi file tham chiếu tồn tại.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const OUT_DIR = path.join(ROOT, 'release');
const NAME = 'lac-copilot-v0.1';
const DOCS = ['README.md', 'INSTALL_GUIDE.md', 'TEST_REPORT.md', 'ARCHITECTURE.md', 'DATA_SCHEMA.json', 'CHANGELOG.md', 'KNOWN_LIMITATIONS.md', 'STUDY4_DOM_PROBE_V1.1.js'];

const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3 || manifest.version !== '0.1.0') throw new Error('manifest không đúng phiên bản');
const refs = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons)];
for (const cs of manifest.content_scripts) refs.push(...cs.js);
for (const r of refs) if (!fs.existsSync(path.join(EXT, r))) throw new Error('Thiếu file: ' + r);
for (const d of DOCS) if (!fs.existsSync(path.join(ROOT, d))) throw new Error('Thiếu tài liệu: ' + d);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-pack-'));
const stage = path.join(tmp, NAME);
fs.mkdirSync(stage);
fs.cpSync(EXT, path.join(stage, 'extension'), { recursive: true, filter: (src) => !/(^|[\\/])(\.DS_Store|Thumbs\.db)$/.test(src) });
for (const d of DOCS) fs.copyFileSync(path.join(ROOT, d), path.join(stage, d));
fs.mkdirSync(path.join(stage, 'docs'), { recursive: true });
const shots = path.join(ROOT, 'docs', 'screenshots');
if (fs.existsSync(shots)) fs.cpSync(shots, path.join(stage, 'docs', 'screenshots'), { recursive: true });

fs.mkdirSync(OUT_DIR, { recursive: true });
const zipPath = path.join(OUT_DIR, NAME + '.zip');
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
// -X: bỏ thuộc tính hệ thống; -D: không ghi mục thư mục riêng; thứ tự file ổn định
execFileSync('zip', ['-r', '-X', '-9', zipPath, NAME], { cwd: tmp, stdio: 'ignore' });
fs.rmSync(tmp, { recursive: true, force: true });
const size = fs.statSync(zipPath).size;
console.log(`Đã tạo ${path.relative(ROOT, zipPath)} (${(size / 1024).toFixed(1)} KB)`);
