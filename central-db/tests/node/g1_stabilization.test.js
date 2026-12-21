'use strict';
/* Nhóm G1S — G1 Stabilization, migration 0015 (DB 0.3.4). Chỉ database CỤC BỘ dùng-một-lần, dữ liệu TỔNG HỢP, giao dịch THẬT
 * trên nhiều kết nối riêng (không mô phỏng), không gọi mạng, không chạm Supabase remote.
 *  G1S-1 (G1-F-01, kịch bản B của G1M-04) xoá theo bộ lọc chưa commit + lô sửa mục trong phạm vi → lô CHỜ, xoá commit → lô bị từ chối
 *        deleted_on_server; KHÔNG có dòng vừa sống vừa có bia mộ — 12 vòng, mỗi vòng giao dịch thật.
 *  G1S-2 (G1-F-01, thứ tự ngược) lô chèn mục mới chưa commit + xoá theo bộ lọc → xoá CHỜ, lô commit → xoá thấy và xoá luôn mục mới +
 *        ghi bia mộ (kịch bản A khi giao dịch nạp kết thúc bình thường) — 12 vòng.
 *  G1S-3 (G1-F-01, kịch bản D) delete_my_records cho kiến thức / ghi chú / phiên — cả hai thứ tự, gồm event muộn của phiên đã xoá.
 *  G1S-4 xoá toàn bộ vs lô đang chạy — cả hai thứ tự (thế hệ dữ liệu → resync_required; không tái tạo dữ liệu vừa xoá).
 *  G1S-5 nhật ký ôn vs xoá mục — cả hai thứ tự (từ chối deleted_on_server, không còn 'constraint:…'; không lượt ôn mồ côi).
 *  G1S-6 bão đồng thời: 6 thiết bị nạp + 2 luồng xoá xen kẽ ngẫu nhiên (hạt giống cố định) × 10 vòng → 0 split-brain, 0 deadlock,
 *        không mất dữ liệu ngoài phạm vi xoá (loại khác, người dùng khác nguyên vẹn).
 *  G1S-7 hai lệnh xoá theo bộ lọc đồng thời (kịch bản C) → cả hai hoàn tất, mọi mục có đúng một bia mộ.
 *  G1S-8 cách ly người dùng: khoá xoá của A không chặn lô của B; giao dịch nạp giữ khoá + xoá có lock_timeout → 55P03, không ghi dở,
 *        thử lại sau khi lô kết thúc → xoá đầy đủ.
 *  G1S-9 mức cô lập: REPEATABLE READ / SERIALIZABLE bị từ chối rõ ràng 'eos:isolation_unsupported' (0A000) cho nạp và xoá.
 *  G1S-10 (G1-F-02) người dùng hợp lệ CHƯA có hồ sơ gọi ba hàm xoá → thành công (không 23503), thử lại an toàn; FK/RLS không đổi;
 *        xoá tài khoản khi không có hồ sơ vẫn trả alreadyDeleted (không tạo hồ sơ).
 *  G1S-11 (G1-F-03) srs_replay: bản trùng y hệt áp một lần (= JS), effectiveAt hội tụ như JS, reviewId xung đột → eos:review_conflict;
 *        JS merge báo xung đột (không im lặng); 40 hoán vị × bản trùng — SQL = JS.
 *  G1S-13 (G1-F-01, lệch đồng hồ) máy ngoại tuyến có đồng hồ nhanh 1 năm (updatedAt tương lai) không thắng bia mộ — tuần tự, đồng thời,
 *        kiến thức và ghi chú.
 *  G1S-12 (BL-14) package.json = package-lock = mục mới nhất của CHANGELOG = db_version của migration mới nhất = phiên bản cao nhất
 *        remote.mjs biết. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const RL = require(path.resolve(ROOT, '../lac-copilot/extension/src/shared/reviewLog.js'));
const DAY = 86400000;
const T0 = Date.now() - 30 * DAY;
let c;

function k13(id, title, over = {}) {
  return {
    knowledgeId: id, type: 'tip', title, fields: { term: title }, note: '', tags: [], errorCategory: null, source: null,
    mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
const rev = (kid, at, seq, inst, over = {}) => ({ reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
  reviewedAt: at, installId: inst, clientSeq: seq, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at,
  testData: false, ...over });
const NOTE_SID = F.uuid();
const note = (id, over = {}) => ({ noteId: id, sessionId: NOTE_SID, testId: '900001', resultId: '50000001', scope: 'session', qid: null,
  questionNumber: null, text: 'Ghi chú tổng hợp', createdAt: T0, updatedAt: T0, testData: false, schemaVersion: '1.2.0', ...over });

/** Giao dịch mở trên một kết nối riêng với danh tính authenticated = uid (không commit cho tới khi gọi end()). */
async function openTx(uid, { iso } = {}) {
  const cl = await L.connect();
  await cl.query(iso ? `begin isolation level ${iso}` : 'begin');
  await cl.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true),
                         set_config('role', 'authenticated', true)`, [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]);
  const pid = (await cl.query('select pg_backend_pid() p')).rows[0].p;
  return {
    cl, pid,
    q: (sql, args) => cl.query(sql, args),
    async end(commit = true) { try { await cl.query(commit ? 'commit' : 'rollback'); } finally { await cl.end(); } },
  };
}
/** Chờ tới khi tiến trình pid đang chờ khoá (pg_stat_activity.wait_event_type = 'Lock'). */
async function waitBlocked(pid, ms = 5000) {
  const until = Date.now() + ms;
  for (;;) {
    const r = (await c.query(`select wait_event_type w, wait_event e from pg_stat_activity where pid = $1`, [pid])).rows[0];
    if (r && r.w === 'Lock') return r.e;
    if (Date.now() > until) throw new Error(`pid ${pid} không chờ khoá (w=${r && r.w})`);
    await new Promise((res) => setTimeout(res, 15));
  }
}
const ingest = (t, device, type, records) =>
  t.q('select eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb) r', [device, L.uuid(), type, JSON.stringify(records)]).then((x) => x.rows[0].r);
const delFilter = (t, types) =>
  t.q(`select eos.delete_my_knowledge_by_filter($1::text[], null, null, 'DELETE_KNOWLEDGE_SELECTION') r`, [types]).then((x) => x.rows[0].r);
const delRecords = (t, type, keys) => t.q('select eos.delete_my_records($1, $2::text[]) r', [type, keys]).then((x) => x.rows[0].r);
const rejectReason = (r) => (r.rejected && r.rejected[0] && r.rejected[0].reason) || null;

/** Bất biến Q1: không có dòng nào vừa sống vừa có bia mộ (mọi loại thực thể của người dùng). */
async function splitBrain(uid) {
  return (await c.query(`
    select count(*)::int n from eos.data_tombstones t where t.user_id = $1 and (
      (t.entity_type = 'knowledge' and exists (select 1 from eos.knowledge_entries k where k.user_id = t.user_id and k.knowledge_id::text = t.entity_key)) or
      (t.entity_type = 'note' and exists (select 1 from eos.learning_notes n where n.user_id = t.user_id and n.note_id::text = t.entity_key)) or
      (t.entity_type = 'session' and exists (select 1 from eos.learning_sessions s where s.user_id = t.user_id and s.session_id::text = t.entity_key)) or
      (t.entity_type = 'session' and exists (select 1 from eos.learning_events e where e.user_id = t.user_id and e.session_id::text = t.entity_key)) or
      (t.entity_type = 'event' and exists (select 1 from eos.learning_events e where e.user_id = t.user_id and e.event_id::text = t.entity_key)))`, [uid])).rows[0].n;
}
const countKn = async (uid, type) => (await c.query('select count(*)::int n from eos.knowledge_entries where user_id = $1 and ($2::text is null or type = $2)', [uid, type])).rows[0].n;
async function devices(uid, n) {
  return L.asUser(c, uid, async (q) => {
    const out = [];
    for (let i = 0; i < n; i++) out.push((await q.query(`select eos.register_device($1, '0.4.0', '1.3.0') id`, ['Máy ' + i])).rows[0].id);
    return out;
  });
}

test.before(async () => { c = await L.connect(); });
test.after(async () => { await c.end(); });

test('G1S-0: 0015 áp đúng — db 0.3.4, srs_algorithm_version 2; hàm xoá/nạp giữ chữ ký, SECURITY DEFINER, search_path rỗng, quyền cũ', async () => {
  assert.equal((await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value, '0.3.4');
  assert.equal((await c.query(`select value from eos.db_meta where key = 'srs_algorithm_version'`)).rows[0].value, '2');
  const fns = {
    'delete_my_records(text,text[])': true,
    'delete_all_my_learning_data(text)': true,
    'delete_my_knowledge_by_filter(text[],timestamp with time zone,timestamp with time zone,text)': true,
    'delete_my_account_data(text)': true,
    'begin_sync_batch(uuid,uuid,uuid,text,jsonb,text)': false,
    'apply_snapshot(uuid,uuid,text,jsonb,integer)': false,
    'ensure_profile(uuid)': false,
  };
  for (const [fn, auth] of Object.entries(fns)) {
    const r = (await c.query(`select p.prosecdef d, p.proconfig cfg, has_function_privilege('authenticated', p.oid, 'EXECUTE') a,
        has_function_privilege('anon', p.oid, 'EXECUTE') an, has_function_privilege('public', p.oid, 'EXECUTE') pub
      from pg_proc p where p.oid = to_regprocedure($1)`, ['eos.' + fn])).rows[0];
    assert.deepEqual(r, { d: true, cfg: ['search_path=""'], a: auth, an: false, pub: false }, fn);
  }
  // Hàm thuần: srs_replay (immutable) và result_summary_bounds_error (immutable) — không SECURITY DEFINER.
  for (const fn of ['srs_replay(jsonb)', 'result_summary_bounds_error(jsonb)']) {
    const r = (await c.query(`select p.provolatile v, p.prosecdef d, p.proconfig cfg from pg_proc p where p.oid = to_regprocedure($1)`, ['eos.' + fn])).rows[0];
    assert.deepEqual(r, { v: 'i', d: false, cfg: ['search_path=""'] }, fn);
  }
});

test('G1S-1 (G1-F-01, kịch bản B): xoá theo bộ lọc chưa commit → lô sửa mục CHỜ → xoá commit → deleted_on_server; 12 vòng, 0 split-brain', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const keep = Array.from({ length: 3 }, () => F.uuid());
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap(keep.map((id, i) => k13(id, 'giữ ' + i, { type: 'grammar' }))))).counts.accepted, 3);
  for (let round = 0; round < 12; round++) {
    const kNew = F.uuid();
    assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kNew, 'vòng ' + round)]))).counts.accepted, 1);
    const tD = await openTx(uid);
    const tI = await openTx(uid);
    try {
      const del = await delFilter(tD, ['tip']);
      assert.equal(del.deleted, 1, 'xoá thấy đúng mục tip đã commit');
      const pending = ingest(tI, device, 'knowledge', [{ record: k13(kNew, 'sửa đồng thời ' + round, { updatedAt: T0 + 1000 }), baseRevision: 1 }]);
      await waitBlocked(tI.pid);
      await tD.end(true);
      const r = await pending;
      assert.equal(r.counts.accepted, 0, `vòng ${round}: lô không được nhận (${JSON.stringify(r)})`);
      assert.equal(rejectReason(r), 'deleted_on_server', `vòng ${round}`);
      await tI.end(true);
    } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
    assert.equal(await splitBrain(uid), 0, `vòng ${round}: 0 split-brain`);
    assert.equal(await countKn(uid, 'tip'), 0, `vòng ${round}: không hồi sinh`);
  }
  assert.equal(await countKn(uid, 'grammar'), 3, 'mục ngoài phạm vi xoá (grammar) nguyên vẹn');
});

test('G1S-2 (G1-F-01, thứ tự ngược): lô chèn mục mới chưa commit → xoá theo bộ lọc CHỜ → lô commit → xoá luôn mục mới + bia mộ; 12 vòng', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  for (let round = 0; round < 12; round++) {
    const kNew = F.uuid();
    const tI = await openTx(uid);
    const tD = await openTx(uid);
    try {
      const r = await ingest(tI, device, 'knowledge', L.wrap([k13(kNew, 'mới ' + round)]));
      assert.equal(r.counts.accepted, 1);
      const pending = delFilter(tD, ['tip']);
      await waitBlocked(tD.pid);
      await tI.end(true);
      const del = await pending;
      assert.equal(del.deleted, 1, `vòng ${round}: xoá thấy mục do lô vừa commit chèn`);
      await tD.end(true);
    } catch (e) { await tI.end(false).catch(() => {}); await tD.end(false).catch(() => {}); throw e; }
    assert.equal(await countKn(uid, 'tip'), 0);
    assert.equal((await c.query(`select count(*)::int n from eos.data_tombstones where user_id = $1 and entity_key = $2`, [uid, kNew])).rows[0].n, 1, 'có bia mộ');
    // Bản gửi lại muộn của chính lô đó (retry ngoại tuyến) bị chặn.
    const again = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kNew, 'gửi lại ' + round)]));
    assert.equal(rejectReason(again), 'deleted_on_server');
    assert.equal(await splitBrain(uid), 0);
  }
});

test('G1S-3 (G1-F-01, kịch bản D): delete_my_records (kiến thức, ghi chú, phiên + event muộn) — cả hai thứ tự, 0 split-brain', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  // (a) xoá trước, sửa sau — kiến thức và ghi chú
  for (const [type, mk] of [['knowledge', (id, t) => k13(id, t)], ['note', (id, t) => note(id, { text: t })]]) {
    for (let round = 0; round < 5; round++) {
      const id = F.uuid();
      assert.equal((await L.pushEntities(c, uid, device, type, L.wrap([mk(id, 'gốc')]))).counts.accepted, 1, type);
      const tD = await openTx(uid);
      const tI = await openTx(uid);
      try {
        assert.equal((await delRecords(tD, type, [id])).deleted, 1);
        const pending = ingest(tI, device, type, [{ record: { ...mk(id, 'sửa ' + round), updatedAt: T0 + 5000 }, baseRevision: 1 }]);
        await waitBlocked(tI.pid);
        await tD.end(true);
        assert.equal(rejectReason(await pending), 'deleted_on_server', `${type} vòng ${round}`);
        await tI.end(true);
      } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
      assert.equal(await splitBrain(uid), 0, `${type} vòng ${round}`);
    }
  }
  // (b) sửa trước (chưa commit), xoá sau → xoá chờ → thấy bản đã sửa và xoá nó
  for (let round = 0; round < 5; round++) {
    const id = F.uuid();
    assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(id, 'gốc')]))).counts.accepted, 1);
    const tI = await openTx(uid);
    const tD = await openTx(uid);
    try {
      assert.equal((await ingest(tI, device, 'knowledge', [{ record: k13(id, 'sửa', { updatedAt: T0 + 5000 }), baseRevision: 1 }])).counts.accepted, 1);
      const pending = delRecords(tD, 'knowledge', [id]);
      await waitBlocked(tD.pid);
      await tI.end(true);
      assert.equal((await pending).deleted, 1, 'xoá bản revision 2 vừa commit');
      await tD.end(true);
    } catch (e) { await tI.end(false).catch(() => {}); await tD.end(false).catch(() => {}); throw e; }
    assert.equal(await splitBrain(uid), 0);
  }
  // (c) phiên: xoá phiên chưa commit, event muộn của phiên đang đến → chờ → deleted_on_server; không event mồ côi
  const sid = F.uuid();
  assert.equal((await L.pushEvents(c, uid, device, [F.event(sid, 1), F.event(sid, 2)])).acked.length, 2);
  const tD = await openTx(uid);
  const tI = await openTx(uid);
  try {
    const d = await delRecords(tD, 'session', [sid]);
    assert.equal(d.eventsDeleted, 2);
    const pending = tI.q('select eos.ingest_event_batch($1, $2, $3::jsonb) r', [device, L.uuid(), JSON.stringify([F.event(sid, 3)])]);
    await waitBlocked(tI.pid);
    await tD.end(true);
    const r = (await pending).rows[0].r;
    assert.equal(r.acked.length, 0, JSON.stringify(r));
    assert.equal(r.rejected[0].reason, 'deleted_on_server');
    await tI.end(true);
  } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
  assert.equal((await c.query('select count(*)::int n from eos.learning_events where user_id = $1 and session_id = $2', [uid, sid])).rows[0].n, 0, 'không event mồ côi của phiên đã xoá');
  assert.equal(await splitBrain(uid), 0);
});

test('G1S-4: xoá toàn bộ vs lô đang chạy — cả hai thứ tự; không tái tạo dữ liệu vừa xoá', async () => {
  // (a) xoá toàn bộ chưa commit → lô của thiết bị CHỜ → xoá commit → lô thấy thế hệ mới → resync_required (không ghi gì)
  {
    const { uid, device } = await L.syncReadyUser(c);
    assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'a')]))).counts.accepted, 1);
    const tD = await openTx(uid);
    const tI = await openTx(uid);
    try {
      await tD.q(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`);
      const pending = ingest(tI, device, 'knowledge', L.wrap([k13(F.uuid(), 'đến muộn')])).then(() => null, (e) => e);
      await waitBlocked(tI.pid);
      await tD.end(true);
      const err = await pending;
      assert.ok(err && /eos:resync_required/.test(err.message), `lô cũ bị chặn: ${err && err.message}`);
      await tI.end(false);
    } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
    assert.equal(await countKn(uid, null), 0, 'không tái tạo');
  }
  // (b) lô chưa commit → xoá toàn bộ CHỜ → lô commit → xoá thấy và xoá cả mục mới; lần gửi lại sau đó → resync_required
  {
    const { uid, device } = await L.syncReadyUser(c);
    const tI = await openTx(uid);
    const tD = await openTx(uid);
    const k = F.uuid();
    try {
      assert.equal((await ingest(tI, device, 'knowledge', L.wrap([k13(k, 'b')]))).counts.accepted, 1);
      const pending = tD.q(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA') r`);
      await waitBlocked(tD.pid);
      await tI.end(true);
      assert.equal((await pending).rows[0].r.deleted.knowledge, 1, 'xoá thấy mục vừa commit');
      await tD.end(true);
    } catch (e) { await tI.end(false).catch(() => {}); await tD.end(false).catch(() => {}); throw e; }
    assert.equal(await countKn(uid, null), 0);
    await assert.rejects(L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(k, 'gửi lại')])), /eos:resync_required/);
  }
});

