# ENGLISH OS — G1 MIGRATION READINESS FINDING REGISTRY

- **Audit Campaign:** Independent G1 Migration Readiness Audit (`0011 + 0012 + 0013 + 0014`, DB `0.2.x → 0.3.3`)
- **Pinned Checkpoint:** `feature/phase6c-wp6-session-summary` @ `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Audit Branch:** `antigravity/g1-migration-readiness-audit`
- **Date (UTC):** 2026-12-21
- **Status Legend:** `NEW_OPEN` (lỗi mới có bằng chứng tái hiện độc lập trên `944fec8`), `STILL_OPEN` (lỗi cũ còn tồn tại trên `944fec8`), `REPRODUCED` (lỗi theo dõi đã tái hiện lại độc lập), `CLOSED_LOCAL` (đã xác minh sửa xong bằng kiểm thử độc lập ở mức local trên `944fec8`), `VERIFIED_LOCAL` (khoảng trống kiểm thử đã được kiểm chứng thực tế trên `944fec8`), `DEFERRED` (chờ phê duyệt cloud/vận hành).

---

## 1. Summary Counts (Checkpoint `944fec8`)

| Nhóm | Critical | High | Medium | Low | Tổng |
|---|---:|---:|---:|---:|---:|
| **New Findings (G1 Audit)** | 0 | **1** (`G1-F-01`) | **1** (`G1-F-02`) | **2** (`G1-F-03`, `G1-F-04`) | **4** |
| **Existing / Tracked Findings — Still Open / Reproduced** | 0 | 0 | 0 | **4** (`WP6-F04`, `WP12-F-01`, `WP12-F-02`, `BL-14`) | **4** |
| **Existing Findings — Verified Closed / Cleared Locally** | 0 | 0 | **1** (`CX-WP11-01`) | **3** (`IDA-08-001`, `BL-05`, `BL-06`) | **4** |
| **Deferred Cloud Ops** | 0 | 0 | 0 | **1** (`IDA-06-004`) | **1** |

---

## 2. New Findings Discovered in G1 Migration Readiness Audit

### `G1-F-01` — HIGH — Concurrent `delete_my_knowledge_by_filter` (`0013`) or `delete_my_records` (`0008`) vs `ingest_entity_snapshots` Causes Split-Brain Resurrection

- **Status:** `NEW_OPEN`
- **Severity:** **HIGH** (Data Integrity / Anti-Resurrection Invariant Violation — ADR-0006 §6, PO Q1 C-12)
- **Affected Scope:**
  - `central-db/supabase/migrations/20261221000100_knowledge_sync_v2.sql` (`0013`, lines 60–97: `eos.delete_my_knowledge_by_filter`)
  - `central-db/supabase/migrations/20261219000100_wp1_2_stabilization.sql` (`0012`, lines 129–160: `eos.apply_snapshot`)
  - `central-db/supabase/migrations/20261216000800_deletion_export.sql` (`0008`, lines 14–63: `eos.delete_my_records`)
- **Commit Verified:** `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Root Cause:**
  1. Trong `eos.apply_snapshot` (`0012:150–157`), kiểm tra bia mộ (`if exists (select 1 from eos.data_tombstones ...)`) được thực hiện **trước** `select ... for update` trên bảng đích dưới mức cô lập mặc định `READ COMMITTED`.
  2. Cả `eos.delete_my_knowledge_by_filter` (`0013`) và `eos.delete_my_records` (`0008`) **không** lấy khóa tư vấn theo người dùng (`eos:knowledge_cap:<uid>` hoặc khóa đồng bộ thực thể dùng chung với `ingest_entity_snapshots`).
  3. Khi Tx2 (`delete_my_knowledge_by_filter` hoặc `delete_my_records`) đang xóa một mục `K` và chèn bia mộ `('knowledge', K)` (chưa commit), Tx1 (`ingest_entity_snapshots` từ thiết bị khác gửi bản cập nhật với `baseRevision = 1` cho `K`) chạy kiểm tra bia mộ → chưa thấy bia mộ chưa commit → chuyển sang `SELECT ... FOR UPDATE` và chờ khóa dòng `K` của Tx2 → Tx2 `COMMIT` → Tx1 tỉnh dậy, thấy `cur IS NULL` vì dòng đã bị xóa → **không kiểm tra lại `eos.data_tombstones`**, rơi thẳng vào nhánh `INSERT` tạo lại `K` ở `revision = 1`!
