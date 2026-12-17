/*
 * LAC AI Copilot — Db (IndexedDB wrapper, origin của extension)
 * Dùng chung cho service worker (ghi) và side panel (đọc). Mọi thao tác ghi gom thành MỘT transaction
 * nhiều store → all-or-nothing: service worker bị dừng giữa chừng thì không có dữ liệu ghi dở.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  const DB_NAME = 'lac-copilot';
  // v2 (extension 0.3.0): thêm store sổ sách đồng bộ đám mây — KHÔNG đổi store/bản ghi dữ liệu học tập (schema client vẫn 1.2.0).
  const DB_VERSION = 2;
  const STORES = {
    events: {
      keyPath: 'eventId',
      indexes: [
        ['bySyncStatus', 'syncStatus'],
        ['bySession', 'sessionId'],
        ['byGlobalSeq', 'globalSeq', { unique: true }],
      ],
    },
    sessions: {
      keyPath: 'sessionId',
      indexes: [
        ['byExamKey', 'examKey'],
        ['byStatus', 'status'],
        ['byTestId', 'testId'],
        ['byUpdatedAt', 'updatedAt'],
      ],
    },
    results: { keyPath: 'resultId', indexes: [['bySession', 'sessionId']] },
    notes: { keyPath: 'noteId', indexes: [['bySession', 'sessionId']] },
    reviewItems: {
      keyPath: 'reviewItemId',
      indexes: [
        ['byResult', 'resultId'],
        ['bySession', 'sessionId'],
      ],
    },
    knowledge: { keyPath: 'knowledgeId', indexes: [['byType', 'type']] },
    meta: { keyPath: 'key', indexes: [] },
    // Lô đồng bộ BỀN: batchId + payload nguyên văn được lưu TRƯỚC khi gửi → thử lại luôn dùng cùng batchId và cùng nội dung.
    syncBatches: { keyPath: 'batchId', indexes: [['byStatus', 'status']] },
    // Revision máy chủ + băm nội dung đã đồng bộ của từng thực thể, theo tài khoản (id = accountId|type|key).
    entitySync: { keyPath: 'id', indexes: [['byAccount', 'accountId']] },
    // Xung đột/việc cần người dùng quyết (revision, đã xoá trên máy chủ, trùng kiến thức).
    conflicts: { keyPath: 'id', indexes: [['byAccount', 'accountId']] },
  };

  const KEEP_ON_CLEAR = Object.freeze(['entitySync']);
  const reqP = (req) =>
    new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  class Db {
    constructor(factory, name) {
      this.factory = factory || root.indexedDB;
      this.name = name || DB_NAME;
      this._p = null;
    }

    open() {
      if (this._p) return this._p;
      this._p = new Promise((resolve, reject) => {
        const req = this.factory.open(this.name, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const [name, def] of Object.entries(STORES)) {
            if (db.objectStoreNames.contains(name)) continue;
            const st = db.createObjectStore(name, { keyPath: def.keyPath });
            for (const [iname, kp, opts] of def.indexes) st.createIndex(iname, kp, opts || {});
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => db.close();
          resolve(db);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB bị chặn (blocked)'));
      });
      this._p.catch(() => (this._p = null));
      return this._p;
    }

    async get(store, key) {
      const db = await this.open();
      return reqP(db.transaction(store, 'readonly').objectStore(store).get(key));
    }

    async getAll(store) {
      const db = await this.open();
      return reqP(db.transaction(store, 'readonly').objectStore(store).getAll());
    }

    async getAllByIndex(store, index, value) {
      const db = await this.open();
      return reqP(db.transaction(store, 'readonly').objectStore(store).index(index).getAll(value));
    }

    async count(store, index, value) {
      const db = await this.open();
      const st = db.transaction(store, 'readonly').objectStore(store);
      return reqP(index ? st.index(index).count(value) : st.count());
    }

    /**
     * Ghi nhiều thao tác trong MỘT transaction.
     * @param {Array<{store:string,type:'put'|'add'|'delete'|'clear',value?:any,key?:any}>} ops
     */
    async write(ops) {
      if (!ops || !ops.length) return;
      // v0.2.0: kiểm tra TRƯỚC khi mở transaction — trước đây op không hợp lệ ở giữa danh sách làm Promise reject
      // nhưng các thao tác đã gửi trước đó vẫn được commit (không nguyên tử).
      for (const op of ops) {
        if (!op || !STORES[op.store] || !['put', 'add', 'delete', 'clear'].includes(op.type)) {
          throw new Error('Db.write: op không hợp lệ ' + (op && op.type) + '@' + (op && op.store));
        }
      }
      const db = await this.open();
      const stores = [...new Set(ops.map((o) => o.store))];
      return new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(stores, 'readwrite');
        } catch (e) {
          reject(e);
          return;
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
        try {
          for (const op of ops) {
            const st = tx.objectStore(op.store);
            if (op.type === 'put') st.put(op.value);
            else if (op.type === 'add') st.add(op.value);
            else if (op.type === 'delete') st.delete(op.key);
            else st.clear();
          }
        } catch (e) {
          // vd DataCloneError / thiếu keyPath: huỷ CẢ transaction để không ghi dở.
          try {
            tx.abort();
          } catch (_) {
            /* đã kết thúc */
          }
          reject(e);
        }
      });
    }

    /**
     * Xoá toàn bộ dữ liệu cục bộ. v0.3.0: GIỮ "entitySync" (chỉ khoá + revision + băm, không có nội dung học tập) để bản ghi
     * đã xoá trên máy không bị kéo về lại từ máy chủ một cách âm thầm. Lô đồng bộ (có nội dung) và xung đột đều bị xoá.
     */
    async clearAll({ keep = KEEP_ON_CLEAR } = {}) {
      await this.write(Object.keys(STORES).filter((s) => !keep.includes(s)).map((store) => ({ store, type: 'clear' })));
    }

    async close() {
      if (!this._p) return;
      try {
        (await this._p).close();
      } catch (_) {
        /* ignore */
      }
      this._p = null;
    }
  }

  Db.DB_NAME = DB_NAME;
  Db.DB_VERSION = DB_VERSION;
  Db.STORES = STORES;
  Db.KEEP_ON_CLEAR = KEEP_ON_CLEAR;
  LAC.Db = Db;
  if (typeof module !== 'undefined' && module.exports) module.exports = Db;
})(typeof globalThis !== 'undefined' ? globalThis : self);
