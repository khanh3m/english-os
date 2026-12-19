# IDA_MASTER_PLAN — Kế hoạch Tổng thể Independent Deep Audit (ENGLISH OS)

| Mục | Giá trị |
|---|---|
| **Nhánh kiểm toán** | `antigravity/independent-deep-audit` (khởi tạo từ `decfbc894c615ca9d05e57f164c5115191e759c3`) |
| **Phạm vi kiểm toán** | Toàn bộ lịch sử phát triển từ **Phase 1 (`70e9cb8`)** đến **Phase 6B WP1 (`decfbc8`)** + đối chiếu **Codex QA (`23e9f02`)** |
| **Nguyên tắc tuyệt đối** | Không sửa source production • Không merge/sửa nhánh Claude Code hoặc Codex • Không kết nối/sửa Supabase remote • Không deploy • Không dùng dữ liệu STUDY4 thật • Bảo toàn baseline V3.6 |
| **Cấu trúc đầu ra** | Chỉ bổ sung tài liệu kiểm toán (`IDA-*.md`), QA scripts độc lập, synthetic fixtures và bằng chứng trên nhánh `antigravity/independent-deep-audit` |

---

## 1. Mục tiêu và Triết lý Kiểm toán

1. **Không mặc định hệ thống đúng chỉ vì 653/653 test đều PASS:** Như đợt kiểm toán WP1 đã chứng minh (`F-01` Critical và `F-02` High lọt qua toàn bộ suite hiện hữu), mỗi IDA bắt buộc kết hợp đọc mã nguồn, chạy lại regression, phân tích điểm mù coverage và viết **adversarial probes độc lập**.
2. **Phân biệt rõ lỗi lịch sử và lỗi còn tồn tại:** Mọi finding phát hiện ở snapshot cũ (`70e9cb8`..`14653aa`) đều phải được kiểm tra lại trên checkpoint mới nhất có liên quan (`decfbc8` hoặc `14653aa`) để gắn nhãn chính xác `HISTORICAL_FIXED` hay `STILL_OPEN`.
3. **Mọi kết luận phải gắn với bằng chứng tái hiện được:** Không bao giờ đánh dấu `PASS` cho hạng mục chưa chạy; phân biệt rạch ròi giữa kiểm thử thực tế (runtime), phân tích tĩnh (static), `BLOCKED` (do ranh giới/môi trường) và `ENV_ONLY` (đã chứng minh A/B).

---

## 2. Quy chuẩn Tổ chức Môi trường, Nhánh và Quản lý Findings

### 2.1. Chiến lược cô lập Snapshot (Detached Worktrees)

- Nhánh `antigravity/independent-deep-audit` chỉ chứa tài liệu kiểm toán, QA probe scripts và báo cáo (`docs/ida/`, `IDA-*.md`).
- Mỗi snapshot lịch sử (`70e9cb8`, `b14868e`, `6762ad2`, `aad77aa`, `c6914fa`, `4a4cade`, `f145047`, `5a6c606`, `400e790`, `14653aa`, `decfbc8`) sẽ được mở trong **detached worktree tạm** ngoài repo chính, chạy trên **database PostgreSQL 17 tạm riêng biệt** (drop sạch sau mỗi đợt), và gỡ worktree ngay sau khi thu thập bằng chứng.
- Nhánh chính của Claude Code, Codex và `backup/ipv-04-validation` được giữ nguyên vẹn 100%.

### 2.2. Chuẩn quản lý Finding (Taxonomy & Template bắt buộc)

Mỗi finding trong toàn bộ chiến dịch IDA phải tuân thủ cấu trúc thống nhất:

- **ID duy nhất:** `IDA-<NN>-<SEQ>` (ví dụ `IDA-04-001`, `IDA-05-002`). Các finding đã tồn tại trước IDA giữ mã gốc (`QA-01..05`, `F-01..10`) và được ánh xạ chéo trong sổ tổng hợp `IDA-09`.
- **Mức độ nghiêm trọng:** `Critical` | `High` | `Medium` | `Low`.
- **Phân loại nguồn gốc:**
  - `NEW`: Lỗi mới được phát hiện bởi Antigravity kèm bằng chứng tái hiện thực tế.
  - `KNOWN`: Lỗi đã được Codex (`23e9f02`) hoặc Antigravity WP1 (`490b515`) ghi nhận trước đó (cập nhật trạng thái xác minh mới nhất).
