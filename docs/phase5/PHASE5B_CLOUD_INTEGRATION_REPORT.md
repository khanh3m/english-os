# Phase 5B — Tích hợp Supabase Cloud: nhật ký và kế hoạch

> Tài liệu sống, cập nhật sau mỗi mốc. Mỗi dòng ghi rõ **đã chạy thật / chỉ kiểm tra tĩnh / chưa làm / chờ phê duyệt**.
> Không có giá trị bí mật nào trong tài liệu này. Đồng bộ từ xa **chưa** được nghiệm thu cho sử dụng thật hay production: kết quả bên dưới chỉ là kiểm thử trên dự án **dev** với dữ liệu tổng hợp và 1 bài luyện do Computer Use thao tác.

## 0. Trạng thái nhanh (cuối Phase 5B, cập nhật khi đóng 2026-12-18; bổ sung E5/E10 ngày 2026-12-26, §19)

**Kết luận:** Product Owner **chấp nhận Phase 5B trong phạm vi Development** tại checkpoint `f145047`. Không phải production. Việc tồn được chuyển sang `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md` trên nhánh `feature/phase6a-discovery` (§18).

| # | Hạng mục | Trạng thái |
|---|---|---|
| 1 | Xác minh dự án | ✅ Đã chạy thật qua Management API (xem §1) |
| 2–3 | Xác thực an toàn, không dán secret | ✅ PAT lưu bằng biểu mẫu network secret của môi trường cloud; Claude không thấy giá trị. PAT deploy mới (13:1x UTC) đã kiểm phạm vi (§12.1) |
| 4 | Pre-flight chỉ đọc | ✅ Đã chạy thật — **đạt**, database trống (xem §3) |
| 5 | Kế hoạch 10 migration | ✅ Đã trình bày (§4); người dùng **đã phê duyệt** (chỉ phạm vi 10 migration) |
| 6 | Áp migration + xác minh 20 bảng/RLS/quyền | ✅ **Đã áp thật 10/10** (2026-12-17 08:25 UTC); verify 12/12 đạt + 1 mục cần xác nhận tay (§4.8) |
| 7 | eos_api + Edge Function secrets | ✅ Người dùng đã làm trên Dashboard; Claude kiểm độc lập: 4 secret (chỉ tên), eos_api `login=true inherit=false`, `/health?deep=1` → `database: ok`. `EOS_ALLOWED_ORIGINS` đã được người dùng sửa (digest khớp 3 origin, §14.1); ma trận CORS 8/8 đúng |
| 8 | Auth Email OTP | ✅ Kiểm độc lập bằng `check` (đã chạy thật): OTP 6 số, 2 template có `{{ .Token }}`, SMTP riêng có (30 email/giờ), anonymous tắt. ✅ Đăng nhập bằng OTP thật qua Gmail SMTP: S3 (extension) và S8 (V3.7, phiên Auth 15:29:32 UTC) — người dùng thao tác, Claude kiểm phía máy chủ (§15.1, §16.3) |
| 9 | Deploy eos-api | ✅ **Đã deploy thật** (đã phê duyệt) 2026-12-17 ~13:19 UTC — version 1, ACTIVE, `verify_jwt=false` (§12). Smoke **5/5** sau khi sửa CORS (§14.1, ~13:43 UTC) và lại 5/5 lúc 16:07 UTC (kiểm độc lập khi đóng 5B) |
| 10 | Kiểm thử đầu-cuối thật | ✅ Dữ liệu tổng hợp S1–S9 đạt (§15–16). ✅ E7–E9 trên **STUDY4 thật, 1 bài luyện do Computer Use thao tác** đạt (§17). ✅ E10 PAT đã thu hồi, Management API trả 401 (§17.4). ✅ E5 đã tắt đăng ký mới 2026-12-26 — theo Dashboard, Claude chưa kiểm độc lập (§19.1) |
| 11 | Đối chiếu 566 test | ✅ Đã sửa ở commit `4a4cade`: 238 + 238 + 45 = **521** (528 kể cả 7 edge smoke). Phase 5B thêm 6 test nhóm R → central-db 208 pgTAP + 36 Node |
| 12 | Cập nhật GitHub | ✅ Nhánh `feature/phase5b-supabase-cloud` (xếp chồng trên `feature/phase5-backend-sync`), checkpoint `f145047`. **Chưa có PR** cho nhánh này (nội dung Draft PR đã chuẩn bị ở `docs/phase6/WP0_PHASE5B_DRAFT_PR.md` (nhánh `feature/phase6a-discovery`)); PR #1–#4 vẫn mở, chưa merge |
| 13 | Thu hồi quyền quản trị | ✅ PAT deploy đã thu hồi; Management API trả 401; `eos-api` vẫn chạy (§17.4). Phiên Claude không còn quyền Management API |
| 14 | Gói phát hành cuối 5B | ✅ Đóng gói lại khi đóng 5B từ `f145047` bằng `git archive` (tái tạo được), SHA256SUMS ở `release/phase5b/` (§18.2) |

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

## 4. Áp 10 migration — ✅ đã phê duyệt và đã áp (2026-12-17)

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
- ✅ (cập nhật 13:1x UTC) Đã kiểm độc lập bằng PAT deploy: `GET /postgrest` → `db_schema = public,graphql_public`, **không** có `eos`.
- (Lịch sử) **Cần xác nhận tay:** "eos không nằm trong Exposed schemas của Data API".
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
| Cho phép đăng ký mới | bật | tắt **sau khi** tài khoản người dùng đã được tạo | Làm ở bước kiểm thử đầu-cuối → **đã tắt 2026-12-26** (§19.1) |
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
| 2026-12-17 ~13:1x | Thử lại credential cũ → `401 Invalid access token`; lưu PAT deploy mới qua biểu mẫu bảo mật | — | 200 |
| 2026-12-17 ~13:1x | Kiểm phạm vi PAT (§12.1); `remote-deploy.mjs check` | đọc | 12/12 đạt (gồm 3 mục không chặn) |
| 2026-12-17 ~13:19 | `remote-deploy.mjs deploy --confirm jtcpsngwjogwugbesmiu` (Supabase CLI 3.6.0, `--use-api`) | ghi — **đã phê duyệt** | function `eos-api` v1 ACTIVE |
| 2026-12-17 ~13:19 | smoke + thử thêm `/v1/me`, CORS, đếm mốc | đọc | 4/5 smoke đạt; CORS `127.0.0.1` ✖ (§12.3) |
| 2026-12-26 ~17:32 | Dashboard: tắt "Allow new users to sign up" (E5) — không do Claude thao tác | ghi — **đã phê duyệt** | Dashboard báo thành công, tải lại vẫn TẮT (§19.1) |
| — | Secret, auth config, cron, migration (qua API, do Claude) | ghi | **không thực hiện** (ngoài phạm vi; secret do người dùng đặt trên Dashboard) |

## 7. Thao tác trên Dashboard do người dùng thực hiện (người dùng báo, 2026-12-17)

| Thao tác | Người dùng báo | Claude kiểm độc lập |
|---|---|---|
| Thu hồi 3 PAT của Phase 5 | xong | ✅ Một phần: token còn lưu trong môi trường cloud bị từ chối với `401 Invalid access token` (đã chạy thật) |
| Data API không mở `eos` | xong | ✅ `db_schema = public,graphql_public` |
| Email OTP Length 8 → 6 | xong | ✅ `mailer_otp_length = 6` |
| Custom SMTP bằng Gmail | xong | ✅ có `smtp_host` (không đọc tài khoản/mật khẩu); `rate_limit_email_sent = 30` |
| Template Magic link và Confirm sign up có `{{ .Token }}` | xong | ✅ cả hai có |
| Nhận OTP thật | (chưa báo) | ❔ `auth.users` = 1 (pre-flight = 0) → đã có một tài khoản; Claude không đọc nội dung |
| Mật khẩu `eos_api` + 4 Edge Function secret | xong | ✅ `rolcanlogin = true`; secret có: `EOS_ALLOWED_ORIGINS`, `EOS_DB_CA_CERT`, `EOS_DB_URL`, `EOS_ENABLE_ACCOUNT_DELETION`; deep health `database: ok` |

Ghi chú về SMTP Gmail:
- Email OTP sẽ được gửi **từ tài khoản Gmail của người dùng**.
- Gmail cần **App Password** (tài khoản có bật 2FA) và có giới hạn gửi mỗi ngày.
- Supabase áp giới hạn riêng: trường `rate_limit_email_sent` trong Auth → Rate Limits.
- Đây là lựa chọn của người dùng, phù hợp cho thử nghiệm. App Password là bí mật, chỉ nằm trong Dashboard.

## 8. Phát hiện trước deploy: TLS tới pooler (đã kiểm bằng chạy thật, đã sửa)

**Vấn đề:**
- Với `pg` 8.23, `sslmode=require` nghĩa là xác minh bằng kho CA hệ thống.
- Chứng chỉ của Supabase do CA riêng cấp. Nếu dùng chuỗi kết nối như SETUP_GUIDE cũ (`?sslmode=require`), request đầu tiên tới database sẽ lỗi.
- Ngoài ra, tham số `sslmode` trong URL **ghi đè** tuỳ chọn `ssl` truyền riêng.

**Kiểm chứng:** Postgres TLS dùng-một-lần, CA tự sinh. Kết quả:

| Cấu hình | Kết quả |
|---|---|
| `sslmode=require` | `UNABLE_TO_VERIFY_LEAF_SIGNATURE` |
| `ssl:{ca}` nhưng URL vẫn có `sslmode=require` | thất bại |
| `ssl:{ca}`, URL không có `sslmode` | TLS OK |
| CA sai | từ chối |

