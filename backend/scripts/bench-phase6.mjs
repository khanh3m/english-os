// BL-16 / TDR-14 — đo LOCAL (loopback, Node gateway, KHÔNG phải Supabase cloud), dữ liệu TỔNG HỢP:
//   A. GET /v1/knowledge/progress và /due với kho 1.000 / 5.000 / 20.000 mục, 6 lượt ôn mỗi mục;
//   B. người dùng B gọi /v1/sync/status khi người dùng A có 1 / 3 / 8 thiết bị cùng gửi event qua CHUNG một pool kết nối (mặc định 3).
// Chạy: node scripts/stack.mjs up && node scripts/bench-phase6.mjs --out <file.json>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gateway, readyUser, api, uuid, event, superDb } from '../tests/helpers.js';

const i = process.argv.indexOf('--out');
const OUT = i > 0 ? path.resolve(process.argv[i + 1]) : null;
const SIZES = [1000, 5000, 20000];
const REVIEWS = 6;
const T0 = Date.now() - 60 * 86400000;
const stats = (ms) => {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p) => +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(1);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: q(1) };
};
const timed = async (fn) => { const t = performance.now(); const r = await fn(); return [performance.now() - t, r]; };
const ok = (r, what) => { if (r.status !== 200) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r; };
const know = (n) => { const id = uuid(); return { knowledgeId: id, type: 'vocabulary', title: 'từ ' + id, fields: { word: 'w' + id, meaning: 'nghĩa ' + n }, note: '', tags: [],
  errorCategory: null, source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false, createdAt: T0, updatedAt: T0,
  schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed', learningStatus: 'learning' }; };

async function seed(u, size) {
  await superDb(async (c) => {
    const claims = JSON.stringify({ sub: u.userId, role: 'authenticated' });
    for (let n = 0; n < size; n += 50) {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true), set_config('role', 'authenticated', true)`, [claims, u.userId]);
      const r = (await c.query(`select eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) r`, [u.deviceId, uuid(), JSON.stringify(Array.from({ length: 50 }, (_, j) => ({ record: know(n + j) })))])).rows[0].r;
      if (r.counts.accepted !== 50) throw new Error('seed: ' + JSON.stringify(r.rejected[0]));
      await c.query('commit');
    }
    // Nhật ký chèn thẳng (chỉ để dựng dữ liệu; đường nạp thật được đo ở perf-ingest-locks.mjs).
    // Chia nhỏ giao dịch: trigger change_seq cập nhật MỘT dòng bộ đếm mỗi lượt, một giao dịch 120.000 dòng sẽ chậm theo bình phương.
    const parts = Math.ceil(size / 500);
    for (let g0 = 1; g0 <= REVIEWS; g0++) for (let p = 0; p < parts; p++) {
      await c.query(`insert into eos.knowledge_review_log (user_id, review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew,
          install_id, client_seq, content_hash, test_data, schema_version, source_device_id, received_at)
        select k.user_id, gen_random_uuid(), k.knowledge_id, 'graded', (array['good', 'good', 'hard', 'again'])[1 + (h + $4) % 4], null, t, t, false,
          $2, $4 * 100000 + row_number() over (), encode(sha256((k.knowledge_id::text || $4)::bytea), 'hex'), false, '1.3.0', $3, now()
        from eos.knowledge_entries k, lateral (select abs(hashtext(k.knowledge_id::text)::bigint)::int as h) y,
          lateral (select date_trunc('milliseconds', now()) - interval '50 days' + $4::int * interval '7 days' + (h % 86400) * interval '1 second' as t) x
        where k.user_id = $1 and h % $5 = $6`, [u.userId, uuid(), u.deviceId, g0, parts, p]);
    }
  });
}

const LIM = Object.fromEntries(['SYNC', 'READ', 'WRITE', 'EXPORT', 'IP', 'DEVICE'].map((k) => [`EOS_RATE_${k}_LIMIT`, '100000']));
const g = await gateway(LIM);
const out = { knowledge: [], crossUser: [] };
try {
  const users = await Promise.all(SIZES.map(() => readyUser(g.url)));
  await Promise.all(users.map((u, n) => seed(u, SIZES[n])));
  await superDb((c) => c.query('analyze eos.knowledge_entries; analyze eos.knowledge_review_log'));
  console.error('đã dựng dữ liệu', new Date().toISOString());
  for (const [n, u] of users.entries()) {
    const reps = SIZES[n] >= 20000 ? 5 : 10;
    const run = async (p) => { const ms = []; let last; for (let k = 0; k <= reps; k++) { const [t, r] = await timed(() => api(g.url, u.token, 'GET', p)); last = r; if (k) ms.push(t); } return { ...stats(ms), status: last.status, bytes: last.text.length }; };
    out.knowledge.push({ items: SIZES[n], reviews: SIZES[n] * REVIEWS, progress: await run('/v1/knowledge/progress'), due50: await run('/v1/knowledge/due?limit=50') });
  }

  const b = await readyUser(g.url);
  const probe = async (ms) => { const t = performance.now(); ok(await api(g.url, b.token, 'GET', `/v1/sync/status?deviceId=${b.deviceId}`), 'B'); ms.push(performance.now() - t); };
  const idle = []; for (let k = 0; k < 40; k++) await probe(idle);
  out.crossUser.push({ load: 'không có tải', b: stats(idle) });
  for (const D of [1, 3, 8]) {
    const a = await readyUser(g.url);
    const devs = [a.deviceId];
    while (devs.length < D) devs.push((await api(g.url, a.token, 'POST', '/v1/devices', { label: 'Máy', extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId);
    let stop = false; const la = []; const errs = {};
    const work = devs.map(async (deviceId) => { let s = 0; const sid = uuid(); while (!stop) { const [t, r] = await timed(() => api(g.url, a.token, 'POST', '/v1/sync/events', { deviceId, batchId: uuid(), events: Array.from({ length: 50 }, () => event(sid, ++s)) })); la.push(t); if (r.status !== 200) errs[r.status] = (errs[r.status] || 0) + 1; } });
    const lb = []; const end = performance.now() + 6000;
    while (performance.now() < end) { await probe(lb); await new Promise((r) => setTimeout(r, 20)); }
    stop = true; await Promise.all(work);
    out.crossUser.push({ load: `A: ${D} thiết bị gửi event liên tục`, b: stats(lb), a: { ...stats(la), errors: errs } });
  }
  const big = users[1]; let stop = false;
  const work = (async () => { while (!stop) await Promise.all([api(g.url, big.token, 'GET', '/v1/knowledge/progress'), api(g.url, big.token, 'GET', '/v1/knowledge/due'), api(g.url, big.token, 'GET', '/v1/knowledge/due?group=all')]); })();
  const lb = []; const end = performance.now() + 6000;
  while (performance.now() < end) { await probe(lb); await new Promise((r) => setTimeout(r, 20)); }
  stop = true; await work;
  out.crossUser.push({ load: 'A: V3.8 với 5.000 mục, 3 yêu cầu song song lặp lại', b: stats(lb) });
} finally { await g.close(); }
const db = await superDb(async (c) => (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value);
const env = { measuredAt: new Date().toISOString(), dbVersion: db, node: process.version, cpus: os.cpus().length, cpuModel: os.cpus()[0].model, memGiB: Math.round(os.totalmem() / 2 ** 30),
  poolMax: Number(process.env.EOS_DB_POOL_MAX) || 3, note: 'Cục bộ: một gateway Node, một pool; trên cloud mỗi isolate có pool riêng và có thêm độ trễ mạng.' };
console.log(JSON.stringify({ env, ...out }, null, 1));
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ env, ...out }, null, 1) + '\n');
