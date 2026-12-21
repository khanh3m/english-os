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
 *
 * v0.1.1: ghi thêm các KHOẢNG THỜI GIAN tuyệt đối (focusIntervals, visibleIntervals: [[startTs, endTs], ...]) để tính
 * thời gian học KHÔNG TRÙNG LẶP khi nhiều tab/cửa sổ mở đồng thời. Tối đa maxIntervals khoảng; vượt ngưỡng thì gộp
 * hai khoảng có khe hở nhỏ nhất và đặt intervalsApproximate = true (khi đó hợp các khoảng là CẬN TRÊN).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});

  class TimeAccumulator {
    static get BACKWARD_JUMP_MS() {
      return 1000;
    }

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
      this.maxIntervals = opts.maxIntervals != null ? opts.maxIntervals : 200;
      this.focusIntervals = [];
      this.visibleIntervals = [];
      this.intervalsApproximate = false;
    }

    _addInterval(list, s, e) {
      if (!(e > s)) return;
      let last = list[list.length - 1];
      if (last && s < last[0]) {
        // Khoảng tới trễ thứ tự (sau khi đồng hồ lùi): hợp lại để danh sách vẫn sắp xếp, không chồng lấn.
        const merged = TimeAccumulator.union([list, [[s, e]]]);
        list.length = 0;
        list.push(...merged);
        last = null;
        if (list.length <= this.maxIntervals) return;
      }
      if (last && s <= last[1]) {
        if (e > last[1]) last[1] = e;
        return;
      }
      if (last !== null) list.push([s, e]);
      if (list.length > this.maxIntervals) {
        let k = 0;
        let gap = Infinity;
        for (let i = 0; i < list.length - 1; i++) {
          const g = list[i + 1][0] - list[i][1];
          if (g < gap) {
            gap = g;
            k = i;
          }
        }
        list[k][1] = list[k + 1][1];
        list.splice(k + 1, 1);
        this.intervalsApproximate = true;
      }
    }

    advance(ts) {
      if (!Number.isFinite(ts)) return;
      if (this.lastTs - ts > TimeAccumulator.BACKWARD_JUMP_MS) {
        // WP1.2 (IDA-03-003): đồng hồ hệ thống lùi (NTP, máy ngủ dậy, người dùng chỉnh giờ). Trước đây mọi ts < lastTs bị bỏ
        // → mất toàn bộ thời gian học cho tới khi đồng hồ vượt lại mốc cũ, và lastInteractionTs bị kéo lùi lệch khỏi lastTs.
        // Nay: đặt lại mốc về ts, dời các mốc phụ cùng một lượng (giữ khoảng cách tương đối), KHÔNG cộng thời gian âm.
        // Các khoảng chi tiết từ đây không còn khớp tuyệt đối với giờ thật → đánh dấu intervalsApproximate.
        const delta = ts - this.lastTs;
        this.lastTs = ts;
        if (this.lastInteractionTs != null) this.lastInteractionTs += delta;
        this.visibleSince += delta;
        this.audioStopTs += delta;
        this.intervalsApproximate = true;
        return;
      }
      if (!(ts > this.lastTs)) return; // lùi nhỏ (≤ 1 giây, sai lệch giữa các nguồn đồng hồ) → bỏ qua như cũ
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

        this._addInterval(this.visibleIntervals, a, b2);
        if (this.audioPlaying) {
          t.estimatedFocusedMs += seg;
          this._addInterval(this.focusIntervals, a, b2);
        } else {
          const quietStart = a + inter;
          const quietLen = Math.max(0, b2 - quietStart);
          const quietAnchor = Math.max(iu, this.visibleSince, this.audioStopTs);
          const graceEnd = quietAnchor + this.params.quietGraceMs;
          const quietFocused = Math.min(quietLen, Math.max(0, Math.min(b2, graceEnd) - quietStart));
          t.estimatedFocusedMs += inter + quietFocused;
          t.idleMs += quietLen - quietFocused;
          this._addInterval(this.focusIntervals, a, a + inter + quietFocused); // phần tập trung luôn là tiền tố liên tục của đoạn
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
      const r = (iv) => iv.map(([x, y]) => [Math.round(x), Math.round(y)]);
      out.focusIntervals = r(this.focusIntervals);
      out.visibleIntervals = r(this.visibleIntervals);
      out.intervalsApproximate = this.intervalsApproximate;
      return out;
    }

    /** Hợp nhiều danh sách khoảng [[s,e],...] → danh sách đã sắp xếp, không chồng lấn. */
    static union(lists) {
      const all = [];
      for (const l of lists) for (const iv of l || []) if (Array.isArray(iv) && Number.isFinite(iv[0]) && Number.isFinite(iv[1]) && iv[1] > iv[0]) all.push([iv[0], iv[1]]);
      all.sort((x, y) => x[0] - y[0]);
      const out = [];
      for (const iv of all) {
        const last = out[out.length - 1];
        if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
        else out.push(iv);
      }
      return out;
    }

    /** Tổng độ dài các khoảng (đã hợp), có thể cắt theo [from, to). */
    static total(intervals, from = -Infinity, to = Infinity) {
      let n = 0;
      for (const [s, e] of intervals || []) n += Math.max(0, Math.min(e, to) - Math.max(s, from));
      return n;
    }

    /**
     * WP6-F02 (PO duyệt 2026-12-21): chuẩn hoá một khối thời gian về đúng lược đồ TimeStats (DATA_SCHEMA) — dùng chung khi
     * ingest (SessionTracker), khi xuất và khi nhập (JsonExport) để bản xuất LUÔN nhập lại được.
     *  • Thiếu / sai một trong 8 trường bắt buộc → trả null (KHÔNG điền 0, KHÔNG suy diễn giá trị thiếu — "chưa biết" giữ null).
     *  • Trường tuỳ chọn sai kiểu / ngoài phạm vi (vd. khoảng thời gian không phải epoch ms) bị BỎ, không sửa giá trị.
     *  • Khoá lạ bị bỏ (lược đồ strict). round = true (ingest) làm tròn số ms như trước; false (xuất/nhập) giữ nguyên giá trị.
     */
    static normalize(t, { round = false } = {}) {
      if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
      const MAX = 1e12;
      const EPOCH_MIN = 946684800000;
      const EPOCH_MAX = 4102444800000;
      const num = (v) => (round ? Math.round(v) : v);
      const isMs = (v) => Number.isFinite(v) && v >= 0 && v <= MAX;
      const isEpoch = (v) => Number.isFinite(v) && v >= EPOCH_MIN && v <= EPOCH_MAX;
      const out = {};
      for (const k of TimeAccumulator.REQUIRED_KEYS) {
        if (!isMs(t[k])) return null;
        out[k] = num(t[k]);
      }
      if (t.perPartVisibleMs && typeof t.perPartVisibleMs === 'object' && !Array.isArray(t.perPartVisibleMs)) {
        out.perPartVisibleMs = {};
        for (const [pk, pv] of Object.entries(t.perPartVisibleMs).slice(0, 20)) if (isMs(pv)) out.perPartVisibleMs[String(pk).slice(0, 40)] = num(pv);
      }
      for (const k of ['measuredFrom', 'measuredUntil']) if (isEpoch(t[k])) out[k] = num(t[k]);
      if (t.params && typeof t.params === 'object' && !Array.isArray(t.params)) {
        out.params = {};
        for (const pk of ['interactionWindowMs', 'quietGraceMs', 'maxGapMs']) if (isMs(t.params[pk])) out.params[pk] = t.params[pk];
      }
      for (const k of ['isEstimate', 'intervalsApproximate']) if (typeof t[k] === 'boolean') out[k] = t[k];
      if (t.estimate && typeof t.estimate === 'object' && !Array.isArray(t.estimate) && Object.keys(t.estimate).length <= 20 &&
          Object.values(t.estimate).every((v) => v === null || ['number', 'string', 'boolean'].includes(typeof v))) out.estimate = { ...t.estimate };
      for (const k of ['focusIntervals', 'visibleIntervals']) {
        if (!(k in t)) continue;
        out[k] = (Array.isArray(t[k]) ? t[k] : [])
          .filter((iv) => Array.isArray(iv) && iv.length === 2 && isEpoch(iv[0]) && isEpoch(iv[1]) && iv[1] >= iv[0])
          .slice(-400)
          .map((iv) => [num(iv[0]), num(iv[1])]);
      }
      return out;
    }

    static get REQUIRED_KEYS() {
      return ['wallClockMs', 'visibleMs', 'hiddenMs', 'interactionMs', 'audioMs', 'idleMs', 'estimatedFocusedMs', 'suspendedMs'];
    }

    /** Snapshot chỉ còn số liệu tổng (dùng khi lưu payload event để không phình dữ liệu). */
    static withoutIntervals(snap) {
      if (!snap || typeof snap !== 'object') return snap;
      const { focusIntervals, visibleIntervals, ...rest } = snap;
      return rest;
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
