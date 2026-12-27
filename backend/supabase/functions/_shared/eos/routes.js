// Bảng route: nguồn duy nhất cho router (app.js) VÀ tài liệu OpenAPI (scripts/gen-openapi.mjs).
// Mỗi handler nhận ctx { claims, body, query (URLSearchParams), params, q (truy vấn trong giao dịch của người dùng), config, fetch }.
// Không handler nào nhận user_id từ client: danh tính = claims.sub (JWT đã xác minh) → auth.uid() trong DB.
import { ApiError } from './errors.js';
import * as v from './validate.js';
import { getNotifications, patchNotifications, PREF_FIELDS } from './notifications.js';
import { PROGRESS_SQL, DUE_SQL, DUE_GROUPS, GROUP_SETS, shapeProgress, shapeDue } from './knowledgeProgress.js';

const one = async (q, sql, params) => (await q(sql, params)).rows[0];

const KIB = 1024;
const SYNC_BODY_MAX = 1024 * KIB + 16 * KIB; // 1 MiB dữ liệu (DB kiểm chính xác) + khung JSON

const PROFILE_JSON = `jsonb_build_object('displayName', p.display_name, 'timezone', p.timezone, 'preferredLanguage', p.preferred_language,
  'dataGeneration', p.data_generation, 'dataClearedAt', p.data_cleared_at, 'createdAt', p.created_at, 'updatedAt', p.updated_at)`;
const DEVICE_SCHEMA_VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

function batchBody(body, listField) {
  v.obj(body, 'body');
  const deviceId = v.uuid(body.deviceId, 'deviceId');
  const batchId = v.uuid(body.batchId, 'batchId');
  const items = v.arr(body[listField], listField, { min: 1, max: 50 });
  return { deviceId, batchId, items };
}

function pageOf(items, nextCursor, hasMore, extra = {}) {
  return { items, nextCursor: nextCursor ?? null, hasMore: Boolean(hasMore), ...extra };
}

function dateRange(query, maxDays) {
  const from = v.dateQuery(query, 'from');
  const to = v.dateQuery(query, 'to');
  if (from && to) {
    if (from > to) throw v.bad('from', 'range');
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > maxDays) throw v.bad('to', 'range_too_long');
  }
  return { from, to };
}

const ANALYTICS_META = {
  source: 'eos.v_learning_time_* (hợp các khoảng thời gian, không cộng dồn giữa tab/thiết bị)',
  testDataExcluded: true,
  unit: 'ms',
  focusIsEstimate: true,
  unknownIsNull: true,
  notes: 'visible = thời gian tab STUDY4 hiển thị (đo trực tiếp); focus = ước tính. Phiên thiếu dữ liệu thời gian không được tính là 0 (xem overview.timeCompleteness). Không suy ra điểm TOEIC.',
};

async function analytics(q, query, view, dayCol, maxDays, defaultBackDays) {
  const { from, to } = dateRange(query, maxDays);
  const r = await q(
    `with p as (select timezone, (now() at time zone timezone)::date as today from eos.profiles where user_id = (select auth.uid()))
     select p.timezone, p.today,
            coalesce($1::date, p.today - $3::int)::text as range_from, coalesce($2::date, p.today)::text as range_to,
            coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.${dayCol}) from eos.${view} x
                      where x.user_id = (select auth.uid()) and x.${dayCol} between coalesce($1::date, p.today - $3::int) and coalesce($2::date, p.today)), '[]') as rows
     from p`,
    [from, to, defaultBackDays],
  );
  const row = r.rows[0];
  if (!row) return { items: [], timezone: null, from, to, generatedAt: new Date().toISOString(), ...ANALYTICS_META, profileMissing: true };
  return {
    items: row.rows, timezone: row.timezone, from: row.range_from, to: row.range_to,
    generatedAt: new Date().toISOString(), ...ANALYTICS_META,
  };
}


function keysetCursor(query) {
  const raw = v.cursorQuery(query, 'before');
  if (!raw) return [null, null];
  const m = /^(\d{4}-\d{2}-\d{2}T[0-9:.]+Z)\|([0-9a-f-]{36})$/i.exec(raw);
  if (!m || Number.isNaN(Date.parse(m[1])) || !v.UUID_RE.test(m[2])) throw v.bad('before', 'cursor');
  return [m[1], m[2].toLowerCase()];
}

