# BACKUP & RECOVERY GUIDE — ENGLISH OS Central Database (cục bộ)

> Phạm vi Phase 4: quy trình và công cụ cho database **cục bộ**, đã kiểm thử trên database dùng-một-lần với dữ liệu **tổng hợp**. Chính sách sao lưu
> production (tần suất, PITR, hạn giữ, mã hoá) phụ thuộc gói/nhà cung cấp — **chưa xác định**, cần người dùng duyệt ở Phase 5.

## 1. Nguyên tắc an toàn
- **Không bao giờ khôi phục bản sao lưu test đè lên dữ liệu thật.** `scripts/backup.mjs restore` chỉ khôi phục vào database **mới** tên `eos_*` và từ chối
  nếu database đã tồn tại (test H7).
- **Không bao giờ phá huỷ database production.** Các lệnh `reset`/`dropDisposable` chỉ chấp nhận tên `eos_*` trên máy chủ cục bộ.
- **Không commit** file dump, bản xuất dữ liệu cá nhân (`backups/`, `exports/`, `*.dump` đã có trong `.gitignore`).
- `pg_dump`/`pg_restore` chạy **trong container** (cùng major PostgreSQL 17). `pg_dump` 16 của máy host không dump được server 17.

## 2. Sao lưu logic (toàn database)
```bash
node scripts/backup.mjs backup --db eos_dev --out backups/eos_dev.dump
```
Tương đương: `docker exec eosdb pg_dump -U postgres -d eos_dev -Fc --no-owner > backups/eos_dev.dump`. Gồm schema `eos`, `auth` (nếu là DB shim),
`supabase_migrations` (lịch sử + checksum), quyền, policy, dữ liệu.

## 3. Xuất schema
```bash
node scripts/db.mjs export-schema --db eos_dev
```
→ `schema/eos_schema.sql` (DDL, `pg_dump --schema-only --schema=eos`) và `schema/eos_schema.json` (catalog: bảng, cột, ràng buộc, index, policy, view,
hàm + quyền, grant, migration).

## 4. Xuất dữ liệu theo người dùng
Người dùng (vai trò `authenticated`) gọi `select eos.export_my_data();` → JSON `english-os-central-export` chỉ gồm dữ liệu của chính họ (hồ sơ, thiết bị,
đồng ý, phiên + instance + khoảng, event, kết quả, ghi chú, câu cần ôn, kiến thức + thẻ, bia mộ, nhật ký yêu cầu). Mỗi lần xuất được ghi vào
`privacy_requests`. Lưu ý quy mô: 100.000 event ≈ 101 MB, 3,7 s (DATABASE_PERFORMANCE_REPORT.md) → Phase 5 nên phân trang/stream.

## 5. Khôi phục
```bash
node scripts/backup.mjs restore --in backups/eos_dev.dump --db eos_restore_check
```
```bash
node scripts/backup.mjs verify --a eos_dev --b eos_restore_check
```
`verify` so sánh từng bảng `eos` (số dòng + md5 nội dung), danh sách migration, số policy, số bảng tắt RLS, số hàm anon thực thi được, danh sách hàm
SECURITY DEFINER authenticated gọi được. Test H6: khôi phục khớp hoàn toàn; DB khôi phục vẫn idempotent (gửi lại event cũ → duplicate) và
`export_my_data` chỉ trả dữ liệu của người gọi.

## 6. Kịch bản khôi phục

| Sự cố | Cách xử lý |
|---|---|
| Migration lỗi giữa chừng | Tự rollback (một giao dịch). Sửa bằng migration tiến. Xem DATABASE_MIGRATION_GUIDE §5. |
| Migration đã commit làm sai dữ liệu | Khôi phục bản sao lưu trước migration vào DB **mới**, `verify`/đối chiếu, viết migration sửa dữ liệu cho DB đang dùng. |
| Hỏng dữ liệu một người dùng | Khôi phục bản sao lưu vào DB mới; trích dữ liệu người đó (`export_my_data` khi đăng nhập là họ, hoặc truy vấn service_role) để đối chiếu. **Không** khôi phục dữ liệu người dùng đã chủ động xoá. |
| Hỏng database | Khôi phục toàn bộ từ bản sao lưu mới nhất vào DB mới; kiểm tra bằng `verify` + `npm test` trên bản sao; chuyển kết nối. |
| Kiểm tra định kỳ | Khôi phục thử vào DB dùng-một-lần và chạy `verify` — một bản sao lưu chưa từng khôi phục thử không được coi là tin cậy. |

## 7. Bản sao lưu và quyền xoá dữ liệu
Dữ liệu đã xoá theo yêu cầu có thể còn trong bản sao lưu cũ cho tới khi bản đó hết hạn giữ. Khi khôi phục từ bản sao lưu, phải áp lại các yêu cầu xoá
đã hoàn tất sau thời điểm sao lưu (nguồn: `privacy_requests` + `data_tombstones` của DB đang dùng) trước khi đưa vào sử dụng. Quy trình này sẽ được
tự động hoá ở Phase 5; ở v0.1.0 là bước thủ công có tài liệu.
