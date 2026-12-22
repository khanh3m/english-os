# ENGLISH OS — G1 FINAL INDEPENDENT FINDING REGISTRY

- **Checkpoint kiểm toán:** `feature/phase6c-final-stabilization` @ `ac005a5`
- **QA Branch:** `antigravity/g1-final-requa`
- **Ngày lập:** 2026-12-22
- **Phạm vi:** Tổng hợp toàn bộ finding mới phát hiện trong đợt G1 Final Re-QA + trạng thái độc lập của mọi finding liên quan từ G1 Audit (`c8b4787`), Integration (`b433212`), WP6, và WP8 QA (`9750a12`).

---

## 1. Findings MỚI phát hiện bởi Antigravity tại `ac005a5`

| ID | Mức độ | Chặn G1 Local? | Trạng thái | Mô tả & Bằng chứng tái hiện | File / Dòng | Khuyến nghị định tuyến |
|---|---|---|---|---|---|---|
| **`G1-FINAL-F01`** | **MEDIUM** | Không *(non-blocking: 0 mất dữ liệu, 0 split-brain, có retry `503`)* | **OPEN** | **Deadlock `40P01` đa thiết bị trong `eos.ingest_review_log`:** Hai thiết bị cùng người dùng đẩy song song lô nhật ký ôn chứa tập `knowledgeId` ngược thứ tự (`[K1..K20]` vs `[K20..K1]`) gây **30/30 deadlock `SQLSTATE 40P01`** (`DEEP-04`). Nguyên nhân: `begin_sync_batch` lấy `SH(eos:user_data)` cho phép chạy song song, trong khi `ingest_review_log` vòng lặp theo thứ tự đầu vào chưa sắp xếp lấy `EX(uid\|review\|kid)`. Phản bác nhận định *"không chu trình → không deadlock"* trong ghi chú đầu `0016`. | `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql:569,614` (tương tác với `20261222000200_final_stabilization.sql:10-13,33`) | Migration tiến `0017` sau G1: pre-lock `SELECT DISTINCT (x->>'knowledgeId')::uuid ORDER BY 1` trước vòng lặp `ingest_review_log`. |
| **`G1-FINAL-F02`** | **LOW** | Không | **OPEN** | **`toApiError` thiếu `'55P03'` trong `TRANSIENT_SQLSTATE`:** Kiểm chứng `DEEP-05` chứng minh `55P03` chỉ trả `503` nhờ regex `/timeout/i` khớp thông báo tiếng Anh mặc định (`lock timeout`). Bất kỳ `55P03` nào không chứa chữ `"timeout"` (`NOWAIT` hoặc `lc_messages` khác tiếng Anh) trả **`500 internal_error`** thay vì `503 service_unavailable`. | `backend/supabase/functions/_shared/eos/errors.js:53,70` | Thêm `'55P03'` vào `TRANSIENT_SQLSTATE` trước G2 (deploy `eos-api` 0.2.0). |
| **`G1-FINAL-F03`** | **LOW** | Không *(tài liệu vận hành)* | **OPEN** | **Trộn phiên bản trong `WP1_G1_MIGRATION_PLAN.md`:** §R (dòng 1–52) đã cập nhật đúng `0011–0016` (`0.3.5`, 6 file), nhưng §2/§3/§4 bên dưới vẫn còn bước và điều kiện dừng của gói cũ `0011–0014` (`0.3.3`, 4 file, "viết 0015"). Dễ gây nhầm nếu người vận hành đọc thẳng §2 bỏ qua §R. | `docs/phase6/WP1_G1_MIGRATION_PLAN.md:170-224` | Khi thực thi G1 remote bắt buộc bám §R (hoặc đồng bộ hoá §2–§4 trước phiên G1). |

---

## 2. Trạng thái độc lập của các Finding trước đó trên `ac005a5`

