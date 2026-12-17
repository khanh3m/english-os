// Dựng english-os-v3.7-connected-lac.html từ V3.6 (KHÔNG sửa V3.6) + lớp kết nối frontend/src/connected.{js,css}.
// Chỉ các thay thế liệt kê dưới đây được áp dụng; mỗi chuỗi gốc phải xuất hiện đúng 1 lần (nếu không → dừng).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = path.join(ROOT, 'english-os-v3.6-animated-lac.html');
const OUT = path.join(ROOT, 'english-os-v3.7-connected-lac.html');
export const BASELINE_SHA256 = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';

export const MARK_CSS = '/* ===== V3.7 connected CSS ===== */';
export const MARK_JS = '/* ===== V3.7 connected JS ===== */';

export function replacements(css, js) {
  return [
    ['<title>English OS V3.6 — Learn with LAC</title>', '<title>English OS V3.7 — Learn with LAC (Connected)</title>'],
    ['<small>KHÔNG GIAN HỌC · V3.6</small>', '<small>KHÔNG GIAN HỌC · V3.7</small>'],
    ['<small>KẾT NỐI · CHƯA TÍCH HỢP</small><button data-page="study">◫　STUDY4 Copilot</button>',
      '<small>KẾT NỐI · ENGLISH OS CLOUD</small><button data-page="account">☁　Tài khoản & đồng bộ</button><button data-page="history">◷　Lịch sử học (máy chủ)</button><button data-page="study">◫　STUDY4 Copilot (mô phỏng)</button>'],
    ['● Prototype V3.6<br> Dữ liệu mẫu · Lưu cục bộ', '● V3.7 Connected<br> "Đã kết nối": dữ liệu thật · còn lại: prototype, dữ liệu mẫu'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}

export function build() {
  const base = fs.readFileSync(BASE);
  const sha = crypto.createHash('sha256').update(base).digest('hex');
  if (sha !== BASELINE_SHA256) throw new Error('V3.6 baseline đã bị thay đổi: ' + sha);
  let html = base.toString('utf8');
  const css = fs.readFileSync(path.join(ROOT, 'frontend/src/connected.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'frontend/src/connected.js'), 'utf8');
  if (js.includes('</script')) throw new Error('connected.js không được chứa </script');
  for (const [a, b] of replacements(css, js)) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`chuỗi gốc xuất hiện ${n} lần: ${a.slice(0, 60)}`);
    html = html.replace(a, () => b);
  }
  return html;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = build();
  fs.writeFileSync(OUT, html);
  console.log(`${path.basename(OUT)} ${Buffer.byteLength(html)} byte · sha256 ${crypto.createHash('sha256').update(html).digest('hex')}`);
}