**Cách sửa:**
- `backend/.../db.js` đọc secret tuỳ chọn `EOS_DB_CA_CERT` (PEM, nhiều dòng hoặc `\n`).
- Khi có secret này: bỏ tham số TLS trong URL, đặt `ssl: { ca, rejectUnauthorized: true }`. Kết quả là xác minh cả chứng chỉ lẫn tên máy.
- Không có secret thì hành vi giữ nguyên như cũ.

**Test mới `backend/tests/tls.test.js` (3/3 đạt, chạy thật):**
- TLS1: hàm cấu hình.
- TLS2: Node.
- TLS3: **Deno edge-runtime chạy đúng mã eos-api**. `/health?deep=1` → `database: ok` khi ghim CA, và 503 khi không ghim.

**Kết quả toàn bộ:** backend **48/48** (45 + 3), edge smoke **7/7**. Đã chạy thật.

**Giới hạn:**
- Chưa kiểm với pooler thật của Supabase, vì môi trường này không mở được cổng 6543.
- Kết luận "chứng chỉ pooler do CA Supabase cấp" dựa trên tài liệu SSL của Supabase, sẽ được xác nhận bằng `/health?deep=1` sau khi deploy.
- Nếu deep health trả 503, xem log của function trên Dashboard; không hạ xuống `no-verify` khi chưa có phê duyệt.

Cũng đã sửa: `EOS_ALLOWED_ORIGINS` phải có `http://127.0.0.1:8787`, vì INSTALL_GUIDE mở V3.7 ở `127.0.0.1`. Bản cũ chỉ có `localhost`, nên CORS sẽ chặn trang.

## 9. Hướng dẫn: eos_api và Edge Function secrets (người dùng tự làm; không gửi giá trị qua chat)

**9.1 Mật khẩu eos_api** — Dashboard → SQL Editor:
1. Sinh mật khẩu ngẫu nhiên ≥ 32 ký tự, chỉ gồm chữ và số. Tránh `@ : / ? # %` để khỏi phải mã hoá URL.
2. Chạy `alter role eos_api with login password '<mật khẩu>';`.
3. Kiểm tra (kết quả an toàn để chia sẻ): `select rolname, rolcanlogin, rolinherit, rolsuper, rolbypassrls from pg_roles where rolname = 'eos_api';`. Kỳ vọng `eos_api | t | f | f | f`.
4. Xoá câu lệnh có mật khẩu khỏi lịch sử/snippet của SQL Editor nếu Dashboard có lưu.

**9.2 Chuỗi kết nối:**
- Dashboard → nút **Connect** → **Transaction pooler** (cổng 6543), lấy **host** pooler (dạng `aws-…-eu-west-1.pooler.supabase.com`).
- Ghép lại: `postgresql://eos_api.jtcpsngwjogwugbesmiu:<mật khẩu>@<host pooler>:6543/postgres`
- **Không** thêm `?sslmode=…`, vì TLS do `EOS_DB_CA_CERT` đảm nhận.

**9.3 CA:** Dashboard → Database → Settings → SSL Configuration → **Download certificate**. Mở file bằng trình soạn thảo, sao chép toàn bộ, kể cả các dòng `-----BEGIN/END CERTIFICATE-----`.

**9.4 Secrets** — Dashboard → Edge Functions → **Secrets** → Add:

| Tên | Giá trị |
|---|---|
| `EOS_DB_URL` | chuỗi ở 9.2 (bí mật) |
| `EOS_DB_CA_CERT` | nội dung PEM ở 9.3 |
| `EOS_ALLOWED_ORIGINS` | `http://127.0.0.1:8787,http://localhost:8787`. Sau khi cài extension, thêm `,chrome-extension://<ID>` (ID xem ở `chrome://extensions`) |
| `EOS_ENABLE_ACCOUNT_DELETION` | `0` |

Không đặt `SUPABASE_*` (tiền tố dành riêng; `SUPABASE_URL` có sẵn). Không đặt khoá service-role.

## 10. Kế hoạch deploy Edge Function `eos-api` — ⛔ CHỜ PHÊ DUYỆT

**10.1 Quyền PAT mới** — tạo token mới; các token cũ đã thu hồi.

Đây là quyền tối thiểu, suy từ `x-fga-permissions` trong OpenAPI của Management API cho đúng các endpoint công cụ gọi.

| Nhóm quyền trên Dashboard | Mức | Endpoint dùng | Mục đích |
|---|---|---|---|
| Project (project admin) | Read | `GET /v1/projects/{ref}` | xác minh tên/ref/vùng/trạng thái |
| Edge Functions | **Read and write** | `GET /functions`, `GET /functions/{slug}`, `POST /functions/deploy` | deploy + xác minh |
| Edge Function secrets | Read | `GET /secrets` | chỉ kiểm **tên** secret đã đặt |
| Database | Read | `POST /database/query/read-only` | kiểm `eos_api` đăng nhập được, db_version; đếm bản ghi khi kiểm thử đầu-cuối |
| Auth config | Read | `GET /config/auth` | kiểm OTP 6 số, template, SMTP có/không, anonymous |
| Data API config | Read | `GET /postgrest` | kiểm `eos` không bị mở |
| Mọi nhóm khác (Database write, Migrations, Secrets write, Auth write, API keys, Billing, Org…) | **No access** | — | không cần |

- Resource access: chỉ `english-os-dev`.
- Hạn: ngắn (ví dụ 1–3 ngày).
- Thu hồi khi kết thúc kiểm thử đầu-cuối.

**10.2 Trình tự** (`backend/scripts/remote-deploy.mjs`):
1. `check` (chỉ đọc). Mọi điều kiện chặn phải đạt:
   - dự án đúng;
   - đủ secret `EOS_DB_URL`, `EOS_DB_CA_CERT`, `EOS_ALLOWED_ORIGINS` (chỉ kiểm tên);
   - eos_api `login=t inherit=f`, không đặc quyền, chỉ thuộc `authenticated`;
   - db_version 0.2.0, 10 checksum;
   - Auth: Email bật, anonymous tắt, OTP 6, template có `{{ .Token }}`;
   - Data API không mở `eos`.
2. `deploy --confirm jtcpsngwjogwugbesmiu`:
   - chạy lại `check`;
   - Supabase CLI 3.6.0: `functions deploy eos-api --remote=jtcpsngwjogwugbesmiu --use-api --no-verify-jwt --yes --workdir backend`;
   - CLI nhận token giữ chỗ; proxy gắn PAT thật;
   - bundle phía máy chủ gồm `eos-api/index.ts`, `deno.json` (jose 6.3.1, pg 8.23.1), `_shared/eos/*.js`.
3. Kiểm sau deploy:
   - `verify_jwt = false` (chủ ý: JWT được xác minh trong hàm, ADR-0002);
   - `smoke`:
     - `/health` → 200, version 0.1.0;
     - `/health?deep=1` → `database: ok` (kiểm thật kết nối eos_api qua pooler + TLS ghim CA);
     - `/v1/me` không token → 401; token sai → 401;
     - CORS preflight từ `http://127.0.0.1:8787` được cho phép.
4. Nếu smoke thất bại:
   - không gọi API dữ liệu;
   - ghi lỗi vào tài liệu này;
   - sửa, test cục bộ, rồi xin phê duyệt deploy lại.
   - Function có thể tạm tắt bằng cách xoá (`DELETE /functions/eos-api`). Thao tác này cũng cần phê duyệt.

**10.3 Tác động và chi phí:**
- Tạo 1 Edge Function. Gói Free bao gồm 500.000 lượt gọi/tháng (theo INFRASTRUCTURE_COST_REPORT).
- Không phát sinh phí. Không ghi dữ liệu; smoke không tạo bản ghi.

**10.4 Không nằm trong phạm vi deploy:**
- đặt/sửa secret (người dùng làm ở §9);
- sửa Auth;
- tắt đăng ký mới;
- cron dọn dẹp (`eos-maintenance-daily`, cần phê duyệt riêng);
- migration.

## 11. Kế hoạch kiểm thử đầu-cuối thật (sau deploy; cần phê duyệt dữ liệu)

Người dùng thao tác trên máy và Chrome của mình (có thể dùng phiên Computer Use). Claude kiểm phía máy chủ bằng truy vấn **chỉ đọc, chỉ đếm** (không đọc nội dung học tập).

| Bước | Kiểm gì | Ai làm | Bằng chứng |
|---|---|---|---|
| E1 | Cài extension v0.3.0 (`lac-copilot/release/lac-copilot-v0.3.0-install.zip`, Load unpacked) **trong một Chrome profile mới** | người dùng | ID extension → thêm vào `EOS_ALLOWED_ORIGINS` |
| E2 | Side panel → Cloud: Project URL `https://jtcpsngwjogwugbesmiu.supabase.co` + **publishable key** (Project Settings → API Keys; không phải secret key) | người dùng | Chrome hỏi quyền host chỉ cho `*.supabase.co` |
| E3 | **Auth:** nhập email → nhận email OTP từ Gmail SMTP → nhập 6 số | người dùng | đăng nhập thành công; Claude: `auth.users` = 1 |
| E4 | **Backend API:** hồ sơ `/v1/me` + đăng ký thiết bị | tự động sau đăng nhập | Claude: `eos.profiles` = 1, `eos.devices` = 1 |
| E5 | Sau khi tài khoản đã tạo → **tắt "Allow new users to sign up"** | người dùng | `check`: `disable_signup=true` |
| E6 | **Đồng ý:** bật "đồng bộ hoạt động" (và tuỳ chọn "đồng bộ kiến thức") | người dùng | Claude: số dòng `eos.consent_records` |
| E7 | **Auto Sync:** làm 1 hoạt động ngắn trên STUDY4 (**dữ liệu học tập thật** → cần người dùng cho phép ở bước này) → chờ chu kỳ tự động | người dùng | Claude: đếm `learning_events`/`learning_sessions` tăng; extension hiển thị "đã đồng bộ"; lượt rảnh sau đó chỉ 1 request (`pullSkipped`) |
| E8 | V3.7 Connected: `node backend/scripts/serve-frontend.mjs` → mở `http://127.0.0.1:8787` → đăng nhập (OTP thứ 2) → xem lịch sử | người dùng (cần Node + repo) | lịch sử hiển thị cùng dữ liệu; CORS đạt |
| E9 | Thu hồi đồng ý trên V3.7 → extension ngừng gửi | người dùng | Claude: không có batch mới |
| E10 | Thu hồi PAT deploy | người dùng | `check` → 401 |

