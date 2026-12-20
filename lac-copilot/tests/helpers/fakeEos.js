/*
 * Máy chủ GIẢ của Supabase Auth + eos-api (chỉ dùng trong unit test, dữ liệu tổng hợp).
 * Mô phỏng đúng các hợp đồng extension dựa vào: idempotency theo (user, batchId) + phát lại biên nhận, batch_id_conflict,
 * revision/baseRevision (không last-write-wins), bia mộ, xoá toàn bộ (data_generation → resync_required), thu hồi thiết bị,
 * đồng ý theo loại, 413/429/503 + Retry-After, và tiêm lỗi mạng TRƯỚC hoặc SAU khi máy chủ commit (mất phản hồi).
 * Hành vi thật được kiểm ở tests/stack (GoTrue + eos-api + PostgreSQL thật).
 */
'use strict';
const crypto = require('crypto');

const ORIGIN = 'http://127.0.0.1:54321';
const PUB_KEY = 'sb_publishable_test_only_not_a_secret_000';
const CONFLICT_ENTITY_KEYS = { session: 'sessionId', result: 'resultId', note: 'noteId', review_item: 'reviewItemId', knowledge: 'knowledgeId' };

function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
const sha = (v) => crypto.createHash('sha256').update(canon(v)).digest('hex');

class FakeEos {
  /**
   * @param {object} o
   * @param {object|null} [o.capabilities] v0.4.0: khả năng máy chủ trả trong /v1/sync/status. Mặc định = DB 0011 + backend 0.2
   *   (knowledgeSchema 1.3.0, kéo theo schema client). null = máy chủ cũ (DB 0.2, không có trường capabilities).
   */
  constructor({ now = () => Date.now(), capabilities = { knowledgeSchema: '1.3.0', knowledgePull: 'client_schema', reviewLog: true } } = {}) {
    this.now = now;
    this.capabilities = capabilities;
    this.calls = [];
    this.faults = [];
    this.users = new Map(); // email → userId
    this.tokens = new Map(); // access → {userId, exp}
    this.refresh = new Map(); // refresh → userId
    this.refreshCalls = 0;
    this.data = new Map(); // userId → state
    this.otpCode = '123456';
    this.accessTtlMs = 3600000;
  }

  user(userId) {
    if (!this.data.has(userId)) {
      this.data.set(userId, {
        devices: new Map(), consent: { remote_sync_activity: false, remote_sync_knowledge: false }, events: new Map(), batches: new Map(),
        entities: { session: new Map(), result: new Map(), note: new Map(), review_item: new Map(), knowledge: new Map() },
        tombstones: [], seq: 0, generation: 1, clearedAt: null,
      });
    }
    return this.data.get(userId);
  }

  /** Tiêm lỗi cho yêu cầu khớp `match` (chuỗi con của "METHOD path"): mode = before | after | status. */
  fault(match, mode, { status = 503, retryAfter = null, times = 1, code } = {}) {
    this.faults.push({ match, mode, status, retryAfter, times, code });
  }

  requests(filter) {
    return this.calls.filter((c) => !filter || (c.method + ' ' + c.path).includes(filter));
  }

  issue(userId) {
    const at = 'at_' + crypto.randomBytes(12).toString('hex');
    const rt = 'rt_' + crypto.randomBytes(12).toString('hex');
    this.tokens.set(at, { userId, exp: this.now() + this.accessTtlMs });
    this.refresh.set(rt, userId);
    return { access_token: at, refresh_token: rt, expires_in: this.accessTtlMs / 1000, expires_at: Math.floor((this.now() + this.accessTtlMs) / 1000), token_type: 'bearer', user: { id: userId } };
  }

