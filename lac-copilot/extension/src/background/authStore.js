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
      const p = (this._p = new Promise((resolve, reject) => {
        const req = this.factory.open(this.name, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
          if (!db.objectStoreNames.contains('exportChunks')) db.createObjectStore('exportChunks', { keyPath: 'key' });
        };
        req.onsuccess = () => {
          // WP1.2 (IDA-02-002, cùng nguyên nhân gốc với Db): bỏ handle đã đóng để lần sau mở kết nối mới.
          const db = req.result;
          const drop = () => { if (this._p === p) this._p = null; };
          db.onversionchange = () => { drop(); db.close(); };
          db.onclose = drop;
          resolve(db);
        };
        req.onerror = () => reject(req.error);
      }));
      p.catch(() => { if (this._p === p) this._p = null; });
      return p;
    }

    /** Mở transaction; handle đã đóng mà chưa nhận sự kiện (InvalidStateError) → thử lại một lần với kết nối mới. */
    async _tx(store, mode) {
      const db = await this.open();
      try {
        return db.transaction(store, mode);
      } catch (e) {
        if (!e || e.name !== 'InvalidStateError') throw e;
        if (this._p === null || (await this._p.catch(() => null)) === db) this._p = null;
        return (await this.open()).transaction(store, mode);
      }
    }

    async get(key) {
      const row = await reqP((await this._tx('kv', 'readonly')).objectStore('kv').get(key));
      return row ? row.value : undefined;
    }

    async set(key, value) {
      await reqP((await this._tx('kv', 'readwrite')).objectStore('kv').put({ key, value }));
      return value;
    }

    async remove(key) {
      await reqP((await this._tx('kv', 'readwrite')).objectStore('kv').delete(key));
    }

    /** WP1.2 (IDA-02-003, cùng loại lỗi): đọc-sửa-ghi được tuần tự hoá THEO KHOÁ → hai cập nhật đồng thời không ghi đè nhau. */
    update(key, fn, init) {
      this._locks = this._locks || new Map();
      const prev = this._locks.get(key) || Promise.resolve();
      const run = prev.then(async () => {
        const cur = await this.get(key);
        const next = fn(cur === undefined ? (typeof init === 'function' ? init() : init) : cur);
        await this.set(key, next);
        return next;
      });
      const tail = run.catch(() => {});
      this._locks.set(key, tail);
      tail.then(() => { if (this._locks.get(key) === tail) this._locks.delete(key); });
      return run;
    }

    account(userId) { return this.get('account:' + userId); }
    updateAccount(userId, fn) {
      return this.update('account:' + userId, fn, () => AuthStore.newAccount());
    }

    async putChunk(key, value) {
      await reqP((await this._tx('exportChunks', 'readwrite')).objectStore('exportChunks').put({ key, ...value }));
    }
    async chunks(prefix) {
      const all = await reqP((await this._tx('exportChunks', 'readonly')).objectStore('exportChunks').getAll());
      return all.filter((c) => c.key.startsWith(prefix + ':')).sort((a, b) => a.n - b.n);
    }
    async clearChunks() {
      await reqP((await this._tx('exportChunks', 'readwrite')).objectStore('exportChunks').clear());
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
