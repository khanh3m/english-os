// IDA-01 Adversarial Probe Suite: Phase 1 (70e9cb8) vs Latest (decfbc8)
// 100% synthetic fixtures, local isolated JSDOM, zero external network / STUDY4 access.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const NODE_MODS_FALLBACK = process.env.IDA_LAC_NODE_MODULES || path.resolve(ROOT, '../qa-wp1/lac-copilot/node_modules');
const req = createRequire(path.join(NODE_MODS_FALLBACK, 'jsdom/package.json'));
const { JSDOM } = req('jsdom');

const extReq = createRequire(path.join(ROOT, 'lac-copilot/package.json'));
const Constants = extReq('./extension/src/shared/constants.js');
const Util = extReq('./extension/src/shared/util.js');
const SelectorConfig = extReq('./extension/src/shared/selectorConfig.js');
const SelectorRegistry = extReq('./extension/src/shared/selectorRegistry.js');
const PageDetector = extReq('./extension/src/shared/pageDetector.js');
const ResultParser = extReq('./extension/src/shared/resultParser.js');
const ReviewDetector = extReq('./extension/src/shared/reviewDetector.js');
const DOMObserver = extReq('./extension/src/content/domObserver.js');
const TimeAccumulator = extReq('./extension/src/shared/timeAccumulator.js');
const PageMonitor = extReq('./extension/src/content/pageMonitor.js');

const fixtures = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/ida/fixtures/ida01-synthetic-doms.json'), 'utf8'));
const reg = new SelectorRegistry(SelectorConfig);

const results = [];
function rec(id, status, detail) {
  results.push({ id, status, detail });
  console.log(`[${status}] ${id} — ${detail}`);
}

// ---------------------------------------------------------------------------
// P01-01: Phase 1 study4_dom_probe.js (70e9cb8 & decfbc8) CSRF / password / email value leak
// ---------------------------------------------------------------------------
function runDomProbe(code, html) {
  const dom = new JSDOM(html, { url: 'https://study4.com/tests/900001/practice/' });
  const logs = [];
  const sandbox = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    console: { log: (...a) => logs.push(a.join(' ')) },
    copy: () => {},
    Set,
    Map,
    Object,
    Array,
    RegExp,
    JSON,
    String,
    Number,
  };
  const out = vm.runInNewContext(code, sandbox);
  return JSON.stringify(out);
}

const probe70 = execFileSync('git', ['-C', ROOT, 'show', '70e9cb8:study4_dom_probe.js'], { encoding: 'utf8' });
const probeLatest = fs.readFileSync(path.join(ROOT, 'study4_dom_probe.js'), 'utf8');
const out70 = runDomProbe(probe70, fixtures.probeCsrfFormHtml);
const outLatest = runDomProbe(probeLatest, fixtures.probeCsrfFormHtml);
const leaked70 = ['SYNTH_CSRF_SECRET_TOKEN_99999', 'SYNTH_PASSWORD_88888', 'synth.user@example.invalid'].filter((s) => out70.includes(s));
const leakedLatest = ['SYNTH_CSRF_SECRET_TOKEN_99999', 'SYNTH_PASSWORD_88888', 'synth.user@example.invalid'].filter((s) => outLatest.includes(s));
rec(
  'P01-01-PROBE-SECRET-LEAK',
  leaked70.length === 0 && leakedLatest.length === 0 ? 'PASS' : 'FAIL',
  `70e9cb8 leaked=${JSON.stringify(leaked70)}; decfbc8 leaked=${JSON.stringify(leakedLatest)} (attrs() skips name='csrfmiddlewaretoken' but captures value='...' unconditionally)`
);

// ---------------------------------------------------------------------------
// P01-02: Route trailing-slash omission misclassification (PageDetector + selectorConfig)
// ---------------------------------------------------------------------------
const examDom = new JSDOM(fixtures.privacyCanaryExamHtml, { url: 'https://study4.com/tests/900001/practice' });
const revDom = new JSDOM(fixtures.reviewCanaryHtml, { url: 'https://study4.com/tests/900001/mock/results/6001/details' });
const routeCases = [
  { name: '/tests/900001/practice (no slash)', path: '/tests/900001/practice', doc: examDom.window.document, want: Constants.PageType.EXAM_PRACTICE },
  { name: '/tests/900001/start (no slash)', path: '/tests/900001/start', doc: examDom.window.document, want: Constants.PageType.EXAM_FULL },
  { name: '/tests/900001/finish (no slash)', path: '/tests/900001/finish', doc: examDom.window.document, want: Constants.PageType.UNKNOWN },
  { name: '/login (no slash)', path: '/login', doc: new JSDOM('<html><body></body></html>').window.document, want: Constants.PageType.AUTH },
  { name: '/tests/900001/mock/results/6001/details (no slash)', path: '/tests/900001/mock/results/6001/details', doc: revDom.window.document, want: Constants.PageType.REVIEW },
];
const routeFails = [];
for (const tc of routeCases) {
  const det = PageDetector.detect({ hostname: 'study4.com', pathname: tc.path, doc: tc.doc, registry: reg });
  if (det.pageType !== tc.want) routeFails.push(`${tc.name} => got ${det.pageType} (route=${det.route}), want ${tc.want}`);
}
rec('P01-02-ROUTE-TRAILING-SLASH', routeFails.length === 0 ? 'PASS' : 'FAIL', routeFails.join(' | ') || 'all routes matched');

