'use strict';
/*
 * v0.1.1 — Regression tests cho lỗi P1 "JSON import validation".
 * - Kiểm tra theo DATA_SCHEMA (strict) bằng validator nhúng trong extension (không thư viện ngoài, không mạng).
 * - Đối chiếu kết luận hợp lệ/không hợp lệ với Ajv (thư viện độc lập, chỉ dùng trong test).
 * - Nhập nguyên tử: file không hợp lệ KHÔNG làm thay đổi DB.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Ajv = require('ajv');
const addFormats = safeRequire('ajv-formats');
const { backend, page, EXAM_DET } = require('../helpers/env.js');
const SCHEMA = require('../../DATA_SCHEMA.json');

const MIN = 60000;

function safeRequire(m) {
  try {
    return require(m);
  } catch (_) {
    return null;
  }
}
function ajv() {
  const a = new Ajv({ allErrors: true, strict: false });
  if (addFormats) addFormats(a);
  else a.addFormat('date-time', { validate: strictDateTime });
  return a.compile(SCHEMA);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
/** v0.3.1 (QA-01): kiểm date-time ĐỘC LẬP với validator nhúng — dựng lại ngày bằng Date.UTC và so từng thành phần (bắt 30/02, 24:00). */
function strictDateTime(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))$/.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi, se));
  const same = t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && t.getUTCHours() === h && t.getUTCMinutes() === mi && t.getUTCSeconds() === se;
  return same && (m[8] === undefined || (Number(m[8]) <= 23 && Number(m[9]) <= 59));
}

