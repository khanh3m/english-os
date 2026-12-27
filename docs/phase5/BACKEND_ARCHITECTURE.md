# BACKEND ARCHITECTURE — ENGLISH OS backend v0.1.0 (Phase 5)

> **Trạng thái:** đã triển khai và kiểm thử **cục bộ** (Level A), **chưa deploy** lên `english-os-dev`.
> Quyết định kiến trúc ở `BACKEND_ADR.md` (ADR-0002). Hợp đồng gốc ở `central-db/docs/PHASE5_BACKEND_CONTRACT.md`.
> Chi tiết từng route ở `API_REFERENCE.md` và `OPENAPI.json`.

## 1. Sơ đồ

```
Extension LAC Copilot v0.3.0 (service worker)        Trang english-os-v3.7-connected-lac.html (http://localhost:8787)
   │ fetch HTTPS, Authorization: Bearer <access token>      │ (chỉ đọc + quản lý quyền riêng tư)
   └───────────────────────────┬────────────────────────────┘
                               ▼
         Supabase Edge Function `eos-api`  (verify_jwt=false; tự xác minh JWT bằng JWKS)
           router /health, /v1/*  ── giới hạn body ── CORS allowlist ── request ID ── ánh xạ lỗi an toàn
                               │ pg (vai trò eos_api, Supavisor transaction pooler, TLS)
                               ▼
         PostgreSQL: BEGIN → SET LOCAL ROLE authenticated → set_config('request.jwt.claims', …, true)
                     → SET LOCAL statement_timeout → eos.<hàm SECURITY DEFINER>() / view security_invoker → COMMIT
                               │
         Supabase Auth (GoTrue): email OTP 6 số, access token ES256 1 giờ, refresh token xoay vòng
```

Không có dịch vụ nào khác. Không mở schema `eos` qua PostgREST. Không có khoá service-role trong extension, trang HTML hay repo.

## 2. Mã nguồn

| Đường dẫn | Vai trò |
|---|---|
| `backend/supabase/functions/_shared/eos/app.js` | `createApp(config, deps)` → `handle(Request): Promise<Response>`; router, request ID, CORS, giới hạn body, ánh xạ lỗi |
| `…/_shared/eos/auth.js` | xác minh JWT (`jose`): JWKS từ xa hoặc khoá cục bộ; kiểm `alg`, `iss`, `aud`, `role`, `sub`, `exp` |
| `…/_shared/eos/db.js` | `withUser(claims, fn)`: một giao dịch/request với `SET LOCAL ROLE` + claims cục bộ + timeout; `pg.Pool` |
| `…/_shared/eos/errors.js` | bảng ánh xạ `eos:*`/SQLSTATE → HTTP + mã lỗi công khai + lớp retry + thông điệp tiếng Việt |
| `…/_shared/eos/validate.js` | kiểm tra tham số route/query/body (UUID, khoá, giới hạn phân trang, ngày) |
| `…/_shared/eos/routes.js` | bảng route (nguồn duy nhất cho router **và** `OPENAPI.json`) |
| `…/_shared/eos/ratelimit.js` | giới hạn DB (`eos.api_rate_hit`) + giới hạn theo IP trong bộ nhớ (best-effort) |
| `backend/supabase/functions/eos-api/index.ts` | entry Deno: đọc biến môi trường, `Deno.serve(app.handle)` |
| `backend/supabase/functions/eos-api/deno.json` | import map `npm:jose`, `npm:pg` (phiên bản ghim) |
| `backend/supabase/config.toml` | `[functions.eos-api] verify_jwt = false` |
| `backend/scripts/serve-node.mjs` | chạy cùng `app.js` bằng Node (test, phát triển cục bộ) |
| `backend/scripts/stack.mjs` | dựng stack cục bộ: Postgres (container sẵn có) + GoTrue thật + SMTP giả + migrations |
| `backend/tests/*.test.js` | test Node chạy trên GoTrue + Postgres thật (không mock DB/Auth) |

Một mã nguồn chạy được cả trong Deno (edge-runtime) lẫn Node: chỉ dùng `Request`/`Response`/`URL`/`crypto.randomUUID`/`TextEncoder`
cùng hai thư viện `jose` và `pg`.

