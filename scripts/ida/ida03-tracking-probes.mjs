// IDA-03 Adversarial Probe Suite: Phase 3 (aad77aa v0.2.0) vs Latest (decfbc8 v0.4.0)
// Tests: flagTestData backup corruption, saveManualResult schema poisoning + maxKnownResultNum blocker,
// TimeAccumulator clock rollback, Views midnight/DST/testData inconsistencies, SUBMIT_PENDING tab-close leak,
// QA-01 date rollover + orphan reviewLog import, Migrations interrupt/resume, Compatibility degradation.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const NODE_MODS = process.env.IDA_LAC_NODE_MODULES || path.resolve(ROOT, '../qa-wp1/lac-copilot/node_modules');
const scratchBase = path.resolve(ROOT, '..');
const { IDBFactory } = createRequire(path.join(NODE_MODS, 'fake-indexeddb/package.json'))('fake-indexeddb');
const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida03-synthetic-data.json'), 'utf8'));

const extReq = createRequire(path.join(ROOT, 'lac-copilot/package.json'));
const C = extReq('./extension/src/shared/constants.js');
const U = extReq('./extension/src/shared/util.js');
const TimeAccumulator = extReq('./extension/src/shared/timeAccumulator.js');
const Compatibility = extReq('./extension/src/shared/compatibility.js');
const SchemaValidator = extReq('./extension/src/shared/schemaValidator.js');
const DataSchema = extReq('./extension/src/shared/dataSchema.js');
const Db = extReq('./extension/src/background/db.js');
const StorageService = extReq('./extension/src/background/storageService.js');
const EventQueue = extReq('./extension/src/background/eventQueue.js');
const SessionTracker = extReq('./extension/src/background/sessionTracker.js');
const Views = extReq('./extension/src/background/views.js');
const JsonExport = extReq('./extension/src/background/jsonExport.js');
const Migrations = extReq('./extension/src/background/migrations.js');

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

function makeStack(name, nowFn) {
  const db = new Db(new IDBFactory(), name);
  const queue = new EventQueue({ db, now: nowFn });
  const storage = new StorageService();
  const tracker = new SessionTracker({ db, queue, now: nowFn, selectorVersion: 's4-ida03' });
  return { db, queue, storage, tracker };
}

