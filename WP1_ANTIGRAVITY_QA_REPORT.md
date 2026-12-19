# WP1 — Báo cáo Nghiệm thu Độc lập QA & Security (Phase 6B)

| Mục | Giá trị |
|---|---|
| **Vai trò thực hiện** | Antigravity (tạm thay thế Codex với vai trò Independent QA Engineer & Security Reviewer) |
| **Thời điểm nghiệm thu** | 2026-12-19 (UTC) |
| **Nhánh kiểm thử (mục tiêu)** | `feature/phase6b-wp1` @ `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`) |
| **Nhánh báo cáo độc lập** | `antigravity/qa-phase6b-wp1` (tạo trực tiếp từ `decfbc8`, không sửa mã production) |
| **Phạm vi diff được rà soát** | `14653aa..decfbc8` (1 commit, 49 file, `+5424 / -185`) |
| **Baseline V3.6 SHA-256** | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (**KHỚP — KHÔNG ĐỔI**) |
| **Migration 0011 SHA-256** | `87c55ebac553358e9d9cdc7f3237e479da6c3cb7596d7186e800c8d5bed6c7dc` (**KHỚP `WP1_G1_MIGRATION_PLAN.md`**) |
| **Môi trường kiểm thử thực tế** | Ubuntu 24.04, Node.js `v22.23.5`, Docker `supabase/postgres:17.12.0.006`, `psql 16.16`, `supabase/edge-runtime:v1.82.0`, Playwright Chromium `147` (`chromium_headless_shell-1243`) |
| **Quyết định G1** | **NO-GO** (chưa áp migration `0011` lên `english-os-dev` tại commit `decfbc8` cho tới khi khắc phục 3 lỗi chặn `F-01`, `F-02`, `F-03`) |

---

## Tóm tắt điều hành (Executive Summary)

Thiết kế tổng thể của Phase 6B — WP1 (mở rộng `eos.knowledge_entries`, bảng `eos.knowledge_review_log` chỉ-thêm, phép chiếu 1.2, quyền sở hữu cột, bảo mật RLS/anon, bảo vệ quyền riêng tư bản nháp AI và chống hồi sinh dữ liệu đã xoá) là **chặt chẽ và hợp lý về kiến trúc**. Tuy nhiên, kiểm thử đối kháng độc lập trực tiếp trên PostgreSQL 17 và môi trường sạch đã phát hiện **1 lỗi Critical và 2 lỗi High nằm trực tiếp trong migration `0011` và quy trình G1**:

