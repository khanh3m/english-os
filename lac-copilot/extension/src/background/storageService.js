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
    }

    // ---------- Settings ----------
    async getSettings() {
      const { settings } = await this.local.get('settings');
      const merged = U.deepMerge(U.deepClone(C.DEFAULT_SETTINGS), settings || {});
      merged.features.aiAssist = false; // không thể bật trong v0.1
      return merged;
    }

    async updateSettings(patch) {
      const cur = await this.getSettings();
      const next = U.deepMerge(cur, patch || {});
      next.features.aiAssist = false;
      next.schemaVersion = C.SCHEMA_VERSION;
      await this.local.set({ settings: next });
      return next;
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
      // replace = true: trang mới được tải trong tab → bỏ toàn bộ trạng thái của trang trước.
      const base = replace ? { tabId } : (await this.getTabState(tabId)) || { tabId };
      const next = { ...base, ...patch, tabId, updatedAt: Date.now() };
      await this.sessionArea.set({ [TAB_PREFIX + tabId]: next });
      return next;
    }

    async removeTabState(tabId) {
      await this.sessionArea.remove(TAB_PREFIX + tabId);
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

    async updateDiagnostics(fn) {
      const cur = await this.getDiagnostics();
      const next = fn(U.deepClone(cur)) || cur;
      if (next.errors && next.errors.length > 50) next.errors = next.errors.slice(-50);
      await this.local.set({ diagnostics: next });
      return next;
    }

    // ---------- Xoá dữ liệu ----------
    async clearAll({ keepSettings = true } = {}) {
      const settings = keepSettings ? await this.getSettings() : null;
      if (this.db) await this.db.clearAll();
      await this.local.clear();
      await this.sessionArea.clear();
      if (settings) await this.local.set({ settings });
    }
  }

  StorageService.OUTBOX_PREFIX = OUTBOX_PREFIX;
  StorageService.memoryArea = memoryArea;
  LAC.StorageService = StorageService;
  if (typeof module !== 'undefined' && module.exports) module.exports = StorageService;
})(typeof globalThis !== 'undefined' ? globalThis : self);
