'use strict';
/* Nhóm C (idempotency, kể cả trùng đồng thời) + Nhóm D (thứ tự, lệch thứ tự, đến muộn, nhiều thiết bị). */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

let c;
test.before(async () => { c = await L.connect(); });
test.after(async () => { await c.end(); });

const countEvents = async (uid) => Number((await c.query('select count(*) from eos.learning_events where user_id = $1', [uid])).rows[0].count);

test('C1: gửi lại cùng lô (cùng batchId, cùng nội dung) → phát lại biên nhận đã lưu, không ghi thêm', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const evs = [F.event(s, 1), F.event(s, 2), F.event(s, 3)];
  const batch = F.uuid();
  const r1 = await L.pushEvents(c, uid, device, evs, batch);
  const r2 = await L.pushEvents(c, uid, device, evs, batch);
  assert.equal(r1.replayed, false);
  assert.equal(r2.replayed, true);
  assert.deepEqual(r2.acked, r1.acked);
  assert.deepEqual(r1.acked, evs.map((e) => e.eventId));
  assert.equal(await countEvents(uid), 3);
});

test('C2: cùng batchId nhưng khác nội dung → eos:batch_id_conflict, không xử lý', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const batch = F.uuid();
  await L.pushEvents(c, uid, device, [F.event(s, 1)], batch);
  await assert.rejects(L.pushEvents(c, uid, device, [F.event(s, 2)], batch), /eos:batch_id_conflict/);
  assert.equal(await countEvents(uid), 1);
});

test('C3: event trùng ở lô khác → duplicate (được ack), không tạo dòng mới', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const e = F.event(F.uuid(), 1);
  await L.pushEvents(c, uid, device, [e]);
  const r = await L.pushEvents(c, uid, device, [e]);
  assert.deepEqual(r.acked, [e.eventId]);
  assert.deepEqual(r.duplicates, [e.eventId]);
  assert.equal(await countEvents(uid), 1);
});

test('C4: cùng eventId nhưng nội dung khác → event_conflict (không retry), bản đã lưu giữ nguyên, không lộ nội dung', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const e = F.event(F.uuid(), 1);
  await L.pushEvents(c, uid, device, [e]);
  const bad = { ...e, payload: { qid: '999999', answeredCount: 42 } };
  const r = await L.pushEvents(c, uid, device, [bad]);
  assert.deepEqual(r.rejected, [{ eventId: e.eventId, index: 0, retryable: false, reason: 'event_conflict' }]);
  assert.ok(!JSON.stringify(r).includes('310880'), 'phản hồi không chứa nội dung đã lưu');
  const stored = (await c.query('select payload from eos.learning_events where user_id = $1', [uid])).rows[0].payload;
  assert.deepEqual(stored, e.payload);
});

test('C5: hai kết nối đẩy CÙNG event đồng thời → đúng một dòng, cả hai đều ack', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const evs = Array.from({ length: 50 }, (_, i) => F.event(s, i + 1));
  const conns = await Promise.all(Array.from({ length: 4 }, () => L.connect()));
  try {
    const results = await Promise.all(conns.map((k) => L.pushEvents(k, uid, device, evs)));
    for (const r of results) {
      assert.equal(r.acked.length, 50, 'mỗi lần đẩy đều ack đủ 50');
      assert.equal(r.rejected.length, 0);
    }
    assert.equal(results.reduce((n, r) => n + r.counts.accepted, 0), 50, 'tổng accepted = 50 (mỗi event được nhận đúng 1 lần)');
    assert.equal(await countEvents(uid), 50);
  } finally {
    await Promise.all(conns.map((k) => k.end()));
  }
});

test('C6: cùng batchId gửi đồng thời từ 3 kết nối → một lần xử lý, hai lần phát lại', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const evs = [F.event(s, 1), F.event(s, 2)];
  const batch = F.uuid();
  const conns = await Promise.all([L.connect(), L.connect(), L.connect()]);
  try {
    const rs = await Promise.all(conns.map((k) => L.pushEvents(k, uid, device, evs, batch)));
    assert.equal(rs.filter((r) => !r.replayed).length, 1);
    assert.equal(rs.filter((r) => r.replayed).length, 2);
    assert.equal(await countEvents(uid), 2);
  } finally {
    await Promise.all(conns.map((k) => k.end()));
  }
});

