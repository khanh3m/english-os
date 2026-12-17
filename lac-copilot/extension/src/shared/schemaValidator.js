/*
 * LAC AI Copilot — SchemaValidator (v0.1.1)
 * Bộ kiểm tra JSON Schema draft-07 RÚT GỌN, không phụ thuộc thư viện ngoài (extension không tải gì từ CDN / mạng).
 * Hỗ trợ đúng các từ khoá mà DATA_SCHEMA.json dùng:
 *   type (kể cả mảng kiểu, "integer"), enum, const, pattern, format: date-time, minimum, maximum,
 *   minLength, maxLength, minItems, maxItems, maxProperties, required, properties, additionalProperties,
 *   propertyNames, items, $ref (#/definitions/...), oneOf, not.
 * Từ khoá KHÔNG hỗ trợ sẽ làm validator báo lỗi "unsupported_keyword" (thà từ chối còn hơn bỏ qua kiểm tra).
 * Ngoài lược đồ còn giới hạn độ sâu lồng nhau (maxDepth) để chống dữ liệu độc hại.
 * Tính đúng đắn được đối chiếu với Ajv (thư viện độc lập) trong tests/unit/importValidation.test.js.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  const SUPPORTED = new Set([
    '$schema', '$id', 'title', 'description', 'default', 'definitions',
    'type', 'enum', 'const', 'pattern', 'format', 'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems',
    'maxProperties', 'required', 'properties', 'additionalProperties', 'propertyNames', 'items', '$ref', 'oneOf', 'not',
  ]);
  const DATE_TIME = /^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function typeOf(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'array';
    return typeof v; // 'object' | 'string' | 'number' | 'boolean' | ...
  }

  function matchesType(v, t) {
    switch (t) {
      case 'null':
        return v === null;
      case 'array':
        return Array.isArray(v);
      case 'object':
        return v !== null && typeof v === 'object' && !Array.isArray(v);
      case 'integer':
        return typeof v === 'number' && Number.isInteger(v);
      case 'number':
        return typeof v === 'number' && Number.isFinite(v);
      case 'string':
        return typeof v === 'string';
      case 'boolean':
        return typeof v === 'boolean';
      default:
        return false;
    }
  }

  function deepEqual(a, b) {
    if (a === b) return true;
    if (typeOf(a) !== typeOf(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
    if (a && typeof a === 'object') {
      const ka = Object.keys(a);
      const kb = Object.keys(b);
      return ka.length === kb.length && ka.every((k) => hasOwn(b, k) && deepEqual(a[k], b[k]));
    }
    return false;
  }

  // v0.3.1 (QA-01): Date.parse tự "cuộn" ngày không tồn tại (30/02 → 02/03, 24:00 → ngày hôm sau) nên trước đây
  // 2026-02-30, 2025-02-29, 2026-04-31 và T24:00:00 đều lọt qua. Hợp đồng date-time của LAC = RFC 3339 §5.6 như
  // Date#toISOString sinh ra: giờ 00–23, phút 00–59, giây 00–59 (không giây nhuận — Date.parse vốn đã từ chối :60),
  // độ lệch múi giờ ±00:00–23:59. Kiểm từng thành phần theo lịch Gregory rồi mới tin Date.parse.
  const DATE_TIME_PARTS = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))$/;
  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }
  function daysInMonth(y, m) {
    return m === 2 ? (isLeapYear(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  }
  function validDateTime(s) {
    if (typeof s !== 'string' || !DATE_TIME.test(s)) return false;
    const p = DATE_TIME_PARTS.exec(s);
    if (!p) return false;
    const [y, mo, d, h, mi, se] = p.slice(1, 7).map(Number);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return false;
    if (h > 23 || mi > 59 || se > 59) return false;
    if (p[7] !== undefined && (Number(p[7]) > 23 || Number(p[8]) > 59)) return false;
    return Number.isFinite(Date.parse(s));
  }

  class SchemaValidator {
    constructor(rootSchema, { maxErrors = 20, maxDepth = 12 } = {}) {
      this.root = rootSchema;
      this.maxErrors = maxErrors;
      this.maxDepth = maxDepth;
      this._re = new Map();
    }

    _regex(p) {
      if (!this._re.has(p)) this._re.set(p, new RegExp(p, 'u'));
      return this._re.get(p);
    }

    _resolve(ref) {
      if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error('unsupported_ref ' + ref);
      let cur = this.root;
      for (const part of ref.slice(2).split('/')) {
        if (!cur || !hasOwn(cur, part)) throw new Error('unresolved_ref ' + ref);
        cur = cur[part];
      }
      return cur;
    }

    /** @returns {{valid:boolean, errors:{path:string, keyword:string, message:string}[]}} */
    validate(data, schema = this.root) {
      const errors = [];
      this._v(data, schema, '', errors, 0);
      return { valid: errors.length === 0, errors };
    }

    _err(errors, path, keyword, message) {
      if (errors.length < this.maxErrors) errors.push({ path: path || '/', keyword, message });
    }

    _v(v, s, path, errors, depth) {
      if (errors.length >= this.maxErrors) return;
      if (s === true || s === undefined) return;
      if (s === false) return this._err(errors, path, 'false', 'không được phép');
      for (const k of Object.keys(s)) if (!SUPPORTED.has(k)) return this._err(errors, path, 'unsupported_keyword', k);
      if (depth > this.maxDepth) return this._err(errors, path, 'maxDepth', `lồng quá ${this.maxDepth} cấp`);

      if (s.$ref) {
        this._v(v, this._resolve(s.$ref), path, errors, depth);
        // draft-07: các từ khoá cùng cấp với $ref bị bỏ qua
        return;
      }

      if (s.type !== undefined) {
        const types = Array.isArray(s.type) ? s.type : [s.type];
        if (!types.some((t) => matchesType(v, t))) return this._err(errors, path, 'type', `phải là ${types.join('|')}, nhận ${typeOf(v)}`);
      }
      if (s.const !== undefined && !deepEqual(v, s.const)) this._err(errors, path, 'const', `phải bằng ${JSON.stringify(s.const)}`);
      if (s.enum !== undefined && !s.enum.some((x) => deepEqual(x, v))) this._err(errors, path, 'enum', 'giá trị không thuộc danh sách cho phép');

      if (typeof v === 'string') {
        if (s.maxLength !== undefined && [...v].length > s.maxLength) this._err(errors, path, 'maxLength', `dài quá ${s.maxLength} ký tự`);
        if (s.minLength !== undefined && [...v].length < s.minLength) this._err(errors, path, 'minLength', `ngắn hơn ${s.minLength} ký tự`);
        if (s.pattern !== undefined && !this._regex(s.pattern).test(v)) this._err(errors, path, 'pattern', 'sai định dạng');
        if (s.format === 'date-time' && !validDateTime(v)) this._err(errors, path, 'format', 'không phải date-time hợp lệ');
      }
      if (typeof v === 'number') {
        if (s.minimum !== undefined && v < s.minimum) this._err(errors, path, 'minimum', `nhỏ hơn ${s.minimum}`);
        if (s.maximum !== undefined && v > s.maximum) this._err(errors, path, 'maximum', `lớn hơn ${s.maximum}`);
      }
      if (Array.isArray(v)) {
        if (s.maxItems !== undefined && v.length > s.maxItems) return this._err(errors, path, 'maxItems', `quá ${s.maxItems} phần tử`);
        if (s.minItems !== undefined && v.length < s.minItems) this._err(errors, path, 'minItems', `ít hơn ${s.minItems} phần tử`);
        if (s.items !== undefined) for (let i = 0; i < v.length && errors.length < this.maxErrors; i++) this._v(v[i], s.items, `${path}/${i}`, errors, depth + 1);
      }
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
        const keys = Object.keys(v);
        if (s.maxProperties !== undefined && keys.length > s.maxProperties) return this._err(errors, path, 'maxProperties', `quá ${s.maxProperties} thuộc tính`);
        for (const r of s.required || []) if (!hasOwn(v, r)) this._err(errors, path, 'required', `thiếu trường bắt buộc "${r}"`);
        const props = s.properties || {};
        for (const k of keys) {
          if (errors.length >= this.maxErrors) break;
          const p = `${path}/${k}`;
          if (s.propertyNames !== undefined) {
            const before = errors.length;
            this._v(k, s.propertyNames, p, errors, depth + 1);
            if (errors.length > before) continue;
          }
          if (hasOwn(props, k)) this._v(v[k], props[k], p, errors, depth + 1);
          else if (s.additionalProperties === false) this._err(errors, p, 'additionalProperties', 'thuộc tính ngoài lược đồ');
          else if (s.additionalProperties !== undefined && s.additionalProperties !== true) this._v(v[k], s.additionalProperties, p, errors, depth + 1);
        }
      }
      if (s.oneOf !== undefined) {
        let pass = 0;
        let firstErrors = null;
        for (const sub of s.oneOf) {
          const e = [];
          this._v(v, sub, path, e, depth);
          if (!e.length) pass++;
          else if (!firstErrors || e.length < firstErrors.length) firstErrors = e;
        }
        if (pass !== 1) {
          if (pass === 0 && firstErrors) for (const e of firstErrors.slice(0, 3)) this._err(errors, e.path, e.keyword, e.message);
          else this._err(errors, path, 'oneOf', pass === 0 ? 'không khớp lựa chọn nào' : 'khớp nhiều hơn một lựa chọn');
        }
      }
      if (s.not !== undefined) {
        const e = [];
        this._v(v, s.not, path, e, depth);
        if (!e.length) this._err(errors, path, 'not', 'giá trị bị cấm');
      }
    }
  }

  LAC.SchemaValidator = SchemaValidator;
  if (typeof module !== 'undefined' && module.exports) module.exports = SchemaValidator;
})(typeof globalThis !== 'undefined' ? globalThis : self);