- **Reproduction Steps:** Chạy `node scripts/g1-audit/g1-migration-probes.mjs` (Probe `G1M-04`, Scenario B cho `0013` và Scenario D cho `0008`).
- **Expected:** Sau khi Tx2 xóa `K` và commit, Tx1 phải từ chối bản cập nhật với lý do `deleted_on_server`; bảng `eos.knowledge_entries` không còn dòng `K`.
- **Actual (Live PG17 Evidence — `docs/g1-audit/evidence/probe-0013-0014-migrations.json`):**
  - **Scenario B (`0013 delete_my_knowledge_by_filter`):** `deleteResult.deleted = 6`, `ingestCounts.accepted = 1`, sau khi cả 2 giao dịch commit: `eos.knowledge_entries` chứa dòng sống `{"knowledge_id":"44444444-0000-4000-8000-000000000099","revision":1,"title":"concurrent-updated"}` **đồng thời** `eos.data_tombstones` cũng chứa bia mộ `{"entity_key":"44444444-0000-4000-8000-000000000099","reason":"user_request"}` (`splitBrainResurrection: true`).
  - **Scenario D (`0008 delete_my_records`):** Kết quả tương tự với `knowledge_id = 44444444-0000-4000-8000-000000000077` (`splitBrainDeleteMyRecords: true`).
  - Ngoài ra ở **Scenario A**, một giao dịch `ingest_entity_snapshots` đang giữ khóa chờ commit làm `delete_my_knowledge_by_filter` bị `55P03 lock timeout` (không tuần tự hóa qua advisory lock chung).
- **Impact:** Phá vỡ bất biến chống hồi sinh dữ liệu đã xóa (`tombstone wins`). Khi đồng bộ đa thiết bị (PO Q1 C-12), dữ liệu vừa bị xóa theo bộ lọc hoặc xóa chọn lọc ở máy A có thể hồi sinh thành bản ghi `revision = 1` trên máy chủ trong khi bia mộ vẫn tồn tại — gây trạng thái split-brain không hội tụ giữa các thiết bị.
- **Recommended Fix (Forward Migration `0015` — KHÔNG sửa các file `0011`–`0014` đã ghim checksum):**
  1. Trong `eos.apply_snapshot`: sau khi `SELECT ... FOR UPDATE` trả về `cur IS NULL`, **kiểm tra lại** `EXISTS (SELECT 1 FROM eos.data_tombstones ...)` trước khi `INSERT`.
  2. Lấy khóa tư vấn chung theo người dùng (ví dụ `pg_advisory_xact_lock(hashtextextended('eos:entity_write:' || uid::text || ':' || entity_type, 0))` hoặc dùng chung namespace khóa `eos:knowledge_cap:`) ở đầu `delete_my_knowledge_by_filter`, `delete_my_records`, và `ingest_entity_snapshots` (theo thứ tự khóa nhất quán để tránh deadlock).
  3. Bổ sung test concurrency cho cả Scenario B và Scenario D vào `central-db/tests/node/`.

---

### `G1-F-02` — MEDIUM — `0013` `delete_my_knowledge_by_filter` (và `0008` `delete_my_records` / `delete_all_my_learning_data`) Crash `SQLSTATE 23503` (HTTP 500) Khi Người Dùng Chưa Có Hồ Sơ `eos.profiles`

- **Status:** `NEW_OPEN`
- **Severity:** **MEDIUM** (Unhandled FK Violation → HTTP 500 `internal_error`; tái diễn mẫu lỗi `IDA-05-001`)
- **Affected Scope:**
  - `central-db/supabase/migrations/20261221000100_knowledge_sync_v2.sql` (`0013`, line 77)
  - `central-db/supabase/migrations/20261216000800_deletion_export.sql` (`0008`, lines 26 & 76)
  - `backend/supabase/functions/_shared/eos/errors.js` (line 73 ánh xạ `23503` thành HTTP 500 `internal_error`)
