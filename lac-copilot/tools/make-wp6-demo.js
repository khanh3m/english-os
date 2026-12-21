#!/usr/bin/env node
/*
 * Phase 6C WP6 — sinh tệp DEMO TỔNG HỢP để PO thử "Tổng kết phiên" trên extension cài cục bộ (Dữ liệu › Nhập JSON).
 * Gồm 3 phiên tổng hợp (ngày giờ TƯƠNG ĐỐI với lúc chạy) + mục kiến thức gắn phiên + vài mục WP5 ngoài phiên:
 *   1. Phiên luyện đề đã nộp (~25 phút): 6 mục nhiều nhóm (có 2 nghĩa của cùng một từ, 1 mục chờ bổ sung, 1 lỗi sai tự ghi),
 *      kết quả do NGƯỜI DÙNG tự nhập (số đếm, không phần trăm / điểm quy đổi).
 *   2. Phiên luyện đề bị gián đoạn (~12 phút): 2 mục, 1 mục đã ôn một lần.
 *   1b. Phiên xem lại kết quả của bài 1 (~6 phút, do trang kết quả mở): 1 mục.
 *   3. Phiên ngắn (~2 phút) không lưu gì — tổng kết chỉ có thời lượng, LAC hỏi nhẹ, không bịa mục.
 * Mọi mục mang thẻ "demo-tong-hop" và ghi chú "[DEMO tổng hợp]"; tên đề là "Đề DEMO tổng hợp …" — không phải dữ liệu học thật,
 * không có nội dung câu hỏi / đáp án STUDY4. Dùng đúng SessionTracker + JsonExport thật (fake-indexeddb trong Node), không mạng.
 *
 * Lưu ý thiết kế (không phải lỗi): phiên NHẬP từ tệp đã kết thúc TRƯỚC lần đầu mở side panel nên KHÔNG bật chấm thông báo
 * (không báo dồn lịch sử) — xem chúng trong "Tổng kết các phiên trước" ở tab Hiện tại.
 *
 *   node tools/make-wp6-demo.js [đường-dẫn-ra]   (mặc định: ../docs/phase6/wp6-demo/lac-wp6-demo-data.json)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { backend, clock, page, EXAM_DET } = require('../tests/helpers/env.js');

const MIN = 60000;
const DAY = 86400000;
const OUT = process.argv[2] || path.join(__dirname, '..', '..', 'docs', 'phase6', 'wp6-demo', 'lac-wp6-demo-data.json');
const TAG = ['demo-tong-hop'];
const NOTE = '[DEMO tổng hợp] Dữ liệu minh hoạ cho WP6, không phải dữ liệu học thật.';
// TimeStats ĐỦ trường như content script thật gửi (lược đồ DATA_SCHEMA bắt buộc; thiếu trường thì tệp không nhập được).
const timeOf = (from, to) => {
  const d = to - from;
  return { time: { wallClockMs: d, visibleMs: d, hiddenMs: 0, interactionMs: d, audioMs: 0, idleMs: 0, estimatedFocusedMs: d, suspendedMs: 0, measuredFrom: from, measuredUntil: to, visibleIntervals: [[from, to]], focusIntervals: [[from, to]] } };
};

(async () => {
  const end = Date.now();
  const now = clock(end - 3 * DAY);
  const b = backend({ now });
  const ET = b.LAC.Constants.EventType;
  const PT = b.LAC.Constants.PageType;
  const exam = (testId, title, tabId) => page(b.LAC, now, { pageType: PT.EXAM_PRACTICE, testId, tabId, detection: { ...EXAM_DET, testTitle: title } });
  const save = async (sid, item) => (await b.tracker.saveKnowledge({ ...item, tags: TAG, note: NOTE, source: { sessionId: sid } })).knowledgeId;

  // 3) Phiên ngắn, không lưu gì (2 ngày trước).
  now.set(end - 2 * DAY);
  {
    const p = exam('900103', 'Đề DEMO tổng hợp 3', 3);
    const start = now();
    await b.tracker.ingest([p.enter()], { tabId: 3 });
    now.add(2 * MIN);
    await b.tracker.ingest([p.mk(ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(start, now()) })], { tabId: 3 });
  }

  // 2) Phiên gián đoạn (hôm qua): 2 mục, ôn một mục.
  now.set(end - DAY);
  {
    const p = exam('900102', 'Đề DEMO tổng hợp 2', 2);
    const start = now();
    const sid = (await b.tracker.ingest([p.enter()], { tabId: 2 })).instances[p.instanceId].sessionId;
    now.add(5 * MIN);
    const k = await save(sid, { type: 'collocation', fields: { phrase: 'meet a deadline', meaningVi: 'kịp hạn chót', example: 'Our team worked late to meet a deadline.' } });
    await save(sid, { type: 'phrasalVerb', fields: { term: 'carry out', meaningVi: 'tiến hành', example: 'They will carry out a survey in May.' } });
    now.add(7 * MIN);
    await b.tracker.ingest([p.mk(ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(start, now()) })], { tabId: 2 });
    now.add(3 * 3600000);
    await b.tracker.recordReview({ knowledgeId: k, grade: 'good' });
  }

  // 1) Phiên đã nộp (hôm nay, ~2 giờ trước): 6 mục + kết quả tự nhập.
  now.set(end - 2 * 3600000);
  {
    const p = exam('900101', 'Đề DEMO tổng hợp 1', 1);
    const start = now();
    const sid = (await b.tracker.ingest([p.enter()], { tabId: 1 })).instances[p.instanceId].sessionId;
    const items = [
      { type: 'vocabulary', fields: { term: 'address', partOfSpeech: 'v', meaningVi: 'giải quyết (vấn đề)', example: 'We need to address this issue today.' }, senseKey: 'verb-deal' },
      { type: 'vocabulary', fields: { term: 'address', partOfSpeech: 'n', meaningVi: 'địa chỉ', example: 'Please write your address here.' }, senseKey: 'noun-location' },
      { type: 'vocabulary', fields: { term: 'reimburse', partOfSpeech: 'v', meaningVi: 'hoàn tiền', example: 'The company will reimburse your travel costs.' } },
      { type: 'vocabulary', fields: { term: 'tentative' } }, // chờ bổ sung nghĩa
      { type: 'grammar', fields: { point: 'Bị động', rule: 'be + V3', example: 'The report was sent yesterday.' } },
      { type: 'errorPattern', fields: { category: 'Từ loại', description: 'Dùng tính từ thay trạng từ sau động từ thường', remedy: 'Sau động từ thường dùng trạng từ: work hard / quickly.' } },
    ];
    for (const it of items) {
      now.add(3 * MIN);
      await save(sid, it);
    }
    now.add(7 * MIN);
    await b.tracker.ingest([p.mk(ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(ET.SUBMIT_NAVIGATION, { intentId: 'i1' }), p.mk(ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(start, now()) })], { tabId: 1 });
    now.add(2000);
    const resultId = '59990001';
    const rp = page(b.LAC, now, { pageType: PT.RESULT, testId: '900101', resultId, tabId: 1, detection: { mode: 'PRACTICE', testTitle: 'Đề DEMO tổng hợp 1' } });
    const rStart = now();
    const rv = (await b.tracker.ingest([rp.enter('navigate', { referrerFromExam: true })], { tabId: 1 })).instances[rp.instanceId].sessionId;
    await b.tracker.saveManualResult({ sessionId: sid, resultId, values: { correctCount: 21, wrongCount: 6, skippedCount: 3, totalQuestions: 30 } });
    // Xem lại kết quả (phiên REVIEW riêng do trang kết quả mở): lưu 1 mục rồi rời trang.
    now.add(4 * MIN);
    await save(rv, { type: 'vocabulary', fields: { term: 'itinerary', partOfSpeech: 'n', meaningVi: 'lịch trình', example: 'I emailed you the itinerary for the trip.' } });
    now.add(2 * MIN);
    await b.tracker.ingest([rp.mk(ET.PAGE_LEFT, { reason: 'pagehide', ...timeOf(rStart, now()) })], { tabId: 1 });
  }

  now.set(end);
  const bundle = await b.LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: b.LAC.SelectorConfig.selectorVersion, now: end });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(bundle, null, 2) + '\n');
  const sum = new b.LAC.SummaryService({ db: b.db, storage: b.storage, now: () => end });
  const list = await sum.list();
  console.log(path.relative(process.cwd(), OUT), JSON.stringify({ sessions: bundle.counts.sessions, knowledge: bundle.counts.knowledge, summaries: list.items.map((x) => [x.title, x.phase, x.savedTotal, x.reviewableTotal]) }));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
