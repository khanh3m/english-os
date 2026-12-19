# WP1 — Ma trận tương thích

**Thành phần**

| Ký hiệu | Phiên bản |
|---|---|
| Client cũ | extension **0.3.1** (schema 1.2.0, IDB v2) — đang cài thật |
| Client mới | extension **0.4.0** (schema 1.3.0, IDB v3) — WP1, chưa phát hành |
| Backend cũ | `eos-api` **0.1.0** — đang chạy trên dev |
| Backend mới | `eos-api` **0.2.0** — **WP4, chưa tồn tại** |
| DB cũ | central-db **0.2.0** (10 migration) — đang ở dev |
| DB mới | central-db **0.3.0** (11 migration, có 0011) — chỉ ở DB local và DB test |

**Mức bằng chứng**

- **Đã test thật:** test tự động chạy trên container Postgres local hoặc trên stack backend local, kèm mã extension thật.
- **Mô phỏng:** chạy với `FakeEos` (cài đặt giả lập API trong test unit).
- **Chưa test:** không có bằng chứng.

Chưa có tổ hợp nào được kiểm thử trên Supabase dev; việc đó cần phê duyệt G1.

## 1. Ma trận chính

| # | Client | Backend | DB | Kết quả mong đợi | Bằng chứng | Mức |
|---|---|---|---|---|---|---|
| C1 | 0.3.1 | 0.1 | 0.2 | Hiện trạng, không đổi | Bộ test Phase 5 (backend 53, central-db 244) | Đã test thật |
| C2 | 0.3.1 | 0.1 | **0.3** | Đồng bộ, kéo, xuất, xoá như cũ. Ảnh chụp 1.2 **không** làm mất `senseKey`/`context`/`provenance`/`origin` đã lưu, và không hạ `schema_version`. Mục loại mới bị ẩn khỏi pull/get (con trỏ vẫn tiến). Ảnh chụp 1.2 lên mục loại mới → `type_not_supported_by_client` | pgTAP `070` L4–L5; node `knowledge_v2` M1 (nâng cấp DB có dữ liệu), M4; backend 54/54 chạy trên DB có 0011 (EXT1–EXT9 với mã extension 0.4.0) | Đã test thật ở tầng DB và HTTP. **Chưa** có E2E với gói 0.3.1 qua HTTP (xem §3) |
| C3 | 0.4.0 | 0.1 | 0.2 | `capabilities` vắng → client hiểu là máy chủ cũ: knowledge 1.3 **được giữ lại** trên máy (lý do `server_schema_outdated`), event/ghi chú/phiên vẫn đồng bộ. Kéo knowledge vẫn chạy (DB cũ không có trường mới nên không có gì để ghi đè) | unit SYNC1; node M3 (DB 0.2 nhận 1.3 → `ignoredFields`, chứng minh vì sao phải giữ lại) | Mô phỏng + đã test thật ở tầng DB |
| C4 | 0.4.0 | 0.1 | **0.3** | `capabilities.knowledgeSchema = 1.3.0` đi xuyên backend 0.1 → client **đẩy** knowledge 1.3 (DB lưu đủ trường). `knowledgePull = legacy_1_2` → client **không kéo** knowledge (`skipped: legacy_projection`) để phép chiếu 1.2 không ghi đè `senseKey`/`origin`. Máy B **không** nhận mục từ máy A cho tới khi có backend 0.2. reviewLog chỉ lưu cục bộ (backend 0.1 không có route) | backend EXT3b (stack local + Chromium + mã extension thật); unit SYNC2 | Đã test thật |
| C5 | 0.4.0 | **0.2** | 0.3 | Mục tiêu: kéo bằng `p_client_schema = 1.3.0` (hình dạng đầy đủ), đồng bộ reviewLog hai chiều, hai máy hội tụ, không hồi sinh mục đã xoá | unit SYNC3 (FakeEos đóng vai backend 0.2); pgTAP `070` L6–L7 (`ingest_review_log`, thứ tự, trùng, lệch đồng hồ, bia mộ, đồng ý); node M7 (2 thiết bị × 60 lượt, hội tụ) | Mô phỏng (HTTP thuộc WP4) |
| C6 | 0.3.1 | **0.2** | 0.3 | Backend 0.2 phải tiếp tục gọi bản 3 tham số (phép chiếu 1.2) cho client không gửi `schemaVersion ≥ 1.3`. Kết quả như C2 | Hợp đồng DB đã sẵn sàng (pgTAP L4–L5) | Chưa test (WP4) |
| C7 | bất kỳ | **0.2** | **0.2** | **Không cho phép.** Backend 0.2 phải kiểm `db_meta.db_version ≥ 0.3.0` khi khởi động | — | Ràng buộc triển khai |

## 2. Quyền sở hữu trường khi trộn phiên bản