- **Commit Verified:** `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Root Cause:** `eos.privacy_requests.user_id` có khóa ngoại `privacy_requests_user_id_fkey` tham chiếu `eos.profiles(user_id)`. Ở WP1.2 (`0012`), `IDA-05-001` đã sửa `delete_my_account_data` và `export_manifest`, nhưng `delete_my_knowledge_by_filter` mới viết ở `0013` (cùng `delete_my_records` và `delete_all_my_learning_data` ở `0008`) chèn thẳng vào `eos.privacy_requests` mà không gọi `perform eos.ensure_profile(uid)` và không xử lý trường hợp chưa có dòng trong `eos.profiles`.
- **Reproduction Steps:** Tạo tài khoản `auth.users` mới chưa gọi `upsert_my_profile`/`register_device`, sau đó gọi `eos.delete_my_knowledge_by_filter(ARRAY['vocabulary'], NULL, NULL, 'DELETE_KNOWLEDGE_SELECTION')` (Probe `G1M-03` trong `scripts/g1-audit/g1-migration-probes.mjs`).
- **Expected:** Trả về kết quả sạch `{ deleted: 0, ... }` (hoặc tạo hồ sơ tối thiểu trước khi ghi nhật ký `privacy_requests`), HTTP `200`.
- **Actual (Live PG17 Evidence — `docs/g1-audit/evidence/probe-0013-0014-migrations.json`):**
  - `delete_my_knowledge_by_filter` (`0013`): **FAIL** — `SQLSTATE 23503`, `constraint: "privacy_requests_user_id_fkey"`, `Key (user_id)=(...) is not present in table "profiles"`.
  - `delete_my_records` (`0008`): **FAIL** — cùng lỗi `SQLSTATE 23503`.
  - `delete_all_my_learning_data` (`0008`): **FAIL** — cùng lỗi `SQLSTATE 23503`.
  - `delete_my_account_data` (`0012`): **PASS** (`{ deleted: true, alreadyDeleted: true }`).
- **Impact:** Tài khoản vừa đăng nhập OTP (ví dụ mở V3.7 web rồi bấm xóa dữ liệu trước khi đăng ký thiết bị hoặc cập nhật hồ sơ) nhận HTTP `500 internal_error` thay vì `200`.
- **Recommended Fix (Forward Migration `0015`):** Gọi `perform eos.ensure_profile(uid)` (hoặc xử lý nhánh `not exists (select 1 from eos.profiles where user_id = uid)` trả về `{ deleted: 0 }` an toàn tương tự `delete_my_account_data`) trong cả 3 hàm `delete_my_knowledge_by_filter`, `delete_my_records`, và `delete_all_my_learning_data`.

---

### `G1-F-03` — LOW — Direct `eos.srs_replay(jsonb)` (`0014`) Không Khử Trùng `reviewId` Trùng Lặp Trong Mảng JSONB Đầu Vào

- **Status:** `NEW_OPEN`
- **Severity:** **LOW** (Pure-function JS ↔ SQL parity edge case; không ảnh hưởng dữ liệu bảng thực)
- **Affected Scope:** `central-db/supabase/migrations/20261221000200_srs_v2_early_review.sql` (`0014`, lines 16–24)
- **Commit Verified:** `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Root Cause:** JS `ReviewLog.replay()` gọi `merge()` trước khi lặp, nên tự động khử trùng theo `reviewId`. Trong khi đó, `eos.srs_replay(p_entries jsonb)` (được `GRANT EXECUTE TO authenticated`) lặp trực tiếp trên `jsonb_array_elements(p_entries)` mà không lọc `DISTINCT ON (reviewId)`.
- **Reproduction Steps:** Chạy `node scripts/g1-audit/g1-srs-v2-adversarial.mjs` (Probe `SRS-07`): truyền 8 lượt ôn hợp lệ + 3 bản sao trùng `reviewId` vào cả `ReviewLog.replay` (JS) và `eos.srs_replay` (SQL).
- **Expected:** Nếu coi `eos.srs_replay(jsonb)` tương đương hoàn toàn `ReviewLog.replay`, cả hai trả `applied = 8`.
- **Actual (`docs/g1-audit/evidence/probe-srs-v2-adversarial.json`):**
  - JS `ReviewLog.replay`: `applied = 8`.
  - Direct SQL `eos.srs_replay(jsonb)`: `applied = 11` (phát lại bản trùng).
  - **Table-backed `eos.ingest_review_log` + `eos.knowledge_srs_replay(uuid)`:** `applied = 8`, khớp 100% JS vì khóa chính `(user_id, review_id)` trên `eos.knowledge_review_log` chặn trùng tại nguồn.
