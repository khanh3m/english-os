// Nhóm DC — lõi Daily Discovery V3.9 (P8-WP2), chạy thuần bằng Node, dữ liệu tổng hợp, không mạng.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { data } from '../../frontend/build-v39.mjs';

const C = new Function(fs.readFileSync(new URL('../../frontend/src/daily-core.js', import.meta.url), 'utf8') + '\nreturn DailyCore;')();
const SRC = { s1: { name: 'Nguồn thử', license: 'thử', domains: ['news.example.com'] } };
const DAY = '2027-01-10';
let n = 0;
const mk = (o = {}) => { const id = (++n).toString(16).padStart(16, '0'); return { id, kind: 'article', topic: 'marketing', title: 'Synthetic title number ' + n, url: `https://news.example.com/${n}`, source: 's1', publishedAt: '2027-01-09T00:00:00.000Z', language: 'en', words: 800, level: 'medium', durationSec: null, hasTranscript: null, modes: { 5: { fit: 'part', words: 600 }, 10: { fit: 'full', words: 800 }, 20: { fit: 'full', words: 800 } }, evergreen: false, expiresAt: '2027-02-10', ...o }; };
const audio = (o = {}) => mk({ kind: 'audio', topic: null, words: null, durationSec: 300, hasTranscript: true, modes: { 5: { fit: 'part', seconds: 240 }, 10: { fit: 'full', seconds: 300 }, 20: { fit: 'full', seconds: 300 } }, ...o });
const list = (items, date = DAY) => C.cleanList({ schemaVersion: 1, date, items }, SRC);
const pool = (items, ever = [], day = DAY) => C.buildPool([list(items)].filter(Boolean), ever.map((x) => C.cleanItem({ ...x, evergreen: true }, SRC)), day);
const fav = (...t) => { const s = C.newState(); s.prefs.mode = 'fav'; s.prefs.topics = t; return s; };

