'use strict';
/*
 * WP1.1 — Remediation (báo cáo Antigravity, NO-GO tại decfbc8). UNIT, fake-indexeddb, dữ liệu TỔNG HỢP.
 *   R02-*  F-02  trần SRS 3650 ngày, số an toàn, dueAt hợp lệ, vector dài dùng chung với SQL (19/20/25/100/10 000 lượt, hỗn hợp)
 *   R04-*  F-04  nhập JSON: tính lại srs/learningStatus/mastery, chặn reviewLog mồ côi, nhập lặp, xung đột, bia mộ, nguyên tử,
 *                giữ trạng thái đặt tay hợp lệ  (tái hiện PROBE-E4)
 *   R05-*  F-05  provenance dạng chuẩn (null ≡ không gửi)
 *   R07-*  F-07  testData là nội dung bất biến của lượt ôn; dữ liệu test không ảnh hưởng SRS/trạng thái mục thật; xuất/nhập
 *   PG-*   PROBE-G phía client: bản nháp/gợi ý bị từ chối không rời thiết bị (canary)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, clock, loadAll } = require('../helpers/env.js');
const V = require('../fixtures/knowledge-v13-vectors.json');
const GEN = require('../../tools/gen-srs-long-vectors.js');

const LAC = loadAll();
const KM = LAC.KnowledgeModel;
const RL = LAC.ReviewLog;
const C = LAC.Constants;
const u = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 16, 2, 0, 0);
const MAX_MS = 4102444800000;

function entry(i, kid, grade, extra = {}) {
  return { reviewId: u(500000 + i), knowledgeId: kid, kind: 'graded', grade, status: null, reviewedAt: T0 + i * DAY, installId: u(777),
           clientSeq: i + 1, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: T0 + i * DAY, testData: false, ...extra };
}
/** Ngày ôn ĐÚNG HẠN cho chuỗi good (1 → 3 → 8 → 20 → 50 ngày). ADR-0007: lượt sớm > 24 giờ trước hạn không giãn lịch (SRS v2). */
const ON_TIME_DAYS = [0, 1, 4, 12, 32];
const onTime = (i) => ({ reviewedAt: T0 + ON_TIME_DAYS[i] * DAY, createdAt: T0 + ON_TIME_DAYS[i] * DAY });
async function exportOne(name, { testData = false } = {}) {
  const src = backend({ name });
  const k = await src.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'allocate', meaning: 'phân bổ' } });
  if (testData) {
    const rec = await src.db.get('knowledge', k.knowledgeId);
    await src.db.write([{ store: 'knowledge', type: 'put', value: { ...rec, testData: true, testDataReason: 'synthetic' } }]);
  }
  const bundle = await src.LAC.JsonExport.buildBundle({ db: src.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' });
  return { bundle: JSON.parse(JSON.stringify(bundle)), kid: k.knowledgeId };
}
async function snapshot(db) {
  const out = {};
  for (const s of ['knowledge', 'reviewLog', 'events', 'sessions']) out[s] = (await db.getAll(s)).length;
  return out;
}

// =========================================================================== F-02
test('R02-1: vector dài dùng chung với SQL — 19/20/25/100/10 000 lượt good + chuỗi good/hard/again hỗn hợp + chuỗi đúng hạn; kẹp ≤ 3650', () => {
  assert.equal(RL.MAX_INTERVAL_DAYS, 3650);
  assert.equal(C.KnowledgeLimits.maxIntervalDays, 3650);
  assert.equal(V.srsLong.maxIntervalDays, 3650, 'trần JS = trần trong vector dùng chung với SQL');
  const counts = V.srsLong.cases.map((c) => c[1]);
  for (const n of [19, 20, 25, 100, 10000]) assert.ok(counts.includes(n), `có vector ${n} lượt`);
  for (const [pattern, n, iv, ease, lapses, streak, status, level, dueAt] of V.srsLong.cases) {
    const r = RL.replay(GEN.entries(pattern, n), GEN.KID);
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt],
      [iv, ease, lapses, streak, status, level, dueAt], `${pattern}×${n}`);
    assert.ok(r.srs.intervalDays <= 3650 && Number.isSafeInteger(r.srs.dueAt) && !Number.isNaN(new Date(r.srs.dueAt).getTime()), `${pattern}×${n}: dueAt hợp lệ`);
  }
  // PROBE-C1/C2 (F-02): kẹp 3650 — từ SRS v2 (ADR-0007) chuỗi cách nhau 1 ngày phần lớn là ôn sớm nên không chạm trần; độ phủ phép
  // tính kẹp nằm ở srsOnTime (mỗi lượt đúng hạn). Trước F-02: 18 673 833 / 46 684 583 ngày (năm ~53 154).
  assert.equal(V.srsLong.algorithmVersion, RL.SRS_ALGORITHM_VERSION);
  assert.equal(V.srsOnTime.algorithmVersion, RL.SRS_ALGORITHM_VERSION);
  for (const [pattern, n, iv, ease, lapses, streak, status, level, dueAt] of V.srsOnTime.cases) {
    const es = GEN.onTimeEntries(pattern, n);
    assert.ok(es.every((e) => e.reviewedAt < Date.UTC(2100, 0, 1)), `${pattern}×${n}: thời điểm < 2100`);
    const r = RL.replay(es, GEN.KID);
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt],
      [iv, ease, lapses, streak, status, level, dueAt], `đúng hạn ${pattern}×${n}`);
  }
  assert.equal(V.srsOnTime.cases.find((c) => c[0] === 'g' && c[1] === 10)[2], 3650, '10 lượt good đúng hạn → chạm trần 3650');
  assert.equal(V.srsOnTime.cases.find((c) => c[0] === 'g' && c[1] === 16)[2], 3650, 'vẫn 3650 sau trần (không tràn)');
  assert.equal(V.srsOnTime.cases.find((c) => c[0] === 'gggggh')[2], 3650, 'hard sau mức kẹp vẫn ≤ 3650');
});

