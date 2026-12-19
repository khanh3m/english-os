# Phase 6B — WP1: Knowledge Data Model & Migration — Báo cáo

| | |
|---|---|
| Nhánh | `feature/phase6b-wp1`, tạo từ `14653aa` (WP-UX V2 đã nghiệm thu). Không đụng nhánh Codex |
| Trạng thái | **Hoàn thành ở mức local, chờ PO nghiệm thu và Codex kiểm thử độc lập.** Chưa áp gì lên Supabase; chưa deploy; không có PR |
| Phiên bản | extension **0.4.0** (schema client **1.3.0**, IndexedDB **v3**); central-db **0.3.0** (11 migration); backend **không đổi** (0.1.0) |
| Baseline V3.6 | Không đổi (SHA-256 khớp) |

**Tài liệu kèm theo**

| Tài liệu | Nội dung |
|---|---|
| `ADR-0006_REVIEW_LOG.md` | Quyết định thiết kế nhật ký ôn, SRS, phép chiếu 1.2 |
| `WP1_SCHEMA_FIELD_MAPPING.md` | Ma trận ánh xạ trường |
| `WP1_COMPATIBILITY_MATRIX.md` | Ma trận tương thích client × backend × DB |
| `WP1_TEST_REPORT.md` | Báo cáo kiểm thử |
| `WP1_G1_MIGRATION_PLAN.md` | Kế hoạch triển khai migration để PO duyệt G1 |

## 1. Đã làm gì (đối chiếu brief)

| Yêu cầu | Kết quả |
|---|---|
| Mở rộng Knowledge hiện có, không tạo hệ thống trùng | Vẫn store `knowledge` ↔ bảng `eos.knowledge_entries`; thêm trường và cột. Thực thể mới duy nhất là **nhật ký ôn** (store `reviewLog` ↔ `eos.knowledge_review_log`); đây là dữ liệu mới, không phải bản sao của knowledge. Bản nháp và gợi ý bị từ chối có store riêng nhưng chỉ trên máy |
| Schema client 1.3.0 | `DATA_SCHEMA.json` / `dataSchema.js` được sinh lại. `KnowledgeModel` (`shared/knowledgeModel.js`) là nguồn quy tắc duy nhất phía client |
| 10 loại / 9 nhóm | Thêm `phrasalVerb`, `idiom`, `insight`. `paraphrase` hiển thị trong nhóm "Từ vựng" (`Constants.KnowledgeGroups`). `insight` không vào ôn tập |
| `senseKey` | Phân biệt các nghĩa của cùng thuật ngữ. Chặn trùng theo `(type, normalizedKey, senseKey)`. Khoá chuẩn hoá N1–N4 giống hệt nhau giữa JS và SQL (vector dùng chung) |
| Chuẩn hoá nguồn gốc, ngữ cảnh, trạng thái học, trạng thái duyệt, lịch ôn | `origin` (user/rules/import; `ai` để dành cho 6D) + `provenance` (bất biến, không lưu văn bản đầu vào); `context` (chỉ câu người dùng tự soạn); `learningStatus`; `reviewState` (chỉ `confirmed` mới được lưu/đồng bộ/xuất); `srs` dẫn xuất từ nhật ký |
| reviewLog chỉ-thêm | `shared/reviewLog.js` + `eos.ingest_review_log`. Trigger cấm UPDATE, kể cả với service_role |
| Thứ tự xác định, trùng sự kiện, lệch đồng hồ | Thứ tự toàn phần `(effectiveAt, installId, clientSeq, reviewId)`; idempotent theo `reviewId` + băm nội dung (`duplicate` / `review_conflict`); đồng hồ nhanh hơn 5 phút → kẹp về lúc nhận + cờ `clock_skew`; ôn ngoại tuyến lâu vẫn hợp lệ |
| "Chờ bổ sung" | Dẫn xuất từ nội dung (`reviewReadiness = incomplete`), **không** lưu thành trạng thái. Không ôn được cho tới khi đủ nội dung. Chấp nhận cả khoá form cũ nên dữ liệu hiện có không bị gắn nhãn sai hàng loạt |
| Giới hạn và validation | Tiêu đề 200, senseKey 40, fields 20 khoá × 1.000 ký tự, ghi chú 3.000, 10 thẻ × 40, context 500; 20.000 mục / người dùng; 10.000 lượt ôn / mục. Kiểm ở cả client và DB |
| Tương thích ngược | Xem §3 và `WP1_COMPATIBILITY_MATRIX.md` |
| Migration 0011 | `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql`. Đã test trên DB local, kể cả nâng cấp DB đang có dữ liệu |
| Phục hồi và toàn vẹn | `scripts/sql/g1-integrity-snapshot.sql`, `g1-parity-check.sql`; `remote.mjs verify` nhận biết 10 hoặc 11 migration; kế hoạch phục hồi tiến (G1 §4) |
| Bảo mật và quyền riêng tư | Không có trường nào chứa câu hỏi, đáp án hay transcript STUDY4 (`explanation` bị cấm; context không có loại nguồn STUDY4; bảng log không có cột nội dung). Bản nháp và gợi ý bị từ chối không vào file xuất, chẩn đoán hay hàng đợi đồng bộ, và máy chủ từ chối `draft_not_syncable`. Không đổi secret hay cấu hình Supabase. Không dùng dịch vụ AI |

