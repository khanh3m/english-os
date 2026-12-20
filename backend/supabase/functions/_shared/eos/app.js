// eos-api: bộ định tuyến HTTP chạy được trong Deno (Supabase Edge Runtime) và Node ≥ 20 (test).
// Chỉ dùng Web API chuẩn (Request/Response/URL/TextDecoder/crypto.randomUUID).
import { ApiError, MESSAGES, toApiError } from './errors.js';
import { bearerToken } from './auth.js';
import { compileRoutes, ROUTES } from './routes.js';
import { dbRateLimit, createIpLimiter, DEFAULT_LIMITS } from './ratelimit.js';
import { semverCmp } from './validate.js';

export const VERSION = '0.2.0';
// WP4 (C-05/C-10): backend 0.2.0 cần DB ≥ 0.3.0 (hàm 0011: pull/get theo clientSchema, ingest_review_log). Route dùng hàm của 0013
// khai báo `minDb: '0.3.2'`. DB thấp hơn → 503 db_version_unsupported (client giữ dữ liệu, thử lại sau) — không bao giờ 500 mơ hồ.
export const MIN_DB_VERSION = '0.3.0';
const DB_VERSION_TTL_MS = 60_000;
const REQ_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const DEFAULT_MAX_BODY = 16 * 1024;
const ALLOW_HEADERS = 'authorization, content-type, x-request-id, apikey, x-client-info';
const ALLOW_METHODS = 'GET, POST, PATCH, DELETE, OPTIONS';
const PATH_PREFIXES = ['/functions/v1/eos-api', '/eos-api'];

MESSAGES.db_version_unsupported = 'Máy chủ chưa được cập nhật cho chức năng này. Dữ liệu được giữ trên thiết bị để thử lại sau.';
MESSAGES.account_deletion_incomplete = 'Dữ liệu học tập đã được xoá nhưng chưa xoá xong tài khoản đăng nhập. Hãy thử lại.';

