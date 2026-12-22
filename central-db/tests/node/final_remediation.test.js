'use strict';
/* Nhóm FR — Phase 6C Final Remediation, migration 0017 (DB 0.3.6): thứ tự lấy khoá của ba đường nạp (G1-FINAL-F01).
 * Chỉ database CỤC BỘ dùng-một-lần, dữ liệu TỔNG HỢP, giao dịch THẬT trên nhiều kết nối riêng.
 * FR-1, FR-3, FR-4: ba chu trình deadlock 30/30 vòng trên 0016 (docs/phase6/fr-evidence/before-0017-lock-cycles.txt). FR-2 vốn đã đạt trên
 * 0016 (trigger change_counters lấy khoá trước unique) — giữ làm hồi quy.
 *   FR-1 nhật ký ↔ nhật ký, knowledgeId ngược thứ tự (probe DEEP-04 của Antigravity);
 *   FR-2 nhật ký ↔ nhật ký, cùng reviewId gắn mục khác nhau, ngược thứ tự;
 *   FR-3 nhật ký ↔ bản chụp kiến thức: FOR UPDATE dòng mục + change_counters ↔ change_counters + FOR KEY SHARE (khoá ngoại);
 *   FR-4 event ↔ event, cùng eventId ngược thứ tự (chờ nhau ở unique (user_id, event_id)). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const DAY = 86400000;
const T0 = Date.now() - 30 * DAY;
const N = 20;
const ROUNDS = 30;
let c, c1, c2;

const k13 = (id, title, over = {}) => ({
  knowledgeId: id, type: 'tip', title, fields: { term: title }, note: '', tags: [], errorCategory: null, source: null,
  mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
  createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
  learningStatus: 'new', ...over,
});
let seq = 0;
const rev = (kid, over = {}) => ({ reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
  reviewedAt: T0 + ++seq * 1000, installId: '00000000-0000-4000-8000-000000000011', clientSeq: seq, effectiveAt: null, clockSkew: false,
  schemaVersion: '1.3.0', createdAt: T0 + seq * 1000, testData: false, ...over });
const pushReviews = (cl, uid, dev, entries, batch = L.uuid()) =>
  L.asUser(cl, uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [dev, batch, JSON.stringify(entries)])).rows[0].r);
const reasons = (r) => (r.rejected || []).map((x) => x.reason);
const rows = async (uid) => (await c.query('select review_id, knowledge_id, content_hash, change_seq from eos.knowledge_review_log where user_id = $1 order by review_id', [uid])).rows;

async function setup(n = N) {
  const { uid, device } = await L.syncReadyUser(c);
  const dev2 = await L.asUser(c, uid, async (q) => (await q.query(`select eos.register_device('Máy 2', '0.4.0', '1.3.0') id`)).rows[0].id);
  const kids = Array.from({ length: n }, () => F.uuid());
  if (n) assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap(kids.map((id, i) => k13(id, 'mục ' + i))))).counts.accepted, n);
  return { uid, device, dev2, kids };
}
/** Chạy hai lô song song nhiều vòng; đếm deadlock; lỗi khác → ném. */
async function race(rounds, a, b) {
  let deadlocks = 0; const ok = [];
  for (let r = 0; r < rounds; r++) {
    for (const x of await Promise.allSettled([a(r), b(r)])) {
      if (x.status === 'fulfilled') ok.push(x.value);
      else if (x.reason && x.reason.code === '40P01') deadlocks++;
      else throw x.reason;
    }
  }
  return { deadlocks, ok };
}

test.before(async () => { c = await L.connect(); c1 = await L.connect(); c2 = await L.connect(); });
test.after(async () => { for (const x of [c, c1, c2]) await x.end(); });

