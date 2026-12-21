'use strict';
/*
 * Phase 6B Integration — CX-WP11-01 (Codex, báo cáo WP1.2 tại f3cf7d2): nhập JSON phải tôn trọng giới hạn 10.000 lượt ôn MỖI MỤC
 * sau khi hợp nhất với dữ liệu đã có trên máy. Từ chối → không ghi gì (giao dịch duy nhất). Dữ liệu cũ đã vượt ngưỡng không bị xoá.
 * UNIT, fake-indexeddb, dữ liệu TỔNG HỢP.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend } = require('../helpers/env.js');

const MAX = 10000;
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const T = 1800000000000;
const entry = (knowledgeId, i) => ({
  reviewId: uuid(i), knowledgeId, kind: 'graded', grade: 'good', status: null,
  reviewedAt: T + i, createdAt: T + i, installId: uuid(0), clientSeq: i,
  effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', testData: false,
});

async function device() {
  const x = backend();
  const { knowledgeId } = await x.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'synthetic', meaning: 'tổng hợp' } });
  return { x, knowledgeId };
}
/** Bản xuất của máy `x`, với nhật ký ôn của `knowledgeId` thay bằng các lượt [from, to] (đánh số 1..n). */
async function bundle(x, knowledgeId, from, to) {
  const b = await x.LAC.JsonExport.buildBundle({ db: x.db, settings: x.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'qa' });
  b.data.reviewLog = [];
  for (let i = from; i <= to; i++) b.data.reviewLog.push(entry(knowledgeId, i));
  b.counts.reviewLog = b.data.reviewLog.length;
  return b;
}
const send = (x, b) => x.LAC.JsonExport.importText({ db: x.db, text: JSON.stringify(b) });
const logCount = (x, kid) => x.db.count('reviewLog', 'byKnowledge', kid);
async function snapshot(x) {
  const out = {};
  for (const s of ['knowledge', 'reviewLog', 'notes', 'events', 'meta']) out[s] = JSON.stringify(await x.db.getAll(s));
  return out;
}
/** Thêm vào bundle một mục kiến thức KHÁC (để chứng minh từ chối không ghi dở dang phần còn lại của file). */
function addOtherItem(b) {
  const k = JSON.parse(JSON.stringify(b.data.knowledge[0]));
  k.knowledgeId = uuid(990001);
  k.title = 'other synthetic';
  k.fields = { term: 'other synthetic', meaning: 'mục khác' };
  b.data.knowledge.push(k);
  b.counts.knowledge = b.data.knowledge.length;
  return k.knowledgeId;
}

test('CX-WP11-01 a: đã có 9.999 + nhập 1 lượt MỚI → nhận (đúng 10.000)', async () => {
  const { x, knowledgeId } = await device();
  await send(x, await bundle(x, knowledgeId, 1, MAX - 1));
  assert.equal(await logCount(x, knowledgeId), MAX - 1);
  const r = await send(x, await bundle(x, knowledgeId, 1, MAX));
  assert.equal(r.reviewLog, 1, 'chỉ 1 lượt mới; 9.999 lượt trùng bị bỏ qua');
  assert.equal(await logCount(x, knowledgeId), MAX);
});

test('CX-WP11-01 b: đã có 9.999 + nhập 2 lượt MỚI → TỪ CHỐI cả file (review_log_limit), không ghi gì — kể cả mục khác trong cùng file', async () => {
  const { x, knowledgeId } = await device();
  await send(x, await bundle(x, knowledgeId, 1, MAX - 1));
  const before = await snapshot(x);
  const b = await bundle(x, knowledgeId, 1, MAX + 1);
  const other = addOtherItem(b);
  await assert.rejects(send(x, b), (e) => {
    assert.equal(e.code, 'review_log_limit');
    assert.match(e.message, /10000 lượt ôn/);
    assert.equal(e.details[0].keyword, 'review_log_limit');
    assert.match(e.details[0].message, /đã có 9999 \+ nhập 2/);
    return true;
  });
  assert.deepEqual(await snapshot(x), before, 'không ghi dở dang: mọi store giữ nguyên');
  assert.equal(await x.db.get('knowledge', other), undefined);
});

