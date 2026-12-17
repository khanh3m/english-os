/*
 * LAC AI Copilot — Diagnostics
 * Ghi số lần service worker khởi động, lỗi gần nhất (tối đa 50, không chứa dữ liệu cá nhân),
 * thống kê hàng đợi, kết quả health check selector của tab hiện tại.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const SCRUB_VERSION = 2; // 1 = v0.3.0 (chỉ URL + số dài); 2 = v0.3.1 (thêm email, token, OTP, khoá)

  /**
   * Làm sạch thông điệp lỗi trước khi lưu (v0.3.1, QA-02): ngoài URL và số dài như trước, che cả email, access/refresh
   * token, JWT, OTP, khoá Supabase — xem Util.scrubSensitive. Giữ mã lỗi kỹ thuật để còn chẩn đoán được.
   */
  function scrub(msg) {
    return U.scrubSensitive(msg || '', 300);
  }
  function scrubWhere(where) {
    return U.scrubSensitive(where, 60);
  }
  /** Một mục lỗi chỉ giữ đúng 3 trường {at, where, message}, đã làm sạch (bỏ mọi trường lạ có thể chứa dữ liệu cá nhân). */
  function cleanEntry(e) {
    const x = e && typeof e === 'object' ? e : { message: e };
    return { at: Number.isFinite(x.at) ? x.at : null, where: scrubWhere(x.where == null ? '' : x.where), message: scrub(x.message) };
  }
  /**
   * Làm sạch bản chẩn đoán ĐÃ LƯU (dữ liệu do v0.3.0 trở về trước ghi, khi scrub chưa che email/token).
   * Idempotent, chỉ đụng tới errors[] trong chrome.storage.local — không đổi IndexedDB, không cần migration lược đồ.
   */
  function sanitizeStored(d) {
    if (d && Array.isArray(d.errors)) d.errors = d.errors.map(cleanEntry);
    if (d) d.scrubVersion = SCRUB_VERSION;
    return d;
  }

  class Diagnostics {
    constructor({ storage, queue, sync, selectorVersion, now, migrations } = {}) {
      this.storage = storage;
      this.migrations = migrations || null;
      this.queue = queue;
      this.sync = sync;
      this.selectorVersion = selectorVersion || null;
      this.now = now || (() => Date.now());
      this.bootedAt = this.now();
    }

    recordSwStart() {
      return this.storage.updateDiagnostics((d) => {
        d.swStarts = (d.swStarts || 0) + 1;
        d.lastSwStartAt = this.now();
        // v0.3.1: mỗi lần khởi động làm sạch lại lỗi đã lưu (≤ 50 mục) — xoá email/token còn sót từ bản cũ khi cập nhật.
        return sanitizeStored(d);
      });
    }

    recordError(where, err) {
      return this.storage
        .updateDiagnostics((d) => {
          d.errors = d.errors || [];
          d.errors.push(cleanEntry({ at: this.now(), where, message: err && (err.code || err.message || err) }));
          return d;
        })
        .catch(() => {});
    }

    recordIngest(res) {
      return this.storage
        .updateDiagnostics((d) => {
          d.lastIngestAt = this.now();
          d.ingestCount = (d.ingestCount || 0) + ((res && res.accepted && res.accepted.length) || 0);
          d.duplicates = (d.duplicates || 0) + ((res && res.duplicates && res.duplicates.length) || 0);
          d.rejected = (d.rejected || 0) + ((res && res.rejected && res.rejected.length) || 0);
          const dropped = res ? (Array.isArray(res.dropped) ? res.dropped.length : Number(res.dropped) || 0) : 0;
          if (dropped) d.droppedStaleEpoch = (d.droppedStaleEpoch || 0) + dropped;
          if (res && res.rejected && res.rejected.length) {
            d.errors = d.errors || [];
            for (const r of res.rejected.slice(0, 5)) d.errors.push(cleanEntry({ at: this.now(), where: 'ingest', message: r && r.reason }));
          }
          return d;
        })
        .catch(() => {});
    }

    async report({ tabId, manifest } = {}) {
      const d = await this.storage.getDiagnostics();
      const tab = tabId != null ? await this.storage.getTabState(tabId) : null;
      let storageEstimate = null;
      try {
        if (root.navigator && root.navigator.storage && root.navigator.storage.estimate) {
          const e = await root.navigator.storage.estimate();
          storageEstimate = { usage: e.usage, quota: e.quota };
        }
      } catch (_) {
        /* ignore */
      }
      return {
        generatedAt: new Date(this.now()).toISOString(),
        extension: {
          version: C.EXTENSION_VERSION,
          schemaVersion: C.SCHEMA_VERSION,
          selectorVersion: this.selectorVersion,
          permissions: manifest ? manifest.permissions : null,
          hostPermissions: manifest ? manifest.host_permissions || [] : null,
          contentScriptMatches: manifest ? (manifest.content_scripts || []).flatMap((c) => c.matches) : null,
        },
        serviceWorker: {
          starts: d.swStarts || 0,
          lastStartAt: d.lastSwStartAt || null,
          uptimeMs: this.now() - this.bootedAt,
        },
        ingest: {
          lastIngestAt: d.lastIngestAt || null,
          accepted: d.ingestCount || 0,
          duplicates: d.duplicates || 0,
          rejected: d.rejected || 0,
        },
        queue: this.queue ? await this.queue.stats() : null,
        migrations: this.migrations ? cleanMigrations(await this.migrations.summary().catch(() => null)) : null,
        sync: this.sync ? { adapter: this.sync.adapter.id, lastRun: this.sync.lastRun } : null,
        tab: tab
          ? {
              pageType: tab.pageType,
              confidence: tab.detection ? tab.detection.confidence : null,
              evidence: tab.detection ? tab.detection.evidence : null,
              pathPattern: tab.detection ? tab.detection.pathPattern : null,
              degraded: tab.detection ? tab.detection.degraded : null,
              compat: tab.detection && tab.detection.compat ? tab.detection.compat : null,
              health: tab.health || null,
              outboxPending: tab.outboxPending != null ? tab.outboxPending : null,
              contentVersion: tab.contentVersion || null,
            }
          : null,
        storageEstimate,
        // Làm sạch cả ở đầu ra (phòng thủ nhiều lớp): bản báo cáo có thể được người dùng sao chép/gửi đi.
        errors: (d.errors || []).slice(-20).map(cleanEntry),
      };
    }
  }

  function cleanMigrations(m) {
    if (m && m.lastError && typeof m.lastError === 'object') m.lastError = { ...m.lastError, message: scrub(m.lastError.message) };
    return m;
  }

  Diagnostics.scrub = scrub;
  Diagnostics.sanitizeStored = sanitizeStored;
  Diagnostics.SCRUB_VERSION = SCRUB_VERSION;
  LAC.Diagnostics = Diagnostics;
  if (typeof module !== 'undefined' && module.exports) module.exports = Diagnostics;
})(typeof globalThis !== 'undefined' ? globalThis : self);
