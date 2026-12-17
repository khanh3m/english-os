# SUPABASE SETUP GUIDE — dự án dev `english-os-dev` (eu-west-1, Ireland)

> **Trạng thái:** hướng dẫn **chưa được thực hiện** trên cloud.
> - Trong Phase 5 chưa có thao tác nào lên `english-os-dev`: không migration, không deploy, không đặt secret, không tạo cron.
> - Mọi bước ghi "⛔ cần phê duyệt" chỉ được làm khi người dùng phê duyệt rõ ràng.
> - Không bước nào yêu cầu dán bí mật vào khung chat.

## 0. Nguyên tắc

- **Không đổi region**, không tạo dự án thứ hai, không nâng gói, không tạo hạ tầng production.
- Đăng nhập Claude và Supabase bằng cùng một email **không** cấp cho Claude quyền vào Supabase. Quyền chỉ có qua một trong hai cách ở §2.
- **Không bao giờ commit:**
  - personal access token (PAT), mật khẩu database, secret API key / service-role key, JWT secret;
  - chuỗi kết nối có mật khẩu;
  - dữ liệu học tập thật.
- **Không bao giờ chạy lệnh reset** trên dự án remote. Không tải dữ liệu tổng hợp (seed) lên remote khi chưa có kế hoạch test được duyệt.

## 1. Thông tin cần biết (không phải bí mật)

| Thông tin | Lấy ở đâu | Bí mật? |
|---|---|---|
| Project ref (vd `abcdefghijklmnopqrst`) | Dashboard → Project Settings → General | không |
| Project URL `https://<ref>.supabase.co` | Dashboard → Connect | không |
| Publishable key (hoặc anon key kiểu cũ) | Dashboard → Project Settings → API Keys | **không** (được thiết kế để nằm ở client; mọi bảo vệ nằm ở RLS và hàm DB) |
| Host Supavisor transaction pooler (cổng 6543) | Dashboard → Connect → Transaction pooler | không |
| ID extension `chrome-extension://<id>` | `chrome://extensions` (bật Developer mode) | không |

Có thể gửi project ref và URL trong chat. **Không** gửi mật khẩu, PAT, secret key hay chuỗi kết nối có mật khẩu.

## 2. Hai cách cho phép làm việc với dự án

### Cách A — người dùng tự chạy trên máy của mình (khuyến nghị cho mọi bước có bí mật)

1. Cài Supabase CLI theo hướng dẫn chính thức.
2. Chạy `supabase login`. CLI mở trình duyệt; token được lưu trên máy người dùng.
3. Tại thư mục `backend/`, chạy `supabase link --project-ref <ref>`. CLI hỏi mật khẩu database: nhập vào terminal, không dán vào chat.
4. Làm theo `REMOTE_MIGRATION_PLAN.md` và §5–§8 dưới đây.

### Cách B — để phiên Claude (cloud) gọi Management API qua HTTPS, khoá do proxy gắn

1. Mạng của môi trường hiện chặn `api.supabase.com` và `*.supabase.co`.
2. Khi được yêu cầu, Claude mở một **form lưu khoá an toàn** cho host `api.supabase.com`. Người dùng dán PAT **vào form**, không vào chat.
   - PAT được lưu ở môi trường cloud; proxy tự gắn vào request.
   - Claude **không bao giờ thấy giá trị** của PAT.
3. Để gọi Edge Function đã deploy, cần mở thêm host `<ref>.supabase.co`. Claude sẽ đề xuất, người dùng duyệt trên thẻ xác nhận.
4. ⚠️ PAT có quyền trên **mọi** dự án của tài khoản. Phiên này **chưa xác minh** được Supabase có PAT giới hạn theo dự án hay không.
   - Nên tạo PAT riêng, đặt tên rõ (vd `english-os-dev-phase5`), có hạn ngắn.
   - Thu hồi PAT ngay sau khi xong.
5. Kết nối Postgres trực tiếp (cổng 5432/6543) **không** đi qua được proxy HTTPS của môi trường này. Các bước cần mật khẩu DB (§4) do người dùng tự làm.

## 3. Cấu hình Auth (Dashboard → Authentication)

1. **Email provider:** bật Email. Đăng nhập bằng **OTP 6 số**, không mật khẩu.
   - Đặt **Email OTP Length = 6**. Dự án mới có thể mặc định 8 (đã gặp ở `english-os-dev`), trong khi extension v0.3.0 và V3.7 chỉ nhận 6 chữ số.