## 2. Quyết định và điểm lệch so với kế hoạch 6A (PO cần biết)

1. **Nhật ký ôn là luồng riêng, không phải event `REVIEW_GRADED`** (lệch Architecture §2.3; ADR-0006).
   - Lý do: event chỉ-thêm hiện có kiểm `payload` theo schema event và không gắn với vòng đời của mục kiến thức (xoá mục không cascade được).
   - Luồng riêng cho phép FK cascade, bia mộ `deleted_on_server`, giới hạn theo mục và phát lại SRS ở máy chủ.
2. **Bộ đệm SRS phía máy chủ để sang WP5.** WP1 chỉ có `srs_replay` (thuần) và `knowledge_srs_replay` (theo yêu cầu), đủ để chứng minh JS và SQL cho cùng kết quả. Cột `due_at` và endpoint `/due` thuộc WP5.
3. **Phép chiếu 1.2 cho backend 0.1.** `pull_entities` / `get_entity` với chữ ký cũ trả đúng hình dạng 1.2: ẩn loại mới, `origin = 'user'`, `schemaVersion = '1.2.0'`. Nhờ vậy client 0.3.1 đang cài không bao giờ nhận dữ liệu nó không hiểu, và không ghi đè trường mới khi sửa.
4. **Client 0.4.0 không kéo knowledge qua backend 0.1** khi DB đã có 0011 (`knowledgePull = legacy_1_2`). Nếu kéo, bản chiếu 1.2 sẽ làm client mất `senseKey`/`origin`. Hệ quả: **extension 0.4.0 không được phát hành trước backend 0.2 (WP4)**. Nếu lỡ phát hành sớm thì vẫn không mất dữ liệu, nhưng kiến thức không đồng bộ giữa các máy.
5. **Máy chủ không tự sửa `senseKey`** (từ chối `sense_key_not_normalized`) và **không tự gộp** mục trùng lịch sử. Luật chặn trùng chỉ áp khi tạo mới hoặc khi đổi khoá.

## 3. Tương thích ngược (tóm tắt)

| Bảo đảm | Cơ chế | Bằng chứng |
|---|---|---|
| Client 0.3.1 không làm mất trường mới | Ảnh chụp < 1.3 chỉ ghi cột 1.2, không ghi `origin`, không hạ `schema_version` | pgTAP L4, node M4 |
| Bảo toàn dữ liệu khi nâng cấp | IDB v2 → v3 chỉ thêm store/index; migration dữ liệu `0002` chỉ bổ sung mặc định, idempotent, chạy tiếp được. 0011 chỉ thêm cột/constraint/hàm | E2E `updateCompat` (5 phiên bản cũ), MIG1–2, node M1, snapshot trước/sau giống hệt |
| Không tự gộp hoặc xoá | Không có mã nào gộp. Trùng lịch sử được giữ và hiển thị qua view | pgTAP L4 |
| Bản ghi đã xoá không hồi sinh | Bia mộ + `deleted_on_server` cho cả knowledge và nhật ký ôn | pgTAP L7, unit SYNC3/KT4 |

## 4. Lỗi, giới hạn và nợ kỹ thuật

**Lỗi đã biết:** không có lỗi mở trong phạm vi WP1. Mọi test đều đạt; danh sách test chưa chạy được nằm ở `WP1_TEST_REPORT.md` §4.

**Giới hạn và nợ kỹ thuật**

