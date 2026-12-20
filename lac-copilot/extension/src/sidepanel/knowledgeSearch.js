/*
 * LAC AI Copilot — WP3 (Track A): tìm & lọc kho kiến thức, chạy CỤC BỘ trong side panel (không gửi gì ra ngoài).
 *
 *   • Tìm theo TIỀN TỐ từng từ, không phân biệt hoa thường, BỎ DẤU tiếng Việt ("nghia" khớp "nghĩa", "dia chi" khớp "địa chỉ"),
 *     trên tiêu đề, nghĩa phân biệt (senseKey), mọi trường, ghi chú, thẻ, ví dụ của bạn (context.text).
 *   • Lọc nâng cao: nhóm (9 nhóm UI), trạng thái học (dẫn xuất KM.displayStatus), mức 0–5, nguồn (origin), thẻ, đề (source.testId),
 *     khoảng ngày tạo; lọc nhanh: đến hạn hôm nay, mới tuần này, lỗi sai của tôi.
 *   • Sắp xếp: mới nhất, đến hạn, A–Z, mức thấp nhất.
 *   • Chỉ mục gấp chữ (folded) được đệm theo (knowledgeId, updatedAt) → 1.000 mục lọc < 100 ms (K5, đo trong test).
 * Hàm thuần: nhận mảng bản ghi, trả mảng mới; không sửa bản ghi.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const KM = LAC.KnowledgeModel || (typeof require !== 'undefined' ? require('../shared/knowledgeModel.js') : null);
  const C = LAC.Constants || (typeof require !== 'undefined' ? require('../shared/constants.js') : null);

  const DAY = 86400000;

  /** Gấp chữ: chữ thường, bỏ dấu (NFD + bỏ dấu kết hợp), đ → d. */
  function fold(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }
  const words = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  const cache = new Map(); // knowledgeId → { u: updatedAt, hay: ' từ1 từ2 …' }
  function haystack(k) {
    const id = k.knowledgeId;
    const c = id ? cache.get(id) : null;
    if (c && c.u === k.updatedAt) return c.hay;
    const parts = [k.title, k.senseKey, k.note, ...(k.tags || []), ...Object.values(k.fields || {}), k.context && k.context.text];
    const hay = ' ' + words(parts.filter((x) => typeof x === 'string').join(' ')).join(' ') + ' ';
    if (id) cache.set(id, { u: k.updatedAt, hay });
    return hay;
  }
  /** Mọi từ của truy vấn phải là tiền tố của ít nhất một từ trong mục. Truy vấn rỗng → khớp. */
  function matchesQuery(k, q) {
    const ws = words(q);
    if (!ws.length) return true;
    const hay = haystack(k);
    return ws.every((w) => hay.includes(' ' + w));
  }

  /** Mốc 00:00 giờ máy của ngày chứa ts. */
  const startOfDay = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const dateStart = (v) => (v ? new Date(v + 'T00:00:00').getTime() : null); // 'YYYY-MM-DD' → ms (giờ máy)

  const EMPTY = Object.freeze({ q: '', groups: [], statuses: [], levelMin: 0, levelMax: 5, origins: [], tag: '', testId: '', from: '', to: '', quick: '', sort: 'newest' });
  const SORTS = ['newest', 'due', 'az', 'level'];
  const QUICK = ['', 'due_today', 'new_week', 'my_errors'];

  /** Chuẩn hoá bộ lọc (giá trị lạ → mặc định) — an toàn khi đọc lại bộ lọc đã lưu. */
  function normalizeFilter(f) {
    const x = { ...EMPTY, ...(f && typeof f === 'object' ? f : {}) };
    const list = (v, ok) => (Array.isArray(v) ? [...new Set(v.filter((s) => typeof s === 'string' && ok(s)))] : []);
    const groupIds = (C.KnowledgeGroups || []).map((g) => g.id);
    const statuses = [...C.LearningStatus, 'incomplete', 'note'];
    const lv = (v, d) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 5 ? Number(v) : d);
    const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
    return {
      q: typeof x.q === 'string' ? x.q.slice(0, 200) : '',
      groups: list(x.groups, (g) => groupIds.includes(g)),
      statuses: list(x.statuses, (s) => statuses.includes(s)),
      levelMin: Math.min(lv(x.levelMin, 0), lv(x.levelMax, 5)),
      levelMax: Math.max(lv(x.levelMin, 0), lv(x.levelMax, 5)),
      origins: list(x.origins, (o) => C.KnowledgeOrigin.includes(o)),
      tag: typeof x.tag === 'string' ? x.tag.slice(0, 40) : '',
      testId: typeof x.testId === 'string' ? x.testId.slice(0, 40) : '',
      from: date(x.from),
      to: date(x.to),
      quick: QUICK.includes(x.quick) ? x.quick : '',
      sort: SORTS.includes(x.sort) ? x.sort : 'newest',
    };
  }
  /** Số điều kiện lọc nâng cao đang bật (không tính từ khoá, sắp xếp). */
  function activeCount(f) {
    const n = normalizeFilter(f);
    return n.groups.length + n.statuses.length + (n.levelMin > 0 || n.levelMax < 5 ? 1 : 0) + n.origins.length + (n.tag ? 1 : 0) + (n.testId ? 1 : 0) + (n.from || n.to ? 1 : 0) + (n.quick ? 1 : 0);
  }

  const level = (k) => (k.mastery && Number.isFinite(k.mastery.level) ? k.mastery.level : 0);
  const dueAt = (k) => (k.srs && Number.isFinite(k.srs.dueAt) ? k.srs.dueAt : null);

  /**
   * Lọc + sắp xếp. `now` (ms) dùng cho lọc nhanh. Trả mảng mới.
   * Mục "đến hạn hôm nay": có dueAt ≤ cuối ngày hôm nay và đang ở trạng thái ôn được (không lưu trữ / chờ bổ sung / ghi chú).
   */
  function apply(items, f, now = Date.now()) {
    const n = normalizeFilter(f);
    const groupTypes = new Set((C.KnowledgeGroups || []).filter((g) => n.groups.includes(g.id)).flatMap((g) => g.types));
    const from = dateStart(n.from);
    const to = n.to ? dateStart(n.to) + DAY : null; // "đến hết ngày"
    const tag = fold(n.tag).trim();
    const endToday = startOfDay(now) + DAY;
    const out = [];
    for (const k of items) {
      if (groupTypes.size && !groupTypes.has(k.type)) continue;
      if (n.statuses.length && !n.statuses.includes(KM.displayStatus(k))) continue;
      const lv = level(k);
      if (lv < n.levelMin || lv > n.levelMax) continue;
      if (n.origins.length && !n.origins.includes(k.origin || 'user')) continue;
      if (tag && !(k.tags || []).some((t) => fold(t) === tag)) continue;
      if (n.testId && !(k.source && String(k.source.testId) === n.testId)) continue;
      if (from != null && !(k.createdAt >= from)) continue;
      if (to != null && !(k.createdAt < to)) continue;
      if (n.quick === 'due_today') {
        const d = dueAt(k);
        const st = KM.displayStatus(k);
        if (d == null || d >= endToday || ['archived', 'incomplete', 'note'].includes(st)) continue;
      } else if (n.quick === 'new_week' && !(k.createdAt >= now - 7 * DAY)) continue;
      else if (n.quick === 'my_errors' && k.type !== 'errorPattern') continue;
      if (!matchesQuery(k, n.q)) continue;
      out.push(k);
    }
    const byTitle = (a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'vi', { sensitivity: 'base' });
    const cmp = {
      newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0) || byTitle(a, b),
      due: (a, b) => {
        const da = dueAt(a);
        const db = dueAt(b);
        if (da == null && db == null) return byTitle(a, b);
        if (da == null) return 1;
        if (db == null) return -1;
        return da - db || byTitle(a, b);
      },
      az: (a, b) => byTitle(a, b) || (b.createdAt || 0) - (a.createdAt || 0),
      level: (a, b) => level(a) - level(b) || byTitle(a, b),
    }[n.sort];
    return out.sort(cmp);
  }

  /** Thẻ và đề có trong kho (để gợi ý trong bộ lọc), sắp xếp theo số lần dùng. */
  function facets(items) {
    const tags = new Map();
    const tests = new Map();
    for (const k of items) {
      for (const t of k.tags || []) tags.set(t, (tags.get(t) || 0) + 1);
      const tid = k.source && k.source.testId;
      if (tid) tests.set(String(tid), (tests.get(String(tid)) || 0) + 1);
    }
    const sort = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([v, n]) => ({ value: v, count: n }));
    return { tags: sort(tags), tests: sort(tests) };
  }

  /**
   * Đoán nhóm từ chính chữ người dùng gõ (Quick Capture) — chỉ là gợi ý, người dùng đổi được; không đọc gì từ trang.
   * Trả id loại lưu trữ hoặc null (giữ lựa chọn hiện tại).
   */
  const PARTICLES = ['up', 'down', 'out', 'off', 'on', 'in', 'over', 'back', 'away', 'through', 'into', 'about', 'around', 'along', 'across', 'after', 'ahead', 'apart', 'forward'];
  function guessType(term) {
    const t = String(term || '').trim().toLowerCase();
    if (!t) return null;
    const ws = t.split(/\s+/);
    if (/\b(sb|sth|somebody|something|someone|one's)\b/.test(t)) return ws.length <= 3 && PARTICLES.includes(ws[1]) ? 'phrasalVerb' : 'idiom';
    if (ws.length === 2 && PARTICLES.includes(ws[1]) && /^[a-z]+$/.test(ws[0])) return 'phrasalVerb';
    if (ws.length === 3 && PARTICLES.includes(ws[1]) && PARTICLES.includes(ws[2])) return 'phrasalVerb';
    if (/\b(s\.o\.|v-ing|to v|be \+|\+ v)\b|\+/.test(t)) return 'grammar';
    if (ws.length >= 4) return 'idiom';
    if (ws.length >= 2) return 'collocation';
    return 'vocabulary';
  }

  const KnowledgeSearch = { fold, words, matchesQuery, normalizeFilter, activeCount, apply, facets, guessType, EMPTY, SORTS, QUICK, _cache: cache };
  LAC.KnowledgeSearch = KnowledgeSearch;
  if (typeof module !== 'undefined' && module.exports) module.exports = KnowledgeSearch;
})(typeof globalThis !== 'undefined' ? globalThis : self);
