# API REFERENCE — eos-api v0.2.0

> **Phiên bản:** 0.2.0 (Phase 6B WP4, nhánh `feature/phase6b-wp4`) — **chỉ kiểm thử cục bộ, chưa deploy**. Dự án dev đang chạy eos-api **0.1.0**.
> 0.2.0 cần DB ≥ **0.3.0** (migration 0011); route đánh dấu *minDb 0.3.2* cần migration 0013. DB thấp hơn → 503 `db_version_unsupported` (§2).
> Thay đổi so với 0.1.0: §3.1.

> **Base URL**
> - Cloud (**chưa deploy**): `https://<ref>.supabase.co/functions/v1/eos-api`
> - Cục bộ: `http://127.0.0.1:54321/functions/v1/eos-api` (`node backend/scripts/gateway.mjs`)
>
> **Máy đọc được:** `OPENAPI.json` (sinh từ bảng route `backend/supabase/functions/_shared/eos/routes.js`, không sửa tay).
>
> **Đã kiểm thử (0.2.0):** 80 test Node trên GoTrue + Postgres thật (13 migration, DB 0.3.2), và 7 kiểm tra trong Supabase edge-runtime (Deno). Đều là cục bộ, dữ liệu tổng hợp. Xem `docs/phase6/WP4_REPORT.md` (0.1.0: `PHASE5_TEST_REPORT.md`).

## 1. Quy ước chung

| Mục | Quy ước |
|---|---|
| Xác thực | `Authorization: Bearer <access token Supabase Auth>` cho mọi `/v1/*`. Token **không bao giờ** ở query string: có `?access_token=`/`?token=` → 400 `token_in_url`. |
| Danh tính | `sub` của JWT. **Không** route nào nhận `user_id`. |
| Body | `application/json`, UTF-8; giới hạn theo route (xem bảng §3). Vượt → 413 **trước** khi đọc hết. Sai loại → 415. JSON hỏng → 400 `invalid_json`. |
| Request ID | Gửi `X-Request-Id` (8–64 ký tự `[A-Za-z0-9-]`) hoặc để server sinh. Luôn có trong header phản hồi và trong `error.requestId`. |
| Thời gian | ISO 8601 UTC (`serverReceivedAt`, `registeredAt`…). Bản ghi thực thể kéo về dùng mốc **ms** như client (`createdAt`, `updatedAt`). |
| Không biết | `null` — không bao giờ 0. |
| Phân trang | Luôn có trần. Thực thể/phiên/kết quả: `limit` ≤ 200. Bia mộ/xuất: ≤ 500. Trả `nextCursor` + `hasMore`. |
| Cache | `Cache-Control: no-store`; `X-Content-Type-Options: nosniff`; CSP `default-src 'none'`. |
| CORS | Chỉ origin trong `EOS_ALLOWED_ORIGINS`. Service worker của extension (có host permission) không cần CORS. |

## 2. Lỗi

```json
{ "error": { "code": "consent_required", "message": "Chưa có đồng ý đồng bộ cho loại dữ liệu này. Dữ liệu vẫn được giữ trên thiết bị.",
             "retry": "consent", "requestId": "…", "field": "…", "reason": "…", "retryAfterSeconds": 30 } }
```

