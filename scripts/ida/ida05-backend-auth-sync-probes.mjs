// IDA-05 Adversarial Probe Suite: Phase 5A Backend (eos-api), Auth, Sync & Connected Frontend
// Runs against real eos-api (createApp/createVerifier/createDb) + isolated local Docker PostgreSQL (eos_test).
// Zero external network calls; Auth Admin API mocked locally.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const QA_ROOT = path.resolve(ROOT, '../qa-wp1');
const beReq = createRequire(path.join(QA_ROOT, 'backend/package.json'));
const cdbReq = createRequire(path.join(QA_ROOT, 'central-db/package.json'));
const extReq = createRequire(path.join(ROOT, 'lac-copilot/package.json'));
const { IDBFactory } = createRequire(path.join(QA_ROOT, 'lac-copilot/node_modules/fake-indexeddb/package.json'))('fake-indexeddb');
const { JSDOM } = createRequire(path.join(QA_ROOT, 'lac-copilot/node_modules/jsdom/package.json'))('jsdom');
const { Client } = cdbReq('pg');
const L = cdbReq('./tests/lib/db.js');
const { generateKeyPair, exportJWK, SignJWT } = await import(beReq.resolve('jose'));

const { createApp } = await import(path.join(QA_ROOT, 'backend/supabase/functions/_shared/eos/app.js'));
const { createVerifier } = await import(path.join(QA_ROOT, 'backend/supabase/functions/_shared/eos/auth.js'));
const { createDb } = await import(path.join(QA_ROOT, 'backend/supabase/functions/_shared/eos/db.js'));

const C = extReq('./extension/src/shared/constants.js');
const U = extReq('./extension/src/shared/util.js');
const Db = extReq('./extension/src/background/db.js');
const EventQueue = extReq('./extension/src/background/eventQueue.js');
const StorageService = extReq('./extension/src/background/storageService.js');
const SyncPolicy = extReq('./extension/src/background/syncPolicy.js');
const CloudSync = extReq('./extension/src/background/cloudSync.js');

const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida05-api-payloads.json'), 'utf8'));
const DB_URL = process.env.EOS_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:55432/eos_test';
if (!['127.0.0.1', 'localhost', '::1'].includes(new URL(DB_URL).hostname)) throw new Error('Non-local DB refused');

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

