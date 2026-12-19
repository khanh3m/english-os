# IDA-00 — Báo cáo Repository Discovery & Đánh giá Rủi ro Sơ bộ

| Mục | Giá trị |
|---|---|
| **Chiến dịch** | Independent Deep Audit (IDA) — Dự án ENGLISH OS (`https://github.com/khanh3m/english-os`) |
| **Giai đoạn** | **IDA-00: Repository Discovery & Audit Planning** |
| **Vai trò thực hiện** | Antigravity — Independent QA Engineer, Security Reviewer & Software Quality Auditor |
| **Thời điểm thực hiện** | 2026-12-19 (UTC) |
| **Nhánh kiểm toán** | `antigravity/independent-deep-audit` (tạo từ checkpoint đã xác minh `decfbc894c615ca9d05e57f164c5115191e759c3`) |
| **Phạm vi tác động mã nguồn** | **0 thay đổi source production** — chỉ bổ sung tài liệu kiểm toán `IDA-00_REPORT.md` và `IDA_MASTER_PLAN.md` |
| **Trạng thái** | **HOÀN TẤT IDA-00 — DỪNG CHỜ PO PHÊ DUYỆT TRƯỚC KHI TRIỂN KHAI IDA-01** |

---

## 1. Xác minh Git, Remote Refs và Toàn vẹn Baseline

### 1.1. Danh sách đầy đủ các nhánh trên `origin` (xác minh qua `git ls-remote --heads origin`)

| Nhánh (`origin/*`) | HEAD ngắn | SHA đầy đủ (40 ký tự) | Trạng thái / Vai trò |
|---|---|---|---|
| `main` | `70e9cb8` | `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` | Baseline V3.6 + tài liệu Phase 1 |
| `claude/zen-darwin-ww7sa7` | `3d5ebdc` | `3d5ebdc4ddfe110845cbd865f21fbbe791e456b9` | Phase 2 / 2.1 (`LAC Copilot v0.1.0` → `v0.1.1`) |
| `feature/phase3-integration` | `aad77aa` | `aad77aaefd78900c55e600394cb985e442800216` | Phase 3 (`LAC Copilot v0.2.0`) |
| `feature/phase4-central-database` | `c6914fa` | `c6914fa98a1717bf921e66c95b36281f941f3094` | Phase 4 (`central-db v0.1.0`, 9 migration `0001`–`0009`) |
| `feature/phase5-backend-sync` | `4a4cade` | `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` | Phase 5A (`backend v0.1.0`, `ext v0.3.0`, DB `0.2.0`, migration `0010`) |
| `feature/phase5b-supabase-cloud` | `5a6c606` | `5a6c60624fafa2e39554991478875b63037c8d9c` | Phase 5B Closeout (bao gồm `f145047` + WP0 `C1`/`C12`) |
| `feature/phase6a-discovery` | `ca38004` | `ca3800434106af4a48291fc1358dab11854726a9` | Phase 6A Discovery & Architecture (`400e790` → `54eea57` → `ca38004`) |
| `feature/phase6-wpux` | `14653aa` | `14653aada7b5341bd3d42b116a7eb0db38077e5e` | Phase 6 WP-UX V2 (PO đã nghiệm thu) |
| `feature/phase6b-wp1` | `decfbc8` | `decfbc894c615ca9d05e57f164c5115191e759c3` | Phase 6B WP1 (`ext v0.4.0`, DB `0.3.0`, migration `0011`) |
| `codex/independent-support` | `23e9f02` | `23e9f02d397717570a4425b66882f899df80cec8` | Codex Independent QA (`IPV-00..03` @ `f145047`) |
| `backup/ipv-04-validation` | `8c231a8` | `8c231a86ec9cd33ee9842383d60aab51c7ef8e41` | Antigravity IPV-04 (`14653aa` & `5a6c606`) |
| `antigravity/qa-phase6b-wp1` | `490b515` | `490b515ecbb1f500ec0c1b28c4c0eb896526b4f7` | Antigravity WP1 QA (`decfbc8` — `NO-GO`, 10 findings) |

