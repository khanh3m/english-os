# PHASE 5 BACKEND CONTRACT — dựa trên ENGLISH OS Central Database v0.1.0

> Đặc tả cho Phase 5. **Chưa triển khai** ở Phase 4: không có Cloudflare Worker/REST API, không deploy production, không adapter đồng bộ trong
> extension, không đồng bộ tự động, không UI đăng nhập. SyncEngine v0.2.0 giữ nguyên.

## 1. Thành phần

```
Extension (SyncEngine, adapter "remote" — Phase 5)
   │ HTTPS, Authorization: Bearer <access token Supabase Auth>
   ▼
Backend Phase 5 (xác thực JWT, giới hạn tốc độ, ánh xạ lỗi)  ── service_role CHỈ cho tác vụ bảo trì
   │ kết nối PostgreSQL với vai trò authenticated + request.jwt.claims (hoặc PostgREST RPC nếu sau này mở schema)
   ▼
eos.* (hàm SECURITY DEFINER, RLS)
```

Khoá service-role **không bao giờ** nằm trong extension/trình duyệt/repo. Extension chỉ giữ access/refresh token của chính người dùng.
Phase 5 phải cập nhật `host_permissions`/CSP của extension cho đúng một origin backend — việc này **chưa** làm ở Phase 4.

## 2. Luồng xác thực
1. Người dùng đăng nhập Supabase Auth (email OTP/OAuth — Phase 5 chọn) → access token (JWT, `sub` = `auth.users.id`) + refresh token.
2. Backend xác minh chữ ký/hạn JWT, đặt `request.jwt.claims` / `request.jwt.claim.sub` và `role = authenticated` cho giao dịch; mọi hàm `eos.*` đọc
   `auth.uid()`. Backend **không** truyền `user_id` từ body.
3. Lần đầu: `select eos.upsert_my_profile(display_name, timezone, preferred_language)`.

## 3. Thiết bị
| Thao tác | Gọi | Kết quả |
|---|---|---|
| Đăng ký | `eos.register_device(label, extension_version, schema_version)` | `device_id` (UUID máy chủ sinh) — extension lưu cục bộ |
| Thu hồi | `eos.revoke_device(device_id, reason)` | thiết bị không đồng bộ được nữa (`eos:device_revoked`) |
| Liệt kê | `select * from eos.devices` (RLS: của mình) | |
Giới hạn 20 thiết bị hoạt động/người dùng (`eos:too_many_devices`).

## 4. Đồng ý đồng bộ
`eos.record_consent(type, granted, policy_version, scope, device_id)`; trạng thái `eos.v_consent_current`. Đồng bộ hoạt động cần `remote_sync_activity`;
ghi chú/câu cần ôn/kiến thức cần thêm `remote_sync_knowledge`. Không bật đồng bộ khi chưa có đồng ý. Xem CONSENT_MODEL.md.

## 5. Push event (tương ứng SyncEngine.push)

**HTTP (đề xuất):** `POST /v1/sync/events`
```json
{ "deviceId": "<uuid>", "batchId": "<uuid do client sinh, giữ nguyên khi retry>", "events": [ /* 1–50 Event schema 1.x */ ] }
```
**Backend:** một giao dịch `select eos.ingest_event_batch(deviceId, batchId, events::jsonb)` → **COMMIT** → trả 200:
```json
{
  "batchId": "…",
  "acked": ["eventId", "…"],                       // accepted + duplicate → client đánh dấu synced
  "duplicates": ["eventId"],                        // thông tin
  "rejected": [{ "eventId": "…", "index": 3, "retryable": false, "reason": "invalid_field:testId" }],
  "ignoredFields": [{ "eventId": "…", "fields": ["newOptionalField"] }],
  "counts": { "accepted": 48, "duplicate": 1, "rejected": 1 },
  "replayed": false,
  "serverReceivedAt": "2026-12-17T03:00:00Z"
}
```
- `acked`/`rejected[{eventId, retryable, reason}]` khớp hợp đồng `BACKEND_INTEGRATION_CONTRACT.md`; trường thêm là tuỳ chọn.
- **Ack chỉ sau commit.** Nếu commit lỗi/timeout → trả 5xx/503, client giữ nguyên lô và retry với **cùng** `batchId` (an toàn: lần sau phát lại biên nhận
  nếu lần trước thực ra đã commit, hoặc xử lý mới nếu chưa).
