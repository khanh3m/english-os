#!/usr/bin/env node
/**
 * Independent Re-Audit Suite for ENGLISH OS Migration 0017 (DB 0.3.6)
 * Scope: Local isolated PostgreSQL 17 ONLY, 100% synthetic data.
 *
 * Covers:
 *  Part A: Controlled A/B Deadlock Harness (0016 untouched vs 0017), 35 rounds/cycle:
 *          A1 review <-> review (opposite knowledgeId order)
 *          A2 review <-> knowledge snapshot (overlapping knowledgeIds)
 *          A3 event <-> event (opposite eventId order)
 *          A4 cross-type same-user 4-way concurrent ingest (0017 lock-graph check, 30 rounds)
 *          A5 3-way concurrent delete <-> ingest + anti-resurrection (0017, 30 rounds)
 *  Part B: Contention & Throughput/Latency Benchmark (0016 vs 0017):
 *          B1 Multi-device same account (2, 4, 8 concurrent devices) - review & event workloads
 *          B2 Multi-tenant independent accounts (8 concurrent users)
 *  Part C: Security, Runbook Query A/B, Isolation Guard, Upgrade & Restore Rehearsals:
 *          C1 Runbook Step 6 Query A & Query B verification on 0.3.6
 *          C2 ACL / SECURITY DEFINER / search_path / 0A000 isolation / tenant lock isolation
 *          C3 Fresh install 0001 -> 0017
 *          C4 Upgrade 0010 -> 0017 with g1-integrity-snapshot.sql parity
 *          C5 Upgrade 0016 -> 0017 + mid-migration fault & retry + pg_dump/restore full parity
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const CDB = path.join(REPO, 'central-db');
const MIG_DIR = path.join(CDB, 'supabase/migrations');
const OUT_DIR = path.join(REPO, 'docs/g1-0017-reaudit/evidence');
fs.mkdirSync(OUT_DIR, { recursive: true });

const { Client } = require(path.join(CDB, 'node_modules/pg'));
const L = require(path.join(CDB, 'tests/lib/db.js'));
const F = require(path.join(CDB, 'tests/lib/fixtures.js'));

const BASE_URL = L.url();
const ADMIN_URL = (() => { const u = new URL(BASE_URL); u.pathname = '/postgres'; return u.toString(); })();
const dbUrl = (name) => { const u = new URL(BASE_URL); u.pathname = '/' + name; return u.toString(); };

const ALL_MIGRATIONS = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort();
if (ALL_MIGRATIONS.length !== 17) {
  throw new Error(`Expected 17 migrations in ${MIG_DIR}, found ${ALL_MIGRATIONS.length}`);
}

const DAY = 86400000;
const T0 = Date.UTC(2026, 9, 1, 1, 0, 0);
let seqCounter = 0;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function stats(arr) {
  if (!arr.length) return { n: 0, min: 0, p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const pct = (p) => +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(2);
  const mean = +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2);
  return { n: s.length, min: +s[0].toFixed(2), p50: pct(50), p95: pct(95), p99: pct(99), max: +s[s.length - 1].toFixed(2), mean };
}

async function adminExec(sql) {
  const c = new Client({ connectionString: ADMIN_URL });
  await c.connect();
  try { await c.query(sql); } finally { await c.end(); }
}

const SHIM_PATH = path.join(CDB, 'scripts/supabase-compat-shim.sql');

async function createCleanDb(name, { applyShim = true } = {}) {
  await adminExec(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`);
  await adminExec(`DROP DATABASE IF EXISTS ${name}`);
  await adminExec(`CREATE DATABASE ${name}`);
  if (applyShim) {
    const c = new Client({ connectionString: dbUrl(name) });
    await c.connect();
    try {
      await c.query(fs.readFileSync(SHIM_PATH, 'utf8'));
    } finally {
      await c.end();
    }
  }
}

async function dropDb(name) {
  await adminExec(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`).catch(() => {});
  await adminExec(`DROP DATABASE IF EXISTS ${name}`).catch(() => {});
}

async function applyMigrations(dbName, upToCount) {
  const c = new Client({ connectionString: dbUrl(dbName) });
  await c.connect();
  try {
    await c.query(`CREATE SCHEMA IF NOT EXISTS supabase_migrations`);
    await c.query(`CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
      version text primary key, statements text[], name text
    )`);
    await c.query(`CREATE TABLE IF NOT EXISTS supabase_migrations.eos_migration_checksums (
      version text primary key, sha256 text not null, applied_at timestamptz not null default now()
    )`);
    const applied = new Set((await c.query(`SELECT version FROM supabase_migrations.eos_migration_checksums`)).rows.map((r) => r.version));
    for (const file of ALL_MIGRATIONS.slice(0, upToCount)) {
      const version = file.slice(0, 14);
      const migName = file.slice(15, -4);
      if (applied.has(version)) continue;
      const sql = fs.readFileSync(path.join(MIG_DIR, file), 'utf8');
      const digest = sha256(Buffer.from(sql, 'utf8'));
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query(
          `INSERT INTO supabase_migrations.schema_migrations (version, statements, name) VALUES ($1, $2, $3)`,
          [version, [sql], migName],
        );
        await c.query(
          `INSERT INTO supabase_migrations.eos_migration_checksums (version, sha256) VALUES ($1, $2)`,
          [version, digest],
        );
        await c.query('COMMIT');
      } catch (err) {
        await c.query('ROLLBACK').catch(() => {});
        throw err;
      }
    }
  } finally {
    await c.end();
  }
}

const k13 = (id, title, over = {}) => ({
  knowledgeId: id, type: 'tip', title, fields: { term: title }, note: '', tags: [], errorCategory: null, source: null,
  mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
  createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
  learningStatus: 'new', ...over,
});

const rev = (kid, over = {}) => {
  seqCounter += 1;
  return {
    reviewId: F.uuid(), knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
    reviewedAt: T0 + seqCounter * 1000, installId: '00000000-0000-4000-8000-000000000077',
    clientSeq: seqCounter, effectiveAt: null, clockSkew: false,
    schemaVersion: '1.3.0', createdAt: T0 + seqCounter * 1000, testData: false, ...over,
  };
};

async function pushReviews(client, uid, dev, entries, batchId = L.uuid(), { lockTimeout = null } = {}) {
  return L.asUser(client, uid, async (q) => {
    if (lockTimeout) await q.query(`SELECT set_config('lock_timeout', $1, true)`, [lockTimeout]);
    const r = await q.query('SELECT eos.ingest_review_log($1, $2, $3::jsonb) r', [dev, batchId, JSON.stringify(entries)]);
    return r.rows[0].r;
  });
}

async function pushEventsWithTimeout(client, uid, dev, events, batchId = L.uuid(), { lockTimeout = null } = {}) {
  return L.asUser(client, uid, async (q) => {
    if (lockTimeout) await q.query(`SELECT set_config('lock_timeout', $1, true)`, [lockTimeout]);
    const r = await q.query('SELECT eos.ingest_event_batch($1, $2, $3::jsonb) r', [dev, batchId, JSON.stringify(events)]);
    return r.rows[0].r;
  });
}

async function pushSnapshotsWithTimeout(client, uid, dev, entityType, wrappedItems, batchId = L.uuid(), { lockTimeout = null } = {}) {
  return L.asUser(client, uid, async (q) => {
    if (lockTimeout) await q.query(`SELECT set_config('lock_timeout', $1, true)`, [lockTimeout]);
    const r = await q.query('SELECT eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb) r', [dev, batchId, entityType, JSON.stringify(wrappedItems)]);
    return r.rows[0].r;
  });
}

async function setupUser(client, { numDevices = 2, numKnowledge = 20 } = {}) {
  const { uid, device } = await L.syncReadyUser(client);
  const devices = [device];
  for (let i = 1; i < numDevices; i++) {
    const d = await L.asUser(client, uid, async (q) =>
      (await q.query(`SELECT eos.register_device($1, '0.4.0', '1.3.0') id`, [`Device-${i + 1}`])).rows[0].id
    );
    devices.push(d);
  }
  const kids = Array.from({ length: numKnowledge }, () => F.uuid());
  for (let off = 0; off < kids.length; off += 40) {
    const chunk = kids.slice(off, off + 40);
    const res = await L.pushEntities(client, uid, device, 'knowledge', L.wrap(chunk.map((id, j) => k13(id, `Item ${off + j}`))));
    if (res.counts.accepted !== chunk.length) throw new Error(`Seed knowledge failed: ${JSON.stringify(res)}`);
  }
  return { uid, devices, kids };
}

/** Run two concurrent ops in one round; record 40P01/55P03 on concurrent run, then cleanly retry any failed side after winner commits. */
async function runConcurrentRound(opA, opB, st) {
  const runOne = async (fn) => {
    const t0 = performance.now();
    const val = await fn();
    return { val, ms: performance.now() - t0 };
  };
  const results = await Promise.allSettled([runOne(opA), runOne(opB)]);
  const fns = [opA, opB];
  for (let i = 0; i < 2; i++) {
    const r = results[i];
    if (r.status === 'fulfilled') {
      st.latenciesMs.push(r.value.ms);
      continue;
    }
    const err = r.reason;
    const code = err?.code || '';
    if (code === '40P01') {
      st.deadlocks40P01 += 1;
      if (!st.sampleDeadlock) st.sampleDeadlock = { code, message: err.message, detail: err.detail, where: err.where };
    } else if (code === '55P03') {
      st.lockTimeouts55P03 += 1;
    } else {
      st.otherErrors.push({ code, message: err?.message || String(err) });
      throw err;
    }
    // Retry sequentially now that the winning transaction has committed
    st.retriesAttempted += 1;
    const tRetry = performance.now();
    await fns[i]();
    st.latenciesMs.push(performance.now() - tRetry);
    st.retriesSucceeded += 1;
  }
}

