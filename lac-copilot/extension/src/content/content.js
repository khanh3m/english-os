/*
 * LAC AI Copilot — content.js (bootstrap)
 * Chạy ở https://study4.com/tests/* (document_idle, chỉ frame trên cùng).
 * 1. PageDetector nhận diện trang (URL + DOM markers).
 * 2. HELLO → service worker (lấy tabId + settings).
 * 3. Mascot (Shadow DOM) cho mọi trang /tests/*.
 * 4. Trang học (exam / result / review / toeic-v2) + đã đồng ý + không tạm dừng → PageMonitor.
 * Mọi lỗi bị chặn tại đây: LAC hỏng thì im lặng, KHÔNG làm hỏng trang STUDY4.
 */
(function () {
  'use strict';
  const LAC = globalThis.LAC;
  if (!LAC || window.top !== window) return;
  if (window.__LAC_COPILOT_CONTENT__) return; // tránh chạy hai lần trong cùng isolated world
  window.__LAC_COPILOT_CONTENT__ = true;

  const C = LAC.Constants;
  const U = LAC.Util;
  const ET = C.EventType;
  const PT = C.PageType;
  const MS = C.MascotState;

  const state = {
    registry: null,
    detection: null,
    compat: null,
    instanceId: U.uuid(),
    settings: U.deepClone(C.DEFAULT_SETTINGS),
    messenger: null,
    monitor: null,
    mascot: null,
    navType: 'unknown',
    pausedOnce: false,
  };

  function safe(fn, where) {
    try {
      return fn();
    } catch (e) {
      try {
        console.debug('[LAC] lỗi bị chặn tại', where, e && e.message);
      } catch (_) {
        /* ignore */
      }
      return undefined;
    }
  }

  function trackingAllowed() {
    return !!(state.settings.consentGiven && !state.settings.trackingPaused);
  }

  function examModeFor(pt) {
    return pt === PT.EXAM_PRACTICE || pt === PT.EXAM_FULL || pt === PT.EXAM_V2;
  }

  function baseMood() {
    const pt = state.detection.pageType;
    if (!trackingAllowed()) return MS.RELAX;
    if (examModeFor(pt)) return MS.FOCUS;
    if (pt === PT.RESULT || pt === PT.REVIEW) return MS.TEACHER;
    return MS.IDLE;
  }

  function publicDetection(d) {
    // Chỉ gửi metadata nhận diện, không gửi URL đầy đủ.
    return {
      pageType: d.pageType,
      confidence: d.confidence,
      evidence: d.evidence,
      route: d.route,
      testId: d.testId,
      resultId: d.resultId,
      mode: d.mode,
      layout: d.layout,
      partIds: d.partIds,
      examStarted: d.examStarted,
      degraded: d.degraded,
      pathPattern: d.pathPattern,
      testTitle: U.cleanTestTitle(document.title),
      compat: state.compat, // v0.2.0: trạng thái trang, loại đề, mức hỗ trợ, khả năng bật/tắt (không chứa văn bản trang)
    };
  }

  /** Nhận diện (lại) trang hiện tại + đánh giá tương thích. */
  function detectNow() {
    const det = LAC.PageDetector.detect({
      hostname: location.hostname,
      pathname: location.pathname,
      search: location.search,
      doc: document,
      registry: state.registry,
    });
    const compat = safe(() => LAC.Compatibility.assess(det, { doc: document, registry: state.registry, testTitle: U.cleanTestTitle(document.title) }), 'compat') || null;
    return { det, compat };
  }

  /**
   * v0.2.0 — DOM hiển thị chậm: trang ở route học (exam/result/review) nhưng chưa thấy dấu hiệu DOM lúc document_idle
   * → thử nhận diện lại sau 0.5 / 1.5 / 3 / 6 / 10 giây (tối đa 5 lần), không dùng MutationObserver toàn trang.
   * Chỉ nâng cấp từ UNKNOWN sang trang học khi DOM xác nhận; KHÔNG bao giờ coi là đang làm bài chỉ vì URL.
   */
  const REDETECT_DELAYS = [500, 1500, 3000, 6000, 10000];
  const LEARNING_ROUTES = ['examPractice', 'examFull', 'result', 'review'];
  function needsRedetect(det) {
    if (!det || !LEARNING_ROUTES.includes(det.route)) return false;
    return det.pageType === PT.UNKNOWN || (det.degraded && det.pageType !== PT.EXAM_V2);
  }
  function scheduleRedetect(attempt = 0) {
    if (attempt >= REDETECT_DELAYS.length || !needsRedetect(state.detection)) return;
    state.redetectTimer = setTimeout(() => {
      state.redetectTimer = null;
      safe(() => {
        const { det, compat } = detectNow();
        const before = state.detection;
        const improved = det.pageType !== before.pageType || det.degraded !== before.degraded || det.confidence !== before.confidence;
        if (improved) {
          det.evidence.push('redetect:' + (attempt + 1));
          applyDetection(det, compat, 'redetect');
        }
        scheduleRedetect(attempt + 1);
      }, 'redetect');
    }, REDETECT_DELAYS[attempt]);
  }

  /** Áp dụng kết quả nhận diện mới (chuyển trang mềm / DOM hiển thị chậm). */
  function applyDetection(det, compat, why) {
    const prevType = state.detection ? state.detection.pageType : null;
    if (state.monitor && (det.pageType !== prevType || why === 'soft_navigation')) {
      // Trang đổi loại → kết thúc instance cũ trước khi bắt đầu instance mới.
      stopMonitor(why === 'soft_navigation' ? 'soft_navigation' : 'redetected');
      state.pausedOnce = false;
    }
    state.detection = det;
    state.compat = compat;
    // DOM hiện chậm: giữ navType gốc (reload/back_forward…) để tracker vẫn nối đúng phiên cũ.
    if (why === 'soft_navigation') state.navType = 'soft_navigation';
    if (state.monitor) safe(() => state.monitor.setCompat(compat), 'monitor.setCompat');
    const pt = det.pageType;
    if (state.mascot) {
      safe(() => state.mascot.setExamMode(examModeFor(pt)), 'mascot.examMode');
      safe(() => state.mascot.setBase(baseMood()), 'mascot.setBase');
      if (pt === PT.RESULT || pt === PT.REVIEW) safe(() => state.mascot.setBase(MS.TEACHER), 'teacher');
    }
    safe(() => startMonitor(), 'startMonitor');
    const health = safe(() => state.registry.healthCheck(healthPrefixes(pt), document), 'health');
    sendTabState({ health, pageType: pt, detection: publicDetection(det), instanceId: state.instanceId });
  }

  /**
   * v0.2.0 — chuyển trang không tải lại (History API). Phase 1 chưa thấy STUDY4 làm vậy, nhưng nếu có thì không được
   * tiếp tục ghi dữ liệu vào phiên của trang cũ. Chỉ phản ứng khi pathname/search đổi (bỏ qua #hash của tab Part).
   */
  function watchSoftNavigation() {
    let last = location.pathname + location.search;
    const check = () =>
      safe(() => {
        const cur = location.pathname + location.search;
        if (cur === last) return;
        last = cur;
        if (state.redetectTimer) clearTimeout(state.redetectTimer);
        const { det, compat } = detectNow();
        det.evidence.push('soft_navigation');
        applyDetection(det, compat, 'soft_navigation');
        scheduleRedetect(0);
      }, 'softnav');
    window.addEventListener('popstate', check);
    const nav = window.navigation;
    if (nav && typeof nav.addEventListener === 'function') nav.addEventListener('navigatesuccess', check);
  }

  function healthPrefixes(pt) {
    if (pt === PT.EXAM_FULL || pt === PT.EXAM_PRACTICE) return ['exam.', 'global.'];
    if (pt === PT.EXAM_V2) return ['examV2.', 'global.'];
    if (pt === PT.RESULT) return ['result.', 'global.'];
    if (pt === PT.REVIEW) return ['review.', 'global.'];
    if (pt === PT.TEST_INFO) return ['testInfo.', 'global.'];
    return ['global.'];
  }

  function sendTabState(patch, broadcast) {
    if (!state.messenger) return;
    state.messenger.send({ type: C.Msg.TAB_STATE, patch, broadcast }).catch(() => {});
  }

  function onResponse(res) {
    if (!res || !state.mascot) return;
    for (const d of res.derived || []) {
      if (d.eventType === ET.EXAM_SUBMITTED) {
        state.mascot.setExamMode(false);
        state.mascot.react(MS.CELEBRATE);
        state.mascot.say('Hoàn thành bài rồi! LAC đã lưu phiên học của bạn.', 4000);
      }
    }
    sendTabState({ outboxPending: state.messenger.pendingCount() }, false);
  }

  function onLocalEvent(ev) {
    const m = state.mascot;
    if (!m) return;
    if (ev.eventType === ET.PART_CHANGED) m.react(MS.FOCUS);
    if (ev.eventType === ET.QUESTION_REVIEWED) m.react(MS.THINKING);
  }

  function startMonitor() {
    if (state.monitor || !trackingAllowed()) return;
    const pt = state.detection.pageType;
    if (!LAC.PageDetector.isLearningPage(pt)) return;
    state.monitor = new LAC.PageMonitor({
      registry: state.registry,
      detection: state.detection,
      compat: state.compat,
      messenger: state.messenger,
      settings: state.settings,
      onEvent: onLocalEvent,
    });
    state.monitor.start(state.pausedOnce ? 'resume_after_pause' : state.navType);
  }

  function stopMonitor(reason) {
    if (!state.monitor) return;
    safe(() => state.monitor.stop(reason), 'stopMonitor');
    state.monitor = null;
    // Sau khi tạm dừng, lần bật lại là một "instance" mới để không trộn dữ liệu trước/sau.
    state.instanceId = U.uuid();
    state.messenger.instanceId = state.instanceId;
    state.messenger.key = 'outbox:' + state.instanceId;
    state.messenger.localSeq = 0;
    state.pausedOnce = true;
  }

  /**
   * v0.1.1: người dùng đã xoá dữ liệu cục bộ (dataEpoch đổi). Bỏ event đang chờ và outbox của trang này,
   * dừng PageMonitor hiện tại KHÔNG gửi PAGE_LEFT (dữ liệu cũ đã bị xoá), rồi nếu vẫn được phép theo dõi thì
   * bắt đầu một instance mới từ thời điểm này (navType "after_clear"). Không khôi phục gì từ trước khi xoá.
   */
  function onDataCleared(epoch) {
    if (!Number.isInteger(epoch) || epoch === state.messenger.epoch) return;
    const hadMonitor = !!state.monitor;
    if (state.monitor) safe(() => state.monitor._teardown(), 'teardown_after_clear');
    state.monitor = null;
    state.instanceId = U.uuid();
    state.messenger.resetForEpoch(epoch, state.instanceId);
    state.pausedOnce = false;
    if (hadMonitor) {
      state.navType = 'after_clear';
      safe(() => startMonitor(), 'startMonitor_after_clear');
    }
    sendTabState({ instanceId: state.instanceId, outboxPending: 0 }, true);
  }

  function applySettings(next) {
    const wasAllowed = trackingAllowed();
    state.settings = next;
    if (state.mascot) {
      safe(() => state.mascot.applySettings(next), 'mascot.applySettings');
      safe(() => state.mascot.setBase(baseMood()), 'mascot.setBase');
    }
    const allowed = trackingAllowed();
    if (wasAllowed && !allowed) stopMonitor(next.trackingPaused ? 'tracking_paused' : 'consent_withdrawn');
    if (!wasAllowed && allowed) startMonitor();
  }

  function saveMascotPatch(patch) {
    // Lưu trực tiếp vào chrome.storage.local (chỉ phần mascot) — side panel và các tab khác nhận qua onChanged.
    chrome.storage.local
      .get('settings')
      .then(({ settings }) => {
        const merged = U.deepMerge(U.deepMerge(U.deepClone(C.DEFAULT_SETTINGS), settings || {}), { mascot: patch });
        return chrome.storage.local.set({ settings: merged });
      })
      .catch(() => {});
  }

  async function openPanel() {
    let res = null;
    try {
      res = await state.messenger.send({ type: C.Msg.OPEN_SIDE_PANEL });
    } catch (_) {
      res = null;
    }
    if (!res || !res.ok) {
      state.mascot && state.mascot.say('Bấm biểu tượng LAC trên thanh công cụ Chrome để mở bảng điều khiển.', 5000, true);
    }
  }

  function listen() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.dataEpoch && Number.isInteger(changes.dataEpoch.newValue)) safe(() => onDataCleared(changes.dataEpoch.newValue), 'onDataCleared');
      if (!changes.settings) return;
      const next = U.deepMerge(U.deepClone(C.DEFAULT_SETTINGS), changes.settings.newValue || {});
      safe(() => applySettings(next), 'applySettings');
    });
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || sender.id !== chrome.runtime.id) return false;
      if (msg.type === C.Msg.RUN_HEALTH_CHECK) {
        const health = safe(() => state.registry.healthCheck(healthPrefixes(state.detection.pageType), document), 'health');
        sendResponse({ ok: true, health, detection: publicDetection(state.detection), live: state.monitor ? state.monitor.liveState() : null });
        return false;
      }
      if (msg.type === C.Msg.MASCOT_COMMAND) {
        if (msg.command === 'show' && state.mascot) state.mascot.show();
        if (msg.command === 'react' && state.mascot && Object.values(MS).includes(msg.state)) state.mascot.react(msg.state);
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === C.Msg.PING) {
        sendResponse({ ok: true, live: state.monitor ? state.monitor.liveState() : null, instanceId: state.instanceId });
        return false;
      }
      return false;
    });
  }

  async function main() {
    state.registry = new LAC.SelectorRegistry(LAC.SelectorConfig);
    const first = detectNow();
    state.detection = first.det;
    state.compat = first.compat;
    state.navType = LAC.PageDetector.navigationType(window);
    state.messenger = new LAC.Messenger({
      instanceId: state.instanceId,
      onResponse,
      onContextInvalidated: () => {
        // Extension vừa được cập nhật/tải lại: content script cũ mất kết nối → dừng êm, không làm phiền trang.
        safe(() => state.monitor && state.monitor._teardown(), 'teardown');
        safe(() => state.mascot && state.mascot.unmount(), 'unmount');
      },
    });

    try {
      const hello = await state.messenger.send({
        type: C.Msg.HELLO,
        instanceId: state.instanceId,
        detection: publicDetection(state.detection),
        contentVersion: C.EXTENSION_VERSION,
      });
      if (hello && hello.ok) {
        state.messenger.tabId = hello.tabId;
        state.settings = hello.settings;
        state.messenger.epoch = Number.isInteger(hello.dataEpoch) ? hello.dataEpoch : 0;
      }
    } catch (_) {
      // service worker chưa phản hồi: vẫn tiếp tục với settings mặc định (chưa đồng ý → không theo dõi)
    }

    state.messenger.onEpochMismatch = (epoch) => safe(() => onDataCleared(epoch), 'epochMismatch');
    listen();
    const pt = state.detection.pageType;
    state.mascot = new LAC.MascotHost({
      registry: state.registry,
      settings: state.settings,
      examMode: examModeFor(pt),
      onOpenPanel: openPanel,
      onSavePosition: saveMascotPatch,
      onHide: () => sendTabState({ mascot: { hiddenOnPage: true } }),
    });
    safe(() => state.mascot.mount(), 'mascot.mount');
    safe(() => state.mascot.setBase(baseMood()), 'mascot.setBase');

    safe(() => startMonitor(), 'startMonitor');
    const health = safe(() => state.registry.healthCheck(healthPrefixes(pt), document), 'health');
    sendTabState({ health, pageType: pt, detection: publicDetection(state.detection), instanceId: state.instanceId });
    if (pt === PT.RESULT || pt === PT.REVIEW) safe(() => state.mascot.setBase(MS.TEACHER), 'teacher');
    safe(() => scheduleRedetect(0), 'scheduleRedetect');
    safe(() => watchSoftNavigation(), 'watchSoftNavigation');
  }

  main().catch((e) => safe(() => console.debug('[LAC] khởi động thất bại', e && e.message), 'main'));
})();
