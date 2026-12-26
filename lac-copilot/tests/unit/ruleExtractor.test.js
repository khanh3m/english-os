'use strict';
/* WP8c — bộ trích gợi ý theo luật (hàm thuần). W8C-1, W8C-2, W8C-3. Câu tổng hợp, tự soạn; không có nội dung STUDY4. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadAll } = require('../helpers/env.js');
const corpus = require('../helpers/suggestCorpus.js');
const LAC = loadAll();
const { extract, GENERATOR_VERSION } = LAC.RuleExtractor;
const D = LAC.RuleData;
const find = (s, title) => extract(s).find((x) => x.title === title);

test('W8C-1a: 60 cụm động từ, ≥ 60 kết hợp từ, 15 lỗi; không trùng; mọi động từ đầu cụm khai báo dạng chia tường minh', () => {
  assert.equal(D.PHRASAL.length, 60);
  assert.ok(D.COLLOCATIONS.length >= 60);
  assert.equal(D.ERRORS.length, 15);
  const titles = [...D.PHRASAL, ...D.COLLOCATIONS].map((r) => r[0]).concat(D.ERRORS.map((e) => e.title));
  assert.equal(new Set(titles).size, titles.length);
  for (const [t] of [...D.PHRASAL, ...D.COLLOCATIONS]) assert.ok(D.VERBS[t.split(' ')[0]], `thiếu dạng chia: ${t}`);
  assert.match(GENERATOR_VERSION, /^[0-9A-Za-z._-]{1,20}$/);
});

test('W8C-1b: mỗi dòng cụm từ — câu đúng khớp nguyên dạng (strong), câu đối chứng không khớp', () => {
  for (const [title, , good, bad] of [...D.PHRASAL, ...D.COLLOCATIONS]) {
    const h = find(good, title);
    assert.ok(h && h.signal === 'strong' && /\.exact$/.test(h.ruleId), `${title}: "${good}"`);
    assert.equal(find(bad, title), undefined, `${title}: không được khớp "${bad}"`);
  }
});

test('W8C-1c: mỗi lỗi — câu sai và ví dụ sai bị báo, câu đúng gần giống và ví dụ đúng không bị báo', () => {
  for (const e of D.ERRORS) {
    const h = find(e.hit, e.title);
    assert.ok(h, `${e.id}: "${e.hit}"`);
    assert.equal(h.signal, e.signal, e.id);
    assert.equal(h.ruleId, 'err.' + e.id);
    assert.ok(find(e.wrong, e.title), `${e.id}: ví dụ sai phải bị báo`);
    assert.equal(find(e.ok, e.title), undefined, `${e.id}: "${e.ok}"`);
    assert.equal(find(e.right, e.title), undefined, `${e.id}: ví dụ đúng không bị báo`);
    assert.ok(h.fields.wrong && h.fields.right && h.fields.remedy && !('explanation' in h.fields), e.id);
  }
});

test('W8C-1d: mọi dạng chia đã khai báo đều khớp; dạng không khai báo thì không', () => {
  for (const [title] of D.PHRASAL) {
    const [v, ...rest] = title.split(' ');
    for (const f of D.VERBS[v].split(' ')) assert.equal((find(`They ${f} ${rest.join(' ')} soon.`, title) || {}).signal, 'weak', `${f} ${rest.join(' ')}`);
  }
  assert.equal(find('He runned out of milk.', 'run out of'), undefined);
});

test('W8C-1e: ranh giới từ, dấu câu, gạch nối, dấu nháy cong; mỗi cụm một lần, strong thắng weak', () => {
  assert.deepEqual(extract('They reset upgrades. The set, up there. A back-up plan. The input office.'), []);
  assert.equal(extract('I’m agree with you.')[0].ruleId, 'err.be_agree');
  const r = extract('She carried out a test. We carry out tests. I carry out tests.');
  assert.deepEqual(r.map((x) => [x.title, x.ruleId]), [['carry out', 'pv.exact']]);
  assert.equal(find('LOOK INTO IT', 'look into').ruleId, 'pv.exact', 'không phân biệt hoa thường');
  assert.equal(find('I look forward to meeting you.', 'look forward to + V'), undefined, 'QA-UX-05');
  // Kết quả không chứa văn bản người dùng.
  assert.ok(!JSON.stringify(extract('Mr Zyxwvut put the Qwerty meeting off.')).match(/zyxwvut|qwerty/i));
});

test('W8C-1f: thuần và tất định; đầu vào lạ không ném lỗi; không có nghĩa tiếng Việt bịa', () => {
  const s = corpus.map((c) => c[0]).join(' ');
  assert.deepEqual(extract(s), extract(s));
  for (const x of [undefined, null, '', '   ', 123, '\u0000\uD800 a', '…—“”']) assert.ok(Array.isArray(extract(x)));
  for (const x of extract(s)) if (x.type !== 'errorPattern') assert.equal(x.fields.meaningVi, '');
});

test(`W8C-2: bộ câu riêng (${corpus.length} câu) — số đúng / sai / sót theo từng luật`, (t) => {
  assert.ok(corpus.length >= 60);
  const by = {};
  const row = (k) => (by[k] = by[k] || { dung: 0, sai: 0, sot: 0 });
  const miss = [];
  for (const [s, want] of corpus) {
    const got = extract(s);
    for (const g of got) want.includes(g.title) ? row(g.ruleId).dung++ : row(g.ruleId).sai++;
    for (const w of want) if (!got.some((g) => g.title === w)) (row('sót: ' + w).sot++, miss.push(s));
  }
  for (const [k, v] of Object.entries(by).sort()) t.diagnostic(`${k}: đúng ${v.dung} · sai ${v.sai} · sót ${v.sot}`);
  const sum = (f) => Object.values(by).reduce((a, x) => a + x[f], 0);
  t.diagnostic(`Tổng: đúng ${sum('dung')} · sai ${sum('sai')} · sót ${sum('sot')}`);
  assert.equal(sum('sai'), 0, 'không báo nhầm trên bộ câu này');
  // Giới hạn đã biết: có tính từ chen giữa, câu bị động. Danh sách cố định → sót THÊM là lỗi.
  assert.deepEqual(miss, ['We placed a large order last week.', 'You should pay more attention to spelling.', 'We made great progress this month.', 'A contract was signed by both sides.']);
});

test('W8C-3: 4.000 ký tự, ký tự lạ, chuỗi lặp — dưới 50 ms, không treo', () => {
  const N = LAC.Constants.SUGGEST_TEXT_MAX;
  const fill = (u) => u.repeat(Math.ceil(N / u.length)).slice(0, N);
  extract(fill('We carry out a test. ')); // làm nóng
  for (const u of ['a ', 'set ', 'set the set the up ', 'look forward to ', 'although , ', 'although x, but ', 'because , so ', 'x', '🙂\u0000é ', "i'm agree ", 'We put the plan off, then met the deadline. ', ',', '\n']) {
    const best = Math.min(...[1, 2, 3].map(() => { const t = performance.now(); extract(fill(u)); return performance.now() - t; }));
    assert.ok(best < 50, `${JSON.stringify(u)}: ${best.toFixed(1)} ms`);
  }
});