test('G1S-5: nhật ký ôn vs xoá mục — cả hai thứ tự; deleted_on_server (không constraint:…); không lượt ôn mồ côi', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const inst = F.uuid();
  // (a) xoá mục chưa commit → lượt ôn CHỜ → deleted_on_server
  const k1 = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(k1, 'ôn 1')]))).counts.accepted, 1);
  {
    const tD = await openTx(uid);
    const tI = await openTx(uid);
    try {
      await delRecords(tD, 'knowledge', [k1]);
      const pending = tI.q('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, L.uuid(), JSON.stringify([rev(k1, Date.now() - 1000, 1, inst)])]);
      await waitBlocked(tI.pid);
      await tD.end(true);
      const r = (await pending).rows[0].r;
      assert.equal(r.rejected[0].reason, 'deleted_on_server', JSON.stringify(r));
      await tI.end(true);
    } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
  }
  // (b) lượt ôn chưa commit → xoá CHỜ → lượt ôn commit → xoá mục kéo theo lượt ôn (FK), không mồ côi
  const k2 = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(k2, 'ôn 2')]))).counts.accepted, 1);
  {
    const tI = await openTx(uid);
    const tD = await openTx(uid);
    try {
      const r = (await tI.q('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, L.uuid(), JSON.stringify([rev(k2, Date.now() - 1000, 2, inst)])])).rows[0].r;
      assert.equal(r.counts.accepted, 1);
      const pending = delRecords(tD, 'knowledge', [k2]);
      await waitBlocked(tD.pid);
      await tI.end(true);
      assert.equal((await pending).deleted, 1);
      await tD.end(true);
    } catch (e) { await tI.end(false).catch(() => {}); await tD.end(false).catch(() => {}); throw e; }
  }
  assert.equal((await c.query('select count(*)::int n from eos.knowledge_review_log where user_id = $1', [uid])).rows[0].n, 0, 'không lượt ôn mồ côi');
  const srs = await L.asUser(c, uid, async (q) => (await q.query('select eos.knowledge_srs_replay($1) r', [k2])).rows[0].r);
  assert.equal(srs.applied, 0);
});

