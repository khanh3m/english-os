// Nhóm MC — lõi thuần của V4.0: so câu chép, câu từ Kho, trạng thái, luật LAC Coach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../../frontend/src/practice-core.js');
const P = (o = {}) => ({ counts: { due: 0, overdue: 0, consolidate: 0, new: 0, ...o }, excluded: { incomplete: o.incomplete ?? 0 } });
const X = (o) => ({ progress: P(), dailyDone: false, practised: 0, todayMs: null, goalMinutes: 30, ...o });
const ids = (x) => C.plan(x).map((s) => s.id);

test('MC-1 so câu chép: không phân biệt hoa thường, dấu câu, kiểu nháy; chỉ đúng từ thiếu/thừa; thứ tự có nghĩa', () => {
  assert.deepEqual(C.compare("Let's take a short break.", 'lets take a SHORT break').words.filter((w) => !w.ok).map((w) => w.w), ["Let's"]);
  const a = C.compare("Let's take a short break.", 'let’s take short break now');
  assert.deepEqual([a.right, a.total, a.extra], [4, 5, ['now']]);
  assert.deepEqual(a.words.filter((w) => !w.ok).map((w) => w.w), ['a']);
  assert.equal(C.compare('We need time', 'time need we').right, 1);
  assert.equal(C.compare('the the cat', 'the cat').right, 2);
  assert.equal(C.compare('hello there', '').right, 0);
  assert.equal(C.compare('hi all now', 'x '.repeat(5000)).extra.length, 120);
});
test('MC-2 câu có sẵn: đủ 3 mức, id không trùng, có nghĩa, đúng khi chép y nguyên', () => {
  assert.equal(new Set(C.SENTENCES.map((s) => s.id)).size, C.SENTENCES.length);
  for (const l of C.LEVELS) assert.ok(C.SENTENCES.filter((s) => s.level === l).length >= 6, l);
  for (const s of C.SENTENCES) { assert.ok(s.vi); const r = C.compare(s.text, s.text); assert.equal(r.right, r.total); }
});
test('MC-3 câu từ Kho: chỉ câu ví dụ tiếng Anh dùng được; bỏ dữ liệu thử, mục đã cất, câu trùng, tiếng Việt, quá dài', () => {
  const k = (id, example, o = {}) => ({ knowledgeId: id, title: 't' + id, fields: { example }, ...o });
  const r = C.fromKnowledge([k(1, 'Please send the invoice.'), k(2, ' please  send the INVOICE '), k(3, 'Gửi hoá đơn trước thứ Sáu'), k(4, 'too short'), k(5, 'a '.repeat(150)), k(6, 'This is test data.', { testData: true }), k(7, 'This one is archived.', { learningStatus: 'archived' }), k(8, null), null, { knowledgeId: 9 }]);
  assert.deepEqual(r.map((x) => [x.id, x.from]), [['k1', 't1']]);
});
test('MC-4 trạng thái hỏng hoặc lạ → an toàn; đếm theo ngày; làm sạch hai lần như một lần', () => {
  for (const x of [null, 'x', [], { rate: 9, level: '<b>', pos: { easy: -1, hard: 1e9 }, day: 'x', count: 5 }]) { const s = C.cleanState(x); assert.equal(s.rate, 0.85); assert.equal(s.level, 'easy'); assert.equal(s.count, 0); assert.deepEqual(C.cleanState(s), s); }
  const s = C.cleanState(null);
  C.addPractice(s, '2026-12-27'); C.addPractice(s, '2026-12-27');
  assert.equal(C.practisedToday(s, '2026-12-27'), 2);
  assert.equal(C.practisedToday(s, '2026-12-28'), 0);
  assert.equal(C.addPractice(s, '2026-12-28').count, 1);
});
test('MC-5 coach: tối đa 3 gợi ý, thẻ đến hạn đứng trước; con số trong lý do đúng dữ liệu', () => {
  const r = C.plan(X({ progress: P({ due: 24, overdue: 5, consolidate: 3, new: 8, incomplete: 2 }) }));
  assert.deepEqual(r.map((s) => s.id), ['due', 'daily', 'practice']);
  assert.match(r[0].title, /10 thẻ/); assert.match(r[0].why, /24 thẻ.*5 thẻ quá hạn/);
  assert.deepEqual(ids(X({ progress: P({ new: 8, consolidate: 3 }) })), ['new', 'daily', 'practice']);
  assert.deepEqual(ids(X({ progress: P({ consolidate: 3 }), dailyDone: true, practised: 2 })), ['weak']);
  assert.deepEqual(ids(X({ dailyDone: true, practised: 2 })), ['free']);
});
test('MC-6 coach: đạt mức phút đã đặt → nghỉ đứng đầu, không giao thêm việc; chưa biết phút thì không đoán', () => {
  assert.deepEqual(ids(X({ progress: P({ due: 3 }), todayMs: 30 * 60000 })), ['rest', 'due']);
  assert.deepEqual(ids(X({ progress: P({ due: 3 }), todayMs: 29.9 * 60000 })), ['due', 'daily', 'practice']);
  assert.deepEqual(ids(X({ progress: null })), ['daily', 'practice']);
  assert.deepEqual(ids(X({ progress: { counts: { due: null, overdue: null, new: null } } })), ['daily', 'practice']);
});
test('MC-7 coach trả lời: chỉ dùng số có thật, thiếu thì nói thiếu; không chấm năng lực', () => {
  const day = (iso) => iso.slice(0, 10);
  for (const q of ['weak', 'week', 'next']) assert.match(C.answer(q, null, day), /chưa đọc được/);
  assert.match(C.answer('weak', { totalReviews: 4, byGroup: [{ label: 'A', total: 5, consolidate: 1 }, { label: 'B', total: 9, consolidate: 4 }, { label: 'C', total: 2, consolidate: 0 }] }, day), /B \(4\/9 mục\), A \(1\/5 mục\)/);
  assert.match(C.answer('weak', { totalReviews: 0, byGroup: [] }, day), /chưa biết/);
  assert.match(C.answer('week', { weeks: [{ weeksAgo: 0, reviews: 11 }], trendReady: false }, day), /11 lượt.*ít nhất 3 tuần/);
  assert.match(C.answer('week', { weeks: [] }, day), /chưa có/);
  assert.match(C.answer('next', { upcoming: [{ from: '2026-12-28T00:00:00Z', count: 2 }, { from: '2026-12-29T00:00:00Z', count: 5 }] }, day), /7 mục.*2026-12-29: 5 mục/);
  assert.match(C.answer('next', { upcoming: [{ from: 'x', count: 0 }] }, day), /chưa có mục nào/);
});
