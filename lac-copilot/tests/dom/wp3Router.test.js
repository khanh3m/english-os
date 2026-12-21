'use strict';
/*
 * DOM (jsdom + service worker thật trong harness) — Phase 6B WP3 (Track A): LAC_KNOWLEDGE_SET_STATUS chỉ nhận từ trang extension.
 * Content script trên trang STUDY4 không được đổi trạng thái học. Đối chứng: từ trang extension thì ghi đúng MỘT mục nhật ký status_set.
 * Dữ liệu tổng hợp.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { Browser, sleep } = require('../helpers/harness.js');
const { URLS } = require('../helpers/fixtures.js');

test('WP3 router: LAC_KNOWLEDGE_SET_STATUS từ content script → extension_only; từ trang extension → status_set (đã thuộc / lưu trữ / bỏ lưu trữ), giá trị lạ bị từ chối', async () => {
  const b = new Browser();
  b.startServiceWorker();
  await sleep(30);
  await b.consent();
  try {
    const t = await b.open({ url: URLS.examPractice, fixture: 'exam-practice', tabId: 1 });
    const saved = await b.sendFromExtensionPage({ type: 'LAC_SAVE_KNOWLEDGE', item: { type: 'vocabulary', fields: { term: 'wp3 router', meaningVi: 'tổng hợp' } } });
    assert.equal(saved.ok, true);
    const id = saved.knowledgeId;

    const fromTab = await t.win.chrome.runtime.sendMessage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: id, status: 'archived' });
    assert.equal(fromTab.ok, false);
    assert.equal(fromTab.error, 'extension_only');
    assert.equal((await b.all('reviewLog')).length, 0, 'trang STUDY4 không ghi được nhật ký');

    const bad = await b.sendFromExtensionPage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: id, status: 'learning' });
    assert.equal(bad.ok, false);
    assert.equal(bad.error, 'invalid_status', 'chỉ nhận mastered / archived / null');
    const missing = await b.sendFromExtensionPage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: '00000000-0000-4000-8000-000000000000', status: 'archived' });
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'unknown_knowledge');

    const m = await b.sendFromExtensionPage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: id, status: 'mastered' });
    assert.equal(m.ok, true);
    assert.equal(m.learningStatus, 'mastered');
    const a = await b.sendFromExtensionPage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: id, status: 'archived' });
    assert.equal(a.learningStatus, 'archived');
    let rec = (await b.all('knowledge')).find((k) => k.knowledgeId === id);
    assert.equal(rec.learningStatus, 'archived');
    const u = await b.sendFromExtensionPage({ type: 'LAC_KNOWLEDGE_SET_STATUS', knowledgeId: id, status: null });
    assert.equal(u.ok, true);
    rec = (await b.all('knowledge')).find((k) => k.knowledgeId === id);
    assert.notEqual(rec.learningStatus, 'archived', 'bỏ lưu trữ');
    const log = (await b.all('reviewLog')).filter((e) => e.knowledgeId === id).sort((x, y) => x.clientSeq - y.clientSeq);
    assert.deepEqual(log.map((e) => [e.kind, e.status]), [['status_set', 'mastered'], ['status_set', 'archived'], ['status_set', null]], 'mỗi thao tác đúng một mục nhật ký chỉ-thêm');
  } finally {
    await b.shutdown();
  }
});
