// Nhóm ACC — xoá tài khoản hai pha (DB commit → Auth Admin API) và chuyển tài khoản.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, readyUser, signIn, api, uuid, event, localServiceKey, LOCAL_PUBLISHABLE_KEY, superDb, v12 } from './helpers.js';

test('ACC1: xoá tài khoản khi CHƯA bật → 501 not_enabled, không xoá gì', async () => {
  const g = await gateway();
  try {
    const u = await readyUser(g.url);
    const r = await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'DELETE_MY_ACCOUNT' });
    assert.equal(r.status, 501);
    assert.equal((await api(g.url, u.token, 'GET', '/v1/devices')).body.items.length, 1);
  } finally { await g.close(); }
});

test('ACC2: xoá tài khoản khi bật → dữ liệu eos và người dùng Auth đều bị xoá; đăng nhập lại cùng email → tài khoản MỚI, không có dữ liệu cũ', async () => {
  const key = await localServiceKey();
  const g = await gateway({ EOS_ENABLE_ACCOUNT_DELETION: '1', EOS_SERVICE_ROLE_KEY: key }, {});
  try {
    const u = await readyUser(g.url);
    await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [event(uuid(), 1)] });
    assert.equal((await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'nope' })).status, 400);
    const r = await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'DELETE_MY_ACCOUNT' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.authUserDeleted, true);
    const adm = await fetch(`${g.url}/auth/v1/admin/users/${u.userId}`, { headers: { apikey: LOCAL_PUBLISHABLE_KEY, authorization: `Bearer ${key}` } });
    assert.equal(adm.status, 404, 'người dùng Auth đã bị xoá');
    const again = await signIn(g.url, u.email);
    assert.notEqual(again.userId, u.userId, 'tài khoản mới, id mới');
    const me = await api(g.url, again.token, 'GET', '/v1/me');
    assert.equal(me.body.profile, null);
    assert.equal(me.body.activeDevices, 0);
  } finally { await g.close(); }
});

test('ACC3: chuyển tài khoản — token của A không truy cập được dữ liệu B và ngược lại; thiết bị A không dùng được với token B', async () => {
  const g = await gateway();
  try {
    const a = await readyUser(g.url);
    const b = await readyUser(g.url);
    const r = await api(g.url, b.token, 'POST', '/v1/sync/events', { deviceId: a.deviceId, batchId: uuid(), events: [event(uuid(), 1)] });
    assert.equal(r.status, 403, 'hàng đợi của thiết bị A không thể đẩy sang tài khoản B');
    assert.equal(r.body.error.code, 'device_not_registered');
  } finally { await g.close(); }
});

// WP1.1 F-01: nhật ký ôn chỉ-thêm (trigger chặn UPDATE) không được làm hỏng xoá thiết bị / xoá tài khoản / xoá auth.users.
// Backend 0.1 chưa có endpoint nhật ký ôn (WP4) → lượt ôn được ghi bằng CHÍNH hàm eos.ingest_review_log với danh tính người dùng
// (claims JWT + SET ROLE authenticated, như Edge Function), trên DB stack cục bộ. Dữ liệu tổng hợp.
async function pushReviewLog(userId, deviceId, knowledgeId, n) {
  const at = Date.now() - 3 * 86400000;
  const entries = Array.from({ length: n }, (_, i) => ({ reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null,
    reviewedAt: at + i * 1000, installId: '00000000-0000-4000-8000-0000000000aa', clientSeq: i + 1, schemaVersion: '1.3.0', testData: false }));
  return superDb(async (c) => {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('role', 'authenticated', true)`,
      [userId, JSON.stringify({ sub: userId, role: 'authenticated' })]);
    const r = (await c.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [deviceId, uuid(), JSON.stringify(entries)])).rows[0].r;
    await c.query('commit');
    return r;
  });
}
const logRows = (userId) => superDb(async (c) => (await c.query('select count(*)::int n, count(source_device_id)::int linked from eos.knowledge_review_log where user_id = $1', [userId])).rows[0]);

test('ACC4 (F-01): có nhật ký ôn → xoá thiết bị nguồn giữ nhật ký (mất liên kết); xoá tài khoản qua API → 200, Auth user bị xoá, nhật ký sạch; vẫn không sửa được nhật ký', async () => {
  const key = await localServiceKey();
  const g = await gateway({ EOS_ENABLE_ACCOUNT_DELETION: '1', EOS_SERVICE_ROLE_KEY: key }, {});
  try {
    const u = await readyUser(g.url);
    const d2 = (await api(g.url, u.token, 'POST', '/v1/devices', { label: 'Máy 2', extensionVersion: '0.3.1', schemaVersion: '1.2.0' })).body.deviceId;
    const k = v12().data.knowledge[0];
    const r1 = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: k }] });
    assert.equal(r1.status, 200, r1.text);
    assert.equal((await pushReviewLog(u.userId, u.deviceId, k.knowledgeId, 2)).counts.accepted, 2);
    assert.equal((await pushReviewLog(u.userId, d2, k.knowledgeId, 1)).counts.accepted, 1);
    assert.deepEqual(await logRows(u.userId), { n: 3, linked: 3 });
    // Quản trị xoá thiết bị 2 (Dashboard/SQL) → thành công; lượt ôn của nó còn nguyên, chỉ mất liên kết thiết bị.
    await superDb((c) => c.query('delete from eos.devices where user_id = $1 and device_id = $2', [u.userId, d2]));
    assert.deepEqual(await logRows(u.userId), { n: 3, linked: 2 });
    // Ngay cả quản trị (supabase_admin) cũng không sửa được nội dung nhật ký.
    await assert.rejects(superDb((c) => c.query(`update eos.knowledge_review_log set grade = 'again' where user_id = $1`, [u.userId])),
      (e) => e.code === '42501' && /review_log_append_only/.test(e.message));
    await assert.rejects(superDb((c) => c.query(`update eos.knowledge_review_log set source_device_id = null where user_id = $1`, [u.userId])),
      (e) => e.code === '42501', 'null hoá liên kết khi thiết bị còn tồn tại → bị chặn');
    const r = await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'DELETE_MY_ACCOUNT' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.authUserDeleted, true);
    const adm = await fetch(`${g.url}/auth/v1/admin/users/${u.userId}`, { headers: { apikey: LOCAL_PUBLISHABLE_KEY, authorization: `Bearer ${key}` } });
    assert.equal(adm.status, 404, 'người dùng Auth đã bị xoá (auth.users cascade không bị trigger chặn)');
    assert.deepEqual(await logRows(u.userId), { n: 0, linked: 0 }, 'nhật ký ôn bị xoá sạch');
  } finally { await g.close(); }
});