async function runABDeadlocks(dbName, versionLabel, rounds = 35, itemsPerBatch = 20) {
  const c = await L.connect(dbUrl(dbName));
  const c1 = await L.connect(dbUrl(dbName));
  const c2 = await L.connect(dbUrl(dbName));
  const out = { version: versionLabel, dbName, rounds, itemsPerBatch, cycles: {} };
  try {
    // Cycle 1: review <-> review (opposite knowledgeId order)
    {
      const u = await setupUser(c, { numDevices: 2, numKnowledge: itemsPerBatch });
      const st = { deadlocks40P01: 0, lockTimeouts55P03: 0, retriesAttempted: 0, retriesSucceeded: 0, otherErrors: [], latenciesMs: [], sampleDeadlock: null };
      const tStart = performance.now();
      for (let r = 0; r < rounds; r++) {
        const batchA = u.kids.map((k) => rev(k));
        const batchB = [...u.kids].reverse().map((k) => rev(k));
        const idA = L.uuid(), idB = L.uuid();
        await runConcurrentRound(
          () => pushReviews(c1, u.uid, u.devices[0], batchA, idA, { lockTimeout: '5s' }),
          () => pushReviews(c2, u.uid, u.devices[1], batchB, idB, { lockTimeout: '5s' }),
          st,
        );
      }
      const wallMs = +(performance.now() - tStart).toFixed(1);
      const counts = (await c.query(`
        SELECT count(*)::int total_rows,
               count(DISTINCT review_id)::int unique_reviews,
               (SELECT count(*)::int FROM eos.knowledge_review_log l WHERE l.user_id = $1 AND NOT EXISTS (
                  SELECT 1 FROM eos.knowledge_entries k WHERE k.user_id = l.user_id AND k.knowledge_id = l.knowledge_id
               )) orphan_reviews
        FROM eos.knowledge_review_log WHERE user_id = $1`, [u.uid])).rows[0];
      const expected = rounds * 2 * itemsPerBatch;
      out.cycles.review_vs_review = {
        rounds, wallMs,
        deadlocks40P01: st.deadlocks40P01, lockTimeouts55P03: st.lockTimeouts55P03,
        retriesAttempted: st.retriesAttempted, retriesSucceeded: st.retriesSucceeded,
        sampleDeadlock: st.sampleDeadlock,
        latencyMs: stats(st.latenciesMs),
        postTx: { expectedRows: expected, actualRows: counts.total_rows, uniqueReviews: counts.unique_reviews, orphanReviews: counts.orphan_reviews, intact: counts.total_rows === expected && counts.unique_reviews === expected && counts.orphan_reviews === 0 },
      };
    }

    // Cycle 2: review <-> knowledge snapshot (overlapping knowledgeIds, opposite order)
    {
      const u = await setupUser(c, { numDevices: 2, numKnowledge: itemsPerBatch });
      const st = { deadlocks40P01: 0, lockTimeouts55P03: 0, retriesAttempted: 0, retriesSucceeded: 0, otherErrors: [], latenciesMs: [], sampleDeadlock: null };
      const tStart = performance.now();
      let lastSnapRes = null;
      for (let r = 0; r < rounds; r++) {
        const revBatch = u.kids.map((k) => rev(k));
        const snapBatch = L.wrap([...u.kids].reverse().map((id, i) => k13(id, `Item ${itemsPerBatch - 1 - i}`, { note: `rev-${r}`, updatedAt: T0 + (r + 1) * 2000 })), r + 1);
        const idA = L.uuid(), idB = L.uuid();
        await runConcurrentRound(
          () => pushReviews(c1, u.uid, u.devices[0], revBatch, idA, { lockTimeout: '5s' }),
          async () => { lastSnapRes = await pushSnapshotsWithTimeout(c2, u.uid, u.devices[1], 'knowledge', snapBatch, idB, { lockTimeout: '5s' }); return lastSnapRes; },
          st,
        );
      }
      const wallMs = +(performance.now() - tStart).toFixed(1);
      const counts = (await c.query(`
        SELECT (SELECT count(*)::int FROM eos.knowledge_review_log WHERE user_id = $1) rev_rows,
               (SELECT count(*)::int FROM eos.knowledge_entries WHERE user_id = $1) k_rows,
               (SELECT count(*)::int FROM eos.knowledge_entries WHERE user_id = $1 AND note = $2) latest_notes,
               (SELECT array_agg(DISTINCT note) FROM eos.knowledge_entries WHERE user_id = $1) sample_notes`, [u.uid, `rev-${rounds - 1}`])).rows[0];
      const expectedRev = rounds * itemsPerBatch;
      out.cycles.review_vs_knowledge = {
        rounds, wallMs,
        deadlocks40P01: st.deadlocks40P01, lockTimeouts55P03: st.lockTimeouts55P03,
        retriesAttempted: st.retriesAttempted, retriesSucceeded: st.retriesSucceeded,
        sampleDeadlock: st.sampleDeadlock,
        latencyMs: stats(st.latenciesMs),
        lastSnapCounts: lastSnapRes?.counts,
        lastSnapRejectedSample: (lastSnapRes?.rejected || []).slice(0, 2),
        postTx: {
          expectedReviews: expectedRev, actualReviews: counts.rev_rows,
          expectedKnowledge: itemsPerBatch, actualKnowledge: counts.k_rows,
          latestNoteCount: counts.latest_notes, sampleNotes: counts.sample_notes,
          intact: counts.rev_rows === expectedRev && counts.k_rows === itemsPerBatch && counts.latest_notes === itemsPerBatch,
        },
      };
    }

    // Cycle 3: event <-> event (overlapping eventIds in opposite order)
    {
      const u = await setupUser(c, { numDevices: 2, numKnowledge: 0 });
      const st = { deadlocks40P01: 0, lockTimeouts55P03: 0, retriesAttempted: 0, retriesSucceeded: 0, otherErrors: [], latenciesMs: [], sampleDeadlock: null };
      const tStart = performance.now();
      for (let r = 0; r < rounds; r++) {
        const sid = F.uuid();
        const evs = Array.from({ length: itemsPerBatch }, (_, i) => F.event(sid, i + 1));
        const evsRev = [...evs].reverse();
        const idA = L.uuid(), idB = L.uuid();
        await runConcurrentRound(
          () => pushEventsWithTimeout(c1, u.uid, u.devices[0], evs, idA, { lockTimeout: '5s' }),
          () => pushEventsWithTimeout(c2, u.uid, u.devices[1], evsRev, idB, { lockTimeout: '5s' }),
          st,
        );
      }
      const wallMs = +(performance.now() - tStart).toFixed(1);
      const counts = (await c.query(`
        SELECT count(*)::int total_events, count(DISTINCT event_id)::int unique_events
        FROM eos.learning_events WHERE user_id = $1`, [u.uid])).rows[0];
      const expectedEv = rounds * itemsPerBatch;
      out.cycles.event_vs_event = {
        rounds, wallMs,
        deadlocks40P01: st.deadlocks40P01, lockTimeouts55P03: st.lockTimeouts55P03,
        retriesAttempted: st.retriesAttempted, retriesSucceeded: st.retriesSucceeded,
        sampleDeadlock: st.sampleDeadlock,
        latencyMs: stats(st.latenciesMs),
        postTx: { expectedEvents: expectedEv, actualEvents: counts.total_events, uniqueEvents: counts.unique_events, intact: counts.total_events === expectedEv && counts.unique_events === expectedEv },
      };
    }
  } finally {
    await c.end(); await c1.end(); await c2.end();
  }
  return out;
}

