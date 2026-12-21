'use strict';
/* Nhóm W — WP1.1: đồng thời và parity dài hạn (dữ liệu TỔNG HỢP, chỉ database cục bộ dùng-một-lần).
 *  W1 (F-06) nhiều giao dịch THẬT SỰ đồng thời (kết nối riêng, MỖI GIAO DỊCH MỘT THIẾT BỊ khác nhau của cùng người dùng) đẩy mục mới
 *     ở ngưỡng 20 000 → đúng 20 000, không vượt, không deadlock; sửa mục đã có trong cùng lô vẫn được nhận.
 *     Lưu ý: lô của CÙNG một thiết bị vốn đã tuần tự (begin_sync_batch cập nhật dòng devices) — lỗ hổng chỉ lộ ra với nhiều thiết bị.
 *  W2 (F-06) lô kiến thức và lô nhật ký ôn của cùng người dùng chạy xen kẽ đồng thời → không deadlock, kết quả nhất quán.
 *  W3 (F-06) khoá theo người dùng: hai người dùng khác nhau không chặn nhau (giao dịch A giữ khoá, B vẫn commit được).
 *  W4 (F-02) parity SQL ↔ JS cho mọi chuỗi srsLong (19, 20, 25, 100, 10 000 lượt; good/hard/again hỗn hợp) — kẹp 3650. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const VECTORS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/extension/knowledge-v13-vectors.json'), 'utf8'));
const DAY = 86400000;
const T0 = 1797386581000;
const CAP = 20000;
let c;

function k13(id, title, over = {}) {
  return {
    knowledgeId: id, type: 'tip', title, fields: { term: title }, note: '', tags: [], errorCategory: null, source: null,
    mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
const rev = (kid, at, seq, inst) => ({ reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null, reviewedAt: at,
  installId: inst, clientSeq: seq, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false });
/** Đăng ký thêm n thiết bị cho người dùng (mỗi giao dịch đồng thời dùng một thiết bị riêng). */
async function devices(uid, n) {
  return L.asUser(c, uid, async (q) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push((await q.query(`select eos.register_device($1, '0.4.0', '1.3.0') id`, ['Máy ' + i])).rows[0].id);
    return out;
  });
}
const count = async (uid) => (await c.query('select count(*)::int n from eos.knowledge_entries where user_id = $1', [uid])).rows[0].n;

test.before(async () => { c = await L.connect(); });
test.after(async () => { await c.end(); });

/** Người dùng ở sát ngưỡng: `fill` mục chèn trực tiếp (vai trò quản trị của test) + `own` mục đẩy qua đường thật (để sửa). */
async function nearCap(fill, own) {
  const { uid, device } = await L.syncReadyUser(c);
  const mine = Array.from({ length: own }, () => F.uuid());
  if (own > 0) {
    const r = await L.pushEntities(c, uid, device, 'knowledge', L.wrap(mine.map((id, i) => k13(id, 'mục sửa ' + i))));
    assert.equal(r.counts.accepted, own, JSON.stringify(r.rejected));
  }
  await c.query(`insert into eos.knowledge_entries (user_id, knowledge_id, type, title, mastery_level, client_created_at, client_updated_at)
                 select $1, gen_random_uuid(), 'tip', 'nền ' || g, 1, now(), now() from generate_series(1, $2::int) g`, [uid, fill]);
  assert.equal(await count(uid), fill + own);
  return { uid, device, mine };
}

test('W1 (F-06): 12 giao dịch đồng thời × (2 mục mới + 1 sửa) ở mốc 19 995 → đúng 20 000, không vượt, không deadlock', async () => {
  const N = 12;
  const { uid, device, mine } = await nearCap(CAP - 5 - N, N);   // 19 995 mục sau khi chuẩn bị
  assert.equal(await count(uid), CAP - 5);
  const devs = await devices(uid, N);
  const conns = await Promise.all(Array.from({ length: N }, () => L.connect()));
  try {
    const results = await Promise.allSettled(conns.map((cc, i) => L.pushEntities(cc, uid, devs[i], 'knowledge', L.wrap([
      k13(F.uuid(), `mới ${i}a`), k13(mine[i], 'mục sửa ' + i, { note: 'sửa đồng thời ' + i, updatedAt: T0 + 10 + i }), k13(F.uuid(), `mới ${i}b`),
    ]).map((x, j) => (j === 1 ? { ...x, baseRevision: 1 } : x)))));
    const errors = results.filter((r) => r.status === 'rejected').map((r) => `${r.reason.code} ${r.reason.message}`);
    assert.deepEqual(errors, [], 'không giao dịch nào lỗi (không deadlock 40P01, không lỗi tuần tự hoá)');
    const vals = results.map((r) => r.value);
    const reasons = vals.flatMap((v) => v.rejected.map((x) => x.reason));
    const newAccepted = vals.reduce((s, v) => s + v.counts.accepted, 0) - N;
    assert.equal(newAccepted, 5, 'đúng 5 mục mới được nhận (lấp đến 20 000)');
    assert.deepEqual([...new Set(reasons)], ['knowledge_limit_reached'], 'mục mới còn lại bị từ chối vì giới hạn');
    assert.equal(reasons.length, 2 * N - 5);
    assert.equal(await count(uid), CAP, 'tổng = 20 000, không vượt');
    const edited = (await c.query(`select count(*)::int n from eos.knowledge_entries where user_id = $1 and note like 'sửa đồng thời %'`, [uid])).rows[0].n;
    assert.equal(edited, N, 'mọi bản sửa mục đã có đều được nhận dù đã chạm giới hạn');
  } finally {
    await Promise.all(conns.map((cc) => cc.end()));
  }
});