### 1.2. Xác minh đầy đủ 12 Snapshot lịch sử cho chiến dịch IDA

| Mốc IDA | Giai đoạn | Commit mục tiêu | SHA đầy đủ | Ngày | Mô tả & phạm vi snapshot |
|---|---|---|---|---|---|
| **IDA-01** | Phase 1 — STUDY4 DOM & Selector | `70e9cb8` | `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` | 2026-12-16 | Baseline V3.6 + `STUDY4_DOM_REPORT.md`, `STUDY4_EVENT_MAP.md`, `STUDY4_FEASIBILITY_REPORT.md`, `STUDY4_SELECTOR_MAP.json`, `study4_dom_probe.js`, `LAC_COPILOT_ARCHITECTURE.md` |
| **IDA-02** | Phase 2 — Extension v0.1.0 | `b14868e` | `b14868eedd0b6af857f1c7f3bbc40f201bb7e817` | 2026-12-16 | Khởi tạo Chrome Extension MV3 `lac-copilot v0.1.0` (87 file, +14.196 dòng) |
| **IDA-02** | Phase 2.1 — Extension v0.1.1 Hardening | `6762ad2` *(gồm `2646194`..`3d5ebdc`)* | `6762ad262e90abb77701610e79df344a76974b21` | 2026-12-16 | Hardening P1/P2, sửa Side Panel tab bleed, per-button hover mascot, gói `v0.1.1` & preflight Phase 3 |
| **IDA-03** | Phase 3 — Tracking, Time, Results & Knowledge | `aad77aa` | `aad77aaefd78900c55e600394cb985e442800216` | 2026-12-16 | `v0.2.0`: Compatibility Engine, migration dữ liệu, Knowledge Bank 1.2, nhãn thời gian, mascot placement, `updateCompat` E2E |
| **IDA-04** | Phase 4 — Central Database | `c6914fa` | `c6914fa98a1717bf921e66c95b36281f941f3094` | 2026-12-17 | `central-db v0.1.0`: 9 migration (`0001`–`0009`), 18 bảng RLS, `ingestion`, `deletion_export`, `analytics_views`, pgTAP & Node tests |
| **IDA-05** | Phase 5A — Backend, Auth & Sync | `4a4cade` | `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` | 2026-12-17 | `backend v0.1.0` (`eos-api` 28 routes, JWT/JWKS, rate limit), `ext v0.3.0`, DB `0.2.0` (`0010`), `V3.7 Connected` + `serve-frontend.mjs` |
| **IDA-06** | Phase 5B — Cloud Integration (E10) | `f145047` | `f1450473c2784e990909ec4e1e88d0b207f831f7` | 2026-12-17 | TLS CA pinning fail-closed, `remote.mjs`/`remote-deploy.mjs`, `v0.3.1` (`143db49` vá `QA-01`/`QA-02`), Windows launcher fix (`1b6755e`), E7–E10 |
| **IDA-06** | Phase 5B — Closeout (WP0) | `5a6c606` | `5a6c60624fafa2e39554991478875b63037c8d9c` | 2026-12-18 | Closeout `C1` (cập nhật §0 báo cáo 5B) + `C12` (gói phát hành cuối + `SHA256SUMS`) |
| **IDA-07** | Phase 6A — Discovery & Architecture | `400e790` → `54eea57` → `ca38004` | `400e790a12bd43c5242767d60c638af539780d63` | 2026-12-17/18 | PRD, Current State Audit, Knowledge Architecture, AI Extraction Options, UX Proposal, WP0 Closeout Checklist |
| **IDA-07** | Phase 6 — WP-UX V2 | `14653aa` | `14653aada7b5341bd3d42b116a7eb0db38077e5e` | 2026-12-18 | Prototype HTML Knowledge Bank + Smart Review 6 chế độ, sửa `QA-UX-01..05`, axe 0 vi phạm, PO nghiệm thu |
| **IDA-08** | Phase 6B — WP1 (Checkpoint mới nhất) | `decfbc8` | `decfbc894c615ca9d05e57f164c5115191e759c3` | 2026-12-19 | `ext v0.4.0` (IDB v3, schema 1.3.0), `central-db v0.3.0` (migration `0011`), `reviewLog` append-only |
| **Đối chiếu** | Codex Independent QA Baseline | `23e9f02` | `23e9f02d397717570a4425b66882f899df80cec8` | 2026-12-17 | Báo cáo `IPV-00..03`, `FINDINGS.md`, `CLAUDE-BUG-HANDOVER.md`, QA Toolkit |

