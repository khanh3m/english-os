# CHANGELOG — Phase 5 (Backend, Authentication & Auto Sync)

## Phase 6C Final Remediation (2026-12-22) — backend vẫn 0.2.0, chưa deploy

`toApiError` nhận SQLSTATE `55P03` (và `57P05`, `25P03`, `25P04`) trực tiếp → HTTP 503, `retry: backoff`, `Retry-After`; không còn dựa vào chữ
"timeout" trong thông báo. DB đích của G2: 17 migration / 0.3.6. Test `lock_timeout.test.js` LT1–LT4.

## G1 local · 0015, chưa triển khai (lịch sử — đã thay bằng gói 0011…0017)

Backend công bố capabilities.srsAlgorithmVersion. Guard kiểm phiên bản và metadata khi DB có từ 14 migration. Không đổi API ghi hay quyền của Dashboard.

Nhánh `feature/phase5-backend-sync` (xếp chồng trên `feature/phase4-central-database`). Ngày 2026-12-17.
**Chỉ cục bộ:** chưa migration/deploy lên Supabase `english-os-dev`, chưa kiểm thử trên STUDY4 thật, không có đồng bộ từ xa cho người dùng thật.

| Thành phần | Trước | Sau |
|---|---|---|
| Extension LAC Copilot | 0.2.0 (IndexedDB v1) | **0.3.0** (IndexedDB v2, schema dữ liệu client 1.2.0 không đổi) → **0.3.1** (Phase 5B: sửa QA-01 date-time, QA-02 làm sạch chẩn đoán — xem `lac-copilot/CHANGELOG.md`) |
| Central Database | 0.1.0 (9 migration) | **0.2.0** (+ migration tiến 0010) |
| Backend `eos-api` | — | **0.1.0** |
| Trang ENGLISH OS | V3.6 (không đổi, SHA `6f6f8724…ae89`) | **V3.7 Connected** (file mới, SHA `e0b50920…eaf5`) |

## WP8 — Dashboard V3.8 Connected (2026-12-21, nhánh `feature/phase6c-wp8-dashboard-v38`) — backend `eos-api` vẫn **0.2.0**, CHƯA deploy, KHÔNG migration
- **Route mới (chỉ đọc, `minDb` 0.3.3):** `GET /v1/knowledge/progress` (đếm theo nhóm ôn, trạng thái học, theo nhóm kiến thức, lịch 7 ngày,
  lượt ôn 6 tuần, xu hướng chỉ khi đủ dữ liệu) và `GET /v1/knowledge/due` (11 nhóm, `limit` 1..200, con trỏ keyset `after`). Phân nhóm
  giống `ReviewEngine` của extension; "hôm nay" theo múi giờ hồ sơ. Dùng lại `eos.knowledge_srs_replay` (SRS v2) — 0011–0014 không đổi.
  DB < 0.3.3 → 503 `db_version_unsupported`. OpenAPI 34 route. Không route cũ nào đổi.
- **Trang V3.8 Connected** `english-os-v3.8-connected-lac.html` (V3.6 + `connected.*` + `v38.*`; V3.6 và V3.7 không đổi) + bản demo độc lập
  `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html`; máy chủ tĩnh thêm `/v3.8`, `/v3.8-demo`.
- **Test:** `wp8` (7: P1–P7) + `frontend-v38` (7: FE8-1…FE8-7) → backend **97/97**, edge smoke **7/7**. Chi tiết `docs/phase6/WP8_*.md`.

## WP4 — Track B (2026-12-20, nhánh `feature/phase6b-wp4`) — backend `eos-api` **0.2.0** + DB **0.3.2**, CHƯA deploy, CHƯA migration remote
- **Phiên bản:** `VERSION = 0.2.0`, `MIN_DB_VERSION = 0.3.0`; route có `minDb` (0013 → 0.3.2). DB thấp hơn → 503 `db_version_unsupported`
  (`Retry-After: 300`), đọc `eos.db_meta` trong giao dịch người dùng, đệm 60 s. `/health` không cần DB.
- **Route mới:** `POST /v1/sync/review-log`, `GET /v1/sync/changes/review-log` (0.3.2), `PATCH /v1/devices/{deviceId}`,
  `POST /v1/privacy/delete-knowledge` (0.3.2). `clientSchema` cho `changes/{type}`, `entities/{type}/{key}`; `/v1/knowledge` dùng
  `list_my_knowledge` khi DB ≥ 0.3.2. `sync/status` ghi đè `capabilities` (`apiVersion`, `knowledgePull: client_schema`, `reviewLogSync`).
  OpenAPI 32 route. Không route cũ nào đổi hình dạng phản hồi.
- **Migration tiến 0013** `20261221000100_knowledge_sync_v2.sql` (DB 0.3.2): `eos.pull_review_log`, `eos.list_my_knowledge`,
  `eos.delete_my_knowledge_by_filter`; không thêm bảng. Xem `central-db/CHANGELOG.md`.
- **Công cụ:** `remote-deploy.mjs` chặn 0.2.0 trên DB 10/0.2.0, nhận 11–13 (cảnh báo khi < 0.3.2); smoke nhận 0.1.0 (dev hiện tại) và 0.2.0.
  `remote.mjs` biết 13 migration / 0.3.2. Không chạy lệnh remote nào.