| Tình huống | Hành vi | Test |
|---|---|---|
| Máy 0.4 tạo "address" (senseKey `speech`), rồi máy 0.3.1 sửa `fields.meaning` của mục đó | Máy chủ ghi các cột 1.2. `sense_key`, `context`, `provenance`, `origin`, `schema_version = 1.3.0` giữ nguyên | pgTAP L4; unit KT2 (form cũ trên client mới) |
| Máy 0.3.1 kéo mục 1.3 | Nhận phép chiếu 1.2: không có trường lạ, `origin = 'user'`, `schemaVersion = '1.2.0'`. Validator 1.2 chấp nhận | pgTAP L4, L5 |
| Máy 0.3.1 tạo "address" thứ hai trong khi đã có hai nghĩa 1.3 | Luật trùng 1.2 `(type, title_key)` chặn: `duplicate_knowledge` (an toàn, không mất dữ liệu; là giới hạn đã biết, xem báo cáo) | Luật 1.2 có sẵn từ Phase 4 (pgTAP Phase 4); chưa có test riêng cho tổ hợp này |
| Ảnh chụp 1.3 đổi `origin` | `origin_immutable` | pgTAP L4 |
| Ảnh chụp 1.3 đổi `provenance` (trừ `editedByUser` false → true) | `provenance_immutable` cho các trường khác `editedByUser`. `editedByUser` false → true được nhận; gửi lại false thì máy chủ vẫn giữ true | pgTAP L4 (phần `editedByUser`); nhánh `provenance_immutable` chỉ kiểm tĩnh, chưa có test riêng |
| Ảnh chụp `reviewState: draft` | `draft_not_syncable` (máy chủ). Client không bao giờ đưa bản nháp vào hàng đợi | pgTAP L3; unit PRIV2 |
| Ảnh chụp 1.3 gửi kèm `srs` / `normalizedKey` | Client bỏ trước khi gửi (`toWire`). Nếu vẫn gửi → máy chủ báo `unknown_field` | unit KM6; pgTAP L3 |

## 3. Nâng cấp dữ liệu trên thiết bị (IndexedDB)

| Từ | Lên 0.4.0 | Bằng chứng |
|---|---|---|
| 0.1.0, 0.1.1, 0.2.0, 0.3.0, 0.3.1 (gói thật dựng lại từ commit) | IDB v3; store mới; `0002-knowledge-v13-backfill` hoàn tất; mọi trường cũ giữ nguyên từng giá trị; `schemaVersion` 1.3.0, `reviewState` confirmed, `senseKey` '' | E2E `updateCompat` (Chromium thật, 5 phiên bản) |
| v2 có 500 mục | Nâng cấp theo lô, idempotent | unit MIG1 |
| Migration bị ngắt giữa chừng | Chạy tiếp, không trùng, không mất | unit MIG2 |
| 0.4.0 → 0.3.1 (hạ cấp) | **Không hỗ trợ**: Chrome không cho mở IDB v3 bằng mã mong đợi v2. Mã 0.3.1 sẽ báo lỗi mở DB, dữ liệu không bị xoá. Cách xử lý: cài lại 0.4.0 | Chỉ phân tích, chưa test |

## 4. Thứ tự triển khai bắt buộc

1. **DB 0.3.0 (G1).** An toàn với client 0.3.1 và backend 0.1 (C2). Có thể dừng ở bước này vô thời hạn.
2. **Backend 0.2 (WP4, G-riêng).** Gọi bản 4 tham số, có route reviewLog, kiểm `db_version`.
3. **Extension 0.4.0.** Chỉ phát hành sau backend 0.2. Nếu phát hành sớm thì vẫn an toàn (C3/C4: không mất dữ liệu), nhưng kiến thức không đồng bộ giữa các máy.

Không được đảo thứ tự 1 ↔ 2 (C7).

**Đề xuất nâng cấp (WP1.1 F-09).** Sau G1, `sync_status.upgradeRecommended` = `false` cho mọi thiết bị (kể cả 0.3.1), vì
`db_meta.extension_recommended_version` = `''`. Chỉ khi backend 0.2 và extension 0.4.0 thật sự phát hành, một thao tác ghi riêng
(PO duyệt) đặt giá trị `'0.4.0'`; khi đó thiết bị có `extension_version` < 0.4.0 nhận `upgradeRecommended = true` và
`recommendedExtensionVersion = '0.4.0'`. Chưa client nào đọc trường này (backend 0.1 và extension 0.3.1 bỏ qua). Test: pgTAP `080` R6,
node `wp1_1_probes` PROBE-J, `knowledge_v2` M1.

## 5. Bản ghi bị xoá không xuất hiện lại

| Đường | Cơ chế | Test |
|---|---|---|
| Máy A xoá, máy B (cũ hoặc mới) đẩy lại ảnh chụp | `tombstones` → `deleted_on_server`, không hồi sinh | pgTAP (Phase 4); unit SYNC3 |
| Đẩy reviewLog của mục đã xoá | `deleted_on_server` (không ghi). Log cũ đã bị cascade xoá cùng mục | pgTAP L7; unit KT4 |
| Kéo sau khi xoá | Mục có bia mộ không trả về. Client xoá bản cục bộ khi nhận `deleted_on_server` | unit SYNC3 |
| "Xoá dữ liệu cục bộ" | Không đụng tới máy chủ, và không tự khôi phục (nguyên tắc Phase 5) | Bộ test Phase 5 |