  /** fetch() tương thích tối thiểu. */
  fetch = async (url, init = {}) => {
    const u = new URL(url);
    const method = (init.method || 'GET').toUpperCase();
    const path = u.pathname + u.search;
    const body = init.body ? JSON.parse(init.body) : undefined;
    const call = { method, path, body, headers: { ...(init.headers || {}) }, credentials: init.credentials };
    this.calls.push(call);
    if (u.origin !== ORIGIN) throw new TypeError('Failed to fetch');
    const f = this.faults.find((x) => (method + ' ' + path).includes(x.match) && x.times > 0);
    if (f) f.times--;
    if (f && f.mode === 'before') throw new TypeError('Failed to fetch');
    if (f && f.mode === 'status') {
      const h = f.retryAfter != null ? { 'retry-after': String(f.retryAfter) } : {};
      const retry = f.status === 413 ? 'split' : f.status >= 500 || f.status === 429 ? 'backoff' : 'never';
      return resp(f.status, { error: { code: f.code || (f.status === 413 ? 'payload_too_large' : f.status === 429 ? 'rate_limited' : 'service_unavailable'), retry } }, h);
    }
    const r = this.route(method, u, body, call.headers);
    if (f && f.mode === 'after') throw new TypeError('Failed to fetch'); // máy chủ đã xử lý (commit) nhưng phản hồi bị mất
    return r;
  };

  route(method, u, body, headers) {
    const p = u.pathname;
    if (headers.apikey !== PUB_KEY) return resp(401, { message: 'no apikey' });
    if (p.startsWith('/auth/v1/')) return this.authRoute(method, p.slice(8), u, body, headers);
    const pre = '/functions/v1/eos-api';
    if (!p.startsWith(pre)) return resp(404, {});
    const auth = (headers.authorization || '').replace(/^Bearer /, '');
    const t = this.tokens.get(auth);
    if (!t || t.exp <= this.now()) return err(401, 'auth_invalid', 'reauth');
    return this.apiRoute(method, p.slice(pre.length), u, body, t.userId);
  }

  authRoute(method, p, u, body) {
    if (p === '/otp') return resp(200, {});
    if (p === '/verify') {
      if (body.token !== this.otpCode) return resp(403, { error_code: 'otp_expired' });
      if (!this.users.has(body.email)) this.users.set(body.email, crypto.randomUUID());
      return resp(200, this.issue(this.users.get(body.email)));
    }
    if (p === '/token') {
      this.refreshCalls++;
      const uid = this.refresh.get(body.refresh_token);
      if (!uid) return resp(400, { error_code: 'refresh_token_not_found' });
      this.refresh.delete(body.refresh_token); // xoay vòng: refresh token chỉ dùng một lần
      return resp(200, this.issue(uid));
    }
    if (p === '/logout') return resp(204, null);
    return resp(404, {});
  }

