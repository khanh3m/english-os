'use strict';
/*
 * v0.2.0 — Compatibility Engine (UNIT / MOCK DOM, JSDOM).
 * Kiểm tra: trạng thái trang, loại đề, mức hỗ trợ, khả năng bật/tắt, selector bắt buộc bị thiếu, không suy ra
 * "đang làm bài" từ URL. Fixture IELTS chỉ là biến thể ĐỔI TIÊU ĐỀ của fixture TOEIC mock — KHÔNG phải DOM IELTS thật
 * (chưa khảo sát), nên kỳ vọng là LAC hạ mức hỗ trợ, không phải "hỗ trợ IELTS".
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { loadAll } = require('../helpers/env.js');
const { html, URLS } = require('../helpers/fixtures.js');

const LAC = loadAll();
const reg = () => new LAC.SelectorRegistry(LAC.SelectorConfig);
const Cp = LAC.Compatibility;

function run(url, fixture, { transform, resultId } = {}) {
  const markup = transform ? transform(html(fixture, { resultId })) : html(fixture, { resultId });
  const dom = new JSDOM(markup, { url });
  const u = new URL(url);
  const r = reg();
  const det = LAC.PageDetector.detect({ hostname: u.hostname, pathname: u.pathname, search: u.search, doc: dom.window.document, registry: r });
  const compat = Cp.assess(det, { doc: dom.window.document, registry: r, testTitle: LAC.Util.cleanTestTitle(dom.window.document.title) });
  return { det, compat, doc: dom.window.document };
}
const ielts = (skill) => (h) => h.replace(/Mock TOEIC Test A/g, `Mock IELTS ${skill} Test A`).replace(/>TOEIC</g, '>IELTS<');

test('mỗi kết quả có đủ trường: pageState, confidence, selectorVersion, capabilities, missingRequired, verificationStatus, evidence', () => {
  const { compat } = run(URLS.examPractice, 'exam-practice');
  for (const k of ['pageState', 'pageType', 'confidence', 'selectorVersion', 'examFamily', 'layoutFamily', 'supportLevel', 'verificationStatus', 'capabilities', 'missingRequired', 'evidence']) {
    assert.ok(k in compat, k);
  }
  assert.equal(compat.selectorVersion, LAC.SelectorConfig.selectorVersion);
  // evidence chỉ là tên dấu hiệu, không chứa văn bản trang (chuỗi canh gác SECRET_)
  assert.ok(!JSON.stringify(compat).includes('SECRET_'));
});

test('ánh xạ trạng thái trang (mock fixtures)', () => {
  const cases = [
    [URLS.testList, 'test-list', 'TEST_LIST'],
    [URLS.testInfo, 'test-info', 'TEST_INFO'],
    [URLS.examPractice, 'exam-practice', 'PRACTICE_EXAM'],
    [URLS.examFull, 'exam-full', 'FULL_EXAM'],
    [URLS.result('50000001'), 'result-practice', 'RESULT'],
    [URLS.review('50000001'), 'review-practice', 'REVIEW'],
    [URLS.analytics, 'analytics', 'ANALYTICS'],
    [URLS.login, 'login', 'LOGIN_REQUIRED'],
    [URLS.examPractice, 'exam-logged-out', 'LOGIN_REQUIRED'],
    [URLS.result('50000001'), 'error-404', 'ERROR'],
  ];
  for (const [url, fx, want] of cases) assert.equal(run(url, fx).compat.pageState, want, `${fx} @ ${url}`);
});

test('TOEIC layout mặc định → SUPPORTED + VERIFIED, mọi khả năng bật (trừ điểm quy đổi)', () => {
  const { compat } = run(URLS.examPractice, 'exam-practice');
  assert.equal(compat.examFamily, 'TOEIC');
  assert.equal(compat.layoutFamily, 'TOEIC_DEFAULT');
  assert.equal(compat.supportLevel, 'SUPPORTED');
  assert.equal(compat.verificationStatus, 'VERIFIED');
  for (const k of ['timeTracking', 'partNavigation', 'progressCount', 'markedQuestions', 'submitDetection']) assert.equal(compat.capabilities[k].available, true, k);
  assert.equal(compat.capabilities.scaledScore.available, false);
  assert.match(compat.capabilities.scaledScore.reason, /Chưa xác minh/);
  assert.deepEqual(compat.missingRequired, []);
});

test('TEST_INFO: loại đề đọc từ nhãn span.tag.gray (selector testInfo.examTag)', () => {
  const { compat } = run(URLS.testInfo, 'test-info', { transform: (h) => h.replace(/Mock TOEIC Test A/g, 'Mock Test Z') });
  assert.equal(compat.examFamily, 'TOEIC', 'tiêu đề không có "TOEIC" nhưng nhãn đề có');
  assert.equal(compat.supportLevel, 'NOT_APPLICABLE');
});

test('IELTS (biến thể mock) → UNVERIFIED, KHÔNG áp dụng cấu trúc/điểm TOEIC, vẫn đo thời gian', () => {
  for (const skill of ['Listening', 'Reading', 'Writing']) {
    const { compat } = run(URLS.examPractice, 'exam-practice', { transform: ielts(skill) });
    assert.equal(compat.pageState, 'PRACTICE_EXAM');
    assert.equal(compat.examFamily, 'IELTS');
    assert.equal(compat.section, skill.toUpperCase());
    assert.equal(compat.layoutFamily, 'IELTS_' + skill.toUpperCase());
    assert.equal(compat.supportLevel, 'UNVERIFIED');
    assert.equal(compat.verificationStatus, 'UNVERIFIED');
    assert.equal(compat.capabilities.timeTracking.available, true);
    for (const k of ['progressCount', 'markedQuestions']) {
      assert.equal(compat.capabilities[k].available, false, k);
      assert.match(compat.capabilities[k].reason, /chưa được xác minh/);
    }
    assert.equal(compat.capabilities.scaledScore.available, false);
  }
  const r = run(URLS.result('50000001'), 'result-practice', { transform: ielts('Reading') });
  assert.equal(r.compat.pageState, 'RESULT');
  assert.equal(r.compat.capabilities.resultSummary.available, false, 'không đọc số liệu kết quả IELTS theo cấu trúc TOEIC');
  assert.equal(r.compat.capabilities.tagStats.available, false);
});

test('đề không rõ loại trên layout mặc định → LIMITED_SUPPORT/PARTIAL; tắt đọc số liệu kết quả', () => {
  const { compat } = run(URLS.examPractice, 'exam-practice', { transform: (h) => h.replace(/Mock TOEIC Test A/g, 'Mock Test Z') });
  assert.equal(compat.examFamily, 'UNKNOWN');
  assert.equal(compat.layoutFamily, 'DEFAULT_UNKNOWN_EXAM');
  assert.equal(compat.supportLevel, 'LIMITED_SUPPORT');
  assert.equal(compat.verificationStatus, 'PARTIAL');
  assert.equal(compat.capabilities.progressCount.available, true);
  const r = run(URLS.result('50000001'), 'result-practice', { transform: (h) => h.replace(/Mock TOEIC Test A/g, 'Mock Test Z') });
  assert.equal(r.compat.capabilities.resultSummary.available, false);
});

test('loại đề khác (vd HSK) → OTHER/UNVERIFIED; tiêu đề vừa TOEIC vừa IELTS → UNKNOWN (không đoán)', () => {
  assert.equal(Cp.examFamilyFrom('HSK 3 Mock Test').family, 'OTHER');
  assert.equal(Cp.examFamilyFrom('IELTS vs TOEIC comparison').family, 'UNKNOWN');
  assert.equal(Cp.examFamilyFrom('Kết quả thi: ETS TOEIC 2024 Test 1').family, 'TOEIC');
  assert.equal(Cp.examFamilyFrom('IELTS Cambridge 18 Listening Test 1').family, 'IELTS');
  const { compat } = run(URLS.examPractice, 'exam-practice', { transform: (h) => h.replace(/Mock TOEIC Test A/g, 'HSK 3 Mock Test') });
  assert.equal(compat.layoutFamily, 'OTHER');
  assert.equal(compat.supportLevel, 'UNVERIFIED');
});

test('toeic-v2: chỉ URL (chưa thấy #toeic-test-root) → UNKNOWN, KHÔNG coi là đang làm bài', () => {
  const r = reg();
  const det = LAC.PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/900001/start/', search: '?layout=toeic-v2', doc: null, registry: r });
  const c = Cp.assess(det, { doc: null, registry: r });
  assert.equal(det.pageType, 'EXAM_V2');
  assert.equal(c.pageState, 'UNKNOWN');
  assert.ok(c.evidence.includes('v2_root_not_seen'));
  const v2 = run(URLS.examV2, 'exam-full-v2');
  assert.equal(v2.compat.pageState, 'FULL_EXAM');
  assert.equal(v2.compat.layoutFamily, 'TOEIC_V2');
  assert.equal(v2.compat.supportLevel, 'LIMITED_SUPPORT');
  assert.equal(v2.compat.capabilities.progressCount.available, false);
  assert.equal(v2.compat.capabilities.timeTracking.available, true);
});

test('URL trang làm bài nhưng DOM chưa có (render chậm / không có doc) → UNKNOWN', () => {
  const r = reg();
  const det = LAC.PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/900001/practice/', search: '?part=1', doc: null, registry: r });
  assert.equal(Cp.assess(det, { registry: r }).pageState, 'UNKNOWN');
  const empty = new JSDOM('<!doctype html><title>Mock TOEIC Test A - STUDY4</title><body><div id="app"></div></body>', { url: URLS.examPractice });
  const det2 = LAC.PageDetector.detect({ hostname: 'study4.com', pathname: '/tests/900001/practice/', search: '', doc: empty.window.document, registry: r });
  assert.equal(Cp.assess(det2, { doc: empty.window.document, registry: r }).pageState, 'UNKNOWN');
});

test('selector bị đổi tên/thiếu → tắt đúng khả năng liên quan, phần còn lại vẫn chạy (graceful degradation)', () => {
  // exam-missing-selectors: có form + #test-content nhưng thiếu .question-wrapper / nav / submit
  const { compat, det } = run(URLS.examPractice, 'exam-missing-selectors');
  assert.equal(det.degraded, true);
  assert.equal(compat.pageState, 'PRACTICE_EXAM');
  assert.equal(compat.verificationStatus, 'PARTIAL');
  assert.equal(compat.capabilities.timeTracking.available, true);
  assert.equal(compat.capabilities.progressCount.available, false);
  assert.ok(compat.missingRequired.includes('exam.questionWrapper'));
  // Đổi tên #submit-test → chỉ mất submitDetection
  const r2 = run(URLS.examPractice, 'exam-practice', { transform: (h) => h.replace(/id="submit-test"/g, 'id="submit-test-renamed"') });
  assert.equal(r2.compat.capabilities.submitDetection.available, false);
  assert.ok(r2.compat.capabilities.submitDetection.missing.includes('exam.submitButton'));
  assert.equal(r2.compat.capabilities.progressCount.available, true);
  assert.equal(r2.compat.verificationStatus, 'PARTIAL');
});

test('route không hợp lệ / trang không phải STUDY4 → UNKNOWN / NOT_APPLICABLE', () => {
  const r = reg();
  for (const p of ['/tests/abc/xyz/qqq/', '/foo/', '/tests/900001/mock/results/']) {
    const det = LAC.PageDetector.detect({ hostname: 'study4.com', pathname: p, search: '', doc: null, registry: r });
    const c = Cp.assess(det, { registry: r });
    assert.equal(c.pageState, 'UNKNOWN', p);
    assert.equal(c.supportLevel, 'NOT_APPLICABLE', p);
  }
  const ns = LAC.PageDetector.detect({ hostname: 'example.com', pathname: '/tests/1/practice/', search: '', registry: r });
  assert.equal(Cp.assess(ns, { registry: r }).pageState, 'UNKNOWN');
});

test('summary() và can(): bản rút gọn để lưu; thiếu compat (dữ liệu v0.1.x) → giữ hành vi cũ', () => {
  const { compat } = run(URLS.examPractice, 'exam-practice', { transform: ielts('Listening') });
  const s = Cp.summary(compat);
  assert.deepEqual(Object.keys(s).sort(), ['capabilitiesOff', 'examFamily', 'layoutFamily', 'missingRequired', 'pageState', 'section', 'supportLevel', 'verificationStatus']);
  assert.ok(s.capabilitiesOff.includes('progressCount'));
  assert.equal(Cp.can(null, 'progressCount'), true);
  assert.equal(Cp.can(compat, 'progressCount'), false);
  assert.equal(Cp.can(compat, 'resultSummary'), false, 'khả năng không áp dụng cho trang → false');
});

test('classifyStoredSession: suy ra phân loại cho phiên v0.1.x (dùng cho migration)', () => {
  assert.deepEqual(Cp.classifyStoredSession({ kind: 'EXAM', mode: 'PRACTICE', layout: '', testTitle: 'ETS TOEIC 2024 Test 1' }), {
    examFamily: 'TOEIC', section: null, layoutFamily: 'TOEIC_DEFAULT', supportLevel: 'SUPPORTED', source: 'migration',
  });
  assert.equal(Cp.classifyStoredSession({ kind: 'VISIT', layout: 'toeic-v2', testTitle: 'x' }).layoutFamily, 'TOEIC_V2');
  assert.equal(Cp.classifyStoredSession({ kind: 'EXAM', layout: '', testTitle: 'IELTS Reading Practice 3' }).supportLevel, 'UNVERIFIED');
  assert.equal(Cp.classifyStoredSession({ kind: 'EXAM', layout: '', testTitle: null }).layoutFamily, 'DEFAULT_UNKNOWN_EXAM');
  assert.equal(Cp.classifyStoredSession({ kind: 'PERSONAL' }), null);
});