## 3. Vòng đời một request

1. **Request ID:** nhận `X-Request-Id` nếu khớp `^[A-Za-z0-9-]{8,64}$`, nếu không thì sinh UUID. Luôn trả lại trong header `X-Request-Id`
   và trong body lỗi `requestId`.
2. **CORS:** `OPTIONS` preflight chỉ trả `Access-Control-Allow-Origin` cho origin nằm trong allowlist (`EOS_ALLOWED_ORIGINS`).
   Origin lạ không nhận header CORS (trình duyệt chặn). Request không có `Origin` (extension service worker với host permission, curl) vẫn đi tiếp:
   **CORS không phải là xác thực**, JWT mới là.
3. **Giới hạn theo IP (best-effort, trong bộ nhớ isolate):** chặn spam request không có/không hợp lệ JWT. Không phải đảm bảo toàn cục (ghi rõ trong tài liệu).
4. **Route:** khớp phương thức + đường dẫn; không khớp → 404 `not_found`; sai phương thức → 405 `method_not_allowed`.
5. **Xác thực:** mọi route `/v1/*` cần `Authorization: Bearer <JWT>`. Token chỉ đọc từ header, **không bao giờ** từ query string.
   Lỗi → 401 `auth_required` / `auth_invalid` / `auth_expired` kèm `WWW-Authenticate: Bearer`.
6. **Body:** chỉ `application/json`; đọc theo luồng và **dừng ngay** khi vượt giới hạn của route (`Content-Length` được kiểm trước khi đọc).
   Vượt → 413 `payload_too_large`. JSON hỏng → 400 `invalid_json`.
7. **Kiểm tra tham số** (UUID, khoá, `limit` ≤ trần của route, ngày ISO, …) → 400 `invalid_request` kèm `field`.
8. **Giới hạn theo người dùng (DB):** `eos.api_rate_hit(scope, limit, window)` trong giao dịch ngắn riêng → vượt: 429 `rate_limited` + `Retry-After`.
9. **Thao tác:** `withUser(claims, fn)` — một giao dịch: `BEGIN; SET LOCAL ROLE authenticated; select set_config('request.jwt.claims', $1, true);
   SET LOCAL statement_timeout = '15s'; <lời gọi eos.*>; COMMIT`. Giá trị trả về chỉ được gửi cho client **sau COMMIT** (ack sau commit).
10. **Lỗi:** exception `eos:*` được ánh xạ theo bảng (§5); lỗi khác → 500 `internal_error` / 503 `service_unavailable` với thông điệp chung.
    Không bao giờ trả thông điệp, chi tiết, câu SQL hay stack của Postgres.
11. **Log:** một dòng JSON / request: `requestId`, phương thức, mẫu route (không có id), mã trạng thái, thời gian, mã lỗi công khai, SQLSTATE.
    **Không** log token, header `Authorization`, body, ghi chú, `sub`, IP.

## 4. Danh tính và cách ly kết nối dùng chung

- `sub` của JWT đã xác minh là danh tính duy nhất. Không route nào nhận `user_id` từ client.
- Vai trò `eos_api` có `NOINHERIT` và chỉ là thành viên `authenticated` → khi chưa `SET ROLE` nó **không** có quyền trên bảng nào.
- `SET LOCAL ROLE` và `set_config(…, true)` hết hiệu lực khi giao dịch kết thúc (COMMIT **hoặc** ROLLBACK). Kết nối quay về pool ở trạng thái trống.
  Nếu giao dịch lỗi, backend `ROLLBACK`; nếu chính `ROLLBACK` lỗi, kết nối bị huỷ (`release(true)`) thay vì trả về pool.
- Có test chạy với pool **1 kết nối** xen kẽ hai người dùng và kiểm `auth.uid()` + `current_user` sau mỗi giao dịch (`backend/tests/isolation.test.js`).
- Transaction pooler (cổng 6543) không hỗ trợ prepared statement có tên → backend chỉ dùng truy vấn tham số không tên (mặc định của `pg`).

## 5. Ánh xạ lỗi (tóm tắt — đầy đủ ở `API_REFERENCE.md` §Lỗi)

