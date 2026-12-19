/*
 * LAC AI Copilot — ResultParser
 * Đọc khối thống kê TỔNG HỢP của trang kết quả STUDY4 (chỉ khi người dùng bật tính năng).
 * - KHÔNG đọc đáp án đúng (.text-answerkey), lựa chọn của người dùng, nội dung câu hỏi.
 * - Không đoán: thiếu dữ liệu → null + fieldStatus 'missing'. Không quy đổi điểm TOEIC.
 * - Không dùng :has() để tương thích rộng; nhận diện ô thống kê bằng icon class rồi nhãn văn bản.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('./constants.js');
  const U = LAC.Util || require('./util.js');
  const FS = C.FieldStatus;

  const PARSER_VERSION = 'result-1.0.0';

  const text = (el) => (el ? U.normSpace(el.textContent) : '');
  const hasClass = (el, c) => !!(el && el.classList && el.classList.contains(c));

  function classifyStatsItem(item, reg) {
    const icon = item.querySelector('.result-stats-icon, [class*="ph-"]');
    const label = text(reg.query('result.statsLabel', item)).toLowerCase();
    if (hasClass(icon, 'ph-check') || /kết quả làm bài/.test(label)) return 'ratio';
    if (hasClass(icon, 'ph-target') || /độ chính xác/.test(label)) return 'accuracy';
    if (hasClass(icon, 'ph-clock') || /thời gian/.test(label)) return 'duration';
    return null;
  }

  function classifyScoreBox(box, reg) {
    const lab = reg.query('result.scoreBoxLabel', box);
    const t = text(lab).toLowerCase();
    if (hasClass(lab, 'text-correct') || /trả lời đúng/.test(t)) return 'correct';
    if (hasClass(lab, 'text-wrong') || /trả lời sai/.test(t)) return 'wrong';
    if (hasClass(lab, 'text-unanswered') || /bỏ qua|bỏ trống/.test(t)) return 'skipped';
    return null;
  }

  /**
   * @returns {{summary:object, meta:object}}
   */
  function parseSummary(doc, reg) {
    const fieldStatus = {};
    const raw = { ratio: null, accuracy: null, duration: null, correct: null, wrong: null, skipped: null };

    for (const item of reg.queryAll('result.statsItem', doc)) {
      const kind = classifyStatsItem(item, reg);
      if (kind && raw[kind] == null) raw[kind] = text(reg.query('result.statsValue', item));
    }
    for (const box of reg.queryAll('result.scoreBox', doc)) {
      const kind = classifyScoreBox(box, reg);
      if (kind && raw[kind] == null) raw[kind] = text(reg.query('result.scoreBoxValue', box));
    }

    const set = (name, value, status, nullStatus = FS.MISSING) => {
      fieldStatus[name] = value == null ? nullStatus : status;
      return value;
    };

    const ratio = U.parseRatio(raw.ratio);
    const correctCount = set('correctCount', U.parseIntSafe(raw.correct), FS.VERIFIED);
    const wrongCount = set('wrongCount', U.parseIntSafe(raw.wrong), FS.VERIFIED);
    const skippedCount = set('skippedCount', U.parseIntSafe(raw.skipped), FS.VERIFIED);

    let totalQuestions = ratio ? ratio.den : null;
    if (totalQuestions != null) fieldStatus.totalQuestions = FS.VERIFIED;
    else if (correctCount != null && wrongCount != null && skippedCount != null) {
      totalQuestions = correctCount + wrongCount + skippedCount;
      fieldStatus.totalQuestions = FS.DERIVED;
    } else fieldStatus.totalQuestions = FS.MISSING;

    const attemptedCount = set(
      'attemptedCount',
      correctCount != null && wrongCount != null ? correctCount + wrongCount : null,
      FS.DERIVED
    );
    const study4ReportedAccuracy = set('study4ReportedAccuracy', U.parsePercent(raw.accuracy), FS.VERIFIED);
    const attemptedAccuracy = set(
      'attemptedAccuracy',
      attemptedCount ? U.round((correctCount / attemptedCount) * 100, 2) : null,
      FS.DERIVED,
      attemptedCount === 0 ? FS.UNDEFINED : FS.MISSING // 0 câu đã làm → tỉ lệ không xác định, không phải 0%
    );
    const overallAccuracy = set(
      'overallAccuracy',
      totalQuestions && correctCount != null ? U.round((correctCount / totalQuestions) * 100, 2) : null,
      FS.DERIVED,
      totalQuestions === 0 ? FS.UNDEFINED : FS.MISSING
    );
    const completionDurationSec = set('completionDurationSec', U.parseDurationToSec(raw.duration), FS.VERIFIED);

    // Điểm quy đổi: chưa xác minh selector → luôn null, KHÔNG tự quy đổi.
    fieldStatus.scaledScore = FS.UNVERIFIED;
    fieldStatus.listeningScore = FS.UNVERIFIED;
    fieldStatus.readingScore = FS.UNVERIFIED;

    let sumMatchesTotal = null;
    if (correctCount != null && wrongCount != null && skippedCount != null && totalQuestions != null) {
      sumMatchesTotal = correctCount + wrongCount + skippedCount === totalQuestions;
    }
    let correctMatchesRatio = null;
    if (ratio && correctCount != null) correctMatchesRatio = ratio.num === correctCount;

    const heading = text(reg.query('result.heading', doc));
    return {
      summary: {
        totalQuestions,
        correctCount,
        wrongCount,
        skippedCount,
        attemptedCount,
        study4ReportedAccuracy,
        attemptedAccuracy,
        overallAccuracy,
        completionDurationSec,
        scaledScore: null,
        listeningScore: null,
        readingScore: null,
        fieldStatus,
        consistency: { sumMatchesTotal, correctMatchesRatio },
        source: 'study4_result_page',
        parserVersion: PARSER_VERSION,
        selectorVersion: reg.version,
      },
      meta: {
        modeHint: /luyện tập/i.test(heading) ? 'PRACTICE' : null,
        hasContainer: reg.exists('result.container', doc),
      },
    };
  }

  /** Bảng thống kê theo tag dạng câu hỏi (nhãn phân loại + số liệu + số thứ tự câu). Không lấy link/qid. */
  /**
   * WP1.2 (IDA-01-003): trạng thái câu trong bảng thống kê theo dạng câu hỏi. STUDY4 (đã khảo sát) chỉ gắn class
   * correct / wrong; câu bỏ trống không có class trạng thái. Class lạ (DOM đổi, ví dụ .incorrect) → null = không đọc được,
   * KHÔNG âm thầm thành 'unanswered'. Câu có trạng thái null bị bỏ khỏi danh sách (unknown không bao giờ thành số).
   */
  const TAG_ITEM_KNOWN = new Set(['result-question-item', 'correct', 'wrong', 'active', 'disabled']);
  function tagQuestionStatus(a) {
    if (hasClass(a, 'correct')) return 'correct';
    if (hasClass(a, 'wrong')) return 'wrong';
    const cls = a && a.classList ? [...a.classList] : String((a && a.className) || '').split(/\s+/).filter(Boolean);
    return cls.some((c) => !TAG_ITEM_KNOWN.has(c) && !/^(?:btn|text|bg|me|ms|mx|my|px|py|p|m)-/.test(c)) ? null : 'unanswered';
  }

  function parseTagStats(doc, reg) {
    const tables = reg.queryAll('result.tagTable', doc);
    const groups = [];
    for (const table of tables) {
      const pane = table.closest('[id^="nav-partpart-"], #nav-overview');
      const scope = pane ? (pane.id === 'nav-overview' ? 'overview' : pane.id.replace('nav-partpart-', 'part-')) : 'unknown';
      const rows = [];
      for (const tr of table.querySelectorAll('tbody tr')) {
        const tds = tr.querySelectorAll('td');
        if (tds.length < 5) continue;
        const label = text(tds[0]).slice(0, 120);
        if (!label) continue;
        const questions = [];
        for (const a of reg.queryAll('result.tagQuestionItem', tr)) {
          const n = U.parseIntSafe(text(a));
          if (n == null) continue;
          const status = tagQuestionStatus(a);
          if (status == null) continue; // class lạ → không đọc được, không đoán
          questions.push({ questionNumber: n, status });
        }
        rows.push({
          tagLabel: label,
          correctCount: U.parseIntSafe(text(tds[1])),
          wrongCount: U.parseIntSafe(text(tds[2])),
          skippedCount: U.parseIntSafe(text(tds[3])),
          study4ReportedAccuracy: U.parsePercent(text(tds[4])),
          questions,
        });
      }
      if (rows.length) groups.push({ scope, rows });
    }
    return { groups, parserVersion: PARSER_VERSION, status: groups.length ? FS.VERIFIED : FS.MISSING };
  }

  /** Bản tóm tắt rỗng khi tính năng thu thập đang tắt (mọi trường = null, status not_collected). */
  function notCollectedSummary() {
    const names = [
      'totalQuestions',
      'correctCount',
      'wrongCount',
      'skippedCount',
      'attemptedCount',
      'study4ReportedAccuracy',
      'attemptedAccuracy',
      'overallAccuracy',
      'completionDurationSec',
      'scaledScore',
      'listeningScore',
      'readingScore',
    ];
    const s = { fieldStatus: {} };
    for (const n of names) {
      s[n] = null;
      s.fieldStatus[n] = FS.NOT_COLLECTED;
    }
    s.consistency = { sumMatchesTotal: null, correctMatchesRatio: null };
    s.source = 'not_collected';
    s.parserVersion = PARSER_VERSION;
    return s;
  }

  /**
   * WP1.2 (IDA-01-003): kiểm tra số liệu tự nhập trước khi lưu. Trả mã lỗi hoặc null.
   * Đúng > tổng, đúng + sai (+ bỏ trống) > tổng là số liệu mâu thuẫn → không lưu (máy chủ cũng từ chối).
   */
  function manualIssues({ totalQuestions, correctCount, wrongCount, skippedCount } = {}) {
    const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.floor(Number(v)));
    const t = num(totalQuestions);
    const c = num(correctCount);
    const w = num(wrongCount);
    const k = num(skippedCount);
    if (t == null) return null;
    if ((c != null && c > t) || (w != null && w > t) || (k != null && k > t)) return 'count_exceeds_total';
    if ((c || 0) + (w || 0) + (k || 0) > t) return 'sum_exceeds_total';
    return null;
  }

  /** Người dùng tự nhập số liệu (luôn được phép). Tính lại các trường dẫn xuất. */
  function manualSummary({ totalQuestions, correctCount, wrongCount, skippedCount, completionDurationSec }) {
    const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.floor(Number(v)));
    const s = notCollectedSummary();
    const set = (k, v) => {
      s[k] = v;
      s.fieldStatus[k] = v == null ? FS.MISSING : FS.MANUAL;
    };
    set('totalQuestions', num(totalQuestions));
    set('correctCount', num(correctCount));
    set('wrongCount', num(wrongCount));
    set('skippedCount', num(skippedCount));
    set('completionDurationSec', num(completionDurationSec));
    const att = s.correctCount != null && s.wrongCount != null ? s.correctCount + s.wrongCount : null;
    s.attemptedCount = att;
    s.fieldStatus.attemptedCount = att == null ? FS.MISSING : FS.DERIVED;
    s.attemptedAccuracy = att ? U.round((s.correctCount / att) * 100, 2) : null;
    // WP1.2 (IDA-01-003): thiếu số liệu → MISSING; chỉ chia cho 0 (đã làm 0 câu) mới là UNDEFINED.
    s.fieldStatus.attemptedAccuracy = s.attemptedAccuracy != null ? FS.DERIVED : att === 0 ? FS.UNDEFINED : FS.MISSING;
    const overall = s.totalQuestions && s.correctCount != null ? U.round((s.correctCount / s.totalQuestions) * 100, 2) : null;
    // Tỷ lệ > 100% là số liệu mâu thuẫn → không lưu thành giá trị (null), không bao giờ hiển thị 150%.
    s.overallAccuracy = overall != null && overall <= 100 ? overall : null;
    s.fieldStatus.overallAccuracy =
      s.overallAccuracy != null ? FS.DERIVED : s.totalQuestions === 0 || overall != null ? FS.UNDEFINED : FS.MISSING;
    s.fieldStatus.study4ReportedAccuracy = FS.MISSING;
    s.fieldStatus.scaledScore = FS.UNVERIFIED;
    s.fieldStatus.listeningScore = FS.UNVERIFIED;
    s.fieldStatus.readingScore = FS.UNVERIFIED;
    if (s.correctCount != null && s.wrongCount != null && s.skippedCount != null && s.totalQuestions != null) {
      s.consistency.sumMatchesTotal = s.correctCount + s.wrongCount + s.skippedCount === s.totalQuestions;
    }
    s.source = 'manual_entry';
    return s;
  }

  const ResultParser = { PARSER_VERSION, parseSummary, parseTagStats, notCollectedSummary, manualSummary, manualIssues, tagQuestionStatus };
  LAC.ResultParser = ResultParser;
  if (typeof module !== 'undefined' && module.exports) module.exports = ResultParser;
})(typeof globalThis !== 'undefined' ? globalThis : self);
