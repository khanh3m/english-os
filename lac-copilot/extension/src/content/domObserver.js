/*
 * LAC AI Copilot — DOMObserver (content script)
 * MutationObserver PHẠM VI HẸP (không quan sát subtree của #test-content — khoảng 775 radio):
 *   - #pills-tab            : class "active" → PART_CHANGED
 *   - .test-questions-list  : class done/marked → đếm lại tiến độ / câu đánh dấu (nguồn thứ hai khi STUDY4 khôi phục bài)
 *   - #legacy-test-persistence-root : hộp xác nhận nộp bài mở/đóng
 *   - <body> class (modal-open)     : có modal → mascot tự ẩn
 * Ngắt toàn bộ khi pagehide hoặc khi tạm dừng theo dõi.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util;

  class DOMObserver {
    constructor({ registry, doc, win, onPartChange, onNavChange, onDialogChange, onOverlayChange } = {}) {
      this.reg = registry;
      this.doc = doc || root.document;
      this.win = win || root;
      this.cb = { onPartChange, onNavChange, onDialogChange, onOverlayChange };
      this.observers = [];
      this.currentPart = null;
    }

    _observe(target, options, fn) {
      if (!target || !this.win.MutationObserver) return false;
      const mo = new this.win.MutationObserver(fn);
      mo.observe(target, options);
      this.observers.push(mo);
      return true;
    }

    /** Nhãn Part đang hiển thị ("Part 3") + partId (từ href #partcontent-{id}). Chỉ đọc nhãn tab. */
    readActivePart() {
      const tab = this.reg.query('exam.activePartTab', this.doc);
      if (!tab) return null;
      const label = U.normSpace(tab.textContent).slice(0, 30) || null;
      const href = tab.getAttribute('href') || '';
      const m = href.match(/^#partcontent-(\d+)$/);
      return { label, partId: m ? m[1] : null };
    }

    /** Ánh xạ phần tử → nhãn Part của tab-pane chứa nó. */
    partLabelFor(el) {
      const pane = el && el.closest ? el.closest('.tab-pane[id^="partcontent-"]') : null;
      // WP1.2 (IDA-01-004): chỉ nội suy id đúng dạng partcontent-<số> vào selector (id lạ có thể làm querySelector ném lỗi).
      if (!pane || !/^partcontent-\d+$/.test(pane.id)) return null;
      const tab = this.doc.querySelector(`#pills-tab a.nav-link[href="#${pane.id}"]`);
      return tab ? U.normSpace(tab.textContent).slice(0, 30) || null : null;
    }

    startExam() {
      const cur = this.readActivePart();
      this.currentPart = cur;
      const tabs = this.reg.query('exam.partTabContainer', this.doc);
      this._observe(tabs, { attributes: true, attributeFilter: ['class'], subtree: true }, () => {
        const next = this.readActivePart();
        const prevKey = this.currentPart && (this.currentPart.partId || this.currentPart.label);
        const nextKey = next && (next.partId || next.label);
        if (next && nextKey !== prevKey) {
          const prev = this.currentPart;
          this.currentPart = next;
          if (this.cb.onPartChange) this.cb.onPartChange(prev, next);
        }
      });
      const nav = this.reg.query('exam.navList', this.doc);
      const navChanged = U.debounce(() => this.cb.onNavChange && this.cb.onNavChange('mutation'), 250);
      this._observe(nav, { attributes: true, attributeFilter: ['class'], subtree: true }, navChanged);
      const dlgRoot = this.reg.query('exam.submitDialogRoot', this.doc);
      if (dlgRoot) {
        // Không debounce: hộp xác nhận có thể được mở rồi đóng rất nhanh; MutationObserver đã gom theo microtask.
        // Nếu bản ghi cho thấy một dialog vừa được THÊM vào, báo "đã thấy hộp xác nhận" kể cả khi nó đã bị gỡ.
        const dlgChanged = (records) => {
          let added = false;
          for (const r of records || []) {
            for (const n of r.addedNodes || []) {
              if (n.nodeType === 1 && (this.reg.matches(n, 'exam.submitDialog') || (n.tagName === 'DIALOG'))) added = true;
            }
          }
          if (this.cb.onDialogChange) this.cb.onDialogChange({ added });
        };
        this._observe(dlgRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class', 'style'] }, dlgChanged);
      }
      this.startOverlay();
    }

    startReview() {
      const nav = this.reg.query('review.navItem', this.doc);
      if (nav && nav.parentElement && this.cb.onNavChange) {
        const navChanged = U.debounce(() => this.cb.onNavChange('mutation'), 300);
        this._observe(nav.parentElement, { attributes: true, attributeFilter: ['class'], subtree: true }, navChanged);
      }
      this.startOverlay();
    }

    startOverlay() {
      if (!this.cb.onOverlayChange || this._overlayStarted) return;
      this._overlayStarted = true;
      const fire = U.debounce(() => this.cb.onOverlayChange(), 80);
      this._observe(this.doc.body, { attributes: true, attributeFilter: ['class', 'style'] }, fire);
      // Modal Bootstrap/hộp xác nhận thường được gắn trực tiếp dưới <body>.
      this._observe(this.doc.body, { childList: true }, fire);
      const dict = this.doc.querySelector('.jqdictionary-wrapper');
      if (dict) this._observe(dict, { attributes: true, attributeFilter: ['style', 'class'] }, fire);
    }

    stop() {
      for (const mo of this.observers) {
        try {
          mo.disconnect();
        } catch (_) {
          /* ignore */
        }
      }
      this.observers = [];
      this._overlayStarted = false;
    }
  }

  LAC.DOMObserver = DOMObserver;
  if (typeof module !== 'undefined' && module.exports) module.exports = DOMObserver;
})(typeof globalThis !== 'undefined' ? globalThis : self);