| Nguồn | HTTP | `error.code` | `retry` (gợi ý cho client) |
|---|---|---|---|
| thiếu/sai/hết hạn JWT, `eos:not_authenticated` | 401 | `auth_required` / `auth_invalid` / `auth_expired` | `reauth` |
| `eos:consent_required` | 403 | `consent_required` | `consent` |
| `eos:device_revoked` | 403 | `device_revoked` | `never` |
| `eos:device_not_registered` | 403 | `device_not_registered` | `register_device` |
| `eos:resync_required` (EOS10) | 409 | `resync_required` | `resync` |
| `eos:batch_id_conflict` | 409 | `batch_id_conflict` | `diagnose` (không replay mù) |
| `eos:too_many_devices` | 409 | `too_many_devices` | `user_action` |
| `eos:export_generation_changed` (EOS11) | 409 | `export_restart_required` | `restart_export` |
| `eos:batch_too_large`, body quá lớn | 413 | `payload_too_large` | `split` |
| 22023 (`eos:invalid_*`, `eos:empty_batch`) | 400 | `invalid_request` | `never` |
| giới hạn tốc độ | 429 | `rate_limited` + `Retry-After` | `backoff` |
| timeout câu lệnh (57014), serialization (40001), deadlock (40P01), hết thời gian chờ khoá (55P03), phiên/giao dịch bị đóng vì quá hạn (57P05, 25P03, 25P04), mất kết nối — ánh xạ theo SQLSTATE, không theo câu thông báo | 503 | `service_unavailable` + `Retry-After` | `backoff` (cùng batchId) |
| khác | 500 | `internal_error` | `backoff` |

Từ chối **theo mục** (`rejected[].reason`) không phải lỗi HTTP: lô vẫn trả 200 với biên nhận một phần, đúng hợp đồng `PHASE5_BACKEND_CONTRACT.md` §8.2.

## 6. Danh sách route

| Phương thức | Đường dẫn | Hàm/view DB | Giới hạn body | Rate scope |
|---|---|---|---|---|
| GET | `/health` | không chạm DB khi `?deep` vắng mặt; `?deep=1` chạy `select 1` | – | IP |
| GET | `/v1/me` | `eos.profiles`, `eos.v_consent_current` | – | `read` |
| PATCH | `/v1/me` | `eos.upsert_my_profile` | 4 KB | `write` |
| GET | `/v1/devices` | `eos.devices` (RLS) | – | `read` |
| POST | `/v1/devices` | `eos.register_device` | 4 KB | `device` |
| POST | `/v1/devices/{deviceId}/revoke` | `eos.revoke_device` | 4 KB | `device` |
| GET | `/v1/consent` | `eos.v_consent_current` | – | `read` |
| POST | `/v1/consent` | `eos.record_consent` | 8 KB | `write` |
| POST | `/v1/sync/events` | `eos.ingest_event_batch` | 1 MiB + 16 KB khung | `sync` |
| POST | `/v1/sync/entities/{type}` | `eos.ingest_entity_snapshots` | 1 MiB + 16 KB | `sync` |
| GET | `/v1/sync/status?deviceId=` | `eos.sync_status` | – | `read` |
| GET | `/v1/sync/changes/{type}?after=&limit=` | `eos.pull_entities` (note/review_item/knowledge) | – | `read` |
| GET | `/v1/sync/tombstones?after=&limit=` | `eos.pull_tombstones` | – | `read` |
| POST | `/v1/sync/acknowledge-generation` | `eos.acknowledge_data_generation` | 4 KB | `write` |
| GET | `/v1/entities/{type}/{key}` | `eos.get_entity` (404 / 410 khi đã xoá) | – | `read` |
| DELETE | `/v1/entities/{type}/{key}` | `eos.delete_my_records` | – | `write` |
| GET | `/v1/sessions?before=&limit=` | `eos.learning_sessions` (RLS, keyset) | – | `read` |
| GET | `/v1/results?before=&limit=` | `eos.exam_results` (RLS, keyset) | – | `read` |
| GET | `/v1/knowledge?after=&limit=` | `eos.pull_entities('knowledge')` | – | `read` |
| GET | `/v1/analytics/daily?from=&to=` | `eos.v_learning_time_daily` | – | `read` |
| GET | `/v1/analytics/weekly?from=&to=` | `eos.v_learning_time_weekly` | – | `read` |
| GET | `/v1/analytics/monthly?from=&to=` | `eos.v_learning_time_monthly` | – | `read` |
| GET | `/v1/analytics/overview` | `v_practice_accuracy_summary`, `v_time_completeness`, `v_completed_exam_sessions` | – | `read` |
| POST | `/v1/privacy/delete-records` | `eos.delete_my_records` | 64 KB | `privacy` |
| POST | `/v1/privacy/delete-all` | `eos.delete_all_my_learning_data` | 4 KB | `privacy` |
| POST | `/v1/privacy/delete-account` | `eos.delete_my_account_data` + Auth Admin API | 4 KB | `privacy` |
| GET | `/v1/privacy/export` | `eos.export_manifest` | – | `export` |
| GET | `/v1/privacy/export/{section}?after=&limit=&asOf=&generation=` | `eos.export_page` | – | `export` |

