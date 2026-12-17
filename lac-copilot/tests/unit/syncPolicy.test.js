'use strict';
/* v0.3.0 — SyncPolicy: điều kiện đủ để gửi lên máy chủ (thuần, không I/O). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadAll } = require('../helpers/env.js');

const P = loadAll().SyncPolicy;
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ctx = (over = {}) => ({
  accountId: A,
  windows: [{ accountId: A, scope: 'activity', from: 100, to: 200 }, { accountId: B, scope: 'activity', from: 300, to: null }, { accountId: A, scope: 'knowledge', from: 150, to: null }],
  includeHistory: false, generationCutoff: null, consent: { activity: true, knowledge: true }, ...over,
});

test('HEARTBEAT luôn bị loại (DB-009) — kể cả khi bật lịch sử', () => {
  assert.deepEqual(P.eventDecision(ctx({ includeHistory: true }), { eventType: 'HEARTBEAT', createdAt: 150 }), { eligible: false, reason: 'ephemeral_event' });
  assert.equal(P.eventDecision(ctx(), { eventType: 'QUESTION_ANSWERED', createdAt: 150 }).eligible, true);
});

test('cửa sổ theo tài khoản + loại đồng ý; biên đóng tính cả mốc đóng', () => {
  const c = ctx();
  assert.equal(P.windowDecision(c, 'event', 100).eligible, true, 'mốc mở');
  assert.equal(P.windowDecision(c, 'event', 200).eligible, true, 'mốc đóng (cùng mili-giây đăng xuất) vẫn thuộc A');
  assert.equal(P.windowDecision(c, 'event', 250).reason, 'local_history');
  assert.equal(P.windowDecision(c, 'event', 350).reason, 'other_account');
  assert.equal(P.windowDecision(ctx({ includeHistory: true }), 'event', 350).reason, 'other_account', 'lịch sử KHÔNG gồm dữ liệu tài khoản khác');
  assert.equal(P.windowDecision(ctx({ includeHistory: true }), 'event', 250).eligible, true);
  assert.equal(P.windowDecision(c, 'note', 120).reason, 'local_history', 'ghi chú trước khi bật đồng bộ kiến thức');
  assert.equal(P.windowDecision(c, 'note', 160).eligible, true);
  assert.equal(P.windowDecision(ctx({ consent: { activity: true, knowledge: false } }), 'note', 160).reason, 'no_consent');
  assert.equal(P.windowDecision(ctx({ accountId: null }), 'event', 150).reason, 'no_account');
  assert.equal(P.windowDecision(c, 'event', undefined).reason, 'no_timestamp');
});

test('mốc xoá máy chủ (EOS10) chặn cả khi đã biết trên máy chủ và khi bật lịch sử', () => {
  const c = ctx({ includeHistory: true, generationCutoff: 180 });
  assert.equal(P.windowDecision(c, 'event', 150).reason, 'before_server_deletion');
  assert.equal(P.windowDecision(c, 'knowledge', 150, { knownToAccount: true }).reason, 'before_server_deletion');
  assert.equal(P.windowDecision(c, 'event', 190).eligible, true);
});

test('bản ghi đã có trên máy chủ của chính tài khoản → sửa tiếp vẫn được gửi', () => {
  assert.equal(P.windowDecision(ctx(), 'knowledge', 50, { knownToAccount: true }).eligible, true);
  assert.equal(P.windowDecision(ctx({ consent: { activity: true, knowledge: false } }), 'knowledge', 50, { knownToAccount: true }).reason, 'no_consent');
});

test('phiên ACTIVE chỉ gửi khi đứng yên ≥ 10 phút; trường chỉ-trên-máy không gửi', () => {
  const s = { sessionId: 's', status: 'ACTIVE', createdAt: 150, updatedAt: 160, tabIds: [1], lastTabId: 1, nextSequence: 9 };
  assert.equal(P.entityDecision(ctx(), 'session', s, 160 + 60000).reason, 'session_active');
  assert.equal(P.entityDecision(ctx(), 'session', s, 160 + 10 * 60000).eligible, true);
  const w = P.toWire('session', s);
  assert.ok(!('tabIds' in w) && !('lastTabId' in w));
  assert.equal(w.nextSequence, 9, 'nextSequence là trường BẮT BUỘC của schema phiên → luôn gửi');
  assert.ok('tabIds' in s, 'không sửa bản ghi gốc');
});

test('event lên đường truyền: syncStatus cố định "pending", idempotencyKey = eventId, bỏ sổ sách đồng bộ', () => {
  const e = { eventId: 'e1', eventType: 'X', syncStatus: 'failed', syncAttempts: 3, nextAttemptAt: 9, lastSyncError: 'x', attemptId: 'b', inflightAt: 1, idempotencyKey: 'old' };
  const w = P.eventToWire(e);
  assert.equal(w.syncStatus, 'pending');
  assert.equal(w.idempotencyKey, 'e1');
  for (const k of ['syncAttempts', 'nextAttemptAt', 'lastSyncError', 'attemptId', 'inflightAt']) assert.ok(!(k in w));
  assert.equal(JSON.stringify(P.eventToWire({ ...e, syncAttempts: 7 })), JSON.stringify(w), 'payload ổn định qua các lần thử');
});

test('băm chuẩn tắc không phụ thuộc thứ tự khoá; đóng gói lô theo số mục và byte', () => {
  assert.equal(P.hash({ a: 1, b: [1, { c: 2, d: 3 }] }), P.hash({ b: [1, { d: 3, c: 2 }], a: 1 }));
  assert.notEqual(P.hash({ a: 1 }), P.hash({ a: 2 }));
  const items = Array.from({ length: 60 }, (_, i) => ({ i }));
  assert.equal(P.packBatch(items).batch.length, 50);
  const fat = Array.from({ length: 30 }, () => ({ t: 'x'.repeat(60000) }));
  const r = P.packBatch(fat);
  assert.ok(r.bytes <= P.LIMITS.maxBatchBytes);
  assert.equal(r.batch.length, 17);
});
