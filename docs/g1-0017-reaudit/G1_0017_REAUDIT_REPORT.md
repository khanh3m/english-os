# ENGLISH OS — Báo cáo Tái nghiệm thu độc lập Migration 0017 & Runbook G1

- **Vai trò:** Antigravity — Independent Deep Auditor
- **Repository:** `khanh3m/english-os`
- **Checkpoint nghiệm thu:** `819adc618377b14611c02032de1e130215ec4ac3` (`feature/phase6c-final-remediation`)
- **Nhánh QA độc lập:** `antigravity/g1-final-remediation-reaudit`
- **Hồ sơ đối chiếu:**
  - `docs/phase6/FINAL_REMEDIATION_ACCEPTANCE_HANDOFF.md` (`819adc6`)
  - Báo cáo G1 Final Re-QA trước đó tại `645f6aea155ec9956bacc40c10fd3af221225202` (`antigravity/g1-final-requa`)
  - Hồ sơ PO Decision Package `5340898` (`docs/phase6/G1_PO_DECISION_PACKAGE.md`, `RB-01…RB-08`)
- **Ngày hoàn thành:** 2026-12-26 (UTC)
- **Môi trường:** PostgreSQL 17.12 (`supabase/postgres:17.12.0.006`) cục bộ cô lập, Node.js `v22.23.5`, dữ liệu tổng hợp 100%.

---

## 1. Tóm tắt điều hành & Khuyến nghị

### Khuyến nghị cuối cùng: **CONDITIONAL GO** (cho G1 Remote)

| Hạng mục đánh giá | Kết luận | Giải thích ngắn gọn |
|---|---|---|
| **Migration `0017` (`20261222000300_final_remediation.sql`, DB `0.3.6`)** | **PASS** | Xoá 100% 3 chu trình deadlock `40P01` trên `0016` (`35/35`, `32/35`, `35/35` → **`0/35`, `0/35`, `0/35`**); không phát sinh deadlock chéo, giữ nguyên ACL/SECURITY DEFINER/`search_path=""`/`0A000`, bảo toàn 100% checksum `0001–0016`, `551/551` DB regression PASS, `32/32` prior probes PASS. |
| **Gói nâng cấp Database `0011–0017` (`0.2.0 → 0.3.6`) cục bộ** | **PASS (LOCAL GO)** | Fresh install `0001→0017`, nâng cấp `0010→0017` và `0016→0017`, tiêm lỗi giữa chừng + rollback nguyên tử + chạy lại, `pg_dump`/`pg_restore` đạt toàn vẹn 100% từng byte MD5. |
| **Runbook G1 (`docs/phase6/WP1_G1_MIGRATION_PLAN.md`)** | **CONDITIONAL (còn `RB-01…RB-08`)** | Đã khép `G1-FINAL-F03` (1 runbook duy nhất cho `0011–0017` / `0.3.6`, Query A/B đã xác minh PASS trên PG17), nhưng **toàn bộ 8 mục `RB-01…RB-08` từ hồ sơ `5340898` vẫn chưa được phản ánh vào runbook**, trong đó `RB-01`, `RB-04`, `RB-05` có thể gây báo lỗi giả, diễn tập sai SHA âm thầm hoặc dừng giữa phiên trên máy PO Windows 11. |
| **Tổng thể G1 Remote Readiness** | **CONDITIONAL GO** | **Sẵn sàng kỹ thuật ở tầng Database**, nhưng **KHÔNG thực thi G1 Remote** cho tới khi đáp ứng đủ 4 điều kiện dưới đây và có phê duyệt thực thi riêng của PO. |