export const ROUTES = [
  {
    method: 'GET', path: '/health', auth: false, tag: 'system', summary: 'Kiểm tra dịch vụ (công khai). ?deep=1 kiểm cả kết nối DB.',
    query: { deep: 'boolean (1)' },
    handler: async ({ query, db, config }) => {
      const out = { status: 'ok', service: 'eos-api', version: config.version, time: new Date().toISOString() };
      if (query.get('deep') === '1') {
        try { await db.ping(); out.database = 'ok'; } catch { throw new ApiError(503, 'service_unavailable', { retry: 'backoff', headers: { 'Retry-After': '30' } }); }
      }
      return out;
    },
  },
  {
    method: 'GET', path: '/v1/me', scope: 'read', tag: 'account', summary: 'Hồ sơ, đồng ý hiện tại, số thiết bị hoạt động.',
    handler: async ({ q, claims }) => {
      const r = await one(q, `select
          (select ${PROFILE_JSON} from eos.profiles p where p.user_id = (select auth.uid())) as profile,
          coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.consent_type) from eos.v_consent_current c where c.user_id = (select auth.uid())), '[]') as consent,
          (select count(*)::int from eos.devices d where d.user_id = (select auth.uid()) and d.revoked_at is null) as active_devices`);
      // serverTime (WP1.2, IDA-05-002): extension đo lệch đồng hồ để đặt mốc chặn EOS10 đúng hệ đồng hồ của thiết bị. Trường thêm, không phá client cũ.
      return { userId: claims.sub, profile: r.profile, consent: r.consent, activeDevices: r.active_devices, serverTime: new Date().toISOString() };
    },
  },
  {
    method: 'PATCH', path: '/v1/me', scope: 'write', maxBody: 4 * KIB, tag: 'account', summary: 'Tạo/cập nhật hồ sơ của chính mình.',
    body: { displayName: 'string ≤ 80 | null', timezone: 'IANA, vd Asia/Ho_Chi_Minh', preferredLanguage: 'vi | en | xx-XX' },
    handler: async ({ q, body }) => {
      v.obj(body, 'body');
      const name = v.text(body.displayName, 'displayName', { max: 80 });
      const tz = v.text(body.timezone, 'timezone', { max: 64, pattern: /^[A-Za-z0-9_+\/-]+$/ });
      const lang = v.text(body.preferredLanguage, 'preferredLanguage', { max: 5, pattern: /^[a-z]{2}(-[A-Z]{2})?$/ });
      const r = await one(q, `select ${PROFILE_JSON} as profile from eos.upsert_my_profile($1, $2, $3) p`, [name, tz, lang]);
      return { profile: r.profile };
    },
  },
  {
    method: 'GET', path: '/v1/devices', scope: 'read', tag: 'devices', summary: 'Danh sách thiết bị của chính mình.',
    handler: async ({ q }) => {
      const r = await q(`select device_id as "deviceId", label, client_kind as "clientKind", extension_version as "extensionVersion",
          schema_version as "schemaVersion", data_generation as "dataGeneration", registered_at as "registeredAt", last_seen_at as "lastSeenAt",
          revoked_at as "revokedAt", revoked_reason as "revokedReason"
        from eos.devices where user_id = (select auth.uid()) order by registered_at`);
      return { items: r.rows };
    },
  },
  {
    method: 'POST', path: '/v1/devices', scope: 'device', maxBody: 4 * KIB, status: 201, tag: 'devices',
    summary: 'Đăng ký thiết bị (UUID do máy chủ cấp). Nhãn thân thiện, không serial/MAC/fingerprint.',
    body: { label: 'string 1–60, vd "Máy công ty"', extensionVersion: 'x.y.z', schemaVersion: 'x.y.z' },
    handler: async ({ q, body }) => {
      v.obj(body, 'body');
      const label = v.text(body.label, 'label', { max: 60, required: true });
      const ext = v.text(body.extensionVersion, 'extensionVersion', { max: 11, required: true, pattern: DEVICE_SCHEMA_VERSION_RE });
      const sv = v.text(body.schemaVersion, 'schemaVersion', { max: 11, required: true, pattern: DEVICE_SCHEMA_VERSION_RE });
      // Hai câu lệnh: dòng do hàm chèn không nằm trong snapshot của câu lệnh đang gọi hàm.
      const { id } = await one(q, 'select eos.register_device($1, $2, $3) as id', [label, ext, sv]);
      return one(q, `select device_id as "deviceId", label, data_generation as "dataGeneration", registered_at as "registeredAt"
        from eos.devices where device_id = $1`, [id]);
    },
  },
  {
    method: 'PATCH', path: '/v1/devices/{deviceId}', scope: 'write', maxBody: 4 * KIB, tag: 'devices',
    summary: 'WP4: thiết bị báo phiên bản extension/schema hiện tại (sau nâng cấp) — để máy chủ tính đúng upgradeRecommended.',
    body: { extensionVersion: 'x.y.z', schemaVersion: 'x.y.z' },
    handler: async ({ q, params, body }) => {
      const id = v.uuid(params.deviceId, 'deviceId');
      v.obj(body, 'body');
      const ext = v.text(body.extensionVersion, 'extensionVersion', { max: 11, required: true, pattern: DEVICE_SCHEMA_VERSION_RE });
      const sv = v.text(body.schemaVersion, 'schemaVersion', { max: 11, required: true, pattern: DEVICE_SCHEMA_VERSION_RE });
      return (await one(q, 'select eos.touch_device($1, $2, $3) as r', [id, ext, sv])).r;
    },
  },
  {
    method: 'POST', path: '/v1/devices/{deviceId}/revoke', scope: 'device', maxBody: 4 * KIB, tag: 'devices',
    summary: 'Thu hồi thiết bị: thiết bị đó dừng đồng bộ; dữ liệu đã có trên máy chủ giữ nguyên.',
    body: { reason: 'string ≤ 120 (tuỳ chọn)' },
    handler: async ({ q, params, body }) => {
      const id = v.uuid(params.deviceId, 'deviceId');
      const reason = body == null ? null : v.text(v.obj(body, 'body').reason, 'reason', { max: 120 });
      await q('select eos.revoke_device($1, $2)', [id, reason || 'user_request']);
      return { deviceId: id, revoked: true };
    },
  },
  {
    method: 'GET', path: '/v1/consent', scope: 'read', tag: 'consent', summary: 'Trạng thái đồng ý hiện tại (sổ chỉ-thêm).',
    handler: async ({ q }) => {
      const r = await q(`select consent_type as "type", status, policy_version as "policyVersion", scope, effective_at as "effectiveAt",
          revoked_at as "revokedAt", last_granted_at as "lastGrantedAt"
        from eos.v_consent_current where user_id = (select auth.uid()) order by consent_type`);
      return { items: r.rows };
    },
  },
  {
    method: 'POST', path: '/v1/consent', scope: 'write', maxBody: 8 * KIB, status: 201, tag: 'consent',
    summary: 'Ghi một quyết định đồng ý/thu hồi (remote_sync_activity, remote_sync_knowledge, email_notifications). Mặc định là chưa đồng ý.',
    body: { type: 'remote_sync_activity | remote_sync_knowledge | email_notifications', granted: 'boolean', policyVersion: 'string', scope: 'object (tuỳ chọn)', deviceId: 'uuid (tuỳ chọn)' },
    handler: async ({ q, body, dbVersion }) => {
      v.obj(body, 'body');
      const type = v.oneOf(body.type, v.CONSENT_TYPES, 'type');
      if (type === 'email_notifications' && v.semverCmp(dbVersion, '0.4.0') < 0) throw v.bad('type', 'enum');
      const granted = v.bool(body.granted, 'granted');
      const pv = v.text(body.policyVersion, 'policyVersion', { max: 32, required: true, pattern: /^[0-9A-Za-z._-]+$/ });
      const scope = body.scope == null ? {} : v.obj(body.scope, 'scope');
      if (JSON.stringify(scope).length > 2048) throw v.bad('scope', 'too_large');
      const deviceId = v.optUuid(body.deviceId, 'deviceId');
      const r = await one(q, 'select eos.record_consent($1, $2, $3, $4::jsonb, $5) as id', [type, granted, pv, JSON.stringify(scope), deviceId]);
      return { consentId: r.id, type, status: granted ? 'granted' : 'revoked' };
    },
  },
  {
    method: 'GET', path: '/v1/notifications', scope: 'read', tag: 'notifications', minDb: '0.4.0',
    summary: 'Email thông báo: tuỳ chọn, múi giờ và 20 lần gửi gần nhất. Không trả địa chỉ email.',
    handler: ({ q }) => getNotifications(q),
  },
  {
    method: 'PATCH', path: '/v1/notifications', scope: 'write', maxBody: 4 * KIB, tag: 'notifications', minDb: '0.4.0',
    summary: 'Đổi tuỳ chọn email thông báo (gửi phần cần đổi). Người nhận luôn là email đăng nhập; trường lạ bị từ chối.',
    body: { ...PREF_FIELDS, timezone: 'IANA, vd Asia/Ho_Chi_Minh (dùng chung với hồ sơ)' },
    handler: ({ q, body }) => patchNotifications(q, body),
  },
  {
    method: 'POST', path: '/v1/notifications/test', scope: 'write', maxBody: 1 * KIB, status: 202, tag: 'notifications', minDb: '0.4.0',
    summary: 'Xếp hàng một thư thử tới email đăng nhập, tối đa 3 lần trong 24 giờ. Thư đi ở lượt chạy kế tiếp.',
    handler: async ({ q }) => { await q('select eos.request_my_test_email()'); return { queued: true }; },
  },
  {
    method: 'POST', path: '/v1/sync/events', scope: 'sync', maxBody: SYNC_BODY_MAX, tag: 'sync',
    summary: 'Đẩy một lô 1–50 event (≤ 1 MiB, ≤ 64 KB/event). Idempotent theo batchId + eventId. Ack chỉ sau COMMIT.',
    body: { deviceId: 'uuid', batchId: 'uuid (giữ nguyên khi retry)', events: 'Event schema 1.x [1..50]' },
    handler: async ({ q, body }) => {
      const { deviceId, batchId, items } = batchBody(body, 'events');
      return (await one(q, 'select eos.ingest_event_batch($1, $2, $3::jsonb) as r', [deviceId, batchId, JSON.stringify(items)])).r;
    },
  },
  {
    method: 'POST', path: '/v1/sync/entities/{type}', scope: 'sync', maxBody: SYNC_BODY_MAX, tag: 'sync',
    summary: 'Đẩy ảnh chụp thực thể (session/result/note/review_item/knowledge) kèm baseRevision. Không last-write-wins.',
    body: { deviceId: 'uuid', batchId: 'uuid', records: '[{record, baseRevision?}] [1..50]' },
    handler: async ({ q, params, body }) => {
      const type = v.oneOf(params.type, v.SYNC_ENTITY_TYPES, 'type');
      const { deviceId, batchId, items } = batchBody(body, 'records');
      return (await one(q, 'select eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb) as r', [deviceId, batchId, type, JSON.stringify(items)])).r;
    },
  },
  {
    method: 'GET', path: '/v1/sync/status', scope: 'read', tag: 'sync', summary: 'Trạng thái đồng bộ của thiết bị: thế hệ dữ liệu, đồng ý, thu hồi, con trỏ.',
    query: { deviceId: 'uuid (bắt buộc)' },
    handler: async ({ q, query, config, dbVersion }) => {
      const id = v.uuid(query.get('deviceId'), 'deviceId');
      const r = (await one(q, 'select eos.sync_status($1) as r', [id])).r;
      // WP4 (C-05): DB báo knowledgePull='legacy_1_2' vì backend 0.1 gọi pull_entities 3 tham số; backend 0.2 truyền clientSchema
      // nên ghi đè. reviewLogSync chỉ true khi kéo được nhật ký ôn (eos.pull_review_log của 0013, DB ≥ 0.3.2).
      r.capabilities = {
        ...(r.capabilities && typeof r.capabilities === 'object' ? r.capabilities : {}),
        apiVersion: config.version,
        knowledgePull: 'client_schema',
        srsAlgorithmVersion: v.semverCmp(dbVersion, '0.3.3') >= 0 ? 2 : 1,
        reviewLogSync: v.semverCmp(dbVersion, '0.3.2') >= 0,
      };
      return r;
    },
  },
  {
    // Phải đứng TRƯỚC /v1/sync/changes/{type}: router chọn route khớp đầu tiên.
    method: 'POST', path: '/v1/sync/review-log', scope: 'sync', maxBody: SYNC_BODY_MAX, tag: 'sync',
    summary: 'WP4: đẩy một lô 1–50 lượt ôn (chỉ-thêm, schema ≥ 1.3.0). Idempotent theo batchId + reviewId. Cần đồng ý đồng bộ kiến thức.',
    body: { deviceId: 'uuid', batchId: 'uuid (giữ nguyên khi retry)', entries: 'ReviewEntry 1.3 [1..50]' },
    handler: async ({ q, body }) => {
      const { deviceId, batchId, items } = batchBody(body, 'entries');
      return (await one(q, 'select eos.ingest_review_log($1, $2, $3::jsonb) as r', [deviceId, batchId, JSON.stringify(items)])).r;
    },
  },
  {
    method: 'GET', path: '/v1/sync/changes/review-log', scope: 'read', tag: 'sync', minDb: '0.3.2',
    summary: 'WP4: kéo nhật ký ôn tăng dần theo change_seq (để thiết bị khác phát lại SRS).',
    query: { after: 'integer ≥ 0 (con trỏ)', limit: '1..500 (mặc định 200)' },
    handler: async ({ q, query }) => {
      const after = v.intQuery(query, 'after', { def: 0, max: Number.MAX_SAFE_INTEGER });
      const limit = v.intQuery(query, 'limit', { def: 200, min: 1, max: 500 });
      return (await one(q, 'select eos.pull_review_log($1, $2) as r', [after, limit])).r;
    },
  },
  {
    method: 'GET', path: '/v1/sync/changes/{type}', scope: 'read', tag: 'sync', summary: 'Kéo tăng dần theo change_seq (note/review_item/knowledge).',
    query: { after: 'integer ≥ 0 (con trỏ)', limit: '1..200 (mặc định 50)',
      clientSchema: 'x.y.z (tuỳ chọn, WP4): ≥ 1.3.0 → kiến thức hình dạng 1.3 + mọi loại; bỏ trống → hình dạng 1.2 như backend 0.1' },
    handler: async ({ q, params, query }) => {
      const type = v.oneOf(params.type, v.PULL_ENTITY_TYPES, 'type');
      const after = v.intQuery(query, 'after', { def: 0, max: Number.MAX_SAFE_INTEGER });
      const limit = v.intQuery(query, 'limit', { def: 50, min: 1, max: 200 });
      const cs = v.schemaQuery(query);
      if (cs == null) return (await one(q, 'select eos.pull_entities($1, $2, $3) as r', [type, after, limit])).r;
      return (await one(q, 'select eos.pull_entities($1, $2, $3, $4) as r', [type, after, limit, cs])).r;
    },
  },
  {
    method: 'GET', path: '/v1/sync/tombstones', scope: 'read', tag: 'sync', summary: 'Bia mộ (bản ghi người dùng đã xoá trên máy chủ), kéo tăng dần.',
    query: { after: 'integer ≥ 0', limit: '1..500 (mặc định 100)' },
    handler: async ({ q, query }) => {
      const after = v.intQuery(query, 'after', { def: 0, max: Number.MAX_SAFE_INTEGER });
      const limit = v.intQuery(query, 'limit', { def: 100, min: 1, max: 500 });
      return (await one(q, 'select eos.pull_tombstones($1, $2) as r', [after, limit])).r;
    },
  },
  {
    method: 'POST', path: '/v1/sync/acknowledge-generation', scope: 'write', maxBody: 4 * KIB, tag: 'sync',
    summary: 'Thiết bị xác nhận đã xử lý việc xoá toàn bộ (EOS10) — chỉ gọi SAU khi đã bỏ hàng đợi thế hệ cũ.',
    body: { deviceId: 'uuid' },
    handler: async ({ q, body }) => {
      const id = v.uuid(v.obj(body, 'body').deviceId, 'deviceId');
      return { deviceId: id, dataGeneration: (await one(q, 'select eos.acknowledge_data_generation($1) as g', [id])).g };
    },
  },
  {
    method: 'GET', path: '/v1/entities/{type}/{key}', scope: 'read', tag: 'entities', summary: 'Đọc một thực thể + revision (404 nếu không có, 410 nếu đã xoá).',
    query: { clientSchema: 'x.y.z (tuỳ chọn, WP4): ≥ 1.3.0 → kiến thức hình dạng 1.3; client cũ không thấy loại mới (404)' },
    handler: async ({ q, params, query }) => {
      const type = v.oneOf(params.type, v.PULL_ENTITY_TYPES, 'type');
      const key = v.key(params.key, 'key');
      const cs = v.schemaQuery(query);
      const r = cs == null
        ? (await one(q, 'select eos.get_entity($1, $2) as r', [type, key])).r
        : (await one(q, 'select eos.get_entity($1, $2, $3) as r', [type, key, cs])).r;
      if (!r) throw new ApiError(404, 'not_found');
      if (r.deleted) throw new ApiError(410, 'gone', { extra: { key } });
      return r;
    },
  },
  {
    method: 'DELETE', path: '/v1/entities/{type}/{key}', scope: 'write', tag: 'entities', summary: 'Xoá một bản ghi trên máy chủ (tạo bia mộ). Không xoá dữ liệu cục bộ.',
    handler: async ({ q, params }) => {
      const type = v.oneOf(params.type, v.DELETE_ENTITY_TYPES, 'type');
      const key = v.key(params.key, 'key');
      return (await one(q, 'select eos.delete_my_records($1, $2::text[]) as r', [type, [key]])).r;
    },
  },
  {
    method: 'GET', path: '/v1/sessions', scope: 'read', tag: 'history', summary: 'Lịch sử phiên học (mới nhất trước), phân trang keyset.',
    query: { before: 'con trỏ "<ISO>|<uuid>"', limit: '1..200 (mặc định 50)', includeTestData: '1 để gồm dữ liệu test' },
    handler: async ({ q, query }) => {
      const [bt, bid] = keysetCursor(query);
      const limit = v.intQuery(query, 'limit', { def: 50, min: 1, max: 200 });
      const incl = query.get('includeTestData') === '1';
      const r = await q(`select session_id as "sessionId", kind, status, test_id as "testId", test_title as "testTitle", mode, started_at as "startedAt",
          ended_at as "endedAt", wall_clock_ms as "wallClockMs", visible_ms as "visibleMs", estimated_focused_ms as "estimatedFocusedMs",
          time_is_estimate as "timeIsEstimate", result_id as "resultId", test_data as "testData", revision, server_updated_at as "serverUpdatedAt"
        from eos.learning_sessions
        where user_id = (select auth.uid()) and ($3 or not test_data)
          and ($1::timestamptz is null or (started_at, session_id) < ($1::timestamptz, $2::uuid))
        order by started_at desc, session_id desc limit $4`, [bt, bid, incl, limit + 1]);
      const more = r.rows.length > limit;
      const items = r.rows.slice(0, limit);
      const last = items[items.length - 1];
      return pageOf(items, more && last ? `${new Date(last.startedAt).toISOString()}|${last.sessionId}` : null, more);
    },
  },
  {
    method: 'GET', path: '/v1/results', scope: 'read', tag: 'history', summary: 'Kết quả bài thi đã lưu (mới nhất trước), phân trang keyset. Không có điểm quy đổi.',
    query: { before: 'con trỏ "<ISO>|<uuid>"', limit: '1..200 (mặc định 50)', includeTestData: '1 để gồm dữ liệu test' },
    handler: async ({ q, query }) => {
      const [bt, bid] = keysetCursor(query);
      const limit = v.intQuery(query, 'limit', { def: 50, min: 1, max: 200 });
      const incl = query.get('includeTestData') === '1';
      const r = await q(`select result_uid as "resultUid", external_result_id as "resultId", test_id as "testId", test_title as "testTitle",
          mode_hint as "modeHint", origin, session_id as "sessionId", summary, manual_summary as "manualSummary", summary_status as "summaryStatus",
          test_data as "testData", first_seen_at as "firstSeenAt", linked_at as "linkedAt", revision, server_updated_at as "serverUpdatedAt"
        from eos.exam_results
        where user_id = (select auth.uid()) and ($3 or not test_data)
          and ($1::timestamptz is null or (first_seen_at, result_uid) < ($1::timestamptz, $2::uuid))
        order by first_seen_at desc, result_uid desc limit $4`, [bt, bid, incl, limit + 1]);
      const more = r.rows.length > limit;
      const items = r.rows.slice(0, limit);
      const last = items[items.length - 1];
      return pageOf(items, more && last ? `${new Date(last.firstSeenAt).toISOString()}|${last.resultUid}` : null, more);
    },
  },
  {
    method: 'GET', path: '/v1/knowledge', scope: 'read', tag: 'history',
    summary: 'Kho kiến thức trên máy chủ (hình dạng 1.3 + normalizedKey/senseKey, mọi loại), kéo theo con trỏ.',
    query: { after: 'integer ≥ 0', limit: '1..200 (mặc định 50)' },
    handler: async ({ q, query, dbVersion }) => {
      const after = v.intQuery(query, 'after', { def: 0, max: Number.MAX_SAFE_INTEGER });
      const limit = v.intQuery(query, 'limit', { def: 50, min: 1, max: 200 });
      // DB 0.3.2 (0013) thêm normalizedKey của máy chủ; DB 0.3.0/0.3.1 vẫn trả hình dạng 1.3 (không có normalizedKey) thay vì 503.
      if (v.semverCmp(dbVersion, '0.3.2') >= 0) return (await one(q, 'select eos.list_my_knowledge($1, $2) as r', [after, limit])).r;
      return (await one(q, `select eos.pull_entities('knowledge', $1, $2, '1.3.0') as r`, [after, limit])).r;
    },
  },
  {
    // WP8.2 (chuyển từ WP5 — WP5-F07). Chỉ đọc, không migration mới: phát lại nhật ký ôn bằng eos.srs_replay (SRS v2 = DB 0.3.3).
    method: 'GET', path: '/v1/knowledge/progress', scope: 'read', tag: 'knowledge', minDb: '0.3.3',
    summary: 'WP8: tiến độ kho — số mục theo nhóm ôn (quá hạn/hôm nay/mới/củng cố/đã vững/sắp tới), trạng thái học, lượt ôn 6 tuần, lịch 7 ngày. '
      + '"Hôm nay" theo múi giờ hồ sơ. Không phần trăm năng lực, không dự đoán điểm. Dữ liệu thử không được tính.',
    handler: async ({ q }) => shapeProgress(await one(q, PROGRESS_SQL, [-42, 8])),
  },
  {
    method: 'GET', path: '/v1/knowledge/due', scope: 'read', tag: 'knowledge', minDb: '0.3.3',
    summary: 'WP8: danh sách mục theo nhóm ôn (mặc định "due" = quá hạn + hôm nay), sắp theo hạn ôn; "all" gồm cả mục không vào ôn (lưu trữ/không ôn/chờ bổ sung). Phân trang keyset.',
    query: { group: DUE_GROUPS.join(' | ') + ' (mặc định due)', after: 'con trỏ "<ms>|<uuid>"', limit: '1..200 (mặc định 50)' },
    handler: async ({ q, query }) => {
      const group = v.oneOf(query.get('group') || 'due', DUE_GROUPS, 'group');
      const limit = v.intQuery(query, 'limit', { def: 50, min: 1, max: 200 });
      const raw = v.cursorQuery(query, 'after');
      let sk = null;
      let kid = null;
      if (raw) {
        const m = /^(-?\d{1,15})\|([0-9a-f-]{36})$/i.exec(raw);
        if (!m || !v.UUID_RE.test(m[2])) throw v.bad('after', 'cursor');
        [sk, kid] = [m[1], m[2].toLowerCase()];
      }
      const set = group === 'all' ? [...GROUP_SETS.all, 'archived', 'note', 'incomplete'] : GROUP_SETS[group];
      return shapeDue(await one(q, DUE_SQL, [0, 1, set, sk, kid, limit + 1]), group, limit);
    },
  },
  {
    method: 'GET', path: '/v1/analytics/daily', scope: 'read', tag: 'analytics', summary: 'Thời gian học theo ngày (múi giờ hồ sơ), mặc định 30 ngày gần nhất, tối đa 366 ngày.',
    query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' },
    handler: ({ q, query }) => analytics(q, query, 'v_learning_time_daily', 'local_day', 366, 29),
  },
  {
    method: 'GET', path: '/v1/analytics/weekly', scope: 'read', tag: 'analytics', summary: 'Thời gian học theo tuần (bắt đầu thứ Hai), mặc định 12 tuần.',
    query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' },
    handler: ({ q, query }) => analytics(q, query, 'v_learning_time_weekly', 'week_start', 800, 7 * 11 + 6),
  },
  {
    method: 'GET', path: '/v1/analytics/monthly', scope: 'read', tag: 'analytics', summary: 'Thời gian học theo tháng, mặc định 12 tháng.',
    query: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' },
    handler: ({ q, query }) => analytics(q, query, 'v_learning_time_monthly', 'month_start', 3660, 366),
  },
  {
    method: 'GET', path: '/v1/analytics/overview', scope: 'read', tag: 'analytics',
    summary: 'Tổng quan: độ chính xác gộp (kèm tử/mẫu), độ đầy đủ dữ liệu thời gian, số phiên thi hoàn thành, số kiến thức. Không dự đoán điểm.',
    handler: async ({ q }) => {
      const r = await one(q, `select
          (select to_jsonb(a) - 'user_id' from eos.v_practice_accuracy_summary a where a.user_id = (select auth.uid())) as accuracy,
          coalesce((select jsonb_object_agg(completeness, n) from (select completeness, count(*)::int n from eos.v_time_completeness
                    where user_id = (select auth.uid()) group by completeness) t), '{}') as time_completeness,
          (select count(*)::int from eos.v_completed_exam_sessions where user_id = (select auth.uid())) as completed_exams,
          -- IDA-05-003: testDataExcluded = true phải đúng thật: loại cờ riêng VÀ bản ghi thuộc phiên test_data.
          (select count(*)::int from eos.knowledge_entries where user_id = (select auth.uid()) and not test_data) as knowledge,
          (select count(*)::int from eos.review_items ri where ri.user_id = (select auth.uid()) and not ri.test_data
             and not exists (select 1 from eos.learning_sessions s where s.user_id = ri.user_id and s.session_id = ri.session_id and s.test_data)) as review_items,
          (select count(*)::int from eos.learning_notes n where n.user_id = (select auth.uid()) and not n.test_data
             and not exists (select 1 from eos.learning_sessions s where s.user_id = n.user_id and s.session_id = n.session_id and s.test_data)) as notes`);
      return {
        accuracy: r.accuracy, timeCompleteness: r.time_completeness, completedExams: r.completed_exams,
        counts: { knowledge: r.knowledge, reviewItems: r.review_items, notes: r.notes },
        generatedAt: new Date().toISOString(), testDataExcluded: true,
        notes: 'Độ chính xác chỉ tính trên kết quả có đủ dữ liệu (xem results_excluded_missing_data). Không suy ra điểm TOEIC quy đổi.',
      };
    },
  },
  {
    method: 'POST', path: '/v1/privacy/delete-records', scope: 'privacy', maxBody: 64 * KIB, tag: 'privacy',
    summary: 'Xoá chọn lọc trên máy chủ (tạo bia mộ). Không xoá dữ liệu cục bộ.',
    body: { entityType: 'session | event | result | note | review_item | knowledge', keys: 'string[1..500]' },
    handler: async ({ q, body }) => {
      v.obj(body, 'body');
      const type = v.oneOf(body.entityType, [...v.DELETE_ENTITY_TYPES, 'event'], 'entityType');
      const keys = v.arr(body.keys, 'keys', { min: 1, max: 500 }).map((k, i) => v.key(k, `keys[${i}]`));
      return (await one(q, 'select eos.delete_my_records($1, $2::text[]) as r', [type, keys])).r;
    },
  },
  {
    method: 'POST', path: '/v1/privacy/delete-knowledge', scope: 'privacy', maxBody: 4 * KIB, tag: 'privacy', minDb: '0.3.2',
    summary: 'WP4: xoá kiến thức trên máy chủ theo nhóm loại và/hoặc khoảng thời gian tạo [from, to) (bia mộ; nhật ký ôn đi kèm). Không xoá dữ liệu cục bộ.',
    body: { confirm: '"DELETE_KNOWLEDGE_SELECTION"', types: 'string[0..10] (tuỳ chọn)', from: 'RFC 3339 (tuỳ chọn)', to: 'RFC 3339 (tuỳ chọn)' },
    handler: async ({ q, body }) => {
      v.obj(body, 'body');
      if (body.confirm !== 'DELETE_KNOWLEDGE_SELECTION') throw v.bad('confirm', 'confirmation');
      const types = body.types == null ? [] : v.arr(body.types, 'types', { min: 0, max: 10 }).map((t, i) => {
        if (typeof t !== 'string' || !v.KNOWLEDGE_TYPE_RE.test(t)) throw v.bad(`types[${i}]`, 'enum');
        return t;
      });
      const from = v.isoBody(body.from, 'from');
      const to = v.isoBody(body.to, 'to');
      if (types.length === 0 && from == null && to == null) throw v.bad('types', 'filter_required');
      if (from != null && to != null && Date.parse(from) >= Date.parse(to)) throw v.bad('to', 'invalid_range');
      return (await one(q, 'select eos.delete_my_knowledge_by_filter($1::text[], $2::timestamptz, $3::timestamptz, $4) as r',
        [types, from, to, 'DELETE_KNOWLEDGE_SELECTION'])).r;
    },
  },
  {
    method: 'POST', path: '/v1/privacy/delete-all', scope: 'privacy', maxBody: 4 * KIB, tag: 'privacy',
    summary: 'Xoá TOÀN BỘ dữ liệu học tập trên máy chủ (tăng data_generation; mọi thiết bị nhận resync_required).',
    body: { confirm: '"DELETE_ALL_MY_LEARNING_DATA"' },
    handler: async ({ q, body }) => {
      if (v.obj(body, 'body').confirm !== 'DELETE_ALL_MY_LEARNING_DATA') throw v.bad('confirm', 'confirmation');
      return (await one(q, 'select eos.delete_all_my_learning_data($1) as r', ['DELETE_ALL_MY_LEARNING_DATA'])).r;
    },
  },
  {
    method: 'POST', path: '/v1/privacy/delete-account', scope: 'privacy', maxBody: 4 * KIB, tag: 'privacy',
    summary: 'Xoá tài khoản: dữ liệu eos (giao dịch DB) rồi người dùng Auth (Admin API, sau COMMIT). Cần EOS_ENABLE_ACCOUNT_DELETION=1.',
    body: { confirm: '"DELETE_MY_ACCOUNT"' },
    handler: async ({ body, config }) => {
      if (v.obj(body, 'body').confirm !== 'DELETE_MY_ACCOUNT') throw v.bad('confirm', 'confirmation');
      if (!config.accountDeletion?.enabled) throw new ApiError(501, 'not_enabled', { retry: 'never' });
      return 'DELETE_ACCOUNT'; // app.js xử lý hai pha (DB commit → Auth Admin API)
    },
  },
  {
    method: 'GET', path: '/v1/privacy/export', scope: 'export', tag: 'privacy', summary: 'Manifest xuất dữ liệu đám mây (asOf, dataGeneration, counts, sections).',
    handler: async ({ q }) => (await one(q, 'select eos.export_manifest() as r')).r,
  },
  {
    method: 'GET', path: '/v1/privacy/export/{section}', scope: 'export', tag: 'privacy',
    summary: 'Một trang xuất (≤ 500 dòng) của một mục; tiếp tục bằng nextCursor; asOf + generation lấy từ manifest.',
    query: { after: 'con trỏ (nextCursor trang trước)', limit: '1..500 (mặc định 500)', asOf: 'ISO từ manifest (bắt buộc)', generation: 'integer từ manifest (bắt buộc)' },
    handler: async ({ q, params, query }) => {
      const section = v.text(params.section, 'section', { max: 64, required: true, pattern: /^[a-z_]+$/ });
      const after = v.cursorQuery(query, 'after', { max: 400 });
      const limit = v.intQuery(query, 'limit', { def: 500, min: 1, max: 500 });
      const asOf = v.isoQuery(query, 'asOf');
      if (!asOf) throw v.bad('asOf', 'required');
      // IDA-05-005: tài khoản mới chưa có hồ sơ → manifest trả dataGeneration = 0 (coalesce trong eos.export_manifest).
      const gen = v.intQuery(query, 'generation', { def: null, min: 0, max: 2147483647 });
      if (gen == null) throw v.bad('generation', 'required');
      return (await one(q, 'select eos.export_page($1, $2, $3, $4::timestamptz, $5) as r', [section, after, limit, asOf, gen])).r;
    },
  },
];

// Biên dịch đường dẫn có tham số {name} → RegExp.
export function compileRoutes(routes = ROUTES) {
  return routes.map((r) => {
    const names = [];
    const re = new RegExp('^' + r.path.replace(/\{(\w+)\}/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
    return { ...r, re, names };
  });
}
