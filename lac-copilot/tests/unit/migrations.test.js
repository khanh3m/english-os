'use strict';
/*
 * v0.2.0 — Chuyển đổi dữ liệu có phiên bản (UNIT, fake-indexeddb).
 * Mô phỏng cập nhật v0.1.0 → v0.2.0 và v0.1.1 → v0.2.0 KHÔNG gỡ cài đặt: DB cũ giữ nguyên, extension mới khởi động
 * trên cùng IndexedDB. Kiểm tra: không mất/không xoá dữ liệu, chạy tiếp được khi bị ngắt, lỗi giữa lô không ghi dở,
 * chạy lại không đổi gì (idempotent), lỗi khởi tạo storage không ném ra ngoài.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { IDBFactory } = require('fake-indexeddb');
const { backend, clock, page } = require('../helpers/env.js');

const legacy = require('../fixtures/legacy-v0.1.0-export.json');
const clone = (x) => JSON.parse(JSON.stringify(x));
const byId = (arr, k) => Object.fromEntries(arr.map((x) => [x[k], x]));

/** Ghi trực tiếp bản ghi "như v0.1.0 đã lưu" (không qua tracker mới). */
async function seedV010(b) {
  const ops = [];
  for (const s of legacy.data.sessions) ops.push({ store: 'sessions', type: 'put', value: clone(s) });
  for (const e of legacy.data.events) ops.push({ store: 'events', type: 'put', value: clone(e) });
  for (const r of legacy.data.results) ops.push({ store: 'results', type: 'put', value: clone(r) });
  await b.db.write(ops);
}

/** Dữ liệu kiểu v0.1.1: tạo qua tracker rồi bỏ trường compat (v0.1.1 chưa có trường này). */
async function seedV011(b, n = 5) {
  for (let i = 0; i < n; i++) {
    const p = page(b.LAC, b.now, { pageType: 'EXAM_PRACTICE', testId: String(900100 + i), tabId: 10 + i, detection: { mode: 'PRACTICE', testTitle: i % 2 ? 'IELTS Reading Mock ' + i : 'ETS TOEIC Mock ' + i } });
    await b.tracker.ingest([p.enter()], { tabId: 10 + i });
    b.now.add(1000);
  }
  const all = await b.db.getAll('sessions');
  await b.db.write(all.map((s) => {
    const x = clone(s);
    delete x.compat;
    x.schemaVersion = '1.1.0';
    return { store: 'sessions', type: 'put', value: x };
  }));
}

async function snapshot(db) {
  const out = {};
  for (const st of ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge']) out[st] = await db.getAll(st);
  return out;
}

function assertOnlyCompatAdded(before, after) {
  for (const st of ['events', 'results', 'notes', 'reviewItems', 'knowledge']) assert.deepEqual(after[st], before[st], st + ' không đổi');
  assert.equal(after.sessions.length, before.sessions.length, 'không mất phiên nào');
  const a = byId(after.sessions, 'sessionId');
  for (const s of before.sessions) {
    const { compat, ...rest } = a[s.sessionId];
    const { compat: _old, ...restBefore } = s;
    assert.deepEqual(rest, restBefore, 'mọi trường cũ giữ nguyên: ' + s.sessionId);
    if (s.kind !== 'PERSONAL') assert.ok(compat, 'đã bổ sung compat: ' + s.sessionId);
  }
}

test('v0.1.0 → v0.2.0 (cùng IndexedDB, không gỡ cài đặt): chỉ BỔ SUNG compat, không xoá/không đổi dữ liệu cũ', async () => {
  const factory = new IDBFactory();
  const old = backend({ factory, name: 'upd-010' });
  await seedV010(old);
  const before = await snapshot(old.db);
  await old.db.close();
  // "Extension v0.2.0 khởi động": mở lại cùng DB, chạy migration.
  const b = backend({ factory, name: 'upd-010' });
  const m = new b.LAC.Migrations({ db: b.db });
  // v0.4.0: thêm bước 0002 (Knowledge 1.3) — fixture v0.1.0 không có kiến thức nên bước này quét 0 bản ghi.
  assert.deepEqual(await m.pending(), ['0001-session-compat-backfill', '0002-knowledge-v13-backfill']);
  const r = await m.run();
  assert.equal(r.done, true);
  assert.equal(r.migrated, legacy.data.sessions.filter((s) => s.kind !== 'PERSONAL').length);
  const after = await snapshot(b.db);
  assertOnlyCompatAdded(before, after);
  const exam = after.sessions.find((s) => s.kind === 'EXAM');
  assert.deepEqual(exam.compat, { examFamily: 'TOEIC', section: null, layoutFamily: 'TOEIC_DEFAULT', supportLevel: 'SUPPORTED', source: 'migration' });
  assert.deepEqual(await m.pending(), []);
  // Dữ liệu sau migration vẫn xuất ra được và hợp lệ theo DATA_SCHEMA hiện hành (1.3.0).
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: b.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'v' });
  assert.equal(b.LAC.JsonExport.validateBundle(bundle), true);
});