Phân trang luôn có trần: `limit` mặc định 50, tối đa 200 (thực thể/phiên/kết quả) hoặc 500 (bia mộ/xuất). Không route nào trả toàn bộ bảng.

## 7. Giới hạn tốc độ mặc định (cấu hình bằng biến môi trường)

| Scope | Giới hạn | Cửa sổ | Ghi chú |
|---|---|---|---|
| `sync` | 60 | 60 s | khớp đề xuất của hợp đồng (60 lô/phút/người dùng) — **chưa đo tải thật trên cloud** |
| `read` | 300 | 60 s | |
| `write` | 60 | 60 s | |
| `device` | 10 | 3600 s | |
| `export` | 600 | 3600 s | đủ cho ~300.000 dòng/giờ ở trang 500 |
| `privacy` | 5 | 3600 s | thao tác xoá |
| IP (bộ nhớ) | 600 | 60 s | best-effort, mỗi isolate một bộ đếm |

Bộ đếm DB là cửa sổ cố định (fixed window), nhất quán giữa mọi isolate vì nằm trong Postgres. Mỗi lần đếm là một câu `insert … on conflict`
(chi phí đo ở `PHASE5_PERFORMANCE_REPORT.md`). Bảng đếm được dọn bởi `eos.run_maintenance` (hàng cũ hơn 1 ngày).

## 8. Xác thực (tóm tắt — chi tiết `AUTHENTICATION_GUIDE.md`)

- Supabase Auth, **email OTP 6 số** (không mật khẩu, không redirect → không cần `chrome.identity`/redirect URL trong extension).
- Backend chấp nhận `ES256`/`RS256` qua JWKS `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (`jose.createRemoteJWKSet`, cache trong isolate).
- `HS256` chỉ khi đặt `EOS_JWT_HS256_SECRET` (dự án cũ chưa chuyển khoá bất đối xứng) — mặc định **tắt**.
- Kiểm: chữ ký, `iss = ${SUPABASE_URL}/auth/v1`, `aud = authenticated`, `role = authenticated`, `sub` là UUID, `exp`, `iat` (dung sai 30 s).
  Token ẩn danh (`is_anonymous = true`) bị từ chối.

## 9. Bảo trì

`eos.run_maintenance(now())` (chỉ `service_role`) dọn biên nhận lô hết hạn (30 ngày) và bộ đếm rate limit cũ. Lịch chạy bằng Supabase Cron (pg_cron) **chỉ khi**
người dùng phê duyệt — lệnh ở `SUPABASE_SETUP_GUIDE.md` §9. Cục bộ: kiểm bằng test 060 và `backend/tests/maintenance.test.js`.

## 10. Những gì KHÔNG có trong backend v0.1.0

- Không có thống kê/AI/embedding/lặp lại ngắt quãng; không có thu thập kết quả STUDY4 tự động.
- Không có webhook, realtime, hàng đợi nền phía máy chủ. (Đang thiết kế: Edge Function `eos-notify` gửi email thông báo, tách khỏi `eos-api` và khỏi email OTP — `docs/mvp/EMAIL_NOTIFICATION_PLAN.md`.)
- Không có quản trị viên đọc dữ liệu người dùng.
- Không deploy: `english-os-dev` chưa được chạm tới (chờ phê duyệt — `REMOTE_MIGRATION_PLAN.md`).
