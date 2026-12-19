// Nhóm W12 — WP1.2 D3: xoá tài khoản tiếp tục được sau lỗi từng phần (IDA-05-001), tổng quan loại dữ liệu thử nghiệm (IDA-05-003),
// ranh giới tin cậy proxy cho bộ giới hạn theo IP (IDA-05-004), xuất cho tài khoản mới (IDA-05-005), serverTime cho EOS10 (IDA-05-002).
// Stack cục bộ, dữ liệu tổng hợp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, readyUser, signIn, api, uuid, localServiceKey, LOCAL_PUBLISHABLE_KEY, superDb } from './helpers.js';
import { clientIp, resolveClientIpConfig } from '../supabase/functions/_shared/eos/app.js';

const T = Date.UTC(2026, 11, 16, 2, 0, 0);

test('W12-1 (IDA-05-001): bước xoá Auth lỗi lần 1 → 503; thử lại → bước DB chạy lại an toàn (alreadyDeleted), Auth được xoá, 200', async () => {
  const key = await localServiceKey();
  let adminCalls = 0;
  let failNext = true;
  const fetchImpl = async (url, init) => {
    if (String(url).includes('/auth/v1/admin/users/')) {
      adminCalls++;
      if (failNext) { failNext = false; throw new Error('mô phỏng Auth Admin API tạm thời lỗi'); }
    }
    return fetch(url, init);
  };
  const g = await gateway({ EOS_ENABLE_ACCOUNT_DELETION: '1', EOS_SERVICE_ROLE_KEY: key }, { fetchImpl });
  try {
    const u = await readyUser(g.url);
    const r1 = await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'DELETE_MY_ACCOUNT' });
    assert.equal(r1.status, 503, r1.text);
    assert.equal(r1.body.error.code, 'account_deletion_incomplete');
    const r2 = await api(g.url, u.token, 'POST', '/v1/privacy/delete-account', { confirm: 'DELETE_MY_ACCOUNT' });
    assert.equal(r2.status, 200, `thử lại phải hoàn tất (trước: 500 sqlstate 23503) — ${r2.text}`);
    assert.equal(r2.body.authUserDeleted, true);
    assert.equal(r2.body.data.alreadyDeleted, true);
    assert.equal(adminCalls, 2, 'bước 2 (xoá Auth) được gọi lại khi thử lại');
    const adm = await fetch(`${g.url}/auth/v1/admin/users/${u.userId}`, { headers: { apikey: LOCAL_PUBLISHABLE_KEY, authorization: `Bearer ${key}` } });
    assert.equal(adm.status, 404, 'người dùng Auth đã bị xoá');
    const left = await superDb(async (c) => (await c.query(`select
        (select count(*)::int from eos.profiles where user_id = $1) p,
        (select count(*)::int from eos.api_rate_counters where bucket_key like $1 || ':%') rc,
        (select count(*)::int from eos.privacy_requests where request_type = 'delete_account' and user_id = $1) linked`, [u.userId])).rows[0]);
    assert.deepEqual(left, { p: 0, rc: 0, linked: 0 }, 'không còn hồ sơ, bộ đếm hay yêu cầu gắn user_id');
  } finally { await g.close(); }
});

test('W12-2 (IDA-05-003): /v1/analytics/overview không đếm bản ghi testData hoặc thuộc phiên testData (testDataExcluded = true là đúng)', async () => {
  const g = await gateway();
  try {
    const u = await readyUser(g.url);
    const push = (type, records) => api(g.url, u.token, 'POST', `/v1/sync/entities/${type}`, { deviceId: u.deviceId, batchId: uuid(), records: records.map((record) => ({ record })) });
    const testSession = uuid();
    const realSession = uuid();
    const session = (id, testData) => ({ sessionId: id, kind: 'EXAM', status: 'ENDED', startKind: 'NEW', schemaVersion: '1.2.0', selectorVersion: 's4-w12',
      createdAt: T, updatedAt: T + 1000, startedAt: T, lastSeenAt: T + 1000, endedAt: T + 1000, testId: '900001', instances: {}, tabIds: [1], lastTabId: 1,
      reloadCount: 0, concurrentWith: [], linkCandidates: [], resultCandidates: [], study4RestoreUsed: false, resultId: null, resultSummary: null,
      reviewPages: [], nextSequence: 1, eventCount: 0, testData, ...(testData ? { testDataReason: 'user_flagged' } : {}),
      time: { wallClockMs: 1000, visibleMs: 1000, hiddenMs: 0, interactionMs: 1000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1000, suspendedMs: 0, isEstimate: true } });
    const sr = await push('session', [session(testSession, true), session(realSession, false)]);
    assert.equal(sr.body.counts?.accepted, 2, sr.text);
    const kn = (title, testData) => ({ knowledgeId: uuid(), type: 'vocabulary', title, fields: { phrase: title }, note: '', tags: [], errorCategory: null,
      mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData, createdAt: T, updatedAt: T, schemaVersion: '1.2.0' });
    assert.equal((await push('knowledge', [kn('chỉ thử nghiệm', true), kn('học thật', false)])).body.counts.accepted, 2);
    const note = (sessionId, testData) => ({ noteId: uuid(), sessionId, scope: 'session', text: 'ghi chú tổng hợp', createdAt: T, updatedAt: T, testData });
    assert.equal((await push('note', [note(realSession, true), note(testSession, false), note(realSession, false)])).body.counts.accepted, 3);
    const ri = (id, sessionId) => ({ reviewItemId: id, sessionId, status: 'todo', errorCategory: 'GRAMMAR', createdAt: T, updatedAt: T });
    assert.equal((await push('review_item', [ri('900001:q1', testSession), ri('900001:q2', realSession)])).body.counts.accepted, 2);
    const r = await api(g.url, u.token, 'GET', '/v1/analytics/overview');
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.testDataExcluded, true);
    assert.deepEqual(r.body.counts, { knowledge: 1, reviewItems: 1, notes: 1 }, 'chỉ đếm bản ghi thật (trước: 2 / 2 / 3)');
  } finally { await g.close(); }
});

