# ENGLISH OS — G1 FINAL INDEPENDENT CLOSURE MATRIX

- **Target Checkpoint:** `feature/phase6c-final-stabilization` @ `ac005a5`
- **Auditor:** Antigravity (Independent Deep Auditor)
- **Nguyên tắc:** Không đóng bất kỳ mục nào dựa trên tự đánh giá `FIXED_LOCAL` của Claude Code; mọi trạng thái `VERIFIED_CLOSED_LOCAL` dưới đây đều có kết quả thực thi độc lập của Antigravity lưu trong `docs/g1-final-requa/evidence/`.

---

## 1. Ma trận đối chiếu G1-F-01…F-04 & INT-G1-R01…R07

| ID | Trước khi vá (Baseline lỗi) | Khắc phục tại `ac005a5` | Kết quả kiểm chứng độc lập Antigravity | Trạng thái chốt (Local) |
|---|---|---|---|---|
| **G1-F-01** | `944fec8` (0013): `delete_my_knowledge_by_filter` không có advisory lock → race hồi sinh / split-brain | `0015` thêm `EX(eos:knowledge_cap)` + `0016` thêm `EX(eos:user_data)` | `G1M-04` PASS (`blockedOnAdvisoryLock: true`, `deleted_on_server`); `DEEP-03` Pair 3 PASS (`oldCount: 0`) | **VERIFIED_CLOSED_LOCAL** |
| **G1-F-02** | `944fec8` (0013): tài khoản chưa có `eos.profiles` gọi hàm xoá → `23503` FK violation | `0015` + `0016` gọi `eos.ensure_profile(uid)` trước `privacy_requests` | `G1M-03` PASS; `DEEP-06` PASS (4/4 hàm xoá thành công, `delete_my_account_data` idempotent) | **VERIFIED_CLOSED_LOCAL** |
| **G1-F-03** | `944fec8` (0014): `eos.srs_replay` không khử trùng `reviewId` trùng đầu vào tự lập | `0015` khử trùng theo `reviewId` giữ bản legacy `null`; `0016` thêm phát hiện xung đột `eos:review_conflict` | `SRS-07` PASS (`directSqlDupApplied: 8`); `DEEP-07` PASS (8/8 trường nội dung → `22023 eos:review_conflict`, 40 hoán vị khớp JS) | **VERIFIED_CLOSED_LOCAL** |
| **G1-F-04** | `944fec8`: `remote-deploy` còn ghim `0.3.2`, `VERIFY_SQL` chưa kiểm `srs_algorithm_version` | Cập nhật `FULL_DB_VERSION = '0.3.5'`, `DB_STATES[16]`, `VERIFY_SQL` & `/sync/status` kiểm `srsAlgorithmVersion: 2` | `COMPAT-03` PASS; `backend` `OPS4` PASS | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R01** | `b433212` / `914e748` (0015): xoá phiên ↔ event muộn không bị chặn → `orphanEventsAfter: 1` + bia mộ phiên | `0016`: khoá `eos:user_data:<uid>` (`SH` trong `begin_sync_batch`, `EX` trong 4 hàm xoá) | `DEEP-03` Pair 1,4,5,6 PASS: `pg_locks.granted=false` trước commit, `deleted_on_server`/`EOS10`, **`orphans: 0`** | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R02** | `914e748` (0015): nhật ký ôn đua với xoá mục kiến thức trả `constraint:…_fkey` | `0016`: hệ quả tuần tự hoá `eos:user_data` → kiểm bia mộ trước FK | `DEEP-03` Pair 2 PASS: `blocked: true`, `reason: "deleted_on_server"`, `orphans: 0` | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R03** | `914e748` (0015): `srs_replay` cùng `reviewId` khác nội dung âm thầm chọn 1 bản | `0016`: `having count(distinct ...) > 1` → `eos:review_conflict` (`22023`); `effectiveAt/clockSkew` hội tụ | `DEEP-07` PASS: 8/8 trường nội dung báo `22023 eos:review_conflict`; 40/40 hoán vị hội tụ khớp JS | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R04** | `914e748` (0015): không chặn `REPEATABLE READ` / `SERIALIZABLE` → **đã tái hiện thực nghiệm split-brain `learning_events` trong `DEEP-02`** | `0016`: `begin_sync_batch` + 4 hàm xoá từ chối mức cô lập ≠ `read committed` → `0A000 eos:isolation_unsupported` | `DEEP-02` PASS: tái hiện sống split-brain trên `0015` (`rrSplitBrainProvenOn0015: true`) & chặn 14/14 tổ hợp trên `0016` | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R05** | `package.json` `0.3.0` / `package-lock.json` `0.2.0` lệch `db_version` | Đồng bộ tất cả lên `0.3.5` | `central-db` `FS-12` PASS (trong 535/535) | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R06** (`WP6-F04`) | `944fec8` & `c1c7654`: `WP6-E10` FAIL (`#sum-close` bị tách DOM khi `STATE_CHANGED`) | `ui.js` `patchChildren` + `sidepanel.js` giữ cây DOM không đổi | `lac-copilot` E2E 82/82 PASS + **3× vòng lặp ổn định = 93/93 PASS** (`sidepanel-loop-3x.txt`) | **VERIFIED_CLOSED_LOCAL** |
| **INT-G1-R07** (`WP12-F01`, `WP12-F02`) | `attemptedCount > totalQuestions` được chấp nhận; `remote.mjs` báo nhầm thẻ đô-la Unicode | `0016` kiểm `coalesce(a,0) > tot`; `remote.mjs` thêm `\u0080-\uFFFF` | `G1M-06` PASS; `DEEP-08` PASS; `backend` `OPS5b` PASS | **VERIFIED_CLOSED_LOCAL** |

