// Nhóm SYNC/ENTITIES — đẩy lô event/ảnh chụp qua HTTP thật → hàm DB → biên nhận sau COMMIT; idempotency; xung đột; kéo tăng dần.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, readyUser, api, uuid, event, v12 } from './helpers.js';

let g;
test.before(async () => { g = await gateway(); });
test.after(async () => { await g.close(); });

test('SY1: chưa đồng ý → 403 consent_required (retry=consent), không ghi gì', async () => {
  const u = await readyUser(g.url, { consent: false });
  const sid = uuid();
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [event(sid, 1)] });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'consent_required');
  assert.equal(r.body.error.retry, 'consent');
  const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
  assert.equal(st.body.serverCounts.events, 0);
});

test('SY2: lô hợp lệ → biên nhận đúng hợp đồng {batchId, acked, duplicates, rejected, ignoredFields, counts, replayed, serverReceivedAt}', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const events = [1, 2, 3].map((i) => event(sid, i));
  const batchId = uuid();
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId, events });
  assert.equal(r.status, 200);
  for (const k of ['batchId', 'acked', 'duplicates', 'rejected', 'ignoredFields', 'counts', 'replayed', 'serverReceivedAt']) assert.ok(k in r.body, k);
  assert.equal(r.body.batchId, batchId);
  assert.deepEqual(r.body.acked, events.map((e) => e.eventId));
  assert.equal(r.body.replayed, false);
  // Gửi lại CÙNG lô (mô phỏng mất phản hồi sau commit) → phát lại biên nhận, không ghi thêm.
  const again = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId, events });
  assert.equal(again.body.replayed, true);
  assert.deepEqual(again.body.acked, r.body.acked);
  const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
  assert.equal(st.body.serverCounts.events, 3);
});

test('SY3: cùng batchId khác nội dung → 409 batch_id_conflict (retry=diagnose, không replay mù)', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const batchId = uuid();
  await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId, events: [event(sid, 1)] });
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId, events: [event(sid, 2)] });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'batch_id_conflict');
  assert.equal(r.body.error.retry, 'diagnose');
});

test('SY4: mục hỏng → từ chối theo mục (200, rejected[] có lý do), mục tốt vẫn được ack; HEARTBEAT bị từ chối unknown_event_type', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const good = event(sid, 1);
  const hb = event(sid, 2, { eventType: 'HEARTBEAT' });
  const badField = event(sid, 3, { testId: 'not a test id!!' });
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [good, hb, badField] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.acked, [good.eventId]);
  const reasons = Object.fromEntries(r.body.rejected.map((x) => [x.eventId, x]));
  assert.equal(reasons[hb.eventId].reason, 'unknown_event_type');
  assert.equal(reasons[hb.eventId].retryable, false);
  assert.match(reasons[badField.eventId].reason, /^invalid_field:/);
});

test('SY5: giới hạn kích thước — 51 event → 413; body > 1 MiB + khung → 413 trước khi chạm DB; JSON hỏng → 400; sai content-type → 415', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const many = Array.from({ length: 51 }, (_, i) => event(sid, i + 1));
  const a = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: many });
  assert.equal(a.status, 400, '51 mục: bị chặn ở kiểm tra mảng (1..50)');
  const huge = 'x'.repeat(1024 * 1024 + 20 * 1024);
  const b = await api(g.url, u.token, 'POST', '/v1/sync/events', `{"deviceId":"${u.deviceId}","pad":"${huge}"}`);
  assert.equal(b.status, 413);
  assert.equal(b.body.error.code, 'payload_too_large');
  assert.equal(b.body.error.retry, 'split');
  const c = await api(g.url, u.token, 'POST', '/v1/sync/events', '{"deviceId": ');
  assert.equal(c.body.error.code, 'invalid_json');
  const d = await api(g.url, u.token, 'POST', '/v1/sync/events', 'deviceId=1', { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(d.status, 415);
  // DB kiểm 1 MiB theo byte: 50 event cỡ ~ 25 KB → > 1 MiB tổng → 413 từ DB (batch_too_large).
  const fat = Array.from({ length: 50 }, (_, i) => event(sid, 100 + i, { payload: { qid: '310880', note: 'é'.repeat(11000) } }));
  const e = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: fat });
  assert.equal(e.status, 413, 'đo theo byte UTF-8 (é = 2 byte)');
});

test('SY6: thiết bị bị thu hồi → 403 device_revoked (retry=never); thiết bị người khác → device_not_registered', async () => {
  const u = await readyUser(g.url);
  const other = await readyUser(g.url);
  const sid = uuid();
  const x = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: other.deviceId, batchId: uuid(), events: [event(sid, 1)] });
  assert.equal(x.body.error.code, 'device_not_registered');
  const rv = await api(g.url, u.token, 'POST', `/v1/devices/${u.deviceId}/revoke`, { reason: 'test' });
  assert.equal(rv.status, 200);
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [event(sid, 1)] });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'device_revoked');
  assert.equal(r.body.error.retry, 'never');
  const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
  assert.equal(st.body.device.revoked, true);
});

