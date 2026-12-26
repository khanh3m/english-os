import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { approved } from './config.js';
import { addDays, canonicalUrl, hostAllowed, itemId } from './util.js';

const FILE = /^\d{4}-\d\d-\d\d\.json$/;
const KEYS = ['id', 'kind', 'topic', 'title', 'url', 'source', 'sourceName', 'license', 'publishedAt', 'language', 'words', 'grade', 'level', 'durationSec', 'hasTranscript', 'modes', 'bestMode', 'evergreen', 'expiresAt'];

/** Cửa cuối trước khi công bố. Trả danh sách lỗi; rỗng = đạt. */
export function validateList(list, cfg, { partial = false } = {}) {
  const err = [], src = new Map(approved(cfg).map((s) => [s.id, s])), ids = new Set();
  if (list?.schemaVersion !== 1 || !/^\d{4}-\d\d-\d\d$/.test(list.date || '') || !Array.isArray(list.items)) return ['khung danh sách sai'];
  if (Object.keys(list).sort().join() !== 'date,generatedAt,items,schemaVersion') err.push('có trường lạ ở khung');
  for (const i of list.items) {
    const e = (m) => err.push(`${String(i.url).slice(0, 80)}: ${m}`), s = src.get(i.source);
    if (Object.keys(i).join() !== KEYS.join()) e('trường không đúng hợp đồng');
    if (!s) { e('nguồn chưa duyệt'); continue; }
    if (canonicalUrl(i.url) !== i.url || !hostAllowed(i.url, s.domains)) e('link sai');
    if (i.id !== itemId(i.url)) e('id sai');
    if (ids.has(i.id)) e('trùng'); ids.add(i.id);
    if (typeof i.title !== 'string' || i.title.length < 8 || i.title.length > 300 || /[\u0000-\u001f]|<[a-z!/]/i.test(i.title)) e('tiêu đề sai');
    if (!['article', 'audio'].includes(i.kind) || i.language !== 'en') e('loại hoặc ngôn ngữ sai');
    if (i.kind === 'article' && !cfg.topics.includes(i.topic)) e('chủ đề sai');
    if (!i.evergreen && !Number.isFinite(Date.parse(i.publishedAt))) e('ngày sai');
    for (const k of ['words', 'grade', 'durationSec']) if (i[k] !== null && !(i[k] > 0)) e(`${k} phải null hoặc > 0`);
  }
  if (!partial) for (const t of cfg.topics) {
    const n = list.items.filter((i) => i.topic === t && i.kind === 'article').length;
    if (n < 1) err.push(`chủ đề ${t} không có bài`); if (n > cfg.rules.perTopicMax) err.push(`chủ đề ${t} quá nhiều bài`);
  }
  if (!partial && !list.items.some((i) => i.kind === 'audio')) err.push('không có bài nghe');
  return err;
}
export function readHistory(dir) {
  let names = []; try { names = readdirSync(join(dir, 'lists')).filter((f) => FILE.test(f)).sort(); } catch { return []; }
  return names.flatMap((f) => { try { const l = JSON.parse(readFileSync(join(dir, 'lists', f), 'utf8')); return l.date + '.json' === f && Array.isArray(l.items) ? [l] : []; } catch { return []; } });
}
const write = (path, data) => { writeFileSync(path + '.tmp', JSON.stringify(data, null, 1) + '\n'); renameSync(path + '.tmp', path); };

/** Ghi danh sách mới (nếu có), bỏ ngày cũ, và gỡ mục của nguồn đã tắt khỏi MỌI ngày còn lưu. */
export function publish(dir, cfg, list, today) {
  mkdirSync(join(dir, 'lists'), { recursive: true });
  if (list) write(join(dir, 'lists', `${list.date}.json`), list);
  const ok = new Map(approved(cfg).map((s) => [s.id, s])), from = addDays(today, -cfg.rules.keepDays + 1);
  let purged = 0; const dates = [];
  for (const l of readHistory(dir)) {
    const f = join(dir, 'lists', `${l.date}.json`);
    if (l.date < from) { rmSync(f); continue; }
    const items = l.items.filter((i) => ok.has(i.source) && hostAllowed(i.url, ok.get(i.source).domains));
    if (items.length !== l.items.length) { purged += l.items.length - items.length; write(f, { ...l, items }); }
    dates.push(l.date);
  }
  write(join(dir, 'index.json'), { schemaVersion: 1, latest: dates.at(-1) ?? null, dates });
  return { purged, dates };
}
