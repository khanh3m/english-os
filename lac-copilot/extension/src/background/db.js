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
  // v3 (extension 0.4.0, schema 1.3.0 — Phase 6B WP1): thêm index cho store knowledge (byStatus, bySession, byDue, byNormalized)
  //   và 3 store mới: knowledgeDrafts, rejectedSuggestions (CHỈ trên máy — không đồng bộ, không xuất), reviewLog (nhật ký ôn chỉ-thêm).
  //   Nâng cấp chỉ TẠO store/index còn thiếu; không xoá store, không đổi bản ghi (chuyển đổi dữ liệu do Migrations đảm nhận).
  const DB_VERSION = 3;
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
    knowledge: {
      keyPath: 'knowledgeId',
      indexes: [
        ['byType', 'type'],
        ['byStatus', 'learningStatus'], // v3
        ['bySession', 'source.sessionId'], // v3 — đếm mục theo phiên (Session Learning Summary)
        ['byDue', 'srs.dueAt'], // v3 — mục đến hạn ôn
        ['byNormalized', 'normalizedKey'], // v3 — phát hiện trùng thuật ngữ / trùng mục
      ],
    },
    // v3: bản nháp gợi ý (origin=rules, reviewState=draft). KHÔNG BAO GIỜ rời thiết bị (Architecture §8).
    knowledgeDrafts: { keyPath: 'draftId', indexes: [['byCreatedAt', 'createdAt']] },
    // v3: gợi ý bị từ chối — chỉ { id, inputHash, normalizedKey, senseKey, ruleId, rejectedAt }, KHÔNG lưu nội dung.
    rejectedSuggestions: { keyPath: 'id', indexes: [] },
    // v3: nhật ký ôn chỉ-thêm (ReviewEntry). Nguồn sự thật của lịch ôn; srs trên Knowledge chỉ là bản dẫn xuất.
    reviewLog: { keyPath: 'reviewId', indexes: [['byKnowledge', 'knowledgeId']] },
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
      const p = (this._p = new Promise((resolve, reject) => {
        const req = this.factory.open(this.name, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const [name, def] of Object.entries(STORES)) {
            // Store đã có (nâng cấp từ v1/v2): chỉ bổ sung index còn thiếu — bản ghi giữ nguyên.
            const st = db.objectStoreNames.contains(name) ? req.transaction.objectStore(name) : db.createObjectStore(name, { keyPath: def.keyPath });
            for (const [iname, kp, opts] of def.indexes) if (!st.indexNames.contains(iname)) st.createIndex(iname, kp, opts || {});
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          // WP1.2 (IDA-02-002): khi trình duyệt yêu cầu đóng kết nối (nâng cấp phiên bản IDB ở bản extension mới, deleteDatabase,
          // tab khác mở phiên bản cao hơn) hoặc kết nối bị đóng bất thường (onclose), BỎ handle đã lưu → lần thao tác sau mở
          // kết nối mới. Trước đây this._p vẫn trỏ handle đã đóng → mọi thao tác ném InvalidStateError cho tới khi SW bị dừng.
          const drop = () => {
            if (this._p === p) this._p = null;
          };
          db.onversionchange = () => {
            drop();
            db.close();
          };
          db.onclose = drop;
          resolve(db);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB bị chặn (blocked)'));
      }));
      p.catch(() => {
        if (this._p === p) this._p = null;
      });
      return p;
    }

    /**
     * Mở transaction; nếu handle đã đóng mà chưa kịp nhận sự kiện (InvalidStateError khi gọi transaction()), bỏ handle cũ và
     * thử lại ĐÚNG MỘT lần với kết nối mới. Chỉ thử lại lỗi mở transaction (chưa có thao tác nào được gửi) → không ghi trùng.
     */
    async _tx(stores, mode) {
      const db = await this.open();
      try {
        return db.transaction(stores, mode);
      } catch (e) {
        if (!e || e.name !== 'InvalidStateError') throw e;
        if (this._p) {
          try {
            if ((await this._p) === db) this._p = null;
          } catch (_) {
            this._p = null;
          }
        }
        return (await this.open()).transaction(stores, mode);
      }
    }

    async get(store, key) {
      return reqP((await this._tx(store, 'readonly')).objectStore(store).get(key));
    }

    async getAll(store) {
      return reqP((await this._tx(store, 'readonly')).objectStore(store).getAll());
    }

    async getAllByIndex(store, index, value) {
      return reqP((await this._tx(store, 'readonly')).objectStore(store).index(index).getAll(value));
    }

    async count(store, index, value) {
      const st = (await this._tx(store, 'readonly')).objectStore(store);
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
      const stores = [...new Set(ops.map((o) => o.store))];
      const tx = await this._tx(stores, 'readwrite');
      return new Promise((resolve, reject) => {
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
