# ENGLISH OS — G1 FINAL INDEPENDENT RE-QA REPORT (0011–0016 / DB 0.3.5)

- **Auditor:** Antigravity (Independent Deep Auditor)
- **Target Branch & Pinned HEAD:** `feature/phase6c-final-stabilization` @ `ac005a5` (full SHA verified via `git rev-parse`)
- **QA Branch:** `antigravity/g1-final-requa`
- **Target Package:** Migrations `0011–0016` (10 → 16), Target `db_version = 0.3.5`, `srs_algorithm_version = 2`
- **Date (UTC):** 2026-12-22
- **Environment:** Dedicated local Linux VM (Ubuntu 24.04), Node.js v22.23.5, Docker `supabase/postgres:17.12.0.006`, `supabase/gotrue:v2.199.0`, `supabase/edge-runtime:v1.82.0`, Playwright Chromium, `axe-core` 4.14.1. **100% local, synthetic data only. Zero remote Supabase / STUDY4 access. Zero production source edits.**

---

## 1. Executive Summary & Separate Verdicts

| Hạng mục đánh giá | Kết luận độc lập | Căn cứ kỹ thuật ngắn gọn |
|---|---|---|
| **1. Migration `0015`** (`20261222000100_g1_stabilization.sql`, bản Codex, SHA `40a4b734…fb54a2`, DB `0.3.4`) | **CONDITIONAL PASS** | Checksum bảo toàn 100% so với `e91401b`. Đóng `G1-F-01` (filter delete vs knowledge ingest), `G1-F-02` (profile-less `23503`), `G1-F-03/04` (`srs_replay` dedupe/legacy). **Không đủ áp độc lập** vì còn hở `INT-G1-R01` (xoá phiên ↔ event muộn), `INT-G1-R02`, `INT-G1-R03` (`review_conflict`), và `INT-G1-R04` (chứng minh thực nghiệm split-brain dưới `REPEATABLE READ` trong `DEEP-02`). Bắt buộc đi cùng `0016`; nếu dừng giữa chừng ở `15/0.3.4`, giữ tạm dừng đồng bộ như `WP1_G1_MIGRATION_PLAN.md` §R.3. |
| **2. Migration `0016`** (`20261222000200_final_stabilization.sql`, SHA `051ad6e8…f29dcc`, DB `0.3.5`) | **PASS** | Chỉ `create or replace` 7 hàm (bảo toàn chữ ký, owner, ACL, `search_path=""`) + `db_version = '0.3.5'`; không sửa 0001–0015. Đóng dứt điểm `INT-G1-R01`–`R05`, `WP12-F01` (`DEEP-01..03, 06..09`). Đã chứng minh thực nghiệm `INT-G1-R04` (`DEEP-02`). Phát hiện 1 lỗi Medium không chặn G1 kế thừa từ `0011:614` (`G1-FINAL-F01`: deadlock `40P01` đa thiết bị trong `ingest_review_log`, không mất/hỏng dữ liệu, có retry `503`). |
| **3. Gói nâng cấp `10 → 16`** (`0011–0016`, DB `0.2.0 → 0.3.5`) | **PASS** | Toàn bộ 16 SHA-256 khớp tuyệt đối; nâng cấp từng chặng `10→11→12→13→14→15→16` bảo toàn 100% snapshot MD5 & parity `0` (`REH-01..03`, `DEEP-10`); diễn tập lỗi giả lập tại `0013`, `0015`, `0016` rollback nguyên tử và forward-resume an toàn về `0.3.5`; tương thích ngược verified với Backend `0.1.0`/`0.2.0` và Extension `0.3.1`/`0.4.0` (`COMPAT-01..03`). |
| **4. G1 Local Readiness** | **GO (Local Only)** | **0 Critical, 0 High.** Toàn bộ **1115/1115** regression PASS, **93/93** sidepanel stability loop (3×) PASS, **10/10** WP8 UI re-verification probes PASS, **22/22** probe G1 gốc `c8b4787` PASS, **8/10** deep-audit probes PASS (2 fail là 2 phát hiện mới non-blocking `G1-FINAL-F01` Medium & `G1-FINAL-F02` Low). **Remote G1 vẫn giữ NO-GO cho đến khi PO cấp phê duyệt riêng và hoàn tất đủ điều kiện tiền G1 (§6).** |

---