test('G1S-6: bão đồng thời — 6 thiết bị nạp + 2 luồng xoá × 10 vòng: 0 split-brain, 0 deadlock, ngoài phạm vi nguyên vẹn', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const devs = [device, ...(await devices(uid, 5))];
  const other = await L.syncReadyUser(c); // người dùng khác — phải nguyên vẹn
  const otherIds = Array.from({ length: 10 }, () => F.uuid());
  assert.equal((await L.pushEntities(c, other.uid, other.device, 'knowledge', L.wrap(otherIds.map((id, i) => k13(id, 'B ' + i))))).counts.accepted, 10);
  const vocab = Array.from({ length: 5 }, () => F.uuid());
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap(vocab.map((id, i) => k13(id, 'từ ' + i, { type: 'vocabulary' }))))).counts.accepted, 5);
  let seed = 20261221;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const errors = [];
  const tipIds = [];
  for (let round = 0; round < 10; round++) {
    const ops = [];
    for (const d of devs) {
      ops.push((async () => {
        await sleep(Math.floor(rnd() * 25));
        const t = await openTx(uid);
        try {
          const id = rnd() < 0.5 && tipIds.length ? tipIds[Math.floor(rnd() * tipIds.length)] : F.uuid();
          if (!tipIds.includes(id)) tipIds.push(id);
          await ingest(t, d, 'knowledge', L.wrap([k13(id, `bão ${round} ${id.slice(0, 8)}`, { updatedAt: T0 + round * 1000 + 1 })]));
          await sleep(Math.floor(rnd() * 10));
          await t.end(true);
        } catch (e) { errors.push(e); await t.end(false).catch(() => {}); }
      })());
    }
    for (let k = 0; k < 2; k++) {
      ops.push((async () => {
        await sleep(Math.floor(rnd() * 25));
        const t = await openTx(uid);
        try {
          if (k === 0) await delFilter(t, ['tip']);
          else if (tipIds.length) await delRecords(t, 'knowledge', tipIds.slice(0, 3));
          await t.end(true);
        } catch (e) { errors.push(e); await t.end(false).catch(() => {}); }
      })());
    }
    await Promise.all(ops);
    assert.equal(await splitBrain(uid), 0, `vòng ${round}: 0 split-brain`);
  }
  assert.deepEqual(errors.map((e) => `${e.code}: ${e.message}`), [], 'không lỗi nào (không deadlock 40P01, không 23505/23503)');
  assert.equal(await countKn(uid, 'vocabulary'), 5, 'loại ngoài bộ lọc nguyên vẹn');
  assert.equal(await countKn(other.uid, null), 10, 'người dùng khác nguyên vẹn');
  assert.equal((await c.query('select count(*)::int n from eos.data_tombstones where user_id = $1', [other.uid])).rows[0].n, 0);
});

