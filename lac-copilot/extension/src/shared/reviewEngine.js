/*
 * LAC AI Copilot — ReviewEngine (Phase 6C WP5 — Smart Review Engine). Hàm THUẦN: không IndexedDB, không mạng, không AI.
 *
 * Nguồn sự thật của lịch ôn là NHẬT KÝ ÔN (ReviewLog.replay — thuật toán WP1, KHÔNG đổi). Engine này chỉ:
 *   • Lịch theo NGÀY (giờ máy, hoặc độ lệch cố định cho test): "hôm nay" = [0h, 0h hôm sau). Mục có dueAt trước 0h hôm sau là "đến hạn"
 *     (ôn theo ngày, không theo phút). Dùng Date cục bộ → đúng DST và năm nhuận.
 *   • Phân nhóm hàng đợi: quá hạn · đến hạn hôm nay · mới · cần củng cố · đã vững · sắp tới; ôn sớm = mục đã có lịch nhưng chưa đến hạn,
 *     CHỈ khi người dùng chọn.
 *   • Không phạt khi bỏ học: mục quá hạn bao lâu cũng chỉ là "quá hạn"; lượt ôn kế tiếp tính từ lúc ôn (thuật toán WP1), không trừ ease.
 *   • Đồng hồ thiết bị từng chạy nhanh (lượt ôn gần nhất ở TƯƠNG LAI quá 5 phút) → lịch tính lại từ "bây giờ" để mục không bị giấu
 *     (chỉ cho hiển thị; máy chủ kẹp effectiveAt khi đồng bộ).
 *   • Trích nội dung bài tập CHỈ từ dữ liệu người dùng đã lưu (nghĩa, câu ví dụ do người dùng viết, cách viết đúng/sai). Thiếu dữ liệu →
 *     bỏ qua mục ở chế độ đó, không bịa.
 *   • Không đưa vào ôn: mục không phải 'confirmed' (bản nháp AI / bị từ chối), mục đã lưu trữ, "Chờ bổ sung", nhận xét (insight),
 *     mục dữ liệu thử (testData). Mục đã xoá không còn trong store nên không bao giờ có mặt.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const req = (p) => (typeof require === 'function' ? require(p) : null);
  const C = LAC.Constants || req('./constants.js');
  const KM = LAC.KnowledgeModel || req('./knowledgeModel.js');
  const RL = LAC.ReviewLog || req('./reviewLog.js');

  const DAY = 86400000;
  const SKEW_MS = 5 * 60000;
  const LIMITS = Object.freeze({ sessionCap: 10, newPerSession: 5, matchPairs: 4, matchMin: 2, trendMinWeeks: 3, trendMinReviews: 20, historyWeeks: 6, upcomingDays: 7 });
  const GROUPS = Object.freeze(['overdue', 'dueToday', 'new', 'consolidate', 'mastered', 'upcoming']);
  const MODES = Object.freeze(['flash', 'cloze', 'fix', 'match', 'mix']);
  const VOCABISH = Object.freeze(['vocabulary', 'paraphrase', 'collocation', 'phrasalVerb', 'idiom']);
  const MATCH_TYPES = Object.freeze(['vocabulary', 'collocation', 'phrasalVerb', 'idiom']);

  const filled = (v) => typeof v === 'string' && v.trim().length > 0;
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const firstFilled = (f, keys) => {
    for (const k of keys) if (filled(f[k])) return f[k].trim();
    return '';
  };

  // ------------------------------------------------------------------ lịch theo ngày
  /**
   * offsetMinutes: số phút lệch so với UTC (vd. +420 cho UTC+7) — chỉ để test xác định; bỏ trống = giờ địa phương của máy (Date).
   */
  function dayStart(ms, offsetMinutes) {
    if (Number.isFinite(offsetMinutes)) {
      const off = offsetMinutes * 60000;
      return Math.floor((ms + off) / DAY) * DAY - off;
    }
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  function addDays(dayStartMs, n, offsetMinutes) {
    if (Number.isFinite(offsetMinutes)) return dayStartMs + n * DAY;
    const d = new Date(dayStartMs);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  }
  function calendar(now, offsetMinutes) {
    if (!Number.isFinite(now)) throw Object.assign(new Error('invalid_now'), { code: 'invalid_now' });
    const today = dayStart(now, offsetMinutes);
    return { now, offsetMinutes: Number.isFinite(offsetMinutes) ? offsetMinutes : null, today, tomorrow: addDays(today, 1, offsetMinutes), day: (n) => addDays(today, n, offsetMinutes) };
  }

  // ------------------------------------------------------------------ điều kiện vào ôn
  /** 'ok' hoặc lý do loại: draft | rejected | test_data | archived | not_reviewable | incomplete | invalid. */
  function eligibility(k, statusSet) {
    if (!k || typeof k !== 'object' || !k.knowledgeId) return 'invalid';
    const rs = k.reviewState || C.ReviewState.CONFIRMED;
    if (rs === C.ReviewState.DRAFT) return 'draft';
    if (rs !== C.ReviewState.CONFIRMED) return 'rejected';
    if (k.testData) return 'test_data';
    const archived = statusSet !== undefined ? statusSet === 'archived' : k.learningStatus === 'archived';
    if (archived) return 'archived';
    // Lưu trữ đã xét ở trên theo NHẬT KÝ (statusSet); ở đây chỉ hỏi "đủ nội dung để ôn chưa".
    const r = KM.reviewReadiness({ ...k, learningStatus: 'new' });
    if (r === 'not_reviewable') return 'not_reviewable';
    if (r === 'incomplete') return 'incomplete';
    return 'ok';
  }

  // ------------------------------------------------------------------ trạng thái mục từ nhật ký
  /**
   * @returns {{ srs, statusSet, learningStatus, reviewCount, dueAt, lastReviewedAt, clockAnomaly }}
   *   srs = null khi chưa có lượt chấm điểm nào. dueAt đã hiệu chỉnh nếu đồng hồ từng chạy nhanh.
   */
  function itemState(k, entries, now) {
    const rp = RL.replay(entries || [], k.knowledgeId, { parentTestData: !!k.testData });
    const srs = rp.srs;
    let dueAt = srs && Number.isFinite(srs.dueAt) ? srs.dueAt : null;
    let clockAnomaly = false;
    if (srs && Number.isFinite(srs.lastReviewedAt) && srs.lastReviewedAt > now + SKEW_MS) {
      clockAnomaly = true;
      dueAt = now + srs.intervalDays * DAY;
    }
    const statusSet = rp.applied > 0 ? rp.statusSet : undefined;
    const learningStatus = rp.applied > 0 ? rp.learningStatus : C.LearningStatus.includes(k.learningStatus) ? k.learningStatus : 'new';
    return { srs, statusSet, learningStatus, reviewCount: srs ? srs.reviewCount : 0, dueAt, lastReviewedAt: srs ? srs.lastReviewedAt : null, clockAnomaly };
  }

  /** Nhóm chính (một mục chỉ thuộc một nhóm). */
  function classify(st, cal) {
    const manualMastered = st.statusSet === 'mastered' || (st.statusSet === undefined && st.learningStatus === 'mastered' && !st.srs);
    if (manualMastered) return 'mastered'; // "Đánh dấu đã thuộc": người dùng chủ động — không đưa vào hàng đến hạn
    if (!st.srs) return 'new';
    if (st.dueAt < cal.today) return 'overdue';
    if (st.dueAt < cal.tomorrow) return 'dueToday';
    if (st.learningStatus === 'mastered') return 'mastered';
    if (st.srs.lastGrade === 'again' || st.srs.lastGrade === 'hard' || (st.srs.lapses > 0 && st.srs.streak < 2)) return 'consolidate';
    return 'upcoming';
  }
  /** Mức "chật vật" để ưu tiên: từng trả lời sai trước. */
  function struggle(st) {
    if (!st.srs) return 3;
    if (st.srs.lastGrade === 'again') return 0;
    if (st.srs.lastGrade === 'hard') return 1;
    return st.srs.lapses > 0 ? 2 : 3;
  }

  // ------------------------------------------------------------------ nội dung bài tập (chỉ dữ liệu đã lưu)
  const termOf = (k) => str(k.title) || firstFilled(k.fields || {}, ['term', 'phrase', 'original', 'point', 'category']);
  function meaningOf(k) {
    const f = k.fields || {};
    if (k.type === 'paraphrase') return firstFilled(f, ['meaning', 'meaningVi', 'paraphrase']);
    return firstFilled(f, ['meaning', 'meaningVi']);
  }
  /** Câu ví dụ DO NGƯỜI DÙNG VIẾT: context (authoredBy user, sourceKind ≠ none) hoặc ô "Ví dụ do bạn tự viết". */
  function userSentence(k) {
    const c = k.context;
    if (c && c.authoredBy === 'user' && c.sourceKind !== 'none' && filled(c.text)) return c.text.trim();
    const f = k.fields || {};
    return filled(f.example) ? f.example.trim() : '';
  }
  function backOf(k) {
    const f = k.fields || {};
    switch (k.type) {
      case 'grammar': return ['pattern', 'usage', 'rule'].map((x) => str(f[x])).filter(Boolean).join(' — ');
      case 'tip': return firstFilled(f, ['tipText', 'content']);
      case 'errorPattern': return firstFilled(f, ['right', 'remedy']);
      case 'personalNote': return firstFilled(f, ['text', 'content']);
      default: return meaningOf(k);
    }
  }
  function frontOf(k) {
    if (k.type === 'errorPattern') return firstFilled(k.fields || {}, ['wrong', 'description']) || termOf(k);
    return termOf(k);
  }

  // Chuẩn hoá đáp án: một quy tắc cho mọi chế độ (không mờ, không AI).
  const QUOTES = /[\u2018\u2019\u201A\u201B\u02BC\u0060\u00B4]/g;
  const DQUOTES = /[\u201C\u201D\u201E\u201F]/g;
  const DASHES = /[\u2010-\u2015\u2212]/g;
  function normAnswer(s) {
    return String(s == null ? '' : s)
      .normalize('NFKC')
      .replace(QUOTES, "'")
      .replace(DQUOTES, '"')
      .replace(DASHES, '-')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[\s.,;:!?"'()]+|[\s.,;:!?"'()]+$/g, '')
      .trim();
  }
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Biên từ có dấu nháy / gạch nối thuộc về từ (don't, well-known).
  const W = "[\\p{L}\\p{N}'-]";

  /** Gốc đơn giản cho một từ: allocate → allocat, study → stud, offices → office. null nếu quá ngắn. */
  function stemOf(word) {
    let w = word.toLowerCase();
    if (/ies$/.test(w)) w = w.slice(0, -3) + 'y';
    else if (/(sses|ches|shes|xes)$/.test(w)) w = w.slice(0, -2);
    else if (/[^s]s$/.test(w)) w = w.slice(0, -1);
    if (/[ey]$/.test(w) && w.length > 4) w = w.slice(0, -1);
    return w.length >= 4 ? w : null;
  }

  /**
   * Điền từ: che THUẬT NGỮ trong câu ví dụ do người dùng viết. null nếu không đủ dữ liệu hoặc mơ hồ
   * (không có câu, câu không chứa từ, từ xuất hiện > 1 lần, câu chỉ gồm đúng từ đó, thuật ngữ có ký hiệu thay thế sb/sth/…).
   */
  function clozeOf(k) {
    if (!k || !VOCABISH.includes(k.type)) return null;
    const sentence = userSentence(k);
    const term = termOf(k);
    if (!sentence || !term || /[≈/…]|\.\.\./.test(term) || /\b(sb|sth|someone|something)\b/i.test(term)) return null;
    const findAll = (re) => [...sentence.matchAll(re)];
    let hits = findAll(new RegExp(`(?<!${W})${reEsc(term)}(?!${W})`, 'giu'));
    if (!hits.length && !/\s/.test(term)) {
      const stem = stemOf(term);
      if (stem) hits = findAll(new RegExp(`(?<!${W})${reEsc(stem)}[\\p{L}]{0,4}(?!${W})`, 'giu'));
    }
    if (hits.length !== 1) return null;
    const m = hits[0];
    const before = sentence.slice(0, m.index);
    const after = sentence.slice(m.index + m[0].length);
    const word = /[\p{L}\p{N}]/u;
    if (!word.test(before) && !word.test(after)) return null; // câu chỉ có đúng thuật ngữ (+ dấu câu) → không có ngữ cảnh
    return { before, answer: m[0], after, term, meaning: meaningOf(k), sentence };
  }
  /** Đáp án điền từ đúng khi khớp DẠNG TRONG CÂU hoặc THUẬT NGỮ gốc (sau chuẩn hoá). */
  function checkCloze(cz, given) {
    const g = normAnswer(given);
    if (!g) return null;
    return g === normAnswer(cz.answer) || g === normAnswer(cz.term);
  }

  /** Băm FNV-1a 32 bit (xác định, để sắp thứ tự lựa chọn / xáo trộn ổn định khi tải lại). */
  function hash32(s) {
    let h = 0x811c9dc5;
    for (const ch of String(s)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }
  function shuffle(arr, seed) {
    const a = [...arr];
    let x = hash32(seed) || 1;
    for (let i = a.length - 1; i > 0; i--) {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      const j = x % (i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /**
   * Sửa lỗi sai:
   *   • variant 'choice': có cả "cách viết sai" (wrong) và "cách viết đúng" (right) khác nhau → chọn 1 trong 2.
   *   • variant 'recall': chỉ có mô tả lỗi (description) + cách khắc phục (remedy) → tự nhớ cách sửa rồi tự kiểm.
   *   null nếu thiếu dữ liệu.
   */
  function fixOf(k) {
    if (!k || k.type !== 'errorPattern') return null;
    const f = k.fields || {};
    const explain = [str(f.remedy), str(f.description), str(k.note)].filter(Boolean);
    if (filled(f.wrong) && filled(f.right) && normAnswer(f.wrong) !== normAnswer(f.right)) {
      const opts = [{ key: 'wrong', text: f.wrong.trim() }, { key: 'right', text: f.right.trim() }];
      return { variant: 'choice', wrong: f.wrong.trim(), right: f.right.trim(), options: hash32(k.knowledgeId) % 2 ? opts.reverse() : opts, explain: explain.filter((x) => x !== f.right.trim()), category: str(f.category) || termOf(k) };
    }
    const problem = firstFilled(f, ['wrong', 'description']);
    const remedy = firstFilled(f, ['right', 'remedy']);
    if (!problem || !remedy || normAnswer(problem) === normAnswer(remedy)) return null;
    return { variant: 'recall', problem, remedy, explain: str(k.note) ? [str(k.note)] : [], category: str(f.category) || termOf(k) };
  }

  function matchable(k) {
    return !!k && MATCH_TYPES.includes(k.type) && filled(termOf(k)) && filled(meaningOf(k));
  }
  /**
   * Ghép từ: tối đa 4 cặp, MỖI thuật ngữ và MỖI nghĩa chỉ xuất hiện một lần (chuẩn hoá) → không bao giờ có hai đáp án đúng.
   * Cùng thuật ngữ khác senseKey (nhiều nghĩa) chỉ lấy MỘT nghĩa mỗi lượt. Thứ tự cột nghĩa xáo trộn ổn định theo seed.
   */
  function matchSet(items, seed, pairs = LIMITS.matchPairs) {
    const seenT = new Set();
    const seenM = new Set();
    const out = [];
    for (const k of items) {
      if (!matchable(k)) continue;
      const t = normAnswer(termOf(k));
      const m = normAnswer(meaningOf(k));
      if (!t || !m || seenT.has(t) || seenM.has(m)) continue;
      seenT.add(t);
      seenM.add(m);
      out.push(k);
      if (out.length >= pairs) break;
    }
    if (out.length < LIMITS.matchMin) return null;
    const ids = out.map((k) => k.knowledgeId);
    let order = shuffle(ids, 'match|' + seed);
    if (order.every((id, i) => id === ids[i])) order = [...ids.slice(1), ids[0]];
    return { ids, order, terms: Object.fromEntries(out.map((k) => [k.knowledgeId, termOf(k)])), meanings: Object.fromEntries(out.map((k) => [k.knowledgeId, meaningOf(k)])) };
  }

  /** Thẻ hiển thị (chỉ trường đã lưu). kind: flash | cloze | fix. null nếu mục không làm được ở kiểu này. */
  function cardOf(k, kind) {
    if (!k) return null;
    const f = k.fields || {};
    const base = { knowledgeId: k.knowledgeId, type: k.type, senseKey: str(k.senseKey), title: termOf(k) };
    if (kind === 'cloze') {
      const cz = clozeOf(k);
      return cz ? { ...base, kind, cloze: { before: cz.before, after: cz.after, answer: cz.answer, term: cz.term, meaning: cz.meaning } } : null;
    }
    if (kind === 'fix') {
      const fx = fixOf(k);
      return fx ? { ...base, kind, fix: fx } : null;
    }
    if (kind !== 'flash') return null;
    const back = backOf(k);
    if (!filled(frontOf(k)) || !filled(back)) return null;
    return { ...base, kind, front: frontOf(k), back, partOfSpeech: str(f.partOfSpeech), example: userSentence(k), note: str(k.note) };
  }
  const kindFits = (k, kind) => (kind === 'cloze' ? !!clozeOf(k) : kind === 'fix' ? !!fixOf(k) : kind === 'flash' ? !!cardOf(k, 'flash') : false);

  // ------------------------------------------------------------------ kế hoạch ôn
  function groupOfType(type) {
    const g = C.KnowledgeGroups.find((x) => x.types.includes(type));
    return g ? g.id : null;
  }
  function normalizeFilter(f) {
    const x = f && typeof f === 'object' ? f : {};
    const groups = Array.isArray(x.groups) ? x.groups.filter((g) => C.KnowledgeGroups.some((y) => y.id === g)) : [];
    const origins = Array.isArray(x.origins) ? x.origins.filter((o) => C.KnowledgeOrigin.includes(o)) : [];
    const out = { groups: [...new Set(groups)], origins: [...new Set(origins)] };
    // WP6.3: lọc theo phiên học (knowledge.source.sessionId) — chỉ nhận uuid hợp lệ; sai dạng → không lọc (không ném lỗi).
    // Chỉ thêm khoá khi có giá trị → hình dạng bộ lọc WP5 giữ nguyên.
    if (typeof x.sessionId === 'string' && UUID_RE.test(x.sessionId)) out.sessionId = x.sessionId;
    return out;
  }
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const passFilter = (k, flt) =>
    (!flt.groups.length || flt.groups.includes(groupOfType(k.type))) &&
    (!flt.origins.length || flt.origins.includes(k.origin || 'user')) &&
    (!flt.sessionId || (!!k.source && k.source.sessionId === flt.sessionId));

  function byKnowledge(reviewLog) {
    const map = new Map();
    for (const e of reviewLog || []) {
      if (!e || !e.knowledgeId) continue;
      if (!map.has(e.knowledgeId)) map.set(e.knowledgeId, []);
      map.get(e.knowledgeId).push(e);
    }
    return map;
  }

  /**
   * @param {{knowledge: object[], reviewLog: object[], now: number, offsetMinutes?: number, filter?: object}} a
   * @returns {{ cal, filter, entries: Array<{k, st, group}>, groups: Record<string, string[]>, counts, excluded }}
   */
  function buildPlan({ knowledge, reviewLog, now, offsetMinutes, filter } = {}) {
    const cal = calendar(now, offsetMinutes);
    const flt = normalizeFilter(filter);
    const logs = byKnowledge(reviewLog);
    const excluded = { draft: 0, rejected: 0, test_data: 0, archived: 0, not_reviewable: 0, incomplete: 0, invalid: 0 };
    const rows = [];
    for (const raw of knowledge || []) {
      if (!raw || !raw.knowledgeId) {
        excluded.invalid++;
        continue;
      }
      const k = KM.upgrade(raw);
      const st = itemState(k, logs.get(k.knowledgeId), now);
      const why = eligibility(k, st.statusSet);
      if (why !== 'ok') {
        if (passFilter(k, flt)) excluded[why] = (excluded[why] || 0) + 1;
        continue;
      }
      if (!passFilter(k, flt)) continue;
      rows.push({ k, st, group: classify(st, cal), struggle: struggle(st) });
    }
    const groups = Object.fromEntries(GROUPS.map((g) => [g, []]));
    const id = (r) => r.k.knowledgeId;
    const cmpDue = (a, b) => a.struggle - b.struggle || a.st.dueAt - b.st.dueAt || (id(a) < id(b) ? -1 : 1);
    const cmpNew = (a, b) => (a.k.createdAt || 0) - (b.k.createdAt || 0) || (id(a) < id(b) ? -1 : 1);
    const cmpLater = (a, b) => (a.st.dueAt || 0) - (b.st.dueAt || 0) || (id(a) < id(b) ? -1 : 1);
    for (const g of GROUPS) {
      const list = rows.filter((r) => r.group === g);
      list.sort(g === 'overdue' || g === 'dueToday' ? cmpDue : g === 'new' ? cmpNew : cmpLater);
      groups[g] = list;
    }
    const counts = Object.fromEntries(GROUPS.map((g) => [g, groups[g].length]));
    counts.due = counts.overdue + counts.dueToday;
    counts.early = groups.consolidate.length + groups.upcoming.length + groups.mastered.filter((r) => r.st.srs).length;
    counts.eligible = rows.length;
    return { cal, filter: flt, rows, groups, counts, excluded };
  }

  /** Hàng "ôn sớm" (chỉ khi người dùng chọn): cần củng cố trước, rồi sắp tới, rồi đã vững — đều theo dueAt. */
  function earlyPool(plan) {
    return [...plan.groups.consolidate, ...plan.groups.upcoming, ...plan.groups.mastered.filter((r) => r.st.srs)];
  }

  /**
   * Hàng của một phiên. Mặc định: đến hạn (quá hạn → hôm nay, từng sai trước) rồi mục MỚI (tối đa 5). early=true: thêm mục ôn sớm
   * (đánh dấu early) để đủ tối đa 10 thẻ. match: tối đa 4 cặp. Mỗi mục chỉ một lần.
   * @returns {{ mode, items: Array<{knowledgeId, kind, early}>, match: object|null, dueCount, newCount, earlyCount }}
   */
  function sessionQueue(plan, mode, { early = false, seed = '' } = {}) {
    if (!MODES.includes(mode)) throw Object.assign(new Error('invalid_mode'), { code: 'invalid_mode' });
    const fits = (r) => (mode === 'flash' || mode === 'mix' ? kindFits(r.k, 'flash') || kindFits(r.k, 'fix') || kindFits(r.k, 'cloze') : mode === 'match' ? matchable(r.k) : kindFits(r.k, mode));
    const due = [...plan.groups.overdue, ...plan.groups.dueToday].filter(fits);
    const fresh = plan.groups.new.filter(fits).slice(0, LIMITS.newPerSession);
    const later = early ? earlyPool(plan).filter(fits) : [];
    const tag = (rows, isEarly) => rows.map((r) => ({ r, early: isEarly }));
    const ordered = [...tag(due, false), ...tag(fresh, false), ...tag(later, true)];
    if (mode === 'match') {
      const ms = matchSet(ordered.map((x) => x.r.k), seed);
      if (!ms) return { mode, items: [], match: null, dueCount: 0, newCount: 0, earlyCount: 0 };
      const pick = ordered.filter((x) => ms.ids.includes(x.r.k.knowledgeId));
      const items = pick.map((x) => ({ knowledgeId: x.r.k.knowledgeId, kind: 'match', early: x.early }));
      return { mode, items, match: ms, ...countsOf(pick) };
    }
    const picked = ordered.slice(0, LIMITS.sessionCap);
    const items = picked.map((x, i) => ({ knowledgeId: x.r.k.knowledgeId, kind: kindFor(mode, x.r.k, i), early: x.early }));
    return { mode, items, match: null, ...countsOf(picked) };
  }
  function countsOf(picked) {
    return {
      dueCount: picked.filter((x) => !x.early && x.r.st.srs).length,
      newCount: picked.filter((x) => !x.early && !x.r.st.srs).length,
      earlyCount: picked.filter((x) => x.early).length,
    };
  }
  /** Kiểu bài cho một mục trong chế độ. mix: lỗi sai → sửa lỗi; có câu ví dụ → xen kẽ điền từ / flashcard; còn lại flashcard. */
  function kindFor(mode, k, i) {
    if (mode === 'cloze' || mode === 'fix') return mode;
    if (mode === 'flash') return kindFits(k, 'flash') ? 'flash' : kindFits(k, 'fix') ? 'fix' : 'cloze';
    if (k.type === 'errorPattern' && kindFits(k, 'fix')) return 'fix';
    if (kindFits(k, 'cloze') && (i % 2 === 0 || !kindFits(k, 'flash'))) return 'cloze';
    return kindFits(k, 'flash') ? 'flash' : 'cloze';
  }

  /** Số thẻ sẵn có cho từng chế độ (đến hạn + mới / ôn sớm) — dùng hiển thị nút. */
  function modeAvailability(plan) {
    const out = {};
    for (const m of MODES) {
      const a = sessionQueue(plan, m, { early: false, seed: 'avail' });
      const b = sessionQueue(plan, m, { early: true, seed: 'avail' });
      out[m] = { n: a.items.length, early: Math.max(0, b.items.length - a.items.length), earlyTotal: b.earlyCount };
    }
    return out;
  }

  // ------------------------------------------------------------------ tiến độ (chỉ số mô tả từ dữ liệu thật)
  /**
   * Không có phần trăm năng lực, không quy đổi TOEIC. Nhận xét xu hướng chỉ khi đủ ≥ 3 tuần có lượt ôn VÀ ≥ 20 lượt trong 6 tuần.
   */
  function progress(plan, reviewLog) {
    const { cal } = plan;
    const real = new Map();
    for (const r of plan.rows) real.set(r.k.knowledgeId, r);
    const graded = (reviewLog || []).filter((e) => e && e.kind === 'graded' && !e.testData && real.has(e.knowledgeId) && !RL.entryError(e));
    const effAt = (e) => (Number.isFinite(e.effectiveAt) ? e.effectiveAt : e.reviewedAt);
    const today = graded.filter((e) => effAt(e) >= cal.today && effAt(e) < cal.tomorrow);
    const weeks = [];
    for (let w = LIMITS.historyWeeks - 1; w >= 0; w--) {
      const to = cal.day(1 - w * 7);
      const from = cal.day(1 - (w + 1) * 7);
      weeks.push({ from, to, label: w === 0 ? 'Tuần này' : `${w} tuần trước`, reviews: graded.filter((e) => effAt(e) >= from && effAt(e) < to).length });
    }
    const activeWeeks = weeks.filter((w) => w.reviews > 0).length;
    const totalReviews = weeks.reduce((n, w) => n + w.reviews, 0);
    const enough = activeWeeks >= LIMITS.trendMinWeeks && totalReviews >= LIMITS.trendMinReviews;
    const cur = weeks[weeks.length - 1];
    const prev = weeks[weeks.length - 2];
    const trend = enough ? { direction: cur.reviews > prev.reviews ? 'more' : cur.reviews < prev.reviews ? 'less' : 'same', thisWeek: cur.reviews, lastWeek: prev.reviews } : null;
    const upcoming = [];
    for (let d = 1; d <= LIMITS.upcomingDays; d++) {
      const from = cal.day(d);
      const to = cal.day(d + 1);
      upcoming.push({ from, count: plan.rows.filter((r) => r.st.dueAt != null && r.group !== 'mastered' && r.st.dueAt >= from && r.st.dueAt < to).length });
    }
    const byGroup = C.KnowledgeGroups.filter((g) => g.id !== 'insight').map((g) => {
      const rows = plan.rows.filter((r) => g.types.includes(r.k.type));
      const n = (x) => rows.filter((r) => r.group === x).length;
      return { id: g.id, label: g.label, total: rows.length, due: n('overdue') + n('dueToday'), new: n('new'), consolidate: n('consolidate'), mastered: n('mastered'), upcoming: n('upcoming') };
    });
    return {
      reviewsToday: today.length,
      itemsToday: new Set(today.map((e) => e.knowledgeId)).size,
      due: plan.counts.due,
      overdue: plan.counts.overdue,
      mastered: plan.counts.mastered,
      consolidate: plan.counts.consolidate,
      newCount: plan.counts.new,
      incomplete: plan.excluded.incomplete,
      weeks,
      activeWeeks,
      totalReviews,
      trendReady: enough,
      trend,
      upcoming,
      byGroup,
      clockAnomalies: plan.rows.filter((r) => r.st.clockAnomaly).length,
    };
  }

  const ReviewEngine = {
    DAY, SKEW_MS, LIMITS, GROUPS, MODES, VOCABISH, MATCH_TYPES,
    dayStart, addDays, calendar, eligibility, itemState, classify, struggle,
    termOf, meaningOf, userSentence, backOf, frontOf, normAnswer, stemOf, clozeOf, checkCloze, fixOf, matchable, matchSet, cardOf, kindFits,
    hash32, shuffle, normalizeFilter, groupOfType, buildPlan, earlyPool, sessionQueue, kindFor, modeAvailability, progress,
  };
  LAC.ReviewEngine = ReviewEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReviewEngine;
})(typeof globalThis !== 'undefined' ? globalThis : self);