## 2. Xác minh độc lập Regression Suite & Stability Loop (`ac005a5`)

| Bộ kiểm thử | Kết quả độc lập Antigravity | So với báo cáo Claude Code | Log bằng chứng |
|---|---|---|---|
| `central-db` pgTAP (12 file) | **427 / 427 PASS** (0 fail, 0 skip) | Khớp (427/427) | `evidence/regression-central-db.txt` |
| `central-db` Node | **108 / 108 PASS** (0 fail, 0 skip) | Khớp (108/108) | `evidence/regression-central-db.txt` |
| `lac-copilot` Unit | **358 / 358 PASS** (0 fail, 0 skip) | Khớp (358/358) | `evidence/regression-lac-copilot.txt` |
| `lac-copilot` DOM | **32 / 32 PASS** (0 fail, 0 skip) | Khớp (32/32) | `evidence/regression-lac-copilot.txt` |
| `lac-copilot` E2E (`axe-core` bật) | **82 / 82 PASS** (0 fail, 0 skip) | Khớp (82/82; `WP6-E10` & `E10b` xanh) | `evidence/regression-lac-copilot.txt` |
| `backend` (API + FE8 + TLS + OPS) | **101 / 101 PASS** (0 fail, 0 skip) | Khớp (101/101) | `evidence/regression-backend.txt` |
| `backend` Edge Runtime Smoke | **7 / 7 PASS** (`"ok": true`) | Khớp (7/7) | `evidence/regression-backend.txt` |
| **Tổng Regression Suite** | **1115 / 1115 PASS (0 FAIL, 0 SKIP)** | **Xác nhận khớp 100%** | — |
| **Side Panel Stability Loop (3× lặp)** (`wp6Summary`, `noteDraft`, `wp5Review`) | **93 / 93 PASS** (31/31 × 3 vòng, 0 flake) | Xác minh độc lập `WP6-F04`, `CX-G1-01`, `FS-RV-01` | `evidence/sidepanel-loop-3x.txt` |

---

## 3. Kiểm toán độc lập các trọng tâm kỹ thuật

### 3.1 Bảo toàn Checksum `0001–0016` và Kiểm toán `antigravity-0016.patch`
- **Checksums:** `git diff 944fec8..ac005a5` trên `0001–0014` = `0` dòng; `git diff e91401b..ac005a5` trên `0015` = `0` dòng; `sha256sum -c docs/phase6/fs-evidence/checksums.sha256` = **21/21 OK** (16 migration + V3.6 + V3.7 + V3.8 Connected + V3.8 Demo + extension preview zip).
- **Kiểm toán `docs/phase6/fs-evidence/antigravity-0016.patch`:** Đã kiểm từng dòng trước khi sử dụng. **Kết luận: HỢP LỆ — KHÔNG nới assertion để che lỗi.**
  - Chỉ cập nhật hằng số gói 16 (`16` file, `0.3.5`, thêm SHA `0015`, `resumedCount === 4`, `SRS-06 applied === 3` tương ứng áp `0014+0015+0016` sau mốc 13, dùng `uidB` cho bước `≥ 15` để tránh rate-limit 5 yêu cầu privacy/giờ của `uidA`).
  - Ở `G1M-04`, patch thực tế **siết chặt hơn** (khẳng định `blockedOnAdvisoryLock && deleted_on_server`).

### 3.2 Thiết kế khoá `eos:user_data:<uid>`, Thứ tự khoá & Mọi đường ghi/xoá (`INT-G1-R01`, `INT-G1-R02`)
- **Mọi đường nạp:** Kiểm tra toàn bộ mã nguồn `0007–0016` và `backend/supabase/functions/_shared/eos/routes.js`: chỉ có 3 hàm nạp dữ liệu học tập (`eos.ingest_event_batch`, `eos.ingest_entity_snapshots`, `eos.ingest_review_log`), **100% đều đi qua `eos.begin_sync_batch`** (lấy `pg_advisory_xact_lock_shared('eos:user_data:' || uid)`).
- **Thứ tự khoá giữa Xoá ↔ Nạp:**
  - `ingest_entity_snapshots(T)` lấy `EX(knowledge_cap / snapshot:T)` → `SH(user_data)` → khoá chi tiết.
  - `delete_my_records(T)` / `delete_my_knowledge_by_filter` / `delete_all_my_learning_data` lấy `EX(knowledge_cap < snapshot:note < result < review_item < session)` → `EX(user_data)`.
  - `delete_my_account_data` lấy `EX(user_data)` → `FOR UPDATE` trên `eos.profiles`.
  - Đồ thị khoá giữa **mọi cặp Xoá ↔ Nạp** và **Xoá ↔ Xoá** là **DAG không chu trình** — được xác nhận thực tế qua **6 cặp lock-barrier 2 kết nối (`DEEP-03`)**: cả 6/6 đều chứng kiến `pg_locks.granted = false` trước commit, `0` event mồ côi, `0` lượt ôn mồ côi, `0` hồi sinh, `INT-G1-R02` trả `deleted_on_server` (không còn `constraint:…_fkey`).