async function runExtra0017LockGraph(dbName) {
  const c = await L.connect(dbUrl(dbName));
  const conns = await Promise.all(Array.from({ length: 4 }, () => L.connect(dbUrl(dbName))));
  const out = {};
  try {
    // A4: 4-way cross-type concurrent ingest for SAME user (review + knowledge + event + session, 30 rounds)
    {
      const u = await setupUser(c, { numDevices: 4, numKnowledge: 15 });
      const rounds = 30;
      let deadlocks = 0, timeouts = 0, errors = 0;
      const t0 = performance.now();
      for (let r = 0; r < rounds; r++) {
        const sid = F.uuid();
        const evs = Array.from({ length: 10 }, (_, i) => F.event(sid, i + 1));
        const sess = [{
          sessionId: sid, kind: 'EXAM', status: 'COMPLETED', startKind: 'NEW', schemaVersion: '1.2.0',
          selectorVersion: 's4-default', createdAt: T0 + r * 1000, updatedAt: T0 + r * 1000 + 500,
          startedAt: T0 + r * 1000, lastSeenAt: T0 + r * 1000 + 500, endedAt: T0 + r * 1000 + 500,
          testId: '999999', instances: {}, reloadCount: 0, concurrentWith: [], linkCandidates: [],
          resultCandidates: [], study4RestoreUsed: false, resultId: null, reviewPages: [], testData: false,
          time: { wallClockMs: 500, visibleMs: 500, hiddenMs: 0, interactionMs: 200, audioMs: 0, idleMs: 0, estimatedFocusedMs: 400, suspendedMs: 0, isEstimate: true },
          nextSequence: 11, eventCount: 10,
        }];
        const res = await Promise.allSettled([
          pushReviews(conns[0], u.uid, u.devices[0], u.kids.map((k) => rev(k)), L.uuid(), { lockTimeout: '5s' }),
          pushSnapshotsWithTimeout(conns[1], u.uid, u.devices[1], 'knowledge', L.wrap([...u.kids].reverse().map((id, i) => k13(id, `Item ${14 - i}`, { note: `x-${r}`, updatedAt: T0 + (r + 1) * 1000 }))), L.uuid(), { lockTimeout: '5s' }),
          pushEventsWithTimeout(conns[2], u.uid, u.devices[2], evs, L.uuid(), { lockTimeout: '5s' }),
          pushSnapshotsWithTimeout(conns[3], u.uid, u.devices[3], 'session', L.wrap(sess), L.uuid(), { lockTimeout: '5s' }),
        ]);
        for (const x of res) {
          if (x.status === 'rejected') {
            if (x.reason?.code === '40P01') deadlocks++;
            else if (x.reason?.code === '55P03') timeouts++;
            else errors++;
          }
        }
      }
      const counts = (await c.query(`SELECT
        (SELECT count(*)::int FROM eos.knowledge_review_log WHERE user_id = $1) rev_n,
        (SELECT count(*)::int FROM eos.learning_events WHERE user_id = $1) ev_n,
        (SELECT count(*)::int FROM eos.learning_sessions WHERE user_id = $1) sess_n`, [u.uid])).rows[0];
      out.cross_type_4way = {
        rounds, wallMs: +(performance.now() - t0).toFixed(1),
        deadlocks40P01: deadlocks, lockTimeouts55P03: timeouts, otherErrors: errors,
        postTx: counts,
        intact: deadlocks === 0 && timeouts === 0 && errors === 0 && counts.rev_n === rounds * 15 && counts.ev_n === rounds * 10 && counts.sess_n === rounds,
      };
    }

    // A5: 3-way concurrent delete <-> ingest + anti-resurrection (30 rounds)
    {
      const u = await setupUser(c, { numDevices: 3, numKnowledge: 0 });
      const rounds = 30;
      let deadlocks = 0, timeouts = 0, errors = 0, lateResurrected = 0;
      const t0 = performance.now();
      for (let r = 0; r < rounds; r++) {
        const kids = Array.from({ length: 6 }, () => F.uuid());
        const sid = F.uuid();
        await L.pushEntities(c, u.uid, u.devices[0], 'knowledge', L.wrap(kids.map((id, i) => k13(id, `d-${r}-${i}`))));
        const evs = Array.from({ length: 6 }, (_, i) => F.event(sid, i + 1));
        const res = await Promise.allSettled([
          pushReviews(conns[0], u.uid, u.devices[0], kids.map((k) => rev(k)), L.uuid(), { lockTimeout: '5s' })
            .then(() => pushEventsWithTimeout(conns[0], u.uid, u.devices[0], evs, L.uuid(), { lockTimeout: '5s' })),
          pushReviews(conns[1], u.uid, u.devices[1], [...kids].reverse().map((k) => rev(k)), L.uuid(), { lockTimeout: '5s' })
            .then(() => pushEventsWithTimeout(conns[1], u.uid, u.devices[1], [...evs].reverse(), L.uuid(), { lockTimeout: '5s' })),
          L.asUser(conns[2], u.uid, async (q) => {
            await q.query(`SELECT set_config('lock_timeout', '5s', true)`);
            await q.query(`SELECT eos.delete_my_records('knowledge', $1::text[])`, [kids.slice(0, 3)]);
          }).then(() => L.asUser(conns[2], u.uid, async (q) => {
            await q.query(`SELECT set_config('lock_timeout', '5s', true)`);
            await q.query(`SELECT eos.delete_my_records('session', $1::text[])`, [[sid]]);
          })),
        ]);
        for (const x of res) {
          if (x.status === 'rejected') {
            if (x.reason?.code === '40P01') deadlocks++;
            else if (x.reason?.code === '55P03') timeouts++;
            else errors++;
          }
        }
        // Late replay of deleted knowledge + events must be rejected as deleted_on_server (anti-resurrection)
        const lateK = await pushSnapshotsWithTimeout(conns[0], u.uid, u.devices[0], 'knowledge', L.wrap(kids.slice(0, 3).map((id, i) => k13(id, `resurrect-${i}`))));
        const lateR = await pushReviews(conns[0], u.uid, u.devices[0], kids.slice(0, 3).map((k) => rev(k)));
        const lateE = await pushEventsWithTimeout(conns[0], u.uid, u.devices[0], evs);
        if (lateK.counts.accepted > 0 || lateR.counts.accepted > 0 || lateE.counts.accepted > 0) lateResurrected++;
      }
      const integrity = (await c.query(`SELECT
        (SELECT count(*)::int FROM eos.data_tombstones t JOIN eos.knowledge_entries k ON k.user_id = t.user_id AND k.knowledge_id::text = t.entity_key WHERE t.user_id = $1) split_k,
        (SELECT count(*)::int FROM eos.data_tombstones t JOIN eos.knowledge_review_log l ON l.user_id = t.user_id AND l.knowledge_id::text = t.entity_key WHERE t.user_id = $1) orphan_rev,
        (SELECT count(*)::int FROM eos.data_tombstones t JOIN eos.learning_events e ON e.user_id = t.user_id AND e.session_id::text = t.entity_key WHERE t.user_id = $1 AND t.entity_type = 'session') orphan_ev,
        (SELECT count(*)::int FROM eos.knowledge_review_log WHERE user_id = $1) kept_rev`, [u.uid])).rows[0];
      out.delete_vs_ingest_3way = {
        rounds, wallMs: +(performance.now() - t0).toFixed(1),
        deadlocks40P01: deadlocks, lockTimeouts55P03: timeouts, otherErrors: errors, lateResurrected,
        integrity,
        intact: deadlocks === 0 && timeouts === 0 && errors === 0 && lateResurrected === 0 &&
          integrity.split_k === 0 && integrity.orphan_rev === 0 && integrity.orphan_ev === 0 &&
          integrity.kept_rev === rounds * 3 * 2,
      };
    }
  } finally {
    await c.end();
    for (const x of conns) await x.end();
  }
  return out;
}

