#!/usr/bin/env node
/*
 * Phase 6C WP5 — sinh tệp DEMO TỔNG HỢP để PO thử tab "Ôn tập" trên extension cài cục bộ (Dữ liệu › Nhập).
 * Ngày giờ TƯƠNG ĐỐI với lúc chạy (mục quá hạn / đến hạn hôm nay / mới / cần củng cố / đã vững đều có thật khi nhập ngay).
 * Mọi mục mang thẻ "demo-tong-hop" và ghi chú "[DEMO tổng hợp]" — không phải dữ liệu học thật, không có nội dung STUDY4.
 * Dùng đúng SessionTracker + JsonExport thật (fake-indexeddb trong Node), không mạng.
 *
 *   node tools/make-wp5-demo.js [đường-dẫn-ra]   (mặc định: ../docs/phase6/wp5-demo/lac-wp5-demo-data.json)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { backend, clock } = require('../tests/helpers/env.js');

const DAY = 86400000;
const OUT = process.argv[2] || path.join(__dirname, '..', '..', 'docs', 'phase6', 'wp5-demo', 'lac-wp5-demo-data.json');
const TAG = ['demo-tong-hop'];
const NOTE = '[DEMO tổng hợp] Dữ liệu minh hoạ cho WP5, không phải dữ liệu học thật.';

const ITEMS = [
  { type: 'vocabulary', fields: { term: 'postpone', partOfSpeech: 'v', meaningVi: 'hoãn lại', example: 'We had to postpone the meeting until Friday.' } },
  { type: 'vocabulary', fields: { term: 'invoice', partOfSpeech: 'n', meaningVi: 'hoá đơn', example: 'Please send the invoice by email.' } },
  { type: 'vocabulary', fields: { term: 'resilient', partOfSpeech: 'adj', meaningVi: 'kiên cường', example: 'She stayed resilient after the setback.' } },
  { type: 'vocabulary', fields: { term: 'deadline', partOfSpeech: 'n', meaningVi: 'hạn chót', example: 'The deadline is tomorrow morning.' } },
  { type: 'vocabulary', fields: { term: 'reimburse', partOfSpeech: 'v', meaningVi: 'hoàn tiền', example: 'The company will reimburse your travel costs.' } },
  { type: 'vocabulary', fields: { term: 'itinerary', partOfSpeech: 'n', meaningVi: 'lịch trình', example: 'I emailed you the itinerary for the trip.' } },
  { type: 'collocation', fields: { phrase: 'make a decision', meaningVi: 'đưa ra quyết định', example: 'The board will make a decision next week.' } },
  { type: 'collocation', fields: { phrase: 'meet a deadline', meaningVi: 'kịp hạn chót', example: 'Our team worked late to meet a deadline.' } },
  { type: 'phrasalVerb', fields: { term: 'carry out', meaningVi: 'tiến hành', example: 'They will carry out a survey in May.' } },
  { type: 'idiom', fields: { term: 'on the same page', meaningVi: 'cùng quan điểm', example: 'Let us make sure we are on the same page.' } },
  { type: 'errorPattern', fields: { category: 'Chia động từ', description: 'Quên chia động từ ngôi thứ ba số ít', remedy: 'Thêm -s/-es khi chủ ngữ là ngôi thứ ba số ít.', wrong: 'He go to work every day.', right: 'He goes to work every day.' } },
  { type: 'errorPattern', fields: { category: 'Giới từ', description: 'Dùng "in" với ngày trong tuần', remedy: 'Dùng "on" với ngày: on Monday.' } },
  { type: 'grammar', fields: { point: 'Câu điều kiện loại 2', rule: 'If + quá khứ đơn, would + động từ nguyên mẫu', example: 'If I had time, I would join the class.' } },
];
// Lịch sử ôn (ngày trước hôm nay, điểm) → tạo đủ các nhóm của hàng đợi khi nhập.
const HISTORY = {
  invoice: [[6, 'good']], // quá hạn
  deadline: [[3, 'good'], [2, 'good']], // đến hạn hôm nay (1 → 3 ngày… tuỳ ease)
  reimburse: [[1, 'again']], // cần củng cố, đến hạn hôm nay
  itinerary: [[40, 'good'], [39, 'good'], [36, 'good'], [28, 'good'], [2, 'good']], // vững / ôn sớm
  'meet a deadline': [[0.2, 'hard']], // cần củng cố, chưa đến hạn
  'He go to work every day.': [[5, 'again'], [4, 'good']],
};

(async () => {
  const end = Date.now();
  const now = clock(end - 45 * DAY);
  const b = backend({ now });
  const ids = {};
  for (const it of ITEMS) {
    const r = await b.tracker.saveKnowledge({ ...it, tags: TAG, note: NOTE });
    ids[it.fields.term || it.fields.phrase || it.fields.wrong || it.fields.point || it.fields.description] = r.knowledgeId;
  }
  const events = [];
  for (const [key, list] of Object.entries(HISTORY)) for (const [daysAgo, grade] of list) events.push({ at: end - daysAgo * DAY, kid: ids[key], grade });
  events.sort((a, b2) => a.at - b2.at);
  for (const e of events) {
    now.set(e.at);
    await b.tracker.recordReview({ knowledgeId: e.kid, grade: e.grade });
  }
  now.set(end);
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: b.LAC.SelectorConfig.selectorVersion, now: end });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(bundle, null, 2) + '\n');
  const ov = await new b.LAC.ReviewService({ db: b.db, tracker: b.tracker, now: () => end }).overview();
  console.log(path.relative(process.cwd(), OUT), JSON.stringify({ knowledge: bundle.counts.knowledge, counts: ov.counts }));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
