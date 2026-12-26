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
  '../shared/compatibility.js',
  '../shared/knowledgeModel.js',
  '../shared/reviewLog.js',
  '../shared/reviewEngine.js',
  '../shared/sessionSummary.js',
  '../shared/ruleData.js',
  '../shared/ruleExtractor.js',
  '../shared/dataSchema.js',
  '../shared/schemaValidator.js',
  './db.js',
  './storageService.js',
  './eventQueue.js',
  './sessionTracker.js',
  './migrations.js',
  './syncPolicy.js',
  './batchStore.js',
  './syncEngine.js',
  './authStore.js',
  './authClient.js',
  './apiClient.js',
  './cloudSync.js',
  './jsonExport.js',
  './diagnostics.js',
  './views.js',
  './reviewService.js',
  './summaryService.js',
  './suggestionService.js'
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
  const reviews = new LAC.ReviewService({ db, tracker });
  const summaries = new LAC.SummaryService({ db, storage });
  const suggestions = new LAC.SuggestionService({ db, tracker, storage });
  const batches = new LAC.BatchStore({ db });
  const sync = new LAC.SyncEngine({ queue, batches });
  // v0.3.0 — đồng bộ đám mây: token ở IndexedDB riêng "lac-auth" (không ở chrome.storage, nơi content script đọc được).
  const authStore = new LAC.AuthStore();
  const auth = new LAC.AuthClient({ store: authStore });
  const api = new LAC.ApiClient({ auth });
  const migrations = new LAC.Migrations({ db });
  const diag = new LAC.Diagnostics({ storage, queue, sync, selectorVersion, migrations });
  const exclusive = U.createMutex();
  const cloud = new LAC.CloudSync({ db, storage, queue, store: authStore, auth, api, engine: sync, batches, exclusive, onChange: () => broadcast(null) });
  const manifest = chrome.runtime.getManifest();
  const SYNC_ALARM = 'lac-sync';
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

  /**
   * Một lượt đồng bộ: CloudSync khi đã đăng nhập + bật đồng ý; ngược lại đường cũ LocalOnlyAdapter (không có yêu cầu mạng).
   * Hai đường chạy tuần tự (không chồng lượt).
   */
  let syncChain = Promise.resolve();
  function runSync(reason) {
    const next = syncChain.then(async () => {
      const r = await cloud.run(reason);
      if (r && (r.state === 'local_only' || r.state === 'signed_out' || r.state === 'paused' || r.state === 'reauth')) {
        const legacy = await sync.syncOnce();
        return { ...r, local: legacy };
      }
      return r;
    });
    syncChain = next.catch(() => {});
    return next;
  }

  const scheduleSync = U.debounce(() => {
    runSync('change').catch((e) => diag.recordError('sync', e));
  }, 5000);

  // v0.1.1: phát hiện phiên mất tín hiệu không chỉ khi SW khởi động mà cả khi mở Side Panel và khi nhận event mới
  // (giới hạn 1 lần/60 giây). Không cần quyền "alarms".
  const sweepState = { lastAt: 0, count: 0 };
  function maybeSweep(force) {
    const now = Date.now();
    if (!force && now - sweepState.lastAt < 60000) return Promise.resolve(0);
    sweepState.lastAt = now;
    sweepState.count++;
    return exclusive(() => tracker.sweep()).catch((e) => {
      diag.recordError('sweep', e);
      return 0;
    });
  }

  /** epoch của event: trường epoch của event, nếu không có thì của outbox, nếu không có nữa thì 0 (dữ liệu v0.1.0). */
  function eventEpoch(e, box) {
    if (e && Number.isInteger(e.epoch)) return e.epoch;
    if (box && Number.isInteger(box.epoch)) return box.epoch;
    return 0;
  }

  async function trackingAllowed() {
    const s = await storage.getSettings();
    return s.consentGiven && !s.trackingPaused;
  }

  async function drainOutboxes() {
    if (!(await trackingAllowed())) return 0;
    const boxes = await storage.listOutboxes();
    const epoch = await storage.getEpoch();
    let n = 0;
    for (const box of boxes) {
      // Outbox ghi trước lần xoá dữ liệu gần nhất (hoặc ghi lại muộn do race) → bỏ, không bao giờ nhập lại.
      const fresh = Array.isArray(box.events) ? box.events.filter((e) => eventEpoch(e, box) === epoch) : [];
      if (Array.isArray(box.events) && fresh.length !== box.events.length) {
        await diag.recordIngest({ accepted: [], duplicates: [], rejected: [], dropped: box.events.length - fresh.length, droppedReason: 'stale_epoch' });
        if (!fresh.length) {
          await storage.removeOutbox(box.key);
          continue;
        }
      }
      if (fresh.length) {
        const res = await tracker.ingest(fresh, { tabId: box.tabId != null ? box.tabId : null, source: 'outbox' });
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
  // WP1.2 (IDA-02-007): các handler chỉ đọc (GET_TAB_VIEW, GET_OVERVIEW, LIST_KNOWLEDGE) chờ phần đồng bộ cục bộ của lượt boot
  // gần nhất (migration, sweep, gom outbox) để không đọc trạng thái trước migration khi service worker vừa thức dậy.
  // Không chờ phần đồng bộ mạng (runSync) — đọc cục bộ không phụ thuộc mạng.
  let bootReady = Promise.resolve();
  function boot(reason) {
    const local = exclusive(async () => {
      await diag.recordSwStart();
      // v0.2.0: chuyển đổi dữ liệu có phiên bản, chạy tiếp được nếu bị gián đoạn. Lỗi → giữ nguyên dữ liệu, thử lại lần sau.
      const mig = await migrations.run();
      if (mig.error) diag.recordError('migration', new Error(mig.error));
      sweepState.lastAt = Date.now();
      sweepState.count++;
      await tracker.sweep();
      await drainOutboxes();
      await queue.prune({ syncedOlderThanDays: 30 });
    });
    bootReady = local.catch(() => {});
    return local
      .then(() => ensureAlarm())
      .then(() => runSync('boot:' + reason))
      .then(() => cloud.continueExport().catch((e) => diag.recordError('cloudExport', e)))
      .catch((e) => diag.recordError('boot:' + reason, e));
  }

  // chrome.alarms (≥ 1 phút theo Chrome; dùng 5 phút): đánh thức service worker để thử lại — KHÔNG giữ service worker sống bằng mẹo.
  async function ensureAlarm() {
    if (!chrome.alarms) return;
    const a = await chrome.alarms.get(SYNC_ALARM);
    if (!a) await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 5, delayInMinutes: 1 });
  }
  if (chrome.alarms && chrome.alarms.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm && alarm.name === SYNC_ALARM) {
        runSync('alarm')
          .then(() => cloud.continueExport())
          .catch((e) => diag.recordError('alarm', e));
      }
    });
  }
  if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => boot('startup'));
  if (typeof self.addEventListener === 'function') self.addEventListener('online', () => runSync('online').catch((e) => diag.recordError('online', e)));

  // ── WP3 (Track A): lệnh bàn phím "quick-capture" (manifest không đặt suggested_key — người dùng tự gán phím).
  // Mở side panel của tab hiện tại và để lại cờ trong storage.session; side panel đọc cờ rồi mở "Lưu nhanh".
  if (chrome.commands && chrome.commands.onCommand) {
    chrome.commands.onCommand.addListener((command, tab) => {
      if (command !== 'quick-capture') return;
      const flag = chrome.storage.session.set({ [C.QUICK_CAPTURE_FLAG]: Date.now() });
      if (tab && Number.isInteger(tab.id) && chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ tabId: tab.id }).catch((e) => diag.recordError('sidePanel.open:command', e));
      }
      flag.catch((e) => diag.recordError('quickCaptureFlag', e));
    });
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
  /** v0.2.0 — least privilege: content script CHỈ được gửi các lệnh này; mọi lệnh đọc/ghi dữ liệu khác chỉ dành cho trang extension. */
  const TAB_ALLOWED = new Set([M.PING, M.HELLO, M.EVENTS, M.TAB_STATE, M.OPEN_SIDE_PANEL]);
  const MAX_TAB_PATCH_BYTES = 64 * 1024;
  /** Giới hạn kích thước + chỉ nhận object/giá trị JSON thuần cho tab state (lưu ở storage.session). */
  function cleanTabValue(v) {
    if (v === undefined) return undefined;
    try {
      const json = JSON.stringify(v);
      if (json === undefined || json.length > MAX_TAB_PATCH_BYTES) return undefined;
      return JSON.parse(json);
    } catch (_) {
      return undefined;
    }
  }

  async function handle(msg, sender) {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return { ok: false, error: 'bad_message' };
    const fromTab = fromStudy4Tab(sender);
    const fromExt = fromExtensionPage(sender);
    if (!fromTab && !fromExt) return { ok: false, error: 'forbidden_sender' };
    if (fromTab && !fromExt && !TAB_ALLOWED.has(msg.type)) return { ok: false, error: 'extension_only' };
    const tabId = fromTab ? sender.tab.id : Number.isInteger(msg.tabId) ? msg.tabId : null;

    switch (msg.type) {
      case M.PING:
        return { ok: true, version: C.EXTENSION_VERSION };

      // ---------- từ content script ----------
      case M.HELLO: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        const settings = await storage.getSettings();
        const detection = cleanTabValue(msg.detection) || null;
        await storage.setTabState(tabId, {
          instanceId: typeof msg.instanceId === 'string' ? msg.instanceId.slice(0, 64) : null,
          pageType: detection && typeof detection.pageType === 'string' ? detection.pageType.slice(0, 40) : null,
          detection,
          sessionId: null,
          contentVersion: typeof msg.contentVersion === 'string' ? msg.contentVersion.slice(0, 20) : null,
        }, { replace: true });
        broadcast(tabId);
        return { ok: true, tabId, settings, dataEpoch: await storage.getEpoch() };
      }
      case M.EVENTS: {
        if (!fromTab) return { ok: false, error: 'tab_only' };
        const events = Array.isArray(msg.events) ? msg.events.slice(0, 500) : [];
        if (!(await trackingAllowed())) return { ok: true, paused: true, accepted: [], dropped: events.map((e) => e && e.eventId) };
        const res = await exclusive(async () => {
          // Kiểm tra epoch BÊN TRONG mutex: tin nhắn gửi trước khi xoá nhưng tới sau khi xoá sẽ bị bỏ.
          const epoch = await storage.getEpoch();
          const fresh = events.filter((e) => eventEpoch(e) === epoch);
          const stale = events.filter((e) => eventEpoch(e) !== epoch).map((e) => e && e.eventId);
          const r = fresh.length ? await tracker.ingest(fresh, { tabId, source: 'content' }) : { accepted: [], duplicates: [], rejected: [], derived: [], instances: {} };
          r.dropped = stale;
          r.dataEpoch = epoch;
          if (stale.length) r.epochMismatch = true;
          await diag.recordIngest(r);
          return r;
        });
        maybeSweep(false);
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
        for (const k of allowed) {
          if (!msg.patch || typeof msg.patch !== 'object' || msg.patch[k] === undefined) continue;
          const v = cleanTabValue(msg.patch[k]);
          if (v !== undefined) patch[k] = v;
        }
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
        await bootReady;
        await maybeSweep(false);
        return { ok: true, view: await LAC.Views.getTabView({ db, storage, queue, tabId }) };
      case M.GET_OVERVIEW:
        await bootReady;
        await maybeSweep(false);
        return { ok: true, overview: await LAC.Views.getOverview({ db, storage, queue }) };
      case M.SAVE_NOTE:
      case M.SAVE_REVIEW_ITEM:
      case M.SAVE_KNOWLEDGE:
      case M.DELETE_KNOWLEDGE:
      case M.SAVE_MANUAL_RESULT:
      case M.CONFIRM_RESULT_LINK:
      case M.FLAG_TEST_DATA: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const fn = {
          [M.SAVE_NOTE]: () => tracker.saveNote(msg.note || {}),
          [M.SAVE_REVIEW_ITEM]: () => tracker.saveReviewItem(msg.item || {}),
          [M.SAVE_KNOWLEDGE]: () => tracker.saveKnowledge(msg.item || {}),
          [M.DELETE_KNOWLEDGE]: () => tracker.deleteKnowledge(msg.knowledgeId),
          [M.SAVE_MANUAL_RESULT]: () => tracker.saveManualResult(msg.data || {}),
          [M.FLAG_TEST_DATA]: () => tracker.flagTestData(msg.data || {}),
          [M.CONFIRM_RESULT_LINK]: () => tracker.confirmResultLink(msg.data || {}),
        }[msg.type];
        const res = await exclusive(fn);
        broadcast(msg.tabId);
        scheduleSync();
        return { ok: true, ...res };
      }
      // ── WP2/WP3 (Track A): kiểm trùng (chỉ đọc), xem trước gộp (chỉ đọc), gộp thủ công (ghi, cần người dùng xác nhận ở UI).
      case M.KNOWLEDGE_CHECK_DUPLICATE:
      case M.KNOWLEDGE_MERGE_PREVIEW: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        if (msg.type === M.KNOWLEDGE_CHECK_DUPLICATE) return { ok: true, result: await tracker.checkKnowledgeDuplicates(msg.item || {}) };
        return { ok: true, preview: await tracker.previewKnowledgeMerge(msg.data || {}) };
      }
      case M.KNOWLEDGE_MERGE: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const res = await exclusive(() => tracker.mergeKnowledge(msg.data || {}));
        broadcast(null);
        scheduleSync();
        return { ok: true, ...res };
      }
      // ── WP8c (E0): gợi ý theo luật. Bản nháp / mục bị từ chối chỉ nằm trên máy; chỉ mục được CHẤP NHẬN mới vào kho và được đồng bộ.
      case M.SUGGEST_RUN:
      case M.SUGGEST_LIST:
      case M.SUGGEST_EDIT:
      case M.SUGGEST_ACCEPT:
      case M.SUGGEST_REJECT: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        const op = { [M.SUGGEST_RUN]: 'run', [M.SUGGEST_LIST]: 'list', [M.SUGGEST_EDIT]: 'edit', [M.SUGGEST_ACCEPT]: 'accept', [M.SUGGEST_REJECT]: 'reject' }[msg.type];
        const res = await exclusive(() => suggestions[op](msg.data || {}));
        if (res.saved) {
          broadcast(null);
          scheduleSync();
        }
        return { ok: true, ...res };
      }
      // ── WP3 (Track A): đặt trạng thái học thủ công — ghi một mục nhật ký status_set (không sửa trực tiếp bản ghi).
      case M.KNOWLEDGE_SET_STATUS: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const status = msg.status == null ? null : msg.status;
        if (status !== null && !['mastered', 'archived'].includes(status)) return { ok: false, error: 'invalid_status' };
        if (typeof msg.knowledgeId !== 'string' || !msg.knowledgeId) return { ok: false, error: 'unknown_knowledge' };
        const res = await exclusive(() => tracker.setLearningStatus({ knowledgeId: msg.knowledgeId, status }));
        broadcast(null);
        scheduleSync();
        return { ok: true, ...res };
      }
      // ── WP5 (Phase 6C): Smart Review. Đọc: tổng quan / bắt đầu phiên / nội dung thẻ. Ghi: một lượt ôn (nhật ký chỉ-thêm).
      case M.REVIEW_OVERVIEW: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        return { ok: true, overview: await reviews.overview({ filter: msg.filter }) };
      }
      case M.REVIEW_START: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        if (!LAC.ReviewEngine.MODES.includes(msg.mode)) return { ok: false, error: 'invalid_mode' };
        return { ok: true, ...(await reviews.start({ mode: msg.mode, early: msg.early === true, filter: msg.filter })) };
      }
      case M.REVIEW_CARDS: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        return { ok: true, cards: await reviews.cards({ items: msg.items }) };
      }
      case M.REVIEW_RECORD: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        if (typeof msg.knowledgeId !== 'string' || !msg.knowledgeId) return { ok: false, error: 'unknown_knowledge' };
        if (!C.ReviewGrade.includes(msg.grade)) return { ok: false, error: 'invalid_grade' };
        if (typeof msg.reviewId !== 'string') return { ok: false, error: 'invalid_review_id' };
        await bootReady;
        const res = await exclusive(() => reviews.record({ knowledgeId: msg.knowledgeId, grade: msg.grade, reviewId: msg.reviewId }));
        if (!res.duplicate) {
          broadcast(null);
          scheduleSync();
        }
        return { ok: true, ...res };
      }
      // ── WP6 (Phase 6C): Session Learning Summary — chỉ đọc (tính lại từ dữ liệu gốc) + đánh dấu đã xem/bỏ qua thông báo.
      case M.SUMMARY_LIST: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        return { ok: true, ...(await summaries.list()) };
      }
      case M.SUMMARY_GET: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        const summary = await summaries.get(msg.sessionId);
        return summary ? { ok: true, summary } : { ok: false, error: 'summary_not_found' };
      }
      case M.SUMMARY_ACK: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        return summaries.ack(msg.sessionId);
      }
      case M.LIST_KNOWLEDGE: {
        await bootReady;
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
        if (typeof msg.text !== 'string') return { ok: false, error: 'invalid_input' };
        try {
          const counts = await exclusive(() => LAC.JsonExport.importText({ db, text: msg.text }));
          broadcast(null);
          return { ok: true, counts };
        } catch (e) {
          if (e && e.code && e instanceof LAC.JsonExport.ImportError) return { ok: false, error: e.code, message: e.message, details: (e.details || []).slice(0, 10) };
          throw e;
        }
      }
      case M.CLEAR_ALL: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const dataEpoch = await exclusive(() => storage.clearAll({ keepSettings: msg.keepSettings !== false }));
        broadcast(null);
        return { ok: true, dataEpoch };
      }
      case M.GET_DIAGNOSTICS:
        return { ok: true, report: await diag.report({ tabId, manifest }) };
      case M.VALIDATE_DATA: {
        // Chỉ đọc: dựng bản xuất trong bộ nhớ và kiểm tra theo DATA_SCHEMA — không sửa, không xoá gì.
        const settings = await storage.getSettings();
        const bundle = await exclusive(() => LAC.JsonExport.buildBundle({ db, settings, selectorVersion, includeTestData: true }));
        let valid = true;
        let error = null;
        let details = [];
        try {
          LAC.JsonExport.validateBundle(bundle);
        } catch (e) {
          valid = false;
          error = (e && e.code) || 'invalid';
          details = ((e && e.details) || []).slice(0, 10);
        }
        return { ok: true, valid, error, details, counts: bundle.counts, schemaVersion: C.SCHEMA_VERSION, migrations: await migrations.summary().catch(() => null), checkedAt: Date.now() };
      }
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
        return { ok: true, result: await runSync('manual') };
      // ── WP4 (Track B): xoá kiến thức theo nhóm trên MÁY NÀY (dryRun = xem trước, chỉ đọc) và xuất CSV kho kiến thức.
      // Khi đồng bộ kiến thức đang bật, mỗi mục đã xoá được CloudSync gửi lệnh xoá máy chủ ở lượt đồng bộ sau (C-12).
      case M.PRIVACY_DELETE_KNOWLEDGE: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        await bootReady;
        try {
          if (msg.dryRun === true) return { ok: true, preview: await tracker.previewKnowledgeFilter(msg.filter || {}) };
          const res = await exclusive(() => tracker.deleteKnowledgeByFilter(msg.filter || {}));
          broadcast(null);
          scheduleSync();
          return { ok: true, deleted: res.deleted };
        } catch (e) {
          if (e instanceof LAC.SessionTracker.TrackerError) return { ok: false, error: e.code || e.message };
          throw e;
        }
      }
      case M.EXPORT_CSV: {
        if (!fromExt) return { ok: false, error: 'extension_only' };
        const r = await exclusive(() => LAC.JsonExport.buildKnowledgeCsv({ db, includeTestData: msg.includeTestData === true }));
        return { ok: true, csv: r.csv, rows: r.rows };
      }
      default:
        if (typeof msg.type === 'string' && msg.type.startsWith('LAC_CLOUD_')) {
          if (!fromExt) return { ok: false, error: 'extension_only' };
          return handleCloud(msg);
        }
        return { ok: false, error: 'unknown_type' };
    }
  }

  /** Lệnh đồng bộ đám mây — chỉ trang extension. Lỗi trả mã + thông điệp tiếng Việt an toàn (không có token). */
  async function handleCloud(msg) {
    try {
      switch (msg.type) {
        case M.CLOUD_STATUS:
          return { ok: true, status: await cloud.status() };
        case M.CLOUD_CONFIGURE:
          return { ok: true, ...(await cloud.configure({ supabaseUrl: msg.supabaseUrl, publishableKey: msg.publishableKey })) };
        case M.CLOUD_REQUEST_OTP:
          return { ok: true, ...(await cloud.requestOtp(msg.email)) };
        case M.CLOUD_VERIFY_OTP: {
          const r = await cloud.verifyOtp(msg.email, msg.code, { deviceLabel: msg.deviceLabel });
          return { ok: true, userId: r.userId, emailMasked: r.emailMasked };
        }
        case M.CLOUD_SIGN_OUT:
          await cloud.signOut();
          return { ok: true };
        case M.CLOUD_SET_CONSENT: {
          const consent = await cloud.setConsent(msg.scope, msg.granted === true);
          if (msg.granted === true) scheduleSync();
          return { ok: true, consent };
        }
        case M.CLOUD_SET_OPTIONS:
          if (typeof msg.includeHistory === 'boolean') await cloud.setIncludeHistory(msg.includeHistory);
          if (typeof msg.paused === 'boolean') await cloud.setPaused(msg.paused);
          if (typeof msg.deviceLabel === 'string') await cloud.registerDevice(msg.deviceLabel);
          scheduleSync();
          return { ok: true };
        case M.CLOUD_SYNC_NOW:
          return { ok: true, result: await runSync('manual') };
        case M.CLOUD_DEVICES:
          return { ok: true, items: await cloud.devices() };
        case M.CLOUD_REVOKE_DEVICE:
          return { ok: true, ...(await cloud.revokeDevice(msg.deviceId)) };
        case M.CLOUD_CONFLICTS:
          return { ok: true, items: await cloud.conflicts() };
        case M.CLOUD_RESOLVE_CONFLICT: {
          const r = await cloud.resolveConflict(msg.id, msg.choice, msg.merged);
          broadcast(null);
          scheduleSync();
          return { ok: true, ...r };
        }
        case M.CLOUD_RETRY_DEAD: {
          const n = await exclusive(() => cloud.retryDead());
          scheduleSync();
          return { ok: true, requeued: n };
        }
        case M.CLOUD_DELETE_SERVER_ALL:
          return { ok: true, result: await cloud.deleteServerAll(msg.confirm) };
        case M.CLOUD_EXPORT_START:
          cloud.startExport().catch((e) => diag.recordError('cloudExport', e));
          return { ok: true, started: true };
        case M.CLOUD_EXPORT_GET:
          return { ok: true, bundle: await cloud.exportBundle() };
        case M.CLOUD_EXPORT_CLEAR:
          await cloud.clearExport();
          return { ok: true };
        case M.CLOUD_DISMISS_NOTICE:
          await cloud.dismissNotice(msg.kind === 'remote_knowledge_deletes' ? msg.kind : undefined);
          return { ok: true };
        // ── WP4 (Track B): xoá kiến thức trên máy chủ theo bộ lọc (không xoá dữ liệu cục bộ).
        case M.CLOUD_DELETE_SERVER_KNOWLEDGE:
          return { ok: true, result: await cloud.deleteServerKnowledge(msg.filter || {}, msg.confirm) };
        default:
          return { ok: false, error: 'unknown_type' };
      }
    } catch (e) {
      const info = LAC.CloudSync.errInfo(e);
      if (info.code !== 'invalid_code' && info.code !== 'invalid_email') diag.recordError('cloud:' + msg.type, { message: info.code });
      return { ok: false, error: info.code, message: info.message, retryAfter: (e && e.retryAfter) || null };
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
  self.__LAC_SW__ = { bootReady: () => bootReady, db, storage, queue, tracker, sync, diag, drainOutboxes, exclusive, sweepState, cloud, authStore, batches, runSync, suggestions };
})();
