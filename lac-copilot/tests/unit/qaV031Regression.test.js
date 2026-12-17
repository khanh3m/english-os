'use strict';
/*
 * v0.3.1 — Regression tests cho 2 finding QA (Phase 5B, tái hiện trên v0.3.0):
 *  QA-01  schemaValidator.validDateTime chấp nhận ngày không tồn tại (Date.parse tự "cuộn" 30/02 → 02/03, 24:00 → hôm sau).
 *  QA-02  Diagnostics.scrub không che email (và token/OTP) trong thông báo lỗi trước khi lưu.
 * Cộng: file JSON mẫu bàn giao Phase 5B (tests/fixtures/phase5b/sample-import-39997781.json) đúng dữ liệu tổng hợp đã thống nhất.
 * Chỉ dữ liệu tổng hợp; không mạng.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { backend } = require('../helpers/env.js');
const SCHEMA = require('../../DATA_SCHEMA.json');
const SchemaValidator = require('../../extension/src/shared/schemaValidator.js');
const FIXTURE = require('../fixtures/sample-import-39997781.json');
const Handoff = require('../../tools/make-handoff-sample.js');

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Validator nhúng chỉ với một chuỗi date-time (qua lược đồ tối thiểu → đi đúng đường `format: date-time` thật). */
function dt(s) {
  return new SchemaValidator({ type: 'string', format: 'date-time' }).validate(s).valid;
}

