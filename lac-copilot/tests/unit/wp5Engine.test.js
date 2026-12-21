'use strict';
/*
 * Phase 6C WP5 — ReviewEngine (hàm thuần): lịch theo ngày, phân nhóm hàng đợi, ưu tiên, loại trừ, bài tập (flashcard / điền từ /
 * sửa lỗi / ghép từ), tiến độ. Dữ liệu TỔNG HỢP. Thuật toán SRS là của WP1 (ReviewLog) — test ở đây chỉ kiểm cách engine dùng nó.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { loadAll, SRC } = require('../helpers/env.js');

const LAC = loadAll();
const RE = require(path.join(SRC, 'shared', 'reviewEngine.js'));
const RL = LAC.ReviewLog;
const DAY = 86400000;
const OFF = 420; // UTC+7 — lịch xác định cho test
const NOW = Date.UTC(2026, 11, 21, 3, 0, 0); // 10:00 giờ VN, 21/12/2026
const INSTALL = '11111111-1111-4111-8111-111111111111';

let seq = 0;
const uid = () => {
  seq++;
  return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
};
function item(type, title, fields, extra = {}) {
  return { knowledgeId: uid(), type, title, fields, note: '', tags: [], origin: 'user', reviewState: 'confirmed', learningStatus: 'new', createdAt: NOW - 30 * DAY + seq, updatedAt: NOW - DAY, schemaVersion: '1.3.0', testData: false, senseKey: '', context: null, ...extra };
}
const vocab = (t, m, extra = {}) => {
  const { fields, ...rest } = extra;
  return item('vocabulary', t, { term: t, meaningVi: m, ...(fields || {}) }, rest);
};
let cseq = 0;
function graded(k, grade, at, extra = {}) {
  cseq++;
  return { reviewId: uid(), knowledgeId: k.knowledgeId, kind: 'graded', grade, status: null, reviewedAt: at, installId: INSTALL, clientSeq: cseq, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...extra };
}
function statusSet(k, status, at) {
  cseq++;
  return { reviewId: uid(), knowledgeId: k.knowledgeId, kind: 'status_set', grade: null, status, reviewedAt: at, installId: INSTALL, clientSeq: cseq, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false };
}
const plan = (knowledge, reviewLog, extra = {}) => RE.buildPlan({ knowledge, reviewLog, now: NOW, offsetMinutes: OFF, ...extra });
const ids = (rows) => rows.map((r) => r.k.knowledgeId);

test('WP5-E1 lịch theo ngày: độ lệch cố định, giờ địa phương qua DST (23 h / 25 h) và năm nhuận 29/02', () => {
  const cal = RE.calendar(NOW, OFF);
  assert.equal(cal.today, Date.UTC(2026, 11, 20, 17, 0, 0), '0h ngày 21/12 giờ VN');
  assert.equal(cal.tomorrow - cal.today, DAY);
  assert.equal(RE.calendar(Date.UTC(2026, 11, 20, 16, 59, 59), OFF).today, Date.UTC(2026, 11, 19, 17, 0, 0), '23:59:59 vẫn là ngày cũ');
  assert.throws(() => RE.calendar(NaN), /invalid_now/);
  // Giờ địa phương thật (Date) — chạy tiến trình con với TZ cố định.
  const code = `
    const RE = require(${JSON.stringify(path.join(SRC, 'shared', 'reviewEngine.js'))});
    const H = 3600000;
    const spring = RE.dayStart(new Date(2027, 2, 14, 12).getTime());
    const fall = RE.dayStart(new Date(2027, 10, 7, 12).getTime());
    const feb28 = RE.dayStart(new Date(2028, 1, 28, 9).getTime());
    process.stdout.write(JSON.stringify({
      spring: (RE.addDays(spring, 1) - spring) / H, fall: (RE.addDays(fall, 1) - fall) / H,
      leap1: new Date(RE.addDays(feb28, 1)).getDate(), leap2: new Date(RE.addDays(feb28, 2)).getMonth() + 1,
    }));`;
  const out = JSON.parse(execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ: 'America/New_York' } }).toString());
  assert.deepEqual(out, { spring: 23, fall: 25, leap1: 29, leap2: 3 });
});

test('WP5-E2 phân nhóm từ NHẬT KÝ: quá hạn · hôm nay · mới · cần củng cố · đã vững (dẫn xuất + đánh dấu tay) · sắp tới; ưu tiên từng sai', () => {
  seq = 100;
  const over = vocab('overdue', 'quá hạn');
  const overBad = vocab('overdueAgain', 'quá hạn, từng sai');
  const today = vocab('today', 'hôm nay');
  const fresh = vocab('fresh', 'mới');
  const shaky = vocab('shaky', 'cần củng cố');
  const solid = vocab('solid', 'đã vững');
  const manual = vocab('manual', 'đánh dấu tay');
  const later = vocab('later', 'sắp tới');
  const log = [
    graded(over, 'good', NOW - 10 * DAY), // interval 1 → hạn NOW-9d
    graded(overBad, 'good', NOW - 12 * DAY), graded(overBad, 'again', NOW - 11 * DAY), // again → hạn NOW-10d
    graded(today, 'good', NOW - DAY + 5 * 3600000), // hạn hôm nay 15:00 (sau "bây giờ" nhưng trước 0h mai)
    graded(shaky, 'again', NOW - 3600000), // hạn mai
    ...[0, 1, 2, 3, 4, 5].map((i) => graded(solid, 'good', NOW - 400 * DAY + i * 70 * DAY)),
    statusSet(manual, 'mastered', NOW - DAY),
    graded(later, 'good', NOW - 3 * DAY), graded(later, 'good', NOW - 2 * DAY), // interval 3 → hạn NOW+1d
  ];
  const p = plan([over, overBad, today, fresh, shaky, solid, manual, later], log);
  assert.deepEqual(ids(p.groups.overdue), [overBad.knowledgeId, over.knowledgeId], 'quá hạn: mục từng "Chưa nhớ" đứng trước');
  assert.deepEqual(ids(p.groups.dueToday), [today.knowledgeId]);
  assert.deepEqual(ids(p.groups.new), [fresh.knowledgeId]);
  assert.deepEqual(ids(p.groups.consolidate), [shaky.knowledgeId]);
  assert.deepEqual(ids(p.groups.mastered).sort(), [solid.knowledgeId, manual.knowledgeId].sort());
  assert.deepEqual(ids(p.groups.upcoming), [later.knowledgeId]);
  assert.equal(p.counts.due, 3);
  // Lịch tính đúng từ nhật ký: today có dueAt = lượt ôn + 1 ngày.
  assert.equal(p.rows.find((r) => r.k === today || r.k.knowledgeId === today.knowledgeId).st.dueAt, NOW - DAY + 5 * 3600000 + DAY);
});

test('WP5-E3 KHÔNG phạt khi bỏ học: quá hạn 90 ngày rồi "Nhớ rồi" cho cùng khoảng/ease như ôn đúng hạn; tiếp tục tính từ lúc ôn', () => {
  seq = 200;
  const a = vocab('ontime', 'đúng hạn');
  const b = vocab('late', 'trễ');
  const base = NOW - 200 * DAY;
  const la = [graded(a, 'good', base), graded(a, 'good', base + DAY), graded(a, 'good', base + 4 * DAY)];
  const lb = [graded(b, 'good', base), graded(b, 'good', base + DAY), graded(b, 'good', base + 4 * DAY + 90 * DAY)];
  const ra = RL.replay(la, a.knowledgeId);
  const rb = RL.replay(lb, b.knowledgeId);
  assert.equal(rb.srs.intervalDays, ra.srs.intervalDays);
  assert.equal(rb.srs.ease, ra.srs.ease);
  assert.equal(rb.srs.lapses, 0);
  assert.equal(rb.srs.dueAt, base + 94 * DAY + rb.srs.intervalDays * DAY);
  // Trước lượt ôn trễ: chỉ là "quá hạn", không có trạng thái/điểm phạt nào.
  const p = plan([b], lb.slice(0, 2));
  assert.equal(p.rows[0].group, 'overdue');
  assert.equal(p.rows[0].st.srs.ease, 2.5);
});

test('WP5-E4 loại khỏi hàng ôn: bản nháp AI, bị từ chối, lưu trữ (theo nhật ký), Chờ bổ sung, nhận xét, dữ liệu thử; bỏ lưu trữ → vào lại', () => {
  seq = 300;
  const ok = vocab('kept', 'giữ');
  const draft = vocab('draft', 'nháp', { reviewState: 'draft' });
  const rej = vocab('rejected', 'bị từ chối', { reviewState: 'rejected' });
  const arch = vocab('archived', 'lưu trữ');
  const todo = vocab('incomplete', '');
  const ins = item('insight', 'Nhận xét', { content: 'x' });
  const td = vocab('testdata', 'dữ liệu thử', { testData: true });
  const log = [statusSet(arch, 'archived', NOW - 2 * DAY)];
  const p = plan([ok, draft, rej, arch, todo, ins, td], log);
  assert.deepEqual(ids(p.rows), [ok.knowledgeId]);
  assert.deepEqual(p.excluded, { draft: 1, rejected: 1, test_data: 1, archived: 1, not_reviewable: 1, incomplete: 1, invalid: 0 });
  const p2 = plan([arch], [...log, statusSet(arch, null, NOW - DAY)]);
  assert.equal(p2.rows.length, 1, 'bỏ lưu trữ → vào lại hàng ôn');
});

test('WP5-E5 kho trống / dữ liệu hỏng: không tạo nhiệm vụ giả, không ném lỗi; lượt ôn sai định dạng bị bỏ qua; reviewId trùng chỉ tính một lần', () => {
  const p = plan([], []);
  assert.equal(p.counts.eligible, 0);
  for (const m of RE.MODES) assert.equal(RE.sessionQueue(p, m).items.length, 0, m);
  assert.deepEqual(Object.values(RE.modeAvailability(p)).map((x) => x.n), [0, 0, 0, 0, 0]);
  assert.equal(RE.progress(p, []).reviewsToday, 0);
  seq = 400;
  const k = vocab('broken', 'hỏng', { createdAt: 'not-a-date' });
  const good = graded(k, 'good', NOW - 2 * DAY);
  const bad = [{ ...graded(k, 'good', NOW), reviewedAt: NaN }, { ...graded(k, 'good', NOW), grade: 'easy' }, { ...graded(k, 'good', NOW), reviewedAt: 32503680000000 }, null, 42];
  const p2 = plan([k, null, { foo: 1 }], [good, { ...good }, ...bad]);
  assert.equal(p2.rows.length, 1);
  assert.equal(p2.rows[0].st.reviewCount, 1, 'trùng reviewId + lượt hỏng không được tính');
  assert.equal(p2.excluded.invalid, 2);
  assert.throws(() => RE.sessionQueue(p2, 'listen'), /invalid_mode/, '"Nghe và đoán từ" chỉ là concept');
});

test('WP5-E6 đồng hồ lệch: lượt ôn ở TƯƠNG LAI (máy từng chạy nhanh) → lịch tính lại từ bây giờ, có cờ; lệch ≤ 5 phút bỏ qua', () => {
  seq = 500;
  const k = vocab('future', 'tương lai');
  const p = plan([k], [graded(k, 'good', NOW + 40 * DAY), graded(k, 'good', NOW + 41 * DAY)]);
  const st = p.rows[0].st;
  assert.equal(st.clockAnomaly, true);
  assert.equal(st.dueAt, NOW + 3 * DAY, 'không bị giấu 44 ngày');
  assert.equal(RE.progress(p, []).clockAnomalies, 1);
  const k2 = vocab('slight', 'lệch nhẹ');
  const p2 = plan([k2], [graded(k2, 'good', NOW + 4 * 60000)]);
  assert.equal(p2.rows[0].st.clockAnomaly, false);
});

test('WP5-E7 hàng của phiên: đến hạn → mới (≤ 5) → tối đa 10; ôn sớm CHỈ khi chọn và được đánh dấu; không trùng mục', () => {
  seq = 600;
  const dues = Array.from({ length: 4 }, (_, i) => vocab('due' + i, 'hạn ' + i));
  const news = Array.from({ length: 8 }, (_, i) => vocab('new' + i, 'mới ' + i));
  const laters = Array.from({ length: 3 }, (_, i) => vocab('later' + i, 'sau ' + i));
  const log = [...dues.map((k) => graded(k, 'good', NOW - 5 * DAY)), ...laters.flatMap((k) => [graded(k, 'good', NOW - 2 * DAY), graded(k, 'good', NOW - DAY)])];
  const p = plan([...dues, ...news, ...laters], log);
  const q = RE.sessionQueue(p, 'flash');
  assert.equal(q.items.length, 9, '4 đến hạn + 5 mới');
  assert.deepEqual([q.dueCount, q.newCount, q.earlyCount], [4, 5, 0]);
  assert.ok(q.items.every((x) => !x.early));
  const e = RE.sessionQueue(p, 'flash', { early: true });
  assert.equal(e.items.length, 10);
  assert.equal(e.earlyCount, 1);
  assert.equal(e.items[9].early, true);
  assert.equal(new Set(e.items.map((x) => x.knowledgeId)).size, e.items.length);
  const av = RE.modeAvailability(p);
  assert.equal(av.flash.n, 9);
  assert.equal(av.flash.early, 1);
});

test('WP5-E8 điền từ: chỉ câu DO NGƯỜI DÙNG VIẾT; gốc từ; mơ hồ (lặp từ, sb/sth, câu chỉ có từ) → bỏ qua; quy tắc chấm nhất quán', () => {
  seq = 700;
  const a = vocab('allocate', 'phân bổ', { context: { text: 'We allocated the budget last week.', authoredBy: 'user', sourceKind: 'own_sentence' } });
  const cz = RE.clozeOf(a);
  assert.deepEqual([cz.before, cz.answer, cz.after], ['We ', 'allocated', ' the budget last week.']);
  assert.equal(RE.checkCloze(cz, '  ALLOCATED. '), true);
  assert.equal(RE.checkCloze(cz, 'allocate'), true, 'thuật ngữ gốc cũng đúng');
  assert.equal(RE.checkCloze(cz, 'allocation'), false);
  assert.equal(RE.checkCloze(cz, '   '), null, 'trống → chưa chấm');
  const ex = vocab('take off', 'cất cánh', { fields: { example: 'The plane will take off at nine.' } });
  assert.equal(RE.clozeOf(ex).answer, 'take off');
  const q = vocab("don't", 'đừng', { fields: { example: 'Please don’t worry.' } });
  assert.equal(RE.clozeOf(q), null, 'dấu nháy cong khác thì không khớp → bỏ qua, không đoán');
  assert.equal(RE.clozeOf(vocab('twice', 'hai lần', { fields: { example: 'Twice is twice.' } })), null, 'từ xuất hiện 2 lần');
  assert.equal(RE.clozeOf(item('idiom', 'take sth into account', { term: 'take sth into account', meaningVi: 'tính đến', example: 'Take it into account.' })), null);
  assert.equal(RE.clozeOf(vocab('alone', 'một mình', { fields: { example: 'Alone.' } })), null, 'câu chỉ có từ đó');
  assert.equal(RE.clozeOf(vocab('none', 'không', { context: { text: '', authoredBy: 'user', sourceKind: 'none' } })), null);
  assert.equal(RE.clozeOf(vocab('nosentence', 'không câu')), null);
  assert.equal(RE.clozeOf(item('grammar', 'Bị động', { rule: 'be + V3', example: 'It was done.' })), null, 'ngữ pháp không làm điền từ');
  assert.equal(RE.normAnswer('Café — “x”'), 'cafe - "x');
});

test('WP5-E9 sửa lỗi: có cách viết sai + đúng → chọn 1 trong 2 (thứ tự ổn định); chỉ mô tả + cách khắc phục → tự nhớ; thiếu/giống nhau → bỏ qua', () => {
  seq = 800;
  const c = item('errorPattern', 'Thì hiện tại hoàn thành', { category: 'Thì', wrong: 'I have saw it.', right: 'I have seen it.', remedy: 'have + V3' });
  const f = RE.fixOf(c);
  assert.equal(f.variant, 'choice');
  assert.deepEqual(f.options.map((o) => o.key).sort(), ['right', 'wrong']);
  assert.deepEqual(RE.fixOf(c).options, f.options, 'thứ tự xác định theo knowledgeId');
  assert.ok(f.explain.includes('have + V3'));
  const r = RE.fixOf(item('errorPattern', 'Thiếu s', { category: 'Chia động từ', description: 'Quên thêm s ngôi thứ ba', remedy: 'He/She/It + V-s' }));
  assert.equal(r.variant, 'recall');
  assert.equal(r.remedy, 'He/She/It + V-s');
  assert.equal(RE.fixOf(item('errorPattern', 'x', { wrong: 'Same', right: 'same.' })), null);
  assert.equal(RE.fixOf(item('errorPattern', 'x', { description: 'chỉ có mô tả' })), null);
  assert.equal(RE.fixOf(vocab('word', 'từ')), null);
  assert.equal(RE.cardOf(c, 'flash').front, 'I have saw it.');
});

test('WP5-E10 ghép từ: mỗi thuật ngữ / mỗi nghĩa một lần (nhiều nghĩa theo senseKey → một nghĩa mỗi lượt); < 2 cặp → không tạo; xáo ổn định', () => {
  seq = 900;
  const a1 = vocab('address', 'địa chỉ', { senseKey: 'n. địa chỉ' });
  const a2 = vocab('address', 'giải quyết', { senseKey: 'v. giải quyết' });
  const b = vocab('commence', 'bắt đầu');
  const c = vocab('start', 'bắt đầu');
  const d = vocab('deadline', 'hạn chót');
  const e = item('collocation', 'make a decision', { phrase: 'make a decision', meaningVi: 'ra quyết định' });
  const p = item('paraphrase', 'buy', { original: 'buy', paraphrase: 'purchase' });
  const ms = RE.matchSet([a1, a2, b, c, d, e, p], 'seed-1');
  assert.deepEqual(ms.ids, [a1.knowledgeId, b.knowledgeId, d.knowledgeId, e.knowledgeId]);
  assert.equal(new Set(Object.values(ms.meanings).map(RE.normAnswer)).size, 4);
  assert.notDeepEqual(ms.order, ms.ids);
  assert.deepEqual(RE.matchSet([a1, a2, b, c, d, e, p], 'seed-1').order, ms.order, 'cùng seed → cùng thứ tự (tải lại giữa phiên)');
  assert.equal(RE.matchSet([a1, a2], 's'), null, 'cùng thuật ngữ → chỉ 1 cặp → không đủ');
  assert.equal(RE.matchSet([], 's'), null);
});

test('WP5-E11 thẻ flashcard: không bao giờ có mặt sau trống; chỉ hiển thị trường đã lưu', () => {
  seq = 1000;
  const g = item('grammar', 'Bị động', { point: 'Bị động', rule: 'be + V3' });
  assert.equal(RE.cardOf(g, 'flash').back, 'be + V3');
  const t = vocab('lease', 'hợp đồng thuê', { fields: { partOfSpeech: 'noun', example: 'The lease ends in May.' }, note: 'Ghi chú riêng' });
  const card = RE.cardOf(t, 'flash');
  assert.deepEqual([card.front, card.back, card.partOfSpeech, card.example, card.note], ['lease', 'hợp đồng thuê', 'noun', 'The lease ends in May.', 'Ghi chú riêng']);
  assert.equal(RE.cardOf(vocab('empty', ''), 'flash'), null);
  assert.equal(RE.cardOf(t, 'nope'), null);
});

test('WP5-E12 tiến độ: chỉ dữ liệu thật; nhận xét xu hướng CHỈ khi ≥ 3 tuần có lượt ôn VÀ ≥ 20 lượt; lịch 7 ngày tới', () => {
  seq = 1100;
  const ks = Array.from({ length: 5 }, (_, i) => vocab('p' + i, 'tiến độ ' + i));
  const td = vocab('td', 'thử', { testData: true });
  // 2 tuần, 25 lượt → chưa đủ
  const two = [];
  for (let i = 0; i < 25; i++) two.push(graded(ks[i % 5], 'good', NOW - (i % 2) * 7 * DAY - 3600000 * (i + 1)));
  const p1 = plan([...ks, td], two);
  const pr1 = RE.progress(p1, [...two, graded(td, 'good', NOW - 60000, { testData: true })]);
  assert.equal(pr1.activeWeeks, 2);
  assert.equal(pr1.trendReady, false);
  assert.equal(pr1.trend, null);
  // 3 tuần nhưng 19 lượt → chưa đủ
  const few = two.slice(0, 18).concat([graded(ks[0], 'good', NOW - 15 * DAY)]);
  assert.equal(RE.progress(plan(ks, few), few).trendReady, false);
  // 3 tuần, 20 lượt → đủ
  const enough = two.slice(0, 19).concat([graded(ks[0], 'good', NOW - 15 * DAY)]);
  const pr3 = RE.progress(plan(ks, enough), enough);
  assert.equal(pr3.trendReady, true);
  assert.ok(['more', 'less', 'same'].includes(pr3.trend.direction));
  // Hôm nay: lượt ôn testData không được tính.
  const todayLog = [graded(ks[0], 'good', NOW - 60000), graded(ks[1], 'again', NOW - 30000), graded(ks[1], 'good', NOW - 1000)];
  const pr = RE.progress(plan([...ks, td], todayLog), [...todayLog, graded(td, 'good', NOW - 500, { testData: true })]);
  assert.deepEqual([pr.reviewsToday, pr.itemsToday], [3, 2]);
  assert.equal(pr.upcoming.length, 7);
  assert.equal(pr.upcoming[0].count, 1, 'ks[0] (good lần đầu → 1 ngày) hạn ngày mai');
  assert.equal(pr.upcoming[2].count, 1, 'ks[1] (again rồi good → 3 ngày) hạn sau 3 ngày');
  assert.equal(pr.byGroup.find((g) => g.id === 'vocabulary').total, 5);
  assert.ok(!('percent' in pr) && !('toeic' in pr), 'không có phần trăm năng lực / quy đổi TOEIC');
});

test('WP5-E13 bộ lọc theo nhóm loại + nguồn (origin) khớp schema; giá trị lạ bị bỏ', () => {
  seq = 1200;
  const v = vocab('v', 'từ');
  const g = item('grammar', 'g', { rule: 'quy tắc' }, { origin: 'import' });
  const e = item('errorPattern', 'e', { description: 'mô tả', remedy: 'sửa' }, { origin: 'rules' });
  assert.deepEqual(ids(plan([v, g, e], [], { filter: { groups: ['grammar', 'evil'] } }).rows), [g.knowledgeId]);
  assert.deepEqual(ids(plan([v, g, e], [], { filter: { origins: ['rules', 'ai'] } }).rows), [e.knowledgeId]);
  assert.deepEqual(RE.normalizeFilter({ groups: 'x', origins: null }), { groups: [], origins: [] });
});