Lưu ý:
- E7 là lần đầu dữ liệu học tập thật lên máy chủ. Báo cáo sẽ ghi "đã kiểm thử trên STUDY4 thật" **chỉ khi** E7 thật sự chạy trên STUDY4.
- Kết quả từng bước E1–E10: bảng ở §19.3.
- Đồng bộ từ xa chỉ được ghi nhận là "đã kiểm thử đầu-cuối trên dev" sau khi E3–E9 đạt; vẫn **không** phải production.

## 12. Kết quả deploy `eos-api` (đã chạy thật, 2026-12-17)

### 12.1 Credential và phạm vi PAT deploy
- Credential cũ trong môi trường `english-os` trả `401 Invalid access token` (đã thử lại thật). Người dùng lưu PAT deploy mới qua biểu mẫu
  network secret của môi trường (host `api.supabase.com`); giá trị không đi qua chat, không nằm trong repo/biến môi trường.
- Phạm vi quan sát được (đã chạy thật):

| Gọi | Kết quả | Ý nghĩa |
|---|---|---|
| `GET /v1/projects/jtcpsngwjogwugbesmiu` | 200 — `english-os-dev` · eu-west-1 · ACTIVE_HEALTHY | đúng dự án |
| `GET /v1/organizations`, `GET /v1/projects` | 403 | không có quyền tổ chức / liệt kê dự án |
| `GET …/api-keys`, `GET …/database/migrations` | 403 | không đọc được API key, không có quyền migration |
| `POST …/database/query` (chỉ `select current_user`) | `supabase_read_only_user`, `transaction_read_only = on` | **không** ghi được database |
| `GET …/secrets`, `…/config/auth`, `…/postgrest`, `…/functions`, `…/database/query/read-only` | 200/201 | đủ cho `check` |
| `POST …/functions/deploy` | thành công | Edge Functions: write |

→ Khớp quyền tối thiểu §10.1. **Thu hồi PAT này** sau kiểm thử đầu-cuối (E10).

### 12.2 Deploy
- `remote-deploy.mjs check`: 12/12 mục đạt (9 chặn + 3 không chặn). Function `eos-api` chưa tồn tại trước đó.
- `remote-deploy.mjs deploy --confirm jtcpsngwjogwugbesmiu` với Supabase CLI 3.6.0 (cài tạm trong thư mục scratchpad, không thêm vào repo):
  - Tải lên 10 tệp: `eos-api/index.ts`, `eos-api/deno.json`, `_shared/eos/{app,auth,config,db,errors,ratelimit,routes,validate}.js`. Bundle phía máy chủ (`--use-api`).
  - Kết quả: `eos-api` **version 1**, `ACTIVE`, `verify_jwt = false` (chủ ý, ADR-0002).
  - CLI cố gửi telemetry tới `eu.i.posthog.com` — bị proxy chặn (host không được mở), không ảnh hưởng deploy.
- Không đặt/sửa secret, không đổi Auth, không chạy migration, không tạo cron.

### 12.3 Smoke và kiểm thử endpoint (đã chạy thật, URL `https://jtcpsngwjogwugbesmiu.supabase.co/functions/v1/eos-api`)

| Kiểm tra | Kết quả |
|---|---|
| `GET /health` | ✅ 200 `{"status":"ok","service":"eos-api","version":"0.1.0"}` |
| `GET /health?deep=1` | ✅ 200 `database: ok` — **lần đầu xác nhận thật** kết nối `eos_api` qua Transaction pooler với TLS ghim CA (`EOS_DB_CA_CERT`, `rejectUnauthorized: true`); giới hạn ở §8 đã được giải quyết |
| `GET /v1/me` không token | ✅ 401 `auth_required` |
| `GET /v1/me` token sai (`not-a-jwt`) | ✅ 401 |
| `GET /v1/me` JWT ES256 chữ ký giả | ✅ 401 `auth_invalid` |
| `GET /v1/me` với JWT thật | ⏸ chưa kiểm — cần người dùng đăng nhập OTP (E3/E4) |
| CORS preflight từ `http://localhost:8787` | ✅ `access-control-allow-origin: http://localhost:8787` |
| CORS preflight từ `http://127.0.0.1:8787` | ✖ không có `access-control-allow-origin` |

**Nguyên nhân CORS ✖:** mã so khớp chính xác từng origin trong `EOS_ALLOWED_ORIGINS`. Giá trị đang đặt cho phép `http://localhost:8787` nhưng **không** có
`http://127.0.0.1:8787` (digest secret cũng không khớp chuỗi khuyến nghị của §9.4). Không phải lỗi mã nguồn; Claude **không** sửa secret (ngoài phạm vi,
PAT không có quyền ghi secret, và người dùng yêu cầu không ghi đè secret hiện có).

**Cách xử lý (người dùng, Dashboard → Edge Functions → Secrets → `EOS_ALLOWED_ORIGINS`):** đặt `http://127.0.0.1:8787,http://localhost:8787`
(sau khi cài extension thêm `,chrome-extension://<ID>`). Secret Edge Function có hiệu lực không cần deploy lại; sau đó chạy lại
`NODE_USE_ENV_PROXY=1 node backend/scripts/remote-deploy.mjs smoke` để đóng mục này. Tạm thời có thể mở V3.7 ở `http://localhost:8787`.

### 12.4 Mốc dữ liệu trước kiểm thử đầu-cuối (chỉ đếm, chỉ đọc)

| `auth.users` | `eos.profiles` | `eos.devices` | `eos.consent_records` | `eos.learning_events` | `eos.learning_sessions` |
|---|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 0 | 0 |

- `auth.users` = 1 (pre-flight = 0): đã có một tài khoản Auth được tạo trên Dashboard hoặc qua OTP; chưa gọi `/v1/me` có xác thực nên chưa có hồ sơ `eos`.
- **Đồng bộ từ xa vẫn chưa được kiểm thử đầu-cuối**; chưa có dữ liệu học tập nào trên máy chủ.

### 12.5 Việc còn lại của Phase 5B (theo thứ tự) — *lịch sử; mục 1–3 đã xong (§14, §17), mục 4 chuyển sang checklist đóng (§18)*
1. Người dùng sửa `EOS_ALLOWED_ORIGINS` (§12.3) → Claude chạy lại `smoke`.
2. E1–E9 của §11 (người dùng thao tác Chrome/OTP; Claude đếm phía máy chủ). E7 dùng dữ liệu học tập thật → cần người dùng cho phép riêng ở bước đó.
3. E10: thu hồi PAT deploy; `check` phải trả 401.
4. Ngoài phạm vi, cần phê duyệt riêng: cron `eos-maintenance-daily`, tắt đăng ký mới (E5 do người dùng làm), production.


## 13. Bàn giao bản cài phục vụ nghiệm thu (đã kiểm thật, 2026-12-17)

Người dùng báo (qua Computer Use) máy nghiệm thu **chưa** cài LAC AI Copilot → cài mới (không phải nâng cấp).

| Kiểm tra | Kết quả |
|---|---|
| `lac-copilot-v0.3.0-install.zip` chứa bản sửa mới nhất | ✅ Thư mục `extension/` trong zip **khớp từng byte** với `lac-copilot/extension/` ở HEAD. Gói đóng ở `3b61dc5`, sau 2 bản sửa `07ef948` (session thiếu `nextSequence`) và `90cff36` (lượt rảnh 5 → 1 request); không có commit nào sửa extension sau đó. SHA-256 `cad093d0…c413f` khớp `release/phase5/SHA256SUMS.txt` |
| Tài liệu kèm trong zip | ⚠ 2 file cũ hơn repo: `phase5/PHASE5_TEST_REPORT.md` (sửa tổng test ở `4a4cade`) và `phase5/SUPABASE_SETUP_GUIDE.md` (TLS ghim CA ở `59d5f8f`). Không ảnh hưởng chức năng; bản đúng ở `docs/phase5/` trên GitHub. Zip **không** đóng lại để giữ SHA đã phát hành |
| `manifest.json` có trường `key` | ❌ **Không.** Extension ID khi Load unpacked được Chrome suy từ **đường dẫn tuyệt đối** của thư mục → khác giữa các máy/đường dẫn. Trên một máy, ID ổn định nếu không di chuyển/đổi tên thư mục |
| V3.7 khớp mã nguồn | ✅ `node frontend/build-v37.mjs` dựng lại ra đúng `e0b50920…2b08eaf5` |
| Gói chạy giao diện | `english-os-v3.7-connected-handoff.zip` (V3.7 + V3.6 + `backend/scripts/serve-frontend.mjs`, giữ bố cục thư mục, có SHA256SUMS). Đã chạy thử: `GET /` → 200, nội dung trùng SHA V3.7. Chỉ cần Node ≥ 20, không cần `npm install` |
| Khớp GitHub | ✅ blob của zip extension, V3.7 và `serve-frontend.mjs` tại `fa3f4a4` khớp file cục bộ (`gh api contents`) |

