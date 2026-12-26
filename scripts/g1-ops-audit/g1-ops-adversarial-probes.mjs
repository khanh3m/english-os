#!/usr/bin/env node
/**
 * Independent Operational Safety Adversarial Probes for ENGLISH OS G1 Readiness Preparation
 * Checkpoint: 25218294595e3f32f211eb1062f22a3e3138d645 (feature/g1-readiness-preparation)
 * Scope: Local isolated PG17 + local filesystem ONLY. 100% synthetic data. Zero remote calls.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const CDB = path.join(REPO, 'central-db');
const OUT_DIR = path.join(REPO, 'docs/g1-ops-audit/evidence');
fs.mkdirSync(OUT_DIR, { recursive: true });

const L = require(path.join(CDB, 'tests/lib/db.js'));
const F = require(path.join(CDB, 'tests/lib/fixtures.js'));
const db = await import(path.join(CDB, 'scripts/db.mjs'));
const bk = await import(path.join(CDB, 'scripts/backup.mjs'));
const { verifyG1Package, G1_PACKAGE } = await import(path.join(CDB, 'scripts/g1-verify-package.mjs'));
const { rehearse, readSnapshot } = await import(path.join(CDB, 'scripts/g1-restore-rehearsal.mjs'));
const { ROLLBACK_TARGETS, prepareRollback } = await import(path.join(REPO, 'backend/scripts/remote-deploy.mjs'));

const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
const SNAP_SQL = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
const SUPP_SQL = fs.readFileSync(path.join(CDB, 'scripts/sql/g1-integrity-supplement.sql'), 'utf8');
const T0 = Date.UTC(2026, 9, 1, 1, 0, 0);
const quiet = { log: () => {} };

const results = [];
async function probe(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    const status = detail?.finding ? 'FINDING' : 'PASS';
    results.push({ id, title, status, ms: Date.now() - t0, detail });
    console.log(`[${status}] ${id}: ${title} (${Date.now() - t0} ms)`);
  } catch (err) {
    results.push({ id, title, status: 'ERROR', ms: Date.now() - t0, error: err?.message || String(err) });
    console.error(`[ERROR] ${id}: ${title} -> ${err?.message || err}`);
  }
}

async function seedRich10(dbName) {
  await db.resetDb(dbName, { migrateAll: false, ...quiet });
  const n10 = await db.migrate(dbName, { to: '20261217000100', ...quiet });
  assert.equal(n10, 10);
  const c = await L.connect(urlFor(dbName));
  try {
    const { uid, device } = await L.syncReadyUser(c);
    const b = F.remapIds(F.v12());
    const d = b.data || b;
    if (d.events?.length) assert.equal((await L.pushEvents(c, uid, device, d.events.slice(0, 20))).counts.rejected, 0);
    for (const [kind, key] of [['session', 'sessions'], ['result', 'results'], ['note', 'notes'], ['review_item', 'reviewItems'], ['knowledge', 'knowledge']]) {
      const list = d[key] || [];
      if (list.length) {
        const res = await L.pushEntities(c, uid, device, kind, L.wrap(list.slice(0, 20)));
        assert.equal(res.counts.rejected, 0, `${kind}: ${JSON.stringify(res.rejected)}`);
      }
    }
    // Add explicit synthetic note + mastery=5 knowledge (for 0011 change_counters test) + deleted knowledge (for tombstones & privacy_requests)
    const noteId = F.uuid();
    const noteSample = (d.notes && d.notes[0]) ? { ...d.notes[0], noteId, text: 'Synthetic note text' } : null;
    if (noteSample) assert.equal((await L.pushEntities(c, uid, device, 'note', L.wrap([noteSample]))).counts.accepted, 1);

    const kids = [F.uuid(), F.uuid()];
    const kRecs = kids.map((id, i) => ({
      knowledgeId: id, type: i === 0 ? 'vocabulary' : 'tip', title: `Word ${i}`,
      fields: { term: `Word ${i}` }, note: `Note ${i}`, tags: ['TOEIC'],
      errorCategory: null, source: null,
      mastery: { level: i === 0 ? 4 : 1, label: null, reviewCount: i === 0 ? 4 : 0, lastReviewedAt: null },
      origin: 'user', testData: false, createdAt: T0 + i * 1000, updatedAt: T0 + i * 1000, schemaVersion: '1.2.0',
    }));
    const kRes = await L.pushEntities(c, uid, device, 'knowledge', L.wrap(kRecs));
    assert.equal(kRes.counts.accepted, 2, JSON.stringify(kRes.rejected));
    await L.asUser(c, uid, (q) => q.query(`SELECT eos.delete_my_records('knowledge', ARRAY[$1])`, [kids[1]]));
    return { uid, device, kids };
  } finally {
    await c.end();
  }
}

// OPS-01: Full eos table coverage + mutation detection on ALL 16 supplement tables + mastery>=4 0011 upgrade check
await probe('OPS-01', 'g1-integrity-supplement.sql table coverage (all 20/21 eos tables), mutation sensitivity on all 16 tables, and mastery>=4 change_counters check', async () => {
  const dbName = 'eos_ops_p1';
  try {
    await seedRich10(dbName);
    const c = await L.connect(urlFor(dbName));
    try {
      const tables10 = (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'eos' ORDER BY tablename`)).rows.map((r) => r.tablename);
      const suppBefore = (await c.query(SUPP_SQL)).rows[0].g1_supplement;
      const snapBefore = (await c.query(SNAP_SQL)).rows[0].g1_snapshot;
      const suppKeys = Object.keys(suppBefore).sort();
      const documentedExcluded10 = ['api_rate_counters', 'change_counters', 'db_meta', 'knowledge_entries'];
      const uncovered10 = tables10.filter((t) => !suppKeys.includes(t) && !documentedExcluded10.includes(t));

      // Verify ALL 16 supplement tables have n > 0 in our rich synthetic seed!
      const zeroTables = suppKeys.filter((t) => suppBefore[t].n === 0);

      // Mutate 1 non-key column (or insert/update inside a rolled-back transaction) on EACH of the 16 supplement tables and verify MD5 changes!
      const mutationDetected = {};
      const mutQueries = {
        consent_records: `UPDATE eos.consent_records SET policy_version = 'mutated'`,
        data_tombstones: `UPDATE eos.data_tombstones SET reason = 'mutated'`,
        devices: `UPDATE eos.devices SET label = 'mutated-device'`,
        exam_results: `UPDATE eos.exam_results SET test_title = 'mutated-title'`,
        knowledge_entry_tags: `DELETE FROM eos.knowledge_entry_tags`,
        knowledge_tags: `DELETE FROM eos.knowledge_tags`,
        learning_events: `UPDATE eos.learning_events SET payload = payload || '{"_mut":1}'::jsonb`,
        learning_notes: `UPDATE eos.learning_notes SET body = 'mutated-note'`,
        learning_session_instances: `UPDATE eos.learning_session_instances SET visible_ms = visible_ms + 1`,
        learning_sessions: `UPDATE eos.learning_sessions SET reload_count = reload_count + 1`,
        learning_time_intervals: `UPDATE eos.learning_time_intervals SET approximate = NOT approximate`,
        privacy_requests: `UPDATE eos.privacy_requests SET status = 'failed'`,
        profiles: `UPDATE eos.profiles SET timezone = 'UTC'`,
        review_items: `UPDATE eos.review_items SET part_label = 'mutated-part'`,
        sync_batches: `UPDATE eos.sync_batches SET item_count = item_count + 1`,
        sync_receipts: `UPDATE eos.sync_receipts SET outcome = 'rejected', reason = 'mutated'`,
      };
      for (const [tbl, sql] of Object.entries(mutQueries)) {
        await c.query('BEGIN');
        try {
          await c.query(`SET LOCAL session_replication_role = replica`);
          await c.query(sql);
          const suppMut = (await c.query(SUPP_SQL)).rows[0].g1_supplement;
          mutationDetected[tbl] = suppMut[tbl].md5 !== suppBefore[tbl].md5;
        } finally {
          await c.query('ROLLBACK');
        }
      }
      const allMutationsCaught = Object.values(mutationDetected).every(Boolean);

      // Check change_counters before and after upgrading 10 -> 17 (mastery_level=5 row must bump change_counters while snap & supplement stay identical)
      const ccBefore = (await c.query(`SELECT last_seq FROM eos.change_counters`)).rows[0]?.last_seq;
      const nApplied = await db.migrate(dbName, quiet);
      const tables17 = (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'eos' ORDER BY tablename`)).rows.map((r) => r.tablename);
      const ccAfter = (await c.query(`SELECT last_seq FROM eos.change_counters`)).rows[0]?.last_seq;
      const snapAfter = (await c.query(SNAP_SQL)).rows[0].g1_snapshot;
      const suppAfter = (await c.query(SUPP_SQL)).rows[0].g1_supplement;
      const newTables17 = tables17.filter((t) => !tables10.includes(t));

      assert.deepEqual(uncovered10, []);
      assert.deepEqual(zeroTables, []);
      assert.equal(allMutationsCaught, true);
      assert.equal(nApplied, 7);
      assert.deepEqual(newTables17, ['knowledge_review_log']);
      assert.deepEqual(snapAfter, snapBefore);
      assert.deepEqual(suppAfter, suppBefore);
      assert.ok(Number(ccAfter) > Number(ccBefore), '0011 should bump change_counters for mastery>=4');

      return {
        tables10Count: tables10.length,
        tables17Count: tables17.length,
        supplementTables: suppKeys.length,
        documentedExcluded10,
        newTables17,
        uncovered10,
        zeroTablesInSeed: zeroTables,
        all16MutationsCaught: allMutationsCaught,
        snapUnchangedAfter10to17: true,
        supplementUnchangedAfter10to17: true,
        changeCountersBumpedBy0011: { before: Number(ccBefore), after: Number(ccAfter) },
      };
    } finally {
      await c.end();
    }
  } finally {
    await bk.dropDisposable(dbName);
  }
});

// OPS-02: Empirical proof of OPS-F01: g1-restore-rehearsal.mjs ignores remote supplement_truoc_g1.json
await probe('OPS-02', 'Adversarial restore rehearsal: corrupted dump on supplement-only table / content-only table vs remote snapshot', async () => {
  const srcDb = 'eos_ops_p2_src';
  const rehDb1 = 'eos_ops_p2_reh1';
  const rehDb2 = 'eos_ops_p2_reh2';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-ops-p2-'));
  try {
    await seedRich10(srcDb);
    const c = await L.connect(urlFor(srcDb));
    let srcSnap, srcSupp;
    try {
      srcSnap = (await c.query(SNAP_SQL)).rows[0].g1_snapshot;
      srcSupp = (await c.query(SUPP_SQL)).rows[0].g1_supplement;
    } finally { await c.end(); }

    const dumpRes = spawnSync('docker', ['exec', 'eosdb', 'pg_dump', '-U', 'postgres', '-d', srcDb, '--data-only', '--schema=eos', '--no-owner'], { maxBuffer: 1 << 28, encoding: 'utf8' });
    assert.equal(dumpRes.status, 0, dumpRes.stderr);
    const rawDump = dumpRes.stdout;
    const hasRestrictCmd = /^\\restrict /m.test(rawDump);

    // Attack A: Corrupt content of eos.learning_notes (row count unchanged!) AND delete rows from eos.sync_receipts (not in g1-integrity-snapshot.sql at all!)
    const corruptedDump = rawDump
      .replace('Synthetic note text', 'CORRUPTED_NOTE_TEXT')
      .replace(/(COPY eos\.sync_receipts \([^)]+\) FROM stdin;\n)[\s\S]*?(\n\\\.\n)/, '$1\\.\n');
    const badDumpPath = path.join(tmp, 'corrupted_dump.sql');
    fs.writeFileSync(badDumpPath, corruptedDump, 'utf8');

    const resA = await rehearse({ dump: badDumpPath, snapshot: srcSnap, name: rehDb1, log: () => {} });
    const suppDiffersFromRemote = resA.supplement.learning_notes.md5 !== srcSupp.learning_notes.md5 && resA.supplement.sync_receipts.n !== srcSupp.sync_receipts.n;

    // Attack B: Windows CRLF inside dump file (COPY ... FROM stdin with \r\n)
    const crlfDumpPath = path.join(tmp, 'crlf_dump.sql');
    fs.writeFileSync(crlfDumpPath, rawDump.replace(/\r?\n/g, '\r\n'), 'utf8');
    const resB = await rehearse({ dump: crlfDumpPath, snapshot: srcSnap, name: rehDb2, log: () => {} });

    return {
      finding: resA.ok === true && suppDiffersFromRemote,
      pgDump17HasRestrictMetaCommand: hasRestrictCmd,
      attackA_corruptedNoteAndDroppedSyncReceipts: {
        rehearseReportedOk: resA.ok,
        suppDiffersFromRemote,
        remoteNotesMd5: srcSupp.learning_notes.md5,
        restoredNotesMd5: resA.supplement.learning_notes.md5,
        remoteSyncReceiptsCount: srcSupp.sync_receipts.n,
        restoredSyncReceiptsCount: resA.supplement.sync_receipts.n,
      },
      attackB_crlfDumpFile: {
        rehearseReportedOk: resB.ok,
        failedChecks: resB.checks.filter((x) => !x.ok).map((x) => x.name),
      },
    };
  } finally {
    await bk.dropDisposable(srcDb);
    await bk.dropDisposable(rehDb1);
    await bk.dropDisposable(rehDb2);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// OPS-03: Adversarial g1-verify-package.mjs + Symlink/Path-Alias Silent Exit-0 Hazard (OPS-F02)
await probe('OPS-03', 'Adversarial g1-verify-package.mjs (0001-0010 LF tamper, CRLF, symlink silent exit-0 on 3 CLI scripts)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-ops-p3-'));
  try {
    // Test A: Tamper 1 byte (LF) in 0001_eos_foundation.sql -> does verifyG1Package catch it?
    const migCopy = path.join(tmp, 'migs');
    fs.cpSync(path.join(CDB, 'supabase/migrations'), migCopy, { recursive: true });
    fs.appendFileSync(path.join(migCopy, '20261216000100_eos_foundation.sql'), '-- tampered\n');
    const r0001Tamper = verifyG1Package(migCopy);

    // Test B: CRLF in 0001_eos_foundation.sql -> caught!
    const migCrlf = path.join(tmp, 'migs-crlf');
    fs.cpSync(path.join(CDB, 'supabase/migrations'), migCrlf, { recursive: true });
    const f01 = path.join(migCrlf, '20261216000100_eos_foundation.sql');
    fs.writeFileSync(f01, fs.readFileSync(f01, 'utf8').replace(/\n/g, '\r\n'));
    const r0001Crlf = verifyG1Package(migCrlf);

    // Test C: Symlink / path-alias invocation of g1-verify-package.mjs, g1-restore-rehearsal.mjs, remote-deploy.mjs
    const symResults = {};
    for (const [label, target, args] of [
      ['g1-verify-package.mjs', path.join(CDB, 'scripts/g1-verify-package.mjs'), []],
      ['g1-restore-rehearsal.mjs', path.join(CDB, 'scripts/g1-restore-rehearsal.mjs'), ['--dump', '/nonexistent.sql']],
      ['remote-deploy.mjs', path.join(REPO, 'backend/scripts/remote-deploy.mjs'), ['invalid-cmd']],
    ]) {
      const linkPath = path.join(tmp, 'link-' + label);
      fs.symlinkSync(target, linkPath);
      const r = spawnSync(process.execPath, [linkPath, ...args], { encoding: 'utf8' });
      symResults[label] = { exitCode: r.status, stdoutLen: r.stdout.length, stderrLen: r.stderr.length, silentExit0: r.status === 0 && r.stdout.length === 0 && r.stderr.length === 0 };
    }

    const anySilentExit0 = Object.values(symResults).some((x) => x.silentExit0);
    return {
      finding: anySilentExit0 || r0001Tamper.ok === true,
      tamper0001LfDetectedByVerifyPackage: !r0001Tamper.ok,
      crlf0001DetectedByVerifyPackage: !r0001Crlf.ok,
      symlinkOrAliasSilentExit0: symResults,
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// OPS-04: Windows PowerShell 5.1 & readSnapshot() edge-case audit on WP1_G1_MIGRATION_PLAN.md
await probe('OPS-04', 'Windows PowerShell 5.1 command static audit + readSnapshot() BOM/UTF-16/format probes', async () => {
  const plan = fs.readFileSync(path.join(REPO, 'docs/phase6/WP1_G1_MIGRATION_PLAN.md'), 'utf8');
  const g1aSection = plan.slice(plan.indexOf('## 1. G1-A'), plan.indexOf('## 2. Các bước G1-B'));
  const g1bSection = plan.slice(plan.indexOf('## 2. Các bước G1-B'), plan.indexOf('## 3. Dừng giữa chừng'));
  const psBlocks = [...g1aSection.matchAll(/```powershell\n([\s\S]*?)```/g)].map((m) => m[1].trim());

  const psHazards = [];
  for (let i = 0; i < psBlocks.length; i++) {
    const b = psBlocks[i];
    if (/&&|\|\|/.test(b)) psHazards.push({ block: i + 1, issue: '&& or || unsupported in PS 5.1', cmd: b });
    if (/\bchmod\b/.test(b)) psHazards.push({ block: i + 1, issue: 'chmod used in PS block', cmd: b });
    if (/(^|\s)npm\s+/.test(b)) psHazards.push({ block: i + 1, issue: 'bare npm instead of npm.cmd', cmd: b });
  }
  const hasCwdMismatchStep9 = /cd backend &&/.test(g1bSection) && /trong `central-db\/`/.test(g1bSection);
  const icaclsUsesDomain = /USERDOMAIN/.test(g1aSection);

  // Test readSnapshot with BOM, CRLF, UTF-16LE (PowerShell `>` redirection default!), SQL Editor JSON array, double-encoded string
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-ops-p4-'));
  let utf16leHandled = false, bomCrlfHandled = false;
  try {
    const sample = { tables: { devices: 1 }, events_md5: 'abc' };
    const fBom = path.join(tmp, 'bom.json');
    fs.writeFileSync(fBom, '\uFEFF' + JSON.stringify(sample, null, 2).replace(/\n/g, '\r\n'), 'utf8');
    assert.deepEqual(readSnapshot(fBom), sample);
    bomCrlfHandled = true;

    const fU16 = path.join(tmp, 'utf16le.json');
    fs.writeFileSync(fU16, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(JSON.stringify(sample), 'utf16le')]));
    try { readSnapshot(fU16); utf16leHandled = true; } catch { utf16leHandled = false; }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  return {
    finding: psHazards.length > 0 || hasCwdMismatchStep9,
    ps51BlockCount: psBlocks.length,
    ps51SyntaxHazards: psHazards,
    bomCrlfHandled,
    utf16leHandled,
    icaclsUsesDomainQualifier: icaclsUsesDomain,
    step9CdBackendFromCentralDbMismatch: hasCwdMismatchStep9,
  };
});

// OPS-05: Backend rollback target verification (fa3f4a4 vs f145047) & prepareRollback safety
await probe('OPS-05', 'Backend rollback 0.1.0 tree parity (fa3f4a4 vs f145047) & prepareRollback isolation', async () => {
  const t = ROLLBACK_TARGETS['0.1.0'];
  const faTree = execFileSync('git', ['rev-parse', '--verify', `${t.commit}:backend/supabase`], { cwd: REPO, encoding: 'utf8' }).trim();
  const f14Tree = execFileSync('git', ['rev-parse', '--verify', 'f145047:backend/supabase'], { cwd: REPO, encoding: 'utf8' }).trim();
  const prep = prepareRollback('0.1.0');
  let cleaned = false;
  try {
    assert.equal(faTree, t.tree);
    assert.equal(f14Tree, t.tree);
    assert.ok(prep.files.length >= 10);
    assert.ok(fs.existsSync(path.join(prep.dir, 'supabase/functions/eos-api/index.ts')));
    assert.ok(fs.existsSync(path.join(prep.dir, 'supabase/functions/_shared/eos/app.js')));
  } finally {
    fs.rmSync(prep.dir, { recursive: true, force: true });
    cleaned = !fs.existsSync(prep.dir);
  }
  return {
    pinnedCommit: t.commit,
    pinnedTree: t.tree,
    fa3f4a4TreeMatches: faTree === t.tree,
    f145047TreeMatches: f14Tree === t.tree,
    extractedFileCount: prep.files.length,
    tempDirCleaned: cleaned,
  };
});

const outPath = path.join(OUT_DIR, 'ops-adversarial-probes.json');
fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), checkpoint: '25218294595e3f32f211eb1062f22a3e3138d645', results }, null, 2) + '\n');
console.log('Saved operational probes to:', outPath);