- **Trạng thái vòng đời trên phiên bản mới nhất:**
  - `STILL_OPEN`: Còn tái hiện trên checkpoint mới nhất (`decfbc8` / `14653aa`).
  - `HISTORICAL_FIXED`: Chỉ tái hiện trên snapshot lịch sử, đã được vá trên bản mới (ghi rõ commit vá và bằng chứng xác minh).
  - `ENV_ONLY`: Sai khác do môi trường test/trình duyệt, đã có bằng chứng đối chiếu A/B.
  - `BLOCKED`: Chưa thể tái hiện do ranh giới môi trường (cần Computer Use / PO).
- **10 trường bắt buộc cho mỗi finding:** (1) ID & Phân loại (`NEW`/`KNOWN`, `STILL_OPEN`/`HISTORICAL_FIXED`), (2) Severity, (3) Snapshot/Commit bị ảnh hưởng & Commit mới nhất đã xác minh, (4) File & số dòng mã, (5) Nguyên nhân gốc, (6) Bước tái hiện tối thiểu (lệnh/payload tổng hợp), (7) Expected vs Actual, (8) Tác động (người dùng / dữ liệu / bảo mật / vận hành), (9) Bằng chứng đầu ra thực tế, (10) Đề xuất khắc phục & Giới hạn kiểm thử.

---

## 3. Lộ trình Chi tiết 9 Giai đoạn (IDA-01 → IDA-09)

### Wave 1 — Extension, DOM, Tracking & Local Storage (`IDA-01` → `IDA-03`)

#### **IDA-01: Phase 1 — STUDY4 DOM & Selector**
- **Snapshot:** `70e9cb8` (đối chiếu sang `decfbc8`).
- **Tài liệu & Mã rà soát:** `STUDY4_DOM_REPORT.md`, `STUDY4_EVENT_MAP.md`, `STUDY4_FEASIBILITY_REPORT.md`, `STUDY4_SELECTOR_MAP.json`, `study4_dom_probe.js`, đối chiếu với `lac-copilot/extension/src/content/selectors.js`, `detector.js`, `resultParser.js`, `reviewDetector.js`.
- **Regression:** `lac-copilot` DOM test suite (`27/27`).
- **Adversarial Probes thiết kế riêng:**
  - `P01-1`: Mutation/Drift fuzzing — DOM STUDY4 thiếu thẻ, đổi thứ tự, lồng thêm wrapper, trang lỗi 404/500/login giả dạng URL `/tests/.../`.
  - `P01-2`: Privacy/Copyright boundary — nhúng nội dung câu hỏi, đáp án, transcript giả vào DOM để kiểm chứng không có chữ nào rò vào payload event/review/result.
  - `P01-3`: Malicious DOM injection — chèn payload XSS (`<img onerror=...>`, `javascript:...`) vào tiêu đề bài thi, `partLabel`, `qid` để kiểm tra phản ứng parser & sanitizer.
- **Đầu ra:** `docs/ida/IDA-01_REPORT.md`.

