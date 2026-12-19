// IDA-06 Adversarial Probe Suite: Phase 5B Cloud Integration, TLS, serve-frontend, Deploy Guardrails & Checksums
// 100% local & offline — NEVER contacts remote Supabase or STUDY4.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const QA_ROOT = path.resolve(ROOT, '../qa-wp1');
const beReq = createRequire(path.join(QA_ROOT, 'backend/package.json'));
const cdbReq = createRequire(path.join(QA_ROOT, 'central-db/package.json'));
const pgParse = beReq('pg-connection-string').parse;
const { Client } = cdbReq('pg');

const { connectionConfig, normalizePem } = await import(path.join(QA_ROOT, 'backend/supabase/functions/_shared/eos/db.js'));
const { startFrontend } = await import(path.join(ROOT, 'backend/scripts/serve-frontend.mjs'));
const { buildMigrationRequest } = await import(path.join(ROOT, 'central-db/scripts/remote.mjs'));

const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida06-ops-cases.json'), 'utf8'));
const DB_URL = process.env.EOS_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:55432/eos_test';
if (!['127.0.0.1', 'localhost', '::1'].includes(new URL(DB_URL).hostname)) throw new Error('Non-local DB refused');

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

async function run() {
  // -------------------------------------------------------------------------
  // P06-01: TLS fail-closed bypass via duplicate sslmode query parameter in db.js:connectionConfig
  // -------------------------------------------------------------------------
  {
    const dupUrl = fixtures.tlsBypassUrls[0].url; // ?sslmode=verify-full&sslmode=disable
    let acceptedByGuard = false;
    let pgParsedSsl = null;
    try {
      const cfg = connectionConfig(dupUrl, undefined);
      acceptedByGuard = true;
      pgParsedSsl = pgParse(cfg.connectionString).ssl;
    } catch (e) {
      acceptedByGuard = false;
    }
    // Check baseline fail-closed on simple missing/require sslmode
    let simpleBlocked = 0;
    for (const tc of fixtures.tlsBypassUrls.slice(2)) {
      try { connectionConfig(tc.url, undefined); } catch { simpleBlocked++; }
    }
    // Check uppercase SSLMODE with pinned CA
    const syntheticCert = '-----BEGIN CERTIFICATE-----\nMIIBFAKECERTDATA\n-----END CERTIFICATE-----';
    const upperCfg = connectionConfig(fixtures.tlsBypassUrls[1].url, syntheticCert);
    const upperRetained = upperCfg.connectionString.includes('SSLMODE=disable');
    const upperParsed = pgParse(upperCfg.connectionString);
    rec(
      'P06-01-TLS-DUPLICATE-SSLMODE-BYPASS',
      acceptedByGuard && pgParsedSsl === false ? 'FAIL' : 'PASS',
      `duplicateSslmode(?sslmode=verify-full&sslmode=disable): guardAccepted=${acceptedByGuard}, pgParsedSsl=${JSON.stringify(pgParsedSsl)} (DOWNGRADED TO CLEARTEXT!) | simpleBlocked=${simpleBlocked}/2 | uppercaseParamRetained=${upperRetained}(pgParsedSsl=${JSON.stringify(upperParsed.ssl)})`
    );
  }

  // -------------------------------------------------------------------------
  // P06-02: remote-deploy.mjs hardcodes db_version=0.2.0 & 10 migrations (blocks deploy post-0011)
  // -------------------------------------------------------------------------
  {
    const deploySrc = fs.readFileSync(path.join(ROOT, 'backend/scripts/remote-deploy.mjs'), 'utf8');
    const hardcoded020 = deploySrc.includes("r.v === '0.2.0' && r.n === 10");
    // Also test wrong project ref & missing --confirm guardrails offline (zero network)
    const rBadRef = spawnSync(process.execPath, [path.join(ROOT, 'backend/scripts/remote-deploy.mjs'), 'check'], {
      env: { ...process.env, SUPABASE_PROJECT_REF: 'wrong-project-ref' },
      encoding: 'utf8',
    });
    const rNoConfirm = spawnSync(process.execPath, [path.join(ROOT, 'backend/scripts/remote-deploy.mjs'), 'deploy'], {
      encoding: 'utf8',
    });
    const guardrailsOk = rBadRef.status === 1 && rNoConfirm.status === 1;
    rec(
      'P06-02-REMOTE-DEPLOY-HARDCODED-020-BLOCKER',
      hardcoded020 ? 'FAIL' : 'PASS',
      `hardcoded(r.v === '0.2.0' && r.n === 10)=${hardcoded020} (will hard-block deploy after G1 0011!) | offlineGuardrails(badRefExit=${rBadRef.status}, noConfirmExit=${rNoConfirm.status}, ok=${guardrailsOk})`
    );
  }

  // -------------------------------------------------------------------------
  // P06-03: central-db/scripts/remote.mjs verify checks (eos_api login=false F-03a + authenticated_direct_write_tables on PG17)
  // -------------------------------------------------------------------------
  {
    const remoteSrc = fs.readFileSync(path.join(ROOT, 'central-db/scripts/remote.mjs'), 'utf8');
    const assertsNologin = remoteSrc.includes('r.eos_api.login === false');
    // Test remote.mjs verify SQL query against live local Postgres 17.12 (decfbc8 0.3.0)!
    const c = new Client({ connectionString: DB_URL });
    await c.connect();
    const { rows: [vr] } = await c.query(`
      select
        (select count(*) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'eos' and c.relkind in ('r', 'p', 'v', 'm') and (
          pg_catalog.has_table_privilege('authenticated', c.oid, 'INSERT') or
          pg_catalog.has_table_privilege('authenticated', c.oid, 'UPDATE') or
          pg_catalog.has_table_privilege('authenticated', c.oid, 'DELETE')))::int as authenticated_direct_write_tables,
        (select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'eos' and p.prosecdef and not ('search_path=""' = any(coalesce(p.proconfig, '{}'))))::int as definer_without_empty_search_path
    `);
    await c.end();
    // Also test buildMigrationRequest does not reject SQL containing explicit BEGIN/COMMIT
    const badMig = buildMigrationRequest({ version: '20261219000100', name: 'test_tx', sql: 'BEGIN;\nSELECT 1;\nCOMMIT;', sha: '0'.repeat(64) });
    const allowsExplicitTx = badMig.includes('BEGIN;\nSELECT 1;\nCOMMIT;');
    // Also test remote.mjs wrong ref guardrail offline
    const rBadRef = spawnSync(process.execPath, [path.join(ROOT, 'central-db/scripts/remote.mjs'), 'status'], {
      env: { ...process.env, SUPABASE_PROJECT_REF: 'wrong-ref' },
      encoding: 'utf8',
    });
    rec(
      'P06-03-REMOTE-MJS-VERIFY-AND-TX-GUARD',
      assertsNologin || allowsExplicitTx ? 'FAIL' : 'PASS',
      `assertsEosApiNologin(F-03a)=${assertsNologin} | pg17VerifyQuery(authDirectWriteTables=${vr.authenticated_direct_write_tables}, definerBadSearchPath=${vr.definer_without_empty_search_path}) | allowsExplicitBeginCommit=${allowsExplicitTx} | badRefExit=${rBadRef.status}`
    );
  }

  // -------------------------------------------------------------------------
  // P06-04: serve-frontend.mjs security (path traversal, method 405, CSP, loopback) + CODEX-QA-05 (/favicon.ico 404)
  // -------------------------------------------------------------------------
  {
    const srv = await startFrontend({ port: 0, host: '127.0.0.1' });
    const port = srv.server.address().port;
    const base = `http://127.0.0.1:${port}`;
    try {
      let traversalBlocked = 0;
      for (const p of fixtures.frontendTraversalPaths) {
        const r = await fetch(base + p);
        if (r.status === 404) traversalBlocked++;
      }
      const postRes = await fetch(base + '/', { method: 'POST' });
      const favRes = await fetch(base + '/favicon.ico');
      const homeRes = await fetch(base + '/');
      const csp = homeRes.headers.get('content-security-policy') || '';
      const hostOk = srv.server.address().address === '127.0.0.1';
      const qa05StillOpen = favRes.status === 404;
      rec(
        'P06-04-SERVE-FRONTEND-SECURITY-AND-QA05',
        qa05StillOpen || traversalBlocked !== fixtures.frontendTraversalPaths.length || postRes.status !== 405 || !hostOk ? 'FAIL' : 'PASS',
        `traversal404=${traversalBlocked}/${fixtures.frontendTraversalPaths.length}, post405=${postRes.status === 405}, loopbackOnly=${hostOk}, hasCSP=${csp.includes("frame-ancestors 'none'")}, CODEX-QA-05(/favicon.ico status=${favRes.status})`
      );
    } finally {
      await srv.close();
    }
  }

  // -------------------------------------------------------------------------
  // P06-05: Phase 5B release/phase5b SHA256SUMS.txt integrity & V3.6 baseline parity
  // -------------------------------------------------------------------------
  {
    const dir = path.join(ROOT, 'release/phase5b');
    const lines = fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').filter(Boolean);
    let okCount = 0;
    const mismatches = [];
    for (const line of lines) {
      const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
      if (!m) { mismatches.push('bad-line:' + line); continue; }
      const [, expected, rel] = m;
      const fp = path.join(ROOT, rel.trim());
      if (!fs.existsSync(fp)) { mismatches.push('missing:' + rel); continue; }
      const actual = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
      if (actual === expected) okCount++;
      else mismatches.push(`${rel}:${actual.slice(0, 12)}!=${expected.slice(0, 12)}`);
    }
    const v36Sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'english-os-v3.6-animated-lac.html'))).digest('hex');
    const v36Ok = v36Sha === '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';
    rec(
      'P06-05-PHASE5B-RELEASE-CHECKSUMS-AND-V36',
      mismatches.length === 0 && v36Ok ? 'PASS' : 'FAIL',
      `SHA256SUMS.txt=${okCount}/${lines.length} OK, mismatches=${JSON.stringify(mismatches)}, v36BaselineIntact=${v36Ok}`
    );
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-06 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