test('CX-WP11-01 c: nhập 10.001 lượt cho một mục (máy trống) → từ chối, không có mục hay lượt ôn nào được ghi; 10.000 thì nhận', async () => {
  const src = await device();
  const big = await bundle(src.x, src.knowledgeId, 1, MAX + 1);
  const x = backend();
  await assert.rejects(send(x, big), { code: 'review_log_limit' });
  for (const s of ['knowledge', 'reviewLog', 'events']) assert.equal((await x.db.getAll(s)).length, 0, `${s} trống`);
  const ok = await bundle(src.x, src.knowledgeId, 1, MAX);
  await send(x, ok);
  assert.equal(await logCount(x, src.knowledgeId), MAX);
  // SRS dẫn xuất được phát lại từ ĐỦ 10.000 lượt. Các lượt cách nhau 1 ms → từ lượt thứ 3 là ôn sớm (ADR-0007, v2: không giãn lịch)
  // nên khoảng ôn dừng ở 3 ngày (v1 trước đây: 3650).
  const srs = (await x.db.get('knowledge', src.knowledgeId)).srs;
  assert.equal(srs.reviewCount, MAX);
  assert.equal(srs.intervalDays, 3);
});

test('CX-WP11-01 d: file nhập lặp lại (cùng file hai lần; file một phần; reviewId lặp TRONG một file) → idempotent / từ chối nguyên khối, không vượt giới hạn giả', async () => {
  const { x, knowledgeId } = await device();
  const full = await bundle(x, knowledgeId, 1, MAX);
  await send(x, full);
  const again = await send(x, full);
  assert.equal(again.reviewLog, 0);
  assert.equal(await logCount(x, knowledgeId), MAX, 'nhập lại cùng file ở đúng giới hạn: không lỗi, không nhân đôi');

  // reviewId lặp TRONG một file (dù cùng hay khác nội dung): kiểm tra hợp lệ từ chối cả file (duplicate_id), không ghi gì —
  // nên lượt lặp không thể bị đếm hai lần hay đẩy mục vượt giới hạn.
  const y = await device();
  await send(y.x, await bundle(y.x, y.knowledgeId, 1, MAX - 1));
  const before = await snapshot(y.x);
  for (const variant of [{}, { grade: 'again' }]) {
    const dup = await bundle(y.x, y.knowledgeId, MAX, MAX);
    dup.data.reviewLog.push({ ...entry(y.knowledgeId, MAX), ...variant });
    dup.counts.reviewLog = 2;
    await assert.rejects(send(y.x, dup), { code: 'duplicate_id' });
    assert.deepEqual(await snapshot(y.x), before);
  }
  // File nhập lặp lại một phần (lượt cũ + 1 lượt mới) rồi nhập lại lần nữa: lần hai không thêm gì.
  const part = await bundle(y.x, y.knowledgeId, 1, MAX);
  assert.equal((await send(y.x, part)).reviewLog, 1);
  assert.equal((await send(y.x, part)).reviewLog, 0);
  assert.equal(await logCount(y.x, y.knowledgeId), MAX);
});

test('CX-WP11-01 e: dữ liệu CŨ đã vượt ngưỡng (10.005) → KHÔNG tự xoá; nhập lại không thêm gì vẫn được; thêm lượt mới bị từ chối; ôn mới bị chặn', async () => {
  const { x, knowledgeId } = await device();
  // Mô phỏng dữ liệu từ bản trước khi có kiểm tra: ghi thẳng 10.005 lượt.
  const ops = [];
  for (let i = 1; i <= MAX + 5; i++) ops.push({ store: 'reviewLog', type: 'put', value: entry(knowledgeId, i) });
  await x.db.write(ops);
  assert.equal(await logCount(x, knowledgeId), MAX + 5);
  const replay = await bundle(x, knowledgeId, 1, MAX + 5);
  const r = await send(x, replay);
  assert.equal(r.reviewLog, 0);
  assert.equal(await logCount(x, knowledgeId), MAX + 5, 'không xoá lịch sử hiện có');
  const before = await snapshot(x);
  await assert.rejects(send(x, await bundle(x, knowledgeId, MAX + 6, MAX + 6)), { code: 'review_log_limit' });
  assert.deepEqual(await snapshot(x), before);
  await assert.rejects(x.tracker.recordReview({ knowledgeId, grade: 'good' }), { code: 'review_log_limit' });
  assert.equal(await logCount(x, knowledgeId), MAX + 5);
});

test('CX-WP11-01 f: giới hạn tính RIÊNG từng mục — hai mục mỗi mục 10.000 trong một file đều nhận', async () => {
  const { x, knowledgeId } = await device();
  const b = await bundle(x, knowledgeId, 1, MAX);
  const other = addOtherItem(b);
  for (let i = 1; i <= MAX; i++) b.data.reviewLog.push(entry(other, 200000 + i));
  b.counts.reviewLog = b.data.reviewLog.length;
  const y = backend();
  await send(y, b);
  assert.equal(await logCount(y, knowledgeId), MAX);
  assert.equal(await logCount(y, other), MAX);
});