test('G1S-7 (kịch bản C): hai lệnh xoá theo bộ lọc đồng thời → cả hai hoàn tất; mỗi mục đúng một bia mộ', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const ids = Array.from({ length: 8 }, () => F.uuid());
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap(ids.map((id, i) => k13(id, 'c ' + i))))).counts.accepted, 8);
  const t1 = await openTx(uid);
  const t2 = await openTx(uid);
  const d1 = await delFilter(t1, ['tip']);
  const p2 = delFilter(t2, ['tip']);
  await waitBlocked(t2.pid);
  await t1.end(true);
  const d2 = await p2;
  await t2.end(true);
  assert.deepEqual([d1.deleted, d2.deleted], [8, 0], 'lệnh thứ hai chạy sau, không còn gì để xoá');
  assert.equal((await c.query('select count(*)::int n from eos.data_tombstones where user_id = $1', [uid])).rows[0].n, 8);
  assert.equal((await c.query(`select count(*)::int n from eos.privacy_requests where user_id = $1 and status = 'completed'`, [uid])).rows[0].n, 2);
});

test('G1S-8: cách ly người dùng; lock_timeout → 55P03 không ghi dở, thử lại thành công', async () => {
  const a = await L.syncReadyUser(c);
  const b = await L.syncReadyUser(c);
  const tA = await openTx(a.uid);
  try {
    await tA.q(`select eos.delete_my_records('note', array[$1])`, [F.uuid()]); // A giữ khoá xoá (độc quyền) của A
    const t0 = Date.now();
    const r = await L.pushEntities(c, b.uid, b.device, 'knowledge', L.wrap([k13(F.uuid(), 'B không bị chặn')]));
    assert.equal(r.counts.accepted, 1);
    assert.ok(Date.now() - t0 < 3000, 'lô của B không chờ khoá của A');
  } finally { await tA.end(false); }

  const k = F.uuid();
  const tI = await openTx(a.uid);
  assert.equal((await ingest(tI, a.device, 'knowledge', L.wrap([k13(k, 'giữ khoá')]))).counts.accepted, 1);
  const tD = await openTx(a.uid);
  await tD.q(`set local lock_timeout = '300ms'`);
  await assert.rejects(delFilter(tD, ['tip']), { code: '55P03' });
  await tD.end(false);
  assert.equal((await c.query(`select count(*)::int n from eos.privacy_requests where user_id = $1`, [a.uid])).rows[0].n, 0, 'không ghi dở sổ yêu cầu');
  await tI.end(true);
  const retry = await L.asUser(c, a.uid, async (q) => (await q.query(`select eos.delete_my_knowledge_by_filter(array['tip'], null, null, 'DELETE_KNOWLEDGE_SELECTION') r`)).rows[0].r);
  assert.equal(retry.deleted, 1, 'thử lại xoá đúng mục');
  assert.equal(await splitBrain(a.uid), 0);
});

