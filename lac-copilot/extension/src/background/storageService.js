/*
 * LAC AI Copilot — StorageService
 *  - chrome.storage.local   : settings, diagnostics, outbox:<instanceId> (do content script ghi)
 *  - chrome.storage.session : trạng thái theo tab (mất khi đóng trình duyệt — đúng ý đồ)
 *  - IndexedDB (Db)         : sessions, events (EventQueue), results, notes, reviewItems, knowledge
 * Không lưu cookie, token, userId hay bất kỳ dữ liệu tài khoản nào.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');

  const OUTBOX_PREFIX = 'outbox:';
  const TAB_PREFIX = 'tab:';

  /** Bộ nhớ thay thế khi không có chrome.storage (kiểm thử). */
  function memoryArea() {
    const data = new Map();
    return {
      async get(keys) {
        if (keys == null) return Object.fromEntries(data);
        const arr = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of arr) if (data.has(k)) out[k] = U.deepClone(data.get(k));
        return out;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) data.set(k, U.deepClone(v));
      },
      async remove(keys) {
        for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k);
      },
      async clear() {
        data.clear();
      },
    };
  }

  class StorageService {
    constructor({ db, local, session } = {}) {
      const ch = root.chrome && root.chrome.storage;
      this.db = db;
      this.local = local || (ch && ch.local) || memoryArea();
      this.sessionArea = session || (ch && ch.session) || memoryArea();
      this._locks = new Map();
    }

    /**
     * WP1.2 (IDA-02-003): tuần tự hoá đọc-sửa-ghi THEO KHOÁ lưu trữ. chrome.storage là bất đồng bộ (IPC) — trước đây nhiều
     * cập nhật đồng thời cùng đọc một ảnh chụp cũ rồi ghi đè nhau (10 lỗi chẩn đoán ghi đồng thời chỉ còn 1).
     * Lỗi của một lần cập nhật không chặn các lần sau. Nhiều khoá: lấy theo thứ tự cố định → không khoá chéo.
     */
    _withLock(keys, fn) {
      const list = [...new Set(Array.isArray(keys) ? keys : [keys])].sort();
      const prev = Promise.all(list.map((k) => this._locks.get(k) || Promise.resolve()));
      const run = prev.then(() => fn());
      const tail = run.then(
        () => undefined,
        () => undefined
      );
      for (const k of list) this._locks.set(k, tail);
      tail.then(() => {
        for (const k of list) if (this._locks.get(k) === tail) this._locks.delete(k);
      });
      return run;
    }

    // ---------- Settings ----------
    async getSettings() {
      const { settings } = await this.local.get('settings');
      const merged = U.deepMerge(U.deepClone(C.DEFAULT_SETTINGS), settings || {});
      merged.features.aiAssist = false; // không thể bật trong v0.1
      return merged;
    }

    updateSettings(patch) {
      return this._withLock('settings', async () => {
        const cur = await this.getSettings();
        const next = U.deepMerge(cur, patch || {});
        next.features.aiAssist = false;
        next.schemaVersion = C.SCHEMA_VERSION;
        await this.local.set({ settings: next });
        return next;
      });
    }

    // ---------- Tab state (storage.session) ----------
    async getTabState(tabId) {
      if (tabId == null) return null;
      const k = TAB_PREFIX + tabId;
      const o = await this.sessionArea.get(k);
      return o[k] || null;
    }

    async setTabState(tabId, patch, { replace = false } = {}) {
      if (tabId == null) return null;
      return this._withLock(TAB_PREFIX + tabId, async () => {
        // replace = true: trang mới được tải trong tab → bỏ toàn bộ trạng thái của trang trước.
        const base = replace ? { tabId } : (await this.getTabState(tabId)) || { tabId };
        const next = { ...base, ...patch, tabId, updatedAt: Date.now() };
        await this.sessionArea.set({ [TAB_PREFIX + tabId]: next });
        return next;
      });
    }

    removeTabState(tabId) {
      return this._withLock(TAB_PREFIX + tabId, () => this.sessionArea.remove(TAB_PREFIX + tabId));
    }

    // ---------- Outbox (content script ghi khi chưa gửi được) ----------
    async listOutboxes() {
      const all = await this.local.get(null);
      return Object.entries(all)
        .filter(([k]) => k.startsWith(OUTBOX_PREFIX))
        .map(([key, value]) => ({ key, ...(value || {}) }));
    }

    async removeOutbox(key) {
      await this.local.remove(key);
    }

    // ---------- Diagnostics ----------
    async getDiagnostics() {
      const { diagnostics } = await this.local.get('diagnostics');
      return diagnostics || { swStarts: 0, lastSwStartAt: null, errors: [], lastIngestAt: null, ingestCount: 0, rejected: 0 };
    }

    updateDiagnostics(fn) {
      return this._withLock('diagnostics', async () => {
        const cur = await this.getDiagnostics();
        const next = fn(U.deepClone(cur)) || cur;
        if (next.errors && next.errors.length > 50) next.errors = next.errors.slice(-50);
        await this.local.set({ diagnostics: next });
        return next;
      });
    }

    // ---------- Xoá dữ liệu ----------
    /**
     * "Thế hệ dữ liệu" (v0.1.1). Tăng mỗi lần người dùng xoá dữ liệu; content script gắn epoch vào mọi event
     * và service worker bỏ event/outbox có epoch cũ → dữ liệu trước thời điểm xoá không bao giờ quay lại.
     */
    async getEpoch() {
      const { dataEpoch } = await this.local.get('dataEpoch');
      return Number.isInteger(dataEpoch) && dataEpoch >= 0 ? dataEpoch : 0;
    }

    /**
     * Xoá toàn bộ dữ liệu cục bộ. Thứ tự quan trọng (chạy trong mutex của service worker):
     *   1. tăng dataEpoch TRƯỚC → content script nhận onChanged, bỏ event đang chờ, xoá outbox của mình;
     *   2. xoá IndexedDB; 3. xoá mọi khoá khác trong chrome.storage.local (outbox, diagnostics…) và storage.session.
     * Không dùng local.clear() để settings không "chớp" về mặc định (tránh content script tưởng người dùng rút đồng ý).
     */
    clearAll(opts) {
      // Giữ khoá chẩn đoán + cài đặt + thế hệ trong lúc xoá → một cập nhật chẩn đoán đang dở không ghi lại dữ liệu cũ sau khi xoá.
      return this._withLock(['diagnostics', 'settings', 'dataEpoch'], () => this._clearAll(opts));
    }

    async _clearAll({ keepSettings = true } = {}) {
      const epoch = (await this.getEpoch()) + 1;
      await this.local.set({ dataEpoch: epoch });
      if (this.db) await this.db.clearAll();
      const all = await this.local.get(null);
      const keep = new Set(['dataEpoch', ...(keepSettings ? ['settings'] : [])]);
      const drop = Object.keys(all).filter((k) => !keep.has(k));
      if (drop.length) await this.local.remove(drop);
      await this.sessionArea.clear();
      return epoch;
    }
  }

  StorageService.OUTBOX_PREFIX = OUTBOX_PREFIX;
  StorageService.memoryArea = memoryArea;
  LAC.StorageService = StorageService;
  if (typeof module !== 'undefined' && module.exports) module.exports = StorageService;
})(typeof globalThis !== 'undefined' ? globalThis : self);
