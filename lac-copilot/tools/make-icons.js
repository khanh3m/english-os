#!/usr/bin/env node
/* Render icon PNG (16/32/48/128) từ mascot LAC đã sao chép (extension/src/shared/lacArt.js) bằng Chromium của Playwright. */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const LacArt = require('../extension/src/shared/lacArt.js');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out = path.join(__dirname, '..', 'extension', 'assets', 'icons');
  fs.mkdirSync(out, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    // Icon nhỏ: chỉ lấy phần đầu LAC cho dễ nhận diện.
    const vb = size <= 32 ? '24 4 196 140' : '14 0 216 210';
    const svg = LacArt.svg.replace('viewBox="0 0 240 210"', `viewBox="${vb}"`).replace('data-motion="none"', 'data-motion="none" preserveAspectRatio="xMidYMid meet"');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent"><style>${LacArt.css} svg{width:${size}px;height:${size}px;display:block}</style>${svg}</body></html>`);
    await page.screenshot({ path: path.join(out, `icon-${size}.png`), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  }
  await browser.close();
  console.log('icons written to', out);
})();
