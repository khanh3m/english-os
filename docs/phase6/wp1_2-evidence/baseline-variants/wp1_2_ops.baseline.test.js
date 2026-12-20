// Nhóm OPS — WP1.2 D4: TLS fail-closed trong mọi cấu hình URL (IDA-06-001 + đường vòng ?host= phát hiện khi rà),
// script deploy tương thích DB 0.3.x (IDA-06-002), tính nguyên tử migration (IDA-06-003), favicon máy chủ V3.7 (CODEX-QA-05).
// Không cần mạng ngoài; không thao tác cloud.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { connectionConfig } from '../supabase/functions/_shared/eos/db.js';
import fs from 'node:fs';
import { buildMigrationRequest } from '../../central-db/scripts/remote.mjs';
import { startFrontend } from '../scripts/serve-frontend.mjs';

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

// [biến thể baseline] OPS4/OPS5 chỉ dùng API cũ: remote-deploy.mjs cũ chạy main() khi import nên kiểm bằng mã nguồn.
test('OPS4-baseline (IDA-06-002): remote-deploy không được cứng điều kiện 0.2.0/10', () => {
  const src = fs.readFileSync(new URL('../scripts/remote-deploy.mjs', import.meta.url), 'utf8');
  assert.ok(!/r\.v === '0\.2\.0' && r\.n === 10/.test(src), 'cứng 0.2.0/10 → chặn deploy sau G1');
});
test('OPS5-baseline (IDA-06-003): buildMigrationRequest từ chối COMMIT top-level', () => {
  assert.throws(() => buildMigrationRequest({ version: '20990101000000', name: 'x', file: 'x.sql', sql: 'create table z(i int);\ncommit;\ncreate table y(i int);', sha: 'x' }), /EOS_TX_CONTROL/);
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