test('R02-2: bất biến trên 3 000 chuỗi giả ngẫu nhiên (≤ 400 lượt) — interval ∈ [1, 3650], dueAt ≤ năm 2100 + 3650 ngày, Date hợp lệ', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const kid = u(42);
  for (let t = 0; t < 3000; t++) {
    const n = 1 + Math.floor(rnd() * 400);
    const es = [];
    for (let i = 0; i < n; i++) {
      const x = rnd();
      es.push(entry(i, kid, x < 0.8 ? 'good' : x < 0.92 ? 'hard' : 'again'));
    }
    const r = RL.replay(es, kid);
    assert.ok(r.srs.intervalDays >= 1 && r.srs.intervalDays <= 3650);
    assert.ok(r.srs.dueAt <= MAX_MS + 3650 * DAY && !Number.isNaN(new Date(r.srs.dueAt).getTime()));
  }
});

test('R02-3: dấu thời gian ngoài [2000, 2100] bị từ chối (entryError) và không bao giờ được phát lại', () => {
  const kid = u(43);
  assert.equal(RL.entryError(entry(0, kid, 'good', { reviewedAt: MAX_MS + 1 })), 'invalid_field:reviewedAt');
  assert.equal(RL.entryError(entry(0, kid, 'good', { reviewedAt: 946684799999 })), 'invalid_field:reviewedAt');
  assert.equal(RL.entryError(entry(0, kid, 'good', { effectiveAt: 1e16 })), 'invalid_field:effectiveAt');
  const r = RL.replay([entry(0, kid, 'good', { reviewedAt: 8.64e15 }), entry(1, kid, 'good')], kid);
  assert.equal(r.applied, 1, 'mục thời gian sai bị bỏ, không làm hỏng dueAt');
});

// =========================================================================== F-04 (PROBE-E4)
test('R04-1 (PROBE-E4): nhập bundle có reviewLog MỒ CÔI → từ chối cả file (orphan_review_log), DB giữ nguyên', async () => {
  const { bundle, kid } = await exportOne('r04-1-src');
  bundle.data.reviewLog = [0, 1, 2, 3, 4].map((i) => entry(i, kid, 'good'));
  bundle.data.reviewLog.push(entry(9, u(999999), 'good'));
  const dst = backend({ name: 'r04-1-dst' });
  const before = await snapshot(dst.db);
  await assert.rejects(dst.LAC.JsonExport.importBundle({ db: dst.db, bundle }), (e) => e.code === 'orphan_review_log');
  assert.deepEqual(await snapshot(dst.db), before, 'nguyên tử: không ghi gì');
});

test('R04-2 (PROBE-E4): 5 lượt good đúng hạn → learningStatus/mastery/srs khớp ReviewLog.replay (mastered, level 5, 50 ngày)', async () => {
  const { bundle, kid } = await exportOne('r04-2-src');
  const k = bundle.data.knowledge[0];
  assert.equal(k.learningStatus, 'new');
  assert.equal(k.mastery.level, 0);
  bundle.data.reviewLog = [0, 1, 2, 3, 4].map((i) => entry(i, kid, 'good', onTime(i)));
  const dst = backend({ name: 'r04-2-dst' });
  const r = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(r.reviewLog, 5);
  const got = await dst.db.get('knowledge', kid);
  const ref = RL.replay(bundle.data.reviewLog, kid);
  assert.deepEqual([got.srs.intervalDays, got.learningStatus, got.mastery.level, got.mastery.reviewCount],
    [50, 'mastered', 5, 5]);
  assert.deepEqual(got.srs, ref.srs);
  assert.equal(got.learningStatus, ref.learningStatus);
});

