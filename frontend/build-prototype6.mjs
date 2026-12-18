// Dựng prototypes/english-os-phase6-knowledge-prototype-v2.html từ V3.6 (KHÔNG sửa V3.6) + lớp prototype frontend/prototype6/proto.{css,js}.
// WP-UX Phase 6: dữ liệu minh hoạ, không gọi mạng, không AI thật. Cùng cơ chế với build-v37.mjs:
// chỉ áp các thay thế liệt kê dưới đây; mỗi chuỗi gốc phải xuất hiện đúng 1 lần (nếu không → dừng).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'english-os-v3.6-animated-lac.html');
export const OUT = path.join(ROOT, 'prototypes/english-os-phase6-knowledge-prototype-v2.html');
// Bản V1 PO đã duyệt định hướng (commit 18237b2) — giữ nguyên làm mốc, không dựng lại.
export const V1_FILE = path.join(ROOT, 'prototypes/english-os-phase6-knowledge-prototype.html');
export const V1_SHA256 = 'e65e2eab132d15ed4156f782ba4cacc72bca38af986caafb848cd514fea7c193';
export const BASELINE_SHA256 = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';
export const MARK_CSS = '/* ===== Phase 6 prototype CSS (WP-UX) ===== */';
export const MARK_JS = '/* ===== Phase 6 prototype JS (WP-UX) ===== */';

export function replacements(css, js) {
  return [
    ['<title>English OS V3.6 — Learn with LAC</title>', '<title>English OS — Prototype Phase 6: Personal Knowledge Bank (dữ liệu minh hoạ)</title>'],
    ['<small>KHÔNG GIAN HỌC · V3.6</small>', '<small>KHÔNG GIAN HỌC · PROTOTYPE PHASE 6</small>'],
    ['<button data-page="skills">▥　Tiến độ & năng lực</button>', '<button data-page="skills">▥　Tiến độ kho</button>'],
    ['<small>KẾT NỐI · CHƯA TÍCH HỢP</small><button data-page="study">◫　STUDY4 Copilot</button>',
      '<small>LAC COPILOT · MÔ PHỎNG</small><button data-page="study">◫　Side panel LAC (mô phỏng)</button>'],
    ['● Prototype V3.6<br> Dữ liệu mẫu · Lưu cục bộ', '● Prototype Phase 6 (WP-UX V2)<br> Dữ liệu minh hoạ · Không lưu · Không kết nối'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}

export function build() {
  const base = fs.readFileSync(BASE);
  const sha = crypto.createHash('sha256').update(base).digest('hex');
  if (sha !== BASELINE_SHA256) throw new Error('V3.6 baseline đã bị thay đổi: ' + sha);
  let html = base.toString('utf8');
  const css = fs.readFileSync(path.join(ROOT, 'frontend/prototype6/proto.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'frontend/prototype6/proto.js'), 'utf8');
  if (js.includes('</script')) throw new Error('proto.js không được chứa </script');
  if (css.includes('</style')) throw new Error('proto.css không được chứa </style');
  for (const [a, b] of replacements(css, js)) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`chuỗi gốc xuất hiện ${n} lần: ${a.slice(0, 60)}`);
    html = html.replace(a, () => b);
  }
  return html;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = build();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, html);
  const sha = crypto.createHash('sha256').update(html).digest('hex');
  console.log(`Đã dựng ${path.relative(ROOT, OUT)} (${Buffer.byteLength(html)} byte, sha256 ${sha})`);
}
