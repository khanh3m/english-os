# ENGLISH OS backend v0.2.0 — Supabase Edge Function `eos-api` (Phase 5; Phase 6B WP4 = 0.2.0, chỉ local)

**Trạng thái:** đã triển khai và kiểm thử **cục bộ**. **Chưa deploy** lên `english-os-dev` (chờ phê duyệt).

- Kiến trúc và quyết định: `docs/phase5/BACKEND_ARCHITECTURE.md`, `docs/phase5/BACKEND_ADR.md`.
- API: `docs/phase5/API_REFERENCE.md`, `docs/phase5/OPENAPI.json` (`npm run openapi`).
- Thiết lập cloud: `docs/phase5/SUPABASE_SETUP_GUIDE.md`, `docs/phase5/REMOTE_MIGRATION_PLAN.md`.

## Chạy cục bộ (chỉ dữ liệu tổng hợp)

Cần container `supabase/postgres:17.12.0.006` tên `eosdb` ở 127.0.0.1:54322 (xem `central-db/README.md`). Image `supabase/gotrue:v2.199.0` sẽ được kéo về nếu chưa có.

```bash
npm ci
```

```bash
npm run stack:up
```

```bash
npm test
```

```bash
npm run edge:smoke
```

```bash
npm run gateway
```

- `npm run stack:up`: dựng GoTrue thật, SMTP giả, rồi áp mọi migration trong repo (hiện 17) lên `eos_stack`.
- `npm test`: 33 test trên GoTrue + Postgres thật.
- `npm run edge:smoke`: chạy cùng mã đó trong `supabase/edge-runtime:v1.82.0` (Deno).
- `npm run gateway`: mở http://127.0.0.1:54321 (`/auth/v1`, `/functions/v1/eos-api`) cho extension và trang v3.7.

Mã OTP do SMTP giả nhận được ghi ở `.local/mail/*.json` (thư mục bị gitignore). Không có thư nào được gửi ra ngoài.

## Bí mật

Repo **không** chứa bí mật thật. Mật khẩu trong `scripts/stack.mjs` (`postgres`, `eos-api-local-only`) chỉ dành cho container test cục bộ.
Khoá ký ES256 cục bộ được sinh vào `.local/jwk.json` (gitignore). Trên cloud, `EOS_DB_URL` là secret của Edge Function, do người dùng tự đặt.