---

## 2. Ma trận đối chiếu Side Panel & WP8 Dashboard V3.8

| ID | Trước khi vá | Kết quả kiểm chứng độc lập tại `ac005a5` | Trạng thái chốt (Local) |
|---|---|---|---|
| **CX-G1-01** | Bản nháp ghi chú mất sau `STATE_CHANGED` & sinh ghi chú trùng | `lac-copilot` `noteDraft` FS-B1/B2/B3 PASS trong regression + 3× loop (`93/93`) | **VERIFIED_CLOSED_LOCAL** |
| **FS-RV-01** | Nút chấm tab Ôn tập bị gỡ khi `load()` nền | `lac-copilot` `WP5-E9..E13` PASS trong regression + 3× loop (`93/93`) | **VERIFIED_CLOSED_LOCAL** |
| **WP8-QA-F01** | `9750a12`: đổi tài khoản cùng tab rò `displayName` & từ khoá tìm kiếm Kho | `reverify-wp8-ui.txt` `UI-03` PASS (`Hello, bạn!`, `q=""`, `visibleCards=1`) + `FE8-9` PASS | **VERIFIED_CLOSED_LOCAL** |
| **WP8-QA-F02** | `9750a12`: phiên 45 ngày trước hiện thành `"Tuần này: 25 phút"` / `"Tháng này: 25 phút"` | `reverify-wp8-ui.txt` `UI-04` PASS (`["—","—","—"]` / `["—","—"]`) + `FE8-10` PASS | **VERIFIED_CLOSED_LOCAL** |
| **WP8-QA-F03** | `9750a12`: lịch 7 ngày lệch 1 ngày khi trình duyệt khác múi giờ hồ sơ | `reverify-wp8-ui.txt` `UI-05` PASS (`23/12/2026 === 23/12/2026`) + `FE8-10` PASS | **VERIFIED_CLOSED_LOCAL** |
| **WP8-QA-F04** | `9750a12`: `clockAnomaly` là dead code (`0 === 0`) | `backend` `wp8.test.js` 7/7 PASS (`clockAnomaly` đọc cờ `clock_skew` thật) | **VERIFIED_CLOSED_LOCAL** |
| **WP8-QA-F05** | `9750a12`: thiếu `esc()`/`Number()` trong `v38Bars`/`v38ProgressLoad` | `backend` `FE8-10` PASS (bơm payload vào số liệu → 0 XSS) | **VERIFIED_CLOSED_LOCAL** |
| **WP8-F01** | `c1c7654`: `window.performance` bị ghi đè thành hàm trên V3.8 | `backend` `FE8-8` PASS (`window.performance` gốc chạy trên V3.8 Connected & Demo) | **VERIFIED_CLOSED_LOCAL (V3.8)** |

---

## 3. Hạng mục còn mở / trì hoãn sau G1 Final Re-QA

| ID | Mức độ | Phân loại | Định tuyến |
|---|---|---|---|
| **`G1-FINAL-F01`** | MEDIUM | OPEN (Non-blocking G1; kế thừa `0011:614`) | Migration tiến `0017` sau G1 (sort `knowledgeId` trong `ingest_review_log`) |
| **`G1-FINAL-F02`** | LOW | OPEN (Non-blocking G1) | Thêm `'55P03'` vào `TRANSIENT_SQLSTATE` (`errors.js:53`) trước G2 |
| **`G1-FINAL-F03`** | LOW | OPEN (Tài liệu vận hành) | Bám §R làm runbook chính khi thực thi G1 remote |
| **`WP8-F04`** | MEDIUM/LOW | DEFERRED (PO: Phase 10) | Tối ưu snapshot/materialized progress khi kho > 2.000 mục |
| **`IDA-06-004`** | MEDIUM | DEFERRED (Cloud Ops sau G1) | C2 / C11 / C7 — phê duyệt riêng sau G1 |
