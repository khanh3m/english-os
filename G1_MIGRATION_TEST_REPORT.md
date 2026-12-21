# ENGLISH OS — G1 MIGRATION TEST REPORT

- **Audit Campaign:** Independent G1 Migration Readiness Audit (`0011 + 0012 + 0013 + 0014`, DB `0.2.x → 0.3.3`)
- **Pinned Development Checkpoint:** `feature/phase6c-wp6-session-summary` @ `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Audit Branch:** `antigravity/g1-migration-readiness-audit`
- **Date (UTC):** 2026-12-21
- **Execution Environment:**
  - OS: Ubuntu 24.04 Linux (remote sandbox VM, local-only)
  - Node.js `v22.23.5`, npm `12.2.2`
  - PostgreSQL Container: `supabase/postgres:17.12.0.006` (`eosdb`, `127.0.0.1:54322`)
  - Edge Runtime Image: `supabase/edge-runtime:v1.82.0`
  - Browser E2E: Playwright `1.63.0` + Chromium headless + `axe-core@4.14.1` (`env -u AXE_CORE`)
  - **Data Policy:** 100% synthetic data. **ZERO remote Supabase access, ZERO PAT, ZERO real STUDY4 data.**

---

## 1. Independent Regression Suite Re-Execution (`944fec8`)

Mọi bộ kiểm thử của repo được chạy lại độc lập hoàn toàn từ đầu trên `944fec8` (không tin mù báo cáo `1045/1045` của Claude Code):

| Bộ kiểm thử | Claude Code báo cáo | Antigravity chạy độc lập | Fail | Skip | Trạng thái | Log bằng chứng |
|---|---:|---:|---:|---:|---|---|
| `central-db` pgTAP (11 file) | 405 | **405** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-central-db.txt` |
| `central-db` Node | 86 | **86** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-central-db.txt` |
| `lac-copilot` Unit | 358 | **358** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-lac-copilot.txt` |
| `lac-copilot` DOM | 29 | **29** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-lac-copilot.txt` |
| `lac-copilot` E2E (Playwright + `axe-core`) | 77 | **76** | **1** | 0 | **FAIL (`WP6-E10` / `WP6-F04`)** | `docs/g1-audit/evidence/reg-lac-copilot.txt`, `recheck-wp6-e2e.txt` |
| `backend` Integration / API / TLS / EXT | 83 | **83** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-backend.txt` |
| `backend` Edge Smoke (`edge-runtime:v1.82.0`) | 7 | **7** | 0 | 0 | **PASS** | `docs/g1-audit/evidence/reg-backend.txt` |
| **Tổng Regression Suite** | **1045** | **1044** | **1** | **0** | **1044/1045 PASS (1 FAIL)** | — |

### 1.1 Phân tích 1 ca FAIL (`WP6-E10` — Tái hiện `WP6-F04`)
- **Lần chạy full (`reg-lac-copilot.txt`):** `not ok 75 - WP6-E10` → `AssertionError: light/280 #sum-close nằm trong khung` (`actual: undefined/null`, `boundingBox()` trả `null` tại `lac-copilot/tests/e2e/wp6Summary.e2e.test.js:307`).
- **Lần chạy lẻ lặp lại (`recheck-wp6-e2e.txt`):** `not ok 11 - WP6-E10` → `AssertionError: light/280 #sum-rest nằm trong khung` (`actual: undefined/null`, cùng dòng `:307`).
- **Nhận định:** Tái hiện **2/2 lần** trên `944fec8` — chứng tỏ `WP6-F04` là lỗi race re-render có thật ở giao diện side panel WP6 (không phải lỗi ngẫu nhiên hiếm gặp). Không liên quan trực tiếp đến migration DB `0011–0014`, nhưng **không thể xác nhận `1045/1045 PASS` sạch** trên checkpoint `944fec8`.

---

## 2. Audit Thay Đổi Kỳ Vọng Test Theo `ADR-0007` (SRS v2)

Đã kiểm tra toàn bộ `git diff 8c14448..91192da` trên mọi file test trong `lac-copilot/tests/`, `central-db/tests/`, `central-db/supabase/tests/` và `backend/tests/`:

| Nhóm thay đổi | File tiêu biểu | Đánh giá độc lập | Có nới assertion che lỗi? |
|---|---|---|---|
| **Giá trị SRS đổi theo ADR-0007 (v1 → v2)** | `knowledge-v13-vectors.json` (`srs.cases`, `srsLong`, thêm `srsOnTime`), `wp6SrsEarlyVectors.test.js`, `phase6bImportLimit.test.js` (`3650 → 3` cho lượt cách 1 ms) | Hợp lệ: bản v1 được đóng băng trong `srsEarlyReference.js` để đối chiếu; mọi giá trị v2 được tính lại chuẩn và kiểm khớp JS ↔ SQL. | **KHÔNG** |
| **Chuyển test giãn khoảng / trần 3650 sang lượt đúng hạn** | `knowledgeV13.test.js` (`RL1`, `KT4`), `wp1_1Remediation.test.js` (`R02-1`, `R04-2`, `R04-3`, `R07-2`), `wp1_1_concurrency.test.js` (`W4`), `wp1_1_probes.test.js` (`PROBE-C1`, `PROBE-C2`) | Hợp lệ: theo ADR-0007 lượt cách 1 ngày phần lớn là ôn sớm; bổ sung `srsOnTime` giữ nguyên độ phủ kiểm tra phép nhân `bigint` và trần 3650 ngày. | **KHÔNG** |
| **Cập nhật số migration `13 → 14` & `db_version` `0.3.2 → 0.3.3`** | `010_schema.test.sql`, `phase6b_q2.test.js`, `remote_apply.test.js`, `wp1_1_probes.test.js` (`PROBE-A`, `PROBE-H`), `wp1_2_ops.test.js` (`OPS4`) | Hợp lệ: giữ nguyên toàn bộ kiểm tra chặn trạng thái sai (14 mà `0.3.2` bị chặn, 15 bị chặn). | **KHÔNG** |
| **Thay đổi `WP6-F02` / `WP6-F03` & giải thích 24h trên UI** | `timeAndLiveness.test.js`, `wp6Summary.test.js`, `wp5Review.e2e.test.js`, `wp6Summary.e2e.test.js` | Hợp lệ: `cleanTime` thắt chặt hơn (thiếu trường bắt buộc → `null` thay vì điền 0); E2E thêm assertion mới chứ không bỏ assertion cũ. | **KHÔNG** |

**Kết luận mục Audit Test Diff:** **PASS** — không phát hiện trường hợp nào xóa test, skip test, hay nới lỏng assertion để che giấu lỗi.

---

## 3. Independent Adversarial Probes (22 Probes Trong 3 Suite Mới)

### 3.1 Suite 1 — Deep Audit Migration `0011–0014` (`scripts/g1-audit/g1-migration-probes.mjs`)

| Probe ID | Nội dung kiểm chứng | Kết quả | Tóm tắt bằng chứng thực tế |
|---|---|---|---|
| `G1M-01` | SHA-256 của 14 migration + baseline V3.6 + đối chiếu `WP1_G1_MIGRATION_PLAN.md` | **PASS** | 14/14 file khớp, V3.6 `6f6f8724...ae89` nguyên vẹn, 0011–0014 khớp từng byte. |
| `G1M-02` | Catalog bảo mật toàn diện: 21 bảng RLS, 15 view `security_invoker`, 115 hàm `eos.*`, `search_path=""`, `anon`/`public` = 0 quyền, gọi trực tiếp `anon` vào 5 hàm 0013/0014 | **PASS** | `noRls: []`, `nonInvokerViews: []`, `badSearchPath: []`, `anonExecFuncs: []`, `publicExecFuncs: []`, 5/5 gọi thử bằng `anon` bị từ chối `42501`. |
| `G1M-03` | Gọi `0013 delete_my_knowledge_by_filter` + 3 hàm xóa khác bằng user đã xác thực **chưa có dòng `eos.profiles`** | **FAIL / FINDING (`G1-F-02`, MEDIUM)** | `delete_my_knowledge_by_filter` (`0013`), `delete_my_records` (`0008`), `delete_all_my_learning_data` (`0008`) đều văng **`SQLSTATE 23503`** (`privacy_requests_user_id_fkey` → HTTP 500). Chỉ `delete_my_account_data` (`0012`) đạt. |
| `G1M-04` | Concurrency: `delete_my_knowledge_by_filter` (`0013`) và `delete_my_records` (`0008`) chạy đồng thời với `ingest_entity_snapshots` | **FAIL / FINDING (`G1-F-01`, HIGH)** | **Scenario B (`0013`) & Scenario D (`0008`):** tái hiện **Split-Brain Resurrection** — cùng 1 `knowledge_id` đồng thời sống trong `eos.knowledge_entries` (`revision=1`) VÀ tồn tại bia mộ trong `eos.data_tombstones`! |
| `G1M-05` | Cách ly tài khoản A/B, giới hạn phân trang (`pull_review_log`, `list_my_knowledge`), từ chối đầu vào sai, khoảng xóa nửa mở `[from, to)`, cascade `review_log`, chống hồi sinh tuần tự | **PASS** | A không thấy/xóa dữ liệu của B; cursor âm bị chặn `22023`; `limit=0` kẹp 1; biên trên `to` được giữ nguyên; xóa cascade `review_log` về 0; đẩy lại kiến thức & lượt ôn bị chặn `deleted_on_server`. |
| `G1M-06` | Tái kiểm finding cũ: `WP12-F-01`, `WP12-F-02`, `IDA-08-001`, trigger bất biến `knowledge_review_log` | **PASS (Audit confirmed)** | `WP12-F-01`: vẫn `STILL_OPEN` (`result_summary_bounds_error` trả `NULL` cho `attemptedCount=10 > totalQuestions=5`); `WP12-F-02`: vẫn `STILL_OPEN`; `IDA-08-001`: đã `CLOSED_LOCAL`; trigger bất biến chặn mọi `UPDATE` trực tiếp kể cả `postgres`, vẫn cho `DELETE FROM eos.devices` đặt `source_device_id = NULL`. |

