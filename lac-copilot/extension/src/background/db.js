/*
 * LAC AI Copilot — Db (IndexedDB wrapper, origin của extension)
 * Dùng chung cho service worker (ghi) và side panel (đọc). Mọi thao tác ghi gom thành MỘT transaction
 * nhiều store → all-or-nothing: service worker bị dừng giữa chừng thì không có dữ liệu ghi dở.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  const DB_NAME = 'lac-copilot';
  const DB_VERSION = 1;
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
  };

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

    async clearAll() {
      await this.write(Object.keys(STORES).map((store) => ({ store, type: 'clear' })));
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
  LAC.Db = Db;
  if (typeof module !== 'undefined' && module.exports) module.exports = Db;
})(typeof globalThis !== 'undefined' ? globalThis : self);