### 1.3. Kiểm tra toàn vẹn Baseline V3.6 xuyên suốt lịch sử

Đã kiểm tra trực tiếp `sha256sum` của `english-os-v3.6-animated-lac.html` trên **tất cả 12 mốc lịch sử** (`70e9cb8`, `b14868e`, `6762ad2`, `aad77aa`, `c6914fa`, `4a4cade`, `f145047`, `5a6c606`, `400e790`, `14653aa`, `decfbc8`, `23e9f02`):
- **Kết quả:** 12/12 mốc khớp tuyệt đối **`6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`** — **PASS (bất biến 100%)**.

### 1.4. Kiểm kê bề mặt mã nguồn tại checkpoint mới nhất (`decfbc8`)

| Phân hệ | Đường dẫn | Quy mô mã nguồn | Trọng tâm kiểm toán |
|---|---|---:|---|
| Chrome Extension MV3 | `lac-copilot/extension/src/**` | **11.615 dòng** | DOM/selector, time tracker, state machine nộp bài, IDB v1→v3, sync outbox, sidepanel XSS/privacy |
| Central Database (PG 17) | `central-db/supabase/migrations/*.sql` (11 file) | **3.687 dòng** | RLS/grants, `SECURITY DEFINER`, ingestion/idempotency, deletion/GDPR, analytics views, SRS replay |
| Backend Edge API (`eos-api`) | `backend/supabase/functions/_shared/eos/*.js` + `index.ts` | **952 dòng** | JWT/JWKS, per-request `SET LOCAL ROLE`, rate limiting, validation, error sanitization, TLS fail-closed |
| Backend Scripts & Tests | `backend/scripts/*.mjs`, `backend/tests/*.js` | **2.140 dòng** | `remote-deploy.mjs`, `serve-frontend.mjs`, `gateway.mjs`, test isolation |
| Web Frontend V3.7 & Prototype 6 | `frontend/src/connected.js`, `frontend/prototype6/proto.js`, builders | **2.010 dòng** | CSP `'unsafe-inline'`, `sessionStorage` token, XSS, trạng thái prototype vs dữ liệu thật |

---

## 2. Baseline Findings đã biết trước IDA (tránh trùng lặp & theo dõi vòng đời)

