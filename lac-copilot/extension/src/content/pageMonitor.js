/*
 * LAC AI Copilot — PageMonitor (content script: phía "client" của SessionTracker)
 * Một instance cho mỗi lần tải trang học (exam / result / review / toeic-v2).
 *  - Đo thời gian bằng TimeAccumulator (visible, interaction, audio, idle, ước tính tập trung).
 *  - Đếm tiến độ từ DOM (số câu, số câu đã trả lời, số câu đánh dấu) — KHÔNG đọc nội dung câu hỏi/đáp án.
 *  - Phát event chuẩn hoá qua Messenger; service worker quyết định phiên.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const U = LAC.Util;
  const ET = C.EventType;
  const PT = C.PageType;

  class PageMonitor {
    constructor({ registry, detection, compat, messenger, settings, doc, win, onEvent, onDerived } = {}) {
      this.reg = registry;
      this.det = detection;
      this.compat = compat || null; // v0.2.0: khả năng bật/tắt theo layout + selector (null = hành vi v0.1.x)
      this.msg = messenger;
      this.settings = settings;
      this.doc = doc || root.document;
      this.win = win || root;
      this.onEvent = onEvent || (() => {});
      this.onDerived = onDerived || (() => {});
      this.isExam = LAC.PageDetector.isExamPage(detection.pageType);
      this.timeOnly = detection.pageType === PT.EXAM_V2;
      this.started = false;
      this.audioPlaying = new Set();
      this.answered = new Set(); // tập qid đã trả lời (từ DOM), không chứa lựa chọn
      this.marked = new Map(); // qid → questionNumber
      this.totalQuestions = null;
      this.hiddenAt = null;
    }

    // ------------------------------------------------------------------ helpers
    /** v0.2.0: khả năng có dùng được trên trang này không (graceful degradation từng phần). */
    can(cap) {
      return LAC.Compatibility ? LAC.Compatibility.can(this.compat, cap) : true;
    }

    setCompat(compat) {
      this.compat = compat || null;
    }

    raw(eventType, payload, extra) {
      return {
        eventId: U.uuid(),
        instanceId: this.msg.instanceId,
        localSeq: this.msg.nextSeq(),
        eventType,
        ts: Date.now(),
        testId: this.det.testId,
        resultId: this.det.resultId,
        pageType: this.det.pageType,
        schemaVersion: C.SCHEMA_VERSION,
        selectorVersion: this.reg.version,
        tabId: this.msg.tabId,
        payload: payload || {},
        ...(extra || {}),
      };
    }

    emit(eventType, payload, opts) {
      if (!this.started) return null;
      const ev = this.raw(eventType, payload);
      this.onEvent(ev);
      this.msg.enqueue(ev, opts).catch(() => {});
      return ev;
    }

    snapshot() {
      return this.time.snapshot(Date.now());
    }

    questionNumberFor(qid) {
      const w = this.doc.getElementById('question-wrapper-' + qid);
      const n = w ? this.reg.query('exam.questionNumber', w) : null;
      if (n) return U.parseIntSafe(n.textContent);
      const nav = this.doc.getElementById('test-questions-lisitem-' + qid); // id viết sai chính tả đúng như DOM STUDY4
      return nav ? U.parseIntSafe(nav.textContent) : null;
    }

    /** Đếm từ DOM. Không tìm thấy selector → null (không dùng 0 thay cho "không biết"). */
    countProgress() {
      const wrappers = this.reg.queryAll('exam.questionWrapper', this.doc);
      this.totalQuestions = wrappers.length ? wrappers.length : null;
      const radios = this.reg.queryAll('exam.answerRadio', this.doc);
      const answered = new Set();
      for (const r of radios) if (r.checked) answered.add(r.getAttribute('data-qid') || r.name);
      const markedEls = this.reg.queryAll('exam.navItemMarked', this.doc);
      const marked = new Map();
      for (const el of markedEls) {
        const qid = el.getAttribute('data-qid');
        if (qid) marked.set(qid, U.parseIntSafe(el.textContent));
      }
      // Khả năng bị tắt (layout chưa xác minh, vd IELTS) → "không biết" (null), không đoán theo cấu trúc TOEIC.
      const progressOk = this.can('progressCount');
      const markedOk = this.can('markedQuestions');
      if (!progressOk) this.totalQuestions = null;
      return {
        totalQuestions: progressOk ? this.totalQuestions : null,
        answeredCount: progressOk && radios.length ? answered.size : null,
        answeredSet: progressOk ? answered : new Set(),
        markedCount: markedOk && this.reg.exists('exam.navItem', this.doc) ? marked.size : null,
        markedMap: markedOk ? marked : new Map(),
      };
    }

    readTimeLimitMin() {
      // Ngoại lệ duy nhất được phép đọc giá trị input: time_limit (số phút, không nhạy cảm).
      const el = this.reg.query('exam.timeLimitInput', this.doc);
      if (!el) return null;
      // WP1.2 (IDA-01-005): thiếu thuộc tính value hoặc chuỗi rỗng = không biết (null), không phải 0 phút.
      const raw = el.getAttribute('value');
      if (raw == null || String(raw).trim() === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }

    referrerFromExam() {
      try {
        if (!this.doc.referrer) return false;
        const u = new URL(this.doc.referrer);
        if (!/^(www\.)?study4\.com$/.test(u.hostname)) return false;
        const m = u.pathname.match(/^\/tests\/(\d+)\/(start|practice)\//);
        return !!(m && m[1] === String(this.det.testId));
      } catch (_) {
        return false;
      }
    }

    // ------------------------------------------------------------------ lifecycle
    start(navType) {
      if (this.started) return;
      this.started = true;
      const t = this.settings.time || {};
      const visible = this.doc.visibilityState === 'visible';
      this.time = new LAC.TimeAccumulator({
        startTs: Date.now(),
        visible,
        interactionWindowMs: (t.interactionWindowSec || 30) * 1000,
        quietGraceMs: (t.quietGraceSec || 300) * 1000,
      });
      this.observer = new LAC.DOMObserver({
        registry: this.reg,
        doc: this.doc,
        win: this.win,
        onPartChange: (prev, next) => this.onPartChange(prev, next),
        onNavChange: (src) => this.recount(src),
        onDialogChange: (info) => this.submit && this.submit.check(info),
      });
      this.collector = new LAC.EventCollector({
        registry: this.reg,
        doc: this.doc,
        win: this.win,
        handlers: {
          onInteraction: (ts) => this.time.interaction(ts),
          onVisibility: (v) => this.onVisibility(v),
          onPageHide: (persisted) => this.onPageHide(persisted),
          onPageShow: () => this.onPageShow(),
          onBeforeUnload: () => this.submit && this.submit.onNavigationStart('beforeunload'),
          onAudio: (type, el) => this.onAudio(type, el),
          onAnswer: (el) => this.onAnswer(el),
          onMarkClick: () => setTimeout(() => this.recount('mark_click'), 60),
          onRestoreClick: () => this.onRestoreClick(),
          onSubmit: () => this.onSubmit(),
          onReviewToggle: (kind, el) => this.onReviewToggle(kind, el),
        },
      });
      this.collector.attachCommon();
      if (this.isExam) {
        this.collector.attachExam();
        this.observer.startExam();
        this.submit = new LAC.SubmitWatcher({ registry: this.reg, doc: this.doc, emit: (type, p) => this.emit(type, p) });
      }
      this.time.setPart(this.observer.readActivePart() ? this.observer.readActivePart().label : null, Date.now());
      this.emitEntered(navType);
      this._hb = setInterval(() => this.heartbeat(), Math.max(5, (t.heartbeatSec || 20)) * 1000);
    }

    emitEntered(navType) {
      const d = this.det;
      const detection = {
        pageType: d.pageType,
        confidence: d.confidence,
        evidence: d.evidence,
        mode: d.mode,
        layout: d.layout,
        partIds: d.partIds,
        degraded: d.degraded,
        testTitle: U.cleanTestTitle(this.doc.title),
      };
      if (this.compat && LAC.Compatibility) detection.compat = LAC.Compatibility.summary(this.compat);
      const payload = { navType, detection, time: this.snapshot() };
      if (this.isExam) {
        const p = this.countProgress();
        this.answered = p.answeredSet;
        this.marked = p.markedMap;
        const part = this.observer.readActivePart();
        Object.assign(detection, {
          totalQuestions: p.totalQuestions,
          answeredCount: p.answeredCount,
          markedCount: p.markedCount,
          partLabel: part ? part.label : null,
          timeLimitMin: this.readTimeLimitMin(),
        });
      }
      if (d.pageType === PT.RESULT) {
        payload.referrerFromExam = this.referrerFromExam();
        const f = this.settings.features || {};
        if (f.collectResultSummary && this.can('resultSummary')) {
          const r = LAC.ResultParser.parseSummary(this.doc, this.reg);
          payload.resultSummary = r.summary;
          if (r.meta.modeHint) detection.mode = r.meta.modeHint;
        }
        if (f.collectTagStats && this.can('tagStats')) payload.tagStats = LAC.ResultParser.parseTagStats(this.doc, this.reg);
      }
      if (d.pageType === PT.REVIEW && (this.settings.features || {}).collectReviewStatus && this.can('reviewStatuses')) {
        payload.questionStatuses = LAC.ReviewDetector.parseQuestionStatuses(this.doc, this.reg);
      }
      this.emit(ET.PAGE_ENTERED, payload);
    }

    heartbeat() {
      if (!this.started) return;
      const payload = { time: this.snapshot() };
      if (this.isExam) {
        const p = this.countProgress();
        Object.assign(payload, { totalQuestions: p.totalQuestions, answeredCount: p.answeredCount, markedCount: p.markedCount });
        const part = this.observer.currentPart;
        payload.partLabel = part ? part.label : null;
      }
      const ev = this.raw(ET.HEARTBEAT, payload);
      this.msg.enqueue(ev).catch(() => {});
    }

    stop(reason) {
      if (!this.started) return;
      this.emit(ET.PAGE_LEFT, { reason: reason || 'stopped', persisted: false, time: this.snapshot() });
      this._teardown();
    }

    _teardown() {
      this.started = false;
      clearInterval(this._hb);
      if (this.collector) this.collector.detach();
      if (this.observer) this.observer.stop();
      if (this.submit) this.submit.stop();
    }

    // ------------------------------------------------------------------ handlers
    onVisibility(visible) {
      const now = Date.now();
      this.time.setVisible(visible, now);
      if (!visible) {
        this.hiddenAt = now;
        this.emit(ET.PAGE_HIDDEN, { time: this.snapshot() }, { immediate: false });
      } else {
        const hiddenMs = this.hiddenAt ? now - this.hiddenAt : null;
        this.hiddenAt = null;
        this.emit(ET.PAGE_VISIBLE, { hiddenMs, time: this.snapshot() }, { immediate: false });
      }
    }

    onPageHide(persisted) {
      if (this.submit) this.submit.onNavigationStart('pagehide');
      this.emit(ET.PAGE_LEFT, { reason: 'pagehide', persisted, time: this.snapshot() });
      this.msg.flush().catch(() => {});
      if (!persisted) this._teardown();
      else {
        clearInterval(this._hb);
        this._frozen = true;
      }
    }

    onPageShow() {
      if (!this._frozen) return;
      this._frozen = false;
      this.time.setVisible(this.doc.visibilityState === 'visible', Date.now());
      this.emitEntered('bfcache');
      const t = this.settings.time || {};
      this._hb = setInterval(() => this.heartbeat(), Math.max(5, t.heartbeatSec || 20) * 1000);
    }

    onAudio(type, el) {
      const now = Date.now();
      if (type === 'play') this.audioPlaying.add(el);
      else this.audioPlaying.delete(el);
      this.time.setAudio(this.audioPlaying.size > 0, now);
      const all = this.reg.queryAll('exam.audio', this.doc);
      const audioIndex = all.indexOf(el);
      const map = { play: ET.AUDIO_PLAY, pause: ET.AUDIO_PAUSE, ended: ET.AUDIO_ENDED };
      this.emit(map[type], { audioIndex: audioIndex >= 0 ? audioIndex : null, partLabel: this.observer.partLabelFor(el) }, { immediate: false });
    }

    onPartChange(prev, next) {
      this.time.setPart(next.label, Date.now());
      this.emit(ET.PART_CHANGED, { fromPart: prev ? prev.label : null, toPart: next.label, toPartId: next.partId, time: this.snapshot() });
    }

    onAnswer(el) {
      const qid = el.getAttribute('data-qid') || (el.name || '').replace(/^question-/, '');
      if (!/^\d+$/.test(qid)) return;
      if (!this.can('progressCount')) return; // layout chưa xác minh: không ghi từng câu
      const isChange = this.answered.has(qid);
      this.answered.add(qid);
      const p = this.countProgress();
      this.emit(ET.QUESTION_ANSWERED, {
        qid,
        questionNumber: this.questionNumberFor(qid),
        partLabel: this.observer.partLabelFor(el),
        isChange,
        answeredCount: p.answeredCount,
        totalQuestions: p.totalQuestions,
      });
    }

    /** Đếm lại khi class done/marked thay đổi (click số câu, STUDY4 khôi phục bài…). */
    recount(source) {
      if (!this.started || !this.isExam) return;
      const p = this.countProgress();
      for (const [qid, n] of p.markedMap) {
        if (!this.marked.has(qid)) {
          this.marked.set(qid, n);
          this.emit(ET.QUESTION_MARKED, { qid, questionNumber: n, partLabel: this.partLabelForQid(qid), markedCount: p.markedCount });
        }
      }
      for (const qid of [...this.marked.keys()]) {
        if (!p.markedMap.has(qid)) {
          const n = this.marked.get(qid);
          this.marked.delete(qid);
          this.emit(ET.QUESTION_UNMARKED, { qid, questionNumber: n, markedCount: p.markedCount });
        }
      }
      const before = this.answered.size;
      if (p.answeredCount != null && p.answeredCount !== before) {
        this.answered = p.answeredSet;
        this.emit(ET.PROGRESS_RECOUNTED, { source, answeredCount: p.answeredCount, totalQuestions: p.totalQuestions, markedCount: p.markedCount });
      }
    }

    partLabelForQid(qid) {
      const w = this.doc.getElementById('question-wrapper-' + qid);
      return w ? this.observer.partLabelFor(w) : null;
    }

    onRestoreClick() {
      this.emit(ET.STUDY4_RESTORE_CLICKED, {});
      setTimeout(() => this.recount('restore'), 1000);
      setTimeout(() => this.recount('restore'), 3000);
    }

    onSubmit() {
      const p = this.countProgress();
      this.submit.onIntent({ answeredCount: p.answeredCount, totalQuestions: p.totalQuestions, time: this.snapshot() });
    }

    onReviewToggle(kind, el) {
      if (this.det.pageType !== PT.REVIEW && this.det.pageType !== PT.RESULT) return;
      const qid = kind === 'detail' ? LAC.ReviewDetector.qidFromDataHref(el) : LAC.ReviewDetector.qidForToggle(el, this.reg);
      this.emit(ET.QUESTION_REVIEWED, { qid, kind }, { immediate: false });
      return qid;
    }

    liveState() {
      const p = this.isExam ? this.countProgress() : null;
      return {
        pageType: this.det.pageType,
        time: this.started ? this.snapshot() : null,
        progress: p ? { totalQuestions: p.totalQuestions, answeredCount: p.answeredCount, markedCount: p.markedCount } : null,
        partLabel: this.observer && this.observer.currentPart ? this.observer.currentPart.label : null,
        visible: this.doc.visibilityState === 'visible',
        audioPlaying: this.audioPlaying.size > 0,
        at: Date.now(),
      };
    }
  }

  LAC.PageMonitor = PageMonitor;
  if (typeof module !== 'undefined' && module.exports) module.exports = PageMonitor;
})(typeof globalThis !== 'undefined' ? globalThis : self);
