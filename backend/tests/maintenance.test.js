// Nhóm MAINTENANCE — eos.run_maintenance trên stack cục bộ (database eos_stack, dữ liệu tổng hợp):
// chỉ service_role gọi được; dọn biên nhận lô hết hạn + bộ đếm rate limit cũ; KHÔNG đụng dữ liệu học tập;
// gửi lại một lô đã bị dọn biên nhận vẫn idempotent (event trùng → duplicates, không ghi đôi).
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, readyUser, api, uuid, event, superDb } from './helpers.js';

let g;
test.before(async () => { g = await gateway(); });
test.after(async () => { await g.close(); });

async function asRole(role, sql, params = []) {
  return superDb(async (c) => {
    await c.query('begin');
    try {
      await c.query(`set local role ${role}`);
      return await c.query(sql, params);
    } finally { await c.query('rollback'); }
  });
}

test('MT1: run_maintenance chỉ dành cho service_role (authenticated/anon/eos_api bị từ chối)', async () => {
  for (const role of ['authenticated', 'anon', 'eos_api']) {
    await assert.rejects(asRole(role, 'select eos.run_maintenance(now())'), /permission denied/, role);
  }
  const r = await asRole('service_role', 'select eos.run_maintenance(now()) as r');
  for (const k of ['rateCountersDeleted', 'syncBatchesDeleted', 'ranAt']) assert.ok(k in r.rows[0].r, k);
});

test('MT2: dọn biên nhận hết hạn, giữ biên nhận còn hạn, không xoá event; gửi lại lô đã dọn vẫn idempotent', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const oldEvents = [1, 2].map((i) => event(sid, i));
  const oldBatch = uuid();
  const freshBatch = uuid();
  assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: oldBatch, events: oldEvents })).status, 200);
  assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: freshBatch, events: [event(sid, 3)] })).status, 200);
  // Giả lập biên nhận đã quá 30 ngày (chỉ sửa mốc hết hạn của MỘT lô tổng hợp).
  await superDb((c) => c.query("update eos.sync_batches set received_at = now() - interval '31 days', expires_at = now() - interval '1 day' where batch_id = $1", [oldBatch]));
  await superDb(async (c) => {
    await c.query('begin');
    await c.query('set local role service_role');
    const r = await c.query('select eos.run_maintenance(now()) as r');
    await c.query('commit');
    assert.ok(r.rows[0].r.syncBatchesDeleted >= 1);
  });
  const left = await superDb((c) => c.query('select batch_id from eos.sync_batches where user_id = $1', [u.userId]));
  const kept = left.rows.map((x) => x.batch_id);
  assert.ok(!kept.includes(oldBatch), 'biên nhận hết hạn đã được dọn');
  assert.ok(kept.includes(freshBatch), 'biên nhận còn hạn được giữ');
  const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
  assert.equal(st.body.serverCounts.events, 3, 'dọn biên nhận không xoá dữ liệu học tập');
  // Client gửi lại lô cũ sau khi biên nhận bị dọn: không phát lại được nhưng idempotency (user_id, event_id) vẫn giữ.
  const again = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: oldBatch, events: oldEvents });
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, false);
  const ids = oldEvents.map((e) => e.eventId).sort();
  assert.deepEqual([...again.body.acked].sort(), ids, 'acked gồm cả event trùng (client đánh dấu đã đồng bộ được)');
  assert.deepEqual([...again.body.duplicates].sort(), ids);
  assert.equal(again.body.counts.accepted, 0);
  assert.equal(again.body.counts.duplicate, 2);
  const st2 = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
  assert.equal(st2.body.serverCounts.events, 3, 'không ghi đôi');
});

test('MT3: bộ đếm rate limit cũ hơn 1 ngày bị dọn, cửa sổ hiện tại được giữ', async () => {
  const oldKey = 'mt3-old-' + uuid();
  const newKey = 'mt3-new-' + uuid();
  await superDb(async (c) => {
    await c.query("insert into eos.api_rate_counters (bucket_key, window_start, hits) values ($1, now() - interval '2 days', 5), ($2, now(), 1)", [oldKey, newKey]);
    await c.query('begin');
    await c.query('set local role service_role');
    const r = await c.query('select eos.run_maintenance(now()) as r');
    await c.query('commit');
    assert.ok(r.rows[0].r.rateCountersDeleted >= 1);
    const keys = (await c.query('select bucket_key from eos.api_rate_counters where bucket_key = any($1)', [[oldKey, newKey]])).rows.map((x) => x.bucket_key);
    assert.deepEqual(keys, [newKey]);
    await c.query('delete from eos.api_rate_counters where bucket_key = $1', [newKey]);
  });
});
