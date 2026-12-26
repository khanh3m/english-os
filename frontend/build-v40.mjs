// Dựng english-os-v4.0-mvp-lac.html = bản dựng V3.9 + Nghe & nhắc lại + LAC Coach theo luật. Không sửa V3.6–V3.9.
//   node frontend/build-v40.mjs          → bản connected     node frontend/build-v40.mjs --demo → bản demo (mở bằng file://)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as v39 from './build-v39.mjs';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
export const OUT = path.join(ROOT, 'english-os-v4.0-mvp-lac.html');
export const OUT_DEMO = path.join(ROOT, 'docs', 'mvp', 'demo', 'english-os-v4.0-demo-lac.html');
export const MARK_CSS = '/* ===== V4.0 MVP CSS (v40.css) ===== */';
export const MARK_JS = '/* ===== V4.0 MVP JS (practice-core.js + v40.js) ===== */';

export function replacements({ demo = false } = {}) {
  const rd = (f) => fs.readFileSync(path.join(ROOT, 'frontend', 'src', f), 'utf8');
  const js = rd('practice-core.js') + '\n' + rd('v40.js'), css = rd('v40.css');
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new Error('mã nhúng không được chứa thẻ đóng');
  return [
    demo ? ['<title>English OS V3.9 — Bản demo (dữ liệu thử)</title>', '<title>English OS V4.0 — Bản demo (dữ liệu thử)</title>'] : ['<title>English OS V3.9 — Learn with LAC (Connected)</title>', '<title>English OS V4.0 — Learn with LAC (Connected)</title>'],
    ['<small>KHÔNG GIAN HỌC · V3.9</small>', '<small>KHÔNG GIAN HỌC · V4.0</small>'],
    ['<button data-page="skills">', '<button data-page="listen">🎧︎　Nghe & nhắc lại</button><button data-page="skills">'],
    demo ? ['● V3.9 Demo<br>', '● V4.0 Demo<br>'] : ['● V3.9 Connected<br>', '● V4.0 Connected<br>'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}
export function build(o = {}) {
  let html = v39.build(o);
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
