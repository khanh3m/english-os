'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { loadAll } = require('../helpers/env.js');
const { html, URLS, META } = require('../helpers/fixtures.js');

const LAC = loadAll();
const { Util: U, Constants: C, PageDetector: PD, ResultParser: RP, ReviewDetector: RD, TimeAccumulator: TA } = LAC;
const reg = new LAC.SelectorRegistry(LAC.SelectorConfig);
const PT = C.PageType;

function docOf(fixture, opts) {
  return new JSDOM(html(fixture, opts)).window.document;
}
function detect(url, fixture, opts) {
  const u = new URL(url);
  return PD.detect({ hostname: u.hostname, pathname: u.pathname, search: u.search, doc: fixture ? docOf(fixture, opts) : undefined, registry: reg });
}

// ------------------------------------------------------------------ util
test('util: parseIntSafe nghiêm ngặt, parse %, tỉ lệ, thời lượng, tiêu đề', () => {
  assert.equal(U.parseIntSafe(' 12 '), 12);
  assert.equal(U.parseIntSafe('12a'), null);
  assert.equal(U.parseIntSafe(''), null);
  assert.equal(U.parsePercent('30.0%'), 30);
  assert.deepEqual(U.parseRatio('3/10'), { num: 3, den: 10 });
  assert.equal(U.parseDurationToSec('0:05:12'), 312);
  assert.equal(U.cleanTestTitle('Kết quả thi: Mock TOEIC Test A - STUDY4'), 'Mock TOEIC Test A');
  assert.ok(U.isUuid(U.uuid()));
  assert.equal(U.isUuid('x'), false);
});

test('util: mutex tuần tự hoá thao tác bất đồng bộ', async () => {
  const lock = U.createMutex();
  const log = [];
  const job = (n, ms) => lock(async () => { log.push('s' + n); await new Promise((r) => setTimeout(r, ms)); log.push('e' + n); });
  await Promise.all([job(1, 20), job(2, 1), job(3, 1)]);
  assert.deepEqual(log, ['s1', 'e1', 's2', 'e2', 's3', 'e3']);
});

// ------------------------------------------------------------------ selector registry
test('SelectorRegistry: selector đầu không khớp → dùng fallback; selector hỏng không làm sập', () => {
  const r = new LAC.SelectorRegistry({
    selectorVersion: 't1',
    routes: {},
    keys: {
      a: { selectors: ['.nope', '.yes'], status: 'VERIFIED' },
      bad: { selectors: ['::::invalid', '.yes'], status: 'VERIFIED' },
      un: { selectors: ['.yes'], status: 'UNVERIFIED' },
      req: { selectors: ['.missing'], status: 'VERIFIED', required: true },
    },
  });
  const d = new JSDOM('<div class="yes">1</div>').window.document;
  assert.equal(r.query('a', d).textContent, '1');
  assert.equal(r.query('bad', d).textContent, '1');
  assert.equal(r.query('un', d), null, 'key UNVERIFIED không bao giờ được dùng');
  assert.deepEqual(r.queryAll('un', d), []);
  const h = r.healthCheck([''], d);
  assert.equal(h.keys.a.usedFallback, true);
  assert.deepEqual(h.missingRequired, ['req']);
  assert.equal(h.healthy, false);
});

test('selectorConfig.js khớp extension/config/selectors.json', () => {
  const json = require('../../extension/config/selectors.json');
  assert.equal(LAC.SelectorConfig.selectorVersion, json.selectorVersion);
  assert.deepEqual(Object.keys(LAC.SelectorConfig.keys).sort(), Object.keys(json.keys).sort());
});

// ------------------------------------------------------------------ page detector
test('PageDetector: nhận diện đúng các loại trang fixture', () => {
  const cases = [
    [URLS.examPractice, 'exam-practice', PT.EXAM_PRACTICE],
    [URLS.examFull, 'exam-full', PT.EXAM_FULL],
    [URLS.examV2, 'exam-full-v2', PT.EXAM_V2],
    [URLS.result('50000001'), 'result-practice', PT.RESULT],
    [URLS.review('50000001'), 'review-practice', PT.REVIEW],
    [URLS.testInfo, 'test-info', PT.TEST_INFO],
    [URLS.testList, 'test-list', PT.TEST_LIST],
    [URLS.analytics, 'analytics', PT.ANALYTICS],
    [URLS.login, 'login', PT.AUTH],
  ];
  for (const [url, fx, want] of cases) assert.equal(detect(url, fx).pageType, want, fx);
  const p = detect(URLS.examPractice, 'exam-practice');
  assert.equal(p.mode, 'PRACTICE');
  assert.deepEqual(p.partIds, ['19042', '19046']);
  assert.equal(p.confidence, 'high');
  const r = detect(URLS.result('50000001'), 'result-practice');
  assert.equal(r.resultId, '50000001');
  assert.equal(r.testId, String(META.testId));
});

