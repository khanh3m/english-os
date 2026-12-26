// Đọc RSS 2.0 / Atom tối giản. KHÔNG xử lý DOCTYPE hay thực thể tự định nghĩa (chống XXE và "billion laughs").
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', eacute: 'é' };
export class FeedError extends Error {}

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}
/** HTML → chữ thuần, chỉ dùng trong bộ nhớ để đếm từ và đoán ngôn ngữ. */
export function htmlToText(h) {
  return decodeEntities(h
    .replace(/<(script|style|figure|figcaption|iframe|svg|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/(p|h\d|li|div|blockquote)\s*>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' '))
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}
/** Tiêu đề: gỡ thẻ, gỡ mã, bỏ ký tự điều khiển và ký tự đổi chiều, gộp khoảng trắng. Luôn là chữ thuần. */
export function cleanTitle(raw) {
  let t = String(raw);
  for (let i = 0; i < 3; i++) { const n = decodeEntities(t); if (n === t) break; t = n; }
  return t.replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ').replace(/<[a-z!/][^>]*>?/gi, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
}
const inner = (raw) => (/^\s*<!\[CDATA\[/.test(raw) ? { text: raw.replace(/<!\[CDATA\[|\]\]>/g, ''), cdata: true } : { text: raw, cdata: false });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function tag(block, name) {
  const m = block.match(new RegExp(`<${esc(name)}(\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}\\s*>`, 'i'));
  return m ? { attrs: m[1] || '', ...inner(m[2]) } : null;
}
const attr = (attrs, n) => { const m = attrs.match(new RegExp(`(?:^|\\s)${esc(n)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? decodeEntities(m[1] ?? m[2]) : null; };
const html = (t) => (t ? (t.cdata ? t.text : decodeEntities(t.text)) : '');

export function decodeBytes(buf, contentType = '') {
  const head = Buffer.from(buf.subarray(0, 200)).toString('latin1');
  const cs = (contentType.match(/charset=["']?([\w-]+)/i) || head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(buf); } catch { throw new FeedError(`bảng mã không hỗ trợ: ${cs}`); }
}

export function parseFeed(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml.slice(0, 5000))) throw new FeedError('feed có DOCTYPE/ENTITY');
  const root = xml.match(/<(rss|feed|rdf:RDF)\b([^>]*)>/i);
  if (!root) throw new FeedError('không phải RSS/Atom');
  const atom = root[1].toLowerCase() === 'feed';
  const re = atom ? /<entry\b([^>]*)>([\s\S]*?)<\/entry\s*>/gi : /<item\b([^>]*)>([\s\S]*?)<\/item\s*>/gi;
  const first = xml.search(atom ? /<entry\b/i : /<item\b/i);
  const channel = first < 0 ? xml : xml.slice(0, first);
  const language = attr(root[2], 'xml:lang') || (tag(channel, 'language') || {}).text?.trim() || null;
  const items = [];
  for (const m of xml.matchAll(re)) {
    const b = m[2];
    let link = null;
    if (atom) {
      const ls = [...b.matchAll(/<link\b([^>]*?)\/?>/gi)].map((x) => x[1]);
      const pick = ls.find((a) => attr(a, 'rel') === 'alternate') || ls.find((a) => !attr(a, 'rel'));
      link = pick ? attr(pick, 'href') : null;
    } else { const l = tag(b, 'link'); link = l ? (l.cdata ? l.text : decodeEntities(l.text)).trim() : null; }
    const title = tag(b, 'title');
    const full = tag(b, 'content:encoded') || (atom ? tag(b, 'content') : null);
    const brief = tag(b, atom ? 'summary' : 'description');
    const date = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'dc:date') || tag(b, 'updated');
    items.push({
      title: title ? cleanTitle(title.text) : '',
      link,
      date: date ? date.text.trim() : null,
      language: attr(m[1], 'xml:lang') || (full && attr(full.attrs, 'xml:lang')) || null,
      fullText: full ? htmlToText(html(full)) : '',
      briefText: brief ? htmlToText(html(brief)) : ''
    });
  }
  return { format: atom ? 'atom' : 'rss', language, items };
}