test('R04-3: nhập lặp lại → không nhân bản; xung đột cùng reviewId khác nội dung → GIỮ bản trên máy, báo reviewLogConflicts', async () => {
  const { bundle, kid } = await exportOne('r04-3-src');
  bundle.data.reviewLog = [0, 1, 2].map((i) => entry(i, kid, 'good', onTime(i)));
  const dst = backend({ name: 'r04-3-dst' });
  await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(bundle)) });
  const again = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(bundle)) });
  assert.equal(again.knowledge + again.reviewLog + again.reviewLogConflicts, 0);
  assert.equal((await dst.db.getAll('reviewLog')).length, 3);
  const tampered = JSON.parse(JSON.stringify(bundle));
  tampered.data.reviewLog[0].grade = 'again';
  const c = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: tampered });
  assert.equal(c.reviewLogConflicts, 1);
  assert.equal((await dst.db.get('reviewLog', u(500000))).grade, 'good', 'không ghi đè bản đã có');
  assert.equal((await dst.db.get('knowledge', kid)).srs.intervalDays, 8, 'SRS không đổi');
});

test('R04-4: bia mộ — mục máy chủ đã xoá (entitySync serverDeleted) không được nhập lại, kể cả lượt ôn của nó', async () => {
  const { bundle, kid } = await exportOne('r04-4-src');
  bundle.data.reviewLog = [entry(0, kid, 'good')];
  const dst = backend({ name: 'r04-4-dst' });
  await dst.db.write([{ store: 'entitySync', type: 'put', value: { id: 'acc|knowledge|' + kid, accountId: 'acc', type: 'knowledge', key: kid, serverDeleted: true, localDeleted: true } }]);
  const r = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(r.knowledge, 0);
  assert.equal(r.reviewLog, 0);
  assert.equal(r.skippedDeleted, 2);
  assert.equal(await dst.db.get('knowledge', kid), undefined);
});

test('R04-5: giữ trạng thái đặt tay hợp lệ — status_set "archived" trong nhật ký thắng; archived không kèm status_set cũng được giữ', async () => {
  const { bundle, kid } = await exportOne('r04-5-src');
  bundle.data.reviewLog = [entry(0, kid, 'good'), entry(1, kid, 'good'),
    { ...entry(2, kid, null), kind: 'status_set', grade: null, status: 'archived' }, entry(3, kid, 'good')];
  const dst = backend({ name: 'r04-5-dst' });
  await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(bundle)) });
  assert.equal((await dst.db.get('knowledge', kid)).learningStatus, 'archived');
  const b2 = JSON.parse(JSON.stringify(bundle));
  b2.data.knowledge[0].learningStatus = 'archived';
  b2.data.reviewLog = [entry(0, kid, 'good')];
  const dst2 = backend({ name: 'r04-5-dst2' });
  await dst2.LAC.JsonExport.importBundle({ db: dst2.db, bundle: b2 });
  const k = await dst2.db.get('knowledge', kid);
  assert.equal(k.learningStatus, 'archived');
  assert.equal(k.srs.reviewCount, 1, 'srs vẫn được tính lại');
});

test('R04-6: mục không có lượt ôn nào → srs = null, mastery/learningStatus giữ nguyên (không bịa trạng thái)', async () => {
  const { bundle, kid } = await exportOne('r04-6-src');
  bundle.data.knowledge[0].mastery = { level: 4, label: 'Tự tin', reviewCount: 2, lastReviewedAt: null };
  bundle.data.knowledge[0].learningStatus = 'reviewing';
  bundle.data.knowledge[0].srs = { dueAt: T0, intervalDays: 999, ease: 2.5, lapses: 0, streak: 9, reviewCount: 9, lastGrade: 'good', lastReviewId: u(1), lastReviewedAt: T0 };
  const dst = backend({ name: 'r04-6-dst' });
  await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  const k = await dst.db.get('knowledge', kid);
  assert.equal(k.srs, null, 'srs giả trong file bị bỏ (dẫn xuất)');
  assert.equal(k.mastery.level, 4);
  assert.equal(k.learningStatus, 'reviewing');
});

