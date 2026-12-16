/*
 * LAC AI Copilot — Messenger (content script)
 * Chống mất dữ liệu khi service worker bị dừng:
 *   1. Event được ghi vào outbox riêng của instance trang (chrome.storage.local, key outbox:<instanceId>).
 *   2. Gửi cho service worker; khi nhận ack (đã commit IndexedDB) mới xoá khỏi outbox.
 *   3. Gửi lỗi → thử lại với backoff; service worker khi khởi động cũng tự gom outbox.
 * Event có eventId UUID → gửi lặp lại không tạo bản ghi trùng.
 * HEARTBEAT không vào outbox (chỉ là snapshot, bản mới thay bản cũ).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const U = LAC.Util;

  class Messenger {
    constructor({ instanceId, chromeApi, onResponse, onContextInvalidated } = {}) {
      this.instanceId = instanceId;
      this.chrome = chromeApi || root.chrome;
      this.key = 'outbox:' + instanceId;
      this.pending = new Map(); // eventId → event (chưa ack)
      this.tabId = null;
      this.localSeq = 0;
      this.onResponse = onResponse || (() => {});
      this.onContextInvalidated = onContextInvalidated || (() => {});
      this.contextValid = true;
      this.retryMs = 1000;
      this._flushTimer = null;
      this._serial = U.createMutex();
      this.lastPersistedAt = null;
      this.lastError = null;
      this.epoch = null; // dataEpoch nhận từ service worker (HELLO / onChanged)
      this.onEpochMismatch = null;
    }

    /**
     * Người dùng vừa xoá dữ liệu (dataEpoch đổi): bỏ mọi event đang chờ, xoá outbox của instance hiện tại.
     * Sau đó các event mới mang epoch mới. Không gửi gì về service worker.
     */
    resetForEpoch(epoch, newInstanceId) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
      this.pending.clear();
      this.retryMs = 1000;
      const oldKey = this.key;
      this.epoch = epoch;
      if (newInstanceId) {
        this.instanceId = newInstanceId;
        this.key = 'outbox:' + newInstanceId;
        this.localSeq = 0;
      }
      return this._serial(async () => {
        if (!this._alive()) return;
        try {
          await this.chrome.storage.local.remove(oldKey);
        } catch (_) {
          /* ignore */
        }
      });
    }

    _alive() {
      try {
        return !!(this.chrome && this.chrome.runtime && this.chrome.runtime.id);
      } catch (_) {
        return false;
      }
    }

    async send(msg) {
      if (!this._alive()) {
        this._invalidate();
        throw new Error('context_invalidated');
      }
      return this.chrome.runtime.sendMessage(msg);
    }

    _invalidate() {
      if (!this.contextValid) return;
      this.contextValid = false;
      try {
        this.onContextInvalidated();
      } catch (_) {
        /* ignore */
      }
    }

    nextSeq() {
      return ++this.localSeq;
    }

    _persistOutbox() {
      return this._serial(async () => {
        if (!this._alive()) return;
        const events = [...this.pending.values()];
        try {
          if (events.length) await this.chrome.storage.local.set({ [this.key]: { instanceId: this.instanceId, tabId: this.tabId, epoch: this.epoch, events, updatedAt: Date.now() } });
          else await this.chrome.storage.local.remove(this.key);
        } catch (e) {
          this.lastError = 'outbox_write_failed';
        }
      });
    }

    /** Ghi nhận event (đã chuẩn hoá) — lưu outbox rồi gửi. */
    async enqueue(event, { immediate = true } = {}) {
      if (event.epoch == null && Number.isInteger(this.epoch)) event.epoch = this.epoch;
      if (event.eventType !== C.EventType.HEARTBEAT) {
        this.pending.set(event.eventId, event);
        await this._persistOutbox();
      }
      if (immediate) return this.flush(event.eventType === C.EventType.HEARTBEAT ? [event] : null);
      this._scheduleFlush(300);
      return null;
    }

    _scheduleFlush(ms) {
      clearTimeout(this._flushTimer);
      this._flushTimer = setTimeout(() => this.flush().catch(() => {}), ms);
    }

    /** Gửi toàn bộ event đang chờ (cộng thêm extra, ví dụ heartbeat). */
    async flush(extra) {
      const events = [...this.pending.values(), ...(extra || [])];
      if (!events.length) return null;
      let res;
      try {
        res = await this.send({ type: C.Msg.EVENTS, instanceId: this.instanceId, events });
      } catch (e) {
        this.lastError = String((e && e.message) || e).slice(0, 80);
        if (this.contextValid) {
          this._scheduleFlush(this.retryMs);
          this.retryMs = Math.min(this.retryMs * 2, 60000);
        }
        return null;
      }
      if (!res || !res.ok) {
        this._scheduleFlush(this.retryMs);
        this.retryMs = Math.min(this.retryMs * 2, 60000);
        return res;
      }
      this.retryMs = 1000;
      const done = new Set([...(res.accepted || []), ...(res.duplicates || []), ...(res.dropped || [])]);
      // event bị từ chối vĩnh viễn (dữ liệu sai) cũng bỏ khỏi outbox, trừ khi do chưa có instance (sẽ thử lại)
      for (const r of res.rejected || []) if (r.reason !== 'unknown_instance') done.add(r.eventId);
      let removed = 0;
      for (const id of done) if (this.pending.delete(id)) removed++;
      if (removed) await this._persistOutbox();
      if (res.accepted && res.accepted.length) this.lastPersistedAt = Date.now();
      if (res.epochMismatch && Number.isInteger(res.dataEpoch) && res.dataEpoch !== this.epoch && this.onEpochMismatch) {
        try {
          this.onEpochMismatch(res.dataEpoch);
        } catch (_) {
          /* ignore */
        }
      }
      try {
        this.onResponse(res);
      } catch (_) {
        /* ignore */
      }
      return res;
    }

    pendingCount() {
      return this.pending.size;
    }
  }

  LAC.Messenger = Messenger;
  if (typeof module !== 'undefined' && module.exports) module.exports = Messenger;
})(typeof globalThis !== 'undefined' ? globalThis : self);
