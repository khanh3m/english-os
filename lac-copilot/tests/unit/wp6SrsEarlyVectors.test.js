'use strict';
/*
 * WP5-F02 / ADR-0007 (PO duyệt 2026-12-21, ĐANG CHẠY: ReviewLog SRS_ALGORITHM_VERSION 2 + eos.srs_replay của migration 0014) —
 * test vector "ôn sớm không giãn".
 *  • Cột v2 ghim hành vi ĐANG CHẠY (ReviewLog.replay) VÀ bản tham chiếu độc lập (tests/helpers/srsEarlyReference.js); cùng vector được
 *    central-db chạy qua eos.srs_replay (parity JS ↔ SQL).
 *  • Cột v1 ghim bản v1 ĐÓNG BĂNG (thuật toán WP1 đã thay thế) — tài liệu hoá khác biệt; đổi v2 mà không qua ADR sẽ làm test đỏ.
 * Thứ tự toàn phần của WP1 → bất biến với mọi hoán vị thứ tự nhận (đa thiết bị).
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

test('ADR-0007-T1: 9 vector — v2 khớp MÃ CHẠY THẬT (ReviewLog.replay, SRS_ALGORITHM_VERSION 2) và bản tham chiếu độc lập; v1 khớp bản đóng băng', () => {
  assert.equal(FX.vectors.length, 9);
  assert.equal(FX.algorithmVersion, 2);
  assert.equal(RL.SRS_ALGORITHM_VERSION, FX.algorithmVersion, 'mã chạy thật = phiên bản của vector');
  assert.equal(RL.EARLY_THRESHOLD_MS, DAY, 'ngưỡng ôn sớm 24 giờ (PO duyệt)');
  FX.vectors.forEach((v, vi) => {
    const es = entriesOf(v, vi);
    const { early, ...v2 } = v.v2;
    assert.deepEqual(rel(R.replayLive(es, FX.knowledgeId)), v2, 'mã chạy thật = v2: ' + v.name);
    assert.deepEqual(rel(R.replayV2(es, FX.knowledgeId)), v.v2, 'tham chiếu v2: ' + v.name);
    assert.deepEqual(rel(R.replayV1(es, FX.knowledgeId)), v.v1, 'v1 đóng băng: ' + v.name);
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
      if (R.isEarly(s, e) && e.grade === 'again') assert.deepEqual(n, R.stepV1(s, e), 'again sớm = v1 (củng cố)');
      assert.deepEqual(RL.step(s, e), n, 'ReviewLog.step (chạy thật) = tham chiếu v2 từng bước: ' + v.name);
      assert.equal(RL.isEarly(s, e), R.isEarly(s, e));
      s = n;
    }
  });
});

test('ADR-0007-T3: v2 xác định đa thiết bị — 30 hoán vị thứ tự nhận + bản trùng → cùng kết quả; ranh giới "sớm" theo 24 giờ tuyệt đối (không theo múi giờ)', () => {
  const v = FX.vectors[2];
  const es = entriesOf(v, 2);
  const ref = JSON.stringify(R.replayLive(es, FX.knowledgeId));
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0; t < 30; t++) assert.equal(JSON.stringify(R.replayLive([...es, ...es.slice(0, 2)].sort(() => rnd() - 0.5), FX.knowledgeId)), ref);
  // hạn tại D; ôn lúc D − 24h + 1ms → KHÔNG sớm; D − 24h − 1ms → sớm. Không phụ thuộc offset múi giờ của thiết bị.
  const s = { ...RL.initialState(), reviewCount: 2, intervalDays: 3, dueAt: FX.t0 + 10 * DAY };
  const at = (ms) => ({ kind: 'graded', grade: 'good', reviewedAt: ms, effectiveAt: ms });
  for (const f of [R.isEarly, RL.isEarly]) {
    assert.equal(f(s, at(s.dueAt - DAY)), false, 'đúng 24 giờ trước hạn → KHÔNG sớm');
    assert.equal(f(s, at(s.dueAt - DAY + 1)), false);
    assert.equal(f(s, at(s.dueAt - DAY - 1)), true);
    assert.equal(f({ ...s, reviewCount: 0, dueAt: null }, at(FX.t0)), false, 'mục mới không bao giờ sớm');
  }
});
