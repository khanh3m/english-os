import { ApiError } from './errors.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const KEY_RE = /^[0-9A-Za-z:-]{1,80}$/;
export const SYNC_ENTITY_TYPES = ['session', 'result', 'note', 'review_item', 'knowledge'];
export const PULL_ENTITY_TYPES = ['note', 'review_item', 'knowledge'];
export const DELETE_ENTITY_TYPES = ['session', 'result', 'note', 'review_item', 'knowledge'];
export const CONSENT_TYPES = ['remote_sync_activity', 'remote_sync_knowledge'];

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
