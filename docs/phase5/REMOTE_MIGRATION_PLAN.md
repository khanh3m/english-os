# REMOTE MIGRATION PLAN — áp 10 migration `central-db` lên `english-os-dev`

> **Trạng thái:** KẾ HOẠCH, **chưa thực hiện**.
> - Chưa có lệnh nào chạy trên dự án remote.
> - Mỗi bước ghi "⛔" chỉ thực hiện khi người dùng phê duyệt rõ ràng trong chat, cho đúng bước đó.

## 1. Phạm vi

| # | File | Nội dung |
|---|---|---|
| 1–9 | `20261216000100` … `20261216000900` | database v0.1.0 (Phase 4) |
| 10 | `20261217000100_phase5_backend_support.sql` | db v0.2.0: vai trò `eos_api`, `change_seq`, rate limit, kéo thực thể/bia mộ, `get_entity`, `sync_status`, xuất phân trang, bảo trì |

**Không** áp `central-db/scripts/supabase-compat-shim.sql`. File này chỉ dành cho database test dùng-một-lần; Supabase thật đã có sẵn `auth.*` và các vai trò.

**Ghi chú về migration 0010:**
- Nội dung đã được sửa (thêm `get_entity`) **trước** lần push đầu tiên và **trước** khi áp lên bất kỳ database lâu dài nào. Lúc đó nó mới chỉ được áp vào database test dùng-một-lần.
- Từ thời điểm áp lên `english-os-dev`, migration 0010 **đóng băng**. Mọi thay đổi sau đó phải là migration tiến mới.

## 2. Điều kiện trước (mọi điều kiện phải đạt)

1. Người dùng xác nhận project ref thuộc dự án **`english-os-dev`**, region **eu-west-1**, gói Free, **không** phải production.
2. Đã có bản sao lưu logic **hoặc** xác nhận database trống. Free không có sao lưu tự động.
   - Nếu `eos` đã có dữ liệu thật, phải dừng và hỏi lại.
3. Cục bộ: `cd central-db && npm test` đạt toàn bộ (208 pgTAP + 36 Node, gồm nhóm R diễn tập request từ xa), và các test backend đạt (`backend/`).
4. Đã chạy thử trên database có schema `auth` **thật của GoTrue**, không dùng shim:
   - `node backend/scripts/stack.mjs up` áp 10 migration vào DB `eos_stack`, nơi GoTrue v2.199.0 đã tạo `auth.users`/`auth.uid()`.
   - Kết quả (2026-12-17, chạy thật): 10/10 migration áp thành công **sau khi** cấp cho `postgres` quyền trên bảng `auth.*`, giống catalog của image Supabase.
   - Phát hiện: FK `eos.profiles → auth.users` cần quyền `REFERENCES` trên `auth.users`. Image `supabase/postgres` đã cấp sẵn quyền này cho `postgres` ở database `postgres` (đã đối chiếu catalog). Kiểm tra lại bằng truy vấn 3.6 trước khi áp.
5. Có kênh truy cập theo `SUPABASE_SETUP_GUIDE.md` §2: người dùng tự chạy (Cách A), hoặc Management API qua PAT lưu bằng form an toàn (Cách B).

## 3. Kiểm tra trước khi áp (chỉ đọc — kết quả an toàn để chia sẻ)

```sql
-- 3.1 Đúng dự án/phiên bản
select current_database(), version();
-- 3.2 Schema eos đã tồn tại chưa? Có dữ liệu không?
select nspname from pg_namespace where nspname = 'eos';
select count(*) from auth.users;                                  -- số tài khoản (không đọc email)
-- 3.3 Lịch sử migration hiện có
select version, name from supabase_migrations.schema_migrations order by version;   -- có thể chưa tồn tại
-- 3.4 Vai trò cần có và quyền cấp vai trò authenticated cho eos_api
select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role', 'eos_api');
select m.admin_option from pg_auth_members m
  join pg_roles r on r.oid = m.roleid and r.rolname = 'authenticated'
  join pg_roles u on u.oid = m.member and u.rolname = current_user;          -- cần true để chạy "grant authenticated to eos_api"
-- 3.6 Quyền REFERENCES trên auth.users cho vai trò chạy migration (cần cho FK eos.profiles → auth.users)
select has_table_privilege(current_user, 'auth.users', 'references');                       -- cần true
-- 3.5 Tên trùng
select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'eos';
```

**Điều kiện dừng:**
- `eos` đã tồn tại mà lịch sử migration không khớp 9/10 file của repo;
- `admin_option` không phải `true` (cần phương án thay thế, ghi nhận và hỏi người dùng);
- dự án không phải `english-os-dev`.

## 4. Áp migration (⛔ cần phê duyệt)

**Cách A — trên máy người dùng, runner của repo** (kiểm checksum, mỗi file một giao dịch, ghi `supabase_migrations.schema_migrations` giống Supabase CLI):

