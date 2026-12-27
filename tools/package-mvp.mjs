// Dựng gói MVP cá nhân cho Windows:  node tools/package-mvp.mjs [--out <thư mục>]
// Gồm trang web V4.0 (mở mặc định) và V4.1 (thông báo email, cần máy chủ có 0018) + máy chủ tĩnh cục bộ, extension 0.4.0-rc1 (đúng file đã duyệt D22), tệp mở nhanh, hướng dẫn, SHA-256.
// Không có khoá, địa chỉ dự án hay dữ liệu cá nhân. Dựng lại trên cùng commit ra cùng SHA-256.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = process.argv.indexOf('--out');
const OUT = path.resolve(at > 0 ? process.argv[at + 1] : path.join(ROOT, 'docs', 'mvp', 'package'));
const NAME = 'ENGLISH_OS_MVP', RC = 'lac-copilot-v0.4.0-rc1-install.zip', RC_SHA = 'b7cd654038babda8b87523821b2de8630ebe309e2856ed9a977094b2b13db6c3';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const rc = fs.readFileSync(path.join(ROOT, 'docs/phase6/release-0.4.0-rc1', RC));
if (sha(rc) !== RC_SHA) throw new Error('gói extension không đúng mã băm đã duyệt');
const web = ['english-os-v3.6-animated-lac.html', 'english-os-v3.7-connected-lac.html', 'english-os-v3.8-connected-lac.html', 'english-os-v3.9-connected-lac.html', 'english-os-v4.0-mvp-lac.html', 'english-os-v4.1-notify-lac.html', 'backend/scripts/serve-frontend.mjs'];
const files = new Map(web.map((f) => ['web/' + f, fs.readFileSync(path.join(ROOT, f))]));
files.set('XEM_THU_KHONG_CAN_CAI.html', fs.readFileSync(path.join(ROOT, 'docs/mvp/demo/english-os-v4.0-demo-lac.html')));
files.set('extension/' + RC, rc);
files.set('HUONG_DAN.md', fs.readFileSync(path.join(ROOT, 'docs/mvp/HUONG_DAN.md')));
files.set('MO_ENGLISH_OS.cmd', Buffer.from(['@echo off', 'cd /d "%~dp0web"', 'where node >nul 2>nul', 'if errorlevel 1 (', '  echo Chua co Node.js. Tai ban LTS tai https://nodejs.org roi mo lai tep nay.', '  pause', '  exit /b 1', ')',
  'start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8787/v4.0"', 'echo ENGLISH OS dang chay. Dong cua so nay de tat.', 'node backend\\scripts\\serve-frontend.mjs', 'pause', ''].join('\r\n')));
files.set('SHA256SUMS.txt', Buffer.from([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([f, b]) => `${sha(b)}  ${f}`).join('\n') + '\n'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-mvp-'));
try {
  const when = new Date('2026-12-26T00:00:00Z'), all = [...files.keys()].map((f) => NAME + '/' + f).sort();
  for (const [f, b] of files) { const p = path.join(tmp, NAME, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); fs.chmodSync(p, 0o644); fs.utimesSync(p, when, when); }
  fs.mkdirSync(OUT, { recursive: true });
  const out = path.join(OUT, 'english-os-mvp-rc2.zip');
  fs.rmSync(out, { force: true });
  execFileSync('zip', ['-X', '-9', '-D', '-q', out, '-@'], { cwd: tmp, input: all.join('\n') + '\n', env: { ...process.env, TZ: 'UTC' } });
  console.log(`${sha(fs.readFileSync(out))}  ${path.basename(out)}  ${files.size} file`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
