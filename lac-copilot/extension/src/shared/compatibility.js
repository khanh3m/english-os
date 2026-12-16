/*
 * LAC AI Copilot — Compatibility Engine (v0.2.0, Phase 3)
 * Bổ sung cho PageDetector (giữ nguyên pageType cũ để tương thích): mỗi lần nhận diện có thêm
 *  - pageState: TEST_LIST | TEST_INFO | PRACTICE_EXAM | FULL_EXAM | RESULT | REVIEW | ANALYTICS | LOGIN_REQUIRED | ERROR | UNKNOWN
 *  - examFamily (TOEIC / IELTS / OTHER / UNKNOWN), section (LISTENING / READING / WRITING / SPEAKING / null), layoutFamily
 *  - supportLevel: SUPPORTED | LIMITED_SUPPORT | UNVERIFIED | NOT_APPLICABLE
 *  - verificationStatus: VERIFIED | PARTIAL | UNVERIFIED
 *  - capabilities: từng khả năng bật/tắt kèm lý do → suy giảm từng phần (graceful degradation)
 *  - missingRequired, selectorVersion, evidence (không nhạy cảm: chỉ tên dấu hiệu, không chứa văn bản trang).
 *
 * Nguyên tắc:
 *  - KHÔNG kết luận "đang làm bài" chỉ từ URL: PRACTICE_EXAM/FULL_EXAM cần dấu hiệu DOM (PageDetector đã kiểm tra).
 *  - KHÔNG bịa selector: loại đề chỉ suy ra từ chữ "TOEIC"/"IELTS" trong tiêu đề trang / nhãn đề (đã có trong DOM Phase 1).
 *  - Layout chưa khảo sát (IELTS, đề không rõ loại, toeic-v2) → LIMITED_SUPPORT / UNVERIFIED, tắt các khả năng giả định cấu trúc TOEIC.
 *  - Không bao giờ suy ra điểm quy đổi (TOEIC scaled / IELTS band).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || (typeof require === 'function' ? require('./constants.js') : null);
  const PT = C.PageType;

  const PageState = Object.freeze({
    TEST_LIST: 'TEST_LIST',
    TEST_INFO: 'TEST_INFO',
    PRACTICE_EXAM: 'PRACTICE_EXAM',
    FULL_EXAM: 'FULL_EXAM',
    RESULT: 'RESULT',
    REVIEW: 'REVIEW',
    ANALYTICS: 'ANALYTICS',
    LOGIN_REQUIRED: 'LOGIN_REQUIRED',
    ERROR: 'ERROR',
    UNKNOWN: 'UNKNOWN',
  });
  const SupportLevel = Object.freeze({ SUPPORTED: 'SUPPORTED', LIMITED_SUPPORT: 'LIMITED_SUPPORT', UNVERIFIED: 'UNVERIFIED', NOT_APPLICABLE: 'NOT_APPLICABLE' });
  const Verification = Object.freeze({ VERIFIED: 'VERIFIED', PARTIAL: 'PARTIAL', UNVERIFIED: 'UNVERIFIED' });
  const ExamFamily = Object.freeze({ TOEIC: 'TOEIC', IELTS: 'IELTS', OTHER: 'OTHER', UNKNOWN: 'UNKNOWN' });
  const LayoutFamily = Object.freeze({
    TOEIC_DEFAULT: 'TOEIC_DEFAULT',
    TOEIC_V2: 'TOEIC_V2',
    IELTS_LISTENING: 'IELTS_LISTENING',
    IELTS_READING: 'IELTS_READING',
    IELTS_WRITING: 'IELTS_WRITING',
    IELTS_OTHER: 'IELTS_OTHER',
    DEFAULT_UNKNOWN_EXAM: 'DEFAULT_UNKNOWN_EXAM', // layout mặc định nhưng không xác định được loại đề
    OTHER: 'OTHER',
    NONE: 'NONE', // trang không phải đề (danh sách, thống kê, đăng nhập…)
  });

  /** Danh sách khả năng. `keys`: selector bắt buộc cho khả năng đó (thiếu → tắt khả năng, KHÔNG làm hỏng phần còn lại). */
  const CAPABILITIES = Object.freeze({
    timeTracking: { label: 'Đo thời gian học', keys: [] },
    partNavigation: { label: 'Nhận diện Part đang xem', keys: ['exam.partTab'] },
    progressCount: { label: 'Đếm số câu đã chọn đáp án', keys: ['exam.questionWrapper', 'exam.answerRadio'] },
    markedQuestions: { label: 'Câu đã đánh dấu', keys: ['exam.navItem'] },
    submitDetection: { label: 'Nhận biết thao tác nộp bài', keys: ['exam.submitButton'] },
    resultSummary: { label: 'Đọc số liệu tổng ở trang kết quả (khi bạn bật)', keys: ['result.container'] },
    tagStats: { label: 'Thống kê theo dạng câu hỏi (khi bạn bật)', keys: ['result.tagTable'] },
    reviewStatuses: { label: 'Trạng thái đúng/sai ở trang chữa đề (khi bạn bật)', keys: ['review.navItem'] },
    scaledScore: { label: 'Điểm quy đổi (TOEIC/IELTS)', keys: [] },
  });

  const CAP_BY_STATE = {
    PRACTICE_EXAM: ['timeTracking', 'partNavigation', 'progressCount', 'markedQuestions', 'submitDetection', 'scaledScore'],
    FULL_EXAM: ['timeTracking', 'partNavigation', 'progressCount', 'markedQuestions', 'submitDetection', 'scaledScore'],
    RESULT: ['timeTracking', 'resultSummary', 'tagStats', 'scaledScore'],
    REVIEW: ['timeTracking', 'reviewStatuses'],
  };

  const STATE_OF = {
    [PT.TEST_LIST]: PageState.TEST_LIST,
    [PT.TEST_INFO]: PageState.TEST_INFO,
    [PT.EXAM_PRACTICE]: PageState.PRACTICE_EXAM,
    [PT.EXAM_FULL]: PageState.FULL_EXAM,
    [PT.RESULT]: PageState.RESULT,
    [PT.REVIEW]: PageState.REVIEW,
    [PT.ANALYTICS]: PageState.ANALYTICS,
    [PT.AUTH]: PageState.LOGIN_REQUIRED,
    [PT.ERROR]: PageState.ERROR,
  };

  function normText(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Lấy tối đa vài chuỗi ngắn công khai mô tả ĐỀ (tiêu đề trang, h1, nhãn loại đề). Không đọc nội dung câu hỏi. */
  function titleHints(doc, reg, testTitle) {
    const out = [];
    if (testTitle) out.push(String(testTitle));
    if (doc) {
      out.push(String(doc.title || ''));
      const h1 = doc.querySelector && doc.querySelector('h1');
      if (h1) out.push(normText(h1.textContent).slice(0, 160));
      const tag = reg && reg.has && reg.has('testInfo.examTag') ? reg.query('testInfo.examTag', doc) : null;
      if (tag) out.push(normText(tag.textContent).slice(0, 40));
    }
    return out.map((s) => s.slice(0, 200)).join(' | ');
  }

  /** Suy ra loại đề + kỹ năng từ chữ trong tiêu đề. Chỉ dùng từ khoá rõ ràng, không đoán theo cấu trúc DOM. */
  function examFamilyFrom(text) {
    const t = String(text || '');
    const ielts = /\bIELTS\b/i.test(t);
    const toeic = /\bTOEIC\b/i.test(t);
    let family = ExamFamily.UNKNOWN;
    if (ielts && !toeic) family = ExamFamily.IELTS;
    else if (toeic && !ielts) family = ExamFamily.TOEIC;
    else if (ielts && toeic) family = ExamFamily.UNKNOWN; // mâu thuẫn → không đoán
    else if (/\b(HSK|JLPT|TOPIK|SAT|THPT|VSTEP|PTE|TOEFL|Cambridge|KET|PET)\b/i.test(t)) family = ExamFamily.OTHER;
    let section = null;
    if (family === ExamFamily.IELTS) {
      if (/\blistening\b|\bnghe\b/i.test(t)) section = 'LISTENING';
      else if (/\breading\b|\bđọc\b/i.test(t)) section = 'READING';
      else if (/\bwriting\b|\bviết\b/i.test(t)) section = 'WRITING';
      else if (/\bspeaking\b|\bnói\b/i.test(t)) section = 'SPEAKING';
    }
    return { family, section };
  }

  function layoutFamilyOf(det, family, section) {
    const state = STATE_OF[det.pageType] || (det.pageType === PT.EXAM_V2 ? 'V2' : null);
    const isTestPage = [PT.EXAM_PRACTICE, PT.EXAM_FULL, PT.EXAM_V2, PT.RESULT, PT.REVIEW, PT.TEST_INFO].includes(det.pageType);
    if (!isTestPage && state !== 'V2') return LayoutFamily.NONE;
    if (det.pageType === PT.EXAM_V2 || det.layout === 'toeic-v2') return LayoutFamily.TOEIC_V2;
    if (family === ExamFamily.TOEIC) return LayoutFamily.TOEIC_DEFAULT;
    if (family === ExamFamily.IELTS) {
      if (section === 'LISTENING') return LayoutFamily.IELTS_LISTENING;
      if (section === 'READING') return LayoutFamily.IELTS_READING;
      if (section === 'WRITING') return LayoutFamily.IELTS_WRITING;
      return LayoutFamily.IELTS_OTHER;
    }
    if (family === ExamFamily.OTHER) return LayoutFamily.OTHER;
    return LayoutFamily.DEFAULT_UNKNOWN_EXAM;
  }

  /** Khả năng bị tắt theo loại layout (không phụ thuộc selector). */
  function layoutRestrictions(layoutFamily) {
    const off = {};
    const reason = (r) => r;
    off.scaledScore = reason('LAC không suy ra điểm quy đổi — hiển thị "Chưa xác minh"');
    switch (layoutFamily) {
      case LayoutFamily.TOEIC_DEFAULT:
        break;
      case LayoutFamily.TOEIC_V2:
        for (const k of ['partNavigation', 'progressCount', 'markedQuestions', 'submitDetection']) off[k] = 'Layout TOEIC v2 chưa được khảo sát DOM — chỉ đo thời gian';
        break;
      case LayoutFamily.DEFAULT_UNKNOWN_EXAM:
        // Cùng bộ khung trang làm bài mặc định (selector đã xác minh) nhưng không rõ loại đề:
        // giữ đếm câu/đánh dấu (đọc từ DOM, không phụ thuộc loại đề), chỉ tắt phần đọc số liệu kết quả.
        off.resultSummary = 'Chưa xác định loại đề — không đọc số liệu kết quả';
        off.tagStats = 'Chưa xác định loại đề — không đọc thống kê dạng câu';
        break;
      default:
        // IELTS (mọi kỹ năng) và loại đề khác: cấu trúc câu hỏi/điểm khác TOEIC và CHƯA được khảo sát.
        for (const k of ['progressCount', 'markedQuestions', 'resultSummary', 'tagStats', 'reviewStatuses']) {
          off[k] = 'Dạng đề này chưa được xác minh — LAC không áp dụng cấu trúc câu hỏi/điểm của TOEIC';
        }
        break;
    }
    return off;
  }

  /**
   * @param {object} det kết quả PageDetector.detect
   * @param {{doc?:Document, registry?:object, testTitle?:string}} ctx
   */
  function assess(det, ctx = {}) {
    const reg = ctx.registry || null;
    const doc = ctx.doc || null;
    const evidence = Array.isArray(det.evidence) ? det.evidence.slice(0, 20) : [];
    let pageState = STATE_OF[det.pageType] || PageState.UNKNOWN;
    if (det.pageType === PT.EXAM_V2) {
      // Chỉ coi là trang làm bài khi thấy gốc ứng dụng v2 trong DOM — không kết luận từ URL "layout=toeic-v2".
      const hasRoot = evidence.includes('dom:toeic-test-root');
      pageState = hasRoot ? (det.mode === 'PRACTICE' ? PageState.PRACTICE_EXAM : PageState.FULL_EXAM) : PageState.UNKNOWN;
      if (!hasRoot) evidence.push('v2_root_not_seen');
    }
    const hints = titleHints(doc, reg, ctx.testTitle || det.testTitle);
    const { family, section } = examFamilyFrom(hints);
    const layoutFamily = layoutFamilyOf(det, family, section);
    evidence.push('family:' + family.toLowerCase());

    const capabilities = {};
    const wanted = CAP_BY_STATE[pageState] || (pageState === PageState.UNKNOWN || pageState === PageState.ERROR || pageState === PageState.LOGIN_REQUIRED ? [] : ['timeTracking']);
    const restrictions = layoutRestrictions(layoutFamily);
    const missingRequired = [];
    for (const [cap, def] of Object.entries(CAPABILITIES)) {
      if (!wanted.includes(cap)) continue;
      if (restrictions[cap]) {
        capabilities[cap] = { available: false, reason: restrictions[cap] };
        continue;
      }
      const missing = doc && reg ? def.keys.filter((k) => !reg.exists(k, doc)) : [];
      if (missing.length) {
        for (const k of missing) if (!missingRequired.includes(k)) missingRequired.push(k);
        capabilities[cap] = { available: false, reason: 'Không tìm thấy phần tử cần thiết trên trang (selector có thể đã đổi)', missing };
      } else {
        capabilities[cap] = { available: true };
      }
    }
    // Trang học nhận diện được nhưng một phần DOM thiếu (PageDetector.degraded) → ghi lại selector bắt buộc thiếu.
    if (det.degraded && (pageState === PageState.PRACTICE_EXAM || pageState === PageState.FULL_EXAM) && !missingRequired.includes('exam.questionWrapper')) {
      missingRequired.push('exam.questionWrapper');
    }

    let supportLevel;
    if (!CAP_BY_STATE[pageState]) supportLevel = SupportLevel.NOT_APPLICABLE;
    else if (layoutFamily === LayoutFamily.TOEIC_DEFAULT) supportLevel = SupportLevel.SUPPORTED;
    else if (layoutFamily === LayoutFamily.TOEIC_V2 || layoutFamily === LayoutFamily.DEFAULT_UNKNOWN_EXAM) supportLevel = SupportLevel.LIMITED_SUPPORT;
    else supportLevel = SupportLevel.UNVERIFIED;

    let verificationStatus;
    if (supportLevel === SupportLevel.UNVERIFIED || pageState === PageState.UNKNOWN) verificationStatus = Verification.UNVERIFIED;
    else if (missingRequired.length || det.degraded || supportLevel === SupportLevel.LIMITED_SUPPORT || det.confidence === 'low') verificationStatus = Verification.PARTIAL;
    else verificationStatus = Verification.VERIFIED;

    return {
      pageState,
      pageType: det.pageType,
      confidence: det.confidence,
      selectorVersion: reg && reg.version ? reg.version : null,
      examFamily: family,
      section,
      layoutFamily,
      supportLevel,
      verificationStatus,
      capabilities,
      missingRequired,
      evidence: evidence.slice(0, 24),
    };
  }

  /** Bản rút gọn để lưu vào phiên học / gửi trong event (không có lý do dài). */
  function summary(compat) {
    if (!compat) return null;
    return {
      pageState: compat.pageState,
      examFamily: compat.examFamily,
      section: compat.section,
      layoutFamily: compat.layoutFamily,
      supportLevel: compat.supportLevel,
      verificationStatus: compat.verificationStatus,
      capabilitiesOff: Object.entries(compat.capabilities || {})
        .filter(([, v]) => !v.available)
        .map(([k]) => k),
      missingRequired: (compat.missingRequired || []).slice(0, 20),
    };
  }

  function can(compat, cap) {
    if (!compat || !compat.capabilities) return true; // không có thông tin (bản cũ) → giữ hành vi cũ
    const c = compat.capabilities[cap];
    return c ? !!c.available : false;
  }

  /** Suy ra phân loại từ dữ liệu phiên đã lưu (dùng cho migration v0.1.x → v0.2.0). */
  function classifyStoredSession(s) {
    if (!s || s.kind === 'PERSONAL') return null;
    const { family, section } = examFamilyFrom(s.testTitle || '');
    const det = { pageType: s.kind === 'REVIEW' ? PT.REVIEW : s.kind === 'VISIT' ? PT.EXAM_V2 : s.mode === 'FULL' ? PT.EXAM_FULL : PT.EXAM_PRACTICE, layout: s.layout || '' };
    const layoutFamily = layoutFamilyOf(det, family, section);
    const supportLevel =
      layoutFamily === LayoutFamily.TOEIC_DEFAULT
        ? SupportLevel.SUPPORTED
        : layoutFamily === LayoutFamily.TOEIC_V2 || layoutFamily === LayoutFamily.DEFAULT_UNKNOWN_EXAM
          ? SupportLevel.LIMITED_SUPPORT
          : SupportLevel.UNVERIFIED;
    return { examFamily: family, section, layoutFamily, supportLevel, source: 'migration' };
  }

  /** Nhãn tiếng Việt cho giao diện. */
  const LABELS = Object.freeze({
    supportLevel: {
      SUPPORTED: 'Hỗ trợ đầy đủ',
      LIMITED_SUPPORT: 'Hỗ trợ một phần',
      UNVERIFIED: 'Chưa xác minh',
      NOT_APPLICABLE: 'Không áp dụng',
    },
    supportHint: {
      SUPPORTED: 'Bố cục trang khớp với khảo sát DOM Phase 1 (TOEIC, layout mặc định).',
      LIMITED_SUPPORT: 'Bố cục chưa được khảo sát đầy đủ — LAC chỉ dùng các chức năng chắc chắn đúng.',
      UNVERIFIED: 'Dạng đề này chưa được khảo sát — LAC chỉ đo thời gian, không đếm câu và không đọc số liệu kết quả.',
      NOT_APPLICABLE: '',
    },
    pageState: {
      TEST_LIST: 'Danh sách đề',
      TEST_INFO: 'Thông tin đề',
      PRACTICE_EXAM: 'Đang luyện tập',
      FULL_EXAM: 'Đang làm full test',
      RESULT: 'Trang kết quả',
      REVIEW: 'Trang chữa đề',
      ANALYTICS: 'Thống kê',
      LOGIN_REQUIRED: 'Cần đăng nhập',
      ERROR: 'Trang lỗi',
      UNKNOWN: 'Chưa nhận diện được',
    },
    examFamily: { TOEIC: 'TOEIC', IELTS: 'IELTS', OTHER: 'Đề khác', UNKNOWN: 'Chưa rõ loại đề' },
    verification: { VERIFIED: 'đủ dấu hiệu', PARTIAL: 'thiếu một phần', UNVERIFIED: 'chưa xác minh' },
  });

  const Compatibility = {
    LABELS,
    PageState,
    SupportLevel,
    Verification,
    ExamFamily,
    LayoutFamily,
    CAPABILITIES,
    assess,
    summary,
    can,
    examFamilyFrom,
    classifyStoredSession,
  };
  LAC.Compatibility = Compatibility;
  if (typeof module !== 'undefined' && module.exports) module.exports = Compatibility;
})(typeof globalThis !== 'undefined' ? globalThis : self);