| HTTP | `code` | `retry` | Client làm gì (extension v0.3.0) |
|---|---|---|---|
| 400 | `invalid_request` (+`field`, `reason`), `invalid_json` | `never` | không thử lại nguyên trạng; ghi chẩn đoán an toàn |
| 401 | `auth_required`, `auth_invalid`, `auth_expired` | `reauth` | làm mới token (single-flight) rồi thử 1 lần; thất bại → "Cần đăng nhập lại" |
| 403 | `consent_required` | `consent` | dừng đồng bộ loại đó; giữ dữ liệu cục bộ |
| 403 | `device_revoked` | `never` | dừng hẳn; "Thiết bị đã bị thu hồi" |
| 403 | `device_not_registered` | `register_device` | đăng ký lại (sau khi người dùng xác nhận) |
| 404 / 410 | `not_found` / `gone` | `never` | 410 = đã xoá trên máy chủ |
| 405 | `method_not_allowed` | `never` | |
| 409 | `resync_required` | `resync` | tạm dừng upload, bỏ hàng đợi thế hệ cũ, gọi `acknowledge-generation` |
| 409 | `batch_id_conflict` | `diagnose` | không replay mù: tách lô, sinh batchId mới cho phần chưa ack, ghi chẩn đoán |
| 409 | `too_many_devices` | `user_action` | người dùng thu hồi thiết bị cũ |
| 409 | `export_restart_required` | `restart_export` | lấy manifest mới, xuất lại từ đầu |
| 413 | `payload_too_large` | `split` | chia lô |
| 415 | `unsupported_media_type` | `never` | |
| 429 | `rate_limited` (+ `Retry-After`) | `backoff` | chờ ≥ Retry-After |
| 501 | `not_enabled` | `never` | chức năng chưa bật trên máy chủ |
| 503 | `service_unavailable`, `account_deletion_incomplete` (+ `Retry-After`) | `backoff` | thử lại với **cùng** batchId |
| 503 | `db_version_unsupported` (+ `Retry-After: 300`, 0.2.0) | `backoff` | DB thấp hơn yêu cầu của route (đang nâng cấp/rollback). Giữ dữ liệu, thử lại sau; không phải lỗi dữ liệu |
| 500 | `internal_error` | `backoff` | thử lại với backoff |

Từ chối **theo mục** (`rejected[].reason`) không phải lỗi HTTP: xem `central-db/docs/PHASE5_BACKEND_CONTRACT.md` §8.2.

## 3. Route

### Hệ thống
- `GET /health` — công khai. `{status, service, version, time}`; `?deep=1` thêm `database: "ok"` (503 nếu DB không phản hồi).

### Tài khoản
- `GET /v1/me` → `{userId, profile|null, consent[], activeDevices, serverTime}`. `serverTime` (ISO 8601, thêm ở WP1.2 — chưa deploy) để extension đo lệch đồng hồ khi resync EOS10; client phải chịu được việc thiếu trường này (máy chủ cũ → chế độ bảo thủ).
  - `profile` = `{displayName, timezone, preferredLanguage, dataGeneration, dataClearedAt, createdAt, updatedAt}`.
  - Không trả email.
- `PATCH /v1/me` (≤ 4 KB) `{displayName?, timezone?, preferredLanguage?}` → `{profile}`. Tạo hồ sơ nếu chưa có. Múi giờ sai → 400.

### Thiết bị
- `GET /v1/devices` → `{items: [{deviceId, label, clientKind, extensionVersion, schemaVersion, dataGeneration, registeredAt, lastSeenAt, revokedAt, revokedReason}]}`.
- `POST /v1/devices` (≤ 4 KB) `{label, extensionVersion, schemaVersion}` → **201** `{deviceId, label, dataGeneration, registeredAt}`.
  - UUID do máy chủ sinh. Nhãn 1–60 ký tự, không `<>`/ký tự điều khiển.
  - Tối đa 20 thiết bị hoạt động.
- `PATCH /v1/devices/{deviceId}` (0.2.0, ≤ 4 KB) `{extensionVersion: x.y.z, schemaVersion: x.y.z}` → `{deviceId, extensionVersion, schemaVersion}` (`eos.touch_device`). Thiết bị báo phiên bản sau khi cập nhật để `upgradeRecommended` đúng. Thiết bị không thuộc người gọi → 403 `device_not_registered`; đã thu hồi → 403 `device_revoked`.
- `POST /v1/devices/{deviceId}/revoke` (body tuỳ chọn `{reason}`) → `{deviceId, revoked: true}`. Thiết bị không thuộc người gọi → 403 `device_not_registered`.

