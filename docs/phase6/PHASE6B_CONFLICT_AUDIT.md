# Phase 6B — Conflict audit (tích hợp Track A + Track B)

> Nhánh tích hợp `feature/phase6b-integration`. Chỉ local. Không merge `main`, không deploy, không chạm Supabase remote.
> Kiểm thử chứng minh cho từng điểm: `PHASE6B_INTEGRATION_TEST_REPORT.md`.

## 1. Nguồn và cách tích hợp

| Mục | Giá trị |
|---|---|
| Track A | `feature/phase6b-wp2-wp3` @ `0a97405` (WP2 + WP3, đã push) |
| Track B | `feature/phase6b-wp4` @ `59794ef` (WP4 + quyết định PO Q1/Q2, đã push) |
| Merge-base | `27aad45` (`feature/phase6b-parallel-base`, gồm nhật ký contract §7 có quyết định PO) |
| Cách làm | Nhánh tích hợp tạo từ Track B, `git merge --no-edit` Track A → merge commit `5f2963c`. Không rebase, không squash, không force push |
| Nhánh nguồn | **Không đổi** sau khi tích hợp (giữ nguyên cho nghiệm thu độc lập). Mọi sửa của giai đoạn tích hợp chỉ nằm trên nhánh tích hợp |
| Đối chiếu | Cây của `5f2963c` trùng **từng byte** với bản thử tích hợp local `8d77675` (nhánh `local/trial-6b-ab`, không push) |

Tệp đổi so với merge-base: Track A 75 tệp, Track B 43 tệp. Tệp **cả hai** cùng sửa (không tính ảnh chụp màn hình): 5.

## 2. Xung đột văn bản (git)

| Tệp | Kết quả | Cách giải quyết |
|---|---|---|
| `lac-copilot/CHANGELOG.md` | Xung đột (hai tiểu mục mới cùng chèn đầu mục 0.4.0) | Giữ **cả hai** tiểu mục: WP2/WP3 (Track A) rồi WP4 (Track B). Không bỏ dòng nào |
| `lac-copilot/extension/src/shared/constants.js` | Tự gộp | Khối `Msg` WP2/WP3 và khối WP4 ở hai vị trí khác nhau |
| `lac-copilot/extension/src/background/service-worker.js` | Tự gộp | Case mới ở các vị trí khác nhau của `switch` |
| `lac-copilot/extension/src/background/sessionTracker.js` | Tự gộp | Phương thức mới tách biệt (WP2: kiểm trùng/gộp; WP4: lọc/xoá theo nhóm) |
| `lac-copilot/extension/src/sidepanel/sidepanel.js` | Tự gộp | A sửa kho kiến thức/Lưu nhanh/chi tiết/cài đặt; B sửa `renderData()` và `cloudCard()` theo bảng sở hữu |

## 3. Rà ngữ nghĩa (không có xung đột git nhưng có thể tương tác)

