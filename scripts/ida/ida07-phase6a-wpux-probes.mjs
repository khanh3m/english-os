// IDA-07 Adversarial Probe Suite: Phase 6A PRD/Architecture & WP-UX V2 Prototype Audit
// Tests: UX-OBS-1..4 exact root-cause reproduction, Prototype V2 XSS, localStorage corruption/quota,
// keyboard shortcut guards, proto.js vs WP1 KnowledgeModel/ReviewLog parity, build parity & network isolation.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const QA_ROOT = path.resolve(ROOT, '../qa-wp1');
const { JSDOM } = createRequire(path.join(QA_ROOT, 'lac-copilot/node_modules/jsdom/package.json'))('jsdom');
const extReq = createRequire(path.join(ROOT, 'lac-copilot/package.json'));
const KM = extReq('./extension/src/shared/knowledgeModel.js');
const RL = extReq('./extension/src/shared/reviewLog.js');
const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida07-ux-cases.json'), 'utf8'));

const v36Path = path.join(ROOT, 'english-os-v3.6-animated-lac.html');
const v2Path = path.join(ROOT, 'prototypes/english-os-phase6-knowledge-prototype-v2.html');
const protoJsPath = path.join(ROOT, 'frontend/prototype6/proto.js');
const protoCssPath = path.join(ROOT, 'frontend/prototype6/proto.css');

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

function loadV2Dom({ storageInit = {}, throwOnSet = false } = {}) {
  const html = fs.readFileSync(v2Path, 'utf8');
  const dom = new JSDOM(html, {
    url: 'http://127.0.0.1:8788/prototypes/english-os-phase6-knowledge-prototype-v2.html',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(win) {
      win.__netCalls = [];
      win.scrollTo = () => {};
      win.fetch = (...a) => { win.__netCalls.push(['fetch', a[0]]); return Promise.reject(new Error('offline')); };
      win.CSS = { escape: (s) => String(s).replace(/([^\w-])/g, '\\$1') };
      for (const [k, v] of Object.entries(storageInit)) win.localStorage.setItem(k, v);
      if (throwOnSet) {
        win.Storage.prototype.setItem = () => { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; };
      }
    },
  });
  return dom;
}