### 4 điều kiện bắt buộc để chuyển từ `CONDITIONAL GO` → thực thi G1 Remote
1. **Codex xác nhận đóng `G1-FINAL-F02` (HTTP mapping `55P03`)** và phạm vi backend/UI phụ trách theo phân công của PO.
2. **Xử lý 3 rủi ro runbook mức HIGH (`RB-01`, `RB-04`, `RB-05`):**
   - `RB-01`: PO chốt **không chạy `remote-deploy.mjs check`** với PAT chỉ-Database ở Bước 9 (chỉ chạy `smoke` ở G1, dời `check` sang G2) HOẶC cấp thêm quyền đọc Secrets/Auth/PostgREST cho PAT G1.
   - `RB-04`: Máy PO Windows 11 bắt buộc lấy mã với `git -c core.autocrlf=false` và kiểm tra đủ 7 SHA-256 trước khi chạy `g1-restore-rehearsal.mjs` (do repo chưa có `.gitattributes` và script diễn tập chưa kiểm SHA).
   - `RB-05`: PO kiểm tra & đánh thức dự án `english-os-dev` về trạng thái `ACTIVE_HEALTHY` trên Supabase Dashboard trước Bước 0 (đã > 7 ngày từ 2026-12-17).
3. **Bổ sung/chốt hướng dẫn Windows & xác nhận tay (`RB-03`, `RB-06`, `RB-07`, `RB-02`, `RB-08`):** dùng bộ lệnh PowerShell 5.1 + chuẩn bị sẵn container `eosdb` (`docker run` + `npm ci`), PO tự kiểm tra `eos` không nằm trong `Exposed schemas` trên Dashboard (Bước 6), chốt tên cổng `G3` (`D3`), và ghi nhận giới hạn snapshot `RB-08`.
4. **PO duyệt tách giai đoạn G1-A (chỉ đọc + sao lưu + diễn tập khôi phục, chưa cần PAT) → G1-B (thực thi ghi)** và ban hành câu lệnh phê duyệt G1 kèm SHA commit đã chốt. **Quyền thực hiện G1 Remote thuộc toàn quyền PO.**

---

## 2. Xác minh Checkpoint, Checksum & Thiết kế khoá `0017`

### 2.1 Checksum & Toàn vẹn mã nguồn
- Checkpoint mục tiêu xác minh đúng `819adc618377b14611c02032de1e130215ec4ac3`.
- Migration `0017` (`central-db/supabase/migrations/20261222000300_final_remediation.sql`):
  - **SHA-256:** `11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d` (khớp tuyệt đối với `WP1_G1_MIGRATION_PLAN.md` §0 và `fr-evidence/checksums.sha256`).
- `sha256sum -c docs/phase6/fr-evidence/checksums.sha256`: **22/22 OK** — toàn bộ `0001–0016` byte-exact khớp với `ac005a5`; baseline `V3.6`, `V3.7`, `V3.8` và demo nguyên vẹn.
- **Không sửa bất kỳ file production source hay migration nào** trên nhánh kiểm toán.

### 2.2 Kiểm toán đồ thị khoá toàn cục của `0017` (Static + Empirical)
Migration `0017` chỉ thay 2 hàm bằng `CREATE OR REPLACE` (bảo toàn chữ ký, chủ sở hữu, `SECURITY DEFINER`, `set search_path = ''`, ACL `anon=false, public=false, authenticated=true`) và cập nhật `db_version = '0.3.6'`:
1. `eos.ingest_review_log`: thêm `pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0))` **trước** `eos.begin_sync_batch(...)`.
2. `eos.ingest_event_batch`: thêm `pg_advisory_xact_lock(hashtextextended('eos:snapshot:event:' || uid::text, 0))` **trước** `eos.begin_sync_batch(...)`.

**Kiểm chứng thứ tự khoá toàn cục (Lock-Ordering Audit):**
- Mọi giao dịch cùng `user_id` tuân theo thứ tự bán phần tăng dần nghiêm ngặt:
  `eos:knowledge_cap` < `eos:snapshot:note` < `:result` < `:review_item` < `:session` < `:event` < `eos:user_data` (SHARED cho ingest / EXCL cho delete) < dòng `eos.devices(device_id)` < `eos.change_counters(uid)` < khoá chi tiết (`|review|<kid>`, khóa dòng bảng thực thể).
