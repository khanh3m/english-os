// Dựng english-os-v3.8-connected-lac.html (Phase 6C WP8) từ V3.6 (KHÔNG sửa V3.6) + lớp kết nối V3.7 (frontend/src/connected.{js,css})
// + lớp dashboard V3.8 (frontend/src/v38.{js,css}). V3.7 giữ nguyên (build-v37.mjs không đổi).
// Chỉ các thay thế liệt kê dưới đây được áp dụng; mỗi chuỗi gốc phải xuất hiện đúng 1 lần (nếu không → dừng). Đảo ngược các thay thế
// trên file V3.8 phải thu lại ĐÚNG từng byte V3.6 (test FE8-1).
//
//   --demo: dựng BẢN DEMO ĐỘC LẬP (docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html) — thêm frontend/src/v38-demo.js thay EOSC.api bằng
//           dữ liệu TỔNG HỢP trong bộ nhớ, không gọi mạng, banner "DỮ LIỆU MINH HOẠ" thường trực. Bản connected KHÔNG chứa dữ liệu demo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BASE = path.join(ROOT, 'english-os-v3.6-animated-lac.html');
export const OUT = path.join(ROOT, 'english-os-v3.8-connected-lac.html');
export const OUT_DEMO = path.join(ROOT, 'docs', 'phase6', 'wp8-demo', 'english-os-v3.8-demo-lac.html');
export const BASELINE_SHA256 = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';

export const MARK_CSS = '/* ===== V3.8 connected CSS (V3.7 connected.css + v38.css) ===== */';
export const MARK_JS = '/* ===== V3.8 connected JS (V3.7 connected.js + v38.js) ===== */';

export function sources({ demo = false } = {}) {
  const rd = (f) => fs.readFileSync(path.join(ROOT, 'frontend', 'src', f), 'utf8');
  const css = rd('connected.css') + '\n' + rd('v38.css');
  const js = rd('connected.js') + '\n' + rd('v38.js') + (demo ? '\n' + rd('v38-demo.js') : '');
  if (js.includes('</script')) throw new Error('mã trang không được chứa </script');
  if (css.includes('</style')) throw new Error('CSS không được chứa </style');
  return { css, js };
}

export function replacements(css, js, { demo = false } = {}) {
  return [
    ['<title>English OS V3.6 — Learn with LAC</title>',
      demo ? '<title>English OS V3.8 — Bản demo (dữ liệu minh hoạ)</title>' : '<title>English OS V3.8 — Learn with LAC (Connected)</title>'],
    ['<small>KHÔNG GIAN HỌC · V3.6</small>', '<small>KHÔNG GIAN HỌC · V3.8</small>'],
    ['<small>KẾT NỐI · CHƯA TÍCH HỢP</small><button data-page="study">◫　STUDY4 Copilot</button>',
      '<small>KẾT NỐI · ENGLISH OS CLOUD</small><button data-page="account">☁　Tài khoản & đồng bộ</button><button data-page="history">◷　Lịch sử học</button><button data-page="study">◫　STUDY4 Copilot (mô phỏng)</button>'],
    ['● Prototype V3.6<br> Dữ liệu mẫu · Lưu cục bộ',
      demo ? '● V3.8 Demo<br> Toàn bộ là dữ liệu minh hoạ' : '● V3.8 Connected<br> Nhãn "Dữ liệu thật" = từ máy chủ · còn lại ghi rõ nguồn'],
    // IDA-07-004: localStorage đầy/bị chặn → không ném lỗi làm vỡ thao tác; giữ giá trị trong bộ nhớ của tab và báo một lần.
    ["store=(k,v)=>localStorage.setItem('eos_'+k,JSON.stringify(v)), load=(k,d)=>{try{return JSON.parse(localStorage.getItem('eos_'+k))??d}catch{return d}};",
      "store=(k,v)=>{try{localStorage.setItem('eos_'+k,JSON.stringify(v));if(self.__eosMem)delete self.__eosMem[k]}catch(e){(self.__eosMem=self.__eosMem||{})[k]=v;if(self.__eosStoreFail)self.__eosStoreFail(e)}}, load=(k,d)=>{if(self.__eosMem&&Object.prototype.hasOwnProperty.call(self.__eosMem,k))return self.__eosMem[k];try{return JSON.parse(localStorage.getItem('eos_'+k))??d}catch{return d}};"],
    // IDA-07-001: disTopics = [tên, mô tả, emoji, màu, url, từ khoá] — V3.6 dùng nhầm màu (a[3]) làm link bài đọc và url (a[4]/b[4])
    // làm từ khoá tìm video. V3.8 dùng đúng chỉ số.
    ["q=disState.custom||a[4],qv=disState.custom||b[4],readingURL=disState.custom?'https://www.google.com/search?q='+encodeURIComponent(q+' English article'):a[3]",
      "q=disState.custom||a[5],qv=disState.custom||b[5],readingURL=disState.custom?'https://www.google.com/search?q='+encodeURIComponent(q+' English article'):a[4]"],
    // WP8-F01 (Phase 6C Final Stabilization): V3.6 khai báo hàm trang "Tiến độ" là `function performance(){…}` ở phạm vi toàn cục →
    // che mất window.performance của trình duyệt (performance.now(), PerformanceObserver, mark/measure… hỏng với mọi script trong trang:
    // axe, công cụ đo hiệu năng). V3.8 đổi tên hàm trang thành v36PerfPage (3 chỗ); V3.6 và V3.7 không đổi.
    ['function performance(){return skills()', 'function v36PerfPage(){return skills()'],
    ['skills:performance,coach', 'skills:v36PerfPage,coach'],
    ['const oldPerformance=performance;performance=function(){', 'const oldPerformance=v36PerfPage;v36PerfPage=function(){'],
    ['</style></head>', `\n${MARK_CSS}\n${css}</style></head>`],
    ['\nrender();</script></body></html>', `\n${MARK_JS}\n${js}\nrender();</script></body></html>`],
  ];
}

export function build({ demo = false } = {}) {
  const base = fs.readFileSync(BASE);
  const sha = crypto.createHash('sha256').update(base).digest('hex');
  if (sha !== BASELINE_SHA256) throw new Error('V3.6 baseline đã bị thay đổi: ' + sha);
  let html = base.toString('utf8');
  const { css, js } = sources({ demo });
  for (const [a, b] of replacements(css, js, { demo })) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`chuỗi gốc xuất hiện ${n} lần: ${a.slice(0, 60)}`);
    html = html.replace(a, () => b);
  }
  return html;
}

/** Đảo ngược: trả lại V3.6 từ một bản dựng V3.8 (dùng trong test). */
export function unbuild(html, { demo = false } = {}) {
  const { css, js } = sources({ demo });
  let back = html;
  for (const [a, b] of replacements(css, js, { demo }).reverse()) back = back.replace(b, () => a);
  return back;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const demo = process.argv.includes('--demo');
  const out = demo ? OUT_DEMO : OUT;
  const html = build({ demo });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(`${path.relative(ROOT, out)} ${Buffer.byteLength(html)} byte · sha256 ${crypto.createHash('sha256').update(html).digest('hex')}`);
}