Ghi chú CORS: V3.7 hiện chỉ gọi được eos-api khi mở ở `http://localhost:8787` (secret hiện chỉ cho phép origin này, §12.3). Khi người dùng gửi Extension ID,
giá trị đề xuất cho `EOS_ALLOWED_ORIGINS` (người dùng tự đặt trên Dashboard): `http://127.0.0.1:8787,http://localhost:8787,chrome-extension://<ID>`.
Trạng thái: ⏸ **chờ người dùng gửi Extension ID.** Không chạy migration, không deploy lại, không ghi secret.

### 13.1 Extension ID của máy nghiệm thu (người dùng gửi, 2026-12-17)

> Ghi chú khi đóng 5B: bước "⏸ chờ người dùng xác nhận" bên dưới đã xong ở §14.1. Kế hoạch cố định ID: `docs/phase6/WP0_EXTENSION_ID_PLAN.md` (nhánh `feature/phase6a-discovery`).
- ID: `jpejhdfjddhkdiheomkndkgghfoepodn` (hợp lệ: 32 ký tự a–p). ID suy từ đường dẫn thư mục cài → không di chuyển/đổi tên thư mục.
- CORS trước khi sửa (đã chạy thật, preflight `OPTIONS /v1/me`): `chrome-extension://jpejhdfjddhkdiheomkndkgghfoepodn` ✖, `http://127.0.0.1:8787` ✖, `http://localhost:8787` ✔.
- Giá trị cần đặt (người dùng tự đặt trên Dashboard → Edge Functions → Secrets → `EOS_ALLOWED_ORIGINS`):
  `http://127.0.0.1:8787,http://localhost:8787,chrome-extension://jpejhdfjddhkdiheomkndkgghfoepodn`
- ⏸ Chờ người dùng xác nhận đã đặt → Claude chạy lại `remote-deploy.mjs smoke` + preflight từ origin extension.

## 14. Smoke sau khi sửa CORS + chuẩn bị kiểm thử đầu-cuối (2026-12-17)

### 14.1 Smoke backend và CORS (đã chạy thật, ~13:43 UTC)
Người dùng (qua Computer Use) đặt `EOS_ALLOWED_ORIGINS`; 3 secret còn lại không đổi. Claude **không** ghi secret.
- Digest `EOS_ALLOWED_ORIGINS` (do `GET /secrets` trả) **khớp** SHA-256 của chuỗi `http://127.0.0.1:8787,http://localhost:8787,chrome-extension://jpejhdfjddhkdiheomkndkgghfoepodn`.
  Tên secret: `EOS_ALLOWED_ORIGINS, EOS_DB_CA_CERT, EOS_DB_URL, EOS_ENABLE_ACCOUNT_DELETION`.
- `remote-deploy.mjs smoke`: **5/5 đạt** — `/health` 200 v0.1.0; `/health?deep=1` `database: ok`; `/v1/me` không token 401; token sai 401; preflight `127.0.0.1:8787` 204.
- Ma trận CORS (preflight `OPTIONS /v1/me` với `POST` + `authorization,content-type`, và `GET /health`):

| Origin | Kết quả |
|---|---|
| `http://127.0.0.1:8787` | ✅ cho phép (allow-origin đúng origin; methods `GET, POST, PATCH, DELETE, OPTIONS`) |
| `http://localhost:8787` | ✅ cho phép |
| `chrome-extension://jpejhdfjddhkdiheomkndkgghfoepodn` | ✅ cho phép |
| `https://evil.example.com` | ✅ từ chối (không có allow-origin) |
| `http://127.0.0.1:8788` (sai cổng) | ✅ từ chối |
| `chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` (ID khác) | ✅ từ chối |
| `null` | ✅ từ chối |
| `http://localhost:8787/` (thừa `/`) | ✅ từ chối (so khớp chính xác, không wildcard) |

### 14.2 Mốc trước kiểm thử đầu-cuối (chỉ đếm, 13:44 UTC)
`auth.users` = 1; 14 bảng `eos.*` (profiles, devices, consent_records, sync_batches, sync_receipts, learning_events, learning_sessions,
learning_time_intervals, exam_results, learning_notes, review_items, knowledge_entries, data_tombstones, privacy_requests) = **0**.

### 14.3 Kịch bản đồng bộ bằng dữ liệu tổng hợp (S1–S9) — ⏸ chờ người dùng thao tác
Dữ liệu: `lac-copilot/tests/fixtures/sample-import-39997781.json` (SHA-256 `c8426be3…a829f5`) — đề giả "Mock TOEIC Test A" (`testId 900001`),
2 phiên, 7 sự kiện, 1 kết quả; khi nhập, LAC tự gắn `testData=true`. Mốc tạo 2026-12-15 → nằm **ngoài** cửa sổ đồng bộ, chỉ được gửi khi bật
"Đưa cả lịch sử trên máy lên". Vì máy mới cài, lịch sử trên máy chỉ gồm dữ liệu tổng hợp này **với điều kiện** chưa mở trang đề STUDY4.

| Bước | Người dùng | Claude kiểm (chỉ đếm) |
|---|---|---|
| S1 | Không mở `study4.com/tests/*` cho tới khi kết thúc S9. Tab **Dữ liệu** phải trống | — |
| S2 | Cài đặt › Đồng bộ đám mây: URL `https://jtcpsngwjogwugbesmiu.supabase.co` + khoá publishable → Lưu & cấp quyền | — |
| S3 | Email → Gửi mã → nhập 6 số + tên thiết bị → Đăng nhập | `auth.users`, `eos.profiles` = 1, `eos.devices` = 1 |
| S4 | Bật **chỉ** "Đồng bộ hoạt động học tập" | `eos.consent_records` ≥ 1 |
| S5 | Dữ liệu › Nhập JSON → file mẫu. Kiểm: 2 phiên, đánh dấu dữ liệu thử nghiệm | — |
| S6 | Bật "Đưa cả lịch sử trên máy lên" → Đồng bộ ngay | `learning_sessions` = 2, `exam_results` = 1, `learning_events` = 7 (kỳ vọng — sẽ ghi số thật) |
| S7 | Đồng bộ ngay lần 2 | số dòng **không** tăng (idempotent) |
| S8 | V3.7 ở `http://127.0.0.1:8787` → đăng nhập (OTP thứ 2) → xem lịch sử | lịch sử hiện đề giả; CORS đạt |
| S9 | Tắt "Đưa cả lịch sử trên máy lên"; (khuyến nghị) "Xoá toàn bộ dữ liệu trên máy chủ" để tài khoản sạch trước STUDY4 thật | `learning_* ` = 0, `data_tombstones`/`privacy_requests` tăng |

Kiểm thử STUDY4 thật (E7) **chỉ** bắt đầu sau khi S1–S9 đạt **và** người dùng phê duyệt rõ ràng việc đồng bộ dữ liệu học tập thật.

## 15. Tiến độ S1–S4 và bản sửa lỗi extension v0.3.1 (2026-12-17)

### 15.1 S1–S4 (người dùng qua Computer Use; Claude kiểm phía máy chủ, chỉ đếm, 14:14 UTC)
Người dùng báo: extension đã kết nối Supabase, đăng nhập Email OTP thành công, bật "Đồng bộ hoạt động học tập"; đồng bộ kiến thức và
"Đưa cả lịch sử trên máy lên" vẫn tắt; lần đồng bộ đầu không có bản ghi học tập.

| `auth.users` | `profiles` | `devices` | `consent_records` | `sync_batches` | `learning_*` / `exam_results` / ghi chú / kiến thức |
|---|---|---|---|---|---|
| 1 (không đổi — đăng nhập bằng tài khoản đã có) | **1** | **1** | **1** | 0 | 0 |

→ E3/E4 phía máy chủ đạt: `/v1/me` có xác thực đã tạo hồ sơ, đăng ký thiết bị, ghi đồng ý. **Chưa** có dữ liệu học tập nào trên máy chủ.

### 15.2 Hai finding QA (Codex) — đã tái hiện và sửa trong extension v0.3.1
| Mã | Lỗi (tái hiện thật trên v0.3.0) | Sửa | Test |
|---|---|---|---|
| QA-01 | `schemaValidator.validDateTime` = regex + `Date.parse`; V8 "cuộn" ngày nên `2026-02-30`, `2025-02-29`, `2026-04-31`, `T24:00:00` đều hợp lệ | Kiểm từng thành phần theo lịch Gregory (năm nhuận 4/100/400), giờ 00–23, phút/giây 00–59 (không giây nhuận, như trước), lệch múi giờ ≤ 23:59; rồi mới `Date.parse` | 5 test mới + đối chiếu Ajv date-time chặt độc lập; file nhập lỗi → `schema_invalid`, DB giữ nguyên từng byte; 29/02/2024 nhập được |
| QA-02 | `Diagnostics.scrub` chỉ che URL + số ≥ 5 chữ số → email, refresh token, JWT, khoá `sb_…` lọt vào `chrome.storage.local` | `Util.scrubSensitive` (email kể cả `%40`, Bearer/JWT, `access_token`/`refresh_token`/`otp`/`apikey`/`password`=…, khoá `sb_publishable_`/`sb_secret_`, URL, số ≥ 5 chữ số, chuỗi mờ ≥ 32 ký tự trừ UUID); áp cho `recordError`, `recordIngest`, lỗi migration (meta), đầu ra `report()`; mục lỗi chỉ giữ `{at, where, message}`; **làm sạch lỗi cũ ở mỗi lần service worker khởi động** (idempotent) | 7 test mới; E2E cập nhật v0.3.0 → v0.3.1 xác nhận email/refresh token cũ trong chẩn đoán bị xoá sau cập nhật |

