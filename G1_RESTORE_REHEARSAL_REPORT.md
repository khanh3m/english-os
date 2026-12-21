# ENGLISH OS — G1 RESTORE & UPGRADE REHEARSAL REPORT (10 → 14)

- **Audit Campaign:** Independent G1 Migration Readiness Audit
- **Auditor:** Antigravity (Independent QA Engineer, Security Reviewer & Software Quality Auditor)
- **Target Development Branch / Commit:** `feature/phase6c-wp6-session-summary` @ `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Audit Branch:** `antigravity/g1-migration-readiness-audit`
- **Date (UTC):** 2026-12-21
- **Environment:** Local isolated Docker container `eosdb` (`supabase/postgres:17.12.0.006`, `127.0.0.1:54322`), Node.js `v22.23.5`, synthetic data ONLY. **ZERO remote Supabase access, ZERO PAT, ZERO real learning/STUDY4 data.**

---

## 1. Executive Summary

Diễn tập nâng cấp và phục hồi độc lập cho gói **G1 (`0011 + 0012 + 0013 + 0014`, DB `0.2.0 → 0.3.3`, `10 → 14` migration)** đã được thực hiện đầy đủ trên PostgreSQL 17 cục bộ bằng script độc lập [`scripts/g1-audit/g1-rehearsal-compat-probes.mjs`](scripts/g1-audit/g1-rehearsal-compat-probes.mjs).

| Hạng mục diễn tập | Kết quả | Bằng chứng |
|---|---|---|
| **REH-01:** Backup `pg_dump --data-only --schema=eos` tại mốc 10 (`0.2.0`) + Restore vào DB mới + Diễn tập `10 → 14` trên bản khôi phục | **PASS** (9/9 check) | `docs/g1-audit/evidence/probe-rehearsal-compat.json` (`dumpBytes: 14737`) |
| **REH-02:** Nâng cấp từng bước `10 → 11 → 12 → 13 → 14` có dữ liệu + `g1-integrity-snapshot.sql` + `g1-parity-check.sql` + `remote.mjs verifyChecks('post-5b')` + **Backend `0.2.0` HTTP thật tại mọi điểm dừng (`BL-06`)** | **PASS** (5/5 mốc) | `docs/g1-audit/evidence/probe-rehearsal-compat.json` |
| **REH-03:** Giả lập lỗi giữa quá trình nâng cấp (tại mốc 12) + Rollback nguyên tử + Tiếp tục nâng cấp tiến an toàn (`12 → 14`) + Kiểm chứng cơ chế forward recovery `0014` | **PASS** | `docs/g1-audit/evidence/probe-rehearsal-compat.json` |
| **SRS-06:** Nâng cấp `13 → 14` khi đã có `eos.knowledge_review_log` — đối chiếu `md5` toàn bảng nhật ký ôn trước/sau `0014` | **PASS** (`md5` khớp 100%) | `docs/g1-audit/evidence/probe-srs-v2-adversarial.json` |
| **COMPAT-01:** Backend `0.1.0` thật (`f145047`) × DB `0.3.3` thật (14 migration) | **PASS** | `docs/g1-audit/evidence/probe-rehearsal-compat.json` |
| **COMPAT-02:** **Extension `0.3.1` thật (`f145047`)** × Backend `0.2.0` thật × DB `0.3.3` thật (**`BL-05` LIVE**) | **PASS** | `docs/g1-audit/evidence/probe-rehearsal-compat.json` |
| **COMPAT-03:** Kiểm tra guardrail vận hành của `remote-deploy.mjs`, `remote.mjs` và `/v1/sync/status` đối với `0014` (SRS v2) | **FINDING (`G1-F-04`, LOW)** | `FULL_DB_VERSION` vẫn `'0.3.2'`, `VERIFY_SQL` chưa tự động kiểm `srs_algorithm_version` |

> **Lưu ý tách biệt:** Cơ chế nâng cấp và phục hồi `10 → 14` đạt **PASS về mặt kỹ thuật vận hành migration** (không hỏng dữ liệu cũ, không phá backup/restore, không phá client `0.3.1` / backend `0.1.0`). Tuy nhiên, lỗi concurrency `G1-F-01` (HIGH) và lỗi thiếu hồ sơ `G1-F-02` (MEDIUM) nằm ở tầng logic hàm SQL của `0013` và `0008`/`0012` được trình bày chi tiết trong `G1_FINDING_REGISTRY.md` và `G1_MIGRATION_READINESS_AUDIT_REPORT.md`.

---

## 2. Checksum Verification (0001–0014 & Baseline V3.6)

Toàn bộ 14 file migration và baseline V3.6 được kiểm tra SHA-256 tại `944fec8` (chi tiết đầy đủ tại `docs/g1-audit/evidence/checksums-944fec8.sha256`):

| File | Vai trò | SHA-256 thực đo trên `944fec8` | Đối chiếu kế hoạch G1 |
|---|---|---|---|
| `english-os-v3.6-animated-lac.html` | Baseline V3.6 (bất biến) | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` | **KHỚP (INTACT)** |
| `20261218000100_knowledge_bank_v2.sql` (`0011`) | G1 Migration #1 (WP1.1) | `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` | **KHỚP (PINNED)** |
| `20261219000100_wp1_2_stabilization.sql` (`0012`) | G1 Migration #2 (WP1.2) | `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` | **KHỚP (PINNED)** |
| `20261221000100_knowledge_sync_v2.sql` (`0013`) | G1 Migration #3 (WP4) | `e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` | **KHỚP (PINNED)** |
| `20261221000200_srs_v2_early_review.sql` (`0014`) | G1 Migration #4 (SRS v2 / ADR-0007) | `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9` | **KHỚP** |

