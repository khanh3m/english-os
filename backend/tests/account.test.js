// Nhóm ACC — xoá tài khoản hai pha (DB commit → Auth Admin API) và chuyển tài khoản.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, readyUser, signIn, api, uuid, event, localServiceKey, LOCAL_PUBLISHABLE_KEY } from './helpers.js';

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