- Không cần migration lược đồ: chẩn đoán nằm ở `chrome.storage.local`; IndexedDB vẫn v2; schema dữ liệu client vẫn 1.2.0; quyền, CSP không đổi.
- Backend, database, CORS, secrets **không** đổi; **không** deploy lại (chỉ sửa extension).
- Phiên bản 0.3.1 (manifest, constants, package). Đường cập nhật giữ ID: chép đè nội dung `lac-copilot-v0.3.1/extension` vào **đúng thư mục đang cài** → ↻ Tải lại (`docs/phase5/INSTALL_GUIDE.md` §A0).

### 15.3 Kiểm thử (đã chạy thật trong container)
| Bộ | Kết quả |
|---|---|
| `npm test` extension (unit + DOM + E2E Chromium/Playwright 1.63.0) | **252/252** (186 + 27 + 39), 0 skip, 0 fail; ảnh `docs/screenshots` khôi phục bằng `git checkout` |
| E2E cập nhật không gỡ cài đặt | v0.1.0 / v0.1.1 / v0.2.0 / **v0.3.0** → v0.3.1: cùng extension ID, dữ liệu cũ nguyên vẹn, dữ liệu hợp lệ |
| Unit chạy từ **gói source đã giải nén** (ngoài kho git) | 185/186 + 1 skip có sẵn từ trước (kiểm SHA V3.6 cần file V3.6 ngoài gói — đặt `LAC_BASELINE_FILE`) |
| Backend 48 test (gồm EXT/FE chạy mã extension thật trên stack) và central-db | ⏸ **không chạy được** trong container này (không có Docker daemon). Thay đổi chỉ ở mã extension không gọi mạng (validator, chẩn đoán); hợp đồng API không đổi |
| Trạng thái đăng nhập/đồng ý được giữ khi cập nhật trên Chrome thật | ⏸ chưa kiểm — cần người dùng xác nhận sau khi cập nhật (E2E chỉ kiểm dữ liệu học tập + ID) |

### 15.4 Gói bàn giao (SHA-256 trong `release/phase5b/SHA256SUMS.txt`)
| File | Đường dẫn trong repo | SHA-256 |
|---|---|---|
| `sample-import-39997781.json` (2 phiên / 7 sự kiện / 1 kết quả, mọi bản ghi `testData=true`, `testDataReason=synthetic_phase5b_acceptance`; sinh bằng `node lac-copilot/tools/make-handoff-sample.js` từ fixture) | `lac-copilot/tests/fixtures/phase5b/` | `0bb4ee78…dcd08` |
| `english-os-v3.7-connected-handoff.zip` (V3.7 + V3.6 + `serve-frontend.mjs`; nội dung khớp repo) | `release/phase5b/` | `a5b2db34…c69a5` |
| `PHASE5B_CLOUD_INTEGRATION_REPORT.md` | `docs/phase5/` | — (tài liệu sống) |
| `lac-copilot-v0.3.1-install.zip` (`extension/` khớp từng byte mã nguồn) | `lac-copilot/release/` | `fa5dea82…37fd2` |
| `lac-copilot-v0.3.1-source.zip` | `lac-copilot/release/` | `629023a8…b057` |

Ghi chú: fixture gốc `tests/fixtures/sample-import-39997781.json` (không có cờ, để test cơ chế tự gắn cờ khi nhập) giữ nguyên. File gửi ở §14.3 là bản
fixture đó (cờ được gắn khi nhập); bản bàn giao mới mang cờ sẵn trong file.

### 15.5 Tiếp theo — *lịch sử; đã hoàn tất ở §16–§17*
1. Người dùng cập nhật extension lên v0.3.1 theo §A0 (giữ ID `jpejhdfjddhkdiheomkndkgghfoepodn`), xác nhận vẫn đăng nhập.
2. Tiếp S5–S9 (§14.3) với file JSON bàn giao mới. Claude đếm phía máy chủ sau S6, S7, S9.
3. STUDY4 thật (E7): **chỉ** sau khi S5–S9 đạt và người dùng phê duyệt rõ ràng.

### 15.6 Sau khi người dùng cập nhật lên v0.3.1 (kiểm phía máy chủ, chỉ đọc, 15:13 UTC)
- Người dùng xác nhận Extension ID **không đổi** (`jpejhdfjddhkdiheomkndkgghfoepodn`) và đã bấm "Đồng bộ ngay".
- `eos.devices.last_seen_at` **không** dùng được làm tín hiệu: chỉ đổi khi có lô dữ liệu được nhập hoặc xác nhận xoá (migration 0007/0008), không đổi
  khi đồng bộ rỗng. `extension_version` chỉ ghi lúc đăng ký thiết bị → vẫn `0.3.0` (đúng thiết kế, không phản ánh bản đang chạy).
- Bằng chứng dùng: `eos.api_rate_counters` (chỉ đọc phạm vi + mốc phút + số lượt; mã người dùng đã che). Mỗi lượt được đếm **chỉ sau khi** JWT hợp lệ.
  - 14:00–15:07: đúng **1** yêu cầu `read` mỗi 5 phút → chu kỳ đồng bộ tự động chạy, lượt rảnh chỉ 1 yêu cầu (bản sửa `90cff36` hoạt động trên cloud).
  - 15:12 (2) và 15:13 (5) yêu cầu `read` sau khi cập nhật → extension **vẫn đăng nhập**, phiên làm mới được.
  - Không có yêu cầu `sync`; mọi bảng dữ liệu học tập vẫn 0.
- Phiên bản 0.3.1 hiển thị trên `chrome://extensions`: ⏸ chờ người dùng xác nhận bằng mắt (máy chủ không phân biệt được).

## 16. Đồng bộ đầu-cuối bằng dữ liệu tổng hợp trên `english-os-dev` (đã chạy thật, 2026-12-17)

Người dùng (Chrome thật, extension v0.3.1, ID `jpejhdfjddhkdiheomkndkgghfoepodn`) làm S5 (nhập `sample-import-39997781.json` bản bàn giao,
mọi bản ghi `testData=true`) và S6 (bật "Đưa cả lịch sử trên máy lên" → Đồng bộ ngay). Claude kiểm phía máy chủ (chỉ đọc, chỉ đếm/cờ kỹ thuật, 15:15 UTC):

| Bảng | Trước (15:13) | Sau S6 | Kỳ vọng | Cờ `test_data` |
|---|---|---|---|---|
| `eos.learning_sessions` | 0 | **2** | 2 | 2/2 |
| `eos.learning_events` | 0 | **7** | 7 | 7/7 |
| `eos.exam_results` | 0 | **1** | 1 | 1/1 |
| `eos.sync_batches` | 0 | 3 | — | — |
| `eos.sync_receipts` | 0 | 10 | 7 + 2 + 1 | — |
| ghi chú / câu cần ôn / kiến thức | 0 | 0 | 0 (chưa bật đồng ý kiến thức) | — |

- Lô đồng bộ (15:15:23–15:15:27 UTC): `events` 7/7 nhận, `session` 2/2 nhận, `result` 1/1 nhận; **0 trùng, 0 bị từ chối**.
- Mã đề trên máy chủ chỉ có `900001` (đề giả) → không có dữ liệu học tập thật.
- Yêu cầu API đã xác thực: 3 lượt `sync` lúc 15:15; `devices.last_seen_at` = 15:15:27 (cập nhật khi nhập lô).
- → **Đồng bộ extension → eos-api → database chạy thật đầu-cuối trên môi trường dev với dữ liệu tổng hợp** (auth OTP thật, CORS origin extension,
  TLS pooler ghim CA, RLS/hàm SECURITY DEFINER). Chưa phải production; **chưa** kiểm thử với dữ liệu STUDY4 thật.
- Còn lại: S7 (idempotent), S8 (V3.7 đọc lịch sử), S9 (dọn dẹp).

### 16.1 S7 — đồng bộ lại (đã chạy thật, kiểm 15:17 UTC)
- Người dùng bấm "Đồng bộ ngay" lần 2. Số dòng **không đổi** (phiên 2, sự kiện 7, kết quả 1, `sync_batches` 3, `sync_receipts` 10).
- Bộ đếm API: lúc 15:17 chỉ có 2 yêu cầu `read`, **0** yêu cầu `sync` → extension biết mọi bản ghi đã đồng bộ (băm nội dung khớp sổ `entitySync`,
  sự kiện đã `synced`) nên không gửi lại.
- Giới hạn: lần này **không** đi qua nhánh khử trùng phía máy chủ (`duplicate`), vì client không gửi lại. Nhánh đó đã được kiểm trên stack cục bộ
  (pgTAP + backend test), chưa kiểm trên cloud.

### 16.2 S8 — lỗi `serve-frontend.mjs` trên Windows (phát hiện trên máy nghiệm thu, đã sửa)
- Hiện tượng (ảnh chụp của người dùng, Windows 11, cmd): `node backend/scripts/serve-frontend.mjs` thoát ngay, không in gì, không mở cổng 8787.
- Nguyên nhân (tái hiện bằng `path.win32` / `fileURLToPath(..., {windows:true})`):
  1. Điều kiện chạy trực tiếp `import.meta.url === \`file://${process.argv[1]}\`` → trên Windows so `file:///C:/...` với `file://C:\...` → luôn sai → máy chủ không khởi động.
  2. `ROOT` tính từ `new URL(import.meta.url).pathname` (`/C:/...`) → `\C:\...` → sẽ không đọc được file HTML.
