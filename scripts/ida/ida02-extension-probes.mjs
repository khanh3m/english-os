// IDA-02 Adversarial Probe Suite: Phase 2 (b14868e) & Phase 2.1 (6762ad2) vs Latest (decfbc8)
// Tests MV3 Service Worker access control, Db onversionchange wedge, StorageService RMW race,
// QA-02 scrubSensitive bypasses, EventQueue Date RangeError, deepMerge, SidePanel XSS, SW restart durability.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const NODE_MODS = process.env.IDA_LAC_NODE_MODULES || path.resolve(ROOT, '../qa-wp1/lac-copilot/node_modules');
const scratchBase = path.resolve(ROOT, '..');
const { JSDOM } = createRequire(path.join(NODE_MODS, 'jsdom/package.json'))('jsdom');
const { IDBFactory } = createRequire(path.join(NODE_MODS, 'fake-indexeddb/package.json'))('fake-indexeddb');

const extReq = createRequire(path.join(ROOT, 'lac-copilot/package.json'));
const C = extReq('./extension/src/shared/constants.js');
const U = extReq('./extension/src/shared/util.js');
const Db = extReq('./extension/src/background/db.js');
const StorageService = extReq('./extension/src/background/storageService.js');
const EventQueue = extReq('./extension/src/background/eventQueue.js');
const Diagnostics = extReq('./extension/src/background/diagnostics.js');

// Load harness from qa-wp1 (has node_modules) for latest decfbc8 SW simulation
const qaHarness = createRequire(path.join(ROOT, '../qa-wp1/lac-copilot/package.json'))('./tests/helpers/harness.js');

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

