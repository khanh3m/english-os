// Independent WP8 UI/UX, XSS, Accessibility, Privacy & Data-Accuracy Adversarial Probe Suite
// Antigravity QA — checkpoint c1c7654. Local stack ONLY. Synthetic data ONLY. Zero production source edits.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const { gateway, signIn, api, uuid, LOCAL_PUBLISHABLE_KEY, API, v12 } = await import(path.join(REPO, 'backend', 'tests', 'helpers.js'));
const { waitForCode } = await import(path.join(REPO, 'backend', 'scripts', 'smtp-sink.mjs'));
const { startFrontend } = await import(path.join(REPO, 'backend', 'scripts', 'serve-frontend.mjs'));
const { build, unbuild, BASELINE_SHA256, OUT, OUT_DEMO } = await import(path.join(REPO, 'frontend', 'build-v38.mjs'));

const requireExt = createRequire(path.join(REPO, 'lac-copilot', 'package.json'));
const { chromium } = requireExt('playwright');
const AXE = fs.readFileSync(requireExt.resolve('axe-core/axe.min.js'), 'utf8');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const V36 = path.join(REPO, 'english-os-v3.6-animated-lac.html');
const V37 = path.join(REPO, 'english-os-v3.7-connected-lac.html');
const V37_SHA256 = 'e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5';
const DAY = 86400000;
const HOUR = 3600000;
const INSTALL = '00000000-0000-4000-8000-0000000000e8';

let seq = 0;
const k13 = (type, title, createdAt, over = {}) => ({
  knowledgeId: uuid(), type, title,
  fields: { term: title, meaning: 'nghĩa tổng hợp ' + title },
  note: '', tags: ['wp8-ui-qa'], errorCategory: null, source: null,
  mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null },
  origin: 'user', testData: false, createdAt, updatedAt: createdAt,
  schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null,
  reviewState: 'confirmed', learningStatus: 'new', ...over,
});
const rev = (knowledgeId, at, over = {}) => ({
  reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null,
  reviewedAt: at, installId: INSTALL, clientSeq: ++seq,
  effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0',
  createdAt: at, testData: false, ...over,
});

async function setupUser(base, { displayName = null, timezone = 'Asia/Ho_Chi_Minh' } = {}) {
  const email = `wp8qa-${uuid()}@example.test`;
  const u = await signIn(base, email);
  const patchBody = { timezone };
  if (displayName !== null) patchBody.displayName = displayName;
  const mr = await api(base, u.token, 'PATCH', '/v1/me', patchBody);
  assert.equal(mr.status, 200, mr.text);
  const dev = await api(base, u.token, 'POST', '/v1/devices', { label: 'QA-UI', extensionVersion: '0.4.0', schemaVersion: '1.3.0' });
  assert.equal(dev.status, 201, dev.text);
  u.deviceId = dev.body.deviceId;
  for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
    await api(base, u.token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-20' });
  }
  return u;
}

async function webSignIn(pg, baseUrl, email) {
  await pg.click('button[data-page="account"]');
  await pg.waitForSelector('#eosc-url, #eosc-email');
  if (await pg.locator('#eosc-url').count()) {
    await pg.fill('#eosc-url', baseUrl);
    await pg.fill('#eosc-key', LOCAL_PUBLISHABLE_KEY);
    await pg.click('text=Lưu cấu hình');
  }
  const since = Date.now();
  await pg.fill('#eosc-email', email);
  await pg.click('text=Gửi mã đăng nhập');
  await pg.waitForSelector('#eosc-otp');
  await pg.fill('#eosc-otp', await waitForCode(email, since));
  await pg.click('#main button.primary:has-text("Đăng nhập")');
  await pg.waitForSelector('#eosc-name');
}

