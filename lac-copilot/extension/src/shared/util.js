/*
 * LAC AI Copilot — util.js
 * Tiện ích thuần (không phụ thuộc DOM/Chrome): UUID, parse số liệu hiển thị, mutex, deep merge.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  function uuid() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const b = new Uint8Array(16);
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isUuid = (s) => typeof s === 'string' && UUID_RE.test(s);

  const normSpace = (s) => (s == null ? '' : String(s).replace(/\s+/g, ' ').trim());

  /** "12" → 12; "" / "abc" / null → null (KHÔNG trả 0 khi không đọc được). */
  function parseIntSafe(text) {
    const t = normSpace(text);
    return /^\d+$/.test(t) ? Number(t) : null;
  }

  /** "33.3%" / "33,3 %" → 33.3; không đọc được → null. */
  function parsePercent(text) {
    const t = normSpace(text).replace(',', '.');
    const m = t.match(/^(-?\d+(?:\.\d+)?)\s*%$/);
    return m ? Number(m[1]) : null;
  }

  /** "1/6" → {num:1, den:6}; sai định dạng → null. */
  function parseRatio(text) {
    const m = normSpace(text).match(/^(\d+)\s*\/\s*(\d+)$/);
    return m ? { num: Number(m[1]), den: Number(m[2]) } : null;
  }

  /** "0:01:23" → 83; "12:05" → 725; sai định dạng → null. */
  function parseDurationToSec(text) {
    const t = normSpace(text);
    if (!/^\d+(?::\d{1,2}){1,2}$/.test(t)) return null;
    const parts = t.split(':').map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }

  /** "TOEIC LR Collection 1 Test 1 - STUDY4" → "TOEIC LR Collection 1 Test 1". Bỏ tiền tố "Kết quả thi:"… */
  function cleanTestTitle(title) {
    let t = normSpace(title).replace(/\s*[-|–]\s*STUDY4\s*$/i, '');
    t = t.replace(/^(Kết quả thi|Kết quả luyện tập|Đáp án chi tiết)\s*:\s*/i, '');
    return t.slice(0, 160) || null;
  }

  /** Thay mọi dãy số trong path bằng placeholder (dùng cho chẩn đoán, không lộ ID). */
  function maskPath(path) {
    return String(path || '').replace(/\d+/g, '{n}');
  }

  const round = (n, d = 2) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

  function deepMerge(base, patch) {
    if (!isPlainObject(base)) return patch === undefined ? base : patch;
    const out = { ...base };
    if (!isPlainObject(patch)) return out;
    for (const [k, v] of Object.entries(patch)) {
      out[k] = isPlainObject(v) && isPlainObject(base[k]) ? deepMerge(base[k], v) : v;
    }
    return out;
  }

  function deepClone(v) {
    return v == null ? v : JSON.parse(JSON.stringify(v));
  }

  /** Mutex dựa trên chuỗi promise: tuần tự hoá các tác vụ đọc-sửa-ghi trong service worker. */
  function createMutex() {
    let tail = Promise.resolve();
    return function runExclusive(fn) {
      const run = tail.then(() => fn());
      tail = run.catch(() => {});
      return run;
    };
  }

  function debounce(fn, ms) {
    let t = null;
    const d = (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
    d.flush = (...args) => {
      clearTimeout(t);
      fn(...args);
    };
    d.cancel = () => clearTimeout(t);
    return d;
  }

  function throttle(fn, ms) {
    let last = 0;
    return (...args) => {
      const n = Date.now();
      if (n - last >= ms) {
        last = n;
        fn(...args);
      }
    };
  }

  function todayKey(ts = Date.now()) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatDuration(ms) {
    if (ms == null || !Number.isFinite(ms)) return '—';
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h} giờ ${String(m).padStart(2, '0')} phút` : `${m} phút ${String(sec).padStart(2, '0')} giây`;
  }

  /**
   * v0.3.1 (QA-02) — làm sạch chuỗi chẩn đoán (thông báo lỗi, lý do từ chối) TRƯỚC khi lưu/hiển thị.
   * Che: token (Bearer, JWT, cặp khoá=giá trị như access_token/refresh_token/otp/apikey/password), khoá Supabase sb_…,
   * email (kể cả dạng mã hoá %40), URL, dãy số ≥ 5 chữ số (mã OTP 6 số, resultId…), chuỗi mờ ≥ 32 ký tự (trừ UUID).
   * Giữ: mã lỗi kỹ thuật (event_conflict, invalid_field:x, HTTP 401, tên lỗi), UUID (định danh kỹ thuật, không phải danh tính).
   * Idempotent: làm sạch lại kết quả đã làm sạch không đổi gì → dùng được để làm sạch dữ liệu chẩn đoán cũ.
   */
  const UUID_ANY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const SCRUB_RULES = [
    [/\bBearer\s+[^\s,;"'<>]+/gi, 'Bearer <token>'],
    [/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*/g, '<jwt>'],
    [/\bsb_(?:publishable|secret)_[A-Za-z0-9_-]+/gi, '<key>'],
    [
      /\b(access_token|refresh_token|id_token|provider_token|provider_refresh_token|token_hash|token|otp|apikey|api_key|password|passwd|secret|authorization)(["']?\s*[:=]\s*["']?)(?!<|Bearer\s+<)[^\s,;&"'}<>]+/gi,
      '$1$2<redacted>',
    ],
    [/[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gi, '<email>'],
    [/\b(?:https?|chrome-extension):\/\/\S+/gi, '<url>'],
    [/\b\d{5,}\b/g, '<n>'],
    [/[A-Za-z0-9_-]{32,}/g, (m) => (UUID_ANY.test(m) ? m : '<opaque>')],
  ];
  function scrubSensitive(input, maxLen = 300) {
    let s = String(input == null ? '' : input).slice(0, 4000);
    for (const [re, rep] of SCRUB_RULES) s = s.replace(re, rep);
    return s.slice(0, maxLen);
  }

  const Util = {
    uuid,
    isUuid,
    normSpace,
    parseIntSafe,
    parsePercent,
    parseRatio,
    parseDurationToSec,
    cleanTestTitle,
    maskPath,
    round,
    clamp,
    isPlainObject,
    deepMerge,
    deepClone,
    createMutex,
    debounce,
    throttle,
    todayKey,
    formatDuration,
    scrubSensitive,
  };

  LAC.Util = Util;
  if (typeof module !== 'undefined' && module.exports) module.exports = Util;
})(typeof globalThis !== 'undefined' ? globalThis : self);
