#!/usr/bin/env node
/**
 * ENGLISH OS — Independent G1 Migration Readiness Audit
 * Suite 2: Independent Adversarial Probes for Migration 0014 — SRS v2 (ADR-0007)
 *          + Independent CX-WP11-01 Verification
 *
 * Uses independently generated adversarial vectors & PRNG fuzzing (NOT Claude Code's fixture vectors).
 * Local-only synthetic database probe. Does NOT modify production source or touch remote Supabase.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const CDB = path.join(REPO, 'central-db');
const EXT = path.join(REPO, 'lac-copilot');

const requireCdb = createRequire(path.join(CDB, 'package.json'));
const requireExt = createRequire(path.join(EXT, 'package.json'));
const { Client } = requireCdb('pg');

// Load real production ReviewLog.js (read-only) and test env helper for CX-WP11-01
const Constants = requireExt('./extension/src/shared/constants.js');
globalThis.LAC = { Constants };
const RL = requireExt('./extension/src/shared/reviewLog.js');
const extEnv = requireExt('./tests/helpers/env.js');

const dbMod = await import(path.join(CDB, 'scripts/db.mjs'));

const ADMIN_URL = process.env.EOS_DB_ADMIN_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const DB_NAME = 'eos_g1_audit_srs2';
const DAY = 86_400_000;
const T0 = 1_798_000_000_000; // independent synthetic epoch (not Claude's t0)

function urlFor(name) {
  const u = new URL(ADMIN_URL);
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) throw new Error('Refusing non-local host');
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

const mkUuid = (p, n) => `${p}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KID = mkUuid('aaaaaaaa', 1);
const INSTS = [mkUuid('bbbbbbbb', 1), mkUuid('bbbbbbbb', 2), mkUuid('bbbbbbbb', 3), mkUuid('bbbbbbbb', 4)];

function mkEntry(seq, { kind = 'graded', grade = 'good', status = null, at, effAt = null, clockSkew = false, instIdx = 0, rid = null, kid = KID, testData = false }) {
  return {
    reviewId: rid || mkUuid('cccccccc', seq),
    knowledgeId: kid,
    kind,
    grade: kind === 'graded' ? grade : null,
    status: kind === 'status_set' ? status : null,
    reviewedAt: at,
    installId: INSTS[instIdx],
    clientSeq: seq,
    effectiveAt: effAt,
    clockSkew,
    schemaVersion: '1.3.0',
    createdAt: at,
    testData,
  };
}

function normReplay(r) {
  return {
    srs: r.srs
      ? {
          dueAt: Number(r.srs.dueAt),
          intervalDays: Number(r.srs.intervalDays),
          ease: Number(r.srs.ease),
          lapses: Number(r.srs.lapses),
          streak: Number(r.srs.streak),
          reviewCount: Number(r.srs.reviewCount),
          lastGrade: r.srs.lastGrade,
          lastReviewId: r.srs.lastReviewId,
          lastReviewedAt: Number(r.srs.lastReviewedAt),
        }
      : null,
    statusSet: r.statusSet ?? null,
    learningStatus: r.learningStatus,
    masteryLevel: Number(r.masteryLevel),
    applied: Number(r.applied),
  };
}

async function sqlReplay(client, entries) {
  const r = (await client.query(`SELECT eos.srs_replay($1::jsonb) AS r`, [JSON.stringify(entries)])).rows[0].r;
  return normReplay(r);
}

function jsReplay(entries, kid = KID) {
  return normReplay(RL.replay(entries, kid));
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

const quiet = { log: () => {} };
console.log('=== G1 SRS V2 (MIGRATION 0014 / ADR-0007) ADVERSARIAL PROBES ===');

await dbMod.resetDb(DB_NAME, { migrateAll: true, ...quiet });
const c = new Client({ connectionString: urlFor(DB_NAME) });
await c.connect();

try {
  // SRS-01: Early <24h good & hard do NOT extend schedule; exact JS ↔ SQL parity
  {
    // Build iv=8 (day 0 good -> due d1; d1 good -> iv=3 due d4; d4 good -> iv=8 due d12)
    // Then early good at d5, d6, d10.5 (all < d11 = d12 - 24h) -> must stay iv=8, due=d12, streak=3, reviewCount=6
    const base = [
      mkEntry(1, { grade: 'good', at: T0 }),
      mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }),
      mkEntry(3, { grade: 'good', at: T0 + 4 * DAY }),
    ];
    const earlyGoods = [
      ...base,
      mkEntry(4, { grade: 'good', at: T0 + 5 * DAY }),
      mkEntry(5, { grade: 'good', at: T0 + 6 * DAY }),
      mkEntry(6, { grade: 'good', at: T0 + 10 * DAY + 12 * 3600000 }),
    ];
    const jsG = jsReplay(earlyGoods);
    const sqlG = await sqlReplay(c, earlyGoods);
    const goodOk =
      JSON.stringify(jsG) === JSON.stringify(sqlG) &&
      jsG.srs.intervalDays === 8 &&
      jsG.srs.dueAt === T0 + 12 * DAY &&
      jsG.srs.streak === 3 &&
      jsG.srs.ease === 2.5 &&
      jsG.srs.reviewCount === 6 &&
      jsG.srs.lastReviewId === mkUuid('cccccccc', 6);

    // Early hard at d7 -> iv stays 8, due stays d12, ease stays 2.5, streak drops to 0, reviewCount=4
    const earlyHard = [...base, mkEntry(4, { grade: 'hard', at: T0 + 7 * DAY })];
    const jsH = jsReplay(earlyHard);
    const sqlH = await sqlReplay(c, earlyHard);
    const hardOk =
      JSON.stringify(jsH) === JSON.stringify(sqlH) &&
      jsH.srs.intervalDays === 8 &&
      jsH.srs.dueAt === T0 + 12 * DAY &&
      jsH.srs.streak === 0 &&
      jsH.srs.ease === 2.5 &&
      jsH.srs.reviewCount === 4 &&
      jsH.srs.lastGrade === 'hard';

    record('SRS-01', 'Early review (<24h before due) good/hard no-extension + JS↔SQL parity', goodOk && hardOk ? 'PASS' : 'FAIL', {
      goodOk,
      hardOk,
      jsG: jsG.srs,
      jsH: jsH.srs,
    });
  }

  // SRS-02: Early again obeys ADR-0007 consolidation rule
  {
    const seq = [
      mkEntry(1, { grade: 'good', at: T0 }),
      mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }),
      mkEntry(3, { grade: 'good', at: T0 + 4 * DAY }), // due d12, iv=8
      mkEntry(4, { grade: 'again', at: T0 + 5 * DAY }), // 7d early -> consolidates: iv=1, due=d6, ease=2.3, lapses=1, streak=0
      mkEntry(5, { grade: 'again', at: T0 + 5 * DAY + 1000 }), // 23h59m59s before d6 -> NOT early (within 24h), still again: iv=1, ease=2.1, lapses=2
    ];
    const jsR = jsReplay(seq);
    const sqlR = await sqlReplay(c, seq);
    const ok =
      JSON.stringify(jsR) === JSON.stringify(sqlR) &&
      jsR.srs.intervalDays === 1 &&
      jsR.srs.ease === 2.1 &&
      jsR.srs.lapses === 2 &&
      jsR.srs.streak === 0 &&
      jsR.srs.dueAt === T0 + 5 * DAY + 1000 + DAY;
    record('SRS-02', 'Early again consolidation & ease floor/lapses + JS↔SQL parity', ok ? 'PASS' : 'FAIL', { jsR, sqlR });
  }

  // SRS-03: Exact 24-hour boundary (±1 ms) across iv=1, iv=3, iv=8, iv=30
  {
    const baseIv8 = [
      mkEntry(1, { grade: 'good', at: T0 }),
      mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }),
      mkEntry(3, { grade: 'good', at: T0 + 4 * DAY }), // due = T0 + 12*DAY
    ];
    const due12 = T0 + 12 * DAY;
    const offsets = [
      { label: 'due-24h-1ms', at: due12 - DAY - 1, expectEarly: true },
      { label: 'due-24h-exact', at: due12 - DAY, expectEarly: false },
      { label: 'due-24h+1ms', at: due12 - DAY + 1, expectEarly: false },
    ];
    const checks = [];
    for (const grade of ['good', 'hard', 'again']) {
      for (const off of offsets) {
        const es = [...baseIv8, mkEntry(4, { grade, at: off.at })];
        const j = jsReplay(es);
        const s = await sqlReplay(c, es);
        const parity = JSON.stringify(j) === JSON.stringify(s);
        let behaviorOk = false;
        if (grade === 'again') {
          behaviorOk = j.srs.intervalDays === 1 && j.srs.dueAt === off.at + DAY && j.srs.lapses === 1;
        } else if (off.expectEarly) {
          behaviorOk = j.srs.intervalDays === 8 && j.srs.dueAt === due12;
        } else {
          behaviorOk = grade === 'good'
            ? j.srs.intervalDays === 20 && j.srs.dueAt === off.at + 20 * DAY
            : j.srs.intervalDays === 10 && j.srs.dueAt === off.at + 10 * DAY;
        }
        checks.push({ grade, label: off.label, parity, behaviorOk, iv: j.srs.intervalDays, streak: j.srs.streak });
      }
    }
    // Also iv=1 same-ms second review (from another device): due = T0 + 1*DAY, due - 24h = T0 -> at = T0 is NOT < T0 -> NOT early!
    const iv1SameMs = [
      mkEntry(1, { grade: 'good', at: T0, instIdx: 0 }),
      mkEntry(2, { grade: 'good', at: T0, instIdx: 1 }),
    ];
    const jSame = jsReplay(iv1SameMs);
    const sSame = await sqlReplay(c, iv1SameMs);
    const sameMsOk = JSON.stringify(jSame) === JSON.stringify(sSame) && jSame.srs.intervalDays === 3 && jSame.srs.streak === 2;

    const allOk = checks.every((x) => x.parity && x.behaviorOk) && sameMsOk;
    record('SRS-03', 'Exact 24h boundary (±1 ms) for good/hard/again + iv=1 same-ms multi-device edge', allOk ? 'PASS' : 'FAIL', {
      checksCount: checks.length,
      sameMsOk,
      failures: checks.filter((x) => !x.parity || !x.behaviorOk),
    });
  }

  // SRS-04: Early review interaction with status_set ('mastered', 'archived', derived 'mastered' + early hard)
  {
    const cases = [
      {
        name: 'manual_mastered_then_early_good_clears_statusSet',
        entries: [
          mkEntry(1, { grade: 'good', at: T0 }),
          mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }), // iv=3, due=d4
          mkEntry(3, { kind: 'status_set', status: 'mastered', at: T0 + 1 * DAY + 1000 }),
          mkEntry(4, { grade: 'good', at: T0 + 2 * DAY }), // early (due d4, d2 < d3): clears statusSet -> learning, level=2
        ],
        expect: { statusSet: null, learningStatus: 'learning', masteryLevel: 2, iv: 3 },
      },
      {
        name: 'archived_preserved_on_early_good_and_early_again',
        entries: [
          mkEntry(1, { grade: 'good', at: T0 }),
          mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }),
          mkEntry(3, { kind: 'status_set', status: 'archived', at: T0 + 1 * DAY + 1000 }),
          mkEntry(4, { grade: 'good', at: T0 + 2 * DAY }),
          mkEntry(5, { grade: 'again', at: T0 + 2 * DAY + 1000 }),
        ],
        expect: { statusSet: 'archived', learningStatus: 'archived', iv: 1 },
      },
      {
        name: 'derived_mastered_then_early_hard_drops_to_reviewing',
        entries: [
          mkEntry(1, { grade: 'good', at: T0 }),             // iv=1 due d1
          mkEntry(2, { grade: 'good', at: T0 + 1 * DAY }),   // iv=3 due d4
          mkEntry(3, { grade: 'good', at: T0 + 4 * DAY }),   // iv=8 due d12
          mkEntry(4, { grade: 'good', at: T0 + 12 * DAY }),  // iv=20 due d32
          mkEntry(5, { grade: 'good', at: T0 + 32 * DAY }),  // iv=50 due d82, streak=5 -> mastered, level=5
          mkEntry(6, { grade: 'hard', at: T0 + 40 * DAY }),  // early! iv stays 50, due stays d82, streak=0 -> reviewing, level=1 (iv>=30 bonus)
        ],
        expect: { statusSet: null, learningStatus: 'reviewing', masteryLevel: 1, iv: 50 },
      },
    ];
    const out = [];
    for (const tc of cases) {
      const j = jsReplay(tc.entries);
      const s = await sqlReplay(c, tc.entries);
      const parity = JSON.stringify(j) === JSON.stringify(s);
      const match =
        j.statusSet === tc.expect.statusSet &&
        j.learningStatus === tc.expect.learningStatus &&
        j.srs.intervalDays === tc.expect.iv &&
        (tc.expect.masteryLevel == null || j.masteryLevel === tc.expect.masteryLevel);
      out.push({ name: tc.name, parity, match, got: { statusSet: j.statusSet, learningStatus: j.learningStatus, masteryLevel: j.masteryLevel, iv: j.srs.intervalDays } });
    }
    record('SRS-04', 'Early good/hard/again × status_set (mastered/archived) & derived mastered drop', out.every((x) => x.parity && x.match) ? 'PASS' : 'FAIL', out);
  }

  // SRS-05: Independent 500-sequence differential fuzzing (JS vs SQL)
  {
    let seed = 987654321;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const grades = ['good', 'good', 'good', 'hard', 'again'];
    const statuses = ['learning', 'reviewing', 'mastered', 'archived', null];
    let mismatches = 0;
    let firstMismatch = null;
    let totalEntries = 0;
    let earlyHits = 0;

    for (let seqIdx = 0; seqIdx < 500; seqIdx++) {
      const len = 3 + Math.floor(rnd() * 35);
      const entries = [];
      let curAt = T0 + Math.floor(rnd() * 10 * DAY);
      let sState = RL.initialState();
      const seqByInst = [0, 0, 0, 0];

      for (let i = 0; i < len; i++) {
        const instIdx = Math.floor(rnd() * 4);
        seqByInst[instIdx]++;
        const isStatus = rnd() < 0.12;
        // Generate timestamp: mix of early, exact 24h boundary ±1ms, on-time, overdue, and clock-skewed effectiveAt
        let at = curAt;
        if (sState.dueAt != null) {
          const mode = rnd();
          if (mode < 0.30) at = sState.dueAt - DAY - 1 - Math.floor(rnd() * 5 * DAY); // early
          else if (mode < 0.45) at = sState.dueAt - DAY + (Math.floor(rnd() * 3) - 1); // exact boundary -1, 0, +1 ms
          else if (mode < 0.75) at = sState.dueAt + Math.floor(rnd() * 3 * DAY); // on-time / overdue
          else at = curAt + Math.floor(rnd() * 2 * DAY); // chronological step
        } else {
          at = curAt + Math.floor(rnd() * 2 * DAY);
        }
        // Clamp to valid epoch window [2001, 2095]
        at = Math.max(1_000_000_000_000, Math.min(3_900_000_000_000, at));
        curAt = Math.max(curAt, at);

        const skew = rnd() < 0.15;
        const reviewedAt = skew ? Math.min(4_000_000_000_000, at + 2 * DAY) : at;
        const effectiveAt = skew ? at : null;

        const e = mkEntry(seqByInst[instIdx], {
          rid: mkUuid(`f${String(seqIdx).padStart(7, '0')}`, i + 1),
          kind: isStatus ? 'status_set' : 'graded',
          grade: grades[Math.floor(rnd() * grades.length)],
          status: statuses[Math.floor(rnd() * statuses.length)],
          at: reviewedAt,
          effAt: effectiveAt,
          clockSkew: skew,
          instIdx,
        });
        if (RL.isEarly(sState, e)) earlyHits++;
        entries.push(e);
        sState = RL.step(sState, e);
      }
      totalEntries += entries.length;
      // Shuffle entries to simulate out-of-order multi-device arrival
      const shuffled = [...entries].sort(() => rnd() - 0.5);
      const j = jsReplay(shuffled);
      const s = await sqlReplay(c, shuffled);
      if (JSON.stringify(j) !== JSON.stringify(s)) {
        mismatches++;
        if (!firstMismatch) firstMismatch = { seqIdx, js: j, sql: s };
      }
    }
    record('SRS-05', 'Independent 500-sequence multi-device differential fuzzing (JS ↔ SQL)', mismatches === 0 ? 'PASS' : 'FAIL', {
      sequences: 500,
      totalEntries,
      earlyHits,
      mismatches,
      firstMismatch,
    });
  }

  // SRS-06: Clock skew & effectiveAt via live eos.ingest_review_log + eos.knowledge_srs_replay
  //         AND legacy 13->14 upgrade replay + review_log md5 immutability!
  {
    const DB_LEG = 'eos_g1_audit_srs_leg';
    await dbMod.resetDb(DB_LEG, { migrateAll: false, ...quiet });
    await dbMod.migrate(DB_LEG, { to: '20261221000100', ...quiet }); // stop at 13 (0.3.2, SRS v1)
    const cl = new Client({ connectionString: urlFor(DB_LEG) });
    await cl.connect();
    try {
      const uid = '77777777-7777-4777-8777-777777777777';
      await cl.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'leg@example.test')`, [uid]);
      const dev = await asUser(cl, uid, async (q) => {
        await q(`SELECT eos.upsert_my_profile('LegUser', 'Asia/Ho_Chi_Minh', 'vi')`);
        const d = (await q(`SELECT eos.register_device('LegDev', '0.4.0', '1.3.0') AS id`)).rows[0].id;
        await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
        return d;
      });
      const kidLeg = '77777777-0000-4000-8000-000000000001';
      await asUser(cl, uid, (q) =>
        q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
          dev,
          '77777777-1111-4000-8000-000000000001',
          JSON.stringify([
            {
              record: {
                knowledgeId: kidLeg,
                type: 'vocabulary',
                title: 'legacy',
                fields: { term: 'legacy', meaning: 'cũ' },
                note: '',
                tags: [],
                mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
                learningStatus: 'new',
                origin: 'user',
                reviewState: 'confirmed',
                senseKey: '',
                testData: false,
                schemaVersion: '1.3.0',
                createdAt: 1796083200000,
                updatedAt: 1796083200000,
              },
            },
          ]),
        ])
      );

      // Historical reviews: d0 good, d1 good (iv=3 due d4), d2 good (EARLY! v1->iv=8, v2->iv=3), plus future clock-skewed review (+20 days)
      const nowMs = Date.now();
      const tHist = nowMs - 10 * DAY;
      const revEntries = [
        mkEntry(1, { rid: '77777777-2222-4000-8000-000000000001', kid: kidLeg, grade: 'good', at: tHist }),
        mkEntry(2, { rid: '77777777-2222-4000-8000-000000000002', kid: kidLeg, grade: 'good', at: tHist + 1 * DAY }),
        mkEntry(3, { rid: '77777777-2222-4000-8000-000000000003', kid: kidLeg, grade: 'good', at: tHist + 2 * DAY }), // early vs d4
      ];
      await asUser(cl, uid, (q) =>
        q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [dev, '77777777-3333-4000-8000-000000000001', JSON.stringify(revEntries)])
      );
      const md5Before = (
        await cl.query(
          `SELECT md5(string_agg(concat_ws('|', review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew, install_id, client_seq, test_data, content_hash), E'\n' ORDER BY review_id)) AS h FROM eos.knowledge_review_log`
        )
      ).rows[0].h;
      const v1Replay = await asUser(cl, uid, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidLeg])).rows[0].r);

      // Apply 0014
      const applied = await dbMod.migrate(DB_LEG, quiet);
      const md5After = (
        await cl.query(
          `SELECT md5(string_agg(concat_ws('|', review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew, install_id, client_seq, test_data, content_hash), E'\n' ORDER BY review_id)) AS h FROM eos.knowledge_review_log`
        )
      ).rows[0].h;
      const v2Replay = await asUser(cl, uid, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidLeg])).rows[0].r);

      // Now ingest a clock-skewed future review on a second item whose due is +10 days from now:
      // reviewedAt = now + 15 days (looks ON-TIME by raw reviewedAt!), but server clamps effectiveAt = now (EARLY by > 24h!)
      const kidSkew = '77777777-0000-4000-8000-000000000002';
      await asUser(cl, uid, (q) =>
        q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
          dev,
          '77777777-1111-4000-8000-000000000002',
          JSON.stringify([
            {
              record: {
                knowledgeId: kidSkew,
                type: 'vocabulary',
                title: 'skew',
                fields: { term: 'skew', meaning: 'lệch' },
                note: '',
                tags: [],
                mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
                learningStatus: 'new',
                origin: 'user',
                reviewState: 'confirmed',
                senseKey: '',
                testData: false,
                schemaVersion: '1.3.0',
                createdAt: 1796083200000,
                updatedAt: 1796083200000,
              },
            },
          ]),
        ])
      );
      const tSk0 = nowMs - 6 * DAY;
      const skewIngest = await asUser(cl, uid, async (q) =>
        (
          await q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb) AS r`, [
            dev,
            '77777777-3333-4000-8000-000000000002',
            JSON.stringify([
              mkEntry(1, { rid: '77777777-4444-4000-8000-000000000001', kid: kidSkew, grade: 'good', at: tSk0 }),             // iv=1 due -5d
              mkEntry(2, { rid: '77777777-4444-4000-8000-000000000002', kid: kidSkew, grade: 'good', at: tSk0 + 1 * DAY }),   // iv=3 due -2d
              mkEntry(3, { rid: '77777777-4444-4000-8000-000000000003', kid: kidSkew, grade: 'good', at: tSk0 + 4 * DAY }),   // iv=8 due +6d from now!
              mkEntry(4, { rid: '77777777-4444-4000-8000-000000000004', kid: kidSkew, grade: 'good', at: nowMs + 10 * DAY }), // clock-skewed future! clamped to now -> 6d early -> MUST NOT extend iv=8!
            ]),
          ])
        ).rows[0].r
      );
      const skewRow = (await cl.query(`SELECT clock_skew, effective_at, reviewed_at FROM eos.knowledge_review_log WHERE review_id = '77777777-4444-4000-8000-000000000004'`)).rows[0];
      const skewSql = await asUser(cl, uid, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidSkew])).rows[0].r);
      const pulledSkew = await asUser(cl, uid, async (q) => (await q(`SELECT eos.pull_review_log(0, 100) AS r`)).rows[0].r);
      const skewRecs = pulledSkew.items.map((x) => x.record).filter((r) => r.knowledgeId === kidSkew);
      const skewJs = jsReplay(skewRecs, kidSkew);

      const ok =
        applied === 1 &&
        md5Before === md5After &&
        v1Replay.srs.intervalDays === 8 &&
        v2Replay.srs.intervalDays === 3 &&
        skewIngest.counts.accepted === 4 &&
        skewRow?.clock_skew === true &&
        skewSql.srs.intervalDays === 8 &&
        skewSql.srs.reviewCount === 4 &&
        JSON.stringify(normReplay(skewSql)) === JSON.stringify(skewJs);

      record('SRS-06', 'Legacy 13→14 replay (md5 intact) & clock-skew effectiveAt clamping prevents fake on-time extension', ok ? 'PASS' : 'FAIL', {
        applied,
        md5Unchanged: md5Before === md5After,
        v1Iv: v1Replay.srs.intervalDays,
        v2Iv: v2Replay.srs.intervalDays,
        skewClockSkewFlag: skewRow?.clock_skew,
        skewIvSql: skewSql.srs.intervalDays,
        skewIvJs: skewJs.srs.intervalDays,
        parityAfterPull: JSON.stringify(normReplay(skewSql)) === JSON.stringify(skewJs),
      });
    } finally {
      await cl.end().catch(() => {});
      const admin = new Client({ connectionString: ADMIN_URL });
      await admin.connect();
      await admin.query(`DROP DATABASE IF EXISTS ${DB_LEG} WITH (FORCE)`).catch(() => {});
      await admin.end().catch(() => {});
    }
  }

  // SRS-07: 40 permutations (JS ↔ SQL) + duplicate injection (direct srs_replay vs table-backed ingest_review_log)
  {
    const logical = [
      mkEntry(1, { rid: mkUuid('d0000001', 1), grade: 'good', at: T0, instIdx: 0 }),
      mkEntry(1, { rid: mkUuid('d0000001', 2), grade: 'good', at: T0 + 1 * DAY, instIdx: 1 }),
      mkEntry(2, { rid: mkUuid('d0000001', 3), grade: 'good', at: T0 + 2 * DAY, instIdx: 0 }), // early
      mkEntry(2, { rid: mkUuid('d0000001', 4), grade: 'hard', at: T0 + 2 * DAY + 500, instIdx: 1 }), // early hard
      mkEntry(1, { rid: mkUuid('d0000001', 5), grade: 'good', at: T0 + 4 * DAY, instIdx: 2 }), // on-time -> iv=8
      mkEntry(3, { rid: mkUuid('d0000001', 6), grade: 'again', at: T0 + 6 * DAY, instIdx: 0 }), // early again
      mkEntry(1, { rid: mkUuid('d0000001', 7), kind: 'status_set', status: 'reviewing', at: T0 + 6 * DAY + 10, instIdx: 3 }),
      mkEntry(2, { rid: mkUuid('d0000001', 8), grade: 'good', at: T0 + 7 * DAY, instIdx: 2 }),
    ];
    const refJs = JSON.stringify(jsReplay(logical));
    const refSql = JSON.stringify(await sqlReplay(c, logical));
    let permFail = 0;
    let s = 424242;
    const prng = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < 40; i++) {
      const perm = [...logical].sort(() => prng() - 0.5);
      const j = JSON.stringify(jsReplay(perm));
      const sq = JSON.stringify(await sqlReplay(c, perm));
      if (j !== refJs || sq !== refSql || j !== sq) permFail++;
    }
    // Now inject duplicates directly into JS replay vs direct SQL eos.srs_replay(jsonb)
    const withDups = [...logical, logical[0], logical[3], logical[5]].sort(() => prng() - 0.5);
    const jsDup = jsReplay(withDups);
    const sqlDirectDup = await sqlReplay(c, withDups);
    const jsDedupedOk = JSON.stringify(jsDup) === refJs;
    const sqlDirectDeduped = JSON.stringify(sqlDirectDup) === refSql;

    // Also verify table-backed multi-device reversed arrival + duplicates via eos.ingest_review_log + eos.knowledge_srs_replay
    const uidP = '71111111-1111-4111-8111-111111111111';
    await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'perm@example.test') ON CONFLICT (id) DO NOTHING`, [uidP]);
    const devP = await asUser(c, uidP, async (q) => {
      await q(`SELECT eos.upsert_my_profile('PermUser', 'Asia/Ho_Chi_Minh', 'vi')`);
      const d = (await q(`SELECT eos.register_device('PermDev', '0.4.0', '1.3.0') AS id`)).rows[0].id;
      await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
      return d;
    });
    const kidP1 = mkUuid('d1000001', 1);
    const kidP2 = mkUuid('d1000001', 2);
    await asUser(c, uidP, (q) =>
      q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
        devP,
        mkUuid('d2000001', 1),
        JSON.stringify([
          { record: { knowledgeId: kidP1, type: 'vocabulary', title: 'perm1', fields: { term: 'perm1', meaning: 'p1' }, note: '', tags: [], mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null }, learningStatus: 'new', origin: 'user', reviewState: 'confirmed', senseKey: '', testData: false, schemaVersion: '1.3.0', createdAt: 1796083200000, updatedAt: 1796083200000 } },
          { record: { knowledgeId: kidP2, type: 'vocabulary', title: 'perm2', fields: { term: 'perm2', meaning: 'p2' }, note: '', tags: [], mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null }, learningStatus: 'new', origin: 'user', reviewState: 'confirmed', senseKey: '', testData: false, schemaVersion: '1.3.0', createdAt: 1796083200000, updatedAt: 1796083200000 } },
        ]),
      ])
    );
    const nowShift = Date.now() - 10 * DAY;
    const realLogical = logical.map((e, idx) => ({ ...e, reviewedAt: nowShift + (e.reviewedAt - T0), createdAt: nowShift + (e.reviewedAt - T0), reviewId: mkUuid('d3000001', idx + 1), knowledgeId: kidP1 }));
    const realRevOrder = [...realLogical].reverse().map((e, idx) => ({ ...e, reviewId: mkUuid('d4000001', idx + 1), knowledgeId: kidP2 }));
    await asUser(c, uidP, (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [devP, mkUuid('d5000001', 1), JSON.stringify([...realLogical, realLogical[0], realLogical[3]])]));
    await asUser(c, uidP, (q) => q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb)`, [devP, mkUuid('d5000001', 2), JSON.stringify([...realRevOrder, realRevOrder[2]])]));
    const tbl1 = normReplay(await asUser(c, uidP, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidP1])).rows[0].r));
    const tbl2 = normReplay(await asUser(c, uidP, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidP2])).rows[0].r));
    const tableArrivalMatch =
      tbl1.srs.intervalDays === tbl2.srs.intervalDays &&
      tbl1.srs.ease === tbl2.srs.ease &&
      tbl1.srs.streak === tbl2.srs.streak &&
      tbl1.srs.lapses === tbl2.srs.lapses &&
      tbl1.srs.reviewCount === tbl2.srs.reviewCount &&
      tbl1.srs.dueAt === tbl2.srs.dueAt &&
      tbl1.applied === 8 &&
      tbl2.applied === 8;

    record(
      'SRS-07',
      '40 permutations + duplicate injection (JS vs direct eos.srs_replay vs table-backed ingest_review_log)',
      permFail === 0 && refJs === refSql && jsDedupedOk && tableArrivalMatch ? (sqlDirectDeduped ? 'PASS' : 'FINDING') : 'FAIL',
      {
        permutationsTested: 40,
        permFail,
        refMatchesSql: refJs === refSql,
        jsDedupedOk,
        tableBackedReversedAndDuplicatesMatch: tableArrivalMatch,
        directSqlSrsReplayDedupedDuplicates: sqlDirectDeduped,
        directSqlDupApplied: sqlDirectDup.applied,
        expectedApplied: 8,
      }
    );
  }

  // SRS-08: 3650-day cap & timestamp bounds (year 2000..2100)
  {
    const onTime = [];
    let at = T0;
    // 10 on-time good reviews reach 3650d (1->3->8->20->50->125->313->783->1958->3650), total elapsed ~3261d (~9y, year ~2035)
    for (let i = 1; i <= 11; i++) {
      onTime.push(mkEntry(i, { grade: 'good', at }));
      const stepR = jsReplay(onTime);
      at = stepR.srs.dueAt;
    }
    // Add 3 hard reviews at 3650d cap (year ~2045..2075, still < year 2100!) — must stay capped at 3650!
    for (let i = 12; i <= 14; i++) {
      onTime.push(mkEntry(i, { grade: 'hard', at }));
      const stepR = jsReplay(onTime);
      at = stepR.srs.dueAt;
    }
    const jCap = jsReplay(onTime);
    const sCap = await sqlReplay(c, onTime);

    // Boundary timestamps: 946684800000 (2000-01-01) and 4102444800000 (2100-01-01) valid; +1 rejected in JS & SQL
    const minValid = [mkEntry(1, { grade: 'good', at: 946684800000 })];
    const maxValid = [mkEntry(1, { grade: 'good', at: 4102444800000 })];
    const jMin = jsReplay(minValid);
    const sMin = await sqlReplay(c, minValid);
    const jMax = jsReplay(maxValid);
    const sMax = await sqlReplay(c, maxValid);

    let sqlOutOfRangeRejected = false;
    try {
      await sqlReplay(c, [mkEntry(1, { grade: 'good', at: 4102444800001 })]);
    } catch (e) {
      sqlOutOfRangeRejected = e.code === '22023' || e.code === '22003' || /invalid_review_time/i.test(e.message);
    }
    const jsOutOfRangeFiltered = jsReplay([mkEntry(1, { grade: 'good', at: 4102444800001 })]).applied === 0;

    const ok =
      JSON.stringify(jCap) === JSON.stringify(sCap) &&
      jCap.srs.intervalDays === 3650 &&
      JSON.stringify(jMin) === JSON.stringify(sMin) &&
      JSON.stringify(jMax) === JSON.stringify(sMax) &&
      sqlOutOfRangeRejected &&
      jsOutOfRangeFiltered;

    record('SRS-08', '3650-day interval cap (good+hard) & [2000..2100] epoch timestamp bounds', ok ? 'PASS' : 'FAIL', {
      cappedIv: jCap.srs.intervalDays,
      capParity: JSON.stringify(jCap) === JSON.stringify(sCap),
      minMaxParity: JSON.stringify(jMin) === JSON.stringify(sMin) && JSON.stringify(jMax) === JSON.stringify(sMax),
      sqlOutOfRangeRejected,
      jsOutOfRangeFiltered,
    });
  }

  // SRS-09: 10,000 reviews/item cap (Server SQL ingest_review_log + replay AND Client JS CX-WP11-01!)
  {
    // Part A: Server SQL 10,000 cap
    const uidCap = '88888888-8888-4888-8888-888888888888';
    await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'cap10k@example.test')`, [uidCap]);
    const devCap = await asUser(c, uidCap, async (q) => {
      await q(`SELECT eos.upsert_my_profile('CapUser', 'Asia/Ho_Chi_Minh', 'vi')`);
      const d = (await q(`SELECT eos.register_device('CapDev', '0.4.0', '1.3.0') AS id`)).rows[0].id;
      await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
      return d;
    });
    const kidCap = '88888888-0000-4000-8000-000000000001';
    await asUser(c, uidCap, (q) =>
      q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
        devCap,
        '88888888-1111-4000-8000-000000000001',
        JSON.stringify([
          {
            record: {
              knowledgeId: kidCap,
              type: 'vocabulary',
              title: 'cap10k',
              fields: { term: 'cap10k', meaning: 'trần' },
              note: '',
              tags: [],
              mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
              learningStatus: 'new',
              origin: 'user',
              reviewState: 'confirmed',
              senseKey: '',
              testData: false,
              schemaVersion: '1.3.0',
              createdAt: 1796083200000,
              updatedAt: 1796083200000,
            },
          },
        ]),
      ])
    );
    // Bulk seed 9,999 valid historical review rows directly as postgres (same schema constraints), then test 10,000th + 10,001st via eos.ingest_review_log!
    const tCap0 = 1750000000000;
    await c.query(
      `INSERT INTO eos.knowledge_review_log
        (user_id, review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew, install_id, client_seq, test_data, schema_version, content_hash, source_device_id)
       SELECT
        $1::uuid,
        ('88888888-9999-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        $2::uuid,
        'graded',
        'good',
        NULL,
        to_timestamp(($3::bigint + i) / 1000.0),
        to_timestamp(($3::bigint + i) / 1000.0),
        false,
        $4::uuid,
        i,
        false,
        '1.3.0',
        repeat(md5(i::text), 2),
        $5::uuid
       FROM generate_series(1, 9999) AS i`,
      [uidCap, kidCap, tCap0, INSTS[0], devCap]
    );
    const res10k = await asUser(c, uidCap, async (q) =>
      (
        await q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb) AS r`, [
          devCap,
          '88888888-2222-4000-8000-000000000001',
          JSON.stringify([
            mkEntry(10000, { rid: '88888888-9999-4000-8000-000000010000', kid: kidCap, grade: 'good', at: tCap0 + 10000 }),
            mkEntry(10001, { rid: '88888888-9999-4000-8000-000000010001', kid: kidCap, grade: 'good', at: tCap0 + 10001 }),
          ]),
        ])
      ).rows[0].r
    );
    const srvReplay10k = await asUser(c, uidCap, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidCap])).rows[0].r);
    const srvCount = (await c.query(`SELECT count(*)::int AS n FROM eos.knowledge_review_log WHERE knowledge_id = $1`, [kidCap])).rows[0].n;

    // Part B: Independent CX-WP11-01 verification via JsonExport.importText (10,001 rejected atomically, 10,000 accepted & idempotent, 9,999+2 rejected atomically)
    const buildCodexBundle = async (n, offset = 0) => {
      const src = extEnv.backend();
      const { knowledgeId } = await src.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'cx-verify', meaning: 'kiểm chứng' } });
      const b = await src.LAC.JsonExport.buildBundle({ db: src.db, settings: src.LAC.Constants.DEFAULT_SETTINGS, selectorVersion: 'g1-audit' });
      b.data.reviewLog = Array.from({ length: n }, (_, i) => ({
        reviewId: mkUuid('eeee0001', offset + i + 1),
        knowledgeId,
        kind: 'graded',
        grade: 'good',
        status: null,
        reviewedAt: 1790000000000 + offset + i,
        createdAt: 1790000000000 + offset + i,
        installId: INSTS[0],
        clientSeq: offset + i + 1,
        effectiveAt: null,
        clockSkew: false,
        schemaVersion: '1.3.0',
        testData: false,
      }));
      b.counts.reviewLog = n;
      return { bundle: b, knowledgeId };
    };

    // B1: 10,001 rejected atomically
    const x1 = extEnv.backend();
    const { bundle: b10001 } = await buildCodexBundle(10001);
    let err10001 = null;
    try {
      await x1.LAC.JsonExport.importText({ db: x1.db, text: JSON.stringify(b10001) });
    } catch (e) {
      err10001 = e.code;
    }
    const storedAfter10001 = (await x1.db.getAll('reviewLog')).length;
    const knowledgeAfter10001 = (await x1.db.getAll('knowledge')).length;

    // B2: 10,000 accepted + idempotent re-import + v2 replay = intervalDays 3, reviewCount 10000
    const x2 = extEnv.backend();
    const { bundle: b10000 } = await buildCodexBundle(10000);
    await x2.LAC.JsonExport.importText({ db: x2.db, text: JSON.stringify(b10000) });
    await x2.LAC.JsonExport.importText({ db: x2.db, text: JSON.stringify(b10000) });
    const storedAfter10000 = (await x2.db.getAll('reviewLog')).length;
    const k10000 = (await x2.db.getAll('knowledge'))[0];

    // B3: 9,999 existing + 2 new rejected atomically (stays at 9,999)
    const x3 = extEnv.backend();
    const { bundle: b9999, knowledgeId: kidSplit } = await buildCodexBundle(9999, 0);
    await x3.LAC.JsonExport.importText({ db: x3.db, text: JSON.stringify(b9999) });
    const bPlus2 = JSON.parse(JSON.stringify(b9999));
    bPlus2.data.reviewLog = [10000, 10001].map((seq) => ({
      reviewId: mkUuid('eeee0001', seq),
      knowledgeId: kidSplit,
      kind: 'graded',
      grade: 'good',
      status: null,
      reviewedAt: 1790000000000 + seq,
      createdAt: 1790000000000 + seq,
      installId: INSTS[0],
      clientSeq: seq,
      effectiveAt: null,
      clockSkew: false,
      schemaVersion: '1.3.0',
      testData: false,
    }));
    bPlus2.counts.reviewLog = 2;
    let errPlus2 = null;
    try {
      await x3.LAC.JsonExport.importText({ db: x3.db, text: JSON.stringify(bPlus2) });
    } catch (e) {
      errPlus2 = e.code;
    }
    const storedAfterPlus2 = (await x3.db.getAll('reviewLog')).length;

    const ok =
      res10k.counts.accepted === 1 &&
      res10k.counts.rejected === 1 &&
      res10k.rejected[0]?.reason === 'review_log_full' &&
      srvCount === 10000 &&
      srvReplay10k.srs.reviewCount === 10000 &&
      srvReplay10k.srs.intervalDays === 3 &&
      err10001 === 'review_log_limit' &&
      storedAfter10001 === 0 &&
      knowledgeAfter10001 === 0 &&
      storedAfter10000 === 10000 &&
      k10000.srs.reviewCount === 10000 &&
      k10000.srs.intervalDays === 3 &&
      errPlus2 === 'review_log_limit' &&
      storedAfterPlus2 === 9999;

    record('SRS-09', '10,000 reviews/item cap (SQL ingest/replay + Client JS CX-WP11-01)', ok ? 'PASS' : 'FAIL', {
      serverCounts: res10k.counts,
      server10001stReason: res10k.rejected[0]?.reason,
      srvCount,
      srvReplay10k: { reviewCount: srvReplay10k.srs.reviewCount, intervalDays: srvReplay10k.srs.intervalDays },
      cxWp1101: {
        err10001,
        storedAfter10001,
        knowledgeAfter10001,
        storedAfter10000,
        k10000Srs: { reviewCount: k10000.srs.reviewCount, intervalDays: k10000.srs.intervalDays },
        errPlus2,
        storedAfterPlus2,
      },
    });
  }

  // SRS-10: Deleted item anti-resurrection under 0014
  {
    const uidDel = '99999999-9999-4999-8999-999999999999';
    await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'del14@example.test')`, [uidDel]);
    const devDel = await asUser(c, uidDel, async (q) => {
      await q(`SELECT eos.upsert_my_profile('DelUser', 'Asia/Ho_Chi_Minh', 'vi')`);
      const d = (await q(`SELECT eos.register_device('DelDev', '0.4.0', '1.3.0') AS id`)).rows[0].id;
      await q(`SELECT eos.record_consent('remote_sync_knowledge', true, '1.0', '{}'::jsonb, $1)`, [d]);
      return d;
    });
    const kidDel = '99999999-0000-4000-8000-000000000001';
    await asUser(c, uidDel, (q) =>
      q(`SELECT eos.ingest_entity_snapshots($1, $2, 'knowledge', $3::jsonb)`, [
        devDel,
        '99999999-1111-4000-8000-000000000001',
        JSON.stringify([
          {
            record: {
              knowledgeId: kidDel,
              type: 'vocabulary',
              title: 'todelete',
              fields: { term: 'todelete', meaning: 'xoá' },
              note: '',
              tags: [],
              mastery: { level: 0, label: null, reviewCount: 0, lastReviewedAt: null },
              learningStatus: 'new',
              origin: 'user',
              reviewState: 'confirmed',
              senseKey: '',
              testData: false,
              schemaVersion: '1.3.0',
              createdAt: 1796083200000,
              updatedAt: 1796083200000,
            },
          },
        ]),
      ])
    );
    await asUser(c, uidDel, (q) => q(`SELECT eos.delete_my_records('knowledge', ARRAY[$1])`, [kidDel]));
    const lateRev = await asUser(c, uidDel, async (q) =>
      (
        await q(`SELECT eos.ingest_review_log($1, $2, $3::jsonb) AS r`, [
          devDel,
          '99999999-2222-4000-8000-000000000001',
          JSON.stringify([mkEntry(1, { rid: '99999999-3333-4000-8000-000000000001', kid: kidDel, grade: 'good', at: T0 })]),
        ])
      ).rows[0].r
    );
    const replayDel = await asUser(c, uidDel, async (q) => (await q(`SELECT eos.knowledge_srs_replay($1) AS r`, [kidDel])).rows[0].r);
    const ok = lateRev.rejected?.[0]?.reason === 'deleted_on_server' && replayDel?.srs === null && replayDel?.applied === 0;
    record('SRS-10', 'Anti-resurrection: late review on deleted knowledge rejected & replay returns null', ok ? 'PASS' : 'FAIL', {
      lateRevReason: lateRev.rejected?.[0]?.reason,
      replayDel,
    });
  }
} finally {
  await c.end().catch(() => {});
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
}

const outPath = path.join(REPO, 'docs/g1-audit/evidence/probe-srs-v2-adversarial.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
console.log(`\nSaved SRS v2 probe evidence to ${path.relative(REPO, outPath)}`);
const hardFails = results.filter((r) => r.status === 'FAIL');
process.exit(hardFails.length ? 1 : 0);
