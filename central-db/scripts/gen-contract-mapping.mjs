#!/usr/bin/env node
/*
 * Sinh bảng ánh xạ trường trong docs/DATA_CONTRACT_MAPPING.md từ:
 *   • lac-copilot/DATA_SCHEMA.json (hợp đồng client 1.3.0 từ v0.4.0: kiểu, bắt buộc, kiểm tra)
 *   • schema/eos_schema.json (catalog DB sau khi áp migration: kiểu cột, nullable, default)
 *   • bảng ánh xạ viết tay MAP bên dưới (đích, phân loại, lưu/suy ra/loại trừ, hành vi migration)
 * Chạy: node scripts/gen-contract-mapping.mjs  (sau `node scripts/db.mjs export-schema`)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, '../lac-copilot/DATA_SCHEMA.json'), 'utf8')).definitions;
const DB = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema/eos_schema.json'), 'utf8'));
const OUT = path.join(ROOT, 'docs/DATA_CONTRACT_MAPPING.md');
const MARK = '<!-- GENERATED:FIELDS -->';

// Phân loại riêng tư: SYS hệ thống · ACT hoạt động học · CNT nội dung người dùng tự viết · REF định danh nội dung STUDY4 (đề/kết quả/câu)
// · CLI trạng thái cục bộ của client · EPH định danh tạm của trình duyệt.
// Mỗi mục: [đích, phân loại, cách xử lý, ghi chú migration/khác]. Đích dạng "bảng.cột", "—" nếu không lưu.
const S = 'stored', D = 'derived', X = 'excluded';
const MAP = {
  Event: {
    eventId: ['learning_events.event_id', 'SYS', S, 'khoá (user_id, event_id)'], sessionId: ['learning_events.session_id', 'SYS', S, 'liên kết mềm'],
    sequence: ['learning_events.sequence', 'ACT', S], globalSeq: ['learning_events.global_seq', 'CLI', S, 'chỉ có nghĩa trong một thiết bị; không băm'],
    importedGlobalSeq: ['learning_events.imported_global_seq', 'CLI', S], schemaVersion: ['learning_events.schema_version', 'SYS', S],
    selectorVersion: ['learning_events.selector_version', 'SYS', S], eventType: ['learning_events.event_type', 'ACT', S, '33 loại; HEARTBEAT không có'],
    timestamp: ['learning_events.client_ts', 'ACT', S, 'phải khớp ts ±1 s; ngày không tồn tại bị từ chối'], ts: ['learning_events.client_ts', 'ACT', S, 'ms → timestamptz'],
    testId: ['learning_events.test_id', 'REF', S, 'chuỗi số'], resultId: ['learning_events.result_id', 'REF', S, 'chuỗi số'],
    pageType: ['learning_events.page_type', 'ACT', S], instanceId: ['learning_events.instance_id', 'SYS', S], localSeq: ['learning_events.local_seq', 'CLI', S],
    source: ['learning_events.source', 'SYS', S, 'không băm'], payload: ['learning_events.payload', 'ACT', S, 'kiểm tra lồng nhau, cấm khoá nhạy cảm'],
    testData: ['learning_events.test_data', 'SYS', S, 'chỉ false→true'], testDataReason: ['learning_events.test_data_reason', 'SYS', S],
    syncStatus: ['—', 'CLI', X, 'trạng thái hàng đợi cục bộ; kiểm tra kiểu, không lưu'], syncAttempts: ['—', 'CLI', X, 'như trên'],
    nextAttemptAt: ['—', 'CLI', X, 'như trên'], lastSyncError: ['—', 'CLI', X, 'có thể chứa văn bản lỗi (xem QA-02) → không lưu'],
    syncedAt: ['—', 'CLI', X, 'như trên'], inflightAt: ['—', 'CLI', X, 'như trên'], attemptId: ['—', 'CLI', X, 'như trên'],
    idempotencyKey: ['learning_events.idempotency_key', 'SYS', S, 'CHECK = event_id'], createdAt: ['learning_events.client_created_at', 'CLI', S],
  },
  Session: {
    sessionId: ['learning_sessions.session_id', 'SYS', S], kind: ['learning_sessions.kind', 'ACT', S], status: ['learning_sessions.status', 'ACT', S, 'không hạ từ COMPLETED'],
    startKind: ['learning_sessions.start_kind', 'ACT', S], endReason: ['learning_sessions.end_reason', 'ACT', S], schemaVersion: ['learning_sessions.schema_version', 'SYS', S],
    selectorVersion: ['learning_sessions.selector_version', 'SYS', S], createdAt: ['learning_sessions.client_created_at', 'ACT', S], updatedAt: ['learning_sessions.client_updated_at', 'ACT', S, 'chỉ dùng trong cùng thiết bị'],
    startedAt: ['learning_sessions.started_at', 'ACT', S], lastSeenAt: ['learning_sessions.last_seen_at', 'ACT', S], endedAt: ['learning_sessions.ended_at', 'ACT', S],
    testId: ['learning_sessions.test_id', 'REF', S], testTitle: ['learning_sessions.test_title', 'REF', S, 'tiêu đề đề công khai, ≤300'], mode: ['learning_sessions.mode', 'ACT', S],
    layout: ['learning_sessions.layout', 'SYS', S], partIds: ['learning_sessions.part_ids', 'REF', S, 'text[]'], examKey: ['learning_sessions.exam_key', 'REF', S],
    timeLimitMin: ['learning_sessions.time_limit_min', 'ACT', S], trackingLevel: ['learning_sessions.tracking_level', 'SYS', S], examStarted: ['learning_sessions.exam_started', 'ACT', S],
    instances: ['learning_session_instances + learning_time_intervals', 'ACT', S, 'tách bảng; tabId/navType bị loại'],
    tabIds: ['—', 'EPH', X, 'định danh tab Chrome tạm thời'], lastTabId: ['—', 'EPH', X, 'như trên'], reloadCount: ['learning_sessions.reload_count', 'ACT', S],
    concurrentWith: ['learning_sessions.concurrent_with', 'SYS', S, 'uuid[] ≤200'], linkCandidates: ['learning_sessions.link_candidates', 'SYS', S, 'JSONB, khoá {sessionId, reason}'],
    resultCandidates: ['learning_sessions.result_candidates', 'REF', S, 'JSONB ≤5, khoá kiểm tra; ứng viên không tự xác nhận'],
    study4RestoreUsed: ['learning_sessions.study4_restore_used', 'ACT', S], progress: ['learning_sessions.progress', 'ACT', S, 'khoá kiểm tra'],
    markedQuestions: ['learning_sessions.marked_questions', 'REF', S, 'khoá qid số, ≤1000'], currentPart: ['learning_sessions.current_part', 'ACT', S],
    partsVisited: ['learning_sessions.parts_visited', 'ACT', S], submit: ['learning_sessions.submit', 'ACT', S, 'intents có khoá kiểm tra'],
    resultId: ['learning_sessions.result_id', 'REF', S, 'một kết quả ↔ một phiên EXAM COMPLETED'],
    resultSummary: ['—', 'ACT', D, 'bản sao của exam_results.summary → không lưu (một nguồn sự thật)'],
    manualResultSummary: ['—', 'ACT', D, 'bản sao của exam_results.manual_summary/summary → không lưu'],
    linkedExamSessionId: ['learning_sessions.linked_exam_session_id', 'SYS', S], reviewPages: ['learning_sessions.review_pages', 'ACT', S],
    testData: ['learning_sessions.test_data', 'SYS', S, 'không bỏ cờ'], testDataReason: ['learning_sessions.test_data_reason', 'SYS', S],
    compat: ['learning_sessions.compat', 'SYS', S, 'enum chặt (1.2.0)'], time: ['learning_sessions.wall_clock_ms … time_extra', 'ACT', S, '8 cột ms + time_is_estimate + time_extra'],
    nextSequence: ['—', 'CLI', X, 'bộ đếm cục bộ; kiểm tra kiểu'], eventCount: ['—', 'CLI', D, 'đếm được từ learning_events'],
  },
  Instance: {
    instanceId: ['learning_session_instances.instance_id', 'SYS', S], tabId: ['—', 'EPH', X, 'không lưu'], navType: ['—', 'EPH', X, 'không lưu (vẫn kiểm tra kiểu)'],
    startedAt: ['learning_session_instances.started_at', 'ACT', S], lastSeenAt: ['learning_session_instances.last_seen_at', 'ACT', S], endedAt: ['learning_session_instances.ended_at', 'ACT', S],
    time: ['learning_session_instances.visible_ms/estimated_focused_ms + learning_time_intervals', 'ACT', S, 'has_time/has_intervals đánh dấu độ đầy đủ'],
  },
  TimeStats: {
    wallClockMs: ['learning_sessions.wall_clock_ms', 'ACT', S, 'đo trực tiếp'], visibleMs: ['learning_sessions.visible_ms', 'ACT', S, 'đo trực tiếp'],
    hiddenMs: ['learning_sessions.hidden_ms', 'ACT', S], interactionMs: ['learning_sessions.interaction_ms', 'ACT', S, 'ước tính'], audioMs: ['learning_sessions.audio_ms', 'ACT', S],
    idleMs: ['learning_sessions.idle_ms', 'ACT', S, 'ước tính'], estimatedFocusedMs: ['learning_sessions.estimated_focused_ms', 'ACT', S, 'ước tính — không phải đo'],
    suspendedMs: ['learning_sessions.suspended_ms', 'ACT', S], perPartVisibleMs: ['learning_sessions.time_extra', 'ACT', S], measuredFrom: ['learning_sessions.time_extra', 'ACT', S],
    measuredUntil: ['learning_sessions.time_extra', 'ACT', S], params: ['learning_sessions.time_extra', 'SYS', S], isEstimate: ['learning_sessions.time_is_estimate', 'ACT', S],
    estimate: ['learning_sessions.time_extra', 'ACT', S], focusIntervals: ['learning_time_intervals (kind=focus)', 'ACT', S, 'chỉ ở cấp instance'],
    visibleIntervals: ['learning_time_intervals (kind=visible)', 'ACT', S, 'chỉ ở cấp instance'], intervalsApproximate: ['*.intervals_approximate', 'ACT', S],
  },
  Result: {
    resultId: ['exam_results.external_result_id', 'REF', S, 'namespace study4; unique theo người dùng'], testId: ['exam_results.test_id', 'REF', S],
    testTitle: ['exam_results.test_title', 'REF', S], modeHint: ['exam_results.mode_hint', 'ACT', S], origin: ['exam_results.origin', 'SYS', S, 'provenance'],
    sessionId: ['exam_results.session_id', 'SYS', S, 'liên kết mềm'], candidateSessionIds: ['exam_results.candidate_session_ids', 'SYS', S, '≤5'], linkedAt: ['exam_results.linked_at', 'ACT', S],
    reviewSessionIds: ['exam_results.review_session_ids', 'SYS', S, '≤30'], firstSeenAt: ['exam_results.first_seen_at', 'ACT', S], createdAt: ['exam_results.client_created_at', 'ACT', S],
    updatedAt: ['exam_results.client_updated_at', 'ACT', S, 'mặc định createdAt/firstSeenAt nếu thiếu (bản 1.0.0)'],
    summary: ['exam_results.summary', 'ACT', S, 'eos.result_summary_error; điểm quy đổi phải null'], manualSummary: ['exam_results.manual_summary', 'ACT', S],
    summaryStatus: ['exam_results.summary_status', 'SYS', S], tagStats: ['exam_results.tag_stats', 'ACT', S, '≤128 KB, an toàn'], questionStatuses: ['exam_results.question_statuses', 'REF', S, '≤2000 câu, chỉ trạng thái'],
    testData: ['exam_results.test_data', 'SYS', S], testDataReason: ['exam_results.test_data_reason', 'SYS', S], schemaVersion: ['exam_results.schema_version', 'SYS', S, 'thiếu → 1.0.0'],
  },
  ResultSummary: Object.fromEntries(['totalQuestions', 'correctCount', 'wrongCount', 'skippedCount', 'attemptedCount', 'study4ReportedAccuracy', 'attemptedAccuracy', 'overallAccuracy',
    'completionDurationSec', 'scaledScore', 'listeningScore', 'readingScore', 'fieldStatus', 'consistency', 'source', 'parserVersion', 'selectorVersion']
    .map((k) => [k, ['exam_results.summary → ' + k, 'ACT', S, ['scaledScore', 'listeningScore', 'readingScore'].includes(k) ? 'phải null (chưa xác minh)' : k === 'fieldStatus' ? 'enum 7 giá trị' : 'số hoặc null — không thay null bằng 0']])),
  Note: {
    noteId: ['learning_notes.note_id', 'SYS', S], sessionId: ['learning_notes.session_id', 'SYS', S], testId: ['learning_notes.test_id', 'REF', S], resultId: ['learning_notes.result_id', 'REF', S],
    scope: ['learning_notes.scope', 'SYS', S], qid: ['learning_notes.qid', 'REF', S], questionNumber: ['learning_notes.question_number', 'REF', S],
    text: ['learning_notes.body', 'CNT', S, 'cần đồng ý remote_sync_knowledge'], createdAt: ['learning_notes.client_created_at', 'ACT', S], updatedAt: ['learning_notes.client_updated_at', 'ACT', S],
    testData: ['learning_notes.test_data', 'SYS', S], testDataReason: ['learning_notes.test_data_reason', 'SYS', S], schemaVersion: ['learning_notes.schema_version', 'SYS', S],
  },
  ReviewItem: {
    reviewItemId: ['review_items.review_item_id', 'SYS', S, '<resultId|sessionId>:<q…|n…>'], sessionId: ['review_items.session_id', 'SYS', S], resultId: ['review_items.result_id', 'REF', S],
    testId: ['review_items.test_id', 'REF', S], qid: ['review_items.qid', 'REF', S], questionNumber: ['review_items.question_number', 'REF', S], partLabel: ['review_items.part_label', 'REF', S],
    sources: ['review_items.sources', 'ACT', S], errorCategory: ['review_items.error_category', 'CNT', S, 'do người dùng gán'], note: ['review_items.note', 'CNT', S],
    status: ['review_items.status', 'ACT', S], createdAt: ['review_items.client_created_at', 'ACT', S], updatedAt: ['review_items.client_updated_at', 'ACT', S],
    testData: ['review_items.test_data', 'SYS', S], testDataReason: ['review_items.test_data_reason', 'SYS', S], schemaVersion: ['review_items.schema_version', 'SYS', S],
  },
  Knowledge: {
    knowledgeId: ['knowledge_entries.knowledge_id', 'SYS', S], type: ['knowledge_entries.type', 'CNT', S], title: ['knowledge_entries.title (+ title_key, normalized_key sinh)', 'CNT', S, 'trùng: 1.2.x theo (type, title_key); ≥ 1.3 theo (type, normalized_key, sense_key) — chỉ khi tạo/đổi khoá'],
    fields: ['knowledge_entries.fields', 'CNT', S, '≤20 khoá an toàn, chuỗi ≤1000'], note: ['knowledge_entries.note', 'CNT', S], tags: ['knowledge_tags + knowledge_entry_tags', 'CNT', S, 'chuẩn hoá, giữ thứ tự'],
    errorCategory: ['knowledge_entries.error_category', 'CNT', S], source: ['knowledge_entries.source_*', 'REF', S, '6 cột'], mastery: ['knowledge_entries.mastery_*', 'CNT', S, '4 cột'],
    origin: ['knowledge_entries.origin', 'SYS', S, "user|rules|import (0011); bất biến; ảnh chụp < 1.3 không ghi; phép chiếu 1.2 luôn 'user'"],
    testData: ['knowledge_entries.test_data', 'SYS', S], testDataReason: ['knowledge_entries.test_data_reason', 'SYS', S],
    createdAt: ['knowledge_entries.client_created_at', 'ACT', S], updatedAt: ['knowledge_entries.client_updated_at', 'ACT', S],
    schemaVersion: ['knowledge_entries.schema_version', 'SYS', S, 'thiếu → 1.0.0; ảnh chụp < 1.3 không hạ bản ≥ 1.3 đã lưu'],
    senseKey: ['knowledge_entries.sense_key', 'CNT', S, '1.3; phải đã chuẩn hoá (NFC, chữ thường, gộp khoảng trắng); ảnh chụp < 1.3 không ghi'],
    context: ['knowledge_entries.context', 'CNT', S, '1.3; chỉ câu người dùng tự soạn; ảnh chụp < 1.3 không ghi'],
    provenance: ['knowledge_entries.provenance', 'SYS', S, '1.3; bắt buộc khi origin ≠ user; bất biến trừ editedByUser (false→true)'],
    reviewState: ['—', 'CLI', X, "1.3; chỉ 'confirmed' được nhận (draft/rejected → draft_not_syncable); không lưu cột"],
    learningStatus: ['knowledge_entries.learning_status', 'ACT', S, '1.3; client dẫn xuất từ nhật ký ôn; "Chờ bổ sung" không lưu'],
    srs: ['—', 'CLI', D, 'dẫn xuất từ nhật ký ôn; client không gửi (unknown_field); máy chủ tính bằng eos.srs_replay'],
    normalizedKey: ['knowledge_entries.normalized_key', 'SYS', D, 'cột sinh từ (type, title); client không gửi'],
  },
  ReviewEntry: {
    reviewId: ['knowledge_review_log.review_id', 'SYS', S, 'khoá (user_id, review_id); trùng → duplicate; khác nội dung → review_conflict'],
    knowledgeId: ['knowledge_review_log.knowledge_id', 'SYS', S, 'FK → knowledge_entries (xoá cascade); bia mộ → deleted_on_server'],
    kind: ['knowledge_review_log.kind', 'ACT', S, 'graded | status_set'], grade: ['knowledge_review_log.grade', 'ACT', S, 'again | hard | good'],
    status: ['knowledge_review_log.status', 'ACT', S, 'chỉ với status_set; null = bỏ đặt tay'],
    reviewedAt: ['knowledge_review_log.reviewed_at', 'ACT', S, 'ms → timestamptz; ép đơn điệu theo bản cài'],
    installId: ['knowledge_review_log.install_id', 'SYS', S, 'uuid ngẫu nhiên của bản cài (không phải định danh thiết bị phần cứng)'],
    clientSeq: ['knowledge_review_log.client_seq', 'SYS', S, '1…1e12, tăng trong một bản cài'],
    effectiveAt: ['knowledge_review_log.effective_at', 'SYS', D, 'máy chủ gán: reviewed_at, hoặc lúc nhận nếu đồng hồ nhanh > 5 phút; giá trị client bỏ qua'],
    clockSkew: ['knowledge_review_log.clock_skew', 'SYS', D, 'máy chủ gán'], schemaVersion: ['knowledge_review_log.schema_version', 'SYS', S, '≥ 1.3.0'],
    createdAt: ['—', 'CLI', X, 'kiểm kiểu, không lưu (received_at do máy chủ ghi)'], testData: ['knowledge_review_log.test_data', 'SYS', S],
  },
};

const cols = new Map(DB.columns.map((c) => [`${c.table}.${c.column}`, c]));
function typeOf(p) {
  if (!p) return '?';
  if (p.$ref) return p.$ref.split('/').pop();
  if (p.oneOf) return p.oneOf.map(typeOf).join(' | ');
  return [].concat(p.type || (p.enum ? 'enum' : 'any')).join(' | ');
}
function validation(p) {
  if (!p) return '';
  const v = [];
  if (p.enum) v.push(`enum(${p.enum.filter((x) => x !== null).length})`);
  if (p.pattern) v.push(p.pattern.length > 30 ? 'pattern' : `\`${p.pattern}\``);
  if (p.maxLength != null) v.push(`≤${p.maxLength} ký tự`);
  if (p.minimum != null || p.maximum != null) v.push(`${p.minimum ?? ''}…${p.maximum ?? ''}`);
  if (p.maxItems != null) v.push(`≤${p.maxItems} phần tử`);
  if (p.maxProperties != null) v.push(`≤${p.maxProperties} khoá`);
  if (p.format) v.push(p.format);
  if (p.oneOf) p.oneOf.forEach((o) => { const x = validation(o); if (x) v.push(x); });
  return v.join(', ');
}
function dbInfo(target) {
  const m = /^([a-z_]+)\.([a-z_]+)$/.exec(target);
  if (!m) return ['', '', ''];
  const c = cols.get(target);
  if (!c) return ['', '', ''];
  return [c.udt_name === '_text' ? 'text[]' : c.udt_name === '_uuid' ? 'uuid[]' : c.udt_name, c.nullable ? 'có' : 'không', c.column_default ? `\`${String(c.column_default).slice(0, 28)}\`` : ''];
}

let md = '';
for (const [ent, fields] of Object.entries(MAP)) {
  const def = SCHEMA[ent];
  const req = new Set(def.required || []);
  const props = def.properties || {};
  const missing = Object.keys(props).filter((k) => !(k in fields));
  if (missing.length) throw new Error(`${ent}: thiếu ánh xạ cho ${missing.join(', ')}`);
  const extra = Object.keys(fields).filter((k) => !(k in props));
  if (extra.length) throw new Error(`${ent}: ánh xạ trường không có trong DATA_SCHEMA: ${extra.join(', ')}`);
  md += `\n### ${ent} (${Object.keys(props).length} trường)\n\n`;
  md += '| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
  for (const k of Object.keys(props)) {
    const [target, cls, how, note] = fields[k];
    const [t, n, d] = dbInfo(target);
    md += `| \`${k}\` | ${typeOf(props[k]).replace(/\|/g, '\\|')} | ${req.has(k) ? 'có' : 'không'} | ${validation(props[k]).replace(/\|/g, '\\|')} | ${target === '—' ? '—' : '`' + target + '`'} | ${t} | ${n} | ${d} | ${cls} | ${how} | ${(note || '').replace(/\|/g, '\\|')} |\n`;
  }
}
const doc = fs.readFileSync(OUT, 'utf8');
const i = doc.indexOf(MARK);
if (i < 0) throw new Error('Không thấy marker trong DATA_CONTRACT_MAPPING.md');
fs.writeFileSync(OUT, doc.slice(0, i + MARK.length) + '\n' + md);
// Danh mục cột cho DATABASE_TABLE_CATALOG.md
const CAT = path.join(ROOT, 'docs/DATABASE_TABLE_CATALOG.md');
const MARK2 = '<!-- GENERATED:COLUMNS -->';
let cat = '';
for (const t of DB.tables) {
  cat += `\n### \`eos.${t.table}\` — RLS ${t.rls ? 'bật' : 'TẮT'}\n\n${t.comment ? '> ' + t.comment + '\n\n' : ''}| Cột | Kiểu | Nullable | Default |\n|---|---|---|---|\n`;
  for (const c of DB.columns.filter((x) => x.table === t.table)) {
    cat += `| \`${c.column}\` | ${c.udt_name.replace(/^_/, '') + (c.udt_name.startsWith('_') ? '[]' : '')}${c.generated ? ' (sinh)' : ''} | ${c.nullable ? 'có' : 'không'} | ${c.column_default ? '`' + String(c.column_default).replace(/\|/g, '\\|') + '`' : ''} |\n`;
  }
  const cons = DB.constraints.filter((x) => x.table === 'eos.' + t.table && x.type !== 'c').map((x) => `\`${x.name}\` ${x.definition.replace(/\|/g, '\\|')}`);
  if (cons.length) cat += `\nKhoá/ràng buộc: ${cons.join('; ')}\n`;
  const idx = DB.indexes.filter((x) => x.table === t.table).map((x) => '`' + x.name + '`');
  if (idx.length) cat += `\nIndex: ${idx.join(', ')}\n`;
}
const catDoc = fs.readFileSync(CAT, 'utf8');
fs.writeFileSync(CAT, catDoc.slice(0, catDoc.indexOf(MARK2) + MARK2.length) + '\n' + cat);

console.log('Đã sinh ánh xạ cho', Object.keys(MAP).length, 'định nghĩa,', Object.values(MAP).reduce((n, f) => n + Object.keys(f).length, 0), 'trường.');
