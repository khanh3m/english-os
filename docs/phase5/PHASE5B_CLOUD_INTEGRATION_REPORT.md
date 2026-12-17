# Phase 5B — Tích hợp Supabase Cloud: nhật ký và kế hoạch

> Tài liệu sống, cập nhật sau mỗi mốc. Mỗi dòng ghi rõ **đã chạy thật / chỉ kiểm tra tĩnh / chưa làm / chờ phê duyệt**.
> Không có giá trị bí mật nào trong tài liệu này. Đồng bộ từ xa **chưa** hoạt động.

## 0. Trạng thái nhanh (2026-12-17)

| # | Hạng mục | Trạng thái |
|---|---|---|
| 1 | Xác minh dự án | ✅ Đã chạy thật qua Management API (xem §1) |
| 2–3 | Xác thực an toàn, không dán secret | ✅ PAT lưu bằng biểu mẫu network secret của môi trường cloud; Claude không thấy giá trị |
| 4 | Pre-flight chỉ đọc | ✅ Đã chạy thật — **đạt**, database trống (xem §3) |
| 5 | Kế hoạch 10 migration | ✅ Đã trình bày (§4); người dùng **đã phê duyệt** (chỉ phạm vi 10 migration) |
| 6 | Áp migration + xác minh 20 bảng/RLS/quyền | ✅ **Đã áp thật 10/10** (2026-12-17 08:25 UTC); verify 12/12 đạt + 1 mục cần xác nhận tay (§4.8) |
| 7 | eos_api + Edge Function secrets | ⏸ Chưa làm (cần migration trước) |
| 8 | Auth Email OTP | ⚠ Đã đọc cấu hình; **cần sửa 2 điểm** (§5) |
| 9 | Deploy eos-api | ⏸ Chưa làm (cần phê duyệt riêng) |
| 10 | Kiểm thử đầu-cuối thật | ⏸ Chưa làm |
| 11 | Đối chiếu 566 test | ✅ Đã sửa ở commit `4a4cade`: 238 + 238 + 45 = **521** (528 kể cả 7 edge smoke). Phase 5B thêm 6 test nhóm R → central-db 208 pgTAP + 36 Node |
| 12 | Cập nhật GitHub | ✅ Nhánh `feature/phase5b-supabase-cloud` (xếp chồng trên `feature/phase5-backend-sync`), cập nhật sau mỗi mốc |

## 1. Xác minh dự án (đã chạy thật)

Nguồn: `GET https://api.supabase.com/v1/projects/jtcpsngwjogwugbesmiu`

| Trường | Giá trị | Khớp xác nhận của người dùng |
|---|---|---|
| ref / id | `jtcpsngwjogwugbesmiu` | ✅ |
| name | `english-os-dev` | ✅ |
| region | `eu-west-1` | ✅ |
| status | `ACTIVE_HEALTHY` | — |
| Postgres | 17.12.0.009 (engine 17, kênh GA) | — |
| Số dự án token nhìn thấy | 1 (chính dự án này) | — |
| Gói (Free) | ❔ Chưa xác minh được qua API: token không có quyền `organizations_read` | Người dùng đã xác nhận **Free**; kiểm lại trên Dashboard → Organization → Billing |

"Môi trường development" là quy ước đặt tên, Supabase không có trường này. Căn cứ: tên `english-os-dev`, dự án mới tạo (2026-12-17), `auth.users` = 0, không có schema hay bảng ứng dụng.

## 2. Xác thực (Cách B của SUPABASE_SETUP_GUIDE §2)

- Môi trường cloud riêng **`english-os`** chỉ mở 2 host: `api.supabase.com` và `jtcpsngwjogwugbesmiu.supabase.co`.
- PAT được lưu làm **network secret** cho host `api.supabase.com`. Proxy tự gắn vào header khi gửi request.
  - Mã nguồn và Claude chỉ dùng chuỗi giữ chỗ `proxy-injected`.
  - Không có biến môi trường nào chứa token; token không nằm trong repo hay log.
- Quan sát về quyền của token (đã chạy thật):
  - `organizations_read`: **không có**.
  - Endpoint `database/query` với `read_only:false` vẫn chạy bằng `supabase_read_only_user`, nghĩa là token hiện chỉ đọc được database. Điều này phù hợp cho pre-flight.
  - Muốn áp migration, cần token có quyền **ghi database** (xem §4.4).