test(`FR-1 (G1-FINAL-F01 / DEEP-04): hai thiết bị đẩy nhật ký ôn [K1..K${N}] ↔ [K${N}..K1] × ${ROUNDS} vòng → 0 deadlock, đủ mọi lượt`, async () => {
  const { uid, device, dev2, kids } = await setup();
  const { deadlocks, ok } = await race(ROUNDS, () => pushReviews(c1, uid, device, kids.map((k) => rev(k))), () => pushReviews(c2, uid, dev2, [...kids].reverse().map((k) => rev(k))));
  assert.equal(deadlocks, 0);
  assert.equal(ok.length, ROUNDS * 2);
  assert.ok(ok.every((r) => r.counts.accepted === N));
  assert.equal((await rows(uid)).length, ROUNDS * 2 * N, 'không mất lượt ôn nào');
});

test(`FR-2: cùng reviewId gắn mục khác nhau, ngược thứ tự × ${ROUNDS} vòng → 0 deadlock; một bản thắng, bản kia review_conflict, không ghi đè`, async () => {
  const { uid, device, dev2, kids } = await setup();
  const half = N / 2;
  const mk = () => { const ids = Array.from({ length: half }, () => F.uuid()); return { a: ids.map((id, i) => rev(kids[i], { reviewId: id })), b: ids.map((id, i) => rev(kids[half + i], { reviewId: id })).reverse() }; };
  const sets = Array.from({ length: ROUNDS }, mk);
  const { deadlocks, ok } = await race(ROUNDS, (r) => pushReviews(c1, uid, device, sets[r].a), (r) => pushReviews(c2, uid, dev2, sets[r].b));
  assert.equal(deadlocks, 0);
  for (let r = 0; r < ROUNDS; r++) {
    const [x, y] = [ok[2 * r], ok[2 * r + 1]];
    assert.equal(x.counts.accepted + y.counts.accepted, half);
    assert.deepEqual([...reasons(x), ...reasons(y)], Array(half).fill('review_conflict'));
  }
  assert.equal((await rows(uid)).length, ROUNDS * half);
});

test(`FR-3: nhật ký ôn ↔ bản chụp kiến thức cùng các mục, ngược thứ tự × ${ROUNDS} vòng → 0 deadlock`, async () => {
  const { uid, device, dev2, kids } = await setup();
  const { deadlocks, ok } = await race(ROUNDS, () => pushReviews(c1, uid, dev2, kids.map((k) => rev(k))),
    (r) => L.pushEntities(c2, uid, device, 'knowledge', L.wrap([...kids].reverse().map((id, i) => k13(id, `mục ${N - 1 - i}`, { note: 'sửa ' + r, updatedAt: T0 + (r + 1) * 1000 })))));
  assert.equal(deadlocks, 0);
  assert.ok(ok.every((r) => r.counts.accepted === N), JSON.stringify(ok.find((r) => r.counts.accepted !== N)));
  assert.equal((await rows(uid)).length, ROUNDS * N);
});

test(`FR-4: hai thiết bị gửi CÙNG các event theo thứ tự ngược × ${ROUNDS} vòng → 0 deadlock; mỗi event đúng một dòng`, async () => {
  const { uid, device, dev2 } = await setup(0);
  const sets = Array.from({ length: ROUNDS }, () => { const sid = F.uuid(); return Array.from({ length: N }, (_, i) => F.event(sid, i + 1)); });
  const { deadlocks, ok } = await race(ROUNDS, (r) => L.pushEvents(c1, uid, device, sets[r]), (r) => L.pushEvents(c2, uid, dev2, [...sets[r]].reverse()));
  assert.equal(deadlocks, 0);
  assert.equal(ok.length, ROUNDS * 2);
  assert.equal((await c.query('select count(*)::int n from eos.learning_events where user_id = $1', [uid])).rows[0].n, ROUNDS * N);
});

