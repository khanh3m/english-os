#!/usr/bin/env node
/*
 * Sinh các bảng vector SRS dùng chung JS ↔ SQL trong tests/fixtures/knowledge-v13-vectors.json bằng ReviewLog.replay (JS):
 *   • "srs"      — chuỗi ngắn, lượt cách nhau 1 ngày (WP1; giá trị theo thuật toán đang chạy — v2 từ ADR-0007/0014);
 *   • "srsLong"  — chuỗi dài, lượt cách nhau 1 ngày (WP1.1, F-02); dưới v2 phần lớn là ÔN SỚM → kiểm mạnh nhánh sớm;
 *   • "srsOnTime"— (ADR-0007) mỗi lượt đúng vào dueAt của trạng thái trước → không có lượt sớm; giữ độ phủ phép tính ease/kẹp 3650 (F-02).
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

/** "srs": các chuỗi ngắn (thứ tự và chuỗi giữ như WP1; chỉ giá trị được tính lại). */
const SHORT = ['g', 'gg', 'ggg', 'gggg', 'ggggg', 'a', 'ga', 'gga', 'ggag', 'h', 'ggh', 'gggh', 'aaaaaaa', 'gggggg', 'agggg'];

/** "srsOnTime": lượt 0 ở T0, lượt i ở dueAt của trạng thái sau lượt i−1 (đúng hạn, không bao giờ sớm). n giới hạn để mọi thời điểm < năm 2100. */
const ON_TIME = [['g', 10], ['g', 16], ['gggggh', 12], ['ggggga', 12], ['gggggggggga', 16], ['hgggg', 8], ['agggggggg', 12]];

function onTimeEntries(pattern, n) {
  const out = [];
  let s = RL.initialState();
  for (let i = 0; i < n; i++) {
    const e = { reviewId: '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0'), knowledgeId: KID, kind: 'graded',
      grade: G[pattern[i % pattern.length]], status: null, reviewedAt: i === 0 ? T0 : s.dueAt, installId: INST, clientSeq: i + 1 };
    if (RL.isEarly(s, e)) throw new Error('onTime: lượt sớm ngoài ý muốn');
    s = RL.step(s, e);
    out.push(e);
  }
  return out;
}

const row = (pattern, n, r) => [pattern, n, r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel, r.srs.dueAt];

function buildShort() {
  return SHORT.map((seq) => {
    const r = RL.replay(entries(seq, seq.length), KID);
    return [seq, r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, (r.srs.dueAt - T0) / DAY];
  });
}
function buildOnTime() {
  return ON_TIME.map(([pattern, n]) => row(pattern, n, RL.replay(onTimeEntries(pattern, n), KID)));
}

const CASES = [
  ['g', 19], ['g', 20], ['g', 25], ['g', 100], ['g', 10000],
  ['gghga', 100], ['gghga', 10000], ['ggggggggggh', 25], ['ggggggggggh', 100], ['gggggggggggggggggggggggga', 25],
  ['gggggggggggggggggggggggga', 10000], ['hgggggggggg', 100], ['agggggggggggggggggg', 100], ['ggggggggggggggggggggha', 10000],
];

function build() {
  return CASES.map(([pattern, n]) => row(pattern, n, RL.replay(entries(pattern, n), KID)));
}

if (require.main === module) {
  // Giữ nguyên phần đầu file (mỗi vector một dòng); thay "srs.cases" tại chỗ, rồi ghi lại "srsLong" + "srsOnTime" ở cuối file.
  let text = fs.readFileSync(FILE, 'utf8');
  const cut = text.indexOf(',\n  "srsLong"');
  text = cut >= 0 ? text.slice(0, cut) + '\n}\n' : text;
  const a = text.indexOf('"cases": [', text.indexOf('"srs": {'));
  const b = text.indexOf('\n    ]', a);
  text = text.slice(0, a) + '"cases": [\n' + buildShort().map((c) => '      ' + JSON.stringify(c)).join(',\n') + text.slice(b);
  text = text.replace(/"_comment": "Chuỗi đánh giá → trạng thái cuối[^"]*"/,
    '"_comment": "Chuỗi đánh giá → trạng thái cuối (interval ngày, ease×100, lapses, streak, learningStatus, dueDay = số ngày từ lượt đầu tới dueAt). Thời điểm mỗi lượt cách nhau 1 ngày. Thuật toán SRS v' +
      RL.SRS_ALGORITHM_VERSION + ' (ADR-0007): lượt sớm > 24 giờ trước hạn không giãn lịch. Sinh bằng tools/gen-srs-long-vectors.js."');
  const block = (head, cases) => JSON.stringify(head, null, 2).slice(0, -2).replace(/\n/g, '\n  ') +
    ',\n    "cases": [\n' + cases.map((c) => '      ' + JSON.stringify(c)).join(',\n') + '\n    ]\n  }';
  const long = {
    _comment: 'WP1.1 F-02: chuỗi dài (pattern lặp, n lượt cách nhau 1 ngày từ T0=1797386581000; xem tools/gen-srs-long-vectors.js) → ' +
      '[pattern, n, intervalDays, ease×100, lapses, streak, learningStatus, masteryLevel, dueAt]. Khoảng ôn bị kẹp ≤ maxIntervalDays. ' +
      'SRS v' + RL.SRS_ALGORITHM_VERSION + ': phần lớn lượt là ôn sớm (không giãn lịch) — độ phủ phép tính kẹp nằm ở srsOnTime.',
    algorithmVersion: RL.SRS_ALGORITHM_VERSION,
    maxIntervalDays: RL.MAX_INTERVAL_DAYS,
    t0: T0,
    knowledgeId: KID,
    installId: INST,
  };
  const onTime = {
    _comment: 'ADR-0007: lượt 0 ở t0, lượt i ở dueAt của trạng thái sau lượt i−1 (đúng hạn — không có lượt sớm). Cùng bộ sinh reviewId/installId/clientSeq như srsLong. ' +
      'SQL tái tạo thời điểm bằng cách gọi eos.srs_replay tăng dần. → [pattern, n, intervalDays, ease×100, lapses, streak, learningStatus, masteryLevel, dueAt].',
    algorithmVersion: RL.SRS_ALGORITHM_VERSION,
    maxIntervalDays: RL.MAX_INTERVAL_DAYS,
    t0: T0,
    knowledgeId: KID,
    installId: INST,
  };
  text = text.replace(/\n}\n$/, ',\n  "srsLong": ' + block(long, build()) + ',\n  "srsOnTime": ' + block(onTime, buildOnTime()) + '\n}\n');
  JSON.parse(text);
  fs.writeFileSync(FILE, text);
  console.log(`srs v${RL.SRS_ALGORITHM_VERSION}: ${SHORT.length} ngắn, ${CASES.length} dài, ${ON_TIME.length} đúng hạn; maxIntervalDays=${RL.MAX_INTERVAL_DAYS}`);
}
module.exports = { entries, onTimeEntries, CASES, ON_TIME, SHORT, build, buildOnTime, buildShort, T0, DAY, KID, INST };
