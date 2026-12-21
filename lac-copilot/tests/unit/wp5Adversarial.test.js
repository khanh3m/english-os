'use strict';
/*
 * Phase 6C WP5 — kiểm thử ĐỐI KHÁNG (adversarial) cho Smart Review Engine: thứ tự nhận ngẫu nhiên / trùng lặp giữa nhiều "thiết bị",
 * dữ liệu hỏng hoặc bị sửa tay, đua ghi–xoá, khối lượng lớn. Chỉ dữ liệu TỔNG HỢP, fake-indexeddb.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, clock, loadAll } = require('../helpers/env.js');

const LAC = loadAll();
const RE = LAC.ReviewEngine;
const RL = LAC.ReviewLog;
const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 21, 3, 0, 0);
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const inst = (n) => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const vocab = (id, term, meaning) => ({ knowledgeId: id, type: 'vocabulary', title: term, fields: { term, meaningVi: meaning }, confirmed: true, origin: 'user', schemaVersion: '1.3.0', createdAt: T0 - 30 * DAY, updatedAt: T0 - 30 * DAY });
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s ^= s << 13), (s ^= s >>> 17), (s ^= s << 5), (s >>> 0) / 4294967296);
}
function entry(n, kid, grade, at, install, seq) {
  return { reviewId: uuid(1000 + n), knowledgeId: kid, kind: 'graded', grade, status: null, reviewedAt: at, installId: install, clientSeq: seq, effectiveAt: at, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false };
}

test('WP5-A1 hội tụ: cùng tập lượt ôn của 3 thiết bị, nhận theo 50 thứ tự ngẫu nhiên + trùng lặp → kế hoạch, hàng đợi và tiến độ GIỐNG HỆT', () => {
  const ks = Array.from({ length: 12 }, (_, i) => vocab(uuid(i + 1), 'term' + i, 'nghĩa ' + i));
  const r = rng(7);
  const grades = ['again', 'hard', 'good'];
  const log = [];
  for (let n = 0; n < 90; n++) {
    const d = n % 3;
    log.push(entry(n, ks[Math.floor(r() * ks.length)].knowledgeId, grades[Math.floor(r() * 3)], T0 - (40 - Math.floor(n / 3)) * DAY + d * 1000, inst(d + 1), Math.floor(n / 3) + 1));
  }
  const sig = (reviewLog) => {
    const p = RE.buildPlan({ knowledge: ks, reviewLog, now: T0, offsetMinutes: 420 });
    const q = RE.sessionQueue(p, 'mix', { early: true, seed: 's' });
    return JSON.stringify({ counts: p.counts, groups: p.rows.map((x) => [x.k.knowledgeId, x.group, x.st.dueAt]), q: q.items, prog: RE.progress(p, reviewLog) });
  };
  const ref = sig(log);
  for (let t = 0; t < 50; t++) {
    const shuffled = [...log, ...log.slice(0, 20)].sort(() => r() - 0.5);
    assert.equal(sig(RL.merge(shuffled).entries), ref, `thứ tự #${t}`);
  }
});

test('WP5-A2 dữ liệu hỏng / bị sửa tay: mục và lượt ôn rác bị loại, không ném lỗi, không tạo thẻ mặt sau trống', () => {
  const good = vocab(uuid(1), 'allocate', 'phân bổ');
  const knowledge = [
    good,
    null,
    42,
    { knowledgeId: 'không-phải-uuid', type: 'vocabulary', fields: { term: 'x', meaningVi: 'y' } },
    { knowledgeId: uuid(2), type: 'vocabulary', title: 'blank', fields: { term: 'blank', meaningVi: '   ' }, confirmed: true },
    { knowledgeId: uuid(3), type: 'hack', fields: {} },
    { ...vocab(uuid(4), '<img src=x onerror=alert(1)>', '<b>nghĩa</b>') },
  ];
  const reviewLog = [
    null,
    { reviewId: 'x' },
    { ...entry(1, uuid(1), 'good', T0 - DAY, inst(1), 1), grade: 'perfect' },
    { ...entry(2, uuid(1), 'good', 1e15, inst(1), 2) },
    { ...entry(3, uuid(1), 'good', T0 - DAY, inst(1), 3), extra: 'field' },
    entry(4, uuid(1), 'good', T0 - 2 * DAY, inst(1), 4),
  ];
  const p = RE.buildPlan({ knowledge, reviewLog, now: T0, offsetMinutes: 420 });
  assert.deepEqual(p.rows.map((x) => x.k.knowledgeId).sort(), [uuid(1), uuid(4)]);
  assert.equal(p.rows.find((x) => x.k.knowledgeId === uuid(1)).st.srs.reviewCount, 1, 'chỉ lượt hợp lệ được phát lại');
  assert.ok(p.excluded.invalid >= 1 && p.excluded.incomplete >= 1);
  // Nội dung "giống mã" được giữ nguyên là DỮ LIỆU (giao diện dựng bằng textContent, không innerHTML).
  assert.equal(RE.cardOf(knowledge[6], 'flash').front, '<img src=x onerror=alert(1)>');
  for (const m of RE.MODES) for (const id of RE.sessionQueue(p, m, { early: true, seed: 'z' }).items.map((x) => x.knowledgeId)) assert.ok([uuid(1), uuid(4)].includes(id));
});

test('WP5-A3 service: reviewId/grade/knowledgeId bị sửa tay (vd. chrome.storage bị chỉnh) → từ chối có mã lỗi, không ghi gì', async () => {
  const x = backend({ now: clock(T0) });
  const a = (await x.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'audit', meaningVi: 'kiểm toán' } })).knowledgeId;
  const codes = [];
  for (const bad of [
    { knowledgeId: a, grade: 'good', reviewId: 'not-a-uuid' },
    { knowledgeId: a, grade: 'good', reviewId: uuid(9).toUpperCase().replace('0000', 'ABCD') },
    { knowledgeId: a, grade: 'excellent', reviewId: uuid(10) },
    { knowledgeId: uuid(999), grade: 'good', reviewId: uuid(11) },
    { knowledgeId: a, grade: 'good', reviewId: "'; drop table x; --" },
  ]) {
    try {
      await x.reviews.record(bad);
      codes.push('ok');
    } catch (e) {
      codes.push(e.code);
    }
  }
  assert.deepEqual(codes, ['invalid_review_id', 'invalid_review_id', 'invalid_grade', 'unknown_knowledge', 'invalid_review_id']);
  assert.equal((await x.db.getAll('reviewLog')).length, 0);
});

test('WP5-A4 đua ghi–xoá qua mutex (như service worker): xoá trước → ghi bị từ chối; ghi trước → xoá kéo theo nhật ký; không bao giờ có lượt mồ côi', async () => {
  for (const order of ['delete-first', 'record-first']) {
    const x = backend({ now: clock(T0) });
    const exclusive = x.LAC.Util.createMutex();
    const a = (await x.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'merger', meaningVi: 'sáp nhập' } })).knowledgeId;
    const rec = () => exclusive(() => x.reviews.record({ knowledgeId: a, grade: 'good', reviewId: uuid(20) })).catch((e) => e.code);
    const del = () => exclusive(() => x.tracker.deleteKnowledge(a));
    const res = order === 'delete-first' ? await Promise.all([del(), rec()]) : await Promise.all([rec(), del()]);
    assert.equal(await x.db.get('knowledge', a), undefined, order);
    assert.equal((await x.db.getAll('reviewLog')).filter((e) => e.knowledgeId === a).length, 0, `${order}: không lượt mồ côi`);
    if (order === 'delete-first') assert.equal(res[1], 'unknown_knowledge');
  }
});

test('WP5-A5 khối lượng: 3.000 mục × 10.000 lượt ôn → lập kế hoạch + hàng đợi + tiến độ trong ngân sách thời gian, kết quả đúng giới hạn', () => {
  const ks = Array.from({ length: 3000 }, (_, i) => vocab('00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'), 'w' + i, 'n' + i));
  const log = Array.from({ length: 10000 }, (_, n) => entry(n, ks[n % 3000].knowledgeId, n % 4 ? 'good' : 'again', T0 - (60 - (n % 50)) * DAY, inst(1), n + 1));
  const t0 = process.hrtime.bigint();
  const p = RE.buildPlan({ knowledge: ks, reviewLog: log, now: T0, offsetMinutes: 420 });
  const q = RE.sessionQueue(p, 'mix', { early: true, seed: 'perf' });
  const pr = RE.progress(p, log);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(p.rows.length, 3000);
  assert.ok(q.items.length <= RE.LIMITS.sessionCap);
  assert.equal(pr.totalReviews <= 10000, true);
  assert.ok(ms < 5000, `mất ${ms.toFixed(0)} ms`);
});

test('WP5-A6 nhật ký có lượt TƯƠNG LAI xa (đồng hồ hỏng trước khi đồng bộ) → không giấu mục: tính lịch từ hiện tại, đánh dấu bất thường', () => {
  const k = vocab(uuid(1), 'forecast', 'dự báo');
  const future = { ...entry(1, uuid(1), 'good', T0 + 400 * DAY, inst(1), 1), effectiveAt: null };
  const p = RE.buildPlan({ knowledge: [k], reviewLog: [future], now: T0, offsetMinutes: 420 });
  const row = p.rows[0];
  assert.equal(row.st.clockAnomaly, true);
  assert.ok(row.st.dueAt <= T0 + 2 * DAY, 'lịch không bị đẩy tới tương lai xa');
  assert.equal(RE.progress(p, [future]).clockAnomalies, 1);
});

test('WP5-A7 tệp demo tổng hợp (tools/make-wp5-demo.js) nhập được qua đường Nhập thật → đủ các nhóm ôn, mọi mục mang thẻ demo', async () => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const { execFileSync } = require('node:child_process');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wp5demo-')), 'demo.json');
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'tools', 'make-wp5-demo.js'), out], { stdio: 'pipe' });
  const x = backend({ now: () => Date.now() });
  await x.LAC.JsonExport.importText({ db: x.db, text: fs.readFileSync(out, 'utf8') });
  const ks = await x.db.getAll('knowledge');
  assert.equal(ks.length, 13);
  assert.ok(ks.every((k) => (k.tags || []).includes('demo-tong-hop') && !k.testData));
  const svc = new x.LAC.ReviewService({ db: x.db, tracker: x.tracker, now: () => Date.now() });
  const c = (await svc.overview()).counts;
  for (const g of ['overdue', 'new', 'consolidate', 'mastered']) assert.ok(c[g] >= 1, `nhóm ${g}: ${JSON.stringify(c)}`);
  assert.ok(c.due >= 2);
});
