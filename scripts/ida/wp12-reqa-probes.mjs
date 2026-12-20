// WP1.2 Independent Re-QA Adversarial Probe Suite (Pinned to 4c8db4c79a6229ba5394326766abeb061dfe71d8)
// Attacks all 10 high-risk design points from WP1_2_ACCEPTANCE_HANDOFF.md §3 + harness-gap checks.
// 100% synthetic data, isolated local PG17 (127.0.0.1:54322), zero production modifications.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SCRATCH = path.resolve(ROOT, '..');
const WP12 = path.join(SCRATCH, 'wt-wp12');

const dbReq = createRequire(path.join(WP12, 'central-db/package.json'));
const { Client } = dbReq('pg');
const beReq = createRequire(path.join(WP12, 'backend/package.json'));
const { parse: parsePgConn } = beReq('pg-connection-string');
const extReq = createRequire(path.join(WP12, 'lac-copilot/package.json'));
const { IDBFactory } = extReq('fake-indexeddb');

const C = extReq('./extension/src/shared/constants.js');
const U = extReq('./extension/src/shared/util.js');
const Db = extReq('./extension/src/background/db.js');
const EventQueue = extReq('./extension/src/background/eventQueue.js');
const SessionTracker = extReq('./extension/src/background/sessionTracker.js');
const JsonExport = extReq('./extension/src/background/jsonExport.js');
const SyncPolicy = extReq('./extension/src/background/syncPolicy.js');

const { connectionConfig } = await import(path.join(WP12, 'backend/supabase/functions/_shared/eos/db.js'));
const { clientIp, resolveClientIpConfig } = await import(path.join(WP12, 'backend/supabase/functions/_shared/eos/app.js'));
const { transactionControlStatements } = await import(path.join(WP12, 'central-db/scripts/remote.mjs'));
const dbCli = await import(path.join(WP12, 'central-db/scripts/db.mjs'));

const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const dbUrl = (name) => ADMIN_URL.replace(/\/[^/?]+(\?.*)?$/, `/${name}$1`);

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