export function createApp({ config = {}, db, verify, fetchImpl = globalThis.fetch, log = defaultLog, ipLimiter } = {}) {
  const cfg = {
    version: VERSION,
    allowedOrigins: new Set(config.allowedOrigins || []),
    limits: config.limits || DEFAULT_LIMITS,
    accountDeletion: config.accountDeletion || { enabled: false },
    // IDA-05-004: nguồn IP cho bộ giới hạn theo IP. Mặc định 'xff-rightmost' với 1 proxy tin cậy: lấy hop do proxy gần nhất
    // GHI THÊM vào X-Forwarded-For (kẻ tấn công chỉ chèn được ở bên trái). Không bao giờ dùng giá trị ngoài cùng bên trái.
    clientIp: resolveClientIpConfig(config),
  };
  const routes = compileRoutes(ROUTES);
  // Phiên bản DB đọc trong giao dịch của người dùng (db_meta có policy SELECT cho authenticated), nhớ đệm theo isolate.
  const dbVerTtl = config.dbVersionTtlMs == null ? DB_VERSION_TTL_MS : config.dbVersionTtlMs;
  let dbVer = null;
  let dbVerAt = 0;
  async function dbVersionOf(q) {
    if (dbVer == null || Date.now() - dbVerAt >= dbVerTtl) {
      const r = await q(`select value from eos.db_meta where key = 'db_version'`);
      dbVer = r.rows[0]?.value || '0.0.0';
      dbVerAt = Date.now();
    }
    return dbVer;
  }
  const ipHit = ipLimiter || createIpLimiter(config.ipLimit || {});

  async function handle(req) {
    const started = Date.now();
    const inId = req.headers.get('x-request-id');
    const requestId = inId && REQ_ID_RE.test(inId) ? inId : crypto.randomUUID();
    const origin = req.headers.get('origin');
    const cors = origin && cfg.allowedOrigins.has(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'x-request-id, retry-after', Vary: 'Origin' }
      : { Vary: 'Origin' };
    let routePath = null;
    let status = 500;
    let errCode;
    let sqlstate;
    try {
      const url = new URL(req.url);
      let path = url.pathname;
      for (const p of PATH_PREFIXES) if (path === p || path.startsWith(p + '/')) { path = path.slice(p.length) || '/'; break; }
      if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

      if (req.method === 'OPTIONS') {
        status = 204;
        const h = cors['Access-Control-Allow-Origin']
          ? { ...cors, 'Access-Control-Allow-Methods': ALLOW_METHODS, 'Access-Control-Allow-Headers': ALLOW_HEADERS, 'Access-Control-Max-Age': '600' }
          : cors;
        return new Response(null, { status, headers: { ...h, 'X-Request-Id': requestId } });
      }

      ipHit(clientIp(req, cfg.clientIp));

      const candidates = routes.filter((r) => r.re.test(path));
      if (candidates.length === 0) throw new ApiError(404, 'not_found');
      const route = candidates.find((r) => r.method === req.method);
      if (!route) throw new ApiError(405, 'method_not_allowed', { headers: { Allow: [...new Set(candidates.map((r) => r.method))].join(', ') } });
      routePath = route.path;
      const m = route.re.exec(path);
      const params = {};
      route.names.forEach((n, i) => { try { params[n] = decodeURIComponent(m[i + 1]); } catch { params[n] = ''; } });

      let claims = null;
      if (route.auth !== false) {
        if (url.searchParams.has('access_token') || url.searchParams.has('token')) throw new ApiError(400, 'invalid_request', { field: 'query', extra: { reason: 'token_in_url' } });
        const token = bearerToken(req);
        if (token == null) throw new ApiError(401, 'auth_required', { retry: 'reauth' });
        if (token === '') throw new ApiError(401, 'auth_invalid', { retry: 'reauth' });
        claims = await verify(token);
      }

      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readJson(req, route.maxBody || DEFAULT_MAX_BODY) : null;

      if (claims && route.scope) await dbRateLimit(db, claims, route.scope, cfg.limits);

      const ctx = { claims, body, params, query: url.searchParams, config: cfg, db };
      let data;
      if (route.auth === false) {
        data = await route.handler(ctx);
      } else {
        data = await db.withUser(claims, async (q) => {
          const dbVersion = await dbVersionOf(q);
          if (semverCmp(dbVersion, route.minDb || MIN_DB_VERSION) < 0) {
            throw new ApiError(503, 'db_version_unsupported', { retry: 'backoff', headers: { 'Retry-After': '300' } });
          }
          return route.handler({ ...ctx, q, dbVersion });
        });
        if (data === 'DELETE_ACCOUNT') data = await deleteAccount(claims);
      }
      status = route.status || 200;
      return json(status, data, { ...cors, 'X-Request-Id': requestId });
    } catch (e) {
      const err = toApiError(e);
      status = err.status;
      errCode = err.code;
      sqlstate = err.extra?.sqlstate;
      if (status === 500 && !(e instanceof ApiError)) sqlstate = sqlstate || 'unclassified';
      const body = { error: { code: err.code, message: MESSAGES[err.code] || MESSAGES.internal_error, retry: err.retry, requestId } };
      if (err.field) body.error.field = err.field;
      if (err.code === 'invalid_request' && err.extra?.reason) body.error.reason = err.extra.reason;
      if (err.code === 'rate_limited' || err.code === 'service_unavailable' || err.code === 'db_version_unsupported') body.error.retryAfterSeconds = Number(err.headers['Retry-After']) || undefined;
      const headers = { ...cors, ...err.headers, 'X-Request-Id': requestId };
      if (status === 401) headers['WWW-Authenticate'] = 'Bearer';
      return json(status, body, headers);
    } finally {
      // Một dòng log / request. KHÔNG có token, header Authorization, body, sub, email hay IP.
      log({ requestId, method: req.method, route: routePath, status, ms: Date.now() - started, code: errCode, sqlstate });
    }
  }

  // Xoá tài khoản hai pha: (1) dữ liệu eos trong giao dịch DB, COMMIT; (2) xoá người dùng Auth bằng Admin API (khoá chỉ ở máy chủ).
  async function deleteAccount(claims) {
    const dataResult = await db.withUser(claims, async (q) => (await q('select eos.delete_my_account_data($1) as r', ['DELETE_MY_ACCOUNT'])).rows[0].r);
    const { supabaseUrl, serviceKey } = cfg.accountDeletion;
    let ok = false;
    try {
      const res = await fetchImpl(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(claims.sub)}`, {
        method: 'DELETE', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      });
      ok = res.ok || res.status === 404;
      await res.body?.cancel?.();
    } catch { ok = false; }
    if (!ok) throw new ApiError(503, 'account_deletion_incomplete', { retry: 'backoff', headers: { 'Retry-After': '60' } });
    return { dataDeleted: true, authUserDeleted: true, data: dataResult };
  }

  return { handle, config: cfg };
}

export const CLIENT_IP_SOURCES = ['xff-rightmost', 'cf-connecting-ip', 'x-real-ip', 'none'];
const IP_RE = /^[0-9A-Fa-f:.]{2,45}$/;

export function resolveClientIpConfig(config = {}) {
  if (config.trustForwardedFor === false) return { source: 'none', trustedHops: 1 }; // tương thích cấu hình cũ
  const src = config.clientIpSource || 'xff-rightmost';
  if (!CLIENT_IP_SOURCES.includes(src)) throw new Error(`EOS_CLIENT_IP_SOURCE không hợp lệ: ${src}`);
  const hops = config.trustedProxyHops == null ? 1 : Number(config.trustedProxyHops);
  if (!Number.isInteger(hops) || hops < 1 || hops > 5) throw new Error('EOS_TRUSTED_PROXY_HOPS phải là số nguyên 1..5');
  return { source: src, trustedHops: hops };
}

// IDA-05-004: trước đây lấy phần tử ngoài cùng BÊN TRÁI của X-Forwarded-For — do client tự đặt → đổi mỗi yêu cầu để né giới hạn
// và đẩy khách thật khỏi bảng đếm (FIFO). Nay: header đơn do proxy đặt (khi được cấu hình rõ) hoặc hop thứ N tính từ BÊN PHẢI.
export function clientIp(req, ipCfg = { source: 'xff-rightmost', trustedHops: 1 }) {
  const ok = (v) => (v && IP_RE.test(v) ? v : 'unknown');
  switch (ipCfg.source) {
    case 'none': return 'unknown';
    case 'cf-connecting-ip': return ok((req.headers.get('cf-connecting-ip') || '').trim());
    case 'x-real-ip': return ok((req.headers.get('x-real-ip') || '').trim());
    default: {
      const xff = req.headers.get('x-forwarded-for');
      if (!xff) return 'unknown';
      const hops = xff.split(',').map((x) => x.trim()).filter(Boolean);
      return hops.length >= ipCfg.trustedHops ? ok(hops[hops.length - ipCfg.trustedHops]) : 'unknown';
    }
  }
}

async function readJson(req, max) {
  const len = req.headers.get('content-length');
  if (len != null && /^\d+$/.test(len) && Number(len) > max) throw new ApiError(413, 'payload_too_large', { retry: 'split' });
  if (!req.body) return null;
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try { await reader.cancel(); } catch { /* bỏ qua */ }
      throw new ApiError(413, 'payload_too_large', { retry: 'split' });
    }
    chunks.push(value);
  }
  if (total === 0) return null;
  const ct = req.headers.get('content-type') || '';
  if (!/^application\/json\s*(;|$)/i.test(ct)) throw new ApiError(415, 'unsupported_media_type');
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { throw new ApiError(400, 'invalid_json'); }
  try { return JSON.parse(text); } catch { throw new ApiError(400, 'invalid_json'); }
}

function json(status, data, headers) {
  return new Response(JSON.stringify(data === undefined ? null : data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      ...headers,
    },
  });
}

function defaultLog(entry) {
  console.log(JSON.stringify({ t: new Date().toISOString(), svc: 'eos-api', ...entry }));
}
