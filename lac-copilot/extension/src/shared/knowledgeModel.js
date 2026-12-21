/*
 * LAC AI Copilot — KnowledgeModel (schema 1.3.0, Phase 6B WP1)
 * Hàm THUẦN (không IndexedDB, không mạng) cho thực thể Knowledge mở rộng:
 *   • 10 loại lưu trữ / 9 nhóm hiển thị; paraphrase giữ nguyên enum cũ (không bao giờ tự đổi sang vocabulary).
 *   • Khoá chuẩn hoá N1–N4 (normalizeKey) + senseKey để phân biệt nghĩa/từ loại của cùng một thuật ngữ.
 *   • Kiểm tra (validate) context / provenance / origin / reviewState / learningStatus / giới hạn độ dài.
 *   • Nâng cấp bản ghi 1.0–1.2 → 1.3 (upgrade): CHỈ BỔ SUNG mặc định, không xoá/đổi trường cũ, idempotent.
 *   • Trạng thái "Chờ bổ sung" (reviewReadiness): DẪN XUẤT từ nội dung, không lưu.
 *   • Gộp bản ghi kéo từ máy chủ (mergePulled) không làm mất trường 1.3 khi máy chủ trả hình dạng 1.2.
 * Cùng luật được cài trong SQL (migration 0011: eos.knowledge_normalized_key, eos.knowledge_review_readiness …);
 * test hợp đồng chạy cùng bộ vector trên cả hai phía.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || (typeof require === 'function' ? require('./constants.js') : null);

  const SCHEMA_V13 = '1.3.0';
  const TYPE_IDS = C.KnowledgeTypes.map((t) => t.id);
  const LIM = C.KnowledgeLimits;

  /** Khoá cấp cao nhất của Knowledge theo phiên bản (dùng cho chiếu ngược 1.2 và kiểm tra). */
  const KEYS_V12 = Object.freeze([
    'knowledgeId', 'type', 'title', 'fields', 'note', 'tags', 'errorCategory', 'source', 'mastery', 'origin',
    'testData', 'testDataReason', 'createdAt', 'updatedAt', 'schemaVersion',
  ]);
  /** Trường mới của 1.3 lưu trên máy. srs + normalizedKey là DẪN XUẤT: không gửi lên máy chủ. */
  const KEYS_V13_NEW = Object.freeze(['senseKey', 'context', 'provenance', 'reviewState', 'learningStatus', 'srs', 'normalizedKey']);
  const KEYS_V13 = Object.freeze([...KEYS_V12, ...KEYS_V13_NEW]);
  const DERIVED_KEYS = Object.freeze(['srs', 'normalizedKey']);

  // ------------------------------------------------------------------ so sánh phiên bản
  function parseVer(v) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(v || ''));
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  /** -1 / 0 / 1; phiên bản sai định dạng coi như 0.0.0. */
  function compareVersion(a, b) {
    const x = parseVer(a) || [0, 0, 0];
    const y = parseVer(b) || [0, 0, 0];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  }
  const atLeast13 = (v) => compareVersion(v, SCHEMA_V13) >= 0;

  // ------------------------------------------------------------------ loại / nhóm
  const isType = (t) => TYPE_IDS.includes(t);
  const isV13Type = (t) => C.KNOWLEDGE_TYPES_V13.includes(t);
  function groupOf(type) {
    const t = C.KnowledgeTypes.find((x) => x.id === type);
    return t ? t.group : null;
  }

  // ------------------------------------------------------------------ chuẩn hoá N1–N4 (Architecture §4)
  const QUOTES = /[\u2018\u2019\u201A\u201B\u02BC\u0060\u00B4]/g; // ‘ ’ ‚ ‛ ʼ ` ´ → '
  const DQUOTES = /[\u201C\u201D\u201E\u201F]/g; // “ ” „ ‟ → "
  const DASHES = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g; // ‐ ‑ ‒ – — ― − → -
  const TRAILING = /[\s.,;:!?\u2026]+$/u; // giống knowledge_title_key cũ
  const SB = new Set(['sb', 'sb.', 'someone', 'somebody', 'smb', 'smb.']);
  const STH = new Set(['sth', 'sth.', 'something', 'smth', 'smth.']);

  /** N1 (= khoá cũ, không phân biệt locale) + N2. Dùng chung cho mọi loại. */
  function baseKey(title) {
    return String(title == null ? '' : title)
      .replace(QUOTES, "'")
      .replace(DQUOTES, '"')
      .replace(DASHES, '-')
      .normalize('NFC')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .replace(TRAILING, '')
      .trim();
  }

  /**
   * Khoá chuẩn hoá theo loại (deterministic, không AI). Chuỗi rỗng = không có khoá (không chặn trùng).
   * N3: vocabulary/phrasalVerb bỏ tiền tố "to "; vocabulary bỏ mạo từ đầu a/an/the (chỉ khi còn lại nội dung).
   * N4: idiom/collocation thống nhất placeholder someone/somebody/smb → sb, something/smth → sth.
   */
  function normalizeKey(type, title) {
    let k = baseKey(title);
    if (!k) return '';
    if (type === 'vocabulary' || type === 'phrasalVerb') {
      const m = /^to (.+)$/.exec(k);
      if (m) k = m[1];
    }
    if (type === 'vocabulary') {
      const m = /^(?:a|an|the) (.+)$/.exec(k);
      if (m) k = m[1];
    }
    if (type === 'idiom' || type === 'collocation') {
      k = k
        .split(' ')
        .map((w) => (SB.has(w) ? 'sb' : STH.has(w) ? 'sth' : w))
        .join(' ');
    }
    return k.trim();
  }

  /** Khoá cũ (≤ 1.2) — y hệt SessionTracker.knowledgeKey / eos.knowledge_title_key; vẫn dùng cho client 1.2 & bản ghi cũ. */
  function legacyKey(title) {
    return String(title || '')
      .toLocaleLowerCase('vi')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .replace(/[\s.,;:!?…]+$/u, '')
      .trim();
  }

  // ------------------------------------------------------------------ senseKey
  const CTRL = /[\u0000-\u001F\u007F<>]/;
  /** senseKey là KHOÁ: NFC, chữ thường, gộp khoảng trắng, ≤ 40 ký tự, không ký tự điều khiển / < >. '' = chưa phân nghĩa. */
  function normalizeSenseKey(v) {
    if (v == null) return '';
    return String(v).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function senseKeyError(v) {
    if (typeof v !== 'string') return 'invalid_sense_key';
    if (v.length > LIM.senseKeyMax || CTRL.test(v)) return 'invalid_sense_key';
    if (v !== normalizeSenseKey(v)) return 'sense_key_not_normalized';
    return null;
  }
  const POS = { noun: 'n', n: 'n', 'n.': 'n', verb: 'v', v: 'v', 'v.': 'v', adjective: 'adj', adj: 'adj', 'adj.': 'adj', adverb: 'adv', adv: 'adv', 'adv.': 'adv' };
  /** Gợi ý senseKey từ từ loại + nhãn nghĩa ngắn người dùng đặt (tuỳ chọn). Ví dụ ("Noun", "địa chỉ") → "n. địa chỉ". */
  function deriveSenseKey(partOfSpeech, label) {
    const p = normalizeSenseKey(partOfSpeech);
    const pos = POS[p] || p;
    const l = normalizeSenseKey(label);
    const s = pos && l ? `${pos}. ${l}` : pos ? `${pos}.` : l;
    return s.slice(0, LIM.senseKeyMax).trim();
  }
  /** Khoá "trùng mục" = cùng type + normalizedKey + senseKey. null nếu không có khoá thuật ngữ. */
  function itemKey(rec) {
    if (!rec) return null;
    const nk = normalizeKey(rec.type, rec.title);
    return nk ? `${rec.type}|${nk}|${normalizeSenseKey(rec.senseKey)}` : null;
  }
  /** Khoá "trùng thuật ngữ" (chỉ là dấu hiệu, KHÔNG kết luận trùng mục). */
  function termKey(rec) {
    if (!rec) return null;
    const nk = normalizeKey(rec.type, rec.title);
    return nk ? `${rec.type}|${nk}` : null;
  }

  // ------------------------------------------------------------------ nội dung đủ để ôn ("Chờ bổ sung")
  /**
   * Mỗi phần tử là một nhóm "ít nhất một trong các khoá". Gồm khoá chuẩn 1.3 (meaning, pattern, usage, tipText, wrong, right,
   * text) VÀ khoá form cũ của extension ≤ 0.3.1 (meaningVi, rule, content, description, remedy, paraphrase) để dữ liệu hiện có
   * được đánh giá đúng mà KHÔNG phải đổi tên trường. insight không đưa vào ôn.
   * LƯU Ý: prototype WP-UX V2 dùng khoá "explanation" cho grammar/tip, nhưng "explanation" là tên khoá BỊ CẤM ở mọi tầng
   * (DATA_SCHEMA.safeKey + eos.is_forbidden_key — chặn lời giải STUDY4). 1.3 thay bằng "usage" (grammar) và "tipText" (tip).
   */
  const REVIEW_SPEC = Object.freeze({
    vocabulary: [['meaning', 'meaningVi']],
    paraphrase: [['meaning', 'meaningVi', 'paraphrase']],
    collocation: [['meaning', 'meaningVi']],
    phrasalVerb: [['meaning', 'meaningVi']],
    idiom: [['meaning', 'meaningVi']],
    grammar: [['pattern', 'usage', 'rule']],
    tip: [['tipText', 'content']],
    errorPattern: [['wrong', 'description'], ['right', 'remedy']],
    personalNote: [['text', 'content']],
    insight: null,
  });
  const filled = (v) => typeof v === 'string' && v.trim().length > 0;

  /** Nhóm trường còn thiếu để ôn (mảng các nhóm khoá); [] nếu đủ. Tiêu đề trống → ['title']. */
  function missingForReview(rec) {
    const spec = REVIEW_SPEC[rec && rec.type];
    if (!spec) return [];
    const out = [];
    if (!filled(rec.title)) out.push(['title']);
    const f = (rec && rec.fields) || {};
    for (const anyOf of spec) if (!anyOf.some((k) => filled(f[k]))) out.push(anyOf);
    return out;
  }

  /**
   * 'archived' (ưu tiên cao nhất) | 'not_reviewable' (insight) | 'incomplete' (= "Chờ bổ sung") | 'ready'.
   * Chỉ mục 'ready' được vào hàng ôn / tạo thẻ — không bao giờ có thẻ mặt sau trống.
   */
  function reviewReadiness(rec) {
    if (!rec) return 'incomplete';
    if (rec.learningStatus === 'archived') return 'archived';
    if (!REVIEW_SPEC[rec.type]) return 'not_reviewable';
    return missingForReview(rec).length ? 'incomplete' : 'ready';
  }
  /** Trạng thái hiển thị (một nhãn): archived | note | incomplete | new | learning | reviewing | mastered. */
  function displayStatus(rec) {
    const r = reviewReadiness(rec);
    if (r === 'archived') return 'archived';
    if (r === 'not_reviewable') return 'note';
    if (r === 'incomplete') return 'incomplete';
    return C.LearningStatus.includes(rec.learningStatus) ? rec.learningStatus : 'new';
  }

  // ------------------------------------------------------------------ kiểm tra
  // Cùng luật tên khoá với DATA_SCHEMA.safeKey và eos.is_safe_key / eos.is_forbidden_key.
  const SAFE_KEY = /^[^\u0000-\u001f<>]{1,80}$/;
  // Danh sách CẤM (quy ước doNotRead của repo — kiểm tĩnh securityStatic cho phép liệt kê từ cấm trong mảng này).
  const doNotRead = ['password', 'passwd', 'cookie', 'token', 'secret', 'csrf', 'xsrf', 'authorization', 'apikey', 'api_key', 'credential', 'answerkey', 'correctanswer', 'transcript', 'explanation', 'innerhtml', 'outerhtml', 'userid', 'email', 'phone', '__proto__', 'constructor', 'prototype'];
  const FORBIDDEN = new RegExp('(' + doNotRead.join('|') + ')', 'i');
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isMs = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 946684800000 && v <= 4102444800000;

  function contextError(ctx) {
    if (ctx === null || ctx === undefined) return null;
    if (!isObj(ctx)) return 'invalid_context';
    for (const k of Object.keys(ctx)) if (!['text', 'authoredBy', 'sourceKind'].includes(k)) return 'invalid_context';
    if (typeof ctx.text !== 'string' || ctx.text.length > LIM.contextTextMax || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(ctx.text)) return 'invalid_context';
    if (ctx.authoredBy !== 'user') return 'invalid_context';
    if (!C.ContextSourceKind.includes(ctx.sourceKind)) return 'invalid_context';
    if (ctx.sourceKind === 'none' && ctx.text !== '') return 'invalid_context';
    if (ctx.sourceKind !== 'none' && !filled(ctx.text)) return 'invalid_context';
    return null;
  }

  const PROV_KEYS = ['generator', 'generatorVersion', 'ruleId', 'inputHash', 'createdAt', 'signal', 'editedByUser'];
  function provenanceError(prov, origin) {
    if (origin === 'user' || origin == null) return prov == null ? null : 'unexpected_provenance';
    if (prov == null) return 'missing_provenance';
    if (!isObj(prov)) return 'invalid_provenance';
    for (const k of Object.keys(prov)) if (!PROV_KEYS.includes(k)) return 'invalid_provenance';
    if (prov.generator !== origin) return 'invalid_provenance';
    if (typeof prov.generatorVersion !== 'string' || !/^[0-9A-Za-z._-]{1,20}$/.test(prov.generatorVersion)) return 'invalid_provenance';
    if (prov.ruleId != null && (typeof prov.ruleId !== 'string' || !/^[A-Za-z0-9._:-]{1,60}$/.test(prov.ruleId))) return 'invalid_provenance';
    if (prov.inputHash != null && (typeof prov.inputHash !== 'string' || !/^[0-9a-f]{64}$/.test(prov.inputHash))) return 'invalid_provenance';
    if (!isMs(prov.createdAt)) return 'invalid_provenance';
    if (prov.signal != null && !['strong', 'weak'].includes(prov.signal)) return 'invalid_provenance';
    if (origin === 'rules' && (!prov.ruleId || !prov.inputHash || !prov.signal)) return 'invalid_provenance';
    if (typeof prov.editedByUser !== 'boolean') return 'invalid_provenance';
    return null;
  }

  function fieldsError(fields) {
    if (!isObj(fields)) return 'invalid_fields';
    const keys = Object.keys(fields);
    if (keys.length > LIM.fieldsMaxKeys) return 'invalid_fields';
    for (const k of keys) {
      if (FORBIDDEN.test(k)) return 'sensitive_field';
      if (!SAFE_KEY.test(k)) return 'invalid_fields';
      if (typeof fields[k] !== 'string' || fields[k].length > LIM.fieldValueMax) return 'invalid_fields';
    }
    return null;
  }

  function srsError(srs) {
    if (srs == null) return null;
    if (!isObj(srs)) return 'invalid_srs';
    const allowed = ['dueAt', 'intervalDays', 'ease', 'lapses', 'streak', 'reviewCount', 'lastGrade', 'lastReviewId', 'lastReviewedAt'];
    for (const k of Object.keys(srs)) if (!allowed.includes(k)) return 'invalid_srs';
    return null;
  }

  /**
   * Kiểm tra bản ghi Knowledge 1.3 (sau upgrade). Trả mảng mã lỗi (rỗng = hợp lệ).
   * mode 'store' (mặc định): bản ghi trong store `knowledge` → reviewState BẮT BUỘC 'confirmed'.
   * mode 'draft': bản ghi trong store `knowledgeDrafts` → reviewState 'draft'.
   */
  function validate(rec, { mode = 'store' } = {}) {
    const errs = [];
    const add = (c) => { if (c && !errs.includes(c)) errs.push(c); };
    if (!isObj(rec)) return ['record_not_object'];
    if (!isType(rec.type)) add('invalid_knowledge_type');
    if (typeof rec.title !== 'string' || rec.title.length > LIM.titleMax) add('invalid_title');
    add(fieldsError(rec.fields));
    if (rec.note != null && (typeof rec.note !== 'string' || rec.note.length > LIM.noteMax)) add('invalid_note');
    if (rec.tags != null && (!Array.isArray(rec.tags) || rec.tags.length > LIM.tagsMax || rec.tags.some((t) => typeof t !== 'string' || !t.trim() || t.length > LIM.tagMax || CTRL.test(t)))) add('invalid_tags');
    add(senseKeyError(rec.senseKey == null ? '' : rec.senseKey));
    add(contextError(rec.context));
    if (!C.KnowledgeOrigin.includes(rec.origin == null ? 'user' : rec.origin)) add('invalid_origin');
    else add(provenanceError(rec.provenance, rec.origin == null ? 'user' : rec.origin));
    const want = mode === 'draft' ? C.ReviewState.DRAFT : C.ReviewState.CONFIRMED;
    if ((rec.reviewState == null ? C.ReviewState.CONFIRMED : rec.reviewState) !== want) add(mode === 'draft' ? 'invalid_review_state' : 'draft_not_syncable');
    if (rec.learningStatus != null && !C.LearningStatus.includes(rec.learningStatus)) add('invalid_learning_status');
    add(srsError(rec.srs));
    return errs;
  }

  /**
   * Dạng chuẩn của provenance (F-05): bỏ khoá tuỳ chọn có giá trị null/undefined → "null" và "không gửi" là MỘT trạng thái.
   * Máy chủ lưu cùng dạng (jsonb_strip_nulls) nên so sánh bất biến không từ chối nhầm, và băm đồng bộ không dao động.
   */
  function canonicalProvenance(p) {
    if (!isObj(p)) return p == null ? null : p;
    const out = {};
    for (const [k, v] of Object.entries(p)) if (v !== null && v !== undefined) out[k] = v;
    return out;
  }

  // ------------------------------------------------------------------ nâng cấp 1.0–1.2 → 1.3
  /**
   * Bổ sung mặc định 1.3 (Architecture §9). KHÔNG xoá, KHÔNG đổi trường cũ; origin giữ nguyên; không bịa giá trị:
   * senseKey '' (chưa phân nghĩa), context null, provenance null, reviewState 'confirmed' (mọi bản ghi trong store knowledge
   * vốn do người dùng lưu), learningStatus theo mastery (≥ 4 → reviewing, còn lại → new), srs null cho tới khi có lượt ôn.
   * Idempotent: upgrade(upgrade(x)) deep-equal upgrade(x).
   */
  function upgrade(rec) {
    if (!isObj(rec)) return rec;
    const out = { ...rec };
    out.senseKey = normalizeSenseKey(rec.senseKey);
    if (out.context === undefined) out.context = null;
    if (out.origin == null) out.origin = 'user';
    out.provenance = canonicalProvenance(out.provenance === undefined ? null : out.provenance);
    if (out.reviewState == null) out.reviewState = C.ReviewState.CONFIRMED;
    if (!C.LearningStatus.includes(out.learningStatus)) {
      const lvl = rec.mastery && Number.isFinite(rec.mastery.level) ? rec.mastery.level : 0;
      out.learningStatus = lvl >= 4 ? 'reviewing' : 'new';
    }
    if (out.srs === undefined) out.srs = null;
    out.normalizedKey = normalizeKey(out.type, out.title);
    out.schemaVersion = SCHEMA_V13;
    return out;
  }
  /** Bản ghi đã ở dạng 1.3 đầy đủ (migration bỏ qua). */
  function isUpgraded(rec) {
    if (!isObj(rec) || rec.schemaVersion !== SCHEMA_V13) return false;
    for (const k of KEYS_V13_NEW) if (!(k in rec)) return false;
    if (isObj(rec.provenance) && Object.values(rec.provenance).some((v) => v == null)) return false;
    return rec.normalizedKey === normalizeKey(rec.type, rec.title) && rec.senseKey === normalizeSenseKey(rec.senseKey);
  }

  // ------------------------------------------------------------------ chiếu / gửi đi
  /** Bản ghi gửi lên máy chủ 1.3: bỏ trường dẫn xuất (srs, normalizedKey) — máy chủ tự tính. */
  function toWire(rec) {
    const out = {};
    for (const [k, v] of Object.entries(rec)) if (!DERIVED_KEYS.includes(k)) out[k] = v;
    return out;
  }
  /**
   * Hình dạng 1.2 (để kiểm thử hợp đồng / tài liệu; máy chủ 0011 làm cùng phép chiếu cho client cũ).
   * Loại chỉ có từ 1.3 → null (client 1.2 không hiển thị / sửa được). origin luôn 'user' (lược đồ 1.2 chỉ có giá trị này).
   */
  function toLegacy(rec) {
    if (!isObj(rec) || isV13Type(rec.type)) return null;
    const out = {};
    for (const k of KEYS_V12) if (k in rec) out[k] = rec[k];
    out.origin = 'user';
    out.schemaVersion = atLeast13(rec.schemaVersion) ? '1.2.0' : rec.schemaVersion || '1.2.0';
    return out;
  }

  /**
   * Gộp bản ghi máy chủ vào bản trên máy (chỉ gọi khi bản trên máy CHƯA sửa kể từ lần đồng bộ — quy tắc cũ của cloudSync).
   * • Máy chủ trả hình dạng 1.3 → nhận bản máy chủ cho mọi trường đồng bộ; giữ srs (dẫn xuất từ reviewLog trên máy).
   * • Máy chủ trả hình dạng ≤ 1.2 (phép chiếu cho client cũ) → CHỈ nhận các trường 1.2; GIỮ NGUYÊN senseKey/context/origin/
   *   provenance/learningStatus của máy (máy chủ không gửi = "không biết", KHÔNG phải "xoá").
   */
  function mergePulled(local, server) {
    if (!isObj(server)) return local;
    if (!isObj(local)) return upgrade(server);
    if (atLeast13(server.schemaVersion)) return upgrade({ ...local, ...server, srs: local.srs === undefined ? null : local.srs });
    const picked = {};
    for (const k of KEYS_V12) if (k in server && k !== 'origin' && k !== 'schemaVersion') picked[k] = server[k];
    return upgrade({ ...local, ...picked });
  }

  // ------------------------------------------------------------------ WP2: phân loại trùng (Architecture §4, contract C-03)
  /** Khoảng cách Levenshtein ≤ 1? (so sánh giới hạn, O(n)). */
  function withinOneEdit(a, b) {
    if (a === b) return true;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    let i = 0;
    while (i < la && i < lb && a[i] === b[i]) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1); // thay 1 ký tự
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1); // thêm/bớt 1 ký tự
  }
  /** Lemma đơn giản theo luật (bỏ -ing/-ed/-es/-s ở từng từ). Có sai số ("news" → "new") nên CHỈ dùng để gợi ý. */
  function stemWord(w) {
    if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
    if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
    if (w.length > 4 && /(?:ss|sh|ch|x|z|o)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  }
  function simpleLemma(key) {
    return String(key || '').split(' ').map(stemWord).join(' ');
  }
  const NEAR_MIN_LEN = 5;
  const NEAR_MAX = 5;
  /** Gần trùng: Levenshtein ≤ 1 (cả hai khoá ≥ 5 ký tự) hoặc cùng lemma đơn giản. Khoá giống hệt KHÔNG phải gần trùng. */
  function isNear(a, b) {
    if (!a || !b || a === b) return false;
    if (a.length >= NEAR_MIN_LEN && b.length >= NEAR_MIN_LEN && withinOneEdit(a, b)) return true;
    return simpleLemma(a) === simpleLemma(b);
  }
  const brief = (r) => ({ knowledgeId: r.knowledgeId, type: r.type, title: r.title, senseKey: normalizeSenseKey(r.senseKey) });

  /**
   * Phân loại một mục sắp lưu so với kho (contract C-03). Hàm thuần; không bao giờ tự gộp hay sửa dữ liệu.
   *   exact          — cùng type + normalizedKey + senseKey → CHẶN (duplicate_knowledge).
   *   senseAmbiguous — mục mới chưa có senseKey, cùng thuật ngữ đã có nghĩa đặt tên → hỏi "nghĩa mới hay cùng nghĩa?" (không chặn).
   *   otherSenses    — cùng thuật ngữ, senseKey khác → cho lưu, hiện danh sách nghĩa.
   *   otherTypes     — cùng khoá nhưng khác type → cảnh báo nhẹ.
   *   near           — gần trùng (≤ 5 mục) → chỉ gợi ý "có thể liên quan".
   * `excludeId` (hoặc candidate.knowledgeId) bỏ qua chính mục đang sửa.
   */
  function classifyDuplicates(candidate, existing, { excludeId } = {}) {
    const out = { exact: null, senseAmbiguous: false, otherSenses: [], otherTypes: [], near: [] };
    if (!candidate || !isType(candidate.type)) return out;
    const nk = normalizeKey(candidate.type, candidate.title);
    if (!nk) return out;
    const cs = normalizeSenseKey(candidate.senseKey);
    const skip = excludeId || candidate.knowledgeId || null;
    for (const raw of existing || []) {
      if (!isObj(raw) || !isType(raw.type) || (skip && raw.knowledgeId === skip)) continue;
      const ek = normalizeKey(raw.type, raw.title);
      if (!ek) continue;
      if (raw.type === candidate.type && ek === nk) {
        const es = normalizeSenseKey(raw.senseKey);
        if (es === cs) {
          if (!out.exact) out.exact = brief(raw);
        } else {
          out.otherSenses.push(brief(raw));
          if (cs === '' && es !== '') out.senseAmbiguous = true;
        }
      } else if (raw.type !== candidate.type && (ek === nk || normalizeKey(candidate.type, raw.title) === nk)) {
        out.otherTypes.push(brief(raw));
      } else if (out.near.length < NEAR_MAX && isNear(nk, raw.type === candidate.type ? ek : normalizeKey(candidate.type, raw.title))) {
        out.near.push(brief(raw));
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ WP2: gộp thủ công (contract C-04)
  const joinNote = (a, b) => {
    const x = String(a || '').trim();
    const y = String(b || '').trim();
    if (!x) return y;
    if (!y || x === y || x.split('\n---\n').includes(y)) return x;
    return `${x}\n---\n${y}`;
  };
  /**
   * Bản xem trước khi gộp `drop` vào `keep` (người dùng xác nhận trước khi ghi). Không tự gọi ở đâu khác.
   * Giữ id, type, title, senseKey, origin, provenance, learningStatus, srs, mastery, source, createdAt của `keep`.
   * Trường: giữ giá trị không rỗng của keep, bổ sung trường trống/thiếu từ drop (≤ 20 khoá). Thẻ hợp nhất (≤ 10). Ghi chú nối
   * bằng "\n---\n" (≤ 3.000). context: của keep, nếu keep không có thì của drop. Nhật ký ôn của drop KHÔNG chuyển (xem C-04).
   * Trả { record, warnings[] } hoặc ném Error có .code: merge_same_item | merge_type_mismatch | merge_not_found.
   */
  function mergePreview(keepRaw, dropRaw) {
    const fail = (code) => Object.assign(new Error(code), { code });
    if (!isObj(keepRaw) || !isObj(dropRaw)) throw fail('merge_not_found');
    if (keepRaw.knowledgeId === dropRaw.knowledgeId) throw fail('merge_same_item');
    if (keepRaw.type !== dropRaw.type) throw fail('merge_type_mismatch');
    const keep = upgrade(keepRaw);
    const drop = upgrade(dropRaw);
    const warnings = [];
    const fields = { ...(keep.fields || {}) };
    for (const [k, v] of Object.entries(drop.fields || {})) {
      if (filled(fields[k]) || !filled(v)) continue;
      if (!(k in fields) && Object.keys(fields).length >= LIM.fieldsMaxKeys) {
        if (!warnings.includes('fields_truncated')) warnings.push('fields_truncated');
        continue;
      }
      fields[k] = v;
    }
    const allTags = [...new Set([...(keep.tags || []), ...(drop.tags || [])])];
    if (allTags.length > LIM.tagsMax) warnings.push('tags_truncated');
    let note = joinNote(keep.note, drop.note);
    if (note.length > LIM.noteMax) {
      warnings.push('note_truncated');
      note = note.slice(0, LIM.noteMax);
    }
    const ctxEmpty = (c) => !c || c.sourceKind === 'none' || !filled(c.text);
    const record = upgrade({
      ...keep,
      fields,
      tags: allTags.slice(0, LIM.tagsMax),
      note,
      context: ctxEmpty(keep.context) && !ctxEmpty(drop.context) ? drop.context : keep.context,
      errorCategory: keep.errorCategory || drop.errorCategory || null,
    });
    return { record, warnings, dropped: brief(drop) };
  }
  /** Mục nên giữ mặc định: nhiều lượt ôn hơn; bằng nhau → tạo trước; bằng nhau → id nhỏ hơn (xác định). */
  function defaultKeep(a, b, reviewsA = 0, reviewsB = 0) {
    if (reviewsA !== reviewsB) return reviewsA > reviewsB ? a : b;
    if ((a.createdAt || 0) !== (b.createdAt || 0)) return (a.createdAt || 0) < (b.createdAt || 0) ? a : b;
    return String(a.knowledgeId) < String(b.knowledgeId) ? a : b;
  }

  const KnowledgeModel = {
    SCHEMA_V13, KEYS_V12, KEYS_V13, KEYS_V13_NEW, DERIVED_KEYS, REVIEW_SPEC,
    compareVersion, atLeast13, isType, isV13Type, groupOf,
    baseKey, normalizeKey, legacyKey, normalizeSenseKey, senseKeyError, deriveSenseKey, itemKey, termKey,
    missingForReview, reviewReadiness, displayStatus,
    contextError, provenanceError, canonicalProvenance, fieldsError, validate,
    upgrade, isUpgraded, toWire, toLegacy, mergePulled,
    // WP2
    withinOneEdit, simpleLemma, isNear, classifyDuplicates, mergePreview, defaultKeep,
  };
  LAC.KnowledgeModel = KnowledgeModel;
  if (typeof module !== 'undefined' && module.exports) module.exports = KnowledgeModel;
})(typeof globalThis !== 'undefined' ? globalThis : self);
