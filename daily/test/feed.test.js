import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTitle, decodeBytes, FeedError, parseFeed } from '../src/feed.js';
import { detectLanguage, gradeLevel } from '../src/text.js';
import { atom, EN, FR, rss, rssItem } from './helpers.js';

test('đọc RSS và Atom, chọn đúng link bài', () => {
  const r = parseFeed(rss([rssItem({ title: 'Cats & dogs', link: 'https://a.test/1?x=1&y=2' })]));
  assert.equal(r.items[0].title, 'Cats & dogs'); assert.equal(r.items[0].link, 'https://a.test/1?x=1&y=2'); assert.equal(r.language, 'en');
  const a = parseFeed(atom([{ title: 'Atom title', link: 'https://a.test/2' }]));
  assert.equal(a.items[0].link, 'https://a.test/2'); assert.equal(a.language, 'en-US'); assert.match(a.items[0].fullText, /^The people/);
});
test('feed rỗng hợp lệ; feed hỏng hoặc là trang HTML thì báo lỗi', () => {
  assert.equal(parseFeed(rss([])).items.length, 0);
  assert.throws(() => parseFeed('<html><body>Error</body></html>'), FeedError);
  assert.equal(parseFeed(rss([rssItem({ title: 'Whole item', link: 'https://a.test/1' })]).slice(0, -60) + '<item><title>cut').items.length <= 1, true);
});
test('từ chối DOCTYPE và ENTITY (XXE, billion laughs)', () => {
  assert.throws(() => parseFeed('<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss></rss>'), /DOCTYPE/);
});
test('bảng mã: theo header, theo khai báo XML, và báo lỗi khi lạ', () => {
  const b = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><rss>caf\xe9</rss>', 'latin1');
  assert.match(decodeBytes(b), /café/); assert.match(decodeBytes(Buffer.from('é'), 'text/xml; charset=utf-8'), /é/);
  assert.throws(() => decodeBytes(b, 'text/xml; charset=nope-1'), FeedError);
});
test('tiêu đề luôn là chữ thuần, kể cả khi bị mã hoá nhiều lớp', () => {
  assert.equal(cleanTitle('AT&amp;amp;T &#8217;n\n  roll'), 'AT&T ’n roll');
  assert.equal(cleanTitle('Hi <script>alert(1)</script>there'), 'Hi there');
  assert.equal(cleanTitle('Hi &lt;img src=x onerror=alert(1)&gt; there'), 'Hi there');
  assert.equal(cleanTitle('Hi &amp;lt;script&amp;gt;alert(1)'), 'Hi');
  assert.equal(cleanTitle('safe\u202Eevil\u0000'), 'safe evil');
  assert.equal(cleanTitle('5 < 6 and prices'), '5 < 6 and prices');
});
test('ngôn ngữ: nội dung thắng nhãn khai báo', () => {
  assert.deepEqual(detectLanguage(FR, 'en-US'), { lang: 'fr', basis: 'text' });
  assert.equal(detectLanguage(EN, 'fr').lang, 'en');
  assert.deepEqual(detectLanguage('Quantum leap', 'en-US'), { lang: 'en', basis: 'declared' });
  assert.equal(detectLanguage('Quantum leap', null).lang, null);
  assert.equal(detectLanguage('東京で新しい研究が発表された '.repeat(50), 'en').lang, null);
});
test('cấp lớp: null khi quá ít chữ, câu dài khó hơn câu ngắn', () => {
  assert.equal(gradeLevel('Too short to say.'), null);
  const easy = 'The cat sat on the mat. '.repeat(30), hard = 'International organizations increasingly acknowledge considerable macroeconomic uncertainty surrounding institutional implementation. '.repeat(15);
  assert.ok(gradeLevel(easy) < 3); assert.ok(gradeLevel(hard) > 18);
});
