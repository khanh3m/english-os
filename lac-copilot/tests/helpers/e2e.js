/*
 * Helper E2E: Chromium thật (Playwright) + extension thật (Load unpacked).
 * Mọi request tới study4.com bị CHẶN và trả về MOCK FIXTURE (ctx.route) → không truy cập STUDY4 thật,
 * không tạo lượt luyện đề nào trên tài khoản thật.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { EXT } = require('./env.js');
const { html, META } = require('./fixtures.js');

const SELECTORS = JSON.parse(fs.readFileSync(path.join(EXT, 'config', 'selectors.json'), 'utf8'));
const T = String(META.testId);
const S = META.slug;

function routeFor(u, state) {
  const p = u.pathname;
  let m;
  if ((m = p.match(/^\/tests\/(\d+)\/finish\/$/))) return { finish: true };
  if (/^\/login\//.test(p)) return { fixture: 'login' };
  if (p === '/tests/analytics/') return { fixture: 'analytics' };
  if (p === '/tests/') return { fixture: 'test-list' };
  if ((m = p.match(/^\/tests\/\d+\/[^/]+\/results\/(\d+)\/details\/$/))) return { fixture: 'review-practice', resultId: m[1] };
  if ((m = p.match(/^\/tests\/\d+\/[^/]+\/results\/(\d+)\/$/))) return state.missingResults.has(m[1]) ? { fixture: 'error-404', status: 404 } : { fixture: 'result-practice', resultId: m[1] };
  if (/^\/tests\/\d+\/(practice|start)\/$/.test(p)) {
    if (u.searchParams.get('layout') === 'toeic-v2') return { fixture: 'exam-full-v2' };
    if (state.loggedOut) return { fixture: 'exam-logged-out' };
    return { fixture: /practice/.test(p) ? 'exam-practice' : 'exam-full' };
  }
  if (/^\/tests\/\d+\/[^/]+\/$/.test(p)) return { fixture: 'test-info' };
  return { status: 404, body: 'not found' };
}

/** Phản hồi mock cho một request study4.com (dùng chung cho ctx.route và máy chủ dự phòng). */
function respond(u, method, state) {
  state.requests.push({ method, path: u.pathname });
  const r = routeFor(u, state);
  if (r.finish) {
    const id = String(state.nextResultId++);
    state.finished.push(id);
    return { status: 302, headers: { location: `https://study4.com/tests/${T}/${S}/results/${id}/` }, body: '' };
  }
  if (r.fixture) return { status: r.status || 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: html(r.fixture, { resultId: r.resultId }) };
  return { status: r.status || 404, headers: { 'content-type': 'text/plain' }, body: r.body || '' };
}

/**
 * WP1.1 F-10 — máy chủ HTTPS DỰ PHÒNG cục bộ cho study4.com (127.0.0.1, chứng chỉ tự ký sinh lúc chạy, xoá khi đóng).
 * Một số tổ hợp Playwright/Chromium (đã tái hiện: playwright 1.59.1 + Chrome for Testing 147.0.7727.15) KHÔNG chặn lại request
 * đích của redirect do route.fulfill trả về: request đó đi ra mạng. Trước đây nó gặp "MAP * ~NOTFOUND" → chrome-error (hoặc
 * navType sai). Nay study4.com (và chỉ study4.com) được ánh xạ về máy chủ này, phục vụ CÙNG logic mock → redirect hoạt động như
 * máy chủ thật (navType = navigate). Mọi host khác vẫn NOTFOUND; không có request nào rời máy. Không đổi mã extension.
 * Không có openssl → không có máy chủ dự phòng (hành vi cũ: chỉ ctx.route).
 */