```bash
cd central-db && npm ci
```

```bash
EOS_ALLOW_NON_LOCAL=1 EOS_DB_ADMIN_URL='<chuỗi kết nối session pooler/direct của vai trò postgres — nhập ở terminal, không commit>' node scripts/db.mjs status --db postgres
```

```bash
EOS_ALLOW_NON_LOCAL=1 EOS_DB_ADMIN_URL='<như trên>' node scripts/db.mjs migrate --db postgres
```

- Runner **từ chối** `reset` cho mọi tên không phải `eos_*`, nên không thể reset `postgres`.
- Chuỗi kết nối nên lưu ở biến môi trường shell, không để trong lịch sử lệnh: dùng `read -s`, hoặc thêm khoảng trắng đầu dòng nếu shell bỏ qua lệnh như vậy.

**Cách A' — Supabase CLI:**
- Chạy `supabase link --project-ref <ref>`, rồi `supabase db push --dry-run`, rồi `supabase db push`.
- Cần đặt thư mục `supabase/migrations` của `central-db` làm thư mục dự án CLI.
- CLI **không** kiểm checksum: lệnh `status` của runner ở trên là bước kiểm tra bổ sung.

**Cách B — Management API qua phiên Claude** (PAT do proxy gắn, Claude không thấy giá trị):
- Gửi nội dung từng file theo thứ tự tới endpoint chạy SQL của Management API, mỗi file một lời gọi.
- Ghi lịch sử vào `supabase_migrations.schema_migrations` và checksum vào `supabase_migrations.eos_migration_checksums` giống runner.
- Endpoint và cách bọc giao dịch phải được **xác minh trên tài liệu chính thức** trước khi dùng. Phiên này chưa đọc được trang API reference, vì `supabase.com` bị chặn.

## 5. Kiểm tra sau khi áp (chỉ đọc)

```sql
select value from eos.db_meta where key = 'db_version';                            -- '0.2.0'
select count(*) from pg_tables where schemaname = 'eos';                           -- 20
select count(*) from pg_tables where schemaname = 'eos' and not rowsecurity;       -- 0
select has_schema_privilege('anon', 'eos', 'usage');                               -- false
select rolname, rolcanlogin, rolinherit from pg_roles where rolname = 'eos_api';   -- eos_api | f | f  (trước bước §4 của SETUP_GUIDE)
select count(*) from supabase_migrations.schema_migrations where version like '2026121%';  -- 10
-- Schema eos KHÔNG nằm trong danh sách schema mở qua Data API (Dashboard → Project Settings → Data API → Exposed schemas).
```

**Kiểm tra đầu-cuối:**
- Chỉ làm sau khi deploy function và được phê duyệt.
- Dùng một tài khoản thử nghiệm của chính người dùng.
- Gọi `/health`, `/v1/me` (tự tạo hồ sơ), `POST /v1/devices`, `GET /v1/sync/status`.
- **Không** tải dữ liệu tổng hợp hàng loạt. Kiểm tra ghi thật chỉ bằng thao tác tay trên extension, theo `PHASE5_REAL_WORLD_CHECKLIST.md`.

## 6. Khi có lỗi

- Mỗi migration là một giao dịch. Lỗi giữa chừng → giao dịch đó rollback, không ghi lịch sử.
- **Dừng ngay**, ghi lại mã lỗi/SQLSTATE (không ghi chuỗi kết nối), báo cáo.
- Sửa bằng **migration tiến mới** (`YYYYMMDDHHMMSS_fix_….sql`), chạy lại toàn bộ test cục bộ, rồi xin phê duyệt lần nữa.
- **Không bao giờ:**
  - `supabase db reset` trên remote;
  - `drop schema eos` khi đã có dữ liệu;
  - sửa file migration đã áp;
  - xoá dòng trong `schema_migrations` để "chạy lại".

## 7. Hoàn tác

- Không có "down migration".
- Nếu cần gỡ một tính năng của 0010 khi đã có dữ liệu: viết migration tiến để vô hiệu hoá (revoke execute, drop function không còn dùng). Dữ liệu người dùng giữ nguyên.
- Nếu dự án dev **chưa có dữ liệu thật** và người dùng yêu cầu rõ ràng: có thể xoá schema `eos` bằng tay. Bước này cần phê duyệt riêng, không nằm trong kế hoạch mặc định.

## Phụ lục — Công cụ thực thi (Phase 5B)

- `cd central-db && NODE_USE_ENV_PROXY=1 node scripts/remote.mjs preflight|status|verify`: chỉ đọc.
- `... remote.mjs apply --confirm jtcpsngwjogwugbesmiu`: ghi; chỉ chạy sau khi người dùng phê duyệt.
- Cách bọc giao dịch, probe nguyên tử và khoá chặn áp lại được mô tả trong `PHASE5B_CLOUD_INTEGRATION_REPORT.md` §4.
