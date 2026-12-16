/*
 * Harness kiểm thử DOM: chạy service-worker.js THẬT trong một vm context (chrome API giả + fake-indexeddb)
 * và content scripts THẬT (đúng thứ tự trong manifest) trong JSDOM với mock fixture.
 * Đây là "mock DOM test" — KHÔNG phải kiểm thử trên STUDY4 thật.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM, VirtualConsole } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');
const { EXT } = require('./env.js');
const { html } = require('./fixtures.js');

const MANIFEST = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const EXT_ID = 'lacmockextensionidaaaaaaaaaaaaaaa';
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeEvent() {
  const ls = new Set();
  return { addListener: (f) => ls.add(f), removeListener: (f) => ls.delete(f), hasListener: (f) => ls.has(f), _ls: ls, _fire: (...a) => [...ls].map((f) => f(...a)) };
}

/** Vùng lưu trữ giống chrome.storage.* (bất đồng bộ, clone dữ liệu, phát onChanged). */
function makeArea(name, onChanged) {
  const data = new Map();
  const fire = (changes) => Object.keys(changes).length && onChanged._fire(changes, name);
  return {
    _data: data,
    async get(keys) {
      await null;
      if (keys == null) return clone(Object.fromEntries(data));
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) if (data.has(k)) out[k] = clone(data.get(k));
      return out;
    },
    async set(obj) {
      await null;
      const ch = {};
      for (const [k, v] of Object.entries(obj)) {
        ch[k] = { oldValue: clone(data.get(k)), newValue: clone(v) };
        data.set(k, clone(v));
      }
      fire(ch);
    },
    async remove(keys) {
      await null;
      const ch = {};
      for (const k of [].concat(keys)) if (data.has(k)) {
        ch[k] = { oldValue: clone(data.get(k)) };
        data.delete(k);
      }
      fire(ch);
    },
    async clear() {
      const ch = {};
      for (const k of data.keys()) ch[k] = { oldValue: clone(data.get(k)) };
      data.clear();
      fire(ch);
    },
  };
}

class Browser {
  constructor() {
    this.idb = new IDBFactory();
    this.storageChanged = makeEvent();
    this.local = makeArea('local', this.storageChanged);
    this.session = makeArea('session', this.storageChanged);
    this.tabs = new Map(); // tabId → {window, url, contentListeners}
    this.nextTabId = 1;
    this.sw = null;
    this.swAlive = false;
    this.sidePanelOpens = [];
    this.broadcasts = [];
  }

  // ---------------------------------------------------------------- service worker
  startServiceWorker() {
    const browser = this;
    const onMessage = makeEvent();
    const onInstalled = makeEvent();
    const tabsRemoved = makeEvent();
    const chrome = {
      runtime: {
        id: EXT_ID,
        getManifest: () => clone(MANIFEST),
        onMessage,
        onInstalled,
        sendMessage: async (msg) => {
          browser.broadcasts.push(clone(msg));
          return undefined;
        },
      },
      storage: { local: this.local, session: this.session, onChanged: this.storageChanged },
      tabs: {
        onRemoved: tabsRemoved,
        sendMessage: async (tabId, msg) => browser._toContent(tabId, msg),
      },
      sidePanel: {
        setPanelBehavior: async () => {},
        open: async ({ tabId }) => {
          browser.sidePanelOpens.push(tabId);
        },
      },
    };
    const ctx = {
      chrome,
      indexedDB: this.idb,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      crypto: globalThis.crypto,
      structuredClone,
      URL,
      TextEncoder,
      TextDecoder,
    };
    ctx.self = ctx;
    vm.createContext(ctx);
    const swPath = path.join(EXT, MANIFEST.background.service_worker);
    ctx.importScripts = (...files) => {
      for (const f of files) vm.runInContext(fs.readFileSync(path.resolve(path.dirname(swPath), f), 'utf8'), ctx, { filename: f });
    };
    vm.runInContext(fs.readFileSync(swPath, 'utf8'), ctx, { filename: 'service-worker.js' });
    this.sw = { ctx, chrome, onMessage, tabsRemoved, api: ctx.__LAC_SW__ };
    this.swAlive = true;
    return this.sw;
  }

  async stopServiceWorker() {
    this.swAlive = false;
    if (this.sw) await this.sw.api.db.close();
    this.sw = null;
  }

  /** Giữ lại tin nhắn EVENTS từ content script (mô phỏng tin nhắn đang "bay" khi người dùng xoá dữ liệu). */
  holdEvents() {
    this.held = this.held || [];
    this.holding = true;
  }

  async releaseEvents() {
    this.holding = false;
    const list = this.held || [];
    this.held = [];
    for (const h of list) h.resolve(await this._toServiceWorker(h.msg, h.sender).catch((e) => Promise.reject(e)));
    return list.length;
  }

  async _toServiceWorker(msg, sender) {
    if (this.holding && msg && msg.type === 'LAC_EVENTS' && sender && sender.tab) {
      return new Promise((resolve) => this.held.push({ msg: clone(msg), sender, resolve }));
    }
    if (!this.swAlive) throw new Error('Could not establish connection. Receiving end does not exist.');
    const listeners = [...this.sw.onMessage._ls];
    return new Promise((resolve) => {
      let done = false;
      const sendResponse = (r) => {
        if (!done) {
          done = true;
          resolve(clone(r));
        }
      };
      for (const l of listeners) l(clone(msg), sender, sendResponse);
    });
  }