test('PageDetector: route ambiguity — REVIEW trước RESULT, analytics trước list, exam trước testInfo', () => {
  assert.equal(detect(URLS.review('1'), 'review-practice').route, 'review');
  assert.equal(detect(URLS.analytics, 'analytics').route, 'analytics');
  assert.equal(detect(URLS.examFull, 'exam-full').route, 'examFull');
  // URL review nhưng DOM có form làm bài → mơ hồ → UNKNOWN (không đoán)
  const amb = detect(URLS.review('1'), 'exam-practice');
  assert.equal(amb.pageType, PT.UNKNOWN);
  assert.ok(amb.evidence.includes('ambiguous:review_url_with_exam_form'));
});

test('PageDetector: trang đăng nhập / 404 KHÔNG BAO GIỜ là trang làm bài hay kết quả', () => {
  const e404 = detect(URLS.result('123'), 'error-404');
  assert.equal(e404.pageType, PT.ERROR);
  assert.equal(detect(URLS.examFull, 'error-404').pageType, PT.ERROR);
  assert.equal(detect(URLS.examFull, 'exam-logged-out').pageType, PT.AUTH);
  assert.equal(detect(URLS.result('123'), 'login').pageType, PT.AUTH);
  for (const pt of [e404.pageType]) assert.ok(!PD.isLearningPage(pt));
});

test('PageDetector: layout toeic-v2 → EXAM_V2, examStarted = null (không suy ra từ URL)', () => {
  const v = detect(URLS.examV2, 'exam-full-v2');
  assert.equal(v.pageType, PT.EXAM_V2);
  assert.equal(v.examStarted, null);
  const urlOnly = detect(URLS.examV2, null);
  assert.equal(urlOnly.examStarted, null);
});

test('PageDetector: thiếu selector bắt buộc → degraded/UNKNOWN, không sập', () => {
  const d = detect('https://study4.com/tests/900002/practice/?part=1', 'exam-missing-selectors');
  assert.ok([PT.EXAM_PRACTICE, PT.UNKNOWN].includes(d.pageType));
  if (d.pageType === PT.EXAM_PRACTICE) assert.equal(d.degraded, true);
  assert.equal(detect('https://example.com/tests/1/start/', null).pageType, PT.NOT_STUDY4);
});

test('PageDetector: tên đề chứa "500" không bị coi là trang lỗi', () => {
  const doc = docOf('exam-practice');
  doc.title = 'TOEIC 500+ Practice - STUDY4';
  const u = new URL(URLS.examPractice);
  assert.equal(PD.detect({ hostname: u.hostname, pathname: u.pathname, search: u.search, doc, registry: reg }).pageType, PT.EXAM_PRACTICE);
});

// ------------------------------------------------------------------ result parser
test('ResultParser: tách đúng/sai/bỏ trống/đã làm + các loại độ chính xác, không quy đổi điểm TOEIC', () => {
  const { summary: s } = RP.parseSummary(docOf('result-practice'), reg);
  assert.equal(s.totalQuestions, 10);
  assert.equal(s.correctCount, 3);
  assert.equal(s.wrongCount, 4);
  assert.equal(s.skippedCount, 3);
  assert.equal(s.attemptedCount, 7);
  assert.equal(s.study4ReportedAccuracy, 30);
  assert.equal(s.overallAccuracy, 30);
  assert.ok(Math.abs(s.attemptedAccuracy - 42.86) < 0.01);
  assert.equal(s.completionDurationSec, 312);
  assert.equal(s.scaledScore, null);
  assert.equal(s.fieldStatus.scaledScore, 'unverified');
  assert.equal(s.fieldStatus.correctCount, 'verified');
  assert.equal(s.consistency.sumMatchesTotal, true);
});

test('ResultParser: thiếu dữ liệu → null + missing (không dùng 0)', () => {
  const d = new JSDOM('<div class="result-score-details"></div>').window.document;
  const { summary: s } = RP.parseSummary(d, reg);
  for (const k of ['totalQuestions', 'correctCount', 'wrongCount', 'skippedCount', 'attemptedCount']) {
    assert.equal(s[k], null, k);
    assert.equal(s.fieldStatus[k], 'missing', k);
  }
  const nc = RP.notCollectedSummary();
  assert.equal(nc.correctCount, null);
  assert.equal(nc.fieldStatus.correctCount, 'not_collected');
});

test('ResultParser: bảng tag chỉ có nhãn + số liệu + số thứ tự câu, KHÔNG có đáp án/link', () => {
  const t = RP.parseTagStats(docOf('result-practice'), reg);
  assert.equal(t.status, 'verified');
  const rows = t.groups[0].rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[1].tagLabel, '[Part 5] Câu hỏi từ loại');
  assert.equal(rows[1].wrongCount, 3);
  assert.deepEqual(rows[0].questions[1], { questionNumber: 2, status: 'wrong' });
  const json = JSON.stringify(t);
  assert.ok(!/SECRET_|href|\/q\//.test(json));
});

