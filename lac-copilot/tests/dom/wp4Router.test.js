'use strict';
/*
 * DOM (jsdom + service worker thật trong harness) — Phase 6B WP4 (Track B): thông điệp mới chỉ nhận từ trang extension.
 * Content script trên trang STUDY4 không được xoá kiến thức theo nhóm, xuất CSV hay gọi xoá trên máy chủ. Dữ liệu tổng hợp.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS } = require('../helpers/fixtures.js');

test('WP4 router: LAC_PRIVACY_DELETE_KNOWLEDGE / LAC_EXPORT_CSV / LAC_CLOUD_DELETE_SERVER_KNOWLEDGE từ content script → extension_only, không xoá gì', async () => {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  await b.consent();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    const saved = await b.sendFromExtensionPage({ type: 'LAC_SAVE_KNOWLEDGE', item: { type: 'vocabulary', fields: { term: 'wp4 router', meaning: 'tổng hợp' } } });
    assert.equal(saved.ok, true);
    const kBefore = (await b.all('knowledge')).length;
    assert.equal(kBefore, 1);
    for (const msg of [
      { type: 'LAC_PRIVACY_DELETE_KNOWLEDGE', filter: { types: ['vocabulary'] } },
      { type: 'LAC_PRIVACY_DELETE_KNOWLEDGE', filter: { types: ['vocabulary'] }, dryRun: true },
      { type: 'LAC_EXPORT_CSV' },
      { type: 'LAC_CLOUD_DELETE_SERVER_KNOWLEDGE', filter: { types: ['vocabulary'] }, confirm: 'DELETE_KNOWLEDGE_SELECTION' },
    ]) {
      const r = await t.win.chrome.runtime.sendMessage(msg);
      assert.equal(r.ok, false, msg.type);
      assert.equal(r.error, 'extension_only', msg.type);
      assert.equal(r.csv, undefined, 'không lộ nội dung CSV cho trang');
    }
    assert.equal((await b.all('knowledge')).length, kBefore);
    assert.equal((await b.all('events')).filter((e) => e.eventType === 'KNOWLEDGE_DELETED').length, 0);
    // Đối chứng: cùng thông điệp từ trang extension thì được xử lý.
    const pv = await b.sendFromExtensionPage({ type: 'LAC_PRIVACY_DELETE_KNOWLEDGE', filter: { types: ['vocabulary'] }, dryRun: true });
    assert.equal(pv.ok, true);
    assert.equal(pv.preview.count, 1);
    const csv = await b.sendFromExtensionPage({ type: 'LAC_EXPORT_CSV' });
    assert.equal(csv.ok, true);
    assert.equal(csv.rows, 1);
  } finally {
    await b.shutdown();
  }
});