## 3. Pre-flight chỉ đọc (đã chạy thật, `node scripts/remote.mjs preflight`)

| Kiểm tra (REMOTE_MIGRATION_PLAN §3) | Kết quả | Yêu cầu |
|---|---|---|
| Database / phiên bản | `postgres` · PostgreSQL 17.12 | — |
| Schema `eos` | chưa có | chưa có, hoặc có kèm lịch sử khớp |
| `auth.users` | 0 dòng | — |
| `supabase_migrations.schema_migrations` | chưa có bảng | — |
| Lịch sử migration (Management API) | `[]` | — |
| Vai trò anon / authenticated / service_role | có, NOLOGIN | có |
| `eos_api` | chưa có | sẽ được migration 0010 tạo |
| `postgres` có ADMIN OPTION trên `authenticated` | **true** | true |
| `postgres` có REFERENCES trên `auth.users` | **true** | true |
| `postgres` có CREATEROLE | **true** | true |
| `auth.uid()`, `auth.jwt()`, `auth.role()` | có | `auth.uid()` |
| `auth.users` có cột id/email/deleted_at/is_anonymous | có | id |
| Schema `public` | 0 relation, 0 hàm | — |
| Extension | pgcrypto, uuid-ossp, pg_stat_statements (trong `extensions`), supabase_vault | Migration chỉ dùng `gen_random_uuid()` có sẵn trong Postgres 17 |
| Data API (PostgREST) đang mở | `public, graphql_public` | **không** có `eos` |
| Edge Functions | chưa có | — |
| Edge Function secrets | chưa có | — |

**Kết luận:** không gặp điều kiện dừng nào. 10/10 migration đang chờ áp.

## 4. Kế hoạch áp 10 migration — ⛔ CHỜ PHÊ DUYỆT

### 4.1 Danh sách (thứ tự cố định, checksum SHA-256 của file trong repo)

| # | File | SHA-256 (12 ký tự đầu) |
|---|---|---|
| 1 | `20261216000100_eos_foundation.sql` | `cb60a1338530` |
| 2 | `20261216000200_identity_devices_consent.sql` | `c1cb9ab09d13` |
| 3 | `20261216000300_learning_store.sql` | `c7e649a1040a` |
| 4 | `20261216000400_results_knowledge.sql` | `835396287cf7` |
| 5 | `20261216000500_sync_privacy.sql` | `b4d582751639` |
| 6 | `20261216000600_rls_grants.sql` | `2dc4654fca29` |
| 7 | `20261216000700_ingestion.sql` | `8737bf85f1b2` |
| 8 | `20261216000800_deletion_export.sql` | `445f651a85b8` |
| 9 | `20261216000900_analytics_views.sql` | `b1eba3d8548e` |
| 10 | `20261217000100_phase5_backend_support.sql` | `d8042d28b429` |

**Không** áp `central-db/scripts/supabase-compat-shim.sql`. Shim chỉ dùng cho database cục bộ; Supabase thật đã có `auth`.

### 4.2 Cách thực thi (`central-db/scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu`)

1. Chạy lại pre-flight. Nếu bất kỳ điều kiện dừng nào xuất hiện → dừng.
2. Chạy `select current_user` qua endpoint ghi. Phải là `postgres` và không ở chế độ read-only; nếu không → dừng.
3. Tạo bảng lịch sử nếu chưa có. Định dạng giống runner cục bộ và Supabase CLI:
   - `supabase_migrations.schema_migrations (version, statements, name)`
   - `supabase_migrations.eos_migration_checksums (version, sha256, applied_at)`
4. **Probe tính nguyên tử:** gửi một request gồm "tạo bảng probe" rồi "1/0".
   - Bảng probe phải biến mất. Nếu còn → dừng, không áp gì.
5. Áp từng migration, mỗi migration là **một** request `POST /v1/projects/{ref}/database/query`. Request gồm:
   - Khoá chặn: nếu version đã có checksum → báo `EOS_ALREADY_APPLIED` và không làm gì.
   - Nội dung file nguyên văn.
   - `insert` vào `schema_migrations` và `eos_migration_checksums`.
   - Cả request là **một giao dịch**: lỗi ở bất kỳ câu nào → rollback toàn bộ file đó.