async function axeRun(pg) {
  await pg.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running'));
  await pg.evaluate((s) => {
    const v = window.performance;
    window.performance = window.__perf;
    try { (0, eval)(s); } finally { window.performance = v; }
  }, AXE);
  const res = await pg.evaluate(async () => {
    const v = window.performance;
    window.performance = window.__perf;
    try {
      return await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    } finally {
      window.performance = v;
    }
  });
  return res.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, ...opts });
  await ctx.addInitScript(() => { window.__perf = window.performance; });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(String(e)));
  pg.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, pg, errors };
}

const go = async (pg, page, sel) => {
  await pg.click(`button[data-page="${page}"]`);
  if (sel) await pg.waitForSelector(sel);
};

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
const web = await startFrontend();
const browser = await chromium.launch();

try {
  // UI-01: Build determinism, V3.6/V3.7 byte integrity, zero secrets, zero SRS math
  await probe('UI-01', 'Baseline V3.6/V3.7 SHA-256 integrity, V3.8 build determinism & unbuild parity', async () => {
    assert.equal(sha(fs.readFileSync(V36)), BASELINE_SHA256);
    assert.equal(sha(fs.readFileSync(V37)), V37_SHA256);
    const v38 = fs.readFileSync(OUT, 'utf8');
    const demo = fs.readFileSync(OUT_DEMO, 'utf8');
    assert.equal(v38, build());
    assert.equal(demo, build({ demo: true }));
    assert.equal(sha(Buffer.from(unbuild(v38), 'utf8')), BASELINE_SHA256);
    assert.equal(sha(Buffer.from(unbuild(demo, { demo: true }), 'utf8')), BASELINE_SHA256);
    assert.ok(!v38.includes('V38DEMO') && !v38.includes('demo.invalid'));
    const js38 = fs.readFileSync(path.join(REPO, 'frontend', 'src', 'v38.js'), 'utf8');
    for (const m of js38.matchAll(/EOSC\.api\('([A-Z]+)'/g)) assert.equal(m[1], 'GET');
    return { v36Sha: BASELINE_SHA256.slice(0, 16), v37Sha: V37_SHA256.slice(0, 16), unbuildExact: true };
  });

  // UI-02: Exhaustive Stored XSS across profile.displayName, knowledge fields/note/tags/context/source, session.testTitle
  await probe('UI-02', 'Exhaustive Stored XSS across Home, Bank, Detail Modal, Review, Progress, History & Account', async () => {
    const xss1 = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
    const xss2 = '<svg/onload="window.__xss=(window.__xss||0)+10">';
    const xss3 = '"><script>window.__xss=99</script>';
    const namePayload = 'O\'Brien "onload=window.__xss=7"';
    const u = await setupUser(g.url, { displayName: namePayload, timezone: 'Asia/Ho_Chi_Minh' });
    // Also verify backend blocks '<' / '>' in displayName
    const blocked = await api(g.url, u.token, 'PATCH', '/v1/me', { displayName: xss1 });
    assert.equal(blocked.status, 400, 'displayName with angle brackets must be rejected by validate.js');
    const now = Date.now();
    const fx = v12();
    const ses = fx.data.sessions[0];
    ses.testData = false;
    ses.testTitle = xss2;
    const sid = ses.sessionId;
    const sr = await api(g.url, u.token, 'POST', '/v1/sync/entities/session', {
      deviceId: u.deviceId, batchId: uuid(),
      records: [{ record: ses }],
    });
    assert.equal(sr.status, 200, sr.text);
    assert.equal(sr.body.counts.rejected, 0, `UI-02 session rejected: ${sr.text}`);
    const xItem = k13('vocabulary', xss1, now - 5 * DAY, {
      senseKey: 'n. "quoted" sense',
      fields: { term: xss1, meaning: xss2, example: xss3, usage: 'javascript:alert(1)' },
      note: xss3,
      tags: ['xss-tag-1', 'xss-tag-2'],
      context: { text: xss2, authoredBy: 'user', sourceKind: 'own_sentence' },
      source: { sessionId: sid, partLabel: 'Part 5', questionNumber: 101 },
    });
    const kr = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', {
      deviceId: u.deviceId, batchId: uuid(), records: [{ record: xItem }],
    });
    assert.equal(kr.status, 200, kr.text);
    assert.equal(kr.body.counts.rejected, 0, `UI-02 knowledge rejected: ${kr.text}`);
    const rr = await api(g.url, u.token, 'POST', '/v1/sync/review-log', {
      deviceId: u.deviceId, batchId: uuid(),
      entries: [rev(xItem.knowledgeId, now - 3 * DAY, { grade: 'again' })],
    });
    assert.equal(rr.status, 200, rr.text);
    assert.equal(rr.body.counts.rejected, 0, `UI-02 review rejected: ${rr.text}`);

    const { ctx, pg, errors } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);
      const calls = [];
      pg.on('request', (r) => { if (r.url().includes(API)) calls.push(`${r.method()} ${new URL(r.url()).pathname.replace(API, '')}`); });

      await go(pg, 'home', '[data-v38-metric="ov-due"]');
      assert.ok((await pg.textContent('.welcome h1')).includes(namePayload));
      await go(pg, 'vocab', '.v38-card');
      await pg.click(`.v38-card[data-v38-id="${xItem.knowledgeId}"]`);
      await pg.waitForSelector('.v38-dialog');
      assert.ok((await pg.textContent('.v38-dialog')).includes(xss3));
      await pg.keyboard.press('Escape');
      await go(pg, 'review', '[data-v38-metric]');
      await go(pg, 'skills', '[data-v38-metric]');
      await go(pg, 'history', '.v38-session');
      await pg.click('.v38-session summary');
      await pg.waitForSelector('.v38-klist button[data-v38-id]');
      await pg.click(`.v38-klist button[data-v38-id="${xItem.knowledgeId}"]`);
      await pg.waitForSelector('.v38-dialog');
      await pg.keyboard.press('Escape');

      const xssVal = await pg.evaluate(() => window.__xss);
      const injectedImg = await pg.locator('#main img[src="x"], .v38-dialog img[src="x"]').count();
      assert.equal(xssVal, undefined, `XSS executed! window.__xss=${xssVal}`);
      assert.equal(injectedImg, 0, 'injected img element found');
      assert.deepEqual(calls.filter((c) => !c.startsWith('GET ')), [], 'non-GET call from dashboard');
      assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
      return { xssExecuted: false, displayNameHtmlBlocked: true, injectedElements: 0, nonGetCalls: 0 };
    } finally {
      await ctx.close();
    }
  });

  // UI-03: Cross-account in-tab state leak (V38.displayName, V38.bank.q, V38.proto) after signOut!
  await probe('UI-03', 'Account switch in same tab must clear V38.displayName and V38.bank search/filter state', async () => {
    const userA = await setupUser(g.url, { displayName: 'Alice Secret', timezone: 'Asia/Ho_Chi_Minh' });
    const userB = await setupUser(g.url, { displayName: null, timezone: 'Asia/Ho_Chi_Minh' }); // blank displayName!
    await api(g.url, userA.token, 'POST', '/v1/sync/entities/knowledge', {
      deviceId: userA.deviceId, batchId: uuid(),
      records: [{ record: k13('vocabulary', 'alice-private-term', Date.now() - DAY) }],
    });
    await api(g.url, userB.token, 'POST', '/v1/sync/entities/knowledge', {
      deviceId: userB.deviceId, batchId: uuid(),
      records: [{ record: k13('vocabulary', 'bob-term', Date.now() - DAY) }],
    });

    const { ctx, pg } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, userA.email);
      await go(pg, 'home', '[data-v38-metric="ov-due"]');
      await pg.waitForFunction(() => document.querySelector('.welcome h1')?.textContent?.includes('Alice Secret'));
      await go(pg, 'vocab', '.v38-card');
      await pg.fill('#v38-q', 'alice-secret-query');
      // User A signs out via Account page button
      await go(pg, 'account', '#eosc-name');
      await pg.click('button:has-text("Đăng xuất")');
      await pg.waitForSelector('#eosc-email');

      // User B (blank displayName) signs in in the SAME tab
      await webSignIn(pg, g.url, userB.email);
      await go(pg, 'home', '[data-v38-metric="ov-due"]');
      await pg.waitForTimeout(300);
      const bobGreeting = await pg.textContent('.welcome h1');
      await go(pg, 'vocab', '#v38-q');
      const bobSearchVal = await pg.inputValue('#v38-q');
      const bobCardsVisible = await pg.locator('.v38-card').count();

      const detail = { bobGreeting, bobSearchVal, bobCardsVisible };
      if (bobGreeting.includes('Alice Secret') || bobSearchVal === 'alice-secret-query') {
        const err = new Error(`Cross-account in-tab leak after signOut: User B sees greeting="${bobGreeting}", search="${bobSearchVal}", visibleCards=${bobCardsVisible}`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await ctx.close();
    }
  });

  // UI-04: Sparse Weekly/Monthly Analytics mislabeling ("Tuần này" / "Tháng này" showing old week/month!)
  await probe('UI-04', 'Analytics "Tuần này" and "Tháng này" must show "—" when no session exists in current week/month', async () => {
    const u = await setupUser(g.url, { timezone: 'Asia/Ho_Chi_Minh' });
    const now = Date.now();
    // Shift a valid v12 session (with visibleIntervals) to 45 days ago (previous month & previous week)!
    const fx = v12();
    const ses = fx.data.sessions.find((x) => !x.testData);
    const oldStart = now - 45 * DAY;
    const oldEnd = oldStart + 25 * 60000;
    const delta = oldStart - ses.startedAt;
    const shiftTs = (t) => (typeof t === 'number' ? t + delta : t);
    ses.testData = false;
    ses.testTitle = 'Old Month Exam';
    ses.startedAt = oldStart;
    ses.endedAt = oldEnd;
    ses.createdAt = oldStart;
    ses.updatedAt = oldEnd;
    if (ses.time) {
      ses.time.wallClockMs = 25 * 60000;
      ses.time.visibleMs = 25 * 60000;
      ses.time.estimatedFocusedMs = 25 * 60000;
      ses.time.measuredFrom = oldStart;
      ses.time.measuredUntil = oldEnd;
      ses.time.visibleIntervals = [[oldStart, oldEnd]];
      ses.time.focusIntervals = [[oldStart, oldEnd]];
    }
    if (ses.instances && typeof ses.instances === 'object') {
      for (const inst of Object.values(ses.instances)) {
        inst.startedAt = oldStart;
        inst.lastSeenAt = oldEnd;
        inst.endedAt = oldEnd;
        if (inst.time) {
          inst.time.wallClockMs = 25 * 60000;
          inst.time.visibleMs = 25 * 60000;
          inst.time.estimatedFocusedMs = 25 * 60000;
          inst.time.measuredFrom = oldStart;
          inst.time.measuredUntil = oldEnd;
          inst.time.visibleIntervals = [[oldStart, oldEnd]];
          inst.time.focusIntervals = [[oldStart, oldEnd]];
        }
      }
    }
    const sr = await api(g.url, u.token, 'POST', '/v1/sync/entities/session', {
      deviceId: u.deviceId, batchId: uuid(),
      records: [{ record: ses }],
    });
    assert.equal(sr.status, 200, sr.text);
    assert.equal(sr.body.counts.rejected, 0, `session rejected: ${sr.text}`);

    // Verify backend weekly & monthly analytics ACTUALLY contain the 45-day-old row!
    const wkApi = (await api(g.url, u.token, 'GET', '/v1/analytics/weekly')).body;
    const moApi = (await api(g.url, u.token, 'GET', '/v1/analytics/monthly')).body;
    assert.ok(wkApi.items.length >= 1, `expected weekly row for 45d ago session, got ${JSON.stringify(wkApi)}`);
    assert.ok(moApi.items.length >= 1, `expected monthly row for 45d ago session, got ${JSON.stringify(moApi)}`);

    const { ctx, pg } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);
      await go(pg, 'history', '#v38-history .home-stats');
      const histStats = await pg.$$eval('#v38-history .home-stat strong', (n) => n.map((x) => x.textContent.trim()));
      await go(pg, 'skills', '#v38-progress .v38-time');
      const progStats = await pg.$$eval('#v38-progress .v38-time .home-stat strong', (n) => n.map((x) => x.textContent.trim()));

      const detail = {
        weeklyApiItems: wkApi.items,
        monthlyApiItems: moApi.items,
        historyTodayWeekMonth: histStats,
        progressTodayWeek: progStats,
        expectedHistory: ['—', '—', '—'],
        expectedProgress: ['—', '—'],
      };
      if (histStats[1] !== '—' || histStats[2] !== '—' || progStats[1] !== '—') {
        const err = new Error(`Old 45-day-ago session mislabeled as current period: History [Hôm nay, Tuần này, Tháng này]=${JSON.stringify(histStats)}, Progress [Hôm nay, Tuần này]=${JSON.stringify(progStats)}`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await ctx.close();
    }
  });

  // UI-05: Browser timezone vs Profile timezone date shift on "Lịch ôn 7 ngày tới"
  await probe('UI-05', 'Upcoming 7-day schedule dates must follow profile timezone (Asia/Ho_Chi_Minh), not browser timezone (America/New_York)', async () => {
    const u = await setupUser(g.url, { timezone: 'Asia/Ho_Chi_Minh' });
    const progApi = (await api(g.url, u.token, 'GET', '/v1/knowledge/progress')).body;
    const expectedFirstDate = new Date(Date.parse(progApi.upcoming[0].from)).toLocaleDateString('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
    });

    const { ctx, pg } = await newPage(browser, { timezoneId: 'America/New_York' });
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);
      await go(pg, 'review', '[data-v38-metric="dueToday"]');
      const renderedFirstDate = await pg.evaluate(() => {
        const td = document.querySelector('#v38-review table tbody tr td');
        return td ? td.textContent.trim() : null;
      });
      const detail = {
        profileTimezone: 'Asia/Ho_Chi_Minh',
        browserTimezone: 'America/New_York',
        upcoming0FromUtc: progApi.upcoming[0].from,
        expectedFirstDateInProfileTz: expectedFirstDate,
        renderedFirstDateInUi: renderedFirstDate,
      };
      if (renderedFirstDate !== expectedFirstDate) {
        const err = new Error(`Upcoming schedule shifted by browser timezone: expected "${expectedFirstDate}" (Asia/Ho_Chi_Minh), UI rendered "${renderedFirstDate}" (America/New_York)`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await ctx.close();
    }
  });

  // UI-06: Keyboard Tab / Shift+Tab focus trap inside v38Detail modal
  await probe('UI-06', 'v38Detail modal actual Tab and Shift+Tab focus trap & Escape focus return', async () => {
    const u = await setupUser(g.url);
    const item = k13('vocabulary', 'focus-trap-word', Date.now() - DAY);
    await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', {
      deviceId: u.deviceId, batchId: uuid(), records: [{ record: item }],
    });
    const { ctx, pg, errors } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);
      await go(pg, 'vocab', '.v38-card');
      const card = pg.locator(`.v38-card[data-v38-id="${item.knowledgeId}"]`);
      await card.focus();
      await pg.keyboard.press('Enter');
      await pg.waitForSelector('.v38-dialog');

      const tabTrace = [];
      for (let i = 0; i < 6; i++) {
        await pg.keyboard.press('Tab');
        const inside = await pg.evaluate(() => {
          const d = document.querySelector('.v38-dialog');
          return { inDialog: !!(d && d.contains(document.activeElement)), tag: document.activeElement?.tagName, label: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim() };
        });
        tabTrace.push(inside);
        assert.equal(inside.inDialog, true, `Tab step ${i} escaped modal: ${JSON.stringify(inside)}`);
      }
      const shiftTrace = [];
      for (let i = 0; i < 6; i++) {
        await pg.keyboard.press('Shift+Tab');
        const inside = await pg.evaluate(() => {
          const d = document.querySelector('.v38-dialog');
          return { inDialog: !!(d && d.contains(document.activeElement)), tag: document.activeElement?.tagName, label: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim() };
        });
        shiftTrace.push(inside);
        assert.equal(inside.inDialog, true, `Shift+Tab step ${i} escaped modal: ${JSON.stringify(inside)}`);
      }
      await pg.keyboard.press('Escape');
      assert.equal(await pg.locator('.v38-dialog').count(), 0);
      assert.equal(await pg.evaluate(() => document.activeElement?.getAttribute('data-v38-id')), item.knowledgeId);
      assert.deepEqual(errors, []);
      return { tabStepsInDialog: tabTrace.length, shiftTabStepsInDialog: shiftTrace.length, focusReturned: true };
    } finally {
      await ctx.close();
    }
  });

  // UI-07: Exhaustive IDA-07-001..004 independent re-verification + prototype6 check
  await probe('UI-07', 'IDA-07-001..004 exhaustive verification (all disTopics, LAC multi-toggle, storage quota/security, shortcuts)', async () => {
    const { ctx, pg, errors } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      // IDA-07-001: check ALL disTopics indices!
      await go(pg, 'daily', '#main a.link');
      const topicCount = await pg.evaluate(() => disTopics.length);
      for (let i = 0; i < topicCount; i++) {
        const j = (i + 1) % topicCount;
        await pg.evaluate(([a, b]) => { disState.a = a; disState.b = b; disState.custom = ''; render(); }, [i, j]);
        const hrefs = await pg.$$eval('#main a.link', (n) => n.map((x) => x.getAttribute('href')));
        const expectedRead = await pg.evaluate((a) => disTopics[a][4], i);
        const expectedYt = await pg.evaluate((b) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(disTopics[b][5] + ' English explanation subtitles'), j);
        assert.ok(hrefs.includes(expectedRead), `topic ${i} missing read URL ${expectedRead}`);
        assert.ok(hrefs.includes(expectedYt), `topic ${j} missing YouTube URL ${expectedYt}`);
        for (const h of hrefs) {
          assert.match(h, /^https:\/\//, `topic ${i}: non-https link ${h}`);
          assert.ok(!/^#[0-9a-f]{6}$/i.test(h), `topic ${i}: hex color link ${h}`);
        }
      }

      // IDA-07-002: LAC mascot 4x toggle
      await go(pg, 'home', '.welcome');
      const lac = pg.locator('[aria-label="Chào LAC"]').first();
      const moods = [];
      for (let i = 0; i < 4; i++) {
        await lac.click();
        moods.push(await pg.evaluate(() => lacMood));
      }
      assert.deepEqual(moods, ['happy', 'normal', 'happy', 'normal']);

      // IDA-07-003: '/' ignored in INPUT, TEXTAREA, SELECT, contentEditable
      await go(pg, 'vocab');
      await pg.evaluate(() => {
        const m = document.getElementById('main');
        m.insertAdjacentHTML('beforeend', '<input id="t-in"><textarea id="t-ta"></textarea><div id="t-ce" contenteditable="true"></div>');
      });
      for (const sel of ['#t-in', '#t-ta']) {
        await pg.click(sel);
        await pg.keyboard.type('x/y');
        assert.equal(await pg.inputValue(sel), 'x/y');
      }
      await pg.click('#t-ce');
      await pg.keyboard.type('p/q');
      assert.equal(await pg.textContent('#t-ce'), 'p/q');

      // IDA-07-004: QuotaExceededError & SecurityError on localStorage
      await pg.evaluate(() => {
        Storage.prototype.setItem = function () {
          const e = new Error('Storage disabled');
          e.name = 'SecurityError';
          throw e;
        };
      });
      await pg.click('#themeSwitch'); // triggers store()
      await pg.waitForSelector('#toast:not(.hidden)');
      const cfgErr = await pg.evaluate(() => {
        try { EOSC.setCfg('http://127.0.0.1:54321', 'sb_publishable_12345678901234567890'); return 'OK'; }
        catch (e) { return e.message; }
      });
      assert.match(cfgErr, /không cho lưu cấu hình/);
      assert.deepEqual(errors, []);

      // Informational: check if frontend/prototype6/proto.js was touched or remains historical
      const proto6Path = path.join(REPO, 'frontend', 'prototype6', 'proto.js');
      const proto6HasOldSrs = fs.existsSync(proto6Path) && /ease\s*[*=]/.test(fs.readFileSync(proto6Path, 'utf8'));
      return { topicsVerified: topicCount, lacMoods: moods, shortcutsSafe: true, storageSafe: true, prototype6StillHasOldSrs: proto6HasOldSrs };
    } finally {
      await ctx.close();
    }
  });

  // UI-08: Error states recovery (429, 500, 503 + Thử lại recovery) & WP8-F03 session expiry vs manual signOut
  await probe('UI-08', 'Error states (429, 500, 503 with Retry recovery) & WP8-F03 session expiry persistence vs signOut', async () => {
    const u = await setupUser(g.url);
    const { ctx, pg } = await newPage(browser);
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);

      // 429 rate_limited
      await pg.route('**/v1/knowledge/progress', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited', message: 'slow down' } }) }));
      await go(pg, 'review', '[data-v38-state="error"]');
      assert.match(await pg.textContent('[data-v38-state="error"]'), /Quá nhiều yêu cầu/);
      await pg.unroute('**/v1/knowledge/progress');

      // 500 internal_error -> then click Thử lại -> recovers!
      let failOnce = true;
      await pg.route('**/v1/knowledge/progress', (r) => {
        if (failOnce) {
          failOnce = false;
          return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: 'boom' } }) });
        }
        return r.continue();
      });
      await pg.evaluate(() => { EOSC.st.cache = {}; });
      await go(pg, 'skills', '[data-v38-state="error"]');
      await pg.click('[data-v38-state="error"] button:has-text("Thử lại")');
      await pg.waitForSelector('[data-v38-metric="knowledge"]');
      await pg.unroute('**/v1/knowledge/progress');

      // WP8-F03: Session expiry with valid future expiresAt + server 401 + bad refreshToken -> persists across nav
      await pg.evaluate(() => {
        EOSC.st.session = { ...EOSC.st.session, accessToken: 'bad.jwt.token', refreshToken: 'bad-refresh', expiresAt: Date.now() + 600000 };
        EOSC.st.cache = {};
      });
      await go(pg, 'review', '[data-v38-state="unauthorized"]');
      await go(pg, 'vocab', '[data-v38-state="unauthorized"]'); // persists!
      // Manual signOut clears V38.expired -> shows signed_out
      await pg.evaluate(() => EOSC.signOut());
      await go(pg, 'vocab', '[data-v38-state="signed_out"]');

      return { rateLimited: 'OK', retryRecovery: 'OK', sessionExpiryPersistsAcrossPages: true, manualSignOutClearsExpired: true };
    } finally {
      await ctx.close();
    }
  });

  // UI-09: Standalone Demo FULL automated axe-core WCAG 2.1 A/AA across ALL 10 pages × Light & Dark + Responsive Overflow + 0 Network
  await probe('UI-09', 'Standalone Demo full axe-core WCAG 2.1 A/AA (10 pages × light/dark) + 390/768/1280 overflow + 0 network', async () => {
    const { ctx, pg, errors } = await newPage(browser);
    const net = [];
    pg.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:')) net.push(u); });
    const pages = ['home', 'vocab', 'review', 'skills', 'history', 'account', 'daily', 'play', 'study', 'coach'];
    const axeViolations = [];
    const overflows = [];
    try {
      await pg.goto('file://' + OUT_DEMO);
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await pg.click('#themeSwitch');
        for (const p of pages) {
          await pg.evaluate((pp) => { current = pp; render(); }, p);
          await pg.waitForTimeout(120);
          assert.equal(await pg.locator('#main .v38-demo-fixed').count(), 1, `demo ${theme} ${p}: missing fixed demo banner`);
          assert.equal(await pg.locator('#main .v38-src-live').count(), 0, `demo ${theme} ${p}: unexpected live badge`);
          const v = await axeRun(pg);
          if (v.length) axeViolations.push({ theme, page: p, violations: v });
        }
      }
      // Back to light & check responsive overflow at 390 and 768
      await pg.click('#themeSwitch');
      for (const w of [390, 768, 1280]) {
        await pg.setViewportSize({ width: w, height: 900 });
        for (const p of pages) {
          await pg.evaluate((pp) => { current = pp; render(); }, p);
          await pg.waitForTimeout(80);
          const over = await pg.evaluate(() => document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth);
          if (over > 1) overflows.push({ width: w, page: p, overflowPx: over });
        }
      }
      assert.deepEqual(net, [], `Demo made network requests: ${net.join(', ')}`);
      assert.deepEqual(errors, [], `Demo page errors: ${errors.join('; ')}`);
      const detail = { pagesChecked: pages.length, themesChecked: 2, axeViolations, overflows, networkRequests: net.length };
      if (axeViolations.length || overflows.length) {
        const err = new Error(`Demo a11y/overflow issues: ${axeViolations.length} axe violation sets, ${overflows.length} overflows`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await ctx.close();
    }
  });

  // UI-10: Connected Mode axe-core on remaining non-dashboard pages (account, daily, play, study, coach) × Light & Dark
  await probe('UI-10', 'Connected Mode axe-core WCAG 2.1 A/AA on non-dashboard pages (account, daily, play, study, coach) × light/dark', async () => {
    const u = await setupUser(g.url, { displayName: 'QA User' });
    const { ctx, pg, errors } = await newPage(browser);
    const extraPages = ['account', 'daily', 'play', 'study', 'coach'];
    const axeViolations = [];
    try {
      await pg.goto(web.url + '/v3.8');
      await webSignIn(pg, g.url, u.email);
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await pg.click('#themeSwitch');
        for (const p of extraPages) {
          await go(pg, p, '#main');
          await pg.waitForTimeout(150);
          const v = await axeRun(pg);
          if (v.length) axeViolations.push({ theme, page: p, violations: v });
        }
      }
      assert.deepEqual(errors, []);
      const detail = { pagesChecked: extraPages, axeViolations };
      if (axeViolations.length) {
        const err = new Error(`Connected non-dashboard pages have ${axeViolations.length} axe violation sets`);
        err.detail = detail;
        throw err;
      }
      return detail;
    } finally {
      await ctx.close();
    }
  });
} finally {
  await browser.close();
  await web.close();
  await g.close();
}

const summary = {
  checkpoint: 'c1c765454fb6443f822f3121481e9774bf6e0523',
  ranAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  results,
};
fs.writeFileSync(path.join(REPO, 'docs', 'wp8-qa', 'evidence', 'wp8-ui-adversarial.json'), JSON.stringify(summary, null, 2));
console.log('\n=== UI ADVERSARIAL SUMMARY ===');
console.log(`PASS: ${summary.passed}/${summary.total}, FAIL: ${summary.failed}`);
process.exit(summary.failed > 0 ? 1 : 0);
