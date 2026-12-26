import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkConfig, loadConfig } from '../src/config.js';
import { buildList, checkEvergreen, compileRules, normalize, parseDate } from '../src/pipeline.js';
import { run } from '../src/run.js';
import { readHistory, validateList } from '../src/store.js';
import { canonicalUrl, itemId, vnDate } from '../src/util.js';
import { ago, config, EN, FR, goodRoutes, net, NOW, rss, rssItem } from './helpers.js';

const cfg = config(), rules = compileRules(cfg.rules);
const norm = (raw, feed = { topic: 'economy' }) => normalize({ briefText: '', fullText: EN, date: ago(5), language: null, ...raw }, { source: cfg.sources[0], feed, feedLanguage: 'en', rules, now: NOW });
const ok = { title: 'A normal headline here', link: 'https://a.test/x' };
const dir = (t) => { const d = mkdtempSync(join(tmpdir(), 'daily-')); t.after(() => rmSync(d, { recursive: true })); return d; };
const economy = (r, items) => ({ ...r, 'https://a.test/economy.xml': rss(items) });

test('lọc link: chỉ https trên tên miền đã duyệt', () => {
  for (const [link, why] of [['http://a.test/x', 'link_invalid'], ['javascript:alert(1)', 'link_invalid'], [null, 'link_invalid'], ['https://evil.test/x', 'domain'], ['https://a.test.evil.test/x', 'domain'], ['https://a.test@evil.test/', 'link_invalid']]) assert.equal(norm({ ...ok, link }).reject, why, String(link));
  assert.equal(norm({ ...ok, link: 'https://a.test/x?utm_source=rss&id=2' }).item.url, 'https://a.test/x?id=2');
});
test('lọc ngày: thiếu, hỏng, tương lai, quá cũ', () => {
  assert.equal(norm({ ...ok, date: null }).reject, 'date_invalid'); assert.equal(norm({ ...ok, date: 'yesterday' }).reject, 'date_invalid');
  assert.equal(norm({ ...ok, date: 'Wed, 24 Feb 2027 12:00:00 +0000' }).reject, 'date_future');
  assert.ok(norm({ ...ok, date: ago(-2) }).item, 'lệch múi giờ vài tiếng vẫn nhận');
  assert.equal(norm({ ...ok, date: ago(8 * 24) }).reject, 'too_old');
  assert.ok(norm({ ...ok, date: ago(8 * 24) }, { topic: 'design' }).item, 'thiết kế cho phép bài cũ hơn');
  assert.equal(parseDate('2026-06-15T01:00:00').toISOString(), '2026-06-15T01:00:00.000Z');
});
test('lọc ngôn ngữ: tiếng Pháp trong feed khai là tiếng Anh', () => assert.equal(norm({ title: 'Pourquoi les villes changent', link: 'https://a.test/fr', fullText: FR }).reject, 'language'));
test('lọc chủ đề nhạy cảm và mục hành chính, khớp nguyên từ', () => {
  assert.equal(norm({ ...ok, title: 'New study on suicide prevention' }).reject, 'blocked');
  assert.equal(norm({ ...ok, briefText: 'Survivors of domestic violence speak' }).reject, 'blocked');
  assert.equal(norm({ ...ok, title: 'Podcast: a new season starts' }).reject, 'excluded');
  assert.ok(norm({ ...ok, title: 'How grapes and drapes sell well' }).item, '"rape" không khớp trong "grapes"');
});
test('phân chủ đề theo tiêu đề, chỉ với feed rộng', () => {
  const t = (title, feed) => norm({ ...ok, title }, feed).item.topic, wide = { topic: 'economy', route: true };
  assert.equal(t('Why investors fear rising debt', wide), 'finance'); assert.equal(t('How brands win shoppers', wide), 'marketing');
  assert.equal(t('What AI means for work', wide), 'technology'); assert.equal(t('She said it was fine', wide), 'economy');
  assert.equal(t('How brands win shoppers', { topic: 'economy' }), 'economy');
});
test('từ nhiều nghĩa không kéo bài sang Tài chính (lỗi thấy khi chạy thật)', () => {
  const t = (title) => norm({ ...ok, title }, { topic: 'science', route: true }).item.topic;
  for (const x of ['Bond-breaking reactions prefer loops', 'Why river banks collapse in spring', 'She deserves credit for the find', 'How the brain shares memories', 'Sleep debt and the ageing body']) assert.equal(t(x), 'science', x);
  for (const x of ['What the bond market is telling us', 'How credit scores really work', 'Why central banks raise interest rates']) assert.equal(t(x), 'finance', x);
});
test('mỗi ngày có ít nhất 2 bài vừa trọn 5 phút, ưu tiên bài mới ngắn', async () => {
  const c = config(); c.evergreen = c.evergreen.map((e) => (e.kind === 'article' ? { ...e, words: 900 } : { ...e, durationSec: 300 }));
  c.evergreen[0].words = 300; c.evergreen[3].words = 300;
  const long = EN.repeat(5), r = Object.fromEntries(Object.entries(goodRoutes()).map(([k, v]) => [k, v.replaceAll(EN, long)]));
  const a = await buildList(c, net(r).client, NOW); assert.equal(a.report.quick, 2); assert.ok(a.list.items.filter((i) => i.bestMode === 5).every((i) => i.evergreen));
  r['https://a.test/economy.xml'] = rss([1, 2, 3, 4].map((i) => rssItem({ title: `Economy piece number ${i}`, link: `https://a.test/e/${i}`, date: ago(i), text: i === 4 ? EN : long })));
  const b = await buildList(c, net(r).client, NOW); assert.ok(b.list.items.some((i) => i.url === 'https://a.test/e/4' && i.bestMode === 5)); assert.deepEqual(validateList(b.list, c), []);
});
test('số từ chỉ ghi khi feed có toàn văn', () => {
  assert.equal(norm(ok).item.words, 192); assert.equal(norm({ ...ok, fullText: '', briefText: EN }).item.words, null);
  assert.equal(norm({ ...ok, fullText: EN + ' Read more' }).item.words, null);
});
test('chống trùng: cùng link khác tham số, cùng tiêu đề khác link, hai feed', async () => {
  const n = net({ ...economy(goodRoutes(), [rssItem({ title: 'Same story today', link: 'https://a.test/s?utm_medium=x' }), rssItem({ title: 'Same story today', link: 'https://a.test/s/' }), rssItem({ title: 'Same Story — Today!', link: 'https://a.test/other' })]), 'https://a.test/science.xml': rss([rssItem({ title: 'Same story today', link: 'https://a.test/s' })]) });
  const { list, report } = await buildList(cfg, n.client, NOW);
  assert.equal(list.items.filter((i) => /same story/i.test(i.title)).length, 1); assert.equal(report.duplicates, 3);
});
test('danh sách đạt hợp đồng và KHÔNG chứa toàn văn, tóm tắt hay ảnh', async (t) => {
  const d = dir(t), r = await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW });
  assert.equal(r.status, 'published'); assert.equal(r.date, '2026-06-15'); assert.equal(r.list.items.length, 15);
  const files = readdirSync(d, { recursive: true }).filter((f) => f.endsWith('.json')); assert.equal(files.length, 3);
  for (const f of files) { const s = readFileSync(join(d, f), 'utf8'); assert.ok(!s.includes('went to the market') && !/<p>|\.jpg|summary|description/.test(s), f); }
});
test('chủ đề thiếu bài mới thì lấy bài bền vững, xoay vòng bài lâu chưa dùng', async () => {
  const r = { ...goodRoutes(), 'https://a.test/design.xml': rss([]) }, hist = [];
  const seen = [];
  for (let d = 0; d < 3; d++) {
    const now = new Date(+NOW + d * 86400000), { list } = await buildList(cfg, net(r).client, now, hist); hist.push(list);
    const x = list.items.filter((i) => i.topic === 'design'); assert.equal(x.length, 2); assert.ok(x.every((i) => i.evergreen && i.publishedAt === null)); seen.push(...x.map((i) => i.id));
  }
  assert.equal(new Set(seen.slice(0, 3)).size, 3, 'ba lượt đầu là ba bài khác nhau');
});
test('bài mới đã dùng hôm trước không lặp lại', async () => {
  const a = (await buildList(cfg, net(goodRoutes()).client, NOW)).list;
  const b = (await buildList(cfg, net(goodRoutes()).client, new Date(+NOW + 86400000), [a])).list, ids = new Set(a.items.filter((i) => !i.evergreen).map((i) => i.id));
  assert.ok(b.items.every((i) => i.evergreen || !ids.has(i.id)));
});
test('một nguồn không chiếm quá 3 bài mỗi chủ đề', async () => {
  const n = net(economy(goodRoutes(), [1, 2, 3, 4, 5, 6].map((i) => rssItem({ title: `Economy story number ${i}`, link: `https://a.test/e/${i}` }))));
  assert.equal((await buildList(cfg, n.client, NOW)).list.items.filter((i) => i.topic === 'economy').length, 3);
});
test('link chết bị bỏ, thay bằng bài khác; chỉ kiểm bài được chọn', async () => {
  const n = net({ ...goodRoutes(), 'https://a.test/economy/1': { status: 404 }, 'https://e.test/audio/1': { status: 410 } });
  const { list, report } = await buildList(cfg, n.client, NOW);
  assert.ok(!list.items.some((i) => /a\.test\/economy\/1$|audio\/1$/.test(i.url))); assert.equal(list.items.filter((i) => i.topic === 'economy').length, 2);
  assert.equal(list.items.filter((i) => i.kind === 'audio').length, 3); assert.deepEqual(report.deadLinks.find((x) => /economy/.test(x.url)).error, 'http');
  assert.ok(n.calls.filter((c) => c.url.startsWith('https://e.test/')).length <= 6);
});
test('một nguồn chết: vẫn có danh sách; mọi feed chết: dùng bộ bền vững', async (t) => {
  const r = goodRoutes(); r['https://b.test/robots.txt'] = new Error('ECONNREFUSED');
  const one = await run({ cfg, client: net(r).client, dir: dir(t), now: NOW }); assert.equal(one.status, 'published'); assert.equal(one.feeds.filter((f) => !f.ok).length, 1);
  const all = await run({ cfg, client: net({ 'https://a.test/robots.txt': { status: 500 }, 'https://b.test/robots.txt': { status: 500 } }).client, dir: dir(t), now: NOW });
  assert.equal(all.status, 'published'); assert.ok(all.list.items.every((i) => i.evergreen));
});
test('không còn gì dùng được: từ chối và GIỮ danh sách cũ', async (t) => {
  const d = dir(t); await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW });
  const before = readFileSync(join(d, 'index.json'), 'utf8'), dead = Object.fromEntries(['a', 'b', 'e'].map((h) => [`https://${h}.test/robots.txt`, { status: 500 }]));
  const r = await run({ cfg, client: net(dead).client, dir: d, now: new Date(+NOW + 86400000) });
  assert.equal(r.status, 'rejected'); assert.equal(readFileSync(join(d, 'index.json'), 'utf8'), before); assert.equal(readHistory(d).length, 1);
});
test('chạy lần hai trong ngày: không gọi mạng; ngày tính theo giờ Việt Nam', async (t) => {
  const d = dir(t); await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW });
  const n = net(goodRoutes()); assert.equal((await run({ cfg, client: n.client, dir: d, now: new Date(+NOW + 5400000) })).status, 'exists'); assert.equal(n.calls.length, 0);
  assert.equal(vnDate(new Date('2026-06-15T16:59:59Z')), '2026-06-15'); assert.equal(vnDate(new Date('2026-06-15T17:00:00Z')), '2026-06-16');
});
test('file danh sách hôm nay bị hỏng thì lượt sau dựng lại', async (t) => {
  const d = dir(t); await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW }); writeFileSync(join(d, 'lists/2026-06-15.json'), '{"cut');
  assert.equal((await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW })).status, 'published');
});
test('tắt một nguồn: bài của nguồn biến khỏi mọi ngày, kể cả khi lượt chạy bị từ chối', async (t) => {
  const d = dir(t); for (let i = 0; i < 3; i++) await run({ cfg, client: net(goodRoutes()).client, dir: d, now: new Date(+NOW + i * 86400000), force: true });
  assert.ok(readHistory(d).some((l) => l.items.some((i) => i.source === 'a')));
  const off = config(); off.sources[0].enabled = false;
  const dead = Object.fromEntries(['b', 'e'].map((h) => [`https://${h}.test/robots.txt`, { status: 500 }]));
  const r = await run({ cfg: off, client: net(dead).client, dir: d, now: new Date(+NOW + 3 * 86400000) });
  assert.equal(r.status, 'rejected'); assert.ok(r.purged > 0); assert.ok(!readHistory(d).some((l) => l.items.some((i) => i.source === 'a')));
});
test('chỉ giữ 30 ngày', async (t) => {
  const d = dir(t); await run({ cfg, client: net(goodRoutes()).client, dir: d, now: new Date(+NOW - 31 * 86400000) }); await run({ cfg, client: net(goodRoutes()).client, dir: d, now: NOW });
  assert.deepEqual(readHistory(d).map((l) => l.date), ['2026-06-15']);
});
test('nguồn nhóm C/D không bao giờ được gọi; cấu hình báo lỗi', async (t) => {
  const c = config(); c.sources[1].group = 'C'; const n = net(goodRoutes());
  await buildList(c, n.client, NOW); assert.ok(!n.calls.some((x) => x.url.includes('b.test')));
  await assert.rejects(run({ cfg: c, client: n.client, dir: dir(t), now: NOW }), /nhóm C chưa được duyệt/);
});
test('cửa kiểm cuối bắt danh sách bị sửa', async () => {
  const { list } = await buildList(cfg, net(goodRoutes()).client, NOW); assert.deepEqual(validateList(list, cfg), []);
  const bad = (f) => { const l = structuredClone(list); f(l.items[0], l); return validateList(l, cfg).length > 0; };
  assert.ok(bad((i) => { i.summary = 'x'; })); assert.ok(bad((i) => { i.url = 'https://evil.test/'; })); assert.ok(bad((i) => { i.title = '<b>hello there</b>'; }));
  assert.ok(bad((i) => { i.words = 0; })); assert.ok(bad((i, l) => l.items.push(i))); assert.ok(bad((i) => { i.source = 'zzz'; })); assert.ok(bad((i, l) => { l.items = l.items.filter((x) => x.topic !== 'design'); }));
});
test('kiểm link bộ bền vững hằng tuần', async () => {
  const r = await checkEvergreen(cfg, net({ 'https://e.test/design/2': { status: 404 } }).client);
  assert.deepEqual(r, { checked: 23, dead: [{ url: 'https://e.test/design/2', error: 'http' }] });
});
test('link chuẩn hoá và id ổn định', () => {
  assert.equal(canonicalUrl('https://A.test/x?b=2&a=1&fbclid=9#s'), 'https://a.test/x?a=1&b=2#s'); assert.equal(itemId('https://a.test/x/'), itemId('https://a.test/x'));
});
test('cấu hình thật: đạt, đúng nguồn PO duyệt, bộ bền vững đủ số lượng', () => {
  const c = loadConfig(), r = checkConfig(c, '2026-12-26'); assert.deepEqual(r, { errors: [], warnings: [] });
  assert.deepEqual(c.sources.map((s) => s.id).sort(), ['cfpb', 'digital-gov', 'federal-reserve', 'global-voices', 'mit-news', 'nasa', 'nist', 'our-world-in-data', 'sba', 'the-conversation', 'voa-learning-english']);
  assert.equal(checkConfig(c, '2027-05-01').warnings.length, 11);
  const n = (t) => c.evergreen.filter((e) => e.topic === t && e.kind === 'article').length;
  assert.ok(n('finance') >= 12); assert.ok(n('design') >= 12); assert.ok(n('marketing') >= 8); assert.ok(c.evergreen.filter((e) => e.kind === 'audio' && e.durationSec > 0).length >= 20);
});
