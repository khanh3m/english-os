'use strict';
/* Nhóm I — Tương thích hợp đồng dữ liệu: 1.0.x / 1.1.x / 1.2.x, 1.x tương lai, major không tương thích, sai định dạng,
 * quá cỡ, trường nhạy cảm lồng nhau. Fixture: bản xuất thật của test extension (1.0.0, 1.1.0) + bản 1.2.0 sinh bằng mã extension. */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

let c;
test.before(async () => { c = await L.connect(); });
test.after(async () => { await c.end(); });

const TYPES = [['session', 'sessions'], ['result', 'results'], ['note', 'notes'], ['review_item', 'reviewItems'], ['knowledge', 'knowledge']];

async function ingestBundle(b) {
  const { uid, device } = await L.syncReadyUser(c);
  const out = { uid, events: await L.pushEvents(c, uid, device, b.data.events) };
  for (const [t, k] of TYPES) if ((b.data[k] || []).length) out[t] = await L.pushEntities(c, uid, device, t, L.wrap(b.data[k]));
  return out;
}
async function counts(uid) {
  const q = async (t) => Number((await c.query(`select count(*) from eos.${t} where user_id = $1`, [uid])).rows[0].count);
  return { events: await q('learning_events'), sessions: await q('learning_sessions'), results: await q('exam_results'),
           notes: await q('learning_notes'), reviewItems: await q('review_items'), knowledge: await q('knowledge_entries') };
}
const reasonOf = (r) => (r.rejected[0] || {}).reason;

for (const [label, load] of [['1.0.0 (v0.1.0 legacy)', F.legacy], ['1.1.0 (v0.1.1)', F.v11], ['1.2.0 (v0.2.0, sinh bằng mã extension)', F.v12]]) {
  test(`I: bản xuất schema ${label} — mọi bản ghi được nhận, không mục nào bị từ chối, số lượng khớp`, async () => {
    const b = F.remapIds(load());
    const r = await ingestBundle(b);
    assert.deepEqual(r.events.rejected, []);
    for (const [t] of TYPES) if (r[t]) assert.deepEqual(r[t].rejected, [], `${t} không bị từ chối`);
    const n = await counts(r.uid);
    for (const k of ['events', 'sessions', 'results', 'notes', 'reviewItems', 'knowledge']) assert.equal(n[k], (b.data[k] || []).length, k);
  });
}

test('I: dữ liệu khảo sát 39997781 giữ cờ testData; HEARTBEAT không có trong taxonomy được lưu', async () => {
  const b = F.remapIds(F.v12());
  const r = await ingestBundle(b);
  const row = (await c.query(`select test_data, test_data_reason from eos.exam_results where user_id = $1 and external_result_id = '39997781'`, [r.uid])).rows[0];
  assert.deepEqual(row, { test_data: true, test_data_reason: 'phase1_survey_result' });
  const { uid, device } = await L.syncReadyUser(c);
  const hb = await L.pushEvents(c, uid, device, [F.event(F.uuid(), 1, { eventType: 'HEARTBEAT' })]);
  assert.equal(reasonOf(hb), 'unknown_event_type');
});

test('I: trường loại trừ có chủ đích (tabIds, lastTabId, tabId/navType của instance, nextSequence, eventCount, resultSummary) không được lưu', async () => {
  const b = F.remapIds(F.v12());
  const r = await ingestBundle(b);
  const cols = (await c.query(`select column_name from information_schema.columns where table_schema='eos' and table_name in ('learning_sessions','learning_session_instances')`)).rows.map((x) => x.column_name);
  for (const bad of ['tab_ids', 'last_tab_id', 'tab_id', 'nav_type', 'next_sequence', 'event_count', 'result_summary']) assert.ok(!cols.includes(bad), bad);
  const exp = await L.asUser(c, r.uid, async (q) => (await q.query('select eos.export_my_data() d')).rows[0].d);
  const sessionsText = JSON.stringify(exp.sessions);
  assert.equal(exp.sessions.length, b.data.sessions.length);
  for (const k of ['"tabId"', '"tab_id"', '"navType"', '"nav_type"', '"tabIds"', '"lastTabId"', '"nextSequence"', '"eventCount"']) assert.ok(!sessionsText.includes(k), k);
});

test('I: 1.x tương lai (1.4.0; 1.3.0 đã là known từ 0011) — trường lạ an toàn bị bỏ qua và báo tên; trường lạ nhạy cảm bị từ chối', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const ok = F.event(s, 1, { schemaVersion: '1.4.0', newOptionalField: 'x' });
  const sens = F.event(s, 2, { schemaVersion: '1.4.0', sessionToken: 'abc' });
  const r = await L.pushEvents(c, uid, device, [ok, sens]);
  assert.deepEqual(r.acked, [ok.eventId]);
  assert.deepEqual(r.ignoredFields, [{ eventId: ok.eventId, fields: ['newOptionalField'] }]);
  assert.equal(r.rejected[0].reason, 'sensitive_field');
  const row = (await c.query('select to_jsonb(e) j from eos.learning_events e where user_id = $1', [uid])).rows[0].j;
  assert.ok(!JSON.stringify(row).includes('newOptionalField'), 'trường lạ không bị lưu ngầm');
});