| # | Mục | Ảnh hưởng | Xử lý đề xuất |
|---|---|---|---|
| T1 | Side panel chưa có UI cho 3 loại mới, nhãn "Chờ bổ sung", màn ôn | Dữ liệu và API đã sẵn sàng nhưng người dùng chưa thấy | WP3 |
| T2 | Backend 0.2 chưa có: route nhật ký ôn, kéo hình dạng 1.3, kiểm `db_version` | Không đồng bộ knowledge 1.3 / nhật ký giữa các máy | WP4 |
| T3 | Bộ đệm SRS phía máy chủ, `/due` | `knowledge_srs_replay` tính lại toàn bộ log mỗi lần gọi (O(n) theo số lượt, tối đa 10.000) | WP5 |
| T4 | Chưa có túi `_unknown` cho trường của schema tương lai | Client 1.3 gặp bản ghi 1.4 sẽ phải dựa vào phép chiếu của máy chủ | Thiết kế ở 1.4 |
| T5 | `GET /v1/knowledge` (V3.7) chưa trả `normalizedKey` / `senseKey` | V3.7 hiển thị như cũ | WP4 |
| T6 | Độ dài chuỗi: JS đếm theo code unit UTF-16, SQL đếm theo code point | Chuỗi nhiều emoji / ký tự ngoài BMP có thể qua máy chủ nhưng bị client chặn (an toàn, không có chiều ngược lại) | Thống nhất ở WP4 nếu cần |
| T7 | Client 0.3.1 tạo mục trùng tiêu đề với một mục đã tách nghĩa 1.3 → bị luật 1.2 `(type, title_key)` chặn | Người dùng client cũ không thêm được nghĩa thứ hai (không mất dữ liệu) | Chấp nhận; nâng cấp lên 0.4 sẽ giải quyết |
| T8 | Khoá chuẩn hoá phụ thuộc collation/ICU của DB (`lower()` tiếng Việt) | Nếu DB remote khác locale, khoá SQL có thể lệch JS | Bước 4 và 8 của kế hoạch G1 kiểm trước khi coi là đạt |
| T9 | Backfill `learning_status` chỉ cấp `change_seq` mới cho dòng mastery ≥ 4 | Client kéo theo con trỏ chỉ nhận lại các dòng đó. Dòng khác có `learning_status = 'new'`, trùng với mặc định client tự điền | Chấp nhận (thiết kế) |
| T10 | Hạ cấp extension 0.4.0 → 0.3.1 không được hỗ trợ (IDB v3) | Phải cài lại 0.4.0 | Ghi vào hướng dẫn phát hành |
| T11 | Chưa có E2E qua HTTP với gói 0.3.1 thật trên DB 0.3 | Tương thích được chứng minh ở tầng DB với đúng payload 1.2 | Thêm ở WP4 |
| T12 | Chưa đo hiệu năng chính thức của `knowledge_precheck` / `srs_replay` ở giới hạn | M6 chỉ kiểm đúng/sai | Đo trước khi bật `/due` (WP5) |

## 5. File thay đổi chính

| Vùng | File |
|---|---|
| Extension (mới) | `extension/src/shared/knowledgeModel.js`, `extension/src/shared/reviewLog.js`, `tests/unit/knowledgeV13.test.js`, `tests/fixtures/knowledge-v13-vectors.json` |
| Extension (sửa) | `constants.js`, `db.js` (v3), `migrations.js` (`0002`), `service-worker.js`, `sessionTracker.js`, `syncPolicy.js`, `cloudSync.js`, `jsonExport.js`, `tools/build-schema.js`, `DATA_SCHEMA.json`, `dataSchema.js`, `manifest.json` / `package.json` (0.4.0), test helper / E2E |
| central-db (mới) | Migration 0011, `supabase/tests/070_knowledge_v2.test.sql`, `tests/node/knowledge_v2.test.js`, `tests/fixtures/extension/knowledge-v13-vectors.json`, `scripts/sql/g1-*.sql` |
| central-db (sửa) | `scripts/remote.mjs` (verify 10/11), `scripts/gen-contract-mapping.mjs`, `schema/eos_schema.*`, `docs/DATA_CONTRACT_MAPPING.md`, `docs/DATABASE_TABLE_CATALOG.md`, test `010` / `contract` / `remote_apply`, `package.json` (0.3.0), `CHANGELOG.md` |
| backend | Chỉ `tests/extension.test.js` (EXT3 viết lại, thêm EXT3b). **Không** sửa mã chạy |

## 6. Việc cần PO

1. Nghiệm thu WP1. Codex kiểm thử độc lập nhánh `feature/phase6b-wp1`.
2. Quyết định **G1**: áp migration 0011 lên `english-os-dev` theo `WP1_G1_MIGRATION_PLAN.md`. Trước đó PO tự kiểm tra mục Backups trên Dashboard.
3. Ghi nhận ràng buộc phát hành: DB 0.3 → backend 0.2 → extension 0.4.0.