test('G1S-9: REPEATABLE READ / SERIALIZABLE → eos:isolation_unsupported (0A000) cho nạp và xoá; READ COMMITTED chạy bình thường', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  for (const iso of ['repeatable read', 'serializable']) {
    const calls = [
      (t) => ingest(t, device, 'knowledge', L.wrap([k13(F.uuid(), 'iso')])),
      (t) => t.q('select eos.ingest_event_batch($1, $2, $3::jsonb)', [device, L.uuid(), JSON.stringify([F.event(F.uuid(), 1)])]),
      (t) => t.q('select eos.ingest_review_log($1, $2, $3::jsonb)', [device, L.uuid(), JSON.stringify([rev(F.uuid(), Date.now() - 1, 1, F.uuid())])]),
      (t) => delFilter(t, ['tip']),
      (t) => delRecords(t, 'note', [F.uuid()]),
      (t) => t.q(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`),
      (t) => t.q(`select eos.delete_my_account_data('DELETE_MY_ACCOUNT')`),
    ];
    for (const [i, call] of calls.entries()) {
      const t = await openTx(uid, { iso });
      try {
        await assert.rejects(call(t), (e) => e.code === '0A000' && /eos:isolation_unsupported/.test(e.message), `${iso} #${i}`);
      } finally { await t.end(false); }
    }
  }
  assert.equal(await countKn(uid, null), 0, 'không ghi gì');
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'rc')]))).counts.accepted, 1, 'READ COMMITTED bình thường');
});

