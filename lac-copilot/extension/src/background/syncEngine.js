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
 *
 * v0.3.0 — chế độ BỀN (syncDurable): dùng khi người dùng đã đăng nhập + bật đồng ý đồng bộ.
 *   • Lô (batchId + payload nguyên văn) được ghi vào IndexedDB TRƯỚC khi gửi; thử lại luôn dùng CÙNG batchId và CÙNG payload
 *     → mất mạng / máy chủ đã commit nhưng mất phản hồi / service worker bị dừng đều an toàn (máy chủ phát lại biên nhận).
 *   • Chỉ đánh dấu synced khi có biên nhận (acked). Lô của tài khoản/thiết bị khác không bao giờ được gửi bằng tài khoản hiện tại.
 *   • Không đủ điều kiện (HEARTBEAT, ngoài cửa sổ đồng bộ, chưa đồng ý) → giữ nguyên "pending", không bao giờ thành failed/dead.
 *   • Xử lý lỗi theo lớp `retry` của máy chủ: backoff | reauth | consent | never | register_device | resync | diagnose | split.
 * Đường cũ (syncOnce + adapter) giữ nguyên cho LocalOnlyAdapter.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util || require('../shared/util.js');
  const P = LAC.SyncPolicy || require('./syncPolicy.js');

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

  const STOP_CODES = Object.freeze(['device_revoked', 'not_configured', 'permission_missing']);
  const DEFAULT_POLICY = Object.freeze({
    batchSize: 50,
    baseDelayMs: 30000,
    maxDelayMs: 6 * 3600000,
    maxAttempts: 20,
    inflightTimeoutMs: 120000,
  });

  class SyncEngine {
    constructor({ queue, adapter, policy, now, random, batches } = {}) {
      this.queue = queue;
      this.batches = batches || null;
      this.splitSize = null; // sau 413: giảm kích thước lô (nửa) cho tới khi gửi thành công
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

    /**
     * Một lượt đồng bộ bền. ctx: { accountId, deviceId, epoch, window (ctx cho SyncPolicy), adapter: {push({batchId, deviceId, events})} }.
     * Dùng chung single-flight với syncOnce.
     */
    syncDurable(ctx) {
      if (!this.running) {
        this.running = this._runDurable(ctx).finally(() => {
          this.running = null;
        });
      }
      return this.running;
    }

    async _runDurable(ctx) {
      const started = this.now();
      const B = this.batches;
      await this.queue.recoverInflight(this.policy.inflightTimeoutMs);
      const open = await B.open('events');
      const reserved = new Set();
      for (const b of open) for (const id of b.itemIds) reserved.add(id);
      // Lô mở của thiết bị cũ của CHÍNH tài khoản này (thiết bị đã đăng ký lại) → bỏ; event trở lại hàng đợi (máy chủ chống trùng theo eventId).
      for (const b of open) {
        if (b.accountId === ctx.accountId && b.deviceId !== ctx.deviceId) {
          await this._abandon(b, 'device_changed');
          for (const id of b.itemIds) reserved.delete(id);
        }
      }
      const mine = open.filter((b) => b.accountId === ctx.accountId && b.deviceId === ctx.deviceId && b.status === 'open');
      let batch = mine.find((b) => b.nextAttemptAt == null || b.nextAttemptAt <= started) || null;
      if (!batch && mine.length) {
        return this._done({ at: started, status: 'waiting', pushed: 0, nextAttemptAt: Math.min(...mine.map((b) => b.nextAttemptAt)) });
      }
      if (batch && batch.epoch !== ctx.epoch) {
        // Dữ liệu cục bộ đã bị xoá sau khi lô được tạo → không gửi nội dung đã xoá.
        await this._abandon(batch, 'local_data_cleared');
        batch = null;
      }
      if (!batch) {
        const due = await this.queue.due(Number.MAX_SAFE_INTEGER, (e) => !reserved.has(e.eventId) && P.eventDecision(ctx.window, e).eligible);
        if (!due.length) return this._done({ at: started, status: 'idle', pushed: 0 });
        const size = this.splitSize || this.policy.batchSize;
        const wire = due.map(P.eventToWire);
        const packed = P.packBatch(wire, { maxItems: size, maxItemBytes: P.LIMITS.maxEventBytes });
        if (packed.oversized.length) {
          // Một event > 64 KB không bao giờ được máy chủ nhận: giữ trên máy (dead + lý do), không xoá.
          await this.queue.markFailed(packed.oversized.map((e) => ({ eventId: e.eventId, retryable: false, reason: 'event_too_large' })), {
            backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts,
          });
        }
        if (!packed.batch.length) return this._done({ at: started, status: 'idle', pushed: 0, oversized: packed.oversized.length });
        batch = await B.create({
          batchId: U.uuid(), kind: 'events', itemIds: packed.batch.map((e) => e.eventId), payload: { events: packed.batch },
          accountId: ctx.accountId, deviceId: ctx.deviceId, epoch: ctx.epoch,
        });
      }
      await this.queue.markInflight(batch.itemIds, batch.batchId);
      let res;
      try {
        res = await ctx.adapter.push({ batchId: batch.batchId, deviceId: batch.deviceId, events: batch.payload.events });
      } catch (err) {
        return this._done(await this._batchError(batch, err, started));
      }
      const ids = batch.itemIds;
      const acked = new Set(((res && res.acked) || []).filter((id) => ids.includes(id)));
      const rejected = ((res && res.rejected) || [])
        .filter((r) => r && !acked.has(r.eventId) && ids.includes(r.eventId))
        .map((r) => ({ eventId: r.eventId, retryable: r.retryable !== false, reason: r.reason || 'rejected' }));
      const rej = new Set(rejected.map((r) => r.eventId));
      for (const id of ids) if (!acked.has(id) && !rej.has(id)) rejected.push({ eventId: id, retryable: true, reason: 'no_ack' });
      await this.queue.markSynced([...acked]);
      if (rejected.length) await this.queue.markFailed(rejected, { backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts });
      await B.update(batch.batchId, {
        status: 'done', attempts: batch.attempts + 1, lastError: null,
        receipt: { acked: acked.size, duplicates: ((res && res.duplicates) || []).length, rejected: rejected.length, replayed: !!(res && res.replayed), serverReceivedAt: (res && res.serverReceivedAt) || null },
      });
      this.splitSize = null;
      return this._done({
        at: started, status: 'ok', pushed: ids.length, acked: acked.size, failed: rejected.length, batchId: batch.batchId,
        replayed: !!(res && res.replayed), duplicates: ((res && res.duplicates) || []).length,
      });
    }

    _done(run) {
      this.lastRun = run;
      return run;
    }

    async _abandon(batch, reason) {
      await this.batches.update(batch.batchId, { status: 'abandoned', lastError: reason });
      await this.queue.markPending(batch.itemIds);
    }

    /** Lỗi cả lô → xử lý theo lớp retry. Trả lastRun. */
    async _batchError(batch, err, started) {
      const code = (err && err.code) || 'error';
      const retry = (err && err.retry) || 'backoff';
      const base = { at: started, pushed: 0, batchId: batch.batchId, error: code, retry };
      switch (retry) {
        case 'reauth':
        case 'consent':
          // Lô giữ nguyên (cùng batchId khi gửi lại); event về pending, KHÔNG tính lần thử.
          await this.queue.markPending(batch.itemIds);
          return { ...base, status: retry === 'reauth' ? 'reauth_required' : 'consent_required' };
        case 'never':
          if (STOP_CODES.includes(code)) {
            // Thiết bị bị thu hồi / chưa cấu hình / thiếu quyền host: dừng, giữ dữ liệu + lô, không thử lại tự động.
            await this.queue.markPending(batch.itemIds);
            return { ...base, status: 'stopped' };
          }
          // Máy chủ từ chối CẢ LÔ vĩnh viễn (vd. invalid_body): bỏ lô; event giữ trên máy ở trạng thái dead kèm lý do (không xoá).
          await this.batches.update(batch.batchId, { status: 'abandoned', lastError: code });
          await this.queue.markFailed(batch.itemIds.map((eventId) => ({ eventId, retryable: false, reason: code })), {
            backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts,
          });
          return { ...base, status: 'error' };
        case 'register_device':
          await this.queue.markPending(batch.itemIds);
          return { ...base, status: 'device_missing' };
        case 'resync':
          // Máy chủ đã xoá toàn bộ (EOS10): lô thế hệ cũ bị bỏ — KHÔNG gửi lại; CloudSync đặt mốc chặn và xác nhận.
          await this._abandon(batch, 'resync_required');
          return { ...base, status: 'resync_required' };
        case 'diagnose':
          // batch_id_conflict: cùng batchId nhưng nội dung khác ở máy chủ → không phát lại mù; bỏ lô, event gửi lại với batchId mới.
          await this._abandon(batch, 'batch_id_conflict');
          return { ...base, status: 'conflict_diagnosed' };
        case 'split':
          await this._abandon(batch, 'payload_too_large');
          this.splitSize = Math.max(1, Math.floor(batch.itemIds.length / 2));
          return { ...base, status: 'split', nextSize: this.splitSize };
        default: {
          const attempts = batch.attempts + 1;
          if (attempts >= this.policy.maxAttempts) {
            await this.batches.update(batch.batchId, { status: 'abandoned', attempts, lastError: code });
            // Quá 20 lần: event thành dead (vẫn nằm trên máy, người dùng có thể "Thử lại" thủ công) — không bao giờ bị xoá.
            await this.queue.markFailed(batch.itemIds.map((eventId) => ({ eventId, retryable: false, reason: 'max_attempts:' + code })), {
              backoff: (n) => this.backoff(n), maxAttempts: this.policy.maxAttempts,
            });
            return { ...base, status: 'error', attempts };
          }
          const wait = Math.max(this.backoff(attempts), Number.isFinite(err && err.retryAfter) ? err.retryAfter * 1000 : 0);
          const nextAttemptAt = this.now() + wait;
          await this.batches.update(batch.batchId, { attempts, nextAttemptAt, lastError: code });
          await this.queue.markPending(batch.itemIds);
          return { ...base, status: code === 'network' ? 'offline' : code === 'rate_limited' ? 'rate_limited' : 'error', attempts, nextAttemptAt };
        }
      }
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
  SyncEngine.STOP_CODES = STOP_CODES;
  LAC.SyncEngine = SyncEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);
