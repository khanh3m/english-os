// Đo hiệu năng backend + phía client trên stack CỤC BỘ (loopback, 1 máy, Node gateway — KHÔNG phải Supabase cloud, KHÔNG có độ trễ mạng).
// Chỉ dữ liệu TỔNG HỢP. Nới giới hạn tốc độ CHỈ cho tiến trình đo này (biến môi trường của gateway con), không đổi mặc định.
// Chạy: node scripts/stack.mjs up && node scripts/bench.mjs [--out ../docs/phase5/perf/bench-local.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { gateway, readyUser, api, uuid, event, v12, superDb, ROOT } from '../tests/helpers.js';

const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.resolve(ROOT, '..', 'docs', 'phase5', 'perf', 'bench-local.json');

function stats(ms) {
  const a = [...ms].sort((x, y) => x - y);
  const q = (p) => a[Math.min(a.length - 1, Math.ceil((p / 100) * a.length) - 1)];
  const r = (x) => Math.round(x * 100) / 100;
  return { n: a.length, p50: r(q(50)), p95: r(q(95)), p99: r(q(99)), max: r(a[a.length - 1]), mean: r(a.reduce((s, x) => s + x, 0) / a.length) };
}
async function time(n, fn, { warmup = 3 } = {}) {
  for (let i = 0; i < warmup; i++) await fn(-1 - i);
  const ms = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await fn(i);
    ms.push(performance.now() - t);
  }
  return stats(ms);
}
const ok = (r, what) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r; };

const LIMITS = { EOS_RATE_SYNC_LIMIT: '100000', EOS_RATE_READ_LIMIT: '100000', EOS_RATE_WRITE_LIMIT: '100000', EOS_RATE_EXPORT_LIMIT: '100000', EOS_RATE_IP_LIMIT: '100000', EOS_RATE_DEVICE_LIMIT: '1000' };

const g = await gateway(LIMITS);
const results = {};
try {
  const u = await readyUser(g.url);
  const st = (p) => api(g.url, u.token, 'GET', p);
  const post = (p, b) => api(g.url, u.token, 'POST', p, b);

  results.health = await time(100, async () => { const r = await fetch(g.url + '/functions/v1/eos-api/health'); await r.text(); });
  results.syncStatus = await time(100, async () => ok(await st(`/v1/sync/status?deviceId=${u.deviceId}`), 'status'));

  const sid = uuid();
  let seq = 0;
  results.events1 = await time(100, async () => ok(await post('/v1/sync/events', { deviceId: u.deviceId, batchId: uuid(), events: [event(sid, ++seq)] }), 'ev1'));
  let lastBatch;
  results.events50 = await time(40, async () => {
    const events = Array.from({ length: 50 }, () => event(sid, ++seq));
    lastBatch = { deviceId: u.deviceId, batchId: uuid(), events };
    const r = ok(await post('/v1/sync/events', lastBatch), 'ev50');
    if (r.body.acked.length !== 50) throw new Error('ev50 acked');
  });
  results.events50Bytes = Buffer.byteLength(JSON.stringify(lastBatch));
  results.events50Replay = await time(50, async () => { const r = ok(await post('/v1/sync/events', lastBatch), 'replay'); if (!r.body.replayed) throw new Error('replay'); });

  const k0 = v12().data.knowledge[0];
  results.knowledge50 = await time(20, async () => {
    const records = Array.from({ length: 50 }, (_, i) => ({ record: { ...k0, knowledgeId: uuid(), fields: { word: 'w' + uuid().slice(0, 8), meaning: 'nghĩa ' + i } } }));
    const r = ok(await post('/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records }), 'k50');
    if (r.body.acked.length !== 50) throw new Error('k50 acked ' + JSON.stringify(r.body.rejected[0]));
  });
  results.pullKnowledge200 = await time(50, async () => ok(await st('/v1/sync/changes/knowledge?after=0&limit=200'), 'pull'));
  results.sessionsPage50 = await time(50, async () => ok(await st('/v1/sessions?limit=50'), 'sessions'));
  results.analyticsDaily = await time(50, async () => ok(await st('/v1/analytics/daily'), 'daily'));
  results.analyticsOverview = await time(50, async () => ok(await st('/v1/analytics/overview'), 'overview'));
  const man = ok(await st('/v1/privacy/export'), 'export manifest');
  results.exportManifest = await time(20, async () => ok(await st('/v1/privacy/export'), 'export'));
  results.exportEventsPage500 = await time(20, async () => ok(await st(`/v1/privacy/export/learning_events?limit=500&asOf=${encodeURIComponent(man.body.asOf)}&generation=${man.body.dataGeneration}`), 'export page'));

  // Chi phí bộ đếm rate limit trong DB (một câu insert … on conflict) — đo trực tiếp trong Postgres, cùng giao dịch kiểu backend.
  results.rateHitSql = await superDb(async (c) => {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: u.userId, role: 'authenticated' }), u.userId]);
    const s = await time(500, async () => c.query("select eos.api_rate_hit('bench', 100000, 60)"));
    await c.query('rollback');
    return s;
  });

  // Đồng thời: 8 người dùng, mỗi người 10 lô × 50 event, chạy song song.
  const users = await Promise.all(Array.from({ length: 8 }, () => readyUser(g.url)));
  const t0 = performance.now();
  const lat = [];
  await Promise.all(users.map(async (x) => {
    const s = uuid();
    let q = 0;
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      ok(await api(g.url, x.token, 'POST', '/v1/sync/events', { deviceId: x.deviceId, batchId: uuid(), events: Array.from({ length: 50 }, () => event(s, ++q)) }), 'conc');
      lat.push(performance.now() - t);
    }
  }));
  const wall = performance.now() - t0;
  results.concurrent8x10x50 = { ...stats(lat), wallMs: Math.round(wall), eventsPerSec: Math.round((8 * 10 * 50) / (wall / 1000)) };
} finally {
  await g.close();
}

// Phía client (mã extension thật trong Node): eventToWire + packBatch + hash cho 50 event.
const requireExt = createRequire(path.resolve(ROOT, '..', 'lac-copilot', 'package.json'));
const P = requireExt('./extension/src/background/syncPolicy.js');
const evs = Array.from({ length: 50 }, (_, i) => event(uuid(), i + 1));
results.clientPack50 = await time(500, async () => {
  const items = evs.map(P.eventToWire);
  P.packBatch(items, { maxItems: 50, maxItemBytes: P.LIMITS.maxEventBytes, serialize: (x) => JSON.stringify(x) });
  for (const e of items) P.hash(e);
}, { warmup: 20 });

const env = {
  measuredAt: new Date().toISOString(), node: process.version, platform: `${os.platform()} ${os.release()}`, cpus: os.cpus().length,
  cpuModel: os.cpus()[0]?.model, memGiB: Math.round(os.totalmem() / 2 ** 30),
  postgres: 'supabase/postgres:17.12.0.006 (Docker, 127.0.0.1:54322)', runtime: 'Node gateway (scripts/gateway.mjs) — không phải Deno edge-runtime',
  network: 'loopback — KHÔNG gồm độ trễ mạng tới Supabase eu-west-1', note: 'Một lần chạy; số liệu chỉ để so sánh tương đối, không phải SLA.',
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ env, results }, null, 2) + '\n');
console.log(JSON.stringify(env, null, 2));
console.table(Object.fromEntries(Object.entries(results).filter(([, v]) => typeof v === 'object')));
console.log('events50Bytes', results.events50Bytes, '→', OUT);
