// Dữ liệu tổng hợp: không gọi mạng, không dùng nội dung thật.
import { createClient } from '../src/client.js';
import { loadConfig } from '../src/config.js';

export const NOW = new Date('2026-06-15T12:17:00Z'); // 19:17 giờ Việt Nam
export const EN = 'The people of the town went to the market because they wanted to buy bread and it was the first day of the week. '.repeat(8);
export const FR = 'Les habitants de la ville sont dans une rue avec des enfants qui jouent et ils ne sont pas chez eux pour le moment. '.repeat(8);
export const ago = (h) => new Date(NOW - h * 3600000).toUTCString();
const x = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const rssItem = ({ title, link, date = ago(5), text = EN }) => `<item><title>${title.startsWith('<![') ? title : x(title)}</title><link>${x(link)}</link>${date ? `<pubDate>${date}</pubDate>` : ''}<description>short</description><content:encoded><![CDATA[<p>${text}</p>]]></content:encoded></item>`;
export const rss = (items, lang = 'en') => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>T</title><link>https://a.test/</link>${lang ? `<language>${lang}</language>` : ''}${items.join('')}</channel></rss>`;
export const atom = (items) => `<?xml version="1.0"?><feed xml:lang="en-US" xmlns="http://www.w3.org/2005/Atom"><link href="https://a.test/"/>${items.map((i) => `<entry><id>1</id><published>${new Date(NOW - 5 * 3600000).toISOString()}</published><link rel="self" href="https://a.test/x.atom"/><link rel="alternate" type="text/html" href="${x(i.link)}"/><title>${x(i.title)}</title><content type="html">${x(`<p>${i.text ?? EN}</p>`)}</content></entry>`).join('')}</feed>`;

const T = ['economy', 'technology', 'marketing', 'science', 'finance', 'design'];
/** Cấu hình thử: hai nguồn A (a.test, b.test), một nguồn B (e.test) có đủ bài bền vững. */
export function config(over = {}) {
  const base = { enabled: true, minDelaySec: 3, license: 'CC BY', termsUrl: 'https://a.test/terms', termsReadAt: '2026-06-01', commercialNote: '' };
  return {
    schemaVersion: 1, topics: T, rules: loadConfig().rules,
    sources: [
      { ...base, id: 'a', name: 'A', group: 'A', domains: ['a.test'], feeds: T.map((t) => ({ url: `https://a.test/${t}.xml`, topic: t })) },
      { ...base, id: 'b', name: 'B', group: 'A', domains: ['b.test'], feeds: [{ url: 'https://b.test/all.xml', topic: 'economy', route: true }] },
      { ...base, id: 'e', name: 'E', group: 'B', domains: ['e.test'], feeds: [] }
    ],
    evergreen: [
      ...T.flatMap((t) => [1, 2, 3].map((n) => ({ kind: 'article', topic: t, title: `Evergreen ${t} number ${n}`, url: `https://e.test/${t}/${n}`, source: 'e', words: 500, grade: 9 }))),
      ...[1, 2, 3, 4, 5].map((n) => ({ kind: 'audio', topic: null, title: `Listening piece ${n}`, url: `https://e.test/audio/${n}`, source: 'e', words: 400, grade: 3 + n, durationSec: 100 * n, hasTranscript: true }))
    ],
    ...over
  };
}
/** Mạng giả. routes: url → chuỗi | {status, headers, body} | hàm. Mọi URL khác: robots 404, trang 200. */
export function net(routes = {}) {
  const calls = []; let t = 0, active = {}, overlap = false;
  const fetchImpl = async (url, opt) => {
    const h = new URL(url).hostname; calls.push({ url, t, headers: opt.headers });
    active[h] = (active[h] || 0) + 1; if (active[h] > 1) overlap = true;
    await null; active[h]--;
    let r = routes[url]; if (typeof r === 'function') r = r(opt);
    if (r instanceof Error) throw r;
    if (r === undefined) r = url.endsWith('/robots.txt') ? { status: 404 } : { body: '<html>ok</html>' };
    if (typeof r === 'string') r = { body: r };
    return new Response(r.body ?? null, { status: r.status ?? 200, headers: r.headers });
  };
  const client = createClient({ fetchImpl, clock: () => t, sleep: async (ms) => { t += ms; } });
  return { client, calls, get overlap() { return overlap; } };
}
/** Mạng có đủ 2 bài mới cho mỗi chủ đề. */
export const goodRoutes = () => Object.fromEntries(T.map((t) => [`https://a.test/${t}.xml`, rss([1, 2].map((n) => rssItem({ title: `Fresh ${t} story ${n}`, link: `https://a.test/${t}/${n}` })))]).concat([['https://b.test/all.xml', rss([])]]));
