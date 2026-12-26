// Dựng english-os-v3.9-connected-lac.html (Phase 08 · P8-WP2) = bản dựng V3.8 + lớp Daily Discovery.
// Không sửa V3.6–V3.8 hay các bản dựng cũ. Mỗi chuỗi gốc phải xuất hiện đúng 1 lần; đảo ngược ra ĐÚNG từng byte V3.8 (rồi V3.6) — test FE9-1.
//   node frontend/build-v39.mjs          → bản connected (danh sách mẫu nhúng, nguồn thật TẮT)
//   node frontend/build-v39.mjs --demo   → bản demo độc lập, mở trực tiếp bằng file://, có bảng xem thử trạng thái
// Bản bật nguồn thật ({ remote: true }) chỉ dựng được từ mã test; CLI không có cờ này. Kích hoạt cần PO duyệt sau WP1c.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as v38 from './build-v38.mjs';
import { canonicalUrl, itemId } from '../daily/src/util.js';
import { publicItem } from '../daily/src/pipeline.js';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
export const OUT = path.join(ROOT, 'english-os-v3.9-connected-lac.html');
export const OUT_DEMO = path.join(ROOT, 'docs', 'phase8', 'wp2-demo', 'english-os-v3.9-demo-lac.html');
export const MARK_CSS = '/* ===== V3.9 Daily Discovery CSS (v39.css) ===== */';
export const MARK_JS = '/* ===== V3.9 Daily Discovery JS (daily-core.js + dữ liệu mẫu + v39.js) ===== */';
export const REMOTE_OFF = 'const D39_CONFIG = { remoteEnabled: false,';

/** Dữ liệu nhúng: danh sách thật 26/12/2026 (chỉ tiêu đề + link, PO đã duyệt D26) và 71 bài bền vững. */
export function data() {
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const cfg = rd('daily/config/sources.json'), rules = rd('daily/config/rules.json'), ever = rd('daily/config/evergreen.json'), list = rd('docs/phase8/samples/daily-2026-12-26.json');
  const src = new Map(cfg.sources.filter((s) => s.enabled).map((s) => [s.id, s]));
  const items = (Array.isArray(ever) ? ever : ever.items).filter((e) => src.has(e.source));
  return {
    sources: Object.fromEntries([...src.values()].map((s) => [s.id, { name: s.name, license: s.license, domains: s.domains }])),
    lists: [list],
    evergreen: items.map((e) => { const { expiresAt, ...i } = publicItem({ id: itemId(canonicalUrl(e.url)), publishedAt: null, ...e, evergreen: true }, src.get(e.source), rules, list.date); return i; }),
  };
}
export function replacements({ demo = false, remote = false } = {}) {
  const rd = (f) => fs.readFileSync(path.join(ROOT, 'frontend', 'src', f), 'utf8');
  let ui = rd('v39.js');
  if (ui.split(REMOTE_OFF).length !== 2) throw new Error('không thấy công tắc nguồn thật');
  if (remote) ui = ui.replace(REMOTE_OFF, 'const D39_CONFIG = { remoteEnabled: true,');
  const js = [rd('daily-core.js'), `const D39_DATA = ${JSON.stringify(data()).replace(/</g, '\\u003c')};`, ui, demo ? rd('v39-demo.js') : ''].join('\n'), css = rd('v39.css');
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new Error('mã nhúng không được chứa thẻ đóng');
  return [
    demo ? ['<title>English OS V3.8 — Bản demo (dữ liệu minh hoạ)</title>', '<title>English OS V3.9 — Bản demo (dữ liệu thử)</title>'] : ['<title>English OS V3.8 — Learn with LAC (Connected)</title>', '<title>English OS V3.9 — Learn with LAC (Connected)</title>'],
    ['<small>KHÔNG GIAN HỌC · V3.8</small>', '<small>KHÔNG GIAN HỌC · V3.9</small>'],
    demo ? ['● V3.8 Demo<br>', '● V3.9 Demo<br>'] : ['● V3.8 Connected<br>', '● V3.9 Connected<br>'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}
export function build(o = {}) {
  let html = v38.build({ demo: !!o.demo });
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