function startFallback(state) {
  let dir;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-e2e-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=study4.com',
      '-addext', 'subjectAltName=DNS:study4.com,DNS:www.study4.com', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
  } catch {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    return Promise.resolve(null);
  }
  const server = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (req, res) => {
    const u = new URL(req.url, 'https://study4.com');
    state.fallbackHits = (state.fallbackHits || 0) + 1;
    req.resume();
    req.on('end', () => {
      const r = respond(u, req.method, state);
      res.writeHead(r.status, r.headers);
      res.end(r.body);
    });
  });
  server.unref();   // không giữ tiến trình test sống nếu ai đó quên close()
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    port: server.address().port,
    close: () => new Promise((ok) => server.close(() => { fs.rmSync(dir, { recursive: true, force: true }); ok(); })),
  })));
}

/**
 * @param {object} o viewport, deviceScaleFactor; v0.2.0: extPath (thư mục extension khác, vd bản cũ để thử cập nhật),
 *                  userDataDir (profile Chrome giữ lại giữa các lần mở — mô phỏng cập nhật không gỡ cài đặt).
 */
async function launch({ viewport = { width: 1366, height: 820 }, deviceScaleFactor = 1, extPath = EXT, userDataDir = '' } = {}) {
  const state = { nextResultId: 60000001, finished: [], missingResults: new Set(), loggedOut: false, requests: [], fallbackHits: 0 };
  const fallback = await startFallback(state);
  const resolverRules = (fallback ? [`MAP study4.com 127.0.0.1:${fallback.port}`, `MAP www.study4.com 127.0.0.1:${fallback.port}`] : [])
    .concat('MAP * ~NOTFOUND').join(', ');
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    // Chỉ để chấp nhận chứng chỉ tự ký của máy chủ dự phòng study4.com cục bộ (không có host thật nào được phân giải).
    ignoreHTTPSErrors: !!fallback,
    channel: 'chromium',
    headless: true,
    viewport,
    deviceScaleFactor,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      // Chặn mạng thật: mọi tên miền không phân giải được, không proxy, không prefetch.
      // Trang study4.com chỉ được phục vụ bằng mock fixture qua ctx.route.
      `--host-resolver-rules=${resolverRules}`,
      '--proxy-server=direct://',
      '--dns-prefetch-disable',
      '--disable-background-networking',
      '--no-pings',
    ],
  });
  let sw = ctx.serviceWorkers()[0];
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  await ctx.route(/^https:\/\/(www\.)?study4\.com\//, async (route) => {
    const req = route.request();
    const r = respond(new URL(req.url()), req.method(), state);
    return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
  });
  // Mọi host khác (ngoài study4 mock) đều bị chặn để chắc chắn extension không gọi ra ngoài.
  const external = [];
  ctx.on('request', (req) => {
    const u = req.url();
    if (!/^https:\/\/(www\.)?study4\.com\//.test(u) && !u.startsWith('chrome-extension://') && !u.startsWith('data:') && !u.startsWith('about:')) external.push(u);
  });

  const api = {
    ctx,
    extId,
    state,
    external,
    async sw() {
      let w = ctx.serviceWorkers().find((x) => x.url().includes(extId));
      if (!w) w = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
      return w;
    },
    async swEval(fn, arg) {
      const w = await api.sw();
      return w.evaluate(fn, arg);
    },
    async all(store) {
      return api.swEval((s) => self.__LAC_SW__.db.getAll(s), store);
    },
    async consent(patch = {}) {
      return api.swEval((p) => self.__LAC_SW__.storage.updateSettings(p), { consentGiven: true, consentAt: Date.now(), trackingPaused: false, ...patch });
    },
    async tabStates() {
      const all = await api.swEval(() => chrome.storage.session.get(null));
      return Object.values(all).filter((v) => v && v.tabId != null);
    },
    /** Mở URL STUDY4 (mock) và trả về {page, tabId}. tabId lấy từ trạng thái tab mà service worker ghi khi nhận HELLO. */
    async openStudy4(url, page) {
      const before = new Map((await api.tabStates()).map((t) => [t.tabId, t.instanceId]));
      const p = page || (await ctx.newPage());
      await p.goto(url);
      await p.waitForFunction(() => !!document.getElementById('lac-copilot-mascot-host'), null, { timeout: 10000 });
      let tabId = null;
      for (let i = 0; i < 50 && tabId == null; i++) {
        const now = await api.tabStates();
        const fresh = now.filter((t) => before.get(t.tabId) !== t.instanceId);
        if (fresh.length) tabId = fresh.sort((a, b) => b.updatedAt - a.updatedAt)[0].tabId;
        else await p.waitForTimeout(100);
      }
      await p.waitForTimeout(400);
      p._lacTabId = tabId;
      return p;
    },
    async openPanel(tabId, { width = 400, height = 900 } = {}) {
      const p = await ctx.newPage();
      await p.setViewportSize({ width, height });
      await p.goto(`chrome-extension://${extId}/src/sidepanel/sidepanel.html${tabId != null ? '?tabId=' + tabId : ''}`);
      await p.waitForSelector('body[data-ready="1"]', { timeout: 10000 });
      return p;
    },
    async stopServiceWorker(page) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('ServiceWorker.enable');
      await cdp.send('ServiceWorker.stopAllWorkers');
      await cdp.detach();
    },
    /** Hình chữ nhật của mascot và các vùng cần bảo vệ trên trang. */
    async overlapReport(page) {
      const sels = { hard: SELECTORS.keys['protect.hard'].selectors, soft: SELECTORS.keys['protect.soft'].selectors, overlay: SELECTORS.keys['protect.overlay'].selectors };
      return page.evaluate((sels) => {
        const host = document.getElementById('lac-copilot-mascot-host');
        const cs = host ? getComputedStyle(host) : null;
        const hr = host ? host.getBoundingClientRect() : null;
        const visible = !!(host && cs.display !== 'none' && cs.visibility !== 'hidden' && hr.width > 0);
        const rects = [];
        for (const sel of sels.hard) {
          for (const el of document.querySelectorAll(sel)) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height) rects.push({ sel, x: r.left, y: r.top, w: r.width, h: r.height });
          }
        }
        const over = (r) => hr.left < r.x + r.w && hr.right > r.x && hr.top < r.y + r.h && hr.bottom > r.y;
        const hits = visible ? rects.filter(over) : [];
        const soft = [];
        for (const sel of sels.soft) {
          for (const el of document.querySelectorAll(sel)) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height) soft.push({ sel, x: r.left, y: r.top, w: r.width, h: r.height });
          }
        }
        const softHits = visible ? soft.filter(over) : [];
        const ghost = !!(host && host.getAttribute('data-ghost') === '1');
        return { visible, ghost, host: hr && { x: hr.left, y: hr.top, w: hr.width, h: hr.height }, hardCount: rects.length, hits, softHits };
      }, sels);
    },
    /** Đóng mọi trang (trừ trang trống đầu tiên) rồi xoá dữ liệu (qua mutex của service worker). */
    async reset() {
      for (const pg of ctx.pages().slice(1)) await pg.close().catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
      await api.swEval(() => self.__LAC_SW__.exclusive(() => self.__LAC_SW__.storage.clearAll({ keepSettings: true })));
      state.finished.length = 0;
    },
    async close() {
      await ctx.close();
      if (fallback) await fallback.close();
    },
  };
  return api;
}

const URL_ = {
  practice: `https://study4.com/tests/${T}/practice/?part=19042&part=19046&time_limit=&layout=`,
  full: `https://study4.com/tests/${T}/start/?layout=`,
  v2: `https://study4.com/tests/${T}/start/?layout=toeic-v2`,
  result: (id) => `https://study4.com/tests/${T}/${S}/results/${id}/`,
  review: (id) => `https://study4.com/tests/${T}/${S}/results/${id}/details/`,
  info: `https://study4.com/tests/${T}/${S}/`,
  list: 'https://study4.com/tests/',
  analytics: 'https://study4.com/tests/analytics/',
};

module.exports = { launch, URL: URL_, SELECTORS };
