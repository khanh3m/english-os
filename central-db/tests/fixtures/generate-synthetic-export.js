'use strict';
/*
 * Sinh bản xuất JSON TỔNG HỢP (synthetic) schema 1.2.0 bằng CHÍNH mã extension lac-copilot v0.2.0
 * (SessionTracker + JsonExport chạy trong môi trường test có fake IndexedDB và đồng hồ giả).
 * Không dùng dữ liệu người dùng thật, không mạng. resultId 39997781 là dữ liệu khảo sát (testData) như Phase 1–3.
 *
 *   node central-db/tests/fixtures/generate-synthetic-export.js > central-db/tests/fixtures/synthetic-v1.2.0-export.json
 */
const path = require('path');
const LAC_ROOT = path.resolve(__dirname, '../../../lac-copilot');
const { backend, page, EXAM_DET } = require(path.join(LAC_ROOT, 'tests/helpers/env.js'));

const MIN = 60000;

async function main() {
  const b = backend();
  const { LAC, now } = b;
  const PT = LAC.Constants.PageType;
  const ET = LAC.Constants.EventType;
  const p = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET });
  const acc = new LAC.TimeAccumulator({ startTs: now(), visible: true });
  await b.tracker.ingest([p.enter(), p.mk(ET.QUESTION_ANSWERED, { qid: '310880', answeredCount: 1, totalQuestions: 6 })], { tabId: 1 });
  for (let i = 0; i < 3; i++) {
    now.add(MIN);
    acc.interaction(now());
    await b.tracker.ingest([p.mk(ET.HEARTBEAT, { time: acc.snapshot(now()), answeredCount: 1, totalQuestions: 6, partLabel: 'Part 1' })], { tabId: 1 });
  }
  await b.tracker.ingest([p.mk(ET.QUESTION_MARKED, { qid: '310881', questionNumber: 2, markedCount: 1 }), p.mk(ET.SUBMIT_INTENT, {}), p.mk(ET.SUBMIT_NAVIGATION, {})], { tabId: 1 });
  now.add(1000);
  const r = page(LAC, now, { pageType: PT.RESULT, resultId: '50000001', detection: { mode: 'PRACTICE' } });
  const res = await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const sid = res.instances[r.instanceId].sessionId;
  await b.tracker.saveNote({ sessionId: sid, text: 'Ghi chú tổng hợp: nhớ đọc kỹ câu hỏi.' });
  await b.tracker.saveReviewItem({ sessionId: sid, resultId: '50000001', questionNumber: 2, errorCategory: 'VOCABULARY' });
  await b.tracker.saveKnowledge({ type: 'collocation', fields: { phrase: 'take part in' }, masteryLevel: 1, tags: ['TOEIC', 'Part 5'] });
  await b.tracker.saveKnowledge({ type: 'vocabulary', fields: { word: 'reimburse', meaning: 'hoàn tiền' }, masteryLevel: 2, note: 'Tổng hợp' });
  await b.tracker.saveManualResult({ sessionId: sid, resultId: '50000001', values: { totalQuestions: 6, correctCount: 4, wrongCount: 1, skippedCount: 1 } });
  // phiên thứ hai → kết quả mơ hồ (ứng viên, chưa xác nhận)
  const q = page(LAC, now, { pageType: PT.EXAM_PRACTICE, detection: EXAM_DET, tabId: 2 });
  await b.tracker.ingest([q.enter()], { tabId: 2 });
  now.add(MIN);
  await b.tracker.ingest([page(LAC, now, { pageType: PT.RESULT, resultId: '50000002', tabId: 2 }).enter('navigate', { referrerFromExam: true })], { tabId: 2 });
  // dữ liệu khảo sát Phase 1 (testData)
  await b.tracker.ingest([page(LAC, now, { pageType: PT.RESULT, resultId: '39997781', tabId: 5 }).enter()], { tabId: 5 });
  const bundle = await LAC.JsonExport.buildBundle({ db: b.db, settings: LAC.Constants.DEFAULT_SETTINGS, selectorVersion: LAC.SelectorConfig.selectorVersion, now: now() });
  process.stdout.write(JSON.stringify(bundle, null, 1) + '\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
