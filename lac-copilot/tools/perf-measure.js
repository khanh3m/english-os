#!/usr/bin/env node
/*
 * Đo hiệu năng LAC AI Copilot (v0.2.0) trong Chromium thật (Playwright, headless) trên MOCK FIXTURE.
 * KHÔNG phải số đo trên STUDY4 thật hay Chrome stable của người dùng — chỉ dùng để so sánh tương đối
 * "có LAC" và "không có LAC" (extension rỗng) trên cùng trang mock, cùng máy.
 *
 * Chạy:  node tools/perf-measure.js [--idle 30] > perf.json
 * Số liệu lấy từ CDP Performance.getMetrics (JSEventListeners, Nodes, JSHeapUsedSize, LayoutCount, RecalcStyleCount,
 * ScriptDuration, TaskDuration) + số đếm trong IndexedDB của extension. Không ước lượng/bịa thêm.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, URL } = require('../tests/helpers/e2e.js');

const IDLE_SEC = Number((process.argv.find((a) => a.startsWith('--idle=')) || '--idle=30').split('=')[1]) || 30;
const KEYS = ['JSEventListeners', 'Nodes', 'JSHeapUsedSize', 'LayoutCount', 'RecalcStyleCount', 'ScriptDuration', 'TaskDuration', 'Documents', 'Frames'];

function emptyExtension() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-empty-ext-'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'empty baseline', version: '0.0.1', background: { service_worker: 'sw.js' } }));
  fs.writeFileSync(path.join(dir, 'sw.js'), '/* baseline: không làm gì */');
  return dir;
}

// Một phiên CDP cho mỗi trang: ScriptDuration/TaskDuration/LayoutCount là bộ đếm cộng dồn kể từ Performance.enable,
// nên mở phiên mới mỗi lần đo sẽ luôn cho ~0 (lỗi của lần đo đầu, đã sửa).
const cdpByPage = new WeakMap();
async function metrics(b, page) {
  let cdp = cdpByPage.get(page);
  if (!cdp) {
    cdp = await b.ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
    cdpByPage.set(page, cdp);
  }
  const { metrics: m } = await cdp.send('Performance.getMetrics');
  const o = Object.fromEntries(m.filter((x) => KEYS.includes(x.name)).map((x) => [x.name, x.value]));
  return o;
}
const diff = (a, b) => Object.fromEntries(KEYS.filter((k) => k in a && k in b).map((k) => [k, +(b[k] - a[k]).toFixed(4)]));

// Long task (>50 ms) trên luồng chính của trang — content script chạy chung luồng nên được tính vào đây.
async function longTasks(page) {
  return page.evaluate(() => {
    const l = window.__lacLongTasks || [];
    return { count: l.length, totalMs: Math.round(l.reduce((a, d) => a + d, 0)), maxMs: Math.round(Math.max(0, ...l)) };
  });
}
async function installLongTaskObserver(b) {
  await b.ctx.addInitScript(() => {
    window.__lacLongTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__lacLongTasks.push(e.duration);
      }).observe({ type: 'longtask', buffered: true });
    } catch (e) {
      /* không hỗ trợ */
    }
  });
}

async function scenario(b, withLac) {
  const out = {};
  await installLongTaskObserver(b);
  if (withLac) await b.consent();
  // baseline: extension rỗng không có quyền storage → mở trang trực tiếp (openStudy4 cần đọc tab state của LAC)
  const p = withLac ? await b.openStudy4(URL.practice) : await b.ctx.newPage();
  if (!withLac) await p.goto(URL.practice);
  await p.waitForTimeout(3000);
  out.afterLoad = await metrics(b, p);
  // hoạt động mô phỏng: chọn 4 đáp án + đổi Part (do "người dùng")
  const t0 = await metrics(b, p);
  const radios = p.locator('input[data-type="question-answer"]:visible');
  const n = Math.min(await radios.count(), 16);
  for (let i = 0; i < n; i += 4) await radios.nth(i).check();
  const tabs = await p.$$('#pills-tab .nav-link');
  for (const t of tabs) await t.click();
  await p.waitForTimeout(1000);
  out.activity = diff(t0, await metrics(b, p));
  // nhàn rỗi
  const t1 = await metrics(b, p);
  await p.waitForTimeout(IDLE_SEC * 1000);
  const t2 = await metrics(b, p);
  out.idle = { seconds: IDLE_SEC, delta: diff(t1, t2) };
  out.longTasksTotal = await longTasks(p);
  if (withLac) {
    out.storedEvents = (await b.all('events')).length;
    out.eventTypes = (await b.all('events')).reduce((a, e) => ((a[e.eventType] = (a[e.eventType] || 0) + 1), a), {});
    const d = await b.swEval(() => chrome.storage.local.get('diagnostics'));
    out.swDiagnostics = { ingestCount: d.diagnostics.ingestCount, swStarts: d.diagnostics.swStarts };
    // dọn dẹp khi tạm dừng theo dõi
    const before = await metrics(b, p);
    await b.consent({ trackingPaused: true });
    await p.waitForTimeout(1500);
    out.afterPause = diff(before, await metrics(b, p));
    // dọn dẹp khi ẩn mascot
    const before2 = await metrics(b, p);
    await b.consent({ trackingPaused: false, mascot: { enabled: false } });
    await p.waitForTimeout(1500);
    out.afterMascotDisabled = diff(before2, await metrics(b, p));
    await b.consent({ mascot: { enabled: true } });
  }
  await p.close();
  return out;
}