- **Phát hiện mới về chu trình khoá giữa Nạp ↔ Nạp (`G1-FINAL-F01` — MEDIUM, non-blocking):**
  - Vì `eos.ingest_review_log` chỉ lấy `SH(user_data)` (cho phép nhiều thiết bị đẩy nhật ký ôn song song) rồi vòng lặp `for e in select x from jsonb_array_elements(p_entries)` (`0011:569, 614`) lấy `pg_advisory_xact_lock(uid || '|review|' || kid)` theo **thứ tự đầu vào chưa sắp xếp**, 2 thiết bị gửi đồng thời `[K1..K20]` và `[K20..K1]` gây **30/30 deadlock `SQLSTATE 40P01` (`DEEP-04`)**.
  - **Đánh giá rủi ro:** Không gây mất dữ liệu, không gây split-brain, không rò tenant; PostgreSQL rollback nguyên tử một giao dịch và `backend` (`errors.js:53`) ánh xạ `40P01` → `503 service_unavailable` (`retry: 'backoff'`). Đề xuất khắc phục trong migration tiến `0017` sau G1 (pre-lock `SELECT DISTINCT kid ORDER BY kid` trước vòng lặp).

### 3.3 Đánh giá thực nghiệm `INT-G1-R04` (Chặn mức cô lập khác `READ COMMITTED`)
- Tài liệu bàn giao của Claude Code mới dừng ở **phân tích lý thuyết** cho `INT-G1-R04`. Antigravity đã kiểm chứng thực nghiệm trực tiếp trong **`DEEP-02`**:
  - **Phát hiện quan trọng:** Với `eos.knowledge_entries`, `REPEATABLE READ` tình cờ bị `40001` chặn nhờ xung đột ghi cùng dòng `eos.change_counters` (trigger `trg_change_seq`). **NHƯNG với `eos.learning_events` (không có trigger `change_counters`), split-brain XẢY RA THẬT DƯỚI `REPEATABLE READ`!**
  - **Tái hiện sống trên DB `0015` (`DEEP-02`):** Conn 1 mở `BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT 1;` (ghim snapshot trước xoá) → Conn 2 chạy `delete_my_records('session', [sid])` và COMMIT (ghi bia mộ phiên) → Conn 1 gọi `ingest_event_batch` cho `sid` → đọc `eos.data_tombstones` theo snapshot cũ thấy `0` bia mộ và **COMMIT thành công `1` event mồ côi song song với bia mộ phiên (`rrSplitBrainProvenOn0015: true`)**.
  - **Xác minh trên DB `0016` (`DEEP-02`):** Cả **14/14 tổ hợp** (`REPEATABLE READ` + `SERIALIZABLE` × 7 đường nạp/xoá) đều bị chặn sạch bằng **`SQLSTATE 0A000` (`eos:isolation_unsupported`)**.
  - **Kết luận về `INT-G1-R04`:** **ĐỒNG Ý VÀ XÁC NHẬN CHÍNH ĐÁNG BẰNG BẰNG CHỨNG THỰC NGHIỆM.** Việc chặn mức cô lập khác `READ COMMITTED` là bắt buộc về mặt đúng đắn để bảo toàn bất biến Q1, và không ảnh hưởng đường chạy thật (Supabase/PostgREST/`eos-api` chạy `READ COMMITTED`).