// ------------------------------------------------------------------ review detector
test('ReviewDetector: trạng thái câu từ class điều hướng, không đọc transcript/giải thích', () => {
  const q = RD.parseQuestionStatuses(docOf('review-practice'), reg);
  assert.equal(q.total, 6);
  assert.deepEqual(q.counts, { correct: 2, wrong: 2, unanswered: 2, unknown: 0 });
  assert.equal(q.questions[1].questionNumber, 2);
  assert.ok(!/SECRET_/.test(JSON.stringify(q)));
});

// ------------------------------------------------------------------ time accumulator
test('TimeAccumulator: tách wall/visible/hidden/interaction/audio/idle; bất biến visible = focused + idle', () => {
  const t0 = 1_000_000;
  const ta = new TA({ startTs: t0, visible: true, interactionWindowMs: 30000, quietGraceMs: 300000 });
  ta.interaction(t0);
  ta.advance(t0 + 60000); // 30s tương tác + 30s lặng (≤ grace → vẫn ước tính tập trung)
  ta.setVisible(false, t0 + 60000);
  ta.advance(t0 + 80000); // 20s ẩn
  ta.setVisible(true, t0 + 80000);
  for (let t = t0 + 100000; t <= t0 + 480000; t += 20000) ta.advance(t); // 400s lặng: 300s trong grace, 100s idle
  const s = ta.snapshot(t0 + 480000);
  assert.equal(s.wallClockMs, 480000);
  assert.equal(s.hiddenMs, 20000);
  assert.equal(s.visibleMs, 460000);
  assert.equal(s.interactionMs, 30000);
  assert.equal(s.idleMs, 100000);
  assert.equal(s.visibleMs, s.estimatedFocusedMs + s.idleMs);
});

test('TimeAccumulator: không mặc định "không click 2 phút là không học" — nghe audio không bị tính idle', () => {
  const t0 = 0;
  const ta = new TA({ startTs: t0, visible: true, quietGraceMs: 60000 });
  ta.setAudio(true, t0);
  for (let t = 20000; t <= 600000; t += 20000) ta.advance(t);
  const s = ta.snapshot(600000);
  assert.equal(s.audioMs, 600000);
  assert.equal(s.idleMs, 0);
  assert.equal(s.estimatedFocusedMs, 600000);
});

test('TimeAccumulator: khoảng trống bất thường (máy ngủ) → suspended, không tính vào thời gian hiển thị', () => {
  const ta = new TA({ startTs: 0, visible: true, maxGapMs: 90000 });
  ta.advance(3600000);
  const s = ta.snapshot(3600000);
  assert.equal(s.suspendedMs, 3600000 - 90000);
  assert.equal(s.visibleMs, 90000);
});

// ------------------------------------------------------------------ animation controller
test('LacAnimationController: Exam Mode không có chuyển động lặp, giới hạn tần suất, không âm thanh', () => {
  let now = 0;
  const attrs = {};
  const svg = { setAttribute: (k, v) => (attrs[k] = v), getBoundingClientRect: () => ({}) };
  const timers = [];
  const ctl = new LAC.LacAnimationController(svg, { examMode: true, now: () => now, setTimeout: (fn) => timers.push(fn), clearTimeout: () => {} });
  assert.equal(ctl.soundEnabled, false);
  for (const st of Object.values(C.MascotState)) {
    ctl.setBase(st);
    assert.notEqual(ctl.motion, 'loop', st);
  }
  ctl.react('celebrate');
  assert.equal(ctl.motion, 'once');
  now += 1000;
  ctl.react('thinking');
  assert.equal(ctl.motion, 'none', 'trong 8 giây không có hoạt ảnh thứ 2');
  now += 8000;
  ctl.react('thinking');
  assert.equal(ctl.motion, 'once');
  assert.ok(ctl.history.every((h) => h.motion !== 'loop'));
  timers.splice(0).forEach((fn) => fn()); // hết thời gian giữ phản ứng → về trạng thái nền
  ctl.setExamMode(false);
  ctl.setBase('idle');
  assert.equal(ctl.motion, 'loop');
  ctl.setMotionPref('off', false);
  ctl.react('celebrate');
  assert.equal(ctl.motion, 'none');
  assert.equal(Object.keys(C.MascotState).length, 6);
});

test('LacArt: SVG lấy từ baseline có đủ 6 trạng thái CSS, không có handler inline', () => {
  const a = LAC.LacArt;
  assert.equal(a.baselineFile, 'english-os-v3.6-animated-lac.html');
  assert.ok(a.svg.startsWith('<svg class="lac-art"'));
  assert.ok(!/\son\w+=/i.test(a.svg));
  for (const st of ['focus', 'thinking', 'celebrate', 'relax', 'teacher']) assert.ok(a.css.includes(`data-state=${st}]`), st);
  assert.ok(a.css.includes('prefers-reduced-motion'));
});