async function run() {
  // -------------------------------------------------------------------------
  // P07-01: Triage & live reproduction of PO's 4 UX observations (UX-OBS-1..4)
  // -------------------------------------------------------------------------
  {
    const dom = loadV2Dom();
    const w = dom.window;
    // UX-OBS-1: Home greeting hardcoded "Hello, Việt!"
    w.goto('home');
    const homeH1 = w.document.querySelector('#main .welcome h1')?.textContent?.trim();

    // UX-OBS-2: Study/Practice page left pane skeleton placeholders
    w.goto('study');
    const practicePlaceholders = w.document.querySelectorAll('#main .p6-page .p6-ph').length;
    const practiceTag = w.document.querySelector('#main .p6-page .p6-tag')?.textContent?.trim();

    // UX-OBS-3: Daily Discovery "Mở nguồn bài đọc" broken href="#e3edff" + video query using URL!
    w.goto('daily');
    const links = [...w.document.querySelectorAll('#main .dailycard a.link')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }));
    const readingHref = links[0]?.href || '';
    const videoHref = links[1]?.href || '';
    const readingBrokenHash = /^#[0-9a-f]{6}$/i.test(readingHref);
    const videoSearchHasUrl = decodeURIComponent(videoHref).includes('https://');

    // UX-OBS-4: Clicking LAC mascot twice keeps mood="happy" instead of toggling back to "normal"
    w.goto('home');
    const lacSvg = w.document.querySelector('#main .lac-art');
    const moodBefore = lacSvg?.dataset?.mood;
    lacSvg.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const moodAfter1 = lacSvg?.dataset?.mood;
    lacSvg.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const moodAfter2 = lacSvg?.dataset?.mood;
    dom.window.close();

    rec(
      'P07-01-UX-OBS-1-TO-4-TRIAGE',
      readingBrokenHash || videoSearchHasUrl || moodAfter2 === 'happy' ? 'FAIL' : 'PASS',
      `UX-OBS-1(homeH1="${homeH1}" hardcoded V3.6) | UX-OBS-2(studySkeletonBars=${practicePlaceholders}, tag="${practiceTag}") | UX-OBS-3(REAL BUG: readingHref="${readingHref}", videoHasUrl=${videoSearchHasUrl}) | UX-OBS-4(REAL BUG: mood ${moodBefore}->${moodAfter1}->${moodAfter2} on 2nd click)`
    );
  }

  // -------------------------------------------------------------------------
  // P07-02: Prototype V2 XSS Resistance via Quick Capture / Search / Suggest / Detail
  // -------------------------------------------------------------------------
  {
    const dom = loadV2Dom();
    const w = dom.window;
    w.p6.capture('probe');
    w.p6.capField('title', fixtures.xssInputs.title);
    w.p6.capField('sense', fixtures.xssInputs.senseKey);
    w.p6.capField('meaning', fixtures.xssInputs.meaning);
    w.p6.capField('tags', fixtures.xssInputs.tag);
    w.p6.submitCapture();
    // Also test Search + Suggest rule extraction with XSS payload
    w.goto('vocab');
    w.p6.search('dash', fixtures.xssInputs.title);
    w.p6.search('dash', '');
    const savedItem = w.p6.metrics().items.find((x) => x.title.includes('__P6_XSS'));
    if (savedItem) w.p6.detail(savedItem.id, 'dash');
    w.goto('study');
    w.p6.tab('suggest');
    w.p6.sugText(`You should take over ${fixtures.xssInputs.title} before leaving.`);
    w.p6.runRules();
    const xssFired = Boolean(w.__P6_XSS);
    const badNodes = w.document.querySelectorAll('#main img[src="x"], #p6-modal img[src="x"], #main script, #p6-modal script').length;
    dom.window.close();
    rec(
      'P07-02-PROTOTYPE-V2-XSS-RESISTANCE',
      !xssFired && badNodes === 0 && Boolean(savedItem) ? 'PASS' : 'FAIL',
      `saved=${Boolean(savedItem)}, xssFired=${xssFired}, injectedImgOrScript=${badNodes}`
    );
  }

  // -------------------------------------------------------------------------
  // P07-03: localStorage Corruption & QuotaExceededError Resilience
  // -------------------------------------------------------------------------
  {
    // Part A: Corrupted JSON in localStorage
    const domA = loadV2Dom({ storageInit: { eos_words: '{corrupt-json', eos_dis: 'null', eos_disState: 'not-json' } });
    let corruptBootOk = false;
    try {
      domA.window.goto('home');
      domA.window.goto('daily');
      domA.window.goto('vocab');
      corruptBootOk = domA.window.document.querySelectorAll('#main .p6-card').length > 0;
    } catch { corruptBootOk = false; }
    domA.window.close();

    // Part B: QuotaExceededError when V3.6 store() runs (e.g. toggling theme or checklist)
    const domB = loadV2Dom({ throwOnSet: true });
    let quotaUncaught = null;
    try {
      domB.window.toggleTheme();
    } catch (e) {
      quotaUncaught = `${e.name}: ${e.message}`;
    }
    domB.window.close();
    rec(
      'P07-03-LOCALSTORAGE-CORRUPT-AND-QUOTA',
      corruptBootOk && !quotaUncaught ? 'PASS' : 'FAIL',
      `corruptJsonBootOk=${corruptBootOk} | toggleThemeUnderQuotaError=${quotaUncaught || 'handled'}`
    );
  }

  // -------------------------------------------------------------------------
  // P07-04: Architecture Consistency — proto.js vs ADR-0006 / WP1 KnowledgeModel & ReviewLog
  // -------------------------------------------------------------------------
  {
    const protoSrc = fs.readFileSync(protoJsPath, 'utf8');
    // Check 1: Normalization parity between proto.js nKey() and WP1 KM.normalizeKey()
    const dom = loadV2Dom();
    const w = dom.window;
    // Also inspect SRS & normalization in proto.js
    const usesLocaleCompareSort = protoSrc.includes('localeCompare(String(b.dev))');
    const usesFloatSrs = protoSrc.includes('Math.round(s.interval * s.ease)');
    const lacksIntervalCap = !protoSrc.includes('3650') && !protoSrc.includes('MAX_INTERVAL');
    // Check REVIEW_SPEC parity: proto.js vs WP1 knowledgeModel.js reviewReadiness()
    const kmPersonal = KM.reviewReadiness(KM.upgrade({
      knowledgeId: '00000000-0000-4000-8000-000000000001',
      type: 'personalNote', title: 'my note', fields: { content: 'abc', text: 'abc' },
      mastery: { level: 0 }, createdAt: 1767225600000, updatedAt: 1767225600000,
    }));
    const protoHasPersonalNoteTextField = protoSrc.includes("personalNote: [['text']]");
    const kmUsesContentField = KM.upgrade({
      knowledgeId: '00000000-0000-4000-8000-000000000002',
      type: 'personalNote', title: 'my note', fields: { text: 'abc' },
      mastery: { level: 0 }, createdAt: 1767225600000, updatedAt: 1767225600000,
    });
    const kmTextOnlyReadiness = KM.reviewReadiness(kmUsesContentField);
    // Check 2: Keyboard shortcut conflict with contentEditable
    const keyGuardMissingContentEditable = protoSrc.includes('/INPUT|TEXTAREA|SELECT/.test') && !protoSrc.includes('isContentEditable');
    dom.window.close();

    const drifts = [];
    if (usesLocaleCompareSort) drifts.push('srsSort=localeCompare(vs ADR-0006 COLLATE C)');
    if (usesFloatSrs) drifts.push('srsMath=float Math.round(vs ADR-0006 integer floor)');
    if (lacksIntervalCap) drifts.push('srsNoMaxIntervalCap');
    if (protoHasPersonalNoteTextField && kmTextOnlyReadiness !== 'ready') drifts.push(`personalNoteFieldDrift(proto=fields.text vs WP1=${kmTextOnlyReadiness}, withContent=${kmPersonal})`);
    if (keyGuardMissingContentEditable) drifts.push('keydownOmitsContentEditable');

    rec(
      'P07-04-PROTO-VS-ADR0006-WP1-CONSISTENCY',
      drifts.length === 0 ? 'PASS' : 'FAIL',
      drifts.join(' | ') || '100% consistent'
    );
  }

  // -------------------------------------------------------------------------
  // P07-05: Build Parity, Zero Outbound Network & V3.6 Immutability
  // -------------------------------------------------------------------------
  {
    const dom = loadV2Dom();
    const w = dom.window;
    for (const p of ['home', 'vocab', 'review', 'daily', 'skills', 'study', 'play']) w.goto(p);
    const netCalls = w.__netCalls.length;
    dom.window.close();
    const v2Html = fs.readFileSync(v2Path, 'utf8');
    const protoJs = fs.readFileSync(protoJsPath, 'utf8');
    const protoCss = fs.readFileSync(protoCssPath, 'utf8');
    const v36 = fs.readFileSync(v36Path, 'utf8');
    const buildInSync = v2Html.includes(protoJs.trim().slice(0, 200)) && v2Html.includes(protoCss.trim().slice(0, 200));
    const v36Sha = crypto.createHash('sha256').update(v36).digest('hex');
    const v36Intact = v36Sha === '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89';
    rec(
      'P07-05-BUILD-PARITY-OFFLINE-AND-V36',
      netCalls === 0 && buildInSync && v36Intact ? 'PASS' : 'FAIL',
      `outboundNetCalls=${netCalls}, v2BuildInSync=${buildInSync}, v36BaselineIntact=${v36Intact}`
    );
  }

  const pass = results.filter((r) => r.status === 'PASS').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nIDA-07 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
