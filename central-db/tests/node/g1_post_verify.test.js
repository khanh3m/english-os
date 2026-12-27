'use strict';
/* Hậu kiểm G1 (scripts/sql/g1-post-verify.sql): câu SQL chỉ đọc PO chạy trên dev phải ĐẠT ở 17/0.3.6 với dữ liệu tổng hợp thật sự
 * đi qua hàm nạp, và phải BÁO TRƯỢT khi chưa áp G1, sai checksum, trùng, hồi sinh hoặc mất dữ liệu đã ack. Chỉ DB cục bộ eos_*. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { connect, url, uuid, syncReadyUser, pushEvents, pushEntities, wrap, asUser } = require('../lib/db');
const F = require('../lib/fixtures');

const SQL = fs.readFileSync(path.join(__dirname, '../../scripts/sql/g1-post-verify.sql'), 'utf8');
const NAME = 'eos_g1_post';
const quiet = { log: () => {} };
const at = (name) => { const u = new URL(url()); u.pathname = '/' + name; return u.toString(); };
let c, db;
// Chạy trong giao dịch READ ONLY: chứng minh câu lệnh không ghi gì.
const run = async (q = c) => { await q.query('begin read only'); try { return (await q.query(SQL)).rows[0].g1_post_verify; } finally { await q.query('rollback'); } };
// Phá dữ liệu trong giao dịch rồi hoàn tác.
const broken = async (sql) => { await c.query('begin'); try { await c.query(sql); return (await c.query(SQL)).rows[0].g1_post_verify; } finally { await c.query('rollback'); } };

test.before(async () => {
  db = await import('../../scripts/db.mjs');
  await db.resetDb(NAME, { migrateAll: false, ...quiet });
  await db.migrate(NAME, { to: '20261217000100', ...quiet });
  c = await connect(at(NAME));
});
test.after(async () => { await c.end(); });

test('PV-1: chưa áp G1 (10/0.2.0) → câu lệnh vẫn chạy, pass = false, nói rõ còn 10 migration', async () => {
  const r = await run();
  assert.equal(r.pass, false);
  assert.equal(r.schema.migrations, 10);
  assert.equal(r.schema.db_version, '0.2.0');
});

test('PV-2: áp đủ 17, có dữ liệu nạp qua hàm thật → pass; không lộ định danh', async () => {
  await db.migrate(NAME, quiet);
  const { uid, device } = await syncReadyUser(c);
  const sid = uuid();
  const ev = [1, 2, 3].map((n) => F.event(sid, n));
  const batch = uuid();
  const r1 = await pushEvents(c, uid, device, ev, batch);
  assert.equal(r1.acked.length, 3);
  await pushEvents(c, uid, device, ev, batch);   // gửi lại cùng lô
  await pushEvents(c, uid, device, ev);          // cùng event, lô khác → duplicate
  const b = F.remapIds(F.v12()).data;
  const r2 = await pushEntities(c, uid, device, 'session', wrap(b.sessions.slice(0, 1)));
  assert.equal(r2.rejected.length, 0, JSON.stringify(r2.rejected));
  const r = await run();
  assert.equal(r.pass, true, JSON.stringify(r.schema));
  assert.equal(r.rows.learning_events, 3);
  const text = JSON.stringify(r);
  for (const id of [uid, device, sid, batch]) assert.ok(!text.includes(id), 'không chứa định danh');
});

test('PV-3: từng loại sự cố đều làm pass = false và chỉ đúng chỗ', async () => {
  const cases = [
    ['checksum lệch', `update supabase_migrations.eos_migration_checksums set sha256 = repeat('0', 64) where version = '20261222000300'`, (s) => s.checksum_ok === 16],
    ['thiếu migration cuối', `delete from supabase_migrations.schema_migrations where version = '20261222000300'`, (s) => s.migrations === 16],
    ['tắt RLS', `alter table eos.learning_events disable row level security`, (s) => s.tables_without_rls === 1],
    ['anon có quyền', `grant usage on schema eos to anon`, (s) => s.anon_usage === true],
    ['event trùng', `insert into eos.learning_events select (jsonb_populate_record(null::eos.learning_events, to_jsonb(e) || jsonb_build_object('event_id', n.id, 'idempotency_key', n.id))).* from (select * from eos.learning_events limit 1) e, (select gen_random_uuid() as id) n`, (s) => s.dup_events === 1],
    ['phiên đã xoá mà còn dòng', `insert into eos.data_tombstones (user_id, entity_type, entity_key, reason) select user_id, 'session', session_id::text, 'user_request' from eos.learning_sessions limit 1`, (s) => s.resurrected === 1],
    ['mất dữ liệu đã ack', `delete from eos.learning_events`, (s) => s.acked_but_missing === 1],
  ];
  for (const [name, sql, check] of cases) {
    const r = await broken(sql);
    assert.equal(r.pass, false, name);
    assert.ok(check(r.schema), `${name}: ${JSON.stringify(r.schema)}`);
  }
  assert.equal((await run()).pass, true, 'mọi thay đổi đã hoàn tác');
});

test('PV-4: người dùng tự xoá toàn bộ dữ liệu không bị báo là mất dữ liệu', async () => {
  const uid = (await c.query('select user_id from eos.profiles')).rows[0].user_id;
  await asUser(c, uid, (q) => q.query(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`));
  const r = await run();
  assert.equal(r.pass, true, JSON.stringify(r.schema));
  assert.equal(r.rows.learning_events, 0);
});
