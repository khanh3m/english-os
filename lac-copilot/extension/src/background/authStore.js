/*
 * LAC AI Copilot — AuthStore (v0.3.0): IndexedDB RIÊNG "lac-auth", chỉ service worker dùng.
 *  • Không nằm trong chrome.storage (content script đọc được chrome.storage.local) → token không bao giờ lộ cho trang STUDY4.
 *  • Không bị "Xoá dữ liệu cục bộ" xoá: con trỏ kéo về, cửa sổ đồng bộ và thiết bị phải sống sót để dữ liệu đã xoá không tự quay lại.
 *  • Không lưu email đầy đủ (chỉ dạng che), không lưu mật khẩu (đăng nhập bằng mã OTP), không lưu gì của STUDY4.
 * Khoá:
 *   config                 {supabaseUrl, publishableKey}
 *   session                {accessToken, refreshToken, expiresAt, userId, emailMasked}
 *   windows                [{accountId, from, to}]
 *   account:<userId>       {deviceId, deviceLabel, consent{activity,knowledge}, includeHistory, paused, deviceRevoked,
 *                           generationCutoff, dataGeneration, pull{note,review_item,knowledge}, tombstoneCursor, lastRun, ...}
 *   export                 trạng thái xuất đám mây đang chạy (tiếp tục được khi bị gián đoạn)
 * Store "exportChunks": các trang xuất ({key: jobId:n, section, items}).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const NAME = 'lac-auth';
  const VERSION = 1;

  const reqP = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

  class AuthStore {
    constructor(factory, name) {
      this.factory = factory || root.indexedDB;
      this.name = name || NAME;
      this._p = null;
    }

    open() {
      if (this._p) return this._p;
      this._p = new Promise((resolve, reject) => {
        const req = this.factory.open(this.name, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
          if (!db.objectStoreNames.contains('exportChunks')) db.createObjectStore('exportChunks', { keyPath: 'key' });
        };
        req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
        req.onerror = () => reject(req.error);
      });
      this._p.catch(() => (this._p = null));
      return this._p;
    }

    async get(key) {
      const db = await this.open();
      const row = await reqP(db.transaction('kv', 'readonly').objectStore('kv').get(key));
      return row ? row.value : undefined;
    }

    async set(key, value) {
      const db = await this.open();
      await reqP(db.transaction('kv', 'readwrite').objectStore('kv').put({ key, value }));
      return value;
    }

    async remove(key) {
      const db = await this.open();
      await reqP(db.transaction('kv', 'readwrite').objectStore('kv').delete(key));
    }

    async update(key, fn, init) {
      const cur = await this.get(key);
      const next = fn(cur === undefined ? (typeof init === 'function' ? init() : init) : cur);
      await this.set(key, next);
      return next;
    }

    account(userId) { return this.get('account:' + userId); }
    updateAccount(userId, fn) {
      return this.update('account:' + userId, fn, () => AuthStore.newAccount());
    }

    async putChunk(key, value) {
      const db = await this.open();
      await reqP(db.transaction('exportChunks', 'readwrite').objectStore('exportChunks').put({ key, ...value }));
    }
    async chunks(prefix) {
      const db = await this.open();
      const all = await reqP(db.transaction('exportChunks', 'readonly').objectStore('exportChunks').getAll());
      return all.filter((c) => c.key.startsWith(prefix + ':')).sort((a, b) => a.n - b.n);
    }
    async clearChunks() {
      const db = await this.open();
      await reqP(db.transaction('exportChunks', 'readwrite').objectStore('exportChunks').clear());
    }

    static newAccount() {
      return {
        deviceId: null, deviceLabel: null, consent: { activity: false, knowledge: false }, includeHistory: false, paused: false,
        deviceRevoked: false, generationCutoff: null, dataGeneration: null, pull: {}, tombstoneCursor: 0, lastRun: null,
      };
    }
  }

  AuthStore.DB_NAME = NAME;
  LAC.AuthStore = AuthStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = AuthStore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
