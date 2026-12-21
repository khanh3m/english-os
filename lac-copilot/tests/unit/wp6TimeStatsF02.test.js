'use strict';
/*
 * WP6-F02 (PO duyệt sửa 2026-12-21) — khối thời gian `instances.*.time` thiếu trường bắt buộc của TimeStats làm bản xuất JSON
 * KHÔNG nhập lại được (schema_invalid ở /data/sessions/[i]/instances/[id]/time). Test tái hiện + regression:
 *  F02-1 tái hiện: bản ghi cũ trong IndexedDB có khối rút gọn → bản xuất nay HỢP LỆ, khối đó = null (không điền 0), được đếm
 *  F02-2 ingest: PAGE_LEFT mang khối rút gọn bị từ chối, giữ snapshot HỢP LỆ gần nhất (hoặc null); khối đầy đủ vẫn được lưu
 *  F02-3 tệp xuất CŨ (bản trước sửa) chứa khối rút gọn → nhập được, khối đó null, đếm timeBlocksOmitted; dữ liệu khác nguyên vẹn
 *  F02-4 khối hợp lệ đi qua xuất → nhập KHÔNG bị đổi một giá trị nào (không làm tròn, không thêm trường)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Ajv = require('ajv');
const { backend, page, EXAM_DET } = require('../helpers/env.js');
const SCHEMA = require('../../DATA_SCHEMA.json');

function ajv() {
  const a = new Ajv({ allErrors: true, strict: false });
  a.addFormat('date-time', (s) => !Number.isNaN(Date.parse(s)));
  return a.compile(SCHEMA);
}
const REQUIRED = ['wallClockMs', 'visibleMs', 'hiddenMs', 'interactionMs', 'audioMs', 'idleMs', 'estimatedFocusedMs', 'suspendedMs'];
const full = (from, to, o = {}) => ({ wallClockMs: to - from, visibleMs: to - from, hiddenMs: 0, interactionMs: 1000, audioMs: 0, idleMs: 0,
  estimatedFocusedMs: to - from, suspendedMs: 0, perPartVisibleMs: { 'Part 1': to - from }, measuredFrom: from, measuredUntil: to,
  params: { interactionWindowMs: 30000, quietGraceMs: 300000, maxGapMs: 120000 }, isEstimate: true, focusIntervals: [[from, to]],
  visibleIntervals: [[from, to]], ...o });

async function examSession(b) {
  const PT = b.LAC.Constants.PageType;
  const p = page(b.LAC, b.now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  const r = await b.tracker.ingest([p.enter()], { tabId: 1 });
  return { p, sid: r.instances[p.instanceId].sessionId };
}

test('F02-1 tái hiện: khối time rút gọn đã lưu (dữ liệu cũ) → bản xuất hợp lệ, khối = null (không điền 0), đếm timeBlocksOmitted; nhập lại được', async () => {
  const b = backend();
  const { p, sid } = await examSession(b);
  const s = await b.db.get('sessions', sid);
  // Ghi thẳng một khối rút gọn như phiên bản trước bản sửa có thể đã lưu (cleanTime cũ chỉ giữ khoá có mặt).
  s.instances[p.instanceId].time = { visibleMs: 120000, estimatedFocusedMs: 90000 };
  await b.db.write([{ store: 'sessions', type: 'put', value: s }]);
  // Trước bản sửa: chính bundle này bị validateBundle từ chối (schema_invalid ở instances.[id].time) — kiểm lại điều kiện tái hiện.
  const raw = { ...(await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null })) };
  raw.data = { ...raw.data, sessions: raw.data.sessions.map((x) => (x.sessionId === sid ? s : x)) };
  assert.equal(ajv()(raw), false, 'điều kiện tái hiện: bundle chứa khối rút gọn vi phạm DATA_SCHEMA');

  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null });
  assert.ok(ajv()(bundle), 'bản xuất sau sửa hợp lệ theo DATA_SCHEMA');
  assert.equal(b.LAC.JsonExport.validateBundle(bundle), true);
  const out = bundle.data.sessions.find((x) => x.sessionId === sid);
  assert.equal(out.instances[p.instanceId].time, null, 'khối thiếu trường → null ("chưa biết"), không suy diễn');
  assert.equal(bundle.counts.timeBlocksOmitted, 1);
  assert.deepEqual((await b.db.get('sessions', sid)).instances[p.instanceId].time, { visibleMs: 120000, estimatedFocusedMs: 90000 }, 'xuất không sửa IndexedDB');
  const dst = backend();
  const c = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(c.sessions, 1);
  assert.equal(c.timeBlocksOmitted, undefined, 'bản xuất mới đã sạch → nhập không phải bỏ gì');
  assert.equal((await dst.db.get('sessions', sid)).instances[p.instanceId].time, null);
});

test('F02-2 ingest: PAGE_LEFT mang khối rút gọn bị từ chối — giữ snapshot hợp lệ gần nhất; khối đầy đủ được lưu; bản xuất luôn hợp lệ', async () => {
  const b = backend();
  const ET = b.LAC.Constants.EventType;
  const { p, sid } = await examSession(b);
  const t0 = b.now();
  b.now.add(60000);
  const good = full(t0, b.now());
  await b.tracker.ingest([p.mk(ET.HEARTBEAT, { time: good })], { tabId: 1 });
  let inst = (await b.db.get('sessions', sid)).instances[p.instanceId];
  assert.deepEqual(inst.time, good, 'khối đầy đủ được lưu nguyên vẹn');
  b.now.add(60000);
  await b.tracker.ingest([p.mk(ET.PAGE_LEFT, { reason: 'pagehide', time: { visibleMs: 999999 } })], { tabId: 1 });
  inst = (await b.db.get('sessions', sid)).instances[p.instanceId];
  assert.deepEqual(inst.time, good, 'khối rút gọn bị từ chối: giữ snapshot hợp lệ gần nhất, không ghi 999999, không điền 0');
  assert.ok(b.tracker.timeRejected >= 1, 'số lần từ chối được đếm (bộ nhớ)');
  const s = await b.db.get('sessions', sid);
  for (const k of REQUIRED) assert.equal(s.time[k], good[k], `session.time.${k} = tổng các instance hợp lệ`);
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null });
  assert.ok(ajv()(bundle));
  assert.equal(bundle.counts.timeBlocksOmitted, undefined);
  // Instance mới chỉ từng gửi khối rút gọn → time = null (chưa biết).
  const q = page(b.LAC, b.now, { pageType: b.LAC.Constants.PageType.EXAM_PRACTICE, detection: EXAM_DET, tabId: 2, testId: '900002' });
  const r2 = await b.tracker.ingest([q.enter(), q.mk(ET.PAGE_LEFT, { reason: 'pagehide', time: { visibleMs: 5, idleMs: 0 } })], { tabId: 2 });
  const s2 = await b.db.get('sessions', r2.instances[q.instanceId].sessionId);
  assert.equal(s2.instances[q.instanceId].time, null);
  assert.ok(ajv()(await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null })));
});

test('F02-3 tệp xuất CŨ có khối rút gọn → nhập được; khối = null, đếm timeBlocksOmitted; dữ liệu khác nguyên vẹn; khối sai khác vẫn bị từ chối', async () => {
  const src = backend();
  const { p, sid } = await examSession(src);
  const bundle = JSON.parse(JSON.stringify(await src.LAC.JsonExport.buildBundle({ db: src.db, settings: null })));
  const s = bundle.data.sessions.find((x) => x.sessionId === sid);
  s.instances[p.instanceId].time = { visibleMs: 1000, visibleIntervals: [[1, 2]] }; // như tệp demo bản đầu của WP6
  const dst = backend();
  const c = await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle });
  assert.equal(c.timeBlocksOmitted, 1);
  assert.equal(c.sessions, 1);
  assert.equal(c.events, bundle.data.events.length, 'mọi event vẫn được nhập');
  const got = await dst.db.get('sessions', sid);
  assert.equal(got.instances[p.instanceId].time, null, 'không điền 0 cho trường thiếu');
  assert.deepEqual(got.time, s.time, 'session.time hợp lệ giữ nguyên');
  // Các lỗi lược đồ KHÁC vẫn bị từ chối (chuẩn hoá chỉ áp cho khối thời gian).
  const bad = JSON.parse(JSON.stringify(bundle));
  bad.data.sessions[0].status = 'HACKED';
  await assert.rejects(() => backend().LAC.JsonExport.importBundle({ db: backend().db, bundle: bad }), (e) => e.code === 'schema_invalid');
});

test('F02-4 khối hợp lệ qua xuất → nhập không đổi một giá trị (không làm tròn, không thêm/bớt trường)', async () => {
  const b = backend();
  const { p, sid } = await examSession(b);
  const s = await b.db.get('sessions', sid);
  const t = full(1797000000000, 1797000123456, { visibleMs: 123456.5, estimatedFocusedMs: 123456.5, intervalsApproximate: false });
  s.instances[p.instanceId].time = t;
  await b.db.write([{ store: 'sessions', type: 'put', value: s }]);
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null });
  assert.ok(ajv()(bundle));
  assert.deepEqual(bundle.data.sessions.find((x) => x.sessionId === sid).instances[p.instanceId].time, t);
  const dst = backend();
  await dst.LAC.JsonExport.importBundle({ db: dst.db, bundle: JSON.parse(JSON.stringify(bundle)) });
  assert.deepEqual((await dst.db.get('sessions', sid)).instances[p.instanceId].time, t);
  assert.equal(b.LAC.TimeAccumulator.normalize({ ...t, wallClockMs: undefined }), null, 'normalize: thiếu trường bắt buộc → null');
});
