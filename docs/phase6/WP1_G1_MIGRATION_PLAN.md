# WP1 — Kế hoạch triển khai migration 0011 lên Supabase dev (để PO duyệt G1)

> **Trạng thái:** CHỜ PHÊ DUYỆT. Chưa có bước nào dưới đây được chạy trên Supabase. 0011 mới chỉ được áp lên các DB test `eos_*` trong container local.

## 0. Phạm vi

| Mục | Giá trị |
|---|---|
| Dự án | `english-os-dev` — ref `jtcpsngwjogwugbesmiu`, eu-west-1 (được gắn cứng trong `central-db/scripts/remote.mjs`; ref khác bị từ chối) |
| Migration | `20261218000100_knowledge_bank_v2.sql` (904 dòng, một giao dịch, không có BEGIN/COMMIT tường minh). SHA-256 `87c55ebac553358e9d9cdc7f3237e479da6c3cb7596d7186e800c8d5bed6c7dc` |
| Kết quả | `db_version` 0.2.0 → **0.3.0**; 20 → **21** bảng (thêm `eos.knowledge_review_log`); 5 cột mới trên `eos.knowledge_entries`; hàm mới hoặc thay thế (xem `WP1_SCHEMA_FIELD_MAPPING.md` §7) |
| Không thay đổi | Secret, cấu hình Auth/signup, consent, cron, Edge Function `eos-api` (vẫn v1), extension đang cài (0.3.1), dữ liệu E7 (không xoá, không sửa giá trị 1.2) |
| Production | Không có. Kế hoạch này **chỉ** cho dev |

Theo thiết kế, client 0.3.1 và backend 0.1 tiếp tục chạy bình thường sau 0011 (ma trận C2). Vì vậy G1 **không** kéo theo việc deploy backend hay phát hành extension.

## 1. Điều kiện trước khi bắt đầu

1. PO đã nghiệm thu WP1 và Codex đã kiểm thử độc lập nhánh `feature/phase6b-wp1` (hoặc PO chấp nhận bỏ qua bước này một cách rõ ràng).
2. PO trả lời rõ: "Duyệt G1: áp 0011 lên english-os-dev".
3. PAT vẫn do proxy gắn như ở Phase 5B (**không** yêu cầu PAT mới, **không** dán vào chat). Nếu PAT hết hạn hoặc thiếu quyền, dừng lại và báo PO; không tự xử lý.
4. **Sao lưu (PO tự kiểm trên Dashboard):** Dashboard → Project `english-os-dev` → Database → Backups. Ghi lại có bản sao lưu hay không và thời điểm của bản gần nhất. Gói Free có thể **không** có bản sao lưu tải về được; tài liệu này không khẳng định điều đó. Nếu không có bản sao lưu, PO quyết định có tiếp tục hay không. Dữ liệu trên dev là dữ liệu tổng hợp, cộng với 1 bài luyện E7.

## 2. Các bước

Các bước đánh dấu **[RO]** là chỉ đọc. Bước **[GHI]** chỉ chạy sau khi có phê duyệt G1.

| # | Bước | Lệnh / cách làm | Tiêu chí đạt |
|---|---|---|---|
| 1 | **[RO]** Preflight | `cd central-db && NODE_USE_ENV_PROXY=1 node scripts/remote.mjs preflight` | Đúng ref, tên và region; lịch sử có 10 migration, checksum khớp repo; đúng 1 migration chờ áp (0011) |
| 2 | **[RO]** Verify trạng thái hiện tại | `node scripts/remote.mjs verify` | `db_version` 0.2.0; 20 bảng; mọi bảng bật RLS; anon không có quyền; authenticated không ghi trực tiếp |
| 3 | **[RO]** Ảnh chụp toàn vẹn TRƯỚC | Chạy `central-db/scripts/sql/g1-integrity-snapshot.sql` (PO chạy trong SQL Editor của Dashboard, hoặc Claude chạy qua endpoint chỉ đọc nếu PO cho phép). Lưu JSON kết quả vào báo cáo | Có JSON. Kết quả chỉ chứa số dòng và md5, không chứa nội dung học tập |
| 4 | **[RO]** Kiểm collation | `select datcollate, datctype, datlocprovider, daticulocale from pg_database where datname = current_database();` và `select lower('ĐỊA CHỈ') = 'địa chỉ';` | Kết quả `true`. Nếu `false`: **DỪNG**, vì khoá chuẩn hoá tiếng Việt sẽ lệch với client, và báo PO |
| 5 | **[GHI]** Áp 0011 | `node scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu` | Công cụ tự kiểm: endpoint ghi chạy bằng `postgres`; probe nguyên tử đạt; áp một request = một giao dịch; checksum được ghi và xác nhận |
| 6 | **[RO]** Verify sau khi áp | `node scripts/remote.mjs verify` | Báo 11/11 migration; `db_version` 0.3.0; 21 bảng; `knowledge_review_log` bật RLS, có 1 policy SELECT; authenticated chỉ SELECT; anon không có quyền; số dòng checksum = số dòng lịch sử |
| 7 | **[RO]** Ảnh chụp toàn vẹn SAU | Chạy lại bước 3 | JSON giống hệt bước 3 (đã kiểm trên `eos_scratch` local: 0011 không đổi số dòng hay giá trị cột 1.2). Kèm `select count(*) from eos.knowledge_review_log` = 0 |
| 8 | **[RO]** Parity khoá | Chạy `central-db/scripts/sql/g1-parity-check.sql` | `mismatches = 0` |
| 9 | **[RO]** Smoke backend hiện tại | `cd backend && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke` | 5/5 như Phase 5B. Backend 0.1 không đổi và chạy được trên DB 0.3 |
| 10 | Ghi nhật ký | Thêm mục G1 vào `docs/phase5/PHASE5B_CLOUD_INTEGRATION_REPORT.md` (hoặc `docs/phase6/WP1_G1_EXECUTION_LOG.md`): thời điểm, đầu ra của các bước 1–9 (không có secret), kết quả | Commit + push lên nhánh WP1 |

