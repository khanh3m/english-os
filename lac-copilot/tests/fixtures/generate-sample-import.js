#!/usr/bin/env node
/* Sinh mẫu JSON Export cho resultId 39997781 (Practice Part 1, do Claude làm khi khảo sát Phase 1).
 * Đây là DỮ LIỆU KIỂM THỬ: khi nhập, LAC tự gắn testData=true và không đưa vào phân tích năng lực mặc định.
 * Cờ testData bị gỡ có chủ đích trong file mẫu để kiểm tra cơ chế tự gắn cờ khi nhập. */
'use strict';
const fs = require('fs');
const path = require('path');
const { backend, page, clock } = require('../helpers/env.js');

(async () => {
  const now = clock(Date.UTC(2026, 11, 15, 8, 0, 0));
  const b = backend({ now });
  const { LAC } = b;
  const PT = LAC.Constants.PageType;
  const ET = LAC.Constants.EventType;
  const p = page(LAC, now, { pageType: PT.EXAM_PRACTICE, testId: '900001', detection: { mode: 'PRACTICE', partIds: ['19042'], layout: '', testTitle: 'Mock TOEIC Test A', totalQuestions: 6, answeredCount: 0 } });
  await b.tracker.ingest([p.enter()], { tabId: 1 });
  now.add(240000);
  await b.tracker.ingest([p.mk(ET.SUBMIT_INTENT, { intentId: 'i1' }), p.mk(ET.SUBMIT_DIALOG_OPENED, { intentId: 'i1' }), p.mk(ET.SUBMIT_NAVIGATION, { intentId: 'i1' })], { tabId: 1 });
  now.add(1500);
  const r = page(LAC, now, { pageType: PT.RESULT, testId: '900001', resultId: '39997781', detection: { mode: 'PRACTICE', testTitle: 'Mock TOEIC Test A' } });
  await b.tracker.ingest([r.enter('navigate', { referrerFromExam: true })], { tabId: 1 });
  const bundle = await LAC.JsonExport.buildBundle({ db: b.db, settings: null, selectorVersion: LAC.SelectorConfig.selectorVersion, now: now() });
  for (const k of Object.keys(bundle.data)) for (const x of bundle.data[k]) { x.testData = false; if ('testDataReason' in x) x.testDataReason = null; }
  bundle.counts.testDataSessions = 0;
  // v0.1.1: lược đồ strict → không thêm trường ghi chú vào bundle (ghi chú nằm ở đầu file này và trong TEST_REPORT.md).
  fs.writeFileSync(path.join(__dirname, 'sample-import-39997781.json'), JSON.stringify(bundle, null, 2) + '\n');
  console.log('sample-import-39997781.json:', bundle.counts);
})();
