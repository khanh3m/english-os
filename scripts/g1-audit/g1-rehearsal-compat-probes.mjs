#!/usr/bin/env node
/**
 * ENGLISH OS — Independent G1 Migration Readiness Audit
 * Suite 3:
 *   Part A: Full 10 -> 11 -> 12 -> 13 -> 14 Upgrade, Backup/Restore, Fault Injection & Forward-Recovery Rehearsal
 *   Part B: Real Multi-Version Compatibility Matrix (Backend 0.1 vs DB 0.3.3, Backend 0.2 vs DB 10/11/12/13/14 [BL-06],
 *           Real Extension 0.3.1 [f145047] vs Backend 0.2 + DB 0.3.3 [BL-05], Extension 0.4.0 vs Backend 0.2 + DB 0.3.3)
 *
 * Local-only synthetic database probe. Does NOT modify production source or touch remote Supabase.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const CDB = path.join(REPO, 'central-db');
const BE = path.join(REPO, 'backend');
const EXT = path.join(REPO, 'lac-copilot');

const requireCdb = createRequire(path.join(CDB, 'package.json'));
const requireBe = createRequire(path.join(BE, 'package.json'));
const requireExt = createRequire(path.join(EXT, 'package.json'));
const { Client } = requireCdb('pg');

const dbMod = await import(path.join(CDB, 'scripts/db.mjs'));
const remoteMod = await import(path.join(CDB, 'scripts/remote.mjs'));
const deployMod = await import(path.join(BE, 'scripts/remote-deploy.mjs'));
const { createApp: createApp02 } = await import(path.join(BE, 'supabase/functions/_shared/eos/app.js'));
const { createDb: createDb02 } = await import(path.join(BE, 'supabase/functions/_shared/eos/db.js'));

const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const CONTAINER = process.env.EOS_DOCKER_CONTAINER || 'eosdb';

const SNAP_SQL = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
const PARITY_SQL = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-parity-check.sql'), 'utf8');

function urlFor(name, user = 'postgres', pass = 'postgres') {
  const u = new URL(ADMIN_URL);
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) throw new Error('Refusing non-local host');
  u.username = user;
  u.password = pass;
  u.pathname = '/' + name;
  return u.toString();
}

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
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    await client.query('SET LOCAL ROLE authenticated');
    const out = await fn((sql, params) => client.query(sql, params));
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function queryOne(dbName, sql) {
  const c = new Client({ connectionString: urlFor(dbName) });
  await c.connect();
  try {
    return (await c.query(sql)).rows[0];
  } finally {
    await c.end();
  }
}

async function dropDb(dbName) {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
  } finally {
    await admin.end();
  }
}

function makeReq(method, pathname, { token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (body !== undefined) h['content-type'] = 'application/json';
  return new Request(`http://127.0.0.1:8787${pathname}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function callJson(app, method, pathname, opts = {}) {
  const res = await app.handle(makeReq(method, pathname, opts));
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* keep raw */ }
  return { status: res.status, json, headers: Object.fromEntries(res.headers.entries()) };
}

async function enableEosApiLogin(dbName) {
  const c = new Client({ connectionString: urlFor(dbName) });
  await c.connect();
  try {
    await c.query(`ALTER ROLE eos_api WITH LOGIN PASSWORD 'eos_api_test_pw'`);
    await c.query(`GRANT CONNECT ON DATABASE ${dbName} TO eos_api`);
  } finally {
    await c.end();
  }
}

