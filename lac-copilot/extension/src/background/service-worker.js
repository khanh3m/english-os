/*
 * LAC AI Copilot — Background Service Worker (MV3)
 * Điểm vào duy nhất ghi dữ liệu. Mọi thao tác đọc-sửa-ghi chạy tuần tự qua mutex.
 * Service worker có thể bị Chrome dừng bất cứ lúc nào → không giữ trạng thái quan trọng trong biến:
 * dữ liệu nằm ở IndexedDB / chrome.storage, khi khởi động lại sẽ: sweep phiên mất tín hiệu,
 * gom outbox của content script, khôi phục event "inflight".
 */
/* global importScripts, chrome, self */
importScripts(
  '../shared/constants.js',
  '../shared/util.js',
  '../shared/selectorConfig.js',
  '../shared/timeAccumulator.js',
  '../shared/resultParser.js',
  './db.js',
  './storageService.js',
  './eventQueue.js',
  './sessionTracker.js',
  './syncEngine.js',
  './jsonExport.js',
  './diagnostics.js',
  './views.js'
);

(function () {
  'use strict';
  const LAC = self.LAC;
  const C = LAC.Constants;
  const U = LAC.Util;
  const M = C.Msg;
  const selectorVersion = LAC.SelectorConfig.selectorVersion;

  const db = new LAC.Db();
  const storage = new LAC.StorageService({ db });
  const queue = new LAC.EventQueue({ db });
  const tracker = new LAC.SessionTracker({ db, queue, selectorVersion });
  const sync = new LAC.SyncEngine({ queue });
  const diag = new LAC.Diagnostics({ storage, queue, sync, selectorVersion });
  const exclusive = U.createMutex();
  const manifest = chrome.runtime.getManifest();
  const STUDY4_ORIGINS = ['https://study4.com/', 'https://www.study4.com/'];

  // ------------------------------------------------------------------ helpers
  function broadcast(tabId) {
    try {
      const p = chrome.runtime.sendMessage({ type: M.STATE_CHANGED, tabId: tabId != null ? tabId : null });
      if (p && p.catch) p.catch(() => {});
    } catch (_) {
      /* side panel chưa mở */
    }
  }

  const scheduleSync = U.debounce(() => {
    sync.syncOnce().catch((e) => diag.recordError('sync', e));
  }, 5000);

  async function trackingAllowed() {
    const s = await storage.getSettings();
    return s.consentGiven && !s.trackingPaused;
  }

  async function drainOutboxes() {
    if (!(await trackingAllowed())) return 0;
    const boxes = await storage.listOutboxes();
    let n = 0;
    for (const box of boxes) {
      if (Array.isArray(box.events) && box.events.length) {
        const res = await tracker.ingest(box.events, { tabId: box.tabId != null ? box.tabId : null, source: 'outbox' });
        n += res.accepted.length;
        await diag.recordIngest(res);
      }
      // Content script tự xoá event đã được xác nhận. Outbox bỏ quên (tab đã đóng) được dọn sau 10 phút.
      if (Date.now() - (box.updatedAt || 0) > 10 * 60000) await storage.removeOutbox(box.key);
    }
    return n;
  }

  // Chỉ chấp nhận: (1) content script của chính extension trên tab study4.com; (2) trang của chính extension
  // (side panel — kể cả khi được mở dưới dạng tab). Trang web khác không thể gửi tin nhắn (không có externally_connectable).
  const ownExtension = (sender) => !!(sender && sender.id === chrome.runtime.id);
  const fromStudy4Tab = (sender) => ownExtension(sender) && !!(sender.tab && sender.url && STUDY4_ORIGINS.some((o) => sender.url.startsWith(o)));
  const fromExtensionPage = (sender) => ownExtension(sender) && !!(sender.url && sender.url.startsWith(`chrome-extension://${chrome.runtime.id}/`));

  // ------------------------------------------------------------------ startup / lifecycle
  function boot(reason) {
    return exclusive(async () => {
      await diag.recordSwStart();
      await tracker.sweep();
      await drainOutboxes();
      await queue.prune({ syncedOlderThanDays: 30 });
    })
      .then(() => sync.syncOnce())
      .catch((e) => diag.recordError('boot:' + reason, e));
  }

  chrome.runtime.onInstalled.addListener(() => {
    if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
      chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((e) => diag.recordError('setPanelBehavior', e));
    }
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    exclusive(() => tracker.onTabRemoved(tabId))
      .then(() => storage.removeTabState(tabId))
      .then(() => broadcast(tabId))
      .catch((e) => diag.recordError('tabRemoved', e));
  });

  // ------------------------------------------------------------------ message router
  async function handle(msg, sender) {
    if (!msg || typeof msg.type !== 'string') return { ok: false, error: 'bad_message' };
    const fromTab = fromStudy4Tab(sender);
    const fromExt = fromExtensionPage(sender);
    if (!fromTab && !fromExt) return { ok: false, error: 'forbidden_sender' };
    const tabId = fromTab ? sender.tab.id : msg.tabId;

    switch (msg.type) {
      case M.PING:
        return { ok: true, version: C.EXTENSION_VERSION };

      // ---------- từ content script ----------
      case M.HELLO: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        const settings = await storage.getSettings();
        await storage.setTabState(tabId, {
          instanceId: msg.instanceId,
          pageType: msg.detection && msg.detection.pageType,
          detection: msg.detection || null,
          sessionId: null,
          contentVersion: msg.contentVersion || null,
        }, { replace: true });
        broadcast(tabId);
        return { ok: true, tabId, settings };
      }
      case M.EVENTS: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        const events = Array.isArray(msg.events) ? msg.events.slice(0, 500) : [];
        if (!(await trackingAllowed())) return { ok: true, paused: true, accepted: [], dropped: events.map((e) => e && e.eventId) };
        const res = await exclusive(async () => {
          const r = await tracker.ingest(events, { tabId, source: 'content' });
          await diag.recordIngest(r);
          return r;
        });
        const inst = msg.instanceId && res.instances[msg.instanceId];
        if (inst) await storage.setTabState(tabId, { instanceId: msg.instanceId, sessionId: inst.sessionId, lastPersistedAt: Date.now() });
        broadcast(tabId);
        scheduleSync();
        return { ok: true, ...res };
      }
      case M.TAB_STATE: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        const allowed = ['health', 'mood', 'outboxPending', 'live', 'mascot', 'detection', 'pageType', 'instanceId'];
        const patch = {};
        for (const k of allowed) if (msg.patch && msg.patch[k] !== undefined) patch[k] = msg.patch[k];
        await storage.setTabState(tabId, patch);
        if (msg.broadcast !== false) broadcast(tabId);
        return { ok: true };
      }
      case M.OPEN_SIDE_PANEL: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        try {
          await chrome.sidePanel.open({ tabId });
          return { ok: true };
        } catch (e) {
          await diag.recordError('sidePanel.open', e);
          return { ok: false, error: 'open_failed' };
        }
      }

      // ---------- từ side panel / trang extension ----------
      case M.GET_SETTINGS:
        return { ok: true, settings: await storage.getSettings() };
      case M.UPDATE_SETTINGS: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const settings = await storage.updateSettings(msg.patch || {});
        broadcast(null);
        return { ok: true, settings };
      }
      case M.GET_TAB_VIEW:
        return { ok: true, view: await LAC.Views.getTabView({ db, storage, queue, tabId }) };
      case M.GET_OVERVIEW:
        return { ok: true, overview: await LAC.Views.getOverview({ db, storage, queue }) };
      case M.SAVE_NOTE:
      case M.SAVE_REVIEW_ITEM:
      case M.SAVE_KNOWLEDGE:
      case M.DELETE_KNOWLEDGE:
      case M.SAVE_MANUAL_RESULT:
      case M.FLAG_TEST_DATA: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const fn = {
          [M.SAVE_NOTE]: () => tracker.saveNote(msg.note || {}),
          [M.SAVE_REVIEW_ITEM]: () => tracker.saveReviewItem(msg.item || {}),
          [M.SAVE_KNOWLEDGE]: () => tracker.saveKnowledge(msg.item || {}),
          [M.DELETE_KNOWLEDGE]: () => tracker.deleteKnowledge(msg.knowledgeId),
          [M.SAVE_MANUAL_RESULT]: () => tracker.saveManualResult(msg.data || {}),
          [M.FLAG_TEST_DATA]: () => tracker.flagTestData(msg.data || {}),
        }[msg.type];
        const res = await exclusive(fn);
        broadcast(msg.tabId);
        scheduleSync();
        return { ok: true, ...res };
      }
      case M.LIST_KNOWLEDGE: {
        const items = await db.getAll('knowledge');
        return { ok: true, items: items.sort((a, b) => b.updatedAt - a.updatedAt) };
      }
      case M.EXPORT: {
        const settings = await storage.getSettings();
        const bundle = await exclusive(() => LAC.JsonExport.buildBundle({ db, settings, selectorVersion, includeTestData: msg.includeTestData !== false }));
        return { ok: true, bundle };
      }
      case M.IMPORT: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const counts = await exclusive(() => LAC.JsonExport.importBundle({ db, bundle: msg.bundle }));
        broadcast(null);
        return { ok: true, counts };
      }
      case M.CLEAR_ALL: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await exclusive(() => storage.clearAll({ keepSettings: msg.keepSettings !== false }));
        broadcast(null);
        return { ok: true };
      }
      case M.GET_DIAGNOSTICS:
        return { ok: true, report: await diag.report({ tabId, manifest }) };
      case M.RUN_HEALTH_CHECK: {
        if (tabId == null) return { ok: false, error: 'no_tab' };
        try {
          const health = await chrome.tabs.sendMessage(tabId, { type: M.RUN_HEALTH_CHECK });
          if (health && health.ok) await storage.setTabState(tabId, { health: health.health });
          return health || { ok: false, error: 'no_response' };
        } catch (e) {
          return { ok: false, error: 'content_unreachable' };
        }
      }
      case M.SYNC_NOW:
        return { ok: true, result: await sync.syncOnce() };
      default:
        return { ok: false, error: 'unknown_type' };
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    handle(msg, sender).then(sendResponse, (e) => {
      diag.recordError('handle:' + (msg && msg.type), e);
      sendResponse({ ok: false, error: (e && (e.code || e.message)) || 'error' });
    });
    return true; // phản hồi bất đồng bộ
  });

  // Chạy ngay mỗi lần service worker khởi động (cài mới, mở trình duyệt, hoặc được đánh thức sau khi bị dừng).
  boot('sw_start');
  // Phục vụ kiểm thử E2E (không lộ dữ liệu ra ngoài extension).
  self.__LAC_SW__ = { db, storage, queue, tracker, sync, diag, drainOutboxes, exclusive };
})();
