'use strict';
/* STUDY4_DOM_PROBE_V1.1.js chạy trên mock fixtures: chỉ xuất cấu trúc, không rò rỉ nội dung/URL/giá trị input. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { html, URLS, META } = require('../helpers/fixtures.js');

const PROBE = fs.readFileSync(path.join(__dirname, '..', '..', 'STUDY4_DOM_PROBE_V1.1.js'), 'utf8');
const SELECTORS = require('../../extension/config/selectors.json');

function run(fixture, url, opts = {}) {
  const dom = new JSDOM(html(fixture, { resultId: '50000001' }), { url, runScripts: 'outside-only' });
  const logs = [];
  dom.window.console.log = (s) => logs.push(s);
  let src = PROBE;
  if (opts.textSamples) src = src.replace('textSamples: false', 'textSamples: true');
  const report = dom.window.eval(src);
  return { report: JSON.parse(JSON.stringify(report)), logs };
}

for (const [fx, url] of [
  ['exam-practice', URLS.examPractice],
  ['exam-full', URLS.examFull],
  ['result-practice', URLS.result('50000001')],
  ['review-practice', URLS.review('50000001')],
  ['test-info', URLS.testInfo],
]) {
  for (const textSamples of [false, true]) {
    test(`probe v1.1 trên ${fx} (textSamples=${textSamples}): không rò rỉ`, () => {
      const { report, logs } = run(fx, url, { textSamples });
      const out = JSON.stringify(report) + logs.join('');
      for (const s of META.sentinels) assert.ok(!out.includes(s), `rò rỉ ${s}`);
      assert.ok(!/900001|5000000\d|3108\d\d/.test(out), 'id số phải bị che');
      assert.ok(!/https?:\/\//.test(out), 'không xuất URL');
      assert.ok(!/Mock TOEIC Test A/.test(out), 'không xuất tên đề');
      assert.ok(!/time_limit|\?part=/.test(out));
      assert.equal(report.privacy, textSamples ? 'structure_only+ui_labels' : 'structure_only');
    });
  }
}

test('probe v1.1: kiểm tra selector khớp với trang làm bài mock', () => {
  const { report } = run('exam-practice', URLS.examPractice);
  for (const k of ['exam.form', 'exam.questionWrapper', 'exam.answerRadio', 'exam.navItem', 'exam.submitButton']) assert.equal(report.selectorCheck[k].found, true, k);
  assert.equal(report.selectorCheck['exam.questionWrapper'].count, 6);
  assert.equal(report.page.pathPattern, '/tests/{n}/practice/');
});

test('probe v1.1: danh sách selector đồng bộ với selectors.json (cùng selector chính)', () => {
  const m = PROBE.match(/const LAC_SELECTORS = (\{[\s\S]*?\n {2}\});/);
  const obj = Function('return ' + m[1])();
  for (const [k, sels] of Object.entries(obj)) {
    if (!SELECTORS.keys[k]) continue; // khoá phụ chỉ có trong probe
    assert.deepEqual(sels, SELECTORS.keys[k].selectors, k);
  }
});
