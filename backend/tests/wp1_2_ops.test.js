// Nhóm OPS — WP1.2 D4: TLS fail-closed trong mọi cấu hình URL (IDA-06-001 + đường vòng ?host= phát hiện khi rà),
// script deploy tương thích DB 0.3.x (IDA-06-002), tính nguyên tử migration (IDA-06-003), favicon máy chủ V3.7 (CODEX-QA-05).
// Không cần mạng ngoài; không thao tác cloud.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { connectionConfig } from '../supabase/functions/_shared/eos/db.js';
import { DB_STATES, dbStateOk, srsStateOk, FULL_DB_VERSION, ROUTES_DB_VERSION } from '../scripts/remote-deploy.mjs';
import { EXPECTED_BY_MIGRATIONS, transactionControlStatements, buildMigrationRequest, listMigrations } from '../../central-db/scripts/remote.mjs';
import { startFrontend } from '../scripts/serve-frontend.mjs';
import { toApiError } from '../supabase/functions/_shared/eos/errors.js';

const { parse } = createRequire(import.meta.url)('pg-connection-string');
const CA = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUZmFrZQ==\n-----END CERTIFICATE-----';
const REMOTE = 'postgresql://eos_api:x@db.example.com:6543/postgres';

test('OPS1 (IDA-06-001): không CA — sslmode trùng / khác hoa thường / kèm ssl, uselibpqcompat → từ chối (trước: verify-full&disable được nhận)', () => {
  for (const q of ['sslmode=verify-full&sslmode=disable', 'sslmode=disable&sslmode=verify-full', 'SSLMODE=disable&sslmode=verify-full',
    'sslmode=verify-full&SSLMODE=verify-full', 'sslmode=verify-full&ssl=false', 'sslmode=verify-full&uselibpqcompat=true', 'sslmode=require',
    'sslmode=VERIFY-FULL', 'SslMode=verify-full', '']) {
    assert.throws(() => connectionConfig(`${REMOTE}${q ? '?' + q : ''}`), /TLS có xác minh/, q);
  }
});

test('OPS2: cấu hình được chấp nhận thì pg THẬT SỰ bật TLS (đối chiếu bằng chính pg-connection-string)', () => {
  const ok = connectionConfig(`${REMOTE}?sslmode=verify-full&application_name=eos-api`);
  assert.ok(parse(ok.connectionString).ssl, 'verify-full → ssl bật');
  const pinned = connectionConfig(`${REMOTE}?sslmode=disable&SSLMODE=disable&Ssl=false&uselibpqcompat=true&application_name=x`, CA);
  assert.equal(pinned.connectionString, `${REMOTE}?application_name=x`, 'có CA: bỏ mọi tham số TLS, kể cả chữ hoa');
  assert.equal(pinned.ssl.rejectUnauthorized, true);
});

test('OPS3 (mới, WP1.2): ?host= / hostaddr / port trong query bị từ chối — trước: URL 127.0.0.1?host=máy-từ-xa qua kiểm tra loopback, kết nối KHÔNG TLS', () => {
  const bypass = 'postgresql://eos_api:x@127.0.0.1:5432/postgres?host=db.example.com';
  assert.equal(parse(bypass).host, 'db.example.com', 'tiền đề: pg dùng host trong query');
  for (const u of [bypass, 'postgresql://u:p@localhost/x?HOST=db.example.com', 'postgresql://u:p@127.0.0.1/x?hostaddr=203.0.113.9',
    `${REMOTE}?sslmode=verify-full&port=5432`]) {
    assert.throws(() => connectionConfig(u), /host\/hostaddr\/port/, u);
    assert.throws(() => connectionConfig(u, CA), /host\/hostaddr\/port/, u + ' (có CA)');
  }
  assert.deepEqual(connectionConfig('postgresql://u:p@127.0.0.1:54322/postgres'), { connectionString: 'postgresql://u:p@127.0.0.1:54322/postgres' }, 'stack cục bộ giữ nguyên');
});

test('OPS4 (IDA-06-002, G1-F-04): remote-deploy chấp nhận 10/0.2.0, 11/0.3.0, 12/0.3.1, 13/0.3.2 (WP4), 14/0.3.3 (SRS v2), 15/0.3.4 (G1 Stabilization); trạng thái lạ bị chặn; khớp bảng của remote.mjs', () => {
  assert.equal(dbStateOk({ n: 10, v: '0.2.0' }), true);
  assert.equal(dbStateOk({ n: 11, v: '0.3.0' }), true, 'trước: chặn deploy ngay sau G1');
  assert.equal(dbStateOk({ n: 12, v: '0.3.1' }), true);
  assert.equal(dbStateOk({ n: 13, v: '0.3.2' }), true);
  assert.equal(dbStateOk({ n: 14, v: '0.3.3' }), true, 'ADR-0007: dừng sau 0014 là trạng thái hợp lệ');
  assert.equal(dbStateOk({ n: 15, v: '0.3.4' }), true, 'G1 = 0011–0015');
  for (const r of [{ n: 12, v: '0.3.0' }, { n: 11, v: '0.3.1' }, { n: 13, v: '0.3.1' }, { n: 14, v: '0.3.2' }, { n: 15, v: '0.3.3' }, { n: 16, v: '0.3.5' }, { n: 9, v: '0.1.0' }, null]) assert.equal(dbStateOk(r), false, JSON.stringify(r));
  assert.deepEqual(DB_STATES, Object.fromEntries(Object.entries(EXPECTED_BY_MIGRATIONS).map(([n, e]) => [n, e.dbVersion])));
  // G1-F-04: thuật toán SRS — khớp remote.mjs (srsAlgorithm) ở mọi trạng thái; FULL_DB_VERSION = đích G1, route 0.2.0 cần 0.3.2.
  for (const [n, e] of Object.entries(EXPECTED_BY_MIGRATIONS)) {
    assert.equal(srsStateOk({ n: Number(n), v: e.dbVersion, s: e.srsAlgorithm }), true, `${n}/${e.dbVersion}`);
    assert.equal(srsStateOk({ n: Number(n), v: e.dbVersion, s: e.srsAlgorithm === null ? '2' : null }), false, `${n}: lệch metadata SRS bị chặn`);
  }
  assert.equal(srsStateOk({ n: 15, v: '0.3.4', s: '1' }), false);
  assert.equal(FULL_DB_VERSION, EXPECTED_BY_MIGRATIONS[Math.max(...Object.keys(EXPECTED_BY_MIGRATIONS).map(Number))].dbVersion, 'FULL_DB_VERSION = phiên bản cao nhất remote.mjs biết');
  assert.equal(ROUTES_DB_VERSION, '0.3.2');
});

