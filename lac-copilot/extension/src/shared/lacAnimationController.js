/*
 * LAC AI Copilot — LAC Animation Controller
 * Máy trạng thái biểu cảm mascot: idle · focus · thinking · celebrate · relax · teacher.
 * Quy tắc:
 *  - Exam Mode: KHÔNG có chuyển động lặp vô hạn; mỗi sự kiện tối đa 1 hoạt ảnh ngắn,
 *    và các hoạt ảnh cách nhau tối thiểu minIntervalMs (mặc định 8 giây). Không âm thanh.
 *  - Người dùng tắt chuyển động / prefers-reduced-motion → không hoạt ảnh.
 *  - Controller KHÔNG phát âm thanh (extension không có tài nguyên âm thanh nào).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('./constants.js');
  const STATES = Object.values(C.MascotState);

  class LacAnimationController {
    constructor(svgEl, opts = {}) {
      this.svg = svgEl;
      this.examMode = !!opts.examMode;
      this.motionPref = opts.motion || 'auto'; // auto | on | off
      this.reducedMotion = !!opts.reducedMotion;
      this.minIntervalMs = opts.minIntervalMs != null ? opts.minIntervalMs : 8000;
      this.now = opts.now || (() => Date.now());
      this.setTimeout = opts.setTimeout || ((fn, ms) => setTimeout(fn, ms));
      this.clearTimeout = opts.clearTimeout || ((t) => clearTimeout(t));
      this.base = C.MascotState.IDLE;
      this.current = C.MascotState.IDLE;
      this.motion = 'none';
      this.lastAnimatedAt = -Infinity;
      this._holdTimer = null;
      this.history = []; // để kiểm thử/chẩn đoán: [{state, motion, at}]
      this.soundEnabled = false; // luôn false trong v0.1
      this._apply(false);
    }

    _motionAllowed() {
      if (this.motionPref === 'off') return false;
      if (this.reducedMotion && this.motionPref !== 'on') return false;
      return true;
    }

    _apply(animate) {
      let motion = 'none';
      if (this._motionAllowed()) {
        if (this.examMode) {
          if (animate && this.now() - this.lastAnimatedAt >= this.minIntervalMs) motion = 'once';
        } else {
          motion = animate ? 'once' : this.current === C.MascotState.IDLE || this.current === C.MascotState.RELAX ? 'loop' : 'none';
          if (animate && (this.current === C.MascotState.CELEBRATE)) motion = 'loop'; // 2 nhịp nhảy, tự dừng
        }
      }
      if (motion !== 'none' && animate) this.lastAnimatedAt = this.now();
      this.motion = motion;
      if (this.svg) {
        // Đặt lại thuộc tính để CSS animation chạy lại từ đầu.
        this.svg.setAttribute('data-motion', 'none');
        this.svg.setAttribute('data-state', this.current);
        if (motion !== 'none') {
          // eslint-disable-next-line no-unused-expressions
          this.svg.getBoundingClientRect && this.svg.getBoundingClientRect();
          this.svg.setAttribute('data-motion', motion);
        }
      }
      this.history.push({ state: this.current, motion, at: this.now() });
      if (this.history.length > 50) this.history.shift();
    }

    setExamMode(on) {
      this.examMode = !!on;
      this._apply(false);
    }

    setMotionPref(pref, reducedMotion) {
      this.motionPref = pref || 'auto';
      if (reducedMotion != null) this.reducedMotion = !!reducedMotion;
      this._apply(false);
    }

    /** Trạng thái nền (ví dụ: Focus khi đang làm bài, Teacher ở Review Mode). */
    setBase(state, { animate = false } = {}) {
      if (!STATES.includes(state)) return;
      this.base = state;
      if (!this._holdTimer) {
        this.current = state;
        this._apply(animate);
      }
    }

    /** Phản ứng tạm thời rồi quay về trạng thái nền. */
    react(state, { holdMs = 2600 } = {}) {
      if (!STATES.includes(state)) return;
      if (this._holdTimer) this.clearTimeout(this._holdTimer);
      this.current = state;
      this._apply(true);
      this._holdTimer = this.setTimeout(() => {
        this._holdTimer = null;
        this.current = this.base;
        this._apply(false);
      }, holdMs);
    }

    get state() {
      return this.current;
    }

    destroy() {
      if (this._holdTimer) this.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  LAC.LacAnimationController = LacAnimationController;
  if (typeof module !== 'undefined' && module.exports) module.exports = LacAnimationController;
})(typeof globalThis !== 'undefined' ? globalThis : self);
