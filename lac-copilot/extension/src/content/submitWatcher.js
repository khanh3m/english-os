/*
 * LAC AI Copilot — SubmitWatcher (content script)
 * STUDY4 phát sự kiện "submit" NGAY lần bấm "NỘP BÀI" đầu tiên, rồi mới hiện hộp xác nhận
 * "Bạn có chắc muốn nộp bài?" (Hủy / Nộp bài). Vì vậy:
 *   submit           → SUBMIT_INTENT (chỉ là ý định)
 *   hộp xác nhận mở  → SUBMIT_DIALOG_OPENED
 *   hộp đóng mà trang không điều hướng trong 1.5 giây → SUBMIT_CANCELED (người dùng bấm "Hủy")
 *   trang bắt đầu điều hướng (beforeunload/pagehide) → SUBMIT_NAVIGATION (vẫn CHƯA phải đã nộp)
 * Việc xác nhận EXAM_SUBMITTED do service worker thực hiện khi trang kết quả hợp lệ xuất hiện.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const U = LAC.Util;
  const ET = C.EventType;

  class SubmitWatcher {
    constructor({ registry, doc, emit, now, timers, closeGraceMs = 1500, noDialogTimeoutMs = 15000, maxWatchMs = 10 * 60000 } = {}) {
      this.reg = registry;
      this.doc = doc || root.document;
      this.emit = emit;
      this.now = now || (() => Date.now());
      this.timers = timers || { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (t) => clearTimeout(t), setInterval: (f, ms) => setInterval(f, ms), clearInterval: (t) => clearInterval(t) };
      this.closeGraceMs = closeGraceMs;
      this.noDialogTimeoutMs = noDialogTimeoutMs;
      this.maxWatchMs = maxWatchMs;
      this.active = null;
      this.history = [];
    }

    dialogOpen() {
      const el = this.reg.query('exam.submitDialog', this.doc);
      if (!el) return false;
      if (el.open === true || el.hasAttribute('open')) return true;
      try {
        return el.getClientRects().length > 0 && !el.hidden;
      } catch (_) {
        return false;
      }
    }

    onIntent(extraPayload) {
      if (this.active) this._finish(); // lần bấm mới thay thế ý định cũ chưa kết thúc
      const intentId = U.uuid();
      this.active = { intentId, at: this.now(), dialogSeen: false, closedAt: null, unloading: false, done: false };
      this.emit(ET.SUBMIT_INTENT, { intentId, ...(extraPayload || {}) });
      this._poll = this.timers.setInterval(() => this.check(), 250);
      this.check();
      return intentId;
    }

    /** Gọi định kỳ và khi DOMObserver thấy hộp xác nhận thay đổi. */
    check(info) {
      const a = this.active;
      if (!a || a.done || a.unloading) return;
      const open = this.dialogOpen();
      if (!open && info && info.added && !a.dialogSeen) {
        // hộp xác nhận vừa xuất hiện rồi đóng ngay trong cùng một nhịp
        a.dialogSeen = true;
        this.emit(ET.SUBMIT_DIALOG_OPENED, { intentId: a.intentId, brief: true });
      }
      const now = this.now();
      if (open) {
        a.closedAt = null;
        if (!a.dialogSeen) {
          a.dialogSeen = true;
          this.emit(ET.SUBMIT_DIALOG_OPENED, { intentId: a.intentId });
        }
      } else if (a.dialogSeen) {
        if (a.closedAt == null) a.closedAt = now;
        else if (now - a.closedAt >= this.closeGraceMs) {
          this.emit(ET.SUBMIT_CANCELED, { intentId: a.intentId, reason: 'dialog_closed_without_navigation' });
          this._finish('canceled');
        }
      } else if (now - a.at >= this.noDialogTimeoutMs) {
        this.emit(ET.SUBMIT_CANCELED, { intentId: a.intentId, reason: 'no_dialog_no_navigation' });
        this._finish('canceled');
      }
      if (this.active && now - a.at > this.maxWatchMs) this._finish('timeout');
    }

    /** beforeunload / pagehide: trang bắt đầu rời đi trong lúc đang có ý định nộp. */
    onNavigationStart(source) {
      const a = this.active;
      if (!a || a.done || a.unloading) return false;
      a.unloading = true;
      this.emit(ET.SUBMIT_NAVIGATION, { intentId: a.intentId, source, dialogSeen: a.dialogSeen });
      this._finish('navigated');
      return true;
    }

    _finish(outcome) {
      if (this._poll) this.timers.clearInterval(this._poll);
      this._poll = null;
      if (this.active) {
        this.active.done = true;
        this.history.push({ intentId: this.active.intentId, outcome: outcome || 'replaced' });
      }
      this.active = null;
    }

    stop() {
      this._finish('stopped');
    }
  }

  LAC.SubmitWatcher = SubmitWatcher;
  if (typeof module !== 'undefined' && module.exports) module.exports = SubmitWatcher;
})(typeof globalThis !== 'undefined' ? globalThis : self);
