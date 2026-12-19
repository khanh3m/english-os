'use strict';
// CODEX-QA-04: báo cáo benchmark không gắn cố định tên image; chỉ ghi khi xác minh được container = cụm đang đo.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const load = () => import(path.join(__dirname, '../../scripts/perf-env.mjs'));
const docker = (map) => (args) => map[args[0]] ?? null;

test('PE1: không chỉ định container (PostgreSQL trên máy chủ) → image null, unknown; không gọi docker', async () => {
  const { detectImage } = await load();
  let called = false;
  const r = detectImage({ container: undefined, connectedSystemId: '1', runDocker: () => { called = true; return 'x'; } });
  assert.deepEqual([r.image, r.imageSource, called], [null, 'unknown', false]);
});

test('PE2: container có system_identifier khác cụm đang đo → image null, unverified', async () => {
  const { detectImage } = await load();
  const r = detectImage({ container: 'eosdb', connectedSystemId: '111', runDocker: docker({ inspect: 'supabase/postgres:17.12.0.006', exec: '222' }) });
  assert.deepEqual([r.image, r.imageSource], [null, 'unverified']);
});

test('PE3: docker không có / lỗi → image null, unverified', async () => {
  const { detectImage } = await load();
  assert.equal(detectImage({ container: 'eosdb', connectedSystemId: '111', runDocker: () => null }).image, null);
  assert.equal(detectImage({ container: 'eosdb', connectedSystemId: null, runDocker: docker({ inspect: 'img', exec: '111' }) }).imageSource, 'unverified');
});

test('PE4: cùng system_identifier → ghi image thật của container, docker_verified', async () => {
  const { detectImage } = await load();
  const r = detectImage({ container: 'eosdb', connectedSystemId: '111', runDocker: docker({ inspect: 'postgres:17-alpine', exec: '111' }) });
  assert.deepEqual([r.image, r.imageSource], ['postgres:17-alpine', 'docker_verified']);
});

test('PE5: perf.mjs không còn literal tên image', () => {
  const src = require('node:fs').readFileSync(path.join(__dirname, '../../scripts/perf.mjs'), 'utf8');
  assert.ok(!/supabase\/postgres:17/.test(src), 'perf.mjs không được ghi cứng tên image');
  assert.match(src, /detectImage\(/);
});
