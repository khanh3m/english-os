/*
 * LAC AI Copilot — ApiClient (v0.3.0): gọi eos-api (Supabase Edge Function) bằng access token của chính người dùng.
 *  • Chỉ tới `${supabaseUrl}/functions/v1/eos-api` đã cấu hình + đã được cấp quyền host.
 *  • Token chỉ ở header Authorization. Không gửi cookie (credentials: 'omit'). Timeout 30 s.
 *  • 401 → làm mới token (single-flight) và thử lại đúng 1 lần.
 *  • Trả lỗi đã phân loại theo `retry` của máy chủ (never/reauth/consent/register_device/resync/diagnose/split/backoff…).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util || require('../shared/util.js');

  class ApiError extends Error {
    constructor({ status = 0, code = 'network', retry = 'backoff', retryAfter = null, field = null, reason = null } = {}) {
      super(code);
      this.status = status;
      this.code = code;
      this.retry = retry;
      this.retryAfter = retryAfter;
      this.field = field;
      this.reason = reason;
    }
  }

  class ApiClient {
    constructor({ auth, fetchImpl, timeoutMs = 30000 } = {}) {
      this.auth = auth;
      this.fetch = fetchImpl || ((...a) => root.fetch(...a));
      this.timeoutMs = timeoutMs;
    }

    async request(method, path, body, { auth = true } = {}) {
      const cfg = await this.auth.config();
      if (!cfg) throw new ApiError({ code: 'not_configured', retry: 'never' });
      if (!(await this.auth.hasPermission(cfg.supabaseUrl))) throw new ApiError({ code: 'permission_missing', retry: 'never' });
      let token = null;
      if (auth) {
        try {
          token = await this.auth.getAccessToken();
        } catch (_) {
          throw new ApiError({ code: 'network', retry: 'backoff' });
        }
        if (!token) throw new ApiError({ status: 401, code: 'auth_required', retry: 'reauth' });
      }
      let res = await this._send(cfg, method, path, body, token);
      if (res.status === 401 && auth) {
        let fresh = null;
        try { fresh = await this.auth.getAccessToken({ forceRefresh: true }); } catch (_) { fresh = null; }
        if (!fresh) throw new ApiError({ status: 401, code: 'auth_required', retry: 'reauth' });
        res = await this._send(cfg, method, path, body, fresh);
      }
      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }
      if (res.ok) return data;
      const e = (data && data.error) || {};
      const ra = Number(res.headers.get('retry-after')) || (Number.isFinite(e.retryAfterSeconds) ? e.retryAfterSeconds : null);
      throw new ApiError({
        status: res.status,
        code: typeof e.code === 'string' ? e.code : res.status >= 500 ? 'service_unavailable' : 'http_' + res.status,
        retry: typeof e.retry === 'string' ? e.retry : res.status >= 500 || res.status === 429 ? 'backoff' : 'never',
        retryAfter: ra,
        field: typeof e.field === 'string' ? e.field : null,
        reason: typeof e.reason === 'string' ? e.reason : null,
      });
    }

    async _send(cfg, method, path, body, token) {
      const headers = { 'x-request-id': U.uuid(), apikey: cfg.publishableKey };
      if (token) headers.authorization = 'Bearer ' + token;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
      try {
        return await this.fetch(cfg.supabaseUrl + '/functions/v1/eos-api' + path, {
          method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined,
        });
      } catch (_) {
        // Mất mạng / timeout: KHÔNG biết máy chủ đã commit hay chưa → người gọi thử lại với CÙNG batchId.
        throw new ApiError({ code: 'network', retry: 'backoff' });
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  ApiClient.ApiError = ApiError;
  LAC.ApiClient = ApiClient;
  if (typeof module !== 'undefined' && module.exports) module.exports = ApiClient;
})(typeof globalThis !== 'undefined' ? globalThis : self);
