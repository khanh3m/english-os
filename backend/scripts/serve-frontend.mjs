// Máy chủ tĩnh CỤC BỘ cho trang ENGLISH OS V3.7 (http://localhost:8787). Không mở bằng file://: trình duyệt cần một origin
// thật để gọi Supabase Auth / eos-api (CORS cho phép http://localhost:8787 — xem EOS_ALLOWED_ORIGINS).
// Chỉ lắng nghe 127.0.0.1. Chỉ phục vụ đúng 2 file HTML ở gốc repo; không liệt kê thư mục, không phục vụ file khác.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Phase 5B: dùng fileURLToPath — `new URL(...).pathname` trên Windows cho "/C:/..." → ROOT sai ("\\C:\\...").
const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..', '..');
const FILES = {
  '/': 'english-os-v3.7-connected-lac.html',
  '/index.html': 'english-os-v3.7-connected-lac.html',
  '/english-os-v3.7-connected-lac.html': 'english-os-v3.7-connected-lac.html',
  '/v3.6': 'english-os-v3.6-animated-lac.html',
  // WP8: V3.8 Connected Dashboard (V3.7 vẫn ở "/" để không đổi hành vi cũ) + bản demo độc lập (dữ liệu minh hoạ, không gọi mạng).
  '/v3.8': 'english-os-v3.8-connected-lac.html',
  '/english-os-v3.8-connected-lac.html': 'english-os-v3.8-connected-lac.html',
  '/v3.8-demo': 'docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html',
  // P8-WP2: V3.9 Daily Discovery. CSP giữ nguyên: connect-src KHÔNG có nguồn Daily thật cho tới khi PO duyệt kích hoạt.
  '/v3.9': 'english-os-v3.9-connected-lac.html',
  '/english-os-v3.9-connected-lac.html': 'english-os-v3.9-connected-lac.html',
  '/v3.9-demo': 'docs/phase8/wp2-demo/english-os-v3.9-demo-lac.html',
  // MVP: V4.0 = V3.9 + Nghe & nhắc lại + LAC Coach theo luật.
  '/v4.0': 'english-os-v4.0-mvp-lac.html',
  '/english-os-v4.0-mvp-lac.html': 'english-os-v4.0-mvp-lac.html',
  '/v4.0-demo': 'docs/mvp/demo/english-os-v4.0-demo-lac.html',
  // V4.1 = V4.0 + trang Thông báo (email).
  '/v4.1': 'english-os-v4.1-notify-lac.html',
  '/english-os-v4.1-notify-lac.html': 'english-os-v4.1-notify-lac.html',
  '/v4.1-demo': 'docs/mvp/demo/english-os-v4.1-demo-lac.html',
};
// Chỉ V4.0 trở lên được xin micro (bản ghi ở trong tab) và phát lại blob: của chính nó. Các trang cũ giữ nguyên header.
const MIC = new Set(['/v4.0', '/english-os-v4.0-mvp-lac.html', '/v4.0-demo', '/v4.1', '/english-os-v4.1-notify-lac.html', '/v4.1-demo']);
// Trang dùng script/style nội tuyến (giữ nguyên cấu trúc V3.6) → 'unsafe-inline'; kết nối mạng chỉ tới Supabase / stack cục bộ.
export const CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "connect-src 'self' https://*.supabase.co http://127.0.0.1:54321 http://localhost:54321", "font-src 'self' data:",
  "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
].join('; ');

export function startFrontend({ port = Number(process.env.PORT) || 8787, host = '127.0.0.1' } = {}) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const f = FILES[u.pathname];
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
    // CODEX-QA-05: trình duyệt luôn tự xin /favicon.ico → 404 thành console error (FE2). Trả 204 không nội dung cho riêng đường dẫn
    // này (trang không khai báo icon; không phục vụ thêm file nào). Mọi đường dẫn khác ngoài danh sách vẫn 404.
    if (u.pathname === '/favicon.ico') { res.writeHead(204, { 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' }); return res.end(); }
    if (!f || !fs.existsSync(path.join(ROOT, f))) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy'); }
    const body = fs.readFileSync(path.join(ROOT, f));
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': MIC.has(u.pathname) ? `${CSP}; media-src 'self' blob:` : CSP,
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
      'permissions-policy': `camera=(), microphone=(${MIC.has(u.pathname) ? 'self' : ''}), geolocation=()`,
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://localhost:${port}`, close: () => new Promise((r) => server.close(r)) }));
  });
}

/** Chạy trực tiếp (`node backend/scripts/serve-frontend.mjs`) hay được import (test)? So đường dẫn hệ điều hành, không so chuỗi URL:
 *  Phase 5B — trên Windows `file://${argv[1]}` = "file://C:\\..." không bao giờ bằng import.meta.url = "file:///C:/..." → máy chủ không khởi động. */
export function isMain(selfPath = SELF, argv1 = process.argv[1], platform = process.platform) {
  if (!argv1) return false;
  const p = platform === 'win32' ? path.win32 : path.posix;
  const a = p.resolve(selfPath);
  const b = p.resolve(argv1);
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

if (isMain()) {
  const s = await startFrontend();
  console.log(`ENGLISH OS V3.7: ${s.url}  · V3.8 Connected: ${s.url}/v3.8  · V3.8 demo: ${s.url}/v3.8-demo  · V3.9 Daily: ${s.url}/v3.9  · V3.9 demo: ${s.url}/v3.9-demo  · V4.0 MVP: ${s.url}/v4.0  · V4.0 demo: ${s.url}/v4.0-demo  (V3.6 gốc: ${s.url}/v3.6) — Ctrl+C để dừng`);
}
