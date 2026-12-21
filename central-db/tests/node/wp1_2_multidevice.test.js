'use strict';
/* Nhóm MD — WP1.2 (migration 0012): đồng bộ nhiều thiết bị. Dữ liệu 100% TỔNG HỢP, DB cục bộ dùng-một-lần.
 *  MD1 (IDA-04-001) hai thiết bị đồng thời gửi CÙNG bản ghi mới (phiên, kết quả, ghi chú, kiến thức) — nhiều vòng → không có
 *      constraint:*_pkey / retryable=false; đúng 1 dòng; thiết bị còn lại nhận unchanged hoặc revision_required (thử lại được).
 *  MD2 hai thiết bị đồng thời sửa cùng mục kiến thức với baseRevision → đúng 1 bên thắng, bên kia revision_conflict (thử lại được);
 *      thử lại với revision mới → được nhận; không mất thẻ.
 *  MD3 mất phản hồi sau khi máy chủ đã commit: gửi lại cùng batchId → phát lại biên nhận; gửi lại nội dung với batchId mới 5 lần →
 *      unchanged; không bản ghi/event trùng.
 *  MD4 (IDA-04-002) chỉ đổi thẻ / chỉ đổi khoảng thời gian (cùng thiết bị, cùng updatedAt) → được nhận và lưu; ảnh chụp cũ hơn có
 *      dữ liệu con khác → stale_snapshot (không ghi đè); gửi lại y hệt → unchanged.
 *  MD5 không mất dữ liệu con: sửa cột vô hướng giữ nguyên thẻ / instance; client cũ không gửi khoá con thì không bị coi là đổi.
 *  MD6 client cũ (1.2) và client mới (1.3) cùng sửa một mục → cột 1.3 không bị client cũ xoá.
 *  MD7 cách ly người dùng: cùng khoá bản ghi ở hai người dùng → hai dòng riêng; RLS không cho đọc chéo.
 *  MD8 (IDA-04-003) 19 thiết bị + 8 lần đăng ký đồng thời → tối đa 20 thiết bị hoạt động.
 *  MD9 hai thiết bị đồng thời gửi cùng event (cùng eventId) → 1 accepted + 1 duplicate, không bị từ chối. */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const T0 = 1797386581000;
let c;
test.before(async () => { c = await L.connect(); });
test.after(async () => { await c.end(); });

async function extraDevice(uid, label = 'Máy 2') {
  return L.asUser(c, uid, async (q) => (await q.query(`select eos.register_device($1, '0.4.0', '1.3.0') id`, [label])).rows[0].id);
}
const k13 = (id, title, over = {}) => ({
  knowledgeId: id, type: 'tip', title, fields: { term: title }, note: '', tags: [], errorCategory: null, source: null,
  mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
  createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
  learningStatus: 'new', ...over,
});
const examSession = () => F.clone(F.v12().data.sessions.find((s) => s.kind === 'EXAM' && s.status === 'COMPLETED'));
const tagsOf = async (uid, kid) => (await c.query(`select t.label_key from eos.knowledge_entry_tags et join eos.knowledge_tags t
  on t.user_id = et.user_id and t.tag_id = et.tag_id where et.user_id = $1 and et.knowledge_id = $2 order by et.position`, [uid, kid])).rows.map((r) => r.label_key);