test('OPS5 (IDA-06-003): BEGIN/COMMIT/ROLLBACK/END/START TRANSACTION top-level bị phát hiện; begin/end trong $$ / chú thích / chuỗi thì không', () => {
  assert.deepEqual(transactionControlStatements('create table a(x int);\nBEGIN;\ninsert into a values (1);\ncommit;'), ['BEGIN', 'commit']);
  assert.deepEqual(transactionControlStatements('select 1; start transaction; rollback; end; abort; savepoint s;').length, 5);
  assert.deepEqual(transactionControlStatements(
    "do $$ begin perform 1; end $$;\n-- commit;\n/* rollback; /* lồng */ */ select 'commit;', E'\\';commit;', \"begin\" from t;\n" +
    'create function f() returns int language plpgsql as $fn$ begin return 1; end $fn$;'), []);
  assert.throws(() => buildMigrationRequest({ version: '20990101000000', name: 'x', file: 'x.sql', sql: 'create table z(i int);\ncommit;\ncreate table y(i int);', sha: 'x' }), /EOS_TX_CONTROL/);
  for (const m of listMigrations()) assert.deepEqual(transactionControlStatements(m.sql), [], `${m.file} sạch`);
});

test('OPS5b (WP12-F02): thẻ đô-la Unicode ($việt$, $ñ$) và thẻ chứa chữ số không bị coi là BEGIN/END top-level; lệnh thật bên ngoài vẫn bị bắt', () => {
  // Trước (944fec8): regex thẻ chỉ ASCII → "END $việt$" trong thân hàm bị báo dương tính giả (probe G1M-06 của Antigravity).
  const fn = (tag) => `create function f() returns int language plpgsql as ${tag} begin return 1; end ${tag};`;
  for (const tag of ['$việt$', '$ñ$', '$bản_2$', '$Đ9$', '$t1$']) assert.deepEqual(transactionControlStatements(fn(tag)), [], tag);
  assert.deepEqual(transactionControlStatements(fn('$việt$') + '\ncommit;'), ['commit'], 'commit top-level sau thân Unicode vẫn bị bắt');
  assert.deepEqual(transactionControlStatements('select $1; begin;'), ['begin'], '$1 (tham số) không phải thẻ đô-la');
  assert.deepEqual(transactionControlStatements('select a$b$; commit;'), ['commit'], 'a$b$ là định danh, không mở chuỗi đô-la');
  assert.deepEqual(transactionControlStatements('select việt$x$; commit;'), ['commit'], 'định danh Unicode chứa $ không mở chuỗi đô-la');
});

test('OPS5c (G1-F-01/0015): 55P03 lock_not_available (xoá chờ khoá đồng bộ quá lock_timeout) → 503 thử lại, không 500; 23503 vẫn 500', () => {
  const e = toApiError(Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' }));
  assert.equal(e.status, 503);
  assert.equal(e.code, 'service_unavailable');
  assert.equal(e.retry, 'backoff');
  assert.equal(e.headers['Retry-After'], '30');
  // 23503 không bị che thành lỗi tạm thời (G1-F-02 được sửa ở DB — không bằng cách đổi ánh xạ).
  assert.equal(toApiError(Object.assign(new Error('fk'), { code: '23503' })).status, 500);
  // Mức cô lập sai (0A000) là lỗi cấu hình máy chủ → 500, không gợi ý thử lại vô hạn như lỗi tạm thời.
  assert.equal(toApiError(Object.assign(new Error('eos:isolation_unsupported'), { code: '0A000' })).status, 500);
});

test('OPS6 (CODEX-QA-05): máy chủ V3.7 trả /favicon.ico 204 (không console error), đường dẫn ngoài danh sách vẫn 404', async () => {
  const web = await startFrontend({ port: 0 });
  try {
    const port = web.server.address().port;
    const base = `http://127.0.0.1:${port}`;
    const fav = await fetch(`${base}/favicon.ico`);
    assert.equal(fav.status, 204);
    assert.equal((await fav.arrayBuffer()).byteLength, 0);
    for (const p of ['/favicon.png', '/../CLAUDE.md', '/.env', '/favicon.ico/../CLAUDE.md']) assert.equal((await fetch(base + p)).status, 404, p);
    assert.equal((await fetch(`${base}/`)).status, 200);
  } finally { await web.close(); }
});
