'use strict';
/*
 * WP5-F02 / ADR-0007 (ĐỀ XUẤT, chưa kích hoạt) — test vector "ôn sớm không giãn".
 *  • Cột v1 ghim hành vi ĐANG CHẠY (ReviewLog.replay — thuật toán WP1): đổi v1 mà không qua ADR sẽ làm test này đỏ.
 *  • Cột v2 ghim bản cài THAM CHIẾU của đề xuất (tests/helpers/srsEarlyReference.js) — dùng làm vector cho JS + SQL khi PO duyệt.
 * Hai bên cùng dùng thứ tự toàn phần của WP1 → bất biến với mọi hoán vị thứ tự nhận (đa thiết bị).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const R = require('../helpers/srsEarlyReference.js');
const RL = require('../../extension/src/shared/reviewLog.js');
const FX = require(path.join(__dirname, '..', 'fixtures', 'srs-early-review-vectors.json'));

const DAY = 86400000;
function entriesOf(v, vi) {
  return v.steps.map((s, i) => {
    const at = FX.t0 + Math.round(s.day * DAY);
    return { reviewId: '00000000-0000-4000-8000-' + String(1000 + vi * 20 + i).padStart(12, '0'), knowledgeId: FX.knowledgeId, kind: 'graded', grade: s.grade, status: null, reviewedAt: at, installId: FX.installId, clientSeq: i + 1, effectiveAt: at, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false };
  });
}
const rel = (x) => ({ ...x, dueAt: x.dueAt == null ? null : (x.dueAt - FX.t0) / DAY });

test('ADR-0007-T1: 9 vector — v1 khớp thuật toán WP1 đang chạy (không đổi), v2 khớp bản tham chiếu đề xuất', () => {
  assert.equal(FX.vectors.length, 9);
  FX.vectors.forEach((v, vi) => {
    const es = entriesOf(v, vi);
    assert.deepEqual(rel(R.replayV1(es, FX.knowledgeId)), v.v1, 'v1 ' + v.name);
    assert.deepEqual(rel(R.replayV2(es, FX.knowledgeId)), v.v2, 'v2 ' + v.name);
  });
});

test('ADR-0007-T2: thuộc tính — v2 ≡ v1 khi không có lượt sớm; "good" sớm không bao giờ tăng intervalDays hay đẩy dueAt; "again" sớm như v1', () => {
  FX.vectors.forEach((v, vi) => {
    const es = entriesOf(v, vi);
    if (v.v2.early === 0) {
      const { early, ...rest } = v.v2;
      assert.deepEqual(rest, v.v1, v.name);
    }
    let s = RL.initialState();
    for (const e of RL.merge(es).entries) {
      const n = R.stepV2(s, e);
      if (R.isEarly(s, e) && e.grade !== 'again') {
        assert.equal(n.intervalDays, s.intervalDays, 'không giãn: ' + v.name);
        assert.equal(n.dueAt, s.dueAt, 'không dời hạn: ' + v.name);
        assert.equal(n.reviewCount, s.reviewCount + 1, 'vẫn ghi nhận lượt: ' + v.name);
      }
      if (R.isEarly(s, e) && e.grade === 'again') assert.deepEqual(n, RL.step(s, e));
      s = n;
    }
  });
});

test('ADR-0007-T3: v2 xác định đa thiết bị — 30 hoán vị thứ tự nhận + bản trùng → cùng kết quả; ranh giới "sớm" theo 24 giờ tuyệt đối (không theo múi giờ)', () => {
  const v = FX.vectors[2];
  const es = entriesOf(v, 2);
  const ref = JSON.stringify(R.replayV2(es, FX.knowledgeId));
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0; t < 30; t++) assert.equal(JSON.stringify(R.replayV2([...es, ...es.slice(0, 2)].sort(() => rnd() - 0.5), FX.knowledgeId)), ref);
  // hạn tại D; ôn lúc D − 24h + 1ms → KHÔNG sớm; D − 24h − 1ms → sớm. Không phụ thuộc offset múi giờ của thiết bị.
  const s = { ...RL.initialState(), reviewCount: 2, intervalDays: 3, dueAt: FX.t0 + 10 * DAY };
  const at = (ms) => ({ kind: 'graded', grade: 'good', reviewedAt: ms, effectiveAt: ms });
  assert.equal(R.isEarly(s, at(s.dueAt - DAY + 1)), false);
  assert.equal(R.isEarly(s, at(s.dueAt - DAY - 1)), true);
  assert.equal(R.isEarly({ ...s, reviewCount: 0, dueAt: null }, at(FX.t0)), false, 'mục mới không bao giờ sớm');
});