| Nguồn | ID | Mức độ | Trạng thái sơ bộ trên `decfbc8` | Ghi chú |
|---|---|---|---|---|
| Codex (`23e9f02`) | `QA-01` | P3 | **HISTORICAL_FIXED** (`143db49`) | Calendar date-time (`2026-02-30`) — cần tái kiểm ở IDA-02/IDA-08 |
| Codex (`23e9f02`) | `QA-02` | P2 | **HISTORICAL_FIXED** (`143db49`) | Diagnostics chứa email/định danh — cần kiểm lại mọi nhánh lỗi ở IDA-02 |
| Codex (`23e9f02`) | `QA-03` | High/Med | **CÒN HIỆN HỮU (cần xác minh thực thi ở IDA-04/05/08)** | Lệch định dạng `event.timestamp` hai chiều khi import → 1 event bị `dead` khi đẩy cloud (`20261216000700_ingestion.sql` chưa đổi ở WP1) |
| Codex (`23e9f02`) | `QA-04` | Low | **CÒN HIỆN HỮU (xác minh tĩnh)** | `central-db/scripts/perf.mjs:120` ghi cứng chuỗi `supabase/postgres:17.12.0.006 (Docker...)` kể cả khi chạy native |
| Codex (`23e9f02`) | `QA-05` | Low | **CÒN HIỆN HỮU (xác minh tĩnh)** | `backend/scripts/serve-frontend.mjs` không phục vụ `/favicon.ico` → console 404 trên V3.7 |
| Codex / PO | `QA-UX-01..05` | UI/UX | **HISTORICAL_FIXED** (`8d236c8`) | Đã tái kiểm đạt trong `ANTIGRAVITY-IPV-04-REPORT.md` |
| Antigravity WP1 (`490b515`) | `F-01` | **Critical** | **STILL_OPEN** (`decfbc8`) | Xoá tài khoản (`delete_my_account_data` / `auth.users`) và xoá thiết bị sập `42501: eos:review_log_append_only` |
| Antigravity WP1 (`490b515`) | `F-02` | **High** | **STILL_OPEN** (`decfbc8`) | `eos.srs_replay` tràn `int4` (`22003`) ở lượt `'good'` liên tiếp thứ 20 |
| Antigravity WP1 (`490b515`) | `F-03` | **High** | **STILL_OPEN** (`decfbc8`) | `remote.mjs:270` check #9 (`eos_api.login=false`) và `WP1_G1_MIGRATION_PLAN.md §1.3` (PAT cũ đã thu hồi) chặn G1 |
| Antigravity WP1 (`490b515`) | `F-04`..`F-07` | **Medium** | **STILL_OPEN** (`decfbc8`) | `importText` stale `learningStatus`/`mastery` & orphan log (`F-04`), `provenance_immutable` null key (`F-05`), thiếu advisory lock 20k (`F-06`), bất biến `testData` (`F-07`) |
| Antigravity WP1 (`490b515`) | `F-08`..`F-10` | **Low** | **STILL_OPEN / ENV** (`decfbc8`) | `frontend.test.js` thiếu `playwright` (`F-08`), `upgradeRecommended` sớm (`F-09`), Chromium 147 `navType=reload` (`F-10`, đã chứng minh A/B môi trường) |
| PO Live Demo (WP-UX V2) | `UX-OBS-1..4` | UI/UX | **Cần phân loại ở IDA-07** | Tên mặc định "Minh", trang luyện đề trống, nguồn bài đọc không phản hồi, nhân vật LAC không quay về trạng thái cũ sau click thứ 2 |

---

## 3. Ma trận Rủi ro Toàn hệ thống (Risk Matrix) và Khoảng trống Kiểm thử (Test Coverage Gaps)

### 3.1. Ma trận Rủi ro (Risk Matrix)

