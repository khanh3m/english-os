'use strict';
/* Nhóm V — SRS v2 "ôn sớm không giãn" (ADR-0007 phương án A, PO duyệt 2026-12-21; migration 0014 = DB 0.3.3).
 * Chỉ database CỤC BỘ dùng-một-lần, dữ liệu TỔNG HỢP, không gọi mạng, không chạm Supabase remote.
 *  V1 9 vector ADR-0007 (dùng chung với extension) qua eos.srs_replay = cột v2; db_meta srs_algorithm_version = ReviewLog JS
 *  V2 parity ngẫu nhiên xác định JS (ReviewLog.replay — MÃ CHẠY THẬT của extension) ↔ SQL: 400 nhật ký đa thiết bị, khoảng cách
 *     dày quanh ngưỡng 24 giờ, đảo thứ tự nhận → kết quả không đổi (đa thiết bị hội tụ)
 *  V3 nâng cấp CÓ DỮ LIỆU 13 → 14: nhật ký ôn giữ nguyên từng byte (md5 mọi cột), không thêm/bớt dòng; knowledge_srs_replay
 *     chuyển sang v2 (= JS trên chính nhật ký đã lưu); quyền hàm không đổi; checksum 0011–0013 không đổi
 *  V4 lệch đồng hồ: lượt ôn có reviewedAt ở tương lai bị máy chủ kẹp effectiveAt → "sớm" xét theo effectiveAt (như JS)
 *  V5 tương thích phiên bản: DB 0.3.2 (13) vẫn tính v1; DB 0.3.3 (14) tính v2; API backend 0.1/0.2 (pull 3/4 tham số, ingest,
 *     pull_review_log) chạy trên 14 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const EXT = path.resolve(ROOT, '../lac-copilot');
const RL = require(path.join(EXT, 'extension/src/shared/reviewLog.js'));
const MIG = path.join(ROOT, 'supabase', 'migrations');
const NAME = 'eos_srs_v2_upgrade';
const DAY = 86400000;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(MIG, f))).digest('hex');
const FX = (() => {
  const own = fs.readFileSync(path.join(ROOT, 'tests/fixtures/extension/srs-early-review-vectors.json'));
  const up = path.join(EXT, 'tests/fixtures/srs-early-review-vectors.json');
  if (fs.existsSync(up) && !own.equals(fs.readFileSync(up))) throw new Error('srs-early-review-vectors.json lệch với bản gốc trong lac-copilot');
  return JSON.parse(own.toString('utf8'));
})();
const PINNED = {
  '20261218000100_knowledge_bank_v2.sql': 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff',
  '20261219000100_wp1_2_stabilization.sql': '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f',
  '20261221000100_knowledge_sync_v2.sql': 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc',
};

let db, bk, c;
const uuidN = (n) => '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
function rev(id, kid, grade, at, seq, install, over = {}) {
  return { reviewId: id, knowledgeId: kid, kind: 'graded', grade, status: null, reviewedAt: at, installId: install, clientSeq: seq,
           effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...over };
}
function k13(id, title) {
  const T = Date.now() - 400 * DAY;
  return { knowledgeId: id, type: 'vocabulary', title, fields: { term: title, meaning: 'nghĩa tổng hợp' }, note: '', tags: [], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T, updatedAt: T, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed', learningStatus: 'new' };
}
const pushLog = (cc, uid, device, entries) =>
  L.asUser(cc, uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, L.uuid(), JSON.stringify(entries)])).rows[0].r);
const sqlReplay = async (cc, es) => (await cc.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
// Hình dạng so sánh chung (JS ReviewLog.replay và SQL eos.srs_replay trả cùng khoá).
const shape = (r) => ({ srs: r.srs && { dueAt: Number(r.srs.dueAt), intervalDays: r.srs.intervalDays, ease: r.srs.ease, lapses: r.srs.lapses,
  streak: r.srs.streak, reviewCount: r.srs.reviewCount, lastGrade: r.srs.lastGrade, lastReviewId: r.srs.lastReviewId,
  lastReviewedAt: Number(r.srs.lastReviewedAt) }, statusSet: r.statusSet, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel });
const rel = (r) => (r.srs
  ? { intervalDays: r.srs.intervalDays, ease: r.srs.ease, lapses: r.srs.lapses, streak: r.srs.streak, reviewCount: r.srs.reviewCount,
      dueAt: (Number(r.srs.dueAt) - FX.t0) / DAY, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel }
  : { intervalDays: 0, ease: 2.5, lapses: 0, streak: 0, reviewCount: 0, dueAt: null, learningStatus: r.learningStatus, masteryLevel: r.masteryLevel });
function vectorEntries(v, vi) { // = entriesOf của lac-copilot/tests/unit/wp6SrsEarlyVectors.test.js
  return v.steps.map((s, i) => {
    const at = FX.t0 + Math.round(s.day * DAY);
    return rev(uuidN(1000 + vi * 20 + i), FX.knowledgeId, s.grade, at, i + 1, FX.installId, { effectiveAt: at });
  });
}
function prng(seed) { // mulberry32 — xác định, không phụ thuộc Math.random
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  c = await L.connect();
});
test.after(async () => {
  await c.end();
  await bk.dropDisposable(NAME);
});

test('V1: 9 vector ADR-0007 — eos.srs_replay = cột v2 (= ReviewLog JS); db_meta srs_algorithm_version = JS = vector', async () => {
  assert.equal(FX.vectors.length, 9);
  assert.equal(FX.algorithmVersion, 2);
  assert.equal(RL.SRS_ALGORITHM_VERSION, 2);
  const meta = (await c.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0];
  assert.equal(meta && meta.value, String(RL.SRS_ALGORITHM_VERSION), 'db_meta = ReviewLog.SRS_ALGORITHM_VERSION');
  assert.equal((await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.4');
  let differ = 0;
  for (const [vi, v] of FX.vectors.entries()) {
    const es = vectorEntries(v, vi);
    const { early, ...want } = v.v2;
    const r = await sqlReplay(c, es);
    assert.deepEqual(rel(r), want, 'SQL = v2: ' + v.name);
    assert.deepEqual(shape(r), shape(RL.replay(es, FX.knowledgeId)), 'SQL = JS (mọi trường): ' + v.name);
    if (JSON.stringify(want) !== JSON.stringify(v.v1)) differ++;
  }
  assert.ok(differ >= 4, 'vector thật sự phân biệt v1/v2');
});

test('V2: parity ngẫu nhiên JS ↔ SQL — 400 nhật ký đa thiết bị, khoảng cách quanh ngưỡng 24 giờ, đảo thứ tự nhận → kết quả không đổi', async () => {
  const rnd = prng(20261221);
  const G = ['good', 'good', 'good', 'hard', 'again'];
  const GAPS = [0.2, 0.5, 0.99, 1, 1.01, 2, 3, 5, 8, 13, 30, 90]; // ngày, nhân thêm nhiễu ± vài phút quanh ngưỡng
  const T0 = 1799024400000;
  let early = 0, total = 0, boundary = 0;
  for (let k = 0; k < 400; k++) {
    const kid = uuidN(0x10000 + k);
    const installs = [uuidN(0x20001), uuidN(0x20002), uuidN(0x20003)];
    const seq = [0, 0, 0];
    const n = 1 + Math.floor(rnd() * 25);
    const es = [];
    let at = T0 + Math.floor(rnd() * 1000) * 60000;
    let js = { srs: null };
    for (let i = 0; i < n; i++) {
      const dev = Math.floor(rnd() * 3);
      seq[dev]++;
      const roll = rnd();
      if (roll < 0.04) {
        es.push({ ...rev(uuidN(0x30000 + k * 64 + i), kid, null, at, seq[dev], installs[dev]), kind: 'status_set', status: ['archived', 'mastered', null][Math.floor(rnd() * 3)] });
      } else {
        // 1/3 lượt nhắm đúng mép ngưỡng: dueAt − 24 giờ ± 0..2 phút (kiểm so sánh "<" nghiêm ngặt ở cả hai phía).
        if (roll < 0.33 && js.srs && js.srs.dueAt) { at = js.srs.dueAt - DAY + (Math.floor(rnd() * 5) - 2) * 60000; boundary++; }
        es.push(rev(uuidN(0x30000 + k * 64 + i), kid, G[Math.floor(rnd() * G.length)], at, seq[dev], installs[dev]));
      }
      js = RL.replay(es, kid);
      at += Math.round(GAPS[Math.floor(rnd() * GAPS.length)] * DAY) + (Math.floor(rnd() * 7) - 3) * 60000;
    }
    const want = shape(RL.replay(es, kid));
    const shuffled = es.map((e) => [rnd(), e]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    assert.deepEqual(shape(await sqlReplay(c, es)), want, `nhật ký ${k}`);
    assert.deepEqual(shape(await sqlReplay(c, shuffled)), want, `nhật ký ${k} (đảo thứ tự nhận)`);
    assert.deepEqual(shape(RL.replay(shuffled, kid)), want, `JS ${k} (đảo thứ tự nhận)`);
    // Đếm lượt sớm theo định nghĩa ADR (phát lại từng bước bằng JS) để chứng minh độ phủ.
    const { entries: ordered } = RL.merge(es.filter((e) => e.kind === 'graded'));
    for (let i = 1; i < ordered.length; i++) {
      const prev = RL.replay(ordered.slice(0, i), kid).srs;
      total++;
      if (RL.isEarly({ reviewCount: prev.reviewCount, dueAt: prev.dueAt }, ordered[i])) early++;
    }
  }
  assert.ok(early > 200 && total - early > 200, `độ phủ: ${early} lượt sớm / ${total - early} lượt không sớm`);
  assert.ok(boundary > 300, `độ phủ mép ngưỡng: ${boundary} lượt`);
});

test('V3/V5: nâng cấp CÓ DỮ LIỆU 13 → 14 — nhật ký ôn giữ nguyên từng byte; SRS chuyển sang v2 = JS trên nhật ký đã lưu; quyền & checksum 0011–0013 không đổi; API backend 0.1/0.2 chạy', async () => {
  await db.resetDb(NAME, { migrateAll: false, ...quiet });
  assert.equal(await db.migrate(NAME, { to: '20261221000100', ...quiet }), 13, 'trạng thái G1 cũ: 13 migration');
  const u = await L.connect(urlFor(NAME));
  try {
    assert.equal((await u.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.2');
    assert.equal((await u.query(`select count(*)::int n from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0].n, 0, '13: chưa có metadata v2');
    // Hai người dùng, mỗi người 6 mục; nhật ký có lượt sớm, đúng hạn, again sớm, hard sớm, quá hạn, mép 24 giờ, hai thiết bị.
    const now = Date.now();
    const users = [];
    for (let k = 0; k < 2; k++) {
      const { uid, device } = await L.syncReadyUser(u);
      const kids = Array.from({ length: 6 }, () => F.uuid());
      assert.equal((await L.pushEntities(u, uid, device, 'knowledge', L.wrap(kids.map((id, i) => k13(id, `mục ${k}.${i}`))))).counts.rejected, 0);
      const instA = F.uuid(), instB = F.uuid();
      const plans = [
        [[-60, 'good'], [-59, 'good'], [-58.5, 'good'], [-58, 'good']],         // good sớm liên tiếp (hạn −56)
        [[-60, 'good'], [-59, 'good'], [-56, 'good'], [-48, 'good']],           // đúng hạn (v1 = v2)
        [[-60, 'good'], [-59, 'good'], [-56, 'good'], [-50, 'again']],          // again sớm (hạn −48) → như v1
        [[-60, 'good'], [-59, 'good'], [-56, 'good'], [-50, 'hard'], [-49.5, 'good']], // hard sớm rồi good sớm (hạn −48)
        [[-60, 'good'], [-58.5, 'good'], [-50, 'good'], [-20, 'good']],         // trễ hạn mỗi lượt (không phạt, như v1)
        [[-30, 'good'], [-29, 'good'], [-26.95, 'good']],                       // mép: hạn −26, lượt cuối sớm 0,95 ngày (< 24 giờ) → không sớm
      ];
      let seqA = 0, seqB = 0;
      for (const [i, plan] of plans.entries()) {
        const es = plan.map(([d, g], j) => {
          const onB = j % 2 === 1;
          return rev(F.uuid(), kids[i], g, now + Math.round(d * DAY), onB ? ++seqB : ++seqA, onB ? instB : instA);
        });
        const r = await pushLog(u, uid, device, es);
        assert.equal(r.counts.accepted, es.length, JSON.stringify(r.rejected));
      }
      users.push({ uid, device, kids });
    }
    const LOG_MD5 = `select count(*)::int n, md5(string_agg(row_to_json(r)::text, '|' order by r.user_id, r.review_id)) h from eos.knowledge_review_log r`;
    const KN_MD5 = `select count(*)::int n, md5(string_agg(row_to_json(k)::text, '|' order by k.user_id, k.knowledge_id)) h from eos.knowledge_entries k`;
    const ACL = `select p.oid::regprocedure::text f, coalesce(p.proacl::text, '') acl, p.prosecdef d, p.provolatile v, p.proconfig::text cfg
                 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'eos' order by 1`;
    const logBefore = (await u.query(LOG_MD5)).rows[0];
    const knBefore = (await u.query(KN_MD5)).rows[0];
    const aclBefore = (await u.query(ACL)).rows;
    assert.equal(logBefore.n, 2 * 24);
    const srsOf = async (x, kid) => L.asUser(u, x.uid, async (q) => (await q.query('select eos.knowledge_srs_replay($1) r', [kid])).rows[0].r, { commit: false });
    const stored = async (x, kid) => (await u.query(`select eos.to_client_review_entry(r) e from eos.knowledge_review_log r where r.user_id = $1 and r.knowledge_id = $2`, [x.uid, kid])).rows.map((r) => r.e);
    const v1 = [];
    for (const x of users) for (const kid of x.kids) v1.push(await srsOf(x, kid));

    assert.equal(await db.migrate(NAME, { to: '20261221000200', ...quiet }), 1, 'áp đúng 1 migration (0014)');
    assert.equal((await u.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.3');
    assert.equal((await u.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0].value, '2');
    assert.deepEqual((await u.query(LOG_MD5)).rows[0], logBefore, 'nhật ký ôn: cùng số dòng, cùng nội dung từng byte');
    assert.deepEqual((await u.query(KN_MD5)).rows[0], knBefore, 'kho kiến thức không đổi');
    assert.deepEqual((await u.query(ACL)).rows, aclBefore, 'quyền / SECURITY DEFINER / volatility / search_path của mọi hàm eos không đổi');
    const sums = (await u.query(`select version, sha256 from supabase_migrations.eos_migration_checksums where version > '20261217000100' order by version`)).rows;
    assert.deepEqual(sums.map((r) => r.sha256), [...Object.values(PINNED), sha('20261221000200_srs_v2_early_review.sql')]);
    for (const [f, h] of Object.entries(PINNED)) assert.equal(sha(f), h, `${f} không được sửa`);

    let changed = 0, idx = 0;
    for (const x of users) {
      for (const kid of x.kids) {
        const r = await srsOf(x, kid);
        const es = await stored(x, kid);
        assert.deepEqual(shape(r), shape(RL.replay(es, kid)), 'SQL v2 = JS v2 trên chính nhật ký đã lưu');
        if (JSON.stringify(shape(r)) !== JSON.stringify(shape(v1[idx]))) changed++;
        assert.equal(r.srs.reviewCount, v1[idx].srs.reviewCount, 'mọi lượt vẫn được đếm');
        idx++;
      }
    }
    // Mục 0 và 3 có lượt good/hard sớm (đổi); mục 2 chỉ có again sớm (như v1); mục 1, 4, 5 không có lượt sớm — × 2 người dùng.
    assert.equal(changed, 4, 'chỉ mục có lượt good/hard sớm thay đổi kết quả');
    const x = users[0];
    const s0 = await srsOf(x, x.kids[0]);
    assert.equal(s0.srs.intervalDays, 3, 'good sớm liên tiếp: v2 giữ khoảng 3 ngày');
    assert.equal(v1[0].srs.intervalDays, 20, 'v1 cũ đã giãn lên 20 sau hai lượt sớm');
    const s3 = await srsOf(x, x.kids[3]);
    assert.deepEqual([s3.srs.intervalDays, s3.srs.streak, v1[3].srs.intervalDays], [8, 0, 25], 'hard sớm: v2 giữ 8 ngày, streak 0; v1 cũ 10 → 25');
    const s5 = await srsOf(x, x.kids[5]);
    assert.equal(s5.srs.intervalDays, 8, 'mép 24 giờ: không sớm → giãn như v1');
    // API backend 0.1 (pull 3 tham số) và 0.2 (pull 4 tham số, pull_review_log, ingest nhật ký) trên DB 14.
    const p3 = await L.asUser(u, x.uid, async (q) => (await q.query(`select eos.pull_entities('knowledge', 0, 100) as r`)).rows[0].r);
    assert.equal(p3.items.length, 6);
    const p4 = await L.asUser(u, x.uid, async (q) => (await q.query(`select eos.pull_entities('knowledge', 0, 100, '1.3.0') as r`)).rows[0].r);
    assert.equal(p4.items.length, 6);
    const pl = await L.asUser(u, x.uid, async (q) => (await q.query(`select eos.pull_review_log(0, 500) as r`)).rows[0].r);
    assert.equal(pl.items.length, 24, 'pull_review_log: nhật ký đầy đủ (gồm mọi lượt sớm)');
    const add = await pushLog(u, x.uid, x.device, [rev(F.uuid(), x.kids[1], 'good', now, 99, F.uuid())]);
    assert.equal(add.counts.accepted, 1);
    assert.equal(await db.migrate(NAME, { to: '20261221000200', ...quiet }), 0, 'chạy lại tới 0014: 0 migration mới');
    // G1 Stabilization: 14 → 15 trên CÙNG dữ liệu — nhật ký/kho không đổi, SRS (đã khử trùng ở 0015) = trước, quyền hàm không đổi.
    const log14 = (await u.query(LOG_MD5)).rows[0];
    const kn14 = (await u.query(KN_MD5)).rows[0];
    const srs14 = [];
    for (const y of users) for (const kid of y.kids) srs14.push(await srsOf(y, kid));
    assert.equal(await db.migrate(NAME, quiet), 1, 'áp đúng 1 migration (0015)');
    assert.equal((await u.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.4');
    assert.equal((await u.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0].value, '2', '0015 giữ SRS v2');
    assert.deepEqual((await u.query(LOG_MD5)).rows[0], log14, '15: nhật ký ôn không đổi từng byte');
    assert.deepEqual((await u.query(KN_MD5)).rows[0], kn14, '15: kho kiến thức không đổi');
    assert.deepEqual((await u.query(ACL)).rows, aclBefore, '15: quyền / SECURITY DEFINER / volatility / search_path của mọi hàm eos không đổi');
    const srs15 = [];
    for (const y of users) for (const kid of y.kids) srs15.push(await srsOf(y, kid));
    assert.deepEqual(srs15, srs14, '15: SRS tính từ nhật ký đã lưu không đổi');
    assert.equal(await db.migrate(NAME, quiet), 0, 'chạy lại: 0 migration mới');
  } finally { await u.end(); }
});

test('V4: lệch đồng hồ — reviewedAt ở tương lai bị kẹp effectiveAt (clockSkew) → "sớm" xét theo effectiveAt, SQL = JS', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'lệch đồng hồ')]))).counts.rejected, 0);
  const inst = F.uuid();
  const now = Date.now();
  // −5, −4, −1 ngày → khoảng 8, hạn = +7 ngày. Lượt thứ tư: đồng hồ máy nhanh 30 ngày (reviewedAt = +30 ngày — nếu tin thì là
  // "quá hạn" và giãn lên 20). Máy chủ kẹp effectiveAt ≈ lúc nhận → sớm hơn hạn 7 ngày → v2 không giãn.
  const es = [rev(F.uuid(), kid, 'good', now - 5 * DAY, 1, inst), rev(F.uuid(), kid, 'good', now - 4 * DAY, 2, inst),
              rev(F.uuid(), kid, 'good', now - 1 * DAY, 3, inst), rev(F.uuid(), kid, 'good', now + 30 * DAY, 4, inst)];
  const r = await pushLog(c, uid, device, es);
  assert.equal(r.counts.accepted, 4, JSON.stringify(r.rejected));
  const rows = (await c.query(`select eos.to_client_review_entry(r) e from eos.knowledge_review_log r where user_id = $1 order by client_seq`, [uid])).rows.map((x) => x.e);
  assert.equal(rows[3].clockSkew, true, 'lượt tương lai bị gắn cờ lệch đồng hồ');
  assert.ok(rows[3].effectiveAt < now + 10 * 60000 && rows[3].effectiveAt >= now - 60000, 'effectiveAt bị kẹp về lúc nhận (+ ≤ 5 phút)');
  const srs = await L.asUser(c, uid, async (q) => (await q.query('select eos.knowledge_srs_replay($1) r', [kid])).rows[0].r, { commit: false });
  assert.equal(srs.srs.intervalDays, 8, 'lượt lệch đồng hồ là ôn SỚM theo effectiveAt → không giãn');
  assert.equal(srs.srs.reviewCount, 4);
  assert.equal(srs.srs.lastReviewedAt, rows[3].effectiveAt, 'lastReviewedAt = effectiveAt (không phải thời điểm tương lai)');
  assert.deepEqual(shape(srs), shape(RL.replay(rows, kid)), 'SQL = JS trên nhật ký có effectiveAt của máy chủ');
  // JS chưa đồng bộ (chưa có effectiveAt) thấy reviewedAt +30 ngày → không sớm; sau khi nhận effectiveAt từ máy chủ thì hội tụ.
  const local = RL.replay(es, kid);
  assert.equal(local.srs.intervalDays, 20, 'trước khi có effectiveAt của máy chủ: JS tin reviewedAt (giới hạn đã biết, như v1)');
  const merged = RL.merge([...es, ...rows]).entries;
  assert.deepEqual(shape(RL.replay(merged, kid)), shape(srs), 'sau khi gộp bản của máy chủ: hội tụ về kết quả SQL');
});
