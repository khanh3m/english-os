/*
 * LAC AI Copilot — SelectorRegistry
 * Code KHÔNG viết selector trực tiếp: mọi truy vấn đi qua key của config/selectors.json.
 * - Thử lần lượt từng selector của key (selector chính → dự phòng).
 * - Selector không hợp lệ (vd trình duyệt không hỗ trợ cú pháp) bị bỏ qua an toàn, không ném lỗi.
 * - Key UNVERIFIED (selectors rỗng) luôn trả về null/[]: không bao giờ đoán.
 * - Ghi nhận selector nào đã khớp để phục vụ Diagnostics.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  class SelectorRegistry {
    constructor(config) {
      if (!config || !config.keys) throw new Error('SelectorRegistry: thiếu config');
      this.config = config;
      this.version = config.selectorVersion;
      this.usage = Object.create(null); // key → {hits, misses, lastMatched, invalid:[]}
      this._routeCache = Object.create(null);
    }

    has(key) {
      return Object.prototype.hasOwnProperty.call(this.config.keys, key);
    }

    def(key) {
      const d = this.config.keys[key];
      if (!d) throw new Error(`SelectorRegistry: key không tồn tại "${key}"`);
      return d;
    }

    status(key) {
      return this.def(key).status;
    }

    /** Selector được phép dùng. Key UNVERIFIED (chưa khảo sát) không bao giờ được truy vấn → luôn null/[]. */
    _selectors(key) {
      const d = this.def(key);
      return d.status === 'UNVERIFIED' ? [] : d.selectors;
    }

    _track(key, matched) {
      const u = (this.usage[key] = this.usage[key] || { hits: 0, misses: 0, lastMatched: null, invalid: [] });
      if (matched) {
        u.hits++;
        u.lastMatched = matched;
      } else u.misses++;
    }

    _invalid(key, sel) {
      const u = (this.usage[key] = this.usage[key] || { hits: 0, misses: 0, lastMatched: null, invalid: [] });
      if (!u.invalid.includes(sel)) u.invalid.push(sel);
    }

    _safe(fn, key, sel) {
      try {
        return fn();
      } catch (_) {
        this._invalid(key, sel);
        return null;
      }
    }

    /** Phần tử đầu tiên khớp (selector chính trước, dự phòng sau) hoặc null. */
    query(key, scope) {
      const s = scope || root.document;
      if (!s) return null;
      for (const sel of this._selectors(key)) {
        const el = this._safe(() => s.querySelector(sel), key, sel);
        if (el) {
          this._track(key, sel);
          return el;
        }
      }
      this._track(key, null);
      return null;
    }

    /** Mọi phần tử của selector ĐẦU TIÊN có kết quả (không trộn kết quả chính và dự phòng). */
    queryAll(key, scope) {
      const s = scope || root.document;
      if (!s) return [];
      for (const sel of this._selectors(key)) {
        const list = this._safe(() => s.querySelectorAll(sel), key, sel);
        if (list && list.length) {
          this._track(key, sel);
          return Array.from(list);
        }
      }
      this._track(key, null);
      return [];
    }

    /** Hợp của mọi selector trong key (dùng cho danh sách vùng cần bảo vệ). */
    queryAllEvery(key, scope) {
      const s = scope || root.document;
      if (!s) return [];
      const set = new Set();
      for (const sel of this._selectors(key)) {
        const list = this._safe(() => s.querySelectorAll(sel), key, sel);
        if (list) list.forEach((el) => set.add(el));
      }
      return Array.from(set);
    }

    count(key, scope) {
      return this.queryAll(key, scope).length;
    }

    exists(key, scope) {
      return !!this.query(key, scope);
    }

    /** el có khớp một selector bất kỳ của key không. */
    matches(el, key) {
      if (!el || typeof el.matches !== 'function') return false;
      for (const sel of this._selectors(key)) {
        if (this._safe(() => el.matches(sel), key, sel)) return true;
      }
      return false;
    }

    /** closest() theo key. */
    closest(el, key) {
      if (!el || typeof el.closest !== 'function') return null;
      for (const sel of this._selectors(key)) {
        const c = this._safe(() => el.closest(sel), key, sel);
        if (c) return c;
      }
      return null;
    }

    /** Chuỗi selector gộp (dùng cho event delegation). Bỏ selector không hợp lệ. */
    combined(key) {
      return this.def(key)
        .selectors.filter((sel) => {
          try {
            (root.document || { querySelector() {} }).querySelector(sel);
            return true;
          } catch (_) {
            return false;
          }
        })
        .join(', ');
    }

    route(name) {
      if (!this._routeCache[name]) {
        const p = this.config.routes[name];
        if (!p) throw new Error(`SelectorRegistry: route không tồn tại "${name}"`);
        this._routeCache[name] = new RegExp(p);
      }
      return this._routeCache[name];
    }

    /** Kiểm tra sức khoẻ selector theo nhóm (tiền tố key), chỉ đếm — không đọc nội dung. */
    healthCheck(prefixes, scope) {
      const report = {};
      const wanted = Object.keys(this.config.keys).filter((k) => prefixes.some((p) => k.startsWith(p)));
      for (const key of wanted) {
        const d = this.def(key);
        if (!d.selectors.length) {
          report[key] = { status: d.status, found: false, count: 0, matchedSelector: null, required: !!d.required };
          continue;
        }
        let matchedSelector = null;
        let count = 0;
        for (const sel of d.selectors) {
          const list = this._safe(() => (scope || root.document).querySelectorAll(sel), key, sel);
          if (list && list.length) {
            matchedSelector = sel;
            count = list.length;
            break;
          }
        }
        report[key] = {
          status: d.status,
          found: count > 0,
          count,
          matchedSelector,
          usedFallback: matchedSelector != null && matchedSelector !== d.selectors[0],
          required: !!d.required,
        };
      }
      const missingRequired = Object.entries(report)
        .filter(([, r]) => r.required && !r.found)
        .map(([k]) => k);
      return { selectorVersion: this.version, keys: report, missingRequired, healthy: missingRequired.length === 0 };
    }
  }

  LAC.SelectorRegistry = SelectorRegistry;
  if (typeof module !== 'undefined' && module.exports) module.exports = SelectorRegistry;
})(typeof globalThis !== 'undefined' ? globalThis : self);