#### **IDA-02: Phase 2 & 2.1 — Chrome Extension (MV3 Architecture & Hardening)**
- **Snapshot:** `b14868e` (`v0.1.0`), `6762ad2` (`v0.1.1`) — đối chiếu sang `aad77aa`, `f145047`, `decfbc8`.
- **Tài liệu & Mã rà soát:** `manifest.json`, `service-worker.js`, `router.js`, `db.js`, `storage.js`, `diagnostics.js`, `sidepanel/*`, `content/mascot.js`, `ACCEPTANCE_FIX_REPORT.md`, `IPV-00-01.md`.
- **Regression:** `test:unit`, `test:dom`, `test:e2e` (ghi nhận rõ kiểm soát môi trường Chromium 147 đối với `F-10`).
- **Adversarial Probes thiết kế riêng:**
  - `P02-1`: Message router privilege escalation — gửi message nội bộ (ví dụ lệnh xoá DB, thay đổi settings, đọc token/diagnostics) từ `sender` giả mạo là content script (`tab` untrusted) thay vì extension page.
  - `P02-2`: Side panel XSS & DOM injection — bơm payload HTML/JS vào tiêu đề phiên, ghi chú, tag, tiêu đề kiến thức và kiểm tra mọi điểm render (`innerHTML` vs `textContent`).
  - `P02-3`: Diagnostics & Privacy sanitization — mở rộng `QA-02` thử JWT giả, API key, email Unicode, URL chứa query token, stack trace trong mọi nhánh lỗi (`recordError`, `extra`).
  - `P02-4`: Service Worker crash/restart & Quota — mô phỏng SW restart giữa chừng khi đang ghi event/outbox, kiểm tra trùng lặp và mất dữ liệu.
- **Đầu ra:** `docs/ida/IDA-02_REPORT.md`.

#### **IDA-03: Phase 3 — Tracking, Time Recording, Exam Results & Knowledge Bank**
- **Snapshot:** `aad77aa` (`v0.2.0`) — đối chiếu sang `14653aa`, `decfbc8`.
- **Tài liệu & Mã rà soát:** `sessionTracker.js`, `timeTracker.js`, `resultParser.js`, `compatEngine.js`, `migrations.js`, `jsonExport.js`, `knowledgeModel.js`, `TEST_REPORT.md`.
- **Regression:** Toàn bộ `lac-copilot` unit/DOM/E2E trên `aad77aa` và `decfbc8`.
- **Adversarial Probes thiết kế riêng:**
  - `P03-1`: Time Interval Edge Cases — 3 tab song song chồng lấn, đồng hồ hệ thống nhảy lùi/nhảy tới (+2h / -1h), phiên bắc cầu qua 00:00 giờ Việt Nam (`Asia/Ho_Chi_Minh`) và 00:00 UTC, khoảng 0ms / khoảng âm / vượt `maxGapMs`.
  - `P03-2`: Submit State Machine Abuse — hủy nộp liên tiếp, mở 2 tab cùng `testId`, mở trang kết quả cũ trên tab đang `SUBMIT_PENDING`, reload nhiều lần, đóng tab đột ngột.
  - `P03-3`: Result Parser Boundary — bài 0 câu đúng, 200/200, điểm `null`/rỗng/NaN, HTML lỗi cú pháp, số liệu mâu thuẫn (`correct + wrong + skipped != total`).
  - `P03-4`: Knowledge Bank & JSON Import/Export Adversarial — import file thiếu/thừa field, ngày biên (`2026-02-29`, `2026-02-30`, `2024-02-29`), file > kích thước lớn, trùng tiêu đề khác kiểu chữ/dấu cách, dữ liệu `testData: true` lẫn vào export thường.
- **Đầu ra:** `docs/ida/IDA-03_REPORT.md`.

---

### Wave 2 — Central DB, Backend API & Cloud Integration (`IDA-04` → `IDA-06`)

