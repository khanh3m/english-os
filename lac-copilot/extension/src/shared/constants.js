/*
 * LAC AI Copilot — constants.js
 * Hằng số dùng chung cho content script, service worker và side panel.
 * Mỗi file shared đăng ký vào namespace globalThis.LAC và xuất CommonJS khi chạy trong Node (kiểm thử).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  const EXTENSION_VERSION = '0.5.0';
  /** Phiên bản schema dữ liệu (event, session, export). Tăng MAJOR khi đổi không tương thích.
   *  1.3.0 (Phase 6B WP1): mở rộng Knowledge (10 loại, senseKey, context, origin, provenance, reviewState, learningStatus, srs)
   *  + nhật ký ôn chỉ-thêm (reviewLog). Đọc được mọi dữ liệu 1.0–1.2 (migration bổ sung mặc định, không xoá trường nào). */
  const SCHEMA_VERSION = '1.3.0';

  const PageType = Object.freeze({
    HOME: 'HOME',
    TEST_LIST: 'TEST_LIST',
    TEST_INFO: 'TEST_INFO',
    EXAM_PRACTICE: 'EXAM_PRACTICE',
    EXAM_FULL: 'EXAM_FULL',
    EXAM_V2: 'EXAM_V2', // layout=toeic-v2: chỉ nhận diện trang, KHÔNG giả định đã bắt đầu thi
    EXAM_RETAKE: 'EXAM_RETAKE',
    RESULT: 'RESULT',
    REVIEW: 'REVIEW',
    REVIEW_EMBED: 'REVIEW_EMBED',
    ANALYTICS: 'ANALYTICS',
    ACCOUNT: 'ACCOUNT',
    AUTH: 'AUTH',
    ERROR: 'ERROR',
    UNKNOWN: 'UNKNOWN',
    NOT_STUDY4: 'NOT_STUDY4',
  });

  const EXAM_PAGE_TYPES = Object.freeze([PageType.EXAM_PRACTICE, PageType.EXAM_FULL]);
  const LEARNING_PAGE_TYPES = Object.freeze([
    PageType.EXAM_PRACTICE,
    PageType.EXAM_FULL,
    PageType.EXAM_V2,
    PageType.RESULT,
    PageType.REVIEW,
  ]);

  const EventType = Object.freeze({
    // --- phát từ content script ---
    PAGE_ENTERED: 'PAGE_ENTERED',
    PAGE_LEFT: 'PAGE_LEFT',
    PAGE_HIDDEN: 'PAGE_HIDDEN',
    PAGE_VISIBLE: 'PAGE_VISIBLE',
    HEARTBEAT: 'HEARTBEAT', // không lưu vào hàng đợi, chỉ cập nhật snapshot phiên
    PART_CHANGED: 'PART_CHANGED',
    QUESTION_ANSWERED: 'QUESTION_ANSWERED',
    QUESTION_MARKED: 'QUESTION_MARKED',
    QUESTION_UNMARKED: 'QUESTION_UNMARKED',
    PROGRESS_RECOUNTED: 'PROGRESS_RECOUNTED',
    AUDIO_PLAY: 'AUDIO_PLAY',
    AUDIO_PAUSE: 'AUDIO_PAUSE',
    AUDIO_ENDED: 'AUDIO_ENDED',
    STUDY4_RESTORE_CLICKED: 'STUDY4_RESTORE_CLICKED',
    SUBMIT_INTENT: 'SUBMIT_INTENT',
    SUBMIT_DIALOG_OPENED: 'SUBMIT_DIALOG_OPENED',
    SUBMIT_CANCELED: 'SUBMIT_CANCELED',
    SUBMIT_NAVIGATION: 'SUBMIT_NAVIGATION',
    QUESTION_REVIEWED: 'QUESTION_REVIEWED',
    // --- sinh ở service worker ---
    SESSION_STARTED: 'SESSION_STARTED',
    SESSION_RESUMED: 'SESSION_RESUMED',
    SESSION_INTERRUPTED: 'SESSION_INTERRUPTED',
    EXAM_SUBMITTED: 'EXAM_SUBMITTED',
    RESULT_VIEWED: 'RESULT_VIEWED',
    RESULT_OBSERVED: 'RESULT_OBSERVED',
    RESULT_PARSED: 'RESULT_PARSED',
    REVIEW_STARTED: 'REVIEW_STARTED',
    REVIEW_STATUS_PARSED: 'REVIEW_STATUS_PARSED',
    // --- sinh từ side panel (hành động người dùng) ---
    NOTE_SAVED: 'NOTE_SAVED',
    REVIEW_ITEM_SAVED: 'REVIEW_ITEM_SAVED',
    KNOWLEDGE_SAVED: 'KNOWLEDGE_SAVED',
    KNOWLEDGE_DELETED: 'KNOWLEDGE_DELETED',
    RESULT_MANUAL_ENTRY: 'RESULT_MANUAL_ENTRY',
    SESSION_TEST_DATA_FLAGGED: 'SESSION_TEST_DATA_FLAGGED',
  });

  /** Event chỉ cập nhật trạng thái, không ghi vào EventQueue. */
  const EPHEMERAL_EVENTS = Object.freeze([EventType.HEARTBEAT]);

  const SessionKind = Object.freeze({ EXAM: 'EXAM', REVIEW: 'REVIEW', VISIT: 'VISIT', PERSONAL: 'PERSONAL' });

  const SessionStatus = Object.freeze({
    ACTIVE: 'ACTIVE',
    SUBMIT_PENDING: 'SUBMIT_PENDING',
    COMPLETED: 'COMPLETED',
    INTERRUPTED: 'INTERRUPTED',
    ENDED: 'ENDED', // phiên REVIEW/VISIT kết thúc bình thường
  });

  const StartKind = Object.freeze({
    NEW: 'NEW',
    RELOAD: 'RELOAD',
    BACK_FORWARD: 'BACK_FORWARD',
    BFCACHE: 'BFCACHE',
    RESTORED_STATE: 'RESTORED_STATE', // trang mở ra đã có sẵn đáp án (khôi phục của STUDY4/trình duyệt)
  });

  const SubmitOutcome = Object.freeze({
    PENDING: 'pending',
    DIALOG_OPEN: 'dialog_open',
    CANCELED: 'canceled',
    NAVIGATED: 'navigated',
    CONFIRMED: 'confirmed',
    UNRESOLVED: 'unresolved',
  });

  const SyncStatus = Object.freeze({
    PENDING: 'pending',
    INFLIGHT: 'inflight',
    SYNCED: 'synced',
    FAILED: 'failed',
    DEAD: 'dead',
  });

  /** Trạng thái của từng trường dữ liệu: không bao giờ dùng 0 thay cho "không biết". */
  const FieldStatus = Object.freeze({
    VERIFIED: 'verified', // đọc trực tiếp từ selector đã xác minh
    DERIVED: 'derived', // tính từ các trường verified
    MISSING: 'missing', // selector không tìm thấy dữ liệu
    UNVERIFIED: 'unverified', // selector chưa được xác minh trên STUDY4 thật
    MANUAL: 'manual', // người dùng tự nhập
    NOT_COLLECTED: 'not_collected', // tính năng thu thập đang tắt
    UNDEFINED: 'undefined', // phép tính không xác định (ví dụ chia cho 0)
  });

  const ErrorCategory = Object.freeze([
    { id: 'VOCABULARY', label: 'Từ vựng' },
    { id: 'GRAMMAR', label: 'Ngữ pháp' },
    { id: 'PARAPHRASE', label: 'Paraphrase' },
    { id: 'TRAP', label: 'Bẫy đáp án' },
    { id: 'LISTENING_MISS', label: 'Nghe sót' },
    { id: 'READING_MISS', label: 'Đọc sót / hiểu sai' },
    { id: 'TIME_PRESSURE', label: 'Thiếu thời gian' },
    { id: 'CARELESS', label: 'Bất cẩn' },
    { id: 'GUESS', label: 'Đoán' },
    { id: 'OTHER', label: 'Khác' },
  ]);

  const KnowledgeType = Object.freeze([
    { id: 'vocabulary', label: 'Từ vựng' },
    { id: 'grammar', label: 'Ngữ pháp' },
    { id: 'collocation', label: 'Collocation' },
    { id: 'paraphrase', label: 'Paraphrase' },
    { id: 'tip', label: 'Mẹo' },
    { id: 'errorPattern', label: 'Lỗi sai cần ôn tập' },
    { id: 'personalNote', label: 'Ghi chú cá nhân' }, // v0.2.0
  ]);

  /**
   * Schema 1.3.0 (WP1): 10 giá trị `type` lưu trữ thuộc 9 nhóm hiển thị (Architecture §2.1).
   * `KnowledgeType` ở trên GIỮ NGUYÊN 7 loại vì form side panel hiện tại (chưa đổi UI ở WP1) chỉ có trường cho 7 loại này;
   * `KnowledgeTypes` là danh sách đầy đủ dùng để KIỂM TRA dữ liệu (lưu, nhập, đồng bộ). Không bao giờ tự đổi paraphrase → vocabulary.
   */
  const KnowledgeTypes = Object.freeze([
    { id: 'vocabulary', group: 'vocabulary', label: 'Từ vựng', since: '1.0.0' },
    { id: 'paraphrase', group: 'vocabulary', label: 'Paraphrase', since: '1.0.0' },
    { id: 'grammar', group: 'grammar', label: 'Ngữ pháp', since: '1.0.0' },
    { id: 'collocation', group: 'collocation', label: 'Collocation', since: '1.0.0' },
    { id: 'phrasalVerb', group: 'phrasalVerb', label: 'Phrasal verb', since: '1.3.0' },
    { id: 'idiom', group: 'idiom', label: 'Idiom', since: '1.3.0' },
    { id: 'tip', group: 'tip', label: 'Mẹo TOEIC', since: '1.0.0' },
    { id: 'errorPattern', group: 'errorPattern', label: 'Lỗi thường gặp', since: '1.0.0' },
    { id: 'personalNote', group: 'personalNote', label: 'Ghi chú cá nhân', since: '1.0.0' },
    { id: 'insight', group: 'insight', label: 'Nhận xét học tập', since: '1.3.0' },
  ]);
  /** 9 nhóm hiển thị đã duyệt (WP-UX V2). Nhóm "Từ vựng" gồm 2 enum: vocabulary + paraphrase. */
  const KnowledgeGroups = Object.freeze([
    { id: 'vocabulary', label: 'Từ vựng', types: ['vocabulary', 'paraphrase'] },
    { id: 'grammar', label: 'Ngữ pháp', types: ['grammar'] },
    { id: 'collocation', label: 'Collocation', types: ['collocation'] },
    { id: 'phrasalVerb', label: 'Phrasal verb', types: ['phrasalVerb'] },
    { id: 'idiom', label: 'Idiom', types: ['idiom'] },
    { id: 'tip', label: 'Mẹo TOEIC', types: ['tip'] },
    { id: 'errorPattern', label: 'Lỗi thường gặp', types: ['errorPattern'] },
    { id: 'personalNote', label: 'Ghi chú cá nhân', types: ['personalNote'] },
    { id: 'insight', label: 'Nhận xét học tập', types: ['insight'] },
  ]);
  /** Loại chỉ có từ schema 1.3.0 — không bao giờ gửi xuống/ghi bởi client ≤ 1.2. */
  const KNOWLEDGE_TYPES_V13 = Object.freeze(['phrasalVerb', 'idiom', 'insight']);
  /** origin: 'ai' ĐỂ DÀNH cho 6D, chưa chấp nhận. */
  const KnowledgeOrigin = Object.freeze(['user', 'rules', 'import']);
  /** reviewState: chỉ 'confirmed' được nằm trong store knowledge, được đồng bộ và xuất. draft/rejected chỉ trên máy. */
  const ReviewState = Object.freeze({ CONFIRMED: 'confirmed', DRAFT: 'draft', REJECTED: 'rejected' });
  /** Trạng thái học (lưu). "Chờ bổ sung" KHÔNG phải giá trị lưu: dẫn xuất từ nội dung (KnowledgeModel.reviewReadiness). */
  const LearningStatus = Object.freeze(['new', 'learning', 'reviewing', 'mastered', 'archived']);
  /** Mức tự đánh giá khi ôn: Chưa nhớ / Hơi nhớ / Nhớ rồi. */
  const ReviewGrade = Object.freeze(['again', 'hard', 'good']);
  /** context.sourceKind: KHÔNG có giá trị nào cho nội dung STUDY4 tự động (Q2). */
  const ContextSourceKind = Object.freeze(['own_sentence', 'user_typed', 'none']);
  /** Giới hạn dữ liệu Knowledge 1.3 (đồng bộ với DB 0011 — kiểm bằng test hợp đồng). */
  const KnowledgeLimits = Object.freeze({
    titleMax: 200,
    senseKeyMax: 40,
    fieldsMaxKeys: 20,
    fieldValueMax: 1000,
    noteMax: 3000,
    tagsMax: 10,
    tagMax: 40,
    contextTextMax: 500,
    ruleIdMax: 60,
    generatorVersionMax: 20,
    entriesPerUserMax: 20000,
    reviewEntriesPerItemMax: 10000,
    /** Trần khoảng ôn SRS (ngày) — đồng nhất với eos.srs_replay (0011). 3650 = 10 năm; chống tràn số / dueAt vô nghĩa (F-02). */
    maxIntervalDays: 3650,
    draftsPerRunMax: 20,
  });

  /** WP8c: ô nhập của màn Gợi ý (ký tự). Số bản nháp tối đa mỗi lần tìm = KnowledgeLimits.draftsPerRunMax. */
  const SUGGEST_TEXT_MAX = 4000;

  const MasteryLevel = Object.freeze([
    { level: 0, id: 'new', label: 'Mới gặp' },
    { level: 1, id: 'seen', label: 'Đã xem' },
    { level: 2, id: 'learning', label: 'Đang làm quen' },
    { level: 3, id: 'familiar', label: 'Khá quen' },
    { level: 4, id: 'confident', label: 'Tự tin' },
    { level: 5, id: 'mastered', label: 'Vững vàng' },
  ]);

  const MascotState = Object.freeze({
    IDLE: 'idle',
    FOCUS: 'focus',
    THINKING: 'thinking',
    CELEBRATE: 'celebrate',
    RELAX: 'relax',
    TEACHER: 'teacher',
  });

  /** Kết quả do Claude nộp thử khi khảo sát Phase 1 — luôn gắn testData, không đưa vào phân tích năng lực. */
  const KNOWN_TEST_DATA_RESULT_IDS = Object.freeze(['39997781']);

  const Msg = Object.freeze({
    HELLO: 'LAC_HELLO',
    EVENTS: 'LAC_EVENTS',
    TAB_STATE: 'LAC_TAB_STATE',
    OPEN_SIDE_PANEL: 'LAC_OPEN_SIDE_PANEL',
    GET_TAB_VIEW: 'LAC_GET_TAB_VIEW',
    GET_OVERVIEW: 'LAC_GET_OVERVIEW',
    SAVE_NOTE: 'LAC_SAVE_NOTE',
    SAVE_REVIEW_ITEM: 'LAC_SAVE_REVIEW_ITEM',
    SAVE_KNOWLEDGE: 'LAC_SAVE_KNOWLEDGE',
    DELETE_KNOWLEDGE: 'LAC_DELETE_KNOWLEDGE',
    LIST_KNOWLEDGE: 'LAC_LIST_KNOWLEDGE',
    // ── WP2/WP3 (Track A, contract C-09)
    KNOWLEDGE_CHECK_DUPLICATE: 'LAC_KNOWLEDGE_CHECK_DUPLICATE',
    KNOWLEDGE_MERGE_PREVIEW: 'LAC_KNOWLEDGE_MERGE_PREVIEW',
    KNOWLEDGE_MERGE: 'LAC_KNOWLEDGE_MERGE',
    KNOWLEDGE_SET_STATUS: 'LAC_KNOWLEDGE_SET_STATUS', // WP3: Đánh dấu đã thuộc / Lưu trữ / Bỏ lưu trữ (mục nhật ký status_set)
    SAVE_MANUAL_RESULT: 'LAC_SAVE_MANUAL_RESULT',
    FLAG_TEST_DATA: 'LAC_FLAG_TEST_DATA',
    CONFIRM_RESULT_LINK: 'LAC_CONFIRM_RESULT_LINK',
    EXPORT: 'LAC_EXPORT',
    IMPORT: 'LAC_IMPORT',
    CLEAR_ALL: 'LAC_CLEAR_ALL',
    GET_DIAGNOSTICS: 'LAC_GET_DIAGNOSTICS',
    RUN_HEALTH_CHECK: 'LAC_RUN_HEALTH_CHECK',
    SYNC_NOW: 'LAC_SYNC_NOW',
    STATE_CHANGED: 'LAC_STATE_CHANGED',
    MASCOT_COMMAND: 'LAC_MASCOT_COMMAND',
    PING: 'LAC_PING',
    GET_SETTINGS: 'LAC_GET_SETTINGS',
    UPDATE_SETTINGS: 'LAC_UPDATE_SETTINGS',
    VALIDATE_DATA: 'LAC_VALIDATE_DATA', // v0.2.0: kiểm tra dữ liệu cục bộ theo DATA_SCHEMA (chỉ đọc)
    // v0.3.0 — đồng bộ đám mây (chỉ trang extension; mọi yêu cầu mạng chạy trong service worker).
    CLOUD_STATUS: 'LAC_CLOUD_STATUS',
    CLOUD_CONFIGURE: 'LAC_CLOUD_CONFIGURE',
    CLOUD_REQUEST_OTP: 'LAC_CLOUD_REQUEST_OTP',
    CLOUD_VERIFY_OTP: 'LAC_CLOUD_VERIFY_OTP',
    CLOUD_SIGN_OUT: 'LAC_CLOUD_SIGN_OUT',
    CLOUD_SET_CONSENT: 'LAC_CLOUD_SET_CONSENT',
    CLOUD_SET_OPTIONS: 'LAC_CLOUD_SET_OPTIONS',
    CLOUD_SYNC_NOW: 'LAC_CLOUD_SYNC_NOW',
    CLOUD_DEVICES: 'LAC_CLOUD_DEVICES',
    CLOUD_REVOKE_DEVICE: 'LAC_CLOUD_REVOKE_DEVICE',
    CLOUD_CONFLICTS: 'LAC_CLOUD_CONFLICTS',
    CLOUD_RESOLVE_CONFLICT: 'LAC_CLOUD_RESOLVE_CONFLICT',
    CLOUD_RETRY_DEAD: 'LAC_CLOUD_RETRY_DEAD',
    CLOUD_DELETE_SERVER_ALL: 'LAC_CLOUD_DELETE_SERVER_ALL',
    CLOUD_EXPORT_START: 'LAC_CLOUD_EXPORT_START',
    CLOUD_EXPORT_GET: 'LAC_CLOUD_EXPORT_GET',
    CLOUD_EXPORT_CLEAR: 'LAC_CLOUD_EXPORT_CLEAR',
    CLOUD_DISMISS_NOTICE: 'LAC_CLOUD_DISMISS_NOTICE',
    // ── WP4 (Track B, contract C-09): xoá kiến thức theo nhóm + xuất CSV; xoá trên máy chủ theo bộ lọc (CLOUD_*).
    PRIVACY_DELETE_KNOWLEDGE: 'LAC_PRIVACY_DELETE_KNOWLEDGE',
    EXPORT_CSV: 'LAC_EXPORT_CSV',
    CLOUD_DELETE_SERVER_KNOWLEDGE: 'LAC_CLOUD_DELETE_SERVER_KNOWLEDGE',
    // ── WP5 (Phase 6C): Smart Review — chỉ trang extension (side panel). Ghi duy nhất qua REVIEW_RECORD (nhật ký chỉ-thêm, idempotent).
    // WP8c (E0): gợi ý theo luật, chạy trên máy. Chỉ trang extension được gọi; bản nháp không rời máy.
    SUGGEST_RUN: 'LAC_SUGGEST_RUN', // { text, replace } — text KHÔNG được lưu
    SUGGEST_LIST: 'LAC_SUGGEST_LIST',
    SUGGEST_EDIT: 'LAC_SUGGEST_EDIT', // { draftId, title, meaningVi, senseKey, … }
    SUGGEST_ACCEPT: 'LAC_SUGGEST_ACCEPT', // { draftIds }
    SUGGEST_REJECT: 'LAC_SUGGEST_REJECT', // { draftId }
    REVIEW_OVERVIEW: 'LAC_REVIEW_OVERVIEW',
    REVIEW_START: 'LAC_REVIEW_START',
    REVIEW_CARDS: 'LAC_REVIEW_CARDS',
    REVIEW_RECORD: 'LAC_REVIEW_RECORD',
    // ── WP6 (Phase 6C): Session Learning Summary — chỉ trang extension. Đọc tổng kết (tính lại từ dữ liệu gốc) + đánh dấu đã xem.
    SUMMARY_LIST: 'LAC_SUMMARY_LIST',
    SUMMARY_GET: 'LAC_SUMMARY_GET',
    SUMMARY_ACK: 'LAC_SUMMARY_ACK',
  });

  /** WP3 (Track A): khoá cờ trong chrome.storage.session — lệnh bàn phím "quick-capture" yêu cầu side panel mở "Lưu nhanh". */
  const QUICK_CAPTURE_FLAG = 'lac.quickCaptureRequestedAt';

  const DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    consentGiven: false, // theo dõi chỉ bắt đầu sau khi người dùng đồng ý ở Side Panel
    trackingPaused: false,
    theme: 'auto', // auto | light | dark
    mascot: {
      enabled: true,
      examBehavior: 'collapsed', // collapsed | hidden | normal
      collapsed: false,
      position: null, // {xPct, yPct}
      motion: 'auto', // auto | on | off
    },
    time: {
      interactionWindowSec: 30,
      quietGraceSec: 300, // khoảng lặng ≤ 5 phút vẫn được tính vào "ước tính tập trung" (đọc bài)
      heartbeatSec: 20,
    },
    features: {
      // Thu thập dữ liệu từ trang kết quả/chữa đề: chưa xác nhận quyền theo điều khoản STUDY4 → TẮT mặc định
      collectResultSummary: false,
      collectTagStats: false,
      collectReviewStatus: false,
      aiAssist: false, // chưa có trong v0.1, không thể bật
    },
    sync: { adapter: 'local-only' },
    hideAiFeatures: false, // WP3 (contract C-08): ẩn đoán loại / gợi ý "có thể liên quan" trong kho; WP8c: ẩn và khoá màn Gợi ý
    sessionSummaryNotice: true, // WP6 (contract C-08, UX §2.9): chấm nhỏ trên tab "Bây giờ" khi có tổng kết phiên mới; không popup
  });

  const Constants = {
    EXTENSION_VERSION,
    SCHEMA_VERSION,
    PageType,
    EXAM_PAGE_TYPES,
    LEARNING_PAGE_TYPES,
    EventType,
    EPHEMERAL_EVENTS,
    SessionKind,
    SessionStatus,
    StartKind,
    SubmitOutcome,
    SyncStatus,
    FieldStatus,
    ErrorCategory,
    KnowledgeType,
    KnowledgeTypes,
    KnowledgeGroups,
    KNOWLEDGE_TYPES_V13,
    KnowledgeOrigin,
    ReviewState,
    LearningStatus,
    ReviewGrade,
    ContextSourceKind,
    KnowledgeLimits,
    SUGGEST_TEXT_MAX,
    MasteryLevel,
    MascotState,
    KNOWN_TEST_DATA_RESULT_IDS,
    Msg,
    DEFAULT_SETTINGS,
    QUICK_CAPTURE_FLAG,
  };

  LAC.Constants = Constants;
  if (typeof module !== 'undefined' && module.exports) module.exports = Constants;
})(typeof globalThis !== 'undefined' ? globalThis : self);