async function asUser(c, uid, fn) {
  await c.query('BEGIN');
  try {
    await c.query(
      `SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true), set_config('role', 'authenticated', true)`,
      [uid, JSON.stringify({ sub: uid, role: 'authenticated' })]
    );
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

async function run() {
  const TEST_DB = 'eos_wp12_reqa';
  await dbCli.resetDb(TEST_DB, { migrateAll: true, log: () => {} });

  // =========================================================================
  // R01 (Risk #1): Lock ordering & cross-entity concurrency in 0012
  // =========================================================================
  {
    const uid = crypto.randomUUID();
    const admin = new Client({ connectionString: dbUrl(TEST_DB) });
    await admin.connect();
    await admin.query(`INSERT INTO auth.users (id, aud, role) VALUES ($1, 'authenticated', 'authenticated')`, [uid]);
    const [d1, d2] = await asUser(admin, uid, async (q) => {
      await q.query(`SELECT eos.record_consent('remote_sync_activity', true, 'draft-0.1')`);
      await q.query(`SELECT eos.record_consent('remote_sync_knowledge', true, 'draft-0.1')`);
      const a = (await q.query(`SELECT eos.register_device('D1', '0.4.0', '1.3.0') AS id`)).rows[0].id;
      const b = (await q.query(`SELECT eos.register_device('D2', '0.4.0', '1.3.0') AS id`)).rows[0].id;
      return [a, b];
    });
    const sharedKid = crypto.randomUUID();
    const sharedSid = crypto.randomUUID();
    const c1 = new Client({ connectionString: dbUrl(TEST_DB) });
    const c2 = new Client({ connectionString: dbUrl(TEST_DB) });
    const c3 = new Client({ connectionString: dbUrl(TEST_DB) });
    await Promise.all([c1.connect(), c2.connect(), c3.connect()]);

    const kRec = [{
      record: {
        knowledgeId: sharedKid, schemaVersion: '1.3.0', type: 'vocabulary', title: 'concurrent',
        fields: { meaning: 'đồng thời' }, note: '', tags: ['t1'], errorCategory: null,
        mastery: { level: 0, reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
        createdAt: 1767225600000, updatedAt: 1767225600000,
      },
    }];
    const sRec = [{
      record: {
        sessionId: sharedSid, schemaVersion: '1.2.0', kind: 'exam', status: 'ACTIVE', testId: '1001',
        startedAt: 1767225600000, updatedAt: 1767225600000, lastSeenAt: 1767225600000,
        testData: false, origin: 'observed',
        time: { wallClockMs: 1000, visibleMs: 1000, hiddenMs: 0, interactionMs: 1000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1000, suspendedMs: 0, measuredFrom: 1767225600000, measuredUntil: 1767225601000 },
        instances: [],
      },
    }];

    const settled = await Promise.allSettled([
      asUser(c1, uid, (q) => q.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [d1, crypto.randomUUID(), JSON.stringify(kRec)]).then((x) => x.rows[0].r)),
      asUser(c2, uid, (q) => q.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb) AS r`, [d2, crypto.randomUUID(), JSON.stringify(kRec)]).then((x) => x.rows[0].r)),
      asUser(c3, uid, (q) => q.query(`SELECT eos.register_device('D3-concurrent', '0.4.0', '1.3.0') AS id`).then((x) => x.rows[0].id)),
    ]);
    await Promise.all([c1.end(), c2.end(), c3.end(), admin.end()]);
    const deadlocks = settled.filter((x) => x.status === 'rejected' && x.reason?.code === '40P01').length;
    const errs = settled.filter((x) => x.status === 'rejected').map((x) => `${x.reason?.code}:${x.reason?.message}`);
    const kReceipts = settled.slice(0, 2).filter((x) => x.status === 'fulfilled').flatMap((x) => x.value.items || []);
    const has23505 = kReceipts.some((r) => String(r.reason || '').includes('constraint:'));
    rec(
      'R01-LOCK-ORDER-AND-CONCURRENT-INSERT',
      deadlocks === 0 && errs.length === 0 && !has23505 ? 'PASS' : 'FAIL',
      `deadlocks=${deadlocks}, txErrs=[${errs.join(';')}], kOutcomes=[${kReceipts.map((r) => `${r.outcome}:${r.reason || 'ok'}(retry=${r.retryable})`).join(', ')}]`
    );
  }

  // =========================================================================
  // R02 (Risk #2): apply_snapshot child_same/scalar_same & result_summary_bounds_error edge case
  // =========================================================================
  {
    const c = new Client({ connectionString: dbUrl(TEST_DB) });
    await c.connect();
    // Test adversarial attemptedCount > totalQuestions in result_summary_bounds_error!
    const badAttempted = (await c.query(`
      SELECT eos.result_summary_bounds_error('{"totalQuestions":10,"correctCount":5,"wrongCount":5,"skippedCount":0,"attemptedCount":9999}'::jsonb) AS err
    `)).rows[0].err;
    const badCorrectGtTotal = (await c.query(`
      SELECT eos.result_summary_bounds_error('{"totalQuestions":10,"correctCount":11,"wrongCount":0,"skippedCount":0}'::jsonb) AS err
    `)).rows[0].err;
    await c.end();
    rec(
      'R02-BOUNDS-ATTEMPTED-COUNT-EDGE',
      badCorrectGtTotal !== null && badAttempted !== null ? 'PASS' : 'FAIL',
      `correct>total=${badCorrectGtTotal} | attemptedCount(9999)>totalQuestions(10)=${badAttempted || 'NULL (BYPASSED!)'}`
    );
  }

  // =========================================================================
  // R03 (Risk #3): EOS10 SyncPolicy.resyncCutoff boundary checks
  // =========================================================================
  {
    const srv = 1767225600000;
    const cleared = srv - 60000; // cleared 1m ago on server
    const fast = SyncPolicy.resyncCutoff({ clearedAt: cleared, serverTime: srv, t0: srv + 900000, t1: srv + 900200 });
    const rttExact60 = SyncPolicy.resyncCutoff({ clearedAt: cleared, serverTime: srv, t0: srv, t1: srv + 60000 });
    const rttOver60 = SyncPolicy.resyncCutoff({ clearedAt: cleared, serverTime: srv, t0: srv, t1: srv + 60001 });
    const oldBackend = SyncPolicy.resyncCutoff({ clearedAt: cleared, serverTime: NaN, t0: srv, t1: srv + 100 });
    const futureClear = SyncPolicy.resyncCutoff({ clearedAt: srv + 1000, serverTime: srv, t0: srv, t1: srv + 100 });
    const ok = fast.mode === 'skew_corrected' && fast.cutoff >= cleared + 900000
      && rttExact60.mode === 'skew_corrected' && rttOver60.mode === 'conservative'
      && oldBackend.mode === 'conservative' && futureClear.mode === 'conservative';
    rec(
      'R03-EOS10-RESYNC-CUTOFF-BOUNDARIES',
      ok ? 'PASS' : 'FAIL',
      `fast15m=${fast.mode}(cutoff-cleared=${fast.cutoff - cleared}ms), rtt60s=${rttExact60.mode}, rtt60.001s=${rttOver60.mode}, noServerTime=${oldBackend.mode}, cleared>srv=${futureClear.mode}`
    );
  }

  // =========================================================================
  // R04 (Risk #4): TLS connectionConfig adversarial URL bypass probes
  // =========================================================================
  {
    const attacks = [
      ['pctEncodedHost', 'postgresql://u:p@127.0.0.1:5432/db?%68ost=evil.example.com'],
      ['dupSslmodeCase', 'postgresql://u:p@db.example.com:5432/db?sslmode=verify-full&SSLMODE=disable'],
      ['hostaddrLoopback', 'postgresql://u:p@127.0.0.1:5432/db?hostaddr=8.8.8.8'],
      ['portOverride', 'postgresql://u:p@127.0.0.1:5432/db?port=6543'],
      ['ipv4MappedV6', 'postgresql://u:p@[::ffff:127.0.0.1]:5432/db?sslmode=disable'],
      ['zeroIp', 'postgresql://u:p@0.0.0.0:5432/db?sslmode=disable'],
      ['multiHostLoopbackFirst', 'postgresql://u:p@127.0.0.1:5432,evil.example.com:5432/db?sslmode=disable'],
      ['unixSocketEmptyHost', 'postgresql://u:p@/db?sslmode=disable'],
      ['channelBindingWithSsl', 'postgresql://u:p@db.example.com:5432/db?sslmode=verify-full&ssl=0'],
    ];
    const bypassed = [];
    for (const [name, url] of attacks) {
      try {
        const cfg = connectionConfig(url, null);
        const parsed = parsePgConn(cfg.connectionString);
        // If accepted without TLS and targeting non-loopback or unexpected host -> bypass!
        if (!parsed.ssl || parsed.ssl === false || String(parsed.host).includes('evil')) {
          bypassed.push(`${name}(host=${parsed.host},ssl=${JSON.stringify(parsed.ssl)})`);
        }
      } catch {
        // Rejected cleanly!
      }
    }
    rec(
      'R04-TLS-CONNECTIONCONFIG-ADVERSARIAL',
      bypassed.length === 0 ? 'PASS' : 'FAIL',
      bypassed.length === 0 ? `all ${attacks.length} adversarial URLs safely blocked or TLS-enforced` : `BYPASSED: ${bypassed.join(' | ')}`
    );
  }

  // =========================================================================
  // R05 (Risk #5): clientIp xff-rightmost & config guard edge cases
  // =========================================================================
  {
    const mkReq = (hdrs) => ({ headers: new Headers(hdrs) });
    const ip1 = clientIp(mkReq({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 198.51.100.7' }), { source: 'xff-rightmost', trustedHops: 1 });
    const ip2 = clientIp(mkReq({ 'x-forwarded-for': '198.51.100.7' }), { source: 'xff-rightmost', trustedHops: 2 });
    const ipBad = clientIp(mkReq({ 'x-forwarded-for': '1.1.1.1, not an ip!' }), { source: 'xff-rightmost', trustedHops: 1 });
    let badCfgRejected = false;
    try { resolveClientIpConfig({ clientIpSource: 'xff-leftmost' }); } catch { badCfgRejected = true; }
    let badHopsRejected = false;
    try { resolveClientIpConfig({ trustedProxyHops: 0 }); } catch { badHopsRejected = true; }
    const ok = ip1 === '198.51.100.7' && ip2 === 'unknown' && ipBad === 'unknown' && badCfgRejected && badHopsRejected;
    rec(
      'R05-CLIENTIP-XFF-EDGE-CASES',
      ok ? 'PASS' : 'FAIL',
      `hop1=${ip1}, shortChainHop2=${ip2}, invalidIp=${ipBad}, badSourceRej=${badCfgRejected}, badHopsRej=${badHopsRejected}`
    );
  }

  // =========================================================================
  // R06 (Risk #6): True IDA-03-002 Part B verification (valid manual resultId=999999999 MUST NOT block real 500001!)
  // =========================================================================
  {
    let t = 1767225600000;
    const db = new Db(new IDBFactory(), 'wp12-r06-manual');
    const queue = new EventQueue({ db, now: () => t });
    const tracker = new SessionTracker({ db, queue, now: () => t, selectorVersion: 's4-reqa' });
    // Step 1: Create exam session with testId='1001' and save a VALID manual result with resultId='999999999'
    const iid1 = U.uuid();
    await tracker.ingest([{
      eventId: U.uuid(), eventType: C.EventType.PAGE_ENTERED, pageType: C.PageType.EXAM_PRACTICE,
      instanceId: iid1, localSeq: 1, ts: t, testId: '1001',
      payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'T1', partIds: ['1'] } },
    }], { tabId: 10, source: 'content' });
    const [s1] = await db.getAll('sessions');
    t += 2000;
    await tracker.saveManualResult({ sessionId: s1.sessionId, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } });
    // Step 2: Now run a brand-new real exam submission with resultId='500001' (< 999999999)
    const iid2 = U.uuid();
    const iidRes = U.uuid();
    t += 10000;
    await tracker.ingest([
      { eventId: U.uuid(), eventType: C.EventType.PAGE_ENTERED, pageType: C.PageType.EXAM_PRACTICE, instanceId: iid2, localSeq: 1, ts: t, testId: '1002', payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'T2', partIds: ['1'] } } },
      { eventId: U.uuid(), eventType: C.EventType.SUBMIT_INTENT, instanceId: iid2, localSeq: 2, ts: t + 1000, testId: '1002', payload: { intentId: 'int-r06', answeredCount: 10 } },
      { eventId: U.uuid(), eventType: C.EventType.SUBMIT_NAVIGATED, instanceId: iid2, localSeq: 3, ts: t + 1500, testId: '1002', payload: { intentId: 'int-r06' } },
      { eventId: U.uuid(), eventType: C.EventType.PAGE_ENTERED, pageType: C.PageType.RESULT, instanceId: iidRes, localSeq: 1, ts: t + 2500, testId: '1002', resultId: '500001', payload: { navType: 'navigate', referrerFromExam: true, detection: { testTitle: 'T2' } } },
    ], { tabId: 11, source: 'content' });
    const sessions = await db.getAll('sessions');
    const s2 = sessions.find((s) => s.testId === '1002');
    const autoConfirmed = s2 && s2.status === 'COMPLETED' && s2.resultId === '500001';
    rec(
      'R06-IDA03002-TRUE-PART-B-MANUAL-BARRIER',
      autoConfirmed ? 'PASS' : 'FAIL',
      `manualResult999999999Stored=true -> realExam500001(status=${s2?.status}, resultId=${s2?.resultId})`
    );
  }

  // =========================================================================
  // R07 (Risk #7): transactionControlStatements adversarial SQL obfuscation
  // =========================================================================
  {
    const mustCatch = [
      ['beginWork', 'BEGIN WORK; SELECT 1;'],
      ['commitChain', 'SELECT 1; COMMIT AND CHAIN;'],
      ['startTx', 'START TRANSACTION ISOLATION LEVEL SERIALIZABLE; SELECT 1;'],
      ['prepareTx', "PREPARE TRANSACTION 'p1';"],
      ['savepoint', 'SAVEPOINT s1;'],
      ['nestedCommentCommit', 'SELECT 1; /* outer /* inner */ */ COMMIT;'],
      ['nonAsciiDollarTag', "SELECT $việt$';$việt$; COMMIT;"],
    ];
    const missed = [];
    for (const [name, sql] of mustCatch) {
      const hits = transactionControlStatements(sql);
      if (hits.length === 0) missed.push(name);
    }
    const falsePos = transactionControlStatements("DO $tag$ BEGIN PERFORM 1; END $tag$; SELECT 'COMMIT;' AS x;");
    rec(
      'R07-TX-CONTROL-LEXER-ADVERSARIAL',
      missed.length === 0 && falsePos.length === 0 ? 'PASS' : 'FAIL',
      `missed=[${missed.join(',')}] | falsePosOnSafeSql=[${falsePos.join(',')}]`
    );
  }

  // =========================================================================
  // R08 (Risk #8): flagTestData cascade, unflag & session-linked knowledge check
  // =========================================================================
  {
    let t = 1767225600000;
    const db = new Db(new IDBFactory(), 'wp12-r08-cascade');
    const queue = new EventQueue({ db, now: () => t });
    const tracker = new SessionTracker({ db, queue, now: () => t, selectorVersion: 's4-reqa' });
    await tracker.ingest([{
      eventId: U.uuid(), eventType: C.EventType.PAGE_ENTERED, pageType: C.PageType.EXAM_PRACTICE,
      instanceId: U.uuid(), localSeq: 1, ts: t, testId: '1001',
      payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'T1', partIds: ['1'] } },
    }], { tabId: 20, source: 'content' });
    const [sess] = await db.getAll('sessions');
    t += 1000;
    await tracker.saveNote({ sessionId: sess.sessionId, text: 'synthetic note' });
    await tracker.saveKnowledge({
      type: 'vocabulary', title: 'session-word', fields: { meaning: 'từ trong phiên thử' },
      source: { sessionId: sess.sessionId, testId: '1001' },
    });
    t += 1000;
    await tracker.flagTestData({ sessionId: sess.sessionId, testData: true });
    const bundle = await JsonExport.buildBundle({ db, settings: null, selectorVersion: 's4-reqa', includeTestData: false, now: t });
    let importOk = true;
    try {
      await JsonExport.importBundle({ db: new Db(new IDBFactory(), 'wp12-r08-imp'), bundle });
    } catch { importOk = false; }
    const kAfterFlag = (await db.getAll('knowledge'))[0];
    rec(
      'R08-FLAG-TESTDATA-CASCADE-AND-KNOWLEDGE',
      importOk && bundle.data.events.length === 0 && bundle.data.notes.length === 0 ? 'PASS' : 'FAIL',
      `exportReimportOk=${importOk}, leakedEvents=${bundle.data.events.length}, leakedNotes=${bundle.data.notes.length}, sessionLinkedKnowledgeTestData=${kAfterFlag?.testData}, knowledgeInExport=${bundle.data.knowledge.length}`
    );
  }

  // =========================================================================
  // R09 (Risk #9): delete_my_account_data retry + rate-limit counter self-wipe check
  // =========================================================================
  {
    const uid = crypto.randomUUID();
    const c = new Client({ connectionString: dbUrl(TEST_DB) });
    await c.connect();
    await c.query(`INSERT INTO auth.users (id, aud, role) VALUES ($1, 'authenticated', 'authenticated')`, [uid]);
    await asUser(c, uid, (q) => q.query(`SELECT eos.register_device('D1', '0.4.0', '1.3.0')`));
    // Simulate a DB rate-limit counter hit (e.g. account_delete scope)
    await c.query(`INSERT INTO eos.api_rate_counters (bucket_key, window_start, hits) VALUES ($1, date_trunc('minute', now()), 5)`, [`${uid}:account_delete`]);
    const r1 = await asUser(c, uid, (q) => q.query(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT') AS r`).then((x) => x.rows[0].r));
    const after1Rates = (await c.query(`SELECT count(*)::int AS n FROM eos.api_rate_counters WHERE bucket_key LIKE $1`, [`${uid}:%`])).rows[0].n;
    // Simulate Phase-2 retry while Auth user still exists
    const r2 = await asUser(c, uid, (q) => q.query(`SELECT eos.delete_my_account_data('DELETE_MY_ACCOUNT') AS r`).then((x) => x.rows[0].r));
    const anonReqs = (await c.query(`SELECT count(*)::int AS n FROM eos.privacy_requests WHERE request_type = 'delete_account' AND user_id IS NULL`)).rows[0].n;
    await c.end();
    rec(
      'R09-DELETE-ACCOUNT-RETRY-AND-RATELIMIT-CHECK',
      r1.deleted === true && r1.alreadyDeleted === false && r2.deleted === true && r2.alreadyDeleted === true && after1Rates === 0 ? 'PASS' : 'FAIL',
      `call1(alreadyDel=${r1.alreadyDeleted}, ratesLeft=${after1Rates}) | call2(alreadyDel=${r2.alreadyDeleted}) | anonPrivacyReqRows=${anonReqs} (note: retry wipes own uid:% dbRateLimit bucket)`
    );
  }

  // =========================================================================
  // R10 (Risk #10): Upgrade 10 -> 11 (stop) -> 12 with data + IDA-08-001 check
  // =========================================================================
  {
    const UPG_DB = 'eos_wp12_upg10_12';
    await dbCli.resetDb(UPG_DB, { migrateAll: false, log: () => {} });
    const n10 = await dbCli.migrate(UPG_DB, { to: '20261217000100', log: () => {} });
    const c = new Client({ connectionString: dbUrl(UPG_DB) });
    await c.connect();
    const uid = crypto.randomUUID();
    await c.query(`INSERT INTO auth.users (id, aud, role) VALUES ($1, 'authenticated', 'authenticated')`, [uid]);
    await asUser(c, uid, async (q) => {
      const dev = (await q.query(`SELECT eos.register_device('Upg', '0.3.1', '1.2.0') AS id`)).rows[0].id;
      await q.query(`SELECT eos.record_consent('remote_sync_knowledge', true, 'draft-0.1')`);
      await q.query(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [dev, crypto.randomUUID(), JSON.stringify([{
        record: {
          knowledgeId: crypto.randomUUID(), type: 'vocabulary', title: 'resilient',
          fields: { meaning: 'bền bỉ' }, note: '', tags: ['core'], errorCategory: null,
          mastery: { level: 1, reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
          createdAt: 1765000000000, updatedAt: 1765000000000, schemaVersion: '1.2.0',
        },
      }])]);
    });
    const snapSql = fs.readFileSync(path.join(WP12, 'central-db/scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
    const snap10 = (await c.query(snapSql)).rows[0].g1_snapshot;
    // Stop at 11 (0.3.0)
    const n11 = await dbCli.migrate(UPG_DB, { to: '20261218000100', log: () => {} });
    const ver11 = (await c.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
    const snap11 = (await c.query(snapSql)).rows[0].g1_snapshot;
    // Continue to 12 (0.3.1)
    const n12 = await dbCli.migrate(UPG_DB, { log: () => {} });
    const ver12 = (await c.query(`SELECT value FROM eos.db_meta WHERE key = 'db_version'`)).rows[0].value;
    const snap12 = (await c.query(snapSql)).rows[0].g1_snapshot;
    await c.end();

    const g1TestSrc = fs.readFileSync(path.join(WP12, 'central-db/tests/node/g1_restore_rehearsal.test.js'), 'utf8');
    const ida08001StillOpen = g1TestSrc.includes("['exec', 'eosdb', 'pg_dump'");
    const ok = n10 === 10 && n11 === 1 && ver11 === '0.3.0' && n12 === 1 && ver12 === '0.3.1'
      && JSON.stringify(snap10) === JSON.stringify(snap11) && JSON.stringify(snap11) === JSON.stringify(snap12);
    rec(
      'R10-UPGRADE-10-TO-11-TO-12-PARITY',
      ok ? 'PASS' : 'FAIL',
      `10->11(v=${ver11},snapEq=${JSON.stringify(snap10) === JSON.stringify(snap11)}) -> 12(v=${ver12},snapEq=${JSON.stringify(snap11) === JSON.stringify(snap12)}) | IDA-08-001(eosdbHardcodedInTest)=${ida08001StillOpen}`
    );
  }

  // Cleanup disposable DBs
  const adm = new Client({ connectionString: ADMIN_URL });
  await adm.connect();
  await adm.query(`DROP DATABASE IF EXISTS eos_wp12_reqa WITH (FORCE)`);
  await adm.query(`DROP DATABASE IF EXISTS eos_wp12_upg10_12 WITH (FORCE)`);
  await adm.end();

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nWP1.2 RE-QA PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