  apiRoute(method, p, u, body, uid) {
    const S = this.user(uid);
    const q = u.searchParams;
    const dev = (id) => S.devices.get(id);
    const checkDevice = (id) => {
      const d = dev(id);
      if (!d) return err(403, 'device_not_registered', 'register_device');
      if (d.revoked) return err(403, 'device_revoked', 'never');
      if (d.generation !== S.generation) return err(409, 'resync_required', 'resync');
      return null;
    };
    let m;
    if (method === 'GET' && p === '/v1/me') return resp(200, { userId: uid, profile: { dataGeneration: S.generation, dataClearedAt: S.clearedAt ? new Date(S.clearedAt).toISOString() : null }, serverTime: this.omitServerTime ? undefined : new Date(this.now() + (this.serverClockOffsetMs || 0)).toISOString() });
    if (method === 'POST' && p === '/v1/devices') {
      const id = crypto.randomUUID();
      S.devices.set(id, { deviceId: id, label: body.label, revoked: false, generation: S.generation });
      return resp(201, { deviceId: id, label: body.label, dataGeneration: S.generation });
    }
    if (method === 'GET' && p === '/v1/devices') return resp(200, { items: [...S.devices.values()] });
    if (method === 'POST' && (m = /^\/v1\/devices\/([^/]+)\/revoke$/.exec(p))) {
      const d = dev(m[1]);
      if (d) d.revoked = true;
      return resp(200, { deviceId: m[1], revoked: true });
    }
    // WP4 (backend 0.2.0): thiết bị báo phiên bản sau nâng cấp.
    if (method === 'PATCH' && (m = /^\/v1\/devices\/([^/]+)$/.exec(p))) {
      const d = dev(m[1]);
      if (!d) return err(403, 'device_not_registered', 'register_device');
      if (d.revoked) return err(403, 'device_revoked', 'never');
      d.extensionVersion = body.extensionVersion;
      d.schemaVersion = body.schemaVersion;
      return resp(200, { deviceId: d.deviceId, extensionVersion: d.extensionVersion, schemaVersion: d.schemaVersion });
    }
    if (method === 'GET' && p === '/v1/consent') {
      return resp(200, { items: Object.entries(S.consent).map(([type, g]) => ({ type, status: g ? 'granted' : 'revoked' })) });
    }
    if (method === 'POST' && p === '/v1/consent') {
      S.consent[body.type] = body.granted === true;
      return resp(201, { type: body.type, status: body.granted ? 'granted' : 'revoked' });
    }
    if (method === 'GET' && p === '/v1/sync/status') {
      const d = dev(q.get('deviceId'));
      return resp(200, {
        dataGeneration: S.generation, device: d ? { deviceId: d.deviceId, revoked: d.revoked, dataGeneration: d.generation } : null,
        resyncRequired: !!(d && !d.revoked && d.generation < S.generation), consent: { ...S.consent }, serverCounts: { events: S.events.size },
        changeCursor: S.seq, // như eos.sync_status: bộ đếm thay đổi đơn điệu theo người dùng
        ...(this.capabilities ? { capabilities: { ...this.capabilities } } : {}),
        ...(this.recommendedExtensionVersion !== undefined ? { recommendedExtensionVersion: this.recommendedExtensionVersion } : {}),
      });
    }
    if (method === 'POST' && p === '/v1/sync/acknowledge-generation') {
      const d = dev(body.deviceId);
      if (d) d.generation = S.generation;
      return resp(200, { deviceId: body.deviceId, dataGeneration: S.generation });
    }
    if (method === 'POST' && p === '/v1/sync/events') {
      const bad = checkDevice(body.deviceId);
      if (bad) return bad;
      if (!S.consent.remote_sync_activity) return err(403, 'consent_required', 'consent');
      if (JSON.stringify(body).length > (this.maxBody || 1e9)) return err(413, 'payload_too_large', 'split');
      return this.batch(S, body, 'events', (e, i) => {
        if (e.eventType === 'HEARTBEAT') return { rejected: { eventId: e.eventId, index: i, retryable: false, reason: 'unknown_event_type' } };
        const h = sha(e);
        const prev = S.events.get(e.eventId);
        if (prev) return prev.hash === h ? { dup: e.eventId } : { rejected: { eventId: e.eventId, index: i, retryable: false, reason: 'event_conflict' } };
        S.events.set(e.eventId, { hash: h, event: e });
        return { ok: e.eventId };
      });
    }
    if (method === 'POST' && (m = /^\/v1\/sync\/entities\/([a-z_]+)$/.exec(p))) {
      const type = m[1];
      const bad = checkDevice(body.deviceId);
      if (bad) return bad;
      const scope = ['note', 'review_item', 'knowledge'].includes(type) ? 'remote_sync_knowledge' : 'remote_sync_activity';
      if (!S.consent[scope]) return err(403, 'consent_required', 'consent');
      const store = S.entities[type];
      return this.batch(S, body, 'records', (it, i) => {
        const key = String(it.record[CONFLICT_ENTITY_KEYS[type]]);
        const cur = store.get(key);
        const rej = (reason, extra = {}) => ({ rejected: { eventId: key, index: i, retryable: reason !== 'deleted_on_server', reason, ...extra } });
        if (S.tombstones.some((t) => t.entityType === type && t.entityKey === key)) return rej('deleted_on_server');
        if (!cur) {
          if (it.baseRevision != null) return rej('revision_conflict', { currentRevision: 0 });
          store.set(key, { record: it.record, revision: 1, changeSeq: ++S.seq, sourceDeviceId: body.deviceId });
          return { ok: key, revision: 1 };
        }
        if (sha(cur.record) === sha(it.record)) return { ok: key, dup: key, revision: cur.revision };
        if (it.baseRevision == null) return rej('revision_required', { currentRevision: cur.revision });
        if (it.baseRevision !== cur.revision) return rej('revision_conflict', { currentRevision: cur.revision });
        store.set(key, { record: it.record, revision: cur.revision + 1, changeSeq: ++S.seq, sourceDeviceId: body.deviceId });
        return { ok: key, revision: cur.revision + 1 };
      });
    }
    if (method === 'GET' && (m = /^\/v1\/sync\/changes\/([a-z_]+)$/.exec(p))) {
      const after = Number(q.get('after') || 0);
      const limit = Number(q.get('limit') || 50);
      const all = [...S.entities[m[1]].entries()].map(([key, v]) => ({ key, changeSeq: v.changeSeq, revision: v.revision, sourceDeviceId: v.sourceDeviceId, record: v.record }))
        .filter((x) => x.changeSeq > after).sort((a, b) => a.changeSeq - b.changeSeq);
      const items = all.slice(0, limit);
      return resp(200, { entityType: m[1], items, nextCursor: items.length ? items[items.length - 1].changeSeq : after, hasMore: all.length > limit, dataGeneration: S.generation });
    }
    if (method === 'GET' && p === '/v1/sync/tombstones') {
      const after = Number(q.get('after') || 0);
      const items = S.tombstones.filter((t) => t.changeSeq > after);
      return resp(200, { items, nextCursor: items.length ? items[items.length - 1].changeSeq : after, hasMore: false, dataGeneration: S.generation });
    }
    if ((m = /^\/v1\/entities\/([a-z_]+)\/([^/]+)$/.exec(p))) {
      const type = m[1];
      const key = decodeURIComponent(m[2]);
      const cur = S.entities[type].get(key);
      if (method === 'GET') {
        if (S.tombstones.some((t) => t.entityType === type && t.entityKey === key)) return err(410, 'gone', 'never');
        if (!cur) return err(404, 'not_found', 'never');
        return resp(200, { key, revision: cur.revision, changeSeq: cur.changeSeq, record: cur.record });
      }
      if (method === 'DELETE') {
        S.entities[type].delete(key);
        S.tombstones.push({ entityType: type, entityKey: key, deletedAt: new Date(this.now()).toISOString(), changeSeq: ++S.seq });
        return resp(200, { deleted: 1 });
      }
    }
    // WP4: xoá chọn lọc (C-12, > 10 mục) và xoá kiến thức theo bộ lọc — như eos.delete_my_records / delete_my_knowledge_by_filter.
    const tomb = (type, key) => {
      S.entities[type].delete(key);
      S.tombstones.push({ entityType: type, entityKey: key, deletedAt: new Date(this.now()).toISOString(), changeSeq: ++S.seq });
    };
    if (method === 'POST' && p === '/v1/privacy/delete-records') {
      if (!Array.isArray(body.keys) || body.keys.length < 1 || body.keys.length > 500) return err(400, 'invalid_request', 'never');
      let n = 0;
      for (const k of body.keys) if (S.entities[body.entityType] && S.entities[body.entityType].has(k)) (tomb(body.entityType, k), n++);
      return resp(200, { deleted: n });
    }
    if (method === 'POST' && p === '/v1/privacy/delete-knowledge') {
      if (body.confirm !== 'DELETE_KNOWLEDGE_SELECTION') return err(400, 'invalid_request', 'never');
      const types = body.types || [];
      const from = body.from ? Date.parse(body.from) : null;
      const to = body.to ? Date.parse(body.to) : null;
      if (!types.length && from == null && to == null) return err(400, 'invalid_request', 'never');
      let n = 0;
      for (const [k, v] of [...S.entities.knowledge.entries()]) {
        const r = v.record;
        if ((!types.length || types.includes(r.type)) && (from == null || r.createdAt >= from) && (to == null || r.createdAt < to)) (tomb('knowledge', k), n++);
      }
      return resp(200, { deleted: n, filter: { types, from: body.from || null, to: body.to || null } });
    }
    if (method === 'POST' && p === '/v1/privacy/delete-all') {
      S.events.clear();
      for (const k of Object.keys(S.entities)) S.entities[k].clear();
      S.batches.clear();
      S.tombstones = [];
      S.generation++;
      S.clearedAt = this.now();
      return resp(200, { deleted: {}, dataGeneration: S.generation });
    }
    if (method === 'GET' && p === '/v1/privacy/export') {
      return resp(200, { format: 'english-os-cloud-export', formatVersion: '1.0.0', asOf: new Date(this.now()).toISOString(), dataGeneration: S.generation, sections: ['learning_events', 'knowledge_entries'], counts: {} });
    }
    if (method === 'GET' && (m = /^\/v1\/privacy\/export\/([a-z_]+)$/.exec(p))) {
      if (Number(q.get('generation')) !== S.generation) return err(409, 'export_restart_required', 'restart_export');
      const rows = m[1] === 'learning_events' ? [...S.events.keys()].sort() : [...S.entities.knowledge.keys()].sort();
      const after = q.get('after');
      const limit = Number(q.get('limit') || 500);
      const rest = after ? rows.filter((k) => k > after) : rows;
      const items = rest.slice(0, limit).map((id) => ({ id }));
      return resp(200, { section: m[1], items, hasMore: rest.length > limit, nextCursor: items.length ? items[items.length - 1].id : null });
    }
    return err(404, 'not_found', 'never');
  }

