/*
 * LAC AI Copilot — SyncEngine (interface + engine, chưa có backend ở v0.1)
 *
 * Mục tiêu dài hạn: đồng bộ tự động lên ENGLISH OS backend ngay cả khi ENGLISH OS không mở.
 * Engine đã sẵn: chọn lô event tới hạn → đánh dấu inflight → gọi adapter.push → synced / failed (backoff) / dead.
 * Idempotency: mỗi event gửi kèm idempotencyKey = eventId; backend phải bỏ qua event đã nhận.
 * Offline: adapter.isAvailable() = false → không làm gì, event giữ nguyên "pending" trong IndexedDB.
 *
 * Adapter interface:
 *   {
 *     id: string,
 *     async isAvailable(): boolean,
 *     async push({ batchId, events, entities? }): { acked: string[], rejected: {eventId, retryable, reason}[] }
 *   }
 * v0.1 chỉ có LocalOnlyAdapter (không gửi dữ liệu ra ngoài).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util || require('../shared/util.js');

  class LocalOnlyAdapter {
    constructor() {
      this.id = 'local-only';
    }
    async isAvailable() {
      return false;
    }
    async push() {
      throw new Error('LocalOnlyAdapter không gửi dữ liệu ra ngoài');
    }
  }

  const DEFAULT_POLICY = Object.freeze({
    batchSize: 50,
    baseDelayMs: 30000,
    maxDelayMs: 6 * 3600000,
    maxAttempts: 20,
    inflightTimeoutMs: 120000,
  });

  class SyncEngine {
    constructor({ queue, adapter, policy, now, random } = {}) {
      this.queue = queue;
      this.adapter = adapter || new LocalOnlyAdapter();
      this.policy = { ...DEFAULT_POLICY, ...(policy || {}) };
      this.now = now || (() => Date.now());
      this.random = random || Math.random;
      this.running = null;
      this.lastRun = null;
    }

    setAdapter(adapter) {
      this.adapter = adapter;
    }

    /** Exponential backoff có jitter: base·2^(n-1), tối đa maxDelay. */
    backoff(attempts) {
      const exp = Math.min(this.policy.maxDelayMs, this.policy.baseDelayMs * 2 ** Math.max(0, attempts - 1));
      return Math.round(exp * (0.8 + this.random() * 0.4));
    }

    /** Chạy một lượt đồng bộ; các lời gọi song song dùng chung một lượt. */
    syncOnce() {
      if (!this.running) {
        this.running = this._run().finally(() => {
          this.running = null;
        });
      }
      return this.running;
    }

    async _run() {
      const started = this.now();
      await this.queue.recoverInflight(this.policy.inflightTimeoutMs);
      let available = false;
      try {
        available = await this.adapter.isAvailable();
      } catch (_) {
        available = false;
      }
      if (!available) {
        this.lastRun = { at: started, status: this.adapter.id === 'local-only' ? 'local_only' : 'offline', pushed: 0 };
        return this.lastRun;
      }
      const batch = await this.queue.due(this.policy.batchSize);
      if (!batch.length) {
        this.lastRun = { at: started, status: 'idle', pushed: 0 };
        return this.lastRun;
      }
      const batchId = U.uuid();
      const ids = batch.map((e) => e.eventId);
      await this.queue.markInflight(ids, batchId);
      let res;
      try {
        res = await this.adapter.push({
          batchId,
          events: batch.map((e) => ({ ...e, idempotencyKey: e.eventId })),
        });
      } catch (err) {
        await this.queue.markFailed(
          ids.map((eventId) => ({ eventId, retryable: true, reason: (err && err.message) || 'push_failed' })),
          { backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts }
        );
        this.lastRun = { at: started, status: 'error', pushed: ids.length, error: String(err && err.message) };
        return this.lastRun;
      }
      const acked = new Set((res && res.acked) || []);
      const rejected = ((res && res.rejected) || []).filter((r) => !acked.has(r.eventId));
      const rejectedIds = new Set(rejected.map((r) => r.eventId));
      // Event không có trong acked lẫn rejected → coi như lỗi tạm thời, thử lại sau.
      for (const id of ids) if (!acked.has(id) && !rejectedIds.has(id)) rejected.push({ eventId: id, retryable: true, reason: 'no_ack' });
      await this.queue.markSynced([...acked].filter((id) => ids.includes(id)));
      if (rejected.length) await this.queue.markFailed(rejected, { backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts });
      this.lastRun = { at: started, status: 'ok', pushed: ids.length, acked: acked.size, failed: rejected.length, batchId };
      return this.lastRun;
    }
  }

  SyncEngine.LocalOnlyAdapter = LocalOnlyAdapter;
  SyncEngine.DEFAULT_POLICY = DEFAULT_POLICY;
  LAC.SyncEngine = SyncEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);