### Đồng ý
- `GET /v1/consent` → `{items: [{type, status, policyVersion, scope, effectiveAt, revokedAt, lastGrantedAt}]}`. Chưa có dòng nào = **chưa đồng ý**.
- `POST /v1/consent` (≤ 8 KB) `{type: remote_sync_activity|remote_sync_knowledge, granted, policyVersion, scope?, deviceId?}` → **201** `{consentId, type, status}`. Sổ chỉ-thêm.

### Đồng bộ
- `POST /v1/sync/events` (≤ 1 MiB + 16 KB) `{deviceId, batchId, events[1..50]}` → biên nhận:
  ```json
  {"batchId":"…","acked":["…"],"duplicates":[],"rejected":[{"eventId":"…","index":2,"retryable":false,"reason":"unknown_event_type"}],
   "ignoredFields":[],"revisions":{},"counts":{"accepted":1,"duplicate":0,"rejected":1},"replayed":false,"serverReceivedAt":"…"}
  ```
  - `acked` = mọi id client **được phép đánh dấu đã đồng bộ**, gồm cả mục trùng; `duplicates` ⊆ `acked` là các mục đã có sẵn trên máy chủ.
  - Biên nhận chỉ được trả **sau COMMIT**.
  - Biên nhận lô lưu 30 ngày (`eos.run_maintenance` dọn). Gửi lại lô cũ hơn → `replayed: false` nhưng vẫn idempotent: mọi event thành `duplicates`.
  - Gửi lại cùng `batchId` + cùng nội dung → `replayed: true`, nội dung giống hệt.
  - HEARTBEAT → `unknown_event_type` (extension v0.3.0 không bao giờ gửi HEARTBEAT).
- `POST /v1/sync/entities/{session|result|note|review_item|knowledge}` `{deviceId, batchId, records: [{record, baseRevision?}]}` → biên nhận như trên.
  - `revisions` = `{khoá: revision máy chủ}` cho mục được nhận.
  - `rejected[].currentRevision` có mặt khi `revision_required` / `revision_conflict`.
- `GET /v1/sync/status?deviceId=` → `{dataGeneration, device|null, resyncRequired, consent{…}, lastBatchAt, serverCounts{events, sessions, results, knowledge}, changeCursor, capabilities, recommendedExtensionVersion, upgradeRecommended}`. `device = null` khi thiết bị không thuộc người gọi.
  - `capabilities` (DB ≥ 0.3.0; 0.2.0 ghi đè): `{knowledgeSchema, reviewLog, knowledgePull: "client_schema", apiVersion: "0.2.0", reviewLogSync: <DB ≥ 0.3.2>, srsAlgorithmVersion: 2 (DB ≥ 0.3.3) | 1 (DB 0.3.0–0.3.2) | null}` (G1 Stabilization, G1-F-04: cho client biết thuật toán `eos.srs_replay` đang chạy, khớp `db_meta.srs_algorithm_version`). Backend 0.1 trả `knowledgePull: "legacy_1_2"` và không có `apiVersion`.
  - `upgradeRecommended` chỉ `true` khi máy chủ đã công bố `extension_recommended_version` và thiết bị khai báo bản thấp hơn. Chỉ để thông báo — không bao giờ chặn đồng bộ.
- `GET /v1/sync/changes/{note|review_item|knowledge}?after=&limit=&clientSchema=` → `{entityType, items: [{key, changeSeq, revision, serverUpdatedAt, sourceDeviceId, record}], nextCursor, hasMore, dataGeneration}`.
- `GET /v1/sync/tombstones?after=&limit=` → `{items: [{entityType, entityKey, deletedAt, changeSeq}], nextCursor, hasMore, dataGeneration}`.
- `POST /v1/sync/acknowledge-generation` `{deviceId}` → `{deviceId, dataGeneration}`. **Chỉ gọi sau khi** client đã bỏ hàng đợi thế hệ cũ.