  /** Lô idempotent: cùng batchId + cùng nội dung → phát lại biên nhận; cùng batchId + nội dung khác → batch_id_conflict. */
  batch(S, body, field, each) {
    const h = sha(body[field]);
    const prev = S.batches.get(body.batchId);
    if (prev) {
      if (prev.hash !== h) return err(409, 'batch_id_conflict', 'diagnose');
      return resp(200, { ...prev.receipt, replayed: true });
    }
    const receipt = { batchId: body.batchId, acked: [], duplicates: [], rejected: [], ignoredFields: [], revisions: {}, counts: {}, replayed: false, serverReceivedAt: new Date(this.now()).toISOString() };
    body[field].forEach((x, i) => {
      const r = each(x, i);
      if (r.ok) receipt.acked.push(r.ok);
      if (r.dup) receipt.duplicates.push(r.dup);
      if (r.dup && !r.ok) receipt.acked.push(r.dup);
      if (r.revision != null) receipt.revisions[r.ok || r.dup] = r.revision;
      if (r.rejected) receipt.rejected.push(r.rejected);
    });
    receipt.counts = { accepted: receipt.acked.length - receipt.duplicates.length, duplicate: receipt.duplicates.length, rejected: receipt.rejected.length };
    S.batches.set(body.batchId, { hash: h, receipt });
    return resp(200, receipt);
  }
}

function resp(status, data, headers = {}) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, ok: status >= 200 && status < 300, headers: { get: (k) => h[k.toLowerCase()] ?? null }, json: async () => (data === null ? null : JSON.parse(JSON.stringify(data))) };
}
function err(status, code, retry, headers) {
  return resp(status, { error: { code, retry } }, headers);
}

module.exports = { FakeEos, ORIGIN, PUB_KEY };