test('I: schema đã biết (1.2.0) có trường lạ → unknown_field (không nới lỏng kiểm tra)', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const r = await L.pushEvents(c, uid, device, [F.event(F.uuid(), 1, { extra: 1 })]);
  assert.equal(reasonOf(r), 'unknown_field');
});

test('I: major không tương thích (2.0.0) và phiên bản sai định dạng bị từ chối', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const r = await L.pushEvents(c, uid, device, [F.event(s, 1, { schemaVersion: '2.0.0' }), F.event(s, 2, { schemaVersion: 'v1' })]);
  assert.deepEqual(r.rejected.map((x) => x.reason), ['incompatible_schema_major', 'invalid_schema_version']);
  const sess = await L.pushEntities(c, uid, device, 'session', L.wrap([{ ...F.v12().data.sessions[0], schemaVersion: '2.1.0' }]));
  assert.equal(reasonOf(sess), 'incompatible_schema_major');
});

test('I: bản ghi sai định dạng — từng lỗi có mã lý do riêng', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  const cases = [
    [(() => { const e = F.event(s, 1); delete e.eventId; return e; })(), 'invalid_field:eventId'],
    [F.event(s, 2, { testId: 900001 }), 'invalid_field:testId'],
    [F.event(s, 3, { timestamp: '2026-02-30T12:00:00.000Z' }), 'invalid_field:timestamp'],
    [F.event(s, 4, { timestamp: '2026-12-16T00:00:00.000Z' }), 'timestamp_mismatch'],
    [F.event(s, 5, { idempotencyKey: F.uuid() }), 'idempotency_key_mismatch'],
    [F.event(s, 6, { sessionId: 'not-a-uuid' }), 'invalid_field:sessionId'],
    [F.event(s, 7, { ts: 123 }), 'invalid_field:ts'],
    [F.event(s, 8, { payload: [] }), 'invalid_payload:payload_not_object'],
    [F.event(s, 9, { testData: 'no' }), 'invalid_field:testData'],
    ['chuỗi thay vì object', 'record_not_object'],
  ];
  const r = await L.pushEvents(c, uid, device, cases.map((x) => x[0]));
  assert.deepEqual(r.rejected.map((x) => x.reason), cases.map((x) => x[1]));
  assert.equal(r.acked.length, 0);
});

test('I: khoá nhạy cảm lồng sâu trong payload và payload quá sâu/quá lớn bị từ chối', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const s = F.uuid();
  let deep = { v: 1 };
  for (let i = 0; i < 13; i++) deep = { n: deep };
  const cases = [
    [F.event(s, 1, { payload: { form: { fields: [{ password: 'x' }] } } }), 'sensitive_field'],
    [F.event(s, 2, { payload: { a: { b: { c: { Cookie: 'x' } } } } }), 'sensitive_field'],
    [F.event(s, 3, { payload: { meta: { correctAnswer: 'B' } } }), 'sensitive_field'],
    [F.event(s, 4, { payload: { q: { transcript: 'x' } } }), 'sensitive_field'],
    [F.event(s, 5, { payload: { html: { innerHTML: '<b>' } } }), 'sensitive_field'],
    [F.event(s, 6, { payload: { user: { userId: '123' } } }), 'sensitive_field'],
    [F.event(s, 7, { payload: deep }), 'invalid_payload:too_deep'],
    [F.event(s, 8, { payload: { s: 'x'.repeat(2001) } }), 'invalid_payload:string_too_long'],
    [F.event(s, 9, { payload: { big: Array.from({ length: 40 }, () => 'y'.repeat(1990)) } }), 'event_too_large'],
    [F.event(s, 10, { payload: { '<script>': 1 } }), 'invalid_payload:invalid_key'],
  ];
  const r = await L.pushEvents(c, uid, device, cases.map((x) => x[0]));
  assert.deepEqual(r.rejected.map((x) => x.reason), cases.map((x) => x[1]));
});

test('I: thực thể — trường lạ lồng nhau, điểm quy đổi, nguồn kiến thức không phải người dùng bị từ chối', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const b = F.remapIds(F.v12());
  const s = b.data.sessions[0];
  const r1 = await L.pushEntities(c, uid, device, 'session', L.wrap([{ ...s, progress: { ...(s.progress || {}), secretField: 1 } }]));
  assert.equal(reasonOf(r1), 'sensitive_field');
  const r2 = await L.pushEntities(c, uid, device, 'session', L.wrap([{ ...s, progress: { totalQuestions: 1, extra: 2 } }]));
  assert.equal(reasonOf(r2), 'unknown_field:progress');
  const res = b.data.results.find((x) => x.summaryStatus === 'manual');
  const r3 = await L.pushEntities(c, uid, device, 'result', L.wrap([{ ...res, summary: { ...res.summary, listeningScore: 400 } }]));
  assert.equal(reasonOf(r3), 'scaled_score_not_allowed');
  const r4 = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...b.data.knowledge[0], origin: 'ai_generated' }]));
  assert.equal(reasonOf(r4), 'invalid_field:origin');
  const r5 = await L.pushEntities(c, uid, device, 'note', [{ record: b.data.notes[0], baseRevision: 1, userId: 'x' }]);
  assert.equal(reasonOf(r5), 'unknown_field');
});
