/*
 * LAC AI Copilot — AuthClient (v0.3.0): đăng nhập Supabase Auth bằng MÃ OTP email 6 số.
 *  • Không dùng thông tin đăng nhập STUDY4, không đọc cookie, không mở trang chuyển hướng (OTP không cần redirect/PKCE).
 *  • Token chỉ nằm trong AuthStore (IndexedDB riêng của service worker); không bao giờ ở URL, không ghi log.
 *  • Làm mới token "single-flight": nhiều lời gọi đồng thời dùng chung MỘT lần gọi /token (tránh xoay vòng refresh token bị đua).
 *  • Chỉ gọi mạng tới đúng origin đã cấu hình VÀ đã được người dùng cấp quyền host (chrome.permissions).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  const ORIGIN_RE = /^(https:\/\/[a-z0-9]{8,40}\.supabase\.co|http:\/\/(127\.0\.0\.1|localhost):54321)$/;
  const EMAIL_RE = /^[^\s@<>()]{1,64}@[^\s@<>()]{1,190}\.[a-z]{2,24}$/i;
  const REFRESH_MARGIN_MS = 60000;

  class AuthError extends Error {
    constructor(code, { status = 0, retryAfter = null } = {}) {
      super(code);
      this.code = code;
      this.status = status;
      this.retryAfter = retryAfter;
    }
  }

  function maskEmail(email) {
    const [u, d] = String(email).split('@');
    if (!d) return null;
    return (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '***') + '@' + d;
  }

  class AuthClient {
    constructor({ store, fetchImpl, now, hasPermission } = {}) {
      this.store = store;
      this.fetch = fetchImpl || ((...a) => root.fetch(...a));
      this.now = now || (() => Date.now());
      // Mặc định: kiểm quyền host qua chrome.permissions (không có chrome → test cấp quyền tường minh).
      this.hasPermission = hasPermission || (async (origin) => {
        if (!root.chrome || !root.chrome.permissions) return false;
        return root.chrome.permissions.contains({ origins: [origin + '/*'] });
      });
      this._refreshing = null;
    }

    static validateConfig(cfg) {
      const url = String((cfg && cfg.supabaseUrl) || '').trim().replace(/\/+$/, '');
      const key = String((cfg && cfg.publishableKey) || '').trim();
      if (!ORIGIN_RE.test(url)) throw new AuthError('invalid_url');
      // Khoá publishable/anon: công khai theo thiết kế, nhưng KHÔNG được là khoá bí mật/service-role.
      if (!/^[A-Za-z0-9._-]{20,400}$/.test(key) || /^sb_secret_/.test(key)) throw new AuthError('invalid_key');
      if (key.split('.').length === 3) {
        try {
          const p = JSON.parse(atobUrl(key.split('.')[1]));
          if (p && p.role && p.role !== 'anon') throw new AuthError('secret_key_rejected');
        } catch (e) {
          if (e instanceof AuthError) throw e;
        }
      }
      return { supabaseUrl: url, publishableKey: key };
    }

    async config() { return (await this.store.get('config')) || null; }
    async setConfig(cfg) { return this.store.set('config', AuthClient.validateConfig(cfg)); }

    async _call(path, { method = 'POST', body, token } = {}) {
      const cfg = await this.config();
      if (!cfg) throw new AuthError('not_configured');
      if (!(await this.hasPermission(cfg.supabaseUrl))) throw new AuthError('permission_missing');
      const headers = { apikey: cfg.publishableKey, 'content-type': 'application/json' };
      if (token) headers.authorization = 'Bearer ' + token;
      let res;
      try {
        res = await this.fetch(cfg.supabaseUrl + '/auth/v1' + path, { method, headers, body: body ? JSON.stringify(body) : undefined, credentials: 'omit', cache: 'no-store' });
      } catch (_) {
        throw new AuthError('network');
      }
      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }
      if (!res.ok) {
        const ra = Number(res.headers && res.headers.get && res.headers.get('retry-after')) || null;
        const code = res.status === 429 ? 'rate_limited' : res.status >= 500 ? 'server' : (data && (data.error_code || data.code)) || 'rejected';
        throw new AuthError(String(code).slice(0, 40), { status: res.status, retryAfter: ra });
      }
      return data;
    }

    async requestOtp(email) {
      const e = String(email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(e)) throw new AuthError('invalid_email');
      await this._call('/otp', { body: { email: e, create_user: true } });
      return { sent: true, emailMasked: maskEmail(e) };
    }

    async verifyOtp(email, code) {
      const e = String(email || '').trim().toLowerCase();
      const c = String(code || '').trim();
      if (!EMAIL_RE.test(e)) throw new AuthError('invalid_email');
      if (!/^\d{6}$/.test(c)) throw new AuthError('invalid_code');
      const s = await this._call('/verify', { body: { type: 'email', email: e, token: c } });
      return this._saveSession(s, maskEmail(e));
    }

    async _saveSession(s, emailMasked) {
      if (!s || typeof s.access_token !== 'string' || typeof s.refresh_token !== 'string' || !s.user || !s.user.id) throw new AuthError('bad_session');
      const prev = await this.store.get('session');
      const session = {
        accessToken: s.access_token,
        refreshToken: s.refresh_token,
        expiresAt: Number.isFinite(s.expires_at) ? s.expires_at * 1000 : this.now() + (Number(s.expires_in) || 3600) * 1000,
        userId: String(s.user.id).toLowerCase(),
        emailMasked: emailMasked || (prev && prev.emailMasked) || null,
      };
      await this.store.set('session', session);
      return { userId: session.userId, emailMasked: session.emailMasked };
    }

    async session() { return (await this.store.get('session')) || null; }

    /** Token còn hạn (làm mới nếu sắp hết hạn). null = chưa đăng nhập / cần đăng nhập lại. */
    async getAccessToken({ forceRefresh = false } = {}) {
      const s = await this.session();
      if (!s) return null;
      if (!forceRefresh && s.expiresAt - this.now() > REFRESH_MARGIN_MS) return s.accessToken;
      const r = await this.refresh();
      return r ? r.accessToken : null;
    }

    /** Single-flight: mọi lời gọi đồng thời chờ chung một Promise. */
    refresh() {
      if (!this._refreshing) {
        this._refreshing = this._doRefresh().finally(() => { this._refreshing = null; });
      }
      return this._refreshing;
    }

    async _doRefresh() {
      const s = await this.session();
      if (!s) return null;
      try {
        const data = await this._call('/token?grant_type=refresh_token', { body: { refresh_token: s.refreshToken } });
        if (!data || !data.user || String(data.user.id).toLowerCase() !== s.userId) throw new AuthError('account_mismatch');
        await this._saveSession(data, s.emailMasked);
        return this.session();
      } catch (e) {
        // Refresh token bị từ chối (đã đăng xuất / bị thu hồi) → xoá phiên: cần đăng nhập lại. Lỗi mạng → giữ phiên để thử lại.
        if (e instanceof AuthError && e.status >= 400 && e.status < 500 && e.status !== 429) {
          await this.store.remove('session');
          await this.store.set('reauthRequired', { userId: s.userId, at: this.now() });
          return null;
        }
        throw e;
      }
    }

    /** Đăng xuất: thu hồi phiên ở máy chủ (nếu được) rồi xoá token trên máy. Dữ liệu học tập cục bộ giữ nguyên. */
    async signOut() {
      const s = await this.session();
      if (s) {
        try { await this._call('/logout', { token: s.accessToken }); } catch (_) { /* vẫn xoá token cục bộ */ }
      }
      await this.store.remove('session');
      await this.store.remove('reauthRequired');
      return { signedOut: true, userId: s ? s.userId : null };
    }
  }

  function atobUrl(s) {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    if (typeof atob === 'function') return atob(b + '='.repeat((4 - (b.length % 4)) % 4));
    return Buffer.from(b, 'base64').toString('utf8');
  }

  AuthClient.AuthError = AuthError;
  AuthClient.maskEmail = maskEmail;
  AuthClient.ORIGIN_RE = ORIGIN_RE;
  LAC.AuthClient = AuthClient;
  if (typeof module !== 'undefined' && module.exports) module.exports = AuthClient;
})(typeof globalThis !== 'undefined' ? globalThis : self);