- Mục `rejected` với `retryable: false` → client chuyển `dead` (không retry vô hạn); hiện mọi lý do từ chối theo mục đều không retry, trừ xung đột revision.

## 6. Push ảnh chụp thực thể
`POST /v1/sync/entities/{session|result|note|review_item|knowledge}` body `{deviceId, batchId, records: [{record, baseRevision?}]}` →
`eos.ingest_entity_snapshots(deviceId, batchId, type, records)`. Phản hồi như §5 (khoá trong `eventId` là id thực thể), thêm `currentRevision` khi xung đột.
Client cần lưu `revision` máy chủ trả về cho từng thực thể để gửi `baseRevision` lần sau (Phase 5: thêm endpoint đọc `revision`).

## 7. Kiểm tra (do DB thực hiện)
Xem DATA_CONTRACT_MAPPING.md. Tóm tắt: kiểu chặt, enum, mẫu id, `timestamp` khớp `ts` ±1 s, ngày tồn tại, payload an toàn (≤ 32 KB, sâu ≤ 12, khoá cấm),
event ≤ 64 KB, bản ghi thực thể ≤ 512 KB, lô 1–50 mục ≤ 1 MiB; 1.x tương lai bỏ qua trường lạ an toàn; 2.x từ chối.

## 8. Mã lỗi

### 8.1 Lỗi toàn lô (exception → backend ánh xạ HTTP; giao dịch rollback, không ack nào)

| Mã (message) | SQLSTATE | HTTP đề xuất | Lớp retry |
|---|---|---|---|
| `eos:not_authenticated` | 42501 | 401 | làm mới token rồi retry |
| `eos:device_not_registered` | 42501 | 403 | đăng ký lại thiết bị; không retry lô |
| `eos:device_revoked` | 42501 | 403 | dừng đồng bộ trên thiết bị |
| `eos:consent_required` | 42501 | 403 | dừng; chờ người dùng đồng ý |
| `eos:resync_required` | EOS10 | 409 | dữ liệu máy chủ đã bị xoá toàn bộ: client xử lý hàng đợi cũ (không gửi lại dữ liệu cũ), gọi `acknowledge_data_generation`, rồi tiếp tục |
| `eos:batch_id_conflict` | 23505 | 409 | lỗi client (dùng lại batchId cho nội dung khác) — sinh batchId mới, không retry nguyên trạng |
| `eos:batch_too_large` | 54000 | 413 | chia nhỏ lô |
| `eos:empty_batch`, `eos:invalid_batch`, `eos:invalid_entity_type` | 22023 | 400 | không retry |
| `eos:too_many_devices` | 54000 | 409 | người dùng thu hồi thiết bị cũ |
| lỗi kết nối / timeout / 40001 / 40P01 | — | 503 | retry với backoff của SyncEngine (30 s ×2 + jitter, trần 6 h, 20 lần), **cùng batchId** |

### 8.2 Lý do từ chối theo mục (`rejected[].reason`)

| Lý do | retryable | Ý nghĩa |
|---|---|---|
| `invalid_field:<trường>` | false | sai kiểu/khoảng/mẫu |
| `unknown_field`, `unknown_field:<object>` | false | trường lạ ở schema đã biết |
| `sensitive_field` | false | khoá bị cấm ở bất kỳ tầng nào |
| `invalid_payload:<mã>` | false | payload không an toàn (`too_deep`, `string_too_long`, `array_too_long`, `too_many_keys`, `invalid_key`, `number_out_of_range`, `payload_too_large`, `payload_not_object`) |
| `event_too_large`, `record_too_large`, `record_not_object` | false | |
| `invalid_schema_version`, `incompatible_schema_major` | false | |
| `unknown_event_type` | false | (HEARTBEAT cũng thuộc loại này — không đồng bộ) |
| `idempotency_key_mismatch`, `timestamp_mismatch`, `invalid_field_name` | false | |
| `event_conflict` | false | cùng eventId, nội dung khác bản đã lưu |
| `deleted_on_server` | false | bản ghi/phiên đã bị người dùng xoá trên máy chủ |
| `scaled_score_not_allowed` | false | điểm quy đổi chưa xác minh |
| `duplicate_knowledge` | false | trùng kiến thức (schema ≥ 1.2.0) |
| `status_regression` | false | hạ phiên COMPLETED |
| `stale_snapshot` | false | ảnh chụp cũ hơn bản đã lưu (cùng thiết bị) |
| `revision_required` | **true** | thiết bị khác đã sửa — tải bản hiện tại, gộp, gửi kèm `baseRevision` |
| `revision_conflict` | **true** | `baseRevision` cũ — `currentRevision` được trả kèm |
| `constraint:<tên>` | false | vi phạm ràng buộc DB (vd `learning_sessions_one_completed_exam_per_result`) |