#### **IDA-04: Phase 4 — Central Database**
- **Snapshot:** `c6914fa` (`central-db v0.1.0`, 9 migration) — đối chiếu sang `4a4cade` (`0010`) và `decfbc8` (`0011`).
- **Tài liệu & Mã rà soát:** Migrations `0001`–`0009` (+ `0010`/`0011`), `DATABASE_ARCHITECTURE.md`, `DATABASE_SECURITY_REPORT.md`, `RLS_POLICY_MATRIX.md`, `BACKUP_RECOVERY_GUIDE.md`, Codex `IPV-02.md`.
- **Regression:** `central-db` pgTAP (160 trên `c6914fa`, 272 trên `decfbc8`) + Node tests (30 / 43).
- **Adversarial Probes thiết kế riêng:**
  - `P04-1`: RLS & `SECURITY DEFINER` Audit — kiểm tra toàn bộ hàm `SECURITY DEFINER` (search_path, SQL injection qua dynamic SQL như `export_page`, quyền `anon`/`authenticated`/`eos_api`), kiểm tra truy cập chéo tenant trên mọi bảng/view/RPC.
  - `P04-2`: Concurrency & Deadlock Probes — 2 kết nối song song đẩy cùng `batchId` khác nội dung, đẩy trùng `eventId`, cập nhật cùng `knowledge_id` cùng `baseRevision`, vượt trần bản ghi song song.
  - `P04-3`: `v_daily_study_time` Parity & Boundary — đối chiếu thuật toán hợp khoảng SQL với JS trên khoảng chồng lấn phức tạp, phiên vắt qua nửa đêm theo `profiles.timezone`, và cô lập `test_data`.
  - `P04-4`: `QA-03` Deep Trace & Malformed Inputs — tái hiện hai chiều lệch timestamp trên `c6914fa` và `decfbc8`; fuzz NUL byte `\u0000`, JSON lồng sâu 50 cấp, số nguyên `bigint` tràn, Unicode control chars.
  - `P04-5`: Full `pg_dump` / `pg_restore` Roundtrip trên DB `0.1`, `0.2` và `0.3` (có dữ liệu thật tổng hợp + `knowledge_review_log` + tombstone) để kiểm tra phục hồi thực tế.
- **Đầu ra:** `docs/ida/IDA-04_REPORT.md`.

#### **IDA-05: Phase 5A — Backend (`eos-api`), Auth & Sync**
- **Snapshot:** `4a4cade` (`backend v0.1.0`, `ext v0.3.0`) — đối chiếu sang `f145047` và `decfbc8`.
- **Tài liệu & Mã rà soát:** `backend/supabase/functions/_shared/eos/*`, `lac-copilot/extension/src/background/cloudSync.js`, `syncPolicy.js`, `frontend/src/connected.js`, `BACKEND_SECURITY_REPORT.md`, `SYNC_CONFLICT_MODEL.md`, Codex `IPV-03.md`.
- **Regression:** `backend` full suite (`54/54` + `edge:smoke 7/7`).
- **Adversarial Probes thiết kế riêng:**
  - `P05-1`: Auth & JWT Hardening — `alg: none`, `HS256` với public key, `kid` injection, `sub` trống/không phải UUID, token trong query/cookie, `nbf`/`exp` biên, JWKS cache poisoning/key rotation, log scrubbing kiểm tra rò token/email.
  - `P05-2`: Connection Pool Role Leakage under Fault Injection — tiêm lỗi SQL giữa giao dịch trên pool 1 kết nối qua HTTP thật xen kẽ User A / User B để xác nhận không rò `role` hay `request.jwt.claim.sub`.
  - `P05-3`: API Abuse & Rate Limiting — bypass IP limiter bằng `X-Forwarded-For` spoofing, body streaming không có `Content-Length` vượt 1 MiB, sai `Content-Type`/charset, HTTP method lạ, path traversal/double encoding trên route params, lỗi DB không lộ SQLSTATE.
  - `P05-4`: Sync Engine, Retry Storm, Conflict & `EOS10` Clock Skew — mô phỏng mất phản hồi HTTP sau commit, 429 `Retry-After`, xung đột chỉnh sửa đồng thời 2 thiết bị (không LWW), `EOS10` khi đồng hồ client lệch ±15 phút so với `dataClearedAt` server.
  - `P05-5`: V3.7 Connected Frontend Security — kiểm tra XSS qua dữ liệu trả về từ API (`testTitle`, `knowledge.title`, `note`), kiểm tra CSP, `sessionStorage` cleanup khi logout/401, CORS preflight với origin giả mạo (`https://127.0.0.1:8787.evil.com`).
- **Đầu ra:** `docs/ida/IDA-05_REPORT.md`.

