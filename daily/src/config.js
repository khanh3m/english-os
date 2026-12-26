import { readFileSync } from 'node:fs';
import { daysBetween, hostAllowed, canonicalUrl } from './util.js';

const read = (n) => JSON.parse(readFileSync(new URL(`../config/${n}`, import.meta.url), 'utf8'));
export const loadConfig = () => ({ ...read('sources.json'), rules: read('rules.json'), evergreen: read('evergreen.json').items });

/** Chỉ nhóm A/B mà PO đã duyệt (D30). Nhóm C/D có lỡ nằm trong file cũng không được dùng. */
export const approved = (cfg) => cfg.sources.filter((s) => s.enabled && (s.group === 'A' || s.group === 'B'));

export function checkConfig(cfg, today) {
  const errors = [], warnings = [], ids = new Set();
  for (const s of cfg.sources) {
    const e = (m) => errors.push(`${s.id}: ${m}`);
    if (ids.has(s.id)) e('trùng id'); ids.add(s.id);
    if (!['A', 'B'].includes(s.group)) e(`nhóm ${s.group} chưa được duyệt`);
    if (!s.domains?.length) e('thiếu tên miền');
    if (!/^https:/.test(s.termsUrl || '')) e('thiếu link điều khoản');
    if (!(s.minDelaySec >= 2)) e('khoảng nghỉ phải ≥ 2 giây');
    if (!/^\d{4}-\d\d-\d\d$/.test(s.termsReadAt || '')) e('thiếu ngày đọc điều khoản');
    else if (daysBetween(s.termsReadAt, today) > cfg.rules.termsMaxAgeDays) warnings.push(`${s.id}: điều khoản đọc đã quá ${cfg.rules.termsMaxAgeDays} ngày`);
    if (s.group === 'B' && s.feeds.length) e('nhóm B chỉ chọn tay, không có feed');
    for (const f of s.feeds) {
      if (!hostAllowed(f.url, s.domains) || !canonicalUrl(f.url)) e(`feed ngoài tên miền: ${f.url}`);
      if (!cfg.topics.includes(f.topic)) e(`chủ đề lạ: ${f.topic}`);
    }
  }
  const by = new Map(approved(cfg).map((s) => [s.id, s])), seen = new Set();
  for (const i of cfg.evergreen) {
    const s = by.get(i.source);
    if (!s) { if (!ids.has(i.source)) errors.push(`bền vững: nguồn lạ ${i.source}`); continue; }
    if (!hostAllowed(i.url, s.domains)) errors.push(`bền vững: ngoài tên miền ${i.url}`);
    if (seen.has(i.url)) errors.push(`bền vững: trùng ${i.url}`); seen.add(i.url);
    if (i.kind === 'article' && !cfg.topics.includes(i.topic)) errors.push(`bền vững: chủ đề lạ ${i.url}`);
  }
  return { errors, warnings };
}
