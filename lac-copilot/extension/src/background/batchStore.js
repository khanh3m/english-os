/*
 * LAC AI Copilot — BatchStore (v0.3.0): lô đồng bộ bền trong IndexedDB (store syncBatches).
 * Một lô được GHI TRƯỚC khi gửi: {batchId, kind, itemIds, payload (nguyên văn), payloadHash, accountId, deviceId, epoch, attempts,
 * nextAttemptAt, status, createdAt, lastError}. Nhờ vậy:
 *   • mất mạng / máy chủ đã commit nhưng mất phản hồi / service worker bị dừng → gửi lại CÙNG batchId + CÙNG payload → máy chủ phát lại biên nhận;
 *   • hai lần kích hoạt đồng thời không tạo hai lô cho cùng bản ghi (mục thuộc lô đang mở bị loại khỏi lô mới).
 * status: open (chưa có biên nhận) | done (đã có biên nhận) | abandoned (bỏ, mục trở về hàng đợi với batchId MỚI).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const P = LAC.SyncPolicy || require('./syncPolicy.js');

  class BatchStore {
    constructor({ db, now } = {}) {
      this.db = db;
      this.now = now || (() => Date.now());
    }

    async create({ batchId, kind, itemIds, payload, accountId, deviceId, epoch }) {
      const rec = {
        batchId, kind, itemIds: [...itemIds], payload, payloadHash: P.hash(payload), accountId, deviceId, epoch,
        attempts: 0, nextAttemptAt: null, status: 'open', createdAt: this.now(), updatedAt: this.now(), lastError: null,
      };
      await this.db.write([{ store: 'syncBatches', type: 'put', value: rec }]);
      return rec;
    }

    get(batchId) { return this.db.get('syncBatches', batchId); }

    async open(kind) {
      const all = await this.db.getAllByIndex('syncBatches', 'byStatus', 'open');
      return all.filter((b) => !kind || b.kind === kind).sort((a, b) => a.createdAt - b.createdAt);
    }

    async update(batchId, patch) {
      const b = await this.get(batchId);
      if (!b) return null;
      const next = { ...b, ...patch, updatedAt: this.now() };
      await this.db.write([{ store: 'syncBatches', type: 'put', value: next }]);
      return next;
    }

    /** Dọn lô đã xong/bỏ cũ hơn N ngày (lô "open" không bao giờ bị dọn tự động). */
    async prune(days = 7) {
      const cutoff = this.now() - days * 86400000;
      const old = [];
      for (const st of ['done', 'abandoned']) {
        for (const b of await this.db.getAllByIndex('syncBatches', 'byStatus', st)) if (b.updatedAt < cutoff) old.push(b.batchId);
      }
      await this.db.write(old.map((key) => ({ store: 'syncBatches', type: 'delete', key })));
      return old.length;
    }

    async stats() {
      const out = {};
      for (const st of ['open', 'done', 'abandoned']) out[st] = await this.db.count('syncBatches', 'byStatus', st);
      return out;
    }
  }

  LAC.BatchStore = BatchStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = BatchStore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