6. Sau mỗi file: đọc lại checksum trên máy chủ. Không khớp → dừng.
7. Chạy `verify` (§4.5).

Lý do không dùng `POST /database/migrations` của Supabase: endpoint đó tự sinh version theo thời điểm áp. Như vậy lịch sử sẽ không khớp tên file và không có checksum, nên runner không phát hiện được migration bị sửa.

### 4.3 Đã diễn tập (đã chạy thật, cục bộ, không gọi mạng)

- Test nhóm R (`central-db/tests/node/remote_apply.test.js`, 6/6 đạt) chạy **đúng chuỗi SQL** mà công cụ sẽ gửi.
  - Môi trường: database dùng-một-lần trên `supabase/postgres` 17.12.0.006, kết nối bằng vai trò không phải superuser.
- Kết quả:
  - Request nguyên tử.
  - Đủ 10 migration; lịch sử, checksum và statements khớp file.
  - db_version 0.2.0, 20 bảng, 0 bảng thiếu RLS, anon không có USAGE, eos_api NOINHERIT.
  - Áp lại bị chặn.
  - Migration lỗi giữa chừng không để lại gì.
- Toàn bộ central-db: **208/208 pgTAP + 36/36 Node**.
- Khác biệt còn lại với máy chủ thật:
  - Máy chủ dùng `auth` thật thay cho shim.
  - Pre-flight đã xác nhận các đối tượng migration cần đều có trên máy chủ (§3).

### 4.4 Điều kiện trước khi áp

1. Người dùng phê duyệt rõ ràng việc áp 10 migration lên `english-os-dev`.
2. Token có quyền **ghi database**. Token hiện tại chỉ đọc được, nên người dùng cần làm một trong hai:
   - Tạo PAT mới có quyền ghi database cho dự án này, rồi thay network secret của host `api.supabase.com` trong cài đặt môi trường `english-os`.
   - Hoặc Claude mở lại biểu mẫu lưu secret.
   - Trong mọi trường hợp, giá trị không đi qua chat.
3. Khuyến nghị (không bắt buộc với dự án trống): người dùng xác nhận trên Dashboard rằng dự án không chứa dữ liệu cần giữ.
   - Pre-flight cho thấy `public` và `auth.users` trống.

### 4.5 Kiểm tra sau khi áp (`node scripts/remote.mjs verify`, chỉ đọc)

Có 13 kiểm tra, tất cả phải đạt:
- db_version = 0.2.0
- 20 bảng trong `eos`, 0 bảng thiếu RLS
- anon không có USAGE trên `eos` và không SELECT được bảng/view nào
- authenticated không có INSERT/UPDATE/DELETE trực tiếp trên bảng/view nào
- Mọi hàm SECURITY DEFINER có `search_path=""`
- `eos_api`: NOLOGIN NOINHERIT; không super / bypassrls / createrole; chỉ là thành viên `authenticated`
- 10 dòng lịch sử, 10 dòng checksum
- `eos` không nằm trong `db_schema` của Data API

### 4.6 Khi có lỗi

- Dừng ngay.
- File lỗi đã được rollback; các file trước đó giữ nguyên.
- Ghi lỗi vào tài liệu này.
- Sửa bằng **migration tiến mới**, test cục bộ đầy đủ, rồi xin phê duyệt lại.
- **Không bao giờ:** reset database, drop schema, sửa migration đã áp, xoá dòng lịch sử.

### 4.7 Tác động

- Dữ liệu: chỉ tạo đối tượng mới trong `eos` và `supabase_migrations`, cùng một vai trò `eos_api` (NOLOGIN).
  - Không đụng tới `public` hay `auth`.
  - Không tải lên dữ liệu học tập; không seed dữ liệu tổng hợp.
- Chi phí: không phát sinh chi phí; vẫn ở gói Free.
- Kích thước: khoảng 180 KB SQL. Cục bộ mất < 1 giây; qua API ước tính vài giây.

### 4.8 Kết quả thực thi (đã chạy thật, 2026-12-17)