- **Điểm kiểm tra sâu:** `eos.delete_all_my_learning_data` (từ `0016`) lấy 5 khoá (`knowledge_cap`, `note`, `result`, `review_item`, `session`) rồi lấy `eos:user_data` (EXCL) mà **không** lấy `eos:snapshot:event:<uid>`. Phân tích đồ thị chờ cho thấy **không thể tạo chu trình deadlock** với `ingest_event_batch` hay `delete_my_records('event')` vì `delete_all_my_learning_data` không bao giờ xin `eos:snapshot:event:<uid>` sau khi giữ `eos:user_data` (EXCL); cả hai chỉ gặp nhau tại một đỉnh chung `eos:user_data:<uid>`.
- Đã kiểm chứng thực tế trên PG17 bằng hai kịch bản mở rộng ngoài bộ test của developer:
  - **4-way cross-type cùng tài khoản** (`review_log` + `knowledge` + `event` + `session` trên 4 kết nối/4 thiết bị × 30 vòng): **0 deadlock, 0 timeout, 0 lỗi, 100% toàn vẹn**.
  - **3-way delete ↔ ingest + anti-resurrection** (`delete_my_records('knowledge')` + `delete_my_records('session')` đua với 2 thiết bị nạp review+event ngược thứ tự × 30 vòng + phát lại bản ghi đã xoá): **0 deadlock, 0 timeout, 0 split-brain, 0 mồ côi, 0 hồi sinh**.

---

## 3. Tóm tắt kết quả kiểm thử độc lập

Chi tiết đầy đủ xem tại [`G1_0017_BENCHMARK_AND_REHEARSAL.md`](G1_0017_BENCHMARK_AND_REHEARSAL.md) và [`G1_0017_CLOSURE_MATRIX.md`](G1_0017_CLOSURE_MATRIX.md).

