// Independent G1 Final Deep-Audit Adversarial Probe Suite (Antigravity — checkpoint ac005a5)
// Tests 0011–0016 (DB 0.3.5) locally on PG17 with synthetic data ONLY. Zero production source edits.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const requireDb = createRequire(path.join(REPO, 'central-db', 'package.json'));
const pg = requireDb('pg');
const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const ReviewLog = requireExt('./extension/src/shared/reviewLog.js');
const { toApiError } = await import(path.join(REPO, 'backend', 'supabase', 'functions', '_shared', 'eos', 'errors.js'));
const { topLevelTxControl } = await import(path.join(REPO, 'central-db', 'scripts', 'remote.mjs')).catch(() => ({}));

const MIG_DIR = path.join(REPO, 'central-db', 'supabase', 'migrations');
const SHIM_SQL = fs.readFileSync(path.join(REPO, 'central-db', 'scripts', 'supabase-compat-shim.sql'), 'utf8');
const SNAPSHOT_SQL = fs.readFileSync(path.join(REPO, 'central-db', 'scripts', 'sql', 'g1-integrity-snapshot.sql'), 'utf8');
const PARITY_SQL = fs.readFileSync(path.join(REPO, 'central-db', 'scripts', 'sql', 'g1-parity-check.sql'), 'utf8');
const MIG_FILES = fs.readdirSync(MIG_DIR).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();

const PINNED_SHA = {
  '20261216000100_eos_foundation.sql': 'cb60a13385301eb318a89a86a4513c503aa4ddbd3063a48274d3071b346aa3e2',
  '20261216000200_identity_devices_consent.sql': 'c1cb9ab09d13ffd5e68d6fd207454f637c2f51067486d582a92f6893a05f65db',
  '20261216000300_learning_store.sql': 'c7e649a1040aaeee4277820aa10962ac2105913e91516ca63b2745b4aea120b2',
  '20261216000400_results_knowledge.sql': '835396287cf7c7d3640ad871221951d7881f58d051b78b8097695b46f57e7938',
  '20261216000500_sync_privacy.sql': 'b4d5827516393c4645c92b0be57341ff93054b09818664b7c4c783a6688c3038',
  '20261216000600_rls_grants.sql': '2dc4654fca29c67b22793a6fa79e05b3765d3bca2c266589e91811802bedeb1e',
  '20261216000700_ingestion.sql': '8737bf85f1b20e48e087e27f69b79713c1b82be0952422b9785ae458956e1c9c',
  '20261216000800_deletion_export.sql': '445f651a85b820b0d4db587d5505134a9f55b6d8dff196dee4a14e105511e272',
  '20261216000900_analytics_views.sql': 'b1eba3d8548e8a2988dbfdbdc41e6ea18f184b1978992d6818472e19875f94f7',
  '20261217000100_phase5_backend_support.sql': 'd8042d28b4295b57644db09984d4ab142d39ab007093bfc6f7add8a42d5bb03d',
  '20261218000100_knowledge_bank_v2.sql': 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff',
  '20261219000100_wp1_2_stabilization.sql': '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f',
  '20261221000100_knowledge_sync_v2.sql': 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc',
  '20261221000200_srs_v2_early_review.sql': '35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9',
  '20261222000100_g1_stabilization.sql': '40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2',
  '20261222000200_final_stabilization.sql': '051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc',
};

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const uuid = () => crypto.randomUUID();
const PG_BASE = 'postgresql://postgres:postgres@127.0.0.1:54322';
const DAY = 86400000;

function psqlExec(db, sql) {
  return execFileSync('docker', ['exec', '-i', 'eosdb', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', db], {
    input: sql, encoding: 'utf8', maxBuffer: 64 << 20,
  });
}

async function createDb(name, count) {
  psqlExec('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${name}' AND pid <> pg_backend_pid(); DROP DATABASE IF EXISTS ${name}; CREATE DATABASE ${name};`);
  psqlExec(name, SHIM_SQL);
  for (let i = 0; i < count; i++) {
    psqlExec(name, fs.readFileSync(path.join(MIG_DIR, MIG_FILES[i]), 'utf8'));
  }
}

async function dropDb(name) {
  psqlExec('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${name}' AND pid <> pg_backend_pid(); DROP DATABASE IF EXISTS ${name};`);
}

async function connect(db) {
  const c = new pg.Client({ connectionString: `${PG_BASE}/${db}` });
  await c.connect();
  return c;
}

async function addAuthUser(c, uid) {
  await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [uid, `u-${uid.slice(0, 8)}@example.test`]);
}

