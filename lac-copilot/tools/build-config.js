#!/usr/bin/env node
/*
 * Sinh extension/src/shared/selectorConfig.js từ extension/config/selectors.json.
 * Content script MV3 không import JSON đồng bộ được, nên cấu hình được nhúng thành file JS.
 * File sinh ra được commit để "Load unpacked" chạy ngay không cần build.
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'extension');
const src = path.join(root, 'config', 'selectors.json');
const out = path.join(root, 'src', 'shared', 'selectorConfig.js');
const json = JSON.parse(fs.readFileSync(src, 'utf8'));
const body = `/* AUTO-GENERATED từ config/selectors.json bởi tools/build-config.js — KHÔNG sửa tay. */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const SelectorConfig = ${JSON.stringify(json, null, 2).replace(/\n/g, '\n  ')};
  LAC.SelectorConfig = SelectorConfig;
  if (typeof module !== 'undefined' && module.exports) module.exports = SelectorConfig;
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;
fs.writeFileSync(out, body);
console.log('selectorConfig.js generated, version', json.selectorVersion);
