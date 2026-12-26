import { createHash } from 'node:crypto';

const DAY = 86400000;
/** Ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */
export const vnDate = (now) => new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
export const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);

const TRACKING = /^(utm_\w+|fbclid|gclid|mc_cid|mc_eid|ref|source|cmpid)$/i;
/** Chuẩn hoá link để chống trùng. Trả null nếu không phải https hoặc có tài khoản/cổng lạ. */
export function canonicalUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return u.href;
}
export const itemId = (url) => createHash('sha256').update(url.replace(/#.*$/, '').replace(/\/$/, '')).digest('hex').slice(0, 16);
export const hostAllowed = (url, domains) => { try { return domains.includes(new URL(url).hostname); } catch { return false; } };
/** Khớp nguyên từ, không phân biệt hoa thường — trừ mẫu toàn chữ hoa (AI, UX, IPO). */
export function matcher(patterns) {
  const upper = patterns.filter((p) => /^[A-Z]+$/.test(p));
  const rest = patterns.filter((p) => !/^[A-Z]+$/.test(p));
  const mk = (list, f) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}])`, f) : null);
  const a = mk(upper, 'u'), b = mk(rest, 'iu');
  return (t) => !!((a && a.test(t)) || (b && b.test(t)));
}
