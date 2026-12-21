/*
 * LAC AI Copilot — ReviewLog (schema 1.3.0, Phase 6B WP1) — nhật ký ôn CHỈ-THÊM + phát lại SRS có thứ tự xác định.
 *
 * Nguồn sự thật của lịch ôn là nhật ký, KHÔNG phải trường srs của Knowledge (srs chỉ là bản dẫn xuất / cache).
 * Mỗi mục nhật ký (ReviewEntry):
 *   { reviewId(uuid), knowledgeId(uuid), kind: 'graded'|'status_set', grade: again|hard|good|null, status: LearningStatus|null,
 *     reviewedAt(ms, đồng hồ thiết bị), installId(uuid ngẫu nhiên của bản cài — không phải định danh người dùng/thiết bị phần cứng),
 *     clientSeq(số nguyên tăng đơn điệu trong một bản cài), effectiveAt(ms|null — máy chủ tính), clockSkew(bool),
 *     schemaVersion, createdAt, testData }
 *
 * Bất biến:
 *   • Chỉ-thêm: không sửa, không xoá từng mục (chỉ xoá theo mục kiến thức bị xoá / xoá toàn bộ).
 *   • Thứ tự phát lại = (effectiveAt ?? reviewedAt, installId, clientSeq, reviewId) — thứ tự TOÀN PHẦN, không phụ thuộc thứ tự nhận.
 *   • Cùng reviewId + cùng nội dung → trùng (bỏ qua); cùng reviewId + khác nội dung → xung đột (giữ bản đầu, không ghi đè).
 *   • Lệch đồng hồ: effectiveAt = min(reviewedAt, receivedAt + 5 phút); lệch tương lai > 5 phút → kẹp + cờ clockSkew (không lỗi).
 *   • Trong một bản cài, reviewedAt được ép đơn điệu (≥ lần trước + 1 ms) → đồng hồ chạy lùi không đảo thứ tự lượt ôn.
 * Thuật toán (giống prototype WP-UX V2, tính bằng số nguyên để SQL cho kết quả y hệt — eos.knowledge_srs_replay):
 *   again: interval = 1, lapses+1, ease −0,20 (tối thiểu 1,30), streak = 0
 *   hard : interval = max(1, round(max(interval,1) × 1,2)), streak = 0
 *   good : interval = 0→1, 1→3, còn lại round(interval × ease); streak+1
 *   SRS v2 (ADR-0007, PO duyệt 2026-12-21) — "ôn sớm không giãn": lượt graded là SỚM khi mục đã có lịch (reviewCount > 0, dueAt ≠ null)
 *   và effAt < dueAt − 24 giờ (tuyệt đối, không theo múi giờ). good sớm: chỉ ghi nhận (reviewCount, lastGrade, lastReviewId,
 *   lastReviewedAt) — interval, ease, streak, dueAt GIỮ NGUYÊN; hard sớm: như good sớm nhưng streak = 0; again sớm: như v1 (củng cố).
 *   "Sớm" được SUY RA khi phát lại từ trạng thái ngay trước lượt → không thêm trường, không đổi nhật ký; SQL eos.srs_replay (0014) y hệt.
 *   Mọi khoảng bị kẹp ≤ MAX_INTERVAL_DAYS (3650 ngày, đồng nhất SQL) — tính bằng số an toàn TRƯỚC khi kẹp (F-02).
 *   testData: là NỘI DUNG bất biến của mục (đổi cờ trên cùng reviewId = xung đột, không âm thầm bỏ cờ). Lượt ôn testData không bao
 *   giờ ảnh hưởng SRS/trạng thái của mục học thật (replay với parentTestData = false bỏ qua chúng) (F-07).
 *   status_set: đặt trạng thái thủ công; lượt chấm điểm sau đó xoá trạng thái thủ công (sự kiện sau thắng), trừ 'archived'.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || (typeof require === 'function' ? require('./constants.js') : null);

  const DAY_MS = 86400000;
  /** Phiên bản thuật toán phát lại (thuộc tính của MÃ, không của dữ liệu). = db_meta 'srs_algorithm_version' của migration 0014. */
  const SRS_ALGORITHM_VERSION = 2;
  /** ADR-0007: lượt ôn sớm hơn hạn quá ngưỡng này (24 giờ tuyệt đối) là "ôn sớm". */
  const EARLY_THRESHOLD_MS = DAY_MS;
  const SKEW_MS = 5 * 60000;
  const EASE0 = 250; // ease × 100
  const EASE_MIN = 130;
  const MAX_INTERVAL_DAYS = (C && C.KnowledgeLimits && C.KnowledgeLimits.maxIntervalDays) || 3650;
  const capIv = (x) => Math.min(MAX_INTERVAL_DAYS, x);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const isMs = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 946684800000 && v <= 4102444800000;
  const ENTRY_KEYS = ['reviewId', 'knowledgeId', 'kind', 'grade', 'status', 'reviewedAt', 'installId', 'clientSeq', 'effectiveAt', 'clockSkew', 'schemaVersion', 'createdAt', 'testData'];
  /** Trường NỘI DUNG (bất biến) — dùng phát hiện trùng / xung đột. effectiveAt/clockSkew do máy chủ gán nên không tính. */
  const CONTENT_KEYS = ['reviewId', 'knowledgeId', 'kind', 'grade', 'status', 'reviewedAt', 'installId', 'clientSeq', 'testData'];

  /** Kiểm tra một mục; trả mã lỗi hoặc null. */
  function entryError(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return 'record_not_object';
    for (const k of Object.keys(e)) if (!ENTRY_KEYS.includes(k)) return 'unknown_field';
    if (!UUID.test(String(e.reviewId))) return 'invalid_field:reviewId';
    if (!UUID.test(String(e.knowledgeId))) return 'invalid_field:knowledgeId';
    if (!UUID.test(String(e.installId))) return 'invalid_field:installId';
    if (e.kind === 'graded') {
      if (!C.ReviewGrade.includes(e.grade) || e.status != null) return 'invalid_field:grade';
    } else if (e.kind === 'status_set') {
      if (e.grade != null || (e.status !== null && !C.LearningStatus.includes(e.status))) return 'invalid_field:status';
    } else return 'invalid_field:kind';
    if (!isMs(e.reviewedAt)) return 'invalid_field:reviewedAt';
    if (!Number.isInteger(e.clientSeq) || e.clientSeq < 1 || e.clientSeq > 1e12) return 'invalid_field:clientSeq';
    if (e.effectiveAt != null && !isMs(e.effectiveAt)) return 'invalid_field:effectiveAt';
    if (e.testData != null && typeof e.testData !== 'boolean') return 'invalid_field:testData';
    return null;
  }

  const contentOf = (e) => CONTENT_KEYS.map((k) => (k === 'testData' ? !!e[k] : e[k] === undefined ? null : e[k]));
  const sameContent = (a, b) => JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b));

  /** Thời điểm hiệu lực: máy chủ đã gán → dùng; chưa đồng bộ → reviewedAt cục bộ. */
  const effAt = (e) => (Number.isFinite(e.effectiveAt) ? e.effectiveAt : e.reviewedAt);
  const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  /** Thứ tự toàn phần (effectiveAt, installId, clientSeq, reviewId). So chuỗi theo điểm mã (giống COLLATE "C" ở SQL). */
  function compare(a, b) {
    return effAt(a) - effAt(b) || cmpStr(String(a.installId), String(b.installId)) || a.clientSeq - b.clientSeq || cmpStr(String(a.reviewId), String(b.reviewId));
  }

  /** Máy chủ (và test) tính effectiveAt + cờ lệch đồng hồ cho mục nhận lúc receivedAt. Ôn ngoại tuyến lâu (quá khứ xa) vẫn hợp lệ. */
  function effectiveFor(reviewedAt, receivedAt) {
    const cap = receivedAt + SKEW_MS;
    return reviewedAt > cap ? { effectiveAt: receivedAt, clockSkew: true } : { effectiveAt: reviewedAt, clockSkew: false };
  }

  /**
   * Hợp nhất nhiều nguồn nhật ký (vd. hai thiết bị) — idempotent, giao hoán.
   * @returns {{ entries: object[], duplicates: number, conflicts: Array<{reviewId, kept, rejected}> }}
   */
  function merge(...lists) {
    const byId = new Map();
    let duplicates = 0;
    const conflicts = [];
    for (const list of lists) {
      for (const e of list || []) {
        if (entryError(e)) continue;
        const prev = byId.get(e.reviewId);
        if (!prev) {
          byId.set(e.reviewId, e);
          continue;
        }
        if (sameContent(prev, e)) {
          duplicates++;
          // Bản có effectiveAt của máy chủ thắng (hội tụ); không bao giờ thay nội dung.
          if (!Number.isFinite(prev.effectiveAt) && Number.isFinite(e.effectiveAt)) byId.set(e.reviewId, { ...prev, effectiveAt: e.effectiveAt, clockSkew: !!e.clockSkew });
        } else {
          // Không ghi đè: giữ bản có thứ tự nhỏ hơn theo nội dung (xác định, không phụ thuộc thứ tự nhận).
          const [kept, rejected] = JSON.stringify(contentOf(prev)) <= JSON.stringify(contentOf(e)) ? [prev, e] : [e, prev];
          byId.set(e.reviewId, kept);
          conflicts.push({ reviewId: e.reviewId, kept, rejected });
        }
      }
    }
    return { entries: [...byId.values()].sort(compare), duplicates, conflicts };
  }

  function initialState() {
    return { intervalDays: 0, ease100: EASE0, lapses: 0, streak: 0, reviewCount: 0, lastGrade: null, lastReviewId: null, lastReviewedAt: null, dueAt: null, statusSet: null };
  }

  /** ADR-0007: lượt `e` có phải ôn SỚM so với trạng thái `s` ngay trước nó không (suy ra khi phát lại, không lưu). */
  function isEarly(s, e) {
    return !!e && e.kind === 'graded' && s.reviewCount > 0 && Number.isFinite(s.dueAt) && effAt(e) < s.dueAt - EARLY_THRESHOLD_MS;
  }

  /** Áp một lượt (thuần). Số nguyên: round(x × ease/100) = floor((x × ease100 + 50) / 100). */
  function step(s, e) {
    const n = { ...s };
    if (e.kind === 'status_set') {
      n.statusSet = e.status;
      return n;
    }
    if (e.grade !== 'again' && isEarly(s, e)) {
      // v2: ôn sớm được GHI NHẬN nhưng không giãn (cũng không rút) lịch; "hard" sớm chỉ đặt lại chuỗi nhớ.
      if (e.grade === 'hard') n.streak = 0;
      n.reviewCount = s.reviewCount + 1;
      n.lastGrade = e.grade;
      n.lastReviewId = e.reviewId;
      n.lastReviewedAt = effAt(e);
      if (n.statusSet !== 'archived') n.statusSet = null;
      return n;
    }
    const iv = s.intervalDays;
    if (e.grade === 'again') {
      n.intervalDays = 1;
      n.lapses = s.lapses + 1;
      n.ease100 = Math.max(EASE_MIN, s.ease100 - 20);
      n.streak = 0;
    } else if (e.grade === 'hard') {
      n.intervalDays = capIv(Math.max(1, Math.floor((Math.max(iv, 1) * 120 + 50) / 100)));
      n.streak = 0;
    } else {
      n.intervalDays = capIv(iv === 0 ? 1 : iv === 1 ? 3 : Math.floor((iv * s.ease100 + 50) / 100));
      n.streak = s.streak + 1;
    }
    n.reviewCount = s.reviewCount + 1;
    n.lastGrade = e.grade;
    n.lastReviewId = e.reviewId;
    n.lastReviewedAt = effAt(e);
    n.dueAt = effAt(e) + n.intervalDays * DAY_MS;
    if (n.statusSet !== 'archived') n.statusSet = null;
    return n;
  }

  /** Trạng thái học + mức thành thạo dẫn xuất từ trạng thái phát lại. */
  function derive(s) {
    let learningStatus;
    if (s.statusSet) learningStatus = s.statusSet;
    else if (s.reviewCount === 0) learningStatus = 'new';
    else if (s.intervalDays >= 30 && s.streak >= 2) learningStatus = 'mastered';
    else if (s.intervalDays >= 7) learningStatus = 'reviewing';
    else learningStatus = 'learning';
    const level = learningStatus === 'mastered' && s.statusSet === 'mastered' ? 5 : Math.min(5, s.streak + (s.intervalDays >= 30 ? 1 : 0));
    return { learningStatus, masteryLevel: level };
  }

  /**
   * Phát lại nhật ký của MỘT mục (lọc theo knowledgeId nếu truyền). Mục bị xoá: gọi với danh sách rỗng (bia mộ thắng).
   * opts.parentTestData: cờ testData của mục cha. Mục THẬT (false) bỏ qua lượt ôn testData (dữ liệu test không ảnh hưởng SRS thật);
   * mục test (true) dùng mọi lượt. Không truyền → coi như mục thật.
   * @returns {{srs: object|null, learningStatus: string, masteryLevel: number, applied: number}}
   */
  function replay(entries, knowledgeId, opts = {}) {
    const parentTest = !!(opts && opts.parentTestData);
    const list = (entries || []).filter((e) => !entryError(e) && (!knowledgeId || e.knowledgeId === knowledgeId) && (parentTest || !e.testData));
    const { entries: ordered } = merge(list);
    let s = initialState();
    for (const e of ordered) s = step(s, e);
    const d = derive(s);
    const srs =
      s.reviewCount === 0
        ? null
        : {
            dueAt: s.dueAt,
            intervalDays: s.intervalDays,
            ease: s.ease100 / 100,
            lapses: s.lapses,
            streak: s.streak,
            reviewCount: s.reviewCount,
            lastGrade: s.lastGrade,
            lastReviewId: s.lastReviewId,
            lastReviewedAt: s.lastReviewedAt,
          };
    return { srs, statusSet: s.statusSet, learningStatus: d.learningStatus, masteryLevel: d.masteryLevel, applied: ordered.length };
  }

  /**
   * Tạo mục mới trên máy (không ghi DB). `prev` = { lastReviewedAt, lastSeq } của bản cài → ép đơn điệu.
   * @returns {{entry, cursor}} cursor mới để lưu vào meta.
   */
  function createEntry({ reviewId, knowledgeId, kind = 'graded', grade = null, status = null, now, installId, cursor, testData = false }) {
    const c = cursor || { lastReviewedAt: 0, lastSeq: 0 };
    const reviewedAt = Math.max(now, (c.lastReviewedAt || 0) + 1);
    const clientSeq = (c.lastSeq || 0) + 1;
    const entry = {
      reviewId, knowledgeId, kind, grade: kind === 'graded' ? grade : null, status: kind === 'status_set' ? status : null,
      reviewedAt, installId, clientSeq, effectiveAt: null, clockSkew: false, schemaVersion: C.SCHEMA_VERSION, createdAt: now, testData: !!testData,
    };
    const err = entryError(entry);
    if (err) throw Object.assign(new Error(err), { code: err });
    return { entry, cursor: { lastReviewedAt: reviewedAt, lastSeq: clientSeq } };
  }

  /**
   * Bản dẫn xuất của mục từ kết quả replay (dùng chung cho appendReview và nhập JSON — F-04): srs, learningStatus, mastery.
   * Không đổi updatedAt (bên gọi quyết định). Mục không có lượt ôn nào: srs = null, GIỮ learningStatus/mastery hiện có
   * (vd. mastery thủ công từ 1.2, hoặc trạng thái đặt tay) — không bịa trạng thái.
   */
  function applyToKnowledge(k, rp) {
    if (!rp || rp.applied === 0) return { ...k, srs: null };
    const level = rp.masteryLevel;
    const m = k.mastery || {};
    return {
      ...k,
      srs: rp.srs,
      learningStatus: rp.learningStatus,
      mastery: { ...m, level, label: (C.MasteryLevel.find((x) => x.level === level) || {}).label, reviewCount: rp.srs ? rp.srs.reviewCount : m.reviewCount || 0, lastReviewedAt: rp.srs ? rp.srs.lastReviewedAt : m.lastReviewedAt || null },
    };
  }

  const ReviewLog = { SRS_ALGORITHM_VERSION, EARLY_THRESHOLD_MS, isEarly, DAY_MS, SKEW_MS, MAX_INTERVAL_DAYS, ENTRY_KEYS, applyToKnowledge, CONTENT_KEYS, entryError, sameContent, compare, effectiveFor, merge, initialState, step, derive, replay, createEntry };
  LAC.ReviewLog = ReviewLog;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReviewLog;
})(typeof globalThis !== 'undefined' ? globalThis : self);