| ID | Nguồn | Mức độ gốc | Trạng thái độc lập tại `ac005a5` | Bằng chứng thực thi |
|---|---|---|---|---|
| `G1-F-01` | G1 Audit (`c8b4787`) | HIGH | **VERIFIED_CLOSED_LOCAL** | `G1M-04` PASS, `DEEP-03` Pair 3 PASS (`blocked: true`, `deleted_on_server`, `oldCount: 0`) |
| `G1-F-02` | G1 Audit (`c8b4787`) | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `G1M-03` PASS, `DEEP-06` PASS (4/4 hàm xoá không còn `23503`) |
| `G1-F-03` | G1 Audit (`c8b4787`) | LOW | **VERIFIED_CLOSED_LOCAL** | `SRS-07` PASS, `DEEP-07` PASS (khử trùng + báo `eos:review_conflict` khi khác nội dung) |
| `G1-F-04` | G1 Audit (`c8b4787`) | LOW | **VERIFIED_CLOSED_LOCAL** | `COMPAT-03` PASS (`FULL_DB_VERSION = '0.3.5'`, `srsAlgorithmVersion: 2`, `VERIFY_SQL` kiểm đủ) |
| `INT-G1-R01` | Integration (`b433212`) | HIGH | **VERIFIED_CLOSED_LOCAL** | `DEEP-03` Pair 1,4,5,6 PASS (`blocked: true`, `deleted_on_server`/`EOS10`, `orphans: 0`) |
| `INT-G1-R02` | Integration (`b433212`) | LOW–MED | **VERIFIED_CLOSED_LOCAL** | `DEEP-03` Pair 2 PASS (`deleted_on_server`, không còn `constraint:…_fkey`, `orphans: 0`) |
| `INT-G1-R03` | Integration (`b433212`) | LOW | **VERIFIED_CLOSED_LOCAL** | `DEEP-07` PASS (8/8 trường nội dung báo `22023 eos:review_conflict`; 40 hoán vị khớp JS) |
| `INT-G1-R04` | Integration (`b433212`) | LOW | **VERIFIED_CLOSED_LOCAL** *(EMPIRICALLY PROVEN)* | `DEEP-02` PASS: chứng minh split-brain thật trên `0015` dưới `REPEATABLE READ` + `0016` chặn 14/14 bằng `0A000` |
| `INT-G1-R05` (BL-14) | Integration (`b433212`) | LOW | **VERIFIED_CLOSED_LOCAL** | `central-db` `FS-12` PASS (`package.json` = `package-lock.json` = `CHANGELOG` = `db_version` = `0.3.5`) |
| `WP12-F01` (`INT-G1-R07`) | WP1.2 (`4c8db4c`) | LOW | **VERIFIED_CLOSED_LOCAL** | `G1M-06` PASS, `DEEP-08` PASS (`attemptedCount > totalQuestions` → `summary_counts_exceed_total`) |
| `WP12-F02` (`INT-G1-R07`) | WP1.2 (`4c8db4c`) | LOW | **VERIFIED_CLOSED_LOCAL** | `G1M-06` PASS, `DEEP-08` PASS, `backend` `OPS5b` PASS (hỗ trợ thẻ đô-la Unicode) |
| `WP6-F04` (`INT-G1-R06`) | WP6 / G1 Audit | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `lac-copilot` E2E 82/82 PASS (`WP6-E10`, `WP6-E10b`) + **3/3 vòng lặp ổn định = 93/93 PASS** (`sidepanel-loop-3x.txt`) |
| `FS-RV-01` | Final Stab (`39a085c`) | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `lac-copilot` `WP5-E9..E13` PASS + **3/3 vòng lặp ổn định = 93/93 PASS** |
| `CX-G1-01` | Codex QA | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `lac-copilot` `noteDraft` FS-B1/B2/B3 PASS + **3/3 vòng lặp ổn định = 93/93 PASS** |
| `WP8-QA-F01` | WP8 QA (`9750a12`) | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `reverify-wp8-ui.txt` `UI-03` PASS (`Hello, bạn!`, `bobSearchVal: ""`, `bobCardsVisible: 1`) + `FE8-9` PASS |
| `WP8-QA-F02` | WP8 QA (`9750a12`) | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `reverify-wp8-ui.txt` `UI-04` PASS (`["—","—","—"]` và `["—","—"]`) + `FE8-10` PASS |
| `WP8-QA-F03` | WP8 QA (`9750a12`) | MEDIUM | **VERIFIED_CLOSED_LOCAL** | `reverify-wp8-ui.txt` `UI-05` PASS (`23/12/2026 === 23/12/2026` theo `Asia/Ho_Chi_Minh`) + `FE8-10` PASS |
| `WP8-QA-F04` | WP8 QA (`9750a12`) | LOW | **VERIFIED_CLOSED_LOCAL** | `backend` `wp8.test.js` 7/7 PASS (`clockAnomaly` theo `bool_or(clock_skew)` thật) |
| `WP8-QA-F05` | WP8 QA (`9750a12`) | LOW | **VERIFIED_CLOSED_LOCAL** | `backend` `FE8-10` PASS (`esc()` + `v38N()` trên SVG `aria-label` và style/title) |
| `WP8-F01` | WP8 (`c1c7654`) | LOW | **VERIFIED_CLOSED_LOCAL (V3.8)** | `backend` `FE8-8` PASS (`window.performance` gốc hoạt động bình thường trên V3.8 Connected & Demo; V3.6/V3.7 đóng băng) |
| `WP8-F04` | WP8 (`c1c7654`) | MEDIUM/LOW | **DEFERRED (PO: Phase 10)** | Chấp nhận trì hoãn theo quyết định PO (đã benchmark 1.000 mục / 6.000 lượt ôn ở `9750a12`: `937–955 ms`) |
| `IDA-06-004` | IDA Wave 2 | MEDIUM | **DEFERRED (Post-G1 Cloud Ops)** | Dọn dẹp định kỳ / tắt signup — cần phê duyệt vận hành cloud riêng sau G1 (`WP1_G1_MIGRATION_PLAN.md` §6) |