function runOnCommit(commitSha, fnScript) {
  const wt = path.join(scratchBase, `ida03-wt-${commitSha.slice(0, 7)}`);
  try {
    execFileSync('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt], { stdio: 'ignore' });
  } catch (_) {}
  fs.rmSync(wt, { recursive: true, force: true });
  execFileSync('git', ['-C', ROOT, 'worktree', 'add', '--detach', wt, commitSha], { stdio: 'ignore' });
  try {
    fs.symlinkSync(NODE_MODS, path.join(wt, 'lac-copilot/node_modules'));
    const out = execFileSync(process.execPath, ['-e', fnScript], {
      cwd: path.join(wt, 'lac-copilot'),
      encoding: 'utf8',
    });
    return JSON.parse(out.trim());
  } finally {
    execFileSync('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt], { stdio: 'ignore' });
  }
}

async function run() {
  const T0 = 1767225600000; // 2026-01-01T00:00:00Z

  // -------------------------------------------------------------------------
  // P03-01: flagTestData(true) -> buildBundle(includeTestData: false) -> importBundle() orphan_event crash
  // -------------------------------------------------------------------------
  {
    let t = T0;
    const { db, tracker } = makeStack('ida03-p01', () => t);
    const iid = U.uuid();
    await tracker.ingest(
      [
        {
          eventId: U.uuid(),
          eventType: C.EventType.PAGE_ENTERED,
          pageType: C.PageType.EXAM_PRACTICE,
          instanceId: iid,
          localSeq: 1,
          ts: t,
          testId: '1001',
          payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001', partIds: ['1'] } },
        },
      ],
      { tabId: 10, source: 'content' }
    );
    const [sess] = await db.getAll('sessions');
    t += 5000;
    await tracker.flagTestData({ sessionId: sess.sessionId, testData: true });
    const bundle = await JsonExport.buildBundle({ db, settings: null, selectorVersion: 's4-ida03', includeTestData: false, now: t });
    let importErr = null;
    try {
      const cleanDb = new Db(new IDBFactory(), 'ida03-p01-clean');
      await JsonExport.importBundle({ db: cleanDb, bundle });
    } catch (e) {
      importErr = `${e.code || e.name}: ${e.message}`;
    }
    // Also verify on aad77aa (Phase 3 v0.2.0)
    const hist = runOnCommit(
      'aad77aaefd78900c55e600394cb985e442800216',
      `
      const { IDBFactory } = require('fake-indexeddb');
      const C = require('./extension/src/shared/constants.js');
      const U = require('./extension/src/shared/util.js');
      const Db = require('./extension/src/background/db.js');
      const EventQueue = require('./extension/src/background/eventQueue.js');
      const SessionTracker = require('./extension/src/background/sessionTracker.js');
      const JsonExport = require('./extension/src/background/jsonExport.js');
      (async () => {
        let t = ${T0};
        const db = new Db(new IDBFactory(), 'hist-p01');
        const q = new EventQueue({ db, now: () => t });
        const tr = new SessionTracker({ db, queue: q, now: () => t, selectorVersion: 's4-ida03' });
        await tr.ingest([{ eventId: U.uuid(), eventType: C.EventType.PAGE_ENTERED, pageType: C.PageType.EXAM_PRACTICE, instanceId: U.uuid(), localSeq: 1, ts: t, testId: '1001', payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001', partIds: ['1'] } } }], { tabId: 10, source: 'content' });
        const [s] = await db.getAll('sessions');
        t += 5000;
        await tr.flagTestData({ sessionId: s.sessionId, testData: true });
        const b = await JsonExport.buildBundle({ db, settings: null, selectorVersion: 's4-ida03', includeTestData: false, now: t });
        let err = null;
        try { await JsonExport.importBundle({ db: new Db(new IDBFactory(), 'hist-p01-c'), bundle: b }); } catch (e) { err = e.code || e.message; }
        console.log(JSON.stringify({ sessions: b.data.sessions.length, events: b.data.events.length, err }));
      })();
      `
    );
    rec(
      'P03-01-FLAG-TESTDATA-ORPHAN-BACKUP',
      importErr ? 'FAIL' : 'PASS',
      `decfbc8: sessions=${bundle.data.sessions.length}, leakedEvents=${bundle.data.events.length}, importErr=${importErr} | aad77aa: sessions=${hist.sessions}, leakedEvents=${hist.events}, importErr=${hist.err}`
    );
  }

  // -------------------------------------------------------------------------
  // P03-02: saveManualResult(sessionId=null) poisons export schema + high resultId permanently blocks all lower submissions
  // -------------------------------------------------------------------------
  {
    let t = T0;
    const { db, tracker } = makeStack('ida03-p02', () => t);
    // Part A: saveManualResult without exam session -> testId = null on Result
    await tracker.saveManualResult({ sessionId: null, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } });
    const bundle = await JsonExport.buildBundle({ db, settings: null, selectorVersion: 's4-ida03', includeTestData: true, now: t });
    let valErr = null;
    try {
      JsonExport.validateBundle(bundle);
    } catch (e) {
      valErr = `${e.code}: ${(e.details || []).map((d) => `${d.path} ${d.message}`).slice(0, 2).join('; ')}`;
    }
    // Part B: Now attempt a legitimate exam submission with resultId='500001' (< 999999999)
    const iidExam = U.uuid();
    const iidRes = U.uuid();
    t += 10000;
    await tracker.ingest(
      [
        {
          eventId: U.uuid(),
          eventType: C.EventType.PAGE_ENTERED,
          pageType: C.PageType.EXAM_PRACTICE,
          instanceId: iidExam,
          localSeq: 1,
          ts: t,
          testId: '1001',
          payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001', partIds: ['1'] } },
        },
        {
          eventId: U.uuid(),
          eventType: C.EventType.SUBMIT_INTENT,
          instanceId: iidExam,
          localSeq: 2,
          ts: t + 1000,
          testId: '1001',
          payload: { intentId: 'int-1', answeredCount: 10 },
        },
        {
          eventId: U.uuid(),
          eventType: C.EventType.SUBMIT_NAVIGATION,
          instanceId: iidExam,
          localSeq: 3,
          ts: t + 2000,
          testId: '1001',
          payload: { intentId: 'int-1' },
        },
      ],
      { tabId: 10, source: 'content' }
    );
    await tracker.ingest(
      [
        {
          eventId: U.uuid(),
          eventType: C.EventType.PAGE_ENTERED,
          pageType: C.PageType.RESULT,
          instanceId: iidRes,
          localSeq: 1,
          ts: t + 4000,
          testId: '1001',
          resultId: '500001',
          payload: { navType: 'navigate', referrerFromExam: true, detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001' } },
        },
      ],
      { tabId: 10, source: 'content' }
    );
    const examSessions = (await db.getAll('sessions')).filter((s) => s.kind === C.SessionKind.EXAM);
    const res500001 = await db.get('results', '500001');
    const examStatus = examSessions[0]?.status;
    const blockedSubmission = examStatus !== C.SessionStatus.COMPLETED && (res500001?.candidateSessionIds || []).length === 0;
    rec(
      'P03-02-MANUAL-RESULT-POISON-AND-BLOCKER',
      valErr || blockedSubmission ? 'FAIL' : 'PASS',
      `schemaPoison=${valErr || 'none'} | realSubmitWithLowerResultId: examStatus=${examStatus}, resultOrigin=${res500001?.origin}, candidates=${(res500001?.candidateSessionIds || []).length}`
    );
  }

  // -------------------------------------------------------------------------
  // P03-03: TimeAccumulator backward clock rollback (-10m NTP jump)
  // -------------------------------------------------------------------------
  {
    const acc = new TimeAccumulator({ startTs: T0, visible: true });
    acc.interaction(T0 + 1000);
    acc.advance(T0 + 60000); // 60s normal study
    const before = acc.snapshot();
    // Simulate clock jump backwards by 10 minutes
    const tBack = T0 - 540000;
    acc.interaction(tBack); // <-- overwrites lastInteractionTs to T0 - 540000 while lastTs stays T0 + 60000!
    acc.advance(tBack + 60000);
    acc.interaction(tBack + 120000);
    acc.advance(tBack + 180000); // 3 minutes of real active study during backward clock!
    const duringBack = acc.snapshot();
    // Clock later moves forward past T0 + 60000 to T0 + 70000 (10s after original lastTs)
    acc.advance(T0 + 70000);
    const afterRecover = acc.snapshot();
    const lostDuringBackMs = 180000 - (duringBack.estimatedFocusedMs - before.estimatedFocusedMs);
    const interactionCorrupted = acc.lastInteractionTs < T0 && afterRecover.interactionMs === before.interactionMs;
    rec(
      'P03-03-TIMEACCUMULATOR-CLOCK-ROLLBACK',
      lostDuringBackMs > 0 || interactionCorrupted ? 'FAIL' : 'PASS',
      `beforeFocusedMs=${before.estimatedFocusedMs}, during3mRollbackDeltaMs=${duringBack.estimatedFocusedMs - before.estimatedFocusedMs} (lost=${lostDuringBackMs}ms), lastInteractionTsDraggedBack=${acc.lastInteractionTs < T0}, after10sRecoveryInteractionDeltaMs=${afterRecover.interactionMs - before.interactionMs}`
    );
  }

  // -------------------------------------------------------------------------
  // P03-04: Views.getOverview midnight-spanning contradiction, DST 25h drop, and testData knowledgeCount leak
  // -------------------------------------------------------------------------
  {
    // A + C: Midnight-spanning session + testData knowledgeCount
    const dToday = new Date(2026, 4, 10, 9, 0, 0, 0); // local 2026-05-10 09:00
    const midnight = new Date(2026, 4, 10, 0, 0, 0, 0).getTime();
    const startPrev = midnight - 15 * 60000; // 23:45 yesterday
    const endToday = midnight + 30 * 60000; // 00:30 today
    const { db, storage, queue } = makeStack('ida03-p04', () => dToday.getTime());
    await db.write([
      {
        store: 'sessions',
        type: 'put',
        value: {
          sessionId: U.uuid(),
          kind: C.SessionKind.EXAM,
          status: C.SessionStatus.COMPLETED,
          startKind: C.StartKind.NEW,
          schemaVersion: C.SCHEMA_VERSION,
          createdAt: startPrev,
          updatedAt: endToday,
          startedAt: startPrev,
          lastSeenAt: endToday,
          endedAt: endToday,
          testId: '1001',
          testData: false,
          nextSequence: 2,
          instances: {
            [U.uuid()]: {
              instanceId: U.uuid(),
              startedAt: startPrev,
              lastSeenAt: endToday,
              time: {
                wallClockMs: 45 * 60000,
                visibleMs: 45 * 60000,
                hiddenMs: 0,
                interactionMs: 45 * 60000,
                audioMs: 0,
                idleMs: 0,
                estimatedFocusedMs: 45 * 60000,
                suspendedMs: 0,
                focusIntervals: [[startPrev, endToday]],
                visibleIntervals: [[startPrev, endToday]],
                intervalsApproximate: false,
              },
            },
          },
          time: { visibleMs: 45 * 60000, estimatedFocusedMs: 45 * 60000, audioMs: 0 },
        },
      },
      { store: 'knowledge', type: 'put', value: { knowledgeId: U.uuid(), type: 'vocabulary', title: 'real', fields: { term: 'real' }, mastery: { level: 0 }, testData: false, createdAt: midnight, updatedAt: midnight } },
      { store: 'knowledge', type: 'put', value: { knowledgeId: U.uuid(), type: 'vocabulary', title: 'td1', fields: { term: 'td1' }, mastery: { level: 0 }, testData: true, createdAt: midnight, updatedAt: midnight } },
    ]);
    const ov = await Views.getOverview({ db, storage, queue, now: dToday.getTime() });
    const midnightMismatch = ov.today.sessions === 0 && ov.today.sessionSumFocusedMs === 0 && ov.today.uniqueFocusedMs === 30 * 60000;
    const knowledgeLeaksTestData = ov.knowledgeCount === 2;

    // B: DST 25-hour fall-back day (2026-11-01 in America/New_York)
    const dstOut = execFileSync(
      process.execPath,
      [
        '-e',
        `
        const Views = require('./extension/src/background/views.js');
        require('./extension/src/shared/timeAccumulator.js');
        // 2026-11-01 in America/New_York is a 25-hour fall-back day (DST ends 02:00 EDT -> 01:00 EST)
        const now = new Date(2026, 10, 1, 23, 50, 0, 0).getTime();
        const sStart = new Date(2026, 10, 1, 23, 15, 0, 0).getTime();
        const sEnd = new Date(2026, 10, 1, 23, 45, 0, 0).getTime();
        const lt = Views.learningTime([{ startedAt: sStart, lastSeenAt: sEnd, instances: { a: { time: { focusIntervals: [[sStart, sEnd]], visibleIntervals: [[sStart, sEnd]] } } } }], now);
        console.log(JSON.stringify({ uniqueFocusedMs: lt.uniqueFocusedMs, actualDurationMs: sEnd - sStart }));
        `,
      ],
      { cwd: path.join(ROOT, 'lac-copilot'), env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' }
    );
    const dst = JSON.parse(dstOut.trim());
    const dstDropped = dst.uniqueFocusedMs === 0 && dst.actualDurationMs === 1800000;
    rec(
      'P03-04-VIEWS-MIDNIGHT-DST-TESTDATA',
      midnightMismatch || knowledgeLeaksTestData || dstDropped ? 'FAIL' : 'PASS',
      `midnightContradiction=(sessions=${ov.today.sessions},sumFocusedMs=${ov.today.sessionSumFocusedMs},uniqueFocusedMs=${ov.today.uniqueFocusedMs}) | dst25hFallBack=(countedMs=${dst.uniqueFocusedMs}/actualMs=${dst.actualDurationMs}) | knowledgeCountIncludesTestData=${ov.knowledgeCount} (expected 1 real)`
    );
  }

  // -------------------------------------------------------------------------
  // P03-05: SUBMIT_PENDING ignored by onTabRemoved() and same-tab _enterExam()
  // -------------------------------------------------------------------------
  {
    let t = T0;
    const { db, tracker } = makeStack('ida03-p05', () => t);
    const iid1 = U.uuid();
    await tracker.ingest(
      [
        {
          eventId: U.uuid(),
          eventType: C.EventType.PAGE_ENTERED,
          pageType: C.PageType.EXAM_PRACTICE,
          instanceId: iid1,
          localSeq: 1,
          ts: t,
          testId: '1001',
          payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001', partIds: ['1'] } },
        },
        {
          eventId: U.uuid(),
          eventType: C.EventType.SUBMIT_INTENT,
          instanceId: iid1,
          localSeq: 2,
          ts: t + 1000,
          testId: '1001',
          payload: { intentId: 'int-1' },
        },
      ],
      { tabId: 42, source: 'content' }
    );
    t += 5000;
    await tracker.onTabRemoved(42);
    const [sAfterClose] = await db.getAll('sessions');
    const stuckOnClose = sAfterClose.status === C.SessionStatus.SUBMIT_PENDING && sAfterClose.instances[iid1].endedAt === null;

    // Also test same-tab new exam superseding SUBMIT_PENDING
    const iid2 = U.uuid();
    await tracker.ingest(
      [
        {
          eventId: U.uuid(),
          eventType: C.EventType.PAGE_ENTERED,
          pageType: C.PageType.EXAM_PRACTICE,
          instanceId: iid2,
          localSeq: 1,
          ts: t + 2000,
          testId: '1001',
          payload: { navType: 'navigate', detection: { mode: 'PRACTICE', testTitle: 'TOEIC Test 1001', partIds: ['1'] } },
        },
      ],
      { tabId: 42, source: 'content' }
    );
    const s1AfterSupersede = await db.get('sessions', sAfterClose.sessionId);
    const stuckOnSupersede = s1AfterSupersede.status === C.SessionStatus.SUBMIT_PENDING;
    rec(
      'P03-05-SUBMIT-PENDING-ORPHAN-STATE',
      stuckOnClose || stuckOnSupersede ? 'FAIL' : 'PASS',
      `afterTabRemoved(42): status=${sAfterClose.status}, instEndedAt=${sAfterClose.instances[iid1].endedAt} | afterSameTabNewExam: s1Status=${s1AfterSupersede.status}`
    );
  }

  // -------------------------------------------------------------------------
  // P03-06: QA-01 date rollover (aad77aa vs decfbc8) + orphan reviewLog import on decfbc8
  // -------------------------------------------------------------------------
  {
    const vLatest = new SchemaValidator({ type: 'string', format: 'date-time' });
    const latestResults = fixtures.qa01DateCases.map((c) => ({ val: c.value, ok: vLatest.validate(c.value).valid === c.shouldBeValid }));
    const qa01LatestOk = latestResults.every((x) => x.ok);

    const histQa01 = runOnCommit(
      'aad77aaefd78900c55e600394cb985e442800216',
      `
      const V = require('./extension/src/shared/schemaValidator.js');
      const v = new V({ type: 'string', format: 'date-time' });
      console.log(JSON.stringify({
        feb30Valid: v.validate('2026-02-30T10:00:00.000Z').valid,
        feb29NonLeapValid: v.validate('2025-02-29T10:00:00.000Z').valid,
        leap2024Valid: v.validate('2024-02-29T10:00:00.000Z').valid
      }));
      `
    );

    // Part B: Orphan reviewLog import on decfbc8
    const { db } = makeStack('ida03-p06', () => T0);
    const orphanBundle = {
      format: 'lac-copilot-export',
      schemaVersion: C.SCHEMA_VERSION,
      extensionVersion: C.EXTENSION_VERSION,
      selectorVersion: 's4-ida03',
      exportedAt: new Date(T0).toISOString(),
      exportPurpose: 'test_and_backup',
      includesTestData: true,
      settings: null,
      counts: { sessions: 0, events: 0, results: 0, notes: 0, reviewItems: 0, knowledge: 0, reviewLog: 1 },
      data: {
        sessions: [],
        events: [],
        results: [],
        notes: [],
        reviewItems: [],
        knowledge: [],
        reviewLog: [
          {
            reviewId: U.uuid(),
            knowledgeId: U.uuid(), // DOES NOT EXIST in bundle or DB!
            kind: 'graded',
            grade: 'good',
            status: null,
            reviewedAt: T0,
            installId: U.uuid(),
            clientSeq: 1,
            effectiveAt: T0,
            clockSkew: false,
            schemaVersion: C.SCHEMA_VERSION,
            createdAt: T0,
            testData: false,
          },
        ],
      },
    };
    const impCounts = await JsonExport.importBundle({ db, bundle: orphanBundle });
    const storedLogs = await db.getAll('reviewLog');
    rec(
      'P03-06-QA01-AND-ORPHAN-REVIEWLOG',
      storedLogs.length > 0 || !qa01LatestOk ? 'FAIL' : 'PASS',
      `QA-01(aad77aa feb30=${histQa01.feb30Valid}, nonLeapFeb29=${histQa01.feb29NonLeapValid} -> decfbc8 all5CasesPass=${qa01LatestOk}) | decfbc8 orphanReviewLogAccepted=${storedLogs.length} (counts.reviewLog=${impCounts.reviewLog})`
    );
  }

  // -------------------------------------------------------------------------
  // P03-07: Migrations.run() interrupt (maxBatches=1) + resume + idempotency
  // -------------------------------------------------------------------------
  {
    const db = new Db(new IDBFactory(), 'ida03-p07');
    const ops = [];
    for (let i = 0; i < 6; i++) {
      ops.push({
        store: 'sessions',
        type: 'put',
        value: {
          sessionId: U.uuid(),
          kind: C.SessionKind.EXAM,
          status: C.SessionStatus.COMPLETED,
          startKind: C.StartKind.NEW,
          schemaVersion: '1.0.0',
          createdAt: T0 + i,
          updatedAt: T0 + i,
          startedAt: T0 + i,
          lastSeenAt: T0 + i,
          testId: '1001',
          testTitle: 'TOEIC Test ' + i,
          mode: 'PRACTICE',
          layout: '',
          testData: false,
          time: TimeAccumulator.sum([]),
          nextSequence: 1,
        },
      });
    }
    ops.push({
      store: 'knowledge',
      type: 'put',
      value: {
        knowledgeId: U.uuid(),
        type: 'vocabulary',
        title: 'acquire',
        fields: { term: 'acquire', meaning: 'đạt được' },
        mastery: { level: 1 },
        createdAt: T0,
        updatedAt: T0,
        schemaVersion: '1.2.0',
      },
    });
    await db.write(ops);
    const mig = new Migrations({ db, now: () => T0 + 10000 });
    const r1 = await mig.run({ batchSize: 2, maxBatches: 1 }); // interrupted mid-way after 2 of 6 sessions
    const stMid = await mig.state();
    const r2 = await mig.run({ batchSize: 2 }); // resumed to completion
    const r3 = await mig.run({ batchSize: 2 }); // idempotent re-run
    const allSess = await db.getAll('sessions');
    const allKnow = await db.getAll('knowledge');
    const allMigrated =
      allSess.every((s) => s.compat && s.compat.source === 'migration' && s.schemaVersion === '1.0.0') &&
      allKnow.every((k) => k.reviewState === 'confirmed' && k.senseKey === '' && k.learningStatus === 'new');
    const ok = !r1.done && r1.migrated === 2 && !!stMid.running?.cursor && r2.done && r3.done && r3.ran.length === 0 && !r2.error && allMigrated;
    rec(
      'P03-07-MIGRATIONS-INTERRUPT-RESUME',
      ok ? 'PASS' : 'FAIL',
      `r1(done=${r1.done},migrated=${r1.migrated},cursorSaved=${!!stMid.running?.cursor}), r2(done=${r2.done},migrated=${r2.migrated}), r3(ran=${r3.ran.length}), allMigrated=${allMigrated}`
    );
  }

  // -------------------------------------------------------------------------
  // P03-08: Compatibility graceful degradation on IELTS / TOEIC v2 / ambiguous titles
  // -------------------------------------------------------------------------
  {
    const fails = [];
    for (const tc of fixtures.compatibilityCases) {
      const res = Compatibility.assess(tc.det, {});
      if (tc.expectedFamily && res.examFamily !== tc.expectedFamily) fails.push(`${tc.id}:family=${res.examFamily}`);
      if (tc.expectedPageState && res.pageState !== tc.expectedPageState) fails.push(`${tc.id}:pageState=${res.pageState}`);
      if (tc.expectedSupport && res.supportLevel !== tc.expectedSupport) fails.push(`${tc.id}:support=${res.supportLevel}`);
      if (tc.expectProgressOff && res.capabilities.progressCount?.available !== false) fails.push(`${tc.id}:progressCountNotOff`);
      if (res.capabilities.scaledScore && res.capabilities.scaledScore.available !== false) fails.push(`${tc.id}:scaledScoreOn`);
    }
    rec('P03-08-COMPATIBILITY-DEGRADATION', fails.length === 0 ? 'PASS' : 'FAIL', fails.length ? fails.join(' | ') : 'all 3 non-TOEIC/v2/ambiguous cases degraded safely');
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-03 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