Thời gian dự kiến khoảng 10–15 phút, phần lớn là các bước chỉ đọc. `alter table eos.knowledge_entries` (cột sinh `normalized_key`) giữ khoá ACCESS EXCLUSIVE trong lúc ghi lại bảng. Với số dòng hiện có trên dev (vài chục), khoá này chỉ kéo dài cỡ mili giây. Không cần bảo trì hay ngừng dịch vụ.

## 3. Điều kiện dừng

Dừng ngay và báo PO, **không** thử sửa trên remote, khi gặp một trong các trường hợp sau:
- Preflight thấy lịch sử hoặc checksum lệch, hoặc có nhiều hơn 1 migration chờ áp.
- Collation không xử lý được tiếng Việt (bước 4).
- `apply` thất bại. Giao dịch đã tự rollback: công cụ chỉ ghi lịch sử và checksum trong **cùng** giao dịch, nên remote vẫn ở trạng thái 10 migration.
- Verify, snapshot hoặc parity không đạt.
- Smoke backend không đạt.

## 4. Phục hồi

Nguyên tắc: **chỉ phục hồi tiến**. Không reset, không drop schema, không xoá dòng lịch sử, không sửa file 0011 đã áp.

| Tình huống | Xử lý |
|---|---|
| `apply` lỗi | Tự động rollback toàn bộ (đã kiểm bằng probe). Không còn gì phải dọn. Sửa lỗi bằng commit mới trên nhánh; nếu file 0011 **chưa** được áp ở đâu ngoài local, có thể sửa file rồi xin G1 lại |
| Áp xong nhưng verify / parity không đạt | Client 0.3.1 và backend 0.1 vẫn dùng được (phép chiếu 1.2). Viết migration tiến **0012** để sửa; test local; xin phê duyệt riêng |
| Cần vô hiệu hoá tính năng 1.3 trên máy chủ | Migration 0012 có thể đổi `sync_status.capabilities.knowledgeSchema` về `'1.2.0'`, để client 0.4 (nếu có) giữ knowledge 1.3 lại trên máy (ma trận C3). Không cần xoá cột hay bảng |
| Phát hiện mất dữ liệu 1.2 (snapshot lệch) | Theo thiết kế, việc này không thể xảy ra: 0011 không sửa giá trị cột 1.2, chỉ thêm cột, constraint và hàm. Nếu vẫn xảy ra: **dừng mọi ghi** (PO tạm dừng extension), so khớp với bản sao lưu của Dashboard nếu có, và lập kế hoạch khôi phục riêng để PO duyệt |
| Muốn gỡ hẳn 0011 | Không khuyến nghị. Nếu PO yêu cầu: viết migration tiến 0012 xoá `knowledge_review_log` và 5 cột, khôi phục hàm cũ từ 0010, đặt `db_version` 0.2.x. Đây là thao tác phá huỷ dữ liệu 1.3 nên cần phê duyệt riêng |

## 5. Sau G1 (ngoài phạm vi phê duyệt này)

- Backend 0.2 (WP4) và deploy của nó cần phê duyệt riêng.
- Extension 0.4.0 chỉ phát hành sau backend 0.2 (xem `WP1_COMPATIBILITY_MATRIX.md` §4).
- Không tạo cron, không đổi secret, không bật lại consent nhân dịp G1.
