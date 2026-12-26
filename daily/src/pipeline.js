import { approved } from './config.js';
import { decodeBytes, parseFeed } from './feed.js';
import { detectLanguage, gradeLevel, words } from './text.js';
import { studyModes, bestMode } from './study.js';
import { addDays, canonicalUrl, hostAllowed, itemId, matcher, vnDate } from './util.js';

const TRUNCATED = /(\[?…\]?|\.\.\.|\[&hellip;\]|continue reading|read more)\s*$/i;
const HOUR = 3600000;

export function compileRules(rules) {
  return { ...rules, isBlocked: matcher(rules.block), isExcluded: matcher(rules.exclude), routes: rules.route.map((r) => ({ topic: r.topic, hit: matcher(r.any) })) };
}
export function parseDate(s) {
  if (!s || !/\d{4}/.test(s)) return null;
  // Ngày ISO không có múi giờ được hiểu là UTC, để kết quả không phụ thuộc máy chạy.
  const t = Date.parse(/^\d{4}-\d\d-\d\dT[\d:.]+$/.test(s) ? s + 'Z' : s);
  return Number.isFinite(t) ? new Date(t) : null;
}
/** Một mục feed → ứng viên, hoặc { reject: lý do }. */
export function normalize(raw, { source, feed, feedLanguage, rules, now }) {
  const url = raw.link && canonicalUrl(raw.link);
  if (!url) return { reject: 'link_invalid' };
  if (!hostAllowed(url, source.domains)) return { reject: 'domain' };
  if (raw.title.length < 8 || raw.title.length > 300) return { reject: 'title' };
  const d = parseDate(raw.date);
  if (!d) return { reject: 'date_invalid' };
  if (d - now > rules.maxFutureHours * HOUR) return { reject: 'date_future' };
  const lang = detectLanguage(`${raw.title}\n${raw.fullText || raw.briefText}`, raw.language || feedLanguage || feed.defaultLanguage);
  if (lang.lang !== rules.language) return { reject: 'language' };
  const probe = `${raw.title}\n${raw.briefText.slice(0, 600)}`;
  if (rules.isBlocked(probe)) return { reject: 'blocked' };
  if (rules.isExcluded(raw.title)) return { reject: 'excluded' };
  const topic = (feed.route && rules.routes.find((r) => r.hit(raw.title))?.topic) || feed.topic;
  if (d < now - rules.maxAgeDays[topic] * 24 * HOUR) return { reject: 'too_old' };
  const n = raw.fullText && !TRUNCATED.test(raw.fullText) ? words(raw.fullText).length : 0;
  const measured = n >= 120;
  return { item: {
    id: itemId(url), kind: 'article', topic, title: raw.title, url, source: source.id, publishedAt: d.toISOString(),
    words: measured ? n : null, grade: measured ? gradeLevel(raw.fullText) : null, durationSec: null, evergreen: false,
    // Chủ đề lấy từ feed hẹp đáng tin hơn chủ đề đoán theo tiêu đề.
    specific: !feed.route
  } };
}