## 9. Idempotency và giao dịch
- Event: khoá `(user_id, event_id)`; `idempotencyKey = eventId`.
- Lô: khoá `(user_id, batch_id)` + `request_hash`; biên nhận giữ 30 ngày → retry cùng batchId trong 30 ngày luôn nhận cùng kết quả. Sau 30 ngày, retry
  vẫn an toàn ở mức event (trả `duplicate`).
- Một request HTTP = một giao dịch = một lời gọi hàm ingest. Không gộp nhiều lô vào một giao dịch dài.

## 10. Giới hạn và rate limiting
DB: 50 mục / 1 MiB / lô; 64 KB / event; 512 KB / bản ghi thực thể; 20 thiết bị. Backend Phase 5 cần thêm: giới hạn kích thước body trước khi gửi DB,
rate limit theo người dùng và theo IP (đề xuất khởi điểm: 60 lô/phút/người dùng — cần đo thực tế), timeout câu lệnh (vd 15 s).
Tham khảo hiệu năng cục bộ: ~61 ms/lô 50 event (p50) — DATABASE_PERFORMANCE_REPORT.md.

## 11. Thời gian máy chủ
`received_at`/`server_*_at` = đồng hồ máy chủ; `client_ts`/`client_*_at` = đồng hồ client (không tuyệt đối). Thống kê thời gian dùng khoảng tuyệt đối do
client đo; thứ tự trong phiên dùng `sequence`; không so sánh `global_seq` giữa thiết bị.

## 12. Xung đột
Xem DATABASE_ARCHITECTURE.md §11. Phase 5 cần: endpoint đọc thực thể + revision; UI cho người dùng chọn/gộp khi `revision_required`/`revision_conflict`
(ghi chú, kiến thức); không dùng "bản có updatedAt mới hơn thắng" giữa hai thiết bị.

## 13. Đồng bộ xoá
| Hành động người dùng | Gọi | Ảnh hưởng thiết bị khác |
|---|---|---|
| Xoá chọn lọc trên máy chủ | `eos.delete_my_records(type, keys[])` | bản gửi muộn → `deleted_on_server`; Phase 5: endpoint liệt kê bia mộ để client tuỳ chọn xoá cục bộ — **không** tự xoá dữ liệu cục bộ khi người dùng chưa chọn |
| Xoá toàn bộ dữ liệu học tập | `eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')` | mọi thiết bị nhận `eos:resync_required` cho tới khi `acknowledge_data_generation` |
| Xoá dữ liệu cục bộ trên extension | (không gọi máy chủ) | máy chủ giữ nguyên; không tự khôi phục về máy |
| Thu hồi thiết bị | `eos.revoke_device` | thiết bị đó dừng đồng bộ |

## 14. Xuất và xoá tài khoản
- Xuất: `eos.export_my_data()` (Phase 5 nên phân trang/stream: 100k event ≈ 101 MB).
- Xoá tài khoản: (1) `eos.delete_my_account_data('DELETE_MY_ACCOUNT')` xoá mọi dữ liệu eos; (2) backend gọi Supabase Auth Admin API xoá người dùng
  (bằng service-role ở máy chủ). Xoá `auth.users` cũng cascade xoá hồ sơ eos.

## 15. Ngoài phạm vi Phase 5 tối thiểu
AI, embedding, lặp lại ngắt quãng, thu thập kết quả STUDY4 tự động, analytics sản phẩm — mỗi thứ cần đồng ý và thiết kế riêng.
