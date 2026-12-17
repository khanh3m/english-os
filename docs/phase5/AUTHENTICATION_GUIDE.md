# Hướng dẫn xác thực — ENGLISH OS Phase 5

> Trạng thái: luồng OTP + JWT đã kiểm thử trên stack CỤC BỘ (GoTrue thật + SMTP giả, test `auth.test.js`, EXT1–EXT5, FE2).
> **Chưa** cấu hình trên Supabase cloud. Cấu hình cloud: `SUPABASE_SETUP_GUIDE.md` §3 (cần người dùng tự làm và phê duyệt).

## 1. Danh tính

- Danh tính duy nhất = `auth.uid()` của **Supabase Auth** (claim `sub`). Máy chủ không bao giờ tin `user_id` trong payload.
- **Không** dùng tài khoản/email/userId/cookie/token của STUDY4 — extension không đọc chúng.
- Đăng nhập Claude hay Supabase Dashboard bằng cùng email **không** cấp quyền gì cho ENGLISH OS; tài khoản ENGLISH OS là người dùng riêng trong
  Supabase Auth của dự án `english-os-dev`.

## 2. Luồng đăng nhập: email OTP 6 số (không mật khẩu, không redirect)

```
Extension / trang V3.7                    Supabase Auth (GoTrue)                   eos-api
  POST /auth/v1/otp {email, create_user}  → gửi email chứa {{ .Token }}
  POST /auth/v1/verify {type:email, email, token} → {access_token, refresh_token, expires_at, user}
  POST /v1/devices {label, extensionVersion, schemaVersion}  (Authorization: Bearer access_token) → {deviceId}
```

- Không cần `chrome.identity`, không cần redirect URL, không nhúng mật khẩu.
- Template email trên cloud phải chứa `{{ .Token }}` (mặc định Supabase gửi magic link) — `SUPABASE_SETUP_GUIDE.md` §3.
- Đăng nhập tài khoản mới khi đang có phiên → phiên cũ được đăng xuất **trước**; hàng đợi của tài khoản cũ không được gửi sang tài khoản mới.

## 3. Lưu và làm mới token

| | Extension v0.3.0 | Trang V3.7 |
|---|---|---|
| Nơi lưu token | IndexedDB `lac-auth` (chỉ service worker đọc) — **không** `chrome.storage`, **không** URL | `sessionStorage` `eosc_session` (mất khi đóng tab) |
| Cấu hình lưu | URL dự án + khoá publishable | `localStorage` `eosc_config`: chỉ URL + khoá publishable |
| Làm mới | single-flight, khi còn < 60 s; nhiều lời gọi đồng thời dùng chung một lần refresh | single-flight |
| Refresh lỗi 4xx | xoá phiên, đặt `reauthRequired` → trạng thái "Cần đăng nhập lại" | xoá phiên |
| Refresh trả user khác | `account_mismatch` → đăng xuất để an toàn | — |
| Log | không bao giờ log token; thông điệp lỗi không chứa token | như extension |

Khoá bị từ chối khi cấu hình: khoá bắt đầu `sb_secret_`, JWT có `role` khác `anon` (khoá service-role cũ), chuỗi không đúng định dạng.
URL chỉ chấp nhận `https://<ref>.supabase.co` hoặc stack thử nghiệm `http://127.0.0.1:54321` / `http://localhost:54321`.

## 4. Xác minh JWT ở backend (`eos-api`)

- Thuật toán bất đối xứng `ES256`/`RS256` qua JWKS `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (jose `createRemoteJWKSet`, cache trong isolate).
- `HS256` chỉ khi đặt `EOS_JWT_HS256_SECRET` (dự án cũ) — mặc định **tắt**.
- Kiểm: chữ ký, `iss = ${SUPABASE_URL}/auth/v1`, `aud = authenticated`, `role = authenticated`, `sub` là UUID, `exp`, `iat` (dung sai 30 s);
  từ chối `is_anonymous = true`.
- Mỗi request: `BEGIN; SET LOCAL ROLE authenticated; set_config('request.jwt.claims', …)` → RLS và hàm `SECURITY DEFINER` dùng `auth.uid()`.
- Token chỉ nhận qua header `Authorization: Bearer`; token trong query string không được chấp nhận.

## 5. Đăng xuất

1. Dừng đồng bộ, đóng cửa sổ đồng ý của tài khoản.
2. Gọi `POST /auth/v1/logout` (nỗ lực tốt nhất — lỗi mạng vẫn xoá token cục bộ).
3. Xoá phiên/token trên máy. **Giữ** dữ liệu học tập cục bộ và hàng đợi (không gửi cho tài khoản khác).

Giới hạn: access token đã phát hành vẫn hợp lệ về mặt mật mã tới khi hết hạn (mặc định 1 giờ) — đặc tính của JWT không trạng thái
(`KNOWN_LIMITATIONS.md`). Token không còn trên máy sau khi đăng xuất.

## 6. Thiết bị

- `deviceId` là UUID do **máy chủ** cấp (`eos.register_device`). Không dùng serial, MAC, fingerprint trình duyệt.
- Nhãn do người dùng đặt (1–60 ký tự, không ký tự điều khiển, không `<` `>`).
- Tối đa 20 thiết bị đang hoạt động; vượt → `too_many_devices` (người dùng thu hồi thiết bị cũ).
- Thiết bị bị thu hồi → `device_revoked`: extension dừng đồng bộ, giữ dữ liệu, **không retry**.

## 7. Kiểm thử

| Test | Nội dung |
|---|---|
| `auth.test.js` AU1–AU8 | OTP thật → ES256 được chấp nhận; thiếu/rác token; hết hạn, sai iss/aud/role/sub, ẩn danh; khoá khác cùng kid, HS256/none bị từ chối; token trong URL bị từ chối; refresh xoay vòng; đăng xuất thu hồi refresh token; log không chứa token/email/sub |
| `cloudSync.test.js` | refresh single-flight, refresh bị từ chối → cần đăng nhập lại; đăng xuất giữ dữ liệu; chuyển tài khoản; thiết bị bị thu hồi; từ chối khoá bí mật/service-role và địa chỉ lạ |
| EXT5 | chuyển tài khoản trên cùng extension: dữ liệu A không sang B |
| FE2 | đăng nhập OTP trên trang V3.7; token không ở localStorage/URL |
