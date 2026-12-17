// Nhóm ISO — cách ly giữa người dùng qua HTTP và cách ly danh tính trên kết nối dùng chung của pool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../supabase/functions/_shared/eos/db.js';
import { gateway, readyUser, api, uuid, event, v12, readStackEnv } from './helpers.js';

let g;
test.before(async () => { g = await gateway(); });
test.after(async () => { await g.close(); });

test('ISO1: B không đọc/sửa/xoá được dữ liệu của A qua bất kỳ route nào', async () => {
  const a = await readyUser(g.url);
  const b = await readyUser(g.url);
  const d = v12().data;
  const k = d.knowledge[0];
  await api(g.url, a.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: a.deviceId, batchId: uuid(), records: [{ record: k }] });
  await api(g.url, a.token, 'POST', '/v1/sync/entities/session', { deviceId: a.deviceId, batchId: uuid(), records: d.sessions.map((s) => ({ record: s })) });
  await api(g.url, a.token, 'POST', '/v1/sync/events', { deviceId: a.deviceId, batchId: uuid(), events: [event(uuid(), 1)] });
  assert.equal((await api(g.url, b.token, 'GET', `/v1/entities/knowledge/${k.knowledgeId}`)).status, 404);
  assert.equal((await api(g.url, b.token, 'GET', '/v1/sync/changes/knowledge')).body.items.length, 0);
  assert.equal((await api(g.url, b.token, 'GET', '/v1/sessions?includeTestData=1')).body.items.length, 0);
  assert.equal((await api(g.url, b.token, 'GET', '/v1/devices')).body.items.length, 1, 'chỉ thấy thiết bị của mình');
  assert.equal((await api(g.url, b.token, 'GET', '/v1/privacy/export')).body.counts.learning_events, 0);
  const st = await api(g.url, b.token, 'GET', `/v1/sync/status?deviceId=${a.deviceId}`);
  assert.equal(st.body.device, null, 'thiết bị của A không hiện với B');
  assert.equal(st.body.serverCounts.events, 0, 'số đếm là của B');
  assert.equal((await api(g.url, b.token, 'POST', `/v1/devices/${a.deviceId}/revoke`, {})).status, 403);
  await api(g.url, b.token, 'DELETE', `/v1/entities/knowledge/${k.knowledgeId}`);
  assert.equal((await api(g.url, a.token, 'GET', `/v1/entities/knowledge/${k.knowledgeId}`)).status, 200, 'xoá của B không chạm dữ liệu A');
  // B dùng batchId của A: không đụng biên nhận của A (khoá theo người dùng).
  const shared = uuid();
  const ra = await api(g.url, a.token, 'POST', '/v1/sync/events', { deviceId: a.deviceId, batchId: shared, events: [event(uuid(), 1)] });
  const rb = await api(g.url, b.token, 'POST', '/v1/sync/events', { deviceId: b.deviceId, batchId: shared, events: [event(uuid(), 1)] });
  assert.equal(ra.body.replayed, false);
  assert.equal(rb.body.replayed, false);
});

test('ISO2: pool 1 kết nối, xen kẽ A/B — sau mỗi giao dịch kết nối không còn vai trò/claims; lỗi giữa chừng cũng sạch', async () => {
  const db = createDb({ connectionString: readStackEnv().EOS_DB_URL, max: 1 });
  try {
    const A = { sub: uuid(), role: 'authenticated' };
    const B = { sub: uuid(), role: 'authenticated' };
    for (const who of [A, B, A, B]) {
      const r = await db.withUser(who, async (q) => (await q('select auth.uid()::text as uid, current_user as cu')).rows[0]);
      assert.equal(r.uid, who.sub);
      assert.equal(r.cu, 'authenticated');
      const c = await db.pool.connect();
      try {
        const s = (await c.query(`select current_user as cu, coalesce(current_setting('request.jwt.claims', true), '') as claims,
                                  coalesce(current_setting('request.jwt.claim.sub', true), '') as sub`)).rows[0];
        assert.equal(s.cu, 'eos_api_local', 'vai trò trở về vai trò đăng nhập');
        assert.equal(s.claims, '');
        assert.equal(s.sub, '');
        assert.equal((await c.query(`select has_schema_privilege('eos', 'usage') as p`)).rows[0].p, false, 'NOINHERIT: không có quyền vào schema eos khi chưa SET ROLE');
      } finally { c.release(); }
    }
    await assert.rejects(db.withUser(A, async (q) => { await q('select 1/0'); }));
    const after = await db.withUser(B, async (q) => (await q('select auth.uid()::text as uid')).rows[0].uid);
    assert.equal(after, B.sub, 'sau lỗi + rollback, giao dịch kế tiếp mang đúng danh tính mới');
    await assert.rejects(db.withUser(A, async (q) => { await q("select pg_sleep(2)"); }, { timeoutMs: 1000 }), (e) => e.code === '57014', 'statement_timeout cục bộ');
  } finally { await db.end(); }
});

test('ISO3: chạy song song 20 request xen kẽ hai người dùng → mỗi phản hồi /v1/me đúng chủ', async () => {
  const a = await readyUser(g.url, { consent: false });
  const b = await readyUser(g.url, { consent: false });
  const calls = Array.from({ length: 20 }, (_, i) => (i % 2 ? b : a));
  const res = await Promise.all(calls.map((u) => api(g.url, u.token, 'GET', '/v1/me')));
  res.forEach((r, i) => assert.equal(r.body.userId, calls[i].userId));
});