- **Test (cục bộ, dữ liệu tổng hợp):** `wp4` (8: W0–W6 + W4b), EXT3b (mã eos-api **0.1.0 thật** từ git `4c8db4c` × client 0.4.0 × DB 0013),
  EXT3c, EXT8–EXT11 → backend **80/80**, edge smoke **7/7**; central-db pgTAP **391/391** + Node **78/78**.
- Chi tiết: `docs/phase6/WP4_REPORT.md`.

## WP1.2 (2026-12-19, nhánh `feature/phase6b-wp1-2`) — backend `eos-api`, CHƯA deploy, phiên bản vẫn 0.1.0
- **IDA-06-001** `db.js`: TLS fail-closed — từ chối `host`/`hostaddr`/`port` trong query (đường vòng `127.0.0.1?host=…` mới phát hiện),
  không CA thì chỉ nhận đúng một `sslmode=verify-full`; có CA thì xoá mọi tham số TLS trong URL (không phân biệt hoa thường).
- **IDA-05-004** nguồn IP cho giới hạn theo IP: `EOS_CLIENT_IP_SOURCE` (mặc định `xff-rightmost`) + `EOS_TRUSTED_PROXY_HOPS` (mặc định 1).
- **IDA-05-003** `/v1/analytics/overview` loại testData và bản ghi thuộc phiên testData. **IDA-05-005** export nhận `generation=0`.
- **IDA-05-002** `/v1/me` trả `serverTime`. **IDA-05-001** xoá tài khoản thử lại được (cùng 0012).
- **IDA-06-002** `scripts/remote-deploy.mjs` chấp nhận DB 10/0.2.0, 11/0.3.0, 12/0.3.1. **CODEX-QA-05** `/favicon.ico` → 204.
- Test: `wp1_2` (6) + `wp1_2_ops` (6) → backend **67** + edge smoke 7. Xem `docs/phase6/WP1_2_*`.

## Thêm
- **Backend `eos-api` v0.1.0** (Supabase Edge Function, JS ESM, jose 6.3.1 + pg 8.23.1): xác minh JWT qua JWKS (ES256/RS256), vai trò DB `eos_api`,
  mỗi request một giao dịch `SET LOCAL ROLE authenticated` + claims, ack sau COMMIT; rate limit theo người dùng trong DB + IP best-effort; lỗi tiếng Việt
  có mã và lớp retry; CORS allowlist; OpenAPI (`docs/phase5/OPENAPI.json`). Stack cục bộ: gateway Node, GoTrue, SMTP giả, máy chủ tĩnh V3.7.
- **Migration 0010**: `eos_api`, `change_seq` + `change_counters`, `api_rate_counters`, kéo thực thể/bia mộ, `get_entity`, `sync_status` (`changeCursor`),
  xuất phân trang theo thế hệ, `run_maintenance`.
- **Extension v0.3.0**: đăng nhập email OTP; thiết bị do máy chủ cấp UUID; hai đồng ý riêng mặc định OFF, cửa sổ đồng ý theo tài khoản; lô bền với
  batchId ổn định qua retry/mất phản hồi/SW khởi động lại; lớp retry (backoff 30 s ×2 jitter, trần 6 h, 20 lần); revision thực thể + kéo về + xung đột
  không LWW; bia mộ; EOS10; xuất đám mây tiếp tục được; alarm 5 phút + startup + online; UI side panel (thẻ Đồng bộ đám mây, thẻ xung đột, chip trạng thái).
- **Trang V3.7 Connected**: "Tài khoản & đồng bộ", "Lịch sử học (máy chủ)", thẻ trên "Hôm nay"; phần prototype giữ nguyên và ghi nhãn.
- Test: backend 45 (gồm EXT1–EXT5 chạy mã extension thật và FE1–FE4 Chromium), edge smoke 7, extension 238, DB 238. Bench cục bộ `npm run bench`.
- Tài liệu: 20 tài liệu Phase 5 trong `docs/phase5/`.

## Sửa (do test phát hiện trong Phase 5)
- Event thiếu `syncStatus` bắt buộc → luôn gửi `"pending"` (EXT1).
- Bản ghi tạo đúng mốc đăng xuất lọt sang tài khoản sau → cửa sổ đóng tính cả mốc (EXT5).
- Session thiếu `nextSequence` bắt buộc → máy chủ từ chối mọi phiên; sửa `07ef948` (FE2/EXT1).
- Lượt đồng bộ rảnh tốn 5 yêu cầu → bỏ qua kéo về khi `changeCursor` không đổi, còn 1 yêu cầu (`90cff36`).
- Xung đột kép bị ghi đè lý do → giữ lý do gốc.
- Nguy cơ XSS do escape trong thuộc tính `onclick` của V3.7 → `data-*` + event delegation.

## Không đổi
- V3.6 baseline (SHA kiểm trước/sau mỗi bản dựng). Bốn tab side panel, mascot (hover 0.15 → 1 trong ~200 ms), câu nghỉ nguyên văn.
- Không thu thập thêm dữ liệu từ STUDY4; không gọi API riêng tư STUDY4; không quyền bắt buộc mới ngoài `alarms`.