- **Impact:** Thấp — không ảnh hưởng luồng production qua `knowledge_srs_replay` và `ingest_review_log`; chỉ ảnh hưởng nếu gọi trực tiếp `eos.srs_replay(jsonb)` với đầu vào chưa khử trùng.
- **Recommended Fix (Optional in `0015`):** Thêm `distinct on (e ->> 'reviewId')` trong subquery đầu vào của `eos.srs_replay(jsonb)` (hoặc ghi rõ tiền điều kiện đầu vào đã khử trùng theo `reviewId`).

---

### `G1-F-04` — LOW — Thiếu Guardrail Vận Hành Cho SRS v2 (`0014`) Tại `remote-deploy.mjs`, `remote.mjs` và `/v1/sync/status` (+ Lỗi Tên File Tham Chiếu Trong `WP1_G1_MIGRATION_PLAN.md`)

- **Status:** `NEW_OPEN`
- **Severity:** **LOW** (Operational Safety / Release Guardrail)
- **Affected Scope:**
  - `backend/scripts/remote-deploy.mjs` (line 40: `export const FULL_DB_VERSION = '0.3.2'`)
  - `central-db/scripts/remote.mjs` (lines 287–349: `VERIFY_SQL` / `verifyChecks`)
  - `backend/supabase/functions/_shared/eos/routes.js` (lines 210–215: `/v1/sync/status` `capabilities`)
  - `docs/phase6/WP1_G1_MIGRATION_PLAN.md` (line 31: ghi `docs/phase6/ADR-0007-srs-early-review.md` thay vì tên file thực tế `docs/phase6/ADR-0007_EARLY_REVIEW_NO_EXTENSION.md`)