test('MD1 (IDA-04-001): 2 thiết bị × 8 vòng đồng thời gửi cùng bản ghi MỚI → không constraint/pkey, 1 dòng, không mục nào bị khoá vĩnh viễn', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const d2 = await extraDevice(uid);
  const c2 = await L.connect();
  try {
    for (let round = 0; round < 8; round++) {
      const s = examSession();
      s.sessionId = F.uuid();
      s.resultId = String(42000000 + round); // mỗi phiên COMPLETED một kết quả riêng (ràng buộc one_completed_exam_per_result)
      const k = k13(F.uuid(), 'mục đồng thời ' + round);
      const res = F.clone(F.v12().data.results[0]);
      res.resultId = String(41000000 + round);
      res.reviewSessionIds = [];
      const [a, b] = await Promise.all([
        L.pushEntities(c, uid, device, 'session', L.wrap([s])),
        L.pushEntities(c2, uid, d2, 'session', L.wrap([s])),
      ]);
      const [ka, kb] = await Promise.all([
        L.pushEntities(c, uid, device, 'knowledge', L.wrap([k])),
        L.pushEntities(c2, uid, d2, 'knowledge', L.wrap([k])),
      ]);
      const [ra, rb] = await Promise.all([
        L.pushEntities(c, uid, device, 'result', L.wrap([res])),
        L.pushEntities(c2, uid, d2, 'result', L.wrap([res])),
      ]);
      for (const r of [a, b, ka, kb, ra, rb]) {
        for (const x of r.rejected) {
          assert.ok(!/^constraint:/.test(x.reason), `vòng ${round}: ${x.reason}`);
          assert.equal(x.retryable, true, `vòng ${round}: lý do ${x.reason} phải thử lại được`);
        }
      }
      assert.equal(a.counts.accepted + b.counts.accepted, 1, 'đúng 1 bên chèn phiên');
      assert.equal(ka.counts.accepted + kb.counts.accepted, 1, 'đúng 1 bên chèn kiến thức');
      assert.equal(ra.counts.accepted + rb.counts.accepted, 1, 'đúng 1 bên chèn kết quả');
      assert.equal((await c.query('select count(*)::int n from eos.learning_sessions where user_id = $1 and session_id = $2', [uid, s.sessionId])).rows[0].n, 1);
      assert.equal((await c.query(`select count(*)::int n from eos.exam_results where user_id = $1 and external_result_id = $2`, [uid, res.resultId])).rows[0].n, 1);
    }
  } finally {
    await c2.end();
  }
});

test('MD2: 2 thiết bị đồng thời sửa cùng mục (baseRevision 1) → 1 thắng, 1 revision_conflict (retryable); thử lại với revision mới được nhận; thẻ không mất', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const d2 = await extraDevice(uid);
  const kid = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'gốc', { tags: ['TOEIC'] })]))).counts.accepted, 1);
  const c2 = await L.connect();
  try {
    const [a, b] = await Promise.all([
      L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'gốc', { note: 'máy 1', tags: ['TOEIC'], updatedAt: T0 + 10 })], 1)),
      L.pushEntities(c2, uid, d2, 'knowledge', L.wrap([k13(kid, 'gốc', { note: 'máy 2', tags: ['TOEIC', 'Part5'], updatedAt: T0 + 20 })], 1)),
    ]);
    const all = [a, b];
    assert.equal(all.reduce((s, r) => s + r.counts.accepted, 0), 1, 'đúng một bên thắng');
    const loser = all.find((r) => r.counts.rejected === 1);
    assert.equal(loser.rejected[0].reason, 'revision_conflict');
    assert.equal(loser.rejected[0].retryable, true);
    const loserDev = loser === a ? device : d2;
    const cur = (await c.query('select revision, note from eos.knowledge_entries where user_id = $1 and knowledge_id = $2', [uid, kid])).rows[0];
    assert.equal(cur.revision, 2);
    // Bên thua tải bản hiện tại, gộp (giữ thẻ của cả hai), gửi lại với baseRevision = 2.
    const merged = k13(kid, 'gốc', { note: cur.note + ' + gộp', tags: ['TOEIC', 'Part5'], updatedAt: T0 + 30 });
    const retry = await L.pushEntities(loser === a ? c : c2, uid, loserDev, 'knowledge', L.wrap([merged], 2));
    assert.equal(retry.counts.accepted, 1, JSON.stringify(retry.rejected));
    assert.deepEqual(await tagsOf(uid, kid), ['toeic', 'part5']);
    assert.equal((await c.query('select revision from eos.knowledge_entries where user_id = $1 and knowledge_id = $2', [uid, kid])).rows[0].revision, 3);
  } finally {
    await c2.end();
  }
});

