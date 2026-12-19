#!/usr/bin/env node
/*
 * Sinh mục "srsLong" trong tests/fixtures/knowledge-v13-vectors.json (WP1.1, F-02) bằng ReviewLog.replay (JS).
 * SQL (eos.srs_replay) phải cho CÙNG kết quả — kiểm ở central-db (node + pgTAP). Bản sao central-db phải giống từng byte:
 *   node tools/gen-srs-long-vectors.js && cp tests/fixtures/knowledge-v13-vectors.json ../central-db/tests/fixtures/extension/
 * Bộ sinh lượt ôn (giống hệt ở SQL/test): lượt i (0..n-1) có grade = pattern[i % pattern.length] (g=good, h=hard, a=again),
 * reviewedAt = T0 + i × 86 400 000, installId cố định, clientSeq = i + 1, reviewId = 00000000-0000-4000-8000-<i hex 12>.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const RL = require('../extension/src/shared/reviewLog.js');

const FILE = path.join(__dirname, '../tests/fixtures/knowledge-v13-vectors.json');
const T0 = 1797386581000;
const DAY = 86400000;
const KID = '00000000-0000-4000-8000-0000000000ff';
const INST = '00000000-0000-4000-8000-00000000000a';
const G = { g: 'good', h: 'hard', a: 'again' };

function entries(pattern, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({ reviewId: '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0'), knowledgeId: KID, kind: 'graded',
      grade: G[pattern[i % pattern.length]], status: null, reviewedAt: T0 + i * DAY, installId: INST, clientSeq: i + 1 });
  }
  return out;
}

const CASES = [
  ['g', 19], ['g', 20], ['g', 25], ['g', 100], ['g', 10000],
  ['gghga', 100], ['gghga', 10000], ['ggggggggggh', 25], ['ggggggggggh', 100], ['gggggggggggggggggggggggga', 25],
  ['gggggggggggggggggggggggga', 10000], ['hgggggggggg', 100], ['agggggggggggggggggg', 100], ['ggggggggggggggggggggha', 10000],
];

function build() {
  return CASES.map(([pattern, n]) => {
    const r = RL.replay(entries(pattern, n), KID);
    return [pattern, n, r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt];
  });
}

if (require.main === module) {
  // Giữ nguyên định dạng phần đã có (mỗi vector một dòng); chỉ thay/ghép mục "srsLong" ở cuối file.
  let text = fs.readFileSync(FILE, 'utf8');
  const cut = text.indexOf(',\n  "srsLong"');
  text = cut >= 0 ? text.slice(0, cut) + '\n}\n' : text;
  const v = {};
  v.srsLong = {
    _comment: 'WP1.1 F-02: chuỗi dài (pattern lặp, n lượt cách nhau 1 ngày từ T0=1797386581000; xem tools/gen-srs-long-vectors.js) → ' +
      '[pattern, n, intervalDays, ease×100, lapses, streak, learningStatus, masteryLevel, dueAt]. Khoảng ôn bị kẹp ≤ maxIntervalDays.',
    maxIntervalDays: RL.MAX_INTERVAL_DAYS,
    t0: T0,
    knowledgeId: KID,
    installId: INST,
    cases: build(),
  };
  const { cases, ...head } = v.srsLong;
  const block = JSON.stringify(head, null, 2).slice(0, -2).replace(/\n/g, '\n  ') +
    ',\n    "cases": [\n' + cases.map((c) => '      ' + JSON.stringify(c)).join(',\n') + '\n    ]\n  }';
  text = text.replace(/\n}\n$/, ',\n  "srsLong": ' + block + '\n}\n');
  JSON.parse(text);
  fs.writeFileSync(FILE, text);
  console.log(`srsLong: ${v.srsLong.cases.length} trường hợp, maxIntervalDays=${v.srsLong.maxIntervalDays}`);
}
module.exports = { entries, CASES, build, T0, DAY, KID, INST };
