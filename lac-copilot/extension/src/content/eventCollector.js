/*
 * LAC AI Copilot — EventCollector (content script)
 * Listener ở document, pha CAPTURE, PASSIVE: không preventDefault, không stopPropagation,
 * không click/submit/gán checked thay người dùng.
 * Quyền riêng tư:
 *   - keydown: chỉ ghi THỜI ĐIỂM có tương tác, KHÔNG đọc phím (không truy cập event.key/code).
 *   - change trên radio: chỉ biết "câu qid đã được trả lời", KHÔNG đọc giá trị A/B/C/D.
 *   - submit: chỉ ghi ý định nộp (SUBMIT_INTENT), không đọc dữ liệu form.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  class EventCollector {
    constructor({ registry, doc, win, handlers } = {}) {
      this.reg = registry;
      this.doc = doc || root.document;
      this.win = win || root;
      this.h = handlers || {};
      this.bound = [];
      this._lastInteraction = 0;
    }

    _on(target, type, fn, opts) {
      const options = { capture: true, passive: true, ...(opts || {}) };
      const safe = (e) => {
        try {
          fn(e);
        } catch (err) {
          if (this.h.onError) this.h.onError(type, err);
        }
      };
      target.addEventListener(type, safe, options);
      this.bound.push(() => target.removeEventListener(type, safe, options));
    }

    _interaction() {
      const now = Date.now();
      if (now - this._lastInteraction < 1000) return; // throttle 1s
      this._lastInteraction = now;
      if (this.h.onInteraction) this.h.onInteraction(now);
    }

    /** Listener chung cho mọi trang học: thời gian, visibility, rời trang. */
    attachCommon() {
      const d = this.doc;
      const w = this.win;
      for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) this._on(d, t, () => this._interaction());
      this._on(w, 'scroll', () => this._interaction());
      this._on(d, 'visibilitychange', () => this.h.onVisibility && this.h.onVisibility(d.visibilityState === 'visible'));
      this._on(w, 'pagehide', (e) => this.h.onPageHide && this.h.onPageHide(!!e.persisted));
      this._on(w, 'pageshow', (e) => e.persisted && this.h.onPageShow && this.h.onPageShow(true));
      // Chỉ lắng nghe để biết điều hướng đã bắt đầu; KHÔNG đặt returnValue → không hiện hộp thoại.
      this._on(w, 'beforeunload', () => this.h.onBeforeUnload && this.h.onBeforeUnload());
      for (const t of ['play', 'pause', 'ended']) {
        this._on(d, t, (e) => {
          const el = e.target;
          if (el && el.tagName === 'AUDIO' && this.h.onAudio) this.h.onAudio(t, el);
        });
      }
      this._on(d, 'click', (e) => {
        const el = e.target && e.target.closest ? e.target : null;
        if (!el) return;
        if (this.h.onReviewToggle) {
          const t = this.reg.closest(el, 'review.explanationToggle');
          if (t) return this.h.onReviewToggle('explanation', t);
          const tr = this.reg.closest(el, 'review.transcriptToggle');
          if (tr) return this.h.onReviewToggle('transcript', tr);
          const det = this.reg.closest(el, 'result.detailLink');
          if (det) return this.h.onReviewToggle('detail', det);
        }
      });
    }

    /** Listener riêng cho trang làm bài (layout mặc định). */
    attachExam() {
      const d = this.doc;
      this._on(d, 'change', (e) => {
        const el = e.target;
        if (el && this.reg.matches(el, 'exam.answerRadio') && this.h.onAnswer) this.h.onAnswer(el);
      });
      this._on(d, 'click', (e) => {
        const el = e.target && e.target.closest ? e.target : null;
        if (!el) return;
        const num = this.reg.closest(el, 'exam.markable');
        if (num && this.h.onMarkClick) return this.h.onMarkClick(num);
        const restore = this.reg.closest(el, 'exam.restoreButton');
        if (restore && this.h.onRestoreClick) return this.h.onRestoreClick();
      });
      this._on(d, 'submit', (e) => {
        const form = e.target;
        if (form && this.reg.matches(form, 'exam.form') && this.h.onSubmit) this.h.onSubmit();
      });
    }

    detach() {
      for (const off of this.bound.splice(0)) {
        try {
          off();
        } catch (_) {
          /* ignore */
        }
      }
    }
  }

  LAC.EventCollector = EventCollector;
  if (typeof module !== 'undefined' && module.exports) module.exports = EventCollector;
})(typeof globalThis !== 'undefined' ? globalThis : self);