test('W1b (F-06): 3 vòng lặp lại, mỗi vòng 8 giao dịch × 3 mục mới ở mốc 19 990 → không vòng nào vượt 20 000', async () => {
  for (let round = 0; round < 3; round++) {
    const { uid } = await nearCap(CAP - 10, 0);
    const devs = await devices(uid, 8);
    const conns = await Promise.all(Array.from({ length: 8 }, () => L.connect()));
    try {
      const res = await Promise.all(conns.map((cc, i) => L.pushEntities(cc, uid, devs[i], 'knowledge',
        L.wrap([0, 1, 2].map((j) => k13(F.uuid(), `v${round} ${i}.${j}`))))));
      assert.equal(res.reduce((s, v) => s + v.counts.accepted, 0), 10, `vòng ${round}: đúng 10 mục mới`);
      assert.equal(await count(uid), CAP, `vòng ${round}: tổng = 20 000`);
    } finally {
      await Promise.all(conns.map((cc) => cc.end()));
    }
  }
});

test('W2 (F-06): lô kiến thức + lô nhật ký ôn của cùng người dùng xen kẽ đồng thời → không deadlock, số liệu nhất quán', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kids = Array.from({ length: 6 }, () => F.uuid());
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap(kids.map((id, i) => k13(id, 'gốc ' + i))));
  const devs = await devices(uid, 12);
  const conns = await Promise.all(Array.from({ length: 12 }, () => L.connect()));
  const inst = F.uuid();
  try {
    const jobs = conns.map((cc, i) => (i % 2 === 0
      ? L.pushEntities(cc, uid, devs[i], 'knowledge', L.wrap([k13(F.uuid(), 'xen ' + i), k13(F.uuid(), 'xen2 ' + i)]))
      : L.asUser(cc, uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r',
        [devs[i], L.uuid(), JSON.stringify(kids.map((k, j) => rev(k, Date.now() - (i * 10 + j) * 1000, i * 10 + j + 1, inst)))])).rows[0].r)));
    const out = await Promise.allSettled(jobs);
    assert.deepEqual(out.filter((r) => r.status === 'rejected').map((r) => r.reason.code), [], 'không lỗi / deadlock');
    assert.equal(await count(uid), 6 + 12);
    assert.equal((await c.query('select count(*)::int n from eos.knowledge_review_log where user_id = $1', [uid])).rows[0].n, 6 * 6);
  } finally {
    await Promise.all(conns.map((cc) => cc.end()));
  }
});