10 migration đã phát hành Phase 4–5B (`20261216000100` → `20261217000100`) không thay đổi byte nào.

---

## 3. Diễn tập Backup & Restore (REH-01)

### 3.1 Dữ liệu tổng hợp khởi tạo tại mốc 10 (`db_version = 0.2.0`)
Trên database mới `eos_g1_reh_main` (áp đúng 10 migration đầu tới `20261217000100`, bật `eos_api WITH LOGIN` mô phỏng đúng trạng thái `post-5b` của `english-os-dev`):
- `profiles`: `2` (User A, User B)
- `devices`: `2` (Chrome A 0.3.1, Chrome B 0.3.1)
- `consent_records`: `4` (`remote_sync_activity` + `remote_sync_knowledge` cho cả 2 user)
- `learning_sessions`: `1` (COMPLETED EXAM session có đầy đủ `visibleIntervals`, `focusIntervals`, `TimeStats`)
- `learning_events`: `2` (`SESSION_STARTED`, `QUESTION_ANSWERED`)
- `knowledge_entries`: `3` (2 mục sống của User A: `Address`, `Invoice`; 1 mục sống của User B: `Đọc câu hỏi trước`)
- `knowledge_entry_tags`: `4`
- `data_tombstones`: `1` (1 mục `grammar` của User A bị xoá trước G1 qua `eos.delete_my_records`)

### 3.2 Quy trình & Kết quả Backup / Restore
1. Chụp `g1-integrity-snapshot.sql` tại mốc 10 (`snap10`).
2. Xuất sao lưu bằng `pg_dump` PG17:
   `docker exec eosdb pg_dump -U postgres -d eos_g1_reh_main --data-only --schema=eos --no-owner --no-privileges` → file SQL `14,737 bytes`.
3. Gọi trực tiếp công cụ khôi phục `central-db/scripts/g1-restore-rehearsal.mjs` (`rehearse()`) với `--dump` và `--snapshot snap10` vào DB dùng-một-lần mới `eos_g1_reh_restore`.
4. Kết quả: **9/9 kiểm tra ĐẠT (`ok: true`)**:
   - Áp đúng 10 migration trước G1.
   - Nạp dump không lỗi (`session_replication_role = replica`).
   - `db_version` khôi phục = `0.2.0`; `g1-integrity-snapshot.sql` của bản khôi phục **khớp từng byte** với `snap10`.
   - Áp tiếp 4 migration (`0011 + 0012 + 0013 + 0014`) trên bản khôi phục → `db_version = 0.3.3`.
   - Ảnh chụp toàn vẹn sau G1 **khớp từng byte** với `snap10` (không mất hoặc biến đổi dữ liệu 1.2).
   - `g1-parity-check.sql` → **`mismatches = 0`**.