/**
 * Part B: Contention & Performance Benchmark on DB16 vs DB17.
 * Uses NON-OVERLAPPING keys across devices so DB16 does NOT trigger artificial 1000ms deadlock stalls,
 * isolating the true serialization overhead of 0017's per-user advisory locks.
 */
async function runBenchmark(dbName, versionLabel) {
  const c = await L.connect(dbUrl(dbName));
  const out = { version: versionLabel, dbName, sameAccountMultiDevice: {}, multiTenantIndependent: {} };
  try {
    // B1: Same account, 2 / 4 / 8 concurrent devices, 20 batches/device × 10 items/batch
    for (const numDev of [2, 4, 8]) {
      const batchesPerDev = 20;
      const itemsPerBatch = 10;
      const u = await setupUser(c, { numDevices: numDev, numKnowledge: numDev * itemsPerBatch });
      const conns = await Promise.all(Array.from({ length: numDev }, () => L.connect(dbUrl(dbName))));
      try {
        // B1a: Review log (disjoint knowledgeId slices per device)
        {
          const lats = [];
          let deadlocks = 0, timeouts = 0, ok = 0;
          const t0 = performance.now();
          await Promise.all(conns.map(async (conn, idx) => {
            const slice = u.kids.slice(idx * itemsPerBatch, (idx + 1) * itemsPerBatch);
            for (let b = 0; b < batchesPerDev; b++) {
              const entries = slice.map((k) => rev(k));
              const tb = performance.now();
              try {
                const r = await pushReviews(conn, u.uid, u.devices[idx], entries, L.uuid(), { lockTimeout: '5s' });
                if (r.counts.accepted === itemsPerBatch) ok++;
                lats.push(performance.now() - tb);
              } catch (e) {
                if (e?.code === '40P01') deadlocks++;
                else if (e?.code === '55P03') timeouts++;
                else throw e;
              }
            }
          }));
          const wallMs = +(performance.now() - t0).toFixed(1);
          const totalBatches = numDev * batchesPerDev;
          out.sameAccountMultiDevice[`review_${numDev}dev`] = {
            devices: numDev, batchesPerDevice: batchesPerDev, itemsPerBatch, sampleBatches: totalBatches,
            succeededBatches: ok, deadlocks40P01: deadlocks, lockTimeouts55P03: timeouts,
            wallMs, batchesPerSec: +(ok / (wallMs / 1000)).toFixed(1), itemsPerSec: +((ok * itemsPerBatch) / (wallMs / 1000)).toFixed(1),
            latencyMs: stats(lats),
          };
        }

        // B1b: Event batch (disjoint eventId per device)
        {
          const lats = [];
          let deadlocks = 0, timeouts = 0, ok = 0;
          const t0 = performance.now();
          await Promise.all(conns.map(async (conn, idx) => {
            for (let b = 0; b < batchesPerDev; b++) {
              const sid = F.uuid();
              const evs = Array.from({ length: itemsPerBatch }, (_, i) => F.event(sid, i + 1));
              const tb = performance.now();
              try {
                const r = await pushEventsWithTimeout(conn, u.uid, u.devices[idx], evs, L.uuid(), { lockTimeout: '5s' });
                if (r.counts.accepted === itemsPerBatch) ok++;
                lats.push(performance.now() - tb);
              } catch (e) {
                if (e?.code === '40P01') deadlocks++;
                else if (e?.code === '55P03') timeouts++;
                else throw e;
              }
            }
          }));
          const wallMs = +(performance.now() - t0).toFixed(1);
          const totalBatches = numDev * batchesPerDev;
          out.sameAccountMultiDevice[`event_${numDev}dev`] = {
            devices: numDev, batchesPerDevice: batchesPerDev, itemsPerBatch, sampleBatches: totalBatches,
            succeededBatches: ok, deadlocks40P01: deadlocks, lockTimeouts55P03: timeouts,
            wallMs, batchesPerSec: +(ok / (wallMs / 1000)).toFixed(1), itemsPerSec: +((ok * itemsPerBatch) / (wallMs / 1000)).toFixed(1),
            latencyMs: stats(lats),
          };
        }
      } finally {
        for (const x of conns) await x.end();
      }
    }

    // B2: 8 independent users running concurrently (each: 10 review batches + 10 event batches = 160 total)
    {
      const numUsers = 8;
      const batchesPerKind = 10;
      const itemsPerBatch = 10;
      const users = [];
      for (let i = 0; i < numUsers; i++) users.push(await setupUser(c, { numDevices: 1, numKnowledge: itemsPerBatch }));
      const conns = await Promise.all(Array.from({ length: numUsers }, () => L.connect(dbUrl(dbName))));
      try {
        const lats = [];
        let deadlocks = 0, timeouts = 0, ok = 0;
        const t0 = performance.now();
        await Promise.all(conns.map(async (conn, idx) => {
          const u = users[idx];
          for (let b = 0; b < batchesPerKind; b++) {
            const tb1 = performance.now();
            try {
              const r1 = await pushReviews(conn, u.uid, u.devices[0], u.kids.map((k) => rev(k)), L.uuid(), { lockTimeout: '5s' });
              if (r1.counts.accepted === itemsPerBatch) ok++;
              lats.push(performance.now() - tb1);
            } catch (e) {
              if (e?.code === '40P01') deadlocks++; else if (e?.code === '55P03') timeouts++; else throw e;
            }
            const sid = F.uuid();
            const evs = Array.from({ length: itemsPerBatch }, (_, i) => F.event(sid, i + 1));
            const tb2 = performance.now();
            try {
              const r2 = await pushEventsWithTimeout(conn, u.uid, u.devices[0], evs, L.uuid(), { lockTimeout: '5s' });
              if (r2.counts.accepted === itemsPerBatch) ok++;
              lats.push(performance.now() - tb2);
            } catch (e) {
              if (e?.code === '40P01') deadlocks++; else if (e?.code === '55P03') timeouts++; else throw e;
            }
          }
        }));
        const wallMs = +(performance.now() - t0).toFixed(1);
        out.multiTenantIndependent.users8_mixed = {
          users: numUsers, batchesPerUser: batchesPerKind * 2, itemsPerBatch, sampleBatches: numUsers * batchesPerKind * 2,
          succeededBatches: ok, deadlocks40P01: deadlocks, lockTimeouts55P03: timeouts,
          wallMs, batchesPerSec: +(ok / (wallMs / 1000)).toFixed(1), itemsPerSec: +((ok * itemsPerBatch) / (wallMs / 1000)).toFixed(1),
          latencyMs: stats(lats),
        };
      } finally {
        for (const x of conns) await x.end();
      }
    }
  } finally {
    await c.end();
  }
  return out;
}