1. **[CRITICAL] `F-01` — Hỏng hoàn toàn tính năng xoá tài khoản (GDPR) và xoá thiết bị khi người dùng có bất kỳ dòng nào trong `eos.knowledge_review_log`**: `eos.delete_my_account_data('DELETE_MY_ACCOUNT')`, `DELETE FROM auth.users`, và `DELETE FROM eos.devices` đều **sập và rollback với `42501: eos:review_log_append_only`** do xung đột giữa `ON DELETE SET NULL (source_device_id)` và trigger `BEFORE UPDATE` vô điều kiện.
2. **[HIGH] `F-02` — Tràn số nguyên 32-bit (`22003: integer out of range`) trong `eos.srs_replay` / `eos.knowledge_srs_replay`**: Ở lượt ôn `'good'` liên tiếp thứ 20 (hoàn toàn hợp lệ trong giới hạn 10.000 lượt/mục), `eos.srs_replay` sập do tràn `int4`, làm gãy parity JS↔SQL và khiến mục kiến thức đó không bao giờ replay được trên máy chủ.
3. **[HIGH] `F-03` — Kế hoạch G1 (`WP1_G1_MIGRATION_PLAN.md`) chắc chắn thất bại khi chạy thực tế trên `english-os-dev`**:
   - **(a)** `central-db/scripts/remote.mjs` dòng 270 (check #9) yêu cầu `eos_api.login === false`, trong khi `english-os-dev` sau Phase 5B đã bật `eos_api LOGIN = true` → Bước 2 và Bước 6 (`verify`) **chắc chắn thoát mã lỗi 1** và kích hoạt điều kiện dừng G1.
   - **(b)** `WP1_G1_MIGRATION_PLAN.md §1.3` giả định dùng lại PAT Phase 5B, mâu thuẫn trực tiếp với Phase 5B Closeout (`C10` / commit `f145047`) nơi PAT đã bị thu hồi (`HTTP 401`).

Ngoài ra phát hiện **4 lỗi Medium** (`F-04` lệch `learningStatus`/`mastery` + `reviewLog` mồ côi khi nhập JSON; `F-05` từ chối nhầm `provenance_immutable` khi có khoá tuỳ chọn `null`; `F-06` thiếu advisory lock cho trần 20.000 mục trong `knowledge_precheck`; **`F-07` đánh giá lại từ Low → Medium** do phá vỡ bất biến tách biệt/đơn điệu `testData` trên `ingest_review_log`, `v_knowledge_progress` và `knowledge_srs_replay`) và **3 ghi nhận Low** (`F-08`–`F-10`).

Vì migration `0011` **chưa được áp lên bất kỳ môi trường remote nào**, việc sửa `F-01`, `F-02` và `F-03` **trước khi duyệt G1** sẽ tránh phải đẻ ngay một migration `0012` vá lỗi ngay sau ngày triển khai G1. **Khuyến nghị G1: `NO-GO` tại commit `decfbc8`.**

---

## 1. Bảng kết quả kiểm thử tổng hợp (`PASS` / `FAIL` / `BLOCKED`)

### 1.1. Tái chạy toàn bộ Regression Test Suite (đối chiếu báo cáo `653/653` của Claude Code)

| Bộ test | Lệnh thực thi | Kết quả Claude báo cáo | Kết quả Antigravity chạy thực tế | Trạng thái | Ghi chú thực tế |
|---|---|---:|---:|---|---|
| `lac-copilot` Unit | `npm run test:unit` | 210/210 | **210/210** | **PASS** | 0 fail, 0 skip |
| `lac-copilot` DOM | `npm run test:dom` | 27/27 | **27/27** | **PASS** | 0 fail, 0 skip |
| `lac-copilot` E2E (Chromium) | `npm run test:e2e` | 40/40 | **39/40** (1 fail) | **FAIL** *(môi trường)* | `extension.e2e.test.js:135` fail lặp lại trên Chromium 147 ở **cả `14653aa` (trước WP1) lẫn `decfbc8`** (`navType="reload"` sau 302 `ctx.route`; xem bằng chứng A/B ở `F-10`). Toàn bộ 5/5 `updateCompat` (`0.1.0`..`0.3.1` → `0.4.0`) đều **PASS** |
| `central-db` pgTAP (PG 17) | `node scripts/db.mjs test-sql` | 272/272 | **272/272** | **PASS** | Đủ 7 file SQL, bao gồm `070_knowledge_v2.test.sql` (64/64) |
| `central-db` Node | `npm run test:node` | 43/43 | **43/43** | **PASS** | Đủ `contract`, `knowledge_v2`, `remote_apply` |
| `backend` API + Auth + Sync + TLS | `npm test` (trừ `frontend.test.js`) | 50/50 | **50/50** | **PASS** | Gồm `EXT3b` (ma trận `0.4.0 × backend 0.1 × DB 0011`), `TLS1`–`TLS4`, `ISO1`–`ISO3` |
| `backend` Frontend V3.7 E2E | `NODE_PATH=../lac-copilot/node_modules node --test tests/frontend.test.js` | 4/4 | **4/4** *(cần `NODE_PATH`)* | **PASS** *(có điều kiện)* | `npm test` trần fail `Cannot find module 'playwright'` vì `backend/package.json` thiếu `playwright` (xem `F-08`). Chạy với `NODE_PATH` đạt 4/4 |
| `backend` Deno Edge Smoke | `npm run edge:smoke` | 7/7 | **7/7** | **PASS** | Chạy thật trong container `supabase/edge-runtime:v1.82.0` |
| **Tổng Regression** | | **653/653** | **652/653 PASS, 1 FAIL** | **KHÔNG CÓ REGRESSION WP1** | 1 fail đã chứng minh A/B là lỗi môi trường Chromium 147 (`F-10`); 1 vấn đề packaging test (`F-08`) |

### 1.2. Bộ kiểm thử Đối kháng & Bảo mật độc lập của Antigravity (14 Probes trên PG 17 + Node)

Chạy bằng script độc lập ngoài repo trên 2 DB tạm cô lập (`eos_qa_upgrade`, `eos_qa_adv`) của container `supabase/postgres:17.12.0.006`:

| Mã Probe | Mục tiêu kiểm chứng | Kết quả | Bằng chứng tóm tắt |
|---|---|---|---|
| `PROBE-A` | Nâng cấp DB đang có dữ liệu (10 → 11 migration, có dữ liệu 1.1/1.2, trùng lịch sử, tombstone) + chạy `g1-integrity-snapshot.sql` & `g1-parity-check.sql` | **PASS** | `snapMatch=true`, `parityMismatches=0`, `revUnchanged=true`, `changeSeqBumped=1/4` (chỉ dòng mastery ≥ 4 đổi `learning_status` → `'reviewing'`), `backfillOk=true` |
| `PROBE-B1` | `eos.delete_my_account_data('DELETE_MY_ACCOUNT')` khi user có `knowledge_review_log` | **FAIL** | **`42501: eos:review_log_append_only`** (`F-01` Critical) |
| `PROBE-B2` | `DELETE FROM auth.users` (GoTrue Admin / Dashboard) khi user có `knowledge_review_log` | **FAIL** | **`42501: eos:review_log_append_only`** (`F-01` Critical) |
| `PROBE-B3` | `DELETE FROM eos.devices` khi device có `knowledge_review_log` tham chiếu `source_device_id` | **FAIL** | **`42501: eos:review_log_append_only`** (`F-01` Critical) |
| `PROBE-C1` | `eos.knowledge_srs_replay` & `eos.srs_replay` với 20 lượt `'good'` liên tiếp (hợp lệ) | **FAIL** | Ingested 20/20; JS `intervalDays=46684583`; SQL sập **`22003: integer out of range`** (`F-02` High) |
| `PROBE-C2` | Biên ngay trước tràn: 19 lượt `'good'` liên tiếp | **PASS** *(cảnh báo)* | SQL không sập nhưng `intervalDays=18673833`, `dueAt=1615215791999429` (~năm **53.154**) |
| `PROBE-D` | RLS, cách ly tài khoản chéo A/B, từ chối `anon`, `security_invoker`, revoke hàm nội bộ, `export_page('knowledge_review_log')` | **PASS** | B thấy 0 dòng log/view/SRS/entity/export của A; `anon` bị từ chối mọi bảng/hàm mới; `knowledge_precheck` & `ts_ms` bị revoke; `export_page` của A trả 1 dòng, không lộ `user_id` |
| `PROBE-E` | `provenance_immutable` (đổi `generatorVersion`, gửi `ruleId: null` tường minh, đổi `type` ở client 1.3) | **FAIL** | Đổi `generatorVersion` bị chặn đúng; nhưng gửi `ruleId: null` bị từ chối nhầm `provenance_immutable` (`F-05` Medium); đổi `type` 1.3 được chấp nhận |
| `PROBE-E4` | `JsonExport.importText` với bundle 1.3 chứa `knowledge` + 5 lượt `'good'` + 1 `reviewLog` mồ côi | **FAIL** | `srs.intervalDays=50` nhưng `learningStatus` vẫn `'new'` (lẽ ra `'mastered'`), `mastery.level` vẫn `0` (lẽ ra `5`); `reviewLog` mồ côi vẫn bị ghi vào IndexedDB (`F-04` Medium) |
| `PROBE-F` | Parity chuẩn hoá khoá JS↔SQL trên Unicode tiếng Việt NFC/NFD, `"to the address"`, `"ĐỊA CHỈ"`, emoji (T6) | **PASS** | `diffs=[]` trên toàn bộ chuỗi Unicode; tái hiện thực tế T6 với 30 emoji (`jsErr=invalid_sense_key` do UTF-16 length=60 vs `sqlCodePoints=30`) |
| `PROBE-G` | Biên lệch đồng hồ (+5p / >5p), chống giả mạo `effectiveAt`/`clockSkew`, `testData` hash, quyền riêng tư bản nháp AI (export + server) | **PASS** *(ghi nhận `F-07`)* | Kẹp >5p chuẩn, không giả mạo được `effectiveAt`, canary trong `knowledgeDrafts`/`rejectedSuggestions` không lọt ra export, server từ chối `draft`/`rejected` (`draft_not_syncable`) & context >500 ký tự (`invalid_context`); `sameReviewId_diffTestData` trả `duplicate` (`F-07` Medium) |
| `PROBE-H` | Mô phỏng `central-db/scripts/remote.mjs` check #9 trên trạng thái sau Phase 5B (`eos_api LOGIN = true`) | **FAIL** | `remote.mjs:270` trả `false` → `verify` thoát mã lỗi 1 tại Bước 2 & Bước 6 G1 (`F-03` High) |
| `PROBE-I` | Tombstone & chống hồi sinh (`delete_my_records`, `delete_all_my_learning_data` + đẩy muộn 1.2/1.3/`reviewLog`) | **PASS** | Xoá chọn lọc cascade sạch `reviewLog`, chặn đẩy muộn 1.2/1.3/`reviewLog` bằng `deleted_on_server`, giải phóng slot cho UUID mới; `delete_all` nâng `data_generation` chặn đẩy muộn `reviewLog` bằng `EOS10` |
| `PROBE-J` | Đồng tồn tại hai thiết bị `0.3.1` (1.2.0) và `0.4.0` (1.3.0), phép chiếu 1.2, bảo toàn cột 1.3, `sync_status` | **PASS** *(ghi nhận `F-09`)* | `0.3.1` kéo không thấy `insight` và không lộ trường 1.3; `0.3.1` sửa `note` đẩy lại vẫn giữ nguyên `senseKey`/`context`/`provenance`/`learningStatus`; `upgradeRecommended`: `0.3.1=true`, `0.4.0=false` (`F-09`) |

### 1.3. Các hạng mục `BLOCKED` / `NOT RUN` (theo đúng giới hạn PO giao)

| Hạng mục | Trạng thái | Lý do |
|---|---|---|
| Chạy `remote.mjs preflight` / `verify` / `apply` trên Supabase Cloud `english-os-dev` | **BLOCKED** *(theo ranh giới)* | Cấm kết nối/chỉnh sửa Supabase remote và cấm chạy migration remote trong phạm vi nghiệm thu này |
| Kiểm tra cấu hình Backups thực tế trên Supabase Dashboard | **BLOCKED** *(PO tự kiểm)* | Không có quyền truy cập Supabase Dashboard; PO cần tự xác minh trước G1 |
| Kiểm thử trên dữ liệu/trang STUDY4 thật | **BLOCKED** *(theo ranh giới)* | Cấm sử dụng dữ liệu STUDY4 thật; E2E chạy trên mock fixture |
| Kiểm thử hiệu năng ở trần 20.000 mục / 10.000 lượt ôn (T12) | **NOT RUN** | Ngoài phạm vi chức năng WP1; ghi nhận trong đánh giá `T12` |

---

## 2. Danh sách Findings (Critical / High / Medium / Low) và Bằng chứng tái hiện

### [CRITICAL] `F-01` — Xoá tài khoản (GDPR) và xoá thiết bị bị chặn hoàn toàn khi người dùng có `knowledge_review_log`

- **Vị trí:**
  - `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 215 (`foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id)`) và dòng 235 (`create trigger knowledge_review_log_append_only before update on eos.knowledge_review_log ... raise exception 'eos:review_log_append_only' using errcode = '42501'`)
  - `central-db/supabase/migrations/20261216000800_deletion_export.sql` dòng 118 (`eos.delete_my_account_data` chạy `delete from eos.profiles where user_id = uid`)
- **Nguyên nhân gốc:** Khi người dùng yêu cầu xoá tài khoản (`eos.delete_my_account_data('DELETE_MY_ACCOUNT')`) hoặc quản trị viên xoá user (`DELETE FROM auth.users`), PostgreSQL thực hiện cascade từ `eos.profiles` xuống các bảng con theo thứ tự tạo ràng buộc: `eos.devices` (tạo ở migration `0002`) bị xoá **trước** `eos.knowledge_entries` (tạo ở migration `0004`). Vì `eos.knowledge_review_log` có `ON DELETE SET NULL (source_device_id)` trỏ sang `eos.devices`, PostgreSQL phát sinh câu lệnh nội bộ `UPDATE eos.knowledge_review_log SET source_device_id = NULL`. Trigger `knowledge_review_log_append_only` chạy trên mọi `BEFORE UPDATE` (kể cả từ FK cascade và `service_role`) nên ném ngay `42501: eos:review_log_append_only` và **rollback toàn bộ giao dịch xoá tài khoản**. Tương tự, mọi thao tác xoá thiết bị khỏi `eos.devices` cũng thất bại hoàn toàn.
- **Vì sao bộ test của Claude Code bỏ lọt:** `backend/tests/account.test.js` (`ACC2`) không tạo dòng nào trong `eos.knowledge_review_log`; `070_knowledge_v2.test.sql` chỉ test `delete_all_my_learning_data` (xoá trực tiếp bảng `knowledge_review_log` mà không đụng `eos.devices` / `eos.profiles`), không test `delete_my_account_data`, `DELETE FROM auth.users`, hay `DELETE FROM eos.devices`.
- **Bằng chứng tái hiện thực tế (PostgreSQL `17.12`):**
  1. Tạo user + đăng ký device + đồng ý `remote_sync_knowledge`.
  2. Gọi `eos.ingest_entity_snapshots` thêm 1 mục knowledge `kB1`, rồi `eos.ingest_review_log` thêm 1 lượt ôn cho `kB1`.
  3. Thực thi 3 kịch bản độc lập (`PROBE-B1`, `PROBE-B2`, `PROBE-B3`):
     - `select eos.delete_my_account_data('DELETE_MY_ACCOUNT')` → **ERROR `42501: eos:review_log_append_only`**
     - `delete from auth.users where id = $uid` → **ERROR `42501: eos:review_log_append_only`**
     - `delete from eos.devices where user_id = $uid and device_id = $dev` → **ERROR `42501: eos:review_log_append_only`**
- **Tác động:** **Vi phạm nghiêm trọng cam kết quyền xoá dữ liệu/tài khoản** (GDPR & Privacy Policy của ENGLISH OS). Bất kỳ người dùng nào từng đồng bộ dù chỉ 1 lượt ôn đều **không thể xoá tài khoản của chính mình** qua `DELETE /v1/privacy/account`, và quản trị viên cũng không thể xoá user từ Supabase Auth Dashboard.
- **Đề xuất khắc phục (trước G1):**
  - Trong `eos.trg_review_log_append_only()` (migration `0011`), cho phép duy nhất trường hợp `ON DELETE SET NULL` từ hệ thống khi `pg_trigger_depth() > 0` **và** `NEW.source_device_id IS NULL AND OLD.source_device_id IS NOT NULL` **và** mọi cột khác của `NEW` hoàn toàn bằng `OLD` (hoặc bỏ ràng buộc FK `source_device_id` nếu chỉ mang tính metadata ghi nhận nguồn).
  - Bổ sung 3 test pgTAP trong `070_knowledge_v2.test.sql` phủ đủ `delete_my_account_data`, `DELETE FROM auth.users`, và `DELETE FROM eos.devices` khi đã có `knowledge_review_log`.

---

### [HIGH] `F-02` — Tràn số nguyên 32-bit (`22003: integer out of range`) trong `eos.srs_replay` và `eos.knowledge_srs_replay` ở lượt `'good'` liên tiếp thứ 20

- **Vị trí:**
  - `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 255 (`iv int := 0`) và dòng 273 (`else iv := case when iv = 0 then 1 when iv = 1 then 3 else (iv * ease + 50) / 100 end`)
  - `lac-copilot/extension/src/shared/reviewLog.js` (không có trần `intervalDays`)
