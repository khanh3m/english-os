#!/usr/bin/env node
/*
 * Đo hiệu năng trên database CỤC BỘ dùng-một-lần với dữ liệu TỔNG HỢP.
 *   node scripts/perf.mjs [--db eos_perf] [--max 100000] [--out docs/perf/db-perf-v0.1.0.json]
 * Event được nạp QUA eos.ingest_event_batch (lô 50, như SyncEngine), không chèn tắt. Ở mỗi mốc (1k / 10k / 100k event của người
 * dùng chính) chạy EXPLAIN (ANALYZE, BUFFERS) với vai trò authenticated (RLS bật) cho các truy vấn chính và ghi dung lượng bảng.
 * Số liệu phụ thuộc máy; không ngoại suy sang production.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L = require(path.join(ROOT, 'tests/lib/db.js'));
const F = require(path.join(ROOT, 'tests/lib/fixtures.js'));
const { resetDb } = await import(path.join(ROOT, 'scripts/db.mjs'));
const { detectImage, readSystemId } = await import(path.join(ROOT, 'scripts/perf-env.mjs'));

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const DB = arg('db', 'eos_perf');
const MAX = Number(arg('max', 100000));
const OUT = path.resolve(ROOT, arg('out', 'docs/perf/db-perf-v0.1.0.json'));
const CHECKPOINTS = [1000, 10000, 100000].filter((n) => n <= MAX);
const u = new URL(L.url()); u.pathname = '/' + DB;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(2); };

await resetDb(DB, { log: () => {} });
const c = await L.connect(u.toString());
const main = await L.syncReadyUser(c);
const noise = [];
for (let i = 0; i < 4; i++) noise.push(await L.syncReadyUser(c));

const T0 = Date.UTC(2026, 9, 1, 1, 0, 0); // 2026-10-01
let seq = 0;
let sessionId = F.uuid();
function nextEvent() {
  seq++;
  if (seq % 100 === 1) sessionId = F.uuid();
  const ts = T0 + seq * 15000; // một event mỗi 15 s → 100k event trải ~17 ngày
  return F.event(sessionId, ((seq - 1) % 100) + 1, { ts, globalSeq: seq, localSeq: seq, timestamp: new Date(ts).toISOString(), payload: { qid: String(300000 + (seq % 200)), answeredCount: seq % 100 } });
}
function sessionFor(sid, firstSeq) {
  const start = T0 + firstSeq * 15000;
  const iid = F.uuid();
  return { sessionId: sid, kind: 'EXAM', status: 'COMPLETED', startKind: 'NEW', schemaVersion: '1.2.0', selectorVersion: 's4-default-2026.12.16.2',
    createdAt: start, updatedAt: start + 1500000, startedAt: start, lastSeenAt: start + 1500000, endedAt: start + 1500000, testId: '900001',
    instances: { [iid]: { instanceId: iid, startedAt: start, lastSeenAt: start + 1500000, endedAt: null,
      time: { wallClockMs: 1500000, visibleMs: 1500000, hiddenMs: 0, interactionMs: 600000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1200000, suspendedMs: 0,
              isEstimate: true, visibleIntervals: [[start, start + 700000], [start + 800000, start + 1500000]], focusIntervals: [[start, start + 1200000]] } } },
    reloadCount: 0, concurrentWith: [], linkCandidates: [], resultCandidates: [], study4RestoreUsed: false, resultId: null, reviewPages: [], testData: false,
    time: { wallClockMs: 1500000, visibleMs: 1500000, hiddenMs: 0, interactionMs: 600000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1200000, suspendedMs: 0, isEstimate: true },
    nextSequence: 101, eventCount: 100 };
}

const batchMs = [];
let firstBatch = null;
const sessionBatchMs = [];
let pendingSessions = [];
async function loadTo(target) {
  while (seq < target) {
    const evs = Array.from({ length: Math.min(50, target - seq) }, nextEvent);
    if (!firstBatch) firstBatch = evs;
    const t = performance.now();
    const r = await L.pushEvents(c, main.uid, main.device, evs);
    batchMs.push(performance.now() - t);
    if (r.counts.accepted !== evs.length) throw new Error('lô không được nhận đủ: ' + JSON.stringify(r.rejected.slice(0, 2)));
    if (seq % 100 === 0) pendingSessions.push(sessionFor(evs[evs.length - 1].sessionId, seq - 99));
    if (pendingSessions.length === 50) {
      const t2 = performance.now();
      await L.pushEntities(c, main.uid, main.device, 'session', L.wrap(pendingSessions));
      sessionBatchMs.push(performance.now() - t2);
      pendingSessions = [];
    }
    if (seq % 1000 === 0) { // nhiễu: người dùng khác cũng có dữ liệu (độ chọn lọc của RLS/index)
      const n = noise[(seq / 1000) % noise.length];
      await L.pushEvents(c, n.uid, n.device, Array.from({ length: 50 }, (_, i) => F.event(F.uuid(), i + 1)));
    }
  }
  if (pendingSessions.length) { await L.pushEntities(c, main.uid, main.device, 'session', L.wrap(pendingSessions)); pendingSessions = []; }
}

const QUERIES = {
  events_of_session: { sql: 'select * from eos.learning_events where session_id = $1 order by sequence', params: () => [sessionId] },
  events_time_range_1d: { sql: "select count(*) from eos.learning_events where client_ts >= $1::timestamptz and client_ts < $1::timestamptz + interval '1 day'", params: () => [new Date(T0 + 86400000).toISOString()] },
  events_device_after_seq: { sql: 'select event_id from eos.learning_events where device_id = $1 and global_seq > $2 order by global_seq limit 500', params: () => [main.device, Math.max(0, seq - 600)] },
  time_daily_all: { sql: 'select * from eos.v_learning_time_daily order by local_day', params: () => [] },
  time_monthly: { sql: 'select * from eos.v_learning_time_monthly', params: () => [] },
  completed_exams_recent: { sql: 'select * from eos.v_completed_exam_sessions order by ended_at desc limit 20', params: () => [] },
};

async function explainAll() {
  const out = {};
  for (const [name, q] of Object.entries(QUERIES)) {
    const plan = await L.asUser(c, main.uid, async (k) => (await k.query(`explain (analyze, buffers, format json) ${q.sql}`, q.params())).rows[0]['QUERY PLAN'][0], { commit: false });
    const nodes = [];
    (function walk(n) { nodes.push(n['Node Type'] + (n['Index Name'] ? `(${n['Index Name']})` : n['Relation Name'] ? `(${n['Relation Name']})` : '')); (n.Plans || []).forEach(walk); })(plan.Plan);
    out[name] = { executionMs: +plan['Execution Time'].toFixed(3), planningMs: +plan['Planning Time'].toFixed(3), rows: plan.Plan['Actual Rows'], nodes: [...new Set(nodes)].slice(0, 12) };
  }
  // Đường duplicate: gửi lại 50 event đầu tiên (đã có) trong một lô mới.
  const td = performance.now();
  const dup = await L.pushEvents(c, main.uid, main.device, firstBatch);
  out.duplicate_batch_50 = { ms: +(performance.now() - td).toFixed(2), duplicates: dup.counts.duplicate };
  const t = performance.now();
  const exp = await L.asUser(c, main.uid, async (k) => (await k.query('select octet_length(eos.export_my_data()::text) n')).rows[0].n, { commit: false });
  out.export_my_data = { ms: +(performance.now() - t).toFixed(1), bytes: Number(exp) };
  return out;
}

async function sizes() {
  const rows = (await c.query(`select relname, pg_total_relation_size(c.oid) total, pg_relation_size(c.oid) heap, pg_indexes_size(c.oid) idx
                               from pg_class c where relnamespace = 'eos'::regnamespace and relkind = 'r' order by total desc`)).rows;
  return Object.fromEntries(rows.filter((r) => Number(r.total) > 16384).map((r) => [r.relname, { totalBytes: Number(r.total), heapBytes: Number(r.heap), indexBytes: Number(r.idx) }]));
}

// CODEX-QA-04: chỉ ghi image khi xác minh được (trước: literal Docker kể cả khi chạy PostgreSQL trên máy chủ).
const imageInfo = detectImage({ container: process.env.EOS_DOCKER_CONTAINER, connectedSystemId: await readSystemId(c) });
const result = {
  format: 'english-os-central-db-perf',
  dbVersion: (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0]?.value ?? null,
  measuredAt: new Date().toISOString(),
  environment: { postgres: (await c.query('select version() v')).rows[0].v, image: imageInfo.image, imageSource: imageInfo.imageSource,
    imageNote: imageInfo.note,
    host: { cpus: os.cpus().length, cpuModel: os.cpus()[0].model, memGiB: Math.round(os.totalmem() / 2 ** 30), platform: `${os.platform()} ${os.release()}` },
    client: `node ${process.version}, pg (node-postgres), một kết nối, tuần tự`, note: 'Container dùng chung máy với client; không phải phần cứng production.' },
  method: 'Nạp qua eos.ingest_event_batch (lô 50) + eos.ingest_entity_snapshots (phiên, lô 50); 4 người dùng nhiễu; EXPLAIN ANALYZE với vai trò authenticated (RLS).',
  checkpoints: [],
};
for (const cp of CHECKPOINTS) {
  const before = batchMs.length;
  const t = performance.now();
  await loadTo(cp);
  const loadSec = (performance.now() - t) / 1000;
  await c.query('analyze');
  const slice = batchMs.slice(before);
  const cpResult = {
    eventsMainUser: cp,
    totalEventsAllUsers: Number((await c.query('select count(*) from eos.learning_events')).rows[0].count),
    sessionsMainUser: Number((await c.query('select count(*) from eos.learning_sessions where user_id = $1', [main.uid])).rows[0].count),
    ingest: { batches: slice.length, batchMsP50: pct(slice, 50), batchMsP95: pct(slice, 95), batchMsMax: pct(slice, 100),
      eventsPerSecondThisSegment: +((cp - (cp === CHECKPOINTS[0] ? 0 : CHECKPOINTS[CHECKPOINTS.indexOf(cp) - 1])) / loadSec).toFixed(0), segmentSeconds: +loadSec.toFixed(1) },
    sessionSnapshotBatchMsP50: sessionBatchMs.length ? pct(sessionBatchMs, 50) : null,
    queries: await explainAll(),
    sizes: await sizes(),
  };
  result.checkpoints.push(cpResult);
  console.log(`mốc ${cp}: lô p50 ${cpResult.ingest.batchMsP50} ms, p95 ${cpResult.ingest.batchMsP95} ms, ${cpResult.ingest.eventsPerSecondThisSegment} event/s`);
}
await c.end();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n');
console.log('Đã ghi', path.relative(ROOT, OUT));
