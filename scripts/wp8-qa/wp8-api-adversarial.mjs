// Independent WP8 API Adversarial Probe Suite (Antigravity QA — checkpoint c1c7654)
// Local stack ONLY (PG17 + GoTrue + local gateway). Synthetic data ONLY. Zero production source edits.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const { gateway, signIn, api, uuid, superDb, readStackEnv } = await import(path.join(REPO, 'backend', 'tests', 'helpers.js'));

const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const RE = requireExt('./extension/src/shared/reviewEngine.js');

const DAY = 86400000;
const HOUR = 3600000;
const INSTALL = '00000000-0000-4000-8000-0000000000a8';

let seq = 0;
function k13(type, title, createdAt, over = {}) {
  return {
    knowledgeId: uuid(), type, title,
    fields: { term: title, meaning: 'nghĩa tổng hợp ' + title },
    note: '', tags: ['wp8-qa'], errorCategory: null, source: null,
    mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
    origin: 'user', testData: false, createdAt, updatedAt: createdAt,
    schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null,
    reviewState: 'confirmed', learningStatus: 'new', ...over,
  };
}
function rev(knowledgeId, at, over = {}) {
  seq += 1;
  return {
    reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null,
    reviewedAt: at, installId: INSTALL, clientSeq: seq,
    effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0',
    createdAt: at, testData: false, ...over,
  };
}
async function user13(base, tz = 'Asia/Ho_Chi_Minh') {
  const u = await signIn(base);
  if (tz !== null) {
    const mr = await api(base, u.token, 'PATCH', '/v1/me', { timezone: tz });
    assert.equal(mr.status, 200, `PATCH /v1/me failed: ${mr.text}`);
  }
  const d = await api(base, u.token, 'POST', '/v1/devices', { label: 'QA-WP8', extensionVersion: '0.4.0', schemaVersion: '1.3.0' });
  assert.equal(d.status, 201, d.text);
  u.deviceId = d.body.deviceId;
  for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
    const c = await api(base, u.token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-20' });
    assert.ok(c.status === 200 || c.status === 201, c.text);
  }
  return u;
}
async function pushK(base, u, records) {
  for (let i = 0; i < records.length; i += 50) {
    const r = await api(base, u.token, 'POST', '/v1/sync/entities/knowledge', {
      deviceId: u.deviceId, batchId: uuid(),
      records: records.slice(i, i + 50).map((record) => ({ record })),
    });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.counts.rejected, 0, r.text);
  }
}
async function pushR(base, u, entries) {
  for (let i = 0; i < entries.length; i += 50) {
    const r = await api(base, u.token, 'POST', '/v1/sync/review-log', {
      deviceId: u.deviceId, batchId: uuid(), entries: entries.slice(i, i + 50),
    });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.counts.rejected, 0, r.text);
  }
}
async function pullAll(base, u, p, extra = '') {
  const out = [];
  let after = 0;
  for (let i = 0; i < 200; i++) {
    const r = await api(base, u.token, 'GET', `${p}?after=${after}&limit=100${extra}`);
    assert.equal(r.status, 200, r.text);
    out.push(...r.body.items.map((x) => x.record));
    if (!r.body.hasMore) return out;
    after = r.body.nextCursor;
  }
  throw new Error('pullAll loop limit');
}
async function dueAll(base, u, group, limit = 200) {
  const items = [];
  let after = '';
  let pages = 0;
  for (;;) {
    const r = await api(base, u.token, 'GET', `/v1/knowledge/due?group=${group}&limit=${limit}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    assert.equal(r.status, 200, r.text);
    items.push(...r.body.items);
    pages += 1;
    if (!r.body.hasMore) return { items, pages, total: r.body.total };
    after = r.body.nextCursor;
    assert.ok(pages < 300, 'dueAll infinite loop');
  }
}

const results = [];
async function probe(id, title, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    const ms = Math.round(performance.now() - t0);
    results.push({ id, title, status: 'PASS', ms, detail });
    console.log(`[PASS] ${id}: ${title} (${ms} ms)`, detail ? JSON.stringify(detail) : '');
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    results.push({ id, title, status: 'FAIL', ms, error: err.message, detail: err.detail || null });
    console.log(`[FAIL] ${id}: ${title} (${ms} ms) -> ${err.message}`);
  }
}

const g = await gateway();
try {
  // API-01: Auth, Method & Forged JWT hardening
  await probe('API-01', 'Auth, forged JWT, and non-GET method hardening', async () => {
    const fakeJwt = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.'
      + Buffer.from('{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","exp":4102444800}').toString('base64url') + '.invalidsig';
    for (const p of ['/v1/knowledge/progress', '/v1/knowledge/due']) {
      assert.equal((await api(g.url, null, 'GET', p)).status, 401);
      assert.equal((await api(g.url, fakeJwt, 'GET', p)).status, 401);
    }
    const u = await signIn(g.url);
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r1 = await api(g.url, u.token, m, '/v1/knowledge/progress', {});
      const r2 = await api(g.url, u.token, m, '/v1/knowledge/due', {});
      assert.equal(r1.status, 405, `${m} /progress -> ${r1.status}`);
      assert.equal(r2.status, 405, `${m} /due -> ${r2.status}`);
    }
    return { checkedMethods: ['POST', 'PUT', 'PATCH', 'DELETE'], forgedJwt: 401 };
  });

  // API-02: Strict Tenant Isolation under concurrent interleaved requests + cursor replay
  await probe('API-02', 'Tenant isolation under concurrent A/B load and cross-tenant cursor replay', async () => {
    const a = await user13(g.url, 'Asia/Ho_Chi_Minh');
    const b = await user13(g.url, 'America/New_York');
    const now = Date.now();
    const kA = Array.from({ length: 12 }, (_, i) => k13('vocabulary', `tenantA-${i}`, now - (i + 2) * DAY));
    const kB = Array.from({ length: 5 }, (_, i) => k13('collocation', `tenantB-${i}`, now - (i + 2) * DAY));
    await pushK(g.url, a, kA);
    await pushK(g.url, b, kB);
    await pushR(g.url, a, kA.slice(0, 6).map((k) => rev(k.knowledgeId, now - 3 * DAY)));
    await pushR(g.url, b, kB.slice(0, 2).map((k) => rev(k.knowledgeId, now - HOUR)));

    // Cross-tenant cursor replay
    const pageA = await api(g.url, a.token, 'GET', '/v1/knowledge/due?group=all&limit=2');
    assert.equal(pageA.status, 200);
    assert.ok(pageA.body.nextCursor);
    for (const grp of ['all', 'due', 'new', 'upcoming']) {
      const leak = await api(g.url, b.token, 'GET', `/v1/knowledge/due?group=${grp}&limit=50&after=${encodeURIComponent(pageA.body.nextCursor)}`);
      assert.equal(leak.status, 200);
      for (const it of leak.body.items) assert.ok(!it.title.startsWith('tenantA-'), `LEAKED A item to B: ${it.title}`);
    }

    // 20 concurrent interleaved requests for A and B
    const jobs = [];
    for (let i = 0; i < 10; i++) {
      jobs.push(api(g.url, a.token, 'GET', '/v1/knowledge/progress').then((r) => ({ who: 'A', type: 'p', r })));
      jobs.push(api(g.url, b.token, 'GET', '/v1/knowledge/progress').then((r) => ({ who: 'B', type: 'p', r })));
      jobs.push(api(g.url, a.token, 'GET', '/v1/knowledge/due?group=all&limit=50').then((r) => ({ who: 'A', type: 'd', r })));
      jobs.push(api(g.url, b.token, 'GET', '/v1/knowledge/due?group=all&limit=50').then((r) => ({ who: 'B', type: 'd', r })));
    }
    const out = await Promise.all(jobs);
    for (const x of out) {
      assert.equal(x.r.status, 200);
      if (x.who === 'A' && x.type === 'p') {
        assert.equal(x.r.body.totals.knowledge, 12);
        assert.equal(x.r.body.timezone, 'Asia/Ho_Chi_Minh');
      } else if (x.who === 'B' && x.type === 'p') {
        assert.equal(x.r.body.totals.knowledge, 5);
        assert.equal(x.r.body.timezone, 'America/New_York');
      } else if (x.who === 'A' && x.type === 'd') {
        assert.equal(x.r.body.items.length, 12);
        assert.ok(x.r.body.items.every((it) => it.title.startsWith('tenantA-')));
      } else if (x.who === 'B' && x.type === 'd') {
        assert.equal(x.r.body.items.length, 5);
        assert.ok(x.r.body.items.every((it) => it.title.startsWith('tenantB-')));
      }
    }
    return { concurrentCalls: out.length, leaks: 0 };
  });

  // API-03: Invalid IANA timezone saved via PATCH /v1/me -> crashes /progress, /due, /analytics?
  await probe('API-03', 'Invalid IANA timezone via PATCH /v1/me resilience (finding probe)', async () => {
    const u = await signIn(g.url);
    const badTz = 'Mars/Olympus';
    const patch = await api(g.url, u.token, 'PATCH', '/v1/me', { timezone: badTz });
    const prog = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    const due = await api(g.url, u.token, 'GET', '/v1/knowledge/due');
    const daily = await api(g.url, u.token, 'GET', '/v1/analytics/daily');
    const summary = {
      patchStatus: patch.status,
      patchError: patch.body?.error?.code || null,
      progressStatus: prog.status,
      progressError: prog.body?.error || null,
      dueStatus: due.status,
      dueError: due.body?.error || null,
      dailyStatus: daily.status,
      dailyError: daily.body?.error || null,
    };
    if (patch.status === 200 && (prog.status !== 200 || due.status !== 200 || daily.status !== 200)) {
      const err = new Error(`PATCH /v1/me accepted invalid timezone "${badTz}" (HTTP 200), then broke /progress=${prog.status}, /due=${due.status}, /analytics/daily=${daily.status}`);
      err.detail = summary;
      throw err;
    }
    assert.equal(patch.status, 400, `Expected PATCH /v1/me to reject invalid IANA zone, got ${patch.status}`);
    return summary;
  });

  // API-04: Query parameter edge cases, cursor overflow, duplicate timestamps tie-break
  await probe('API-04', 'Cursor edge cases, extreme integer bounds, and identical-timestamp tie-breaking', async () => {
    const u = await user13(g.url);
    const fixed = Date.now() - 5 * DAY;
    const recs = Array.from({ length: 15 }, (_, i) => k13('vocabulary', `tie-${i}`, fixed));
    await pushK(g.url, u, recs);
    // Paginate limit=4 across 15 items with IDENTICAL createdAt (tests sort_key tie-breaking by knowledgeId!)
    const all = await dueAll(g.url, u, 'new', 4);
    assert.equal(all.items.length, 15);
    assert.equal(new Set(all.items.map((x) => x.knowledgeId)).size, 15, 'no duplicates on identical timestamp');
    assert.equal(all.pages, 4);

    // Extreme boundary cursor values allowed by regex ^(-?\d{1,15})\|uuid$
    const zeroUuid = '00000000-0000-4000-8000-000000000000';
    for (const c of [`-999999999999999|${zeroUuid}`, `999999999999999|${zeroUuid}`, `0|${zeroUuid}`]) {
      const r = await api(g.url, u.token, 'GET', `/v1/knowledge/due?group=all&after=${encodeURIComponent(c)}`);
      assert.equal(r.status, 200, `valid extreme cursor ${c} -> ${r.status} ${r.text}`);
    }
    // Invalid cursors & params must return 400
    for (const bad of [
      `/v1/knowledge/due?after=${encodeURIComponent(`9999999999999999|${zeroUuid}`)}`, // 16 digits
      `/v1/knowledge/due?after=${encodeURIComponent(`123|${zeroUuid}|extra`)}`,
      `/v1/knowledge/due?limit=-5`,
      `/v1/knowledge/due?limit=1.5`,
      `/v1/knowledge/due?group=ALL`,
      `/v1/knowledge/due?group=overdue' OR '1'='1`,
    ]) {
      const r = await api(g.url, u.token, 'GET', bad);
      assert.equal(r.status, 400, `expected 400 for ${bad}, got ${r.status}`);
    }
    return { tieBreakItems: all.items.length, tieBreakPages: all.pages, extremeCursors: '200 OK', invalidParams: '400 OK' };
  });

  // API-05: Independent SRS v2 (0014 ADR-0007) edge-case parity vs real extension ReviewEngine
  await probe('API-05', 'Independent SRS v2 (±1 ms 24h boundary, out-of-order, status transitions, clock skew) parity with ReviewEngine', async () => {
    const u = await user13(g.url, 'Asia/Ho_Chi_Minh');
    const now = Date.now();
    const K = {
      // Base good -> due in +1d, then good -> due in +3d (at t0 + 4d).
      // Review at t0 + 4d - 24h - 1000ms (1s MORE than 24h early -> must NOT advance interval!)
      earlyNoAdvance: k13('vocabulary', 'early-over-24h', now - 20 * DAY),
      // Review at t0 + 4d - 24h + 1000ms (1s LESS than 24h early -> MUST advance interval!)
      earlyWithin24h: k13('vocabulary', 'early-under-24h', now - 20 * DAY),
      // Early review with grade='again' (>24h early) -> MUST consolidate / reset interval to 1 day!
      earlyAgain: k13('vocabulary', 'early-again', now - 20 * DAY),
      // Out-of-order ingestion (push newer first, then older)
      outOfOrder: k13('vocabulary', 'out-of-order', now - 20 * DAY),
      // Mastered -> then 'again' -> back to consolidate
      masteredThenAgain: k13('vocabulary', 'mastered-lapsed', now - 20 * DAY),
      // Archived with a review today (check parity of reviewsToday / weeks exclusion)
      archivedReviewedToday: k13('vocabulary', 'archived-today', now - 10 * DAY),
      // Clock skew +10d future
      skew10d: k13('vocabulary', 'skew-10d', now - 15 * DAY),
      // DST-safe check: also included in progress
      hardChain: k13('collocation', 'hard-chain', now - 20 * DAY),
    };
    await pushK(g.url, u, Object.values(K));

    const t0 = now - 10 * DAY;
    const t1 = t0 + 1 * DAY; // due was t0+1d, on-time good -> interval 3d -> due t1 + 3d (= t0 + 4d)
    const dueAfterT1 = t1 + 3 * DAY;

    const L = [
      // earlyNoAdvance: t0 good (due t0+1d), t1 good (due t1+3d), then early by 24h + 1000ms (good -> must NOT advance)
      rev(K.earlyNoAdvance.knowledgeId, t0),
      rev(K.earlyNoAdvance.knowledgeId, t1),
      rev(K.earlyNoAdvance.knowledgeId, dueAfterT1 - DAY - 1000, { grade: 'good' }),

      // earlyWithin24h: t0 good, t1 good, then early by 24h - 1000ms (good -> MUST advance!)
      rev(K.earlyWithin24h.knowledgeId, t0),
      rev(K.earlyWithin24h.knowledgeId, t1),
      rev(K.earlyWithin24h.knowledgeId, dueAfterT1 - DAY + 1000, { grade: 'good' }),

      // earlyAgain: t0 good, t1 good, then early by 48h with 'again' -> resets to 1d & lapses=1
      rev(K.earlyAgain.knowledgeId, t0),
      rev(K.earlyAgain.knowledgeId, t1),
      rev(K.earlyAgain.knowledgeId, dueAfterT1 - 2 * DAY, { grade: 'again' }),

      // outOfOrder: push newer first, older second
      rev(K.outOfOrder.knowledgeId, now - 2 * DAY, { grade: 'good' }),
      rev(K.outOfOrder.knowledgeId, now - 6 * DAY, { grade: 'good' }),

      // masteredThenAgain: status_set mastered, then graded again
      rev(K.masteredThenAgain.knowledgeId, now - 5 * DAY, { kind: 'status_set', grade: null, status: 'mastered' }),
      rev(K.masteredThenAgain.knowledgeId, now - 2 * HOUR, { grade: 'again' }),

      // archivedReviewedToday: graded good 30m ago, then archived 10m ago
      rev(K.archivedReviewedToday.knowledgeId, now - 30 * 60000, { grade: 'good' }),
      rev(K.archivedReviewedToday.knowledgeId, now - 10 * 60000, { kind: 'status_set', grade: null, status: 'archived' }),

      // skew10d: future +10d
      rev(K.skew10d.knowledgeId, now + 10 * DAY, { grade: 'good' }),

      // hardChain: hard -> hard -> hard
      rev(K.hardChain.knowledgeId, now - 8 * DAY, { grade: 'hard' }),
      rev(K.hardChain.knowledgeId, now - 6 * DAY, { grade: 'hard' }),
      rev(K.hardChain.knowledgeId, now - 4 * DAY, { grade: 'hard' }),
    ];
    await pushR(g.url, u, L);
    // Push duplicate reviewId to verify idempotency
    await pushR(g.url, u, [L[0]]);

    const p = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    assert.equal(p.status, 200, p.text);
    const all = await dueAll(g.url, u, 'all', 50);
    const srvNow = Date.parse(p.body.generatedAt);

    const knowledge = await pullAll(g.url, u, '/v1/sync/changes/knowledge', '&clientSchema=1.3.0');
    const reviewLog = await pullAll(g.url, u, '/v1/sync/changes/review-log');
    const plan = RE.buildPlan({ knowledge, reviewLog, now: srvNow, offsetMinutes: 420 });
    const prog = RE.progress(plan, reviewLog);

    const srvMap = new Map(all.items.map((x) => [x.knowledgeId, x]));
    // Verify SRS v2 early-review rule specifically!
    assert.equal(srvMap.get(K.earlyNoAdvance.knowledgeId).intervalDays, 3, '>24h early good must keep intervalDays=3');
    assert.ok(srvMap.get(K.earlyWithin24h.knowledgeId).intervalDays > 3, '<24h early good must advance intervalDays > 3');
    assert.equal(srvMap.get(K.earlyAgain.knowledgeId).intervalDays, 1, '>24h early again must reset intervalDays=1');
    assert.equal(srvMap.get(K.earlyAgain.knowledgeId).lapses, 1);
    assert.equal(srvMap.get(K.masteredThenAgain.knowledgeId).group, 'consolidate');
    // Note: ingest_review_log clamps future reviewedAt to server_received_at (effective_at) and sets clock_skew=true,
    // so knowledgeProgress.js's last_at > now+5m check yields clockAnomaly=false (matching ReviewEngine on pulled data).
    const skewSrv = srvMap.get(K.skew10d.knowledgeId);
    const skewLog = reviewLog.find((e) => e.knowledgeId === K.skew10d.knowledgeId);
    assert.equal(skewLog.clockSkew, true, 'ingest_review_log must mark future +10d review clockSkew=true');
    assert.ok(skewLog.effectiveAt <= srvNow + 60000, 'ingest_review_log must clamp effectiveAt <= server_received_at');
    assert.equal(srvMap.get(K.archivedReviewedToday.knowledgeId).group, 'archived');

    // Full exact parity vs ReviewEngine
    for (const r of plan.rows) {
      const s = srvMap.get(r.k.knowledgeId);
      const rs = r.st.srs || {};
      assert.equal(s.group, r.group, `group mismatch ${r.k.title}`);
      assert.equal(s.dueAt, r.st.dueAt, `dueAt mismatch ${r.k.title}`);
      assert.equal(s.intervalDays, rs.intervalDays ?? null, `intervalDays mismatch ${r.k.title}`);
      assert.equal(s.lapses, rs.lapses ?? null, `lapses mismatch ${r.k.title}`);
      assert.equal(s.streak, rs.streak ?? null, `streak mismatch ${r.k.title}`);
      assert.equal(s.clockAnomaly, r.st.clockAnomaly, `clockAnomaly mismatch ${r.k.title}`);
      assert.equal(s.learningStatus, r.st.learningStatus, `learningStatus mismatch ${r.k.title}`);
    }
    assert.equal(p.body.reviewsToday, prog.reviewsToday, 'reviewsToday parity');
    assert.equal(p.body.itemsToday, prog.itemsToday, 'itemsToday parity');
    assert.equal(p.body.totalReviews, prog.totalReviews, 'totalReviews parity');
    assert.deepEqual(p.body.counts, {
      overdue: plan.counts.overdue, dueToday: plan.counts.dueToday, due: plan.counts.due,
      new: plan.counts.new, consolidate: plan.counts.consolidate, mastered: plan.counts.mastered,
      upcoming: plan.counts.upcoming,
    });
    return {
      earlyNoAdvanceInterval: srvMap.get(K.earlyNoAdvance.knowledgeId).intervalDays,
      earlyWithin24hInterval: srvMap.get(K.earlyWithin24h.knowledgeId).intervalDays,
      earlyAgainInterval: srvMap.get(K.earlyAgain.knowledgeId).intervalDays,
      skew10dClockSkewFlag: skewLog.clockSkew,
      skew10dProgressClockAnomaly: skewSrv.clockAnomaly,
      archivedExcludedFromReviewsToday: p.body.reviewsToday === prog.reviewsToday,
      reviewsToday: p.body.reviewsToday,
    };
  });

  // API-06: Timezone DST boundary (America/New_York & Pacific/Auckland) + bare user without profile
  await probe('API-06', 'DST timezones (America/New_York, Pacific/Auckland) and profile-less UTC default', async () => {
    const bare = await signIn(g.url);
    const pBare = await api(g.url, bare.token, 'GET', '/v1/knowledge/progress');
    assert.equal(pBare.status, 200);
    assert.equal(pBare.body.timezone, 'UTC');

    const ny = await user13(g.url, 'America/New_York');
    const pNy = await api(g.url, ny.token, 'GET', '/v1/knowledge/progress');
    assert.equal(pNy.status, 200);
    assert.equal(pNy.body.timezone, 'America/New_York');
    assert.match(pNy.body.dayStart, /T0[45]:00:00\.000Z$/);

    const nz = await user13(g.url, 'Pacific/Auckland');
    const pNz = await api(g.url, nz.token, 'GET', '/v1/knowledge/progress');
    assert.equal(pNz.status, 200);
    assert.equal(pNz.body.timezone, 'Pacific/Auckland');
    return { utc: pBare.body.dayStart, ny: pNy.body.dayStart, nz: pNz.body.dayStart };
  });

  // API-07: Performance Stress Benchmark (WP8-F04) — 1,000 items + 6,000 reviews (incl. 1 item × 1,005 reviews)
  await probe('API-07', 'Performance stress benchmark (1,000 items + 6,000 reviews, incl. 1 heavy item with 1,005 reviews)', async () => {
    const u = await user13(g.url, 'Asia/Ho_Chi_Minh');
    const now = Date.now();
    await superDb(async (c) => {
      await c.query('BEGIN');
      try {
        const kids = [];
        let chSeq = 9000000;
        for (let i = 0; i < 1000; i++) {
          const id = uuid();
          kids.push(id);
          chSeq += 1;
          const created = new Date(now - (60 + (i % 40)) * DAY - i * 1000).toISOString();
          await c.query(
            `INSERT INTO eos.knowledge_entries
              (user_id, knowledge_id, type, title, fields, mastery_level, origin, test_data, schema_version,
               learning_status, sense_key, client_created_at, client_updated_at, source_device_id, change_seq)
             VALUES ($1, $2, $3, $4, $5::jsonb, 1, 'user', false, '1.3.0',
               'new', '', $6::timestamptz, $6::timestamptz, $7, $8)`,
            [u.userId, id, i % 2 === 0 ? 'vocabulary' : 'collocation', `stress-${String(i).padStart(4, '0')}`,
              JSON.stringify({ term: `stress-${i}`, meaning: `nghĩa ${i}` }), created, u.deviceId, chSeq],
          );
        }
        // 5 reviews per item = 5,000 reviews
        let cseq = 0;
        const h64 = (s) => crypto.createHash('sha256').update(s).digest('hex');
        for (let i = 0; i < 1000; i++) {
          for (let j = 0; j < 5; j++) {
            cseq += 1;
            chSeq += 1;
            const rid = uuid();
            const at = new Date(now - (30 - j * 5) * DAY - i * 100).toISOString();
            await c.query(
              `INSERT INTO eos.knowledge_review_log
                (user_id, review_id, knowledge_id, kind, grade, reviewed_at, effective_at, clock_skew,
                 install_id, client_seq, content_hash, test_data, schema_version, source_device_id, change_seq)
               VALUES ($1, $2, $3, 'graded', $4, $5::timestamptz, $5::timestamptz, false,
                 $6, $7, $8, false, '1.3.0', $9, $10)`,
              [u.userId, rid, kids[i], (i + j) % 7 === 0 ? 'again' : 'good', at, INSTALL, cseq, h64(rid), u.deviceId, chSeq],
            );
          }
        }
        // Heavy item kids[0] gets +1,000 extra reviews (total 1,005 reviews on one item)
        for (let j = 0; j < 1000; j++) {
          cseq += 1;
          chSeq += 1;
          const rid = uuid();
          const at = new Date(now - 50 * DAY + j * 30 * 60000).toISOString();
          await c.query(
            `INSERT INTO eos.knowledge_review_log
              (user_id, review_id, knowledge_id, kind, grade, reviewed_at, effective_at, clock_skew,
               install_id, client_seq, content_hash, test_data, schema_version, source_device_id, change_seq)
             VALUES ($1, $2, $3, 'graded', $4, $5::timestamptz, $5::timestamptz, false,
               $6, $7, $8, false, '1.3.0', $9, $10)`,
            [u.userId, rid, kids[0], j % 10 === 0 ? 'hard' : 'good', at, INSTALL, cseq, h64(rid), u.deviceId, chSeq],
          );
        }
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    });

    const t0 = performance.now();
    const p1 = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    const msProgressCold = Math.round(performance.now() - t0);
    assert.equal(p1.status, 200, p1.text);
    assert.equal(p1.body.totals.knowledge, 1000);

    const t1 = performance.now();
    const p2 = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    const msProgressWarm = Math.round(performance.now() - t1);
    assert.equal(p2.status, 200);

    const t2 = performance.now();
    const due50 = await api(g.url, u.token, 'GET', '/v1/knowledge/due?group=due&limit=50');
    const msDue50 = Math.round(performance.now() - t2);
    assert.equal(due50.status, 200);

    const t3 = performance.now();
    const all = await dueAll(g.url, u, 'all', 200);
    const msDueAll5Pages = Math.round(performance.now() - t3);
    assert.equal(all.items.length, 1000);
    assert.equal(all.pages, 5);
    assert.equal(new Set(all.items.map((x) => x.knowledgeId)).size, 1000);

    return {
      items: 1000, totalReviews: 6000, heavyItemReviews: 1005,
      msProgressCold, msProgressWarm, msDue50, msDueAll5Pages,
      underTimeout15s: msProgressCold < 15000 && msDueAll5Pages < 15000,
    };
  });
} finally {
  await g.close();
}

// API-08: REAL DB stopped at migration 0013 (db_version = 0.3.2, NO 0014 installed!)
await probe('API-08', 'Real DB at migration 0013 (0.3.2, no 0014 installed): minDb returns 503 while /v1/knowledge & /v1/sessions still 200', async () => {
  const dbName = 'eos_wp8_m13';
  const psql = (db, sql) => execFileSync('docker', ['exec', '-i', 'eosdb', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', db], { input: sql, encoding: 'utf8' });
  const migDir = path.join(REPO, 'central-db', 'supabase', 'migrations');
  const migs = fs.readdirSync(migDir).filter((f) => /^\d{14}_.*\.sql$/.test(f) && !f.includes('srs_v2_early_review')).sort();
  assert.equal(migs.length, 13, `expected 13 migrations before 0014, got ${migs.length}: ${migs.join(', ')}`);

  const gMain = await gateway();
  let token;
  try {
    const u = await signIn(gMain.url);
    token = u.token;
  } finally {
    await gMain.close();
  }

  psql('postgres', `DROP DATABASE IF EXISTS ${dbName}; CREATE DATABASE ${dbName};`);
  try {
    const stub = fs.readFileSync(path.join(REPO, 'central-db', 'scripts', 'supabase-compat-shim.sql'), 'utf8');
    psql(dbName, stub);
    for (const f of migs) {
      psql(dbName, fs.readFileSync(path.join(migDir, f), 'utf8'));
    }
    const ver = psql(dbName, `SELECT value FROM eos.db_meta WHERE key = 'db_version';`).trim();
    assert.ok(ver.includes('0.3.2'), `expected 0.3.2, got ${ver}`);
    const srsVer = psql(dbName, `SELECT coalesce((SELECT value FROM eos.db_meta WHERE key = 'srs_algorithm_version'), 'none');`).trim();
    assert.ok(!srsVer.includes('\n 2'), `0014 srs_algorithm_version=2 must not exist on 0.3.2: ${srsVer}`);

    psql(dbName, `GRANT CONNECT ON DATABASE ${dbName} TO eos_api_local;`);
    const dbUrl13 = readStackEnv().EOS_DB_URL.replace(/\/[^/]+$/, '/' + dbName);
    const g13 = await gateway({ EOS_DB_URL: dbUrl13 });
    try {
      const rProg = await api(g13.url, token, 'GET', '/v1/knowledge/progress');
      const rDue = await api(g13.url, token, 'GET', '/v1/knowledge/due');
      const rKnow = await api(g13.url, token, 'GET', '/v1/knowledge?limit=10');
      const rSess = await api(g13.url, token, 'GET', '/v1/sessions?limit=10');
      assert.equal(rProg.status, 503, rProg.text);
      assert.equal(rProg.body.error.code, 'db_version_unsupported');
      assert.ok(rProg.headers.get('retry-after'));
      assert.equal(rDue.status, 503, rDue.text);
      assert.equal(rDue.body.error.code, 'db_version_unsupported');
      assert.equal(rKnow.status, 200, `expected /v1/knowledge 200 on 0.3.2, got ${rKnow.status}: ${rKnow.text}`);
      assert.equal(rSess.status, 200, `expected /v1/sessions 200 on 0.3.2, got ${rSess.status}: ${rSess.text}`);
      return { dbVersion: '0.3.2', progress: 503, due: 503, knowledge: 200, sessions: 200 };
    } finally {
      await g13.close();
    }
  } finally {
    psql('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${dbName}' AND pid <> pg_backend_pid(); DROP DATABASE IF EXISTS ${dbName};`);
  }
});

const summary = {
  checkpoint: 'c1c765454fb6443f822f3121481e9774bf6e0523',
  ranAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  results,
};
fs.writeFileSync(path.join(REPO, 'docs', 'wp8-qa', 'evidence', 'wp8-api-adversarial.json'), JSON.stringify(summary, null, 2));
console.log('\n=== API ADVERSARIAL SUMMARY ===');
console.log(`PASS: ${summary.passed}/${summary.total}, FAIL: ${summary.failed}`);
process.exit(summary.failed > 0 ? 1 : 0);