async function testRouterExfilOnCommit(commitSha, label) {
  const wt = path.join(scratchBase, `ida02-wt-${commitSha.slice(0, 7)}`);
  try {
    execFileSync('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt], { stdio: 'ignore' });
  } catch (_) {}
  fs.rmSync(wt, { recursive: true, force: true });
  execFileSync('git', ['-C', ROOT, 'worktree', 'add', '--detach', wt, commitSha], { stdio: 'ignore' });
  try {
    fs.symlinkSync(NODE_MODS, path.join(wt, 'lac-copilot/node_modules'));
    const h = createRequire(path.join(wt, 'lac-copilot/package.json'))('./tests/helpers/harness.js');
    const b = new h.Browser();
    b.startServiceWorker();
    await h.sleep(40);
    await b.consent();
    const extId = 'lacmockextensionidaaaaaaaaaaaaaaa';
    const tabSender = { id: extId, tab: { id: 77 }, url: 'https://study4.com/tests/900001/practice/' };
    const expRes = await b._toServiceWorker({ type: 'LAC_EXPORT' }, tabSender);
    const diagRes = await b._toServiceWorker({ type: 'LAC_GET_DIAGNOSTICS' }, tabSender);
    const ovRes = await b._toServiceWorker({ type: 'LAC_GET_OVERVIEW' }, tabSender);
    const clearRes = await b._toServiceWorker({ type: 'LAC_CLEAR_ALL' }, tabSender);
    return { label, exportOk: !!expRes?.ok, diagOk: !!diagRes?.ok, overviewOk: !!ovRes?.ok, clearOk: !!clearRes?.ok, exportErr: expRes?.error || null };
  } finally {
    execFileSync('git', ['-C', ROOT, 'worktree', 'remove', '--force', wt], { stdio: 'ignore' });
  }
}

async function run() {
  // -------------------------------------------------------------------------
  // P02-01: Content Script Privilege Escalation (b14868e & 6762ad2 vs decfbc8)
  // -------------------------------------------------------------------------
  const r010 = await testRouterExfilOnCommit('b14868eedd0b6af857f1c7f3bbc40f201bb7e817', 'v0.1.0@b14868e');
  const r011 = await testRouterExfilOnCommit('6762ad262e90abb77701610e79df344a76974b21', 'v0.1.1@6762ad2');
  const bLatest = new qaHarness.Browser();
  bLatest.startServiceWorker();
  await qaHarness.sleep(40);
  await bLatest.consent();
  const extIdLatest = 'lacmockextensionidaaaaaaaaaaaaaaa';
  const tabSenderLatest = { id: extIdLatest, tab: { id: 77 }, url: 'https://study4.com/tests/900001/practice/' };
  const latestExp = await bLatest._toServiceWorker({ type: 'LAC_EXPORT' }, tabSenderLatest);
  const latestDiag = await bLatest._toServiceWorker({ type: 'LAC_GET_DIAGNOSTICS' }, tabSenderLatest);
  const latestOv = await bLatest._toServiceWorker({ type: 'LAC_GET_OVERVIEW' }, tabSenderLatest);
  const latestPass = !latestExp?.ok && latestExp?.error === 'extension_only' && !latestDiag?.ok && !latestOv?.ok;
  const histBugConfirmed = r010.exportOk && r011.exportOk;
  rec(
    'P02-01-CONTENT-ROUTER-EXFIL',
    latestPass && histBugConfirmed ? 'FAIL' : latestPass ? 'PASS' : 'FAIL',
    `HISTORICAL_FIXED: v0.1.0(exportOk=${r010.exportOk},diagOk=${r010.diagOk},ovOk=${r010.overviewOk},clearOk=${r010.clearOk}) | v0.1.1(exportOk=${r011.exportOk},diagOk=${r011.diagOk},ovOk=${r011.overviewOk},clearOk=${r011.clearOk}) | decfbc8(exportErr=${latestExp?.error},diagErr=${latestDiag?.error},ovErr=${latestOv?.error})`
  );

  // -------------------------------------------------------------------------
  // P02-02: Db.open() permanent InvalidStateError wedge after onversionchange
  // -------------------------------------------------------------------------
  const idbFactory = new IDBFactory();
  const db = new Db(idbFactory, 'ida02-versionchange-test');
  const handle = await db.open();
  await db.write([{ store: 'meta', type: 'put', value: { key: 'k1', v: 1 } }]);
  // Simulate Chrome firing versionchange (e.g. concurrent upgrade / deleteDatabase)
  if (typeof handle.onversionchange === 'function') handle.onversionchange({ oldVersion: 3, newVersion: 4 });
  let wedgeErr = null;
  try {
    await db.write([{ store: 'meta', type: 'put', value: { key: 'k2', v: 2 } }]);
  } catch (e) {
    wedgeErr = `${e.name}: ${e.message}`;
  }
  rec(
    'P02-02-DB-VERSIONCHANGE-WEDGE',
    wedgeErr ? 'FAIL' : 'PASS',
    wedgeErr ? `After onversionchange closed handle, Db._p remained cached -> permanent crash: ${wedgeErr}` : 'Db reopened cleanly'
  );

  // -------------------------------------------------------------------------
  // P02-03: StorageService.updateDiagnostics concurrent RMW lost-update race
  // -------------------------------------------------------------------------
  const slowMap = new Map();
  const asyncLocal = {
    async get(keys) {
      await new Promise((r) => setTimeout(r, 5));
      if (keys == null) return Object.fromEntries(slowMap);
      const arr = Array.isArray(keys) ? keys : [keys];
      const o = {};
      for (const k of arr) if (slowMap.has(k)) o[k] = U.deepClone(slowMap.get(k));
      return o;
    },
    async set(obj) {
      await new Promise((r) => setTimeout(r, 5));
      for (const [k, v] of Object.entries(obj)) slowMap.set(k, U.deepClone(v));
    },
    async remove(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) slowMap.delete(k);
    },
    async clear() {
      slowMap.clear();
    },
  };
  const stRace = new StorageService({ local: asyncLocal });
  const diagRace = new Diagnostics({ storage: stRace });
  await Promise.all(Array.from({ length: 10 }, (_, i) => diagRace.recordError(`src-${i}`, new Error(`err-${i}`))));
  const diagAfter = await stRace.getDiagnostics();
  const storedCount = (diagAfter.errors || []).length;
  rec(
    'P02-03-STORAGE-RMW-LOST-UPDATES',
    storedCount === 10 ? 'PASS' : 'FAIL',
    `10 concurrent diag.recordError() calls -> only ${storedCount}/10 persisted (lost ${10 - storedCount} updates due to missing mutex in StorageService.updateDiagnostics)`
  );

  // -------------------------------------------------------------------------
  // P02-04: Util.scrubSensitive() bypasses (QA-02 completeness audit)
  // -------------------------------------------------------------------------
  const sUnicodeEmail = U.scrubSensitive('Auth fail for nguyễn.khánh@example.vn');
  const sPassSpace = U.scrubSensitive('{"password": "my secret pass", "ok": false}');
  const sCustomHdr = U.scrubSensitive('x-api-key: sk_live_abc123; cookie: sessionid=xyz999');
  const scrubLeaks = [];
  if (sUnicodeEmail.includes('nguyễ')) scrubLeaks.push(`unicodeEmail->"${sUnicodeEmail}"`);
  if (sPassSpace.includes('secret pass')) scrubLeaks.push(`spacePassword->"${sPassSpace}"`);
  if (sCustomHdr.includes('sk_live_abc123') || sCustomHdr.includes('xyz999')) scrubLeaks.push(`customHeader->"${sCustomHdr}"`);
  rec('P02-04-SCRUB-SENSITIVE-BYPASSES', scrubLeaks.length === 0 ? 'PASS' : 'FAIL', scrubLeaks.join(' | ') || 'all sensitive inputs scrubbed');

  // -------------------------------------------------------------------------
  // P02-05: EventQueue.build() finite out-of-range ts -> RangeError crash
  // -------------------------------------------------------------------------
  const eq = new EventQueue({ db: new Db(new IDBFactory(), 'ida02-eq-test') });
  let p05Err = null;
  try {
    eq.build(
      { eventId: U.uuid(), eventType: C.EventType.QUESTION_ANSWERED, ts: 1e16, payload: {} },
      { sessionId: U.uuid(), sequence: 1, globalSeq: 1 }
    );
  } catch (e) {
    p05Err = `${e.name}: ${e.message}`;
  }
  rec('P02-05-EVENTQUEUE-TS-RANGEERROR', p05Err ? 'FAIL' : 'PASS', p05Err || 'out-of-range ts clamped/fallback safely');

  // -------------------------------------------------------------------------
  // P02-06: Util.deepMerge prototype pollution / key safety
  // -------------------------------------------------------------------------
  const maliciousPatch = JSON.parse('{"__proto__":{"idaPolluted":true},"features":{"aiAssist":true}}');
  const merged = U.deepMerge({ features: { aiAssist: false } }, maliciousPatch);
  const mergedProtoPolluted = Object.getPrototypeOf(merged)?.idaPolluted === true;
  const protoPolluted = ({}).idaPolluted === true || mergedProtoPolluted || Object.prototype.hasOwnProperty.call(merged, '__proto__');
  // Also test StorageService.updateSettings enforces aiAssist=false
  const stSet = new StorageService();
  const sNext = await stSet.updateSettings(maliciousPatch);
  rec(
    'P02-06-DEEPMERGE-PROTO-SAFETY',
    !protoPolluted && sNext.features.aiAssist === false ? 'PASS' : 'FAIL',
    `globalPolluted=${({}).idaPolluted === true}, mergedProtoPolluted=${mergedProtoPolluted}, aiAssistForcedFalse=${sNext.features.aiAssist === false}`
  );

  // -------------------------------------------------------------------------
  // P02-07: Side Panel UI.el XSS Resistance Probe
  // -------------------------------------------------------------------------
  const spDom = new JSDOM('<!doctype html><html><body><div id="root"></div><div id="toast"></div></body></html>');
  globalThis.document = spDom.window.document;
  globalThis.Node = spDom.window.Node;
  extReq('./extension/src/sidepanel/ui.js');
  const UI = globalThis.LAC.UI;
  const xssPayload = '<img src=x onerror="window.__XSS=1"><script>window.__XSS=2</script>';
  const node = UI.el('div', {}, UI.el('h2', { text: xssPayload }), UI.el('p', {}, xssPayload));
  spDom.window.document.getElementById('root').appendChild(node);
  const imgCount = spDom.window.document.querySelectorAll('img, script').length;
  rec('P02-07-SIDEPANEL-UI-XSS', imgCount === 0 ? 'PASS' : 'FAIL', `rendered img/script elements=${imgCount}, textContent preserved safely`);

  // -------------------------------------------------------------------------
  // P02-08: Service Worker Inflight Recovery + ClearAll Epoch Isolation
  // -------------------------------------------------------------------------
  const dbDur = new Db(new IDBFactory(), 'ida02-dur-test');
  const eqDur = new EventQueue({ db: dbDur, now: () => 2000000 });
  const sid = U.uuid();
  const e1 = eqDur.build({ eventId: U.uuid(), eventType: C.EventType.QUESTION_ANSWERED, ts: 1700000000000, payload: {} }, { sessionId: sid, sequence: 1, globalSeq: 1, selectorVersion: 's4-test' });
  await dbDur.write([{ store: 'events', type: 'put', value: e1 }]);
  await eqDur.markInflight([e1.eventId], 'att-1');
  // Simulate SW killed and restarted 3 minutes later
  const eqRestart = new EventQueue({ db: dbDur, now: () => 2000000 + 180000 });
  const recovered = await eqRestart.recoverInflight(120000);
  const afterRec = await eqRestart.get(e1.eventId);
  rec(
    'P02-08-SW-INFLIGHT-RECOVERY',
    recovered === 1 && afterRec?.syncStatus === C.SyncStatus.PENDING ? 'PASS' : 'FAIL',
    `recovered=${recovered}, syncStatus=${afterRec?.syncStatus}`
  );

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-02 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
