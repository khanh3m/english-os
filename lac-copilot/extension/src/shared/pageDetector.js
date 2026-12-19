/*
 * LAC AI Copilot — PageDetector
 * Nhận diện loại trang STUDY4 bằng URL + DOM markers.
 * Nguyên tắc (Architecture Review §4.1):
 *  - Kiểm tra route CỤ THỂ trước route TỔNG QUÁT (review trước result, exam trước testInfo, analytics trước testList).
 *  - URL khớp nhưng thiếu DOM marker bắt buộc → không kết luận là trang làm bài/kết quả (UNKNOWN/ERROR/AUTH).
 *  - Trang đăng nhập / 404 không bao giờ bị nhận là trang làm bài hay trang kết quả.
 *  - layout=toeic-v2: chỉ nhận diện EXAM_V2, examStarted = null (không giả định đã bắt đầu thi).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || (typeof require === 'function' ? require('./constants.js') : null);
  const PT = C.PageType;

  const STUDY4_HOSTS = ['study4.com', 'www.study4.com'];
  const ERROR_TITLE_RE = /(^|[^\d])404([^\d]|$)|không tìm thấy|page not found|server error|đã xảy ra lỗi/i;

  function textOf(el) {
    return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function looksLikeError(doc) {
    if (!doc) return false;
    const title = String(doc.title || '');
    const h1 = textOf(doc.querySelector('h1')).slice(0, 80);
    return ERROR_TITLE_RE.test(title) || /^(404|500)\b/.test(h1) || /không tìm thấy trang/i.test(h1);
  }

  function isLoggedOut(doc, reg) {
    return reg.exists('global.loginLink', doc) && !reg.exists('global.logoutLink', doc);
  }

  function partIdsFromSearch(search) {
    try {
      const sp = new URLSearchParams(search || '');
      return sp
        .getAll('part')
        .filter((v) => /^\d+$/.test(v))
        .sort((a, b) => Number(a) - Number(b));
    } catch (_) {
      return [];
    }
  }

  function layoutFromSearch(search) {
    try {
      return new URLSearchParams(search || '').get('layout') || '';
    } catch (_) {
      return '';
    }
  }

  function base(pathname, search) {
    return {
      pageType: PT.UNKNOWN,
      confidence: 'low',
      evidence: [],
      route: null,
      testId: null,
      resultId: null,
      mode: null,
      layout: layoutFromSearch(search),
      partIds: [],
      examStarted: null,
      degraded: false,
      pathPattern: String(pathname || '').replace(/\d+/g, '{n}'),
    };
  }

  /**
   * @param {{hostname?:string, pathname:string, search?:string, doc?:Document, registry:SelectorRegistry}} input
   */
  function detect(input) {
    const { hostname, pathname, search = '', doc, registry: reg } = input;
    const r = base(pathname, search);
    if (hostname && !STUDY4_HOSTS.includes(hostname)) {
      r.pageType = PT.NOT_STUDY4;
      r.confidence = 'high';
      return r;
    }
    const path = String(pathname || '/');
    const m = (name) => path.match(reg.route(name));
    const ev = (s) => r.evidence.push(s);
    const errorish = looksLikeError(doc);
    const loggedOut = doc ? isLoggedOut(doc, reg) : false;
    if (errorish) ev('error_markers');
    if (loggedOut) ev('logged_out');

    // 1. Đăng nhập — luôn ưu tiên, không bao giờ là trang học.
    if (m('auth')) {
      r.route = 'auth';
      r.pageType = PT.AUTH;
      r.confidence = 'high';
      ev('url:auth');
      return r;
    }

    // 2. iframe chi tiết 1 câu (không theo dõi).
    let mm = m('reviewEmbed');
    if (mm) {
      Object.assign(r, { route: 'reviewEmbed', pageType: PT.REVIEW_EMBED, confidence: 'medium', testId: mm[1], resultId: mm[2] });
      ev('url:reviewEmbed');
      return r;
    }

    // 3. Làm lại câu sai (chưa khảo sát DOM) — không tạo phiên luyện đề.
    mm = m('retake');
    if (mm) {
      Object.assign(r, { route: 'retake', pageType: PT.EXAM_RETAKE, confidence: 'low', testId: mm[1], resultId: mm[3] });
      ev('url:retake');
      ev('dom_unverified');
      return r;
    }

    // 4. REVIEW (…/results/{id}/details/) — phải kiểm tra TRƯỚC result.
    mm = m('review');
    if (mm) {
      r.route = 'review';
      r.testId = mm[1];
      r.resultId = mm[3];
      ev('url:review');
      const hasContent = doc ? reg.exists('review.testContent', doc) : false;
      const hasForm = doc ? reg.exists('exam.form', doc) : false;
      if (hasContent && !hasForm) {
        r.pageType = PT.REVIEW;
        r.confidence = 'high';
        ev('dom:test-content_without_form');
        if (doc && reg.exists('review.disabledRadio', doc)) ev('dom:disabled_radio');
      } else if (hasForm) {
        r.pageType = PT.UNKNOWN;
        ev('ambiguous:review_url_with_exam_form');
      } else {
        r.pageType = loggedOut ? PT.AUTH : errorish ? PT.ERROR : PT.UNKNOWN;
        r.confidence = errorish || loggedOut ? 'medium' : 'low';
        ev('dom:review_markers_missing');
      }
      return r;
    }

    // 5. RESULT (…/results/{id}/)
    mm = m('result');
    if (mm) {
      r.route = 'result';
      r.testId = mm[1];
      r.resultId = mm[3];
      ev('url:result');
      const hasContainer = doc ? reg.exists('result.container', doc) : false;
      const headingText = doc ? textOf(reg.query('result.heading', doc)) : '';
      const titleSays = doc ? /^\s*kết quả/i.test(String(doc.title || '')) : false;
      if (hasContainer) {
        r.pageType = PT.RESULT;
        r.confidence = 'high';
        ev('dom:result-score-details');
      } else if (!errorish && !loggedOut && (/^kết quả/i.test(headingText) || titleSays)) {
        r.pageType = PT.RESULT;
        r.confidence = 'medium';
        r.degraded = true;
        ev('dom:result_heading_only');
      } else {
        r.pageType = loggedOut ? PT.AUTH : errorish ? PT.ERROR : PT.UNKNOWN;
        r.confidence = errorish || loggedOut ? 'medium' : 'low';
        ev('dom:result_markers_missing');
      }
      if (/luyện tập/i.test(headingText)) r.mode = 'PRACTICE';
      return r;
    }

    // 6. Thống kê (trước testList vì /tests/analytics/ cũng khớp mẫu danh sách).
    if (m('analytics')) {
      // WP1.2 (IDA-01-006): trang thống kê cần đăng nhập — có dấu hiệu đăng xuất / trang lỗi thì không báo ANALYTICS 'high'.
      const pt = loggedOut ? PT.AUTH : errorish ? PT.ERROR : PT.ANALYTICS;
      Object.assign(r, { route: 'analytics', pageType: pt, confidence: pt === PT.ANALYTICS ? 'high' : 'medium' });
      ev('url:analytics');
      return r;
    }

    // 7. Trang làm bài (trước testInfo vì /tests/{id}/start/ cũng khớp mẫu testInfo).
    const practice = m('examPractice');
    const full = practice ? null : m('examFull');
    if (practice || full) {
      r.route = practice ? 'examPractice' : 'examFull';
      r.testId = (practice || full)[1];
      r.mode = practice ? 'PRACTICE' : 'FULL';
      r.partIds = partIdsFromSearch(search);
      ev(`url:${r.route}`);
      const hasV2Root = doc ? reg.exists('examV2.root', doc) : false;
      if (r.layout === 'toeic-v2' || hasV2Root) {
        r.pageType = PT.EXAM_V2;
        r.confidence = hasV2Root ? 'high' : 'medium';
        r.examStarted = null; // KHÔNG suy ra đã bắt đầu thi chỉ từ URL
        ev(hasV2Root ? 'dom:toeic-test-root' : 'url:layout=toeic-v2');
        return r;
      }
      const hasForm = doc ? reg.exists('exam.form', doc) : false;
      const hasContent = doc ? reg.exists('exam.testContent', doc) : false;
      if (hasForm && hasContent) {
        r.pageType = practice ? PT.EXAM_PRACTICE : PT.EXAM_FULL;
        const qCount = reg.count('exam.questionWrapper', doc);
        r.confidence = qCount > 0 ? 'high' : 'medium';
        r.degraded = qCount === 0;
        r.examStarted = true; // layout mặc định: trang làm bài hiển thị ngay khi tải
        ev('dom:form.test-form');
        if (qCount === 0) ev('dom:question_wrapper_missing');
      } else {
        r.pageType = loggedOut ? PT.AUTH : errorish ? PT.ERROR : PT.UNKNOWN;
        r.confidence = errorish || loggedOut ? 'medium' : 'low';
        ev('dom:exam_markers_missing');
      }
      return r;
    }

    if (m('examSubmit')) {
      r.route = 'examSubmit';
      ev('url:finish_get');
      return r;
    }

    if (m('account')) {
      // WP1.2 (IDA-01-006): tương tự analytics — trang tài khoản khi đã đăng xuất / lỗi không phải ACCOUNT.
      const pt = loggedOut ? PT.AUTH : errorish ? PT.ERROR : PT.ACCOUNT;
      Object.assign(r, { route: 'account', pageType: pt, confidence: pt === PT.ACCOUNT ? 'high' : 'medium' });
      return r;
    }

    mm = m('testInfo');
    if (mm) {
      Object.assign(r, { route: 'testInfo', testId: mm[1] });
      const ok = doc ? reg.exists('testInfo.container', doc) : false;
      r.pageType = errorish && !ok ? PT.ERROR : PT.TEST_INFO;
      r.confidence = ok ? 'high' : 'medium';
      ev(ok ? 'dom:practice-test-wrapper' : 'url:testInfo');
      return r;
    }

    if (m('testList')) {
      Object.assign(r, { route: 'testList', pageType: PT.TEST_LIST, confidence: 'medium' });
      return r;
    }

    if (m('home')) {
      Object.assign(r, { route: 'home', pageType: PT.HOME, confidence: 'high' });
      return r;
    }

    if (errorish) r.pageType = PT.ERROR;
    return r;
  }

  /** Loại điều hướng của lần tải trang: navigate | reload | back_forward | prerender | unknown. */
  function navigationType(win) {
    try {
      const nav = win.performance.getEntriesByType('navigation')[0];
      if (nav && nav.type) return nav.type;
    } catch (_) {
      /* ignore */
    }
    try {
      const t = win.performance.navigation && win.performance.navigation.type;
      return t === 1 ? 'reload' : t === 2 ? 'back_forward' : t === 0 ? 'navigate' : 'unknown';
    } catch (_) {
      return 'unknown';
    }
  }

  const PageDetector = {
    detect,
    navigationType,
    looksLikeError,
    partIdsFromSearch,
    isLearningPage: (t) => C.LEARNING_PAGE_TYPES.includes(t),
    isExamPage: (t) => C.EXAM_PAGE_TYPES.includes(t),
  };
  LAC.PageDetector = PageDetector;
  if (typeof module !== 'undefined' && module.exports) module.exports = PageDetector;
})(typeof globalThis !== 'undefined' ? globalThis : self);