| Hạng mục kiểm thử | Kết quả | Tóm tắt số liệu | Bằng chứng |
|---|---|---|---|
| **1. Đối chứng A/B Deadlock (`0016` vs `0017`, 35 vòng/chu trình)** | **PASS** | `0016` nguyên trạng: **35/35** (`review↔review`), **32/35** (`review↔knowledge`), **35/35** (`event↔event`) deadlock `40P01`.<br>`0017`: **0/35**, **0/35**, **0/35** deadlock; 0 timeout; 100% dữ liệu sau giao dịch nguyên vẹn. | [`evidence/ab-deadlock-bench-rehearsal.json`](evidence/ab-deadlock-bench-rehearsal.json) |
| **2. DB Regression `central-db` (`npm test`)** | **PASS** | **551/551 PASS, 0 FAIL, 0 SKIP** (pgTAP: **433/433** trong 13 file; Node: **118/118**, gồm `FR-1..FR-10`). | [`evidence/regression-central-db.txt`](evidence/regression-central-db.txt) |
| **3. Prior Probes `DEEP-01..10` (`645f6ae` → chỉ cập nhật hằng số `17/0.3.6`)** | **PASS (10/10)** | Toàn bộ 10 probe đạt: checksum 0001–0017, `0A000` isolation guard, 6 cặp delete↔ingest, `DEEP-04` (0/30 deadlock), `DEEP-05` (`55P03→503`), `DEEP-06..09`, `DEEP-10` (10→17 + fault 0015/0016/0017 + restore). | [`evidence/prior-deep-probes-0017.txt`](evidence/prior-deep-probes-0017.txt) · [`diff`](evidence/probe-diffs/g1-final-deep-probes.mjs.diff) |
| **4. Prior Probes `G1M-01..06` (`c8b4787` → cập nhật hằng số `17/0.3.6`)** | **PASS (6/6)** | Checksum 17 file, 21 bảng RLS, 15 invoker views, 115 hàm `search_path=""`, `anon` bị chặn hoàn toàn, user không có profile, concurrency `G1M-04`, tenant isolation & anti-resurrection `G1M-05`, đóng `WP12-F01/F02`. | [`evidence/prior-g1-migration-probes-0017.txt`](evidence/prior-g1-migration-probes-0017.txt) · [`diff`](evidence/probe-diffs/g1-migration-probes.mjs.diff) |
| **5. Prior Probes `SRS-01..10` (`c8b4787` → cập nhật hằng số `applied=4`)** | **PASS (10/10)** | Ôn sớm < 24h, ranh giới ±1 ms, 40 hoán vị + trùng, 3650 ngày, giới hạn 10.000 lượt + `CX-WP11-01`, legacy `13→17`, chống hồi sinh. | [`evidence/prior-g1-srs-v2-0017.txt`](evidence/prior-g1-srs-v2-0017.txt) · [`diff`](evidence/probe-diffs/g1-srs-v2-adversarial.mjs.diff) |
| **6. Prior Probes `REH-01..03` & `COMPAT-01..03` (`c8b4787` → `17/0.3.6`)** | **PASS (6/6)** | Nâng cấp từng chặng `10→17` + Backend 0.2.0 live, fault+resume `12→17`, tương thích Backend 0.1.0 & Extension 0.3.1 live (`BL-05`/`BL-06`), guardrail `0.3.6`. | [`evidence/prior-g1-rehearsal-compat-0017.txt`](evidence/prior-g1-rehearsal-compat-0017.txt) · [`diff`](evidence/probe-diffs/g1-rehearsal-compat-probes.mjs.diff) |
| **7. Runbook Step 6 Query A/B & Isolation `0A000`** | **PASS** | Query A trả đúng 5 hàm (`anon=false, auth=true, definer=true, search_path=""`); Query B trả `true, true`; `REPEATABLE READ` và `SERIALIZABLE` bị chặn bằng `0A000` trên cả `ingest_review_log` và `ingest_event_batch`. | [`evidence/ab-deadlock-bench-rehearsal.json`](evidence/ab-deadlock-bench-rehearsal.json) |
| **8. Benchmark khoá mới (`0016` vs `0017`)** | **PASS (có đánh đổi đã đo rõ)** | **Đa tài khoản (8 user):** không suy giảm (`132,8` vs `136,4` lô/s, `-2,6%`).<br>**Cùng tài khoản `review` (8 thiết bị):** `0017` **nhanh hơn `+49%`** (`38,9` vs `26,1` lô/s, `p95 -62%`) do bỏ kẹt `change_counters`.<br>**Cùng tài khoản `event` (4–8 thiết bị):** trần tuần tự hoá `~37–40` lô/s (`-70%` so với song song không trùng của `0016`), nhưng `p95 = 229,3 ms`, `max = 290,2 ms` (nhỏ hơn `statement_timeout 15 s` tới 51 lần), **0 timeout**. | [`G1_0017_BENCHMARK_AND_REHEARSAL.md`](G1_0017_BENCHMARK_AND_REHEARSAL.md) |
| **9. Diễn tập Fresh / `0010→0017` / `0016→0017` / Lỗi / Restore** | **PASS** | Toàn bộ 11 bảng + `knowledge_review_log` khớp từng byte MD5 trước/sau nâng cấp, sau rollback lỗi tiêm giữa `0017`, và sau `pg_dump`/`pg_restore`. | [`G1_0017_BENCHMARK_AND_REHEARSAL.md`](G1_0017_BENCHMARK_AND_REHEARSAL.md) |

> **Xác minh tính toàn vẹn assertion của các probe cũ:** Toàn bộ 4 file diff đối chiếu giữa probe gốc (`645f6ae`, `c8b4787`) và bản chạy trên `819adc6` được lưu nguyên trạng tại [`evidence/probe-diffs/`](evidence/probe-diffs/). Không có bất kỳ assertion bảo mật, toàn vẹn, concurrency, SRS hay tương thích nào bị nới lỏng.

---

## 4. Kết luận kiểm toán Runbook G1 (`WP1_G1_MIGRATION_PLAN.md` vs `RB-01…RB-08`)