2. **Template email:** OTP chỉ được gửi khi template có `{{ .Token }}`. Theo tài liệu chính thức, cần sửa **cả hai** template:
   - **Magic link or OTP:** thêm `<p>Mã đăng nhập ENGLISH OS: {{ .Token }}</p>`.
   - **Confirm sign up:** thêm cùng dòng đó, vì người dùng mới nhận template này.
3. **SMTP:** SMTP có sẵn chỉ gửi **2 email/giờ** (mọi gói).
   - Đủ cho 1 người thử nghiệm, nhưng sẽ chặn khi đăng nhập nhiều thiết bị trong cùng một giờ.
   - SMTP riêng là quyết định của người dùng: chưa chọn nhà cung cấp; nhà cung cấp trả phí cần phê duyệt.
4. **Đăng ký mới:** sau khi tài khoản của người dùng đã được tạo, nên **tắt "Allow new users to sign up"**. Khi đó người lạ có publishable key cũng không tạo được tài khoản để ghi dữ liệu.
5. **JWT signing keys:**
   - Dùng khoá bất đối xứng (ES256, khuyến nghị trong tài liệu). Backend xác minh qua `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`.
   - Nếu dự án vẫn dùng khoá HS256 cũ, cần **chuyển sang khoá bất đối xứng** (Dashboard → Project Settings → JWT Keys). Không cấp JWT secret cho backend.
6. **Anonymous sign-ins:** để **tắt**. Backend cũng từ chối token có `is_anonymous = true`.
7. **Redirect URLs:** không cần, vì OTP không chuyển hướng.

## 4. Vai trò database `eos_api` (⛔ cần phê duyệt — người dùng tự chạy, vì có mật khẩu)

1. Migration `20261217000100_phase5_backend_support.sql` tạo `eos_api` với thuộc tính `NOLOGIN NOINHERIT`, chỉ là thành viên `authenticated`, và không có mật khẩu.
2. Sau khi migration đã áp, người dùng mở **SQL Editor**, tự sinh mật khẩu mạnh (≥ 32 ký tự ngẫu nhiên, vd bằng trình quản lý mật khẩu), rồi chạy:
   ```sql
   alter role eos_api with login password '<MẬT KHẨU TỰ SINH — không dán vào chat, không commit>';
   ```
3. Kiểm tra (an toàn để chia sẻ kết quả):
   ```sql
   select rolname, rolcanlogin, rolinherit, rolsuper, rolbypassrls from pg_roles where rolname = 'eos_api';
   -- kỳ vọng: eos_api | t | f | f | f
   ```
4. Chuỗi kết nối (transaction pooler) có dạng:
   - `postgresql://eos_api.<ref>:<mật khẩu>@<host pooler>:6543/postgres?sslmode=require`
   - Với Supavisor, tên người dùng của vai trò tự tạo có dạng `<vai trò>.<ref>`. Host pooler lấy ở Dashboard → Connect.
   - Chuỗi này **chỉ** được đặt làm secret của Edge Function (§6).
