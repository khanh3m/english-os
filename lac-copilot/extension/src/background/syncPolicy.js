/*
 * LAC AI Copilot — SyncPolicy (v0.3.0): bản ghi nào ĐỦ ĐIỀU KIỆN gửi lên máy chủ cho tài khoản hiện tại.
 *
 * Nguyên tắc (DB-009 và brief Phase 5 §9–§15):
 *  • HEARTBEAT không bao giờ được đồng bộ. Nó vốn không vào hàng đợi (EPHEMERAL_EVENTS); chính sách này là lớp chặn thứ hai, tường minh.
 *    Bản ghi không đủ điều kiện được GIỮ NGUYÊN trạng thái (pending) — không bao giờ chuyển failed/dead vì lý do này.
 *  • "Cửa sổ đồng bộ" theo tài khoản: chỉ bản ghi TẠO RA trong lúc tài khoản đó đang bật đồng bộ mới tự động được gửi.
 *    Dữ liệu tạo trước đó (lịch sử cục bộ) chỉ được gửi khi người dùng chọn rõ "Đưa cả lịch sử trên máy lên".
 *    Dữ liệu tạo trong cửa sổ của tài khoản KHÁC không bao giờ được gửi sang tài khoản hiện tại.
 *  • Sau khi máy chủ bị xoá toàn bộ (EOS10), bản ghi tạo trước thời điểm xoá của tài khoản đó chỉ còn trên máy (generationCutoff).
 *  • Đồng ý tách loại: sự kiện/phiên/kết quả cần remote_sync_activity; ghi chú/câu cần ôn/kiến thức cần remote_sync_knowledge.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const KM = LAC.KnowledgeModel || (typeof require === 'function' ? require('../shared/knowledgeModel.js') : null);

  const EXCLUDED_EVENT_TYPES = Object.freeze(['HEARTBEAT']);
  const ENTITY_TYPES = Object.freeze(['session', 'result', 'note', 'review_item', 'knowledge']);
  const CONSENT_FOR = Object.freeze({
    event: 'activity', session: 'activity', result: 'activity', note: 'knowledge', review_item: 'knowledge', knowledge: 'knowledge',
  });
  const STORE_FOR = Object.freeze({ session: 'sessions', result: 'results', note: 'notes', review_item: 'reviewItems', knowledge: 'knowledge' });
  const KEY_FOR = Object.freeze({ session: 'sessionId', result: 'resultId', note: 'noteId', review_item: 'reviewItemId', knowledge: 'knowledgeId' });
  // Trường chỉ có ý nghĩa trên máy (DB cũng bỏ qua có chủ đích) → không gửi (tối thiểu hoá dữ liệu).
  // nextSequence KHÔNG nằm ở đây: DATA_SCHEMA 1.x bắt buộc trường này và eos.ingest_session từ chối bản ghi thiếu nó
  // (invalid_field:nextSequence). Lỗi này được test tích hợp FE2/EXT1 trên stack thật phát hiện; máy chủ giả trong unit test không kiểm.
  const LOCAL_ONLY_FIELDS = Object.freeze({ session: ['tabIds', 'lastTabId', 'eventCount', 'resultSummary'] });
  // Phiên đang diễn ra thay đổi liên tục: chỉ gửi khi đã kết thúc hoặc đứng yên ≥ 10 phút.
  const ACTIVE_SESSION_QUIET_MS = 10 * 60000;

  // Cửa sổ đã đóng tính CẢ mốc đóng (t <= to): bản ghi tạo trong cùng mili-giây với lúc đăng xuất vẫn thuộc tài khoản cũ,
  // không bao giờ trở thành "lịch sử không chủ" có thể bị gửi sang tài khoản sau (lỗi biên phát hiện bởi test tích hợp EXT5).
  function inWindow(w, t) {
    return Number.isFinite(t) && t >= w.from && (w.to == null || t <= w.to);
  }

  /**
   * @param {object} ctx { accountId, windows: [{accountId, scope, from, to}], includeHistory, generationCutoff, consent: {activity, knowledge} }
   *   Cửa sổ theo TỪNG loại đồng ý (scope = activity | knowledge): bật đồng bộ kiến thức muộn hơn không kéo theo ghi chú tạo trước đó.
   * @param {'event'|EntityType} kind
   * @param {number} createdAt mốc tạo bản ghi trên máy (ms)
   * @param {{knownToAccount?: boolean}} [opts] bản ghi ĐÃ có trên máy chủ của chính tài khoản này (sổ entitySync) → sửa đổi tiếp theo vẫn được gửi
   * @returns {{eligible: boolean, reason?: string}}
   */
  function windowDecision(ctx, kind, createdAt, opts) {
    if (!ctx || !ctx.accountId) return { eligible: false, reason: 'no_account' };
    const scope = CONSENT_FOR[kind];
    if (!scope || !ctx.consent || ctx.consent[scope] !== true) return { eligible: false, reason: 'no_consent' };
    if (!Number.isFinite(createdAt)) return { eligible: false, reason: 'no_timestamp' };
    if (Number.isFinite(ctx.generationCutoff) && createdAt < ctx.generationCutoff) return { eligible: false, reason: 'before_server_deletion' };
    if (opts && opts.knownToAccount === true) return { eligible: true };
    const windows = (Array.isArray(ctx.windows) ? ctx.windows : []).filter((w) => w.scope == null || w.scope === scope);
    if (windows.some((w) => w.accountId === ctx.accountId && inWindow(w, createdAt))) return { eligible: true };
    if (windows.some((w) => w.accountId !== ctx.accountId && inWindow(w, createdAt))) return { eligible: false, reason: 'other_account' };
    return ctx.includeHistory === true ? { eligible: true } : { eligible: false, reason: 'local_history' };
  }

  /**
   * IDA-05-002 (EOS10): mốc chặn sau khi máy chủ xoá toàn bộ, tính trong HỆ ĐỒNG HỒ CỦA THIẾT BỊ (createdAt là giờ máy).
   * Trước: min(dataClearedAt của máy chủ, giờ máy) — trộn hai đồng hồ → máy chạy nhanh 15 phút tải lại dữ liệu đã xoá.
   * Nay: đo lệch đồng hồ bằng serverTime của GET /v1/me (sai số ≤ nửa thời gian khứ hồi, cộng vào mốc theo hướng an toàn).
   * Không đo được (máy chủ cũ không trả serverTime, dữ liệu mâu thuẫn, khứ hồi > 60 s) → BẢO THỦ: mốc = giờ máy hiện tại, tức mọi bản
   * ghi đang có trên máy chỉ còn trên máy (không xoá, không mất — chỉ không tự gửi lại).
   * @returns {{cutoff: number, mode: 'skew_corrected'|'conservative', skewMs?: number}}
   */
  function resyncCutoff({ clearedAt, serverTime, t0, t1 }) {
    const conservative = { cutoff: t1, mode: 'conservative' };
    if (![clearedAt, serverTime, t0, t1].every(Number.isFinite) || t1 < t0 || t1 - t0 > 60000 || clearedAt > serverTime) return conservative;
    const skew = (t0 + t1) / 2 - serverTime;
    const cutoff = Math.ceil(clearedAt + skew + (t1 - t0) / 2);
    return { cutoff: Math.min(cutoff, t1), mode: 'skew_corrected', skewMs: Math.round(skew) };
  }

  function eventDecision(ctx, e) {
    if (!e || EXCLUDED_EVENT_TYPES.includes(e.eventType)) return { eligible: false, reason: 'ephemeral_event' };
    return windowDecision(ctx, 'event', e.createdAt);
  }

  function entityDecision(ctx, type, rec, now, opts) {
    if (!rec || !ENTITY_TYPES.includes(type)) return { eligible: false, reason: 'unknown_type' };
    if (type === 'knowledge') {
      // v0.4.0 (schema 1.3.0): bản nháp / mục bị từ chối KHÔNG BAO GIỜ rời thiết bị (lớp chặn 1; máy chủ chặn lớp 2: draft_not_syncable).
      if (rec.reviewState != null && rec.reviewState !== 'confirmed') return { eligible: false, reason: 'not_confirmed' };
      // Máy chủ chưa lưu được Knowledge 1.3 (DB < 0011 → bỏ trường mới / từ chối loại mới) → GIỮ trên máy, gửi khi máy chủ nâng cấp.
      if (ctx && KM && KM.compareVersion(ctx.serverKnowledgeSchema || '1.2.0', KM.SCHEMA_V13) < 0 && KM.atLeast13(rec.schemaVersion)) {
        return { eligible: false, reason: 'server_schema_outdated' };
      }
    }
    const d = windowDecision(ctx, type, rec.createdAt, opts);
    if (!d.eligible) return d;
    if (type === 'session' && rec.status === 'ACTIVE' && Number.isFinite(rec.updatedAt) && now - rec.updatedAt < ACTIVE_SESSION_QUIET_MS) {
      return { eligible: false, reason: 'session_active' };
    }
    return d;
  }

  /** Bản ghi gửi lên: bỏ trường chỉ-trên-máy, không sửa bản ghi gốc. */
  function toWire(type, rec) {
    if (type === 'knowledge' && KM && KM.atLeast13(rec.schemaVersion)) return KM.toWire(rec); // bỏ srs + normalizedKey (dẫn xuất)
    const drop = LOCAL_ONLY_FIELDS[type];
    if (!drop) return rec;
    const out = {};
    for (const [k, v] of Object.entries(rec)) if (!drop.includes(k)) out[k] = v;
    return out;
  }

  // Trường sổ sách đồng bộ phía client: máy chủ chỉ kiểm kiểu rồi bỏ (không lưu, không vào content_hash).
  // Không gửi để payload của một lô ổn định và tối thiểu. syncStatus là trường BẮT BUỘC của schema event 1.x → luôn gửi giá trị
  // cố định "pending" (ổn định qua các lần thử lại). idempotencyKey = eventId luôn được gửi.
  const EVENT_CLIENT_SYNC_FIELDS = Object.freeze(['syncStatus', 'syncAttempts', 'nextAttemptAt', 'lastSyncError', 'syncedAt', 'inflightAt', 'attemptId', 'epoch']);
  function eventToWire(e) {
    const out = {};
    for (const [k, v] of Object.entries(e)) if (!EVENT_CLIENT_SYNC_FIELDS.includes(k)) out[k] = v;
    out.syncStatus = 'pending';
    out.idempotencyKey = e.eventId;
    return out;
  }

  /** JSON chuẩn tắc (khoá sắp xếp) để so sánh nội dung — không phụ thuộc thứ tự khoá. */
  function canonical(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }

  /** Băm FNV-1a 32-bit ×2 (đủ để phát hiện thay đổi; không dùng cho bảo mật). */
  function hash(v) {
    const s = typeof v === 'string' ? v : canonical(v);
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  /** Byte UTF-8 của chuỗi JSON (giới hạn lô đo theo BYTE, không theo ký tự). */
  function utf8Bytes(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return Buffer.byteLength(s, 'utf8');
  }

  const LIMITS = Object.freeze({ maxItems: 50, maxBatchBytes: 1024 * 1024 - 16 * 1024, maxEventBytes: 64 * 1024, maxEntityBytes: 512 * 1024 });

  /**
   * Chia danh sách thành lô theo số mục VÀ số byte. Mục vượt giới hạn đơn lẻ được trả trong `oversized` (không gửi; giữ trên máy).
   */
  function packBatch(items, { maxItems = LIMITS.maxItems, maxBytes = LIMITS.maxBatchBytes, maxItemBytes = LIMITS.maxEventBytes, serialize = (x) => JSON.stringify(x) } = {}) {
    const batch = [];
    const oversized = [];
    let bytes = 2;
    for (const it of items) {
      const b = utf8Bytes(serialize(it));
      if (b > maxItemBytes) {
        oversized.push(it);
        continue;
      }
      if (batch.length >= maxItems || bytes + b + 1 > maxBytes) break;
      batch.push(it);
      bytes += b + 1;
    }
    return { batch, oversized, bytes };
  }

  const SyncPolicy = {
    resyncCutoff, EXCLUDED_EVENT_TYPES, ENTITY_TYPES, CONSENT_FOR, STORE_FOR, KEY_FOR, LIMITS, ACTIVE_SESSION_QUIET_MS,
    EVENT_CLIENT_SYNC_FIELDS, windowDecision, eventDecision, entityDecision, toWire, eventToWire, canonical, hash, utf8Bytes, packBatch,
  };
  LAC.SyncPolicy = SyncPolicy;
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncPolicy;
})(typeof globalThis !== 'undefined' ? globalThis : self);
