# CHANGELOG — ENGLISH OS Central Database

## 0.2.0 — 2026-12-17 (Phase 5, chỉ cục bộ — CHƯA áp dụng lên Supabase cloud)

Migration tiến duy nhất `20261217000100_phase5_backend_support.sql`; 9 migration của 0.1.0 không đổi (runner kiểm checksum).

### Thêm
- Vai trò `eos_api` (NOLOGIN + NOINHERIT, chỉ thành viên `authenticated`) cho backend; LOGIN/mật khẩu đặt thủ công ngoài repo.
- `change_seq` trên session/result/note/review_item/knowledge/bia mộ + bảng `change_counters` → kéo tăng dần theo người dùng.
- `api_rate_counters` + `eos.api_rate_hit` (giới hạn tốc độ theo người dùng, cửa sổ cố định, nhất quán giữa các instance).
- `batch_receipt` trả thêm `revisions`; hàm đọc `pull_entities`, `pull_tombstones`, `get_entity`, `sync_status` (kèm `changeCursor`);
  chuyển đổi DB → định dạng client cho note/review_item/knowledge.
- Xuất phân trang `export_manifest` / `export_page` theo `asOf` + thế hệ dữ liệu (`export_generation_changed`).
- `eos.run_maintenance` (chỉ `service_role`): dọn biên nhận hết hạn + bộ đếm cũ.
- Test: `060_phase5_support.test.sql` (48) → 208 pgTAP + 30 Node, 238/238 pass trên máy dev. Catalog: 20 bảng, 14 view, 88 hàm.

## 0.1.0 — 2026-12-17 (Phase 4, chỉ cục bộ, chưa phát hành production)

Phiên bản database độc lập với extension (extension vẫn là lac-copilot v0.2.0, schema dữ liệu client 1.2.0).

### Thêm
- 9 migration PostgreSQL tương thích Supabase (`supabase/migrations/20261216000100…0900`): schema `eos`, 18 bảng, 14 view, 72 hàm.
- Danh tính: hồ sơ gắn `auth.users`, không lưu email/định danh STUDY4; thiết bị do máy chủ sinh UUID, không fingerprint; thu hồi thiết bị.
- Đồng ý: 5 loại, sổ chỉ-thêm, mặc định không cấp; đồng bộ kiến thức cần đồng ý riêng.
- Event store chỉ-thêm với idempotency ở DB, phát hiện xung đột nội dung, cấm trường nhạy cảm, giới hạn kích thước/độ sâu.
- Phiên, instance, khoảng thời gian; kết quả có nguồn gốc (không điểm quy đổi, unknown giữ NULL); ghi chú, câu cần ôn, kiến thức + thẻ.
- Nhập ảnh chụp thực thể với `revision` và quy tắc xung đột theo thực thể.
- Biên nhận lô (`sync_batches`/`sync_receipts`) — ack chỉ sau commit, phát lại theo `batchId`, giữ 30 ngày.
- Xoá chọn lọc (bia mộ), xoá toàn bộ (`data_generation` + `eos:resync_required` SQLSTATE EOS10), xoá tài khoản, xuất dữ liệu.
- RLS trên mọi bảng; `authenticated` chỉ đọc dòng của mình; mọi ghi qua hàm SECURITY DEFINER `search_path=''`; `anon` không có quyền.
- View thống kê thời gian dùng hợp khoảng (gaps-and-islands), cắt theo ngày địa phương theo múi giờ hồ sơ.
- Công cụ: `scripts/db.mjs` (reset/migrate/status/test/export, rào chắn chỉ cục bộ + checksum migration), `scripts/backup.mjs`, `scripts/perf.mjs`,
  `scripts/gen-contract-mapping.mjs`; `supabase/seed.sql` tổng hợp.
- Test: 160 pgTAP + 30 Node (190/190 pass trên máy dev); fixture tổng hợp; báo cáo hiệu năng đo thật.
- Tài liệu: kiến trúc + ADR-0001, ERD, catalog bảng, ánh xạ hợp đồng, bảo mật, ma trận RLS, quyền riêng tư (nháp), đồng ý, migration, sao lưu,
  test, hiệu năng, giới hạn, hợp đồng backend Phase 5.

### Sửa trong quá trình phát triển (do test phát hiện)
- BUG-1 quyền EXECUTE mặc định của PUBLIC; BUG-2 regex mã lý do; BUG-3 kiểu numeric trong view; BUG-4 thứ tự đồng ý cùng giao dịch;
  BUG-5 `retryable` NULL; thứ tự kiểm `eventId`; PERF-1 view thời gian 143.9 → 43.2 ms; SQLSTATE `resync_required` 40P02 → EOS10.
  Chi tiết: `docs/DATABASE_TEST_REPORT.md` §4.
