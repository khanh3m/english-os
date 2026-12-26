'use strict';
const assert = require('node:assert/strict');
const { launch } = require('../../helpers/e2e.js');
(async () => {
  const browser = await launch({deviceScaleFactor: 1});
  try {
    await browser.reset();
    await browser.consent();
    const page = await browser.openPanel(null, {width: 420, height: 1000});
    const result = await page.evaluate(() => chrome.runtime.sendMessage({
      type: 'LAC_SAVE_KNOWLEDGE',
      item: {type: 'vocabulary', title: 'sample', fields: {term: 'sample', meaningVi: 'mẫu'}, masteryLevel: 0, note: 'initial', tags: []}
    }));
    assert.equal(result.ok, true);
    const tab = name => page.click('.tab[data-view="' + name + '"]');
    await tab('knowledge');
    await page.getByRole('button', {name: 'Sửa', exact: true}).first().click();
    const field = page.getByLabel('Ghi chú thêm', {exact: true});
    await field.fill('synthetic edit');
    await field.blur();
    await tab('data');
    await browser.swEval(() => chrome.runtime.sendMessage({type: 'LAC_STATE_CHANGED', tabId: null}).catch(() => {}));
    await tab('knowledge');
    assert.equal(await field.inputValue(), 'synthetic edit');
    const before = await browser.all('knowledge');
    assert.deepEqual(before.map(row => row.note), ['initial']);
    const form = page.locator('#view-knowledge .card').filter({has: page.getByRole('heading', {name: 'Sửa kiến thức'})});
    await form.getByRole('button', {name:'Lưu', exact:true}).click();
    await field.waitFor({state:'hidden'});
    const after = await browser.all('knowledge');
    assert.deepEqual(after.map(row => [row.knowledgeId,row.note]), [[before[0].knowledgeId,'synthetic edit']]);
    console.log('PASS edited draft survived blur, background event and tab change; same ID saved once');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
