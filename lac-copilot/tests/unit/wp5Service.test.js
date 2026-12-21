'use strict';
/*
 * Phase 6C WP5 — ReviewService + SessionTracker.recordReview (tích hợp trong tiến trình): ghi nhật ký ôn rồi tính lại SRS, chống ghi trùng
 * (bấm liên tục / tải lại giữa phiên), xung đột reviewId, giới hạn 10.000 lượt/mục, xoá / lưu trữ trong lúc ôn, nhập/xuất không làm sai tiến
 * độ, lịch luôn lấy từ NHẬT KÝ (không tin bản srs lưu kèm). fake-indexeddb, dữ liệu TỔNG HỢP.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, clock } = require('../helpers/env.js');

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 21, 3, 0, 0); // 10:00 giờ VN
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

async function device(now = clock(T0)) {
  const x = backend({ now });
  const mk = async (term, meaning, extra = {}) => (await x.tracker.saveKnowledge({ type: 'vocabulary', fields: { term, meaningVi: meaning, ...extra } })).knowledgeId;
  return { ...x, mk };
}
const logOf = (x, kid) => x.db.getAllByIndex('reviewLog', 'byKnowledge', kid);
async function errCode(p) {
  try {
    await p;
  } catch (e) {
    return e.code || e.message;
  }
  return null;
}

test('WP5-S1 ghi một lượt ôn → nhật ký có đúng reviewId của giao diện; lịch tính lại từ nhật ký; tổng quan + tiến độ cập nhật', async () => {
  const x = await device();
  const a = await x.mk('allocate', 'phân bổ');
  const ov0 = await x.reviews.overview();
  assert.equal(ov0.counts.new, 1);
  assert.equal(ov0.modes.flash.n, 1);
  const r = await x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(1) });
  assert.deepEqual([r.reviewId, r.duplicate, r.intervalDays], [uuid(1), false, 1]);
  assert.equal(r.dueAt, T0 + DAY);
  const log = await logOf(x, a);
  assert.equal(log.length, 1);
  assert.equal(log[0].reviewId, uuid(1));
  assert.equal((await x.db.get('knowledge', a)).srs.dueAt, T0 + DAY, 'bản dẫn xuất srs được cập nhật cùng giao dịch');
  const ov = await x.reviews.overview();
  assert.equal(ov.counts.new, 0);
  assert.equal(ov.counts.upcoming, 1);
  assert.deepEqual([ov.progress.reviewsToday, ov.progress.itemsToday], [1, 1]);
  x.now.add(DAY + 1000);
  assert.equal((await x.reviews.overview()).counts.dueToday, 1, 'hôm sau → đến hạn');
});

test('WP5-S2 bấm liên tục: 5 lần gửi CÙNG reviewId song song (qua mutex như service worker) → 1 lượt, 4 trùng; không mutex vẫn không có lượt thứ hai', async () => {
  const x = await device();
  const a = await x.mk('commence', 'bắt đầu');
  const exclusive = x.LAC.Util.createMutex();
  const rs = await Promise.all(Array.from({ length: 5 }, () => exclusive(() => x.reviews.record({ knowledgeId: a, grade: 'again', reviewId: uuid(2) }))));
  assert.equal(rs.filter((r) => !r.duplicate).length, 1);
  assert.equal(rs.filter((r) => r.duplicate).length, 4);
  assert.equal((await logOf(x, a)).length, 1);
  // Không có mutex: ràng buộc khoá chính của IndexedDB chặn bản thứ hai (lỗi, không ghi thêm).
  const b = await x.mk('deadline', 'hạn chót');
  const settled = await Promise.allSettled(Array.from({ length: 3 }, () => x.reviews.record({ knowledgeId: b, grade: 'good', reviewId: uuid(3) })));
  assert.ok(settled.some((s) => s.status === 'fulfilled'));
  assert.equal((await logOf(x, b)).length, 1);
});

test('WP5-S3 tải lại giữa phiên (service mới, cùng DB): gửi lại reviewId → trùng, lịch không đổi; khác điểm → review_id_conflict; đầu vào sai bị chặn', async () => {
  const x = await device();
  const a = await x.mk('lease', 'hợp đồng thuê');
  const r1 = await x.reviews.record({ knowledgeId: a, grade: 'hard', reviewId: uuid(4) });
  const fresh = new x.LAC.ReviewService({ db: x.db, tracker: x.tracker, now: x.now, offsetMinutes: 420 });
  x.now.add(60000);
  const r2 = await fresh.record({ knowledgeId: a, grade: 'hard', reviewId: uuid(4) });
  assert.equal(r2.duplicate, true);
  assert.equal(r2.dueAt, r1.dueAt);
  assert.equal(await errCode(fresh.record({ knowledgeId: a, grade: 'good', reviewId: uuid(4) })), 'review_id_conflict');
  const b = await x.mk('other', 'khác');
  assert.equal(await errCode(fresh.record({ knowledgeId: b, grade: 'hard', reviewId: uuid(4) })), 'review_id_conflict', 'cùng reviewId cho mục khác');
  assert.equal(await errCode(fresh.record({ knowledgeId: a, grade: 'good', reviewId: 'ABCDEF00-0000-4000-8000-000000000005' })), 'invalid_review_id', 'chữ hoa');
  assert.equal(await errCode(fresh.record({ knowledgeId: a, grade: 'good', reviewId: 'abc' })), 'invalid_review_id');
  assert.equal(await errCode(fresh.record({ knowledgeId: a, grade: 'easy', reviewId: uuid(6) })), 'invalid_grade');
  assert.equal((await logOf(x, a)).length, 1);
});

test('WP5-S4 giới hạn 10.000 lượt/mục: lượt mới bị từ chối, KHÔNG xoá lịch sử; gửi lại một reviewId đã có vẫn trả "trùng"', async () => {
  const x = await device();
  const a = await x.mk('limit', 'giới hạn');
  const ops = [];
  for (let i = 1; i <= 10000; i++) {
    ops.push({ store: 'reviewLog', type: 'add', value: { reviewId: uuid(100000 + i), knowledgeId: a, kind: 'graded', grade: 'good', status: null, reviewedAt: T0 - 20000 * 1000 + i * 1000, installId: uuid(9), clientSeq: i, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: T0, testData: false } });
  }
  await x.db.write(ops);
  assert.equal(await errCode(x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(7) })), 'review_log_limit');
  assert.equal((await logOf(x, a)).length, 10000);
  const again = await x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(100000 + 5) });
  assert.equal(again.duplicate, true);
});

test('WP5-S5 xoá / lưu trữ mục TRONG LÚC ôn: lượt ôn bị từ chối, không ghi; thẻ của phiên trả null; không hồi sinh', async () => {
  const x = await device();
  const a = await x.mk('alpha', 'một');
  const b = await x.mk('beta', 'hai');
  const c = await x.mk('gamma', 'ba');
  const { session, cards } = await x.reviews.start({ mode: 'flash' });
  assert.equal(session.items.length, 3);
  assert.ok(cards[a] && cards[a].back === 'một');
  await x.tracker.deleteKnowledge(a);
  await x.tracker.setLearningStatus({ knowledgeId: b, status: 'archived' });
  assert.equal(await errCode(x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(10) })), 'unknown_knowledge');
  assert.equal(await errCode(x.reviews.record({ knowledgeId: b, grade: 'good', reviewId: uuid(11) })), 'not_reviewable');
  assert.equal((await x.db.getAll('reviewLog')).filter((e) => e.kind === 'graded').length, 0);
  const now = await x.reviews.cards({ items: session.items });
  assert.equal(now[a], null);
  assert.equal(now[b], null);
  assert.ok(now[c]);
  assert.equal(await x.db.get('knowledge', a), undefined);
  assert.equal((await x.reviews.overview()).counts.eligible, 1);
});

test('WP5-S6 xuất → nhập sang máy mới (và nhập lặp lại) không làm sai tiến độ: cùng nhóm, cùng lịch, cùng số lượt', async () => {
  const x = await device();
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await x.mk('word' + i, 'nghĩa ' + i));
  let n = 20;
  for (const [i, g] of [[0, 'good'], [1, 'again'], [2, 'hard'], [0, 'good']]) {
    await x.reviews.record({ knowledgeId: ids[i], grade: g, reviewId: uuid(n++) });
    x.now.add(3600000);
  }
  const bundle = await x.LAC.JsonExport.buildBundle({ db: x.db, settings: x.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'qa', now: x.now() });
  const y = await device(clock(x.now()));
  await y.LAC.JsonExport.importText({ db: y.db, text: JSON.stringify(bundle) });
  const strip = (o) => ({ counts: o.counts, modes: o.modes, progress: { ...o.progress } });
  const ox = strip(await x.reviews.overview());
  assert.deepEqual(strip(await y.reviews.overview()), ox);
  await y.LAC.JsonExport.importText({ db: y.db, text: JSON.stringify(bundle) });
  assert.deepEqual(strip(await y.reviews.overview()), ox, 'nhập lặp lại không đổi tiến độ');
  for (const k of ids) assert.deepEqual((await y.db.get('knowledge', k)).srs, (await x.db.get('knowledge', k)).srs);
});

test('WP5-S7 lịch luôn lấy từ NHẬT KÝ: bản srs lưu kèm bị sửa sai vẫn không giấu mục đến hạn', async () => {
  const x = await device();
  const a = await x.mk('trust', 'tin');
  await x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(40) });
  const k = await x.db.get('knowledge', a);
  await x.db.write([{ store: 'knowledge', type: 'put', value: { ...k, srs: { ...k.srs, dueAt: T0 + 400 * DAY, intervalDays: 400 } } }]);
  x.now.add(2 * DAY);
  const ov = await x.reviews.overview();
  assert.equal(ov.counts.overdue, 1);
});

test('WP5-S8 phiên: kho trống không tạo thẻ; ghép từ có cặp + thứ tự; ôn sớm chỉ khi chọn; mục Chờ bổ sung không vào phiên', async () => {
  const x = await device();
  const empty = await x.reviews.start({ mode: 'mix' });
  assert.equal(empty.session.items.length, 0);
  const a = await x.mk('address', 'địa chỉ');
  const b = await x.mk('budget', 'ngân sách');
  await x.mk('incomplete', '');
  const m = await x.reviews.start({ mode: 'match' });
  assert.equal(m.session.items.length, 2);
  assert.deepEqual(m.session.match.ids.slice().sort(), [a, b].sort());
  assert.notDeepEqual(m.session.match.order, m.session.match.ids);
  assert.equal(m.cards[a].meaning, 'địa chỉ');
  await x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(50) });
  await x.reviews.record({ knowledgeId: b, grade: 'good', reviewId: uuid(51) });
  assert.equal((await x.reviews.start({ mode: 'flash' })).session.items.length, 0, 'không còn thẻ đến hạn / mới');
  const e = await x.reviews.start({ mode: 'flash', early: true });
  assert.equal(e.session.items.length, 2);
  assert.ok(e.session.items.every((i) => i.early));
  assert.equal(e.session.earlyCount, 2);
});