- Sửa: `fileURLToPath` cho `ROOT`; hàm `isMain()` so đường dẫn hệ điều hành (Windows không phân biệt hoa/thường). Không đổi CSP, cổng, danh sách file phục vụ.
- Test mới `backend/tests/serveFrontend.test.js` (SF1–SF4, **4/4 đạt**, chạy thật, không cần Docker): kiểm logic Windows/POSIX, tái hiện 2 lỗi cũ,
  và chạy thật script bằng tiến trình con → in địa chỉ, `GET /` 200, `/v3.6` 200, file khác 404.
  Bộ backend đầy đủ (gồm FE dùng `startFrontend`) chưa chạy lại được trong container này (không có Docker daemon).
- Chưa chạy được trên Windows thật trong container → người dùng xác nhận ở lần chạy lại.
- Gói `release/phase5b/english-os-v3.7-connected-handoff.zip` đóng lại (script đã sửa + `HUONG_DAN.txt`); SHA-256 mới trong `release/phase5b/SHA256SUMS.txt`.
  V3.7 HTML không đổi (`e0b50920…eaf5`).
- ✅ (15:25 UTC) Người dùng xác nhận gói mới chạy được V3.7 trên Windows thật → bản sửa `serve-frontend.mjs` đã được xác nhận trên Windows.
  Đăng nhập V3.7 + xem lịch sử (phần còn lại của S8): ⏸ chưa thấy dấu hiệu phía máy chủ (chỉ có lượt `read` theo chu kỳ của extension; số dòng không đổi).

### 16.3 S8 — V3.7 Connected đăng nhập và đọc lịch sử (Computer Use trên máy người dùng; Claude kiểm phía máy chủ 15:33 UTC)
- `auth.sessions`: phiên Auth mới lúc **15:29:32 UTC** (đăng nhập OTP thứ 2, từ V3.7) — tổng 2 phiên (extension + V3.7).
- Bộ đếm API đã xác thực: 15:29 (2 `read`), **15:30 (28 `read`)**, 15:31 (6 `read`) → V3.7 gọi `/v1/*` bằng JWT hợp lệ từ origin `http://127.0.0.1:8787`
  (CORS cho phép; nếu CORS chặn, trình duyệt không gửi được yêu cầu có header `authorization`, máy chủ không đếm).
- 15:30: **6 yêu cầu `write`**. V3.7 chỉ gửi yêu cầu ghi khi người dùng bấm nút; `eos.profiles.updated_at` = 15:30:14 → là `PATCH /v1/me`
  (nút "Lưu hồ sơ"). Không có đồng ý mới (`consent_records` vẫn 1), không thu hồi thiết bị, không xoá (`data_tombstones`/`privacy_requests` = 0).
- Số dòng dữ liệu học tập không đổi: phiên 2, sự kiện 7, kết quả 1.
- Hiển thị "Mock TOEIC Test A" trên trang lịch sử và Console không lỗi: ⏸ chờ báo cáo/ảnh chụp của Computer Use (máy chủ không thấy được giao diện).

### 16.4 S8 — vì sao Lịch sử V3.7 hiện 0 phiên / 0 kết quả (đã xác minh, đúng thiết kế)
Báo cáo của Computer Use: V3.7 "ĐÃ KẾT NỐI", không lỗi trên trang; 7 preflight `OPTIONS` (analytics daily/weekly/monthly/overview, sessions,
results, knowledge) đều 204, không lỗi CORS; Lịch sử 0 phiên / 0 kết quả kèm chú thích "Dữ liệu thử nghiệm không được tính"; lỗi Console chỉ
từ một extension khác của trình duyệt (không thuộc ENGLISH OS).

Claude đối chiếu mã đã deploy (`backend/.../routes.js`) và dữ liệu (chỉ đọc):
- `GET /v1/sessions` và `GET /v1/results` lọc `where ... and ($3 or not test_data)`; chỉ trả dữ liệu thử nghiệm khi có `?includeTestData=1`.
  `GET /v1/analytics/overview` trả `testDataExcluded: true`. Đây là hợp đồng có chủ đích (BACKEND_INTEGRATION_CONTRACT: testData không vào phân tích mặc định).
- V3.7 (`frontend/src/connected.js:213`) gọi `/v1/sessions?limit=20`, `/v1/results?limit=20` **không** có `includeTestData` và không có nút bật.
- Trên máy chủ: 2/2 phiên, 7/7 sự kiện, 1/1 kết quả đều `test_data = true` (§16) → truy vấn mặc định trả **0** — khớp đúng màn hình.
- → Kỳ vọng "thấy Mock TOEIC Test A" ở kịch bản S8 (§14.3) là **sai của Claude khi lập kịch bản**, không phải lỗi hệ thống.

Kết luận S8: ✅ V3.7 trên Windows thật: đăng nhập OTP, CORS `127.0.0.1:8787`, gọi 7 endpoint đọc bằng JWT hợp lệ, hiển thị trạng thái rỗng đúng
và loại dữ liệu thử nghiệm đúng hợp đồng. ⏸ Chưa kiểm V3.7 **hiển thị** một phiên/kết quả thật — sẽ kiểm ở E8 sau khi có dữ liệu STUDY4 thật (cần phê duyệt).
Ghi chú: Computer Use báo không bấm xoá/thu hồi/đăng xuất; 6 yêu cầu `write` lúc 15:30 + `profiles.updated_at` 15:30:14 cho thấy hồ sơ đã được lưu
(`PATCH /v1/me`, chỉ tên hiển thị/múi giờ) — người dùng kiểm lại tên hiển thị nếu cần.
- ✅ Người dùng **chấp nhận S8** (2026-12-17) với kết luận trên; hiển thị dữ liệu thật trên V3.7 chuyển sang E8.

### 16.5 S9 — dọn dẹp + xoá toàn bộ dữ liệu trên máy chủ (đã chạy thật, kiểm 15:38 UTC)
Người dùng tắt "Đưa cả lịch sử trên máy lên" và bấm "Xoá toàn bộ dữ liệu trên máy chủ" trong extension (giữ tài khoản).

| Kiểm tra | Kết quả |
|---|---|
| `eos.privacy_requests` | 1 dòng: `delete_all`, `completed`, 15:37:26 UTC, `affected` = sessions 2 · events 7 · results 1 · notes/knowledge/reviewItems 0 |
| Dữ liệu học tập | `learning_sessions` / `learning_events` / `exam_results` / ghi chú / kiến thức = **0**; `sync_batches` = 0, `sync_receipts` = 0 |
| Thế hệ dữ liệu | `profiles.data_generation` = 2, `data_cleared_at` = 15:37:26; thiết bị **đã xác nhận** thế hệ 2 lúc 15:37:32 (6 giây sau) |
| Không gửi lại dữ liệu cũ | 0 yêu cầu `sync` sau khi xoá; số dòng giữ 0 (generationCutoff chặn bản ghi tạo trước thời điểm xoá) |
| Giữ nguyên | `auth.users` 1, `profiles` 1, `devices` 1 (không thu hồi), đồng ý `remote_sync_activity` vẫn `granted` (sổ chỉ-thêm: 1 dòng) |
| `data_tombstones` | 0 — `delete_all` dùng thế hệ dữ liệu, không tạo bia mộ từng bản ghi (bia mộ chỉ cho xoá từng bản ghi) |

→ **Luồng xoá dữ liệu theo quyền riêng tư (EOS10) chạy thật đầu-cuối trên cloud**: extension → `POST /v1/privacy/delete-all` → giao dịch DB →
thiết bị xác nhận thế hệ mới → không đồng bộ lại dữ liệu đã xoá.

### 16.6 Tổng kết kiểm thử đầu-cuối bằng dữ liệu tổng hợp (S1–S9)
| Bước | Nội dung | Kết quả |
|---|---|---|
| S1–S4 | Cài v0.3.0 → cấu hình Cloud → OTP thật (Gmail SMTP) → hồ sơ + thiết bị + đồng ý hoạt động | ✅ |
| QA | v0.3.1 (QA-01, QA-02), cập nhật giữ ID + đăng nhập | ✅ |
| S5–S6 | Nhập JSON tổng hợp → đồng bộ 2/7/1, 0 từ chối, cờ test_data đúng | ✅ |
| S7 | Đồng bộ lại không tạo bản ghi, không gửi lô | ✅ |
| S8 | V3.7 trên Windows (sau khi sửa `serve-frontend.mjs`): OTP, CORS, 7 endpoint; lịch sử loại testData đúng hợp đồng | ✅ (chấp nhận) |
| S9 | Xoá toàn bộ dữ liệu máy chủ, giữ tài khoản, không đồng bộ lại | ✅ |

Phạm vi: môi trường **dev**, dữ liệu **tổng hợp**. Chưa: dữ liệu STUDY4 thật (E7), V3.7 hiển thị dữ liệu thật (E8), rút đồng ý (E9),
cập nhật/kiểm thử trên Chrome thật với đồng bộ kiến thức, cron dọn dẹp, production.

## 17. E7–E9 — kiểm thử với STUDY4 thật (phê duyệt 2026-12-17)

- Người dùng **phê duyệt** đồng bộ dữ liệu từ STUDY4 thật lên `english-os-dev` theo phạm vi E7–E9 (§16 cuối / tin nhắn), và yêu cầu
  **Claude Computer Use thao tác bài luyện trên STUDY4 thay người dùng** (người dùng không có thời gian).
- Claude đã nêu trước khi người dùng quyết định:
  - điều khoản STUDY4 (mục 4, 13.2(h)) hạn chế công cụ tự động;
  - dữ liệu khi đó là phiên STUDY4 thật trên tài khoản của người dùng nhưng **không phản ánh việc học của người dùng**.