- **Nguyên nhân gốc:** Công thức SM-2 tăng `iv` theo cấp số nhân `× 2.5` mỗi lượt `'good'`. Không có trần trên (`maxIntervalDays`) ở cả JS lẫn SQL. Ở lượt `'good'` thứ 19, `iv = 18,673,833` ngày (`dueAt` rơi vào năm **53.154**). Sang lượt `'good'` thứ 20, phép nhân số nguyên `iv * ease` trong PostgreSQL tính `18,673,833 * 250 = 4,668,458,250`, vượt quá `INT4_MAX = 2,147,483,647`, gây **crash `22003: integer out of range`** ngay lập tức. Trên JS, `Number` không tràn ở lượt 20 nhưng tới lượt 23+ `dueAt` vượt `±8.64e15` ms làm `new Date(dueAt)` trở thành `Invalid Date`.
- **Bằng chứng tái hiện thực tế (`PROBE-C1`, `PROBE-C2`):**
  - Gửi 20 lượt `'good'` cách nhau 1 ngày cho cùng 1 `knowledgeId`:
    - `eos.ingest_review_log`: **accepted = 20/20** (hoàn toàn hợp lệ dưới giới hạn 10.000 lượt).
    - JS `ReviewLog.replay(entries20, kC)`: trả `intervalDays = 46684583`.
    - SQL `eos.knowledge_srs_replay(kC)`: **CRASH `22003: integer out of range`**.
  - Ở biên 19 lượt (`PROBE-C2`): SQL trả `intervalDays = 18673833`, `dueAt = 1615215791999429` (~năm `53154`).