### 3.2 Suite 2 — Independent Adversarial Probes Migration `0014` SRS v2 (`scripts/g1-audit/g1-srs-v2-adversarial.mjs`)

| Probe ID | Nội dung kiểm chứng | Kết quả | Tóm tắt bằng chứng thực tế |
|---|---|---|---|
| `SRS-01` | Ôn sớm `< 24h` trước hạn (`good` & `hard`) không giãn `intervalDays`/`ease`/`dueAt`; `hard` đặt `streak = 0`; parity JS ↔ SQL | **PASS** | `iv=8`, `dueAt=T0+12d`, `reviewCount=6` (`good`), `streak=0` (`hard`); JS = SQL. |
| `SRS-02` | `again` sớm tuân thủ quy tắc củng cố ADR-0007 (`iv=1`, `lapses+1`, `ease-0.20`, `streak=0`) | **PASS** | `iv=1`, `ease=2.1`, `lapses=2`, `streak=0`; JS = SQL. |
| `SRS-03` | Biên chính xác 24 giờ (`due - 86400001`, `due - 86400000`, `due - 86399999`) cho `good`/`hard`/`again` + biên cùng 1 ms `iv=1` đa thiết bị | **PASS** | 9/9 ca biên + ca cùng ms đa thiết bị khớp 100% JS ↔ SQL. |
| `SRS-04` | Tương tác ôn sớm với `status_set` (`mastered`, `archived`) và `mastered` dẫn xuất + `hard` sớm | **PASS** | `mastered` thủ công bị xóa bởi `good` sớm; `archived` được giữ nguyên; `mastered` dẫn xuất + `hard` sớm hạ về `reviewing`/`level=1`, `iv=50`; JS = SQL. |
| `SRS-05` | Differential fuzzing độc lập: **500 chuỗi ngẫu nhiên đa thiết bị** (seed `987654321`, 4 thiết bị, `10,039` lượt ôn, `3,779` lượt sớm, có `status_set`, biên `±1 ms`, `effectiveAt` lệch đồng hồ, xáo trộn thứ tự) | **PASS** | **`0/500` mismatch** — khớp từng trường 100% giữa `ReviewLog.replay` (JS) và `eos.srs_replay` (SQL). |
| `SRS-06` | Nâng cấp dữ liệu cũ `13 → 14` (kiểm `md5` toàn bảng `knowledge_review_log`) + Clock skew `+10 ngày` qua `ingest_review_log` | **PASS** | `md5Before === md5After`; bản cũ chuyển sạch từ `iv=8` (v1) sang `iv=3` (v2); lượt tương lai `+10d` bị kẹp `clock_skew=true` về `now` nên được tính là ôn sớm (không giãn giả `iv=8`), JS = SQL sau `pull_review_log`. |
| `SRS-07` | 40 hoán vị thứ tự nhận + tiêm bản trùng (JS vs gọi trực tiếp `eos.srs_replay(jsonb)` vs qua bảng `ingest_review_log` + `knowledge_srs_replay`) | **FINDING (`G1-F-03`, LOW)** | 40/40 hoán vị: **0 lỗi**; bảng `ingest_review_log` + `knowledge_srs_replay` (đảo ngược + trùng): **PASS** (`applied=8`, khớp JS); gọi trực tiếp `eos.srs_replay(jsonb)` có bản trùng: trả `applied=11` thay vì `8`. |
| `SRS-08` | Giới hạn trần 3650 ngày (`good` + `hard` đúng hạn) và biên thời điểm `[2000-01-01 .. 2100-01-01]` | **PASS** | Chạm & kẹp đúng `3650` cho cả `good` và `hard`; `4102444800001` bị chặn ở SQL (`22023 eos:invalid_review_time`) và lọc ở JS. |
| `SRS-09` | Giới hạn 10.000 lượt ôn/mục: Server SQL (`ingest_review_log` + `knowledge_srs_replay`) VÀ Client JS (**`CX-WP11-01`**) | **PASS** | Server nhận lượt thứ 10.000, từ chối lượt 10.001 (`review_log_full`), phát lại 10.000 lượt `iv=3`. Client JS từ chối `10.001` (`review_log_limit`, `0` dòng), từ chối `9999+2` (`review_log_limit`, giữ `9999`), nhập `10.000` idempotent. |
| `SRS-10` | Chống hồi sinh sau khi xóa mục dưới `0014` | **PASS** | Lượt ôn gửi muộn bị từ chối `deleted_on_server`; `knowledge_srs_replay` trả `{ srs: null, applied: 0 }`. |