### 3.4 Bảo mật, RLS, Tenant Isolation, SRS v2 & WP8 Dashboard Re-Verification
- **Security / RLS (`DEEP-01`, `DEEP-09`, `G1M-02`, `G1M-05`):** 21/21 bảng bật RLS; 15/15 view dùng `security_invoker = true`; 41/41 hàm `SECURITY DEFINER` đặt `search_path=""`; `anon` bị từ chối `42501` trên toàn bộ schema/hàm; `begin_sync_batch` thu hồi EXECUTE từ `anon` và `authenticated`; khoá độc quyền `delete_all` của User A không chặn User B (`40 ms` với `lock_timeout 500ms`).
- **SRS v2 (`DEEP-07`, `SRS-01..10`):** 500 chuỗi / 10.039 lượt fuzzing JS↔SQL = **0 sai lệch**; `INT-G1-R03` phát hiện xung đột `22023 eos:review_conflict` trên đủ **8/8 trường nội dung**; 40/40 hoán vị hội tụ giống JS; giới hạn 3.650 ngày và 10.000 lượt/mục (`CX-WP11-01`) PASS.
- **Tái xác minh toàn bộ finding WP8 trước đó (`reverify-wp8-ui.txt`):** Chạy lại nguyên văn bộ 10 probe UI của Antigravity (`9750a12`) trên `ac005a5` → **10/10 PASS** (`WP8-QA-F01`, `WP8-QA-F02`, `WP8-QA-F03`, `WP8-QA-F04`, `WP8-QA-F05`, `WP8-F01` đều **VERIFIED_CLOSED_LOCAL**).

---

## 4. Tóm tắt 3 phát hiện mới trong đợt G1 Final Re-QA (Đều Non-Blocking cho G1 Local)

1. **`G1-FINAL-F01` (MEDIUM — Non-Blocking, định tuyến `0017` sau G1):** Deadlock `40P01` đa thiết bị 30/30 vòng trong `eos.ingest_review_log` (`0011:614`) do không sort `knowledgeId` trước khi lấy `pg_advisory_xact_lock`. Không mất/hỏng dữ liệu, `errors.js` trả `503 backoff`.
2. **`G1-FINAL-F02` (LOW — Non-Blocking, định tuyến sửa Backend trước G2):** `backend/supabase/functions/_shared/eos/errors.js:53` thiếu `'55P03'` trong `TRANSIENT_SQLSTATE` (`DEEP-05`). Hiện chỉ trả `503` nhờ trùng khớp chữ `"timeout"` trong thông báo tiếng Anh; `55P03` từ `NOWAIT` hoặc locale khác tiếng Anh rơi vào `500 internal_error`.
3. **`G1-FINAL-F03` (LOW — Operational Doc Hygiene):** `WP1_G1_MIGRATION_PLAN.md` có §R cập nhật đúng `0011–0016` (`0.3.5`), nhưng §2/§3/§4 bên dưới vẫn giữ chữ gói cũ `0011–0014` (`0.3.3` / 4 migration). Khi thực thi G1 remote phải bám §R làm runbook chính (hoặc gộp gọn §2–§4 trước khi chạy để tránh nhầm điều kiện dừng).

---

## 5. Giới hạn kiểm toán & Điều kiện còn thiếu trước khi thực thi G1 remote

- Mọi kiểm thử đều chạy **local** với **dữ liệu tổng hợp**; chưa thao tác `english-os-dev` (Supabase remote đang ở DB `0.2.0`).
- **Điều kiện bắt buộc trước khi PO mở G1 remote:**
  1. PO phê duyệt rõ ràng riêng cho G1 với đúng 6 SHA-256 của `0011–0016` (`db_version = 0.3.5`).
  2. Tạm dừng đồng bộ mọi thiết bị tài khoản E7; kiểm `count(*), max(received_at)` bảng `eos.sync_batches` đứng yên.
  3. PO thực hiện `pg_dump` 17 trên máy PO + chạy `g1-restore-rehearsal.mjs` đạt mã thoát `0` trên dump thật của `english-os-dev`.
  4. Kiểm tra collation remote (`lower('ĐỊA CHỈ') = 'địa chỉ'`), `default_transaction_isolation = 'read committed'`, và vai trò `eos_api` (`post-5b`).
  5. Cấp PAT mới quyền tối thiểu, thời hạn ngắn cho phiên G1 và **thu hồi ngay ở bước 11** (xác nhận Management API trả `401`).
- **Cam kết tuân thủ:** 0 file production bị sửa (`git diff --name-only ac005a5..HEAD` chỉ gồm `docs/g1-final-requa/*` và `scripts/g1-final-requa/*`); không chạy G1/G2/G3; không merge `main`; không truy cập Supabase remote.