- **Tác động:** Do `knowledge_review_log` là **append-only** (không thể xoá riêng từng lượt ôn), chỉ cần một người dùng học đều 1 từ trong ~20 lần `'good'` (hoặc spam ôn lại), mục kiến thức đó sẽ **vĩnh viễn làm sập `eos.knowledge_srs_replay` và làm hỏng endpoint `/due` của WP5** cho toàn tài khoản đó. Đồng thời phá vỡ cam kết parity JS↔SQL của ADR-0006.
- **Đề xuất khắc phục (trước G1):**
  - Đặt trần `MAX_INTERVAL_DAYS` thống nhất ở cả `reviewLog.js` và `eos.srs_replay` (ví dụ `3650` ngày = 10 năm, tương đương Anki/SM-2 chuẩn) và thực hiện phép nhân bằng `bigint`/`numeric` trước khi kẹp trần (`least(3650, ((iv::bigint * ease + 50) / 100))::int`).
  - Thêm vector kiểm thử chuỗi 25 lượt `'good'` vào `knowledge-v13-vectors.json` cho cả JS và pgTAP.

---

### [HIGH] `F-03` — Kế hoạch G1 (`WP1_G1_MIGRATION_PLAN.md`) không thể thực thi trọn vẹn trên `english-os-dev` do 2 xung đột trực tiếp với trạng thái Phase 5B

- **Vị trí:**
  - `central-db/scripts/remote.mjs` dòng 270
  - `docs/phase6/WP1_G1_MIGRATION_PLAN.md` §1 mục 3 (dòng 21) và §2 Bước 1, 2, 6 (dòng 30–35)
- **Chi tiết & Bằng chứng:**
  1. **`F-03a` — `remote.mjs verify` chắc chắn thoát lỗi tại Bước 2 và Bước 6:**
     Dòng 270 của `central-db/scripts/remote.mjs` vẫn kiểm tra:
     ```js
     ['eos_api NOLOGIN NOINHERIT (trước bước đặt mật khẩu)', r.eos_api && r.eos_api.login === false && r.eos_api.inherit === false, JSON.stringify(r.eos_api)]
     ```
     Trên `english-os-dev`, role `eos_api` đã được bật `LOGIN` và đặt mật khẩu từ Phase 5B (xác nhận tại `PHASE5B_CLOUD_INTEGRATION_REPORT.md §0`). Thực nghiệm `PROBE-H` sau `ALTER ROLE eos_api LOGIN`: check #9 trả `false` với `{"login":true,"inherit":false,"super":false,"bypassrls":false,"createrole":false}` → `remote.mjs verify` gọi `die('1 kiểm tra thất bại.')` và thoát mã `1`, lập tức kích hoạt **Điều kiện dừng G1** (§3).
  2. **`F-03b` — Mâu thuẫn về PAT Management API:**
     `WP1_G1_MIGRATION_PLAN.md §1.3` ghi *"PAT vẫn do proxy gắn như ở Phase 5B (không yêu cầu PAT mới)"*. Thực tế tại Phase 5B Closeout (`PHASE5B_CLOSEOUT_CHECKLIST.md` mục C10, commit `f145047`), PAT cũ đã được thu hồi và kiểm chứng trả `HTTP 401`. Bước 1 (`preflight`) sẽ thất bại ngay lập tức nếu PO không cấp PAT mới trước khi mở cửa sổ G1.
- **Đề xuất khắc phục (trước G1):**
  - Cập nhật `remote.mjs verify` để chấp nhận trạng thái hậu-Phase-5B (`r.eos_api.inherit === false`, cho phép `login === true` trên môi trường đã kích hoạt, vẫn khẳng định không `super/bypassrls/createrole`).
  - Cập nhật `WP1_G1_MIGRATION_PLAN.md §1.3` nêu rõ quy trình cấp PAT scoped ngắn hạn cho G1 và **thu hồi PAT ngay sau Bước 9** (nhất quán với C10 của Phase 5B).

---

### [MEDIUM] `F-04` — `JsonExport.importText` để `learningStatus` và `mastery` lệch so với `reviewLog` vừa nhập, và cho phép nhập `reviewLog` mồ côi

- **Vị trí:** `lac-copilot/extension/src/background/jsonExport.js` dòng 207–226
- **Nguyên nhân gốc:** Khi nhập bundle 1.3 có `reviewLog`, `jsonExport.js` chỉ gọi `srs: RL.replay(log, kid).srs` mà **không** đồng bộ `learningStatus` và `mastery` như `sessionTracker.appendReview`. Đồng thời vòng lặp ghi `reviewLog` không kiểm tra `knowledgeId` có tồn tại trong tập `knowledge` (cũ + mới nhập) hay không.
- **Bằng chứng tái hiện thực tế (`PROBE-E4`):**
  - Tạo bundle 1.3 hợp lệ chứa 1 mục `vocabulary` (`learningStatus: 'new'`, `mastery.level: 0`), 5 lượt `'good'` cho mục đó (`RL.replay` ra `intervalDays=50`, `learningStatus='mastered'`, `masteryLevel=5`), và 1 lượt `reviewLog` trỏ tới `knowledgeId` không tồn tại.
  - Gọi `JsonExport.importText(...)`:
    - Bản ghi `knowledge` sau khi nhập có `srs.intervalDays = 50`, nhưng **`learningStatus = 'new'`** (lẽ ra `'mastered'`) và **`mastery.level = 0`** (lẽ ra `5`).
    - Bản ghi `reviewLog` mồ côi **vẫn được ghi vào IndexedDB** (khi đồng bộ lên máy chủ ở WP4 sẽ bị từ chối `knowledge_not_found` hoặc gây rác dữ liệu).
- **Đề xuất khắc phục:** Khi `importText` replay `reviewLog` cho `kid`, cập nhật đồng bộ cả `srs`, `learningStatus`, `mastery`; đồng thời bỏ qua hoặc từ chối `reviewLog` có `knowledgeId` không tồn tại trong kho sau khi nhập.