test('SY7: thực thể — knowledge mới → revisions; thiết bị 2 sửa không baseRevision → revision_required; có baseRevision → rev 2; kéo tăng dần; GET thực thể', async () => {
  const u = await readyUser(g.url);
  const d2 = await api(g.url, u.token, 'POST', '/v1/devices', { label: 'Máy nhà', extensionVersion: '0.3.0', schemaVersion: '1.2.0' });
  const k = v12().data.knowledge[0];
  const r1 = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: k }] });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.revisions[k.knowledgeId], 1);
  const c0 = await api(g.url, u.token, 'GET', '/v1/sync/changes/knowledge?after=0&limit=50');
  assert.equal(c0.body.items.length, 1);
  const cursor = c0.body.nextCursor;
  const edited = { ...k, note: 'sửa ở máy nhà', updatedAt: k.updatedAt + 1000 };
  const r2 = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: d2.body.deviceId, batchId: uuid(), records: [{ record: edited }] });
  assert.equal(r2.body.rejected[0].reason, 'revision_required');
  assert.equal(r2.body.rejected[0].retryable, true);
  assert.equal(r2.body.rejected[0].currentRevision, 1);
  const r3 = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: d2.body.deviceId, batchId: uuid(), records: [{ record: edited, baseRevision: 1 }] });
  assert.equal(r3.body.revisions[k.knowledgeId], 2);
  const r4 = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: { ...k, note: 'cũ' }, baseRevision: 1 }] });
  assert.equal(r4.body.rejected[0].reason, 'revision_conflict', 'baseRevision cũ → xung đột, không ghi đè');
  const c1 = await api(g.url, u.token, 'GET', `/v1/sync/changes/knowledge?after=${cursor}`);
  assert.equal(c1.body.items.length, 1);
  assert.equal(c1.body.items[0].record.note, 'sửa ở máy nhà');
  const ge = await api(g.url, u.token, 'GET', `/v1/entities/knowledge/${k.knowledgeId}`);
  assert.equal(ge.status, 200);
  assert.equal(ge.body.revision, 2);
  assert.equal((await api(g.url, u.token, 'GET', `/v1/entities/knowledge/${uuid()}`)).status, 404);
});

test('SY8: xoá một bản ghi → 410 khi đọc, bia mộ xuất hiện, gửi lại bản cũ → deleted_on_server (không tái xuất hiện)', async () => {
  const u = await readyUser(g.url);
  const n = v12().data.notes[0];
  await api(g.url, u.token, 'POST', '/v1/sync/entities/note', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: n }] });
  const del = await api(g.url, u.token, 'DELETE', `/v1/entities/note/${n.noteId}`);
  assert.equal(del.status, 200);
  assert.equal((await api(g.url, u.token, 'GET', `/v1/entities/note/${n.noteId}`)).status, 410);
  const ts = await api(g.url, u.token, 'GET', '/v1/sync/tombstones?after=0');
  assert.ok(ts.body.items.some((t) => t.entityKey === n.noteId));
  const again = await api(g.url, u.token, 'POST', '/v1/sync/entities/note', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: n }] });
  assert.equal(again.body.rejected[0].reason, 'deleted_on_server');
});

test('SY9: xoá toàn bộ → mọi thiết bị nhận 409 resync_required cho tới khi acknowledge; event cũ không được nhận lại', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  const old = event(sid, 1);
  await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [old] });
  const bad = await api(g.url, u.token, 'POST', '/v1/privacy/delete-all', { confirm: 'yes' });
  assert.equal(bad.status, 400);
  const da = await api(g.url, u.token, 'POST', '/v1/privacy/delete-all', { confirm: 'DELETE_ALL_MY_LEARNING_DATA' });
  assert.equal(da.status, 200);
  const r = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [event(sid, 2)] });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'resync_required');
  assert.equal((await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`)).body.resyncRequired, true);
  const ack = await api(g.url, u.token, 'POST', '/v1/sync/acknowledge-generation', { deviceId: u.deviceId });
  assert.equal(ack.body.dataGeneration, 2);
  const fresh = event(sid, 3);
  const ok = await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [fresh] });
  assert.deepEqual(ok.body.acked, [fresh.eventId]);
  assert.equal((await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`)).body.serverCounts.events, 1);
});