async function panelScenario(b) {
  await b.consent();
  const exam = await b.openStudy4(URL.practice);
  await exam.waitForTimeout(1500);
  const panel = await b.openPanel(exam._lacTabId, { width: 360, height: 800 });
  await panel.evaluate(() => {
    window.__mut = 0;
    window.__replace = 0;
    new MutationObserver((ms) => {
      window.__mut += ms.length;
    }).observe(document.getElementById('main'), { childList: true, subtree: true, characterData: true });
  });
  const t1 = await metrics(b, panel);
  await panel.waitForTimeout(IDLE_SEC * 1000);
  const t2 = await metrics(b, panel);
  const mut = await panel.evaluate(() => window.__mut);
  // chuyển tab 20 lần
  const t3 = await metrics(b, panel);
  const views = ['knowledge', 'data', 'settings', 'now'];
  const start = Date.now();
  for (let i = 0; i < 20; i++) await panel.click(`.tab[data-view="${views[i % 4]}"]`);
  const switchMs = Date.now() - start;
  const t4 = await metrics(b, panel);
  await panel.close();
  await exam.close();
  return { idle: { seconds: IDLE_SEC, delta: diff(t1, t2), mainMutationRecords: mut }, tabSwitch20: { wallMs: switchMs, delta: diff(t3, t4) }, afterOpen: t1 };
}

// --leak=N: chỉ đo rò rỉ — ép GC rồi so số node/listener/heap trước và sau N giây nhàn rỗi (trang đề + side panel).
const LEAK_SEC = Number((process.argv.find((a) => a.startsWith('--leak=')) || '--leak=0').split('=')[1]) || 0;
async function gcMetrics(b, page) {
  let cdp = cdpByPage.get(page);
  if (!cdp) await metrics(b, page);
  cdp = cdpByPage.get(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await metrics(b, page);
  return { Nodes: m.Nodes, JSEventListeners: m.JSEventListeners, JSHeapUsedSize: m.JSHeapUsedSize };
}
async function leakCheck() {
  const b = await launch({});
  await b.reset();
  await b.consent();
  const exam = await b.openStudy4(URL.practice);
  await exam.waitForTimeout(3000);
  const panel = await b.openPanel(exam._lacTabId, { width: 360, height: 800 });
  await panel.waitForTimeout(2000);
  const e0 = await gcMetrics(b, exam);
  const p0 = await gcMetrics(b, panel);
  await exam.waitForTimeout(LEAK_SEC * 1000);
  const e1 = await gcMetrics(b, exam);
  const p1 = await gcMetrics(b, panel);
  const external = b.external.slice();
  await b.close();
  console.log(JSON.stringify({ note: 'MOCK FIXTURE, Chromium headless (Playwright) — đo sau khi ép GC', seconds: LEAK_SEC, at: new Date().toISOString(), exam: { start: e0, end: e1 }, panel: { start: p0, end: p1 }, externalRequests: external }, null, 2));
}

(async () => {
  if (LEAK_SEC) return leakCheck();
  const env = { node: process.version, platform: `${os.platform()} ${os.release()}`, cpus: os.cpus().length, cpuModel: (os.cpus()[0] || {}).model, idleSec: IDLE_SEC, at: new Date().toISOString() };
  const empty = emptyExtension();
  let b = await launch({ extPath: empty });
  env.chromium = b.ctx.browser() ? b.ctx.browser().version() : null;
  const baseline = await scenario(b, false);
  await b.close();
  fs.rmSync(empty, { recursive: true, force: true });
  b = await launch({});
  await b.reset();
  env.chromium = env.chromium || (await b.swEval(() => navigator.userAgent));
  const lac = await scenario(b, true);
  await b.reset();
  const panel = await panelScenario(b);
  const external = b.external.slice();
  await b.close();
  console.log(JSON.stringify({ note: 'MOCK FIXTURE, Chromium headless (Playwright) — không phải STUDY4 thật', env, baseline, lac, panel, externalRequests: external }, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
