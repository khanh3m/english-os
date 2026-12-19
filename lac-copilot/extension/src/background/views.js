/*
 * LAC AI Copilot — Views
 * Gom dữ liệu cho Side Panel (Exam Mode, Review Mode, tổng quan). Chỉ đọc.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const SK = C.SessionKind;
  const ST = C.SessionStatus;
  const liveness = (s, now, settings) =>
    (LAC.SessionTracker || require('./sessionTracker.js')).liveness(s, now, { trackingPaused: !!(settings && (settings.trackingPaused || !settings.consentGiven)) });

  /**
   * Danh sách câu cần ôn = câu đã đánh dấu (phiên làm bài) ∪ câu sai/bỏ trống (nếu đã bật thu thập trạng thái)
   * ∪ câu người dùng tự thêm. Mỗi mục giữ nguồn gốc (sources).
   */
  function buildReviewList({ examSession, result, reviewItems }) {
    const map = new Map();
    const keyOf = (qid, n) => (qid ? 'q' + qid : 'n' + n);
    const add = (qid, questionNumber, partLabel, source) => {
      if (!qid && questionNumber == null) return;
      // nối theo qid trước; nếu chỉ có số câu thì tìm mục cùng số câu
      let k = keyOf(qid, questionNumber);
      if (!map.has(k) && questionNumber != null) {
        for (const [kk, v] of map) if (v.questionNumber === questionNumber && (!qid || !v.qid)) k = kk;
      }
      const cur = map.get(k) || { key: k, qid: qid || null, questionNumber: questionNumber != null ? questionNumber : null, partLabel: partLabel || null, sources: [] };
      if (qid && !cur.qid) cur.qid = qid;
      if (questionNumber != null && cur.questionNumber == null) cur.questionNumber = questionNumber;
      if (partLabel && !cur.partLabel) cur.partLabel = partLabel;
      if (!cur.sources.includes(source)) cur.sources.push(source);
      map.set(k, cur);
    };
    for (const m of Object.values((examSession && examSession.markedQuestions) || {})) add(m.qid, m.questionNumber, m.partLabel, 'marked');
    const qs = result && result.questionStatuses && result.questionStatuses.questions;
    if (qs) for (const q of qs) if (q.status === 'wrong' || q.status === 'unanswered') add(q.qid, q.questionNumber, null, q.status);
    for (const it of reviewItems || []) {
      add(it.qid, it.questionNumber, it.partLabel, (it.sources || []).includes('manual') ? 'manual' : 'saved');
      const k = [...map.keys()].find((kk) => {
        const v = map.get(kk);
        return (it.qid && v.qid === it.qid) || (!it.qid && v.questionNumber === it.questionNumber);
      });
      if (k) Object.assign(map.get(k), { reviewItemId: it.reviewItemId, errorCategory: it.errorCategory, note: it.note, status: it.status });
    }
    return [...map.values()]
      .map((v) => ({ errorCategory: null, note: '', status: 'todo', ...v }))
      .sort((a, b) => (a.questionNumber == null ? 1e9 : a.questionNumber) - (b.questionNumber == null ? 1e9 : b.questionNumber));
  }

  async function getTabView({ db, storage, queue, tabId, now = Date.now() }) {
    const tab = await storage.getTabState(tabId);
    const settings = await storage.getSettings();
    const queueStats = await queue.stats();
    const out = { tab, settings, queueStats, mode: 'none', session: null };
    if (!tab) return out;
    out.mode = 'info';
    const session = tab.sessionId ? await db.get('sessions', tab.sessionId) : null;
    out.session = session;
    out.liveness = session ? liveness(session, now, settings) : null;
    if (!session) return out;
    if (session.kind === SK.EXAM) {
      out.mode = 'exam';
      out.notes = (await db.getAllByIndex('notes', 'bySession', session.sessionId)).filter((n) => n.scope === 'session');
      return out;
    }
    if (session.kind === SK.VISIT) {
      out.mode = 'visit';
      return out;
    }
    if (session.kind === SK.REVIEW) {
      out.mode = 'review';
      const result = session.resultId ? await db.get('results', session.resultId) : null;
      const examSession = result && result.sessionId ? await db.get('sessions', result.sessionId) : session.linkedExamSessionId ? await db.get('sessions', session.linkedExamSessionId) : null;
      const reviewItems = session.resultId ? await db.getAllByIndex('reviewItems', 'byResult', session.resultId) : [];
      const notes = [];
      for (const sid of [examSession && examSession.sessionId, ...((result && result.reviewSessionIds) || [])].filter(Boolean)) {
        notes.push(...(await db.getAllByIndex('notes', 'bySession', sid)));
      }
      out.result = result;
      out.examSession = examSession;
      out.reviewItems = reviewItems;
      out.reviewList = buildReviewList({ examSession, result, reviewItems });
      out.notes = notes.sort((a, b) => b.updatedAt - a.updatedAt);
      out.pendingLink = result && !result.sessionId ? await linkCandidates(db, result) : null;
    }
    return out;
  }

  /**
   * Kết quả chưa ghép với phiên nào (v0.1.1): liệt kê phiên làm bài CÓ THỂ là phiên đã nộp để người dùng tự xác nhận.
   * LAC không tự chọn; ứng viên do tracker ghi (candidateSessionIds) được đánh dấu "suggested".
   */
  async function linkCandidates(db, result) {
    const suggested = new Set(result.candidateSessionIds || []);
    const sessions = (await db.getAllByIndex('sessions', 'byTestId', String(result.testId))).filter(
      (s) => s.kind === SK.EXAM && s.status !== ST.COMPLETED && !s.resultId && s.startedAt <= (result.firstSeenAt || Infinity)
    );
    const list = sessions
      .sort((a, b) => (suggested.has(b.sessionId) ? 1 : 0) - (suggested.has(a.sessionId) ? 1 : 0) || b.lastSeenAt - a.lastSeenAt)
      .slice(0, 3)
      .map((s) => {
        const c = (s.resultCandidates || []).find((x) => x.resultId === result.resultId);
        return {
          sessionId: s.sessionId,
          startedAt: s.startedAt,
          lastSeenAt: s.lastSeenAt,
          status: s.status,
          answeredCount: s.progress ? s.progress.answeredCount : null,
          suggested: suggested.has(s.sessionId),
          reason: c ? c.reason : null,
        };
      });
    return { resultId: result.resultId, candidates: list };
  }

  /**
   * Thời gian học hôm nay (v0.1.1, sửa lỗi P2 cộng trùng thời gian):
   *  - sessionSum*  : tổng thời lượng TỪNG PHIÊN (giữ nguyên ý nghĩa cũ; có thể trùng nhau khi học song song nhiều tab).
   *  - unique*      : thời gian học KHÔNG TRÙNG LẶP = hợp các khoảng thời gian tuyệt đối của mọi phiên, cắt theo ngày hôm nay.
   *  - overlap*     : phần bị trùng = (tổng theo khoảng của từng phiên) − (hợp các khoảng).
   *  - unverifiedLegacy* : thời lượng của dữ liệu v0.1.0 không có khoảng thời gian → KHÔNG suy diễn trùng lặp, báo riêng.
   */
  function learningTime(sessions, now) {
    const TA = LAC.TimeAccumulator;
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    const from = d.getTime();
    // WP1.2 (IDA-03-004): cuối ngày = nửa đêm địa phương kế tiếp (ngày đổi giờ DST dài 23/25 giờ, không cố định 24 giờ).
    const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const focusLists = [];
    const visibleLists = [];
    let perSessionFocused = 0;
    let perSessionVisible = 0;
    let legacyFocused = 0;
    let legacyVisible = 0;
    let approximate = false;
    let intervalSessions = 0;
    for (const s of sessions) {
      if ((s.lastSeenAt || 0) < from || (s.startedAt || 0) >= to) continue;
      const sf = [];
      const sv = [];
      let has = false;
      for (const inst of Object.values(s.instances || {})) {
        const t = inst && inst.time;
        if (!t) continue;
        if (Array.isArray(t.focusIntervals) && Array.isArray(t.visibleIntervals)) {
          has = true;
          sf.push(t.focusIntervals);
          sv.push(t.visibleIntervals);
          if (t.intervalsApproximate) approximate = true;
        } else if (U.todayKey(s.startedAt) === U.todayKey(now)) {
          legacyFocused += t.estimatedFocusedMs || 0;
          legacyVisible += t.visibleMs || 0;
        }
      }
      if (!has) continue;
      intervalSessions++;
      const uf = TA.union(sf);
      const uv = TA.union(sv);
      perSessionFocused += TA.total(uf, from, to);
      perSessionVisible += TA.total(uv, from, to);
      focusLists.push(uf);
      visibleLists.push(uv);
    }
    const uniqueFocusedMs = TA.total(TA.union(focusLists), from, to);
    const uniqueVisibleMs = TA.total(TA.union(visibleLists), from, to);
    return {
      uniqueFocusedMs,
      uniqueVisibleMs,
      overlapFocusedMs: Math.max(0, perSessionFocused - uniqueFocusedMs),
      overlapVisibleMs: Math.max(0, perSessionVisible - uniqueVisibleMs),
      intervalSessions,
      intervalsApproximate: approximate,
      unverifiedLegacyFocusedMs: legacyFocused,
      unverifiedLegacyVisibleMs: legacyVisible,
    };
  }

  async function getOverview({ db, storage, queue, now = Date.now() }) {
    const sessions = (await db.getAll('sessions')).filter((s) => s.kind !== SK.PERSONAL);
    const today = U.todayKey(now);
    const real = sessions.filter((s) => !s.testData);
    // WP1.2 (IDA-03-004): "phiên hôm nay" = phiên có thời gian giao với ngày hôm nay [nửa đêm, nửa đêm kế tiếp) — phiên
    // 23:45 → 00:30 được tính, nhất quán với uniqueFocusedMs (trước đây chỉ lọc theo ngày bắt đầu → 0 phiên nhưng 30 phút học).
    const d0 = new Date(now);
    const dayFrom = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime();
    const dayTo = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1).getTime();
    const todays = real.filter((s) => (s.lastSeenAt || s.startedAt || 0) >= dayFrom && (s.startedAt || 0) < dayTo);
    const sum = (arr, k) => arr.reduce((a, s) => a + ((s.time && s.time[k]) || 0), 0);
    // WP1.2 (IDA-03-004): số mục kiến thức không gồm dữ liệu thử nghiệm (nhất quán với cách lọc phiên).
    const knowledgeCount = (await db.getAll('knowledge')).filter((k) => !k.testData).length;
    const lt = learningTime(real, now);
    const settings = await storage.getSettings();
    return {
      settings,
      today: {
        dateKey: today,
        sessions: todays.length,
        examSessions: todays.filter((s) => s.kind === SK.EXAM).length,
        completed: todays.filter((s) => s.status === ST.COMPLETED).length,
        concurrentSessions: todays.filter((s) => (s.concurrentWith || []).length > 0).length,
        // tổng theo từng phiên (có thể trùng khi học song song)
        sessionSumVisibleMs: sum(todays, 'visibleMs'),
        sessionSumFocusedMs: sum(todays, 'estimatedFocusedMs'),
        sessionSumAudioMs: sum(todays, 'audioMs'),
        // thời gian học không trùng lặp
        ...lt,
      },
      recent: sessions
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
        .slice(0, 15)
        .map((s) => ({
          sessionId: s.sessionId,
          kind: s.kind,
          status: s.status,
          liveness: liveness(s, now, settings),
          endReason: s.endReason || null,
          testId: s.testId,
          testTitle: s.testTitle,
          mode: s.mode,
          startedAt: s.startedAt,
          lastSeenAt: s.lastSeenAt,
          startKind: s.startKind,
          resultId: s.resultId,
          testData: !!s.testData,
          visibleMs: s.time ? s.time.visibleMs : 0,
          concurrent: (s.concurrentWith || []).length > 0,
          progress: s.progress,
        })),
      testDataSessions: sessions.filter((s) => s.testData).length,
      knowledgeCount,
      queueStats: await queue.stats(),
    };
  }

  const Views = { buildReviewList, getTabView, getOverview, learningTime };
  LAC.Views = Views;
  if (typeof module !== 'undefined' && module.exports) module.exports = Views;
})(typeof globalThis !== 'undefined' ? globalThis : self);