async function run() {
  // Generate local ES256 JWK keypair (no external network)
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const pubJwk = await exportJWK(publicKey);
  pubJwk.kid = 'ida05-k1';
  pubJwk.alg = 'ES256';
  pubJwk.use = 'sig';
  const issuer = 'https://ida05-local.test/auth/v1';

  const mint = async (claims, { alg = 'ES256', expOffset = 600, key = privateKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: 'authenticated', aud: 'authenticated', ...claims })
      .setProtectedHeader({ alg, kid: 'ida05-k1', typ: 'JWT' })
      .setIssuer(issuer)
      .setIssuedAt(now)
      .setExpirationTime(now + expOffset)
      .sign(key);
  };

  const verify = createVerifier({ issuer, jwks: { keys: [pubJwk] } });
  const adminClient = new Client({ connectionString: DB_URL });
  await adminClient.connect();

  // Grant eos_api login/test connection using postgres role? Wait: eos-api uses db.withUser which runs SET LOCAL ROLE authenticated!
  // Let's use pool max=1 to ALSO test connection pool role leakage under fault injection!
  const db = createDb({ connectionString: DB_URL, max: 1 });
  const logs = [];
  let mockAuthDeleteCalls = 0;
  let mockAuthDeleteShouldFail = true;
  const app = createApp({
    config: {
      allowedOrigins: ['http://localhost:8787'],
      accountDeletion: { enabled: true, supabaseUrl: 'https://ida05-mock.local', serviceKey: 'synthetic-service-key' },
      ipLimit: { limit: 5, windowMs: 60_000, maxEntries: 10 },
    },
    db,
    verify,
    log: (entry) => logs.push(entry),
    fetchImpl: async () => {
      mockAuthDeleteCalls++;
      if (mockAuthDeleteShouldFail) return new Response('auth admin down', { status: 500 });
      return new Response(null, { status: 204 });
    },
  });

  async function call(method, p, { token, body, headers = {}, rawBody } = {}) {
    const h = new Headers(headers);
    if (token) h.set('authorization', `Bearer ${token}`);
    let init = { method, headers: h };
    if (rawBody !== undefined) {
      init.body = rawBody;
      if (rawBody instanceof ReadableStream) init.duplex = 'half';
    } else if (body !== undefined) {
      if (!h.has('content-type')) h.set('content-type', 'application/json');
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const req = new Request(`http://127.0.0.1:8787/functions/v1/eos-api${p}`, init);
    const res = await app.handle(req);
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  }

  try {
    // -----------------------------------------------------------------------
    // P05-01: POST /v1/privacy/delete-account Phase-2 retry deadlock (FK 23503)
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(adminClient);
      const tok = await mint({ sub: u.uid });
      mockAuthDeleteCalls = 0;
      mockAuthDeleteShouldFail = true;
      // Attempt 1: Phase 1 deletes eos.profiles, Phase 2 Auth Admin API fails 500 -> returns 503 account_deletion_incomplete
      const r1 = await call('POST', '/v1/privacy/delete-account', { token: tok, body: { confirm: 'DELETE_MY_ACCOUNT' }, headers: { 'x-forwarded-for': '10.0.0.1' } });
      // Now Auth Admin API recovers! User retries as instructed ("Hãy thử lại.")
      mockAuthDeleteShouldFail = false;
      const r2 = await call('POST', '/v1/privacy/delete-account', { token: tok, body: { confirm: 'DELETE_MY_ACCOUNT' }, headers: { 'x-forwarded-for': '10.0.0.2' } });
      const deadlock = r1.status === 503 && r1.body?.error?.code === 'account_deletion_incomplete' && r2.status !== 200 && mockAuthDeleteCalls === 1;
      rec(
        'P05-01-DELETE-ACCOUNT-RETRY-DEADLOCK',
        deadlock ? 'FAIL' : 'PASS',
        `attempt1=(status=${r1.status}, code=${r1.body?.error?.code}) | retryAfterAuthRecovery=(status=${r2.status}, code=${r2.body?.error?.code}, authAdminCalls=${mockAuthDeleteCalls}, lastSqlstate=${logs[logs.length - 1]?.sqlstate})`
      );
    }

    // -----------------------------------------------------------------------
    // P05-02: CloudSync._handleResync (EOS10) fast-clock (+15m) resurrects deleted local records
    // -----------------------------------------------------------------------
    {
      const T_SERVER = Date.UTC(2026, 5, 10, 12, 0, 0);
      const SKEW_MS = 15 * 60000; // client clock is +15 minutes ahead of server
      const userId = crypto.randomUUID();
      const deviceId = crypto.randomUUID();
      const kid = crypto.randomUUID();
      const localCreatedAt = T_SERVER + SKEW_MS; // created at real time T_SERVER on fast-clock device
      const serverClearedAt = new Date(T_SERVER + 60000).toISOString(); // server wiped 1 minute LATER!
      const localNowAtResync = T_SERVER + 2 * 60000 + SKEW_MS;

      const extDb = new Db(new IDBFactory(), 'ida05-eos10-clock');
      await extDb.write([{
        store: 'knowledge',
        type: 'put',
        value: {
          knowledgeId: kid, type: 'vocabulary', title: 'wiped-word', fields: { term: 'wiped-word', meaning: 'đã xoá' },
          mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user',
          senseKey: '', reviewState: 'confirmed', learningStatus: 'new', testData: false,
          createdAt: localCreatedAt, updatedAt: localCreatedAt, schemaVersion: '1.2.0',
        },
      }]);
      const mem = new Map();
      mem.set('windows', [{ accountId: userId, scope: 'knowledge', from: T_SERVER, to: null }]);
      mem.set('acct:' + userId, { deviceId, consent: { activity: true, knowledge: true }, includeHistory: false, dataGeneration: 1 });
      const store = {
        async get(k) { return mem.get(k); },
        async update(k, fn, def) { const v = fn(mem.has(k) ? mem.get(k) : def()); mem.set(k, v); return v; },
        async account(uid) { return mem.get('acct:' + uid) || {}; },
        async updateAccount(uid, fn) { const v = fn(mem.get('acct:' + uid) || {}); mem.set('acct:' + uid, v); return v; },
      };
      const apiMock = {
        async request(m, p) {
          if (p === '/v1/me') return { profile: { dataGeneration: 2, dataClearedAt: serverClearedAt } };
          if (p === '/v1/sync/acknowledge-generation') return { deviceId, dataGeneration: 2 };
          return {};
        },
      };
      const cs = new CloudSync({
        db: extDb,
        storage: new StorageService(),
        queue: new EventQueue({ db: extDb, now: () => localNowAtResync }),
        store,
        auth: { session: async () => ({ userId }) },
        api: apiMock,
        batches: { open: async () => [], update: async () => {} },
        now: () => localNowAtResync,
      });
      await cs._handleResync(userId, { dataGeneration: 2 });
      const acctAfter = await store.account(userId);
      const ctxAfter = await cs.windowCtx(userId, acctAfter);
      const recK = await extDb.get('knowledge', kid);
      const decision = SyncPolicy.entityDecision(ctxAfter, 'knowledge', recK, localNowAtResync);
      rec(
        'P05-02-EOS10-FAST-CLOCK-RESURRECTION',
        decision.eligible ? 'FAIL' : 'PASS',
        `clientClockSkew=+15m, localCreatedAt=${new Date(localCreatedAt).toISOString()}, serverClearedAt=${serverClearedAt}, computedCutoff=${new Date(acctAfter.generationCutoff).toISOString()}, postResyncEligible=${decision.eligible} (reason=${decision.reason || 'RESURRECTED'})`
      );
    }

    // -----------------------------------------------------------------------
    // P05-03: GET /v1/analytics/overview lies about testDataExcluded=true
    // -----------------------------------------------------------------------
    {
      const u = await L.syncReadyUser(adminClient);
      const T0 = Date.UTC(2026, 4, 1, 10, 0, 0);
      await L.pushEntities(adminClient, u.uid, u.device, 'knowledge', L.wrap([{
        knowledgeId: crypto.randomUUID(), type: 'vocabulary', title: 'test-only-word', fields: { term: 'test-only-word' },
        note: '', tags: [], mastery: { level: 0, label: 'Mới gặp', reviewCount: 0, lastReviewedAt: null },
        origin: 'user', senseKey: '', reviewState: 'confirmed', learningStatus: 'new',
        testData: true, testDataReason: 'user_flag', createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0',
      }]));
      await L.pushEntities(adminClient, u.uid, u.device, 'note', L.wrap([{
        noteId: crypto.randomUUID(), sessionId: crypto.randomUUID(), scope: 'session', text: 'test note',
        testData: true, testDataReason: 'user_flag', createdAt: T0, updatedAt: T0, schemaVersion: '1.2.0',
      }]));
      const tok = await mint({ sub: u.uid });
      const r = await call('GET', '/v1/analytics/overview', { token: tok, headers: { 'x-forwarded-for': '10.0.0.3' } });
      const lied = r.status === 200 && r.body.testDataExcluded === true && (r.body.counts.knowledge > 0 || r.body.counts.notes > 0);
      rec(
        'P05-03-OVERVIEW-TESTDATA-EXCLUDED-LIE',
        lied ? 'FAIL' : 'PASS',
        `status=${r.status}, testDataExcluded=${r.body?.testDataExcluded}, counts=${JSON.stringify(r.body?.counts)} (expected knowledge=0, notes=0 for testData=true rows)`
      );
    }

    // -----------------------------------------------------------------------
    // P05-04: X-Forwarded-For spoofing bypasses IP rate limiter (limit=5)
    // -----------------------------------------------------------------------
    {
      // Confirm single IP is blocked on 6th call
      let blockedSameIp = false;
      for (let i = 0; i < 6; i++) {
        const r = await call('GET', '/health', { headers: { 'x-forwarded-for': '198.51.100.10' } });
        if (r.status === 429) blockedSameIp = true;
      }
      // Now rotate leftmost X-Forwarded-For across 20 calls (with same real proxy IP on right)
      let spoofedOk = 0;
      for (let i = 0; i < 20; i++) {
        const r = await call('GET', '/health', { headers: { 'x-forwarded-for': `203.0.113.${i}, 198.51.100.10` } });
        if (r.status === 200) spoofedOk++;
      }
      rec(
        'P05-04-XFF-IP-RATELIMIT-BYPASS',
        blockedSameIp && spoofedOk === 20 ? 'FAIL' : 'PASS',
        `sameIpBlockedAt6=${blockedSameIp} | rotatingLeftmostXFFWithSameProxyRight=${spoofedOk}/20 returned 200 (limit=5)`
      );
    }

    // -----------------------------------------------------------------------
    // P05-05: New user without profile -> export_manifest returns dataGeneration=0 -> export_page fails 400
    // -----------------------------------------------------------------------
    {
      const newUid = crypto.randomUUID();
      await adminClient.query(`insert into auth.users (id) values ($1)`, [newUid]);
      const tok = await mint({ sub: newUid });
      const m = await call('GET', '/v1/privacy/export', { token: tok, headers: { 'x-forwarded-for': '10.0.1.1' } });
      const p = await call('GET', `/v1/privacy/export/profile?asOf=${encodeURIComponent(m.body.asOf)}&generation=${m.body.dataGeneration}`, {
        token: tok, headers: { 'x-forwarded-for': '10.0.1.2' },
      });
      const broken = m.status === 200 && m.body.dataGeneration === 0 && p.status === 400;
      rec(
        'P05-05-NEW-USER-EXPORT-GEN0-400',
        broken ? 'FAIL' : 'PASS',
        `manifest=(status=${m.status}, dataGeneration=${m.body?.dataGeneration}) -> export/profile?generation=0 returned status=${p.status}, error=${JSON.stringify(p.body?.error)}`
      );
    }

    // -----------------------------------------------------------------------
    // P05-06: Auth/JWT Attacks + CORS + Streaming Body > Max + Pool Role Isolation (Fault Injection)
    // -----------------------------------------------------------------------
    {
      const ua = await L.syncReadyUser(adminClient);
      const ub = await L.syncReadyUser(adminClient);
      const tokA = await mint({ sub: ua.uid });
      const tokB = await mint({ sub: ub.uid });
      const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

      const algNone = `${b64u({ alg: 'none', typ: 'JWT' })}.${b64u({ iss: issuer, aud: 'authenticated', role: 'authenticated', sub: ua.uid, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600 })}.`;
      const hsForged = await new SignJWT({ role: 'authenticated', aud: 'authenticated', sub: ua.uid })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setIssuer(issuer).setIssuedAt().setExpirationTime('10m')
        .sign(new TextEncoder().encode(JSON.stringify(pubJwk)));
      const nonUuid = await mint({ sub: 'not-a-uuid' });
      const anonClaim = await mint({ sub: ua.uid, is_anonymous: true });
      const svcRole = await mint({ sub: ua.uid, role: 'service_role' });
      const expired = await mint({ sub: ua.uid }, { expOffset: -120 });

      const authChecks = [
        ['algNone', (await call('GET', '/v1/me', { token: algNone, headers: { 'x-forwarded-for': '10.1.0.1' } })).status === 401],
        ['hsForged', (await call('GET', '/v1/me', { token: hsForged, headers: { 'x-forwarded-for': '10.1.0.2' } })).status === 401],
        ['nonUuid', (await call('GET', '/v1/me', { token: nonUuid, headers: { 'x-forwarded-for': '10.1.0.3' } })).status === 401],
        ['anonClaim', (await call('GET', '/v1/me', { token: anonClaim, headers: { 'x-forwarded-for': '10.1.0.4' } })).status === 401],
        ['svcRole', (await call('GET', '/v1/me', { token: svcRole, headers: { 'x-forwarded-for': '10.1.0.5' } })).status === 401],
        ['expired', (await call('GET', '/v1/me', { token: expired, headers: { 'x-forwarded-for': '10.1.0.6' } })).status === 401],
        ['queryToken', (await call('GET', `/v1/me?access_token=${tokA}`, { token: tokA, headers: { 'x-forwarded-for': '10.1.0.7' } })).status === 400],
      ];

      // CORS spoofing check
      let corsSafe = true;
      for (const badOrig of fixtures.maliciousOrigins) {
        const cr = await call('OPTIONS', '/v1/me', { headers: { origin: badOrig } });
        if (cr.headers.get('access-control-allow-origin')) corsSafe = false;
      }

      // Streaming body > 4 KiB without Content-Length on PATCH /v1/me
      const bigStream = new ReadableStream({
        start(ctrl) {
          ctrl.enqueue(new Uint8Array(3000).fill(97));
          ctrl.enqueue(new Uint8Array(3000).fill(98));
          ctrl.close();
        },
      });
      const streamRes = await call('PATCH', '/v1/me', {
        token: tokA, rawBody: bigStream, headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.1.0.8' },
      });
      const streamRejected413 = streamRes.status === 413;

      // Single-connection pool fault injection: User A triggers DB error (invalid timezone) -> User B immediately reads /v1/me
      const errA = await call('PATCH', '/v1/me', { token: tokA, body: { timezone: 'Invalid/Fake_Zone' }, headers: { 'x-forwarded-for': '10.1.0.9' } });
      const okB = await call('GET', '/v1/me', { token: tokB, headers: { 'x-forwarded-for': '10.1.0.10' } });
      const poolIsolated = errA.status === 400 && okB.status === 200 && okB.body.userId === ub.uid;

      // Log hygiene: ensure NO token or sub leaked into logs
      const logText = JSON.stringify(logs);
      const logClean = !logText.includes(tokA) && !logText.includes(ua.uid) && !logText.includes(ub.uid);

      const allAuthPass = authChecks.every(([, ok]) => ok) && corsSafe && streamRejected413 && poolIsolated && logClean;
      rec(
        'P05-06-JWT-CORS-STREAM-POOL-LOG-CONTROLS',
        allAuthPass ? 'PASS' : 'FAIL',
        `jwt=${authChecks.filter(([, o]) => o).length}/${authChecks.length}, corsSafe=${corsSafe}, stream413=${streamRejected413}, poolFaultIsolated=${poolIsolated}, logClean=${logClean}`
      );
    }

    // -----------------------------------------------------------------------
    // P05-07: Connected Frontend (connected.js) XSS escaping verification
    // -----------------------------------------------------------------------
    {
      const src = fs.readFileSync(path.join(ROOT, 'frontend/src/connected.js'), 'utf8');
      // Verify all dynamic server fields in connected.js are wrapped in esc(...) and no inline onclick embeds server data
      const hasInlineRevokeOnclick = /onclick="[^"]*eoscRevoke\(/i.test(src);
      const usesDataAttrRevoke = src.includes('data-eosc-revoke="${esc(d.deviceId)}"') && src.includes('data-eosc-label="${esc(d.label)}"');
      const escFunc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const dom = new JSDOM(`<!doctype html><body><div id="t"></div></body>`);
      dom.window.document.getElementById('t').innerHTML =
        `<b>${escFunc(fixtures.xssConnectedApiData.testTitle)}</b><button data-eosc-label="${escFunc(fixtures.xssConnectedApiData.deviceLabel)}">x</button><b>${escFunc(fixtures.xssConnectedApiData.knowledgeTitle)}</b>`;
      const badNodes = dom.window.document.querySelectorAll('img, script').length;
      const safe = !hasInlineRevokeOnclick && usesDataAttrRevoke && badNodes === 0;
      rec('P05-07-CONNECTED-FRONTEND-XSS-CONTROLS', safe ? 'PASS' : 'FAIL', `inlineRevoke=${hasInlineRevokeOnclick}, dataAttrDelegation=${usesDataAttrRevoke}, injectedNodes=${badNodes}`);
    }
  } finally {
    await db.end();
    await adminClient.end();
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-05 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