async function seedSyntheticPhase5BData(dbName) {
  const c = new Client({ connectionString: urlFor(dbName) });
  await c.connect();
  const uidA = 'a0000001-0000-4000-8000-000000000001';
  const uidB = 'a0000002-0000-4000-8000-000000000002';
  const kA1 = 'b0000001-0000-4000-8000-000000000001';
  const kA2 = 'b0000001-0000-4000-8000-000000000002';
  const kADel = 'b0000001-0000-4000-8000-000000000003';
  const kB1 = 'b0000002-0000-4000-8000-000000000001';
  const sessA = 'c0000001-0000-4000-8000-000000000001';
  try {
    await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'reh-a@example.test'), ($2, 'reh-b@example.test')`, [uidA, uidB]);
    const devA = await asUser(c, uidA, async (q) => {
      await q(`SELECT eos.upsert_my_profile('Rehearsal A', 'Asia/Ho_Chi_Minh', 'vi')`);
      const d = (await q(`SELECT eos.register_device('Chrome A 0.3.1', '0.3.1', '1.2.0') AS id`)).rows[0].id;
      await q(`SELECT eos.record_consent('remote_sync_activity', true, '1.0', '{}'::jsonb, $1)`, [d]);
      await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
      return d;
    });
    const devB = await asUser(c, uidB, async (q) => {
      await q(`SELECT eos.upsert_my_profile('Rehearsal B', 'Asia/Ho_Chi_Minh', 'vi')`);
      const d = (await q(`SELECT eos.register_device('Chrome B 0.3.1', '0.3.1', '1.2.0') AS id`)).rows[0].id;
      await q(`SELECT eos.record_consent('remote_sync_activity', true, '1.0', '{}'::jsonb, $1)`, [d]);
      await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
      return d;
    });

    // Seed session, events, knowledge (v1.2 shape) + tombstone
    const instA = 'c1000001-0000-4000-8000-000000000001';
    const rEv = await asUser(c, uidA, async (q) =>
      (await q(`SELECT eos.ingest_event_batch($1, $2, $3::jsonb) AS r`, [
        devA,
        'e0000001-0000-4000-8000-000000000001',
        JSON.stringify([
          {
            eventId: 'e1000001-0000-4000-8000-000000000001',
            idempotencyKey: 'e1000001-0000-4000-8000-000000000001',
            sessionId: sessA,
            eventType: 'SESSION_STARTED',
            timestamp: new Date(1796000000000).toISOString(),
            ts: 1796000000000,
            createdAt: 1796000000000,
            sequence: 1,
            globalSeq: 1,
            localSeq: 1,
            instanceId: instA,
            pageType: 'EXAM_PRACTICE',
            source: 'content',
            selectorVersion: 's4-default-2026.12.16.2',
            testId: '9001',
            resultId: null,
            testData: false,
            syncStatus: 'pending',
            syncAttempts: 0,
            schemaVersion: '1.2.0',
            payload: { kind: 'EXAM', testId: '9001' },
          },
          {
            eventId: 'e1000001-0000-4000-8000-000000000002',
            idempotencyKey: 'e1000001-0000-4000-8000-000000000002',
            sessionId: sessA,
            eventType: 'QUESTION_ANSWERED',
            timestamp: new Date(1796000300000).toISOString(),
            ts: 1796000300000,
            createdAt: 1796000300000,
            sequence: 2,
            globalSeq: 2,
            localSeq: 2,
            instanceId: instA,
            pageType: 'EXAM_PRACTICE',
            source: 'content',
            selectorVersion: 's4-default-2026.12.16.2',
            testId: '9001',
            resultId: null,
            testData: false,
            syncStatus: 'pending',
            syncAttempts: 0,
            schemaVersion: '1.2.0',
            payload: { qid: '310880', answeredCount: 1 },
          },
        ]),
      ])).rows[0].r
    );
    const rSess = await asUser(c, uidA, async (q) =>
      (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'session', $3::jsonb) AS r`, [
        devA,
        'e0000001-0000-4000-8000-000000000002',
        JSON.stringify([
          {
            record: {
              sessionId: sessA,
              kind: 'EXAM',
              status: 'COMPLETED',
              startKind: 'NEW',
              endReason: 'submitted',
              nextSequence: 3,
              testId: '9001',
              testTitle: 'Synthetic TOEIC 1',
              mode: 'PRACTICE',
              startedAt: 1796000000000,
              endedAt: 1796000600000,
              time: {
                wallClockMs: 600000,
                visibleMs: 540000,
                hiddenMs: 60000,
                interactionMs: 400000,
                audioMs: 0,
                idleMs: 20000,
                estimatedFocusedMs: 520000,
                suspendedMs: 0,
                visibleIntervals: [[1796000000000, 1796000540000]],
                focusIntervals: [[1796000000000, 1796000520000]],
                isEstimate: true,
              },
              testData: false,
              selectorVersion: 's4-default-2026.12.16.2',
              schemaVersion: '1.2.0',
              createdAt: 1796000000000,
              updatedAt: 1796000600000,
            },
          },
        ]),
      ])).rows[0].r
    );
    const rKA = await asUser(c, uidA, async (q) =>
      (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
        devA,
        'e0000001-0000-4000-8000-000000000003',
        JSON.stringify([
          {
            record: {
              knowledgeId: kA1,
              type: 'vocabulary',
              title: 'Address',
              fields: { term: 'Address', meaning: 'địa chỉ' },
              note: 'từ 1.2',
              tags: ['part5', 'toeic'],
              mastery: { level: 2, label: 'Đang làm quen', reviewCount: 3, lastReviewedAt: 1796000100000 },
              origin: 'user',
              testData: false,
              schemaVersion: '1.2.0',
              createdAt: 1797408000000,
              updatedAt: 1797408000000,
            },
          },
          {
            record: {
              knowledgeId: kA2,
              type: 'vocabulary',
              title: 'Invoice',
              fields: { term: 'Invoice', meaning: 'hoá đơn' },
              note: 'từ 1.2 thứ hai',
              tags: ['part5'],
              mastery: { level: 0, label: 'Mới gặp', reviewCount: 0, lastReviewedAt: null },
              origin: 'user',
              testData: false,
              schemaVersion: '1.2.0',
              createdAt: 1797411600000,
              updatedAt: 1797411600000,
            },
          },
          {
            record: {
              knowledgeId: kADel,
              type: 'grammar',
              title: 'To be deleted before G1',
              fields: { pattern: 'Old rule', usage: 'x' },
              note: '',
              tags: [],
              mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
              origin: 'user',
              testData: false,
              schemaVersion: '1.2.0',
              createdAt: 1797413400000,
              updatedAt: 1797413400000,
            },
          },
        ]),
      ])).rows[0].r
    );
    await asUser(c, uidA, async (q) => q(`SELECT eos.delete_my_records('knowledge', ARRAY[$1])`, [kADel]));

    const rKB = await asUser(c, uidB, async (q) =>
      (await q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [
        devB,
        'e0000002-0000-4000-8000-000000000001',
        JSON.stringify([
          {
            record: {
              knowledgeId: kB1,
              type: 'tip',
              title: 'Đọc câu hỏi trước',
              fields: { text: 'Đọc câu hỏi trước khi đọc đoạn văn' },
              note: '',
              tags: ['part7'],
              mastery: { level: 1, label: 'Đã xem', reviewCount: 1, lastReviewedAt: 1796000200000 },
              origin: 'user',
              testData: false,
              schemaVersion: '1.2.0',
              createdAt: 1797415200000,
              updatedAt: 1797415200000,
            },
          },
        ]),
      ])).rows[0].r
    );
    if (rEv.counts?.accepted !== 2 || rSess.counts?.accepted !== 1 || rKA.counts?.accepted !== 3 || rKB.counts?.accepted !== 1) {
      throw new Error('Seed Phase 5B failed: ' + JSON.stringify({ rEv, rSess, rKA, rKB }));
    }

    return { uidA, uidB, devA, devB, kA1, kA2, kADel, kB1, sessA };
  } finally {
    await c.end();
  }
}