---

## 4. Diễn tập Nâng cấp Từng bước `10 → 11 → 12 → 13 → 14` & Kiểm chứng Điểm dừng Trung gian (REH-02 / LIVE BL-06)

Tại mỗi mốc dừng (`10`, `11`, `12`, `13`, `14`), chúng tôi kiểm tra đồng thời:
1. Toàn vẹn dữ liệu `g1-integrity-snapshot.sql` so với mốc 10.
2. Parity chuẩn hoá khoá JS ↔ SQL (`g1-parity-check.sql`, từ mốc 11+).
3. Bộ kiểm tra `central-db/scripts/remote.mjs` (`VERIFY_SQL` + `verifyChecks(..., { stage: 'post-5b' })`).
4. Bộ kiểm tra `backend/scripts/remote-deploy.mjs` (`dbStateOk` + `dbStateOkForBackend`).
5. **Khởi chạy `eos-api 0.2.0` thật (`createApp` + `createDb` kết nối vai trò `eos_api` thật, `dbVersionTtlMs: 0`) gửi yêu cầu HTTP thực tế tới từng endpoint (kiểm chứng LIVE `BL-06`).**

| Mốc | `db_version` | Snapshot khớp mốc 10 | Key Parity | `remote.mjs verify` (`post-5b`) | `remote-deploy` `dbStateOk` / `forBackend02` | HTTP `/health?deep=1` | HTTP `/v1/me` & `/v1/sync/status` | HTTP `/v1/knowledge` | HTTP `/v1/sync/changes/review-log` & `/v1/privacy/delete-knowledge` | `capabilities.reviewLogSync` |
|---:|---|---:|---:|---:|---|---:|---:|---:|---:|---|
| **10** | `0.2.0` | **MATCH** | N/A | **0 fail** | `true` / **`false`** | `200` | `503` (`db_version_unsupported`) | `503` | `503` (`db_version_unsupported`) | `null` (503) |
| **11** | `0.3.0` | **MATCH** | `0` | **0 fail** | `true` / `true` | `200` | `200` | `200` (fallback 1.3) | `503` (`db_version_unsupported`) | `false` |
| **12** | `0.3.1` | **MATCH** | `0` | **0 fail** | `true` / `true` | `200` | `200` | `200` (fallback 1.3) | `503` (`db_version_unsupported`) | `false` |
| **13** | `0.3.2` | **MATCH** | `0` | **0 fail** | `true` / `true` | `200` | `200` | `200` (`list_my_knowledge`) | `200` | `true` |
| **14** | `0.3.3` | **MATCH** | `0` | **0 fail** | `true` / `true` | `200` | `200` | `200` (`list_my_knowledge`) | `200` | `true` |

**Kết luận REH-02 / BL-06:**
- Dừng tại mốc **11 (`0.3.0`)**, **12 (`0.3.1`)**, hoặc **13 (`0.3.2`)** đều là **trạng thái nhất quán và hợp lệ**.
- `eos-api 0.2.0` thật chạy trên DB thật dừng ở `10` bị chặn sạch bằng `503 db_version_unsupported` (đảm bảo thứ tự phát hành `DB → Backend`). Trên DB dừng ở `11` hoặc `12`, các route lõi hoạt động bình thường (`200`), còn hai route phụ thuộc `0013` suy giảm an toàn về `503 db_version_unsupported` (không bao giờ trả 500 mơ hồ) và `capabilities.reviewLogSync = false`.

---

## 5. Diễn tập Lỗi Giữa Quá Trình Nâng Cấp & Forward Recovery (REH-03)

