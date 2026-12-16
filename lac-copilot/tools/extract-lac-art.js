#!/usr/bin/env node
/*
 * Sao chép (CHỈ ĐỌC) mascot LAC từ baseline ENGLISH OS V3.6 sang extension.
 *  - Nguồn: ../english-os-v3.6-animated-lac.html  (KHÔNG bị sửa)
 *  - Đích : extension/src/shared/lacArt.js, extension/assets/lac/lac-mascot.svg
 * Giữ nguyên hình vẽ và keyframes gốc; chỉ gỡ thuộc tính onclick/onkeydown (CSP MV3 cấm inline handler)
 * và bổ sung 2 nhóm biểu cảm mới cho extension: lac-focus, lac-teacher.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASELINE = path.join(__dirname, '..', '..', 'english-os-v3.6-animated-lac.html');
const EXT = path.join(__dirname, '..', 'extension');
const html = fs.readFileSync(BASELINE, 'utf8');
const sha256 = crypto.createHash('sha256').update(html).digest('hex');

const m = html.match(/const lacArt=`(<svg class="lac-art"[\s\S]*?<\/svg>)`/);
if (!m) throw new Error('Không tìm thấy lacArt trong baseline');
let svg = m[1];
svg = svg
  .replace(/\s(onclick|onkeydown)="[^"]*"/g, '')
  .replace(/\s(role|tabindex|aria-label)="[^"]*"/g, '')
  .replace('<svg class="lac-art"', '<svg class="lac-art" aria-hidden="true" focusable="false" data-state="idle" data-motion="none"');

const FOCUS =
  '<g class="lac-focus"><ellipse cx="93" cy="80" rx="10" ry="11" fill="white"/><ellipse cx="151" cy="80" rx="10" ry="11" fill="white"/>' +
  '<circle cx="95" cy="84" r="4" fill="#1554c5"/><circle cx="153" cy="84" r="4" fill="#1554c5"/>' +
  '<path d="M81 62l22 3M141 65l22-3M113 100h18" fill="none" stroke="white" stroke-width="4" stroke-linecap="round"/></g>';
const TEACHER =
  '<g class="lac-teacher"><g fill="none" stroke="#283d36" stroke-width="4"><circle cx="93" cy="79" r="16"/><circle cx="151" cy="79" r="16"/><path d="M109 77q13-7 26 0"/></g>' +
  '<path d="M121 2l48 16-48 16-48-16z" fill="#2b3f62"/><path d="M93 24v11q28 11 56 0V24" fill="#3d5683"/>' +
  '<path d="M169 18v22" stroke="#ffca55" stroke-width="3"/><circle cx="169" cy="42" r="4" fill="#ffca55"/></g>';
const tail = '</g></svg>';
if (!svg.endsWith(tail)) throw new Error('Cấu trúc SVG baseline khác dự kiến');
svg = svg.slice(0, -tail.length) + FOCUS + TEACHER + tail;

const keyframes = html.match(/@keyframes lac\w+\{[^@]*?\}\}/g) || [];
if (keyframes.length < 6) throw new Error('Thiếu keyframes LAC trong baseline');

const css = `
.lac-art{display:block;width:100%;height:100%;overflow:visible}
.lac-art .lac-motion,.lac-art .lac-eye,.lac-art .lac-spark{transform-box:fill-box;transform-origin:center}
.lac-art .lac-antenna{transform-box:fill-box;transform-origin:bottom}
.lac-art .lac-happy,.lac-art .lac-think,.lac-art .lac-sleep,.lac-art .lac-focus,.lac-art .lac-teacher{display:none}
.lac-art[data-state=focus] .lac-normal,.lac-art[data-state=thinking] .lac-normal,.lac-art[data-state=celebrate] .lac-normal,.lac-art[data-state=relax] .lac-normal{display:none}
.lac-art[data-state=focus] .lac-focus,.lac-art[data-state=thinking] .lac-think,.lac-art[data-state=celebrate] .lac-happy,.lac-art[data-state=relax] .lac-sleep,.lac-art[data-state=teacher] .lac-teacher{display:inline}
.lac-art[data-state=teacher] .lac-antenna{display:none}
.lac-art[data-state=celebrate] .lac-spark{fill:#ffb020}
.lac-art[data-motion=loop] .lac-motion{animation:lacFloat 3.8s ease-in-out infinite}
.lac-art[data-motion=loop] .lac-eye{animation:lacBlink 5.4s infinite}
.lac-art[data-motion=loop] .lac-antenna{animation:lacWiggle 3.8s ease-in-out infinite}
.lac-art[data-motion=loop] .lac-spark{animation:lacSpark 2.8s ease-in-out infinite}
.lac-art[data-motion=loop][data-state=relax] .lac-motion{animation:lacFloat 6s ease-in-out infinite}
.lac-art[data-motion=loop][data-state=celebrate] .lac-motion{animation:lacJump .65s ease-in-out 2}
.lac-art[data-motion=loop][data-state=thinking] .lac-motion,.lac-art[data-motion=loop][data-state=teacher] .lac-motion{animation:lacTilt 1.5s ease-in-out 2}
.lac-art[data-motion=once] .lac-motion{animation:lacNod .8s ease-in-out 1}
.lac-art[data-motion=once][data-state=celebrate] .lac-motion{animation:lacJump .65s ease-in-out 1}
.lac-art[data-motion=once][data-state=thinking] .lac-motion,.lac-art[data-motion=once][data-state=teacher] .lac-motion{animation:lacTilt 1.5s ease-in-out 1}
.lac-art[data-motion=none] *{animation:none!important}
@keyframes lacNod{0%,100%{transform:translateY(0)}40%{transform:translateY(4px)}}
${keyframes.join('\n')}
@media (prefers-reduced-motion:reduce){.lac-art *{animation:none!important}}
`.trim();

const js = `/* AUTO-GENERATED bởi tools/extract-lac-art.js — KHÔNG sửa tay.
 * Mascot LAC sao chép từ english-os-v3.6-animated-lac.html (baseline sha256 ${sha256}).
 * Baseline không bị chỉnh sửa. Bổ sung nhóm lac-focus, lac-teacher cho trạng thái Focus/Teacher.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const LacArt = {
    baselineFile: 'english-os-v3.6-animated-lac.html',
    baselineSha256: '${sha256}',
    svg: ${JSON.stringify(svg)},
    css: ${JSON.stringify(css)},
  };
  LAC.LacArt = LacArt;
  if (typeof module !== 'undefined' && module.exports) module.exports = LacArt;
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;
fs.writeFileSync(path.join(EXT, 'src', 'shared', 'lacArt.js'), js);
const standalone = svg
  .replace('<svg class="lac-art"', '<svg xmlns="http://www.w3.org/2000/svg" class="lac-art"')
  .replace(/<defs>/, `<style>${css}</style><defs>`);
fs.writeFileSync(path.join(EXT, 'assets', 'lac', 'lac-mascot.svg'), standalone);
console.log('LAC art extracted. baseline sha256 =', sha256);