- Cách ghi nhận trong báo cáo: "đã kiểm thử trên STUDY4 thật — thao tác bởi Computer Use", **không** gọi là dữ liệu học tập của người dùng.
- Giới hạn đặt ra: 1 bài luyện ngắn; "Thu thập dữ liệu kết quả (thử nghiệm)" giữ TẮT; không đồng bộ kiến thức; không đưa lịch sử cũ.
- Claude chỉ đếm/đọc cờ kỹ thuật phía máy chủ.

### 17.1 E7 — kết quả phía máy chủ (đã chạy thật, chỉ đọc; đếm lúc 15:52:54 UTC)

Bài luyện trên STUDY4 thật do **Computer Use thao tác** (không phải việc học của người dùng). Claude chỉ đọc số đếm và cờ kỹ thuật,
không đọc payload, đáp án hay nội dung đề.

| Hạng mục | Kết quả |
|---|---|
| `learning_sessions` | 2, cả hai `test_data=false`, tạo 15:48:08 và 15:48:55 (sau delete-all 15:37). EXAM `COMPLETED/submitted` (≈48,6 s); REVIEW `ENDED/tab_closed` (≈39,3 s) |
| `learning_events` | 12, cả 12 `test_data=false`, thời điểm client từ 15:47:17 đến 15:48:46. Loại: SESSION_STARTED 1, PAGE_ENTERED 2, QUESTION_ANSWERED 3, SUBMIT_INTENT 1, SUBMIT_DIALOG_OPENED 1, SUBMIT_NAVIGATION 1, EXAM_SUBMITTED 1, PAGE_LEFT 2 |
| `exam_results` | 1, `test_data=false`, `origin=submitted`, `mode_hint=PRACTICE`, có liên kết phiên; **`summary_status=not_collected`**, đúng vì "Thu thập dữ liệu kết quả (thử nghiệm)" tắt |
| `learning_time_intervals` | 4 |
| `sync_batches` | 8 lô (events 2/3/3/3/1, session 1/1, result 1) từ 15:47:26 đến 15:48:55; tổng 15 mục được chấp nhận, **0 trùng, 0 bị từ chối** |
| Dữ liệu kiến thức | `knowledge_entries`, `learning_notes`, `review_items` đều 0 |
| `profiles` / `devices` | data_generation 2 (không đổi); thiết bị `last_seen_at` 15:48:55 |

**Nhận xét:**
- Đồng bộ chạy **tự động gần thời gian thực** (lô đầu 15:47:26, khoảng 9 giây sau khi bắt đầu bài), không cần chờ "Đồng bộ ngay".
- `devices.extension_version` vẫn là `0.3.0`. Cột này chỉ được ghi trong `register_device` (insert), và thiết bị đăng ký khi còn chạy v0.3.0.
  Đây là **hạn chế đã biết**, không phải lỗi bản cập nhật. Đề xuất cập nhật phiên bản khi ingest được ghi lại cho sau Phase 5B; chưa sửa.

**Ngoài phạm vi E7 — thay đổi sổ đồng ý lúc 15:50–15:51** (7 lần ghi `write`, khớp 7 bản ghi mới):

| seq | Thời điểm (UTC) | Loại | Trạng thái |
|---|---|---|---|
| 2 | 15:50:05 | remote_sync_activity | revoked |
| 3 | 15:50:21 | remote_sync_activity | granted |
| 4 | 15:50:21 | remote_sync_knowledge | **granted** |
| 5 | 15:50:23 | remote_sync_activity | granted |
| 6 | 15:50:23 | remote_sync_knowledge | **granted** |
| 7 | 15:51:48 | remote_sync_knowledge | revoked |
| 8 | 15:51:50 | remote_sync_activity | revoked |

- Đồng bộ kiến thức đã được **cấp tạm khoảng 1,5 phút**, trái với giới hạn §17. Không có lô nào sau 15:48:55, và dữ liệu kiến thức vẫn bằng 0.
- Trạng thái cuối: **cả hai đồng ý đều đã thu hồi**.
- Chưa xác minh được ai hoặc thao tác nào gây ra các thay đổi này; đang chờ người dùng/Computer Use xác nhận.
- E9 (thu hồi rồi không còn lô mới) cần thêm **một lần thử "Đồng bộ ngay" sau thu hồi** để kết luận.

### 17.2 E8 + E9 — kiểm phía máy chủ (đã chạy thật, chỉ đọc; 15:57:52 UTC)

Người dùng báo "xong E8 và E9" nhưng chưa gửi kèm báo cáo của Computer Use. Phía máy chủ ghi nhận như sau:

| Hạng mục | So với 15:52:54 |
|---|---|
| Số dòng 14 bảng `eos` | **Không đổi** (sessions 2, events 12, results 1, batches 8, receipts 15, consent 8, knowledge 0) |
| `sync_batches` | Lô cuối vẫn là 15:48:55, **không có lô mới** sau khi thu hồi đồng ý lúc 15:51:50 |
| `consent_records` | Không có bản ghi mới (record_seq tối đa vẫn là 8, cả hai đồng ý đang ở trạng thái thu hồi) |
| `api_rate_counters` | Chỉ có `read` = 7 lúc 15:54 (khớp với V3.7 đọc Lịch sử ở E8); **0 `sync`, 0 `write`** sau 15:51 |
| `profiles.updated_at` / thiết bị | Không đổi (không bấm "Lưu hồ sơ"; thiết bị không bị thu hồi) |
| Phiên đăng nhập mới | 0 |

**Kết luận tạm:**
- E9 phía máy chủ **đạt**: sau khi thu hồi đồng ý, không có yêu cầu đồng bộ nào đến máy chủ.
- Máy chủ không phân biệt được hai trường hợp: extension chặn ngay tại máy khi bấm "Đồng bộ ngay", hay nút chưa được bấm.
  Cần thông báo hiển thị trên popup (bước 5) để kết luận phía client.
- E8: máy chủ chỉ xác nhận có lượt đọc lúc 15:54. Việc V3.7 hiển thị phiên thật cần báo cáo của Computer Use (bước 2).
- Vẫn chờ câu trả lời bước 0: ai đã đổi đồng ý lúc 15:50–15:51.

### 17.3 Báo cáo Computer Use (bản đã sửa, người dùng dán) và kết luận E7–E9

Nguồn: báo cáo Computer Use do người dùng dán vào phiên, 2026-12-17. Claude đối chiếu với số liệu máy chủ ở §17.1–17.2.

**Bước 0 — thay đổi sổ đồng ý lúc 15:50–15:51**
- Computer Use **không** đổi công tắc đồng ý nào.
- **Người dùng** xác nhận đã tự thực hiện các thay đổi sau:
  - seq 4 và seq 6 (bật "Đồng bộ ghi chú & kho kiến thức");
  - seq 7 và seq 8 (thu hồi cả hai đồng ý; đây chính là bước 4 của E9).
- Chưa được xác nhận riêng: seq 2, seq 3 và seq 5 (activity revoked rồi granted). Nhiều khả năng cũng là người dùng bật tắt trong Side Panel.
- Đây là thao tác của chính người dùng, nên không phải vi phạm giới hạn §17. Trong thời gian đồng bộ kiến thức bật, không có dữ liệu kiến thức nào lên máy chủ (0 dòng).

| Mục | Phía client (Computer Use) | Phía máy chủ (Claude, chỉ đọc) | Kết luận |
|---|---|---|---|
| **E7** | v0.3.1, đúng ID. Trước khi làm bài: activity BẬT; kiến thức, lịch sử và thu thập kết quả TẮT. Bài TOEIC Listening Part 1 miễn phí, khoảng 15:47–15:48. Side Panel ghi nhận 2 phiên; "Đồng bộ ngay" báo "Đã đồng bộ", 0 bản ghi chờ | 2 phiên, 12 sự kiện, 1 kết quả, tất cả `test_data=false`. 8 lô, 15 mục được chấp nhận, 0 bị từ chối. `summary_status=not_collected` | ✅ **Đạt** |
| **E8** | V3.7 Lịch sử lúc khoảng 15:54: 2 phiên (22:47 EXAM·COMPLETED, 22:48 REVIEW·ENDED); 1 kết quả submitted, điểm "—"; thời gian học 1 phút; kiến thức, câu ôn, ghi chú đều 0 | `read` = 7 lúc 15:54; 0 `write` (không bấm "Lưu hồ sơ") | ✅ **Đạt** |
| **E9** | Hai đồng ý đã TẮT. "Đồng bộ ngay" lúc khoảng 15:55–15:56: không có toast, trạng thái "Chỉ lưu trên thiết bị", đồng bộ gần nhất 22:51, chờ 0 | 0 `sync`, 0 `write` sau 15:51:50. Không có lô mới sau 15:48:55; sổ đồng ý không thêm bản ghi | ✅ **Đạt** |

**Ghi chú:**
- Báo cáo đầu tiên của Computer Use ghi "Đồng bộ hoạt động còn BẬT". Kết luận này đọc từ bản sao cục bộ cũ, và Computer Use đã rút lại.
- Đã kiểm tĩnh đường dừng `no_consent` trong mã nguồn:
  - `cloudSync.js:376` trả `{state:'local_only', reason:'no_consent'}` khi cả hai đồng ý tắt;
  - `syncPolicy.js:48` chặn theo từng phạm vi.
  
  Điều này khớp với việc máy chủ không nhận yêu cầu nào.
- Điểm "—" và `not_collected` là đúng thiết kế: khi chưa thu thập kết quả thì giữ giá trị chưa biết, không quy về 0.