// ---------------------------------------------------------------------------
// P01-03: 404 / logged-out page on /tests/analytics/ misclassified as ANALYTICS
// ---------------------------------------------------------------------------
const errDom = new JSDOM(fixtures.analyticsError404Html, { url: 'https://study4.com/tests/analytics/' });
const detAn = PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/analytics/', doc: errDom.window.document, registry: reg });
rec(
  'P01-03-ANALYTICS-404-MASKING',
  detAn.pageType === Constants.PageType.ERROR || detAn.pageType === Constants.PageType.AUTH ? 'PASS' : 'FAIL',
  `404+logged-out /tests/analytics/ classified as pageType=${detAn.pageType}, confidence=${detAn.confidence}, evidence=${JSON.stringify(detAn.evidence)}`
);

// ---------------------------------------------------------------------------
// P01-04: DOMObserver.partLabelFor() CSS selector injection / uncaught SyntaxError
// ---------------------------------------------------------------------------
const injDom = new JSDOM(fixtures.selectorInjectionExamHtml, { url: 'https://study4.com/tests/900001/practice/' });
const obs = new DOMObserver({ registry: reg, doc: injDom.window.document, win: injDom.window });
let p04Err = null;
try {
  obs.partLabelFor(injDom.window.document.getElementById('inner-target'));
} catch (e) {
  p04Err = `${e.name}: ${e.message}`;
}
rec('P01-04-DOMOBSERVER-SELECTOR-CRASH', p04Err ? 'FAIL' : 'PASS', p04Err || 'handled safely');

// ---------------------------------------------------------------------------
// P01-05: PageMonitor.readTimeLimitMin() empty/missing value silently coerced to 0
// ---------------------------------------------------------------------------
const emptyTlDom = new JSDOM('<!doctype html><html><body><form class="test-form"><input name="time_limit" value=""></form></body></html>');
const noAttrTlDom = new JSDOM('<!doctype html><html><body><form class="test-form"><input name="time_limit"></form></body></html>');
const pmEmpty = new PageMonitor({
  registry: reg,
  detection: { pageType: Constants.PageType.EXAM_PRACTICE, testId: '900001' },
  messenger: { instanceId: 'i1', nextSeq: () => 1, enqueue: async () => {} },
  settings: {},
  doc: emptyTlDom.window.document,
  win: emptyTlDom.window,
});
const pmNoAttr = new PageMonitor({
  registry: reg,
  detection: { pageType: Constants.PageType.EXAM_PRACTICE, testId: '900001' },
  messenger: { instanceId: 'i2', nextSeq: () => 1, enqueue: async () => {} },
  settings: {},
  doc: noAttrTlDom.window.document,
  win: noAttrTlDom.window,
});
const tlEmpty = pmEmpty.readTimeLimitMin();
const tlNoAttr = pmNoAttr.readTimeLimitMin();
rec(
  'P01-05-TIMELIMIT-EMPTY-COERCION',
  tlEmpty === null && tlNoAttr === null ? 'PASS' : 'FAIL',
  `value="" => ${tlEmpty}, missing value attr => ${tlNoAttr} (expected null for untimed/missing, got 0 via Number("")/Number(null))`
);