Mặc dù `WP1_G1_MIGRATION_PLAN.md` tại `819adc6` đã giải quyết triệt để `G1-FINAL-F03` (loại bỏ hoàn toàn lẫn lộn gói cũ, khớp 100% 7 SHA-256, 17 migration, DB `0.3.6`, Query A/B hoạt động chính xác), **cả 8 vấn đề `RB-01…RB-08` trong hồ sơ `5340898` vẫn chưa được đưa vào runbook**. Phân nhóm tác động trực tiếp trước khi mở G1 Remote:

1. **Làm sai kết quả kiểm (`False Check Result`):**
   - **`RB-01` (HIGH — False FAIL ở Bước 9):** `remote-deploy.mjs check` coi HTTP 401/403 từ PAT chỉ-Database là lỗi chặn (`blockingFail++`) → Bước 9 chắc chắn FAIL giả dù DB đạt.
   - **`RB-04` (HIGH — Silent Wrong-SHA Rehearsal trên Windows):** Thiếu `.gitattributes` và `g1-restore-rehearsal.mjs` không kiểm SHA-256 → `core.autocrlf=true` trên Windows có thể âm thầm diễn tập trên file sai SHA.
   - **`RB-07` (MEDIUM — False PASS / thiếu kiểm tra Data API):** `remote.mjs verify` vẫn thoát `0` khi PAT không đọc được PostgREST config → thiếu xác nhận tay rằng `eos` không nằm trong `Exposed schemas`.
   - **`RB-08` (LOW — Phạm vi snapshot):** `g1-integrity-snapshot.sql` chỉ băm nội dung 3 bảng (kiến thức, event, đồng ý); 8 bảng còn lại chỉ so số dòng (rủi ro thấp nhưng cần PO ghi nhận).
2. **Gây dừng giữa phiên (`Mid-Session Stop`):**
   - **`RB-05` (HIGH):** Dự án `english-os-dev` (Free tier) nhiều khả năng đã tự tạm dừng sau > 7 ngày kể từ 2026-12-17 → dừng ngay ở Bước 0/1 nếu không đánh thức trước.
   - **`RB-01` (HIGH):** Dừng giả ở Bước 9.
   - **`RB-03` & `RB-06` (MEDIUM):** Lệnh `cd ... && node ...` lỗi trên Windows PowerShell 5.1, `chmod 600` vô hiệu trên Windows, thiếu liệt kê điều kiện Docker Desktop / container `eosdb` (`docker run`) / Node ≥ 20 / `npm ci`.
3. **Cần PO quyết định trước G1 (`PO Decision Required`):**
   - **`RB-01`:** Cách chạy Bước 9 với PAT tối thiểu (chỉ `smoke` ở G1 hay mở rộng quyền đọc PAT).
   - **`RB-02` (`D3`):** Thống nhất nghĩa của cổng `G3` (extension 0.4.0 vs dữ liệu tổng hợp WP7).
   - **`RB-04` / `RB-05` / `RB-07` / `RB-08` & `D1`/`D2`:** Chốt tách duyệt `G1-A` / `G1-B` và quyết định cập nhật runbook trước hay đính kèm phụ lục Windows/checklist vào biên bản phê duyệt G1.

---

## 5. Xác nhận tuân thủ ràng buộc kiểm toán

- Không sửa bất kỳ file production source hay migration (`0001–0017`) nào.
- Không truy cập Supabase remote, không yêu cầu PAT, không deploy, không chạy migration remote, không merge vào `main` hay nhánh dev.
- Không sửa hoặc ghi đè các nhánh QA trước đó (`antigravity/g1-final-requa`, `antigravity/g1-migration-readiness-audit`, `antigravity/independent-deep-audit`, v.v.).
- Chỉ dùng dữ liệu tổng hợp 100% trên PostgreSQL 17 cục bộ cô lập; container tạm và `node_modules` đã được dọn sạch trước khi commit.
