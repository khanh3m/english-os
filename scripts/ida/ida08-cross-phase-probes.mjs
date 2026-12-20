// IDA-08 Cross-Phase Integration, Multi-Hop Upgrade, Coexistence & WP1.1 (f64d572) Verification Probes
// 100% synthetic data, isolated local PG17 (127.0.0.1:55432) and isolated detached worktree wt-wp11 (f64d572).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SCRATCH = path.resolve(ROOT, '..');
const WP11 = path.join(SCRATCH, 'wt-wp11');
const QA_DB_NM = path.join(SCRATCH, 'qa-wp1/central-db/node_modules');
const QA_EXT_NM = path.join(SCRATCH, 'qa-wp1/lac-copilot/node_modules');

const pgReq = createRequire(path.join(QA_DB_NM, 'pg/package.json'));
const { Client } = pgReq('pg');
const extNmReq = createRequire(path.join(QA_EXT_NM, 'fake-indexeddb/package.json'));
const fakeIdb = extNmReq('fake-indexeddb');
const { IDBKeyRange } = fakeIdb;

const wp11Req = createRequire(path.join(WP11, 'lac-copilot/package.json'));
const KM = wp11Req('./extension/src/shared/knowledgeModel.js');
const RL = wp11Req('./extension/src/shared/reviewLog.js');
const Db = wp11Req('./extension/src/background/db.js');
const JsonExport = wp11Req('./extension/src/background/jsonExport.js');
const TimeAcc = wp11Req('./extension/src/shared/timeAccumulator.js');

const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida08-matrix-data.json'), 'utf8'));
const PG_CONTAINER = process.env.EOS_PG_CONTAINER || 'ida-pg-wave3';
const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:55432/postgres';
const dbUrl = (name) => ADMIN_URL.replace(/\/[^/?]+(\?.*)?$/, `/${name}$1`);

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

function gitShow(sha, relPath) {
  return execFileSync('git', ['show', `${sha}:${relPath}`], { cwd: ROOT, encoding: 'utf8' });
}

function gitListDir(sha, relDir) {
  return execFileSync('git', ['ls-tree', '--name-only', `${sha}:${relDir}`], { cwd: ROOT, encoding: 'utf8' })
    .trim().split('\n').filter(Boolean).sort();
}

const SHIM_SQL = fs.readFileSync(path.join(WP11, 'central-db/scripts/supabase-compat-shim.sql'), 'utf8');

async function createFreshDb(dbName) {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName]);
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const c = new Client({ connectionString: dbUrl(dbName) });
  await c.connect();
  await c.query(SHIM_SQL);
  await c.end();
}

async function applyMigrationsFromSha(dbName, sha, filterFn = () => true) {
  const files = gitListDir(sha, 'central-db/supabase/migrations').filter((f) => f.endsWith('.sql') && filterFn(f));
  const c = new Client({ connectionString: dbUrl(dbName) });
  await c.connect();
  const applied = [];
  for (const f of files) {
    const sql = gitShow(sha, `central-db/supabase/migrations/${f}`);
    await c.query(sql);
    applied.push({ file: f, sha256: crypto.createHash('sha256').update(sql).digest('hex') });
  }
  await c.end();
  return applied;
}

async function tableFingerprints(dbName) {
  const c = new Client({ connectionString: dbUrl(dbName) });
  await c.connect();
  const { rows } = await c.query(`
    SELECT tablename FROM pg_tables WHERE schemaname = 'eos' ORDER BY tablename
  `);
  const out = {};
  for (const { tablename } of rows) {
    const r = await c.query(`SELECT count(*)::int AS cnt FROM eos.${tablename}`);
    out[tablename] = r.rows[0].cnt;
  }
  await c.end();
  return out;
}