test('G1S-10 (G1-F-02): người dùng hợp lệ chưa có hồ sơ — ba hàm xoá thành công, thử lại an toàn; FK/RLS không đổi', async () => {
  for (const fn of ['records', 'filter', 'all']) {
    const uid = await L.createUser(c);
    assert.equal((await c.query('select count(*)::int n from eos.profiles where user_id = $1', [uid])).rows[0].n, 0, 'chưa có hồ sơ');
    const key = F.uuid();
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await L.asUser(c, uid, async (q) => (await q.query(
        fn === 'records' ? `select eos.delete_my_records('knowledge', array[$1]) r`
          : fn === 'filter' ? `select eos.delete_my_knowledge_by_filter(array['tip'], null, null, 'DELETE_KNOWLEDGE_SELECTION') r`
            : `select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA') r`, fn === 'records' ? [key] : [])).rows[0].r);
      assert.ok(r.requestId, `${fn} lần ${attempt + 1}`);
      assert.equal(fn === 'all' ? r.deleted.knowledge : r.deleted, 0);
    }
    assert.equal((await c.query('select count(*)::int n from eos.profiles where user_id = $1', [uid])).rows[0].n, 1, 'hồ sơ tối thiểu được tạo (như register_device)');
    assert.equal((await c.query(`select count(*)::int n from eos.privacy_requests where user_id = $1 and status = 'completed'`, [uid])).rows[0].n, 2);
    if (fn === 'records') {
      assert.equal((await c.query('select count(*)::int n from eos.data_tombstones where user_id = $1 and entity_key = $2', [uid, key])).rows[0].n, 1, 'bia mộ bền');
    }
  }
  // Xoá tài khoản khi không có hồ sơ: hành vi IDA-05-001 giữ nguyên (không tạo hồ sơ, alreadyDeleted = true).
  const u2 = await L.createUser(c);
  const acc = await L.asUser(c, u2, async (q) => (await q.query(`select eos.delete_my_account_data('DELETE_MY_ACCOUNT') r`)).rows[0].r);
  assert.equal(acc.alreadyDeleted, true);
  assert.equal((await c.query('select count(*)::int n from eos.profiles where user_id = $1', [u2])).rows[0].n, 0);
  // Ràng buộc và RLS không bị nới.
  const fk = (await c.query(`select count(*)::int n from pg_constraint where conname = 'privacy_requests_user_id_fkey' and contype = 'f'`)).rows[0].n;
  assert.equal(fk, 1, 'FK privacy_requests → profiles vẫn còn');
  const rls = (await c.query(`select relrowsecurity r from pg_class where oid = 'eos.privacy_requests'::regclass`)).rows[0].r;
  assert.equal(rls, true);
  // anon vẫn bị từ chối
  await assert.rejects(L.asRole(c, 'anon', (q) => q.query(`select eos.delete_my_records('knowledge', array['${F.uuid()}'])`)), { code: '42501' });
});