test('v0.1.1 → v0.2.0: phiên TOEIC → SUPPORTED, phiên IELTS → UNVERIFIED; chạy lại không đổi gì (idempotent)', async () => {
  const factory = new IDBFactory();
  const old = backend({ factory, name: 'upd-011' });
  await seedV011(old, 6);
  const before = await snapshot(old.db);
  const b = backend({ factory, name: 'upd-011' });
  const m = new b.LAC.Migrations({ db: b.db });
  await m.run();
  const after = await snapshot(b.db);
  assertOnlyCompatAdded(before, after);
  for (const s of after.sessions) {
    if (/IELTS/.test(s.testTitle)) assert.equal(s.compat.supportLevel, 'UNVERIFIED');
    else assert.equal(s.compat.supportLevel, 'SUPPORTED');
  }
  const again = await new b.LAC.Migrations({ db: b.db }).run();
  assert.equal(again.done, true);
  assert.deepEqual(again.ran, []);
  assert.deepEqual(await snapshot(b.db), after, 'chạy lại: không ghi thêm gì');
});

test('bị NGẮT giữa chừng (service worker dừng sau 1 lô) → lần khởi động sau chạy TIẾP từ con trỏ, không trùng, không sót', async () => {
  const factory = new IDBFactory();
  const b0 = backend({ factory, name: 'upd-int' });
  await seedV011(b0, 7);
  const before = await snapshot(b0.db);
  const r1 = await new b0.LAC.Migrations({ db: b0.db }).run({ batchSize: 2, maxBatches: 1 });
  assert.equal(r1.done, false);
  assert.equal(r1.scanned, 2);
  const st = await b0.db.get('meta', 'migrations');
  assert.equal(st.running.scanned, 2, 'con trỏ đã lưu cùng lô đầu');
  assert.equal((await b0.db.getAll('sessions')).filter((s) => s.compat).length, 2);
  await b0.db.close();
  // khởi động lại
  const b = backend({ factory, name: 'upd-int' });
  const writes = [];
  const m = new b.LAC.Migrations({ db: b.db, onBatch: ({ ops }) => writes.push(ops.filter((o) => o.store === 'sessions').map((o) => o.value.sessionId)) });
  const r2 = await m.run({ batchSize: 2 });
  assert.equal(r2.done, true);
  assert.equal(r2.scanned, 5, 'chỉ quét phần còn lại');
  const touched = writes.flat();
  assert.equal(new Set(touched).size, touched.length, 'không bản ghi nào bị chuyển hai lần');
  assertOnlyCompatAdded(before, await snapshot(b.db));
  const done = (await b.db.get('meta', 'migrations')).applied['0001-session-compat-backfill'];
  assert.equal(done.scanned, 7);
  assert.equal(done.migrated, 7);
});