| Mã rủi ro | Miền rủi ro | Tác động | Xác suất | Mức tổng hợp | Nguồn rủi ro chính (từ discovery) | Mốc IDA kiểm toán |
|---|---|---:|---:|---|---|---|
| **R-01** | **Xoá dữ liệu & Tuân thủ GDPR / Privacy** | Rất cao | Cao | **CRITICAL** | Đã thấy `F-01` ở migration `0011`; chưa kiểm tương tác FK/trigger/tombstone giữa tất cả 21 bảng khi xoá từng phần, xoá toàn bộ, xoá thiết bị, xoá tài khoản, thu hồi consent giữa lúc đang sync | IDA-04, IDA-05, IDA-08 |
| **R-02** | **Bảo mật Auth, RLS, Multi-tenant & Connection Pooling** | Rất cao | Trung bình | **HIGH** | Pool tái sử dụng kết nối với `SET LOCAL ROLE`, JWT claims edge case, `SECURITY DEFINER` (88+ hàm), `eos-api` rate limit bypass / header spoofing, `eos` schema exposure, V3.7 `sessionStorage` + CSP `'unsafe-inline'` | IDA-04, IDA-05, IDA-06 |
| **R-03** | **Toàn vẹn dữ liệu đồng bộ, Offline, Lệch đồng hồ & Xung đột** | Cao | Cao | **HIGH** | `QA-03` timestamp lệch làm event thành `dead`; `EOS10` so đồng hồ client (`createdAt`) với đồng hồ server (`dataClearedAt`); mất mạng dài / SW bị Chrome dừng giữa transaction; đồng bộ đồng thời 2 thiết bị (`C5`, `C6` chưa test cloud); nâng cấp hỗn hợp `0.3.1` ↔ `0.4.0` | IDA-02, IDA-05, IDA-06, IDA-08 |
| **R-04** | **Độ chính xác đo thời gian & Kết quả bài thi** | Cao | Trung bình | **HIGH** | Hợp khoảng thời gian đa tab (`focusIntervals`/`visibleIntervals`), chuyển ngày qua nửa đêm UTC vs `Asia/Ho_Chi_Minh`, máy sleep/wake, clock jump lùi, parity SQL `v_daily_study_time` vs JS `sessionTracker`, `resultParser` trên DOM lỗi/thiếu/đổi bố cục | IDA-01, IDA-03, IDA-04, IDA-08 |
| **R-05** | **Rò rỉ nội dung bản quyền STUDY4 & XSS / Injection** | Rất cao | Trung bình | **HIGH** | Content script chạy trên trang bên thứ ba (`study4.com`); nguy cơ DOM/HTML độc hại chèn vào tiêu đề bài thi, `partLabel`, `note`, `fields`, `sidepanel` hoặc `V3.7` (`'unsafe-inline'`); kiểm tra đường rò dữ liệu nhạy cảm qua `SafeValue` / `is_forbidden_key` / `diagnostics` / `context` | IDA-01, IDA-02, IDA-03, IDA-05, IDA-07 |
| **R-06** | **Nâng cấp xuyên phiên bản & Tương thích ngược/xuôi** | Cao | Trung bình | **HIGH** | Chuỗi IDB `v1 → v2 → v3`, extension `0.1.0 → 0.1.1 → 0.2.0 → 0.3.0 → 0.3.1 → 0.4.0`, DB `0.1 → 0.2 → 0.3`, dữ liệu lịch sử bẩn (trùng tiêu đề, thiếu `nextSequence`, trường `1.0`/`1.1` cũ), rủi ro hạ cấp (`T10`) | IDA-02, IDA-03, IDA-04, IDA-08 |
| **R-07** | **Vận hành Cloud, TLS, Backup/Restore & Giới hạn Free Tier** | Cao | Cao | **HIGH** | `F-03` (`remote.mjs` + PAT đã thu hồi); `C7` cron dọn dẹp chưa bật (phình bảng `sync_receipts`/`rate_limits`); `C11` signup vẫn mở; Free tier có thể không có backup tự động; `ACCESS EXCLUSIVE` lock khi migrate; `serve-frontend.mjs` path traversal / Windows edge cases | IDA-04, IDA-05, IDA-06 |
| **R-08** | **Sai lệch kỳ vọng UI/UX, Prototype vs Dữ liệu thật & A11y** | Trung bình | Cao | **MEDIUM** | V3.7 trộn trang thật và trang mẫu V3.6; WP-UX V2 là prototype HTML riêng biệt với `V3.7` và `sidepanel`; 4 vấn đề trải nghiệm PO đã gặp ở live demo (`UX-OBS-1..4`); mâu thuẫn kiến trúc 6A vs WP1 | IDA-07 |

### 3.2. Các Khoảng trống Kiểm thử (Test Coverage Gaps) đã phát hiện trong IDA-00

Phân tích lý do vì sao **653/653 test vẫn PASS** nhưng các lỗi nghiêm trọng như `F-01` (Critical) và `F-02` (High) vẫn lọt qua:

1. **Gap-01 — Thiếu kiểm thử tương tác chéo giữa bảng mới và quy trình xoá cũ:** Các test mới (`070_knowledge_v2.test.sql`) chỉ test hàm mới (`delete_all_my_learning_data`), không chạy lại luồng `delete_my_account_data` / `DELETE FROM auth.users` / `DELETE FROM eos.devices` khi có dữ liệu bảng mới → để lọt `F-01`.
2. **Gap-02 — Thiếu kiểm thử giá trị biên toán học & tích luỹ dài hạn:** Không có test cho chuỗi lặp dài (20–100 lượt ôn, 10.000 lượt, mốc năm 2038/53154, khoảng thời gian 0ms / âm / vượt `maxGapMs`, payload sát 1 MiB, chuỗi Unicode kết hợp NFD/ZWSP/RTL/surrogate pair) → để lọt `F-02`.
3. **Gap-03 — Thiếu kiểm thử đồng thời (Concurrency / Race Conditions):** Đa số pgTAP chạy tuần tự trong 1 transaction; chưa test 2 transaction song song đẩy cùng `batchId`, cùng `knowledgeId` ở ngưỡng 20.000 mục (`F-06`), cùng `reviewId`, hoặc vừa xoá tài khoản/thu hồi consent vừa ingest.
4. **Gap-04 — Thiếu kiểm thử lệch đồng hồ (Clock Skew) & Múi giờ xuyên tầng:** `EOS10` dùng `createdAt` client vs `dataClearedAt` server (chính `KNOWN_LIMITATIONS.md §3.1` thừa nhận chưa kiểm sâu); `v_daily_study_time` trên biên 00:00 `Asia/Ho_Chi_Minh` (17:00 UTC) và DST/leap year (`QA-01`, `QA-03`).
5. **Gap-05 — Thiếu kiểm thử bảo mật chủ động (Adversarial Security / Fuzzing):** Chưa có kiểm thử xâm nhập (pentest/fuzz) đối với `eos-api` (HTTP smuggling/method override, oversized headers, malformed UTF-8/NUL bytes `\u0000` vào PostgreSQL `text`/`jsonb`, prototype pollution `__proto__`/`constructor`, bypass `is_forbidden_key` bằng chữ hoa/lồng object, XSS payload trong `sidepanel` & `V3.7`).
6. **Gap-06 — Thiếu kiểm thử hỏng giữa chừng (Crash / Partial Failure / Recovery):** Chưa test Service Worker bị giết đúng giữa lúc ghi IndexedDB và gửi batch HTTP, lỗi DB giữa giao dịch trong pool 1 kết nối qua HTTP thật (`IPV-03` ghi chú chưa tiêm lỗi giữa câu SQL), mất điện/crash trình duyệt khi `Migrations.run` đang chạy dở.
7. **Gap-07 — Thiếu kiểm thử chuỗi nâng cấp đa bước thực tế:** `updateCompat` mới test từng bước đơn `v0.X → v0.4.0` trên fixture đơn giản; chưa test chuỗi tích luỹ `0.1.0 → 0.1.1 → 0.2.0 → 0.3.0 → 0.3.1 → 0.4.0` với dữ liệu import chứa `QA-03`, trùng lịch sử, diagnostics bẩn, và trộn `0.3.1` + `0.4.0` qua HTTP thật (`T11`).
8. **Gap-08 — Thiếu kiểm thử `pg_dump` / `pg_restore` trọn vẹn qua migration `0011`:** `backup` test ở Phase 4 chạy trên 9 migration; chưa xác minh backup/restore đầy đủ sau `0010` và `0011` (đặc biệt khi restore bảng `knowledge_review_log` có trigger `BEFORE UPDATE` và `generated stored column` `normalized_key`).
9. **Gap-09 — Độ phủ DOM STUDY4 thật còn hẹp (mới 1 bài E7):** `PHASE6_CURRENT_STATE_AUDIT.md` xác nhận selector/resultParser/`tagStats`/`questionStatuses` chủ yếu test trên mock fixture; các biến thể layout STUDY4 (`toeic-v2`, IELTS, bài không chấm điểm, hết giờ tự nộp, mất mạng khi nộp) chưa được kiểm thực tế.
10. **Gap-10 — Thiếu kiểm thử trạng thái vận hành Cloud sau Closeout:** Script `remote.mjs verify` chưa bao giờ được test chống lại trạng thái hậu-Phase-5B (`eos_api LOGIN = true`) → để lọt `F-03a`; `run_maintenance` chưa từng chạy trên cloud (`C7`).
11. **Gap-11 — Thiếu kiểm thử cô lập dữ liệu `testData` đồng nhất giữa các tầng:** Như `F-07` đã bộc lộ ở WP1, mỗi bảng/view áp dụng quy tắc lọc `test_data` khác nhau (`0009` lọc, `0011 v_knowledge_progress` quên lọc, `0011 ingest_review_log` không nhất quán với `0007`).
12. **Gap-12 — Môi trường test phụ thuộc ngầm & dễ gãy trên phiên bản mới:** `backend/tests/frontend.test.js` thiếu dependency `playwright` (`F-08`), `extension.e2e.test.js` test #5 gãy trên Chromium 147 (`F-10`).