test('G1S-11 (G1-F-03): srs_replay khử trùng = JS; effectiveAt hội tụ; xung đột → eos:review_conflict; 40 hoán vị × bản trùng', async () => {
  const kid = F.uuid();
  const inst = [F.uuid(), F.uuid()];
  const base = Date.UTC(2026, 0, 1);
  const logical = [
    rev(kid, base, 1, inst[0]), rev(kid, base + DAY, 1, inst[1]), rev(kid, base + 2 * DAY, 2, inst[0]),
    rev(kid, base + 2 * DAY + 500, 2, inst[1], { grade: 'hard' }), rev(kid, base + 4 * DAY, 3, inst[0]),
    rev(kid, base + 6 * DAY, 4, inst[0], { grade: 'again' }), rev(kid, base + 6 * DAY + 10, 3, inst[1], { kind: 'status_set', grade: null, status: 'reviewing' }),
    rev(kid, base + 7 * DAY, 4, inst[1]),
  ];
  const sql = async (es) => (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
  const sortKeys = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o);
  const norm = (r) => JSON.stringify(sortKeys({ ...r, srs: r.srs && { ...r.srs, dueAt: Number(r.srs.dueAt), lastReviewedAt: Number(r.srs.lastReviewedAt) } }));
  const ref = norm(await sql(logical));
  assert.equal(ref, norm(RL.replay(logical, kid)), 'tham chiếu SQL = JS');
  let s = 424242;
  const prng = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < 40; i++) {
    const withDups = [...logical, logical[0], logical[3], logical[5], logical[i % 8]].sort(() => prng() - 0.5);
    const sq = await sql(withDups);
    assert.equal(sq.applied, 8, `hoán vị ${i}: applied = 8`);
    assert.equal(norm(sq), ref, `hoán vị ${i}: SQL khử trùng = tham chiếu`);
    assert.equal(norm(RL.replay(withDups, kid)), ref, `hoán vị ${i}: JS = tham chiếu`);
  }
  // effectiveAt hội tụ: bản đầu chưa có effectiveAt, bản sau (máy chủ đã gán, lệch đồng hồ) có → cả hai dùng effectiveAt của bản sau.
  const late = rev(kid, base + 9 * DAY, 9, inst[0]);
  const lateServer = { ...late, effectiveAt: base + 8 * DAY, clockSkew: true };
  for (const order of [[late, lateServer], [lateServer, late]]) {
    const es = [...logical, ...order];
    assert.equal(norm(await sql(es)), norm(RL.replay(es, kid)), 'effectiveAt hội tụ SQL = JS');
    assert.equal((await sql(es)).srs.lastReviewedAt, base + 8 * DAY);
  }
  // Cùng reviewId, khác nội dung (grade) → SQL lỗi rõ ràng; JS merge báo xung đột (không im lặng).
  const bad = { ...logical[2], grade: 'again' };
  await assert.rejects(sql([...logical, bad]), (e) => e.code === '22023' && /eos:review_conflict/.test(e.message));
  assert.equal(RL.merge([...logical, bad]).conflicts.length, 1, 'JS merge trả danh sách xung đột');
  // testData là nội dung (F-07): đổi cờ → xung đột; thiếu khoá testData ≡ false → trùng.
  await assert.rejects(sql([...logical, { ...logical[1], testData: true }]), /eos:review_conflict/);
  const noFlag = { ...logical[1] }; delete noFlag.testData;
  assert.equal((await sql([...logical, noFlag])).applied, 8);
  // Luồng bảng thật không đổi: PK (user_id, review_id) → knowledge_srs_replay = srs_replay trên nhật ký đã lưu.
});