test('W3 (F-06): khoá giới hạn là THEO NGƯỜI DÙNG — giao dịch của A đang giữ khoá không chặn B', async () => {
  const a = await L.syncReadyUser(c);
  const b = await L.syncReadyUser(c);
  const [a2] = await devices(a.uid, 1);
  const ca = await L.connect();
  const cb = await L.connect();
  try {
    await ca.query('begin');
    await ca.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('role', 'authenticated', true)`,
      [a.uid, JSON.stringify({ sub: a.uid, role: 'authenticated' })]);
    await ca.query('select eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb)', [a.device, L.uuid(), 'knowledge', JSON.stringify(L.wrap([k13(F.uuid(), 'A giữ')]))]);
    // A chưa commit → khoá tư vấn giới hạn (eos:knowledge_cap:<uid>) của A đang được giữ — kiểm đúng khoá trong pg_locks.
    const pid = (await ca.query('select pg_backend_pid() p')).rows[0].p;
    const held = (await c.query(`select exists (select 1 from pg_locks l, lateral (select hashtextextended('eos:knowledge_cap:' || $2, 0) k) h
      where l.locktype = 'advisory' and l.pid = $1 and l.granted and l.objsubid = 1
        and l.classid::bigint = (h.k >> 32) & 4294967295 and l.objid::bigint = h.k & 4294967295) x`, [pid, a.uid])).rows[0].x;
    assert.equal(held, true, 'giao dịch kiến thức giữ khoá tư vấn giới hạn theo người dùng');
    // B phải hoàn tất ngay (statement_timeout bảo vệ khỏi treo).
    await cb.query(`set statement_timeout = '5s'`);
    const rb = await L.pushEntities(cb, b.uid, b.device, 'knowledge', L.wrap([k13(F.uuid(), 'B không bị chặn')]));
    assert.equal(rb.counts.accepted, 1);
    // Lô thứ hai của CHÍNH A từ THIẾT BỊ KHÁC trên kết nối khác phải chờ (lock_timeout ngắn → 55P03): khoá theo người dùng có hiệu lực
    // (không phải khoá dòng devices — thiết bị khác nhau).
    await cb.query(`set lock_timeout = '300ms'`);
    await assert.rejects(L.pushEntities(cb, a.uid, a2, 'knowledge', L.wrap([k13(F.uuid(), 'A lô 2')])), (e) => e.code === '55P03');
    await ca.query('commit');
    await cb.query(`reset lock_timeout`);
    assert.equal((await L.pushEntities(cb, a.uid, a2, 'knowledge', L.wrap([k13(F.uuid(), 'A lô 2')]))).counts.accepted, 1, 'sau khi A commit, lô 2 chạy được');
  } finally {
    await ca.query('rollback').catch(() => {});
    await ca.end();
    await cb.end();
  }
});

test('W4 (F-02): parity SQL ↔ JS (srsLong: 19/20/25/100/10 000 lượt, good/hard/again hỗn hợp; srsOnTime đúng hạn) — kẹp 3650, không tràn số, SRS v2', async () => {
  const S = VECTORS.srsLong;
  assert.equal(S.maxIntervalDays, 3650);
  const G = { g: 'good', h: 'hard', a: 'again' };
  const meta = (await c.query(`select value from eos.db_meta where key = 'srs_max_interval_days'`)).rows[0].value;
  assert.equal(Number(meta), S.maxIntervalDays, 'db_meta = vector = JS');
  const seen = new Set();
  for (const [pattern, n, iv, ease, lapses, streak, status, level, dueAt] of S.cases) {
    const es = Array.from({ length: n }, (_, i) => ({ reviewId: '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0'), knowledgeId: S.knowledgeId,
      kind: 'graded', grade: G[pattern[i % pattern.length]], status: null, reviewedAt: S.t0 + i * DAY, installId: S.installId, clientSeq: i + 1 }));
    const r = (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt],
      [iv, ease, lapses, streak, status, level, dueAt], `${pattern} × ${n}`);
    assert.ok(r.srs.intervalDays >= 1 && r.srs.intervalDays <= 3650);
    seen.add(n);
  }
  for (const n of [19, 20, 25, 100, 10000]) assert.ok(seen.has(n), `có trường hợp ${n} lượt`);
  // SRS v2 (ADR-0007): chuỗi cách 1 ngày phần lớn là ôn sớm → phép tính kẹp 3650 được phủ bởi chuỗi ĐÚNG HẠN (srsOnTime):
  // lượt i ở dueAt sau lượt i−1, SQL tự tái tạo thời điểm bằng chính eos.srs_replay.
  const O = VECTORS.srsOnTime;
  assert.equal(O.algorithmVersion, 2);
  assert.equal((await c.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0].value, String(O.algorithmVersion), 'db_meta = vector = JS');
  let capped = 0;
  for (const [pattern, n, iv, ease, lapses, streak, status, level, dueAt] of O.cases) {
    const es = [];
    let at = O.t0, r = null;
    for (let i = 0; i < n; i++) {
      es.push({ reviewId: '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0'), knowledgeId: O.knowledgeId, kind: 'graded',
        grade: G[pattern[i % pattern.length]], status: null, reviewedAt: at, installId: O.installId, clientSeq: i + 1 });
      r = (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
      at = r.srs.dueAt;
    }
    assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt],
      [iv, ease, lapses, streak, status, level, dueAt], `đúng hạn ${pattern} × ${n}`);
    if (iv === 3650) capped++;
  }
  assert.ok(capped >= 3, 'chuỗi đúng hạn chạm kẹp 3650');
});