test('MD3: mất phản hồi sau commit — gửi lại cùng batchId phát lại biên nhận; gửi lại 5 lần với batchId mới → unchanged; không trùng', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = examSession();
  s.sessionId = F.uuid();
  const batchId = F.uuid();
  const first = await L.pushEntities(c, uid, device, 'session', L.wrap([s]), batchId);
  assert.equal(first.counts.accepted, 1);
  const replay = await L.pushEntities(c, uid, device, 'session', L.wrap([s]), batchId);
  assert.deepEqual(replay.counts, first.counts, 'phát lại đúng biên nhận đã lưu');
  for (let i = 0; i < 5; i++) {
    const r = await L.pushEntities(c, uid, device, 'session', L.wrap([s]));
    assert.equal(r.counts.duplicate, 1, JSON.stringify(r));
  }
  const ev = F.event(s.sessionId, 1);
  const e1 = await L.pushEvents(c, uid, device, [ev]);
  for (let i = 0; i < 5; i++) {
    const r = await L.pushEvents(c, uid, device, [ev]);
    assert.equal(r.counts.duplicate, 1, JSON.stringify(r));
  }
  assert.equal(e1.counts.accepted, 1);
  assert.equal((await c.query('select count(*)::int n from eos.learning_sessions where user_id = $1 and session_id = $2', [uid, s.sessionId])).rows[0].n, 1);
  assert.equal((await c.query('select revision from eos.learning_sessions where user_id = $1 and session_id = $2', [uid, s.sessionId])).rows[0].revision, 1, 'không tăng revision khi gửi lại y hệt');
  assert.equal((await c.query('select count(*)::int n from eos.learning_events where user_id = $1 and event_id = $2', [uid, ev.eventId])).rows[0].n, 1);
});

test('MD4 (IDA-04-002): chỉ đổi thẻ / chỉ đổi khoảng thời gian → được nhận và lưu; ảnh chụp cũ hơn → stale_snapshot; gửi lại → unchanged', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'thẻ', { tags: ['old-tag'] })]));
  const tagsOnly = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'thẻ', { tags: ['new-tag-a', 'new-tag-b'] })]));
  assert.equal(tagsOnly.counts.accepted, 1, 'chỉ đổi thẻ (cùng updatedAt) → accepted, không phải unchanged');
  assert.deepEqual(await tagsOf(uid, kid), ['new-tag-a', 'new-tag-b']);
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'thẻ', { tags: ['new-tag-a', 'new-tag-b'] })]))).counts.duplicate, 1);
  // thứ tự thẻ là dữ liệu
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'thẻ', { tags: ['new-tag-b', 'new-tag-a'] })]))).counts.accepted, 1);
  assert.deepEqual(await tagsOf(uid, kid), ['new-tag-b', 'new-tag-a']);
  // ảnh chụp cũ hơn (updatedAt nhỏ hơn) mang thẻ khác → không ghi đè
  const stale = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'thẻ', { tags: ['ancient'], updatedAt: T0 - 1000 })]));
  assert.equal(stale.rejected[0].reason, 'stale_snapshot');
  assert.deepEqual(await tagsOf(uid, kid), ['new-tag-b', 'new-tag-a']);

  const s = examSession();
  s.sessionId = F.uuid();
  await L.pushEntities(c, uid, device, 'session', L.wrap([s]));
  const inst = Object.values(s.instances)[0];
  const [a, b] = inst.time.focusIntervals[0];
  inst.time.focusIntervals = [[a, b - 60000], [b + 30000, b + 90000]];
  const ivOnly = await L.pushEntities(c, uid, device, 'session', L.wrap([s]));
  assert.equal(ivOnly.counts.accepted, 1, 'chỉ đổi khoảng thời gian → accepted');
  const n = (await c.query(`select count(*)::int n from eos.learning_time_intervals where user_id = $1 and session_id = $2 and interval_kind = 'focus'`, [uid, s.sessionId])).rows[0].n;
  assert.equal(n, 2, 'khoảng mới được lưu');
  assert.equal((await L.pushEntities(c, uid, device, 'session', L.wrap([s]))).counts.duplicate, 1, 'gửi lại y hệt → unchanged');
});

