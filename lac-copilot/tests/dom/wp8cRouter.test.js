'use strict';
/* DOM (jsdom + service worker thật trong harness) — WP8c: 5 message Gợi ý chỉ nhận từ trang extension; ẩn gợi ý → từ chối. Dữ liệu tổng hợp. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS } = require('../helpers/fixtures.js');

test('W8C router: content script → extension_only; trang extension chạy được; hideAiFeatures → suggestions_hidden; bấm đúp song song → một mục', async () => {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  await b.consent();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    const ext = (type, data) => b.sendFromExtensionPage({ type, data });
    for (const type of ['LAC_SUGGEST_RUN', 'LAC_SUGGEST_LIST', 'LAC_SUGGEST_EDIT', 'LAC_SUGGEST_ACCEPT', 'LAC_SUGGEST_REJECT']) {
      assert.deepEqual(await t.win.chrome.runtime.sendMessage({ type, data: { text: 'We put off the trip.' } }), { ok: false, error: 'extension_only' }, type);
    }
    assert.equal((await b.all('knowledgeDrafts')).length, 0);
    const r = await ext('LAC_SUGGEST_RUN', { text: 'We put off the trip.' });
    assert.equal(r.ok, true);
    const draftIds = [r.drafts[0].draftId];
    const two = await Promise.all([ext('LAC_SUGGEST_ACCEPT', { draftIds }), ext('LAC_SUGGEST_ACCEPT', { draftIds })]);
    assert.deepEqual(two.map((x) => x.saved).sort(), [0, 1]);
    assert.equal((await b.all('knowledge')).length, 1);
    await b.sendFromExtensionPage({ type: 'LAC_UPDATE_SETTINGS', patch: { hideAiFeatures: true } });
    assert.deepEqual(await ext('LAC_SUGGEST_RUN', { text: 'We set up a desk.' }), { ok: false, error: 'suggestions_hidden' });
    assert.equal((await b.all('knowledgeDrafts')).length, 0);
  } finally {
    await b.shutdown();
  }
});