// ---------------------------------------------------------------------------
// P01-06: ResultParser unbounded percent (-150%), drifted tag class, manualSummary bugs
// ---------------------------------------------------------------------------
const resDom = new JSDOM(fixtures.malformedResultHtml, { url: 'https://study4.com/tests/900001/mock/results/6001/' });
const parsedRes = ResultParser.parseSummary(resDom.window.document, reg);
const parsedTags = ResultParser.parseTagStats(resDom.window.document, reg);
const manPartial = ResultParser.manualSummary({ totalQuestions: 100, correctCount: 10, wrongCount: '', skippedCount: '' });
const manOver = ResultParser.manualSummary({ totalQuestions: 100, correctCount: 150, wrongCount: 0, skippedCount: 0 });
const p06Issues = [];
if (parsedRes.summary.study4ReportedAccuracy === -150) p06Issues.push('parsePercent accepted -150% (out of [0,100], rejected by DB check constraint)');
const driftedQ = parsedTags.groups[0]?.rows[0]?.questions.find((q) => q.questionNumber === 2);
if (driftedQ && driftedQ.status === 'unanswered') p06Issues.push('parseTagStats silently mapped unknown class .incorrect -> "unanswered"');
if (manPartial.fieldStatus.attemptedAccuracy !== Constants.FieldStatus.MISSING) {
  p06Issues.push(`manualSummary missing wrongCount => fieldStatus.attemptedAccuracy=${manPartial.fieldStatus.attemptedAccuracy} (expected missing)`);
}
if (manOver.overallAccuracy > 100) p06Issues.push(`manualSummary accepted correct=150/total=100 => overallAccuracy=${manOver.overallAccuracy}%`);
rec('P01-06-RESULTPARSER-BOUNDS-AND-DRIFT', p06Issues.length === 0 ? 'PASS' : 'FAIL', p06Issues.join(' | '));

// ---------------------------------------------------------------------------
// P01-07: Copyright / Privacy Canary check across Exam, Result, Review parsers
// ---------------------------------------------------------------------------
const examOut = JSON.stringify({
  det: PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/900001/practice/', doc: examDom.window.document, registry: reg }),
  prog: (() => {
    const pm = new PageMonitor({
      registry: reg,
      detection: { pageType: Constants.PageType.EXAM_PRACTICE, testId: '900001' },
      messenger: { instanceId: 'i3', nextSeq: () => 1, enqueue: async () => {} },
      settings: {},
      doc: examDom.window.document,
      win: examDom.window,
    });
    const cp = pm.countProgress();
    return { totalQuestions: cp.totalQuestions, answeredCount: cp.answeredCount, answered: [...cp.answeredSet] };
  })(),
});
const resOut = JSON.stringify({ parsedRes, parsedTags });
const revOut = JSON.stringify({
  det: ReviewDetector.detect(revDom.window.document, reg),
  qs: ReviewDetector.parseQuestionStatuses(revDom.window.document, reg),
});
const allOut = examOut + resOut + revOut;
const leakedCanaries = ['CANARY_TRANSCRIPT_SECRET_111', 'CANARY_QUESTION_STEM_222', 'CANARY_CHOICE_A_333', 'CANARY_EXPLANATION_444', 'CANARY_ANSWERKEY_555', 'CANARY_REVIEW_Q_666', 'CANARY_CHOICE_B_777', 'CANARY_KEY_888', 'CANARY_EXPLAIN_999'].filter((c) => allOut.includes(c));
const revUnknownQ3 = ReviewDetector.parseQuestionStatuses(revDom.window.document, reg).questions.find((q) => q.qid === '5003');
rec(
  'P01-07-COPYRIGHT-PRIVACY-CANARY',
  leakedCanaries.length === 0 && revUnknownQ3?.status === null ? 'PASS' : 'FAIL',
  `leakedCanaries=${JSON.stringify(leakedCanaries)}; reviewDetector unknown class status=${revUnknownQ3?.status}`
);

// ---------------------------------------------------------------------------
// P01-08: Phase 1 STUDY4_SELECTOR_MAP.json vs selectorConfig.js parity check
// ---------------------------------------------------------------------------
const map70 = JSON.parse(execFileSync('git', ['-C', ROOT, 'show', '70e9cb8:STUDY4_SELECTOR_MAP.json'], { encoding: 'utf8' }));
const mapKeysCount = Object.keys(map70.routes || {}).length;
const cfgRoutesCount = Object.keys(SelectorConfig.routes || {}).length;
const unverifiedUsed = Object.entries(SelectorConfig.keys).filter(([, v]) => v.status === 'UNVERIFIED' && v.selectors.length > 0);
const cssOnlyUsed = Object.entries(SelectorConfig.keys).filter(([, v]) => v.status === 'CSS_ONLY');
rec(
  'P01-08-SELECTOR-MAP-PARITY',
  unverifiedUsed.length === 0 && cssOnlyUsed.length === 0 ? 'PASS' : 'FAIL',
  `Phase1 routes=${mapKeysCount}, selectorConfig routes=${cfgRoutesCount}, unverifiedWithSelectors=${unverifiedUsed.length}, cssOnlyInRuntime=${cssOnlyUsed.length}`
);

const pass = results.filter((r) => r.status === 'PASS').length;
const fail = results.filter((r) => r.status === 'FAIL').length;
console.log(`\nIDA-01 PROBE SUMMARY: total=${results.length} PASS=${pass} FAIL=${fail}`);
