/*
 * LAC AI Copilot — SessionTracker (service worker, nguồn sự thật duy nhất về phiên học)
 *
 * Quy tắc phiên (Architecture Review §4.2–4.3):
 *  - Mỗi phiên có UUID riêng. KHÔNG gộp phiên chỉ vì cùng testId và cách nhau < 30 phút.
 *  - Reload / Back-Forward: chỉ tiếp tục phiên cũ khi có BẰNG CHỨNG: cùng tab + kiểu điều hướng reload/back_forward
 *    + cùng examKey + phiên chưa hoàn thành.
 *  - bfcache (cùng instance trang): tiếp tục phiên (trừ khi phiên đã hoàn thành → phiên mới).
 *  - Trang mở ra đã có đáp án (khôi phục của STUDY4/trình duyệt) → phiên MỚI, startKind RESTORED_STATE,
 *    các phiên cũ chỉ được ghi là "linkCandidates" (ứng viên liên kết), không gộp.
 *  - Nhiều tab cùng đề → mỗi tab một phiên, đánh dấu concurrentWith.
 *  - Phiên COMPLETED không bao giờ được tiếp tục hay gộp.
 *  - SUBMIT_INTENT chỉ là ý định. EXAM_SUBMITTED chỉ được xác nhận khi có trang kết quả hợp lệ với resultId MỚI,
 *    điều hướng kiểu "navigate", cùng tab hoặc referrer là trang làm bài của đúng đề.
 *  - Mở lại kết quả cũ (resultId đã biết) → RESULT_VIEWED, không phải bài nộp mới.
 *  - resultId là khoá chống trùng kết quả.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const TimeAccumulator = LAC.TimeAccumulator || require('../shared/timeAccumulator.js');
  const ResultParser = LAC.ResultParser || require('../shared/resultParser.js');
  const Compatibility = LAC.Compatibility || require('../shared/compatibility.js');
  const KM = LAC.KnowledgeModel || require('../shared/knowledgeModel.js');
  const ReviewLog = LAC.ReviewLog || require('../shared/reviewLog.js');

  const ET = C.EventType;
  const PT = C.PageType;
  const SK = C.SessionKind;
  const ST = C.SessionStatus;
  const SO = C.SubmitOutcome;

  const H = 3600000;
  const RULES = Object.freeze({
    reloadResumeWindowMs: 6 * H,
    reviewContinueWindowMs: 10 * 60000,
    liveInstanceMs: 120000, // instance còn "sống" nếu có tín hiệu trong 2 phút
    staleActiveMs: 5 * 60000,
    heartbeatFreshMs: 90000, // content gửi HEARTBEAT ~30 giây/lần khi đang theo dõi
    submitPendingTimeoutMs: 15 * 60000,
    resultMatchWindowMs: 30 * 60000, // phiên phải có tín hiệu trong 30 phút trước trang kết quả
    intentMatchWindowMs: 10 * 60000, // ý định nộp (lần cập nhật cuối) phải trong 10 phút trước trang kết quả
    lateConfirmWindowMs: 10 * 60000, // SUBMIT_NAVIGATION đến muộn hơn trang kết quả tối đa 10 phút
    instanceMapTtlMs: 3 * 24 * H,
  });

  /** Mức bằng chứng tối thiểu theo kết quả của ý định nộp gần nhất (v0.1.1, sửa lỗi P1 ghép nhầm kết quả). */
  const INTENT_EVIDENCE = Object.freeze({
    [SO.NAVIGATED]: 'tab_or_referrer', // trang đề đã bắt đầu điều hướng sau khi bấm nộp
    [SO.DIALOG_OPEN]: 'tab_and_referrer', // đã thấy hộp xác nhận nhưng chưa thấy điều hướng
    [SO.PENDING]: 'tab_and_referrer', // chỉ thấy lần bấm đầu tiên
    // CANCELED / UNRESOLVED / CONFIRMED: KHÔNG bao giờ là bằng chứng hoàn thành
  });

  const TIME_NUMERIC_KEYS = ['wallClockMs', 'visibleMs', 'hiddenMs', 'interactionMs', 'audioMs', 'idleMs', 'estimatedFocusedMs', 'suspendedMs', 'measuredFrom', 'measuredUntil'];
  const numericId = (v) => (/^\d{1,15}$/.test(String(v)) ? Number(v) : null);
  // WP1.2 (IDA-03-002): rào chắn "kết quả cũ" chỉ dựa trên kết quả STUDY4 QUAN SÁT được — không dựa trên số người dùng
  // tự nhập (manual) hay dữ liệu thử nghiệm, vốn có thể lớn tuỳ ý và chặn vĩnh viễn bài nộp thật.
  const countsForBarrier = (r) => !!r && r.origin !== 'manual' && !r.testData;

  class TrackerError extends Error {
    constructor(code, msg) {
      super(msg || code);
      this.code = code;
    }
  }

  const zeroTime = () => TimeAccumulator.sum([]);

  /** Bộ đệm cho một lô ingest: đọc từ DB một lần, ghi lại trong MỘT transaction. */
  class Batch {
    constructor(tracker, meta) {
      this.t = tracker;
      this.meta = meta;
      this.sessions = new Map();
      this.results = new Map();
      this.events = [];
      this.extraOps = [];
      this.touchedSessions = new Set();
      this.touchedResults = new Set();
      this.seenEventIds = new Set();
      this.derived = [];
      this.metaDirty = false;
    }
    async session(id) {
      if (!id) return null;
      if (!this.sessions.has(id)) {
        const s = await this.t.db.get('sessions', id);
        if (!s) return null;
        this.sessions.set(id, s);
      }
      return this.sessions.get(id);
    }
    touch(s) {
      s.updatedAt = this.t.now();
      this.sessions.set(s.sessionId, s);
      this.touchedSessions.add(s.sessionId);
    }
    async sessionsByTestId(testId) {
      const fromDb = await this.t.db.getAllByIndex('sessions', 'byTestId', String(testId));
      for (const s of fromDb) if (!this.sessions.has(s.sessionId)) this.sessions.set(s.sessionId, s);
      return [...this.sessions.values()].filter((s) => s.testId === String(testId));
    }
    async result(id) {
      if (!this.results.has(id)) {
        const r = await this.t.db.get('results', id);
        if (!r) return null;
        this.results.set(id, r);
      }
      return this.results.get(id);
    }
    /** resultId dạng số lớn nhất LAC đã biết (dùng làm rào chắn "kết quả cũ"; chỉ là heuristic, chưa xác minh với STUDY4). */
    async maxKnownResultNum(exceptId) {
      if (this._maxNum === undefined) {
        let m = null;
        for (const r of await this.t.db.getAll('results')) {
          if (!countsForBarrier(r)) continue;
          const n = numericId(r.resultId);
          if (n != null && (m == null || n > m)) m = n;
        }
        this._maxNum = m;
      }
      let m = this._maxNum;
      for (const r of this.results.values()) {
        if (!r || r.resultId === exceptId || !countsForBarrier(r)) continue;
        const n = numericId(r.resultId);
        if (n != null && (m == null || n > m)) m = n;
      }
      return m;
    }

    putResult(r) {
      r.updatedAt = this.t.now();
      this.results.set(r.resultId, r);
      this.touchedResults.add(r.resultId);
    }
    mapInstance(instanceId, sessionId, ts) {
      if (!instanceId) return;
      this.meta.instanceMap[instanceId] = { sessionId, at: ts };
      this.metaDirty = true;
    }
    lookupInstance(instanceId) {
      return instanceId ? this.meta.instanceMap[instanceId] || null : null;
    }
  }

  class SessionTracker {
    constructor({ db, queue, now, selectorVersion, knownTestDataResultIds } = {}) {
      this.db = db;
      this.queue = queue;
      this.now = now || (() => Date.now());
      this.selectorVersion = selectorVersion || null;
      this.knownTestData = new Set((knownTestDataResultIds || C.KNOWN_TEST_DATA_RESULT_IDS).map(String));
      this.rules = RULES;
    }

    // ------------------------------------------------------------------ batch infra
    async _begin() {
      const m = (await this.db.get('meta', 'tracker')) || { key: 'tracker', globalSeq: 0, instanceMap: {}, personalSessionId: null };
      m.instanceMap = m.instanceMap || {};
      return new Batch(this, m);
    }

    async _commit(b) {
      const ops = [];
      for (const id of b.touchedSessions) {
        const s = b.sessions.get(id);
        s.time = TimeAccumulator.sum(Object.values(s.instances || {}).map((i) => i.time));
        ops.push({ store: 'sessions', type: 'put', value: s });
      }
      for (const id of b.touchedResults) ops.push({ store: 'results', type: 'put', value: b.results.get(id) });
      for (const e of b.events) ops.push({ store: 'events', type: 'add', value: e });
      ops.push(...b.extraOps);
      if (b.metaDirty || b.events.length) ops.push({ store: 'meta', type: 'put', value: b.meta });
      await this.db.write(ops);
    }

    _append(b, s, raw, source) {
      if (raw.payload && raw.payload.time && typeof raw.payload.time === 'object') {
        // Khoảng thời gian chi tiết chỉ lưu ở instance của phiên, không nhân bản vào từng event.
        raw = { ...raw, payload: { ...raw.payload, time: TimeAccumulator.withoutIntervals(raw.payload.time) } };
      }
      const rec = this.queue.build(raw, {
        sessionId: s.sessionId,
        sequence: s.nextSequence++,
        globalSeq: ++b.meta.globalSeq,
        testData: !!s.testData,
        source,
        selectorVersion: this.selectorVersion,
      });
      s.eventCount = (s.eventCount || 0) + 1;
      b.events.push(rec);
      b.touch(s);
      return rec;
    }

    _derive(b, s, eventType, payload, { ts, resultId } = {}) {
      const rec = this._append(
        b,
        s,
        {
          eventId: U.uuid(),
          eventType,
          ts: ts != null ? ts : this.now(),
          testId: s.testId,
          resultId: resultId !== undefined ? resultId : s.resultId || null,
          payload: payload || {},
        },
        'background'
      );
      b.derived.push({ eventType, sessionId: s.sessionId, eventId: rec.eventId });
      return rec;
    }

    _newSession(b, kind, f, ts) {
      const s = {
        sessionId: U.uuid(),
        kind,
        schemaVersion: C.SCHEMA_VERSION,
        selectorVersion: this.selectorVersion,
        createdAt: ts,
        updatedAt: ts,
        startedAt: ts,
        lastSeenAt: ts,
        endedAt: null,
        endReason: null,
        status: ST.ACTIVE,
        startKind: f.startKind || C.StartKind.NEW,
        testId: f.testId != null ? String(f.testId) : null,
        testTitle: f.testTitle || null,
        mode: f.mode || null,
        layout: f.layout || '',
        partIds: f.partIds || [],
        examKey: f.examKey || null,
        timeLimitMin: f.timeLimitMin != null ? f.timeLimitMin : null,
        trackingLevel: f.trackingLevel || 'full',
        examStarted: f.examStarted !== undefined ? f.examStarted : null,
        instances: {},
        tabIds: [],
        lastTabId: null,
        reloadCount: 0,
        concurrentWith: [],
        linkCandidates: [],
        study4RestoreUsed: false,
        progress: {
          totalQuestions: null,
          answeredCount: null,
          markedCount: null,
          fieldStatus: { totalQuestions: 'missing', answeredCount: 'missing', markedCount: 'missing' },
        },
        markedQuestions: {},
        currentPart: null,
        partsVisited: [],
        submit: { intents: [], confirmedAt: null },
        resultId: f.resultId != null ? String(f.resultId) : null,
        resultSummary: null,
        linkedExamSessionId: f.linkedExamSessionId || null,
        reviewPages: [],
        testData: false,
        testDataReason: null,
        time: zeroTime(),
        nextSequence: 1,
        eventCount: 0,
      };
      b.sessions.set(s.sessionId, s);
      b.touch(s);
      return s;
    }

    _touchInstance(b, s, raw, ctx) {
      const iid = raw.instanceId;
      const tabId = ctx.tabId != null ? ctx.tabId : raw.tabId != null ? raw.tabId : null;
      if (iid) {
        const inst = (s.instances[iid] = s.instances[iid] || {
          instanceId: iid,
          tabId,
          navType: (raw.payload && raw.payload.navType) || null,
          startedAt: raw.ts,
          lastSeenAt: raw.ts,
          endedAt: null,
          time: null,
        });
        if (tabId != null) inst.tabId = tabId;
        inst.lastSeenAt = Math.max(inst.lastSeenAt || 0, raw.ts);
        if (raw.payload && raw.payload.time && typeof raw.payload.time === 'object') inst.time = SessionTracker.cleanTime(raw.payload.time);
      }
      if (tabId != null) {
        if (!s.tabIds.includes(tabId)) s.tabIds.push(tabId);
        s.lastTabId = tabId;
      }
      // v0.2.0: phân loại tương thích (loại đề / layout / mức hỗ trợ) do content script gửi kèm PAGE_ENTERED.
      const comp = raw.payload && raw.payload.detection && raw.payload.detection.compat;
      if (comp) {
        const c = SessionTracker.cleanCompat(comp);
        if (c) s.compat = c;
      }
      s.lastSeenAt = Math.max(s.lastSeenAt || 0, raw.ts);
      b.touch(s);
    }

    _progress(s, p) {
      if (!p) return;
      for (const k of ['totalQuestions', 'answeredCount', 'markedCount']) {
        if (p[k] === undefined) continue;
        const v = Number.isFinite(p[k]) ? p[k] : null;
        s.progress[k] = v;
        s.progress.fieldStatus[k] = v == null ? 'missing' : 'verified';
      }
    }

    _testDataFor(resultId) {
      return resultId != null && this.knownTestData.has(String(resultId));
    }

    _interrupt(b, s, reason, ts) {
      // Mất tín hiệu: thời điểm kết thúc là tín hiệu CUỐI CÙNG, không phải lúc phát hiện (không cộng thêm thời gian ảo).
      if (reason === 'stale' || reason === 'submit_unconfirmed') ts = Math.min(ts, s.lastSeenAt || ts);
      if (s.kind === SK.EXAM && (s.status === ST.ACTIVE || s.status === ST.SUBMIT_PENDING)) {
        for (const it of s.submit.intents) {
          if ([SO.PENDING, SO.DIALOG_OPEN, SO.NAVIGATED].includes(it.outcome)) it.outcome = SO.UNRESOLVED;
        }
        s.status = ST.INTERRUPTED;
        s.endReason = reason;
        s.endedAt = ts;
        b.touch(s);
        this._derive(b, s, ET.SESSION_INTERRUPTED, { reason, progress: s.progress }, { ts });
      } else if (s.kind !== SK.EXAM && s.status === ST.ACTIVE) {
        s.status = ST.ENDED;
        s.endReason = reason;
        s.endedAt = ts;
        b.touch(s);
      }
    }

    _hasOtherLiveInstance(s, exceptId, ts) {
      return Object.values(s.instances || {}).some(
        (i) => i.instanceId !== exceptId && !i.endedAt && ts - (i.lastSeenAt || 0) < this.rules.liveInstanceMs
      );
    }

    _latestIntent(s) {
      const arr = (s.submit && s.submit.intents) || [];
      return arr.length ? arr[arr.length - 1] : null;
    }

    // ------------------------------------------------------------------ ingest
    /**
     * Nhận một lô event thô từ content script (hoặc outbox). Idempotent theo eventId.
     * @returns {{accepted:string[], duplicates:string[], rejected:{eventId,reason}[], derived:object[], instances:object}}
     */
    async ingest(rawEvents, ctx = {}) {
      const b = await this._begin();
      const out = { accepted: [], duplicates: [], rejected: [], derived: [], instances: {} };
      for (const raw of SessionTracker.orderEvents(rawEvents || [])) {
        try {
          SessionTracker.validateRaw(raw);
          if (raw.eventType === ET.HEARTBEAT) {
            await this._heartbeat(b, raw, ctx);
            out.accepted.push(raw.eventId);
            continue;
          }
          if (b.seenEventIds.has(raw.eventId) || (await this.queue.has(raw.eventId))) {
            out.duplicates.push(raw.eventId);
            continue;
          }
          b.seenEventIds.add(raw.eventId);
          await this._handle(b, raw, ctx);
          out.accepted.push(raw.eventId);
        } catch (e) {
          out.rejected.push({ eventId: raw && raw.eventId, reason: e.code || e.message });
        }
      }
      await this._commit(b);
      out.derived = b.derived.map(({ eventType, sessionId }) => ({ eventType, sessionId }));
      for (const raw of rawEvents || []) {
        const m = raw && b.lookupInstance(raw.instanceId);
        if (m && !out.instances[raw.instanceId]) {
          const s = b.sessions.get(m.sessionId);
          out.instances[raw.instanceId] = s ? { sessionId: s.sessionId, kind: s.kind, status: s.status } : { sessionId: m.sessionId };
        }
      }
      return out;
    }

    static orderEvents(list) {
      const groups = new Map();
      for (const e of list) {
        const k = (e && e.instanceId) || '_';
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(e);
      }
      const out = [];
      for (const g of groups.values()) out.push(...g.sort((a, b) => (a.localSeq || 0) - (b.localSeq || 0)));
      return out;
    }

    /** Chuẩn hoá snapshot thời gian từ content script: chỉ giữ số hữu hạn ≥ 0 và khoảng hợp lệ (tối đa 400 khoảng). */
    /** Tiêu đề mục kiến thức: trường chính theo loại (v0.2.0 thêm paraphrase / lỗi sai / ghi chú cá nhân). */
    static knowledgeTitle(item, fields) {
      const f = fields || {};
      const firstLine = (v) => String(v || '').split('\n')[0].trim().slice(0, 80);
      return String(item.title || f.term || f.phrase || f.point || f.original || f.category || firstLine(f.content) || firstLine(f.description) || '')
        .trim()
        .slice(0, 200);
    }

    static knowledgeKey(type, title) {
      const t = String(title || '')
        .toLocaleLowerCase('vi')
        .normalize('NFC')
        .replace(/\s+/g, ' ')
        .replace(/[\s.,;:!?…]+$/u, '')
        .trim();
      return t ? type + '|' + t : null;
    }

    /** Chỉ nhận giá trị thuộc enum đã biết; sai/thiếu → null (không lưu). */
    static cleanCompat(c) {
      const Cp = Compatibility;
      if (!Cp || !c || typeof c !== 'object') return null;
      const inEnum = (v, E) => Object.values(E).includes(v);
      if (!inEnum(c.examFamily, Cp.ExamFamily) || !inEnum(c.layoutFamily, Cp.LayoutFamily) || !inEnum(c.supportLevel, Cp.SupportLevel)) return null;
      const section = ['LISTENING', 'READING', 'WRITING', 'SPEAKING'].includes(c.section) ? c.section : null;
      return { examFamily: c.examFamily, section, layoutFamily: c.layoutFamily, supportLevel: c.supportLevel, source: 'detection' };
    }

    static cleanTime(t) {
      const out = {};
      for (const [k, v] of Object.entries(t)) {
        if (k === 'focusIntervals' || k === 'visibleIntervals') {
          out[k] = (Array.isArray(v) ? v : [])
            .filter((iv) => Array.isArray(iv) && iv.length === 2 && Number.isFinite(iv[0]) && Number.isFinite(iv[1]) && iv[1] >= iv[0] && iv[0] >= 0)
            .slice(-400)
            .map((iv) => [Math.round(iv[0]), Math.round(iv[1])]);
        } else if (k === 'perPartVisibleMs') {
          out[k] = {};
          if (v && typeof v === 'object') for (const [pk, pv] of Object.entries(v).slice(0, 20)) if (Number.isFinite(pv) && pv >= 0) out[k][String(pk).slice(0, 40)] = Math.round(pv);
        } else if (k === 'params') {
          out[k] = {};
          if (v && typeof v === 'object') for (const pk of ['interactionWindowMs', 'quietGraceMs', 'maxGapMs']) if (Number.isFinite(v[pk])) out[k][pk] = v[pk];
        } else if (k === 'isEstimate' || k === 'intervalsApproximate') {
          out[k] = v === true;
        } else if (TIME_NUMERIC_KEYS.includes(k) && Number.isFinite(v) && v >= 0) {
          out[k] = Math.round(v);
        }
      }
      return out;
    }

    /**
     * Trạng thái tín hiệu của phiên (v0.1.1) — tính khi đọc, không lưu:
     * ACTIVE (tín hiệu ≤ 90 giây) · UNKNOWN (tín hiệu chậm, chưa đủ để kết luận) · STALE (mất tín hiệu) ·
     * PAUSED (người dùng tạm dừng theo dõi) · INTERRUPTED (rời trang/đóng tab/gián đoạn) · COMPLETED (đã nộp).
     */
    static liveness(s, now, { trackingPaused = false } = {}) {
      if (!s || s.kind === SK.PERSONAL) return null;
      if (s.status === ST.COMPLETED) return 'COMPLETED';
      if (s.status === ST.INTERRUPTED || s.status === ST.ENDED) {
        if (s.endReason === 'stale' || s.endReason === 'submit_unconfirmed') return 'STALE';
        if (s.endReason === 'tracking_paused') return 'PAUSED';
        return 'INTERRUPTED';
      }
      if (s.status === ST.ACTIVE || s.status === ST.SUBMIT_PENDING) {
        if (trackingPaused) return 'PAUSED';
        const age = now - (s.lastSeenAt || 0);
        if (age <= RULES.heartbeatFreshMs) return 'ACTIVE';
        if (age <= (s.status === ST.SUBMIT_PENDING ? RULES.submitPendingTimeoutMs : RULES.staleActiveMs)) return 'UNKNOWN';
        return 'STALE';
      }
      return 'UNKNOWN';
    }

    static validateRaw(raw) {
      if (!raw || typeof raw !== 'object') throw new TrackerError('invalid_event');
      if (!U.isUuid(raw.eventId)) throw new TrackerError('invalid_event_id');
      if (!Object.values(ET).includes(raw.eventType)) throw new TrackerError('unknown_event_type');
      if (!Number.isFinite(raw.ts)) throw new TrackerError('invalid_ts');
      if (raw.payload != null && typeof raw.payload !== 'object') throw new TrackerError('invalid_payload');
    }

    async _heartbeat(b, raw, ctx) {
      const m = b.lookupInstance(raw.instanceId);
      if (!m) return;
      const s = await b.session(m.sessionId);
      if (!s) return;
      const inst = s.instances[raw.instanceId];
      if (inst && inst.endedAt) return; // instance đã rời trang
      this._touchInstance(b, s, raw, ctx);
      this._progress(s, raw.payload);
      if (raw.payload && raw.payload.partLabel) s.currentPart = raw.payload.partLabel;
      if (s.status === ST.INTERRUPTED && s.endReason === 'stale') {
        s.status = ST.ACTIVE;
        s.endReason = null;
        s.endedAt = null;
        this._derive(b, s, ET.SESSION_RESUMED, { resumeReason: 'heartbeat_after_stale' }, { ts: raw.ts });
      } else if (s.kind !== SK.EXAM && s.status === ST.ENDED && s.endReason === 'stale') {
        s.status = ST.ACTIVE;
        s.endReason = null;
        s.endedAt = null;
      }
    }

    async _handle(b, raw, ctx) {
      if (raw.eventType === ET.PAGE_ENTERED) return this._pageEntered(b, raw, ctx);
      const m = b.lookupInstance(raw.instanceId);
      if (!m) throw new TrackerError('unknown_instance');
      const s = await b.session(m.sessionId);
      if (!s) throw new TrackerError('unknown_session');
      const p = raw.payload || {};
      this._touchInstance(b, s, raw, ctx);

      switch (raw.eventType) {
        case ET.PART_CHANGED:
          s.currentPart = p.toPart || null;
          if (p.toPart && !s.partsVisited.includes(p.toPart)) s.partsVisited.push(p.toPart);
          break;
        case ET.QUESTION_ANSWERED:
        case ET.PROGRESS_RECOUNTED:
          this._progress(s, p);
          break;
        case ET.QUESTION_MARKED:
        case ET.QUESTION_UNMARKED:
          if (p.qid) {
            if (raw.eventType === ET.QUESTION_MARKED)
              s.markedQuestions[p.qid] = { qid: p.qid, questionNumber: p.questionNumber != null ? p.questionNumber : null, partLabel: p.partLabel || null, markedAt: raw.ts };
            else delete s.markedQuestions[p.qid];
          }
          this._progress(s, { markedCount: Number.isFinite(p.markedCount) ? p.markedCount : Object.keys(s.markedQuestions).length });
          break;
        case ET.STUDY4_RESTORE_CLICKED: {
          s.study4RestoreUsed = true;
          const same = (await b.sessionsByTestId(s.testId)).filter(
            (o) => o.sessionId !== s.sessionId && o.kind === SK.EXAM && o.examKey === s.examKey && o.status === ST.INTERRUPTED
          );
          for (const o of same) {
            if (!s.linkCandidates.some((l) => l.sessionId === o.sessionId)) s.linkCandidates.push({ sessionId: o.sessionId, reason: 'study4_restore' });
          }
          break;
        }
        case ET.SUBMIT_INTENT:
          if (s.kind === SK.EXAM && s.status !== ST.COMPLETED) {
            s.submit.intents.push({ intentId: p.intentId || raw.eventId, eventId: raw.eventId, at: raw.ts, outcome: SO.PENDING, answeredCount: p.answeredCount != null ? p.answeredCount : null });
            if (s.submit.intents.length > 20) s.submit.intents.shift();
            s.status = ST.SUBMIT_PENDING;
          }
          break;
        case ET.SUBMIT_DIALOG_OPENED:
        case ET.SUBMIT_CANCELED:
        case ET.SUBMIT_NAVIGATION: {
          const it = s.submit.intents.find((x) => x.intentId === p.intentId) || this._latestIntent(s);
          if (it && it.outcome !== SO.CONFIRMED) {
            it.outcome = raw.eventType === ET.SUBMIT_DIALOG_OPENED ? SO.DIALOG_OPEN : raw.eventType === ET.SUBMIT_CANCELED ? SO.CANCELED : SO.NAVIGATED;
            it.updatedAt = raw.ts;
            if (raw.eventType === ET.SUBMIT_CANCELED && s.status === ST.SUBMIT_PENDING) s.status = ST.ACTIVE;
            if (raw.eventType !== ET.SUBMIT_CANCELED && (s.resultCandidates || []).length) {
              this._append(b, s, raw, ctx.source || 'content');
              await this._lateReconcile(b, s, it, raw.ts);
              return;
            }
          }
          break;
        }
        case ET.PAGE_LEFT: {
          const inst = s.instances[raw.instanceId];
          if (inst) inst.endedAt = raw.ts;
          if (!this._hasOtherLiveInstance(s, raw.instanceId, raw.ts)) {
            const why = p.reason === 'tracking_paused' || p.reason === 'consent_withdrawn' ? 'tracking_paused' : p.persisted ? 'page_left_bfcache' : 'page_left';
            if (s.kind === SK.EXAM && s.status === ST.ACTIVE) {
              this._append(b, s, raw, ctx.source || 'content');
              this._interrupt(b, s, why, raw.ts);
              return;
            }
            if (s.kind !== SK.EXAM && s.status === ST.ACTIVE) this._interrupt(b, s, why === 'page_left_bfcache' ? 'page_left' : why, raw.ts);
          }
          break;
        }
        default:
          break;
      }
      this._append(b, s, raw, ctx.source || 'content');
    }

    // ------------------------------------------------------------------ page entry
    async _pageEntered(b, raw, ctx) {
      const existing = b.lookupInstance(raw.instanceId);
      if (existing) return this._reenterInstance(b, raw, ctx, existing);
      switch (raw.pageType) {
        case PT.EXAM_PRACTICE:
        case PT.EXAM_FULL:
          return this._enterExam(b, raw, ctx);
        case PT.EXAM_V2:
          return this._enterVisit(b, raw, ctx);
        case PT.RESULT:
          return this._enterResultOrReview(b, raw, ctx, 'RESULT');
        case PT.REVIEW:
          return this._enterResultOrReview(b, raw, ctx, 'REVIEW');
        default:
          throw new TrackerError('unsupported_page_type');
      }
    }

    /** Cùng instance quay lại (bfcache pageshow persisted). */
    async _reenterInstance(b, raw, ctx, mapping) {
      const s = await b.session(mapping.sessionId);
      if (!s) throw new TrackerError('unknown_session');
      if (s.kind === SK.EXAM && s.status === ST.COMPLETED) {
        // Không bao giờ tiếp tục phiên đã hoàn thành → phiên mới, chỉ ghi ứng viên liên kết.
        const ns = this._newExamSession(b, raw, ctx, C.StartKind.BFCACHE);
        ns.linkCandidates.push({ sessionId: s.sessionId, reason: 'bfcache_after_completion' });
        delete s.instances[raw.instanceId];
        b.touch(s);
        b.mapInstance(raw.instanceId, ns.sessionId, raw.ts);
        this._touchInstance(b, ns, raw, ctx);
        this._progress(ns, raw.payload && raw.payload.detection);
        this._append(b, ns, raw, ctx.source || 'content');
        this._derive(b, ns, ET.SESSION_STARTED, { startKind: ns.startKind, linkCandidates: ns.linkCandidates }, { ts: raw.ts });
        return;
      }
      const prev = s.status;
      const inst = s.instances[raw.instanceId];
      if (inst) inst.endedAt = null;
      if (s.status !== ST.COMPLETED) {
        if (s.status === ST.SUBMIT_PENDING) {
          for (const it of s.submit.intents) if (it.outcome !== SO.CONFIRMED && it.outcome !== SO.CANCELED) it.outcome = SO.UNRESOLVED;
        }
        s.status = ST.ACTIVE;
        s.endReason = null;
        s.endedAt = null;
      }
      this._touchInstance(b, s, raw, ctx);
      this._progress(s, raw.payload && raw.payload.detection);
      this._append(b, s, raw, ctx.source || 'content');
      this._derive(b, s, ET.SESSION_RESUMED, { startKind: C.StartKind.BFCACHE, previousStatus: prev }, { ts: raw.ts });
    }

    _examFields(raw) {
      const d = (raw.payload && raw.payload.detection) || {};
      const partIds = (d.partIds || []).map(String).sort((x, y) => Number(x) - Number(y));
      const layout = d.layout || '';
      const mode = d.mode || null;
      const testId = String(raw.testId);
      return {
        testId,
        mode,
        layout,
        partIds,
        examKey: [testId, mode || '?', partIds.join(',') || 'all', layout || 'default'].join('|'),
        testTitle: d.testTitle || null,
        timeLimitMin: Number.isFinite(d.timeLimitMin) ? d.timeLimitMin : null,
        answeredAtLoad: Number.isFinite(d.answeredCount) ? d.answeredCount : null,
      };
    }

    _newExamSession(b, raw, ctx, startKind) {
      const f = this._examFields(raw);
      return this._newSession(b, SK.EXAM, { ...f, startKind, examStarted: true }, raw.ts);
    }

    async _enterExam(b, raw, ctx) {
      if (raw.testId == null) throw new TrackerError('missing_test_id');
      const f = this._examFields(raw);
      const navType = raw.payload && raw.payload.navType;
      const tabId = ctx.tabId != null ? ctx.tabId : raw.tabId != null ? raw.tabId : null;
      const sameTest = await b.sessionsByTestId(f.testId);
      const open = sameTest.filter((s) => s.kind === SK.EXAM && s.examKey === f.examKey && s.status !== ST.COMPLETED);

      let s = null;
      let startKind = null;
      if (tabId != null && (navType === 'reload' || navType === 'back_forward')) {
        s =
          open
            .filter((x) => x.lastTabId === tabId && raw.ts - x.lastSeenAt < this.rules.reloadResumeWindowMs)
            .sort((x, y) => y.lastSeenAt - x.lastSeenAt)[0] || null;
        if (s) startKind = navType === 'reload' ? C.StartKind.RELOAD : C.StartKind.BACK_FORWARD;
      }

      if (s) {
        const prev = s.status;
        if (s.status === ST.SUBMIT_PENDING) {
          for (const it of s.submit.intents) if (![SO.CONFIRMED, SO.CANCELED].includes(it.outcome)) it.outcome = SO.UNRESOLVED;
        }
        s.status = ST.ACTIVE;
        s.endReason = null;
        s.endedAt = null;
        if (startKind === C.StartKind.RELOAD) s.reloadCount++;
        b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
        this._touchInstance(b, s, raw, ctx);
        this._progress(s, raw.payload.detection);
        this._append(b, s, raw, ctx.source || 'content');
        this._derive(b, s, ET.SESSION_RESUMED, { startKind, previousStatus: prev, answeredAtLoad: f.answeredAtLoad }, { ts: raw.ts });
        return;
      }

      startKind = f.answeredAtLoad > 0 ? C.StartKind.RESTORED_STATE : C.StartKind.NEW;
      // Phiên đang mở ở CÙNG tab bị thay thế bởi một lần điều hướng mới → gián đoạn (không gộp).
      for (const o of open) {
        // WP1.2 (IDA-03-005): gồm cả SUBMIT_PENDING — không để hai phiên mở cùng lúc trên một tab.
        if (tabId != null && o.lastTabId === tabId && (o.status === ST.ACTIVE || o.status === ST.SUBMIT_PENDING)) this._interrupt(b, o, 'superseded_same_tab', raw.ts);
      }
      s = this._newExamSession(b, raw, ctx, startKind);
      if (f.answeredAtLoad > 0) {
        s.linkCandidates = open.map((o) => ({ sessionId: o.sessionId, reason: 'restored_answers' }));
      }
      for (const o of open) {
        const live = [ST.ACTIVE, ST.SUBMIT_PENDING].includes(o.status) && raw.ts - o.lastSeenAt < this.rules.liveInstanceMs;
        if (live && (tabId == null || o.lastTabId !== tabId)) {
          s.concurrentWith.push(o.sessionId);
          if (!o.concurrentWith.includes(s.sessionId)) o.concurrentWith.push(s.sessionId);
          b.touch(o);
        }
      }
      b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
      this._touchInstance(b, s, raw, ctx);
      this._progress(s, raw.payload.detection);
      if (raw.payload.detection && raw.payload.detection.partLabel) s.currentPart = raw.payload.detection.partLabel;
      this._append(b, s, raw, ctx.source || 'content');
      this._derive(
        b,
        s,
        ET.SESSION_STARTED,
        {
          startKind,
          mode: s.mode,
          layout: s.layout,
          partIds: s.partIds,
          concurrentWith: s.concurrentWith,
          linkCandidates: s.linkCandidates,
          answeredAtLoad: f.answeredAtLoad,
        },
        { ts: raw.ts }
      );
    }

    async _enterVisit(b, raw, ctx) {
      const tabId = ctx.tabId != null ? ctx.tabId : raw.tabId != null ? raw.tabId : null;
      const navType = raw.payload && raw.payload.navType;
      const d = (raw.payload && raw.payload.detection) || {};
      let s = null;
      if (tabId != null && raw.testId != null && (navType === 'reload' || navType === 'back_forward')) {
        s =
          (await b.sessionsByTestId(raw.testId)).filter(
            (x) => x.kind === SK.VISIT && x.lastTabId === tabId && raw.ts - x.lastSeenAt < this.rules.reloadResumeWindowMs
          )[0] || null;
      }
      if (s) {
        s.status = ST.ACTIVE;
        s.endReason = null;
        b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
        this._touchInstance(b, s, raw, ctx);
        this._append(b, s, raw, ctx.source || 'content');
        this._derive(b, s, ET.SESSION_RESUMED, { startKind: C.StartKind.RELOAD }, { ts: raw.ts });
        return;
      }
      s = this._newSession(
        b,
        SK.VISIT,
        {
          testId: raw.testId,
          testTitle: d.testTitle,
          mode: d.mode,
          layout: d.layout || 'toeic-v2',
          partIds: d.partIds || [],
          trackingLevel: 'time_only',
          examStarted: null, // layout toeic-v2: không giả định đã bắt đầu thi
        },
        raw.ts
      );
      b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
      this._touchInstance(b, s, raw, ctx);
      this._append(b, s, raw, ctx.source || 'content');
      this._derive(b, s, ET.SESSION_STARTED, { startKind: C.StartKind.NEW, trackingLevel: 'time_only', examStarted: null }, { ts: raw.ts });
    }

    async _reviewSession(b, raw, ctx, resultId, page) {
      const tabId = ctx.tabId != null ? ctx.tabId : raw.tabId != null ? raw.tabId : null;
      const navType = raw.payload && raw.payload.navType;
      let s = null;
      if (tabId != null) {
        const cands = (await b.sessionsByTestId(raw.testId)).filter((x) => x.kind === SK.REVIEW && x.resultId === resultId && x.lastTabId === tabId);
        s =
          cands
            .filter((x) => {
              const age = raw.ts - x.lastSeenAt;
              return navType === 'reload' || navType === 'back_forward' ? age < this.rules.reloadResumeWindowMs : age < this.rules.reviewContinueWindowMs;
            })
            .sort((x, y) => y.lastSeenAt - x.lastSeenAt)[0] || null;
      }
      const d = (raw.payload && raw.payload.detection) || {};
      if (s) {
        const prev = s.status;
        s.status = ST.ACTIVE;
        s.endReason = null;
        s.endedAt = null;
        if (!s.reviewPages.includes(page)) s.reviewPages.push(page);
        b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
        this._touchInstance(b, s, raw, ctx);
        this._append(b, s, raw, ctx.source || 'content');
        this._derive(b, s, ET.SESSION_RESUMED, { startKind: navType === 'reload' ? C.StartKind.RELOAD : 'CONTINUE', previousStatus: prev, page }, { ts: raw.ts });
        return { s, resumed: true };
      }
      s = this._newSession(b, SK.REVIEW, { testId: raw.testId, testTitle: d.testTitle, mode: d.mode || null, resultId }, raw.ts);
      s.reviewPages.push(page);
      if (this._testDataFor(resultId)) {
        s.testData = true; // gắn cờ TRƯỚC khi ghi event để event cũng mang testData
        s.testDataReason = 'phase1_survey_result';
      }
      b.mapInstance(raw.instanceId, s.sessionId, raw.ts);
      this._touchInstance(b, s, raw, ctx);
      this._append(b, s, raw, ctx.source || 'content');
      return { s, resumed: false };
    }

    /**
     * Ghép trang kết quả với phiên làm bài (v0.1.1).
     * Trả về:
     *   null                                   → không có phiên nào liên quan
     *   { decision: 'confirm', ... }           → đủ bằng chứng: EXAM_SUBMITTED + COMPLETED
     *   { decision: 'candidate', reason, ... } → MƠ HỒ: chỉ ghi ứng viên, KHÔNG đổi trạng thái phiên
     * Bằng chứng hoàn thành bắt buộc gồm: ý định nộp còn hiệu lực (navigated/dialog_open/pending, KHÔNG phải
     * canceled/unresolved) trong intentMatchWindowMs + tín hiệu điều hướng (cùng tab / referrer là trang đề).
     * Cùng tab + cùng testId KHÔNG đủ. Mọi kết quả có resultId nhỏ hơn resultId lớn nhất đã biết bị coi là kết quả cũ.
     */
    matchResult(entry, examSessions, tabId, { maxKnownResultNum = null } = {}) {
      const navType = entry.navType;
      if (navType && navType !== 'navigate' && navType !== 'unknown') return null; // reload/back-forward không phải bằng chứng nộp mới
      const num = numericId(entry.resultId);
      const olderThanKnown = num != null && maxKnownResultNum != null && num < maxKnownResultNum;
      let best = null;
      for (const s of examSessions) {
        if (s.kind !== SK.EXAM || s.status === ST.COMPLETED || s.resultId) continue;
        if (String(s.testId) !== String(entry.testId)) continue;
        if (entry.ts - s.lastSeenAt > this.rules.resultMatchWindowMs) continue;
        if (entry.modeHint && s.mode && entry.modeHint !== s.mode) continue;
        const sameTab = tabId != null && s.lastTabId === tabId;
        const referrer = entry.referrerFromExam === true;
        if (!sameTab && !referrer) continue;
        const it = this._latestIntent(s);
        const itAt = it ? Math.max(it.at || 0, it.updatedAt || 0) : null;
        const recentIntent = it && entry.ts >= it.at && entry.ts - itAt <= this.rules.intentMatchWindowMs ? it : null;
        const matchedBy = [];
        if (recentIntent) matchedBy.push('submit_intent:' + recentIntent.outcome);
        if (sameTab) matchedBy.push('same_tab');
        if (referrer) matchedBy.push('referrer_exam_page');

        const need = recentIntent ? INTENT_EVIDENCE[recentIntent.outcome] : null;
        const evidenceOk = need === 'tab_or_referrer' ? sameTab || referrer : need === 'tab_and_referrer' ? sameTab && referrer : false;
        let decision = 'candidate';
        let reason = null;
        if (olderThanKnown) {
          // WP1.2 (IDA-03-002): bằng chứng nộp mạnh nhưng resultId nhỏ hơn mốc đã biết → không tự xác nhận, nhưng vẫn
          // ghi thành ứng viên để người dùng xác nhận (trước đây bị bỏ qua im lặng, phiên kẹt SUBMIT_PENDING).
          decision = evidenceOk ? 'candidate' : null;
          reason = 'result_id_older_than_known';
        } else if (evidenceOk) {
          decision = 'confirm';
        } else if (!recentIntent) {
          reason = it ? 'submit_intent_expired' : this._mayBeTimeoutSubmit(s, entry.ts) ? 'possible_timeout_autosubmit' : 'no_submit_intent';
        } else if (recentIntent.outcome === SO.CANCELED) {
          reason = 'submit_intent_canceled';
        } else if (recentIntent.outcome === SO.UNRESOLVED) {
          reason = 'submit_intent_unresolved';
        } else {
          reason = 'weak_navigation_evidence';
        }
        if (!decision) continue;
        const score = (decision === 'confirm' ? 100 : 0) + (recentIntent && recentIntent.outcome === SO.NAVIGATED ? 4 : 0) + (sameTab ? 2 : 0) + (referrer ? 1 : 0);
        const confidence = decision === 'confirm' ? (recentIntent.outcome === SO.NAVIGATED || (sameTab && referrer) ? 'high' : 'medium') : 'low';
        const cand = { decision, session: s, intent: recentIntent, score, matchedBy, confidence, reason, tieBreak: s.lastSeenAt };
        if (!best || cand.score > best.score || (cand.score === best.score && cand.tieBreak > best.tieBreak)) best = cand;
      }
      if (!best && olderThanKnown) return { decision: null, reason: 'result_id_older_than_known' };
      return best;
    }

    /** Có thể STUDY4 tự nộp khi hết giờ (CHƯA xác minh hành vi thật) → chỉ dùng làm lý do ứng viên, không bao giờ tự xác nhận. */
    _mayBeTimeoutSubmit(s, ts) {
      if (!Number.isFinite(s.timeLimitMin) || s.timeLimitMin <= 0) return false;
      return ts - s.startedAt >= s.timeLimitMin * 60000 - 60000;
    }

    /** Xác nhận phiên làm bài đã nộp và gắn với kết quả. Dùng chung cho tự động, xác nhận muộn và người dùng xác nhận. */
    _confirmSubmission(b, es, result, { ts, intent, matchedBy, confidence, reviewSessionId, origin, source }) {
      const resultId = result.resultId;
      es.endedAt = es.endedAt || ts; // giữ thời điểm rời trang đề nếu đã có
      es.status = ST.COMPLETED;
      es.resultId = resultId;
      es.endReason = origin === 'user_linked' ? 'user_confirmed_submission' : 'submitted';
      es.submit.confirmedAt = ts;
      es.resultCandidates = (es.resultCandidates || []).filter((c) => c.resultId !== resultId);
      if (intent) intent.outcome = SO.CONFIRMED;
      if (result.summary && result.summaryStatus === 'collected') es.resultSummary = result.summary;
      result.sessionId = es.sessionId;
      result.origin = origin;
      result.candidateSessionIds = [];
      result.linkedAt = this.now();
      if (result.testData) {
        es.testData = true;
        es.testDataReason = es.testDataReason || result.testDataReason || 'phase1_survey_result';
      }
      b.touch(es);
      b.putResult(result);
      const payload = {
        resultId,
        matchedBy,
        confidence,
        submitIntentEventId: intent ? intent.eventId : null,
        intentObserved: !!intent,
        reviewSessionId: reviewSessionId || null,
        linkSource: source,
      };
      if (source === 'user') return payload;
      this._derive(b, es, ET.EXAM_SUBMITTED, payload, { ts, resultId });
      return payload;
    }

    /** SUBMIT_NAVIGATION/DIALOG đến SAU trang kết quả (race giữa hai trang) → đối soát ứng viên đã ghi. */
    async _lateReconcile(b, s, it, ts) {
      if (s.kind !== SK.EXAM || s.status === ST.COMPLETED || s.resultId || !it) return;
      const need = INTENT_EVIDENCE[it.outcome];
      if (!need) return;
      for (const c of (s.resultCandidates || []).slice().reverse()) {
        if (c.at < it.at || c.at - it.at > this.rules.lateConfirmWindowMs + this.rules.intentMatchWindowMs) continue;
        if (Math.abs(ts - c.at) > this.rules.lateConfirmWindowMs) continue;
        const ok = need === 'tab_or_referrer' ? c.sameTab || c.referrer : c.sameTab && c.referrer;
        if (!ok) continue;
        const result = await b.result(c.resultId);
        if (!result || result.sessionId) continue;
        this._confirmSubmission(b, s, result, {
          ts: c.at,
          intent: it,
          matchedBy: ['submit_intent:' + it.outcome + ':late', ...(c.sameTab ? ['same_tab'] : []), ...(c.referrer ? ['referrer_exam_page'] : [])],
          confidence: 'medium',
          reviewSessionId: c.reviewSessionId,
          origin: 'submitted',
          source: 'late_reconcile',
        });
        for (const rsId of result.reviewSessionIds || []) {
          const rs = await b.session(rsId);
          if (rs) {
            rs.linkedExamSessionId = s.sessionId;
            b.touch(rs);
          }
        }
        return;
      }
    }

    async _enterResultOrReview(b, raw, ctx, page) {
      if (raw.testId == null || raw.resultId == null) throw new TrackerError('missing_result_id');
      const resultId = String(raw.resultId);
      const testId = String(raw.testId);
      const p = raw.payload || {};
      const d = p.detection || {};
      const tabId = ctx.tabId != null ? ctx.tabId : raw.tabId != null ? raw.tabId : null;
      const isTestData = this._testDataFor(resultId);

      const { s: rs } = await this._reviewSession(b, raw, ctx, resultId, page);
      let result = await b.result(resultId);

      if (page === 'RESULT') {
        if (result) {
          this._derive(b, rs, ET.RESULT_VIEWED, { resultId, origin: result.origin, firstSeenAt: result.firstSeenAt }, { ts: raw.ts, resultId });
        } else {
          const examSessions = (await b.sessionsByTestId(testId)).filter((s) => s.kind === SK.EXAM);
          const maxKnownResultNum = await b.maxKnownResultNum(resultId);
          const entry = { testId, resultId, ts: raw.ts, navType: p.navType, referrerFromExam: p.referrerFromExam, modeHint: d.mode || null };
          const match = this.matchResult(entry, examSessions, tabId, { maxKnownResultNum });
          result = this._newResult(resultId, testId, d, raw.ts, 'observed', null);
          if (match && match.decision === 'confirm') {
            this._confirmSubmission(b, match.session, result, {
              ts: raw.ts,
              intent: match.intent,
              matchedBy: match.matchedBy,
              confidence: match.confidence,
              reviewSessionId: rs.sessionId,
              origin: 'submitted',
              source: 'auto',
            });
          } else if (match && match.decision === 'candidate') {
            // MƠ HỒ: chỉ ghi ứng viên để người dùng xác nhận hoặc để đối soát muộn; KHÔNG đổi trạng thái phiên.
            const es = match.session;
            result.candidateSessionIds = [es.sessionId];
            es.resultCandidates = (es.resultCandidates || []).filter((c) => c.resultId !== resultId);
            es.resultCandidates.push({
              resultId,
              at: raw.ts,
              reason: match.reason,
              matchedBy: match.matchedBy,
              sameTab: match.matchedBy.includes('same_tab'),
              referrer: match.matchedBy.includes('referrer_exam_page'),
              reviewSessionId: rs.sessionId,
            });
            if (es.resultCandidates.length > 5) es.resultCandidates.shift();
            b.touch(es);
            this._derive(
              b,
              rs,
              ET.RESULT_OBSERVED,
              { resultId, reason: match.reason, candidateSessionId: es.sessionId, matchedBy: match.matchedBy, needsUserConfirmation: true },
              { ts: raw.ts, resultId }
            );
          } else {
            this._derive(b, rs, ET.RESULT_OBSERVED, { resultId, reason: (match && match.reason) || this._observeReason(p, tabId) }, { ts: raw.ts, resultId });
          }
        }
      } else {
        if (!result) result = this._newResult(resultId, testId, d, raw.ts, 'observed_review', null);
        this._derive(b, rs, ET.REVIEW_STARTED, { resultId, linkedExamSessionId: result.sessionId, hasQuestionStatuses: !!p.questionStatuses }, { ts: raw.ts, resultId });
      }

      rs.linkedExamSessionId = result.sessionId || rs.linkedExamSessionId || null;
      if (!result.reviewSessionIds.includes(rs.sessionId)) {
        result.reviewSessionIds.push(rs.sessionId);
        if (result.reviewSessionIds.length > 30) result.reviewSessionIds.shift();
      }
      if (isTestData || result.testData) this._flagTestData(b, result, [rs], 'phase1_survey_result');
      if (result.sessionId && (isTestData || result.testData)) {
        const es = await b.session(result.sessionId);
        if (es) this._flagTestData(b, result, [es], 'phase1_survey_result');
      }

      if (p.resultSummary && page === 'RESULT') {
        result.summary = p.resultSummary;
        result.summaryStatus = 'collected';
        this._derive(b, rs, ET.RESULT_PARSED, { resultId, summary: p.resultSummary, hasTagStats: !!p.tagStats }, { ts: raw.ts, resultId });
        if (result.sessionId) {
          const es = await b.session(result.sessionId);
          if (es) {
            es.resultSummary = p.resultSummary;
            b.touch(es);
          }
        }
      }
      if (p.tagStats && page === 'RESULT') result.tagStats = p.tagStats;
      if (p.questionStatuses && page === 'REVIEW') {
        result.questionStatuses = p.questionStatuses;
        this._derive(b, rs, ET.REVIEW_STATUS_PARSED, { resultId, counts: p.questionStatuses.counts, total: p.questionStatuses.total }, { ts: raw.ts, resultId });
      }
      b.putResult(result);
    }

    _observeReason(p, tabId) {
      if (p.navType && p.navType !== 'navigate') return 'navigation_' + p.navType;
      if (!p.referrerFromExam && tabId == null) return 'no_tab_no_referrer';
      return 'no_matching_exam_session';
    }

    _newResult(resultId, testId, d, ts, origin, sessionId) {
      const testData = this._testDataFor(resultId);
      return {
        resultId,
        testId,
        testTitle: d.testTitle || null,
        modeHint: d.mode || null,
        origin, // submitted | observed | observed_review | user_linked | imported
        sessionId,
        candidateSessionIds: [],
        reviewSessionIds: [],
        firstSeenAt: ts,
        createdAt: this.now(),
        summary: ResultParser.notCollectedSummary(),
        summaryStatus: 'not_collected',
        tagStats: null,
        questionStatuses: null,
        testData,
        testDataReason: testData ? 'phase1_survey_result' : null,
        schemaVersion: C.SCHEMA_VERSION,
      };
    }

    _flagTestData(b, result, sessions, reason) {
      if (!result.testData) {
        result.testData = true;
        result.testDataReason = reason;
        b.putResult(result);
      }
      for (const s of sessions) {
        if (!s.testData) {
          s.testData = true;
          s.testDataReason = reason;
          b.touch(s);
        }
      }
    }

    // ------------------------------------------------------------------ maintenance
    /** Đánh dấu phiên mất tín hiệu (trình duyệt crash, máy ngủ…). Gọi khi service worker khởi động và định kỳ. */
    async sweep() {
      const now = this.now();
      const b = await this._begin();
      const active = await this.db.getAllByIndex('sessions', 'byStatus', ST.ACTIVE);
      const pending = await this.db.getAllByIndex('sessions', 'byStatus', ST.SUBMIT_PENDING);
      let changed = 0;
      for (const s0 of active) {
        const s = await b.session(s0.sessionId);
        if (s.kind === SK.PERSONAL) continue;
        if (now - s.lastSeenAt > this.rules.staleActiveMs) {
          this._interrupt(b, s, 'stale', now);
          changed++;
        }
      }
      for (const s0 of pending) {
        const s = await b.session(s0.sessionId);
        if (now - s.lastSeenAt > this.rules.submitPendingTimeoutMs) {
          this._interrupt(b, s, 'submit_unconfirmed', now);
          changed++;
        }
      }
      for (const [iid, v] of Object.entries(b.meta.instanceMap)) {
        if (now - (v.at || 0) > this.rules.instanceMapTtlMs) {
          delete b.meta.instanceMap[iid];
          b.metaDirty = true;
        }
      }
      await this._commit(b);
      return changed;
    }

    async onTabRemoved(tabId) {
      const b = await this._begin();
      const now = this.now();
      // WP1.2 (IDA-03-005): cả phiên đang chờ nộp (SUBMIT_PENDING) — đóng tab thì không còn trang đề nào sống.
      // _interrupt đặt ý định nộp chưa rõ thành UNRESOLVED; kết quả tới sau vẫn có thể thành ứng viên để người dùng xác nhận.
      const active = [
        ...(await this.db.getAllByIndex('sessions', 'byStatus', ST.ACTIVE)),
        ...(await this.db.getAllByIndex('sessions', 'byStatus', ST.SUBMIT_PENDING)),
      ];
      for (const s0 of active) {
        if (s0.lastTabId !== tabId) continue;
        const s = await b.session(s0.sessionId);
        for (const inst of Object.values(s.instances)) if (inst.tabId === tabId && !inst.endedAt) inst.endedAt = now;
        if (!this._hasOtherLiveInstance(s, null, now)) this._interrupt(b, s, 'tab_closed', now);
        b.touch(s);
      }
      await this._commit(b);
    }

    // ------------------------------------------------------------------ user actions (side panel)
    async _personalSession(b) {
      if (b.meta.personalSessionId) {
        const s = await b.session(b.meta.personalSessionId);
        if (s) return s;
      }
      const s = this._newSession(b, SK.PERSONAL, { testTitle: 'Thư viện cá nhân' }, this.now());
      b.meta.personalSessionId = s.sessionId;
      b.metaDirty = true;
      return s;
    }

    async _userEvent(sessionId, eventType, payload, mutate) {
      const b = await this._begin();
      let s = sessionId ? await b.session(sessionId) : null;
      if (!s) s = await this._personalSession(b);
      const extra = (await mutate(b, s)) || {};
      const rec = this._append(
        b,
        s,
        { eventId: U.uuid(), eventType, ts: this.now(), testId: s.testId, resultId: extra.resultId !== undefined ? extra.resultId : s.resultId || null, payload },
        'sidepanel'
      );
      await this._commit(b);
      return { eventId: rec.eventId, sessionId: s.sessionId, ...extra };
    }

    saveNote({ noteId, sessionId, scope = 'session', qid = null, questionNumber = null, text = '' }) {
      const id = noteId || U.uuid();
      const clean = String(text || '').slice(0, 5000);
      return this._userEvent(sessionId, ET.NOTE_SAVED, { noteId: id, scope, qid, questionNumber, textLength: clean.length }, async (b, s) => {
        const prev = await this.db.get('notes', id);
        b.extraOps.push({
          store: 'notes',
          type: 'put',
          value: {
            noteId: id,
            sessionId: s.sessionId,
            testId: s.testId,
            resultId: s.resultId,
            scope,
            qid,
            questionNumber,
            text: clean,
            createdAt: prev ? prev.createdAt : this.now(),
            updatedAt: this.now(),
            testData: !!s.testData,
            schemaVersion: C.SCHEMA_VERSION,
          },
        });
        return { noteId: id };
      });
    }

    saveReviewItem(item) {
      const id = item.reviewItemId || `${item.resultId || item.sessionId}:${item.qid ? 'q' + item.qid : 'n' + item.questionNumber}`;
      const allowedCat = C.ErrorCategory.map((c) => c.id);
      const errorCategory = allowedCat.includes(item.errorCategory) ? item.errorCategory : null;
      return this._userEvent(
        item.sessionId,
        ET.REVIEW_ITEM_SAVED,
        { reviewItemId: id, qid: item.qid || null, questionNumber: item.questionNumber != null ? item.questionNumber : null, errorCategory, status: item.status || 'todo' },
        async (b, s) => {
          const prev = await this.db.get('reviewItems', id);
          b.extraOps.push({
            store: 'reviewItems',
            type: 'put',
            value: {
              reviewItemId: id,
              sessionId: s.sessionId,
              resultId: item.resultId != null ? String(item.resultId) : s.resultId || null,
              testId: s.testId,
              qid: item.qid || null,
              questionNumber: item.questionNumber != null ? Number(item.questionNumber) : null,
              partLabel: item.partLabel || null,
              sources: Array.isArray(item.sources) ? item.sources.slice(0, 5) : ['manual'],
              errorCategory,
              note: String(item.note || '').slice(0, 2000),
              status: item.status === 'done' ? 'done' : 'todo',
              createdAt: prev ? prev.createdAt : this.now(),
              updatedAt: this.now(),
              testData: !!s.testData,
              schemaVersion: C.SCHEMA_VERSION,
            },
          });
          return { reviewItemId: id, resultId: item.resultId != null ? String(item.resultId) : undefined };
        }
      );
    }

    /**
     * Lưu/sửa một mục kiến thức (schema 1.3.0).
     * Bảo toàn (WP1, Architecture §3.2): khi SỬA, mọi trường 1.3 mà lời gọi không truyền (senseKey, context, provenance,
     * learningStatus, srs) giữ nguyên giá trị cũ; khoá `fields` không có trong form hiện tại cũng giữ nguyên (form ≤ 0.3.1 chỉ biết
     * khoá của nó). origin là siêu dữ liệu tạo mục → KHÔNG đổi sau khi tạo. Trạng thái học chỉ đổi qua nhật ký ôn.
     * Chặn trùng MỤC = cùng (type, normalizedKey, senseKey) — chỉ khi tạo mới hoặc khi khoá đó thay đổi; cùng thuật ngữ khác
     * senseKey là hai mục hợp lệ. Không bao giờ tự gộp.
     */
    saveKnowledge(item) {
      if (!item || !KM.isType(item.type)) return Promise.reject(new TrackerError('invalid_knowledge_type'));
      const id = item.knowledgeId || U.uuid();
      const level = U.clamp(Number(item.masteryLevel) || 0, 0, 5);
      const fields = {};
      for (const [k, v] of Object.entries(item.fields || {})) fields[k] = String(v == null ? '' : v).slice(0, C.KnowledgeLimits.fieldValueMax);
      const title = SessionTracker.knowledgeTitle(item, fields);
      return this._userEvent(item.source && item.source.sessionId, ET.KNOWLEDGE_SAVED, { knowledgeId: id, type: item.type, masteryLevel: level }, async (b, s) => {
        const prevRaw = await this.db.get('knowledge', id);
        const prev = prevRaw ? KM.upgrade(prevRaw) : null;
        const now = this.now();
        const has = (k) => Object.prototype.hasOwnProperty.call(item, k) && item[k] !== undefined;
        const origin = prev ? prev.origin : has('origin') ? item.origin : 'user';
        const rec = KM.upgrade({
          ...(prev || {}),
          knowledgeId: id,
          type: item.type,
          title,
          fields: { ...((prev && prev.fields) || {}), ...fields },
          note: String(item.note || '').slice(0, C.KnowledgeLimits.noteMax),
          tags: (item.tags || []).map((t) => String(t).slice(0, C.KnowledgeLimits.tagMax)).slice(0, C.KnowledgeLimits.tagsMax),
          errorCategory: item.errorCategory || null,
          source: {
            sessionId: s.kind === SK.PERSONAL ? null : s.sessionId,
            testId: (item.source && item.source.testId) || s.testId || null,
            resultId: (item.source && item.source.resultId) || s.resultId || null,
            qid: (item.source && item.source.qid) || null,
            questionNumber: item.source && item.source.questionNumber != null ? item.source.questionNumber : null,
            partLabel: (item.source && item.source.partLabel) || null,
          },
          mastery: {
            level,
            label: (C.MasteryLevel.find((m) => m.level === level) || {}).label,
            reviewCount: prev ? (prev.mastery.reviewCount || 0) + (prev.mastery.level !== level ? 1 : 0) : 0,
            lastReviewedAt: prev && prev.mastery.level !== level ? now : prev ? prev.mastery.lastReviewedAt : null,
          },
          senseKey: has('senseKey') ? KM.normalizeSenseKey(item.senseKey) : prev ? prev.senseKey : '',
          context: has('context') ? item.context : prev ? prev.context : null,
          origin,
          // Người dùng sửa một mục do bộ gợi ý/nhập file tạo → editedByUser = true (một chiều).
          provenance: prev ? (prev.provenance ? { ...prev.provenance, editedByUser: true } : null) : has('provenance') ? item.provenance : null,
          reviewState: C.ReviewState.CONFIRMED,
          learningStatus: prev ? prev.learningStatus : undefined,
          srs: prev ? prev.srs : null,
          testData: !!s.testData,
          createdAt: prev ? prev.createdAt : now,
          updatedAt: now,
        });
        const errs = KM.validate(rec);
        if (errs.length) throw new TrackerError(errs[0]);
        const key = KM.itemKey(rec);
        if (key && (!prev || KM.itemKey(prev) !== key)) {
          const dup = (await this.db.getAllByIndex('knowledge', 'byType', rec.type)).find((x) => x.knowledgeId !== id && KM.itemKey(KM.upgrade(x)) === key);
          if (dup) throw new TrackerError('duplicate_knowledge', 'Mục này đã có trong kho: ' + dup.knowledgeId);
        }
        if (!prev && (await this.db.count('knowledge')) >= C.KnowledgeLimits.entriesPerUserMax) throw new TrackerError('knowledge_limit');
        b.extraOps.push({ store: 'knowledge', type: 'put', value: rec });
        return { knowledgeId: id };
      });
    }

    /** Xoá mục + toàn bộ nhật ký ôn của mục (bia mộ thắng: lượt ôn của mục đã xoá không còn được phát lại). */
    deleteKnowledge(knowledgeId) {
      return this._userEvent(null, ET.KNOWLEDGE_DELETED, { knowledgeId }, async (b) => {
        b.extraOps.push({ store: 'knowledge', type: 'delete', key: knowledgeId });
        for (const e of await this.db.getAllByIndex('reviewLog', 'byKnowledge', knowledgeId)) b.extraOps.push({ store: 'reviewLog', type: 'delete', key: e.reviewId });
        return { knowledgeId };
      });
    }

    // ------------------------------------------------------------------ WP2: kiểm trùng + gộp thủ công (contract C-03/C-04)
    /**
     * Phân loại trùng cho mục sắp lưu (không ghi gì). `item` có cùng hình dạng như saveKnowledge (title có thể suy từ fields).
     * Trả { exact, senseAmbiguous, otherSenses, otherTypes, near } — chỉ `exact` bị saveKnowledge chặn.
     */
    async checkKnowledgeDuplicates(item) {
      if (!item || !KM.isType(item.type)) throw new TrackerError('invalid_knowledge_type');
      const fields = {};
      for (const [k, v] of Object.entries(item.fields || {})) fields[k] = String(v == null ? '' : v);
      const title = SessionTracker.knowledgeTitle(item, fields);
      const all = await this.db.getAll('knowledge');
      return KM.classifyDuplicates({ type: item.type, title, senseKey: item.senseKey, knowledgeId: item.knowledgeId || null }, all);
    }

    async _mergePair(keepId, dropId) {
      const keep = keepId ? await this.db.get('knowledge', keepId) : null;
      const drop = dropId ? await this.db.get('knowledge', dropId) : null;
      if (!keep || !drop) throw new TrackerError('merge_not_found');
      let pv;
      try {
        pv = KM.mergePreview(keep, drop);
      } catch (e) {
        throw new TrackerError(e.code || 'merge_invalid');
      }
      const reviews = await this.db.getAllByIndex('reviewLog', 'byKnowledge', dropId);
      return { keep, drop, pv, droppedReviews: reviews };
    }

    /** Xem trước gộp: bản ghi kết quả, cảnh báo, số lượt ôn của mục bị gộp sẽ KHÔNG chuyển sang (UI phải nói rõ). */
    async previewKnowledgeMerge({ keepId, dropId } = {}) {
      const { keep, drop, pv, droppedReviews } = await this._mergePair(keepId, dropId);
      return { record: pv.record, warnings: pv.warnings, dropped: pv.dropped, droppedReviewCount: droppedReviews.length, keepUpdatedAt: keep.updatedAt, dropUpdatedAt: drop.updatedAt };
    }

    /**
     * Gộp thủ công (người dùng đã xem bản xem trước và xác nhận). MỘT giao dịch IndexedDB:
     *   KNOWLEDGE_SAVED (mục giữ lại, nội dung gộp) + KNOWLEDGE_DELETED (mục bị gộp, cùng nhật ký ôn của nó) — y như sửa + xoá thường,
     *   nên đồng bộ tạo bia mộ cho mục bị gộp và không hồi sinh. `keepUpdatedAt`/`dropUpdatedAt` (từ bản xem trước) phải còn khớp,
     *   nếu không → merge_stale (dữ liệu đã đổi sau khi xem trước). Không bao giờ được gọi tự động.
     */
    async mergeKnowledge({ keepId, dropId, keepUpdatedAt, dropUpdatedAt } = {}) {
      const { keep, drop, pv, droppedReviews } = await this._mergePair(keepId, dropId);
      if ((keepUpdatedAt != null && keepUpdatedAt !== keep.updatedAt) || (dropUpdatedAt != null && dropUpdatedAt !== drop.updatedAt)) throw new TrackerError('merge_stale');
      const now = this.now();
      const rec = KM.upgrade({ ...pv.record, updatedAt: now });
      const errs = KM.validate(rec);
      if (errs.length) throw new TrackerError(errs[0]);
      const b = await this._begin();
      const s = await this._personalSession(b);
      const level = rec.mastery && Number.isFinite(rec.mastery.level) ? rec.mastery.level : 0;
      this._append(b, s, { eventId: U.uuid(), eventType: ET.KNOWLEDGE_SAVED, ts: now, testId: s.testId, resultId: s.resultId || null, payload: { knowledgeId: rec.knowledgeId, type: rec.type, masteryLevel: level } }, 'sidepanel');
      this._append(b, s, { eventId: U.uuid(), eventType: ET.KNOWLEDGE_DELETED, ts: now, testId: s.testId, resultId: s.resultId || null, payload: { knowledgeId: drop.knowledgeId } }, 'sidepanel');
      b.extraOps.push({ store: 'knowledge', type: 'put', value: rec });
      b.extraOps.push({ store: 'knowledge', type: 'delete', key: drop.knowledgeId });
      for (const e of droppedReviews) b.extraOps.push({ store: 'reviewLog', type: 'delete', key: e.reviewId });
      await this._commit(b);
      return { knowledgeId: rec.knowledgeId, droppedId: drop.knowledgeId, droppedReviewCount: droppedReviews.length, warnings: pv.warnings };
    }

    // ------------------------------------------------------------------ nhật ký ôn (schema 1.3.0)
    async _reviewCursor() {
      const m = await this.db.get('meta', 'reviewLog');
      if (m && m.installId) return m;
      return { key: 'reviewLog', installId: U.uuid(), lastReviewedAt: 0, lastSeq: 0 };
    }

    /**
     * Thêm một mục nhật ký ôn (chỉ-thêm) rồi cập nhật bản dẫn xuất srs/learningStatus/mastery của mục — MỘT transaction.
     * kind 'graded' cần mục ở trạng thái 'ready' (không ôn mục "Chờ bổ sung", insight hay mục đã lưu trữ).
     */
    async appendReview({ knowledgeId, kind = 'graded', grade = null, status = null, reviewId = null }) {
      // WP5: reviewId do giao diện sinh TRƯỚC khi gửi (lưu trong phiên ôn) → bấm liên tục / gửi lại sau khi tải lại side panel là
      // idempotent: cùng reviewId + cùng nội dung → trả bản đã ghi (duplicate), khác nội dung → review_id_conflict, không ghi đè.
      if (reviewId != null && !(U.isUuid(reviewId) && reviewId === reviewId.toLowerCase())) throw new TrackerError('invalid_review_id');
      const raw = knowledgeId ? await this.db.get('knowledge', knowledgeId) : null;
      if (!raw) throw new TrackerError('unknown_knowledge');
      const k = KM.upgrade(raw);
      if (reviewId != null) {
        const prev = await this.db.get('reviewLog', reviewId);
        if (prev) {
          const same = prev.knowledgeId === knowledgeId && prev.kind === kind && (prev.grade == null ? null : prev.grade) === (kind === 'graded' ? grade : null) && (prev.status == null ? null : prev.status) === (kind === 'status_set' ? status : null);
          if (!same) throw new TrackerError('review_id_conflict');
          const all = await this.db.getAllByIndex('reviewLog', 'byKnowledge', knowledgeId);
          const rp0 = ReviewLog.replay(all, knowledgeId, { parentTestData: !!k.testData });
          return { reviewId, duplicate: true, srs: rp0.srs, learningStatus: rp0.learningStatus };
        }
      }
      if (kind === 'graded') {
        const r = KM.reviewReadiness(k);
        if (r !== 'ready') throw new TrackerError(r === 'incomplete' ? 'knowledge_incomplete' : 'not_reviewable');
      }
      const existing = await this.db.getAllByIndex('reviewLog', 'byKnowledge', knowledgeId);
      if (existing.length >= C.KnowledgeLimits.reviewEntriesPerItemMax) throw new TrackerError('review_log_limit');
      const cur = await this._reviewCursor();
      const now = this.now();
      let made;
      try {
        made = ReviewLog.createEntry({ reviewId: reviewId || U.uuid(), knowledgeId, kind, grade, status, now, installId: cur.installId, cursor: cur, testData: !!k.testData });
      } catch (e) {
        throw new TrackerError(e.code || 'invalid_review');
      }
      // Lượt ôn mang cờ testData của mục cha (F-07): mục thật không bao giờ nhận lượt ôn test và ngược lại.
      const rp = ReviewLog.replay([...existing, made.entry], knowledgeId, { parentTestData: !!k.testData });
      const next = { ...ReviewLog.applyToKnowledge(k, rp), updatedAt: now };
      await this.db.write([
        { store: 'reviewLog', type: 'add', value: made.entry },
        { store: 'meta', type: 'put', value: { ...cur, key: 'reviewLog', lastReviewedAt: made.cursor.lastReviewedAt, lastSeq: made.cursor.lastSeq } },
        { store: 'knowledge', type: 'put', value: next },
      ]);
      return { reviewId: made.entry.reviewId, duplicate: false, srs: rp.srs, learningStatus: rp.learningStatus };
    }

    recordReview({ knowledgeId, grade, reviewId = null }) {
      if (!C.ReviewGrade.includes(grade)) return Promise.reject(new TrackerError('invalid_grade'));
      return this.appendReview({ knowledgeId, kind: 'graded', grade, reviewId });
    }

    /** Đặt trạng thái học thủ công (kể cả archived / bỏ lưu trữ bằng status null). Là một mục nhật ký, không sửa trực tiếp. */
    setLearningStatus({ knowledgeId, status }) {
      return this.appendReview({ knowledgeId, kind: 'status_set', status: status == null ? null : status });
    }

    async saveManualResult({ sessionId, resultId, values }) {
      // WP1.2 (IDA-03-002): resultId phải đúng dạng số của STUDY4 (^\d{1,15}$) và kết quả mới phải có testId —
      // không bao giờ ghi Result có testId null (bản xuất sẽ sai lược đồ và không nhập lại được).
      if (resultId != null && resultId !== '' && !/^\d{1,15}$/.test(String(resultId))) throw new TrackerError('invalid_result_id');
      // WP1.2 (IDA-01-003): số liệu mâu thuẫn (đúng > tổng, tổng các phần > tổng) bị từ chối, không lưu.
      const issue = ResultParser.manualIssues(values || {});
      if (issue) throw new TrackerError(issue);
      const summary = ResultParser.manualSummary(values || {});
      return this._userEvent(sessionId, ET.RESULT_MANUAL_ENTRY, { resultId: resultId || null, summary }, async (b, s) => {
        if (resultId) {
          const existing = await b.result(String(resultId));
          if (!existing && (s.testId == null || !/^\d{1,15}$/.test(String(s.testId)))) throw new TrackerError('missing_test_id');
          const r = existing || this._newResult(String(resultId), s.testId, {}, this.now(), 'manual', null);
          if (r.summaryStatus !== 'collected') {
            r.summary = summary;
            r.summaryStatus = 'manual';
          } else r.manualSummary = summary;
          b.putResult(r);
        }
        s.manualResultSummary = summary;
        b.touch(s);
        return { resultId: resultId ? String(resultId) : undefined };
      });
    }

    /**
     * Người dùng xác nhận "kết quả này là bài tôi vừa nộp trong phiên X" (dùng cho trường hợp mơ hồ, ví dụ
     * STUDY4 tự nộp khi hết giờ). Chỉ cho phép khi: phiên EXAM cùng testId, chưa COMPLETED, chưa có resultId,
     * và kết quả chưa gắn với phiên nào.
     */
    async confirmResultLink({ resultId, sessionId }) {
      if (resultId == null || !sessionId) throw new TrackerError('invalid_request');
      const b = await this._begin();
      const es = await b.session(String(sessionId));
      const result = await b.result(String(resultId));
      if (!es || es.kind !== SK.EXAM) throw new TrackerError('not_exam_session');
      if (!result) throw new TrackerError('unknown_result');
      if (es.status === ST.COMPLETED || es.resultId) throw new TrackerError('session_already_completed');
      if (result.sessionId) throw new TrackerError('result_already_linked');
      if (String(es.testId) !== String(result.testId)) throw new TrackerError('test_mismatch');
      const ts = this.now();
      const intent = this._latestIntent(es);
      const payload = this._confirmSubmission(b, es, result, {
        ts: result.firstSeenAt || ts,
        intent: intent && intent.outcome !== SO.CONFIRMED ? intent : null,
        matchedBy: ['user_confirmed'],
        confidence: 'user_confirmed',
        reviewSessionId: (result.reviewSessionIds || [])[0] || null,
        origin: 'user_linked',
        source: 'user',
      });
      es.submit.confirmedAt = ts;
      for (const rsId of result.reviewSessionIds || []) {
        const rs = await b.session(rsId);
        if (rs) {
          rs.linkedExamSessionId = es.sessionId;
          b.touch(rs);
        }
      }
      const rec = this._append(
        b,
        es,
        { eventId: U.uuid(), eventType: ET.EXAM_SUBMITTED, ts, testId: es.testId, resultId: result.resultId, payload },
        'sidepanel'
      );
      b.derived.push({ eventType: ET.EXAM_SUBMITTED, sessionId: es.sessionId, eventId: rec.eventId });
      await this._commit(b);
      return { eventId: rec.eventId, sessionId: es.sessionId, resultId: result.resultId };
    }

    flagTestData({ sessionId, testData }) {
      const on = !!testData;
      return this._userEvent(sessionId, ET.SESSION_TEST_DATA_FLAGGED, { testData: on }, async (b, s) => {
        s.testData = on;
        s.testDataReason = on ? 'user_flag' : null;
        b.touch(s);
        await this._cascadeTestData(b, s, on);
        return {};
      });
    }

    /**
     * WP1.2 (IDA-03-001): cờ testData của phiên lan xuống bản ghi con (event, ghi chú, mục ôn, kết quả gắn với phiên)
     * trong CÙNG giao dịch → bản xuất "không gồm dữ liệu thử nghiệm" luôn tự nhất quán (không có event mồ côi).
     * Gỡ cờ chỉ gỡ những bản ghi con được gắn vì phiên (reason 'session_flag' hoặc không có lý do riêng);
     * bản ghi testData vì lý do khác (kết quả khảo sát Phase 1 đã biết) giữ nguyên.
     */
    async _cascadeTestData(b, s, on) {
      const sid = s.sessionId;
      const keepOwn = (x) => (x.testDataReason && x.testDataReason !== 'session_flag') || this._testDataFor(x.resultId);
      const apply = (x) => {
        if (on && !x.testData) {
          x.testData = true;
          x.testDataReason = 'session_flag';
          return true;
        }
        if (!on && x.testData && !keepOwn(x)) {
          x.testData = false;
          x.testDataReason = null;
          return true;
        }
        return false;
      };
      for (const store of ['events', 'notes', 'reviewItems']) {
        for (const x of await this.db.getAllByIndex(store, 'bySession', sid)) {
          if (apply(x)) b.extraOps.push({ store, type: 'put', value: x });
        }
      }
      for (const r0 of await this.db.getAllByIndex('results', 'bySession', sid)) {
        const r = await b.result(r0.resultId);
        if (r && apply(r)) b.putResult(r);
      }
    }

    // ------------------------------------------------------------------ WP4 (Track B): xoá kiến thức theo bộ lọc (K10 "theo nhóm")
    /**
     * Chuẩn hoá bộ lọc { types: string[] (0..10, loại hợp lệ), from, to: ms | null } — khoảng [from, to) theo createdAt.
     * Cần ít nhất một điều kiện (không bao giờ "xoá tất cả" ngầm qua bộ lọc rỗng — đã có thao tác xoá toàn bộ riêng).
     */
    static knowledgeFilter(f) {
      const x = f || {};
      const types = x.types == null ? [] : x.types;
      if (!Array.isArray(types) || types.length > 10 || types.some((t) => !KM.isType(t))) throw new TrackerError('invalid_types');
      const num = (v) => (v == null || v === '' ? null : Number(v));
      const from = num(x.from);
      const to = num(x.to);
      if ((from != null && !Number.isFinite(from)) || (to != null && !Number.isFinite(to))) throw new TrackerError('invalid_range');
      if (!types.length && from == null && to == null) throw new TrackerError('filter_required');
      if (from != null && to != null && from >= to) throw new TrackerError('invalid_range');
      return { types: [...new Set(types)], from, to };
    }

    async _knowledgeMatching(f) {
      const { types, from, to } = SessionTracker.knowledgeFilter(f);
      return (await this.db.getAll('knowledge')).filter((k) => (!types.length || types.includes(k.type))
        && (from == null || (Number.isFinite(k.createdAt) && k.createdAt >= from))
        && (to == null || (Number.isFinite(k.createdAt) && k.createdAt < to)));
    }

    /** Xem trước (chỉ đọc): số mục và số lượt ôn sẽ bị xoá, theo loại. */
    async previewKnowledgeFilter(f) {
      const items = await this._knowledgeMatching(f);
      const byType = {};
      let reviews = 0;
      for (const k of items) {
        byType[k.type] = (byType[k.type] || 0) + 1;
        reviews += await this.db.count('reviewLog', 'byKnowledge', k.knowledgeId);
      }
      return { count: items.length, reviews, byType };
    }

    /**
     * Xoá trên máy mọi mục khớp bộ lọc + nhật ký ôn của chúng, MỘT giao dịch; mỗi mục một event KNOWLEDGE_DELETED (như deleteKnowledge)
     * → khi đồng bộ kiến thức đang bật, CloudSync gửi lệnh xoá máy chủ (C-12). Không đụng bản nháp/gợi ý (store riêng).
     */
    async deleteKnowledgeByFilter(f) {
      const items = await this._knowledgeMatching(f);
      if (!items.length) return { deleted: 0, knowledgeIds: [] };
      const b = await this._begin();
      const s = await this._personalSession(b);
      const ts = this.now();
      for (const k of items) {
        b.extraOps.push({ store: 'knowledge', type: 'delete', key: k.knowledgeId });
        for (const e of await this.db.getAllByIndex('reviewLog', 'byKnowledge', k.knowledgeId)) b.extraOps.push({ store: 'reviewLog', type: 'delete', key: e.reviewId });
        this._append(b, s, { eventId: U.uuid(), eventType: ET.KNOWLEDGE_DELETED, ts, testId: s.testId, resultId: null, payload: { knowledgeId: k.knowledgeId } }, 'sidepanel');
      }
      await this._commit(b);
      return { deleted: items.length, knowledgeIds: items.map((k) => k.knowledgeId) };
    }
  }

  SessionTracker.RULES = RULES;
  SessionTracker.TrackerError = TrackerError;
  LAC.SessionTracker = SessionTracker;
  if (typeof module !== 'undefined' && module.exports) module.exports = SessionTracker;
})(typeof globalThis !== 'undefined' ? globalThis : self);
