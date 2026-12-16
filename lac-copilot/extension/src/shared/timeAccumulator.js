/*
 * LAC AI Copilot — TimeAccumulator (thuần, kiểm thử được bằng timestamp giả)
 * Tách riêng các loại thời gian (Architecture Review §4.5):
 *   wallClockMs        : tổng thời gian trang mở
 *   visibleMs          : tab đang hiển thị
 *   hiddenMs           : tab bị ẩn
 *   interactionMs      : thời gian hiển thị nằm trong "cửa sổ tương tác" (mặc định 30 giây sau mỗi click/cuộn/gõ phím)
 *   audioMs            : audio của đề đang phát (kể cả khi tab ẩn)
 *   idleMs             : hiển thị, không audio, không tương tác LIÊN TỤC quá quietGrace (mặc định 5 phút) — phần vượt ngưỡng
 *   estimatedFocusedMs : ƯỚC TÍNH = hiển thị và (tương tác | audio | khoảng lặng ≤ quietGrace).
 *                        Không phải thời gian tập trung tuyệt đối. Khoảng lặng ngắn (đọc đoạn văn) vẫn được tính.
 *   suspendedMs        : khoảng trống bất thường giữa 2 lần đo (máy ngủ/treo) — không tính vào thời gian hiển thị.
 * Bất biến: visibleMs = estimatedFocusedMs + idleMs.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  class TimeAccumulator {
    constructor(opts = {}) {
      const ts = opts.startTs != null ? opts.startTs : Date.now();
      this.params = {
        interactionWindowMs: opts.interactionWindowMs != null ? opts.interactionWindowMs : 30000,
        quietGraceMs: opts.quietGraceMs != null ? opts.quietGraceMs : 300000,
        maxGapMs: opts.maxGapMs != null ? opts.maxGapMs : 90000,
      };
      this.startTs = ts;
      this.lastTs = ts;
      this.visible = !!opts.visible;
      this.visibleSince = ts;
      this.audioPlaying = false;
      this.audioStopTs = ts;
      this.lastInteractionTs = null;
      this.part = opts.part || null;
      this.t = {
        wallClockMs: 0,
        visibleMs: 0,
        hiddenMs: 0,
        interactionMs: 0,
        audioMs: 0,
        idleMs: 0,
        estimatedFocusedMs: 0,
        suspendedMs: 0,
      };
      this.perPartVisibleMs = {};
    }

    advance(ts) {
      if (!(ts > this.lastTs)) return;
      const a = this.lastTs;
      const b = ts;
      const dt = b - a;
      const t = this.t;
      t.wallClockMs += dt;
      if (this.visible) {
        const b2 = Math.min(b, a + this.params.maxGapMs);
        t.suspendedMs += b - b2;
        const seg = b2 - a;
        t.visibleMs += seg;
        if (this.part) this.perPartVisibleMs[this.part] = (this.perPartVisibleMs[this.part] || 0) + seg;

        const iu = this.lastInteractionTs != null ? this.lastInteractionTs + this.params.interactionWindowMs : -Infinity;
        const inter = Math.max(0, Math.min(b2, iu) - a);
        t.interactionMs += inter;

        if (this.audioPlaying) {
          t.estimatedFocusedMs += seg;
        } else {
          const quietStart = a + inter;
          const quietLen = Math.max(0, b2 - quietStart);
          const quietAnchor = Math.max(iu, this.visibleSince, this.audioStopTs);
          const graceEnd = quietAnchor + this.params.quietGraceMs;
          const quietFocused = Math.min(quietLen, Math.max(0, Math.min(b2, graceEnd) - quietStart));
          t.estimatedFocusedMs += inter + quietFocused;
          t.idleMs += quietLen - quietFocused;
        }
        if (this.audioPlaying) t.audioMs += seg;
      } else {
        t.hiddenMs += dt;
        if (this.audioPlaying) t.audioMs += Math.min(dt, this.params.maxGapMs);
      }
      this.lastTs = b;
    }

    setVisible(v, ts) {
      this.advance(ts);
      if (v && !this.visible) this.visibleSince = ts;
      this.visible = !!v;
    }

    interaction(ts) {
      this.advance(ts);
      this.lastInteractionTs = ts;
    }

    setAudio(playing, ts) {
      this.advance(ts);
      if (this.audioPlaying && !playing) this.audioStopTs = ts;
      this.audioPlaying = !!playing;
    }

    setPart(label, ts) {
      this.advance(ts);
      this.part = label || null;
    }

    snapshot(ts) {
      if (ts != null) this.advance(ts);
      const out = {};
      for (const [k, v] of Object.entries(this.t)) out[k] = Math.round(v);
      out.perPartVisibleMs = {};
      for (const [k, v] of Object.entries(this.perPartVisibleMs)) out.perPartVisibleMs[k] = Math.round(v);
      out.measuredFrom = this.startTs;
      out.measuredUntil = this.lastTs;
      out.params = { ...this.params };
      out.isEstimate = true;
      return out;
    }

    /** Cộng nhiều snapshot (các lần tải lại trong cùng một phiên). */
    static sum(snapshots) {
      const keys = ['wallClockMs', 'visibleMs', 'hiddenMs', 'interactionMs', 'audioMs', 'idleMs', 'estimatedFocusedMs', 'suspendedMs'];
      const out = { perPartVisibleMs: {} };
      for (const k of keys) out[k] = 0;
      for (const s of snapshots) {
        if (!s) continue;
        for (const k of keys) out[k] += Number(s[k]) || 0;
        for (const [p, v] of Object.entries(s.perPartVisibleMs || {})) out.perPartVisibleMs[p] = (out.perPartVisibleMs[p] || 0) + v;
      }
      out.isEstimate = true;
      return out;
    }
  }

  LAC.TimeAccumulator = TimeAccumulator;
  if (typeof module !== 'undefined' && module.exports) module.exports = TimeAccumulator;
})(typeof globalThis !== 'undefined' ? globalThis : self);
