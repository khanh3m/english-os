'use strict';
/*
 * Phase 6C Final Stabilization / WP6-F04 (port từ nhánh tham chiếu G1) — LAC.UI.patchChildren / sameTree (side panel, tab "Hiện tại").
 * MOCK DOM TEST (JSDOM): load() nền không được gỡ nút giống hệt khỏi trang; nút khác thì thay đúng vị trí; giá trị ô nhập
 * (thuộc tính JS không phản chiếu ra HTML) được so để không giữ ô có giá trị cũ.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { SRC } = require('../helpers/env.js');

function boot() {
  const dom = new JSDOM('<!doctype html><body><main id="view-now"></main></body>', { runScripts: 'outside-only' });
  dom.window.eval(fs.readFileSync(path.join(SRC, 'sidepanel', 'ui.js'), 'utf8'));
  const UI = dom.window.LAC.UI;
  const root = dom.window.document.getElementById('view-now');
  return { dom, UI, root, doc: dom.window.document };
}
const cards = (UI, texts) => texts.map((t, i) => UI.el('section', { class: 'card', id: 'c' + i }, UI.el('button', { type: 'button', id: 'b' + i, text: t })));

test('patchChildren: nội dung y hệt → không đụng DOM (giữ đối tượng nút + tiêu điểm), 0 thay đổi', () => {
  const { UI, root, doc } = boot();
  assert.equal(UI.patchChildren(root, cards(UI, ['✕', 'Nghỉ thôi', 'Ôn ngay'])), 3);
  const before = [...root.querySelectorAll('button')];
  before[1].focus();
  let clicks = 0;
  before[1].addEventListener('click', () => clicks++);
  assert.equal(UI.patchChildren(root, cards(UI, ['✕', 'Nghỉ thôi', 'Ôn ngay'])), 0);
  const after = [...root.querySelectorAll('button')];
  assert.deepEqual(after.map((b, i) => b === before[i]), [true, true, true]);
  assert.equal(doc.activeElement, before[1]);
  after[1].click();
  assert.equal(clicks, 1, 'nút giữ nguyên trình xử lý và còn bấm được');
});

test('patchChildren: chỉ thay thẻ đổi nội dung, đúng vị trí; thừa → gỡ; thiếu → thêm; null bị bỏ qua', () => {
  const { UI, root } = boot();
  UI.patchChildren(root, cards(UI, ['A', 'B', 'C']));
  const [a, b, c] = [...root.children];
  assert.equal(UI.patchChildren(root, [...cards(UI, ['A', 'B2', 'C']), null]), 1);
  assert.equal(root.children[0], a);
  assert.notEqual(root.children[1], b);
  assert.equal(root.children[1].textContent, 'B2');
  assert.equal(root.children[2], c);
  assert.equal(UI.patchChildren(root, cards(UI, ['A'])), 2);
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0], a);
  assert.equal(UI.patchChildren(root, cards(UI, ['A', 'D'])), 1);
  assert.deepEqual([...root.children].map((n) => n.textContent), ['A', 'D']);
});

test('sameTree: khác thuộc tính/aria/văn bản → khác; value/checked của ô nhập được so (không chỉ HTML)', () => {
  const { UI } = boot();
  const mk = (attrs, text) => UI.el('div', attrs, text);
  assert.equal(UI.sameTree(mk({ id: 'x' }, 't'), mk({ id: 'x' }, 't')), true);
  assert.equal(UI.sameTree(mk({ id: 'x', 'aria-expanded': 'true' }, 't'), mk({ id: 'x', 'aria-expanded': 'false' }, 't')), false);
  assert.equal(UI.sameTree(mk({ id: 'x' }, 't'), mk({ id: 'x' }, 'u')), false);
  const inp = (v) => UI.el('div', {}, UI.el('input', { id: 'i', value: v }));
  assert.equal(UI.sameTree(inp('a'), inp('a')), true);
  assert.equal(UI.sameTree(inp('a'), inp('b')), false, 'value khác (không phản chiếu ra thuộc tính HTML) → thay');
  const cb = (on) => UI.el('div', {}, UI.el('input', { type: 'checkbox', id: 'k', checked: on }));
  assert.equal(UI.sameTree(cb(true), cb(false)), false, 'checked khác → thay');
  assert.equal(UI.sameTree(null, inp('a')), false);
});