test('W12-3 (IDA-05-004): X-Forwarded-For đổi phần bên trái không né được giới hạn theo IP; hop bên phải (do proxy ghi) bị chặn ở lần 6', async () => {
  const g = await gateway({ EOS_RATE_IP_LIMIT: '5' });
  try {
    const statuses = [];
    for (let i = 0; i < 8; i++) {
      const r = await api(g.url, null, 'GET', '/health', undefined, { 'x-forwarded-for': `203.0.113.${i + 1}, 198.51.100.10` });
      statuses.push(r.status);
    }
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429, 429], 'trước: 8/8 = 200 vì lấy phần tử ngoài cùng bên trái');
  } finally { await g.close(); }
});

test('W12-4 (IDA-05-004): clientIp — nguồn cấu hình rõ, hop thứ N từ bên phải, giá trị lạ → unknown; cấu hình sai bị từ chối', () => {
  const req = (h) => ({ headers: new Headers(h) });
  const xff = { 'x-forwarded-for': '6.6.6.6, 10.0.0.1, 198.51.100.10', 'x-real-ip': '7.7.7.7', 'cf-connecting-ip': '8.8.8.8' };
  assert.equal(clientIp(req(xff), resolveClientIpConfig({})), '198.51.100.10', 'mặc định: hop phải nhất');
  assert.equal(clientIp(req(xff), resolveClientIpConfig({ trustedProxyHops: 2 })), '10.0.0.1');
  assert.equal(clientIp(req(xff), resolveClientIpConfig({ trustedProxyHops: 5 })), 'unknown', 'ít hop hơn số proxy tin cậy');
  assert.equal(clientIp(req(xff), resolveClientIpConfig({ clientIpSource: 'x-real-ip' })), '7.7.7.7');
  assert.equal(clientIp(req(xff), resolveClientIpConfig({ clientIpSource: 'cf-connecting-ip' })), '8.8.8.8');
  assert.equal(clientIp(req(xff), resolveClientIpConfig({ trustForwardedFor: false })), 'unknown');
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1, <script>' }), resolveClientIpConfig({})), 'unknown');
  assert.equal(clientIp(req({}), resolveClientIpConfig({})), 'unknown');
  assert.throws(() => resolveClientIpConfig({ clientIpSource: 'leftmost' }));
  assert.throws(() => resolveClientIpConfig({ trustedProxyHops: 0 }));
});

test('W12-5 (IDA-05-005): tài khoản mới (chưa có hồ sơ) — manifest dataGeneration 0 → trang xuất generation=0 trả 200, rỗng', async () => {
  const g = await gateway();
  try {
    const u = await signIn(g.url);
    const m = await api(g.url, u.token, 'GET', '/v1/privacy/export');
    assert.equal(m.status, 200, m.text);
    assert.equal(m.body.dataGeneration, 0);
    const r = await api(g.url, u.token, 'GET', `/v1/privacy/export/profile?asOf=${encodeURIComponent(m.body.asOf)}&generation=0`);
    assert.equal(r.status, 200, `trước: 400 field=generation reason=range — ${r.text}`);
    assert.deepEqual(r.body.items || r.body.rows || [], []);
    const neg = await api(g.url, u.token, 'GET', `/v1/privacy/export/profile?asOf=${encodeURIComponent(m.body.asOf)}&generation=-1`);
    assert.equal(neg.status, 400, 'số âm vẫn bị từ chối');
  } finally { await g.close(); }
});

test('W12-6 (IDA-05-002): GET /v1/me trả serverTime (ISO, lệch < 5 s) để extension đo lệch đồng hồ', async () => {
  const g = await gateway();
  try {
    const u = await signIn(g.url);
    const r = await api(g.url, u.token, 'GET', '/v1/me');
    assert.equal(r.status, 200);
    assert.match(r.body.serverTime, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Math.abs(Date.parse(r.body.serverTime) - Date.now()) < 5000);
  } finally { await g.close(); }
});