| # | Vùng | Rủi ro đã rà | Kết luận | Bằng chứng |
|---|---|---|---|---|
| S1 | Mã thông điệp (C-09) | Trùng khoá hoặc trùng giá trị `Msg.*` giữa hai track | 51 khoá, 51 giá trị, **0 trùng**. A: `KNOWLEDGE_CHECK_DUPLICATE`, `KNOWLEDGE_MERGE_PREVIEW`, `KNOWLEDGE_MERGE`, `KNOWLEDGE_SET_STATUS`; B: `PRIVACY_DELETE_KNOWLEDGE`, `EXPORT_CSV`, `CLOUD_DELETE_SERVER_KNOWLEDGE` | kiểm tĩnh bằng Node; DOM `wp3Router`, `wp4Router` (mọi thông điệp ghi đều `extension_only`) |
| S2 | Cài đặt (C-08) | Khoá cài đặt mới chồng nhau | Chỉ A thêm `hideAiFeatures`; B không thêm khoá | `constants.js` |
| S3 | Schema dữ liệu client (C-01) | Một track đổi hình dạng bản ghi / store / IndexedDB | `DATA_SCHEMA.json` SHA-256 `556151cc…8670` = merge-base, sinh lại từ `constants.js` vẫn ra cùng SHA. IndexedDB v3, extension 0.4.0, schema 1.3.0 | `node tools/build-schema.js` |
| S4 | Migration | Track A thêm migration; thứ tự/checksum lệch | A **không** có migration. B thêm đúng 0013 (`20261221000100`, SHA `e43551dd…6ebdcc`). 0011/0012 không đổi. 13 migration | central-db `phase6b_q2` Q2-1 |
| S5 | API backend (C-05) | A phụ thuộc route chưa có | A không gọi backend. Thay đổi backend chỉ từ B (`app.js`, `routes.js`, `validate.js` → 0.2.0) | diff theo đường dẫn |
| S6 | Manifest | Quyền mới, đổi `key` của extension đang cài | Chỉ A thêm `commands["quick-capture"]` (không `suggested_key`). **Không** thêm quyền, **không** đổi `key` | diff manifest |
| S7 | Gộp thủ công (WP2) × lan truyền xoá (WP4, C-12) | Mục bị gộp còn trên máy chủ / hồi sinh trên thiết bị khác | Gộp phát `KNOWLEDGE_DELETED` → WP4 gửi lệnh xoá → bia mộ → thiết bị khác tự xoá, nhận nội dung gộp. Đóng A2-1 của WP2 | unit `phase6bQ1` Q1-6; backend **EXT12** |
| S8 | "Đánh dấu đã thuộc / Lưu trữ" (WP3, nhật ký `status_set`) × đồng bộ nhật ký ôn (WP4) | DB/backend không nhận `status_set`, thiết bị khác không thấy trạng thái | DB 0011 nhận `kind = 'status_set'`; B kéo lượt ôn và phát lại SRS → `learningStatus = mastered` trên máy khác | backend **EXT12** |
| S9 | Xoá từ xa (WP4) × trang chi tiết đang mở (WP3) | Side panel hiển thị mục đã bị xoá | `knowledgeDetail()` không tìm thấy mục → đặt `kDetail = null` và vẽ lại danh sách | kiểm tĩnh `sidepanel.js` (`findK(S.kDetail)`); phủ gián tiếp bởi E2E WP3-E3 |
| S10 | Hộp xác nhận xoá (WP3 chi tiết, WP2 gộp, WP4 theo nhóm/máy chủ) | Câu chữ phạm vi mâu thuẫn với Q1 "tự xoá theo" | Cả bốn nơi nêu đúng: đồng bộ tắt → chỉ máy này; bật → máy chủ + thiết bị khác tự xoá; "Chỉ trên máy chủ" → máy này giữ bản | E2E **INT-E1**, **INT-E2**; WP4-E1; WP2-E2 |
| S11 | Thông điệp lỗi nhập (C-06) | Mã lỗi nhập mới không có câu tiếng Việt | Thêm `review_log_limit` (CX-WP11-01), `orphan_review_log`, `review_test_data_mismatch` vào bảng lỗi nhập | `sidepanel.js` `IMPORT_ERR` |
| S12 | Xuất CSV (WP4, C-07) × loại mới của WP3 (phrasalVerb/idiom/insight) | CSV bỏ sót loại mới | CSV dùng `C.KnowledgeTypes` (enum gốc) → có mọi loại 1.3 | unit WP4-CSV |
| S13 | Tài liệu | Hai track sửa cùng tài liệu chung | Chỉ CHANGELOG xung đột (đã gộp). `CLAUDE.md` **không** sửa ở hai track (bước tích hợp chính thức sau khi PO duyệt mới cập nhật). `PHASE6B_PARALLEL_PLAN.md` chỉ sửa trên nhánh gốc | `git diff` |
| S14 | Phụ thuộc test | Kiểm a11y bị bỏ qua vì thiếu biến môi trường | `axe-core` 4.14.1 thành devDependency ghim; WP3-E6 **thất bại** (không skip) nếu thiếu | commit `f66781f` |

## 4. Kết luận

- 1 xung đột văn bản (CHANGELOG), đã giải quyết bằng cách giữ cả hai phía.
- 0 xung đột về contract C-01…C-12, schema dữ liệu client, migration, API backend, manifest.
- 2 tương tác giữa hai track cần test chéo (S7, S8) — đã có test chạy trên backend thật (EXT12) và unit (Q1-6).
- Thay đổi phát sinh ở giai đoạn tích hợp (chỉ trên nhánh tích hợp): sửa CX-WP11-01 (`jsonExport.js`), 3 thông điệp lỗi nhập,
  test mới (unit 13, E2E 2, backend EXT12, W5 mở rộng, central-db Q2 4), `axe-core` devDependency. Không đổi DB, backend, manifest.