### 5.1 Giả lập lỗi tại mốc 12 → 13
1. Dựng DB `eos_g1_reh_fault` có dữ liệu tổng hợp tại mốc 12 (`db_version = 0.3.1`), chụp `snap12`.
2. Gửi một migration lỗi được đóng gói bằng chính `remote.mjs` `buildMigrationRequest()` (chứa `CREATE FUNCTION eos._should_rollback_probe()`, `UPDATE eos.db_meta SET value = '0.3.2-broken'`, rồi cố ý gây lỗi chia cho 0 `SELECT 1/0`).
3. Kết quả kiểm chứng:
   - PostgreSQL trả `SQLSTATE 22012` và **rollback toàn bộ giao dịch ngầm định**.
   - `db_version` giữ nguyên `0.3.1`; hàm `_should_rollback_probe` **không tồn tại** (`0`); bảng `eos_migration_checksums` vẫn đúng `12` dòng; `g1-integrity-snapshot.sql` **khớp 100% với `snap12`**.
4. **Tiếp tục nâng cấp tiến an toàn (NO reset / NO destructive rollback):**
   - Chạy tiếp `db.migrate()` → áp sạch `0013` và `0014` (`resumedCount = 2`), đạt `db_version = 0.3.3`, `srs_algorithm_version = '2'`.
   - Ảnh chụp toàn vẹn sau khi tiếp tục **khớp 100% với `snap12`**.
   - Chạy lại `db.migrate()` lần nữa → `0` migration áp mới (idempotent).

### 5.2 Phương án Forward Recovery nếu `0014` thất bại hoặc cần quay SRS về v1
- Nếu `0014` thất bại khi `apply`: giao dịch `0014` tự rollback, DB dừng sạch ở **`13 / 0.3.2`** (`eos.srs_replay` vẫn là SRS v1). Backend `0.1.0` và Extension `0.3.1` tiếp tục chạy bình thường. **Bắt buộc không phát hành Extension `0.4.0`** khi DB chưa đạt `14 / 0.3.3`.
- Nếu `0014` đã áp thành công nhưng về sau cần quay lại SRS v1: **không** xóa migration hay reset DB; chỉ cần viết migration tiến mới (`0015` hoặc tiếp theo) gọi `CREATE OR REPLACE FUNCTION eos.srs_replay(jsonb)` khôi phục thân hàm v1 và cập nhật `db_meta.srs_algorithm_version = '1'`. Vì `0014` **không sửa hay xóa bất kỳ dòng nào trong `eos.knowledge_review_log`** (đã xác minh `md5` bất biến 100% trong `SRS-06`), toàn bộ dữ liệu lịch sử được bảo toàn nguyên vẹn khi phát lại theo v1 hay v2.

---

## 6. Kiểm chứng Tương thích Đa phiên bản Thực tế (COMPAT-01 & LIVE BL-05)

### 6.1 Backend `0.1.0` thật (`f145047`) × DB `0.3.3` thật (`14` migration) — `COMPAT-01`
- Trích xuất mã nguồn thật của `backend/supabase/functions/_shared/eos/` tại commit Phase 5B `f145047` (`VERSION = 0.1.0`) và chạy trực tiếp trên PostgreSQL `0.3.3`:
  - `GET /health?deep=1` → `200` (`version: "0.1.0"`, `database: "ok"`)
  - `GET /v1/me` → `200`
  - `GET /v1/sync/status` → `200` (`capabilities.knowledgePull: "legacy_1_2"`)
  - `GET /v1/sync/changes/knowledge` → `200` (`2` bản ghi hình dạng 1.2)
  - `GET /v1/entities/knowledge/{id}` → `200`
  - `POST /v1/sync/entities/knowledge` → `200` (`accepted: 1, rejected: 0`)
  - `GET /v1/privacy/export` → `200`
- **Kết quả:** **PASS** — `eos-api 0.1.0` đang chạy trên `english-os-dev` không bị phá vỡ sau khi nâng DB lên `0.3.3`.