async function asUser(c, uid, fn, { isolation = 'READ COMMITTED' } = {}) {
  await c.query(`BEGIN ISOLATION LEVEL ${isolation}`);
  try {
    await c.query(`SET LOCAL ROLE authenticated`);
    await c.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    const out = await fn((sql, params) => c.query(sql, params));
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function seedUserWithDevice(c, uid, { label = 'Dev-1' } = {}) {
  await addAuthUser(c, uid);
  return asUser(c, uid, async (q) => {
    await q(`SELECT eos.upsert_my_profile('QA User', 'Asia/Ho_Chi_Minh', 'vi')`);
    const dev = (await q(`SELECT eos.register_device($1, '0.4.0', '1.3.0') AS id`, [label])).rows[0].id;
    await q(`SELECT eos.record_consent('remote_sync_activity', true, '2026-12-20', '{}'::jsonb, $1)`, [dev]);
    await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '2026-12-20', '{}'::jsonb, $1)`, [dev]);
    return dev;
  });
}

function mkKnowledge(kid, title, ts = 1797400000000, over = {}) {
  return {
    knowledgeId: kid, type: 'vocabulary', title,
    fields: { term: title, meaning: 'nghĩa ' + title },
    note: '', tags: ['qa'], errorCategory: null, source: null,
    mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
    origin: 'user', testData: false, createdAt: ts, updatedAt: ts,
    schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null,
    reviewState: 'confirmed', learningStatus: 'new', ...over,
  };
}

function mkEvent(sid, seq, eid = uuid(), ts = 1797400000000 + seq * 1000) {
  return {
    eventId: eid, sessionId: sid, sequence: seq, globalSeq: seq,
    schemaVersion: '1.3.0', selectorVersion: 's4-default-2026.12.16.2',
    eventType: 'QUESTION_ANSWERED', timestamp: new Date(ts).toISOString(), ts,
    testId: '900001', resultId: null, pageType: 'EXAM_PRACTICE',
    instanceId: uuid(), localSeq: seq, source: 'content',
    payload: { qid: '310880', answeredCount: seq }, testData: false,
    syncStatus: 'pending', syncAttempts: 0, nextAttemptAt: null,
    lastSyncError: null, syncedAt: null, idempotencyKey: eid, createdAt: ts,
  };
}

function mkReview(rid, kid, seq, at = 1797400000000 + seq * 1000, over = {}) {
  return {
    reviewId: rid, knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
    reviewedAt: at, installId: '00000000-0000-4000-8000-000000000099', clientSeq: seq,
    effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at,
    testData: false, ...over,
  };
}

const results = [];
async function probe(id, title, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    const ms = Math.round(performance.now() - t0);
    results.push({ id, title, status: 'PASS', ms, detail });
    console.log(`[PASS] ${id}: ${title} (${ms} ms)`, detail ? JSON.stringify(detail) : '');
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    results.push({ id, title, status: 'FAIL', ms, error: err.message, detail: err.detail || null });
    console.log(`[FAIL] ${id}: ${title} (${ms} ms) -> ${err.message}`);
  }
}

const DB16 = 'eos_g1_deep_16';
const DB15 = 'eos_g1_deep_15';
await createDb(DB16, 16);

try {
  // DEEP-01: Checksums (0001-0016), DB metadata, RLS, SECURITY DEFINER search_path, ACLs
  await probe('DEEP-01', 'Checksums 0001-0016, DB 0.3.5 metadata, 21 tables RLS, SECURITY DEFINER search_path & ACLs', async () => {
    assert.equal(MIG_FILES.length, 16);
    const mismatches = [];
    for (const f of MIG_FILES) {
      const got = sha256(fs.readFileSync(path.join(MIG_DIR, f)));
      if (PINNED_SHA[f] !== got) mismatches.push({ f, expected: PINNED_SHA[f], got });
    }
    assert.deepEqual(mismatches, [], `SHA mismatch: ${JSON.stringify(mismatches)}`);

    const c = await connect(DB16);
    try {
      const meta = Object.fromEntries((await c.query(`SELECT key, value FROM eos.db_meta`)).rows.map((r) => [r.key, r.value]));
      assert.equal(meta.db_version, '0.3.5');
      assert.equal(meta.srs_algorithm_version, '2');

      const tables = (await c.query(`SELECT relname, relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='eos' AND c.relkind='r'`)).rows;
      assert.equal(tables.length, 21);
      assert.deepEqual(tables.filter((t) => !t.relrowsecurity), [], 'All 21 tables must have RLS enabled');

      const badDefiner = (await c.query(`
        SELECT p.proname, p.proconfig
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='eos' AND p.prosecdef = true
          AND (p.proconfig IS NULL OR NOT ('search_path=""' = ANY(p.proconfig) OR 'search_path=' = ANY(p.proconfig)))
      `)).rows;
      assert.deepEqual(badDefiner, [], 'All SECURITY DEFINER functions must set search_path = ""');

      const aclCheck = (await c.query(`
        SELECT p.proname,
               has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
               has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='eos' AND p.proname IN (
          'begin_sync_batch','delete_my_records','delete_my_knowledge_by_filter',
          'delete_all_my_learning_data','delete_my_account_data','result_summary_bounds_error',
          'srs_replay','pull_review_log','list_my_knowledge'
        )
        ORDER BY p.proname
      `)).rows;
      for (const r of aclCheck) {
        if (r.proname === 'begin_sync_batch') {
          assert.equal(r.anon_exec, false, 'anon must not execute begin_sync_batch');
          assert.equal(r.auth_exec, false, 'authenticated must not execute internal begin_sync_batch');
        } else if (!['result_summary_bounds_error', 'srs_replay'].includes(r.proname)) {
          assert.equal(r.anon_exec, false, `anon must not execute ${r.proname}`);
          assert.equal(r.auth_exec, true, `authenticated must execute ${r.proname}`);
        }
      }
      return { migrations: 16, dbVersion: meta.db_version, srsVersion: meta.srs_algorithm_version, tables: 21, badDefiner: 0, aclCount: aclCheck.length };
    } finally {
      await c.end();
    }
  });

  // DEEP-02: EMPIRICAL INT-G1-R04 proof — LIVE REPEATABLE READ split-brain on 0015 (learning_events bypasses change_counters) vs blocked (0A000) on 0016!
  await probe('DEEP-02', 'Empirical INT-G1-R04: prove LIVE REPEATABLE READ split-brain on 0015 (orphan event under tombstone), then verify 0016 blocks all 7 paths with 0A000', async () => {
    await createDb(DB15, 15);
    const uid = uuid();
    const sid = uuid();
    let rrOrphanCommittedOn0015 = false;
    let rrTombstoneExistsOn0015 = false;
    try {
      const c1 = await connect(DB15);
      const c2 = await connect(DB15);
      try {
        const dev1 = await seedUserWithDevice(c1, uid, { label: 'RR-Dev-1' });
        // Conn 1 starts REPEATABLE READ and pins its snapshot BEFORE Conn 2 deletes session & writes tombstone!
        await c1.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
        await c1.query('SELECT 1'); // snapshot pinned BEFORE Conn 2 writes session tombstone!

        // Conn 2 deletes session sid (writes tombstone) and COMMITS!
        await asUser(c2, uid, (q) => q(`SELECT eos.delete_my_records('session', ARRAY[$1])`, [sid]));

        // Conn 1 (stale RR snapshot!) ingests a late event for deleted session sid.
        // Even if Conn 1 acquired advisory lock AFTER Conn 2 committed, learning_events does NOT touch change_counters,
        // so Postgres REPEATABLE READ does NOT raise 40001: Conn 1 reads stale data_tombstones (0 rows) and COMMITS orphan event!
        const res = (await c1.query(
          `SELECT eos.ingest_event_batch($1, $2, $3::jsonb) AS r`,
          [dev1, uuid(), JSON.stringify([mkEvent(sid, 1)])],
        )).rows[0].r;
        await c1.query('COMMIT');

        const evCount = (await c2.query(`SELECT count(*)::int AS n FROM eos.learning_events WHERE user_id = $1 AND session_id = $2`, [uid, sid])).rows[0].n;
        const tCount = (await c2.query(`SELECT count(*)::int AS n FROM eos.data_tombstones WHERE user_id = $1 AND entity_type = 'session' AND entity_key = $2`, [uid, sid])).rows[0].n;
        rrOrphanCommittedOn0015 = evCount === 1 && res.counts.accepted === 1;
        rrTombstoneExistsOn0015 = tCount === 1;
      } finally {
        await c1.end();
        await c2.end();
      }
    } finally {
      await dropDb(DB15);
    }
    assert.equal(rrOrphanCommittedOn0015, true, 'Expected live REPEATABLE READ orphan event split-brain on 0015');
    assert.equal(rrTombstoneExistsOn0015, true, 'Expected simultaneous session tombstone on 0015 (split-brain empirically proven)');

    // Now verify 0016 blocks REPEATABLE READ AND SERIALIZABLE on ALL 7 guarded entrypoints with 0A000!
    const c16 = await connect(DB16);
    try {
      const uid16 = uuid();
      const dev16 = await seedUserWithDevice(c16, uid16, { label: 'RR-Dev-16' });
      const kid16 = uuid();
      const sid16 = uuid();
      const ops = [
        ['ingest_event_batch', (q) => q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev16, uuid(), JSON.stringify([mkEvent(sid16, 1)])])],
        ['ingest_entity_snapshots', (q) => q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [dev16, uuid(), JSON.stringify([{ record: mkKnowledge(kid16, 'blocked') }])])],
        ['ingest_review_log', (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [dev16, uuid(), JSON.stringify([mkReview(uuid(), kid16, 1)])])],
        ['delete_my_records', (q) => q(`SELECT eos.delete_my_records('knowledge', ARRAY[$1])`, [kid16])],
        ['delete_my_knowledge_by_filter', (q) => q(`SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')`)],
        ['delete_all_my_learning_data', (q) => q(`SELECT eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`)],
        ['delete_my_account_data', (q) => q(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT')`)],
      ];
      const blocked = [];
      for (const iso of ['REPEATABLE READ', 'SERIALIZABLE']) {
        for (const [name, fn] of ops) {
          let code = null;
          let msg = null;
          try {
            await asUser(c16, uid16, fn, { isolation: iso });
          } catch (e) {
            code = e.code;
            msg = e.message;
          }
          assert.equal(code, '0A000', `${iso} ${name} expected 0A000, got ${code} ${msg}`);
          assert.match(msg, /eos:isolation_unsupported/);
          blocked.push(`${iso}:${name}`);
        }
      }
      return { rrSplitBrainProvenOn0015: true, blockedOn0016Count: blocked.length };
    } finally {
      await c16.end();
    }
  });

  // DEEP-03: Deterministic 2-connection barrier proofs for INT-G1-R01, INT-G1-R02, G1-F-01, delete_all, delete_account
  await probe('DEEP-03', 'Deterministic 2-connection lock-barrier concurrency proofs (6 delete↔ingest pairs, 0 orphans/resurrections)', async () => {
    const c1 = await connect(DB16);
    const c2 = await connect(DB16);
    const mon = await connect(DB16);
    const checks = {};

    async function waitForBlocked(pid) {
      for (let i = 0; i < 40; i++) {
        const r = (await mon.query(`SELECT count(*)::int AS n FROM pg_locks WHERE pid = $1 AND NOT granted`, [pid])).rows[0].n;
        if (r > 0) return true;
        await new Promise((r2) => setTimeout(r2, 25));
      }
      return false;
    }

    try {
      const pid2 = (await c2.query('SELECT pg_backend_pid() AS p')).rows[0].p;

      // Pair 1 (INT-G1-R01): delete_my_records('session') held open ↔ late ingest_event_batch
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const sid = uuid();
        await asUser(c1, uid, (q) => q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev, uuid(), JSON.stringify([mkEvent(sid, 1)])]));
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.delete_my_records('session', ARRAY[$1])`, [sid]);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb) AS r`, [dev, uuid(), JSON.stringify([mkEvent(sid, 2)])]).then((x) => x.rows[0].r));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const orphans = (await mon.query(`SELECT count(*)::int AS n FROM eos.learning_events WHERE user_id = $1 AND session_id = $2`, [uid, sid])).rows[0].n;
        assert.equal(blocked, true, 'Pair 1: late event batch must block on advisory lock');
        assert.equal(r2.rejected?.[0]?.reason, 'deleted_on_server');
        assert.equal(orphans, 0);
        checks.pair1_sessionDelete_vs_lateEvent = { blocked, reason: r2.rejected[0].reason, orphans };
      }

      // Pair 2 (INT-G1-R02): delete_my_records('knowledge') held open ↔ concurrent ingest_review_log
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const kid = uuid();
        await asUser(c1, uid, (q) => q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [dev, uuid(), JSON.stringify([{ record: mkKnowledge(kid, 'rev-race') }])]));
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.delete_my_records('knowledge', ARRAY[$1])`, [kid]);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb) AS r`, [dev, uuid(), JSON.stringify([mkReview(uuid(), kid, 1)])]).then((x) => x.rows[0].r));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const orphans = (await mon.query(`SELECT count(*)::int AS n FROM eos.knowledge_review_log WHERE user_id = $1 AND knowledge_id = $2`, [uid, kid])).rows[0].n;
        assert.equal(blocked, true, 'Pair 2: review_log must block on advisory lock');
        assert.equal(r2.rejected?.[0]?.reason, 'deleted_on_server', `expected deleted_on_server, got ${JSON.stringify(r2)}`);
        assert.equal(orphans, 0);
        checks.pair2_knowledgeDelete_vs_reviewLog = { blocked, reason: r2.rejected[0].reason, orphans };
      }

      // Pair 3 (G1-F-01): delete_my_knowledge_by_filter held open ↔ concurrent ingest_entity_snapshots('knowledge')
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const kidOld = uuid();
        const kidNew = uuid();
        await asUser(c1, uid, (q) => q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [dev, uuid(), JSON.stringify([{ record: mkKnowledge(kidOld, 'old-k') }])]));
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')`);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [dev, uuid(), JSON.stringify([{ record: mkKnowledge(kidOld, 'old-k-resurrect', 1797400050000) }, { record: mkKnowledge(kidNew, 'new-k-after-delete') }])]).then((x) => x.rows[0].r));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const oldCount = (await mon.query(`SELECT count(*)::int AS n FROM eos.knowledge_entries WHERE user_id = $1 AND knowledge_id = $2`, [uid, kidOld])).rows[0].n;
        assert.equal(blocked, true);
        assert.equal(oldCount, 0);
        assert.ok(r2.rejected.some((x) => x.reason === 'deleted_on_server'));
        checks.pair3_filterDelete_vs_knowledgeIngest = { blocked, oldCount, rejectedReasons: r2.rejected.map((x) => x.reason) };
      }

      // Pair 4: delete_all_my_learning_data held open ↔ concurrent ingest_event_batch → must block then EOS10 resync_required
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const sid = uuid();
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev, uuid(), JSON.stringify([mkEvent(sid, 1)])])).catch((e) => ({ err: e.code, msg: e.message }));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const orphans = (await mon.query(`SELECT count(*)::int AS n FROM eos.learning_events WHERE user_id = $1`, [uid])).rows[0].n;
        assert.equal(blocked, true);
        assert.equal(r2.err, 'EOS10');
        assert.equal(orphans, 0);
        checks.pair4_deleteAll_vs_eventIngest = { blocked, err: r2.err, orphans };
      }

      // Pair 5: delete_my_account_data held open ↔ concurrent ingest_event_batch → must block then device_not_registered, 0 orphans
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const sid = uuid();
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT')`);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev, uuid(), JSON.stringify([mkEvent(sid, 1)])])).catch((e) => ({ err: e.code, msg: e.message }));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const profiles = (await mon.query(`SELECT count(*)::int AS n FROM eos.profiles WHERE user_id = $1`, [uid])).rows[0].n;
        const events = (await mon.query(`SELECT count(*)::int AS n FROM eos.learning_events WHERE user_id = $1`, [uid])).rows[0].n;
        assert.equal(blocked, true);
        assert.match(r2.msg || '', /device_not_registered/);
        assert.equal(profiles, 0);
        assert.equal(events, 0);
        checks.pair5_deleteAccount_vs_eventIngest = { blocked, msg: r2.msg, profiles, events };
      }

      // Pair 6 (Reverse order): ingest_event_batch held open ↔ concurrent delete_my_records('session') waits, then deletes newly committed event!
      {
        const uid = uuid();
        const dev = await seedUserWithDevice(c1, uid);
        const sid = uuid();
        await c1.query('BEGIN');
        await c1.query('SET LOCAL ROLE authenticated');
        await c1.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await c1.query(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev, uuid(), JSON.stringify([mkEvent(sid, 1)])]);
        const p2 = asUser(c2, uid, (q) => q(`SELECT eos.delete_my_records('session', ARRAY[$1]) AS r`, [sid]).then((x) => x.rows[0].r));
        const blocked = await waitForBlocked(pid2);
        await c1.query('COMMIT');
        const r2 = await p2;
        const orphans = (await mon.query(`SELECT count(*)::int AS n FROM eos.learning_events WHERE user_id = $1 AND session_id = $2`, [uid, sid])).rows[0].n;
        assert.equal(blocked, true);
        assert.equal(r2.eventsDeleted, 1);
        assert.equal(orphans, 0);
        checks.pair6_eventIngest_then_sessionDelete = { blocked, eventsDeleted: r2.eventsDeleted, orphans };
      }
      return checks;
    } finally {
      await c1.end();
      await c2.end();
      await mon.end();
    }
  });

  // DEEP-04: Multi-device eos.ingest_review_log AB-BA Deadlock Probe (Finding Discovery Probe!)
  await probe('DEEP-04', 'Multi-device eos.ingest_review_log unsorted advisory-lock deadlock probe ([K1..Kn] vs [Kn..K1])', async () => {
    const c1 = await connect(DB16);
    const c2 = await connect(DB16);
    try {
      const uid = uuid();
      const dev1 = await seedUserWithDevice(c1, uid, { label: 'Rev-Dev-1' });
      const dev2 = await asUser(c2, uid, async (q) => {
        const d = (await q(`SELECT eos.register_device('Rev-Dev-2', '0.4.0', '1.3.0') AS id`)).rows[0].id;
        return d;
      });
      const kids = Array.from({ length: 20 }, () => uuid());
      await asUser(c1, uid, (q) => q(
        `SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`,
        [dev1, uuid(), JSON.stringify(kids.map((id, i) => ({ record: mkKnowledge(id, `dl-${i}`) })))],
      ));

      let deadlocks = 0;
      let rounds = 30;
      let seq = 1;
      for (let r = 0; r < rounds; r++) {
        const forward = kids.map((kid) => mkReview(uuid(), kid, seq++, 1797400000000 + r * 60000, { installId: '00000000-0000-4000-8000-000000000011' }));
        const reverse = [...kids].reverse().map((kid) => mkReview(uuid(), kid, seq++, 1797400000000 + r * 60000 + 500, { installId: '00000000-0000-4000-8000-000000000022' }));
        const [a, b] = await Promise.allSettled([
          asUser(c1, uid, (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [dev1, uuid(), JSON.stringify(forward)])),
          asUser(c2, uid, (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [dev2, uuid(), JSON.stringify(reverse)])),
        ]);
        for (const res of [a, b]) {
          if (res.status === 'rejected') {
            if (res.reason?.code === '40P01') deadlocks += 1;
            else throw res.reason;
          }
        }
      }
      const detail = { rounds, batchSize: kids.length, deadlocks40P01: deadlocks };
      if (deadlocks > 0) {
        const err = new Error(`Multi-device ingest_review_log triggered ${deadlocks}/${rounds} SQLSTATE 40P01 deadlocks due to unsorted per-knowledgeId advisory locks (0011:614)`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await c1.end();
      await c2.end();
    }
  });

  // DEEP-05: Backend toApiError mapping for 55P03 (with & without "timeout"), 40P01, 0A000
  await probe('DEEP-05', 'Backend toApiError SQLSTATE mapping (55P03 lock_not_available, 40P01 deadlock, 0A000 isolation_unsupported)', async () => {
    const e55WithWord = toApiError({ code: '55P03', message: 'canceling statement due to lock timeout' });
    const e55NoWord = toApiError({ code: '55P03', message: 'could not obtain lock on row in relation "profiles"' });
    const e40P01 = toApiError({ code: '40P01', message: 'deadlock detected' });
    const e0A000 = toApiError({ code: '0A000', message: 'eos:isolation_unsupported' });
    const detail = {
      sql55P03_lockTimeoutMsg: { status: e55WithWord.status, code: e55WithWord.code, retry: e55WithWord.retry },
      sql55P03_nonTimeoutMsg: { status: e55NoWord.status, code: e55NoWord.code, retry: e55NoWord.retry },
      sql40P01_deadlock: { status: e40P01.status, code: e40P01.code, retry: e40P01.retry },
      sql0A000_isolation: { status: e0A000.status, code: e0A000.code, retry: e0A000.retry },
    };
    assert.equal(e55WithWord.status, 503);
    assert.equal(e40P01.status, 503);
    if (e55NoWord.status !== 503) {
      const err = new Error(`toApiError relies on /timeout/ regex instead of TRANSIENT_SQLSTATE for 55P03: non-English/NOWAIT 55P03 maps to HTTP ${e55NoWord.status} (${e55NoWord.code}) instead of 503`);
      err.detail = detail;
      throw err;
    }
    return detail;
  });

  // DEEP-06: G1-F-02 profile-less user delete + retry verification across all 4 delete RPCs
  await probe('DEEP-06', 'G1-F-02 profile-less user calls all 4 delete RPCs without 23503 FK error + idempotent retry', async () => {
    const c = await connect(DB16);
    try {
      const u1 = uuid(), u2 = uuid(), u3 = uuid(), u4 = uuid();
      for (const u of [u1, u2, u3, u4]) await addAuthUser(c, u);
      const r1 = await asUser(c, u1, (q) => q(`SELECT eos.delete_my_records('knowledge', ARRAY[$1]) AS r`, [uuid()]).then((x) => x.rows[0].r));
      const r2 = await asUser(c, u2, (q) => q(`SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`).then((x) => x.rows[0].r));
      const r3 = await asUser(c, u3, (q) => q(`SELECT eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA') AS r`).then((x) => x.rows[0].r));
      const r4a = await asUser(c, u4, (q) => q(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT') AS r`).then((x) => x.rows[0].r));
      const r4b = await asUser(c, u4, (q) => q(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT') AS r`).then((x) => x.rows[0].r));
      assert.equal(r1.tombstoned, 1);
      assert.equal(r2.deleted, 0);
      assert.equal(r3.dataGeneration, 2);
      assert.equal(r4a.alreadyDeleted, true);
      assert.equal(r4b.alreadyDeleted, true);
      return { deleteRecords: 'OK', deleteFilter: 'OK', deleteAllGen: r3.dataGeneration, deleteAccountIdempotent: true };
    } finally {
      await c.end();
    }
  });

  // DEEP-07: INT-G1-R03 & G1-F-03 eos.srs_replay conflict detection across ALL 8 content fields + 40 permutations + null-reviewId legacy + JS parity
  await probe('DEEP-07', 'INT-G1-R03 srs_replay conflict detection (all 8 fields), 40 permutations, legacy null reviewId & JS parity', async () => {
    const c = await connect(DB16);
    try {
      const kid = uuid();
      const t0 = 1797400000000;
      const base = mkReview('11111111-1111-4111-8111-111111111111', kid, 1, t0);

      // 1. Test ALL 8 content fields differing on same reviewId → MUST raise 22023 eos:review_conflict!
      const mutations = [
        ['knowledgeId', { ...base, knowledgeId: uuid() }],
        ['kind', { ...base, kind: 'status_set', grade: null, status: 'mastered' }],
        ['grade', { ...base, grade: 'again' }],
        ['status', { ...base, kind: 'status_set', grade: null, status: 'archived' }],
        ['reviewedAt', { ...base, reviewedAt: t0 + 1000 }],
        ['installId', { ...base, installId: '00000000-0000-4000-8000-000000000088' }],
        ['clientSeq', { ...base, clientSeq: 2 }],
        ['testData', { ...base, testData: true }],
      ];
      for (const [field, mutated] of mutations) {
        let code = null, msg = null;
        try {
          const pair = field === 'status'
            ? [{ ...base, kind: 'status_set', grade: null, status: 'mastered' }, mutated]
            : [base, mutated];
          await c.query(`SELECT eos.srs_replay($1::jsonb)`, [JSON.stringify(pair)]);
        } catch (e) {
          code = e.code;
          msg = e.message;
        }
        assert.equal(code, '22023', `conflict on ${field} expected 22023, got ${code}`);
        assert.match(msg, /eos:review_conflict/, `conflict on ${field} msg=${msg}`);
      }

      // 2. Identical content with different effectiveAt/clockSkew or omitted vs false testData → MUST converge & prefer numeric effectiveAt!
      const localCopy = { reviewId: base.reviewId, knowledgeId: kid, kind: 'graded', grade: 'good', status: null, reviewedAt: t0, installId: base.installId, clientSeq: 1 }; // omitted testData & effectiveAt
      const serverCopy = { ...base, testData: false, effectiveAt: t0 + 5000, clockSkew: true };
      const e2 = mkReview('22222222-2222-4222-8222-222222222222', kid, 2, t0 + DAY);
      const e3 = mkReview('33333333-3333-4333-8333-333333333333', kid, 3, t0 + 2 * DAY, { grade: 'good' }); // early (>24h before t0+4d)
      const list = [localCopy, serverCopy, e2, e3, { ...e2 }];
      const firstSql = (await c.query(`SELECT eos.srs_replay($1::jsonb) AS r`, [JSON.stringify(list)])).rows[0].r;
      assert.equal(firstSql.applied, 3, 'duplicates must deduplicate to 3 entries');
      assert.equal(firstSql.srs.intervalDays, 3, 'early e3 must not extend interval beyond 3d');

      // 40 deterministic permutations
      let seed = 42;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let i = 0; i < 40; i++) {
        const perm = [...list];
        for (let j = perm.length - 1; j > 0; j--) {
          const k = Math.floor(rand() * (j + 1));
          [perm[j], perm[k]] = [perm[k], perm[j]];
        }
        const got = (await c.query(`SELECT eos.srs_replay($1::jsonb) AS r`, [JSON.stringify(perm)])).rows[0].r;
        assert.deepEqual(got, firstSql, `permutation ${i} diverged`);
      }

      // JS ReviewLog parity
      const merged = ReviewLog.merge([localCopy, e2, e3], [serverCopy, e2]);
      assert.equal(merged.conflicts.length, 0);
      const jsOut = ReviewLog.replay(merged.entries, kid);
      assert.equal(firstSql.srs.dueAt, jsOut.srs.dueAt);
      assert.equal(firstSql.srs.intervalDays, jsOut.srs.intervalDays);
      assert.equal(firstSql.srs.streak, jsOut.srs.streak);
      assert.equal(firstSql.learningStatus, jsOut.learningStatus);

      // 3. Legacy entries with reviewId: null must remain distinct
      const legacy = [
        { reviewId: null, knowledgeId: kid, kind: 'graded', grade: 'good', reviewedAt: t0, installId: base.installId, clientSeq: 1 },
        { reviewId: null, knowledgeId: kid, kind: 'graded', grade: 'good', reviewedAt: t0 + DAY, installId: base.installId, clientSeq: 2 },
      ];
      const legOut = (await c.query(`SELECT eos.srs_replay($1::jsonb) AS r`, [JSON.stringify(legacy)])).rows[0].r;
      assert.equal(legOut.applied, 2);
      assert.equal(legOut.srs.intervalDays, 3);
      return { conflictFieldsVerified: 8, permutationsVerified: 40, jsParityExact: true, legacyNullPreserved: 2 };
    } finally {
      await c.end();
    }
  });

  // DEEP-08: WP12-F01 (result_summary_bounds_error) & WP12-F02 (remote.mjs Unicode dollar-quote)
  await probe('DEEP-08', 'WP12-F01 attemptedCount > totalQuestions rejection & WP12-F02 Unicode dollar-quote scanner', async () => {
    const c = await connect(DB16);
    try {
      const bad = (await c.query(`SELECT eos.result_summary_bounds_error('{"totalQuestions":10,"attemptedCount":11,"correctCount":5,"wrongCount":4}'::jsonb) AS e`)).rows[0].e;
      const ok = (await c.query(`SELECT eos.result_summary_bounds_error('{"totalQuestions":10,"attemptedCount":9,"correctCount":5,"wrongCount":4,"skippedCount":1}'::jsonb) AS e`)).rows[0].e;
      assert.equal(bad, 'summary_counts_exceed_total');
      assert.equal(ok, null);
    } finally {
      await c.end();
    }
    // Check remote.mjs Unicode dollar-quote parsing directly by reading remote.mjs or importing
    const remoteSrc = fs.readFileSync(path.join(REPO, 'central-db', 'scripts', 'remote.mjs'), 'utf8');
    assert.ok(remoteSrc.includes('\\u0080-\\uFFFF'), 'remote.mjs must support non-ASCII dollar-quote tags');
    return { wp12F01Rejected: 'summary_counts_exceed_total', wp12F02UnicodeTagSupport: true };
  });

  // DEEP-09: Cross-tenant lock isolation (User A holds EX user_data lock; User B must NOT block!)
  await probe('DEEP-09', 'Cross-tenant lock isolation: User A exclusive delete_all lock does not block User B (lock_timeout 500ms)', async () => {
    const cA = await connect(DB16);
    const cB = await connect(DB16);
    try {
      const uidA = uuid(), uidB = uuid();
      await seedUserWithDevice(cA, uidA, { label: 'TenantA' });
      const devB = await seedUserWithDevice(cB, uidB, { label: 'TenantB' });

      await cA.query('BEGIN');
      await cA.query('SET LOCAL ROLE authenticated');
      await cA.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uidA]);
      await cA.query(`SELECT eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`);

      const t0 = performance.now();
      const resB = await asUser(cB, uidB, async (q) => {
        await q(`SET LOCAL lock_timeout = '500ms'`);
        const r = (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [devB, uuid(), JSON.stringify([{ record: mkKnowledge(uuid(), 'tenant-b-ok') }])])).rows[0].r;
        const cnt = (await q(`SELECT count(*)::int AS n FROM eos.knowledge_entries`)).rows[0].n;
        return { accepted: r.counts.accepted, visibleRows: cnt };
      });
      const elapsedB = Math.round(performance.now() - t0);
      await cA.query('COMMIT');
      assert.equal(resB.accepted, 1);
      assert.equal(resB.visibleRows, 1);
      assert.ok(elapsedB < 500, `User B was unexpectedly slowed (${elapsedB}ms)`);
      return { userBElapsedMs: elapsedB, userBAccepted: 1, tenantIsolated: true };
    } finally {
      await cA.end();
      await cB.end();
    }
  });

  // DEEP-10: Full 10→16 Upgrade, pg_dump/psql Backup & Restore, Atomic Fault Injection at 0015 & 0016 + Forward Resume
  await probe('DEEP-10', '10→16 upgrade rehearsal with synthetic data, pg_dump/restore parity, and mid-flight fault injection at 0015 & 0016', async () => {
    const srcDb = 'eos_g1_reh_src';
    const rstDb = 'eos_g1_reh_rst';
    const dumpPath = '/tmp/eos_g1_final_rehearsal.sql';
    await createDb(srcDb, 10);
    try {
      // Seed realistic 0.2.0 synthetic data at migration 10
      const cs = await connect(srcDb);
      const uid = uuid();
      const sid = uuid();
      const kid = uuid();
      try {
        await addAuthUser(cs, uid);
        await asUser(cs, uid, async (q) => {
          await q(`SELECT eos.upsert_my_profile('Rehearsal User', 'Asia/Ho_Chi_Minh', 'vi')`);
          const dev = (await q(`SELECT eos.register_device('Ext-031', '0.3.1', '1.2.0') AS id`)).rows[0].id;
          await q(`SELECT eos.record_consent('remote_sync_activity', true, '2026-12-17', '{}'::jsonb, $1)`, [dev]);
          await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '2026-12-17', '{}'::jsonb, $1)`, [dev]);
          await q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb)`, [dev, uuid(), JSON.stringify([mkEvent(sid, 1, uuid(), 1797400000000)])]);
          // 1.2 knowledge record
          const k12 = {
            knowledgeId: kid, type: 'vocabulary', title: 'ĐỊA CHỈ',
            fields: { term: 'ĐỊA CHỈ', meaning: 'address' }, note: 'v1.2 note', tags: ['v12'],
            errorCategory: null, source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
            origin: 'user', testData: false, createdAt: 1797400000000, updatedAt: 1797400000000, schemaVersion: '1.2.0',
          };
          await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [dev, uuid(), JSON.stringify([{ record: k12 }])]);
        });
      } finally {
        await cs.end();
      }

      const snapBefore = psqlExec(srcDb, SNAPSHOT_SQL).trim();
      execFileSync('docker', ['exec', 'eosdb', 'pg_dump', '-U', 'postgres', '-d', srcDb, '--data-only', '--schema=eos', '--no-owner', '-f', dumpPath]);

      // Restore into fresh DB at 10 migrations (matching g1-restore-rehearsal.mjs)
      await createDb(rstDb, 10);
      psqlExec(rstDb, `DO $$ DECLARE t text; BEGIN FOR t IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE schemaname = 'eos' LOOP EXECUTE 'TRUNCATE ' || t || ' CASCADE'; END LOOP; END $$;`);
      const cr = await connect(rstDb);
      try {
        await addAuthUser(cr, uid);
      } finally {
        await cr.end();
      }
      const dumpSql = execFileSync('docker', ['exec', 'eosdb', 'cat', dumpPath], { encoding: 'utf8', maxBuffer: 64 << 20 });
      psqlExec(rstDb, `SET session_replication_role = replica;\n${dumpSql}\nRESET session_replication_role;\n`);
      execFileSync('docker', ['exec', 'eosdb', 'rm', '-f', dumpPath]);
      const snapRestored = psqlExec(rstDb, SNAPSHOT_SQL).trim();
      assert.equal(snapRestored, snapBefore, 'Restored snapshot must match pre-G1 source snapshot');

      // Step-by-step upgrade 10 → 11 → 12 → 13 → 14 → [FAULT AT 15 -> rollback -> resume 15] → [FAULT AT 16 -> rollback -> resume 16]
      const expectedVers = { 11: '0.3.0', 12: '0.3.1', 13: '0.3.2', 14: '0.3.3', 15: '0.3.4', 16: '0.3.5' };
      const hops = [];
      for (let step = 11; step <= 16; step++) {
        const sql = fs.readFileSync(path.join(MIG_DIR, MIG_FILES[step - 1]), 'utf8');
        if (step === 15 || step === 16) {
          // Simulate atomic mid-migration failure & rollback
          let failed = false;
          try {
            psqlExec(rstDb, `BEGIN;\n${sql}\nDO $$ BEGIN RAISE EXCEPTION 'simulated_mid_flight_failure_step_${step}'; END $$;\nCOMMIT;`);
          } catch (_) {
            failed = true;
          }
          assert.equal(failed, true);
          const vRollback = psqlExec(rstDb, `SELECT value FROM eos.db_meta WHERE key = 'db_version';`).trim();
          assert.ok(vRollback.includes(expectedVers[step - 1]), `step ${step} fault must roll back cleanly to ${expectedVers[step - 1]}, got ${vRollback}`);
        }
        // Apply cleanly in single transaction
        psqlExec(rstDb, `BEGIN;\n${sql}\nCOMMIT;`);
        const vNow = psqlExec(rstDb, `SELECT value FROM eos.db_meta WHERE key = 'db_version';`).trim();
        assert.ok(vNow.includes(expectedVers[step]), `step ${step} expected ${expectedVers[step]}, got ${vNow}`);
        const snapStep = psqlExec(rstDb, SNAPSHOT_SQL).trim();
        assert.equal(snapStep, snapBefore, `data integrity snapshot changed at step ${step}!`);
        hops.push(`${step}:${expectedVers[step]}`);
      }
      const parity = psqlExec(rstDb, PARITY_SQL).trim();
      assert.match(parity, /0/, `parity check expected 0 mismatches: ${parity}`);
      return { backupRestoreExact: true, faultRollbackAt15And16: true, hops, snapshotPreservedThrough16: true };
    } finally {
      await dropDb(srcDb);
      await dropDb(rstDb);
    }
  });
} finally {
  await dropDb(DB16);
}

const summary = {
  checkpoint: 'ac005a5',
  ranAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  results,
};
fs.writeFileSync(path.join(REPO, 'docs', 'g1-final-requa', 'evidence', 'g1-final-deep-probes.json'), JSON.stringify(summary, null, 2));
console.log('\n=== G1 FINAL DEEP-AUDIT SUMMARY ===');
console.log(`PASS: ${summary.passed}/${summary.total}, FAIL: ${summary.failed}`);
process.exit(summary.failed > 0 ? 1 : 0);
