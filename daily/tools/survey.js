// Đo ứng viên cho bộ bền vững: còn sống, tiêu đề, số từ, cấp lớp, thời lượng âm thanh.
// Dùng: node tools/survey.js danh_sach.txt ket_qua.json   (mỗi dòng: "nguồn chủ_đề|audio URL")
// KHÔNG ghi nội dung trang ra đĩa; chỉ in 160 ký tự đầu lên màn hình để người duyệt nhận ra bài.
import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '../src/client.js';
import { loadConfig } from '../src/config.js';
import { cleanTitle, htmlToText } from '../src/feed.js';
import { measureMp3 } from '../src/mp3.js';
import { gradeLevel, words } from '../src/text.js';

// Vùng bài viết của từng trang: [mở đầu, kết thúc].
const REGION = {
  'the-conversation': [/itemprop="articleBody"/, /<\/article>|class="content-sidebar|data-react-class="Donation/],
  'voa-learning-english': [/id="article-content"/, /class="(?:comments|media-block-wrap|region)|id="comments"/],
  nasa: [/<div[^>]*class="[^"]*entry-content/, /<footer|<form\b/], cfpb: [/<main\b/, /<\/main>/], 'digital-gov': [/<main\b/, /<\/main>/], 'mit-news': [/news-article--content--body|<main\b/, /news-article--(?:topics|related|more)|<\/main>/],
  'federal-reserve': [/id="article"/, /class="(?:lastUpdate|panel panel-)|<footer/], nist: [/<main\b/, /<\/main>/]
};
export function articleText(html, source) {
  const [a, z] = REGION[source], i = html.search(a); if (i < 0) return '';
  let h = html.slice(i); const j = h.slice(200).search(z); if (j > 0) h = h.slice(0, j + 200);
  h = h.replace(/<(nav|aside|form|button|footer|header|script|style|figure)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  return [...h.matchAll(/<(p|li|h2|h3|blockquote)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].map((m) => htmlToText(m[2])).filter((t) => words(t).length > 2 && !/^No media source|\| MP3$/.test(t)).join('\n');
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig(), blocked = new RegExp(`\\b(?:${cfg.rules.block.join('|')})\\b`, 'gi'), client = createClient(), src = new Map(cfg.sources.map((s) => [s.id, s]));
  const rows = readFileSync(process.argv[2], 'utf8').split('\n').map((l) => l.trim().split(/\s+/)).filter((r) => r.length === 3);
  const out = await Promise.all(rows.map(async ([source, topic, url]) => {
    const s = src.get(source), audio = topic === 'audio', r = { source, topic, url };
    try {
      const page = await client.get(url, s); const html = page.body.toString('utf8');
      r.finalUrl = page.url;
      r.title = cleanTitle((html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const t = articleText(html, source); r.words = words(t).length; r.grade = gradeLevel(t);
      r.flags = [...new Set((t.match(blocked) || []).map((x) => x.toLowerCase()))]; // từ chặn trong toàn bài, để người duyệt xem lại
      if (audio) {
        const mp3 = (html.match(/https:\/\/[^"'\s?]+\.mp3/) || [])[0];
        const d = mp3 && await measureMp3(client, mp3, { ...s, domains: [...s.domains, ...(s.mediaDomains || [])] }).catch((e) => ({ error: e.message }));
        Object.assign(r, { durationSec: d?.sec ?? null, durationBasis: d?.basis ?? d?.error ?? null });
      }
      console.log(`${r.words}\t${r.grade}\t${r.durationSec ?? ''}\t${r.durationBasis ?? ''}\t${r.flags}\t${r.title}\n\t${t.slice(0, 160).replace(/\n/g, ' / ')}`);
    } catch (e) { r.error = `${e.code}: ${e.message}`; console.log('LỖI', url, r.error); }
    return r;
  }));
  writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
  console.log(client.stats);
}
