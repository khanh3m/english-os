#!/usr/bin/env node
/*
 * R1 — dựng gói ứng viên phát hành:  node tools/release.js --rc 1 [--out <thư mục>]
 *   lac-copilot-v<ver>-rc<n>-install.zip
 *     lac-copilot-v<ver>/extension/      ← mã nguồn từng byte, trừ manifest.json (xem release-manifest.js)
 *     lac-copilot-v<ver>/INSTALL_GUIDE.md
 *     lac-copilot-v<ver>/SHA256SUMS.txt  ← mã băm từng file trong extension/
 * Số rc chỉ nằm ở TÊN FILE: nội dung là đúng thứ sẽ phát hành, để WP7 và R1 dùng cùng một mã băm.
 * Thứ tự file và giờ sửa cố định → dựng lại trên cùng commit và cùng công cụ zip ra cùng SHA-256.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { releaseManifest } = require('./release-manifest.js');

const ROOT = path.resolve(__dirname, '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const rc = arg('--rc');
if (!/^[1-9]\d?$/.test(rc || '')) { console.error('Cần --rc <số>'); process.exit(2); }
const OUT = path.resolve(arg('--out') || path.join(ROOT, 'release'));
const EXT = path.join(ROOT, 'extension');
const src = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const C = require('../extension/src/shared/constants.js');
if (src.version !== C.EXTENSION_VERSION || src.version !== pkg.version) throw new Error('phiên bản lệch giữa manifest, constants, package.json');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const NAME = `lac-copilot-v${src.version}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-rc-'));
try {
  const stage = path.join(tmp, NAME);
  fs.cpSync(EXT, path.join(stage, 'extension'), { recursive: true });
  fs.writeFileSync(path.join(stage, 'extension', 'manifest.json'), JSON.stringify(releaseManifest(src), null, 2) + '\n');
  fs.copyFileSync(path.join(ROOT, 'INSTALL_GUIDE.md'), path.join(stage, 'INSTALL_GUIDE.md'));
  const extFiles = walk(path.join(stage, 'extension')).map((f) => path.relative(stage, f).split(path.sep).join('/')).sort();
  fs.writeFileSync(path.join(stage, 'SHA256SUMS.txt'), extFiles.map((f) => `${sha(fs.readFileSync(path.join(stage, f)))}  ${f}`).join('\n') + '\n');
  const when = new Date('2026-12-26T00:00:00Z');
  const all = walk(stage).map((f) => path.relative(tmp, f)).sort();
  for (const f of all) { fs.chmodSync(path.join(tmp, f), 0o644); fs.utimesSync(path.join(tmp, f), when, when); }
  fs.mkdirSync(OUT, { recursive: true });
  const out = path.join(OUT, `${NAME}-rc${rc}-install.zip`);
  fs.rmSync(out, { force: true });
  execFileSync('zip', ['-X', '-9', '-D', '-q', out, '-@'], { cwd: tmp, input: all.join('\n') + '\n', env: { ...process.env, TZ: 'UTC' } });
  console.log(`${sha(fs.readFileSync(out))}  ${path.basename(out)}  (${extFiles.length} file extension)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