async function dumpAll(db) {
  const out = {};
  for (const s of ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge', 'meta']) out[s] = await db.getAll(s);
  return JSON.stringify(out);
}

// ------------------------------------------------------------------------------------------------ QA-01
test('QA-01 tái hiện trên v0.3.0: Date.parse của V8 chấp nhận các ngày không tồn tại (lý do không được dựa vào nó)', () => {
  for (const s of ['2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z', '2026-04-31T00:00:00Z', '2026-01-01T24:00:00Z']) {
    assert.ok(Number.isFinite(Date.parse(s)), `${s}: môi trường này không còn tái hiện — xem lại test`);
  }
});

test('QA-01 date-time: từ chối 30/02, 29/02 năm không nhuận, 31/04 và các ngày 31 của tháng 30 ngày', () => {
  for (const s of [
    '2026-02-30T00:00:00Z',
    '2026-02-31T08:00:00.000Z',
    '2025-02-29T00:00:00Z',
    '2100-02-29T00:00:00Z', // chia hết cho 100, không chia hết cho 400 → không nhuận
    '2026-04-31T00:00:00Z',
    '2026-06-31T00:00:00+07:00',
    '2026-09-31T00:00:00Z',
    '2026-11-31T00:00:00Z',
    '2026-01-32T00:00:00Z',
    '2026-00-10T00:00:00Z',
    '2026-13-01T00:00:00Z',
    '2026-01-00T00:00:00Z',
  ]) {
    assert.equal(dt(s), false, s);
  }
});

test('QA-01 date-time: từ chối 24:00, phút/giây ngoài phạm vi, giây nhuận và lệch múi giờ không hợp lệ (hợp đồng RFC 3339 như toISOString)', () => {
  for (const s of [
    '2026-01-01T24:00:00Z',
    '2026-01-01T24:00:00.000Z',
    '2026-01-01T23:60:00Z',
    '2026-01-01T23:59:60Z',
    '2026-01-01T00:00:00+24:00',
    '2026-01-01T00:00:00+07:60',
    '2026-01-01 00:00:00Z',
    '2026-1-01T00:00:00Z',
    'hôm qua',
    '',
  ]) {
    assert.equal(dt(s), false, s);
  }
  assert.equal(dt(12345), false, 'không phải chuỗi → không hợp lệ (đã bị bắt ở type, ở đây kiểm format trực tiếp)');
});

test('QA-01 date-time: chấp nhận 29/02 năm nhuận và mọi dạng hợp lệ mà extension tự sinh', () => {
  for (const s of [
    '2024-02-29T00:00:00Z',
    '2028-02-29T23:59:59.999Z',
    '2000-02-29T12:00:00Z', // chia hết cho 400 → nhuận
    '2026-04-30T00:00:00Z',
    '2026-12-31T23:59:59Z',
    '2026-01-01T00:00:00+07:00',
    '2026-01-01T00:00:00-23:59',
    '2026-01-01t00:00:00z',
    new Date(Date.UTC(2026, 11, 17, 13, 45, 0, 123)).toISOString(),
  ]) {
    assert.equal(dt(s), true, s);
  }
  // Mọi chuỗi date-time trong fixture xuất thật vẫn hợp lệ (không hồi quy với dữ liệu hợp lệ).
  const v = new SchemaValidator(SCHEMA).validate(clone(FIXTURE));
  assert.ok(v.valid, JSON.stringify(v.errors));
});

test('QA-01 nhập JSON: date-time không tồn tại → schema_invalid, dữ liệu có sẵn giữ nguyên từng byte; 29/02 năm nhuận → nhập được', async () => {
  const bad = [
    (b) => (b.exportedAt = '2026-02-30T08:00:00.000Z'),
    (b) => (b.data.events[0].timestamp = '2025-02-29T08:00:00.000Z'),
    (b) => (b.data.events[1].timestamp = '2026-04-31T08:00:00.000Z'),
    (b) => (b.data.events[2].timestamp = '2026-12-15T24:00:00.000Z'),
  ];
  for (const mutate of bad) {
    const dst = backend();
    await dst.tracker.saveKnowledge({ type: 'tip', fields: { text: 'dữ liệu có sẵn' }, masteryLevel: 2 });
    const before = await dumpAll(dst.db);
    const bun = clone(FIXTURE);
    mutate(bun);
    await assert.rejects(dst.LAC.JsonExport.importText({ db: dst.db, text: JSON.stringify(bun) }), (e) => {
      assert.equal(e.code, 'schema_invalid', `${e.code} ${JSON.stringify(e.details && e.details.slice(0, 2))}`);
      assert.ok(e.details.some((d) => d.keyword === 'format'), 'lỗi phải là format date-time');
      return true;
    });
    assert.equal(await dumpAll(dst.db), before, 'DB không được thay đổi khi file không hợp lệ');
  }
  const ok = clone(FIXTURE);
  ok.data.events[0].timestamp = '2024-02-29T08:00:00.000Z';
  const dst = backend();
  const c = await dst.LAC.JsonExport.importText({ db: dst.db, text: JSON.stringify(ok) });
  assert.equal(c.events, 7);
});

// ------------------------------------------------------------------------------------------------ QA-02
const SENSITIVE = {
  email: 'khanh.test+eos@example.com',
  emailEncoded: 'khanh.test%40example.com',
  jwt: 'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJlbWFpbCI6ImFAYi5jbyJ9.c2lnbmF0dXJlX2Zha2U',
  refresh: 'v1.AbCdEfGh12',
  otp: '482913',
  pubKey: 'sb_publishable_AbCdEf123456',
  secretKey: 'sb_secret_ZyXwVu987654',
};
const MESSAGES = [
  `Gửi mã thất bại cho ${SENSITIVE.email}: rate limit`,
  `GET /auth/v1/user?email=${SENSITIVE.emailEncoded} → 400`,
  `Authorization: Bearer ${SENSITIVE.jwt}`,
  `token hỏng ${SENSITIVE.jwt}`,
  `{"access_token":"${SENSITIVE.jwt}","refresh_token":"${SENSITIVE.refresh}"}`,
  `refresh_token=${SENSITIVE.refresh}&grant_type=refresh_token`,
  `verifyOtp: otp=${SENSITIVE.otp} không đúng`,
  `Mã ${SENSITIVE.otp} đã hết hạn`,
  `apikey: ${SENSITIVE.pubKey}`,
  `dùng nhầm khoá ${SENSITIVE.secretKey}`,
];

function assertClean(text) {
  for (const [k, v] of Object.entries(SENSITIVE)) assert.ok(!text.includes(v), `còn ${k} trong: ${text}`);
  assert.ok(!/@/.test(text.replace(/<email>/g, '')), `còn ký tự @ trong: ${text}`);
}

test('QA-02 tái hiện: scrub của v0.3.0 (chỉ URL + số dài) để lọt email và token', () => {
  const v030 = (m) => String(m || '').replace(/https?:\/\/\S+/g, '<url>').replace(/\b\d{5,}\b/g, '<n>').slice(0, 300);
  assert.ok(v030(MESSAGES[0]).includes(SENSITIVE.email));
  assert.ok(v030(MESSAGES[4]).includes(SENSITIVE.refresh));
});

test('QA-02 Diagnostics.scrub: che email, JWT, access/refresh token, OTP, khoá Supabase; idempotent', () => {
  const b = backend();
  const scrub = b.LAC.Diagnostics.scrub;
  for (const m of MESSAGES) {
    const out = scrub(m);
    assertClean(out);
    assert.equal(scrub(out), out, 'làm sạch lại không đổi (dùng được cho dữ liệu cũ)');
  }
  assert.equal(scrub(MESSAGES[0]), 'Gửi mã thất bại cho <email>: rate limit');
  assert.equal(scrub(MESSAGES[2]), 'Authorization: Bearer <token>');
});

test('QA-02 Diagnostics.scrub giữ thông tin kỹ thuật cần thiết', () => {
  const scrub = backend().LAC.Diagnostics.scrub;
  const tech = [
    'invalid_field:nextSequence',
    'HTTP 409 event_conflict',
    'auth_invalid',
    'TypeError: Cannot read properties of undefined (reading "x")',
    'batch 0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b abandoned: context_changed',
    'QuotaExceededError',
  ];
  for (const m of tech) assert.equal(scrub(m), m, m);
  assert.equal(scrub('x'.repeat(1000)).length <= 300, true, 'vẫn giới hạn 300 ký tự');
});

test('QA-02 recordError + recordIngest: không lưu email/token/OTP vào chrome.storage.local, vẫn lưu mã lỗi', async () => {
  const b = backend();
  const d = new b.LAC.Diagnostics({ storage: b.storage, queue: b.queue, sync: { lastRun: null }, selectorVersion: 'v' });
  for (const m of MESSAGES) await d.recordError('cloud:CLOUD_VERIFY_OTP', new Error(m));
  await d.recordError(`handle:${SENSITIVE.email}`, { code: 'network_error' });
  await d.recordError('sync', { message: `401 cho ${SENSITIVE.email}` });
  await d.recordError('sync', `chuỗi thô ${SENSITIVE.jwt}`);
  await d.recordIngest({ accepted: [], duplicates: [], rejected: [{ reason: `invalid_field:email ${SENSITIVE.email}` }, { reason: 'stale_epoch' }] });
  d.sync = null; // report() chỉ cần sync thật khi có adapter; ở đây kiểm phần errors
  const stored = await b.storage.getDiagnostics();
  const txt = JSON.stringify(stored);
  assertClean(txt);
  assert.ok(stored.errors.some((e) => e.message === 'network_error'), 'giữ mã lỗi kỹ thuật');
  assert.ok(stored.errors.some((e) => e.where === 'ingest' && e.message === 'stale_epoch'));
  assert.ok(stored.errors.some((e) => e.where === 'ingest' && e.message.startsWith('invalid_field:email')));
  for (const e of stored.errors) assert.deepEqual(Object.keys(e).sort(), ['at', 'message', 'where']);
  // Báo cáo chẩn đoán (có thể bị sao chép/gửi đi) cũng sạch.
  const rep = await d.report({});
  assertClean(JSON.stringify(rep.errors));
});

test('QA-02 dữ liệu chẩn đoán CŨ (do v0.3.0 ghi) được làm sạch khi service worker khởi động — không cần migration IndexedDB', async () => {
  const b = backend();
  const legacy = {
    swStarts: 3,
    lastSwStartAt: 1,
    ingestCount: 12,
    rejected: 1,
    errors: [
      { at: 10, where: 'cloud:CLOUD_SEND_OTP', message: `Gửi mã thất bại cho ${SENSITIVE.email}` },
      { at: 11, where: 'sync', message: `refresh_token=${SENSITIVE.refresh}`, extra: { email: SENSITIVE.email } },
      { at: 12, where: 'ingest', message: 'stale_epoch' },
    ],
  };
  await b.storage.local.set({ diagnostics: legacy });
  assert.ok(JSON.stringify(await b.storage.getDiagnostics()).includes(SENSITIVE.email), 'tiền đề: dữ liệu cũ có email');
  const d = new b.LAC.Diagnostics({ storage: b.storage, queue: b.queue, sync: { lastRun: null }, selectorVersion: 'v' });
  await d.recordSwStart();
  const after = await b.storage.getDiagnostics();
  assertClean(JSON.stringify(after));
  assert.equal(after.swStarts, 4, 'giữ bộ đếm kỹ thuật');
  assert.equal(after.ingestCount, 12);
  assert.equal(after.errors.length, 3, 'không xoá mục lỗi, chỉ làm sạch');
  assert.equal(after.errors[2].message, 'stale_epoch');
  assert.deepEqual(after.errors.map((e) => e.at), [10, 11, 12]);
  assert.equal(after.scrubVersion, b.LAC.Diagnostics.SCRUB_VERSION);
  // Idempotent: khởi động lần nữa không đổi nội dung lỗi.
  await d.recordSwStart();
  assert.deepEqual((await b.storage.getDiagnostics()).errors, after.errors);
});

test('QA-02 lỗi migration lưu vào meta và báo cáo chẩn đoán đều đã làm sạch', async () => {
  const b = backend();
  const U = b.LAC.Util;
  assert.equal(typeof U.scrubSensitive, 'function');
  const raw = `step 0001 failed for ${SENSITIVE.email} Bearer ${SENSITIVE.jwt}`;
  const d = new b.LAC.Diagnostics({
    storage: b.storage,
    queue: b.queue,
    sync: null,
    selectorVersion: 'v',
    migrations: { summary: async () => ({ applied: [], lastError: { id: '0001', at: 1, message: raw } }) },
  });
  const rep = await d.report({});
  assertClean(JSON.stringify(rep.migrations));
  assert.equal(rep.migrations.lastError.id, '0001');
  const src = fs.readFileSync(path.join(__dirname, '../../extension/src/background/migrations.js'), 'utf8');
  assert.match(src, /U\.scrubSensitive\(raw, 200\)/, 'migrations.js làm sạch trước khi ghi lastError');
});

// ------------------------------------------------------------------------------------------------ JSON bàn giao Phase 5B
test('Bàn giao Phase 5B: sample-import-39997781.json = dữ liệu tổng hợp 2 phiên / 7 sự kiện / 1 kết quả, mọi bản ghi testData=true', async () => {
  const file = Handoff.OUT;
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(onDisk, Handoff.build(), 'file bàn giao khớp bộ sinh (chạy node tools/make-handoff-sample.js)');
  assert.equal(onDisk.data.sessions.length, 2);
  assert.equal(onDisk.data.events.length, 7);
  assert.equal(onDisk.data.results.length, 1);
  assert.equal(onDisk.counts.sessions, 2);
  assert.equal(onDisk.counts.events, 7);
  assert.equal(onDisk.counts.results, 1);
  assert.equal(onDisk.counts.testDataSessions, 2);
  for (const k of ['sessions', 'events', 'results']) for (const x of onDisk.data[k]) assert.equal(x.testData, true, `${k} testData`);
  assert.ok(onDisk.data.sessions.every((s) => s.testId === '900001'), 'đề giả 900001');
  const v = new SchemaValidator(SCHEMA).validate(onDisk);
  assert.ok(v.valid, JSON.stringify(v.errors));
  // Nhập vào extension: đủ 2/7/1, giữ cờ testData.
  const dst = backend();
  const c = await dst.LAC.JsonExport.importText({ db: dst.db, text: fs.readFileSync(file, 'utf8') });
  assert.equal(c.sessions, 2);
  assert.equal(c.events, 7);
  assert.equal(c.results, 1);
  assert.ok((await dst.db.getAll('sessions')).every((s) => s.testData === true));
  assert.ok((await dst.db.getAll('results')).every((r) => r.testData === true));
  // Không có thông tin định danh.
  assertClean(JSON.stringify(onDisk));
});