### Thực thể
- `GET /v1/entities/{note|review_item|knowledge}/{key}?clientSchema=` → `{key, changeSeq, revision, serverUpdatedAt, sourceDeviceId, record}`. Không có → 404. Đã xoá → 410.
- `DELETE /v1/entities/{session|result|note|review_item|knowledge}/{key}` → kết quả `eos.delete_my_records`. Tạo bia mộ; **không** xoá dữ liệu cục bộ.

### Lịch sử
- `GET /v1/sessions?before=&limit=&includeTestData=1` → phiên mới nhất trước. Con trỏ `"<ISO>|<uuid>"`. Mặc định loại `testData`.
- `GET /v1/results?before=&limit=&includeTestData=1` → kết quả. `summary` là số liệu client đã ghi. **Không** có điểm quy đổi.
- `GET /v1/knowledge?after=&limit=` → DB ≥ 0.3.2: `eos.list_my_knowledge` (bản 1.3 đầy đủ + `normalizedKey`, `knowledgeShape: "1.3.0"`); DB 0.3.0–0.3.1: lùi về `pull_entities(…, '1.3.0')`.

### Thống kê
- `GET /v1/analytics/daily|weekly|monthly?from=YYYY-MM-DD&to=YYYY-MM-DD`
  - Phạm vi mặc định: 30 ngày / 12 tuần / 12 tháng. Phạm vi tối đa: 366 / 800 / 3660 ngày.
  - Trả `{items, timezone, from, to, generatedAt, source, testDataExcluded: true, unit: "ms", focusIsEstimate: true, unknownIsNull: true, notes}`.
  - `items` (ngày): `local_day, visible_union_ms, focus_union_ms, visible_sum_ms, visible_overlap_ms, sessions_with_intervals, approximate, focus_is_estimate`.
- `GET /v1/analytics/overview` → `{accuracy (tử/mẫu, có thể null), timeCompleteness {complete, approximate, incomplete}, completedExams, counts{knowledge, reviewItems, notes}, generatedAt, testDataExcluded, notes}`.

### Quyền riêng tư
- `POST /v1/privacy/delete-records` (≤ 64 KB) `{entityType: session|event|result|note|review_item|knowledge, keys[1..500]}`.
- `POST /v1/privacy/delete-knowledge` (0.2.0, *minDb 0.3.2*, ≤ 4 KB) `{confirm: "DELETE_KNOWLEDGE_SELECTION", types?: string[0..10], from?: RFC 3339, to?: RFC 3339}` → `{requestId, entityType: "knowledge", deleted, types, from, to}`. Xoá kiến thức theo loại và/hoặc khoảng thời điểm tạo `[from, to)`; bia mộ `user_request`; nhật ký ôn đi kèm; ghi `privacy_requests` `delete_selected`. Cần ít nhất một điều kiện (400 `filter_required`); `from ≥ to` → 400 `invalid_range`. **Không** xoá dữ liệu cục bộ. Nhóm giới hạn `privacy` (5/giờ).
- `POST /v1/privacy/delete-all` `{confirm: "DELETE_ALL_MY_LEARNING_DATA"}` → tăng `dataGeneration`; mọi thiết bị nhận 409 `resync_required` cho tới khi acknowledge.
- `POST /v1/privacy/delete-account` `{confirm: "DELETE_MY_ACCOUNT"}`
  - Chỉ khi máy chủ bật `EOS_ENABLE_ACCOUNT_DELETION=1`; nếu không → 501.
  - Pha 1: xoá dữ liệu eos (COMMIT). Pha 2: xoá người dùng Auth bằng Admin API.
  - Pha 2 lỗi → 503 `account_deletion_incomplete`. Gọi lại an toàn.