---

## 4. Findings mới tại IDA-00

Theo nguyên tắc bằng chứng nghiêm ngặt (không gán `NEW` khi chưa chạy thực thi/tái hiện):
- **Số finding `NEW` (có bằng chứng thực thi mới trong IDA-00):** **0** (vì IDA-00 là pha discovery chỉ đọc, chưa chạy adversarial probes của IDA-01..IDA-08).
- **4 Tín hiệu rủi ro phát hiện qua rà soát tĩnh (Pre-Audit Signals — đưa vào hàng đợi xác minh thực thi ngay từ IDA-01..IDA-07):**
  1. **`SIG-01` (liên quan `QA-03`, `QA-04`, `QA-05`):** Cả 3 lỗi Codex mở từ Phase 4/5B đều vẫn còn nguyên dấu vết mã nguồn trên `decfbc8` (`20261216000700_ingestion.sql` không đổi, `perf.mjs:120` vẫn ghi cứng chuỗi Docker image, `serve-frontend.mjs` vẫn thiếu `/favicon.ico`) → sẽ tái xác minh thực thi ở IDA-04, IDA-05, IDA-06.
  2. **`SIG-02` (V3.7 Security Surface):** `docs/phase5/KNOWN_LIMITATIONS.md §2.3–2.4` ghi nhận V3.7 dùng `sessionStorage` cho token và CSP `'unsafe-inline'` → cần kiểm tra toàn bộ sink DOM/HTML trong `frontend/src/connected.js` và `english-os-v3.7-connected-lac.html` ở IDA-05/IDA-07.
  3. **`SIG-03` (Phase 5B Closeout chưa đóng hoàn toàn trên Cloud Dev):** `PHASE5B_CLOSEOUT_CHECKLIST.md` xác nhận trên `english-os-dev` vẫn còn `C2` (dữ liệu E7), `C5`/`C6` (đa thiết bị & trùng lặp cloud chưa kiểm), `C7` (cron dọn dẹp chưa bật), `C11` ("Allow new users to sign up" còn bật) → đưa vào phạm vi đánh giá rủi ro vận hành ở IDA-06 và danh sách Computer Use / PO.
  4. **`SIG-04` (Môi trường test Chromium 147 & `NODE_PATH`):** Đã ghi nhận ở `F-08` và `F-10`; toàn bộ kế hoạch IDA-01..IDA-08 phải chuẩn hoá cách chạy test trên detached worktree để không tạo false positive/false negative.

---

## 5. Danh sách Hạng mục cần Computer Use / Máy thật / PO hỗ trợ

Trong môi trường VM Linux sandbox hiện tại, Antigravity có thể tự chạy **toàn bộ** kiểm thử cục bộ: Node.js, PostgreSQL 17 Docker, pgTAP, `pg_dump`/`pg_restore`, GoTrue + SMTP sink cục bộ, Deno `supabase/edge-runtime`, và Playwright Chromium headless (bao gồm load unpacked extension trên mock fixture).

Các hạng mục sau **không thể kiểm chứng đầy đủ trong sandbox cô lập** và cần **Computer Use** (hoặc PO thao tác trực tiếp khi phê duyệt):