test('G1S-13 (G1-F-01, lệch đồng hồ): thiết bị ngoại tuyến có đồng hồ chạy nhanh 1 năm (updatedAt tương lai) KHÔNG thắng bia mộ — tuần tự và đồng thời', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const [dev2] = await devices(uid, 1);
  const FUTURE = Date.now() + 365 * DAY;
  // (a) Tuần tự: xoá commit trước, bản gửi muộn của máy lệch giờ tới sau (sửa với baseRevision 1 và tạo lại không có baseRevision).
  const k1 = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(k1, 'lệch giờ a')]))).counts.accepted, 1);
  await L.asUser(c, uid, (q) => q.query('select eos.delete_my_records($1, $2::text[])', ['knowledge', [k1]]));
  for (const baseRevision of [1, null]) {
    const rec = { record: k13(k1, 'máy lệch giờ', { updatedAt: FUTURE, createdAt: FUTURE }) };
    if (baseRevision != null) rec.baseRevision = baseRevision;
    const r = await L.pushEntities(c, uid, dev2, 'knowledge', [rec]);
    assert.equal(rejectReason(r), 'deleted_on_server', `baseRevision ${baseRevision}: updatedAt tương lai không thắng bia mộ`);
  }
  // (b) Đồng thời: xoá chưa commit; máy lệch giờ gửi lô (chờ khoá) → xoá commit → lô bị từ chối.
  const k2 = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(k2, 'lệch giờ b')]))).counts.accepted, 1);
  const tD = await openTx(uid);
  const tI = await openTx(uid);
  try {
    assert.equal((await delRecords(tD, 'knowledge', [k2])).deleted, 1);
    const pending = ingest(tI, dev2, 'knowledge', [{ record: k13(k2, 'máy lệch giờ', { updatedAt: FUTURE }), baseRevision: 1 }]);
    await waitBlocked(tI.pid);
    await tD.end(true);
    assert.equal(rejectReason(await pending), 'deleted_on_server');
    await tI.end(true);
  } catch (e) { await tD.end(false).catch(() => {}); await tI.end(false).catch(() => {}); throw e; }
  // (c) Ghi chú: cùng bất biến với loại thực thể khác.
  const n1 = F.uuid();
  assert.equal((await L.pushEntities(c, uid, device, 'note', L.wrap([note(n1)]))).counts.accepted, 1);
  await L.asUser(c, uid, (q) => q.query('select eos.delete_my_records($1, $2::text[])', ['note', [n1]]));
  assert.equal(rejectReason(await L.pushEntities(c, uid, dev2, 'note', [{ record: note(n1, { updatedAt: FUTURE }), baseRevision: 1 }])), 'deleted_on_server');
  assert.equal(await splitBrain(uid), 0, '0 split-brain');
  assert.equal(await countKn(uid, null), 0, 'không hồi sinh');
});

test('G1S-12 (BL-14): package.json = package-lock = CHANGELOG mới nhất = db_version của DB đã áp mọi migration = trạng thái cao nhất của remote.mjs', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const top = /^## (\d+\.\d+\.\d+) /m.exec(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'));
  const R = await import(path.join(ROOT, 'scripts', 'remote.mjs'));
  const maxN = Math.max(...Object.keys(R.EXPECTED_BY_MIGRATIONS).map(Number));
  const db = (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value;
  assert.deepEqual([pkg.version, lock.version, lock.packages[''].version, top && top[1], R.EXPECTED_BY_MIGRATIONS[maxN].dbVersion],
    [db, db, db, db, db]);
  assert.equal(maxN, R.listMigrations().length, 'remote.mjs biết đúng số migration của repo');
});