test('FR-5: gửi lại cùng lô song song (retry), nội dung trùng ở lô khác, xung đột → một bản ghi; biên nhận đúng; nhật ký chỉ-thêm', async () => {
  const { uid, device, dev2, kids } = await setup(5);
  const entries = kids.map((k) => rev(k));
  const batch = L.uuid();
  const [a, b] = await Promise.all([pushReviews(c1, uid, device, entries, batch), pushReviews(c2, uid, device, entries, batch)]);
  assert.equal(a.counts.accepted, 5); assert.equal(b.counts.accepted, 5, 'phát lại biên nhận của cùng lô');
  const before = await rows(uid);
  assert.equal(before.length, 5);
  assert.equal((await pushReviews(c2, uid, dev2, [...entries].reverse())).counts.duplicate, 5);
  const bad = await pushReviews(c2, uid, dev2, [{ ...entries[0], grade: 'again' }]);
  assert.deepEqual(reasons(bad), ['review_conflict']);
  assert.deepEqual(await rows(uid), before, 'nhật ký ôn không đổi một byte');
});

test('FR-6: không có đồng ý kiến thức / hoạt động → eos:consent_required, không ghi gì; thu hồi giữa chừng có hiệu lực ngay', async () => {
  const { uid, device, kids } = await setup(2);
  await L.asUser(c, uid, (q) => q.query(`select eos.record_consent('remote_sync_knowledge', false, 'draft-0.1')`));
  await L.asUser(c, uid, (q) => q.query(`select eos.record_consent('remote_sync_activity', false, 'draft-0.1')`));
  await assert.rejects(pushReviews(c1, uid, device, [rev(kids[0])]), /eos:consent_required/);
  await assert.rejects(L.pushEvents(c1, uid, device, [F.event(F.uuid(), 1)]), /eos:consent_required/);
  assert.equal((await rows(uid)).length, 0);
});

test('FR-7: cô lập người dùng — khoá nạp của A không chặn B; B không ghi được vào mục/thiết bị của A', async () => {
  const A = await setup(1); const B = await setup(1);
  await c1.query('begin');
  try {
    for (const t of ['eos:knowledge_cap:', 'eos:snapshot:event:']) await c1.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [t + A.uid]);
    await c2.query(`set lock_timeout = '700ms'`);
    assert.equal((await pushReviews(c2, B.uid, B.device, [rev(B.kids[0])])).counts.accepted, 1);
    assert.equal((await L.pushEvents(c2, B.uid, B.device, [F.event(F.uuid(), 1)])).acked.length, 1);
    // Chính A thì phải chờ → 55P03, không ghi dở; nhả khoá rồi thử lại thành công.
    const entry = rev(A.kids[0]);
    await assert.rejects(pushReviews(c2, A.uid, A.device, [entry]), (e) => e.code === '55P03');
    assert.equal((await rows(A.uid)).length, 0);
    await c1.query('rollback');
    assert.equal((await pushReviews(c2, A.uid, A.device, [entry])).counts.accepted, 1);
  } finally { await c1.query('rollback').catch(() => {}); await c2.query('reset lock_timeout'); }
  assert.deepEqual(reasons(await pushReviews(c2, B.uid, B.device, [rev(A.kids[0])])), ['knowledge_not_found']);
  await assert.rejects(pushReviews(c2, B.uid, A.device, [rev(B.kids[0])]), /eos:device/);
});