5. **TLS tới pooler — ghim CA của Supabase (Phase 5B, đã kiểm bằng test TLS1–TLS3):**
   - Với driver `pg` 8.x, `sslmode=require` nghĩa là xác minh chứng chỉ bằng kho CA **hệ thống**.
   - Chứng chỉ của Supabase do CA riêng của Supabase cấp, nên kết nối sẽ bị từ chối (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`).
   - Cách đúng: tải chứng chỉ CA ở Dashboard → Database → Settings → **SSL Configuration → Download certificate**, rồi đặt nội dung PEM làm secret `EOS_DB_CA_CERT` (§6).
   - Khi có `EOS_DB_CA_CERT`, backend bỏ mọi tham số TLS trong URL và xác minh cả chứng chỉ lẫn tên máy theo CA ghim (tương đương `verify-full`).
   - **Không** dùng `sslmode=no-verify` hay `uselibpqcompat=true&sslmode=require`: hai cách này mã hoá nhưng không xác minh máy chủ.

## 5. Migration database

Xem `REMOTE_MIGRATION_PLAN.md`: xác minh dự án, xem nội dung hiện có, chạy thử, phê duyệt, áp, kiểm tra sau. ⛔ cần phê duyệt.

## 6. Secret và biến của Edge Function `eos-api` (⛔ cần phê duyệt)

Đặt ở Dashboard → Edge Functions → Secrets (hoặc `supabase secrets set` trên máy người dùng):

| Tên | Giá trị | Bí mật? |
|---|---|---|
| `EOS_DB_URL` | chuỗi kết nối §4 | **có** — người dùng tự nhập |
| `EOS_DB_CA_CERT` | nội dung file CA tải ở §4.5 (PEM, nhiều dòng; cũng chấp nhận một dòng với `\n`) | không (chứng chỉ công khai) |
| `EOS_ALLOWED_ORIGINS` | `chrome-extension://<id>,http://127.0.0.1:8787,http://localhost:8787` (trang V3.7 mở ở `127.0.0.1`) | không |
| `EOS_ENABLE_ACCOUNT_DELETION` | `0` (mặc định). Đặt `1` chỉ khi muốn bật xoá tài khoản Auth từ API | không |
| `EOS_RATE_*` (tuỳ chọn) | ghi đè giới hạn mặc định (`BACKEND_ARCHITECTURE.md` §7) | không |

Ghi chú:
- `SUPABASE_URL` và khoá service-role do nền tảng cung cấp sẵn; tiền tố `SUPABASE_` là tiền tố dành riêng.
  - Backend chỉ dùng khoá service-role cho bước xoá người dùng Auth, và chỉ khi `EOS_ENABLE_ACCOUNT_DELETION=1`.
  - Tên biến chính xác trên nền tảng phải được xác minh khi deploy.
- **Không** dùng `SUPABASE_DB_URL` cho backend: biến này kết nối bằng vai trò có quyền rộng. Backend dùng `EOS_DB_URL` (vai trò `eos_api` tối thiểu).

## 7. Deploy Edge Function (⛔ cần phê duyệt)

```bash
cd backend
supabase functions deploy eos-api --project-ref <ref> --no-verify-jwt
```

Trong Claude Code Cloud (Phase 5B) dùng công cụ có kiểm tra trước và sau:
- `NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs check`: chỉ đọc.
- `... deploy --confirm <ref>`: chạy Supabase CLI với `--use-api --no-verify-jwt`, sau đó smoke.
- `... smoke`: chỉ đọc.

**Quyền PAT tối thiểu cho deploy:**
- Project: read
- Edge Functions: read + write
- Edge Function secrets: read (chỉ để kiểm TÊN secret)
- Database: read
- Auth config: read
- Data API config: read

Không cần quyền ghi secret, ghi database, ghi Auth hay đọc API key.

- `--no-verify-jwt` là **chủ ý**: `/health` phải công khai. Mọi route `/v1/*` tự xác minh JWT bằng JWKS (ADR-0002 §2). `config.toml` cũng đặt `verify_jwt = false`.
- Kiểm tra sau deploy:
  ```bash
  curl -s https://<ref>.supabase.co/functions/v1/eos-api/health
  ```
  Kỳ vọng `{"status":"ok",…}`.
- Gọi `/v1/me` không có token phải trả 401.

## 8. Cấu hình extension và trang v3.7

- **Extension** (side panel → Cài đặt → Đồng bộ đám mây):
  - nhập Project URL và publishable key;
  - extension xin quyền host **chỉ** cho `https://<ref>.supabase.co/*` (optional host permission, có hộp thoại của Chrome);
  - đồng bộ vẫn **tắt** cho tới khi người dùng đăng nhập **và** bật từng loại đồng ý.
- **Trang `english-os-v3.7-connected-lac.html`:**
  - chạy bằng `node backend/scripts/serve-frontend.mjs` (http://localhost:8787), không mở bằng `file://`;
  - nhập cùng URL và publishable key ở phần "Kết nối".

## 9. Lịch dọn dẹp (⛔ cần phê duyệt — Supabase Cron dùng pg_cron)

```sql
select cron.schedule('eos-maintenance-daily', '17 3 * * *', $$select eos.run_maintenance(now())$$);
-- xem lịch sử: select * from cron.job_run_details order by start_time desc limit 10;
-- gỡ: select cron.unschedule('eos-maintenance-daily');
```

- Job chạy với quyền của người tạo, nên phải tạo bằng vai trò được phép gọi `eos.run_maintenance` (chỉ `service_role`/chủ sở hữu).
- Cách cấp quyền phù hợp trên cloud cần xác minh khi thực hiện.
- Cục bộ: đã kiểm bằng test pgTAP 060 (nhóm K) và `backend/tests`.

## 10. Thu hồi và dọn dẹp sau thử nghiệm

1. Thu hồi PAT (Account → Access Tokens).
2. Đổi mật khẩu `eos_api` nếu nghi bị lộ (`alter role eos_api with password …`), rồi cập nhật secret `EOS_DB_URL`.
3. Xoá dữ liệu thử nghiệm bằng API xoá của chính người dùng (`/v1/privacy/delete-all`). **Không** reset database.