#### **IDA-06: Phase 5B — Cloud Integration, Packaging & Operational Safety**
- **Snapshot:** `f145047` và `5a6c606` (WP0 closeout) — đối chiếu sang `decfbc8`.
- **Tài liệu & Mã rà soát:** `backend/scripts/remote-deploy.mjs`, `serve-frontend.mjs`, `central-db/scripts/remote.mjs`, `backend/supabase/functions/_shared/eos/db.js` (TLS), `PHASE5B_CLOUD_INTEGRATION_REPORT.md`, `PHASE5B_CLOSEOUT_CHECKLIST.md`, `WP0_EXTENSION_ID_PLAN.md`, `release/phase5b/*`.
- **Regression:** TLS tests (`TLS1`–`TLS4`), `serveFrontend` (`SF1`–`SF4`), kiểm tra checksum `SHA256SUMS` & tái dựng archive `C12`.
- **Adversarial Probes thiết kế riêng:**
  - `P06-1`: `serve-frontend.mjs` Security — path traversal (`/%2e%2e/`, `\\..\\`, symlink), Host header injection, `QA-05` `/favicon.ico`, bind interface kiểm chứng chỉ `127.0.0.1`.
  - `P06-2`: `remote.mjs` & `remote-deploy.mjs` Guardrails — thử truyền ref lạ, thiếu `--confirm`, SQL có `BEGIN/COMMIT` tường minh, lỗi giữa chừng (atomicity), trạng thái hậu-5B (`F-03a`), kiểm tra rò secret trong stdout/stderr.
  - `P06-3`: TLS Fail-Closed Edge Cases — biến thể URL PostgreSQL (`sslmode=disable`, `prefer`, `allow`, `require`), IPv6/hostname nội bộ vs từ xa, CA PEM lỗi/hết hạn/chuỗi nhiều chứng chỉ.
  - `P06-4`: Operational Readiness Audit — rà soát tác động lâu dài của các mục closeout còn mở (`C2`, `C3`, `C4`, `C5`, `C6`, `C7`, `C11`), tăng trưởng bảng khi thiếu cron `run_maintenance`, và giới hạn Free Tier.
- **Đầu ra:** `docs/ida/IDA-06_REPORT.md`.

---

### Wave 3 — Phase 6A/WP-UX V2, Cross-Phase Integration & Consolidated Report (`IDA-07` → `IDA-09`)

#### **IDA-07: Phase 6A & WP-UX V2**
- **Snapshot:** `400e790`, `54eea57`, `14653aa` — đối chiếu sang `decfbc8`.
- **Tài liệu & Mã rà soát:** Toàn bộ `docs/phase6/*.md`, `frontend/prototype6/*`, `frontend/check-prototype6.mjs`, `ANTIGRAVITY-IPV-04-REPORT.md`.
- **Adversarial Probes thiết kế riêng:**
  - `P07-1`: Architecture Consistency Audit — đối chiếu toàn bộ cam kết trong `PHASE6_PRODUCT_REQUIREMENTS.md` & `PHASE6_KNOWLEDGE_ARCHITECTURE.md` với triển khai thực tế của `ADR-0006` và WP1 (tìm mọi điểm lệch chưa được ghi nhận).
  - `P07-2`: Prototype V2 Code & Security Audit — chạy `check-prototype6.mjs`, kiểm tra XSS qua dữ liệu nhập tay trong prototype, hỏng `localStorage` (corrupted JSON / quota full), responsive 280px–1440px, dark/light contrast, phím tắt xung đột khi focus ô input.
  - `P07-3`: Triage chi tiết 4 vấn đề PO phát hiện khi trải nghiệm trực tiếp (`UX-OBS-1..4`: tên mặc định "Minh", trang luyện đề trống, nguồn bài đọc không phản hồi, nhân vật LAC click lần 2 không hoàn nguyên) — truy ngược dòng mã chính xác trong V3.6/V2 để phân rõ "giới hạn prototype" vs "lỗi thực sự".
- **Đầu ra:** `docs/ida/IDA-07_REPORT.md`.