**Phạm vi khẳng định:** Đây là một bài luyện ngắn **trên STUDY4 thật, do Computer Use thao tác** thay người dùng. Dữ liệu này không phản ánh việc học thật.
Kết quả cho thấy chuỗi thu thập → đồng bộ → đọc V3.7 → thu hồi đồng ý hoạt động trên môi trường **dev**. Kết quả **không** chứng minh sẵn sàng production.

**Còn lại:**
- **E10:** người dùng thu hồi PAT deploy trên Dashboard; sau đó Claude chạy `remote-deploy.mjs check` và mong đợi nhận 401.
- Đề xuất, chờ người dùng quyết:
  - xoá toàn bộ dữ liệu E7 (không phải việc học thật);
  - tắt "Allow new users to sign up";
  - ghi `extension_version` khi ingest (để sau Phase 5B).

### 17.4 E10 — thu hồi PAT deploy (đã chạy thật)

**Thao tác trên Dashboard** (Computer Use thực hiện, có phê duyệt của người dùng; giờ do Computer Use báo):
- 16:04:14 UTC: thu hồi PAT `english-os-phase5-deploy`, token dùng để deploy. Chỉ ghi tiền tố/hậu tố, không ghi giá trị.
- 16:04:31 UTC: thu hồi thêm một PAT trùng tên, chưa từng dùng.
- Danh sách Access Tokens còn **0** token.

**Claude kiểm tra** (đã chạy thật, khoảng 16:04:5x UTC):

| Kiểm tra | Kết quả |
|---|---|
| `node backend/scripts/remote-deploy.mjs check` | ✖ `GET /v1/projects/jtcpsngwjogwugbesmiu → HTTP 401: JWT could not be decoded`, **đúng như mong đợi** |
| `GET /v1/projects/{ref}` qua proxy | 401 |
| `GET …/functions/v1/eos-api/health` (công khai, không cần PAT) | 200 `status: ok` |
| `GET …/eos-api/health?deep=1` | 200 `database: ok`; backend vẫn chạy, chỉ quyền quản trị bị cắt |

**Hệ quả:**
- Phiên Claude Cloud **không còn** quyền Management API, kể cả truy vấn chỉ-đọc.
- Muốn deploy hoặc kiểm tra lại thì người dùng tạo PAT mới và lưu qua biểu mẫu network secret của môi trường. Không dán PAT vào chat.
- Network secret cũ cho `api.supabase.com` vẫn nằm trong môi trường `english-os` nhưng đã vô hiệu. Người dùng có thể xoá nó trong cài đặt môi trường.

**Chưa làm, chờ người dùng quyết:**
- xoá dữ liệu bài E7;
- tắt "Allow new users to sign up" → *đã tắt 2026-12-26 (§19.1)*;
- ghi `extension_version` khi ingest (để sau Phase 5B).

Nếu người dùng xoá dữ liệu E7 bằng V3.7 hoặc extension, Claude **không** xác minh được phía máy chủ khi chưa có PAT mới.

## 18. Đóng Phase 5B (WP0 của Phase 6, 2026-12-18)

Phạm vi WP0 do PO cho phép: chỉ tài liệu và đóng gói. **Không** thao tác cloud, không xoá dữ liệu, không đổi secret, signup, consent, cron hay manifest; không merge PR; không yêu cầu PAT.

### 18.1 Trạng thái cuối
- PO chấp nhận Phase 5B trong phạm vi **Development** tại `f145047`.
- Dự án `english-os-dev` (eu-west-1, gói Free): 10/10 migration; `eos-api` v1 ACTIVE với 4 secret; Auth OTP qua Gmail SMTP.
- Kiểm thử đã chạy thật trên dev: S1–S9 (dữ liệu tổng hợp), E7–E9 (1 bài luyện STUDY4 thật do Computer Use thao tác), E10 (thu hồi PAT).
- Trạng thái dữ liệu khi đóng (theo lần đếm cuối 15:57:52 UTC, §17.2 — sau đó Claude không còn quyền đọc): dữ liệu bài E7 **vẫn còn** trên dev; cả hai đồng ý đồng bộ **đang thu hồi**; `devices.extension_version` vẫn ghi `0.3.0`.

### 18.2 Gói phát hành cuối (C12)
- Tạo từ commit `f145047` bằng `git archive` → mỗi người có repo đều tái tạo được đúng từng byte. Danh sách, kích thước và SHA-256 ở `release/phase5b/SHA256SUMS.txt` và `release/phase5b/PHASE5B_RELEASE_MANIFEST.json`; cách kiểm ở `release/phase5b/README.md`.
- Gói `lac-copilot` v0.3.1 giữ nguyên (mã extension không đổi sau commit `143db49` — đã kiểm bằng `git diff`).

### 18.3 Việc tồn
Toàn bộ chuyển sang `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md` (nhánh `feature/phase6a-discovery`), có phân loại: đã làm trong WP0 / trì hoãn có chủ đích / chờ phê duyệt của PO.

## 19. Bổ sung sau khi đóng: E5, và bằng chứng E8–E10 (2026-12-26)

Nguồn: báo cáo thao tác Dashboard do người dùng gửi vào phiên. Phần Claude tự kiểm được ghi riêng.

### 19.1 E5 — tắt đăng ký mới

| Hạng mục | Nội dung | Mức bằng chứng |
|---|---|---|
| Thao tác | Tắt "Allow new users to sign up" trên `english-os-dev`, khoảng 17:32 UTC 2026-12-26 (00:32 ngày 27/12 giờ VN), theo phê duyệt của người dùng | Dashboard, người dùng báo |
| Kết quả | Dashboard báo "Successfully updated settings"; tải lại trang vẫn TẮT | Dashboard, người dùng báo |
| Cài đặt Auth khác | Không đổi | Người dùng báo |
| `check` → `disable_signup=true` (tiêu chí ở §11) | **Chưa kiểm** — Management API trả 401 vì không còn PAT | — |
| Email lạ bị từ chối | **Chưa kiểm** | — |
| Tài khoản hiện có đăng nhập lại bằng OTP | **Chưa kiểm** | — |

→ E5 **đã thực hiện, xác nhận ở mức Dashboard**; Claude chưa kiểm độc lập.

Extension (`authClient.js`) và V3.7 (`connected.js`) đều gửi `create_user: true` khi xin OTP (kiểm tĩnh). Dự kiến tài khoản đã có vẫn nhận OTP,
còn email mới bị từ chối; cần một lần đăng nhập thật để xác nhận. Nếu tài khoản hiện có không đăng nhập được thì bật lại cài đặt này.

### 19.2 E10 — 401 là do thu hồi hay do hết hạn?

Hai PAT có hạn đến 2026-12-18 (người dùng báo), nên 401 nhận được **sau** hạn đó không phân biệt được thu hồi với hết hạn.
`check` đã chạy ngay trong tối 17/12, **trước** hạn:

| Thời điểm (UTC) | Sự kiện | Nguồn |
|---|---|---|
| 2026-12-17 15:57:52 | PAT deploy còn dùng được: truy vấn chỉ đọc thành công | Claude chạy thật (§17.2) |
| 2026-12-17 16:04:14 | Thu hồi PAT deploy | Dashboard |
| 2026-12-17 16:04:31 | Thu hồi PAT trùng tên, chưa từng dùng; Access Tokens còn 0 token | Dashboard |
| 2026-12-17 16:04:55 | `remote-deploy.mjs check` → 401 `JWT could not be decoded` | Claude chạy thật (§17.4) |
| 2026-12-26 17:28:53 | `check` → 401 `Invalid access token`; `/health?deep=1` → 200 `database: ok` | Claude chạy thật; **không** dùng làm bằng chứng thu hồi (đã quá hạn PAT) |

→ E10 **đạt**: quyền truy cập mất trong khoảng 7 phút có thao tác thu hồi, khi PAT chưa hết hạn, và khớp với danh sách 0 token trên Dashboard.

**Giới hạn:**
- 401 chỉ nói về PAT lưu trong môi trường cloud. PAT thứ hai chỉ có bằng chứng Dashboard.
- Hai lần 401 có thông báo khác nhau; chưa xác định nguyên nhân. Bằng chứng trực tiếp cho việc thu hồi là Dashboard, 401 là bằng chứng hỗ trợ.

### 19.3 Kết quả E1–E10

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| E1–E4 | ✅ Đạt | Thực hiện qua S1–S4 (§15–16) |
| E5 | ✅ Đã tắt 2026-12-26; ⏸ chưa kiểm độc lập, chưa thử đăng nhập lại | §19.1 |
| E6 | ✅ Đạt | Sổ đồng ý phía máy chủ (§15–17) |
| E7 | ✅ Đạt — 1 bài luyện STUDY4 thật do Computer Use thao tác | §17.1, §17.3 |
| E8 | ✅ Đạt — V3.7 hiển thị 2 phiên, 1 kết quả; máy chủ `read` = 7, `write` = 0 | §17.2, §17.3 |
| E9 | ✅ Đạt — sau khi thu hồi hai đồng ý lúc 15:51:50: 0 `sync`, 0 `write`, không có lô mới | §17.2, §17.3 |
| E10 | ✅ Đạt — thu hồi và nhận 401 trước khi PAT hết hạn | §17.4, §19.2 |

E8 và E9 không có dữ liệu mới so với 2026-12-17; bảng trên chỉ tổng hợp lại kết quả đã ghi.

**Còn mở:** thử đăng nhập lại sau E5; xoá dữ liệu bài E7; ghi `extension_version` khi ingest. Mục C11 trong `PHASE5B_CLOSEOUT_CHECKLIST.md`
(nhánh Phase 6) vẫn ghi "chưa đổi", cần cập nhật theo §19.1.
