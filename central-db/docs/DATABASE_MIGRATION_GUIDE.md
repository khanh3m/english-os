# DATABASE MIGRATION GUIDE — ENGLISH OS Central Database

## 1. Quy tắc

1. **Một vị trí chuẩn duy nhất:** `central-db/supabase/migrations/<YYYYMMDDHHMMSS>_<tên>.sql` (định dạng của Supabase CLI).
2. **Roll-forward only.** Không có migration "down". Sửa lỗi = migration mới.
3. **Không bao giờ sửa migration đã áp dụng** ở bất kỳ môi trường dùng chung nào. `scripts/db.mjs` lưu sha256 từng file và **từ chối** chạy nếu file đã
   áp dụng bị đổi nội dung (test H5). Kể từ khi v0.1.0 được push, 9 file hiện có là **bất biến**.
4. **Mỗi migration chạy trong một giao dịch**; lỗi → rollback toàn bộ migration đó, không ghi lịch sử (test H4).
5. **Không giải quyết lỗi migration bằng cách reset database có dữ liệu.** `reset` chỉ dùng cho database test dùng-một-lần tên `eos_*`.
6. **Seed tách riêng** (`supabase/seed.sql`, chỉ dữ liệu tổng hợp, chỉ cho môi trường cục bộ) — không bao giờ nằm trong migration.
7. **Quyền hàm:** mỗi migration tạo hàm phải tự `REVOKE … FROM public, anon` và `GRANT` tường minh (PostgreSQL mặc định cấp EXECUTE cho PUBLIC; default
   privileges theo schema không thu hồi được). Test `010_schema` sẽ thất bại nếu anon thực thi được hàm nào.
8. **View mới phải `security_invoker = true`**; bảng mới phải bật RLS — test `010_schema` kiểm tra tự động.
9. Phiên bản DB (`eos.db_meta.db_version`) độc lập với phiên bản extension; tăng khi phát hành bộ migration mới.

## 2. Danh sách migration v0.1.0

| Version | Mô tả | Tương thích / điều kiện trước | An toàn dữ liệu |
|---|---|---|---|
| `20261216000100_eos_foundation` | schema `eos`, `db_meta`, hàm kiểm tra dùng chung (UUID, id STUDY4, schemaVersion, JSON an toàn, ResultSummary, compat, `require_user`) | PG ≥ 15; vai trò `anon/authenticated/service_role`; schema `auth` + `auth.uid()` (Supabase có sẵn; PG thuần dùng shim) | chỉ tạo mới |
| `…000200_identity_devices_consent` | `profiles`, `devices`, `consent_records` (+ trigger chỉ-thêm, view `v_consent_current`), hàm hồ sơ/thiết bị/đồng ý | 0100; bảng `auth.users(id)` | chỉ tạo mới |
| `…000300_learning_store` | `learning_sessions`, `learning_session_instances`, `learning_time_intervals`, `learning_events` | 0200 | chỉ tạo mới |
| `…000400_results_knowledge` | `exam_results`, `learning_notes`, `review_items`, `knowledge_entries`, `knowledge_tags`, `knowledge_entry_tags` | 0200 | chỉ tạo mới |
| `…000500_sync_privacy` | `sync_batches`, `sync_receipts`, `data_tombstones`, `privacy_requests` | 0200 | chỉ tạo mới |
| `…000600_rls_grants` | bật RLS 18 bảng, grant, 19 policy | 0100–0500 | không đổi dữ liệu; áp RLS cả cho dòng có từ trước (test H3) |
| `…000700_ingestion` | hàm đọc trường, mapper, `ingest_event_batch`, `ingest_entity_snapshots`, xử lý xung đột | 0100–0600 | chỉ tạo hàm |
| `…000800_deletion_export` | xoá chọn lọc/toàn bộ, thế hệ dữ liệu, xoá tài khoản (tầng eos), xuất dữ liệu, dọn biên nhận | 0700 | chỉ tạo hàm (hàm xoá chỉ chạy khi người dùng gọi) |
| `…000900_analytics_views` | 14 view thống kê `security_invoker`; thu hồi EXECUTE của PUBLIC/anon trên mọi hàm eos | 0100–0800 | chỉ tạo view, thu hồi quyền |

Đã kiểm thử: áp mới (H1), áp lặp lại = 0 thay đổi (H2), nâng cấp từng phần 0100–0500 → có dữ liệu → 0600–0900, dữ liệu giữ nguyên (H3), lỗi giữa chừng
rollback + sửa bằng migration tiến (H4), từ chối file đã áp bị sửa (H5). Áp được trên PostgreSQL 16.15 thuần với shim.

## 3. Lệnh cục bộ

```bash
cd central-db && npm ci
```
```bash
node scripts/db.mjs reset --db eos_dev
```
```bash
node scripts/db.mjs migrate --db eos_dev
```
```bash
node scripts/db.mjs status --db eos_dev
```

Với Supabase CLI (khi có đủ image của stack): `supabase start` rồi `supabase migration up` / `supabase db reset` (chỉ cục bộ). Bảng lịch sử
`supabase_migrations.schema_migrations(version, statements, name)` tương thích với CLI; checksum lưu ở bảng riêng `supabase_migrations.eos_migration_checksums`.

## 4. Viết migration mới

1. Tạo file `supabase/migrations/<timestamp mới hơn>_<tên>.sql` với đầu file: mô tả, tương thích, điều kiện trước, roll-forward, an toàn dữ liệu.
2. Chỉ thay đổi cộng thêm khi có thể (`add column … null`, bảng mới). Đổi kiểu/xoá cột: tách nhiều bước (thêm cột mới → backfill theo lô → chuyển đọc →
   xoá cột cũ ở bản sau), không khoá bảng lớn lâu.
3. REVOKE/GRANT tường minh cho hàm; RLS + policy cho bảng; `security_invoker` cho view.
4. Thêm/điều chỉnh test; chạy `npm test` (reset DB test + pgTAP + Node).
5. Không sửa migration cũ; không reset database có dữ liệu.

## 5. Khi migration thất bại trên database có dữ liệu

1. Migration đã tự rollback (một giao dịch) — database ở trạng thái trước migration. Kiểm tra `node scripts/db.mjs status`.
2. Nếu file lỗi **chưa từng áp dụng ở đâu**: sửa file đó rồi chạy lại. Nếu đã áp dụng ở môi trường khác: viết migration mới khắc phục.
3. Nếu dữ liệu sai do migration đã commit: viết migration sửa dữ liệu (có kiểm tra trước/sau), hoặc khôi phục từ bản sao lưu vào database **mới** rồi
   đối chiếu (BACKUP_RECOVERY_GUIDE.md). Không khôi phục đè lên database đang dùng.