test('FR-8: bia mộ thắng (Q1) khi xoá mục đua với hai thiết bị đẩy nhật ký + bản chụp + event × 15 vòng: 0 deadlock, 0 split-brain, 0 mồ côi', async () => {
  const { uid, device, dev2 } = await setup(0);
  const c3 = await L.connect();
  try {
    for (let r = 0; r < 15; r++) {
      const kids = Array.from({ length: 6 }, () => F.uuid()); const sid = F.uuid();
      await L.pushEntities(c, uid, device, 'knowledge', L.wrap(kids.map((id, i) => k13(id, `v${r} m${i}`))));
      const evs = Array.from({ length: 6 }, (_, i) => F.event(sid, i + 1));
      const res = await Promise.allSettled([
        pushReviews(c1, uid, device, kids.map((k) => rev(k))).then(() => L.pushEvents(c1, uid, device, evs)),
        pushReviews(c2, uid, dev2, [...kids].reverse().map((k) => rev(k))).then(() => L.pushEvents(c2, uid, dev2, [...evs].reverse())),
        L.asUser(c3, uid, (q) => q.query(`select eos.delete_my_records('knowledge', $1::text[])`, [kids.slice(0, 3)])).then(() => L.asUser(c3, uid, (q) => q.query(`select eos.delete_my_records('session', $1::text[])`, [[sid]]))),
      ]);
      for (const x of res) if (x.status === 'rejected') throw x.reason;
    }
    const n = (await c.query(`select
      (select count(*) from eos.data_tombstones t join eos.knowledge_entries k on k.user_id = t.user_id and k.knowledge_id::text = t.entity_key where t.user_id = $1)::int split,
      (select count(*) from eos.data_tombstones t join eos.knowledge_review_log l on l.user_id = t.user_id and l.knowledge_id::text = t.entity_key where t.user_id = $1)::int orphan_rev,
      (select count(*) from eos.data_tombstones t join eos.learning_events e on e.user_id = t.user_id and e.session_id::text = t.entity_key where t.user_id = $1 and t.entity_type = 'session')::int orphan_ev,
      (select count(*) from eos.knowledge_review_log where user_id = $1)::int kept`, [uid])).rows[0];
    assert.deepEqual(n, { split: 0, orphan_rev: 0, orphan_ev: 0, kept: 15 * 3 * 2 }, 'mục không bị xoá giữ đủ lượt ôn của cả hai thiết bị');
  } finally { await c3.end(); }
});

test('FR-9: 0017 giữ chữ ký, chủ sở hữu, SECURITY DEFINER, search_path rỗng, quyền; SRS v2 không đổi; db 0.3.6', async () => {
  for (const fn of ['ingest_review_log(uuid,uuid,jsonb)', 'ingest_event_batch(uuid,uuid,jsonb)']) {
    const r = (await c.query(`select p.prosecdef d, p.proconfig cfg, p.proowner = (select proowner from pg_proc where oid = to_regprocedure('eos.ingest_entity_snapshots(uuid,uuid,text,jsonb)')) own,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') a, has_function_privilege('anon', p.oid, 'EXECUTE') an, has_function_privilege('public', p.oid, 'EXECUTE') pub
      from pg_proc p where p.oid = to_regprocedure($1)`, ['eos.' + fn])).rows[0];
    assert.deepEqual(r, { d: true, cfg: ['search_path=""'], own: true, a: true, an: false, pub: false }, fn);
  }
  const m = Object.fromEntries((await c.query(`select key, value from eos.db_meta where key in ('db_version', 'srs_algorithm_version')`)).rows.map((r) => [r.key, r.value]));
  assert.deepEqual(m, { db_version: '0.3.6', srs_algorithm_version: '2' });
});

test('FR-10 (G1-FINAL-F03): runbook G1 khớp repo — số migration, DB cuối, từng version và SHA; không còn chỉ dẫn của gói cũ', async () => {
  const root = path.resolve(__dirname, '../..');
  const plan = fs.readFileSync(path.join(root, '../docs/phase6/WP1_G1_MIGRATION_PLAN.md'), 'utf8');
  const R = await import(path.join(root, 'scripts', 'remote.mjs'));
  const all = R.listMigrations();
  const pack = all.slice(10);
  const db = R.EXPECTED_BY_MIGRATIONS[all.length].dbVersion;
  for (const m of pack) assert.ok(plan.includes(m.sha) && plan.includes(m.file) && plan.includes(`'${m.version}'`), m.file);
  const steps = plan.slice(plan.indexOf('## 2. Các bước'), plan.indexOf('## 3. '));
  assert.ok(steps.includes(`đúng **${pack.length}** migration chờ áp`) && steps.includes(`${all.length}/${all.length}; ${db}`) && steps.includes(`${all.length}/${db}`));
  assert.deepEqual([...new Set(steps.match(/\b0\.3\.\d\b/g))].filter((v) => v !== db), [], 'các bước chỉ nhắc DB cuối của gói hiện hành');
  assert.ok(plan.includes(`Migration sửa tiếp theo có số **${String(all.length + 1).padStart(4, '0')}**`));
});
