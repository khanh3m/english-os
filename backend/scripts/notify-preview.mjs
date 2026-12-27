// Dựng bản xem trước các email (đúng mã compose.js, số liệu tổng hợp) → docs/mvp/email/preview.html. Không gửi gì.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compose } from '../supabase/functions/_shared/notify/compose.js';
import { LAC_PNG_BASE64 } from '../supabase/functions/_shared/notify/lac.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'mvp', 'email');
const o = { appUrl: 'http://localhost:8787/v4.1' }, f = (counts, x = {}) => ({ counts, activitySynced: true, knowledgeSynced: true, todayMs: null, sessionsToday: 0, week: {}, ...x });
export const SAMPLES = [
  ['study', 'Nhắc học', compose({ kinds: ['study'], coach: true }, f({ due: 0, new: 9 }), o)],
  ['review', 'Nhắc ôn từ vựng', compose({ kinds: ['review'], coach: true }, f({ due: 12, overdue: 4 }), o)],
  ['both', 'Nhắc học + ôn (gộp khi cùng giờ)', compose({ kinds: ['study', 'review'], coach: true }, f({ due: 6, overdue: 0 }), o)],
  ['weekly', 'Báo cáo tuần', compose({ kinds: ['weekly'], coach: true }, f({ due: 0, consolidate: 5 }, { week: { ms: 15900000, activeDays: 5, reviews: 64, results: 2 } }), o)],
  ['test', 'Thư thử', compose({ kinds: ['test'], coach: true }, f({}), o)],
];
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const img = `data:image/png;base64,${LAC_PNG_BASE64}`;
const page = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Xem trước email ENGLISH OS</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:24px;color:#203453;background:#fff}h1{font-size:24px}h2{font-size:18px;margin:32px 0 4px}p{margin:0 0 10px}iframe{width:100%;max-width:680px;height:640px;border:1px solid #dce7f7;border-radius:12px;display:block}</style></head><body><h1>Xem trước email ENGLISH OS</h1><p>Số liệu minh hoạ. Đây là đúng mã dùng để soạn thư.</p>
${SAMPLES.map(([id, name, m]) => `<h2>${name}</h2><p>Tiêu đề: <b>${attr(m.subject)}</b></p><iframe id="${id}" title="${attr(name)}" sandbox="" srcdoc="${attr(m.html.replace('cid:lac', img))}"></iframe>`).join('\n')}
</body></html>\n`;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'preview.html'), page); console.log('docs/mvp/email/preview.html'); }