| Mã | Hạng mục cần Computer Use / Máy thật | Giai đoạn IDA | Lý do không thể tự kiểm trong VM | Bằng chứng cần thu thập |
|---|---|---|---|---|
| **CU-01** | **Kiểm chứng selector & parser trên STUDY4 thật** (nhiều dạng đề: TOEIC Practice/Full, `toeic-v2`, IELTS nếu có, trang review, nộp bài hết giờ, hủy nộp) | IDA-01, IDA-03 | Quy định cấm truy cập/dùng dữ liệu STUDY4 thật trong kiểm thử tự động; DNS ngoài bị chặn trong test harness | Xác nhận `pageType`, `progress`, `resultParser`, `reviewDetector`, không thu thập nội dung câu hỏi/đáp án, mascot không che nút nộp bài |
| **CU-02** | **Nâng cấp Chrome Extension tại chỗ trên Chrome thật (Windows/Desktop)** theo chuỗi `v0.3.0 → v0.3.1 → v0.4.0` | IDA-02, IDA-08 | Playwright Chromium tạo profile mới mỗi lần chạy; không kiểm chứng được việc Chrome thật giữ Extension ID, `chrome.storage`, phiên đăng nhập thật và quyền host tuỳ chọn trên Windows (`IPV-03` đã đánh dấu `BLOCKED`) | Extension ID trước/sau giữ nguyên (hoặc quy trình `C4`), không mất phiên/dữ liệu IDB, không mất token đăng nhập |
| **CU-03** | **Khởi chạy `serve-frontend.mjs` & mở V3.7 trên Windows thật** (cả `http://127.0.0.1:8787` lẫn thử `file://` trên máy người dùng không bị policy `ERR_BLOCKED_BY_ADMINISTRATOR`) | IDA-05, IDA-06 | VM chạy Linux; trong môi trường Codex trước đây `file://` bị chính sách quản trị chặn (`FE3 BLOCKED`) | Xác nhận `FE3` cảnh báo `file://` hiển thị đúng, kiểm tra `QA-05` console 404 trên Chrome thật |
| **CU-04** | **Đồng bộ đa thiết bị (2 Chrome profiles thật) & ngắt mạng thực tế (`C5`, `C6`)** | IDA-05, IDA-06, IDA-08 | Sandbox không kết nối Supabase Cloud thật và không mô phỏng đầy đủ Chrome OS sleep/wake + ngắt Wi-Fi vật lý | Xung đột không LWW hiển thị đúng trên 2 profile, ngắt mạng giữa lô không mất/trùng dữ liệu, `EOS10` và tombstone đồng bộ chéo máy |
| **CU-05** | **Kiểm tra cấu hình Supabase Dashboard (`english-os-dev`)** | IDA-06, Pre-G1 | Cấm kết nối Supabase remote từ agent; Dashboard yêu cầu đăng nhập PO | Kiểm tra: (1) Database → Backups (gói Free có snapshot không), (2) Data API → `eos` không nằm trong Exposed schemas, (3) Authentication → `C11` tắt signup, (4) Cron `C7` & dữ liệu `C2` |
| **CU-06** | **Trải nghiệm tương tác trực tiếp WP-UX V2 & đối chiếu 4 ghi nhận UI/UX (`UX-OBS-1..4`) trên màn hình desktop/mobile thật** | IDA-07 | Xác nhận trải nghiệm thực tế của PO đối với tên mặc định, trang luyện đề, nguồn bài đọc và nút tương tác nhân vật LAC | Phê duyệt phân loại từng mục `UX-OBS-1..4`: thuộc phạm vi prototype V3.6/V2 hay lỗi cần sửa ở WP3 |

---

## 6. Xác nhận tuân thủ & Điểm dừng

- Toàn bộ công việc IDA-00 là **chỉ đọc và lập kế hoạch**; **0 file mã nguồn production, migration, schema hay test bị thay đổi**.
- Không kết nối Supabase Cloud, không chạy migration remote, không deploy, không dùng dữ liệu STUDY4 thật, không chạm nhánh của Claude Code hay Codex.
- Kế hoạch triển khai chi tiết từng bước nằm tại [IDA_MASTER_PLAN.md](./IDA_MASTER_PLAN.md).
- **Đang dừng tại cuối IDA-00 — chờ PO nghiệm thu và phê duyệt trước khi bắt đầu IDA-01.**