---

### [MEDIUM] `F-05` — Kiểm tra `provenance_immutable` từ chối nhầm bản cập nhật hợp lệ khi client gửi khoá tuỳ chọn giá trị `null`

- **Vị trí:** `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 428
- **Nguyên nhân gốc:** Biểu thức `(p_row -> 'provenance') - 'editedByUser' is distinct from cur.provenance - 'editedByUser'` so sánh JSONB theo cấu trúc khoá nguyên văn mà không chuẩn hoá bằng `jsonb_strip_nulls(...)`. Trong khi đó JSON Schema 1.3 và `knowledgeModel.js` cho phép các khoá tuỳ chọn (`ruleId`, `inputHash`, `signal`, `confidence`) có giá trị `null` hoặc bị lược bỏ.
- **Bằng chứng tái hiện thực tế (`PROBE-E`):**
  - Tạo mục `origin='import'` với `provenance = {"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":false}` → **accepted**.
  - Cập nhật (`baseRevision: 1`) giữ nguyên toàn bộ giá trị, chỉ bổ sung `ruleId: null, editedByUser: true` → bị từ chối **`reason: "provenance_immutable"`** (`retryable: false`).
- **Đề xuất khắc phục:** So sánh `jsonb_strip_nulls((p_row -> 'provenance') - 'editedByUser') is distinct from jsonb_strip_nulls(cur.provenance - 'editedByUser')`.

---

### [MEDIUM] `F-06` — `knowledge_precheck` không dùng advisory lock khi kiểm tra trần 20.000 mục/người dùng

- **Vị trí:** `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 420–421
- **Phân tích:** Trong `ingest_review_log` (L571), Claude Code đã đặt `pg_advisory_xact_lock` theo `(user_id, knowledge_id)` để ngăn race condition vượt trần 10.000 lượt ôn. Tuy nhiên ở `knowledge_precheck`, truy vấn `select count(*) >= 20000 from eos.knowledge_entries where user_id = p_uid` chạy dưới mức cô lập mặc định `READ COMMITTED` không có khoá theo `user_id`. Nếu 2 thiết bị đẩy song song nhiều lô ở sát mốc 19.990 mục, cả hai giao dịch đều thấy `count < 20000` và cùng chèn vượt trần.
- **Đề xuất khắc phục:** Bổ sung `perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || p_uid::text, 0))` khi `p_existing is null` (lượt chèn mới).

---

### [MEDIUM — Đánh giá lại từ LOW] `F-07` — Phá vỡ bất biến tách biệt & đơn điệu `testData` trên `ingest_review_log`, `v_knowledge_progress` và `knowledge_srs_replay`

- **Vị trí:**
  - `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 560–586 (`eos.ingest_review_log`), dòng 880–887 (`eos.v_knowledge_progress`), và dòng 299–306 (`eos.knowledge_srs_replay`)
  - Đối chiếu bất biến toàn hệ thống tại `20261216000700_ingestion.sql` dòng 392–396 & 831–833 và `20261216000900_analytics_views.sql` dòng 4 & 179.
- **Lý do nâng mức nghiêm trọng từ LOW → MEDIUM:**
  1. Ở migration `0007`, `ingest_events` bỏ `testData` khỏi `content_hash` **chỉ vì** có nhánh `UPDATE` nâng cấp đơn điệu `false → true` (L395: *"có thể nâng cấp thành testData nếu lần gửi lại mang cờ"*), và `ingest_entity_snapshots` giữ bất biến *"Không bỏ cờ testData một khi đã gắn"* (L831–833). Nhưng `eos.knowledge_review_log` là **append-only** (không thể `UPDATE`), nên việc `ingest_review_log` bỏ `testData` khỏi `content_hash` (L560–561) khiến khi gửi lại cùng `reviewId` với `testData: false → true` (`PROBE-G`), máy chủ trả `{"accepted":0,"rejected":0,"duplicate":1}` và **âm thầm vứt bỏ cờ `testData: true` vĩnh viễn**.
  2. Mọi view thống kê ở migration `0009` đều tuân thủ nguyên tắc *"Loại trừ dữ liệu test (`test_data = true`) khỏi mọi chỉ số"* (L4, gồm `where k.test_data = false` tại L179). Tuy nhiên view mới `eos.v_knowledge_progress` (0011 L880–887) **thiếu `where k.test_data = false`**, làm dữ liệu thử nghiệm/tổng hợp làm sai lệch chỉ số tiến độ học của người dùng.
  3. `eos.knowledge_srs_replay` (0011 L299–306) phát lại toàn bộ `knowledge_review_log` mà không kiểm tra sự nhất quán `r.test_data` so với mục cha `k.test_data` (một lượt `reviewLog` gắn `testData: true` vẫn làm đổi lịch ôn SRS của một mục học thật `k.test_data = false`).
- **Đánh giá rủi ro:** Không gây mất dữ liệu, không phá cách ly tenant, không chặn triển khai G1 kỹ thuật, nhưng vi phạm trực tiếp bất biến tách biệt dữ liệu test/thật đã thiết lập ở Phase 4–5 và có thể làm nhiễm bẩn thống kê/SRS thật → xếp đúng mức **MEDIUM**.
- **Đề xuất khắc phục:**
  - Đưa `testData` vào `content_hash` trong `eos.ingest_review_log` (L560–561) để mọi thay đổi `testData` trên cùng `reviewId` trả `review_conflict` rõ ràng thay vì âm thầm bỏ qua.
  - Thêm `where k.test_data = false` vào `eos.v_knowledge_progress` (nhất quán 100% với `0009`).
  - Trong `eos.ingest_review_log`, hoặc từ chối lượt ôn `testData = true` trên mục thật (`k.test_data = false`), hoặc loại `r.test_data = true` trong `knowledge_srs_replay` khi `k.test_data = false`.

---

### [LOW] `F-08` — `backend/tests/frontend.test.js` lỗi `MODULE_NOT_FOUND` (`playwright`) khi chạy `cd backend && npm test` trong môi trường sạch

- **Vị trí:** `backend/tests/frontend.test.js` dòng 20 (`const { chromium } = createRequire(import.meta.url)('playwright');`) và `backend/package.json`
- **Bằng chứng:** `backend/package.json` chỉ khai báo `jose` và `pg`, không có `playwright`. Khi chạy `npm ci` độc lập ở từng thư mục rồi chạy `cd backend && npm test`, test `frontend.test.js` lỗi ngay `Error: Cannot find module 'playwright'`, dù dòng 18 ngay phía trên đã tạo sẵn `requireExt` trỏ tới `lac-copilot/package.json` (nơi có `playwright`). Khi chạy với `NODE_PATH="$REPO/lac-copilot/node_modules"` cả 4/4 test FE1–FE4 đều PASS.
- **Đề xuất khắc phục:** Đổi dòng 20 thành `requireExt('playwright')` hoặc khai báo `playwright` trong `devDependencies` của `backend/package.json`.

---

### [LOW] `F-09` — `sync_status.upgradeRecommended` chuyển sang `true` cho mọi thiết bị `0.3.1` ngay sau G1 trước khi `0.4.0` được phép phát hành

- **Vị trí:** `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` dòng 787 (`eos.sync_status`)
- **Bằng chứng (`PROBE-J`):** Trên DB 0.3.0, `eos.sync_status(dev031)` trả `upgradeRecommended: true` trong khi theo `WP1_COMPATIBILITY_MATRIX.md §4` extension `0.4.0` **chưa được phép phát hành** trước backend `0.2` (WP4).
- **Đề xuất khắc phục:** Kiểm tra UI extension `0.3.1` không hiển thị lời nhắc nâng cấp sớm cho tới khi `0.4.0` thực sự phát hành (hoặc chỉ bật cờ khi `backend 0.2` / `ext 0.4.0` đã sẵn sàng).

---

### [LOW] `F-10` — Sai khác môi trường trên `extension.e2e.test.js` test #5 với Chromium 147 (`playwright@1.59.1`) — Đã chứng minh KHÔNG phải WP1 regression

- **Vị trí:** `lac-copilot/tests/e2e/extension.e2e.test.js` dòng 107–135
- **Bằng chứng phân loại là lỗi môi trường, KHÔNG phải WP1 regression (3 lớp bằng chứng độc lập):**
  1. **Kiểm chứng A/B trực tiếp trên commit gốc trước WP1 (`14653aa` — `docs(phase6): ghi nhận PO nghiệm thu WP-UX V2`):**
     Checkout worktree tách biệt tại `14653aa` (hoàn toàn không chứa bất kỳ dòng mã nào của WP1) và chạy `node --test tests/e2e/extension.e2e.test.js` trên cùng trình duyệt Chromium 147 (`chromium_headless_shell-1243`):
     - Kết quả tại **`14653aa` (trước WP1):** **`10/11 PASS, 1 FAIL`** tại đúng test #5, đúng dòng `extension.e2e.test.js:135`, đúng lỗi `AssertionError: Expected values to be strictly equal: 0 !== 1` (`EXIT_CODE_14653aa=1`).
     - Kết quả tại **`decfbc8` (WP1):** **`10/11 PASS, 1 FAIL`** tại đúng test #5, đúng dòng `extension.e2e.test.js:135`, đúng lỗi `0 !== 1`.
  2. **Kiểm tra diff mã nguồn `14653aa..decfbc8`:**
     - `lac-copilot/extension/src/content/`: **0 file thay đổi** (nơi đọc `performance.getEntriesByType('navigation')[0].type`).
     - `lac-copilot/extension/src/background/sessionTracker.js`: toàn bộ hunk diff chỉ nằm ở dòng 26 và dòng 1218–1350 (chỉ thêm/sửa `saveKnowledge`, `deleteKnowledge`, `appendReview`, `recordReview`, `setLearningStatus`). **0 thay đổi** với các luồng `RESULT_OBSERVED`, `EXAM_SUBMITTED`, `SUBMIT_PENDING`, `navigation_reload`.
  3. **Truy vết sự kiện runtime trên Chromium 147:**
     Sau khi bấm `#submit-test` → `ok` và mock `ctx.route` trả `302` chuyển hướng sang `/results/60000001/`, Chromium 147 gán `payload.navType = "reload"` trên `PAGE_ENTERED` của trang kết quả, khiến logic chống gắn nhầm kết quả cũ (`P1`) của bản `0.3.1` gốc ghi nhận `RESULT_OBSERVED { resultId: "60000001", reason: "navigation_reload" }` thay vì hoàn tất phiên `SUBMIT_PENDING`.