- **Commit Verified:** `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Evidence (`COMPAT-03` trong `docs/g1-audit/evidence/probe-rehearsal-compat.json`):**
  - `remoteDeployFullDbVersion: "0.3.2"` (không cảnh báo nếu deploy `eos-api 0.2.0` lên DB dừng ở `13/0.3.2` vốn còn chạy SRS v1).
  - `verifySqlChecksSrsAlgorithmVersion: false` (`remote.mjs verify` không tự động kiểm `db_meta.srs_algorithm_version = '2'` tại 14 migration, phụ thuộc kiểm tra tay ở Bước 6).
  - `hasSrsAlgorithmVersionInCapabilities: false` (Extension `0.4.0` không nhận biết được từ `/v1/sync/status` nếu máy chủ vẫn ở SRS v1).
- **Recommended Fix:** Nâng `FULL_DB_VERSION = '0.3.3'` trong `remote-deploy.mjs`, bổ sung kiểm tra `srs_algorithm_version = '2'` khi `history_rows = 14` vào `remote.mjs` `VERIFY_SQL`/`verifyChecks`, thêm `srsAlgorithmVersion` vào `capabilities` trước G2/ext `0.4.0`, và sửa đường dẫn ADR-0007 ở `WP1_G1_MIGRATION_PLAN.md:31`.

---

## 3. Re-Verification of Prior & Backlog Findings on Checkpoint `944fec8`

| ID | Nguồn | Mức | Trạng thái trên `944fec8` | Bằng chứng xác minh độc lập bởi Antigravity |
|---|---|---|---|---|
| **`CX-WP11-01`** | Codex WP1.2 (`f3cf7d2`) | Medium | **`CLOSED_LOCAL`** | Chạy cả probe `SRS-09` (`10001` → `review_log_limit`, `0` dòng; `9999+2` → `review_log_limit`, giữ `9999`) lẫn script nguyên gốc `f3cf7d2:lac-copilot/tests/codex/wp11-local.cjs` (Ca 1 & Ca 3 PASS: `# import rejected: review_log_limit`, `# stored=0`; Ca 2 & Ca 4 lệch kỳ vọng `3650/50 → 3/3` đúng do chuyển từ SRS v1 sang SRS v2 theo ADR-0007). |
| **`BL-05`** | Phase 6B Backlog | Low/Compat | **`VERIFIED_LOCAL`** | `COMPAT-02`: chạy **Extension `0.3.1` thật (`f145047`)** × **Backend `0.2.0` thật** × **PG17 DB `0.3.3` thật** — kéo 1.2 an toàn, ẩn loại 1.3 (`phrasalVerb`), đẩy sửa `note` lên `revision=2` và bảo toàn 100% `senseKey`, `context`, `learningStatus`, `phrasalVerb`, `reviewLog`. |
| **`BL-06`** | Phase 6B Backlog | Low/Compat | **`VERIFIED_LOCAL`** | `REH-02`: chạy **Backend `0.2.0` HTTP thật** trên **PG17 thật** tại đủ 5 mốc `10/11/12/13/14` — mốc `10` trả `503`, mốc `11/12` trả `200` lõi + `503` cho route 0013 + `reviewLogSync: false`, mốc `13/14` trả `200` toàn bộ. |
| **`IDA-08-001`** | IDA Wave 3 | Low | **`CLOSED_LOCAL`** | Commit `83a6d7d`: `central-db/tests/node/g1_restore_rehearsal.test.js` đã đọc `EOS_DOCKER_CONTAINER` (xác minh trong `G1M-06`). |
| **`WP6-F04`** | WP6 Registry | Low/Med (UI) | **`REPRODUCED` (`STILL_OPEN`)** | Tái hiện **2/2 lần chạy độc lập** trên `944fec8`: `WP6-E10` thất bại ở `light/280 #sum-close nằm trong khung` (lần chạy full) và `light/280 #sum-rest nằm trong khung` (lần chạy lẻ `wp6Summary.e2e.test.js`, `actual: null` boundingBox). Không chặn G1 DB, nhưng là lỗi E2E/UI thực tế của WP6. |
| **`WP12-F-01`** | Antigravity WP1.2 | Low | **`STILL_OPEN`** | `G1M-06`: `SELECT eos.result_summary_bounds_error('{"totalQuestions":5,"correctCount":2,"wrongCount":1,"skippedCount":2,"attemptedCount":10}'::jsonb)` vẫn trả `NULL` (chấp nhận `attemptedCount > totalQuestions`). Không chặn G1. |
| **`WP12-F-02`** | Antigravity WP1.2 | Low | **`STILL_OPEN`** | `G1M-06`: `remote.mjs` `transactionControlStatements` vẫn báo dương tính giả `["END $việt$"]` với thẻ đô-la Unicode. Không chặn G1 (0011–0014 chỉ dùng thẻ ASCII). |
| **`BL-14`** | Phase 6B Backlog | Low | **`STILL_OPEN`** | `central-db/package.json` vẫn ghi `"version": "0.3.0"` trong khi DB đã ở `0.3.3`. |
| **`IDA-06-004`** | IDA Wave 2 / TD-01 | Low (Ops) | **`DEFERRED`** | Cron bảo trì, tắt đăng ký mới trên cloud, giám sát dung lượng Free Tier — giữ trạng thái trì hoãn theo quyết định PO. |

---

## 4. Machine-Readable Evidence Pointers

- `docs/g1-audit/evidence/probe-0013-0014-migrations.json` & `.log`
- `docs/g1-audit/evidence/probe-srs-v2-adversarial.json` & `.log`
- `docs/g1-audit/evidence/probe-rehearsal-compat.json` & `.log`
- `docs/g1-audit/evidence/codex-cx-wp11-01-verbatim.txt`
- `docs/g1-audit/evidence/recheck-wp6-e2e.txt`
- `docs/g1-audit/evidence/checksums-944fec8.sha256`
