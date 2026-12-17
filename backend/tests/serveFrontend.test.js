// Phase 5B — hồi quy: `node backend/scripts/serve-frontend.mjs` thoát im lặng trên Windows (máy nghiệm thu, 2026-12-17).
// Nguyên nhân: (1) điều kiện "chạy trực tiếp" so import.meta.url với `file://${argv[1]}` (Windows: "file://C:\..." ≠ "file:///C:/...");
// (2) ROOT tính từ URL.pathname ("/C:/...") → "\C:\..." trên Windows. Không cần stack (Docker): chỉ Node + mạng loopback.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../scripts/serve-frontend.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/serve-frontend.mjs', import.meta.url));

test('SF1 isMain: Windows — đường dẫn argv dạng C:\\... (kể cả khác hoa/thường ổ đĩa) được nhận là chạy trực tiếp', () => {
  const self = 'C:\\Users\\Admin\\Downloads\\h\\english-os-v3.7-connected\\backend\\scripts\\serve-frontend.mjs';
  assert.equal(isMain(self, self, 'win32'), true);
  assert.equal(isMain(self, 'c:\\users\\admin\\downloads\\h\\english-os-v3.7-connected\\backend\\scripts\\serve-frontend.mjs', 'win32'), true);
  assert.equal(isMain(self, 'C:\\Users\\Admin\\Downloads\\h\\english-os-v3.7-connected\\backend\\scripts\\other.mjs', 'win32'), false);
  assert.equal(isMain(self, undefined, 'win32'), false);
  // Điều kiện cũ luôn sai trên Windows (tái hiện lỗi):
  const url = pathToFileURL(self, { windows: true }).href;
  assert.notEqual(url, `file://${self}`);
});

test('SF2 isMain: POSIX — đúng khi chạy trực tiếp, sai khi được import', () => {
  assert.equal(isMain('/repo/backend/scripts/serve-frontend.mjs', '/repo/backend/scripts/serve-frontend.mjs', 'linux'), true);
  assert.equal(isMain('/repo/backend/scripts/serve-frontend.mjs', '/repo/backend/node_modules/.bin/node-test', 'linux'), false);
  assert.equal(isMain(), false, 'khi test import module, máy chủ không tự khởi động');
});

test('SF3 ROOT trên Windows tính bằng fileURLToPath ra đúng thư mục gói (không còn "\\C:\\...")', () => {
  const u = 'file:///C:/Users/Admin/Downloads/h/english-os-v3.7-connected/backend/scripts/serve-frontend.mjs';
  const root = path.win32.resolve(path.win32.dirname(fileURLToPath(u, { windows: true })), '..', '..');
  assert.equal(root, 'C:\\Users\\Admin\\Downloads\\h\\english-os-v3.7-connected');
  const old = path.win32.resolve(path.win32.dirname(new URL(u).pathname), '..', '..');
  assert.match(old, /^\\C:\\/, 'tái hiện: cách cũ cho đường dẫn sai');
});

test('SF4 chạy thật `node backend/scripts/serve-frontend.mjs`: in địa chỉ, phục vụ V3.7 trên 127.0.0.1', async () => {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [SCRIPT], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const line = await new Promise((resolve, reject) => {
      let out = '';
      const t = setTimeout(() => reject(new Error('máy chủ không in địa chỉ trong 5 giây: ' + out)), 5000);
      child.stdout.on('data', (d) => { out += d; if (out.includes('ENGLISH OS V3.7:')) { clearTimeout(t); resolve(out); } });
      child.on('exit', (c) => { clearTimeout(t); reject(new Error('tiến trình thoát sớm, mã ' + c + ': ' + out)); });
    });
    assert.match(line, new RegExp(`http://localhost:${port}`));
    const r = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /ENGLISH OS/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/v3.6`)).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/package.json`)).status, 404);
  } finally {
    child.kill();
  }
});