- **Đề xuất khắc phục:** Trong `lac-copilot/tests/helpers/e2e.js`, điều chỉnh cách mock redirect nộp bài (ví dụ điều hướng HTTP qua local mock server hoặc dùng `location.assign` thay vì `ctx.route` 302 bị Chromium 147 gắn `navType="reload"`), để CI ổn định trên Chromium mới hơn.

---

## 3. Đối chiếu đầy đủ 13 hạng mục nghiệm thu của PO

| # | Hạng mục PO yêu cầu | Trạng thái | Tóm tắt kết quả xác minh độc lập |
|---|---|---|---|
| 1 | Review toàn bộ thay đổi từ `14653aa` đến `decfbc8` | **PASS** | 1 commit (`decfbc8`), 49 file (`+5424/-185`). 10 migration cũ (`0001`–`0010`): **0 thay đổi**. Mã chạy `backend/`: **0 thay đổi** (chỉ thêm test `EXT3b`). Baseline V3.6 bất biến (`6f6f8724...ae89`). Migration `0011` khớp SHA-256 `87c55eba...6c7dc`. |
| 2 | Chạy lại toàn bộ regression test | **PASS*** *(1 fail môi trường)* | 652/653 PASS; 0 lỗi hồi quy WP1 (đã chứng minh A/B `F-10` trên `14653aa`; `F-08` là packaging test). |
| 3 | Kiểm thử migration `0011` bằng PostgreSQL/Docker local | **PASS** *(DDL/upgrade)* / **FAIL** *(logic `F-01`, `F-02`, `F-07`)* | Áp sạch 10 → 11 migration trên `supabase/postgres:17.12.0.006` có dữ liệu tồn dư (`PROBE-A`), 1 giao dịch nguyên tử; nhưng hàm/trigger/view trong `0011` chứa lỗi `F-01`, `F-02`, `F-07`. |
| 4 | Xác minh dữ liệu cũ được bảo toàn | **PASS** | `g1-integrity-snapshot.sql` trước/sau khớp 100%, `g1-parity-check.sql` = 0 mismatches, `revision` không đổi, không tự gộp bản ghi trùng lịch sử, `updateCompat` E2E 5/5 (`0.1.0`..`0.3.1` → `0.4.0`) PASS. |
| 5 | Kiểm tra RLS, phân quyền và cách ly tài khoản | **PASS** *(trừ đường xoá `F-01`)* | `PROBE-D` + `ISO1`–`ISO3` + `020/070` pgTAP PASS hoàn toàn: RLS bật trên `knowledge_review_log`, `authenticated` chỉ `SELECT`, `anon` từ chối mọi quyền, `v_knowledge_progress` dùng `security_invoker`, hàm nội bộ bị revoke, `export_page` cách ly tenant và không lộ `user_id`. |
| 6 | Kiểm tra tương thích extension `0.3.1` và `0.4.0` | **PASS** | `PROBE-J` + `EXT3b` + `updateCompat` PASS: phép chiếu 1.2 ẩn 3 loại mới và không rò trường 1.3; quyền sở hữu cột bảo toàn dữ liệu 1.3 khi `0.3.1` chỉnh sửa; client `0.4.0` chặn kéo knowledge qua backend `0.1` (`legacy_1_2`) để không mất trường. Ghi nhận `F-09`. |
| 7 | Kiểm tra `senseKey`, Unicode, collation và chống trùng | **PASS** | `PROBE-F` PASS: JS↔SQL chuẩn hoá N1–N4 khớp 100% trên tiếng Việt NFC/NFD, `"to the address"`, `"ĐỊA CHỈ"`; chặn trùng theo `(type, normalized_key, sense_key)` khi tạo mới/đổi khoá mà không phá dữ liệu lịch sử. Tái hiện thực tế lệch độ dài emoji `T6`. |
| 8 | Kiểm tra `reviewLog`, append-only, lệch đồng hồ và sự kiện trùng | **FAIL** (`F-01`, `F-02`, `F-07`) | Chống UPDATE trực tiếp, thứ tự toàn phần, idempotency, kẹp lệch đồng hồ >5p, chống giả mạo `effectiveAt` đều **PASS** (`PROBE-G`); nhưng trigger append-only phá xoá tài khoản/thiết bị (`F-01`), `srs_replay` tràn `int4` ở lượt 20 (`F-02`), và `testData` bị bỏ qua khi replay (`F-07`). |
| 9 | Kiểm tra bản nháp AI không bị đồng bộ hoặc xuất ra ngoài | **PASS** | `PROBE-G` PASS: canary trong `knowledgeDrafts` và `rejectedSuggestions` không lọt vào `JsonExport.buildBundle`, không vào hàng đợi đồng bộ; máy chủ từ chối `reviewState='draft'`/`'rejected'` bằng `draft_not_syncable`; `context` chỉ nhận `authoredBy='user'` ≤ 500 ký tự. |
| 10 | Kiểm tra tombstone và nguy cơ dữ liệu đã xoá xuất hiện lại | **PASS** | `PROBE-I` PASS: xoá chọn lọc cascade sạch `reviewLog`, chặn đẩy muộn 1.2/1.3/`reviewLog` bằng `deleted_on_server`, giải phóng slot cho UUID mới; `delete_all_my_learning_data` nâng `data_generation` chặn đẩy muộn bằng `EOS10`. |
| 11 | Đánh giá kế hoạch backup, rollback và phục hồi G1 | **FAIL** (`F-03`) | Xem chi tiết §4 bên dưới: kế hoạch rõ ràng về nguyên tắc phục hồi tiến và snapshot, nhưng có 2 blocker vận hành thực tế (`F-03a` `remote.mjs` check #9 và `F-03b` PAT đã thu hồi ở Phase 5B). |
| 12 | Đánh giá 12 khoản nợ kỹ thuật (`T1`–`T12`) | **HOÀN TẤT** | Xem bảng đánh giá độc lập §5 bên dưới. |
| 13 | Bổ sung các edge case và adversarial test độc lập | **HOÀN TẤT** | Thực thi 14 probe độc lập (`PROBE-A`..`PROBE-J`), phát hiện trực tiếp `F-01`, `F-02`, `F-03`, `F-04`, `F-05`, `F-07`, `F-09`. |

---

## 4. Đánh giá chi tiết Kế hoạch Backup, Rollback và Phục hồi G1 (`WP1_G1_MIGRATION_PLAN.md`)

| Khía cạnh | Đánh giá độc lập | Rủi ro & Yêu cầu trước G1 |
|---|---|---|
| **Tính nguyên tử & checksum (`apply`)** | **Tốt.** `remote.mjs` kiểm tra ref cố định (`jtcpsngwjogwugbesmiu`), probe nguyên tử, áp 1 giao dịch duy nhất, ghi `eos_migration_checksums` trong cùng giao dịch. | Đạt yêu cầu. |
| **Xác minh trước/sau (`verify`)** | **KHÔNG ĐẠT (`F-03a`).** Check #9 (`remote.mjs:270`) đòi `eos_api.login === false`, chắc chắn fail trên `english-os-dev` sau Phase 5B. | **Bắt buộc sửa `remote.mjs`** trước G1. |
| **Quản lý PAT (§1.3)** | **KHÔNG ĐẠT (`F-03b`).** Mâu thuẫn với Phase 5B C10 (PAT đã bị thu hồi). | **Bắt buộc cập nhật kế hoạch**: cấp PAT scoped ngắn hạn cho G1 và thu hồi lại ngay sau Bước 9. |
| **Backup trước G1 (§1.4)** | **Chấp nhận có điều kiện trên dev.** Tài liệu trung thực rằng gói Free có thể không có bản backup tải về được. Tuy nhiên hiện chưa có bước xuất logic (`pg_dump` schema/data hoặc `export_my_data` cho tài khoản E7) để dự phòng nếu Free tier không có Dashboard backup. | Khuyến nghị PO xuất trước bản JSON `export_my_data` của tài khoản test E7 (nếu cần giữ dữ liệu E7) trước khi chạy Bước 5. |
| **Khoá bảng (`ACCESS EXCLUSIVE`)** | `ALTER TABLE eos.knowledge_entries ADD COLUMN normalized_key ... GENERATED ALWAYS AS (...) STORED` viết lại toàn bộ bảng dưới `ACCESS EXCLUSIVE`. | Trên `english-os-dev` (vài chục dòng): chỉ mất vài mili giây, **an toàn**. Cần ghi chú rõ cho tương lai (prod nhiều dữ liệu) sẽ cần cửa sổ bảo trì. |
| **Chiến lược phục hồi tiến (§4)** | **Hợp lý** (không reset/drop schema, sửa bằng `0012`, có phương án tắt `knowledgeSchema` về `1.2.0`). | Nếu áp `0011` hiện tại mà chưa sửa `F-01`/`F-02`, chắc chắn sẽ phải viết `0012` ngay lập tức — tốn công và rác lịch sử migration không cần thiết. |

---

## 5. Đánh giá độc lập 12 khoản nợ kỹ thuật (`T1`–`T12` trong `WP1_REPORT.md §4`)

| Mã | Nội dung (Claude ghi nhận) | Đánh giá rủi ro độc lập | Chặn G1? | Khuyến nghị giai đoạn xử lý |
|---|---|---|---|---|
| **T1** | Side panel chưa có UI cho 3 loại mới, nhãn "Chờ bổ sung", màn ôn | Đúng phạm vi WP1 (tầng dữ liệu). Không ảnh hưởng người dùng 0.3.1 hiện tại. | Không | WP3 |
| **T2** | Backend 0.2 chưa có (route reviewLog, pull 1.3, kiểm `db_version`) | Đúng phạm vi. Ràng buộc phát hành `DB 0.3 → backend 0.2 → ext 0.4.0` là **bắt buộc**; đã được bảo vệ bằng `EXT3b` (`legacy_1_2`). | Không | WP4 |
| **T3** | Chưa có cache SRS phía máy chủ và `/due` (`knowledge_srs_replay` chạy O(n)) | Hợp lý cho WP1, **NHƯNG** `F-02` (tràn `int4` ở lượt 20) nằm ngay trong `srs_replay` và phải sửa trước G1. | Gián tiếp qua `F-02` | Sửa `F-02` trước G1; cache ở WP5 |
| **T4** | Chưa có túi `_unknown` cho trường của schema tương lai 1.4 | Chấp nhận được ở 1.3 miễn server giữ kỷ luật phép chiếu theo `client_schema`. | Không | Trước schema 1.4 |
| **T5** | `GET /v1/knowledge` (V3.7) chưa trả `normalizedKey` / `senseKey` | Không làm vỡ V3.7; V3.7 tiếp tục hiển thị như Phase 5B. | Không | WP4 |
| **T6** | JS đếm UTF-16 code units vs SQL đếm Unicode code points | **Đã xác minh thực tế (`PROBE-F`):** 30 emoji bị JS chặn (`length=60 > 40`) trong khi SQL chấp nhận (`char_length=30`). An toàn theo hướng fail-closed phía client, rủi ro thấp với văn bản học tiếng Anh/Việt. | Không | Cân nhắc thống nhất ở WP4 |
| **T7** | Client 0.3.1 tạo mục trùng tiêu đề với mục đã tách nghĩa 1.3 bị luật 1.2 chặn | Hành vi an toàn (không mất/ghi đè dữ liệu); trải nghiệm chỉ bất tiện tạm thời khi dùng song song 0.3.1 và 0.4.0. | Không | Chấp nhận cho tới khi người dùng lên 0.4.0 |
| **T8** | Khoá chuẩn hoá phụ thuộc collation/ICU (`lower()` tiếng Việt) | **Rủi ro trung bình khi chuyển môi trường.** Đã được rào bằng Bước 4 & Bước 8 trong G1 (bắt buộc chạy `lower('ĐỊA CHỈ') = 'địa chỉ'` và `g1-parity-check.sql` trước/sau). | Kiểm soát trong G1 | Bắt buộc giữ Bước 4 & 8 của G1 |
| **T9** | Backfill `learning_status` chỉ cấp `change_seq` mới cho dòng `mastery >= 4` | **Đã xác minh thực tế (`PROBE-A`):** `changeSeqBumped=1/4`, `revision` không đổi. Thiết kế hợp lý để không ép client kéo lại toàn bộ kho. | Không | Chấp nhận |
| **T10** | Hạ cấp extension `0.4.0 → 0.3.1` không được hỗ trợ (IDB v3) | Ràng buộc tự nhiên của IndexedDB; cần ghi rõ cảnh báo trong release notes khi phát hành 0.4.0 và khuyến nghị xuất JSON backup trước nâng cấp. | Không | Trước phát hành 0.4.0 |
| **T11** | Chưa có E2E qua HTTP với gói `0.3.1` thật trên DB `0.3` | Khoảng trống kiểm thử có thực (dù tầng DB và `EXT3b` đã phủ tốt payload 1.2). Cần bổ sung trước khi phát hành `backend 0.2` / `ext 0.4.0`. | Không | Bắt buộc ở WP4 |
| **T12** | Chưa benchmark `knowledge_precheck` / `srs_replay` ở giới hạn 20k/10k | Trên `english-os-dev` chưa có nguy cơ; nhưng **cần kiểm tra trước WP5** vì `knowledge_precheck` chạy `count(*)` toàn bảng theo `user_id` trên mỗi mục chèn mới trong lô (đảm bảo index `(user_id, ...)` dùng Index-Only Scan). | Không | Trước WP5 |

---

## 6. Quyết định G1 & Điều kiện mở khoá

### Đánh giá G1: **`NO-GO`** (tại commit `decfbc8`)

**Không phê duyệt áp migration `0011` lên `english-os-dev` ở trạng thái hiện tại.**

### Điều kiện tối thiểu để chuyển sang **`GO`** (khối lượng nhỏ, ước tính 1 commit vá trên `feature/phase6b-wp1`):

1. **Sửa `F-01` (Critical) trong migration `0011`:** Cho phép `ON DELETE SET NULL (source_device_id)` không bị trigger `knowledge_review_log_append_only` chặn (hoặc bỏ FK `source_device_id` nếu không cần), kèm 3 test pgTAP chứng minh `delete_my_account_data('DELETE_MY_ACCOUNT')`, `DELETE FROM auth.users`, và `DELETE FROM eos.devices` đều thành công khi user đã có `knowledge_review_log`.
2. **Sửa `F-02` (High) trong cả `0011` (`eos.srs_replay`) và `reviewLog.js`:** Áp trần `MAX_INTERVAL_DAYS` (ví dụ `3650` ngày) và ép kiểu `numeric` trước phép nhân để không bao giờ tràn `int4` hay `Date`, kèm vector test chung JS↔SQL cho 25 lượt `'good'` liên tiếp.
3. **Sửa `F-03` (High) trong `central-db/scripts/remote.mjs` và `docs/phase6/WP1_G1_MIGRATION_PLAN.md`:**
   - Cập nhật check #9 của `remote.mjs verify` cho trạng thái hậu-Phase-5B (`eos_api` có `LOGIN = true, NOINHERIT`).
   - Cập nhật §1.3 của kế hoạch G1 cho đúng thực tế PAT đã thu hồi ở Phase 5B C10 (cấp PAT scoped cho G1 → thu hồi ngay sau Bước 9).
4. *(Khuyến nghị làm cùng đợt sửa WP1 trước G1/WP2 — toàn bộ Medium)*: Sửa `F-04` (`jsonExport.js` đồng bộ `learningStatus`/`mastery` & lọc `reviewLog` mồ côi), `F-05` (`jsonb_strip_nulls` cho `provenance_immutable`), `F-06` (advisory lock trong `knowledge_precheck`), **`F-07`** (đưa `testData` vào `content_hash` của `ingest_review_log`, thêm `where k.test_data = false` vào `v_knowledge_progress`, chặn trộn `testData` vào SRS thật), và `F-08` (`requireExt('playwright')` trong `backend/tests/frontend.test.js`).

---

## 7. Xác nhận tuân thủ giới hạn

- **Không sửa bất kỳ file mã nguồn production, migration, schema hay test nào của dự án** (`git diff decfbc8..HEAD` chỉ chứa duy nhất file báo cáo này `WP1_ANTIGRAVITY_QA_REPORT.md`).
- **Không chạm vào các nhánh của Claude Code (`feature/phase6b-wp1`, `feature/phase6-wpux`, `feature/phase5b-supabase-cloud`) hoặc Codex (`codex/independent-support`), không merge, không mở PR.**
- **Không kết nối, truy vấn hay thay đổi Supabase Cloud, không chạy migration remote, không deploy, không thay đổi secrets.**
- **Không sử dụng dữ liệu STUDY4 thật** (100% dữ liệu tổng hợp trong container Docker cục bộ và đã dọn sạch container sau khi hoàn tất).
- **Bảo toàn nguyên vẹn baseline `english-os-v3.6-animated-lac.html`** (SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`).
