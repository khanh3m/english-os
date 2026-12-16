/* Nạp mock fixture HTML (tests/fixtures). Không phải trang STUDY4 thật. */
'use strict';
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..', 'fixtures');
const META = JSON.parse(fs.readFileSync(path.join(DIR, 'fixtures.json'), 'utf8'));

function html(name, { resultId = '50000001' } = {}) {
  const file = fs.existsSync(path.join(DIR, name + '.html')) ? name + '.html' : name + '.template.html';
  return fs
    .readFileSync(path.join(DIR, file), 'utf8')
    .replace(/\{\{RESULT_ID\}\}/g, resultId)
    .replace(/\{\{TEST_ID\}\}/g, String(META.testId))
    .replace(/\{\{SLUG\}\}/g, META.slug);
}

/** Bảng định tuyến: URL mock → fixture. */
const T = META.testId;
const S = META.slug;
const URLS = {
  examPractice: `https://study4.com/tests/${T}/practice/?part=19042&part=19046&time_limit=&layout=`,
  examFull: `https://study4.com/tests/${T}/start/?layout=`,
  examV2: `https://study4.com/tests/${T}/start/?layout=toeic-v2`,
  result: (id) => `https://study4.com/tests/${T}/${S}/results/${id}/`,
  review: (id) => `https://study4.com/tests/${T}/${S}/results/${id}/details/`,
  testInfo: `https://study4.com/tests/${T}/${S}/`,
  testList: 'https://study4.com/tests/',
  analytics: 'https://study4.com/tests/analytics/',
  login: 'https://study4.com/login/?next=/tests/',
};

module.exports = { DIR, META, html, URLS };