test('DC-1 dữ liệu không tin cậy: chỉ nhận https đúng tên miền của nguồn, chữ thuần, đúng loại', () => {
  assert.ok(C.cleanItem(mk(), SRC));
  for (const bad of [{ url: 'http://news.example.com/a' }, { url: 'javascript:alert(1)' }, { url: 'https://evil.example/a' }, { url: 'https://news.example.com.evil.example/a' }, { url: 'https://u:p@news.example.com/a' }, { url: 'https://news.example.com:8443/a' }, { url: 'x' },
    { source: 'la' }, { source: '__proto__' }, { source: 'constructor' }, { id: '../../x' }, { kind: 'video' }, { language: 'vi' }, { topic: 'logistics' }, { topic: 'x' }, { title: 'ngắn' }, { title: 'x'.repeat(301) }, { title: 5 }]) assert.equal(C.cleanItem(mk(bad), SRC), null, JSON.stringify(bad));
  assert.equal(C.cleanItem(null, SRC), null);
  for (const x of [mk(), audio()]) { const once = C.cleanItem(x, SRC); assert.deepEqual(C.cleanItem(JSON.parse(JSON.stringify(once)), SRC), once, 'làm sạch lần hai không mất dữ liệu'); }
  assert.equal(C.cleanItem(mk({ title: 'Safe\u202etitle\u0000 with\n controls' }), SRC).title, 'Safe title with controls');
});
test('DC-2 không biết thì null, không thành 0; danh sách hỏng → null; mục hỏng bị bỏ riêng', () => {
  const i = C.cleanItem(mk({ words: 0, level: 'x', publishedAt: 'hôm qua', modes: {}, durationSec: -1 }), SRC);
  assert.deepEqual([i.words, i.level, i.publishedAt, i.durationSec, i.modes[10]], [null, null, null, null, { fit: 'unknown' }]);
  for (const bad of [null, {}, { schemaVersion: 2, date: DAY, items: [mk()] }, { schemaVersion: 1, date: '10/01', items: [mk()] }, { schemaVersion: 1, date: '2027-13-45', items: [mk()] }, { schemaVersion: 1, date: DAY, items: [] }]) assert.equal(C.cleanList(bad, SRC), null);
  const a = mk(); assert.equal(list([a, a, mk({ url: 'http://x' }), 7]).items.length, 1);
});
test('DC-3 ngày Daily: đổi lúc 21:30 giờ Việt Nam, đúng qua nửa đêm UTC và giao thừa', () => {
  assert.equal(C.dayKey(Date.parse('2026-12-31T14:29:59Z'), '21:30'), '2026-12-30');
  assert.equal(C.dayKey(Date.parse('2026-12-31T14:30:00Z'), '21:30'), '2026-12-31');
  assert.equal(C.dayKey(Date.parse('2026-12-31T18:00:00Z'), '21:30'), '2026-12-31', '01:00 ngày 1/1 VN vẫn là danh sách tối 31/12');
  assert.equal(C.dayKey(Date.parse('2026-12-31T18:00:00Z'), '00:00'), '2027-01-01');
});
test('DC-4 ổn định trong ngày; cùng dữ liệu cho cùng kết quả; đổi sở thích thì chọn lại', () => {
  const p = pool([mk(), mk({ topic: 'science' }), mk({ topic: 'economy' }), audio(), audio()]), s = C.newState();
  const a = C.ensureDay(s, p, DAY), b = C.ensureDay(s, p, DAY);
  assert.equal(a.article.id, b.article.id); assert.equal(a.audio.id, b.audio.id);
  assert.equal(C.ensureDay(C.newState(), p, DAY).article.id, a.article.id);
  s.prefs.mode = 'fav'; s.prefs.topics = ['science'];
  assert.equal(C.ensureDay(s, p, DAY).article.topic, 'science');
  C.mark(s, a.article, 'done', DAY);
  assert.ok(C.ensureDay(s, p, DAY).article, 'đánh dấu đã đọc không làm thẻ biến mất ngay');
});
test('DC-5 chủ đề xoay vòng: 6 ngày liên tiếp không lặp chủ đề', () => {
  const p = pool(C.AUTO_TOPICS.flatMap((t) => Array.from({ length: 8 }, () => mk({ topic: t })))), s = C.newState(), got = [];
  for (let d = 0; d < 6; d++) got.push(C.ensureDay(s, { ...p, latest: C.addDays(DAY, d) }, C.addDays(DAY, d)).article.topic);
  assert.equal(new Set(got).size, 6, got.join());
});
test('DC-6 đổi bài không lặp tới khi hết; hết thì null; xem lại từ đầu không trả bài đã đọc hoặc đã ẩn', () => {
  const xs = [mk(), mk(), mk(), mk()], p = pool(xs), s = fav('marketing');
  const first = C.ensureDay(s, p, DAY).article, seen = [first.id];
  C.mark(s, first, 'done', DAY);
  for (let i = 0; i < 3; i++) { const x = C.swap(s, p, DAY, 'article'); assert.ok(!seen.includes(x.id)); seen.push(x.id); }
  C.mark(s, xs.find((x) => x.id === seen[3]), 'hidden', DAY);
  assert.equal(C.swap(s, p, DAY, 'article'), null);
  assert.equal(C.ensureDay(s, p, DAY).article, null, 'mở lại trang vẫn nói hết bài, không lặp âm thầm');
  const again = new Set([C.restart(s, p, DAY, 'article').id]); for (let x; (x = C.swap(s, p, DAY, 'article'));) again.add(x.id);
  assert.deepEqual([...again].sort(), [seen[1], seen[2]].sort());
});
test('DC-7 bài đã đọc hoặc ẩn không quay lại trong 30 ngày, sau đó được quên; bài đã lưu thì giữ', () => {
  const x = C.cleanItem(mk(), SRC), s = C.newState(); C.mark(s, x, 'done', DAY); C.save(s, x, true, DAY);
  const at = (d) => C.cleanState(JSON.parse(JSON.stringify(s)), SRC, C.addDays(DAY, d));
  assert.ok(at(30).seen[x.id]); assert.equal(at(31).seen[x.id], undefined); assert.ok(at(400).saved[x.id]);
  assert.equal(C.pick('article', pool([x]), at(30), DAY), null);
});
test('DC-8 dự phòng: bài mới trước, hết thì bài bền lâu cùng chủ đề; bỏ danh sách quá 7 ngày, ngày tương lai và bài hết hạn', () => {
  const e = mk({ topic: 'design', publishedAt: null }), s = fav('design');
  assert.equal(C.ensureDay(s, pool([mk()], [e]), DAY).article.id, e.id);
  const l = (d, o) => list([mk({ title: 'Synthetic list ' + d, ...o })], C.addDays(DAY, d));
  const p = C.buildPool([l(0, { expiresAt: C.addDays(DAY, -1) }), l(-6), l(-7), l(1)], [], DAY);
  assert.deepEqual(p.items.map((i) => i.title), ['Synthetic list -6']);
  assert.equal(C.buildPool([l(-7)], [], DAY).latest, null, 'danh sách 7 ngày tuổi không còn dùng');
});
test('DC-9 độ khó là ưu tiên, không phải bộ lọc; "Chưa rõ" không bị loại; phản hồi chỉ nghiêng trong ±2 và hoàn tác được', () => {
  const h = mk({ level: 'hard' }), u = mk({ level: null }), z = mk({ level: 'easy' }), p = pool([h, u, z]), s = fav('marketing'); s.prefs.level = 'easy';
  const got = [C.ensureDay(s, p, DAY).article.id, C.swap(s, p, DAY, 'article').id, C.swap(s, p, DAY, 'article').id];
  assert.deepEqual(got, [z.id, u.id, h.id]);
  const t = C.newState(); for (let i = 0; i < 6; i++) C.rate(t, C.cleanItem(mk(), SRC), 'yes'); assert.equal(t.weight.marketing, 2);
  const r = C.newState(), x = C.cleanItem(mk(), SRC); C.rate(r, x, 'yes'); C.rate(r, x, 'no'); assert.equal(r.weight.marketing, -1); C.rate(r, x, 'no'); assert.equal(r.weight.marketing, 0); assert.deepEqual(r.feedback, {});
});
test('DC-10 trạng thái lưu bị hỏng hoặc sửa tay: không ném lỗi, link lạ trong "đã lưu" bị loại', () => {
  for (const bad of [null, 1, 'x', [], { v: 2 }, { v: 1, prefs: 5, day: [], saved: 'x', seen: null, log: { x: 1 } }]) assert.equal(C.cleanState(bad, SRC, DAY).prefs.mode, 'auto');
  const evil = mk({ url: 'javascript:alert(1)' }), s = C.cleanState({ v: 1, prefs: { minutes: 7, time: '99:99', topics: ['x', 'design'], fetch: false }, saved: { [evil.id]: { item: evil, on: DAY } } }, SRC, DAY);
  assert.deepEqual([s.saved, s.prefs.minutes, s.prefs.time, s.prefs.topics, s.prefs.fetch], [{}, 10, '21:30', ['design'], false]);
  const round = C.newState(); C.ensureDay(round, pool([mk(), audio()]), DAY); const x = C.cleanItem(mk(), SRC); C.save(round, x, true, DAY);
  assert.deepEqual(C.cleanState(JSON.parse(JSON.stringify(round)), SRC, DAY), JSON.parse(JSON.stringify(round)), 'lưu rồi đọc lại không mất gì');
});
test('DC-11 chủ đề chưa có nguồn: không âm thầm đổi sang chủ đề khác', () => {
  const s = fav('logistics'); assert.deepEqual(C.activeTopics(s.prefs), []); assert.equal(C.pick('article', pool([mk()]), s, DAY), null);
  assert.deepEqual(C.activeTopics(fav('logistics', 'design').prefs), ['design']); assert.equal(C.activeTopics(fav().prefs).length, 6);
});
const res = (body, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
test('DC-12 bộ nối nguồn thật (giả lập fetch): chỉ GET file tĩnh, không cookie, không referrer, tối đa 7 ngày, chịu lỗi từng file', async () => {
  const calls = [], dates = Array.from({ length: 12 }, (_, i) => C.addDays(DAY, i - 10));
  const a = C.remoteAdapter({ base: 'https://x.invalid/', fetchImpl: async (u, o) => { calls.push([u, o]); if (u.endsWith('index.json')) return res({ schemaVersion: 1, latest: DAY, dates: [...dates, '../../etc', 5] }); return u.includes(DAY) ? res('hỏng', false) : res({ schemaVersion: 1, date: '2027-01-09', items: [mk()] }); } });
  assert.equal((await a.load(DAY)).length, 6);
  assert.equal(calls.length, 8);
  for (const [u, o] of calls) { assert.match(u, /^https:\/\/x\.invalid\/(index\.json|lists\/\d{4}-\d\d-\d\d\.json)$/); assert.deepEqual([o.method, o.credentials, o.referrerPolicy, o.redirect, o.body], ['GET', 'omit', 'no-referrer', 'error', undefined]); }
});
test('DC-13 bộ nối nguồn thật: phân loại mất mạng / quá giờ / HTTP / dữ liệu hỏng / quá lớn', async () => {
  const code = async (f, o = {}) => C.remoteAdapter({ base: 'https://x.invalid/', fetchImpl: f, ...o }).load(DAY).then(() => 'ok', (e) => e.code);
  assert.equal(await code(async () => { throw new TypeError('Failed to fetch'); }), 'offline');
  assert.equal(await code((u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('x', 'AbortError')))), { timeoutMs: 20 }), 'timeout');
  assert.equal(await code(async () => res('', false)), 'http');
  assert.equal(await code(async () => res('<html>')), 'invalid');
  assert.equal(await code(async () => res({ schemaVersion: 9 })), 'invalid');
  assert.equal(await code(async () => res('x'.repeat(50)), { maxBytes: 10 }), 'invalid');
  assert.equal(await code(async () => res({ schemaVersion: 1, dates: [] })), 'ok');
});
test('DC-14 dữ liệu nhúng: 26 mục mẫu và 71 bài bền vững đều qua kiểm tra; chỉ có trường công khai, không có toàn văn', () => {
  const d = data();
  assert.equal(C.cleanList(d.lists[0], d.sources).items.length, 26);
  assert.equal(C.cleanList({ schemaVersion: 1, date: DAY, items: d.evergreen }, d.sources).items.length, 71);
  const allowed = ['id', 'kind', 'topic', 'title', 'url', 'source', 'sourceName', 'license', 'publishedAt', 'language', 'words', 'grade', 'level', 'durationSec', 'hasTranscript', 'modes', 'bestMode', 'evergreen', 'expiresAt'];
  for (const i of [...d.lists[0].items, ...d.evergreen]) assert.deepEqual(Object.keys(i).filter((k) => !allowed.includes(k)), []);
});