- `GET /v1/privacy/export` → manifest `{format: "english-os-cloud-export", formatVersion: "1.0.0", dbVersion, asOf, generatedAt, dataGeneration, counts, sections[], pageLimitMax: 500}`.
- `GET /v1/privacy/export/{section}?asOf=&generation=&after=&limit=` → `{section, items, count, hasMore, nextCursor, limit}`.
  - Dòng **không** có `user_id`.
  - Thế hệ đổi giữa chừng → 409 `export_restart_required`.
  - `asOf` ở tương lai → 400.

### 3.1 Thay đổi ở 0.2.0 (WP4)

| Route | minDb | Nội dung |
|---|---|---|
| `POST /v1/sync/review-log` | 0.3.0 | `{deviceId, batchId, entries[1..50]}` → biên nhận lô (`eos.ingest_review_log`), idempotent theo `reviewId`; cần đồng ý `remote_sync_knowledge`. Phát lại cùng lô → `replayed: true`. |
| `GET /v1/sync/changes/review-log?after=&limit=` | **0.3.2** | Kéo nhật ký ôn theo con trỏ (`limit` 1..500, mặc định 200) → `{items, nextCursor, hasMore}`. Khai báo trước `/v1/sync/changes/{type}`. |
| `GET /v1/sync/changes/{type}`, `GET /v1/entities/{type}/{key}` | 0.3.0 | Nhận `clientSchema` (x.y.z). Bỏ trống = hình dạng 1.2 (client 0.3.x không thấy loại 1.3); `1.3.0` = đủ trường. Sai dạng → 400 `reason: schema_version`. |
| `GET /v1/knowledge` | 0.3.0 | Như trên (§3 Lịch sử). |
| `PATCH /v1/devices/{deviceId}` | 0.3.0 | Báo phiên bản thiết bị (§3 Thiết bị). |
| `POST /v1/privacy/delete-knowledge` | **0.3.2** | Xoá kiến thức theo bộ lọc (§3 Quyền riêng tư). |
| `GET /v1/sync/status` | 0.3.0 | Ghi đè `capabilities` (§3 Đồng bộ). |

Kiểm tra phiên bản DB: app đọc `eos.db_meta.db_version` trong giao dịch của người dùng, đệm 60 s. Không có route nào đổi hình dạng phản hồi cũ.

## 4. Giới hạn tốc độ mặc định

| Scope | Giới hạn |
|---|---|
| `sync` | 60 / 60 s |
| `read` | 300 / 60 s |
| `write` | 60 / 60 s |
| `device` | 10 / giờ |
| `export` | 600 / giờ |
| `privacy` | 5 / giờ |
| IP (trong bộ nhớ, best-effort) | 600 / 60 s |

Có thể đổi bằng `EOS_RATE_<SCOPE>_LIMIT` / `_WINDOW`. Bộ đếm theo người dùng nằm trong Postgres (`eos.api_rate_hit`). Bộ đếm theo IP **không** phải giới hạn toàn cục.

Nguồn IP cho bộ đếm theo IP (WP1.2, IDA-05-004 — chưa deploy): `EOS_CLIENT_IP_SOURCE` = `xff-rightmost` (mặc định; hop thứ `EOS_TRUSTED_PROXY_HOPS` tính từ **bên phải** của `X-Forwarded-For`, mặc định 1) | `cf-connecting-ip` | `x-real-ip` | `none`. Giá trị IP không hợp lệ → bucket `unknown`; cấu hình sai → lỗi khi khởi động. Không bao giờ dùng hop bên trái (do client đặt). Topology proxy của Supabase thật chưa xác minh — `docs/phase6/WP1_2_TECHNICAL_DEBT.md` TD-04.

## 5. Ví dụ (cục bộ)

```bash
curl -s http://127.0.0.1:54321/functions/v1/eos-api/health
```

```bash
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://127.0.0.1:54321/functions/v1/eos-api/v1/me
```

`$ACCESS_TOKEN` lấy từ luồng OTP (`AUTHENTICATION_GUIDE.md`). Không dán token thật vào tài liệu, issue hay chat.