async function runSecurityAndRehearsals(db17Name) {
  const out = {};
  // C1 & C2: Runbook Query A & Query B + Security/Isolation checks on DB17
  {
    const c = await L.connect(dbUrl(db17Name));
    try {
      const queryA = (await c.query(`
        select p.proname,
               has_function_privilege('anon', p.oid, 'EXECUTE')          as anon,
               has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
               p.prosecdef                                               as definer,
               p.proconfig
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'eos'
          and p.proname in ('ingest_entity_snapshots','ingest_review_log','ingest_event_batch',
                            'delete_my_records','delete_all_my_learning_data')
        order by p.proname`)).rows;

      const queryB = (await c.query(`
        select pg_get_functiondef('eos.ingest_review_log(uuid,uuid,jsonb)'::regprocedure) like '%eos:knowledge_cap:%' as rev_has_lock,
               pg_get_functiondef('eos.ingest_event_batch(uuid,uuid,jsonb)'::regprocedure) like '%eos:snapshot:event:%' as ev_has_lock`)).rows[0];

      const queryAOk = queryA.length === 5 && queryA.every((r) => r.anon === false && r.auth === true && r.definer === true && Array.isArray(r.proconfig) && r.proconfig.includes('search_path=""'));
      const queryBOk = queryB.rev_has_lock === true && queryB.ev_has_lock === true;

      // Test REPEATABLE READ and SERIALIZABLE rejection (0A000) on 0017 functions
      const u = await setupUser(c, { numDevices: 1, numKnowledge: 1 });
      const isoResults = {};
      for (const iso of ['REPEATABLE READ', 'SERIALIZABLE']) {
        for (const fn of ['review', 'event']) {
          await c.query(`BEGIN ISOLATION LEVEL ${iso}`);
          await c.query('SET LOCAL ROLE authenticated');
          await c.query(`SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [u.uid]);
          let code = null, msg = null;
          try {
            if (fn === 'review') {
              await c.query('SELECT eos.ingest_review_log($1, $2, $3::jsonb)', [u.devices[0], L.uuid(), JSON.stringify([rev(u.kids[0])])]);
            } else {
              await c.query('SELECT eos.ingest_event_batch($1, $2, $3::jsonb)', [u.devices[0], L.uuid(), JSON.stringify([F.event(F.uuid(), 1)])]);
            }
          } catch (e) {
            code = e.code; msg = e.message;
          } finally {
            await c.query('ROLLBACK').catch(() => {});
          }
          isoResults[`${iso}_${fn}`] = { code, msg, pass: code === '0A000' && /eos:isolation_unsupported/.test(msg || '') };
        }
      }

      out.runbookQueries = { queryA, queryAOk, queryB, queryBOk };
      out.isolationGuards = isoResults;
    } finally {
      await c.end();
    }
  }

  // C3: Fresh install 0001 -> 0017
  {
    const freshDb = 'eos_reh_fresh17';
    await createCleanDb(freshDb);
    try {
      await applyMigrations(freshDb, 17);
      const c = await L.connect(dbUrl(freshDb));
      try {
        const meta = Object.fromEntries((await c.query(`SELECT key, value FROM eos.db_meta`)).rows.map((r) => [r.key, r.value]));
        const migCount = (await c.query(`SELECT count(*)::int n FROM supabase_migrations.eos_migration_checksums`)).rows[0].n;
        out.freshInstall_0001_to_0017 = { pass: migCount === 17 && meta.db_version === '0.3.6' && meta.srs_algorithm_version === '2', migCount, dbVersion: meta.db_version, srsAlgo: meta.srs_algorithm_version };
      } finally { await c.end(); }
    } finally { await dropDb(freshDb); }
  }

  // C4: Upgrade 0010 -> 0017 with synthetic v1.2 data + g1-integrity-snapshot.sql parity
  {
    const upgDb = 'eos_reh_10_to_17';
    await createCleanDb(upgDb);
    try {
      await applyMigrations(upgDb, 10);
      const c = await L.connect(dbUrl(upgDb));
      c.on('error', () => {});
      const snapSql = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
      try {
        const u1 = await L.syncReadyUser(c);
        const u2 = await L.syncReadyUser(c);
        for (const u of [u1, u2]) {
          const sid = F.uuid();
          await L.pushEvents(c, u.uid, u.device, Array.from({ length: 12 }, (_, i) => F.event(sid, i + 1)));
          const k12 = Array.from({ length: 10 }, (_, i) => ({
            knowledgeId: F.uuid(), type: i % 2 === 0 ? 'vocabulary' : 'tip', title: `Word ${i}`,
            fields: { term: `Word ${i}`, meaning: `Nghĩa ${i}` }, note: `Ghi chú ${i}`, tags: ['toeic'],
            errorCategory: null, source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
            origin: 'user', testData: false, createdAt: T0 + i * 1000, updatedAt: T0 + i * 1000, schemaVersion: '1.2.0',
          }));
          const kRes = await L.pushEntities(c, u.uid, u.device, 'knowledge', L.wrap(k12));
          if (kRes.counts.accepted !== 10) throw new Error(`C4 seed failed: ${JSON.stringify(kRes)}`);
          await L.asUser(c, u.uid, (q) => q.query(`SELECT eos.delete_my_records('knowledge', $1::text[])`, [[k12[0].knowledgeId]]));
        }
        const beforeSnap = (await c.query(snapSql)).rows[0].g1_snapshot;
        const vBefore = (await c.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
        await applyMigrations(upgDb, 17);
        const afterSnap = (await c.query(snapSql)).rows[0].g1_snapshot;
        const vAfter = (await c.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
        const parity = JSON.stringify(beforeSnap) === JSON.stringify(afterSnap);
        out.upgrade_0010_to_0017 = { pass: parity && vBefore === '0.2.0' && vAfter === '0.3.6', vBefore, vAfter, snapshotParity: parity, beforeSnap, afterSnap };
      } finally { await c.end().catch(() => {}); }
    } finally { await dropDb(upgDb); }
  }

  // C5: Upgrade 0016 -> 0017 + mid-migration fault & atomic rollback + retry + pg_dump 17 backup/restore parity
  {
    const db16 = 'eos_reh_16_to_17';
    const dbRestore = 'eos_reh_restore_17';
    const dump16Path = '/tmp/eos_reh_16.dump';
    const dump17Path = '/tmp/eos_reh_17.dump';
    await createCleanDb(db16);
    await createCleanDb(dbRestore, { applyShim: false });
    try {
      await applyMigrations(db16, 16);
      const c = await L.connect(dbUrl(db16));
      c.on('error', () => {});
      const snapSql = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
      const takeDigest = async (cl) => {
        const g1_snapshot = (await cl.query(snapSql)).rows[0].g1_snapshot;
        const extra = (await cl.query(`SELECT
          (SELECT count(*)::int FROM eos.knowledge_review_log) AS review_log_count,
          (SELECT md5(coalesce(string_agg(concat_ws('|', user_id, review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, content_hash), E'\\n' ORDER BY user_id, review_id), '')) FROM eos.knowledge_review_log) AS review_log_md5,
          (SELECT value FROM eos.db_meta WHERE key = 'db_version') AS db_version,
          (SELECT count(*)::int FROM supabase_migrations.eos_migration_checksums) AS mig_count`)).rows[0];
        return { g1_snapshot, ...extra };
      };
      try {
        const u1 = await setupUser(c, { numDevices: 2, numKnowledge: 10 });
        const u2 = await setupUser(c, { numDevices: 2, numKnowledge: 10 });
        for (const u of [u1, u2]) {
          await pushReviews(c, u.uid, u.devices[0], u.kids.map((k) => rev(k)));
          await pushReviews(c, u.uid, u.devices[1], u.kids.map((k) => rev(k, { reviewedAt: T0 + 2 * DAY, grade: 'hard' })));
          const sid = F.uuid();
          await L.pushEvents(c, u.uid, u.devices[0], Array.from({ length: 15 }, (_, i) => F.event(sid, i + 1)));
          await L.asUser(c, u.uid, (q) => q.query(`SELECT eos.delete_my_records('knowledge', $1::text[])`, [[u.kids[0]]]));
        }
        const pre16 = await takeDigest(c);

        // pg_dump backup at 0016 inside eosdb container
        execFileSync('docker', ['exec', 'eosdb', 'pg_dump', '-U', 'postgres', '-Fc', '-d', db16, '-f', dump16Path]);

        // Inject mid-migration fault inside 0017 transaction -> must rollback atomically to 16 / 0.3.5
        const sql17 = fs.readFileSync(path.join(MIG_DIR, ALL_MIGRATIONS[16]), 'utf8');
        let faultError = null;
        await c.query('BEGIN');
        try {
          await c.query(sql17);
          await c.query(`SELECT 1 / 0`); // simulated mid-migration fault before commit
          await c.query('COMMIT');
        } catch (e) {
          faultError = `${e.code}: ${e.message}`;
          await c.query('ROLLBACK');
        }
        const postFault = await takeDigest(c);
        const faultRollbackOk = JSON.stringify(pre16) === JSON.stringify(postFault) && postFault.db_version === '0.3.5' && postFault.mig_count === 16;

        // Re-run clean 0017 -> succeeds cleanly
        await applyMigrations(db16, 17);
        const post17 = await takeDigest(c);
        const upgradeParity = JSON.stringify(pre16.g1_snapshot) === JSON.stringify(post17.g1_snapshot) &&
          pre16.review_log_count === post17.review_log_count && pre16.review_log_md5 === post17.review_log_md5 &&
          post17.db_version === '0.3.6' && post17.mig_count === 17;

        // Backup at 0017 & restore into clean dbRestore
        execFileSync('docker', ['exec', 'eosdb', 'pg_dump', '-U', 'postgres', '-Fc', '-d', db16, '-f', dump17Path]);
        execFileSync('docker', ['exec', 'eosdb', 'pg_restore', '-U', 'postgres', '-d', dbRestore, '--no-owner', '--no-privileges', dump17Path]);
        execFileSync('docker', ['exec', 'eosdb', 'rm', '-f', dump16Path, dump17Path]);

        const cRes = await L.connect(dbUrl(dbRestore));
        cRes.on('error', () => {});
        let restored;
        try {
          restored = await takeDigest(cRes);
        } finally { await cRes.end().catch(() => {}); }
        const restoreParity = JSON.stringify(post17) === JSON.stringify(restored);

        out.upgrade_0016_to_0017_fault_restore = {
          pass: faultRollbackOk && upgradeParity && restoreParity,
          faultError, faultRollbackOk, upgradeParity, restoreParity,
          pre16Summary: { db_version: pre16.db_version, mig_count: pre16.mig_count, review_log_count: pre16.review_log_count, review_log_md5: pre16.review_log_md5, knowledge_md5: pre16.g1_snapshot.knowledge_v12_md5, events_md5: pre16.g1_snapshot.events_md5 },
          post17Summary: { db_version: post17.db_version, mig_count: post17.mig_count, review_log_count: post17.review_log_count, review_log_md5: post17.review_log_md5, knowledge_md5: post17.g1_snapshot.knowledge_v12_md5, events_md5: post17.g1_snapshot.events_md5 },
          restoredSummary: { db_version: restored.db_version, mig_count: restored.mig_count, review_log_count: restored.review_log_count, review_log_md5: restored.review_log_md5, knowledge_md5: restored.g1_snapshot.knowledge_v12_md5, events_md5: restored.g1_snapshot.events_md5 },
        };
      } finally { await c.end().catch(() => {}); }
    } finally {
      await dropDb(db16);
      await dropDb(dbRestore);
    }
  }
  return out;
}

async function main() {
  const db16 = 'eos_ab_0016';
  const db17 = 'eos_ab_0017';
  const report = {
    generatedAt: new Date().toISOString(),
    checkpoint: '819adc618377b14611c02032de1e130215ec4ac3',
    environment: {
      node: process.version,
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0].model,
      memGiB: Math.round(os.totalmem() / 2 ** 30),
      platform: `${os.platform()} ${os.release()}`,
    },
    partA_abDeadlocks: {},
    partA_extra0017LockGraph: {},
    partB_benchmarks: {},
    partC_securityAndRehearsals: {},
  };

  console.log('=== Preparing isolated DB16 (0001..0016 untouched) and DB17 (0001..0017) ===');
  await createCleanDb(db16);
  await createCleanDb(db17);
  try {
    await applyMigrations(db16, 16);
    await applyMigrations(db17, 17);
    const cVer = await L.connect(dbUrl(db17));
    try {
      report.environment.postgres = (await cVer.query('SELECT version() v')).rows[0].v;
      report.environment.db17Version = (await cVer.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
    } finally { await cVer.end(); }

    console.log('=== Part A: A/B Deadlock Comparison (35 rounds/cycle on DB16 vs DB17) ===');
    report.partA_abDeadlocks.db0016 = await runABDeadlocks(db16, '0016 (0.3.5)', 35, 20);
    console.log('DB16 A/B done:', JSON.stringify(Object.fromEntries(Object.entries(report.partA_abDeadlocks.db0016.cycles).map(([k, v]) => [k, { deadlocks: v.deadlocks40P01, retriesOk: v.retriesSucceeded, postTx: v.postTx }]))));
    report.partA_abDeadlocks.db0017 = await runABDeadlocks(db17, '0017 (0.3.6)', 35, 20);
    console.log('DB17 A/B done:', JSON.stringify(Object.fromEntries(Object.entries(report.partA_abDeadlocks.db0017.cycles).map(([k, v]) => [k, { deadlocks: v.deadlocks40P01, retriesOk: v.retriesSucceeded, postTx: v.postTx }]))));

    console.log('=== Part A Extra: 0017 Cross-Type 4-Way & Delete-vs-Ingest 3-Way ===');
    report.partA_extra0017LockGraph = await runExtra0017LockGraph(db17);
    console.log('Extra 0017 done:', JSON.stringify(report.partA_extra0017LockGraph));

    console.log('=== Part B: Contention & Throughput/Latency Benchmark (DB16 vs DB17) ===');
    report.partB_benchmarks.db0016 = await runBenchmark(db16, '0016 (0.3.5)');
    report.partB_benchmarks.db0017 = await runBenchmark(db17, '0017 (0.3.6)');
    console.log('Benchmarks done.');

    console.log('=== Part C: Security, Runbook Query A/B & Upgrade/Fault/Restore Rehearsals ===');
    report.partC_securityAndRehearsals = await runSecurityAndRehearsals(db17);
    console.log('Part C done.');
  } finally {
    await dropDb(db16);
    await dropDb(db17);
  }

  const outPath = path.join(OUT_DIR, 'ab-deadlock-bench-rehearsal.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  console.log('Saved full evidence to:', outPath);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
