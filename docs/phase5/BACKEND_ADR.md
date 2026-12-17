# BACKEND ADR-0002 — Backend Phase 5: một Supabase Edge Function, kết nối Postgres bằng vai trò tối thiểu

- **Trạng thái:** Chấp nhận (2026-12-17). Ghi **trước** khi triển khai.
- **Liên quan:** ADR-0001 (`central-db/docs/DATABASE_ARCHITECTURE.md` §2), `PHASE5_BACKEND_CONTRACT.md`.

## Bối cảnh
- Database v0.1.0 đã có toàn bộ logic nghiệp vụ trong hàm `SECURITY DEFINER` của schema `eos`: kiểm tra, idempotency, ack sau commit, xung đột, đồng ý, xoá.
- Schema `eos` cố ý **không** mở qua PostgREST.
- Ràng buộc của dự án:
  - Supabase free-tier, dự án `english-os-dev` ở eu-west-1.
  - Không thêm nhà cung cấp hạ tầng khi không cần.
  - Extension MV3 phải gọi được backend khi trang ENGLISH OS không mở.
  - Cần giới hạn kích thước body **trước** khi parse, request ID, mã lỗi an toàn, giới hạn tốc độ, timeout.

## Các phương án

| Tiêu chí | **A. Supabase Edge Function** | B. Cloudflare Workers | C. Backend độc lập (VM/container) | D. PostgREST RPC hạn chế |
|---|---|---|---|---|
| Bảo mật / RLS | RLS + hàm định nghĩa sẵn, qua `SET LOCAL ROLE authenticated` | như A, nhưng chuỗi kết nối DB nằm ở nhà cung cấp thứ hai | như A | tốt (PostgREST tự đặt role/claims) |
| Xác thực JWT | `jose` + JWKS của Supabase Auth (ES256) | như A | như A | PostgREST tự kiểm |
| Giao dịch | toàn quyền BEGIN/COMMIT, ack sau COMMIT | như A (cần Hyperdrive/pooler) | như A | mỗi RPC một giao dịch (đủ dùng) |
| Idempotency | do DB (sẵn có) | do DB | do DB | do DB |
| Giới hạn tốc độ | bảng đếm trong DB (nhất quán toàn cục) | KV/DO (tốn tiền ở quy mô lớn) hoặc DB | tuỳ | chỉ qua `db_pre_request`, khó trả 429 + Retry-After |
| Giới hạn body trước khi parse | có | có | có | **không** kiểm soát được |
| Request ID / mã lỗi riêng | có | có | có | hạn chế (định dạng lỗi PostgREST) |
| Vận hành | một hàm, deploy bằng CLI | thêm tài khoản + bí mật DB ở nơi khác | máy chủ luôn chạy, vá lỗi, TLS | thấp nhất |
| Free-tier | 500.000 lượt gọi/tháng (Free) | có free-tier riêng | không có máy chủ luôn chạy miễn phí đáng tin | không tốn thêm |
| Khoá chặt nhà cung cấp | mã dùng Web API chuẩn + `pg`, chạy được ở Node/Deno khác | thấp | thấp | gắn với PostgREST |

**Nguồn giá/giới hạn:**
- Mã nguồn chính thức `supabase/supabase` (`packages/shared-data/pricing.ts`, `apps/docs/content/guides/functions/limits.mdx`), đọc ngày 2026-12-17.
- `supabase.com` bị chặn trong môi trường này, nên chi tiết nằm ở `INFRASTRUCTURE_COST_REPORT.md`.

## Quyết định
**A. Supabase Edge Function `eos-api`** — một hàm, bộ định tuyến `/v1/*`.

1. **Mã backend:** JavaScript ESM chỉ dùng Web API (`Request`/`Response`/`crypto`) cùng `jose` và `pg`.
   - Mã nguồn nằm ở `backend/supabase/functions/_shared/eos/`.
   - Cùng một mã chạy trong Deno (edge-runtime của Supabase) và trong Node (test).
2. **Xác thực:** `verify_jwt = false` ở cấu hình nền tảng; mọi route `/v1/*` **bắt buộc** xác minh JWT bên trong hàm:
   - `jwtVerify` + `createRemoteJWKSet(<SUPABASE_URL>/auth/v1/.well-known/jwks.json)`;
   - thuật toán `ES256`/`RS256`;
   - `iss = <SUPABASE_URL>/auth/v1`, `aud = authenticated`, `role = authenticated`;
   - `sub` là UUID, `exp` còn hạn (dung sai 30 s).
   - Lý do không dùng cổng `verify_jwt`: `/health` phải công khai, và tài liệu Supabase khuyên tự xác minh khi dùng khoá ký mới (xoay khoá có thể làm hỏng `verify_jwt`).
   - HS256 (khoá bí mật cũ) chỉ bật khi đặt rõ `EOS_JWT_HS256_SECRET` — **mặc định tắt**.
3. **Database:**
   - Kết nối bằng vai trò **`eos_api`** (NOLOGIN theo mặc định; NOINHERIT; chỉ là thành viên `authenticated`) qua Supavisor transaction pooler. Chuỗi kết nối là bí mật `EOS_DB_URL` của Edge Function, không bao giờ vào repo/extension.
   - Mỗi request chạy trong **một giao dịch**: `BEGIN` → `SET LOCAL ROLE authenticated` → `set_config('request.jwt.claims', …, true)` → `SET LOCAL statement_timeout` → gọi hàm `eos.*` → `COMMIT`.
   - Mọi thiết lập là `LOCAL`, nên hết hiệu lực khi giao dịch kết thúc. Không rò danh tính giữa các kết nối dùng chung trong pool (có test).
4. **Giới hạn tốc độ:**
   - Chính: `eos.api_rate_hit` (DB, cửa sổ cố định theo người dùng + phạm vi), chạy trong giao dịch riêng **trước** thao tác. Trả 429 + `Retry-After`.
   - Phụ: giới hạn theo IP trong bộ nhớ của isolate, **chỉ là nỗ lực tốt nhất**, áp cho request không hợp lệ. Không được coi là đảm bảo toàn cục.
5. **CORS:** danh sách origin cho phép lấy từ cấu hình (`chrome-extension://<id>`, `http://localhost:8787`). CORS **không** phải là xác thực.
6. **Không dùng service-role key cho dữ liệu học tập.** Ngoại lệ duy nhất: bước cuối của "xoá tài khoản" gọi Auth Admin API (`DELETE /auth/v1/admin/users/{sub}`) bằng khoá bí mật có sẵn trong môi trường Edge Function. Chỉ chạy sau khi hàm DB xoá dữ liệu đã commit, và chỉ khi bật `EOS_ENABLE_ACCOUNT_DELETION=1`.

## Hệ quả
- **Có:** một nhà cung cấp, một hàm; logic nghiệp vụ vẫn ở DB (208 pgTAP + 30 Node test, chạy thật 2026-12-17); backend mỏng, dễ kiểm thử.
- **Phải chấp nhận:**
  - CPU 2 s / worker, wall-clock 150 s (Free) — đủ, vì việc nặng chạy trong Postgres.
  - Thời gian khởi động nguội (cold start) **chưa đo** trên cloud.
  - Dự án Free tạm dừng sau 1 tuần không hoạt động.
- **Phương án dự phòng:** D (PostgREST RPC qua schema `eos_api` chỉ chứa hàm bọc đã rà soát), nếu Edge Functions không dùng được. Chưa triển khai.
