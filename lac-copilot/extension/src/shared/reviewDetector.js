/*
 * LAC AI Copilot — ReviewDetector
 * Trang chữa đề (…/results/{id}/details/):
 *  - Xác nhận đây là trang chữa đề (có #test-content, KHÔNG có form.test-form, radio disabled).
 *  - (Chỉ khi người dùng bật) đọc TRẠNG THÁI đúng/sai/bỏ trống theo qid từ ô điều hướng.
 *  - Tìm qid của nút "Giải thích"/"Transcript" người dùng vừa bấm (để ghi QUESTION_REVIEWED).
 * KHÔNG đọc: lựa chọn A/B/C/D, đáp án đúng, transcript, giải thích, dịch nghĩa.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util || require('./util.js');

  function detect(doc, reg) {
    const hasContent = reg.exists('review.testContent', doc);
    const hasForm = reg.exists('exam.form', doc);
    const disabledRadios = reg.count('review.disabledRadio', doc);
    const navItems = reg.count('review.navItem', doc);
    return {
      isReview: hasContent && !hasForm,
      evidence: { hasContent, hasForm, disabledRadios, navItems },
    };
  }

  function statusFromClasses(el) {
    const cl = el.classList;
    if (cl.contains('correct')) return 'correct';
    if (cl.contains('wrong')) return 'wrong';
    if (cl.contains('unanswered')) return 'unanswered';
    return null;
  }

  /** [{qid, questionNumber, status}] — chỉ metadata trạng thái, không có nội dung. */
  function parseQuestionStatuses(doc, reg) {
    const out = [];
    const seen = new Set();
    for (const item of reg.queryAll('review.navItem', doc)) {
      const qid = item.getAttribute('data-qid');
      if (!qid || !/^\d+$/.test(qid) || seen.has(qid)) continue;
      seen.add(qid);
      out.push({
        qid,
        questionNumber: U.parseIntSafe(item.textContent),
        status: statusFromClasses(item), // null = không xác định (không đoán)
      });
    }
    const counts = { correct: 0, wrong: 0, unanswered: 0, unknown: 0 };
    for (const q of out) counts[q.status || 'unknown']++;
    return { questions: out, counts, total: out.length };
  }

  /** qid của câu chứa nút người dùng bấm (explanation/transcript). */
  function qidForToggle(el, reg) {
    if (!el) return null;
    const href = el.getAttribute('href') || '';
    const m = href.match(/^#questionexplanation-(\d+)$/);
    if (m) return m[1];
    const item = el.closest('.question-item-wrapper, .question-group-wrapper');
    const qw = item ? reg.query('exam.questionWrapper', item) : null;
    const qid = qw ? qw.getAttribute('data-qid') : null;
    return qid && /^\d+$/.test(qid) ? qid : null;
  }

  function qidFromDataHref(el) {
    const h = (el && el.getAttribute('data-href')) || '';
    const m = h.match(/\/q\/(\d+)\//);
    return m ? m[1] : null;
  }

  const ReviewDetector = { detect, parseQuestionStatuses, qidForToggle, qidFromDataHref };
  LAC.ReviewDetector = ReviewDetector;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReviewDetector;
})(typeof globalThis !== 'undefined' ? globalThis : self);
