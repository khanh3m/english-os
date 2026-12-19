// IDA-04 Adversarial Probe Suite: Phase 4 Central Database (c6914fa v0.1.0 vs decfbc8 v0.3.0)
// Runs ONLY against isolated local Docker PostgreSQL (EOS_DB_URL / EOS_DB_ADMIN_URL).
// Never connects to remote Supabase.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const QA_CDB = process.env.IDA_CDB_ROOT || path.resolve(ROOT, '../qa-wp1/central-db');
const cdbReq = createRequire(path.join(QA_CDB, 'package.json'));
const { Client } = cdbReq('pg');
const L = cdbReq('./tests/lib/db.js');
const F = cdbReq('./tests/lib/fixtures.js');
const { backup, restore, fingerprint, dropDisposable } = await import(path.join(QA_CDB, 'scripts/backup.mjs'));
const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida04-db-payloads.json'), 'utf8'));

const DB_URL = process.env.EOS_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:55432/eos_test';
const host = new URL(DB_URL).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  throw new Error(`Refusing non-local DB host: ${host}`);
}

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

async function openClient() {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  return c;
}

async function run() {
  const c = await openClient();
  const T0 = Date.UTC(2026, 4, 1, 10, 0, 0);

  try {
    // -----------------------------------------------------------------------
    // P04-01: Concurrent first-insert race in eos.apply_snapshot (2 devices, same new sessionId)
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      const d2 = (await L.asUser(c, u.uid, (k) => k.query(`select eos.register_device($1, '0.4.0', '1.3.0') id`, ['dev-2']))).rows[0].id;
      const c1 = await openClient();
      const c2 = await openClient();
      const sess = {
        sessionId: F.uuid(),
        kind: 'EXAM',
        status: 'ACTIVE',
        startKind: 'NEW',
        schemaVersion: '1.2.0',
        selectorVersion: 's4-ida04',
        createdAt: T0,
        updatedAt: T0,
        startedAt: T0,
        lastSeenAt: T0,
        endedAt: null,
        testId: '1001',
        instances: {},
        reloadCount: 0,
        concurrentWith: [],
        linkCandidates: [],
        resultCandidates: [],
        study4RestoreUsed: false,
        resultId: null,
        reviewPages: [],
        testData: false,
        time: { wallClockMs: 1000, visibleMs: 1000, hiddenMs: 0, interactionMs: 1000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1000, suspendedMs: 0, isEstimate: true },
        nextSequence: 1,
        eventCount: 1,
      };
      let nonRetryableReject = null;
      let attempts = 0;
      for (let round = 0; round < 15 && !nonRetryableReject; round++) {
        attempts++;
        const rSid = F.uuid();
        const rSess = { ...sess, sessionId: rSid };
        const [r1, r2] = await Promise.all([
          L.pushEntities(c1, u.uid, u.device, 'session', L.wrap([rSess])),
          L.pushEntities(c2, u.uid, d2, 'session', L.wrap([rSess])),
        ]);
        for (const r of [r1, r2]) {
          for (const rej of r.rejected || []) {
            if (rej.retryable === false && String(rej.reason || '').startsWith('constraint:')) {
              nonRetryableReject = rej;
            }
          }
        }
      }
      await c1.end();
      await c2.end();
      rec(
        'P04-01-CONCURRENT-FIRST-INSERT-NONRETRYABLE',
        nonRetryableReject ? 'FAIL' : 'PASS',
        nonRetryableReject
          ? `Reproduced on round ${attempts}: 2-device concurrent push of same new sessionId returned retryable=false (${JSON.stringify(nonRetryableReject)})`
          : `No non-retryable constraint rejection across ${attempts} rounds`
      );
    }

    // -----------------------------------------------------------------------
    // P04-02: apply_snapshot silently drops tags-only & intervals-only updates
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      const kid = F.uuid();
      const kBase = {
        knowledgeId: kid,
        type: 'vocabulary',
        title: 'resilient',
        fields: { term: 'resilient', meaning: 'kiên cường' },
        note: '',
        tags: ['old-tag'],
        mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
        origin: 'user',
        senseKey: '',
        reviewState: 'confirmed',
        learningStatus: 'new',
        testData: false,
        createdAt: T0,
        updatedAt: T0,
        schemaVersion: '1.3.0',
      };
      await L.pushEntities(c, u.uid, u.device, 'knowledge', L.wrap([kBase]));
      // Update ONLY tags (same scalar fields & updatedAt, with explicit baseRevision: 1)
      const kPush2 = await L.pushEntities(c, u.uid, u.device, 'knowledge', [{ record: { ...kBase, tags: ['new-tag-a', 'new-tag-b'] }, baseRevision: 1 }]);
      const storedTags = (
        await c.query(
          `select t.label from eos.knowledge_entry_tags et join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
           where et.user_id = $1 and et.knowledge_id = $2 order by et.position`,
          [u.uid, kid]
        )
      ).rows.map((r) => r.label);

      // Also test intervals-only update on session
      const sid = F.uuid();
      const iid = F.uuid();
      const sBase = {
        sessionId: sid,
        kind: 'EXAM',
        status: 'COMPLETED',
        startKind: 'NEW',
        schemaVersion: '1.2.0',
        selectorVersion: 's4-ida04',
        createdAt: T0,
        updatedAt: T0 + 60000,
        startedAt: T0,
        lastSeenAt: T0 + 60000,
        endedAt: T0 + 60000,
        testId: '1001',
        instances: {
          [iid]: {
            instanceId: iid,
            startedAt: T0,
            lastSeenAt: T0 + 60000,
            endedAt: T0 + 60000,
            time: {
              wallClockMs: 60000,
              visibleMs: 60000,
              hiddenMs: 0,
              interactionMs: 60000,
              audioMs: 0,
              idleMs: 0,
              estimatedFocusedMs: 60000,
              suspendedMs: 0,
              isEstimate: true,
              visibleIntervals: [[T0, T0 + 60000]],
              focusIntervals: [[T0, T0 + 60000]],
            },
          },
        },
        reloadCount: 0,
        concurrentWith: [],
        linkCandidates: [],
        resultCandidates: [],
        study4RestoreUsed: false,
        resultId: null,
        reviewPages: [],
        testData: false,
        time: { wallClockMs: 60000, visibleMs: 60000, hiddenMs: 0, interactionMs: 60000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 60000, suspendedMs: 0, isEstimate: true },
        nextSequence: 2,
        eventCount: 2,
      };
      await L.pushEntities(c, u.uid, u.device, 'session', L.wrap([sBase]));
      const sUpdated = structuredClone(sBase);
      sUpdated.instances[iid].time.focusIntervals = [
        [T0, T0 + 30000],
        [T0 + 40000, T0 + 60000],
      ];
      const sPush2 = await L.pushEntities(c, u.uid, u.device, 'session', [{ record: sUpdated, baseRevision: 1 }]);
      const focusIvCount = Number(
        (await c.query(`select count(*) from eos.learning_time_intervals where user_id = $1 and session_id = $2 and interval_kind = 'focus'`, [u.uid, sid])).rows[0].count
      );
      const tagsDropped = storedTags.join(',') === 'old-tag' && kPush2.counts.duplicate === 1;
      const ivsDropped = focusIvCount === 1 && sPush2.counts.duplicate === 1;
      rec(
        'P04-02-APPLY-SNAPSHOT-SILENT-CHILD-DROP',
        tagsDropped || ivsDropped ? 'FAIL' : 'PASS',
        `tagsUpdate(ackedAsUnchanged=${kPush2.counts.duplicate === 1}, storedTags=[${storedTags.join(',')}]) | intervalsUpdate(ackedAsUnchanged=${sPush2.counts.duplicate === 1}, storedFocusIntervals=${focusIvCount}, expected=2)`
      );
    }

    // -----------------------------------------------------------------------
    // P04-03: Concurrent eos.register_device() bypasses 20-device cap
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c); // 1 device already registered
      for (let i = 0; i < 18; i++) {
        await L.asUser(c, u.uid, (k) => k.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, [`dev-${i}`]));
      }
      // Now at 19/20 devices; pre-open 8 transactions and fire register_device simultaneously
      const conns = await Promise.all(Array.from({ length: 8 }, () => openClient()));
      for (const k of conns) {
        await k.query('begin');
        await k.query('set local role authenticated');
        await k.query(`select set_config('request.jwt.claim.sub', $1, true)`, [u.uid]);
      }
      const outcomes = await Promise.allSettled(
        conns.map((k, idx) => k.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, [`race-${idx}`]))
      );
      await Promise.allSettled(conns.map((k, i) => (outcomes[i].status === 'fulfilled' ? k.query('commit') : k.query('rollback'))));
      await Promise.all(conns.map((k) => k.end()));
      const totalActive = Number((await c.query(`select count(*) from eos.devices where user_id = $1 and revoked_at is null`, [u.uid])).rows[0].count);
      const succeeded = outcomes.filter((o) => o.status === 'fulfilled').length;
      rec(
        'P04-03-CONCURRENT-DEVICE-CAP-BYPASS',
        totalActive > 20 ? 'FAIL' : 'PASS',
        `Started at 19/20, fired 8 concurrent register_device -> ${succeeded}/8 succeeded -> totalActive=${totalActive} (cap=20)`
      );
    }

    // -----------------------------------------------------------------------
    // P04-04: Impossible ResultSummary scores accepted & corrupt v_practice_accuracy
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      const resRec = {
        resultId: '888001',
        testId: '1001',
        testTitle: 'Synthetic Impossible Score Test',
        modeHint: 'PRACTICE',
        origin: 'submitted',
        sessionId: null,
        candidateSessionIds: [],
        reviewSessionIds: [],
        firstSeenAt: T0,
        createdAt: T0,
        updatedAt: T0,
        summary: fixtures.impossibleResultSummary,
        summaryStatus: 'collected',
        testData: false,
        schemaVersion: '1.2.0',
      };
      const pushR = await L.pushEntities(c, u.uid, u.device, 'result', L.wrap([resRec]));
      const accRow = await L.asUser(c, u.uid, async (k) => (await k.query(`select overall_accuracy, attempted_accuracy, reported_accuracy from eos.v_practice_accuracy`)).rows[0]);
      const sumRow = await L.asUser(c, u.uid, async (k) => (await k.query(`select pooled_overall_accuracy from eos.v_practice_accuracy_summary`)).rows[0]);
      const corrupted = pushR.counts.accepted === 1 && Number(accRow?.overall_accuracy) > 100;
      rec(
        'P04-04-RESULT-SUMMARY-BOUNDS-ANALYTICS',
        corrupted ? 'FAIL' : 'PASS',
        `accepted=${pushR.counts.accepted}, v_practice_accuracy=(overall=${accRow?.overall_accuracy}%, attempted=${accRow?.attempted_accuracy}%, reported=${accRow?.reported_accuracy}%), pooled=${sumRow?.pooled_overall_accuracy}%`
      );
    }

    // -----------------------------------------------------------------------
    // P04-05: Cross-table test_data analytics inconsistency + v_knowledge_duplicates homograph/test_data bug
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      const sid = F.uuid();
      const iid = F.uuid();
      // Session flagged testData=true (simulating IDA-03-001 where child result/review_item stay testData=false)
      const sess = {
        sessionId: sid,
        kind: 'EXAM',
        status: 'COMPLETED',
        startKind: 'NEW',
        schemaVersion: '1.2.0',
        selectorVersion: 's4-ida04',
        createdAt: T0,
        updatedAt: T0 + 60000,
        startedAt: T0,
        lastSeenAt: T0 + 60000,
        endedAt: T0 + 60000,
        testId: '1001',
        resultId: '888002',
        instances: {
          [iid]: {
            instanceId: iid,
            startedAt: T0,
            lastSeenAt: T0 + 60000,
            endedAt: T0 + 60000,
            time: {
              wallClockMs: 60000,
              visibleMs: 60000,
              hiddenMs: 0,
              interactionMs: 60000,
              audioMs: 0,
              idleMs: 0,
              estimatedFocusedMs: 60000,
              suspendedMs: 0,
              isEstimate: true,
              visibleIntervals: [[T0, T0 + 60000]],
              focusIntervals: [[T0, T0 + 60000]],
            },
          },
        },
        reloadCount: 0,
        concurrentWith: [],
        linkCandidates: [],
        resultCandidates: [],
        study4RestoreUsed: false,
        reviewPages: [],
        testData: true,
        testDataReason: 'user_flag',
        time: { wallClockMs: 60000, visibleMs: 60000, hiddenMs: 0, interactionMs: 60000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 60000, suspendedMs: 0, isEstimate: true },
        nextSequence: 2,
        eventCount: 2,
      };
      const resChild = {
        resultId: '888002',
        testId: '1001',
        origin: 'submitted',
        sessionId: sid,
        candidateSessionIds: [],
        reviewSessionIds: [],
        firstSeenAt: T0 + 60000,
        createdAt: T0 + 60000,
        updatedAt: T0 + 60000,
        summary: { ...fixtures.impossibleResultSummary, correctCount: 50, wrongCount: 50, overallAccuracy: 50, attemptedAccuracy: 50, study4ReportedAccuracy: 50, completionDurationSec: 60 },
        summaryStatus: 'collected',
        testData: false,
        schemaVersion: '1.2.0',
      };
      const revChild = {
        reviewItemId: `${sid}:n1`,
        sessionId: sid,
        resultId: '888002',
        testId: '1001',
        questionNumber: 1,
        sources: ['wrong'],
        errorCategory: 'VOCABULARY',
        note: 'test',
        status: 'todo',
        testData: false,
        createdAt: T0 + 60000,
        updatedAt: T0 + 60000,
        schemaVersion: '1.2.0',
      };
      // Two valid WP1 v1.3 homographs with distinct senseKey!
      const k1 = {
        knowledgeId: F.uuid(),
        type: 'vocabulary',
        title: 'bank',
        fields: { term: 'bank', meaning: 'ngân hàng' },
        note: '',
        tags: [],
        mastery: { level: 0, label: 'Mới gặp', reviewCount: 0, lastReviewedAt: null },
        origin: 'user',
        senseKey: 'finance',
        reviewState: 'confirmed',
        learningStatus: 'new',
        testData: false,
        createdAt: T0,
        updatedAt: T0,
        schemaVersion: '1.3.0',
      };
      const k2 = {
        ...k1,
        knowledgeId: F.uuid(),
        fields: { term: 'bank', meaning: 'bờ sông' },
        senseKey: 'river',
        testData: true,
        testDataReason: 'user_flag',
      };
      await L.pushEntities(c, u.uid, u.device, 'session', L.wrap([sess]));
      await L.pushEntities(c, u.uid, u.device, 'result', L.wrap([resChild]));
      await L.pushEntities(c, u.uid, u.device, 'review_item', L.wrap([revChild]));
      await L.pushEntities(c, u.uid, u.device, 'knowledge', L.wrap([k1, k2]));

      const views = await L.asUser(c, u.uid, async (k) => ({
        completedExams: Number((await k.query(`select count(*) from eos.v_completed_exam_sessions`)).rows[0].count),
        dailyTime: Number((await k.query(`select count(*) from eos.v_learning_time_daily`)).rows[0].count),
        accuracyRows: Number((await k.query(`select count(*) from eos.v_practice_accuracy`)).rows[0].count),
        reviewRows: Number((await k.query(`select count(*) from eos.v_review_activity_daily`)).rows[0].count),
        dupRows: (await k.query(`select type, title_key, entries from eos.v_knowledge_duplicates`)).rows,
      }));
      const fail = views.completedExams === 0 && (views.accuracyRows > 0 || views.reviewRows > 0) && views.dupRows.length > 0;
      rec(
        'P04-05-TESTDATA-LEAK-AND-DUP-VIEW-HOMOGRAPH',
        fail ? 'FAIL' : 'PASS',
        `flaggedSessionViews(completed=${views.completedExams}, dailyTime=${views.dailyTime}) vs leakedChildViews(accuracy=${views.accuracyRows}, reviewActivity=${views.reviewRows}) | v_knowledge_duplicates falsely flags distinct-senseKey+testData homographs: ${JSON.stringify(views.dupRows)}`
      );
    }

    // -----------------------------------------------------------------------
    // P04-06: delete_my_account_data leaves user UUID in eos.api_rate_counters
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      await L.asUser(c, u.uid, (k) => k.query(`select eos.api_rate_hit('sync', 100, 60)`));
      await L.asUser(c, u.uid, (k) => k.query(`select eos.delete_my_account_data('DELETE_MY_ACCOUNT')`));
      const leftover = Number((await c.query(`select count(*) from eos.api_rate_counters where bucket_key like $1`, [u.uid + ':%'])).rows[0].count);
      rec(
        'P04-06-ACCOUNT-DELETE-RATE-COUNTER-RESIDUE',
        leftover > 0 ? 'FAIL' : 'PASS',
        `After delete_my_account_data(), remaining rows in eos.api_rate_counters containing deleted user_id=${leftover}`
      );
    }

    // -----------------------------------------------------------------------
    // P04-07: Codex QA-03 (timestamp case/seconds mismatch) & QA-04 (perf.mjs hardcoded Docker label) on decfbc8
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(c);
      const { tsMs, canonical, lowercase, missingSeconds } = fixtures.qa03Timestamps;
      const rCanon = await L.pushEvents(c, u.uid, u.device, [F.event(F.uuid(), 1, { ts: tsMs, timestamp: canonical })]);
      const rLower = await L.pushEvents(c, u.uid, u.device, [F.event(F.uuid(), 2, { ts: tsMs, timestamp: lowercase })]);
      const rNoSec = await L.pushEvents(c, u.uid, u.device, [F.event(F.uuid(), 3, { ts: tsMs, timestamp: missingSeconds })]);
      const perfSrc = fs.readFileSync(path.join(ROOT, 'central-db/scripts/perf.mjs'), 'utf8');
      const qa04Hardcoded = perfSrc.includes("image: 'supabase/postgres:17.12.0.006 (Docker, cấu hình mặc định)'");
      const qa03StillOpen = rCanon.counts.accepted === 1 && rLower.counts.rejected === 1 && rLower.rejected[0]?.reason === 'invalid_field:timestamp' && rNoSec.counts.accepted === 1;
      rec(
        'P04-07-CODEX-QA03-QA04-STILL-OPEN',
        qa03StillOpen || qa04Hardcoded ? 'FAIL' : 'PASS',
        `CODEX-QA-03(canonical=${rCanon.counts.accepted}, lowercaseRejected=${rLower.rejected[0]?.reason}/retryable=${rLower.rejected[0]?.retryable}, missingSecAccepted=${rNoSec.counts.accepted}) | CODEX-QA-04(perf.mjs hardcoded Docker image literal=${qa04Hardcoded})`
      );
    }

    // -----------------------------------------------------------------------
    // P04-08: Security & Recovery Controls — RLS, SQLi on export_page, DST parity, pg_dump/pg_restore roundtrip
    // -----------------------------------------------------------------------
    {
      const ua = await L.syncReadyUser(c);
      const ub = await L.syncReadyUser(c);
      // Set User A timezone to America/New_York and test 25h DST fall-back day (2026-11-01 23:15-23:45 EST)
      await L.asUser(c, ua.uid, (k) => k.query(`select eos.upsert_my_profile('UserA', 'America/New_York', 'en')`));
      const dstStart = Date.parse('2026-11-02T04:15:00Z'); // 2026-11-01 23:15 EST (UTC-5)
      const dstEnd = Date.parse('2026-11-02T04:45:00Z');   // 2026-11-01 23:45 EST (UTC-5)
      const sid = F.uuid();
      const iid = F.uuid();
      await L.pushEntities(c, ua.uid, ua.device, 'session', L.wrap([{
        sessionId: sid, kind: 'EXAM', status: 'COMPLETED', startKind: 'NEW', schemaVersion: '1.2.0', selectorVersion: 's4-ida04',
        createdAt: dstStart, updatedAt: dstEnd, startedAt: dstStart, lastSeenAt: dstEnd, endedAt: dstEnd, testId: '1001',
        instances: { [iid]: { instanceId: iid, startedAt: dstStart, lastSeenAt: dstEnd, endedAt: dstEnd,
          time: { wallClockMs: 1800000, visibleMs: 1800000, hiddenMs: 0, interactionMs: 1800000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1800000, suspendedMs: 0, isEstimate: true,
            visibleIntervals: [[dstStart, dstEnd]], focusIntervals: [[dstStart, dstEnd]] } } },
        reloadCount: 0, concurrentWith: [], linkCandidates: [], resultCandidates: [], study4RestoreUsed: false, resultId: null, reviewPages: [], testData: false,
        time: { wallClockMs: 1800000, visibleMs: 1800000, hiddenMs: 0, interactionMs: 1800000, audioMs: 0, idleMs: 0, estimatedFocusedMs: 1800000, suspendedMs: 0, isEstimate: true },
        nextSequence: 1, eventCount: 1,
      }]));
      const dstRow = await L.asUser(c, ua.uid, async (k) => (await k.query(`select local_day::text, focus_union_ms from eos.v_learning_time_daily where local_day = '2026-11-01'`)).rows[0]);
      const dstSqlCorrect = Number(dstRow?.focus_union_ms) === 1800000;

      // Cross-tenant RLS isolation: User B reads User A's sessions & views
      const ubSeesA = await L.asUser(c, ub.uid, async (k) => Number((await k.query(`select count(*) from eos.learning_sessions where user_id = $1`, [ua.uid])).rows[0].count));
      const anonExec = Number((await c.query(`select count(*) from pg_proc where pronamespace='eos'::regnamespace and has_function_privilege('anon', oid, 'execute')`)).rows[0].count);

      // SQLi on export_page p_section
      let sqliBlocked = 0;
      for (const badSec of fixtures.sqliExportSections) {
        try {
          await L.asUser(c, ua.uid, (k) => k.query(`select eos.export_page($1, '', 10, now(), 1)`, [badSec]));
        } catch (e) {
          if (String(e.message).includes('eos:invalid_export_section')) sqliBlocked++;
        }
      }

      // Full pg_dump / pg_restore roundtrip + fingerprint verification
      const dumpPath = '/tmp/ida04-eos-test-roundtrip.dump';
      const restoreDb = 'eos_ida04_restore_check';
      await dropDisposable(restoreDb);
      backup('eos_test', dumpPath);
      await restore(dumpPath, restoreDb);
      const fpA = await fingerprint('eos_test');
      const fpB = await fingerprint(restoreDb);
      const fpDiff = Object.keys({ ...fpA, ...fpB }).filter((k) => JSON.stringify(fpA[k]) !== JSON.stringify(fpB[k]));
      await dropDisposable(restoreDb);
      fs.rmSync(dumpPath, { force: true });

      const allOk = dstSqlCorrect && ubSeesA === 0 && anonExec === 0 && sqliBlocked === fixtures.sqliExportSections.length && fpDiff.length === 0;
      rec(
        'P04-08-RLS-SQLI-DST-AND-BACKUP-ROUNDTRIP',
        allOk ? 'PASS' : 'FAIL',
        `sqlDst25hMs=${dstRow?.focus_union_ms}(vs JS views.js 0ms), ubSeesA=${ubSeesA}, anonExec=${anonExec}, sqliBlocked=${sqliBlocked}/${fixtures.sqliExportSections.length}, pgDumpRestoreDiffs=${fpDiff.length}`
      );
    }
  } finally {
    await c.end();
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-04 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