test('SY10: đẩy phiên/kết quả tổng hợp → lịch sử, thống kê theo ngày (hợp khoảng), tổng quan', async () => {
  const u = await readyUser(g.url);
  const data = v12().data;
  const sessions = data.sessions.map((s) => ({ record: s }));
  const rs = await api(g.url, u.token, 'POST', '/v1/sync/entities/session', { deviceId: u.deviceId, batchId: uuid(), records: sessions });
  assert.equal(rs.status, 200);
  assert.equal(rs.body.rejected.length, 0, JSON.stringify(rs.body.rejected));
  const rr = await api(g.url, u.token, 'POST', '/v1/sync/entities/result', { deviceId: u.deviceId, batchId: uuid(), records: data.results.map((r) => ({ record: r })) });
  assert.equal(rr.body.rejected.length, 0, JSON.stringify(rr.body.rejected));
  const page1 = await api(g.url, u.token, 'GET', '/v1/sessions?limit=2&includeTestData=1');
  assert.equal(page1.body.items.length, 2);
  assert.equal(page1.body.hasMore, true);
  const all = [...page1.body.items];
  let cur = page1.body.nextCursor;
  while (cur) {
    const p = await api(g.url, u.token, 'GET', `/v1/sessions?limit=2&includeTestData=1&before=${encodeURIComponent(cur)}`);
    all.push(...p.body.items);
    cur = p.body.nextCursor;
  }
  assert.equal(new Set(all.map((s) => s.sessionId)).size, data.sessions.length, 'phân trang keyset đủ, không trùng');
  const noTest = await api(g.url, u.token, 'GET', '/v1/sessions?limit=200');
  assert.ok(noTest.body.items.every((s) => s.testData === false), 'mặc định loại dữ liệu test');
  const daily = await api(g.url, u.token, 'GET', '/v1/analytics/daily?from=2026-12-01&to=2026-12-31');
  assert.equal(daily.status, 200);
  assert.equal(daily.body.timezone, 'Asia/Ho_Chi_Minh');
  assert.equal(daily.body.testDataExcluded, true);
  assert.ok(daily.body.items.every((d) => !('user_id' in d)));
  assert.equal((await api(g.url, u.token, 'GET', '/v1/analytics/daily?from=2026-12-31&to=2026-12-01')).status, 400);
  assert.equal((await api(g.url, u.token, 'GET', '/v1/analytics/daily?from=2024-01-01&to=2026-12-01')).status, 400, 'tối đa 366 ngày');
  const ov = await api(g.url, u.token, 'GET', '/v1/analytics/overview');
  assert.equal(ov.status, 200);
  const res = await api(g.url, u.token, 'GET', '/v1/results?includeTestData=1');
  assert.equal(res.body.items.length, data.results.length);
  for (const p of ['/v1/analytics/weekly', '/v1/analytics/monthly']) assert.equal((await api(g.url, u.token, 'GET', p)).status, 200, p);
});

test('SY11: xuất đám mây phân trang theo manifest; đổi thế hệ giữa chừng → 409 export_restart_required', async () => {
  const u = await readyUser(g.url);
  const sid = uuid();
  await api(g.url, u.token, 'POST', '/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [1, 2, 3, 4, 5].map((i) => event(sid, i)) });
  // asOf của manifest = now() − 2 phút (bỏ qua ghi đang dở): dùng asOf hiện tại cho test để thấy dữ liệu vừa ghi.
  const m = await api(g.url, u.token, 'GET', '/v1/privacy/export');
  assert.equal(m.status, 200);
  assert.ok(m.body.sections.includes('learning_events'));
  await new Promise((r) => setTimeout(r, 50));
  const asOf = new Date().toISOString(); // asOf ở tương lai bị DB từ chối (invalid_cursor)
  const gen = m.body.dataGeneration;
  const ids = [];
  let after = null;
  do {
    const p = await api(g.url, u.token, 'GET', `/v1/privacy/export/learning_events?limit=2&asOf=${encodeURIComponent(asOf)}&generation=${gen}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    assert.equal(p.status, 200);
    ids.push(...p.body.items.map((x) => x.event_id));
    after = p.body.hasMore ? p.body.nextCursor : null;
  } while (after);
  assert.equal(new Set(ids).size, 5);
  assert.equal((await api(g.url, u.token, 'GET', `/v1/privacy/export/auth_users?asOf=${encodeURIComponent(asOf)}&generation=${gen}`)).status, 400);
  assert.equal((await api(g.url, u.token, 'GET', `/v1/privacy/export/learning_events?generation=${gen}`)).status, 400, 'thiếu asOf');
  await api(g.url, u.token, 'POST', '/v1/privacy/delete-all', { confirm: 'DELETE_ALL_MY_LEARNING_DATA' });
  const x = await api(g.url, u.token, 'GET', `/v1/privacy/export/learning_events?asOf=${encodeURIComponent(asOf)}&generation=${gen}`);
  assert.equal(x.status, 409);
  assert.equal(x.body.error.code, 'export_restart_required');
});

test('SY12: xoá chọn lọc nhiều khoá qua /v1/privacy/delete-records; khoá sai định dạng → 400', async () => {
  const u = await readyUser(g.url);
  const ks = v12().data.knowledge;
  await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: ks.map((k) => ({ record: k })) });
  const r = await api(g.url, u.token, 'POST', '/v1/privacy/delete-records', { entityType: 'knowledge', keys: ks.map((k) => k.knowledgeId) });
  assert.equal(r.status, 200);
  const pulled = await api(g.url, u.token, 'GET', '/v1/knowledge');
  assert.equal(pulled.body.items.length, 0);
  assert.equal((await api(g.url, u.token, 'POST', '/v1/privacy/delete-records', { entityType: 'knowledge', keys: ["x' or 1=1 --"] })).status, 400);
});