test('lỗi giữa một lô → lô đó KHÔNG được ghi (all-or-nothing), lastError được ghi, lần sau thử lại thành công', async () => {
  const b = backend({ name: 'upd-fail' });
  await seedV011(b, 4);
  const before = await snapshot(b.db);
  let n = 0;
  const failing = new b.LAC.Migrations({
    db: b.db,
    onBatch: async ({ ops }) => {
      if (++n === 2) {
        // mô phỏng transaction bị huỷ: thêm thao tác không hợp lệ → Db.write ném lỗi, cả lô bị rollback
        ops.push({ store: 'sessions', type: 'bogus' });
      }
    },
  });
  const r = await failing.run({ batchSize: 2 });
  assert.equal(r.done, false);
  assert.ok(r.error);
  const mid = await b.db.getAll('sessions');
  assert.equal(mid.filter((s) => s.compat).length, 2, 'chỉ lô 1 đã ghi; lô 2 không ghi dở');
  assert.equal(mid.length, before.sessions.length, 'không mất bản ghi');
  const meta = await b.db.get('meta', 'migrations');
  assert.equal(meta.lastError.id, '0001-session-compat-backfill');
  assert.equal(meta.running.scanned, 2);
  const r2 = await new b.LAC.Migrations({ db: b.db }).run({ batchSize: 2 });
  assert.equal(r2.done, true);
  assertOnlyCompatAdded(before, await snapshot(b.db));
  assert.equal((await b.db.get('meta', 'migrations')).lastError, null);
});

test('IndexedDB không mở được (lỗi khởi tạo storage) → run() trả về lỗi, KHÔNG ném, KHÔNG xoá gì', async () => {
  const brokenFactory = {
    open() {
      const req = {};
      setTimeout(() => {
        req.error = new Error('QuotaExceededError (mô phỏng)');
        req.onerror && req.onerror();
      }, 0);
      return req;
    },
  };
  const LAC = require('../helpers/env.js').loadAll();
  const db = new LAC.Db(brokenFactory, 'broken');
  const r = await new LAC.Migrations({ db }).run();
  assert.equal(r.done, false);
  assert.match(r.error, /Quota/);
});

test('summary() cho Diagnostics: chỉ id bước + số đếm, không chứa dữ liệu người dùng', async () => {
  const b = backend({ name: 'upd-sum', now: clock() });
  await seedV011(b, 2);
  const m = new b.LAC.Migrations({ db: b.db });
  const s0 = await m.summary();
  assert.deepEqual(s0.pending, ['0001-session-compat-backfill', '0002-knowledge-v13-backfill']);
  await m.run();
  const s1 = await m.summary();
  assert.deepEqual(s1.applied, ['0001-session-compat-backfill', '0002-knowledge-v13-backfill']);
  assert.equal(s1.targetSchema, '1.3.0');
  assert.ok(!JSON.stringify(s1).includes('Mock'));
});

test('Db.write nguyên tử: op không hợp lệ hoặc bản ghi thiếu khoá ở GIỮA danh sách → không ghi gì (regression v0.2.0)', async () => {
  const b = backend({ name: 'atomic' });
  const ok = (id) => ({ store: 'notes', type: 'put', value: { noteId: id, text: 'x' } });
  await assert.rejects(b.db.write([ok('n1'), { store: 'notes', type: 'bogus' }, ok('n2')]), /không hợp lệ/);
  await assert.rejects(b.db.write([ok('n3'), { store: 'nope', type: 'put', value: {} }]), /không hợp lệ/);
  await assert.rejects(b.db.write([ok('n4'), { store: 'notes', type: 'put', value: { text: 'thiếu noteId' } }, ok('n5')]));
  assert.deepEqual(await b.db.getAll('notes'), [], 'không bản ghi nào được commit');
  await b.db.write([ok('n6')]);
  assert.equal((await b.db.getAll('notes')).length, 1);
});
