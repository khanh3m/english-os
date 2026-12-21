/*
 * LAC AI Copilot — JSON Export / Import
 * Định dạng trao đổi "lac-copilot-export" có schemaVersion để ENGLISH OS nhập ở giai đoạn sau.
 * JSON Export là cơ chế KIỂM THỬ và DỰ PHÒNG, không phải kiến trúc đồng bộ cuối cùng (xem SyncEngine).
 * Export không chứa: cookie, token, userId STUDY4, nội dung câu hỏi/đáp án/lời giải.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');
  const KM = LAC.KnowledgeModel || require('../shared/knowledgeModel.js');
  const TA = LAC.TimeAccumulator || require('../shared/timeAccumulator.js');

  const FORMAT = 'lac-copilot-export';

  /**
   * WP6-F02: khối thời gian của phiên phải đúng lược đồ TimeStats, nếu không bản xuất không nhập lại được (schema_invalid).
   * Dữ liệu ghi trước bản sửa (hoặc tệp xuất cũ) có thể có khối `instances.*.time` thiếu trường bắt buộc → xuất/nhập thành null
   * ("chưa biết") và được ĐẾM (timeBlocksOmitted) — KHÔNG điền 0, không suy diễn. Trường tuỳ chọn sai (khoảng không phải epoch ms)
   * bị bỏ. session.time (tổng của instance — luôn đủ trường khi ingest) chỉ được tính lại từ instance nếu chính nó hỏng.
   * Không sửa bản ghi trong IndexedDB; trả bản sao.
   */
  function normalizeSessionTimes(sessions) {
    let omitted = 0;
    const out = sessions.map((s) => {
      if (!s || typeof s !== 'object') return s;
      const copy = { ...s };
      if (s.instances && typeof s.instances === 'object') {
        copy.instances = {};
        for (const [iid, inst] of Object.entries(s.instances)) {
          if (!inst || typeof inst !== 'object' || inst.time == null) { copy.instances[iid] = inst; continue; }
          const t = TA.normalize(inst.time);
          if (!t) omitted++;
          copy.instances[iid] = { ...inst, time: t };
        }
      }
      if (s.time != null) {
        const t = TA.normalize(s.time);
        copy.time = t || TA.sum(Object.values(copy.instances || {}).map((i) => i && i.time));
        if (!t) omitted++;
      }
      return copy;
    });
    return { sessions: out, omitted };
  }

  async function buildBundle({ db, settings, selectorVersion, includeTestData = true, now = Date.now() }) {
    // v0.4.0: KHÔNG đọc knowledgeDrafts / rejectedSuggestions — bản nháp và gợi ý bị từ chối không bao giờ vào file xuất.
    const [sessions, events, results, notes, reviewItems, knowledgeRaw, reviewLogRaw] = await Promise.all(
      ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge', 'reviewLog'].map((s) => db.getAll(s))
    );
    const keep = (x) => includeTestData || !x.testData;
    // Phòng thủ lớp 2: chỉ mục confirmed (store knowledge vốn chỉ chứa confirmed); bản ghi cũ được xuất ở dạng 1.3 đầy đủ.
    const knowledge = knowledgeRaw.map((k) => KM.upgrade(k)).filter((k) => k.reviewState === 'confirmed');
    const kIds = new Set(knowledge.filter(keep).map((k) => k.knowledgeId));
    const reviewLog = reviewLogRaw.filter((e) => kIds.has(e.knowledgeId)).sort((a, b) => (a.reviewId < b.reviewId ? -1 : 1));
    const norm = normalizeSessionTimes(sessions.filter(keep));
    const ss = norm.sessions;
    // WP1.2 (IDA-03-001) phòng thủ lớp 2: khi bỏ dữ liệu thử nghiệm, mọi bản ghi con của phiên bị loại cũng bị loại theo
    // (kể cả bản ghi cũ trước khi có cơ chế lan cờ) → file xuất luôn nhập lại được, không có event mồ côi.
    const sids = new Set(ss.map((x) => x.sessionId));
    const ownedOk = (x) => includeTestData || x.sessionId == null || sids.has(x.sessionId);
    const keepChild = (x) => keep(x) && ownedOk(x);
    const evs = events.filter(keepChild).sort((a, b) => a.globalSeq - b.globalSeq);
    const rs = results.filter(keepChild);
    const ns = notes.filter(keepChild);
    const ris = reviewItems.filter(keepChild);
    return {
      format: FORMAT,
      schemaVersion: C.SCHEMA_VERSION,
      extensionVersion: C.EXTENSION_VERSION,
      selectorVersion: selectorVersion || null,
      exportedAt: new Date(now).toISOString(),
      exportPurpose: 'test_and_backup', // không phải kênh đồng bộ chính thức
      includesTestData: !!includeTestData,
      settings: settings
        ? {
            theme: settings.theme,
            features: settings.features,
            time: settings.time,
          }
        : null,
      counts: {
        sessions: ss.length,
        events: evs.length,
        results: rs.length,
        notes: ns.length,
        reviewItems: ris.length,
        knowledge: knowledge.filter(keep).length,
        reviewLog: reviewLog.length,
        testDataSessions: sessions.filter((s) => s.testData).length,
        ...(norm.omitted ? { timeBlocksOmitted: norm.omitted } : {}),
      },
      data: {
        sessions: ss,
        events: evs,
        results: rs,
        notes: ns,
        reviewItems: ris,
        knowledge: knowledge.filter(keep),
        reviewLog,
      },
    };
  }

  // ------------------------------------------------------------------ import (v0.1.1: kiểm tra đầy đủ, nguyên tử)
  const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB
  const STORES = [
    ['sessions', 'sessionId'],
    ['results', 'resultId'],
    ['notes', 'noteId'],
    ['reviewItems', 'reviewItemId'],
    ['knowledge', 'knowledgeId'],
    ['events', 'eventId'],
    ['reviewLog', 'reviewId'],
  ];

  class ImportError extends Error {
    constructor(code, message, details) {
      super(message || code);
      this.code = code;
      this.details = details || [];
    }
  }

  /** Số byte UTF-8 của chuỗi (không phụ thuộc TextEncoder/Buffer). */
  function byteLength(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c < 0xdc00 && i + 1 < text.length) {
        n += 4;
        i++;
      } else n += 3;
    }
    return n;
  }

  /** Đọc chuỗi JSON người dùng chọn. Giới hạn dung lượng TRƯỚC khi parse. */
  function parseImportText(text, { maxBytes = MAX_IMPORT_BYTES } = {}) {
    if (typeof text !== 'string') throw new ImportError('invalid_input', 'Dữ liệu nhập phải là nội dung file JSON (chuỗi)');
    if (text.length > maxBytes || byteLength(text) > maxBytes) throw new ImportError('file_too_large', `File vượt quá ${Math.round(maxBytes / 1048576)} MB`);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new ImportError('malformed_json', 'File không phải JSON hợp lệ');
    }
  }

  let _validator = null;
  function validator() {
    if (!_validator) {
      const Schema = LAC.DataSchema || require('../shared/dataSchema.js');
      const V = LAC.SchemaValidator || require('../shared/schemaValidator.js');
      _validator = new V(Schema, { maxErrors: 20, maxDepth: 12 });
    }
    return _validator;
  }

  /**
   * Kiểm tra TOÀN BỘ bundle theo DATA_SCHEMA (strict) + ràng buộc ngữ nghĩa (khoá trùng trong bundle).
   * Ném ImportError nếu không hợp lệ; KHÔNG chạm vào DB.
   */
  function validateBundle(bundle) {
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle) || bundle.format !== FORMAT)
      throw new ImportError('wrong_format', 'File không phải định dạng lac-copilot-export');
    const major = String(bundle.schemaVersion || '').split('.')[0];
    if (major !== C.SCHEMA_VERSION.split('.')[0]) throw new ImportError('incompatible_version', `schemaVersion ${String(bundle.schemaVersion).slice(0, 20)} không tương thích`);
    const r = validator().validate(bundle);
    if (!r.valid) throw new ImportError('schema_invalid', 'Dữ liệu không đúng lược đồ DATA_SCHEMA', r.errors);
    const dup = [];
    for (const [store, key] of STORES) {
      const seen = new Set();
      for (const x of bundle.data[store] || []) {
        if (seen.has(x[key])) dup.push({ path: `/data/${store}`, keyword: 'duplicate_id', message: `${key} trùng trong file: ${String(x[key]).slice(0, 60)}` });
        seen.add(x[key]);
      }
    }
    if (dup.length) throw new ImportError('duplicate_id', 'File có khoá trùng lặp', dup.slice(0, 20));
    return true;
  }

  /**
   * Nhập bundle — NGUYÊN TỬ: kiểm tra toàn bộ trước, rồi ghi tất cả trong MỘT transaction IndexedDB
   * (lỗi giữa chừng → transaction bị huỷ, DB giữ nguyên).
   * Không ghi đè dữ liệu đã có (chống trùng theo id → nhập lại nhiều lần không nhân bản).
   * Kết quả thuộc danh sách testData được gắn cờ. Settings trong file KHÔNG được nhập.
   */
  async function importBundle({ db, bundle, knownTestDataResultIds = C.KNOWN_TEST_DATA_RESULT_IDS }) {
    // WP6-F02: tệp xuất từ bản trước có thể chứa khối thời gian thiếu trường → chuẩn hoá (null + đếm) TRƯỚC khi kiểm lược đồ đầy đủ.
    let timeOmitted = 0;
    if (bundle && typeof bundle === 'object' && bundle.data && Array.isArray(bundle.data.sessions)) {
      const norm = normalizeSessionTimes(bundle.data.sessions);
      timeOmitted = norm.omitted;
      bundle = { ...bundle, data: { ...bundle.data, sessions: norm.sessions } };
    }
    validateBundle(bundle);
    const known = new Set(knownTestDataResultIds.map(String));
    const d = bundle.data;

    // event phải thuộc một phiên có trong file hoặc đã có trong DB
    const sessionIds = new Set(d.sessions.map((s) => s.sessionId));
    const orphan = [];
    for (const e of d.events) {
      if (sessionIds.has(e.sessionId)) continue;
      if (await db.get('sessions', e.sessionId)) {
        sessionIds.add(e.sessionId);
        continue;
      }
      orphan.push({ path: '/data/events', keyword: 'orphan_event', message: `event ${e.eventId} tham chiếu phiên không tồn tại` });
      if (orphan.length >= 20) break;
    }
    if (orphan.length) throw new ImportError('orphan_event', 'Có event không thuộc phiên nào', orphan);

    const counts = { sessions: 0, events: 0, results: 0, notes: 0, reviewItems: 0, knowledge: 0, reviewLog: 0, skipped: 0, flaggedTestData: 0 };
    const ops = [];
    const meta = (await db.get('meta', 'tracker')) || { key: 'tracker', globalSeq: 0, instanceMap: {}, personalSessionId: null };

    const testDataSessions = new Set();
    for (const r of d.results) {
      if (known.has(String(r.resultId))) {
        if (r.sessionId) testDataSessions.add(r.sessionId);
        for (const id of r.reviewSessionIds || []) testDataSessions.add(id);
      }
    }
    const flag = (x, isTd) => {
      if (isTd && !x.testData) {
        x.testData = true;
        x.testDataReason = x.testDataReason || 'phase1_survey_result';
        counts.flaggedTestData++;
      }
      return x;
    };

    // F-04: mục kiến thức mà máy chủ ĐÃ xoá (sổ entitySync: serverDeleted) không được nhập lại — dữ liệu đã xoá không tự xuất hiện lại.
    const serverDeleted = new Set(
      (await db.getAll('entitySync')).filter((r) => r && r.type === 'knowledge' && r.serverDeleted).map((r) => String(r.key))
    );
    counts.skippedDeleted = 0;
    counts.reviewLogConflicts = 0;

    const simple = [
      ['sessions', 'sessionId', (s) => flag(s, testDataSessions.has(s.sessionId) || known.has(String(s.resultId)))],
      ['results', 'resultId', (r) => flag(r, known.has(String(r.resultId)))],
      ['notes', 'noteId', (n) => flag(n, testDataSessions.has(n.sessionId))],
      ['reviewItems', 'reviewItemId', (n) => flag(n, testDataSessions.has(n.sessionId) || known.has(String(n.resultId)))],
      // v0.4.0: mục từ file 1.0–1.2 được bổ sung mặc định 1.3 (không đổi trường cũ). Lược đồ đã từ chối reviewState ≠ confirmed.
      ['knowledge', 'knowledgeId', (k) => KM.upgrade(k)],
    ];
    for (const [store, key, prep] of simple) {
      for (const item of d[store]) {
        if (store === 'knowledge' && serverDeleted.has(String(item[key]))) {
          counts.skippedDeleted++;
          continue;
        }
        if (await db.get(store, item[key])) {
          counts.skipped++;
          continue;
        }
        ops.push({ store, type: 'put', value: prep(U.deepClone(item)) });
        counts[store]++;
      }
    }

    // Nhật ký ôn (F-04, F-07) — kiểm TOÀN BỘ trước khi ghi (lỗi → không ghi gì):
    //   • mục mồ côi (mục kiến thức không có trong file lẫn trên máy) → từ chối cả file;
    //   • lượt ôn testData trên mục THẬT → từ chối cả file (không biến dữ liệu test thành thật, không âm thầm bỏ cờ);
    //   • cùng reviewId + cùng nội dung → bỏ qua; khác nội dung (kể cả khác testData) → xung đột: GIỮ bản trên máy, đếm lại;
    //   • lượt ôn của mục máy chủ đã xoá → bỏ qua cùng mục.
    const RL = LAC.ReviewLog || require('../shared/reviewLog.js');
    const kNew = new Map(ops.filter((o) => o.store === 'knowledge').map((o) => [o.value.knowledgeId, o.value]));
    const parentOf = async (kid) => kNew.get(kid) || (await db.get('knowledge', kid));
    const bad = [];
    const logOps = [];
    for (const e of d.reviewLog || []) {
      if (serverDeleted.has(String(e.knowledgeId))) {
        counts.skippedDeleted++;
        continue;
      }
      const parent = await parentOf(e.knowledgeId);
      if (!parent) bad.push({ path: '/data/reviewLog', keyword: 'orphan_review_log', message: `lượt ôn ${e.reviewId} tham chiếu mục kiến thức không tồn tại` });
      else if (e.testData && !parent.testData) {
        bad.push({ path: '/data/reviewLog', keyword: 'review_test_data_mismatch', message: `lượt ôn dữ liệu thử ${e.reviewId} không được gắn vào mục học thật` });
      }
      if (bad.length >= 20) break;
      if (bad.length) continue;
      const prev = await db.get('reviewLog', e.reviewId);
      if (prev) {
        if (RL.sameContent(prev, e)) counts.skipped++;
        else counts.reviewLogConflicts++;
        continue;
      }
      logOps.push({ store: 'reviewLog', type: 'put', value: U.deepClone(e) });
    }
    if (bad.length) {
      const code = bad[0].keyword;
      throw new ImportError(code, code === 'orphan_review_log' ? 'Có lượt ôn không thuộc mục kiến thức nào' : 'Lượt ôn dữ liệu thử gắn vào mục học thật', bad);
    }
    // CX-WP11-01: giới hạn lượt ôn MỖI MỤC (KnowledgeLimits.reviewEntriesPerItemMax = 10.000) áp cho kết quả SAU khi hợp nhất
    // (đã có trên máy + lượt ôn MỚI của file; reviewId đã có trên máy bị bỏ qua ở trên, reviewId lặp trong file bị validateBundle
    // từ chối — duplicate_id). Vượt → từ chối CẢ file, chưa ghi gì.
    // Dữ liệu cũ đã vượt ngưỡng (từ bản trước khi có kiểm tra) KHÔNG bị xoá: file không thêm lượt mới cho mục đó thì vẫn nhập được.
    const maxPerItem = C.KnowledgeLimits.reviewEntriesPerItemMax;
    const addPerItem = new Map();
    for (const o of logOps) addPerItem.set(o.value.knowledgeId, (addPerItem.get(o.value.knowledgeId) || 0) + 1);
    const over = [];
    for (const [kid, add] of addPerItem) {
      const have = await db.count('reviewLog', 'byKnowledge', kid);
      if (have + add > maxPerItem) {
        over.push({ path: '/data/reviewLog', keyword: 'review_log_limit', message: `mục ${kid}: đã có ${have} + nhập ${add} lượt ôn > giới hạn ${maxPerItem}` });
        if (over.length >= 20) break;
      }
    }
    if (over.length) throw new ImportError('review_log_limit', `Vượt giới hạn ${maxPerItem} lượt ôn cho mỗi mục kiến thức — không nhập gì`, over);
    ops.push(...logOps);
    counts.reviewLog = logOps.length;

    // srs / learningStatus / mastery là bản DẪN XUẤT từ nhật ký: tính lại (đã có + vừa nhập) cho mọi mục vừa nhập và mọi mục có lượt
    // ôn mới — cùng hàm với appendReview. Trạng thái 'archived' đặt tay (không có mục status_set trong nhật ký) được giữ nguyên.
    const touched = new Set([...kNew.keys(), ...logOps.map((o) => o.value.knowledgeId)]);
    const nowMs = Date.now();
    for (const kid of touched) {
      const op = ops.find((o) => o.store === 'knowledge' && o.value.knowledgeId === kid);
      const base = op ? op.value : await db.get('knowledge', kid);
      if (!base) continue;
      const up = KM.upgrade(base);
      const log = [...(await db.getAllByIndex('reviewLog', 'byKnowledge', kid)), ...logOps.filter((o) => o.value.knowledgeId === kid).map((o) => o.value)];
      const rp = RL.replay(log, kid, { parentTestData: !!up.testData });
      const next = RL.applyToKnowledge(up, rp);
      if (up.learningStatus === 'archived' && !log.some((e) => e.kind === 'status_set')) next.learningStatus = 'archived';
      if (op) op.value = next;
      else if (JSON.stringify(next) !== JSON.stringify(up)) ops.push({ store: 'knowledge', type: 'put', value: { ...next, updatedAt: Math.max(up.updatedAt || 0, nowMs) } });
    }
    const evs = d.events.slice().sort((a, b) => a.globalSeq - b.globalSeq);
    for (const e of evs) {
      if (await db.get('events', e.eventId)) {
        counts.skipped++;
        continue;
      }
      const copy = flag(U.deepClone(e), testDataSessions.has(e.sessionId) || known.has(String(e.resultId)));
      copy.importedGlobalSeq = e.globalSeq;
      copy.globalSeq = ++meta.globalSeq; // giữ unique index globalSeq
      ops.push({ store: 'events', type: 'add', value: copy });
      counts.events++;
    }
    ops.push({ store: 'meta', type: 'put', value: meta });
    await db.write(ops);
    if (timeOmitted) counts.timeBlocksOmitted = timeOmitted;
    return counts;
  }

  /** Nhập từ nội dung file (chuỗi): giới hạn dung lượng → parse → kiểm tra → ghi nguyên tử. */
  async function importText({ db, text, maxBytes = MAX_IMPORT_BYTES, knownTestDataResultIds }) {
    const bundle = parseImportText(text, { maxBytes });
    return importBundle({ db, bundle, knownTestDataResultIds });
  }

  // ------------------------------------------------------------------ WP4 (Track B): xuất CSV kho kiến thức (C-07, K11)
  // Một dòng / mục; enum giữ nguyên giá trị gốc (type, learningStatus, origin) để nhập lại / lọc trong bảng tính; thời điểm ISO 8601 UTC.
  // UTF-8 có BOM (Excel nhận đúng tiếng Việt), CRLF, thoát " theo RFC 4180, chặn chèn công thức. Không có bản nháp / gợi ý bị từ chối.
  const CSV_COLUMNS = Object.freeze([
    'knowledgeId', 'type', 'title', 'senseKey', 'meaning', 'fields', 'note', 'tags', 'learningStatus', 'masteryLevel', 'reviewCount',
    'lastReviewedAt', 'dueAt', 'origin', 'createdAt', 'updatedAt', 'testData',
  ]);
  // OWASP CSV injection: ô bắt đầu bằng = + - @ (và tab/CR mà một số trình bảng tính bỏ qua rồi đọc tiếp) được thêm ' ở đầu.
  const FORMULA_START = /^[=+\-@\t\r]/;
  function csvCell(v) {
    let t = v == null ? '' : typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (FORMULA_START.test(t)) t = "'" + t;
    return /[",\r\n]/.test(t) || t !== t.trim() ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  const isoOrEmpty = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : '');

  function knowledgeCsvRow(raw) {
    const k = KM.upgrade(raw);
    const f = k.fields && typeof k.fields === 'object' ? k.fields : {};
    const meaning = [f.meaningVi, f.meaning, f.paraphrase, f.usage, f.rule, f.content, f.description].find((x) => typeof x === 'string' && x.trim()) || '';
    const m = k.mastery || {};
    const srs = k.srs || null;
    return {
      knowledgeId: k.knowledgeId, type: k.type, title: k.title || '', senseKey: k.senseKey || '', meaning, fields: f, note: k.note || '',
      tags: (k.tags || []).join('; '), learningStatus: k.learningStatus || '', masteryLevel: Number.isFinite(m.level) ? m.level : '',
      reviewCount: Number.isFinite(m.reviewCount) ? m.reviewCount : '', lastReviewedAt: isoOrEmpty(m.lastReviewedAt), dueAt: isoOrEmpty(srs && srs.dueAt),
      origin: k.origin || '', createdAt: isoOrEmpty(k.createdAt), updatedAt: isoOrEmpty(k.updatedAt), testData: k.testData ? 'true' : 'false',
    };
  }

  /** @returns {{csv: string, rows: number}} csv có BOM. includeTestData=false bỏ mục dữ liệu thử nghiệm. */
  async function buildKnowledgeCsv({ db, includeTestData = true }) {
    const rows = (await db.getAll('knowledge'))
      .map((k) => KM.upgrade(k))
      .filter((k) => k.reviewState === 'confirmed' && (includeTestData || !k.testData))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || (a.knowledgeId < b.knowledgeId ? -1 : 1));
    const lines = [CSV_COLUMNS.join(',')];
    for (const k of rows) {
      const r = knowledgeCsvRow(k);
      lines.push(CSV_COLUMNS.map((c) => csvCell(r[c])).join(','));
    }
    return { csv: '\uFEFF' + lines.join('\r\n') + '\r\n', rows: rows.length };
  }

  const JsonExport = { FORMAT, MAX_IMPORT_BYTES, ImportError, normalizeSessionTimes, buildBundle, parseImportText, validateBundle, importBundle, importText,
    CSV_COLUMNS, csvCell, knowledgeCsvRow, buildKnowledgeCsv };
  LAC.JsonExport = JsonExport;
  if (typeof module !== 'undefined' && module.exports) module.exports = JsonExport;
})(typeof globalThis !== 'undefined' ? globalThis : self);
