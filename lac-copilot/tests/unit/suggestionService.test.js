'use strict';
/* WP8c — SuggestionService: bản nháp, duyệt, từ chối, bộ đếm, riêng tư (UNIT, fake-indexeddb, dữ liệu TỔNG HỢP). W8C-4…8, 9, 12. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { backend, loadAll, clock } = require('../helpers/env.js');
const LAC = loadAll();
const C = LAC.Constants;
const KM = LAC.KnowledgeModel;
const KEY = LAC.SuggestionService.STATE_KEY;
const TEXT = 'We put off the Zyxwvut trip. She met the deadline. We discussed about the menu.';
const code = (c) => (e) => e.code === c;
const all = (b, s) => b.db.getAll(s);

test('W8C-4a: tìm → bản nháp; chấp nhận → mục hợp lệ, origin rules, provenance đủ; văn bản dán không nằm ở đâu cả', async () => {
  const b = backend();
  const r = await b.suggestions.run({ text: TEXT });
  assert.deepEqual(r.drafts.map((d) => [d.title, d.signal, d.ruleId]), [['discuss about', 'strong', 'err.discuss_about'], ['put off', 'strong', 'pv.exact'], ['meet a deadline', 'weak', 'col.variant']]);
  assert.equal((await all(b, 'knowledge')).length, 0, 'chưa duyệt → chưa vào kho');
  const a = await b.suggestions.accept({ draftIds: r.drafts.map((d) => d.draftId) });
  assert.equal(a.saved, 3);
  const ks = await all(b, 'knowledge');
  for (const k of ks) {
    assert.deepEqual(KM.validate(k), []);
    assert.equal(k.origin, 'rules');
    assert.equal(k.reviewState, 'confirmed');
    assert.deepEqual(Object.keys(k.provenance).sort(), ['createdAt', 'editedByUser', 'generator', 'generatorVersion', 'inputHash', 'ruleId', 'signal']);
    assert.match(k.provenance.inputHash, /^[0-9a-f]{64}$/);
    assert.equal(k.provenance.editedByUser, false);
  }
  const pv = ks.find((k) => k.type === 'phrasalVerb');
  assert.equal(KM.displayStatus(pv), 'incomplete', 'không có nghĩa → Chờ bổ sung');
  assert.notEqual(KM.displayStatus(ks.find((k) => k.type === 'errorPattern')), 'incomplete');
  const dump = JSON.stringify([await Promise.all(Object.keys(LAC.Db.STORES).map((s) => all(b, s))), await b.storage.local.get(null)]);
  assert.ok(!/zyxwvut/i.test(dump), 'văn bản dán không được lưu');
  assert.equal((await all(b, 'knowledgeDrafts')).length, 0);
});

test('W8C-4b: inputHash có chuỗi ngẫu nhiên của máy — khác băm thẳng, khác nhau giữa hai máy, giống nhau trên một máy', async () => {
  const [a, b] = [backend(), backend()];
  const h = async (x) => (await x.suggestions.run({ text: TEXT, replace: true }), (await all(x, 'knowledgeDrafts'))[0].inputHash);
  const [h1, h2, h3] = [await h(a), await h(a), await h(b)];
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.notEqual(h1, require('crypto').createHash('sha256').update(TEXT).digest('hex'));
});

test('W8C-5: từ chối rồi tìm lại không xuất hiện, kể cả sau khi service worker khởi động lại và khi bản nháp đã sửa; bản ghi từ chối không có nội dung', async () => {
  const b = backend({ name: 'w8c5' });
  let r = await b.suggestions.run({ text: TEXT });
  const d = r.drafts.find((x) => x.title === 'put off');
  await b.suggestions.edit({ draftId: d.draftId, title: 'put it off' });
  await b.suggestions.reject({ draftId: d.draftId });
  const [rej] = await all(b, 'rejectedSuggestions');
  assert.deepEqual(Object.keys(rej).sort(), ['id', 'inputHash', 'rejectedAt', 'ruleId']);
  assert.ok(!Object.values(rej).some((v) => /put|off/.test(String(v))));
  const again = backend({ name: 'w8c5', factory: b.factory, local: b.storage.local });
  r = await again.suggestions.run({ text: TEXT, replace: true });
  assert.ok(!r.drafts.some((x) => x.title === 'put off'));
  assert.equal(r.skipped, 1);
  assert.equal(r.drafts.length, 2, 'mục khác không bị ảnh hưởng');
});

test('W8C-6: bản nháp, mục bị từ chối, bộ đếm, chuỗi ngẫu nhiên không vào file JSON, CSV, chẩn đoán', async () => {
  const b = backend();
  const r = await b.suggestions.run({ text: TEXT });
  await b.suggestions.edit({ draftId: r.drafts[1].draftId, title: 'NHAP-TONG-HOP-88' });
  await b.suggestions.reject({ draftId: r.drafts[0].draftId });
  const salt = (await b.storage.local.get(KEY))[KEY].salt;
  const json = JSON.stringify(await LAC.JsonExport.buildBundle({ db: b.db, settings: await b.storage.getSettings(), selectorVersion: 'v' }));
  const diag = JSON.stringify(await new LAC.Diagnostics({ storage: b.storage, queue: b.queue, now: b.now, selectorVersion: 'v' }).report({}));
  for (const [name, out] of [['json', json], ['diag', diag]]) for (const bad of ['NHAP-TONG-HOP-88', 'err.discuss_about', 'meet a deadline', salt]) assert.ok(!out.includes(bad), `${name} chứa ${bad}`);
  // Đồng bộ: hàng đợi thực thể đọc store knowledge; không mã đồng bộ nào nhắc tới hai store cục bộ.
  const fs = require('fs');
  const path = require('path');
  const { SRC } = require('../helpers/env.js');
  for (const f of ['cloudSync', 'syncEngine', 'syncPolicy', 'batchStore', 'apiClient']) {
    const s = fs.readFileSync(path.join(SRC, 'background', f + '.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/knowledgeDrafts|rejectedSuggestions|lac\.suggestions/.test(s), f);
  }
});

test('W8C-7: đã có trong kho → đánh dấu, không lưu trùng; bấm đúp và thử lại sau khi bị ngắt → một mục, không thành "đã sửa"', async () => {
  const b = backend();
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', fields: { term: 'put off', meaningVi: 'hoãn' } });
  let r = await b.suggestions.run({ text: TEXT });
  const dup = r.drafts.find((d) => d.title === 'put off');
  assert.ok(dup.existing);
  let a = await b.suggestions.accept({ draftIds: [dup.draftId] });
  assert.deepEqual(a.results.map((x) => x.error), ['duplicate_knowledge']);
  const d = r.drafts.find((x) => x.title === 'meet a deadline');
  const [x, y] = [await b.suggestions.accept({ draftIds: [d.draftId, d.draftId] }), await b.suggestions.accept({ draftIds: [d.draftId] })];
  assert.equal(x.saved, 1);
  assert.deepEqual(y.results.map((z) => z.error), ['draft_not_found']);
  assert.equal((await all(b, 'knowledge')).length, 2);
  // SW dừng sau khi lưu, trước khi xoá bản nháp: chấp nhận lại chỉ dọn bản nháp.
  const e = r.drafts.find((z) => z.type === 'errorPattern');
  const raw = await b.db.get('knowledgeDrafts', e.draftId);
  await b.suggestions.accept({ draftIds: [e.draftId] });
  await b.db.write([{ store: 'knowledgeDrafts', type: 'put', value: raw }]);
  const before = await b.db.get('knowledge', raw.knowledgeId);
  assert.equal((await b.suggestions.accept({ draftIds: [e.draftId] })).saved, 1);
  assert.deepEqual(await b.db.get('knowledge', raw.knowledgeId), before);
  assert.equal((await all(b, 'knowledge')).length, 3);
});

test('W8C-7b: hai bản nháp sửa thành cùng một cụm → chỉ một mục; từ đã có nghĩa khác → yêu cầu ghi nghĩa', async () => {
  const b = backend();
  let r = await b.suggestions.run({ text: 'We set up a desk. I give up.' });
  for (const d of r.drafts) await b.suggestions.edit({ draftId: d.draftId, title: 'hold on' });
  const a = await b.suggestions.accept({ draftIds: r.drafts.map((d) => d.draftId) });
  assert.deepEqual(a.results.map((x) => x.error || 'ok'), ['ok', 'duplicate_knowledge']);
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', senseKey: 'nhặt', fields: { term: 'pick up', meaningVi: 'nhặt' } });
  r = await b.suggestions.run({ text: 'Can you pick up my son?', replace: true });
  const [d] = r.drafts;
  assert.deepEqual(d.otherSenses, [{ title: 'pick up', senseKey: 'nhặt' }]);
  assert.equal((await b.suggestions.accept({ draftIds: [d.draftId] })).results[0].error, 'sense_ambiguous');
  await b.suggestions.edit({ draftId: d.draftId, senseKey: 'Đón ai' });
  assert.equal((await b.suggestions.accept({ draftIds: [d.draftId] })).saved, 1);
});

test('W8C-8: sửa rồi chấp nhận → editedByUser = true, trường chính khớp tên; mở sửa mà không đổi gì → vẫn false; kiểm giới hạn', async () => {
  const b = backend();
  const r = await b.suggestions.run({ text: TEXT });
  const [err, pv, col] = r.drafts;
  await b.suggestions.edit({ draftId: pv.draftId, title: ' put off (sth) ', senseKey: ' Hoãn ', fields: { meaningVi: 'hoãn lại', example: 'We put off the trip.', hack: 'x' } });
  assert.equal((await b.suggestions.edit({ draftId: col.draftId, title: col.title, fields: { meaningVi: '', example: '' } })).draft.edited, false);
  await assert.rejects(b.suggestions.edit({ draftId: err.draftId, title: '  ' }), code('title_empty'));
  await assert.rejects(b.suggestions.edit({ draftId: err.draftId, title: 'x'.repeat(201) }), code('title_too_long'));
  await assert.rejects(b.suggestions.edit({ draftId: err.draftId, fields: { right: 'x'.repeat(1001) } }), code('field_too_long'));
  await assert.rejects(b.suggestions.edit({ draftId: pv.draftId, senseKey: 'x'.repeat(41) }), code('sense_key_too_long'));
  await b.suggestions.accept({ draftIds: [pv.draftId, col.draftId] });
  const ks = await all(b, 'knowledge');
  const k = ks.find((x) => x.type === 'phrasalVerb');
  assert.deepEqual([k.title, k.senseKey, k.fields], ['put off (sth)', 'hoãn', { term: 'put off (sth)', meaningVi: 'hoãn lại', example: 'We put off the trip.' }]);
  assert.equal(k.provenance.editedByUser, true);
  assert.equal(ks.find((x) => x.type === 'collocation').provenance.editedByUser, false);
  await b.suggestions.reject({ draftId: err.draftId });
  assert.deepEqual((await b.suggestions.list()).counts, { 'pv.exact': { accepted: 0, edited: 1, rejected: 0 }, 'col.variant': { accepted: 1, edited: 0, rejected: 0 }, 'err.discuss_about': { accepted: 0, edited: 0, rejected: 1 } });
});

test('W8C-9 (dịch vụ): bật ẩn gợi ý → mọi thao tác bị từ chối, không ghi gì', async () => {
  const b = backend();
  const r = await b.suggestions.run({ text: TEXT });
  await b.storage.updateSettings({ hideAiFeatures: true });
  const id = r.drafts[0].draftId;
  for (const [op, arg] of [['run', { text: TEXT, replace: true }], ['list', {}], ['edit', { draftId: id, title: 'x' }], ['accept', { draftIds: [id] }], ['reject', { draftId: id }]]) await assert.rejects(b.suggestions[op](arg), code('suggestions_hidden'), op);
  assert.equal((await all(b, 'knowledge')).length, 0);
  assert.equal((await all(b, 'knowledgeDrafts')).length, 3);
});

test('Tìm lại khi còn bản nháp chưa duyệt → hỏi, không mất; tối đa 20; giới hạn 4.000 ký tự; mục đã có xếp sau', async () => {
  const b = backend();
  const S = b.suggestions;
  await assert.rejects(S.run({ text: '  ' }), code('text_empty'));
  await assert.rejects(S.run({ text: 'a'.repeat(4001) }), code('text_too_long'));
  await S.run({ text: TEXT });
  await assert.rejects(S.run({ text: 'We set up a desk.' }), code('drafts_pending'));
  assert.equal((await S.list()).drafts.length, 3);
  assert.deepEqual((await S.run({ text: 'We set up a desk.', replace: true })).drafts.map((d) => d.title), ['set up']);
  await b.tracker.saveKnowledge({ type: 'phrasalVerb', fields: { term: 'carry out', meaningVi: 'tiến hành' } });
  const many = LAC.RuleData.PHRASAL.map((p) => p[2]).join(' ').slice(0, 4000);
  const r = await S.run({ text: many, replace: true });
  assert.equal(r.drafts.length, 20);
  assert.ok(r.more > 0);
  assert.ok(!r.drafts.some((d) => d.title === 'carry out'), 'mục đã có nhường chỗ cho mục mới');
});

test('W8C-12: xoá dữ liệu cục bộ → bản nháp, từ chối, bộ đếm, chuỗi ngẫu nhiên đều mất', async () => {
  const b = backend({ now: clock() });
  const r = await b.suggestions.run({ text: TEXT });
  await b.suggestions.reject({ draftId: r.drafts[0].draftId });
  await b.storage.clearAll();
  assert.equal((await all(b, 'knowledgeDrafts')).length + (await all(b, 'rejectedSuggestions')).length, 0);
  assert.deepEqual(await b.storage.local.get(KEY), {});
  assert.equal((await b.suggestions.run({ text: TEXT })).drafts.length, 3, 'sau khi xoá, danh sách từ chối cũng về trống');
});