### 6.2 Extension `0.3.1` thật (`f145047`) × Backend `0.2.0` thật × DB `0.3.3` thật — `COMPAT-02` (`LIVE BL-05`)
- Trích xuất toàn bộ module thật của Extension `0.3.1` (`f145047`, `SCHEMA_VERSION = 1.2.0`) vào Node VM cách ly với `fake-indexeddb`, nối `fetch` trực tiếp vào `eos-api 0.2.0` + PostgreSQL 17 `0.3.3`:
  1. Thiết bị `0.4.0` đẩy 1 mục `vocabulary` giàu trường 1.3 (`senseKey: "v. phân bổ ngân sách"`, `context: { text: "We allocate budget quarterly.", authoredBy: "user", sourceKind: "own_sentence" }`, `learningStatus: "reviewing"`) + 1 mục loại chỉ có ở 1.3 (`phrasalVerb: "put off"`) + 1 dòng `review_log`.
  2. **Extension `0.3.1` thật** chạy `cloud.run('bl05-pull')`: kéo thành công `3` mục tương thích 1.2, **ẩn an toàn mục `phrasalVerb` (chỉ 1.3)** mà không lỗi (`ext031HidCollocation: true`, `state: "ok"`).
  3. **Extension `0.3.1` thật** sửa `note` của mục `vocabulary` qua chính `SessionTracker.saveKnowledge` rồi chạy `cloud.run('bl05-push')` (`state: "ok"`).
  4. Kiểm tra trực tiếp trong PostgreSQL `0.3.3` và kéo lại bằng `GET /v1/entities/knowledge/{id}?clientSchema=1.3.0`:
     - Sửa đổi của `0.3.1` được lưu (`note: "edited by REAL extension 0.3.1"`, `revision: 2`).
     - Toàn bộ trường 1.3 **giữ nguyên 100%** (`sense_key`, `context`, `learning_status`, `schema_version = "1.3.0"`).
     - Mục `phrasalVerb` và `knowledge_review_log` trên máy chủ **giữ nguyên 100%**.
- **Kết quả:** **PASS** — Đóng khoảng trống kiểm thử `BL-05` ở mức local bằng bằng chứng thực thi thật!

### 6.3 Guardrail vận hành cho `0014` (`COMPAT-03` — `G1-F-04`)
- `backend/scripts/remote-deploy.mjs:40`: `FULL_DB_VERSION` vẫn là `'0.3.2'` (chưa nâng lên `'0.3.3'` cho SRS v2).
- `central-db/scripts/remote.mjs`: `VERIFY_SQL` chưa tự động truy vấn `srs_algorithm_version` tại 14 migration (hiện vẫn dựa vào lệnh SQL thủ công ở Bước 6 của `WP1_G1_MIGRATION_PLAN.md`).
- `GET /v1/sync/status`: `capabilities` chưa khai báo `srsAlgorithmVersion`.

---

## 7. Rủi ro & Giới hạn còn lại ngoài phạm vi Local

1. **Môi trường Cloud thực (`english-os-dev`):** Diễn tập này sử dụng dữ liệu tổng hợp trong container PG17 cục bộ. Trước khi chạy G1 remote, PO vẫn **bắt buộc** thực hiện sao lưu thật (`pg_dump` PG17 trên máy PO), kiểm tra không có lô đồng bộ xen ngang (`sync_batches`), và chạy `g1-restore-rehearsal.mjs` trên chính bản dump thật của `english-os-dev` (có 1 bài luyện E7).
2. **Collation của dự án Supabase thực:** Chưa thể kiểm tra `lower('ĐỊA CHỈ') = 'địa chỉ'` trực tiếp trên `english-os-dev` vì cấm truy cập Supabase remote; bắt buộc chạy Bước 4 trong kế hoạch G1 trước khi `apply`.
3. **Không dùng destructive rollback:** Mọi lỗi giả lập và khuyến nghị đều tuân thủ nghiêm ngặt quy tắc chỉ phục hồi tiến (`roll-forward only`).