async function run() {
  // =========================================================================
  // P08-01: Multi-Hop Extension Upgrade Chain (b14868e v0.1.0 -> f64d572 WP1.1)
  // =========================================================================
  {
    const chain = [];
    for (const snap of fixtures.historicalSnapshots) {
      const m = JSON.parse(gitShow(snap.sha, 'lac-copilot/extension/manifest.json'));
      chain.push(`${snap.sha}:${m.version}`);
    }
    // Live fake-indexeddb upgrade from legacy v1 DB -> WP1.1 Db.open()
    const idbFactory = new fakeIdb.IDBFactory();
    const dbName = 'ida08_upgrade_chain_db';
    // Step 1: Create v1 database with legacy v0.2.0 (schema 1.1.0) seed data
    await new Promise((resolve, reject) => {
      const req = idbFactory.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'sessionId' });
        if (!db.objectStoreNames.contains('knowledge')) db.createObjectStore('knowledge', { keyPath: 'knowledgeId' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['sessions', 'knowledge', 'meta'], 'readwrite');
        tx.objectStore('sessions').put(fixtures.legacySeedV10.session);
        const legK = {
          knowledgeId: fixtures.legacySeedV10.knowledgeLegacy.id,
          type: 'vocabulary',
          title: fixtures.legacySeedV10.knowledgeLegacy.term,
          fields: { meaning: fixtures.legacySeedV10.knowledgeLegacy.meaning, example: fixtures.legacySeedV10.knowledgeLegacy.example },
          tags: fixtures.legacySeedV10.knowledgeLegacy.tags,
          mastery: { level: 1, reviewCount: 0, lastReviewedAt: null },
          createdAt: fixtures.legacySeedV10.knowledgeLegacy.createdAt,
          updatedAt: fixtures.legacySeedV10.knowledgeLegacy.updatedAt,
          schemaVersion: '1.1.0',
        };
        tx.objectStore('knowledge').put(legK);
        tx.objectStore('meta').put({ key: 'schemaVersion', value: '1.1.0' });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    // Step 2: Open with WP1.1 Db (v3 schema) and verify legacy records preserved + upgradeable to 1.3.0
    const wp11Db = new Db(idbFactory, dbName);
    const sessions = await wp11Db.getAll('sessions');
    const knowledge = await wp11Db.getAll('knowledge');
    const stores = [...(await wp11Db.open()).objectStoreNames].sort();
    const upgraded = KM.upgrade(knowledge[0]);
    const hasReviewLogStore = stores.includes('reviewLog');
    const hasDraftsStore = stores.includes('knowledgeDrafts');
    const preserved = sessions.length === 1 && knowledge.length === 1 && upgraded.title === 'reimburse' && upgraded.schemaVersion === '1.3.0';
    rec(
      'P08-01-MULTI-HOP-EXT-UPGRADE-CHAIN',
      preserved && hasReviewLogStore && hasDraftsStore ? 'PASS' : 'FAIL',
      `chain=[${chain.join(' -> ')}] | preserved=${preserved} (sessions=${sessions.length}, kTitle=${upgraded.title}, kVer=${upgraded.schemaVersion}) | v3Stores=[${stores.join(',')}]`
    );
  }

  // =========================================================================
  // P08-02: Multi-Hop DB Upgrade Chain (c6914fa -> 4a4cade -> f64d572) + pg_dump/pg_restore
  // =========================================================================
  const UPGRADE_DB = 'ida08_upgrade';
  const RESTORE_DB = 'ida08_restored';
  const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let DEV_031 = null;
  let DEV_040 = null;
  const KNOW_LEGACY = '11111111-1200-4111-8111-111111111111';
  const KNOW_V13 = '11111111-1300-4111-8111-111111111111';
  {
    await createFreshDb(UPGRADE_DB);
    // Hop 1: Phase 4 (c6914fa — 9 migrations)
    const migP4 = await applyMigrationsFromSha(UPGRADE_DB, 'c6914fa');
    const c = new Client({ connectionString: dbUrl(UPGRADE_DB) });
    await c.connect();
    await c.query(`INSERT INTO auth.users (id, aud, role) VALUES ($1, 'authenticated', 'authenticated')`, [USER_A]);
    await c.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [USER_A, JSON.stringify({ sub: USER_A, role: 'authenticated' })]);
    await c.query(`SET ROLE authenticated`);
    DEV_031 = (await c.query(`SELECT eos.register_device('Win-031', '0.3.1', '1.2.0') AS id`)).rows[0].id;
    await c.query(`SELECT eos.record_consent('remote_sync_activity', true, 'draft-0.1')`);
    await c.query(`SELECT eos.record_consent('remote_sync_knowledge', true, 'draft-0.1')`);
    const legIng = (await c.query(`
      SELECT eos.ingest_entity_snapshots(
        $1::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 'knowledge',
        $2::jsonb
      ) AS r
    `, [DEV_031, JSON.stringify([{
      record: {
        knowledgeId: KNOW_LEGACY, type: 'vocabulary', title: 'allocate',
        fields: { meaning: 'phân bổ', example: 'allocate resources' },
        note: '', tags: ['finance'], errorCategory: null,
        mastery: { level: 2, label: null, reviewCount: 0, lastReviewedAt: null },
        origin: 'user', testData: false,
        createdAt: 1765000000000, updatedAt: 1765000000000, schemaVersion: '1.2.0',
      },
    }])])).rows[0].r;
    await c.query(`RESET ROLE`);
    const preRows = (await c.query(`SELECT knowledge_id, title, fields->>'meaning' AS meaning FROM eos.knowledge_entries WHERE knowledge_id = $1`, [KNOW_LEGACY])).rows[0];
    await c.end();

    // Hop 2: Phase 5A (4a4cade — migration 0010)
    const migP5A = await applyMigrationsFromSha(UPGRADE_DB, '4a4cade', (f) => f.includes('20261217000100'));
    // Hop 3: WP1.1 (f64d572 — migration 0011)
    const migWP11 = await applyMigrationsFromSha(UPGRADE_DB, 'f64d572', (f) => f.includes('20261218000100'));

    const c2 = new Client({ connectionString: dbUrl(UPGRADE_DB) });
    await c2.connect();
    const postRows = (await c2.query(`SELECT knowledge_id, title, fields->>'meaning' AS meaning, normalized_key, sense_key, schema_version FROM eos.knowledge_entries WHERE knowledge_id = $1`, [KNOW_LEGACY])).rows[0];
    await c2.end();

    // pg_dump + pg_restore roundtrip into RESTORE_DB (data-only eos dump restored onto 11-migration schema, mirroring G1 procedure)
    await createFreshDb(RESTORE_DB);
    await applyMigrationsFromSha(RESTORE_DB, 'f64d572');
    const dumpSql = execFileSync('docker', ['exec', PG_CONTAINER, 'pg_dump', '-U', 'postgres', '-d', UPGRADE_DB, '--schema=eos', '--data-only'], { encoding: 'utf8' });
    const cr = new Client({ connectionString: dbUrl(RESTORE_DB) });
    await cr.connect();
    await cr.query(`INSERT INTO auth.users (id, aud, role) VALUES ($1, 'authenticated', 'authenticated')`, [USER_A]);
    await cr.query(`TRUNCATE eos.db_meta CASCADE`);
    await cr.end();
    execFileSync('docker', ['exec', '-i', PG_CONTAINER, 'psql', '-U', 'postgres', '-d', RESTORE_DB, '-v', 'ON_ERROR_STOP=1'], { input: dumpSql, stdio: ['pipe', 'pipe', 'pipe'] });

    const fpSrc = await tableFingerprints(UPGRADE_DB);
    const fpDst = await tableFingerprints(RESTORE_DB);
    const fpMatch = JSON.stringify(fpSrc) === JSON.stringify(fpDst);
    const mig0011ShaOk = migWP11[0]?.sha256 === 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff';
    const dataPreserved = legIng.counts.rejected === 0 && preRows && postRows && preRows.title === postRows.title && preRows.meaning === postRows.meaning && postRows.normalized_key === 'allocate';

    rec(
      'P08-02-MULTI-HOP-DB-UPGRADE-AND-DUMP-RESTORE',
      dataPreserved && mig0011ShaOk && fpMatch ? 'PASS' : 'FAIL',
      `hops=[P4:${migP4.length}mig -> P5A:+${migP5A.length} -> WP1.1:+${migWP11.length}] | sha0011Match=${mig0011ShaOk} | dataPreserved=${dataPreserved} (normKey=${postRows?.normalized_key}) | pgDumpRestoreParity=${fpMatch} (tables=${Object.keys(fpSrc).length}, dataDumpBytes=${dumpSql.length})`
    );
  }

  // =========================================================================
  // P08-03: Multi-Device Coexistence (0.3.1 + 0.4.0 on WP1.1 f64d572 DB)
  // =========================================================================
  {
    const c = new Client({ connectionString: dbUrl(UPGRADE_DB) });
    await c.connect();
    await c.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [USER_A, JSON.stringify({ sub: USER_A, role: 'authenticated' })]);
    await c.query(`SET ROLE authenticated`);
    DEV_040 = (await c.query(`SELECT eos.register_device('Win-040', '0.4.0', '1.3.0') AS id`)).rows[0].id;
    const sync031 = (await c.query(`SELECT eos.sync_status($1::uuid) AS s`, [DEV_031])).rows[0].s;

    // 0.4.0 creates v1.3 item with senseKey, provenance (origin='import'), context
    const r040 = (await c.query(`
      SELECT eos.ingest_entity_snapshots($1::uuid, '10000000-0000-4000-8000-000000000002'::uuid, 'knowledge', $2::jsonb) AS r
    `, [DEV_040, JSON.stringify([{
      record: {
        knowledgeId: KNOW_V13, schemaVersion: '1.3.0', type: 'vocabulary', title: 'address',
        senseKey: 'v. giải quyết',
        fields: { meaning: 'giải quyết vấn đề', example: 'We need to address this issue.' },
        note: '', tags: ['business'], errorCategory: null,
        mastery: { level: 1, label: null, reviewCount: 0, lastReviewedAt: null },
        origin: 'import', testData: false,
        provenance: { generator: 'import', generatorVersion: '1.0', createdAt: 1765100000000, editedByUser: false },
        context: { text: 'We need to address this issue.', authoredBy: 'user', sourceKind: 'own_sentence' },
        createdAt: 1765100000000, updatedAt: 1765100000000,
      },
    }])])).rows[0].r;

    // 0.3.1 updates the same item (legacy 1.2 fields only) with higher updatedAt -> must NOT wipe 0.4.0's 1.3 columns!
    const r031 = (await c.query(`
      SELECT eos.ingest_entity_snapshots($1::uuid, '10000000-0000-4000-8000-000000000003'::uuid, 'knowledge', $2::jsonb) AS r
    `, [DEV_031, JSON.stringify([{
      baseRevision: 1,
      record: {
        knowledgeId: KNOW_V13, schemaVersion: '1.2.0', type: 'vocabulary', title: 'address',
        fields: { meaning: 'giải quyết vấn đề (0.3.1 edit)', example: 'We need to address this issue.' },
        note: '', tags: ['business', 'reviewed'], errorCategory: null,
        mastery: { level: 2, label: null, reviewCount: 0, lastReviewedAt: null },
        origin: 'user', testData: false,
        createdAt: 1765100000000, updatedAt: 1765200000000,
      },
    }])])).rows[0].r;

    // Pull 1.2 projection for 0.3.1 device
    const pull12 = (await c.query(`SELECT eos.pull_entities('knowledge', 0, 50, '1.2.0') AS r`)).rows[0].r;
    await c.query(`RESET ROLE`);
    const row13 = (await c.query(`SELECT sense_key, fields->>'meaning' AS meaning, provenance->>'generator' AS prov, context->>'sourceKind' AS ctx FROM eos.knowledge_entries WHERE knowledge_id = $1`, [KNOW_V13])).rows[0];
    await c.end();

    const item12 = (pull12.items || []).find((x) => x.record?.knowledgeId === KNOW_V13)?.record;
    const f09Fixed = sync031.upgradeRecommended === false && sync031.recommendedExtensionVersion === null;
    const colOwned = r040.counts.rejected === 0 && r031.counts.rejected === 0 && row13.sense_key === 'v. giải quyết' && row13.prov === 'import' && row13.ctx === 'own_sentence' && row13.meaning.includes('0.3.1 edit');
    const proj12Clean = Boolean(item12) && item12.senseKey === undefined && item12.provenance === undefined && item12.context === undefined;

    rec(
      'P08-03-COEXISTENCE-031-040-WP11',
      f09Fixed && colOwned && proj12Clean ? 'PASS' : 'FAIL',
      `WP1-F-09(upgradeRec=${sync031.upgradeRecommended}, recVer=${sync031.recommendedExtensionVersion}) | 031EditPreserves13Cols=${colOwned} (senseKey="${row13?.sense_key}", r040Rej=${r040.counts.rejected}, r031Rej=${r031.counts.rejected}) | pull12Hides13Fields=${proj12Clean}`
    );
  }

  // =========================================================================
  // P08-04: Cross-Layer Parity on WP1.1 f64d572 (SRS 25x Good, Unicode, DST Time)
  // =========================================================================
  const INSTALL_A = 'eeeeeeee-0000-4000-8000-000000000001';
  {
    const c = new Client({ connectionString: dbUrl(UPGRADE_DB) });
    await c.connect();
    // (a) 25 consecutive 'good' reviews -> WP1-F-02 overflow & JS==SQL parity check
    const baseMs = 1767225600000; // 2026-01-01T00:00:00Z
    const revEvents = [];
    for (let i = 0; i < fixtures.srsOverflowCount; i++) {
      revEvents.push({
        reviewId: `33333333-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
        knowledgeId: KNOW_V13,
        kind: 'graded',
        grade: 'good',
        status: null,
        reviewedAt: baseMs + i * 86400000,
        installId: INSTALL_A,
        clientSeq: i + 1,
        schemaVersion: '1.3.0',
        createdAt: baseMs + i * 86400000,
        testData: false,
      });
    }
    const jsRes = RL.replay(revEvents);
    const sqlRes = (await c.query(`SELECT eos.srs_replay($1::jsonb) AS s`, [JSON.stringify(revEvents)])).rows[0].s;
    const jsSrs = jsRes.srs;
    const sqlSrs = sqlRes.srs || sqlRes;
    const srsParity = jsSrs?.intervalDays === 3650 && Number(sqlSrs?.intervalDays) === 3650
      && jsSrs?.ease === Number(sqlSrs?.ease) && jsSrs?.streak === Number(sqlSrs?.streak)
      && jsSrs?.dueAt === Number(sqlSrs?.dueAt);

    // (b) Unicode normalization JS vs SQL parity
    let uniMismatches = 0;
    for (const u of fixtures.unicodeParityCases) {
      const jsK = KM.normalizeKey('vocabulary', u.title);
      const jsS = KM.normalizeSenseKey(u.senseKey);
      const sqlRow = (await c.query(`SELECT eos.knowledge_normalized_key('vocabulary', $1) AS k, eos.knowledge_sense_key($2) AS s`, [u.title, u.senseKey])).rows[0];
      if (jsK !== sqlRow.k || jsS !== sqlRow.s) uniMismatches++;
    }

    // (c) DST 23h day boundary check (IDA-03-004) in util.js/timeAccumulator.js
    const utilSrc = fs.readFileSync(path.join(WP11, 'lac-copilot/extension/src/shared/util.js'), 'utf8');
    const taSrc = fs.readFileSync(path.join(WP11, 'lac-copilot/extension/src/shared/timeAccumulator.js'), 'utf8');
    const dstStillUses24h = (utilSrc + taSrc).includes('86400000') && !(utilSrc + taSrc).includes('Intl.DateTimeFormat');
    await c.end();

    rec(
      'P08-04-CROSS-LAYER-PARITY-WP11',
      srsParity && uniMismatches === 0 ? 'PASS' : 'FAIL',
      `WP1-F-02_SRS25Good(JS=${jsSrs?.intervalDays}d/e=${jsSrs?.ease}/streak=${jsSrs?.streak} vs SQL=${sqlSrs?.intervalDays}d/e=${sqlSrs?.ease}/streak=${sqlSrs?.streak}, parity=${srsParity}) | UnicodeMismatches=${uniMismatches}/${fixtures.unicodeParityCases.length} | IDA-03-004_DST24hAssumedInWP11=${dstStillUses24h}`
    );
  }

  // =========================================================================
  // P08-05: Direct Live Re-Verification of WP1-F-01..F-08 + Wave 1/2 HIGHs on WP1.1 (f64d572)
  // =========================================================================
  {
    const c = new Client({ connectionString: dbUrl(UPGRADE_DB) });
    await c.connect();
    await c.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [USER_A, JSON.stringify({ sub: USER_A, role: 'authenticated' })]);
    await c.query(`SET ROLE authenticated`);

    // 1. WP1-F-05: provenance with explicit null optional key accepted; generatorVersion tamper blocked
    const f05Accept = (await c.query(`
      SELECT eos.ingest_entity_snapshots($1::uuid, '10000000-0000-4000-8000-000000000004'::uuid, 'knowledge', $2::jsonb) AS r
    `, [DEV_040, JSON.stringify([{
      baseRevision: 2,
      record: {
        knowledgeId: KNOW_V13, schemaVersion: '1.3.0', type: 'vocabulary', title: 'address',
        senseKey: 'v. giải quyết',
        fields: { meaning: 'giải quyết (F-05 test)', example: 'We need to address this issue.' },
        note: '', tags: ['business'], errorCategory: null,
        mastery: { level: 2, label: null, reviewCount: 0, lastReviewedAt: null },
        origin: 'import', testData: false,
        provenance: { generator: 'import', generatorVersion: '1.0', createdAt: 1765100000000, editedByUser: false, ruleId: null },
        context: { text: 'We need to address this issue.', authoredBy: 'user', sourceKind: 'own_sentence' },
        createdAt: 1765100000000, updatedAt: 1765300000000,
      },
    }])])).rows[0].r;
    const f05Fixed = f05Accept.counts.accepted === 1 && f05Accept.counts.rejected === 0;

    // 2. WP1-F-07: review log testData false->true conflict + test review on real item rejected
    const rev1 = '44444444-0000-4000-8000-000000000001';
    const rev2 = '44444444-0000-4000-8000-000000000002';
    const rIng1 = (await c.query(`
      SELECT eos.ingest_review_log($1::uuid, '10000000-0000-4000-8000-000000000005'::uuid, $2::jsonb) AS r
    `, [DEV_040, JSON.stringify([{
      reviewId: rev1, knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null,
      reviewedAt: 1767225600000, installId: INSTALL_A, clientSeq: 1, schemaVersion: '1.3.0', createdAt: 1767225600000, testData: false,
    }])])).rows[0].r;
    const f07Conflict = (await c.query(`
      SELECT eos.ingest_review_log($1::uuid, '10000000-0000-4000-8000-000000000006'::uuid, $2::jsonb) AS r
    `, [DEV_040, JSON.stringify([{
      reviewId: rev1, knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null,
      reviewedAt: 1767225600000, installId: INSTALL_A, clientSeq: 1, schemaVersion: '1.3.0', createdAt: 1767225600000, testData: true,
    }])])).rows[0].r;
    const f07Mismatch = (await c.query(`
      SELECT eos.ingest_review_log($1::uuid, '10000000-0000-4000-8000-000000000007'::uuid, $2::jsonb) AS r
    `, [DEV_040, JSON.stringify([{
      reviewId: rev2, knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null,
      reviewedAt: 1767225610000, installId: INSTALL_A, clientSeq: 2, schemaVersion: '1.3.0', createdAt: 1767225610000, testData: true,
    }])])).rows[0].r;
    const f07Fixed = rIng1.counts.accepted === 1 && f07Conflict.counts.rejected === 1 && JSON.stringify(f07Conflict).includes('review_conflict')
      && f07Mismatch.counts.rejected === 1 && JSON.stringify(f07Mismatch).includes('test_data_mismatch');

    // 3. WP1-F-01: DELETE eos.devices + delete_my_account_data + DELETE auth.users with active review_log!
    await c.query(`RESET ROLE`);
    let f01DeviceDelOk = false;
    let f01TamperBlocked = false;
    let f01AccountDelOk = false;
    try {
      await c.query(`DELETE FROM eos.devices WHERE device_id = $1`, [DEV_040]);
      const nullCheck = (await c.query(`SELECT source_device_id FROM eos.knowledge_review_log WHERE review_id = $1`, [rev1])).rows[0];
      f01DeviceDelOk = nullCheck && nullCheck.source_device_id === null;
    } catch { f01DeviceDelOk = false; }
    try {
      await c.query(`UPDATE eos.knowledge_review_log SET grade = 'again' WHERE review_id = $1`, [rev1]);
    } catch (e) {
      f01TamperBlocked = e.code === '42501';
    }
    try {
      await c.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [USER_A, JSON.stringify({ sub: USER_A, role: 'authenticated' })]);
      await c.query(`SET ROLE authenticated`);
      await c.query(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT')`);
      await c.query(`RESET ROLE`);
      await c.query(`DELETE FROM auth.users WHERE id = $1`, [USER_A]);
      f01AccountDelOk = true;
    } catch {
      await c.query(`RESET ROLE`).catch(() => {});
      f01AccountDelOk = false;
    }
    await c.end();

    // 4. WP1-F-04 + IDA-03-006: JsonExport.importBundle on WP1.1 (recompute learningStatus/mastery + reject orphan)
    const idbImp = new fakeIdb.IDBFactory();
    const impDb = new Db(idbImp, 'ida08_imp_f04');
    const goodItem = KM.upgrade({
      knowledgeId: KNOW_V13, schemaVersion: '1.3.0', type: 'vocabulary', title: 'address',
      fields: { meaning: 'giải quyết', example: 'We need to address this.' },
      note: '', tags: [], errorCategory: null, origin: 'user', testData: false,
      learningStatus: 'new', mastery: { level: 0, reviewCount: 0, lastReviewedAt: null },
      createdAt: 1767200000000, updatedAt: 1767200000000,
    });
    const goodBundle = {
      format: 'lac-copilot-export',
      schemaVersion: '1.3.0',
      extensionVersion: '0.4.0',
      exportPurpose: 'test_and_backup',
      exportedAt: new Date(1767300000000).toISOString(),
      includesTestData: false,
      counts: { sessions: 0, events: 0, results: 0, notes: 0, reviewItems: 0, knowledge: 1, reviewLog: 3, testDataSessions: 0 },
      data: {
        sessions: [], events: [], results: [], notes: [], reviewItems: [],
        knowledge: [goodItem],
        reviewLog: [
          { reviewId: '55555555-0000-4000-8000-000000000001', knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null, reviewedAt: 1767225600000, installId: INSTALL_A, clientSeq: 1, schemaVersion: '1.3.0', createdAt: 1767225600000, testData: false },
          { reviewId: '55555555-0000-4000-8000-000000000002', knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null, reviewedAt: 1767312000000, installId: INSTALL_A, clientSeq: 2, schemaVersion: '1.3.0', createdAt: 1767312000000, testData: false },
          { reviewId: '55555555-0000-4000-8000-000000000003', knowledgeId: KNOW_V13, kind: 'graded', grade: 'good', status: null, reviewedAt: 1767830400000, installId: INSTALL_A, clientSeq: 3, schemaVersion: '1.3.0', createdAt: 1767830400000, testData: false },
        ],
      },
    };
    await JsonExport.importBundle({ db: impDb, bundle: goodBundle });
    const impItem = (await impDb.getAll('knowledge'))[0];
    const f04Recomputed = impItem && impItem.learningStatus !== 'new' && impItem.mastery.level > 0;
    let f04OrphanRejected = false;
    try {
      await JsonExport.importBundle({
        db: impDb,
        bundle: {
          format: 'lac-copilot-export', schemaVersion: '1.3.0', extensionVersion: '0.4.0', exportPurpose: 'test_and_backup',
          exportedAt: new Date(1767300000000).toISOString(), includesTestData: false,
          counts: { sessions: 0, events: 0, results: 0, notes: 0, reviewItems: 0, knowledge: 0, reviewLog: 1, testDataSessions: 0 },
          data: {
            sessions: [], events: [], results: [], notes: [], reviewItems: [], knowledge: [],
            reviewLog: [{ reviewId: '55555555-0000-4000-8000-000000000099', knowledgeId: '99999999-9999-4999-8999-999999999999', kind: 'graded', grade: 'good', status: null, reviewedAt: 1767225600000, installId: INSTALL_A, clientSeq: 9, schemaVersion: '1.3.0', createdAt: 1767225600000, testData: false }],
          },
        },
      });
    } catch (e) {
      f04OrphanRejected = JSON.stringify(e.details || e.errors || e.message || e).includes('orphan_review_log');
    }

    // 5. WP1-F-03, WP1-F-06, WP1-F-08 static/runtime verification on f64d572
    const remoteSrc = fs.readFileSync(path.join(WP11, 'central-db/scripts/remote.mjs'), 'utf8');
    const f03Fixed = remoteSrc.includes('post-5b') && remoteSrc.includes('pre-5b');
    const mig0011Src = fs.readFileSync(path.join(WP11, 'central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql'), 'utf8');
    const f06Fixed = mig0011Src.includes('pg_advisory_xact_lock');
    const feTestSrc = fs.readFileSync(path.join(WP11, 'backend/tests/frontend.test.js'), 'utf8');
    const f08Fixed = feTestSrc.includes("requireExt('playwright')");

    // 6. Wave 1 & Wave 2 HIGH findings check on WP1.1 (f64d572) — expected STILL_OPEN_IN_WP1_1 (targeted for WP1.2)
    const dbJsSrc = fs.readFileSync(path.join(WP11, 'lac-copilot/extension/src/background/db.js'), 'utf8');
    const ida02002Open = dbJsSrc.includes('db.onversionchange = () => db.close()') && !dbJsSrc.includes('dbPromise = null');
    const stSrc = fs.readFileSync(path.join(WP11, 'lac-copilot/extension/src/background/sessionTracker.js'), 'utf8');
    const ida03001Open = stSrc.includes('flagTestData({ sessionId, testData })') && !stSrc.includes('flagTestData cascade');
    const ida03002Open = stSrc.includes('saveManualResult({ sessionId, resultId, values })') && !stSrc.includes('manualResultSchema');
    const backendDiff = execFileSync('git', ['diff', '--name-only', 'decfbc8..f64d572', '--', 'backend/supabase/functions/'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const ida05HighOpen = backendDiff === '';
    const mig0809Diff = execFileSync('git', ['diff', '--name-only', 'decfbc8..f64d572', '--', 'central-db/supabase/migrations/20261216000800_deletion_export.sql', 'central-db/supabase/migrations/20261216000700_ingestion.sql'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const ida04HighOpen = mig0809Diff === '';

    const allWp1Fixed = f01DeviceDelOk && f01TamperBlocked && f01AccountDelOk && f03Fixed && f04Recomputed && f04OrphanRejected && f05Fixed && f06Fixed && f07Fixed && f08Fixed;
    rec(
      'P08-05-WP11-F01-TO-F09-AND-WAVE12-CHECK',
      allWp1Fixed ? 'PASS' : 'FAIL',
      `WP1.1(f64d572): F01(dev=${f01DeviceDelOk},tamper42501=${f01TamperBlocked},acct=${f01AccountDelOk}) F03=${f03Fixed} F04+IDA03006(recomp=${f04Recomputed},orphanRej=${f04OrphanRejected}) F05=${f05Fixed} F06=${f06Fixed} F07=${f07Fixed} F08=${f08Fixed} | Wave1/2 HIGHs still open in f64d572 (for WP1.2): IDA-02-002=${ida02002Open} IDA-03-001=${ida03001Open} IDA-03-002=${ida03002Open} IDA-04-001/002=${ida04HighOpen} IDA-05-001/002=${ida05HighOpen}`
    );
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-08 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
