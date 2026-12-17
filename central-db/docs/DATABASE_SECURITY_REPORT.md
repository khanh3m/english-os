# DATABASE SECURITY REPORT — ENGLISH OS Central Database v0.1.0

Phạm vi: schema `eos` sau 9 migration, kiểm thử trên `supabase/postgres:17.12.0.006` (cục bộ, dữ liệu tổng hợp). Đây **không** phải đánh giá
bảo mật của một hệ thống production (chưa có backend, chưa triển khai).

## 1. Mô hình mối đe doạ (rút gọn)

| Mối đe doạ | Biện pháp | Bằng chứng |
|---|---|---|
| Người dùng đọc/ghi dữ liệu của người khác | RLS mọi bảng (own); không grant ghi; ghi chỉ qua hàm dùng `auth.uid()`; khoá chính bắt đầu bằng `user_id` | `020_rls_ownership` (42 test) |
| Client giả mạo `user_id` trong payload | Không có trường user trong hợp đồng; khoá chứa "userid" bị cấm; `user_id` = `auth.uid()` | 020 #1–2; contract test |
| Người chưa xác thực truy cập | anon không có USAGE schema, không quyền bảng/hàm | 010 #8–10, 020 #37–39 |
| Rò rỉ qua view | 100% view `security_invoker = true` | 010 #6, 020 #22 |
| Leo thang qua SECURITY DEFINER | `search_path = ''`, tên đầy đủ, kiểm `auth.uid()`/thiết bị/đồng ý tường minh, EXECUTE thu hồi khỏi PUBLIC/anon, hàm nội bộ thu hồi khỏi authenticated | 010 #7–8, RLS_POLICY_MATRIX §3 |
| PUBLIC mặc định có EXECUTE trên hàm mới | Phát hiện trong quá trình làm (BUG-1): `ALTER DEFAULT PRIVILEGES … IN SCHEMA` không thu hồi được quyền mặc định toàn cục → sửa bằng REVOKE/GRANT tường minh + `revoke execute on all functions in schema eos from public, anon` ở migration cuối | 010 #8 (0 hàm anon thực thi được) |
| Ghi đè dữ liệu bằng event trùng khác nội dung | `content_hash`; `event_conflict` không ghi đè, không trả nội dung đã lưu | idempotency C4 |
| Tái tạo dữ liệu đã xoá bằng retry/thiết bị cũ | Bia mộ + `data_generation` | 050 #17–20, #26 |
| Thu thập dữ liệu nhạy cảm (mật khẩu, cookie, token, đáp án, transcript, HTML, email, SĐT…) | Danh sách khoá cấm áp ở mọi tầng JSON; payload/khoá/độ sâu/kích thước giới hạn | contract test (10 ca lồng nhau) |
| Payload quá lớn / DoS đơn giản | Event ≤ 64 KB, payload ≤ 32 KB, lô ≤ 50 / 1 MiB, ≤ 20 thiết bị hoạt động / người dùng, JSONB có CHECK kích thước | D3, contract test |
| Prototype pollution khi dữ liệu quay lại JS | Khoá `__proto__`, `constructor`, `prototype` bị cấm | danh sách khoá cấm |
| Lộ khoá service-role | Không có khoá nào trong repo; `.env` bị `.gitignore`; `.env.example` chỉ chứa URL cục bộ; extension không đổi permission/CSP và không biết backend | rà soát repo (mục 4) |
| Lộ định danh STUDY4 | Không lưu tài khoản STUDY4; chỉ lưu id nội dung công khai (testId/resultId/qid) dạng chuỗi | DATA_CONTRACT_MAPPING |

## 2. Danh tính và thiết bị

- Danh tính ENGLISH OS = `auth.users.id` (Supabase Auth). Hồ sơ không có email/SĐT (email, nếu có, nằm trong `auth.users` do Supabase Auth quản lý).
- Thiết bị: UUID do **máy chủ** sinh khi đăng ký; nhãn ≤ 60 ký tự do người dùng đặt; không serial, MAC, fingerprint, user-agent. Thu hồi được.
- `tabId` không bao giờ rời thiết bị (không lưu).
- Không có UI đăng nhập/OAuth ở Phase 4.

## 3. Vai trò

| Vai trò | Dùng ở đâu | Ghi chú |
|---|---|---|
| `anon` | Không dùng với eos | Không có quyền gì |
| `authenticated` | Backend Phase 5 thay mặt người dùng (JWT đã xác thực) | Chỉ SELECT dòng của mình + gọi hàm API |
| `service_role` | Chỉ tác vụ bảo trì phía máy chủ (dọn biên nhận, sao lưu) | BYPASSRLS — **không bao giờ** đưa vào trình duyệt/extension |
| `postgres` | Owner migration/hàm | Không dùng cho truy vấn ứng dụng |

## 4. Rà soát bí mật trong repo (Phase 4)

`grep -rniE "service_role_key|sk_live|eyJhbGciOi|password\s*=|secret\s*=" central-db` — không có khoá/token thật. Mật khẩu `postgres` chỉ là mặc định của
container cục bộ trong `.env.example`/tài liệu. `supabase/config.jsonc` chỉ dùng tham chiếu `env(...)` cho bí mật. Không commit `.env`, dump, bản xuất cá nhân.

## 5. Đã kiểm thử / chưa kiểm thử

| Hạng mục | Trạng thái |
|---|---|
| RLS A/B/anon/service_role trên mọi loại thực thể + view | **Đã kiểm thử** (pgTAP, PG 17.12 image Supabase) |
| Quyền hàm, search_path, security_invoker | **Đã kiểm thử** (truy vấn catalog trong pgTAP) |
| JWT thật do GoTrue phát hành qua PostgREST | **Chưa kiểm thử** — GoTrue/PostgREST không chạy được trong môi trường này; test mô phỏng bằng `request.jwt.claim(s)` + `SET ROLE` như PostgREST làm |
| Giới hạn tốc độ (rate limiting) | **Chưa có** — thuộc backend Phase 5 |
| Kiểm thử xâm nhập độc lập | **Chưa làm** |
| Mã hoá at-rest / backup production | Ngoài phạm vi (phụ thuộc nhà cung cấp hạ tầng) |