// =========================================================================== F-05
test('R05-1: provenance dạng chuẩn — null ≡ không gửi; upgrade idempotent; mục có khoá null được nâng lại', () => {
  const p = { generator: 'import', generatorVersion: '1.0.0', ruleId: null, inputHash: undefined, createdAt: T0, signal: null, editedByUser: false };
  assert.deepEqual(KM.canonicalProvenance(p), { generator: 'import', generatorVersion: '1.0.0', createdAt: T0, editedByUser: false });
  assert.equal(KM.canonicalProvenance(null), null);
  const rec = KM.upgrade({ knowledgeId: u(5), type: 'vocabulary', title: 'x', fields: {}, mastery: { level: 0 }, origin: 'import', provenance: p, createdAt: T0, updatedAt: T0 });
  assert.ok(!('ruleId' in rec.provenance) && !('signal' in rec.provenance));
  assert.deepEqual(KM.upgrade(rec), rec);
  assert.equal(KM.isUpgraded({ ...rec, provenance: p }), false, 'bản ghi còn khoá null được migration nâng lại');
  assert.equal(KM.provenanceError(rec.provenance, 'import'), null);
});

// =========================================================================== F-07
test('R07-1: testData là NỘI DUNG — cùng reviewId khác testData (false→true và true→false) là xung đột, không âm thầm bỏ cờ', () => {
  const kid = u(70);
  const a = entry(0, kid, 'good', { testData: false });
  const b = { ...a, testData: true };
  assert.equal(RL.sameContent(a, b), false);
  for (const [x, y] of [[a, b], [b, a]]) {
    const m = RL.merge([x], [y]);
    assert.equal(m.conflicts.length, 1);
    assert.equal(m.entries.length, 1);
  }
  assert.equal(RL.sameContent(a, { ...a, testData: undefined }), true, 'thiếu cờ ≡ false');
  assert.equal(RL.entryError({ ...a, testData: 'yes' }), 'invalid_field:testData');
});

test('R07-2: lượt ôn testData không ảnh hưởng SRS/trạng thái của mục THẬT; mục test dùng mọi lượt', () => {
  const kid = u(71);
  const real = [0, 1, 2].map((i) => entry(i, kid, 'good', onTime(i)));
  const junk = [3, 4, 5, 6].map((i) => entry(i, kid, 'again', { testData: true }));
  const rReal = RL.replay([...real, ...junk], kid, { parentTestData: false });
  assert.deepEqual(rReal, RL.replay(real, kid), 'mục thật: lượt test bị bỏ qua');
  assert.equal(RL.replay([...real, ...junk], kid).srs.intervalDays, 8, 'mặc định = mục thật');
  const rTest = RL.replay([...real, ...junk], kid, { parentTestData: true });
  assert.equal(rTest.srs.reviewCount, 7);
});

test('R07-3: appendReview kế thừa testData của mục; xuất → nhập giữ cờ; lượt test gắn vào mục thật bị từ chối khi nhập', async () => {
  const now = clock(T0);
  const b = backend({ name: 'r07-3', now });
  const { bundle: tb, kid: tk } = await exportOne('r07-3-t', { testData: true });
  await b.LAC.JsonExport.importBundle({ db: b.db, bundle: tb });
  await b.tracker.recordReview({ knowledgeId: tk, grade: 'good' });
  const [e] = await b.db.getAllByIndex('reviewLog', 'byKnowledge', tk);
  assert.equal(e.testData, true, 'lượt ôn của mục test mang cờ test');
  const out = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' });
  assert.equal(out.data.reviewLog[0].testData, true, 'xuất giữ cờ');
  const dst = backend({ name: 'r07-3-dst' });
  await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(out)) });
  assert.equal((await dst.db.get('reviewLog', e.reviewId)).testData, true, 'nhập giữ cờ');
  const { bundle: rb, kid: rk } = await exportOne('r07-3-r');
  rb.data.reviewLog = [entry(0, rk, 'good', { testData: true })];
  const dst2 = backend({ name: 'r07-3-dst2' });
  await assert.rejects(dst2.LAC.JsonExport.importBundle({ db: dst2.db, bundle: rb }), (x) => x.code === 'review_test_data_mismatch');
  assert.equal((await dst2.db.getAll('knowledge')).length, 0, 'nguyên tử');
});

// =========================================================================== PROBE-G (client)
test('PG-1: canary trong knowledgeDrafts / rejectedSuggestions không lọt vào file xuất', async () => {
  const b = backend({ name: 'pg-1' });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'invoice', meaning: 'hoá đơn' } });
  const canary = 'CANARY-' + 'x'.repeat(12);
  await b.db.write([
    { store: 'knowledgeDrafts', type: 'put', value: { draftId: u(1), title: canary, createdAt: T0 } },
    { store: 'rejectedSuggestions', type: 'put', value: { id: u(2), key: canary, inputHash: 'c'.repeat(64), createdAt: T0 } },
  ]);
  const text = JSON.stringify(await b.LAC.JsonExport.buildBundle({ db: b.db, settings: C.DEFAULT_SETTINGS, selectorVersion: 'v' }));
  assert.ok(!text.includes(canary));
});
