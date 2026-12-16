/*
 * LAC AI Copilot — MascotHost (Shadow DOM đóng, nổi trên trang STUDY4)
 *  - Cô lập CSS hai chiều (attachShadow mode "closed"), không đụng vào DOM của STUDY4 ngoài 1 phần tử host.
 *  - Mặc định góc dưới bên TRÁI (bên phải là bảng điều hướng + nút NỘP BÀI).
 *  - Kéo thả được, nhớ vị trí; thu gọn; ẩn trên trang hiện tại.
 *  - Không bao giờ che vùng "hard" (bảng điều hướng, đồng hồ, nút nộp bài, audio, từ điển, tab Part…):
 *    nếu vị trí đè lên → tự chuyển sang vị trí trống gần nhất.
 *  - v0.2.0 — quy tắc khi thiếu chỗ (không bao giờ đè lên câu hỏi/vùng "soft" nữa):
 *      1. vị trí bình thường không đè vùng hard/soft;
 *      2. "nép mép" trái (ló ~45%);
 *      3. TẠM thu nhỏ (42px, không lưu vào cài đặt) rồi thử lại 1–2;
 *      4. dải mép sâu (ló ~25%);
 *      5. TẠM ẩn — kiểm tra lại mỗi 1,5 giây / khi cuộn / đổi kích thước; tự hiện lại khi có chỗ.
 *  - Có modal / hộp xác nhận / popup → tự ẩn.
 *  - Không phát âm thanh. Exam Mode: thu gọn, không có bong bóng thông báo, hoạt ảnh tối giản.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util;
  const MS = LAC.Constants.MascotState;

  const SIZE = { normal: 68, collapsed: 42 };
  const MARGIN = 12;

  const CSS = `
:host{all:initial}
.wrap{position:relative;width:100%;height:100%;font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1e293b}
.wrap[data-theme=dark]{color:#edf3ff}
.btn{all:unset;box-sizing:border-box;display:block;width:100%;height:100%;border-radius:50%;cursor:grab;
  background:radial-gradient(circle at 35% 30%,#ffffff,#e8f0ff 60%,#d9e6ff);box-shadow:0 6px 18px #254b8333,0 0 0 2px #fff1ce inset;padding:6px;touch-action:none}
.wrap[data-theme=dark] .btn{background:radial-gradient(circle at 35% 30%,#2a3c5c,#1c2940 70%);box-shadow:0 6px 18px #0008,0 0 0 2px #423a29 inset}
.btn:focus-visible{outline:3px solid #3478f6;outline-offset:2px}
.btn.dragging{cursor:grabbing}
.btn svg{width:100%;height:100%;pointer-events:none}
.wrap.docked .btn{transform:none}.wrap.docked .tools{right:-26px}.wrap.docked .badge{display:none}
.wrap.ghost{opacity:.38;transition:opacity .2s}
.wrap.ghost:hover,.wrap.ghost:focus-within{opacity:1}
.wrap.automini .badge,.wrap.automini .bubble{display:none}
.wrap.paused .btn{filter:grayscale(.85)}
.badge{position:absolute;right:-2px;bottom:-2px;width:14px;height:14px;border-radius:50%;background:#9ad9b9;border:2px solid #fff;display:none}
.wrap.tracking .badge{display:block}
.wrap.paused .badge{display:block;background:#c9c2e8}
.tools{position:absolute;top:-10px;right:-14px;display:flex;gap:3px}
.tools button{all:unset;cursor:pointer;width:20px;height:20px;border-radius:50%;background:#fff;color:#245dca;font:700 13px/20px system-ui;text-align:center;box-shadow:0 2px 6px #254b8340;
  opacity:.15;transition:opacity 200ms ease-in-out}
.wrap[data-theme=dark] .tools button{background:#283e60;color:#a7c7ff}
.tools button:hover,.tools button:focus-visible{opacity:1}
.tools button:focus-visible{outline:2px solid #3478f6}
@media (prefers-reduced-motion: reduce){.tools button,.wrap.ghost{transition:none}}
.bubble{position:absolute;left:calc(100% + 10px);bottom:4px;width:max-content;max-width:230px;padding:8px 11px;border-radius:14px;background:#fff1ce;color:#3b3220;
  box-shadow:0 6px 18px #254b8326;display:none}
.wrap[data-theme=dark] .bubble{background:#423a29;color:#fff1ce}
.wrap.flip .bubble{left:auto;right:calc(100% + 10px)}
.bubble.show{display:block}
`;

  function rectsOverlap(a, b) {
    const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return w * h;
  }

  class MascotHost {
    constructor({ registry, doc, win, settings, examMode, onOpenPanel, onSavePosition, onHide } = {}) {
      this.reg = registry;
      this.doc = doc || root.document;
      this.win = win || root;
      this.settings = settings;
      this.examMode = !!examMode;
      this.onOpenPanel = onOpenPanel || (() => {});
      this.onSavePosition = onSavePosition || (() => {});
      this.onHide = onHide || (() => {});
      this.host = null;
      this.hiddenByOverlay = false;
      this.hiddenByUser = false;
      this.pos = null; // {left, top} px
      this.lastPlacement = null;
    }

    /** Kích thước theo cài đặt (bình thường / thu gọn). */
    _baseSize() {
      const m = this.settings.mascot || {};
      const collapsed = m.collapsed || (this.examMode && m.examBehavior === 'collapsed');
      return collapsed ? SIZE.collapsed : SIZE.normal;
    }

    /** Kích thước đang dùng: v0.2.0 có thể TẠM thu nhỏ khi thiếu chỗ (không lưu vào cài đặt). */
    get size() {
      return this._autoMini ? SIZE.collapsed : this._baseSize();
    }

    shouldShow() {
      const m = this.settings.mascot || {};
      if (!m.enabled || this.hiddenByUser) return false;
      if (this.examMode && m.examBehavior === 'hidden') return false;
      return true;
    }

    themeName() {
      const t = this.settings.theme || 'auto';
      if (t === 'light' || t === 'dark') return t;
      try {
        return this.win.matchMedia && this.win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      } catch (_) {
        return 'light';
      }
    }

    mount() {
      if (this.host || !this.shouldShow()) return;
      const host = this.doc.createElement('div');
      host.id = 'lac-copilot-mascot-host';
      host.setAttribute('data-lac-copilot', LAC.Constants.EXTENSION_VERSION);
      host.style.cssText = 'all:initial;position:fixed;z-index:2147483000;left:12px;top:12px;width:68px;height:68px;display:block;contain:layout style';
      const shadow = host.attachShadow({ mode: 'closed' });
      shadow.innerHTML = `<style>${LAC.LacArt.css}${CSS}</style>
<div class="wrap" part="wrap">
  <button class="btn" type="button" aria-label="LAC AI Copilot — mở bảng điều khiển" title="LAC AI Copilot (kéo để di chuyển)">${LAC.LacArt.svg}</button>
  <span class="badge" aria-hidden="true"></span>
  <div class="tools"><button class="t-collapse" type="button" aria-label="Thu gọn / mở rộng mascot" title="Thu gọn / mở rộng">–</button><button class="t-hide" type="button" aria-label="Ẩn mascot trên trang này" title="Ẩn trên trang này">×</button></div>
  <div class="bubble" role="status" aria-live="polite"></div>
</div>`;
      this.shadow = shadow;
      this.wrap = shadow.querySelector('.wrap');
      this.btn = shadow.querySelector('.btn');
      this.bubble = shadow.querySelector('.bubble');
      this.svg = shadow.querySelector('svg.lac-art');
      (this.doc.documentElement || this.doc.body).appendChild(host);
      this.host = host;
      const reduced = (() => {
        try {
          return this.win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
          return false;
        }
      })();
      this.anim = new LAC.LacAnimationController(this.svg, {
        examMode: this.examMode,
        motion: (this.settings.mascot || {}).motion || 'auto',
        reducedMotion: reduced,
      });
      this._wire();
      this.applySettings(this.settings);
    }

    _wire() {
      const btn = this.btn;
      let drag = null;
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const r = this.host.getBoundingClientRect();
        drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, id: e.pointerId };
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
      });
      btn.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        drag.moved = true;
        btn.classList.add('dragging');
        this._setPos(e.clientX - drag.dx, e.clientY - drag.dy);
      });
      const end = () => {
        if (!drag) return;
        const wasMoved = drag.moved;
        drag = null;
        btn.classList.remove('dragging');
        if (wasMoved) {
          const placed = this.place({ preferCurrent: true });
          if (placed && placed.adjusted) this.say('LAC đã tránh sang chỗ trống để không che bài làm.', 2500, true);
          this._savePos();
        } else {
          this.onOpenPanel();
        }
      };
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', () => {
        drag = null;
        btn.classList.remove('dragging');
      });
      // Bàn phím: <button> gốc tự phát "click" khi nhấn Enter/Space (detail = 0) → không cần đọc phím.
      btn.addEventListener('click', (e) => {
        if (e.detail === 0) this.onOpenPanel();
      });
      this.shadow.querySelector('.t-collapse').addEventListener('click', () => {
        const m = this.settings.mascot || {};
        this.onSavePosition({ collapsed: !(m.collapsed || (this.examMode && m.examBehavior === 'collapsed')) });
      });
      this.shadow.querySelector('.t-hide').addEventListener('click', () => {
        this.hiddenByUser = true;
        this.unmount();
        this.onHide();
      });
      const onResize = U.debounce(() => this.place({ preferCurrent: true }), 200);
      this.win.addEventListener('resize', onResize, { passive: true });
      const onScroll = U.throttle(() => this.place({ preferCurrent: true }), 400);
      this.win.addEventListener('scroll', onScroll, { passive: true, capture: true });
      this._unwire = () => {
        this.win.removeEventListener('resize', onResize);
        this.win.removeEventListener('scroll', onScroll, { capture: true });
      };
      // Kiểm tra định kỳ nhẹ (chỉ khi tab hiển thị): modal mới, từ điển STUDY4 bật lên…
      this._tick = setInterval(() => {
        if (this.doc.visibilityState === 'visible') {
          this.checkOverlay();
          this.place({ preferCurrent: true });
        }
      }, 1500);
    }

    _setPos(left, top, { docked = false } = {}) {
      const vw = this.win.innerWidth;
      const vh = this.win.innerHeight;
      const s = this.size;
      left = docked ? left : U.clamp(left, 4, Math.max(4, vw - s - 4));
      if (this.wrap) this.wrap.classList.toggle('docked', !!docked);
      top = U.clamp(top, 4, Math.max(4, vh - s - 4));
      this.pos = { left, top };
      if (this.host) {
        this.host.style.left = left + 'px';
        this.host.style.top = top + 'px';
        this.host.style.width = s + 'px';
        this.host.style.height = s + 'px';
      }
      if (this.wrap) this.wrap.classList.toggle('flip', left > vw / 2);
    }

    _savePos() {
      if (!this.pos) return;
      const vw = Math.max(1, this.win.innerWidth);
      const vh = Math.max(1, this.win.innerHeight);
      this.onSavePosition({ position: { xPct: U.round(this.pos.left / vw, 4), yPct: U.round(this.pos.top / vh, 4) } });
    }

    _visibleRects(key) {
      const out = [];
      for (const el of this.reg.queryAllEvery(key, this.doc)) {
        if (!el || (this.host && this.host.contains(el))) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        const cs = this.win.getComputedStyle ? this.win.getComputedStyle(el) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) continue;
        if (r.bottom < 0 || r.right < 0 || r.top > this.win.innerHeight || r.left > this.win.innerWidth) continue;
        out.push(r);
      }
      return out;
    }

    /** Ứng viên vị trí theo thứ tự ưu tiên. */
    _candidates(preferCurrent, size) {
      const vw = this.win.innerWidth;
      const vh = this.win.innerHeight;
      const s = size || this.size;
      const c = [];
      if (preferCurrent && this.pos) c.push({ ...this.pos, name: 'current' });
      const saved = (this.settings.mascot || {}).position;
      if (saved && Number.isFinite(saved.xPct) && Number.isFinite(saved.yPct)) c.push({ left: saved.xPct * vw, top: saved.yPct * vh, name: 'saved' });
      // Lề trái bên ngoài nội dung (nếu màn hình rộng có khoảng trống).
      const content = this.doc.querySelector('#test-content, .contentblock, .container');
      if (content) {
        const r = content.getBoundingClientRect();
        if (r.left >= s + MARGIN * 2) {
          c.push({ left: (r.left - s) / 2, top: vh - s - MARGIN * 3, name: 'gutter-bottom' });
          c.push({ left: (r.left - s) / 2, top: vh / 2 - s / 2, name: 'gutter-middle' });
        }
      }
      c.push({ left: MARGIN, top: vh - s - MARGIN, name: 'bottom-left' });
      c.push({ left: MARGIN, top: vh * 0.55, name: 'left-middle' });
      c.push({ left: MARGIN, top: Math.min(vh - s - MARGIN, 90), name: 'top-left' });
      const nav = this.doc.querySelector('#test-navigation');
      const navLeft = nav ? nav.getBoundingClientRect().left : vw;
      c.push({ left: Math.max(MARGIN, navLeft - s - MARGIN), top: vh - s - MARGIN, name: 'bottom-before-nav' });
      for (let y = vh - s - MARGIN; y > 60; y -= s + 8) c.push({ left: MARGIN, top: y, name: 'left-scan' });
      return c;
    }

    /** Vùng cần tránh: hard (điều hướng, đồng hồ, nộp bài, audio…) + dropdown đang mở (Bootstrap). */
    _hardRects() {
      return this._visibleRects('protect.hard').concat(this.reg.has('protect.dropdown') ? this._visibleRects('protect.dropdown') : []);
    }

    /** Thử các ứng viên ở kích thước s. Trả về vị trí đầu tiên KHÔNG đè hard lẫn soft (null nếu không có). */
    _findFree(s, hard, soft, preferCurrent) {
      const vw = this.win.innerWidth;
      const vh = this.win.innerHeight;
      const free = (r) => !hard.some((h) => rectsOverlap(r, h) > 0) && !soft.some((h) => rectsOverlap(r, h) > 0);
      for (const cand of this._candidates(preferCurrent, s)) {
        const left = U.clamp(cand.left, 4, Math.max(4, vw - s - 4));
        const top = U.clamp(cand.top, 4, Math.max(4, vh - s - 4));
        if (free({ left: left - 4, top: top - 4, right: left + s + 4, bottom: top + s + 4 })) return { left, top, name: cand.name };
      }
      // nép mép trái: chỉ ló một phần
      for (const [ratio, name] of [[0.55, 'edge-dock'], [0.75, 'edge-ribbon']]) {
        const dockLeft = -Math.round(s * ratio);
        for (let top = vh - s - MARGIN; top > 60; top -= s + 8) {
          if (free({ left: dockLeft, top: top - 4, right: dockLeft + s + 4, bottom: top + s + 4 })) return { left: dockLeft, top, name, docked: true };
        }
      }
      return null;
    }

    /** Chọn vị trí theo quy tắc 1→5 (xem đầu file). Không bao giờ đè vùng hard hoặc vùng câu hỏi. */
    place({ preferCurrent = false } = {}) {
      if (!this.host || this.hiddenByOverlay) return null;
      const hard = this._hardRects();
      const soft = this._visibleRects('protect.soft');
      const fullSize = this._baseSize();
      let found = this._findFree(fullSize, hard, soft, preferCurrent);
      let mini = false;
      if (!found && fullSize > SIZE.collapsed) {
        found = this._findFree(SIZE.collapsed, hard, soft, false);
        mini = !!found;
      }
      this._autoMini = mini;
      if (this.wrap) {
        this.wrap.classList.remove('ghost');
        this.wrap.classList.toggle('automini', mini);
      }
      if (!found) {
        // 5. Không còn chỗ an toàn: TẠM ẩn (không che bài). Bấm biểu tượng LAC trên thanh công cụ vẫn mở được bảng điều khiển.
        this.host.style.display = 'none';
        this.lastPlacement = { name: 'hidden-no-space', hidden: true };
        return this.lastPlacement;
      }
      this.host.style.display = 'block';
      const adjusted = !!(preferCurrent && this.pos && (Math.abs(found.left - this.pos.left) > 1 || Math.abs(found.top - this.pos.top) > 1));
      this._setPos(found.left, found.top, { docked: !!found.docked });
      this.lastPlacement = { ...found, softOverlap: 0, mini, adjusted };
      return this.lastPlacement;
    }

    checkOverlay() {
      if (!this.host) return;
      const has = this._visibleRects('protect.overlay').length > 0 || this.reg.exists('global.modalOpen', this.doc) && this.doc.body.classList.contains('modal-open');
      const dlg = this.reg.query('exam.submitDialog', this.doc);
      const dlgOpen = !!(dlg && (dlg.open || dlg.hasAttribute('open')));
      const hide = has || dlgOpen;
      if (hide !== this.hiddenByOverlay) {
        this.hiddenByOverlay = hide;
        this.host.style.display = hide ? 'none' : 'block';
        if (!hide) this.place({ preferCurrent: true });
      }
    }

    applySettings(settings) {
      this.settings = settings;
      if (!this.shouldShow()) {
        this.unmount();
        return;
      }
      if (!this.host) {
        this.mount();
        return;
      }
      this.wrap.setAttribute('data-theme', this.themeName());
      const m = settings.mascot || {};
      if (this.anim) this.anim.setMotionPref(m.motion || 'auto');
      this.setTracking(!!settings.consentGiven && !settings.trackingPaused, !!settings.trackingPaused);
      this._setPos(this.pos ? this.pos.left : MARGIN, this.pos ? this.pos.top : this.win.innerHeight - this.size - MARGIN);
      this.place({ preferCurrent: !!this.pos && !m.position });
      this.checkOverlay();
    }

    setExamMode(on) {
      this.examMode = !!on;
      if (this.anim) this.anim.setExamMode(on);
      this.applySettings(this.settings);
    }

    setTracking(tracking, paused) {
      if (!this.wrap) return;
      this.wrap.classList.toggle('tracking', tracking);
      this.wrap.classList.toggle('paused', paused);
      this.btn.setAttribute('aria-label', paused ? 'LAC AI Copilot — đang tạm dừng theo dõi' : 'LAC AI Copilot — mở bảng điều khiển');
    }

    setBase(state) {
      if (this.anim) this.anim.setBase(state, { animate: true });
    }

    react(state) {
      if (this.anim) this.anim.react(state);
    }

    /** Bong bóng thông báo. Exam Mode: chỉ hiện khi force (lỗi cần người dùng biết). */
    say(text, ms = 3500, force = false) {
      if (!this.bubble || (this.examMode && !force)) return;
      this.bubble.textContent = text;
      this.bubble.classList.add('show');
      clearTimeout(this._sayT);
      this._sayT = setTimeout(() => this.bubble && this.bubble.classList.remove('show'), ms);
    }

    unmount() {
      if (this._unwire) this._unwire();
      clearInterval(this._tick);
      if (this.anim) this.anim.destroy();
      if (this.host && this.host.parentNode) this.host.parentNode.removeChild(this.host);
      this.host = null;
      this.anim = null;
    }

    show() {
      this.hiddenByUser = false;
      this.applySettings(this.settings);
    }
  }

  MascotHost.rectsOverlap = rectsOverlap;
  MascotHost.MascotState = MS;
  LAC.MascotHost = MascotHost;
  if (typeof module !== 'undefined' && module.exports) module.exports = MascotHost;
})(typeof globalThis !== 'undefined' ? globalThis : self);