  /** Tin nhắn từ trang extension (side panel). */
  sendFromExtensionPage(msg) {
    return this._toServiceWorker(msg, { id: EXT_ID, url: `chrome-extension://${EXT_ID}/src/sidepanel/sidepanel.html` });
  }

  async _toContent(tabId, msg) {
    const t = this.tabs.get(tabId);
    if (!t) throw new Error('no tab');
    return new Promise((resolve) => {
      let done = false;
      const sendResponse = (r) => {
        if (!done) {
          done = true;
          resolve(clone(r));
        }
      };
      for (const l of t.contentOnMessage._ls) l(clone(msg), { id: EXT_ID }, sendResponse);
      setTimeout(() => sendResponse(undefined), 200);
    });
  }

  // ---------------------------------------------------------------- tabs / content scripts
  /**
   * Mở một trang fixture trong JSDOM ở tabId (mới hoặc có sẵn) và chạy content scripts.
   * @param {object} o {url, fixture, resultId, tabId, navType, referrer, visibility, transform(html)→html: biến thể mock (vd đổi tiêu đề IELTS)}
   */
  async open({ url, fixture, resultId, tabId, navType = 'navigate', referrer = '', hidden = false, transform } = {}) {
    const id = tabId || this.nextTabId++;
    const prev = this.tabs.get(id);
    if (prev) this._closeWindow(prev, false);
    const vc = new VirtualConsole(); // nuốt "Not implemented: HTMLFormElement.prototype.submit"
    vc.on('jsdomError', (e) => {
      if (!/Not implemented/.test(String(e && e.message))) this.lastPageError = e;
    });
    const markup = typeof transform === 'function' ? transform(html(fixture, { resultId })) : html(fixture, { resultId });
    const dom = new JSDOM(markup, { url, referrer: referrer || undefined, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
    const win = dom.window;
    const contentOnMessage = makeEvent();
    const browser = this;
    let alive = true;
    win.chrome = {
      runtime: {
        get id() {
          if (!alive) throw new Error('Extension context invalidated.');
          return EXT_ID;
        },
        sendMessage: (msg) => browser._toServiceWorker(msg, { id: EXT_ID, url: win.location.href, tab: { id, url: win.location.href } }),
        onMessage: contentOnMessage,
      },
      storage: { local: this.local, onChanged: this.storageChanged },
    };
    Object.defineProperty(win.performance, 'getEntriesByType', { value: (t) => (t === 'navigation' ? [{ type: navType }] : []), configurable: true });
    if (hidden) Object.defineProperty(win.document, 'visibilityState', { get: () => 'hidden', configurable: true });
    win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    const tab = { id, url, win, dom, contentOnMessage, kill: () => (alive = false) };
    this.tabs.set(id, tab);
    for (const cs of MANIFEST.content_scripts) {
      for (const f of cs.js) win.eval(fs.readFileSync(path.join(EXT, f), 'utf8') + `\n//# sourceURL=${f}`);
    }
    await sleep(60);
    return tab;
  }

  _closeWindow(tab, removed) {
    try {
      const ev = new tab.win.PageTransitionEvent('pagehide', { persisted: false });
      tab.win.dispatchEvent(ev);
    } catch (_) {
      tab.win.dispatchEvent(new tab.win.Event('pagehide'));
    }
    tab.kill();
    tab.win.close();
    if (removed) this.sw && this.sw.tabsRemoved._fire(tab.id);
  }

  async closeTab(id) {
    const t = this.tabs.get(id);
    if (t) this._closeWindow(t, true);
    this.tabs.delete(id);
    await sleep(30);
  }

  async consent(extra = {}) {
    return this.sendFromExtensionPage({ type: 'LAC_UPDATE_SETTINGS', patch: { consentGiven: true, consentAt: Date.now(), ...extra } });
  }

  get db() {
    return this.sw.api.db;
  }

  async all(store) {
    return this.sw.api.db.getAll(store);
  }

  async idle(ms = 120) {
    await sleep(ms);
    if (this.sw) await this.sw.api.queue.stats(); // đợi các transaction đang chạy
  }

  /** Toàn bộ dữ liệu LAC đang lưu (IndexedDB + chrome.storage) dưới dạng chuỗi, để quét rò rỉ. */
  async dumpEverything() {
    const stores = ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge', 'meta'];
    const db = {};
    for (const s of stores) db[s] = await this.sw.api.db.getAll(s);
    return JSON.stringify({ db, local: Object.fromEntries(this.local._data), session: Object.fromEntries(this.session._data), broadcasts: this.broadcasts });
  }

  async shutdown() {
    for (const t of this.tabs.values()) {
      try {
        t.kill();
        t.win.close();
      } catch (_) {
        /* ignore */
      }
    }
    this.tabs.clear();
    if (this.sw) await this.stopServiceWorker();
  }
}

module.exports = { Browser, EXT_ID, sleep, MANIFEST };
