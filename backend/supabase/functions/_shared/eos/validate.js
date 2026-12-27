import { ApiError } from './errors.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const KEY_RE = /^[0-9A-Za-z:-]{1,80}$/;
export const SYNC_ENTITY_TYPES = ['session', 'result', 'note', 'review_item', 'knowledge'];
export const PULL_ENTITY_TYPES = ['note', 'review_item', 'knowledge'];
export const DELETE_ENTITY_TYPES = ['session', 'result', 'note', 'review_item', 'knowledge'];
export const CONSENT_TYPES = ['remote_sync_activity', 'remote_sync_knowledge', 'email_notifications'];

export function bad(field, reason) {
  return new ApiError(400, 'invalid_request', { field, extra: reason ? { reason } : undefined });
}

export function uuid(v, field) {
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw bad(field, 'uuid');
  return v.toLowerCase();
}
export function optUuid(v, field) { return v == null ? null : uuid(v, field); }

export function key(v, field) {
  if (typeof v !== 'string' || !KEY_RE.test(v)) throw bad(field, 'key');
  return v;
}

export function oneOf(v, values, field) {
  if (!values.includes(v)) throw bad(field, 'enum');
  return v;
}

export function text(v, field, { max, required = false, pattern } = {}) {
  if (v == null) { if (required) throw bad(field, 'required'); return null; }
  if (typeof v !== 'string' || v.length === 0 || v.length > max || /[\u0000-\u001f\u007f<>]/.test(v) || (pattern && !pattern.test(v))) throw bad(field, 'text');
  return v;
}

export function bool(v, field) {
  if (typeof v !== 'boolean') throw bad(field, 'boolean');
  return v;
}

export function obj(v, field) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw bad(field, 'object');
  return v;
}

export function arr(v, field, { min = 0, max }) {
  if (!Array.isArray(v) || v.length < min || v.length > max) throw bad(field, 'array');
  return v;
}

// Tham số query số nguyên có trần (phân trang luôn có giới hạn).
export function intQuery(params, name, { def, min = 0, max }) {
  const raw = params.get(name);
  if (raw == null || raw === '') return def;
  if (!/^\d{1,18}$/.test(raw)) throw bad(name, 'integer');
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw bad(name, 'range');
  return n;
}

export function dateQuery(params, name, { required = false } = {}) {
  const raw = params.get(name);
  if (raw == null || raw === '') { if (required) throw bad(name, 'required'); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw + 'T00:00:00Z')) || new Date(raw + 'T00:00:00Z').toISOString().slice(0, 10) !== raw) {
    throw bad(name, 'date');
  }
  return raw;
}

export function isoQuery(params, name) {
  const raw = params.get(name);
  if (raw == null || raw === '') return null;
  if (raw.length > 40 || Number.isNaN(Date.parse(raw))) throw bad(name, 'timestamp');
  return new Date(raw).toISOString();
}

export function cursorQuery(params, name, { max = 200 } = {}) {
  const raw = params.get(name);
  if (raw == null || raw === '') return null;
  if (raw.length > max || /[\u0000-\u001f\u007f]/.test(raw)) throw bad(name, 'cursor');
  return raw;
}

// ---- WP4 (backend 0.2.0)
export const SCHEMA_VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
// Tên loại kiến thức: chỉ kiểm dạng ở đây; danh sách hợp lệ do DB (eos.knowledge_types()) quyết định → reason invalid_types.
export const KNOWLEDGE_TYPE_RE = /^[A-Za-z]{1,30}$/;

/** So sánh x.y.z theo số (không theo chuỗi): -1 / 0 / 1. Chuỗi sai dạng coi như 0.0.0. */
export function semverCmp(a, b) {
  const p = (s) => (typeof s === 'string' && SCHEMA_VERSION_RE.test(s) ? s.split('.').map(Number) : [0, 0, 0]);
  const x = p(a); const y = p(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** Tham số query clientSchema (x.y.z) tuỳ chọn; không có → null (client cũ, giữ hình dạng 1.2). */
export function schemaQuery(params, name = 'clientSchema') {
  const raw = params.get(name);
  if (raw == null || raw === '') return null;
  if (!SCHEMA_VERSION_RE.test(raw)) throw bad(name, 'schema_version');
  return raw;
}

/** Thời điểm RFC 3339 trong body (bắt buộc múi giờ), tuỳ chọn. */
export function isoBody(v, field) {
  if (v == null) return null;
  if (typeof v !== 'string' || v.length > 40 || !/^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?([Zz]|[+-]\d{2}:\d{2})$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw bad(field, 'timestamp');
  }
  return new Date(v).toISOString();
}
