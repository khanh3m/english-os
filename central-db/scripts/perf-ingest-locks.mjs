#!/usr/bin/env node
/*
 * TDR-14 — chi phí khoá nạp của 0017 so với 0016, database CỤC BỘ dùng-một-lần, dữ liệu TỔNG HỢP.
 *   node scripts/perf-ingest-locks.mjs [--rounds 3] [--batches 30] [--out <file.json>]
 * Một người dùng, D thiết bị (mỗi thiết bị một kết nối), gửi lô 50 bản ghi liên tục và đồng thời. Các thiết bị gửi bản ghi KHÁC nhau
 * (event, kiến thức) hoặc lượt ôn khác nhau trên cùng 50 mục theo CÙNG thứ tự (tránh chu trình khoá cố ý của 0016). Đo từ BEGIN tới
 * COMMIT ở phía client. Hai phiên bản chạy xen kẽ, đổi thứ tự mỗi vòng. Số liệu phụ thuộc máy; không ngoại suy sang dev.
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
const { resetDb, migrate } = await import(path.join(ROOT, 'scripts/db.mjs'));
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const ROUNDS = Number(arg('rounds', 3));
const BATCHES = Number(arg('batches', 30));
const DEVICES = [1, 3, 8];
const KINDS = ['event', 'knowledge', 'review'];
const VERSIONS = { '0016': '20261222000200', '0017': '20261222000300' };
const quiet = { log: () => {} };
const urlOf = (db) => { const u = new URL(L.url()); u.pathname = '/' + db; return u.toString(); };
const stats = (ms) => {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p) => +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(1);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: q(1) };
};
const T0 = Date.now() - 30 * 86400000;
const know = (id) => ({ knowledgeId: id, type: 'tip', title: 'm' + id.slice(0, 8), fields: { term: id }, note: '', tags: [], errorCategory: null,
  source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false, createdAt: T0,
  updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed', learningStatus: 'new' });
let seq = 0;
const review = (kid) => ({ reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null, reviewedAt: T0 + ++seq * 1000,
  installId: F.uuid(), clientSeq: seq, schemaVersion: '1.3.0', testData: false });

async function scenario(db, kind, devices) {
  const admin = await L.connect(urlOf(db));
  const u = await L.syncReadyUser(admin);
  const ids = Array.from({ length: 50 }, () => F.uuid());
  if (kind === 'review') await L.pushEntities(admin, u.uid, u.device, 'knowledge', L.wrap(ids.map(know)));
  const conns = [];
  for (let i = 0; i < devices; i++) {
    const c = await L.connect(urlOf(db));
    const device = i === 0 ? u.device : await L.asUser(c, u.uid, async (q) => (await q.query(`select eos.register_device($1, '0.4.0', '1.3.0') id`, ['Máy ' + i])).rows[0].id);
    conns.push({ c, device });
  }
  const send = async ({ c, device }, n) => {
    if (kind === 'event') { const s = F.uuid(); return L.pushEvents(c, u.uid, device, Array.from({ length: 50 }, (_, i) => F.event(s, n * 50 + i + 1))); }
    if (kind === 'knowledge') return L.pushEntities(c, u.uid, device, 'knowledge', L.wrap(Array.from({ length: 50 }, () => know(F.uuid()))));
    return L.asUser(c, u.uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, F.uuid(), JSON.stringify(ids.map(review))])).rows[0].r);
  };
  const ms = []; const errors = {};
  const t0 = performance.now();
  await Promise.all(conns.map(async (d) => {
    for (let n = 0; n < BATCHES; n++) {
      const t = performance.now();
      try { const r = await send(d, n); if (r.counts.accepted !== 50) throw Object.assign(new Error('not accepted'), { code: 'COUNT' }); } catch (e) { errors[e.code || e.message] = (errors[e.code || e.message] || 0) + 1; }
      ms.push(performance.now() - t);
    }
  }));
  const wall = performance.now() - t0;
  for (const d of conns) await d.c.end();
  await admin.end();
  return { ms, wall, errors };
}

const acc = {};
for (let r = 0; r < ROUNDS; r++) {
  const order = r % 2 ? ['0017', '0016'] : ['0016', '0017'];
  for (const v of order) {
    const db = `eos_perf_locks_${v}`;
    await resetDb(db, { migrateAll: false, ...quiet });
    await migrate(db, { to: VERSIONS[v], ...quiet });
    await scenario(db, 'event', 1); // khởi động, không tính
    for (const kind of KINDS) for (const d of DEVICES) {
      const s = await scenario(db, kind, d);
      const a = (acc[`${kind}|${d}|${v}`] ||= { ms: [], wall: 0, errors: {} });
      a.ms.push(...s.ms); a.wall += s.wall;
      for (const [k, n] of Object.entries(s.errors)) a.errors[k] = (a.errors[k] || 0) + n;
    }
  }
}
const admin = await L.connect(L.url().replace(/\/[^/]*$/, '/postgres'));
const pgv = (await admin.query('select version() v')).rows[0].v;
for (const v of Object.keys(VERSIONS)) await admin.query(`drop database if exists eos_perf_locks_${v} with (force)`);
await admin.end();
const rows = Object.entries(acc).map(([k, a]) => { const [kind, devices, version] = k.split('|');
  return { kind, devices: +devices, version, ...stats(a.ms), recordsPerSec: Math.round((a.ms.length * 50) / (a.wall / 1000)), errors: a.errors }; })
  .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.devices - b.devices || a.version.localeCompare(b.version));
console.table(rows.map((r) => ({ ...r, errors: JSON.stringify(r.errors) })));
const OUT = arg('out');
if (OUT) {
  fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
  fs.writeFileSync(path.resolve(OUT), JSON.stringify({ measuredAt: new Date().toISOString(), postgres: pgv, node: process.version, cpus: os.cpus().length, cpuModel: os.cpus()[0].model,
    memGiB: Math.round(os.totalmem() / 2 ** 30), rounds: ROUNDS, batchesPerDevice: BATCHES, batchSize: 50, note: 'Cục bộ, loopback, client và Postgres chung máy.', rows }, null, 1) + '\n');
}
