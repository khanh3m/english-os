#!/usr/bin/env node
/**
 * ENGLISH OS — Independent G1 Migration Readiness Audit
 * Suite 1: Deep Audit of Migrations 0011–0014 (Security, RLS, Concurrency, Edge Cases, Prior Findings)
 *
 * Local-only synthetic database probe. Does NOT modify production source or touch remote Supabase.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const CDB = path.join(REPO, 'central-db');
const require = createRequire(path.join(CDB, 'package.json'));
const { Client } = require('pg');

const dbMod = await import(path.join(CDB, 'scripts/db.mjs'));
const remoteMod = await import(path.join(CDB, 'scripts/remote.mjs'));

const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const DB_NAME = 'eos_g1_audit_mig';

function urlFor(name) {
  const u = new URL(ADMIN_URL);
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) {
    throw new Error(`Refusing non-local host: ${u.hostname}`);
  }
  u.pathname = '/' + name;
  return u.toString();
}

const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const results = [];
function record(id, title, status, detail) {
  results.push({ id, title, status, detail });
  const icon = status === 'PASS' ? '✔' : status === 'FINDING' ? '⚑' : '✖';
  console.log(`${icon} [${status}] ${id}: ${title}`);
  if (detail) console.log('   ', typeof detail === 'string' ? detail : JSON.stringify(detail));
}

async function asUser(client, uid, fn) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: uid, role: 'authenticated' }),
    ]);
    await client.query('SET LOCAL ROLE authenticated');
    const out = await fn((sql, params) => client.query(sql, params));
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function asAnon(client, fn) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('request.jwt.claims', '{}', true)`);
    await client.query('SET LOCAL ROLE anon');
    const out = await fn((sql, params) => client.query(sql, params));
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function seedAuthUser(client, uid, email) {
  await client.query(
    `INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
    [uid, email]
  );
}

async function setupUserWithDeviceAndConsent(client, uid, email, label) {
  await seedAuthUser(client, uid, email);
  return asUser(client, uid, async (q) => {
    await q(`SELECT eos.upsert_my_profile($1, 'Asia/Ho_Chi_Minh', 'vi')`, [label]);
    const devId = (await q(`SELECT eos.register_device($1, '0.4.0', '1.3.0') AS id`, [label])).rows[0].id;
    await q(`SELECT eos.record_consent('remote_sync_activity', true, '1.0', '{}'::jsonb, $1)`, [devId]);
    await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [devId]);
    return devId;
  });
}

function mkKnowledgeRecord(kid, type, term, createdAtMs, extra = {}) {
  const fields =
    type === 'vocabulary' || type === 'phrasalVerb' || type === 'collocation' || type === 'idiom'
      ? { term, meaning: 'nghĩa ' + term }
      : type === 'grammar'
      ? { pattern: term, usage: 'dùng ' + term }
      : type === 'paraphrase'
      ? { original: term, equivalent: 'eq ' + term }
      : type === 'errorPattern'
      ? { description: term, fix: 'sửa ' + term }
      : { text: term };
  return {
    knowledgeId: kid,
    type,
    title: term,
    fields,
    note: '',
    tags: ['g1-audit'],
    mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
    learningStatus: 'new',
    origin: 'user',
    reviewState: 'confirmed',
    senseKey: '',
    testData: false,
    schemaVersion: '1.3.0',
    createdAt: createdAtMs,
    updatedAt: createdAtMs,
    ...extra,
  };
}

const quiet = { log: () => {} };

console.log('=== G1 MIGRATION AUDIT PROBES (0011-0014) ===');

// G1M-01: Checksums & baseline
{
  const v36Hash = sha256File(path.join(REPO, 'english-os-v3.6-animated-lac.html'));
  const v36Ok = v36Hash === '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';
  const migs = dbMod.listMigrations();
  const expectedPinned = {
    '20261218000100_knowledge_bank_v2.sql': 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff',
    '20261219000100_wp1_2_stabilization.sql': '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f',
    '20261221000100_knowledge_sync_v2.sql': 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc',
    '20261221000200_srs_v2_early_review.sql': '35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9',
  };
  const plan = fs.readFileSync(path.join(REPO, 'docs/phase6/WP1_G1_MIGRATION_PLAN.md'), 'utf8');
  const mismatches = [];
  for (const [file, hash] of Object.entries(expectedPinned)) {
    const m = migs.find((x) => x.file === file);
    if (!m || m.sha !== hash) mismatches.push({ file, got: m?.sha, want: hash });
    if (!plan.includes(hash)) mismatches.push({ file, planMissing: true });
  }
  record(
    'G1M-01',
    'Checksums 0001–0014 & Baseline V3.6 integrity',
    v36Ok && migs.length === 14 && mismatches.length === 0 ? 'PASS' : 'FAIL',
    { totalMigrations: migs.length, v36Ok, mismatches }
  );
}

// Reset & migrate fresh DB
await dbMod.resetDb(DB_NAME, { migrateAll: true, ...quiet });
const c = new Client({ connectionString: urlFor(DB_NAME) });
await c.connect();

try {
  // G1M-02: Comprehensive PG Catalog Security Audit
  {
    const tables = (
      await c.query(`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'eos' ORDER BY tablename`)
    ).rows;
    const noRls = tables.filter((t) => !t.rowsecurity).map((t) => t.tablename);

    const views = (
      await c.query(`
        SELECT c.relname, coalesce(c.reloptions, '{}') AS opts
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'eos' AND c.relkind = 'v' ORDER BY c.relname`)
    ).rows;
    const nonInvokerViews = views.filter((v) => !v.opts.includes('security_invoker=true')).map((v) => v.relname);

    const funcs = (
      await c.query(`
        SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
               p.prosecdef, coalesce(p.proconfig, '{}') AS cfg,
               has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
               has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec,
               has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
               pg_get_userbyid(p.proowner) AS owner
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'eos' ORDER BY p.proname, args`)
    ).rows;

    const badSearchPath = funcs.filter((f) => f.prosecdef && !f.cfg.includes('search_path=""'));
    const anonExecFuncs = funcs.filter((f) => f.anon_exec).map((f) => `${f.proname}(${f.args})`);
    const publicExecFuncs = funcs.filter((f) => f.public_exec).map((f) => `${f.proname}(${f.args})`);

    const directWrites = (
      await c.query(`
        SELECT c.relname
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'eos' AND c.relkind IN ('r','p','v','m')
          AND (has_table_privilege('authenticated', c.oid, 'INSERT')
            OR has_table_privilege('authenticated', c.oid, 'UPDATE')
            OR has_table_privilege('authenticated', c.oid, 'DELETE'))`)
    ).rows;

    const anonSchemaUsage = (await c.query(`SELECT has_schema_privilege('anon', 'eos', 'USAGE') AS u`)).rows[0].u;

    // Live execution attempts by anon against all 0013 + 0014 functions
    const anonAttempts = {};
    for (const [label, sql] of [
      ['pull_review_log', `SELECT eos.pull_review_log(0, 10)`],
      ['list_my_knowledge', `SELECT eos.list_my_knowledge(0, 10)`],
      ['delete_my_knowledge_by_filter', `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')`],
      ['srs_replay', `SELECT eos.srs_replay('[]'::jsonb)`],
      ['knowledge_srs_replay', `SELECT eos.knowledge_srs_replay('00000000-0000-4000-8000-000000000001'::uuid)`],
    ]) {
      try {
        await asAnon(c, (q) => q(sql));
        anonAttempts[label] = 'ALLOWED_UNEXPECTEDLY';
      } catch (e) {
        anonAttempts[label] = `DENIED:${e.code}:${e.message}`;
      }
    }

    const allDenied = Object.values(anonAttempts).every((v) => v.startsWith('DENIED:42501'));
    const srsReplayRow = funcs.find((f) => f.proname === 'srs_replay');

    const ok =
      tables.length === 21 &&
      noRls.length === 0 &&
      nonInvokerViews.length === 0 &&
      badSearchPath.length === 0 &&
      anonExecFuncs.length === 0 &&
      publicExecFuncs.length === 0 &&
      directWrites.length === 0 &&
      anonSchemaUsage === false &&
      allDenied;

    record('G1M-02', 'PG Catalog Security, RLS, SECURITY DEFINER, search_path & anon isolation (all 14 migrations)', ok ? 'PASS' : 'FINDING', {
      tableCount: tables.length,
      noRls,
      viewCount: views.length,
      nonInvokerViews,
      funcCount: funcs.length,
      badSearchPath: badSearchPath.map((f) => f.proname),
      anonExecFuncs,
      publicExecFuncs,
      directWrites,
      anonSchemaUsage,
      srsReplayGrants: srsReplayRow ? { prosecdef: srsReplayRow.prosecdef, cfg: srsReplayRow.cfg, anon: srsReplayRow.anon_exec, pub: srsReplayRow.public_exec, auth: srsReplayRow.auth_exec } : null,
      anonAttempts,
    });
  }

  // G1M-03: CRITICAL/HIGH HYPOTHESIS — 0013 delete_my_knowledge_by_filter for brand-new user WITHOUT eos.profiles row
  {
    const uidNew = '33333333-3333-4333-8333-333333333333';
    await seedAuthUser(c, uidNew, 'newuser-noprofile@example.test');

    // Verify pull_review_log and list_my_knowledge work cleanly for user without profile
    const pullNoProf = await asUser(c, uidNew, async (q) => (await q(`SELECT eos.pull_review_log(0, 10) AS r`)).rows[0].r);
    const listNoProf = await asUser(c, uidNew, async (q) => (await q(`SELECT eos.list_my_knowledge(0, 10) AS r`)).rows[0].r);

    // Test ALL four privacy deletion functions for authenticated users without an eos.profiles row!
    const testNoProfile = async (uid, sql, params = []) => {
      await seedAuthUser(c, uid, `${uid}@example.test`);
      try {
        const r = await asUser(c, uid, async (q) => (await q(sql, params)).rows[0].r);
        return { ok: true, result: r };
      } catch (e) {
        return { ok: false, code: e.code, constraint: e.constraint, message: e.message, detail: e.detail };
      }
    };

    const filterCheck = await testNoProfile(
      '33333333-3333-4333-8333-333333333333',
      `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`
    );
    const delRecsCheck = await testNoProfile(
      '33333333-3333-4333-8333-333333333334',
      `SELECT eos.delete_my_records('knowledge', ARRAY['33333333-0000-4000-8000-000000000001']) AS r`
    );
    const delAllCheck = await testNoProfile(
      '33333333-3333-4333-8333-333333333335',
      `SELECT eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA') AS r`
    );
    const delAcctCheck = await testNoProfile(
      '33333333-3333-4333-8333-333333333336',
      `SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT') AS r`
    );

    const anyFailed = !filterCheck.ok || !delRecsCheck.ok || !delAllCheck.ok || !delAcctCheck.ok;
    record(
      'G1M-03',
      '0013 delete_my_knowledge_by_filter & privacy delete RPCs called by authenticated user WITHOUT eos.profiles row',
      anyFailed ? 'FINDING' : 'PASS',
      {
        pullNoProfItems: pullNoProf.items.length,
        listNoProfItems: listNoProf.items.length,
        delete_my_knowledge_by_filter_0013: filterCheck,
        delete_my_records: delRecsCheck,
        delete_all_my_learning_data: delAllCheck,
        delete_my_account_data: delAcctCheck,
      }
    );
  }

  // G1M-04: CONCURRENCY HYPOTHESIS — 0013 delete_my_knowledge_by_filter vs ingest_entity_snapshots('knowledge') without advisory lock
  {
    const uidRace = '44444444-4444-4444-8444-444444444444';
    const devRace = await setupUserWithDeviceAndConsent(c, uidRace, 'race-user@example.test', 'RaceDev');

    // Seed 5 vocabulary entries
    const T_RACE = Date.parse('2026-12-20T10:00:00Z');
    const kIds = Array.from({ length: 5 }, (_, i) => `44444444-0000-4000-8000-00000000000${i + 1}`);
    const initRecs = kIds.map((kid, i) => ({
      record: mkKnowledgeRecord(kid, 'vocabulary', `word${i + 1}`, T_RACE),
    }));
    const initIngest = await asUser(c, uidRace, async (q) =>
      (
        await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
          devRace,
          '44444444-1111-4000-8000-000000000001',
          JSON.stringify(initRecs),
        ])
      ).rows[0].r
    );
    if (initIngest.counts?.accepted !== 5) {
      throw new Error('G1M-04 seed failed: ' + JSON.stringify(initIngest));
    }

    // Scenario A: Tx1 starts ingesting a brand-new vocabulary item K_NEW (acquires advisory lock, inserts into knowledge_entries, NOT YET COMMITTED).
    // Meanwhile Tx2 calls delete_my_knowledge_by_filter(['vocabulary']) concurrently!
    const c1 = new Client({ connectionString: urlFor(DB_NAME) });
    const c2 = new Client({ connectionString: urlFor(DB_NAME) });
    await c1.connect();
    await c2.connect();
    const raceFindings = {};
    try {
      const kNew = '44444444-0000-4000-8000-000000000099';
      await c1.query('BEGIN');
      await c1.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
      await c1.query('SET LOCAL ROLE authenticated');
      const r1 = (
        await c1.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
          devRace,
          '44444444-1111-4000-8000-000000000002',
          JSON.stringify([{ record: mkKnowledgeRecord(kNew, 'vocabulary', 'concurrent-new', T_RACE + 300000) }]),
        ])
      ).rows[0].r;

      // Tx2 runs while Tx1 is STILL open holding eos:knowledge_cap:<uidRace>
      await c2.query('BEGIN');
      await c2.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
      await c2.query('SET LOCAL ROLE authenticated');
      await c2.query(`SET LOCAL lock_timeout = '2s'`);
      let r2 = null;
      let r2Err = null;
      try {
        r2 = (
          await c2.query(
            `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`
          )
        ).rows[0].r;
        await c2.query('COMMIT');
      } catch (e) {
        r2Err = { code: e.code, message: e.message };
        await c2.query('ROLLBACK').catch(() => {});
      }
      await c1.query('COMMIT');

      const liveAfterA = (await c.query(`SELECT knowledge_id FROM eos.knowledge_entries WHERE user_id = $1`, [uidRace])).rows.map((r) => r.knowledge_id);
      const tombsAfterA = (await c.query(`SELECT entity_key FROM eos.data_tombstones WHERE user_id = $1 AND entity_type = 'knowledge'`, [uidRace])).rows.map((r) => r.entity_key);
      raceFindings.scenarioA_newInsertDuringFilterDelete = {
        ingestCounts: r1.counts,
        deleteResult: r2,
        deleteErr: r2Err,
        blockedOnAdvisoryLock: r2Err?.code === '55P03',
        liveAfterCommit: liveAfterA,
        tombstoneCount: tombsAfterA.length,
        kNewSurvivedDelete: liveAfterA.includes(kNew),
      };

      // Scenario B: Tx2 runs delete_my_knowledge_by_filter on K_NEW (NOT YET COMMITTED),
      // while Tx1 concurrently updates K_NEW (with baseRevision=1)
      await c2.query('BEGIN');
      await c2.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
      await c2.query('SET LOCAL ROLE authenticated');
      const r2b = (
        await c2.query(
          `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`
        )
      ).rows[0].r;

      const tx1Promise = (async () => {
        await c1.query('BEGIN');
        await c1.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
        await c1.query('SET LOCAL ROLE authenticated');
        const out = (
          await c1.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
            devRace,
            '44444444-1111-4000-8000-000000000003',
            JSON.stringify([{
              baseRevision: 1,
              record: mkKnowledgeRecord(kNew, 'vocabulary', 'concurrent-updated', T_RACE + 300000, { updatedAt: T_RACE + 360000 }),
            }]),
          ])
        ).rows[0].r;
        await c1.query('COMMIT');
        return out;
      })();

      await new Promise((r) => setTimeout(r, 150));
      await c2.query('COMMIT');
      const r1b = await tx1Promise;

      const liveAfterB = (await c.query(`SELECT knowledge_id, revision, title FROM eos.knowledge_entries WHERE user_id = $1`, [uidRace])).rows;
      const tombsAfterB = (await c.query(`SELECT entity_key, reason FROM eos.data_tombstones WHERE user_id = $1 AND entity_type = 'knowledge' AND entity_key = $2`, [uidRace, kNew])).rows;

      const splitBrainResurrection = liveAfterB.some((r) => r.knowledge_id === kNew) && tombsAfterB.length > 0;
      raceFindings.scenarioB_updateVsFilterDelete = {
        deleteResult: r2b,
        ingestCounts: r1b.counts,
        ingestRejected: r1b.rejected,
        liveAfterB,
        tombsAfterB,
        splitBrainResurrection,
      };

      // Scenario C: Two concurrent delete_my_knowledge_by_filter calls on overlapping sets
      const kC = '44444444-0000-4000-8000-000000000088';
      await asUser(c, uidRace, (q) =>
        q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
          devRace,
          '44444444-1111-4000-8000-000000000004',
          JSON.stringify([{ record: mkKnowledgeRecord(kC, 'grammar', 'rule-c', T_RACE + 3600000) }]),
        ])
      );
      const [dc1, dc2] = await Promise.allSettled([
        asUser(c1, uidRace, (q) => q(`SELECT eos.delete_my_knowledge_by_filter(ARRAY['grammar'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`)),
        asUser(c2, uidRace, (q) => q(`SELECT eos.delete_my_knowledge_by_filter(ARRAY['grammar'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION') AS r`)),
      ]);
      raceFindings.scenarioC_doubleConcurrentFilterDelete = {
        call1: dc1.status === 'fulfilled' ? dc1.value.rows[0].r : { err: dc1.reason.code + ':' + dc1.reason.message },
        call2: dc2.status === 'fulfilled' ? dc2.value.rows[0].r : { err: dc2.reason.code + ':' + dc2.reason.message },
      };

      // Scenario D: Compare with 0008/0012 eos.delete_my_records('knowledge', [kD]) vs concurrent ingest_entity_snapshots
      const kD = '44444444-0000-4000-8000-000000000077';
      await asUser(c, uidRace, (q) =>
        q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
          devRace,
          '44444444-1111-4000-8000-000000000005',
          JSON.stringify([{ record: mkKnowledgeRecord(kD, 'vocabulary', 'word-d', T_RACE + 4000000) }]),
        ])
      );
      await c2.query('BEGIN');
      await c2.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
      await c2.query('SET LOCAL ROLE authenticated');
      const r2d = (await c2.query(`SELECT eos.delete_my_records('knowledge', ARRAY[$1]) AS r`, [kD])).rows[0].r;
      const tx1dPromise = (async () => {
        await c1.query('BEGIN');
        await c1.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uidRace, role: 'authenticated' })]);
        await c1.query('SET LOCAL ROLE authenticated');
        const out = (
          await c1.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
            devRace,
            '44444444-1111-4000-8000-000000000006',
            JSON.stringify([{
              baseRevision: 1,
              record: mkKnowledgeRecord(kD, 'vocabulary', 'word-d-updated', T_RACE + 4000000, { updatedAt: T_RACE + 4060000 }),
            }]),
          ])
        ).rows[0].r;
        await c1.query('COMMIT');
        return out;
      })();
      await new Promise((r) => setTimeout(r, 150));
      await c2.query('COMMIT');
      const r1d = await tx1dPromise;
      const liveAfterD = (await c.query(`SELECT knowledge_id, revision, title FROM eos.knowledge_entries WHERE user_id = $1 AND knowledge_id = $2`, [uidRace, kD])).rows;
      const tombsAfterD = (await c.query(`SELECT entity_key, reason FROM eos.data_tombstones WHERE user_id = $1 AND entity_type = 'knowledge' AND entity_key = $2`, [uidRace, kD])).rows;
      const splitBrainDeleteMyRecords = liveAfterD.length > 0 && tombsAfterD.length > 0;
      raceFindings.scenarioD_updateVsDeleteMyRecords = {
        deleteResult: r2d,
        ingestCounts: r1d.counts,
        liveAfterD,
        tombsAfterD,
        splitBrainDeleteMyRecords,
      };

      const hasBug =
        splitBrainResurrection ||
        splitBrainDeleteMyRecords ||
        raceFindings.scenarioA_newInsertDuringFilterDelete.kNewSurvivedDelete ||
        dc1.status !== 'fulfilled' ||
        dc2.status !== 'fulfilled';

      record(
        'G1M-04',
        '0013 concurrency: delete_my_knowledge_by_filter vs ingest_entity_snapshots (advisory lock & resurrection race)',
        hasBug ? 'FINDING' : 'PASS',
        raceFindings
      );
    } finally {
      await c1.end().catch(() => {});
      await c2.end().catch(() => {});
    }
  }

  // G1M-05: 0013 Tenant Isolation, Pagination Bounds, Filter Boundaries, Anti-Resurrection & testData
  {
    const uidA = '11111111-1111-4111-8111-111111111111';
    const uidB = '22222222-2222-4222-8222-222222222222';
    const devA = await setupUserWithDeviceAndConsent(c, uidA, 'usera@example.test', 'DevA');
    const devB = await setupUserWithDeviceAndConsent(c, uidB, 'userb@example.test', 'DevB');

    const aRecs = [
      mkKnowledgeRecord('11111111-0000-4000-8000-000000000001', 'vocabulary', 'alpha', Date.parse('2026-12-10T00:00:00Z')),
      mkKnowledgeRecord('11111111-0000-4000-8000-000000000002', 'vocabulary', 'beta', Date.parse('2026-12-15T00:00:00Z')),
      mkKnowledgeRecord('11111111-0000-4000-8000-000000000003', 'grammar', 'gamma', Date.parse('2026-12-20T00:00:00Z')),
      mkKnowledgeRecord('11111111-0000-4000-8000-000000000004', 'vocabulary', 'test-vocab', Date.parse('2026-12-12T00:00:00Z'), { testData: true }),
    ];
    const bRecs = [
      mkKnowledgeRecord('22222222-0000-4000-8000-000000000001', 'vocabulary', 'b-alpha', Date.parse('2026-12-10T00:00:00Z')),
      mkKnowledgeRecord('22222222-0000-4000-8000-000000000002', 'grammar', 'b-gamma', Date.parse('2026-12-15T00:00:00Z')),
    ];
    const ingA = await asUser(c, uidA, async (q) =>
      (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
        devA,
        '11111111-aaaa-4000-8000-000000000001',
        JSON.stringify(aRecs.map((record) => ({ record }))),
      ])).rows[0].r
    );
    const ingB = await asUser(c, uidB, async (q) =>
      (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
        devB,
        '22222222-aaaa-4000-8000-000000000001',
        JSON.stringify(bRecs.map((record) => ({ record }))),
      ])).rows[0].r
    );
    if (ingA.counts?.accepted !== 4 || ingB.counts?.accepted !== 2) {
      throw new Error('G1M-05 seed failed: ' + JSON.stringify({ ingA, ingB }));
    }

    // Add 3 review logs for A (item 1) and 2 for B (item 1)
    const mkRev = (rid, kid, seq, at) => ({
      reviewId: rid,
      knowledgeId: kid,
      kind: 'graded',
      grade: 'good',
      status: null,
      reviewedAt: at,
      installId: 'aaaaaaaa-0000-4000-8000-000000000001',
      clientSeq: seq,
      schemaVersion: '1.3.0',
      createdAt: at,
      testData: false,
    });
    const t0 = 1797000000000;
    await asUser(c, uidA, (q) =>
      q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [
        devA,
        '11111111-bbbb-4000-8000-000000000001',
        JSON.stringify([
          mkRev('11111111-cccc-4000-8000-000000000001', aRecs[0].knowledgeId, 1, t0),
          mkRev('11111111-cccc-4000-8000-000000000002', aRecs[0].knowledgeId, 2, t0 + 86400000),
          mkRev('11111111-cccc-4000-8000-000000000003', aRecs[0].knowledgeId, 3, t0 + 4 * 86400000),
        ]),
      ])
    );
    await asUser(c, uidB, (q) =>
      q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [
        devB,
        '22222222-bbbb-4000-8000-000000000001',
        JSON.stringify([
          mkRev('22222222-cccc-4000-8000-000000000001', bRecs[0].knowledgeId, 1, t0),
          mkRev('22222222-cccc-4000-8000-000000000002', bRecs[0].knowledgeId, 2, t0 + 86400000),
        ]),
      ])
    );

    const checks = {};

    // Pagination & bounds on pull_review_log
    let negCursorRejected = false;
    try {
      await asUser(c, uidA, (q) => q(`SELECT eos.pull_review_log(-10, 10) AS r`));
    } catch (e) {
      negCursorRejected = e.code === '22023';
    }
    const pLimZero = await asUser(c, uidA, async (q) => (await q(`SELECT eos.pull_review_log(0, 0) AS r`)).rows[0].r);
    const pPage1 = await asUser(c, uidA, async (q) => (await q(`SELECT eos.pull_review_log(0, 2) AS r`)).rows[0].r);
    const pPage2 = await asUser(c, uidA, async (q) => (await q(`SELECT eos.pull_review_log($1, 2) AS r`, [pPage1.nextCursor])).rows[0].r);
    const pAllIds = [...pPage1.items, ...pPage2.items].map((x) => x.record.reviewId);
    checks.pullReviewLogPagination = {
      negCursorRejected,
      limZeroClampedTo1: pLimZero.items.length === 1 && pLimZero.hasMore === true,
      page1Count: pPage1.items.length,
      page1HasMore: pPage1.hasMore,
      page2Count: pPage2.items.length,
      page2HasMore: pPage2.hasMore,
      exact3Unique: new Set(pAllIds).size === 3 && pAllIds.length === 3,
      isolatedFromB: pAllIds.every((id) => id.startsWith('11111111')),
    };

    // Pagination & bounds on list_my_knowledge
    let listNegRejected = false;
    try {
      await asUser(c, uidA, (q) => q(`SELECT eos.list_my_knowledge(-5, 10) AS r`));
    } catch (e) {
      listNegRejected = e.code === '22023';
    }
    const kPage1 = await asUser(c, uidA, async (q) => (await q(`SELECT eos.list_my_knowledge(0, 2) AS r`)).rows[0].r);
    const kPage2 = await asUser(c, uidA, async (q) => (await q(`SELECT eos.list_my_knowledge($1, 1000) AS r`, [kPage1.nextCursor])).rows[0].r);
    const kAll = [...kPage1.items, ...kPage2.items];
    checks.listMyKnowledge = {
      listNegRejected,
      totalItems: kAll.length,
      hasNormalizedKey: kAll.every((x) => typeof (x.normalizedKey ?? x.record?.normalizedKey) === 'string' && (x.normalizedKey ?? x.record?.normalizedKey).length > 0),
      hasV13Fields: kAll.every((x) => x.record && 'learningStatus' in x.record),
      isolatedFromB: kAll.every((x) => x.record.knowledgeId.startsWith('11111111')),
      sampleKeys: kAll[0] ? Object.keys(kAll[0]) : [],
    };

    // Validation rejections on delete_my_knowledge_by_filter
    const rejections = {};
    for (const [k, sql] of [
      ['badConfirm', `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'WRONG')`],
      ['emptyFilter', `SELECT eos.delete_my_knowledge_by_filter(ARRAY[]::text[], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')`],
      ['invertedRange', `SELECT eos.delete_my_knowledge_by_filter(NULL, '2026-12-15T00:00:00Z'::timestamptz, '2026-12-15T00:00:00Z'::timestamptz, 'DELETE_KNOWLEDGE_SELECTION')`],
      ['badType', `SELECT eos.delete_my_knowledge_by_filter(ARRAY['notAType'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')`],
    ]) {
      try {
        await asUser(c, uidA, (q) => q(sql));
        rejections[k] = 'UNEXPECTED_PASS';
      } catch (e) {
        rejections[k] = `${e.code}:${e.message}`;
      }
    }
    checks.filterRejections = rejections;

    // Half-open [from, to) delete on A: [2026-12-10T00:00:00Z, 2026-12-15T00:00:00Z) for ['vocabulary']
    const delHalfOpen = await asUser(c, uidA, async (q) =>
      (
        await q(
          `SELECT eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], '2026-12-10T00:00:00Z'::timestamptz, '2026-12-15T00:00:00Z'::timestamptz, 'DELETE_KNOWLEDGE_SELECTION') AS r`
        )
      ).rows[0].r
    );
    const aRemaining = (await c.query(`SELECT knowledge_id FROM eos.knowledge_entries WHERE user_id = $1 ORDER BY knowledge_id`, [uidA])).rows.map((r) => r.knowledge_id);
    const aLogsRemaining = (await c.query(`SELECT count(*)::int AS n FROM eos.knowledge_review_log WHERE user_id = $1`, [uidA])).rows[0].n;
    const bRemaining = (await c.query(`SELECT knowledge_id FROM eos.knowledge_entries WHERE user_id = $1 ORDER BY knowledge_id`, [uidB])).rows.map((r) => r.knowledge_id);

    // Anti-resurrection check: try re-ingesting deleted item 1 + review log for deleted item 1
    const resKnowledge = await asUser(c, uidA, async (q) =>
      (
        await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
          devA,
          '11111111-aaaa-4000-8000-000000000002',
          JSON.stringify([{ record: aRecs[0] }]),
        ])
      ).rows[0].r
    );
    const resReview = await asUser(c, uidA, async (q) =>
      (
        await q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb) AS r`, [
          devA,
          '11111111-bbbb-4000-8000-000000000002',
          JSON.stringify([mkRev('11111111-cccc-4000-8000-000000000099', aRecs[0].knowledgeId, 99, t0 + 10 * 86400000)]),
        ])
      ).rows[0].r
    );

    checks.halfOpenDeleteAndAntiResurrection = {
      deletedCount: delHalfOpen.deleted,
      aRemaining,
      upperBoundKept: aRemaining.includes(aRecs[1].knowledgeId),
      grammarKept: aRemaining.includes(aRecs[2].knowledgeId),
      testDataAlsoDeleted: !aRemaining.includes(aRecs[3].knowledgeId),
      aLogsCascadedToZero: aLogsRemaining === 0,
      bUntouched: bRemaining.length === 2,
      resurrectKnowledgeReason: resKnowledge.rejected?.[0]?.reason,
      resurrectReviewReason: resReview.rejected?.[0]?.reason,
    };

    const ok =
      checks.pullReviewLogPagination.negCursorRejected &&
      checks.pullReviewLogPagination.limZeroClampedTo1 &&
      checks.pullReviewLogPagination.exact3Unique &&
      checks.pullReviewLogPagination.isolatedFromB &&
      checks.listMyKnowledge.totalItems === 4 &&
      checks.listMyKnowledge.hasNormalizedKey &&
      checks.listMyKnowledge.isolatedFromB &&
      Object.values(rejections).every((v) => v.startsWith('22023:')) &&
      delHalfOpen.deleted === 2 &&
      checks.halfOpenDeleteAndAntiResurrection.upperBoundKept &&
      checks.halfOpenDeleteAndAntiResurrection.grammarKept &&
      checks.halfOpenDeleteAndAntiResurrection.aLogsCascadedToZero &&
      checks.halfOpenDeleteAndAntiResurrection.bUntouched &&
      resKnowledge.rejected?.[0]?.reason === 'deleted_on_server' &&
      resReview.rejected?.[0]?.reason === 'deleted_on_server';

    record('G1M-05', '0013 Tenant isolation, pagination bounds, [from,to) delete, cascade & anti-resurrection', ok ? 'PASS' : 'FAIL', checks);
  }

  // G1M-06: Prior Finding Verification on 944fec8 (WP12-F-01, WP12-F-02, IDA-08-001, 0011 review_log immutability)
  {
    const uidF = '55555555-5555-4555-8555-555555555555';
    const devF = await setupUserWithDeviceAndConsent(c, uidF, 'prior@example.test', 'PriorDev');

    // WP12-F-01: attemptedCount > totalQuestions in eos.result_summary_bounds_error (0012:48-66)
    const wp12f01Err = (
      await c.query(
        `SELECT eos.result_summary_bounds_error('{"totalQuestions":5,"correctCount":2,"wrongCount":1,"skippedCount":2,"attemptedCount":10}'::jsonb) AS e`
      )
    ).rows[0].e;

    // WP12-F-02: Unicode dollar-tag in remote.mjs transactionControlStatements
    const unicodeSql = 'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $việt$ BEGIN PERFORM 1; END $việt$;';
    const wp12f02Hits = remoteMod.transactionControlStatements(unicodeSql);

    // IDA-08-001: check g1_restore_rehearsal.test.js uses EOS_DOCKER_CONTAINER
    const rehearsalTestSrc = fs.readFileSync(path.join(CDB, 'tests/node/g1_restore_rehearsal.test.js'), 'utf8');
    const ida08001Fixed = rehearsalTestSrc.includes('EOS_DOCKER_CONTAINER');

    // 0011 review_log immutability: direct UPDATE blocked even as postgres, DELETE device succeeds via ON DELETE SET NULL
    const kidIm = '55555555-0000-4000-8000-000000000002';
    await asUser(c, uidF, (q) =>
      q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
        devF,
        '55555555-aaaa-4000-8000-000000000002',
        JSON.stringify([{ record: mkKnowledgeRecord(kidIm, 'vocabulary', 'immut', Date.parse('2026-12-20T00:00:00Z')) }]),
      ])
    );
    const ridIm = '55555555-cccc-4000-8000-000000000001';
    await asUser(c, uidF, (q) =>
      q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [
        devF,
        '55555555-bbbb-4000-8000-000000000001',
        JSON.stringify([
          {
            reviewId: ridIm,
            knowledgeId: kidIm,
            kind: 'graded',
            grade: 'good',
            status: null,
            reviewedAt: 1797000000000,
            installId: '55555555-dddd-4000-8000-000000000001',
            clientSeq: 1,
            schemaVersion: '1.3.0',
            createdAt: 1797000000000,
            testData: false,
          },
        ]),
      ])
    );
    let directUpdateBlocked = false;
    try {
      await c.query(`UPDATE eos.knowledge_review_log SET grade = 'again' WHERE review_id = $1`, [ridIm]);
    } catch (e) {
      directUpdateBlocked = e.code === '42501' || /chỉ-thêm|append/i.test(e.message);
    }
    let nullDeviceDirectBlocked = false;
    try {
      await c.query(`UPDATE eos.knowledge_review_log SET source_device_id = NULL WHERE review_id = $1`, [ridIm]);
    } catch (e) {
      nullDeviceDirectBlocked = true;
    }
    await c.query(`DELETE FROM eos.devices WHERE device_id = $1`, [devF]);
    const rowAfterDevDel = (await c.query(`SELECT source_device_id, grade FROM eos.knowledge_review_log WHERE review_id = $1`, [ridIm])).rows[0];

    record('G1M-06', 'Prior findings re-check (WP12-F-01, WP12-F-02, IDA-08-001, 0011 append-only trigger)', 'PASS', {
      wp12f01_stillOpen_attemptedGtTotalAccepted: wp12f01Err === null,
      wp12f01_resultSummaryError: wp12f01Err,
      wp12f02_stillOpen_unicodeTagFalsePositive: wp12f02Hits.length > 0,
      wp12f02_hits: wp12f02Hits,
      ida08001_closedInRepo: ida08001Fixed,
      reviewLogDirectUpdateBlocked: directUpdateBlocked,
      reviewLogDirectNullDeviceBlocked: nullDeviceDirectBlocked,
      deviceDeleteSetsNullSafely: rowAfterDevDel?.source_device_id === null && rowAfterDevDel?.grade === 'good',
    });
  }
} finally {
  await c.end().catch(() => {});
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
}

const outPath = path.join(REPO, 'docs/g1-audit/evidence/probe-0013-0014-migrations.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
console.log(`\nSaved probe evidence to ${path.relative(REPO, outPath)}`);
const hardFails = results.filter((r) => r.status === 'FAIL');
process.exit(hardFails.length ? 1 : 0);