test('C7: ack chỉ có sau COMMIT — giao dịch bị rollback không để lại event hay biên nhận; gửi lại được nhận như mới', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const e = F.event(F.uuid(), 1);
  const batch = F.uuid();
  const r0 = await L.asUser(c, uid, async (q) => (await q.query('select eos.ingest_event_batch($1,$2,$3::jsonb) r', [device, batch, JSON.stringify([e])])).rows[0].r, { commit: false });
  assert.equal(r0.counts.accepted, 1, 'bên trong giao dịch có vẻ đã nhận...');
  assert.equal(await countEvents(uid), 0, '...nhưng rollback → không có gì bền vững');
  assert.equal(Number((await c.query('select count(*) from eos.sync_batches where user_id = $1', [uid])).rows[0].count), 0);
  const r1 = await L.pushEvents(c, uid, device, [e], batch);
  assert.equal(r1.counts.accepted, 1);
  assert.equal(r1.replayed, false);
});

test('C8: lô có mục hỏng → kết quả từng phần (mục tốt được nhận, mục hỏng bị từ chối có lý do)', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const good = F.event(s, 1);
  const bad = F.event(s, 2, { eventType: 'MADE_UP' });
  const bad2 = F.event(s, 3, { sequence: 0 });
  const r = await L.pushEvents(c, uid, device, [good, bad, bad2]);
  assert.deepEqual(r.acked, [good.eventId]);
  assert.deepEqual(r.rejected.map((x) => [x.eventId, x.reason, x.retryable]), [
    [bad.eventId, 'unknown_event_type', false],
    [bad2.eventId, 'invalid_field:sequence', false],
  ]);
});

test('C9: gắn cờ testData chỉ một chiều qua bản gửi lại (false → true), không bao giờ bỏ cờ', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const e = F.event(F.uuid(), 1);
  await L.pushEvents(c, uid, device, [e]);
  await L.pushEvents(c, uid, device, [{ ...e, testData: true, testDataReason: 'user_flagged' }]);
  await L.pushEvents(c, uid, device, [{ ...e, testData: false }]);
  const row = (await c.query('select test_data, test_data_reason from eos.learning_events where user_id = $1', [uid])).rows[0];
  assert.deepEqual(row, { test_data: true, test_data_reason: 'user_flagged' });
});

test('D1: event lệch thứ tự, đến muộn (ts cũ), trước cả ảnh chụp phiên → đều được nhận, thứ tự tái dựng theo sequence', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const e5 = F.event(s, 5, { ts: 1797386405000 });
  const e1 = F.event(s, 1, { ts: 1797386401000 });
  const late = F.event(s, 3, { ts: 1797000000000 }); // đồng hồ client lệch / đến rất muộn
  await L.pushEvents(c, uid, device, [e5]);
  await L.pushEvents(c, uid, device, [late, e1]);
  const rows = (await c.query('select sequence from eos.learning_events where user_id = $1 and session_id = $2 order by sequence', [uid, s])).rows;
  assert.deepEqual(rows.map((r) => r.sequence), [1, 3, 5]);
  assert.equal(Number((await c.query('select count(*) from eos.learning_sessions where user_id = $1', [uid])).rows[0].count), 0, 'chưa có phiên: liên kết mềm, không mất event');
});

test('D2: nhiều thiết bị cùng người dùng — globalSeq trùng nhau giữa thiết bị không gây xung đột; server lưu received_at', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const d2 = await L.asUser(c, uid, async (q) => (await q.query(`select eos.register_device('Máy 2','0.2.0','1.2.0') id`)).rows[0].id);
  const a = F.event(F.uuid(), 1, { globalSeq: 7 });
  const b = F.event(F.uuid(), 1, { globalSeq: 7 });
  await L.pushEvents(c, uid, device, [a]);
  await L.pushEvents(c, uid, d2, [b]);
  const rows = (await c.query('select device_id, global_seq, received_at is not null as has_received from eos.learning_events where user_id = $1 order by device_id', [uid])).rows;
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.has_received && Number(r.global_seq) === 7));
});

test('D3: lô vượt giới hạn (51 event hoặc > 1 MiB) → từ chối cả lô, không ghi gì', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  await assert.rejects(L.pushEvents(c, uid, device, Array.from({ length: 51 }, (_, i) => F.event(s, i + 1))), /eos:batch_too_large/);
  const big = Array.from({ length: 40 }, (_, i) => F.event(s, i + 1, { payload: { blob: Array.from({ length: 15 }, () => 'x'.repeat(1990)) } }));
  await assert.rejects(L.pushEvents(c, uid, device, big), /eos:batch_too_large/);
  await assert.rejects(L.pushEvents(c, uid, device, []), /eos:empty_batch/);
  assert.equal(await countEvents(uid), 0);
});