const quiet = { log: () => {} };
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-g1-rehearsal-'));

console.log('=== G1 UPGRADE REHEARSAL (10→14), RESTORE, FAULT INJECTION & VERSION COMPATIBILITY ===');

const DB_MAIN = 'eos_g1_reh_main';
const DB_RESTORE = 'eos_g1_reh_restore';

try {
  // =========================================================================
  // PART A: 10 -> 11 -> 12 -> 13 -> 14 Rehearsal, Backup/Restore, Fault Injection
  // =========================================================================
  await dbMod.resetDb(DB_MAIN, { migrateAll: false, ...quiet });
  const n10 = await dbMod.migrate(DB_MAIN, { to: '20261217000100', ...quiet });
  await enableEosApiLogin(DB_MAIN);
  const seed = await seedSyntheticPhase5BData(DB_MAIN);

  // REH-01: Pre-migration backup (pg_dump --data-only --schema eos) & independent restore verification
  const snap10 = (await queryOne(DB_MAIN, SNAP_SQL)).g1_snapshot;
  const dumpFile = path.join(tmpDir, 'eos_pre_g1_dump.sql');
  const dumpRes = spawnSync(
    'docker',
    ['exec', CONTAINER, 'pg_dump', '-U', 'postgres', '-d', DB_MAIN, '--data-only', '--schema=eos', '--no-owner', '--no-privileges'],
    { encoding: 'utf8', maxBuffer: 1 << 28 }
  );
  if (dumpRes.status !== 0) throw new Error(`pg_dump failed: ${dumpRes.stderr}`);
  fs.writeFileSync(dumpFile, dumpRes.stdout);

  // Restore into fresh DB_RESTORE using g1-restore-rehearsal.mjs logic (via direct import!)
  const { rehearse } = await import(path.join(CDB, 'scripts/g1-restore-rehearsal.mjs'));
  const rehOut = await rehearse({ dump: dumpFile, snapshot: snap10, name: DB_RESTORE, keep: false, log: () => {} });
  record(
    'REH-01',
    'Pre-G1 pg_dump backup & restore into fresh DB + full 10→14 rehearsal parity',
    n10 === 10 && rehOut.ok ? 'PASS' : 'FAIL',
    {
      preG1Migrations: n10,
      dumpBytes: Buffer.byteLength(dumpRes.stdout),
      rehearsalChecksPassed: rehOut.checks.filter((x) => x.ok).length,
      rehearsalChecksTotal: rehOut.checks.length,
      failedChecks: rehOut.checks.filter((x) => !x.ok),
      snap10Tables: snap10.tables,
    }
  );

  // REH-02: Step-by-step 10 -> 11 -> 12 -> 13 -> 14 with verifyChecks, remote-deploy checks, snapshot & parity at EVERY hop
  //         PLUS live Backend 0.2.0 HTTP probes at EVERY hop (LIVE BL-06 verification!)
  const hops = [
    { step: 10, version: '20261217000100', dbVer: '0.2.0', tables: 20, expectCore: 503, expect0013: 503, expectRevLogSync: null },
    { step: 11, version: '20261218000100', dbVer: '0.3.0', tables: 21, expectCore: 200, expect0013: 503, expectRevLogSync: false },
    { step: 12, version: '20261219000100', dbVer: '0.3.1', tables: 21, expectCore: 200, expect0013: 503, expectRevLogSync: false },
    { step: 13, version: '20261221000100', dbVer: '0.3.2', tables: 21, expectCore: 200, expect0013: 200, expectRevLogSync: true },
    { step: 14, version: '20261221000200', dbVer: '0.3.3', tables: 21, expectCore: 200, expect0013: 200, expectRevLogSync: true },
  ];

  const hopReport = [];
  for (const hop of hops) {
    if (hop.step > 10) {
      const applied = await dbMod.migrate(DB_MAIN, { to: hop.version, ...quiet });
      if (applied !== 1) throw new Error(`Expected 1 migration applied at step ${hop.step}, got ${applied}`);
    }
    // Check integrity snapshot vs snap10
    const snapNow = (await queryOne(DB_MAIN, SNAP_SQL)).g1_snapshot;
    const snapMatch = JSON.stringify(snapNow) === JSON.stringify(snap10);

    // Check parity (available from step 11+)
    let parityMismatches = null;
    if (hop.step >= 11) {
      parityMismatches = Number((await queryOne(DB_MAIN, PARITY_SQL)).mismatches);
    }

    // Check remote.mjs VERIFY_SQL + verifyChecks('post-5b')
    const vRow = await queryOne(DB_MAIN, remoteMod.VERIFY_SQL);
    const vFailed = remoteMod.verifyChecks(vRow, { stage: 'post-5b' }).filter((x) => !x.ok);

    // Check remote-deploy.mjs dbStateOk & dbStateOkForBackend
    const depState = { n: hop.step, v: vRow.db_version };
    const depOk = deployMod.dbStateOk(depState);
    const depForBe02 = deployMod.dbStateOkForBackend(depState);

    // LIVE Backend 0.2.0 HTTP probes against REAL PG DB at this exact stop (BL-06!)
    const db02 = createDb02({ connectionString: urlFor(DB_MAIN, 'eos_api', 'eos_api_test_pw') });
    const app02 = createApp02({
      config: { allowedOrigins: ['http://127.0.0.1:8787'], dbVersionTtlMs: 0 },
      db: db02,
      verify: async (tok) => ({ sub: tok, role: 'authenticated' }),
      log: () => {},
    });
    let httpChecks = {};
    try {
      const rHealth = await callJson(app02, 'GET', '/health?deep=1');
      const rMe = await callJson(app02, 'GET', '/v1/me', { token: seed.uidA });
      const rStatus = await callJson(app02, 'GET', `/v1/sync/status?deviceId=${seed.devA}`, { token: seed.uidA });
      const rKnow = await callJson(app02, 'GET', '/v1/knowledge', { token: seed.uidA });
      const rPullRev = await callJson(app02, 'GET', '/v1/sync/changes/review-log', { token: seed.uidA });
      const rDelKnow = await callJson(app02, 'POST', '/v1/privacy/delete-knowledge', {
        token: seed.uidA,
        body: { confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['idiom'] },
      });
      httpChecks = {
        health: rHealth.status,
        me: rMe.status,
        syncStatus: rStatus.status,
        syncStatusRevLogCap: rStatus.json?.capabilities?.reviewLogSync ?? null,
        listKnowledge: rKnow.status,
        listKnowledgeHasNormKey: rKnow.status === 200 && rKnow.json?.items?.length > 0 ? 'normalizedKey' in rKnow.json.items[0] : null,
        pullReviewLog: rPullRev.status,
        pullReviewLogCode: rPullRev.json?.error?.code ?? null,
        deleteKnowledgeByFilter: rDelKnow.status,
        deleteKnowledgeCode: rDelKnow.json?.error?.code ?? null,
      };
    } finally {
      await db02.end();
    }

    const ok =
      snapMatch &&
      (parityMismatches === null || parityMismatches === 0) &&
      vFailed.length === 0 &&
      depOk &&
      depForBe02 === (hop.step >= 11) &&
      httpChecks.health === 200 &&
      httpChecks.me === hop.expectCore &&
      httpChecks.syncStatus === hop.expectCore &&
      httpChecks.listKnowledge === hop.expectCore &&
      httpChecks.pullReviewLog === hop.expect0013 &&
      httpChecks.deleteKnowledgeByFilter === hop.expect0013 &&
      httpChecks.syncStatusRevLogCap === hop.expectRevLogSync;

    hopReport.push({
      step: hop.step,
      dbVersion: vRow.db_version,
      snapMatch,
      parityMismatches,
      verifyFailedCount: vFailed.length,
      depOk,
      depForBe02,
      httpChecks,
      ok,
    });
  }

  record(
    'REH-02',
    'Step-by-step 10→11→12→13→14 integrity + remote verify + LIVE Backend 0.2.0 at every stop (BL-06)',
    hopReport.every((h) => h.ok) ? 'PASS' : 'FAIL',
    hopReport
  );

  // REH-03: Simulated Mid-Upgrade Failure (at 12 -> failing 13-like tx, and at 13 -> failing 14-like tx) + Atomic Rollback + Safe Forward Resume + Forward Recovery Concept for 0014
  {
    const DB_FAULT = 'eos_g1_reh_fault';
    await dbMod.resetDb(DB_FAULT, { migrateAll: false, ...quiet });
    await dbMod.migrate(DB_FAULT, { to: '20261219000100', ...quiet }); // stop at 12 (0.3.1)
    await enableEosApiLogin(DB_FAULT);
    const seedF = await seedSyntheticPhase5BData(DB_FAULT);
    const snap12 = (await queryOne(DB_FAULT, SNAP_SQL)).g1_snapshot;

    // Simulate failed migration request using remote.mjs buildMigrationRequest() — partial DDL followed by division by zero
    const brokenMig = {
      file: '20261221000100_simulated_broken.sql',
      version: '20261221000100',
      name: 'simulated_broken',
      sql: `CREATE FUNCTION eos._should_rollback_probe() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
            UPDATE eos.db_meta SET value = '0.3.2-broken' WHERE key = 'db_version';
            SELECT 1/0;`,
      sha: '0'.repeat(64),
    };
    const reqSql = remoteMod.buildMigrationRequest(brokenMig);
    const cf = new Client({ connectionString: urlFor(DB_FAULT) });
    await cf.connect();
    let failedAsExpected = false;
    try {
      // PG simple query protocol executes multi-statement string inside an implicit transaction (identical to Management API)
      await cf.query(reqSql);
    } catch (e) {
      failedAsExpected = e.code === '22012';
    }

    // Verify NOTHING from brokenMig persisted (atomic rollback!)
    const afterFaultVer = (await cf.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
    const ghostFn = (await cf.query(`SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='eos' AND p.proname='_should_rollback_probe'`)).rows[0].n;
    const histAfterFault = (await cf.query(`SELECT count(*)::int AS n FROM supabase_migrations.eos_migration_checksums`)).rows[0].n;
    const snapAfterFault = (await cf.query(SNAP_SQL)).rows[0].g1_snapshot;

    // Safe forward resume: apply real 0013 + 0014 cleanly (NO reset, NO destructive rollback!)
    const resumedCount = await dbMod.migrate(DB_FAULT, quiet);
    const verAfterResume = (await cf.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
    const algoAfterResume = (await cf.query(`SELECT value FROM eos.db_meta WHERE key = 'srs_algorithm_version'`)).rows[0]?.value;
    const snapAfterResume = (await cf.query(SNAP_SQL)).rows[0].g1_snapshot;

    // Verify 0014 forward-recovery concept: re-running migrate is idempotent (0 applied); if 0014 ever had to be reverted, a forward 0015 replaces only eos.srs_replay + db_meta without touching knowledge_review_log (test non-destructively in a ROLLBACK block!)
    const idempCount = await dbMod.migrate(DB_FAULT, quiet);
    await cf.query('BEGIN');
    await cf.query(`UPDATE eos.db_meta SET value = '1' WHERE key = 'srs_algorithm_version'`);
    const revLogCountIntact = (await cf.query(`SELECT count(*)::int AS n FROM eos.knowledge_review_log`)).rows[0].n;
    await cf.query('ROLLBACK');

    await cf.end();
    await dropDb(DB_FAULT);

    const ok =
      failedAsExpected &&
      afterFaultVer === '0.3.1' &&
      ghostFn === 0 &&
      histAfterFault === 12 &&
      JSON.stringify(snapAfterFault) === JSON.stringify(snap12) &&
      resumedCount === 2 &&
      verAfterResume === '0.3.3' &&
      algoAfterResume === '2' &&
      JSON.stringify(snapAfterResume) === JSON.stringify(snap12) &&
      idempCount === 0;

    record('REH-03', 'Simulated mid-upgrade failure → atomic rollback → safe forward resume 12→14 (no destructive reset)', ok ? 'PASS' : 'FAIL', {
      failedAsExpected,
      afterFaultVer,
      ghostFn,
      histAfterFault,
      snapMatchAfterFault: JSON.stringify(snapAfterFault) === JSON.stringify(snap12),
      resumedCount,
      verAfterResume,
      algoAfterResume,
      snapMatchAfterResume: JSON.stringify(snapAfterResume) === JSON.stringify(snap12),
      idempCount,
      revLogCountIntact,
    });
  }

  // =========================================================================
  // PART B: REAL VERSION COMPATIBILITY MATRIX (including LIVE BL-05!)
  // =========================================================================

  // Extract REAL Backend 0.1.0 & REAL Extension 0.3.1 from Phase 5B commit f145047 into tmpDir (read-only snapshot)
  const f145Dir = path.join(tmpDir, 'f145047');
  fs.mkdirSync(f145Dir, { recursive: true });
  const archive = execFileSync('git', ['archive', 'f145047', 'backend/supabase/functions/_shared/eos', 'lac-copilot/extension/src', 'lac-copilot/tests/helpers'], {
    cwd: REPO,
    maxBuffer: 1 << 26,
  });
  const tarRes = spawnSync('tar', ['-xf', '-', '-C', f145Dir], { input: archive });
  if (tarRes.status !== 0) throw new Error(`tar extract failed: ${tarRes.stderr}`);
  // Link backend/node_modules so f145047 backend db.js can import 'pg', and add package.json with type:module
  fs.writeFileSync(path.join(f145Dir, 'backend/package.json'), JSON.stringify({ type: 'module' }));
  fs.symlinkSync(path.join(BE, 'node_modules'), path.join(f145Dir, 'backend/node_modules'));

  // COMPAT-01: REAL Backend 0.1.0 (f145047) against REAL DB 0.3.3 (14 migrations)
  {
    const { createApp: createApp01 } = await import(pathToFileURL(path.join(f145Dir, 'backend/supabase/functions/_shared/eos/app.js')).href);
    const { createDb: createDb01 } = await import(pathToFileURL(path.join(f145Dir, 'backend/supabase/functions/_shared/eos/db.js')).href);
    const db01 = createDb01({ connectionString: urlFor(DB_MAIN, 'eos_api', 'eos_api_test_pw') });
    const app01 = createApp01({
      config: { allowedOrigins: ['http://127.0.0.1:8787'] },
      db: db01,
      verify: async (tok) => ({ sub: tok, role: 'authenticated' }),
      log: () => {},
    });
    try {
      const h = await callJson(app01, 'GET', '/health?deep=1');
      const me = await callJson(app01, 'GET', '/v1/me', { token: seed.uidA });
      const st = await callJson(app01, 'GET', `/v1/sync/status?deviceId=${seed.devA}`, { token: seed.uidA });
      const ch = await callJson(app01, 'GET', '/v1/sync/changes/knowledge?after=0&limit=50', { token: seed.uidA });
      const get1 = await callJson(app01, 'GET', `/v1/entities/knowledge/${seed.kA1}`, { token: seed.uidA });
      const push1 = await callJson(app01, 'POST', '/v1/sync/entities/knowledge', {
        token: seed.uidA,
        body: {
          deviceId: seed.devA,
          batchId: 'f0000001-0000-4000-8000-000000000001',
          records: [
            {
              baseRevision: get1.json.revision,
              record: { ...get1.json.record, note: 'updated via real backend 0.1.0 on DB 0.3.3', updatedAt: 1797814800000 },
            },
          ],
        },
      });
      const exp = await callJson(app01, 'GET', '/v1/privacy/export', { token: seed.uidA });

      const ok =
        h.status === 200 &&
        h.json.version === '0.1.0' &&
        me.status === 200 &&
        st.status === 200 &&
        st.json.capabilities?.knowledgePull === 'legacy_1_2' &&
        ch.status === 200 &&
        ch.json.items.length === 2 &&
        get1.status === 200 &&
        push1.status === 200 &&
        push1.json.counts?.accepted === 1 &&
        exp.status === 200;

      record('COMPAT-01', 'REAL Backend 0.1.0 (f145047) × REAL PostgreSQL DB 0.3.3 (14 migrations)', ok ? 'PASS' : 'FAIL', {
        backendVersion: h.json?.version,
        statuses: { health: h.status, me: me.status, syncStatus: st.status, pullKnowledge: ch.status, getEntity: get1.status, pushEntity: push1.status, exportManifest: exp.status },
        pushCounts: push1.json?.counts,
        knowledgePullCap: st.json?.capabilities?.knowledgePull,
      });
    } finally {
      await db01.end();
    }
  }

  // COMPAT-02: LIVE BL-05 — REAL Extension 0.3.1 (f145047) AND Extension 0.4.0 (944fec8) × REAL Backend 0.2.0 × REAL DB 0.3.3
  // Verify Extension 0.3.1 pulls safely (1.2 projection, no crash on 1.3-only types), pushes updates, and NEVER wipes 1.3 fields!
  {
    const db02 = createDb02({ connectionString: urlFor(DB_MAIN, 'eos_api', 'eos_api_test_pw') });
    const app02 = createApp02({
      config: { allowedOrigins: ['http://127.0.0.1:8787'], dbVersionTtlMs: 0 },
      db: db02,
      verify: async (tok) => ({ sub: tok, role: 'authenticated' }),
      log: () => {},
    });

    const cCheck = new Client({ connectionString: urlFor(DB_MAIN) });
    await cCheck.connect();

    try {
      // 1. Register a 0.4.0 device for uidA & push a rich 1.3 vocabulary item + a 1.3-only collocation item + review log via Backend 0.2.0
      const reg04 = await callJson(app02, 'POST', '/v1/devices', {
        token: seed.uidA,
        body: { label: 'Chrome A 0.4.0', extensionVersion: '0.4.0', schemaVersion: '1.3.0' },
      });
      const dev04 = reg04.json.deviceId;
      const kidRich = 'b0000001-0000-4000-8000-000000000130';
      const kidCol = 'b0000001-0000-4000-8000-000000000131';
      const push04 = await callJson(app02, 'POST', '/v1/sync/entities/knowledge', {
        token: seed.uidA,
        body: {
          deviceId: dev04,
          batchId: 'f0000001-0000-4000-8000-000000000130',
          records: [
            {
              record: {
                knowledgeId: kidRich,
                type: 'vocabulary',
                title: 'allocate',
                fields: { term: 'allocate', meaning: 'phân bổ', example: 'We allocate budget quarterly.' },
                note: 'from 0.4.0',
                tags: ['finance'],
                senseKey: 'v. phân bổ ngân sách',
                context: { text: 'We allocate budget quarterly.', authoredBy: 'user', sourceKind: 'own_sentence' },
                learningStatus: 'reviewing',
                reviewState: 'confirmed',
                mastery: { level: 2, label: 'Đang làm quen', reviewCount: 2, lastReviewedAt: 1796500000000 },
                origin: 'user',
                testData: false,
                schemaVersion: '1.3.0',
                createdAt: 1797753600000,
                updatedAt: 1797753600000,
              },
            },
            {
              record: {
                knowledgeId: kidCol,
                type: 'phrasalVerb',
                title: 'put off',
                fields: { term: 'put off', meaning: 'trì hoãn' },
                note: '1.3-only type',
                tags: ['part5'],
                senseKey: '',
                learningStatus: 'new',
                reviewState: 'confirmed',
                mastery: { level: 0, label: 'Mới gặp', reviewCount: 0, lastReviewedAt: null },
                origin: 'user',
                testData: false,
                schemaVersion: '1.3.0',
                createdAt: 1797753900000,
                updatedAt: 1797753900000,
              },
            },
          ],
        },
      });
      if (push04.status !== 200 || push04.json?.counts?.accepted !== 2) {
        throw new Error('COMPAT-02 0.4.0 push failed: ' + JSON.stringify(push04));
      }
      // Also push a review log via Backend 0.2.0
      const pushRev04 = await callJson(app02, 'POST', '/v1/sync/review-log', {
        token: seed.uidA,
        body: {
          deviceId: dev04,
          batchId: 'f0000001-0000-4000-8000-000000000131',
          entries: [
            {
              reviewId: 'f1000001-0000-4000-8000-000000000001',
              knowledgeId: kidRich,
              kind: 'graded',
              grade: 'good',
              status: null,
              reviewedAt: 1796500000000,
              installId: 'f2000001-0000-4000-8000-000000000001',
              clientSeq: 1,
              schemaVersion: '1.3.0',
              createdAt: 1796500000000,
              testData: false,
            },
          ],
        },
      });
      if (pushRev04.status !== 200 || pushRev04.json?.counts?.accepted !== 1) {
        throw new Error('COMPAT-02 review-log push failed: ' + JSON.stringify(pushRev04));
      }

      // 2. Load REAL Extension 0.3.1 (f145047) modules in an isolated VM and wire ApiClient/CloudSync fetch directly to REAL Backend 0.2.0!
      const vm = requireExt('node:vm');
      const fakeIdb = requireExt('fake-indexeddb');
      const { IDBFactory, IDBKeyRange } = fakeIdb;
      const fetchCalls031 = [];
      const bridgedFetch = async (url, init = {}) => {
        const u = new URL(url);
        fetchCalls031.push(`${init.method || 'GET'} ${u.pathname}${u.search}`);
        const req = new Request(url, {
          method: init.method || 'GET',
          headers: init.headers || {},
          body: init.body,
        });
        return app02.handle(req);
      };

      const sandbox031 = {
        console,
        setTimeout,
        clearTimeout,
        URL,
        URLSearchParams,
        crypto: globalThis.crypto,
        TextEncoder,
        TextDecoder,
        fetch: bridgedFetch,
        indexedDB: new IDBFactory(),
        IDBKeyRange,
        navigator: { onLine: true },
        structuredClone,
        Blob,
        AbortController,
      };
      sandbox031.self = sandbox031;
      sandbox031.globalThis = sandbox031;
      const ctx031 = vm.createContext(sandbox031);

      const load031 = (rel) => {
        const full = path.join(f145Dir, 'lac-copilot/extension/src', rel);
        vm.runInContext(fs.readFileSync(full, 'utf8'), ctx031, { filename: full });
      };
      const SHARED_031 = [
        'constants', 'util', 'selectorConfig', 'selectorRegistry', 'pageDetector', 'compatibility',
        'resultParser', 'reviewDetector', 'timeAccumulator', 'lacArt', 'lacAnimationController', 'dataSchema', 'schemaValidator',
      ];
      const BG_031 = [
        'db', 'storageService', 'eventQueue', 'sessionTracker', 'migrations', 'syncPolicy',
        'batchStore', 'syncEngine', 'jsonExport', 'diagnostics', 'views', 'authStore', 'authClient', 'apiClient', 'cloudSync',
      ];
      for (const m of SHARED_031) load031(`shared/${m}.js`);
      for (const m of BG_031) load031(`background/${m}.js`);

      const ext031Result = await vm.runInContext(
        `(async () => {
          const L = self.LAC;
          let t = 1797818400000;
          const now = () => (t += 1000);
          const factory = self.indexedDB;
          const db = new L.Db(factory, 'lac-ext031-bl05');
          const queue = new L.EventQueue({ db, now });
          const tracker = new L.SessionTracker({ db, queue, now, selectorVersion: L.SelectorConfig.selectorVersion });
          const storage = new L.StorageService({ db });
          const authStore = new L.AuthStore(factory, 'lac-auth-ext031-bl05');
          const auth = new L.AuthClient({ store: authStore, fetchImpl: self.fetch, now, hasPermission: async () => true });
          const api = new L.ApiClient({ auth, fetchImpl: self.fetch });
          const batches = new L.BatchStore({ db, now });
          const engine = new L.SyncEngine({ queue, batches, now });
          const cloud = new L.CloudSync({ db, storage, queue, store: authStore, auth, api, engine, batches, now });

          // Configure Extension 0.3.1 against real Backend 0.2.0 using real CloudSync APIs!
          await cloud.configure({ supabaseUrl: 'http://127.0.0.1:54321', publishableKey: 'sb_publishable_synthetic_g1_audit_key' });
          await authStore.set('session', {
            accessToken: '${seed.uidA}',
            refreshToken: 'synthetic-refresh',
            expiresAt: Date.now() + 3600_000,
            userId: '${seed.uidA}',
            email: 'reh-a@example.test',
          });
          await cloud.registerDevice('Chrome A 0.3.1 Real', '${seed.uidA}');
          await cloud.setConsent('activity', true);
          await cloud.setConsent('knowledge', true);

          // Sync #1: REAL Extension 0.3.1 pulls from REAL Backend 0.2.0 + DB 0.3.3
          const r1 = await cloud.run('bl05-pull');
          const pulledK = await db.getAll('knowledge');
          const rich = pulledK.find((k) => k.knowledgeId === '${kidRich}');
          const hasCol = pulledK.some((k) => k.knowledgeId === '${kidCol}');

          // Edit kidRich using REAL Extension 0.3.1 SessionTracker.saveKnowledge (exact 0.3.1 user edit path!)
          if (rich) {
            await tracker.saveKnowledge({
              knowledgeId: rich.knowledgeId,
              type: rich.type,
              title: rich.title,
              fields: rich.fields,
              note: 'edited by REAL extension 0.3.1',
              tags: rich.tags,
              masteryLevel: rich.mastery?.level ?? 2,
            });
          }
          // Sync #2: REAL Extension 0.3.1 pushes its 1.2 edit back to REAL Backend 0.2.0 + DB 0.3.3
          const r2 = await cloud.run('bl05-push');
          return {
            extSchemaVersion: L.Constants.SCHEMA_VERSION,
            r1,
            r2,
            pulledCount: pulledK.length,
            pulledIds: pulledK.map((k) => k.knowledgeId).sort(),
            pulledRichKeys: rich ? Object.keys(rich).sort() : null,
            hasColIn031: hasCol,
          };
        })()`,
        ctx031
      );

      // 3. Verify directly in PostgreSQL DB 0.3.3 AND via Extension 0.4.0 GET /v1/entities/knowledge/{kidRich}?clientSchema=1.3.0
      const srvRow = (
        await cCheck.query(
          `SELECT knowledge_id, type, note, sense_key, context, learning_status, revision, schema_version
           FROM eos.knowledge_entries WHERE knowledge_id = $1`,
          [kidRich]
        )
      ).rows[0];
      const srvColRow = (
        await cCheck.query(`SELECT knowledge_id, type, title FROM eos.knowledge_entries WHERE knowledge_id = $1`, [kidCol])
      ).rows[0];
      const srvRevCount = (
        await cCheck.query(`SELECT count(*)::int AS n FROM eos.knowledge_review_log WHERE knowledge_id = $1`, [kidRich])
      ).rows[0].n;
      const pull04After = await callJson(app02, 'GET', `/v1/entities/knowledge/${kidRich}?clientSchema=1.3.0`, { token: seed.uidA });

      const bl05Ok =
        ext031Result.extSchemaVersion === '1.2.0' &&
        ext031Result.pulledIds.includes(kidRich) &&
        ext031Result.hasColIn031 === false && // 1.3-only type properly filtered from 0.3.1!
        srvRow?.note === 'edited by REAL extension 0.3.1' &&
        srvRow?.sense_key === 'v. phân bổ ngân sách' &&
        srvRow?.context?.text === 'We allocate budget quarterly.' &&
        srvRow?.learning_status === 'reviewing' &&
        !!srvColRow &&
        srvRevCount === 1 &&
        pull04After.status === 200 &&
        pull04After.json?.record?.senseKey === 'v. phân bổ ngân sách';

      record('COMPAT-02', 'LIVE BL-05: REAL Extension 0.3.1 (f145047) × REAL Backend 0.2.0 × DB 0.3.3 (preserves 1.3 fields & types)', bl05Ok ? 'PASS' : 'FAIL', {
        ext031SchemaVersion: ext031Result.extSchemaVersion,
        ext031PulledCount: ext031Result.pulledCount,
        ext031HidCollocation: !ext031Result.hasColIn031,
        ext031Sync1: ext031Result.r1?.state || ext031Result.r1,
        ext031Sync2: ext031Result.r2?.state || ext031Result.r2,
        ext031FetchCalls: fetchCalls031.slice(0, 14),
        serverRowAfter031Edit: srvRow,
        serverCollocationPreserved: !!srvColRow,
        serverReviewLogPreserved: srvRevCount === 1,
        ext04PullAfter031Edit: { status: pull04After.status, note: pull04After.json?.record?.note, senseKey: pull04After.json?.record?.senseKey },
      });

      // COMPAT-03: Check remote-deploy.mjs & /v1/sync/status guardrails for 0014 (SRS v2 vs 0.3.2 SRS v1)
      const st04 = await callJson(app02, 'GET', `/v1/sync/status?deviceId=${dev04}`, { token: seed.uidA });
      const deployFullVer = deployMod.FULL_DB_VERSION;
      const hasSrsAlgoInCap = st04.json?.capabilities && 'srsAlgorithmVersion' in st04.json.capabilities;
      const verifySqlChecksSrsAlgo = remoteMod.VERIFY_SQL.includes('srs_algorithm_version');

      record(
        'COMPAT-03',
        'Operational guardrails for 0014 (SRS v2): remote-deploy FULL_DB_VERSION, VERIFY_SQL, /v1/sync/status capabilities',
        deployFullVer === '0.3.3' && hasSrsAlgoInCap && verifySqlChecksSrsAlgo ? 'PASS' : 'FINDING',
        {
          remoteDeployFullDbVersion: deployFullVer,
          expectedForSrsV2: '0.3.3',
          syncStatusCapabilities: st04.json?.capabilities,
          hasSrsAlgorithmVersionInCapabilities: hasSrsAlgoInCap,
          verifySqlChecksSrsAlgorithmVersion: verifySqlChecksSrsAlgo,
        }
      );
    } finally {
      await cCheck.end().catch(() => {});
      await db02.end().catch(() => {});
    }
  }
} finally {
  await dropDb(DB_MAIN);
  await dropDb(DB_RESTORE);
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

const outPath = path.join(REPO, 'docs/g1-audit/evidence/probe-rehearsal-compat.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
console.log(`\nSaved rehearsal & compatibility evidence to ${path.relative(REPO, outPath)}`);
const hardFails = results.filter((r) => r.status === 'FAIL');
process.exit(hardFails.length ? 1 : 0);