export async function collect(cfg, client, now) {
  const rules = compileRules(cfg.rules), found = new Map(), titles = new Map();
  const report = { feeds: [], rejected: {}, duplicates: 0 };
  const lists = await Promise.all(approved(cfg).filter((s) => s.group === 'A').map(async (source) => {
    const out = [];
    for (const feed of source.feeds) {
      const row = { source: source.id, url: feed.url, ok: false, items: 0, kept: 0 };
      report.feeds.push(row);
      try {
        const r = await client.get(feed.url, source, { headers: { accept: 'application/atom+xml, application/rss+xml, application/xml;q=0.9, text/xml;q=0.8' } });
        const p = parseFeed(decodeBytes(r.body, r.headers.get('content-type') || ''));
        row.ok = true; row.items = p.items.length;
        for (const raw of p.items.slice(0, 100)) {
          const n = normalize(raw, { source, feed, feedLanguage: p.language, rules, now });
          if (n.reject) report.rejected[n.reject] = (report.rejected[n.reject] || 0) + 1;
          else { row.kept++; out.push(n.item); }
        }
        if (!p.items.length) row.warning = 'feed rỗng';
      } catch (e) { row.error = `${e.code || e.name}: ${e.message}`.slice(0, 200); }
    }
    return out;
  }));
  for (const it of lists.flat().sort((a, b) => b.specific - a.specific)) {
    const t = `${it.source}|${it.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;
    if (found.has(it.id) || titles.has(t)) { report.duplicates++; continue; }
    found.set(it.id, it); titles.set(t, it.id);
  }
  return { items: [...found.values()], report };
}

export async function linkAlive(item, source, client) {
  try { await client.get(item.url, source, { headOnly: true }); return null; } catch (e) { return e.code || 'network'; }
}

/** Kiểm toàn bộ bộ bền vững (chạy hằng tuần). Trả các link không mở được. */
export async function checkEvergreen(cfg, client) {
  const src = new Map(approved(cfg).map((s) => [s.id, s]));
  const r = await Promise.all(cfg.evergreen.filter((e) => src.has(e.source)).map(async (e) => ({ url: e.url, error: await linkAlive(e, src.get(e.source), client) })));
  return { checked: r.length, dead: r.filter((x) => x.error) };
}

/** @param history danh sách các ngày trước (đã đọc từ đĩa), dùng để không lặp. */
export async function buildList(cfg, client, now, history = []) {
  const { items, report } = await collect(cfg, client, now);
  const { rules } = cfg, src = new Map(approved(cfg).map((s) => [s.id, s])), date = vnDate(now);
  const lastUsed = new Map();
  for (const l of history) for (const i of l.items) if (l.date < date && (lastUsed.get(i.id) || '') < l.date) lastUsed.set(i.id, l.date);
  report.deadLinks = []; report.topics = {};
  const chosen = [];
  const take = async (pool, max, cap = Infinity) => {
    const got = [], per = {}, skipped = [];
    for (const it of pool) {
      if (got.length >= max) break;
      if ((per[it.source] || 0) >= cap) { skipped.push(it); continue; }
      const err = await linkAlive(it, src.get(it.source), client);
      if (err) { report.deadLinks.push({ url: it.url, error: err }); continue; }
      per[it.source] = (per[it.source] || 0) + 1; got.push(it);
    }
    return { got, skipped };
  };
  const ever = cfg.evergreen.filter((e) => src.has(e.source)).map((e) => ({ id: itemId(canonicalUrl(e.url)), publishedAt: null, ...e, evergreen: true }))
    .sort((a, b) => (lastUsed.get(a.id) || '').localeCompare(lastUsed.get(b.id) || '') || a.id.localeCompare(b.id));
  const everIds = new Set(ever.map((e) => e.id));
  // Chạy song song theo chủ đề; hàng đợi theo tên miền trong client vẫn giữ khoảng nghỉ.
  const byTopic = await Promise.all(cfg.topics.map(async (topic) => {
    const fresh = items.filter((i) => i.topic === topic && !lastUsed.has(i.id) && !everIds.has(i.id)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
    const a = await take(fresh, rules.perTopicMax, rules.perSourceMax);
    if (a.got.length < rules.perTopicMin) a.got.push(...(await take(a.skipped, rules.perTopicMin - a.got.length)).got);
    const news = a.got.length;
    if (news < rules.perTopicMin) a.got.push(...(await take(ever.filter((e) => e.kind === 'article' && e.topic === topic), rules.perTopicMin - news)).got);
    report.topics[topic] = { candidates: fresh.length, news, evergreen: a.got.length - news };
    return a.got;
  }));
  const audio = [];
  // Mỗi ngày cố có đủ mức dễ, vừa, khó.
  for (const lv of ['easy', 'medium', 'hard']) audio.push(...(await take(ever.filter((e) => e.kind === 'audio' && level(e) === lv), 1)).got);
  if (audio.length < rules.listeningPerDay) audio.push(...(await take(ever.filter((e) => e.kind === 'audio' && !audio.includes(e)), rules.listeningPerDay - audio.length)).got);
  report.topics.listening = { evergreen: audio.length };
  chosen.push(...byTopic.flat(), ...audio);
  // Bảo đảm chế độ 5 phút có bài vừa trọn: ưu tiên bài mới ngắn, rồi bài bền vững lâu chưa dùng.
  const quick = (i) => bestMode(studyModes(i, rules)) === Math.min(...rules.modes), ids = new Set(chosen.map((i) => i.id));
  const room = (i) => !ids.has(i.id) && quick(i) && (i.kind === 'audio' || chosen.filter((c) => c.topic === i.topic && c.kind === 'article').length < rules.perTopicMax);
  const short = [...items.filter((i) => !lastUsed.has(i.id) && !everIds.has(i.id)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)), ...ever].filter(room);
  // Lấy từng bài một và khác chủ đề, để không vượt trần của một chủ đề.
  const pool = short.filter((i, n) => short.findIndex((x) => x.topic === i.topic) === n);
  const need = rules.quickPerDay - chosen.filter(quick).length;
  if (need > 0) chosen.push(...(await take(pool, need)).got);
  report.quick = chosen.filter(quick).length;
  const list = { schemaVersion: 1, date, generatedAt: now.toISOString(), items: chosen.map((i) => publicItem(i, src.get(i.source), rules, date)) };
  return { list, report };
}
/** Độ khó tương đối. Bài nghe nói nhanh (≥ 150 từ/phút, tính từ số từ và thời lượng đo được) luôn là "hard". */
export const level = ({ grade: g, kind, words: w, durationSec: d }) => (g == null ? null : kind === 'audio' && d && w / (d / 60) >= 150 ? 'hard' : g < 7 ? 'easy' : g < 11 ? 'medium' : 'hard');

/** Hợp đồng công khai: chỉ các trường này rời khỏi bộ nhớ. Không tóm tắt, không ảnh, không toàn văn. */
export function publicItem(i, source, rules, date) {
  const modes = studyModes(i, rules);
  return {
    id: i.id, kind: i.kind, topic: i.topic ?? null, title: i.title, url: i.url, source: i.source, sourceName: source.name, license: source.license,
    publishedAt: i.publishedAt, language: 'en', words: i.words ?? null, grade: i.grade ?? null, level: level(i), durationSec: i.durationSec ?? null,
    hasTranscript: i.kind === 'audio' ? !!i.hasTranscript : null, modes, bestMode: bestMode(modes), evergreen: i.evergreen, expiresAt: addDays(date, rules.expireDays)
  };
}