/** Dữ liệu phong phú: phiên làm bài + nộp + kết quả + ứng viên mơ hồ + khoảng thời gian + ghi chú + câu cần ôn + kiến thức + nhập tay. */
async function seed(b) {
  const { LAC, now } = b;
  const PT = LAC.Constants.PageType;
  const ET = LAC.Constants.EventType;
  const p = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  const acc = new LAC.TimeAccumulator({ startTs: now(), visible: true });
  await b.tracker.ingest([p.enter(), p.mk(ET.QUESTION_ANSWERED, { qid: '310880', answeredCount: 1, totalQuestions: 6 })], { tabId: 1 });
  for (let i = 0; i < 3; i++) {
    now.add(MIN);
    acc.interaction(now());
    await b.tracker.ingest([p.mk(ET.HEARTBEAT, { time: acc.snapshot(now()), answeredCount: 1, totalQuestions: 6, partLabel: 'Part 1' })], { tabId: 1 });
  }
  await b.tracker.ingest([p.mk(ET.QUESTION_MARKED, { qid: '310881', questionNumber: 2, markedCount: 1 }), p.mk(ET.SUBMIT_INTENT, {}), p.mk(ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  now.add(1000);
  const r = page(LAC, now, { pageType: PT.RESULT, resultId: '50000001', detection: { mode: 'PRACTICE' } });
  const res = await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const sid = res.instances[r.instanceId].sessionId;
  await b.tracker.saveNote({ sessionId: sid, text: 'ghi chú cá nhân' });
  await b.tracker.saveReviewItem({ sessionId: sid, resultId: '50000001', questionNumber: 2, errorCategory: 'VOCABULARY' });
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in' }, masteryLevel: 1 });
  await b.tracker.saveManualResult({ sessionId: sid, resultId: '50000001', values: { totalQuestions: 6, correctCount: 4, wrongCount: 1, skippedCount: 1 } });
  // phiên thứ hai → kết quả mơ hồ (ứng viên, chưa xác nhận)
  const q = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET, tabId: 2 });
  await b.tracker.ingest([q.enter()], { tabId: 2 });
  now.add(MIN);
  await b.tracker.ingest([page(LAC, now, { pageType: PT.RESULT, resultId: '50000002', tabId: 2 }).enter('navigate', { referrerFromExam: true })], { tabId: 2 });
  // dữ liệu khảo sát Phase 1
  await b.tracker.ingest([page(LAC, now, { pageType: PT.RESULT, resultId: '39997781', tabId: 5 }).enter()], { tabId: 5 });
  return LAC.JsonExport.buildBundle({ db: b.db, settings: LAC.Constants.DEFAULT_SETTINGS, selectorVersion: LAC.SelectorConfig.selectorVersion, now: now() });
}

async function dump(db) {
  const out = {};
  for (const s of ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge', 'meta']) out[s] = await db.getAll(s);
  return JSON.stringify(out);
}

/** Nhập và kỳ vọng bị từ chối với mã lỗi `code`; DB phải giữ nguyên từng byte. */
async function expectRejected(dst, input, code) {
  const before = await dump(dst.db);
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  await assert.rejects(dst.LAC.JsonExport.importText({ db: dst.db, text }), (e) => {
    assert.equal(e.code, code, `mã lỗi: ${e.code} ${JSON.stringify(e.details && e.details.slice(0, 3))}`);
    return true;
  });
  assert.equal(await dump(dst.db), before, 'DB không được thay đổi khi file không hợp lệ');
}

let BUNDLE = null;
async function bundle() {
  if (!BUNDLE) BUNDLE = await seed(backend());
  return clone(BUNDLE);
}
/** Đích nhập đã có sẵn dữ liệu riêng (để chắc chắn lỗi không xoá/ghi đè gì). */
async function target() {
  const dst = backend();
  await dst.tracker.saveKnowledge({ type: 'tip', fields: { text: 'dữ liệu có sẵn' }, masteryLevel: 2 });
  return dst;
}

test('bản xuất v0.1.1 (dữ liệu phong phú) hợp lệ theo cả validator nhúng và Ajv; nhập thành công', async () => {
  const bun = await bundle();
  const own = new (require('../../extension/src/shared/schemaValidator.js'))(SCHEMA).validate(bun);
  assert.ok(own.valid, JSON.stringify(own.errors));
  const v = ajv();
  assert.ok(v(bun), JSON.stringify(v.errors && v.errors.slice(0, 3)));
  assert.ok(bun.data.sessions.some((s) => (s.resultCandidates || []).length), 'có ứng viên kết quả (trường mới 1.1.0)');
  assert.ok(bun.data.sessions.some((s) => Object.values(s.instances).some((i) => i.time && i.time.focusIntervals)), 'có khoảng thời gian (trường mới 1.1.0)');
  const dst = await target();
  const c = await dst.LAC.JsonExport.importText({ db: dst.db, text: JSON.stringify(bun) });
  assert.equal(c.sessions, bun.data.sessions.length);
  assert.equal(c.events, bun.data.events.length);
});

test('P1 tái hiện: data.sessions là chuỗi → bị từ chối (schema_invalid), không ném TypeError, DB giữ nguyên', async () => {
  const bun = await bundle();
  bun.data.sessions = 'x';
  await expectRejected(await target(), bun, 'schema_invalid');
  const bun2 = await bundle();
  bun2.data.events = { 0: 'x' };
  await expectRejected(await target(), bun2, 'schema_invalid');
});

test('JSON hỏng / không phải object / sai định dạng / sai phiên bản lớn', async () => {
  const dst = await target();
  await expectRejected(dst, '{"format": "lac-copilot-export", ', 'malformed_json');
  await expectRejected(dst, '', 'malformed_json');
  await expectRejected(dst, '[1,2,3]', 'wrong_format');
  await expectRejected(dst, 'null', 'wrong_format');
  await expectRejected(dst, JSON.stringify({ format: 'other' }), 'wrong_format');
  const bun = await bundle();
  bun.schemaVersion = '2.0.0';
  await expectRejected(dst, bun, 'incompatible_version');
  await assert.rejects(dst.LAC.JsonExport.importText({ db: dst.db, text: { not: 'a string' } }), (e) => e.code === 'invalid_input');
});

test('file quá lớn (> 10 MB) bị từ chối TRƯỚC khi parse', async () => {
  const dst = await target();
  const big = '{"pad":"' + 'a'.repeat(10 * 1024 * 1024) + '"}';
  await expectRejected(dst, big, 'file_too_large');
  // ký tự nhiều byte: 4 triệu ký tự "ệ" (3 byte/ký tự) > 10 MB dù độ dài chuỗi < 10 triệu
  const wide = '"' + 'ệ'.repeat(4 * 1024 * 1024) + '"';
  await expectRejected(dst, wide, 'file_too_large');
  assert.equal(dst.LAC.JsonExport.MAX_IMPORT_BYTES, 10 * 1024 * 1024);
});

test('sai kiểu / thiếu trường bắt buộc / UUID sai / timestamp sai / enum sai / vượt giới hạn số', async () => {
  const cases = [
    ['startedAt là chuỗi', (b) => (b.data.sessions[0].startedAt = '2026-12-16')],
    ['thiếu sessionId', (b) => delete b.data.sessions[0].sessionId],
    ['thiếu payload event', (b) => delete b.data.events[0].payload],
    ['sessionId không phải UUID', (b) => (b.data.events[0].sessionId = 'abc')],
    ['eventId không phải UUID', (b) => (b.data.events[0].eventId = '1234')],
    ['timestamp không phải date-time', (b) => (b.data.events[0].timestamp = 'hôm qua')],
    ['ts năm 2200', (b) => (b.data.events[0].ts = 7258118400000)],
    ['ts âm', (b) => (b.data.sessions[0].createdAt = -1)],
    ['kind không hợp lệ', (b) => (b.data.sessions[0].kind = 'HACK')],
    ['eventType không hợp lệ', (b) => (b.data.events[0].eventType = 'HEARTBEAT')],
    ['sequence = 0', (b) => (b.data.events[0].sequence = 0)],
    ['sequence không nguyên', (b) => (b.data.events[0].sequence = 1.5)],
    ['mastery level 9', (b) => (b.data.knowledge[0].mastery.level = 9)],
    ['resultId chứa chữ', (b) => (b.data.results[0].resultId = '12ab')],
    ['testTitle quá dài', (b) => (b.data.sessions[0].testTitle = 'x'.repeat(301))],
    ['note quá 5000 ký tự', (b) => (b.data.notes[0].text = 'x'.repeat(5001))],
    ['tags quá 10', (b) => (b.data.knowledge[0].tags = Array(11).fill('t'))],
    ['schemaVersion bản ghi sai', (b) => (b.data.sessions[0].schemaVersion = 'v1')],
    ['counts âm', (b) => (b.counts.sessions = -1)],
  ];
  for (const [name, mutate] of cases) {
    const bun = await bundle();
    mutate(bun);
    await expectRejected(await target(), bun, 'schema_invalid').catch((e) => {
      throw new Error(name + ': ' + e.message);
    });
  }
});

test('thuộc tính ngoài lược đồ và khoá nhạy cảm bị từ chối (không nhập dữ liệu không được phép)', async () => {
  const cases = [
    ['thuộc tính lạ cấp bundle', (b) => (b._note = 'x')],
    ['password trong session', (b) => (b.data.sessions[0].password = 'hunter2')],
    ['cookie trong result', (b) => (b.data.results[0].cookie = 'sid=1')],
    ['userId trong note', (b) => (b.data.notes[0].userId = '42')],
    ['store lạ trong data', (b) => (b.data.accounts = [])],
    ['token trong payload', (b) => (b.data.events[0].payload.authToken = 'abc')],
    ['csrf lồng trong payload', (b) => (b.data.events[0].payload.detection = { form: { csrfToken: 'x' } })],
    ['transcript trong payload', (b) => (b.data.events[0].payload.Transcript = 'audio text')],
    ['explanation trong payload', (b) => (b.data.events[0].payload.explanationHtml = '<b>')],
    ['__proto__ trong payload', (b) => (b.data.events[0].payload = JSON.parse('{"__proto__": {"polluted": true}}'))],
    ['settings có consentGiven', (b) => (b.settings = { theme: 'auto', consentGiven: true })],
    ['settings bật aiAssist bằng khoá lạ', (b) => (b.settings = { features: { aiAssistBackend: true } })],
    ['payload chuỗi quá dài', (b) => (b.data.events[0].payload.big = 'x'.repeat(2001))],
    ['instance có trường lạ', (b) => (Object.values(b.data.sessions.find((x) => Object.keys(x.instances).length).instances)[0].html = '<div>')],
  ];
  for (const [name, mutate] of cases) {
    const bun = await bundle();
    mutate(bun);
    await expectRejected(await target(), bun, 'schema_invalid').catch((e) => {
      throw new Error(name + ': ' + e.message);
    });
  }
  assert.equal({}.polluted, undefined, 'không ô nhiễm prototype');
});

test('payload lồng quá sâu (> 12 cấp) bị từ chối', async () => {
  const bun = await bundle();
  let o = {};
  bun.data.events[0].payload.deep = o;
  for (let i = 0; i < 15; i++) o = o.n = {};
  await expectRejected(await target(), bun, 'schema_invalid');
});

test('khoá trùng trong cùng một file → duplicate_id; event không thuộc phiên nào → orphan_event', async () => {
  for (const store of ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge']) {
    const bun = await bundle();
    bun.data[store].push(clone(bun.data[store][0]));
    await expectRejected(await target(), bun, 'duplicate_id');
  }
  const bun = await bundle();
  bun.data.events[0].sessionId = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
  await expectRejected(await target(), bun, 'orphan_event');
});

test('nhập lại nhiều lần không nhân bản dữ liệu; globalSeq vẫn duy nhất', async () => {
  const bun = await bundle();
  const dst = await target();
  const text = JSON.stringify(bun);
  const c1 = await dst.LAC.JsonExport.importText({ db: dst.db, text });
  const after1 = await dump(dst.db);
  for (let i = 0; i < 3; i++) {
    const c = await dst.LAC.JsonExport.importText({ db: dst.db, text });
    assert.equal(c.sessions + c.events + c.results + c.notes + c.reviewItems + c.knowledge, 0);
  }
  const ev = await dst.db.getAll('events');
  assert.equal(ev.length, c1.events + (await target().then(async (t) => (await t.db.getAll('events')).length)));
  assert.equal(new Set(ev.map((e) => e.globalSeq)).size, ev.length);
  // dữ liệu không đổi sau các lần nhập lại (meta có thể giữ nguyên)
  assert.equal(JSON.parse(await dump(dst.db)).sessions.length, JSON.parse(after1).sessions.length);
});

test('nhập là NGUYÊN TỬ: lỗi ghi giữa chừng (vi phạm unique index) → huỷ toàn bộ, DB giữ nguyên', async () => {
  const dst = await target();
  const before = await dump(dst.db);
  const ev = (await bundle()).data.events;
  const a = { ...ev[0], globalSeq: 900001 };
  const bDup = { ...ev[1], globalSeq: 900001 }; // trùng unique index byGlobalSeq
  await assert.rejects(
    dst.db.write([
      { store: 'sessions', type: 'put', value: (await bundle()).data.sessions[0] },
      { store: 'events', type: 'add', value: a },
      { store: 'events', type: 'add', value: bDup },
    ])
  );
  assert.equal(await dump(dst.db), before);
});

test('settings trong file KHÔNG được nhập; bản xuất v0.1.0 (schema 1.0.0) vẫn nhập được', async () => {
  const dst = await target();
  const settingsBefore = await dst.storage.getSettings();
  const bun = await bundle();
  bun.settings = { theme: 'dark', features: { collectTagStats: true }, time: { heartbeatSec: 5 } };
  await dst.LAC.JsonExport.importText({ db: dst.db, text: JSON.stringify(bun) });
  assert.deepEqual(await dst.storage.getSettings(), settingsBefore);
  const legacy = require('../fixtures/legacy-v0.1.0-export.json');
  assert.equal(legacy.schemaVersion, '1.0.0');
  const d2 = backend();
  const c = await d2.LAC.JsonExport.importText({ db: d2.db, text: JSON.stringify(legacy) });
  assert.equal(c.sessions, legacy.data.sessions.length);
  for (const s of await d2.db.getAll('sessions')) assert.equal(s.testData, true, 'resultId 39997781 → gắn testData');
});

test('validator nhúng và Ajv cho cùng kết luận trên 400 biến thể ngẫu nhiên của bản xuất', async () => {
  const V = require('../../extension/src/shared/schemaValidator.js');
  const own = new V(SCHEMA, { maxErrors: 1, maxDepth: 64 });
  const a = ajv();
  const base = await bundle();
  let seed = 20261216;
  const rnd = (n) => ((seed = (seed * 48271) % 2147483647) % n);
  const paths = [];
  (function walk(o, p, d) {
    if (d > 7) return;
    if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], p.concat(k), d + 1);
    paths.push(p);
  })(base, [], 0);
  const junk = [null, 0, -1, 1.5, '', 'x', 'SECRET_x', true, [], {}, 1e14, '2026-12-16T00:00:00Z', 'ba1f94f9-3899-4008-afd1-c6b5f866dc3e'];
  let disagreements = [];
  let invalid = 0;
  for (let i = 0; i < 400; i++) {
    const b = clone(base);
    const p = paths[rnd(paths.length)];
    if (!p.length) continue;
    let parent = b;
    for (const k of p.slice(0, -1)) parent = parent[k];
    const key = p[p.length - 1];
    const op = rnd(3);
    if (op === 0) parent[key] = clone(junk[rnd(junk.length)]);
    else if (op === 1 && !Array.isArray(parent)) delete parent[key];
    else if (parent[key] && typeof parent[key] === 'object' && !Array.isArray(parent[key])) parent[key]['extra_' + i] = 1;
    else parent[key] = clone(junk[rnd(junk.length)]);
    const o = own.validate(b).valid;
    const x = a(b);
    if (!x) invalid++;
    if (o !== x) disagreements.push({ path: p.join('/'), op, own: o, ajv: x });
  }
  assert.deepEqual(disagreements, [], 'validator nhúng phải đồng ý với Ajv');
  assert.ok(invalid > 100, 'đa số biến thể phải không hợp lệ (đảm bảo phép thử có ý nghĩa): ' + invalid);
});

test('v0.3.1 QA-01: validator nhúng và Ajv (date-time chặt, độc lập) cùng kết luận cho ngày không tồn tại / năm nhuận', async () => {
  const Own = require('../../extension/src/shared/schemaValidator.js');
  const own = new Own(SCHEMA);
  const v = ajv();
  const cases = [
    ['2026-02-30T08:00:00.000Z', false],
    ['2025-02-29T08:00:00.000Z', false],
    ['2026-04-31T08:00:00.000Z', false],
    ['2026-12-15T24:00:00.000Z', false],
    ['2024-02-29T08:00:00.000Z', true],
    ['2026-12-15T23:59:59.999Z', true],
  ];
  for (const [ts, expected] of cases) {
    const bun = await bundle();
    bun.data.events[0].timestamp = ts;
    assert.equal(own.validate(bun).valid, expected, `validator nhúng: ${ts}`);
    assert.equal(v(bun), expected, `Ajv: ${ts}`);
  }
});
