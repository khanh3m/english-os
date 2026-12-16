/*
 * STUDY4 DOM PROBE V1.1 — PRIVACY HARDENED (LAC AI Copilot, Phase 2)
 *
 * Mục đích: kiểm tra CẤU TRÚC DOM của trang STUDY4 bạn đang mở có còn khớp với selectors.json của LAC không,
 * để phát hiện sớm khi STUDY4 đổi giao diện. Không dùng để thu thập nội dung đề.
 *
 * Cách dùng: mở trang STUDY4 cần kiểm tra → F12 → Console → dán TOÀN BỘ file → Enter.
 * Kết quả JSON được in ra Console (và copy vào clipboard nếu trình duyệt cho phép). Bạn tự quyết định có chia sẻ hay không.
 *
 * MẶC ĐỊNH CHỈ XUẤT CẤU TRÚC. Script này KHÔNG:
 *  - đọc/xuất văn bản câu hỏi, lựa chọn, đáp án, transcript, lời giải, tiêu đề đề thi, tên hồ sơ;
 *  - đọc/xuất giá trị input (kể cả hidden input: csrf, uid, extra_data…), trạng thái checked của đáp án;
 *  - xuất URL tài nguyên (href, src, data-href, action) hay query string;
 *  - đọc cookie, localStorage, sessionStorage, token; gọi API; click; chọn đáp án; nộp bài; gửi dữ liệu đi đâu.
 * Mọi chuỗi số dài (id đề, id câu, id kết quả…) trong id/class/data-* đều bị che thành {n}.
 *
 * Tùy chọn (opt-in, sửa ở OPTIONS bên dưới trước khi chạy):
 *  - textSamples: true → chỉ lấy nhãn GIAO DIỆN ngắn (nút, tab, tiêu đề cột) tối đa 24 ký tự, đã che số;
 *    vẫn KHÔNG BAO GIỜ lấy text trong vùng câu hỏi/đáp án/lời giải/hồ sơ.
 */