### 3.3 Suite 3 — Upgrade Rehearsal, Fault Injection & Version Compatibility (`scripts/g1-audit/g1-rehearsal-compat-probes.mjs`)

| Probe ID | Nội dung kiểm chứng | Kết quả | Tóm tắt bằng chứng thực tế |
|---|---|---|---|
| `REH-01` | Backup `pg_dump` mốc 10 + Restore vào DB mới + Diễn tập `10 → 14` | **PASS** | `9/9` check đạt, snapshot trước = sau, key parity `0`. |
| `REH-02` | Nâng cấp `10 → 11 → 12 → 13 → 14` + `remote.mjs verify` + **Backend `0.2.0` HTTP thật tại cả 5 mốc (`BL-06`)** | **PASS** | Cả 5 mốc nhất quán; mốc 10 chặn `503`; mốc 11/12 route lõi `200`, route `0013` trả `503`; mốc 13/14 toàn bộ `200`. |
| `REH-03` | Lỗi giả lập giữa chừng tại mốc 12 + Rollback nguyên tử + Tiếp tục nâng cấp tiến `12 → 14` | **PASS** | Lỗi `22012` rollback sạch 100% (không để lại DDL rác), tiếp tục `12 → 14` đạt `0.3.3` / `srs_algorithm_version=2`. |
| `COMPAT-01` | **Backend `0.1.0` thật (`f145047`)** × DB `0.3.3` thật | **PASS** | Toàn bộ route `0.1.0` trả `200`, `push` accepted, `knowledgePull: "legacy_1_2"`. |
| `COMPAT-02` | **Extension `0.3.1` thật (`f145047`)** × Backend `0.2.0` thật × DB `0.3.3` thật (**`BL-05` LIVE**) | **PASS** | `0.3.1` kéo 1.2 sạch, ẩn `phrasalVerb`, sửa `note` lên `revision=2`, bảo toàn 100% `senseKey`/`context`/`learningStatus`/`phrasalVerb`/`reviewLog`. |
| `COMPAT-03` | Guardrail vận hành `0014` (`remote-deploy.mjs`, `remote.mjs`, `/v1/sync/status`) | **FINDING (`G1-F-04`, LOW)** | `FULL_DB_VERSION` còn `'0.3.2'`, `VERIFY_SQL` chưa kiểm `srs_algorithm_version`, `capabilities` chưa có `srsAlgorithmVersion`. |

### 3.4 Xác minh nguyên bản script Codex `CX-WP11-01` (`f3cf7d2:lac-copilot/tests/codex/wp11-local.cjs`)
- Ca 1 (`orphan or test review must roll back`): **PASS**.
- Ca 3 (`import must respect WP1 per-item review limit`, `10,001` lượt): **PASS** (`# import rejected: review_log_limit`, `# stored=0`). → **Xác nhận độc lập `CX-WP11-01` = `CLOSED_LOCAL`.**
- Ca 2 & Ca 4 (dùng dữ liệu lượt ôn cách nhau 1 ms viết cho SRS v1): báo lệch `expected 3650 / actual 3` và `expected ['mastered',5,5,50] / actual ['learning',2,5,3]` — **đây là khác biệt có chủ ý đúng theo ADR-0007 (SRS v2)**, không phải lỗi hồi quy.

---

## 4. Hạng mục NOT TESTED / BLOCKED (Giới hạn Môi trường Local)

| Hạng mục | Trạng thái | Lý do |
|---|---|---|
| Chạy `remote.mjs preflight/status/verify/apply` trên `english-os-dev` thật | **BLOCKED (By Policy)** | Cấm truy cập Supabase remote và không dùng PAT trong đợt kiểm toán local. |
| Kiểm collation thực tế của `english-os-dev` (`lower('ĐỊA CHỈ') = 'địa chỉ'`) | **NOT TESTED** | Cần chạy trực tiếp trên remote ở Bước 4 của kế hoạch G1 sau khi PO duyệt. |
| Backup & diễn tập khôi phục trên bản dump thật của `english-os-dev` (có bài luyện E7) | **NOT TESTED** | Bắt buộc PO tự thực hiện trên máy cá nhân trước G1 (không dùng dữ liệu thật trong audit). |
| Hiệu năng khóa `ALTER TABLE eos.knowledge_entries` và tải đa thiết bị thực tế trên Chrome cài đặt | **NOT TESTED** | Môi trường local chỉ có dữ liệu tổng hợp và Chromium Playwright. |