#### **IDA-08: Cross-Phase Integration & Long-Term Compatibility**
- **Snapshot:** Toàn chuỗi `v0.1.0 (b14868e) → v0.1.1 (6762ad2) → v0.2.0 (aad77aa) → v0.3.0 (4a4cade) → v0.3.1 (f145047) → v0.4.0 (decfbc8)` và DB `0.1 (c6914fa) → 0.2 (4a4cade) → 0.3 (decfbc8)`.
- **Adversarial Probes thiết kế riêng:**
  - `P08-1`: Multi-hop Upgrade Chain — khởi tạo dữ liệu tổng hợp từ `v0.1.0`, nâng cấp nối tiếp qua tất cả 6 phiên bản extension (tích luỹ thêm dữ liệu ở mỗi mốc) và xác minh không mất bản ghi, không lỗi schema, không lọt định danh cũ.
  - `P08-2`: Full Matrix Coexistence — chạy đồng thời client `0.3.1` (từ `f145047`) và client `0.4.0` (từ `decfbc8`) cùng 1 tài khoản qua `backend v0.1.0` trên DB `0.3.0` (`0011`), bao gồm sửa đồng thời, xoá chọn lọc, xoá toàn bộ `EOS10`, nhập export cũ `1.0`/`1.1`/`1.2` vào `0.4.0` rồi đồng bộ lên server.
  - `P08-3`: Cross-Layer Parity — đối chiếu đồng thời 3 phép tính lõi giữa Extension JS ↔ Backend ↔ PostgreSQL: (a) tổng thời gian học theo ngày (`v_daily_study_time`), (b) chuẩn hoá khoá `normalized_key`/`sense_key`, (c) phát lại SRS (`reviewLog` ↔ `srs_replay`).
  - `P08-4`: Tích hợp kiểm tra chéo toàn bộ 10 findings WP1 (`F-01`..`F-10`) với hành vi của các phase trước.
- **Đầu ra:** `docs/ida/IDA-08_REPORT.md`.

#### **IDA-09: Consolidated Independent Deep Audit Report**
- Tổng hợp toàn bộ findings `IDA-01`..`IDA-08` + WP1 (`F-01`..`F-10`) + Codex (`QA-01`..`QA-05`).
- Phân tách dứt khoát 2 bảng:
  1. **Active Risk Backlog (`STILL_OPEN` trên phiên bản mới nhất)** — sắp xếp theo ưu tiên: **P0 Chặn G1** → **P1 Chặn WP2–WP4** → **P2 Trước sử dụng thực tế lâu dài (Production Readiness)** → **P3 Bảo trì**.
  2. **Historical Findings (`HISTORICAL_FIXED` & `ENV_ONLY`)** — làm bằng chứng truy vết lịch sử.
- Đánh giá tổng thể độ sẵn sàng cho vận hành lâu dài (Stability, Security, Data Integrity, Recoverability) và bộ kịch bản bàn giao cho **Computer Use** (`CU-01`..`CU-06`).
- **Đầu ra:** `IDA-09_CONSOLIDATED_AUDIT_REPORT.md` (và file phụ lục máy đọc được `docs/ida/findings-registry.json`).

---

## 4. Cổng Phê duyệt PO (Execution Gates)

| Gate | Điểm dừng | Đầu ra cần PO duyệt |
|---|---|---|
| **Gate 0 (Hiện tại)** | Sau **IDA-00** | `IDA-00_REPORT.md` + `IDA_MASTER_PLAN.md` → PO duyệt mở **Wave 1 (`IDA-01`..`IDA-03`)** (hoặc yêu cầu điều chỉnh phạm vi) |
| **Gate 1** | Sau **Wave 1 (`IDA-01`..`IDA-03`)** | 3 báo cáo + probe scripts Extension/DOM/Tracking → PO duyệt mở **Wave 2 (`IDA-04`..`IDA-06`)** |
| **Gate 2** | Sau **Wave 2 (`IDA-04`..`IDA-06`)** | 3 báo cáo + probe scripts DB/Backend/Cloud → PO duyệt mở **Wave 3 (`IDA-07`..`IDA-09`)** |
| **Gate 3 (Nghiệm thu cuối)** | Sau **Wave 3 (`IDA-07`..`IDA-09`)** | `IDA-09_CONSOLIDATED_AUDIT_REPORT.md` + danh sách Computer Use + lộ trình vá bàn giao Claude Code / Codex |

*(Lưu ý: Nếu PO muốn chạy liên tục không dừng giữa Wave 1–3, chỉ cần xác nhận khi duyệt Gate 0.)*