- Lần thử đầu dừng đúng như thiết kế. Token thứ hai vẫn chỉ đọc được, nên endpoint ghi chạy bằng `supabase_read_only_user`; công cụ dừng trước mọi thao tác ghi.
- Người dùng tạo token mới có quyền Database read/write và lưu qua biểu mẫu bảo mật. Kiểm tra lại bằng `SELECT current_user` → `postgres`, `transaction_read_only = off`.
- `remote.mjs apply --confirm jtcpsngwjogwugbesmiu`:
  - pre-flight đạt; endpoint ghi chạy bằng postgres; probe nguyên tử đạt (bảng probe đã rollback, không sót lại);
  - 10/10 migration áp lúc 08:25:15–08:25:30 UTC, mỗi file khoảng 1,5–1,8 giây; checksum đọc lại khớp từng file.
- `remote.mjs verify`: **12/12 kiểm tra đạt**
  - db_version 0.2.0; 20 bảng; 0 bảng thiếu RLS.
  - anon: không có USAGE, không SELECT được bảng/view nào.
  - authenticated: không ghi trực tiếp bảng/view nào.
  - Mọi hàm SECURITY DEFINER có `search_path=""`.
  - eos_api: NOLOGIN NOINHERIT, không super/bypassrls/createrole, chỉ là thành viên `authenticated`.
  - 10 dòng lịch sử, 10 dòng checksum.
- Đối chiếu thêm (chỉ đọc):
  - 14 view và 88 hàm trong `eos`, khớp catalog v0.2.0; 19 policy RLS.
  - `public` vẫn 0 relation; `auth.users` = 0; `eos.profiles` = 0; `eos.learning_events` = 0. Không có dữ liệu nào được tải lên.
- ⚠ **Cần xác nhận tay:** "eos không nằm trong Exposed schemas của Data API".
  - Token ghi không có quyền đọc cấu hình Data API (HTTP 403).
  - Trước khi áp, giá trị là `public, graphql_public` (§3), và migration SQL không thay đổi cấu hình Data API.
  - Người dùng xác nhận trên Dashboard → Project Settings → Data API → Exposed schemas.
- Sau khi xong: người dùng **thu hồi token ghi**.

## 5. Auth hiện tại (đọc qua `GET /v1/projects/{ref}/config/auth`, chỉ lấy trường không bí mật)

| Mục | Hiện tại | Thiết kế (SETUP_GUIDE §3) | Hành động |
|---|---|---|---|
| Email provider | bật | bật | — |
| Anonymous sign-ins | tắt | tắt | — |
| Phone | tắt | tắt | — |
| **Độ dài Email OTP** | **8** | **6** — extension v0.3.0 và V3.7 chỉ nhận đúng 6 chữ số | ⚠ **Đặt 6** trên Dashboard |
| **Template Magic link** | không có `{{ .Token }}` (chỉ có link) | có `{{ .Token }}` | ⚠ **Sửa** |
| **Template Confirm sign up** | không có `{{ .Token }}` | có `{{ .Token }}` | ⚠ **Sửa** |
| SMTP | mặc định của Supabase (giới hạn 2 email/giờ) | mặc định | — |
| Cho phép đăng ký mới | bật | tắt **sau khi** tài khoản người dùng đã được tạo | Làm ở bước kiểm thử đầu-cuối |
| JWT signing key | ES256 `in_use`; HS256 `previously_used` | khoá bất đối xứng | — đã đúng |
| OTP hết hạn | 3600 giây | không quy định | Giữ nguyên |
| API key kiểu cũ (anon/service_role JWT) | đang bật | extension dùng publishable key | Giữ nguyên; tắt là quyết định riêng sau này |

## 6. Nhật ký thao tác remote

| Thời điểm (UTC) | Thao tác | Loại | Kết quả |
|---|---|---|---|
| 2026-12-17 | GET project, functions, secrets (chỉ tên), config/auth, signing-keys, postgrest, database/migrations | đọc | 200 |
| 2026-12-17 | `database/query` + `database/query/read-only`: chỉ chạy SELECT trên catalog (pre-flight) | đọc | 201, chạy bằng `supabase_read_only_user` |
| 2026-12-17 08:25 | `database/query` (ghi, bằng postgres): tạo bảng lịch sử, probe nguyên tử (rollback), 10 migration | ghi — **đã phê duyệt** | 10/10 đạt |
| 2026-12-17 08:26 | `remote.mjs verify` + đối chiếu số đối tượng | đọc | 12/12 đạt; 1 mục cần xác nhận tay |
| — | Secret, auth config, deploy, cron, mật khẩu eos_api | ghi | **chưa thực hiện** (chưa được phê duyệt) |
