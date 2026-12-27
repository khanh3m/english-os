// Dựng english-os-v4.1-notify-lac.html = bản dựng V4.0 + trang Thông báo (email). Không sửa V3.6–V4.0.
//   node frontend/build-v41.mjs          → bản connected     node frontend/build-v41.mjs --demo → bản demo (mở bằng file://)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as v40 from './build-v40.mjs';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
export const OUT = path.join(ROOT, 'english-os-v4.1-notify-lac.html');
export const OUT_DEMO = path.join(ROOT, 'docs', 'mvp', 'demo', 'english-os-v4.1-demo-lac.html');
export const MARK_CSS = '/* ===== V4.1 CSS (v41.css) ===== */';
export const MARK_JS = '/* ===== V4.1 JS (v41.js) ===== */';

export function replacements({ demo = false } = {}) {
  const rd = (f) => fs.readFileSync(path.join(ROOT, 'frontend', 'src', f), 'utf8');
  const js = rd('v41.js') + (demo ? '\n' + rd('v41-demo.js') : ''), css = rd('v41.css');
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new Error('mã nhúng không được chứa thẻ đóng');
  return [
    demo ? ['<title>English OS V4.0 — Bản demo (dữ liệu thử)</title>', '<title>English OS V4.1 — Bản demo (dữ liệu thử)</title>'] : ['<title>English OS V4.0 — Learn with LAC (Connected)</title>', '<title>English OS V4.1 — Learn with LAC (Connected)</title>'],
    ['<small>KHÔNG GIAN HỌC · V4.0</small>', '<small>KHÔNG GIAN HỌC · V4.1</small>'],
    ['<button data-page="history">', '<button data-page="notify">✉︎　Thông báo</button><button data-page="history">'],
    demo ? ['● V4.0 Demo<br>', '● V4.1 Demo<br>'] : ['● V4.0 Connected<br>', '● V4.1 Connected<br>'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}
export function build(o = {}) {
  let html = v40.build(o);
  for (const [a, b] of replacements(o)) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`chuỗi gốc xuất hiện ${n} lần: ${a.slice(0, 60)}`);
    html = html.replace(a, () => b);
  }
  return html;
}
export function unbuild(html, o = {}) {
  for (const [a, b] of replacements(o).reverse()) html = html.replace(b, () => a);
  return html;
}
if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const demo = process.argv.includes('--demo'), out = demo ? OUT_DEMO : OUT, html = build({ demo });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`${path.relative(ROOT, out)} ${Buffer.byteLength(html)} byte · sha256 ${crypto.createHash('sha256').update(html).digest('hex')}`);
}
