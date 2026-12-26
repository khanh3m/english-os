import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, USER_AGENT } from '../src/client.js';
import { parseRobots } from '../src/robots.js';
import { net } from './helpers.js';

const P = { domains: ['a.test'], minDelaySec: 3 };
const code = (c) => (e) => e.code === c;

test('robots: nhóm riêng, luật dài nhất thắng, * và $', () => {
  const r = parseRobots('User-agent: *\nDisallow: /p\nAllow: /p/ok\nDisallow: /*.pdf$\nCrawl-delay: 10\n\nUser-agent: badbot\nDisallow: /', 'english-os-daily/0.1');
  assert.equal(r.allowed('https://a.test/p/x'), false); assert.equal(r.allowed('https://a.test/p/ok/1'), true);
  assert.equal(r.allowed('https://a.test/f.pdf'), false); assert.equal(r.allowed('https://a.test/f.pdf?x'), true); assert.equal(r.delaySec, 10);
  const mine = parseRobots('User-agent: *\nDisallow:\n\nUser-agent: english-os-daily\nDisallow: /', 'english-os-daily/0.1');
  assert.equal(mine.allowed('https://a.test/'), false);
  assert.equal(parseRobots('', 'x').allowed('https://a.test/'), true);
});
test('tên công cụ trung thực, robots đọc trước và chỉ một lần', async () => {
  const n = net(); await n.client.get('https://a.test/1', P); await n.client.get('https://a.test/2', P);
  assert.deepEqual(n.calls.map((c) => c.url), ['https://a.test/robots.txt', 'https://a.test/1', 'https://a.test/2']);
  assert.ok(n.calls.every((c) => c.headers['user-agent'] === USER_AGENT));
  assert.deepEqual(Object.keys(n.calls[1].headers).sort(), ['accept', 'user-agent']);
});
test('giới hạn tần suất: cùng tên miền tuần tự và cách ≥ khoảng nghỉ, theo Crawl-delay nếu dài hơn', async () => {
  for (const [robots, gap] of [[undefined, 3000], ['User-agent: *\nCrawl-delay: 10', 10000]]) {
    const n = net(robots ? { 'https://a.test/robots.txt': robots } : {});
    await Promise.all([1, 2, 3].map((i) => n.client.get(`https://a.test/${i}`, P)));
    assert.equal(n.overlap, false); const t = n.calls.map((c) => c.t);
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= gap, `${t}`);
  }
});
test('robots cấm thì không gọi trang; robots 5xx hoặc lỗi mạng thì coi là cấm', async () => {
  const n = net({ 'https://a.test/robots.txt': 'User-agent: *\nDisallow: /feed' });
  await assert.rejects(n.client.get('https://a.test/feed', P), code('robots')); assert.equal(n.calls.length, 1);
  for (const bad of [{ status: 500 }, new Error('ECONNRESET')]) {
    const m = net({ 'https://a.test/robots.txt': bad });
    await assert.rejects(m.client.get('https://a.test/1', P), code('host_stopped')); assert.equal(m.calls.length, 1);
  }
});
test('429/503: dừng cả tên miền trong lượt này, không thử lại', async () => {
  const n = net({ 'https://a.test/1': { status: 429 } });
  await assert.rejects(n.client.get('https://a.test/1', P), code('busy'));
  await assert.rejects(n.client.get('https://a.test/2', P), code('host_stopped')); assert.equal(n.calls.length, 2);
});
test('chuyển hướng: trong tên miền thì theo, ra ngoài hoặc xuống http thì chặn, vòng lặp thì dừng', async () => {
  const to = (l) => ({ status: 301, headers: { location: l } });
  const n = net({ 'https://a.test/1': to('/2'), 'https://a.test/x': to('https://evil.test/'), 'https://a.test/h': to('http://a.test/2'), 'https://a.test/loop': to('/loop') });
  assert.equal((await n.client.get('https://a.test/1', P)).url, 'https://a.test/2');
  await assert.rejects(n.client.get('https://a.test/x', P), code('domain'));
  await assert.rejects(n.client.get('https://a.test/h', P), code('bad_url'));
  await assert.rejects(n.client.get('https://a.test/loop', P), code('redirects'));
  assert.ok(!n.calls.some((c) => c.url.includes('evil') || c.url.startsWith('http:')));
});
test('chặn http, javascript:, tên miền lạ và cổng lạ trước khi gọi mạng', async () => {
  const n = net();
  for (const u of ['http://a.test/', 'javascript:alert(1)', 'https://a.test:8080/', 'https://a.test@evil.test/', 'https://sub.a.test/']) await assert.rejects(n.client.get(u, P));
  assert.equal(n.calls.length, 0);
});
test('quá dung lượng, quá thời gian', async () => {
  const n = net({ 'https://a.test/big': { body: 'x'.repeat(5000) } });
  await assert.rejects(n.client.get('https://a.test/big', P, { maxBytes: 1000 }), code('too_large'));
  const slow = createClient({ timeoutMs: 20, fetchImpl: (u, { signal }) => u.endsWith('robots.txt') ? Promise.resolve(new Response('', { status: 404 })) : new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('abort')))), sleep: async () => {} });
  await assert.rejects(slow.get('https://a.test/1', P), code('timeout'));
});