test('MD5: sửa cột vô hướng giữ nguyên thẻ và instance; bản ghi không có khoá con (client cũ) không bị coi là đổi', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'giữ thẻ', { tags: ['A', 'B'] })]));
  const r = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'giữ thẻ', { tags: ['A', 'B'], note: 'đổi ghi chú', updatedAt: T0 + 5 })]));
  assert.equal(r.counts.accepted, 1);
  assert.deepEqual(await tagsOf(uid, kid), ['a', 'b']);
  const s = examSession();
  s.sessionId = F.uuid();
  await L.pushEntities(c, uid, device, 'session', L.wrap([s]));
  s.updatedAt += 1000;
  s.testTitle = 'Tiêu đề mới';
  assert.equal((await L.pushEntities(c, uid, device, 'session', L.wrap([s]))).counts.accepted, 1);
  const inst = (await c.query('select count(*)::int n from eos.learning_session_instances where user_id = $1 and session_id = $2', [uid, s.sessionId])).rows[0].n;
  assert.equal(inst, Object.keys(s.instances).length, 'instance không mất');
  // Kiểm trực tiếp apply_snapshot: hàng không có _tags → so dữ liệu con bị bỏ qua (hành vi cũ), nên vẫn unchanged.
  // (vai trò quản trị của test gọi trực tiếp hàm nội bộ — authenticated không có quyền với các hàm này)
  const row = (await c.query(`select eos.map_knowledge($1::jsonb) r`, [JSON.stringify(k13(kid, 'giữ thẻ', { tags: ['A', 'B'], note: 'đổi ghi chú', updatedAt: T0 + 5 }))])).rows[0].r;
  delete row._tags;
  const out = (await c.query(`select (eos.apply_snapshot($1, $2, 'knowledge', eos.knowledge_precheck($1, $3::jsonb), null)).*`, [uid, device, JSON.stringify(row)])).rows[0];
  assert.equal(out.outcome, 'unchanged');
});

test('MD6: client cũ (1.2) và client mới (1.3) cùng sửa một mục → cột 1.3 (senseKey, context, learningStatus) không bị client cũ xoá', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const dOld = await extraDevice(uid, 'Máy cũ');
  const kid = F.uuid();
  const first = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'bank', { type: 'vocabulary', fields: { term: 'bank' }, senseKey: 'finance', learningStatus: 'learning', context: { text: 'I went to the bank.', authoredBy: 'user', sourceKind: 'own_sentence' } })]));
  assert.equal(first.counts.accepted, 1, JSON.stringify(first.rejected));
  const old = { knowledgeId: kid, type: 'vocabulary', title: 'bank', fields: { term: 'bank' }, note: 'sửa từ máy cũ', tags: [], errorCategory: null, source: null,
    mastery: { level: 2, label: null, reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false, createdAt: T0, updatedAt: T0 + 100, schemaVersion: '1.2.0' };
  const r = await L.pushEntities(c, uid, dOld, 'knowledge', L.wrap([old], 1));
  assert.equal(r.counts.accepted, 1, JSON.stringify(r.rejected));
  const row = (await c.query('select sense_key, learning_status, context, note from eos.knowledge_entries where user_id = $1 and knowledge_id = $2', [uid, kid])).rows[0];
  assert.equal(row.sense_key, 'finance');
  assert.equal(row.learning_status, 'learning');
  assert.ok(row.context, 'context giữ nguyên');
  assert.equal(row.note, 'sửa từ máy cũ');
});

test('MD7: cùng khoá bản ghi ở hai người dùng → hai dòng riêng; RLS không cho đọc chéo', async () => {
  const A = await L.syncReadyUser(c);
  const B = await L.syncReadyUser(c);
  const s = examSession();
  s.sessionId = F.uuid();
  assert.equal((await L.pushEntities(c, A.uid, A.device, 'session', L.wrap([s]))).counts.accepted, 1);
  assert.equal((await L.pushEntities(c, B.uid, B.device, 'session', L.wrap([s]))).counts.accepted, 1, 'khoá theo (user_id, session_id)');
  const seenByB = await L.asUser(c, B.uid, async (q) => (await q.query('select user_id from eos.learning_sessions where session_id = $1', [s.sessionId])).rows, { commit: false });
  assert.deepEqual(seenByB.map((r) => r.user_id), [B.uid]);
  // B không thể dùng thiết bị của A
  await assert.rejects(L.pushEntities(c, B.uid, A.device, 'session', L.wrap([s])), /device_not_registered/);
});

