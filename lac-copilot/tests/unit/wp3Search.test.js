'use strict';
/*
 * WP3 (Track A): tìm & lọc kho kiến thức cục bộ (UNIT, dữ liệu TỔNG HỢP).
 * K5: tìm/lọc đúng (kể cả bỏ dấu); 1.000 mục cho kết quả < 100 ms trên máy dev.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadAll } = require('../helpers/env.js');

const LAC = loadAll();
const KS = require(path.join(__dirname, '..', '..', 'extension', 'src', 'sidepanel', 'knowledgeSearch.js'));
const KM = LAC.KnowledgeModel;
const DAY = 86400000;
const NOW = new Date(2026, 11, 20, 15, 0, 0).getTime(); // 20/12/2026 15:00 giờ máy

let seq = 0;
function k(type, title, extra = {}) {
  seq++;
  return KM.upgrade({
    knowledgeId: '00000000-0000-4000-8000-' + String(seq).padStart(12, '0'), type, title, fields: { term: title, meaningVi: 'nghĩa tổng hợp' },
    note: '', tags: [], errorCategory: null, source: { sessionId: null, testId: null, resultId: null, qid: null, questionNumber: null, partLabel: null },
    mastery: { level: 0, label: 'Mới', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: NOW - DAY, updatedAt: NOW - DAY, schemaVersion: '1.3.0', ...extra,
  });
}

test('WP3-S1: bỏ dấu + tiền tố + không phân biệt hoa thường; tìm trên tiêu đề, nghĩa, ghi chú, thẻ, senseKey, ví dụ của bạn', () => {
  assert.equal(KS.fold('Nghĩa ĐỊA CHỈ đường'), 'nghia dia chi duong');
  const a = k('vocabulary', 'address', { senseKey: 'n. địa chỉ', fields: { term: 'address', meaningVi: 'địa chỉ nhà' }, tags: ['Part5'], note: 'hay gặp ở thư tín' });
  const b = k('vocabulary', 'allocate', { fields: { term: 'allocate', meaningVi: 'phân bổ' }, context: { text: 'We allocate budget yearly.', authoredBy: 'user', sourceKind: 'own_sentence' } });
  const hit = (q) => [a, b].filter((x) => KS.matchesQuery(x, q)).map((x) => x.title);
  assert.deepEqual(hit('dia chi'), ['address'], 'bỏ dấu');
  assert.deepEqual(hit('ĐỊA'), ['address']);
  assert.deepEqual(hit('phan bo'), ['allocate']);
  assert.deepEqual(hit('add'), ['address'], 'tiền tố');
  assert.deepEqual(hit('ress'), [], 'không khớp giữa từ (tìm theo tiền tố)');
  assert.deepEqual(hit('part5'), ['address'], 'thẻ');
  assert.deepEqual(hit('thu tin'), ['address'], 'ghi chú');
  assert.deepEqual(hit('budget'), ['allocate'], 'ví dụ của bạn');
  assert.deepEqual(hit('n.'), ['address'], 'senseKey');
  assert.deepEqual(hit('  '), ['address', 'allocate'], 'truy vấn rỗng khớp mọi mục');
  assert.deepEqual(hit('dia phan'), [], 'mọi từ phải khớp');
});

test('WP3-S2: lọc nâng cao — nhóm (paraphrase thuộc Từ vựng), trạng thái, mức, nguồn, thẻ, đề, khoảng ngày; lọc nhanh; sắp xếp', () => {
  const items = [
    k('vocabulary', 'zeal', { mastery: { level: 4, label: '', reviewCount: 0, lastReviewedAt: null }, createdAt: NOW - 10 * DAY, tags: ['toeic'], srs: { dueAt: NOW - DAY } }),
    k('paraphrase', 'cut costs', { fields: { original: 'cut costs', paraphrase: 'reduce expenses' }, createdAt: NOW - 2 * DAY, origin: 'import', srs: { dueAt: NOW + 3 * 3600000 } }),
    k('grammar', 'bị động', { fields: { point: 'bị động' }, createdAt: NOW - 30 * DAY, source: { sessionId: null, testId: '900001', resultId: null, qid: null, questionNumber: 3, partLabel: null } }),
    k('errorPattern', 'nhầm since/for', { fields: { wrong: 'since 3 years', right: 'for 3 years' }, createdAt: NOW - 3 * DAY }),
    k('idiom', 'break the ice', { learningStatus: 'archived', createdAt: NOW - 1 * DAY, srs: { dueAt: NOW - DAY } }),
  ];
  const t = (f) => KS.apply(items, f, NOW).map((x) => x.title);
  assert.deepEqual(t({ groups: ['vocabulary'] }).sort(), ['cut costs', 'zeal'], 'nhóm Từ vựng gồm vocabulary + paraphrase');
  assert.deepEqual(t({ statuses: ['archived'] }), ['break the ice']);
  assert.deepEqual(t({ levelMin: 3 }), ['zeal']);
  assert.deepEqual(t({ origins: ['import'] }), ['cut costs']);
  assert.deepEqual(t({ tag: 'TOEIC' }), ['zeal'], 'thẻ không phân biệt hoa thường');
  assert.deepEqual(t({ testId: '900001' }), ['bị động']);
  const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  assert.deepEqual(t({ from: iso(NOW - 3 * DAY), to: iso(NOW - 2 * DAY), sort: 'az' }), ['cut costs', 'nhầm since/for'], 'khoảng ngày gồm cả ngày cuối');
  assert.deepEqual(t({ quick: 'due_today', sort: 'due' }), ['zeal', 'cut costs'], 'đến hạn hôm nay: bỏ mục lưu trữ; sắp theo hạn');
  assert.deepEqual(t({ quick: 'new_week', sort: 'newest' }), ['break the ice', 'cut costs', 'nhầm since/for']);
  assert.deepEqual(t({ quick: 'my_errors' }), ['nhầm since/for']);
  assert.deepEqual(t({ sort: 'az' }), ['bị động', 'break the ice', 'cut costs', 'nhầm since/for', 'zeal'], 'A–Z theo tiếng Việt');
  assert.equal(t({ sort: 'level' })[items.length - 1], 'zeal', 'mức thấp nhất trước');
  assert.deepEqual(t({ q: 'reduce', groups: ['vocabulary'] }), ['cut costs']);
  assert.equal(KS.activeCount({ groups: ['grammar'], levelMin: 2, quick: 'my_errors', q: 'x', sort: 'az' }), 3);
});

test('WP3-S3: bộ lọc đã lưu bị hỏng/lạ được chuẩn hoá an toàn (không ném lỗi, không lọc sai)', () => {
  const n = KS.normalizeFilter({ groups: ['vocabulary', 'hack', 1], statuses: ['mastered', 'x'], levelMin: 9, levelMax: -1, origins: ['ai'], from: '2026-13-99x', sort: 'evil', quick: 'all', q: 5 });
  assert.deepEqual(n.groups, ['vocabulary']);
  assert.deepEqual(n.statuses, ['mastered']);
  assert.deepEqual([n.levelMin, n.levelMax], [0, 5]);
  assert.deepEqual(n.origins, [], 'origin "ai" chưa được chấp nhận');
  assert.equal(n.from, '');
  assert.equal(n.sort, 'newest');
  assert.equal(n.quick, '');
  assert.equal(n.q, '');
  assert.deepEqual(KS.normalizeFilter(null), KS.normalizeFilter({}));
});

test('WP3-S4: đoán loại từ chữ người dùng gõ (chỉ gợi ý)', () => {
  assert.equal(KS.guessType('give up'), 'phrasalVerb');
  assert.equal(KS.guessType('look after sb'), 'phrasalVerb');
  assert.equal(KS.guessType('keep an eye on sth'), 'idiom');
  assert.equal(KS.guessType('make a decision'), 'collocation');
  assert.equal(KS.guessType('allocate'), 'vocabulary');
  assert.equal(KS.guessType('   '), null);
});

test('WP3-K5: 1.000 mục — tìm bỏ dấu + lọc + sắp xếp < 100 ms (lần đầu, chưa đệm) và khi đã đệm', () => {
  const types = C().KnowledgeTypes.map((t) => t.id);
  const items = [];
  for (let i = 0; i < 1000; i++) {
    items.push(k(types[i % types.length], `thuật ngữ ${i} địa điểm`, {
      fields: { term: `thuật ngữ ${i}`, meaningVi: `nghĩa số ${i} về địa chỉ và lịch hẹn` }, note: i % 7 ? '' : 'ghi chú tổng hợp dài '.repeat(10),
      tags: [`tag${i % 13}`], createdAt: NOW - (i % 60) * DAY, updatedAt: NOW - (i % 60) * DAY,
      mastery: { level: i % 6, label: '', reviewCount: 0, lastReviewedAt: null },
    }));
  }
  KS._cache.clear();
  let t0 = process.hrtime.bigint();
  const r1 = KS.apply(items, { q: 'dia chi lich', groups: ['vocabulary', 'grammar', 'idiom'], levelMax: 4, sort: 'az' }, NOW);
  const cold = Number(process.hrtime.bigint() - t0) / 1e6;
  t0 = process.hrtime.bigint();
  const r2 = KS.apply(items, { q: 'thuat ngu 99', sort: 'newest' }, NOW);
  const warm = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(r1.length > 0 && r1.every((x) => ['vocabulary', 'paraphrase', 'grammar', 'idiom'].includes(x.type)));
  assert.deepEqual(r2.map((x) => x.fields.term).sort(), ['thuật ngữ 99', 'thuật ngữ 990', 'thuật ngữ 991', 'thuật ngữ 992', 'thuật ngữ 993', 'thuật ngữ 994', 'thuật ngữ 995', 'thuật ngữ 996', 'thuật ngữ 997', 'thuật ngữ 998', 'thuật ngữ 999'].sort());
  console.log(`# K5: 1000 mục — lần đầu ${cold.toFixed(1)} ms, đã đệm ${warm.toFixed(1)} ms`);
  assert.ok(cold < 100, `lần đầu ${cold} ms`);
  assert.ok(warm < 100, `đã đệm ${warm} ms`);
});

function C() {
  return LAC.Constants;
}