(() => {
  'use strict';
  const OPTIONS = { textSamples: false, maxDepth: 5, maxKids: 5 };
  const PROBE_VERSION = '1.1.0';

  // ---------------------------------------------------------------- selectors LAC v0.1 cần kiểm tra (selector chính + dự phòng giống hệt extension/config/selectors.json s4-default-2026.12.16.1)
  const LAC_SELECTORS = {
    'exam.form': ["form.test-form"],
    'exam.testContent': ["#test-content"],
    'exam.partTab': ["#pills-tab a.nav-link[href^=\"#partcontent-\"]","#pills-tab .nav-link"],
    'exam.activePartTab': ["#pills-tab a.nav-link.active","#pills-tab .nav-link.active"],
    'exam.questionWrapper': [".question-wrapper[data-qid]","[id^=\"question-wrapper-\"]"],
    'exam.questionNumber': [".question-number > strong",".question-number"],
    'exam.answerRadio': ["input[type=radio][data-type=\"question-answer\"]","input[type=radio][name^=\"question-\"]"],
    'exam.markable': [".question-number[data-markable]"],
    'exam.navItem': [".test-questions-listitem[data-qid]"],
    'exam.navItemDone': [".test-questions-listitem.done"],
    'exam.navItemMarked': [".test-questions-listitem.marked"],
    'exam.timer': ["#timeleft"],
    'exam.submitButton': ["#submit-test"],
    'exam.restoreButton': ["#restore-test-btn"],
    'exam.submitDialogRoot': ["#legacy-test-persistence-root"],
    'exam.audio': ["audio.post-audio-item","audio"],
    'examV2.root': ["#toeic-test-root"],
    'result.container': [".result-score-details"],
    'result.statsItem': [".result-stats-box .result-stats-item",".result-stats-item"],
    'result.scoreBox': [".result-score-details .result-score-box",".result-score-box"],
    'result.tagTable': ["#nav-tabContent [id^=\"nav-partpart-\"] table.table","#nav-overview table.table"],
    'result.answerItem': [".result-answers-item"],
    'review.navItem': [".test-questions-listitem[data-qid]"],
    'review.transcriptToggle': ["a[href^=\"#transcript-\"]"],
    'review.explanationToggle': ["a[data-toggle=collapse][href^=\"#questionexplanation-\"]","a[href^=\"#questionexplanation-\"]"],
    'testInfo.container': [".practice-test-wrapper.contentblock"],
    'protect.navigation': ["#test-navigation",".test-navigation"],
    'protect.dictionary': [".jqdictionary-wrapper"],
  };

  // Vùng TUYỆT ĐỐI không lấy text (kể cả khi bật textSamples)
  const NO_TEXT = [
    '.question-wrapper', '.question-content', '.question-answers', '.question-text', '.context-wrapper', '.context-content',
    '.question-explanation-wrapper', '[id^="transcript-"]', '[id^="questionexplanation-"]', '.text-answerkey',
    '.result-answers-item', '.user-name', '.profile', '.avatar', '.topnav-user', 'form input', 'textarea', 'h1', 'title',
  ].join(',');

  const MASK = (s) => String(s == null ? '' : s).replace(/\d{2,}/g, '{n}');
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'SVG', 'PATH', 'BR', 'NOSCRIPT', 'TEMPLATE', 'IFRAME']);
  // Chỉ những thuộc tính cấu trúc; KHÔNG có href/src/action/value/checked/title/alt/placeholder/data-href.
  const SAFE_ATTRS = /^(id|class|type|role|data-type|data-toggle|data-markable|aria-(selected|expanded|controls))$/;
  const PRESENT_ONLY = new Set(['data-qid', 'data-href', 'href', 'name', 'value', 'checked', 'disabled', 'open']); // chỉ báo "có/không"

  const sig = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + MASK(el.id);
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).map(MASK);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  };
  const attrs = (el) => {
    const o = {};
    for (const a of el.attributes) {
      if (/csrf|token|session|uid|user|email|auth/i.test(a.name)) continue;
      if (SAFE_ATTRS.test(a.name)) o[a.name] = MASK(a.value).slice(0, 80);
      else if (PRESENT_ONLY.has(a.name)) o[a.name] = '<present>';
    }
    return o;
  };
  const uiLabel = (el) => {
    if (!OPTIONS.textSamples || !el || el.closest(NO_TEXT)) return undefined;
    if (!el.matches('button, a.nav-link, th, h4, h5, h6, label.btn, .btn')) return undefined;
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ');
    return t ? MASK(t).slice(0, 24) : undefined;
  };

  const tree = (el, depth = 0) => {
    if (!el || depth > OPTIONS.maxDepth) return null;
    const kids = [...el.children].filter((c) => !SKIP_TAGS.has(c.tagName));
    const groups = new Map();
    for (const k of kids) {
      const s = sig(k);
      if (!groups.has(s)) groups.set(s, { el: k, count: 0 });
      groups.get(s).count++;
    }
    const node = { sig: sig(el), attrs: attrs(el) };
    const label = uiLabel(el);
    if (label) node.label = label;
    const children = [];
    for (const { el: k, count } of [...groups.values()].slice(0, OPTIONS.maxKids)) {
      const c = tree(k, depth + 1);
      if (c) children.push(count > 1 ? { ...c, repeat: count } : c);
    }
    if (children.length) node.children = children;
    if (groups.size > OPTIONS.maxKids) node.moreChildGroups = groups.size - OPTIONS.maxKids;
    return node;
  };

  const check = {};
  for (const [key, sels] of Object.entries(LAC_SELECTORS)) {
    let matched = null;
    let count = 0;
    for (const sel of sels) {
      let n = 0;
      try {
        n = document.querySelectorAll(sel).length;
      } catch (_) {
        n = -1;
      }
      if (n > 0) {
        matched = sel;
        count = n;
        break;
      }
    }
    check[key] = { found: count > 0, count, usedFallback: !!matched && matched !== sels[0] };
  }

  const roots = ['#test-content', '#test-navigation', '.result-score-details', '#nav-tabContent', '.practice-test-wrapper', '#toeic-test-root', '#legacy-test-persistence-root'];
  const structure = {};
  for (const r of roots) {
    const el = document.querySelector(r);
    if (el) structure[r] = tree(el);
  }

  const path = location.pathname;
  const report = {
    probe: 'STUDY4_DOM_PROBE',
    version: PROBE_VERSION,
    privacy: 'structure_only' + (OPTIONS.textSamples ? '+ui_labels' : ''),
    capturedAt: new Date().toISOString().slice(0, 16) + 'Z',
    page: {
      host: location.hostname,
      pathPattern: MASK(path), // không có query string, id đã bị che
      hasQuery: location.search.length > 1,
      layoutParam: /[?&]layout=toeic-v2\b/.test(location.search) ? 'toeic-v2' : /[?&]layout=/.test(location.search) ? 'default' : null,
      loggedInMarker: !!document.querySelector('a[href="/logout/"]'),
      modalOpen: !!document.querySelector('body.modal-open, .modal.show, dialog[open]'),
      viewport: { w: innerWidth, h: innerHeight },
    },
    selectorCheck: check,
    missing: Object.keys(check).filter((k) => !check[k].found),
    counts: {
      forms: document.forms.length,
      radiosTotal: document.querySelectorAll('input[type=radio]').length,
      hiddenInputs: document.querySelectorAll('input[type=hidden]').length, // chỉ đếm, không đọc tên/giá trị
      audios: document.querySelectorAll('audio').length,
      iframes: document.querySelectorAll('iframe').length,
      dialogs: document.querySelectorAll('dialog').length,
    },
    structure,
  };

  const json = JSON.stringify(report, null, 2);
  try {
    if (typeof copy === 'function') copy(json); // tiện ích Console của DevTools
  } catch (_) {
    /* ignore */
  }
  console.log('[STUDY4 DOM PROBE v' + PROBE_VERSION + '] Kết quả (chỉ cấu trúc):\n' + json);
  return report;
})();