test('MD8 (IDA-04-003): 19 thiết bị + 8 lần register_device đồng thời → đúng 20 thiết bị hoạt động, 7 lần bị từ chối too_many_devices', async () => {
  const uid = await L.createUser(c);
  await L.asUser(c, uid, async (q) => {
    for (let i = 0; i < 19; i++) await q.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, ['Máy ' + i]);
  });
  const conns = await Promise.all(Array.from({ length: 8 }, () => L.connect()));
  try {
    const rs = await Promise.allSettled(conns.map((cc, i) => L.asUser(cc, uid, (q) => q.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, ['Đồng thời ' + i]))));
    const ok = rs.filter((r) => r.status === 'fulfilled').length;
    const errs = rs.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
    assert.equal(ok, 1);
    assert.ok(errs.every((m) => /too_many_devices/.test(m)), errs.join(' | '));
  } finally {
    await Promise.all(conns.map((x) => x.end()));
  }
  assert.equal((await c.query('select count(*)::int n from eos.devices where user_id = $1 and revoked_at is null', [uid])).rows[0].n, 20);
});

test('MD9: 2 thiết bị đồng thời gửi cùng event (cùng eventId) → 1 accepted + 1 duplicate, không bị từ chối', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const d2 = await extraDevice(uid);
  const s = examSession();
  s.sessionId = F.uuid();
  await L.pushEntities(c, uid, device, 'session', L.wrap([s]));
  const c2 = await L.connect();
  try {
    for (let i = 0; i < 5; i++) {
      const ev = F.event(s.sessionId, i + 1);
      const [a, b] = await Promise.all([L.pushEvents(c, uid, device, [ev]), L.pushEvents(c2, uid, d2, [ev])]);
      assert.equal(a.counts.accepted + b.counts.accepted, 1);
      assert.equal(a.counts.duplicate + b.counts.duplicate, 1);
      assert.equal(a.counts.rejected + b.counts.rejected, 0, JSON.stringify([a.rejected, b.rejected]));
    }
  } finally {
    await c2.end();
  }
});

test('G1-F01: insert giữ khoá, xoá đợi commit rồi tạo tombstone, replay không hồi sinh', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const other = await L.connect();
  try {
    const k = k13(F.uuid(), 'G1 concurrent');
    let deletion;
    await L.asUser(c, uid, async (q) => {
      const { rows } = await q.query("select eos.ingest_entity_snapshots($1,$2,'knowledge',$3) r",
        [device, F.uuid(), JSON.stringify(L.wrap([k]))]);
      assert.equal(rows[0].r.counts.accepted, 1);
      deletion = L.asUser(other, uid, async (d) => {
        await d.query("set local lock_timeout = '10s'");
        return (await d.query("select eos.delete_my_knowledge_by_filter(array['tip'],null,null,'DELETE_KNOWLEDGE_SELECTION') r")).rows[0].r;
      });
      deletion.catch(() => {}); // awaited after commit, including on cleanup
      for (let i = 0; i < 100; i++) {
        const check = await q.query('select pg_backend_pid() = any(pg_blocking_pids($1)) waiting', [other.processID]);
        if (check.rows[0].waiting) return;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.fail('delete did not wait for ingest');
    });
    assert.equal((await deletion).deleted, 1);
    const replay = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k]));
    assert.equal(replay.rejected[0].reason, 'deleted_on_server');
    const check = await c.query('select count(*)::int n from eos.knowledge_entries where user_id=$1', [uid]);
    assert.equal(check.rows[0].n, 0);
  } finally { await other.end(); }
});

test('G1-F02: fresh auth user without profile can exercise each privacy RPC', async () => {
  for (const sql of [
    "select eos.delete_my_records('knowledge',array[$1::text])",
    "select eos.delete_my_knowledge_by_filter(array['tip'],null,null,'DELETE_KNOWLEDGE_SELECTION')",
    "select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')",
  ]) {
    const uid = await L.createUser(c);
    const out = await L.asUser(c, uid, q => q.query(sql, sql.includes('$1') ? [F.uuid()] : []));
    assert.equal(out.rowCount, 1);
    assert.equal((await c.query('select 1 from eos.privacy_requests where user_id=$1', [uid])).rowCount, 1);
  }
});
