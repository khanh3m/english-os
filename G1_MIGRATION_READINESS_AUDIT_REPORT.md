# ENGLISH OS — INDEPENDENT G1 MIGRATION READINESS AUDIT REPORT

- **Audit Campaign:** Independent G1 Migration Readiness Audit (`0011 + 0012 + 0013 + 0014`, DB `0.2.x → 0.3.3`)
- **Auditor:** Antigravity (Independent QA Engineer, Security Reviewer & Software Quality Auditor)
- **Pinned Development Branch / Checkpoint:** `feature/phase6c-wp6-session-summary` @ `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Dedicated QA Branch:** `antigravity/g1-migration-readiness-audit` (bảo toàn nguyên vẹn nhánh `antigravity/independent-deep-audit` @ `f1d7ea0`)
- **Date (UTC):** 2026-12-21
- **Production Source Changes:** **0 files modified** (chỉ bổ sung QA probes, báo cáo và bằng chứng kiểm toán). **ZERO remote Supabase access, ZERO PAT, ZERO real learning/STUDY4 data.**

---

## 1. Kết Luận Tách Biệt (5 Phán Quyết Độc Lập)

> **Lưu ý quyền hạn:** Antigravity chỉ đưa ra khuyến nghị kiểm toán độc lập. Quyết định phê duyệt hay thực thi G1 hoàn toàn thuộc thẩm quyền của PO.

| # | Hạng mục đánh giá | Kết luận độc lập | Căn cứ cốt lõi |
|---:|---|---|---|
| **1** | **Migration `0013`** (`20261221000100_knowledge_sync_v2.sql`) | **`FAIL`** | Bảo mật RLS/`anon`/cách ly tài khoản/phân trang/xóa tuần tự đều đạt, **nhưng** kiểm thử đối kháng phát hiện **1 lỗi HIGH (`G1-F-01`: Split-Brain Resurrection khi `delete_my_knowledge_by_filter` chạy đồng thời với `ingest_entity_snapshots`)** và **1 lỗi MEDIUM (`G1-F-02`: crash `SQLSTATE 23503` / HTTP 500 khi user chưa có dòng `eos.profiles`)**. |
| **2** | **Migration `0014`** (`20261221000200_srs_v2_early_review.sql` — SRS v2 / ADR-0007) | **`CONDITIONAL PASS`** | Thuật toán SRS v2 đúng đặc tả ADR-0007 trên toàn bộ kiểm chứng độc lập: `0/500` lệch trên 10.039 lượt fuzzing JS ↔ SQL, biên `24h ± 1 ms` chính xác, `md5` bảng `knowledge_review_log` bất biến 100% khi nâng `13 → 14`, clock skew `effectiveAt` đúng, trần 3650d và 10.000 lượt hoạt động chính xác. Còn 2 điểm mức **LOW** không chặn lõi dữ liệu: `G1-F-03` (lời gọi trực tiếp `eos.srs_replay(jsonb)` không khử trùng `reviewId`, nhưng `knowledge_srs_replay` an toàn nhờ PK) và `G1-F-04` (guardrail `remote-deploy.mjs`/`remote.mjs`/`capabilities` chưa nâng từ `0.3.2` lên `0.3.3`). |
| **3** | **Gói nâng cấp `10 → 14`** (`0011 + 0012 + 0013 + 0014`) | **`CONDITIONAL PASS`** | Cơ chế nâng cấp và phục hồi **đạt hoàn toàn ở mức local**: backup `pg_dump` + restore `9/9`, ảnh chụp toàn vẹn không lệch qua từng bước `10 → 11 → 12 → 13 → 14`, rollback nguyên tử khi lỗi giữa chừng và tiếp tục nâng cấp tiến an toàn, tương thích thực tế với Backend `0.1.0`, Backend `0.2.0` tại mọi mốc (`BL-06`), và Extension `0.3.1` thật (`BL-05`). **Điều kiện ràng buộc:** phải đóng `G1-F-01` (HIGH) và `G1-F-02` (MEDIUM) bằng migration tiến `0015` (không sửa file `0011–0014` đã ghim) trước khi kích hoạt đồng bộ đa thiết bị / G2. |
| **4** | **G1 Local Readiness** | **`NO-GO`** | Khuyến nghị **CHƯA thực thi G1** ở trạng thái `944fec8` vì đang tồn tại **1 lỗi HIGH (`G1-F-01`)** (ảnh hưởng cả `0013` lẫn `0008`/`0012` đang chạy) và **1 lỗi MEDIUM (`G1-F-02`)** cần khắc phục bằng migration tiến `0015`. Khắc phục ngay và gộp `0015` vào cùng đợt G1 sẽ an toàn hơn cho toàn vẹn dữ liệu chống hồi sinh và tránh phải xin PAT đợt hai ngay trước G2. |
| **5** | **Những điều kiện còn thiếu trước khi thực thi G1 remote** | **Xem §6 bên dưới & `G1_GO_NO_GO_CHECKLIST.md`** | (1) Migration tiến `0015` sửa `G1-F-01` + `G1-F-02` (và khuyến nghị sửa `G1-F-03`/`G1-F-04`) + tái QA độc lập; (2) Tùy chọn ổn định `WP6-F04` (`WP6-E10`) trước khi tích hợp extension; (3) Commit tích hợp chính thức + PO phê duyệt bằng văn bản + PAT ngắn hạn mới; (4) Tạm dừng đồng bộ + PO tự sao lưu `pg_dump` PG17 và diễn tập khôi phục trên dump thật của `english-os-dev`; (5) Kiểm collation `lower('ĐỊA CHỈ') = 'địa chỉ'` và `remote.mjs preflight/verify` trên `english-os-dev`. |

---

## 2. Executive Summary & Phạm Vi Kiểm Toán

Đợt kiểm toán độc lập này đánh giá toàn diện mức độ sẵn sàng cho **G1 (`0011 + 0012 + 0013 + 0014`, DB `0.2.0 → 0.3.3`)** trên checkpoint mới nhất `feature/phase6c-wp6-session-summary` (`944fec85b5c3b92f0b974023a5052295ce757bf5`).

Chúng tôi đã:
1. Đọc và đối chiếu đầy đủ 13 tài liệu bắt buộc (IDA-09, Finding Registry, `WP1_G1_MIGRATION_PLAN.md`, `PHASE6B_INTEGRATION_REPORT.md`, `PHASE6B_FINDING_CLOSURE_MATRIX.md`, `WP5_REPORT.md`, `WP6_REPORT.md`, `WP6_TEST_REPORT.md`, `PHASE6C_SRS_V2_REPORT.md`, `ADR-0006`, `ADR-0007`, `PHASE6B_BACKLOG.md`, `CLAUDE.md`) và toàn bộ SQL của `0011–0014`.
2. Kiểm tra SHA-256 toàn bộ 14 file migration + baseline `english-os-v3.6-animated-lac.html` (khớp 100%, không bị chỉnh sửa).
3. Kiểm toán từng dòng `git diff 8c14448..91192da` trên mọi file test bị đổi kỳ vọng theo `ADR-0007` — xác nhận **không có assertion nào bị nới để che lỗi**.
4. Chạy lại độc lập **toàn bộ 1.045 test regression** trên PostgreSQL 17, Chromium Playwright (`axe-core` thật), và Supabase Edge Runtime (`v1.82.0`) → kết quả thực tế: **`1044/1045 PASS, 1 FAIL, 0 SKIP`** (`WP6-E10` = `WP6-F04` tái hiện 2/2 lần; toàn bộ DB `491/491` và Backend `90/90` đạt 100%).
5. Thiết kế và thực thi **3 bộ adversarial probe độc lập (22 probe)** trên PostgreSQL 17 cục bộ (`scripts/g1-audit/`):
   - Phát hiện **4 finding mới**: **1 HIGH (`G1-F-01`)**, **1 MEDIUM (`G1-F-02`)**, **2 LOW (`G1-F-03`, `G1-F-04`)**.
   - Xác minh độc lập đóng **`CX-WP11-01`** (`CLOSED_LOCAL`) bằng cả probe mới và script nguyên gốc `wp11-local.cjs` của Codex.
   - Đóng khoảng trống kiểm thử **`BL-05`** (chạy **Extension `0.3.1` thật** trích từ `f145047` × Backend `0.2.0` thật × DB `0.3.3`) và **`BL-06`** (chạy **Backend `0.2.0` HTTP thật** trên PG17 thật dừng tại `10/11/12/13/14`).

---

## 3. Kiểm Toán Chuyên Sâu Migration `0013` (`knowledge_sync_v2.sql`)

### 3.1 Những điểm ĐẠT
- **Bảo mật & phân quyền (`G1M-02`):** Cả 3 hàm mới (`eos.pull_review_log`, `eos.list_my_knowledge`, `eos.delete_my_knowledge_by_filter`) đều `SECURITY DEFINER`, `SET search_path = ''`, gọi `eos.require_user()`, `REVOKE ALL FROM public, anon`, `GRANT EXECUTE TO authenticated`. Gọi trực tiếp bằng vai trò `anon` đều bị chặn `SQLSTATE 42501`.
- **Cách ly tài khoản & hành vi tuần tự (`G1M-05`):** User A không thể đọc hoặc xóa dữ liệu/nhật ký ôn của User B. Phân trang cursor từ chối cursor âm (`22023`), kẹp `limit` trong biên hợp lệ, xóa theo khoảng nửa mở `[from, to)` giữ chính xác bản ghi đúng biên `to`, cascade xóa `eos.knowledge_review_log` và `eos.knowledge_entry_tags`, và trong luồng tuần tự chặn hồi sinh (`deleted_on_server`) cho cả kiến thức lẫn lượt ôn đến muộn.
- **Khớp kế hoạch Q2:** Không thêm bảng/cột, không sửa hàm cũ, không sửa migration `0001–0012`.

### 3.2 Các lỗi mới phát hiện trong `0013` (và mã kế thừa `0008`/`0012`)
1. **`G1-F-01` (HIGH — Split-Brain Resurrection dưới đồng thời):**
   - **Tái hiện thực tế (`G1M-04` Scenario B & D):** Khi `delete_my_knowledge_by_filter` (`0013`) hoặc `delete_my_records` (`0008`) xóa một mục kiến thức và ghi bia mộ chưa commit, một yêu cầu `ingest_entity_snapshots` đồng thời từ thiết bị khác vượt qua kiểm tra `eos.data_tombstones` (`0012:150`) trước khi chặn trên `SELECT ... FOR UPDATE` (`0012:156`), rồi sau khi giao dịch xóa commit lại thấy `cur IS NULL` và **chèn lại dòng đã xóa thành `revision = 1`**!
   - **Hệ quả:** Cùng một `knowledge_id` tồn tại đồng thời ở bảng sống `eos.knowledge_entries` VÀ ở bảng bia mộ `eos.data_tombstones`, phá vỡ nguyên tắc cốt lõi *"bia mộ thắng"* (ADR-0006 §6, PO Q1 C-12).
2. **`G1-F-02` (MEDIUM — Thiếu `eos.ensure_profile(uid)` gây `SQLSTATE 23503` → HTTP 500):**
   - **Tái hiện thực tế (`G1M-03`):** User mới xác thực chưa có dòng `eos.profiles` gọi `delete_my_knowledge_by_filter` (`0013:77`), `delete_my_records` (`0008:26`), hoặc `delete_all_my_learning_data` (`0008:76`) bị lỗi khóa ngoại `privacy_requests_user_id_fkey` (`23503`), được `eos-api/errors.js:73` trả về HTTP `500 internal_error`.

---

## 4. Kiểm Toán Chuyên Sâu Migration `0014` (`srs_v2_early_review.sql` — SRS v2 / ADR-0007)

### 4.1 Kết quả kiểm chứng độc lập (`SRS-01` → `SRS-10`)
- **Không giãn lịch khi ôn sớm (`SRS-01`):** `good` và `hard` sớm hơn hạn > 24 giờ giữ nguyên `intervalDays`, `ease`, `dueAt`, vẫn ghi `reviewCount`, `lastGrade`, `lastReviewId`, `lastReviewedAt`; `hard` sớm đặt `streak = 0`.
- **`again` sớm củng cố (`SRS-02`):** Đưa `intervalDays = 1`, `lapses + 1`, `ease = max(1.30, ease - 0.20)`, `streak = 0`, `dueAt = effAt + 1 ngày`.
- **Biên 24 giờ `±1 ms` (`SRS-03`):** Kiểm chứng đủ 9 tổ hợp (`good`/`hard`/`again` × `-1 ms`, `0 ms`, `+1 ms` quanh `dueAt - 86,400,000 ms`) cùng biên cùng 1 ms ở `iv = 1` đa thiết bị — 100% đạt JS = SQL.
- **Tương tác `status_set` (`SRS-04`):** `good`/`hard` sớm xóa `status_set` thủ công (trừ `archived`), `hard` sớm trên mục `mastered` dẫn xuất hạ đúng về `reviewing`/`masteryLevel = 1` mà giữ nguyên `intervalDays`.
- **Fuzzing độc lập JS ↔ SQL (`SRS-05`):** **500 chuỗi ngẫu nhiên đa thiết bị (10.039 lượt, 3.779 lượt sớm, 4 thiết bị, xáo thứ tự)** → **0 sai khác** giữa `ReviewLog.replay` (JS) và `eos.srs_replay` (SQL).
- **Bất biến nhật ký & lệch đồng hồ (`SRS-06`):** Nâng `13 → 14` trên DB có nhật ký ôn: `md5` toàn bảng `eos.knowledge_review_log` trước = sau (không mất, không sửa dòng nào); lượt tương lai `+10 ngày` bị kẹp `effectiveAt = receivedAt`, `clock_skew = true`, và "ôn sớm" được tính theo `effectiveAt` (ngăn gian lận đồng hồ để giãn lịch sớm).
- **Trần 3650 ngày & 10.000 lượt/mục (`SRS-08`, `SRS-09`):** Không tràn số; server chặn lượt 10.001 (`review_log_full`), client `JsonExport` chặn nhập 10.001 (`review_log_limit`, đóng `CX-WP11-01`).
- **Chống hồi sinh (`SRS-10`):** Lượt ôn đến muộn cho mục đã xóa bị chặn `deleted_on_server`.

### 4.2 Lưu ý mức LOW đối với `0014`
- **`G1-F-03` (LOW):** Hàm thuần `eos.srs_replay(jsonb)` không khử trùng `reviewId` nếu gọi trực tiếp với mảng JSONB chứa phần tử lặp (`SRS-07`: `applied=11` thay vì `8`). Luồng production qua bảng `eos.knowledge_review_log` và `eos.knowledge_srs_replay(uuid)` **an toàn 100%** nhờ khóa chính `(user_id, review_id)`.
- **`G1-F-04` (LOW):** `remote-deploy.mjs` còn `FULL_DB_VERSION = '0.3.2'`, `remote.mjs VERIFY_SQL` chưa tự động kiểm `srs_algorithm_version = '2'` tại 14 migration, `/v1/sync/status` chưa báo `srsAlgorithmVersion`, và `WP1_G1_MIGRATION_PLAN.md:31` ghi sai tên file ADR-0007 (`ADR-0007-srs-early-review.md` thay vì `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md`).

---

## 5. Tổng Hợp Diễn Tập Nâng Cấp, Tương Thích & Regression

Chi tiết đầy đủ nằm tại `G1_RESTORE_REHEARSAL_REPORT.md` và `G1_MIGRATION_TEST_REPORT.md`:
- **Diễn tập `10 → 14` & Restore:** `REH-01` (`9/9`), `REH-02` (`5/5` mốc), `REH-03` (lỗi giả lập rollback nguyên tử + tiếp tục tiến `12 → 14`) đều **PASS**.
- **Tương thích phiên bản:**
  - Backend `0.1.0` thật (`f145047`) × DB `0.3.3`: **PASS** (`COMPAT-01`).
  - Backend `0.2.0` thật × DB thật dừng ở `10/11/12/13/14` (**`BL-06` LIVE**): **PASS** (`REH-02`).
  - Extension `0.3.1` thật (`f145047`) × Backend `0.2.0` thật × DB `0.3.3` (**`BL-05` LIVE**): **PASS** (`COMPAT-02`, bảo toàn 100% trường 1.3 & loại `phrasalVerb`).
- **Regression Suite (`944fec8`):** `1044/1045 PASS, 1 FAIL` (`WP6-E10` = `WP6-F04`, tái hiện 2/2). Không ảnh hưởng độ an toàn DB, nhưng cần ghi nhận trung thực là bộ E2E extension chưa xanh tuyệt đối trên máy kiểm toán.

---

## 6. Khuyến Nghị Hành Động Cho PO (2 Phương Án Minh Bạch)

### Phương án A — Khuyến nghị chính của Antigravity: **NO-GO G1 hiện tại → Viết migration tiến `0015` rồi gộp vào G1 (`0011–0015`)**
1. Giao Claude Code viết **migration tiến `0015`** (tuyệt đối **không** sửa `0011–0014` đã ghim checksum) để đóng đồng thời:
   - **`G1-F-01` (HIGH):** Chống split-brain resurrection trong `apply_snapshot`, `delete_my_knowledge_by_filter`, và `delete_my_records`.
   - **`G1-F-02` (MEDIUM):** Thêm xử lý thiếu `eos.profiles` trong 3 hàm xóa.
   - **`G1-F-03` & `G1-F-04` (LOW):** Khử trùng `reviewId` trong `eos.srs_replay(jsonb)` và nâng guardrail `remote-deploy.mjs` / `remote.mjs` lên `0.3.3` / `srs_algorithm_version = 2`.
2. Tái chạy các probe `G1M-03`, `G1M-04`, `SRS-07`, `COMPAT-03` và diễn tập `10 → 15` (mất < 15 phút kiểm chứng lại).
3. Chỉ chạy **một lần G1 remote duy nhất** (`0011–0015`) với **một PAT duy nhất**, đóng trọn rủi ro trước cả G1 và G2.

### Phương án B — Chỉ nếu PO chủ động chấp nhận rủi ro để chạy `0011–0014` sớm trên `english-os-dev`
- Về mặt kỹ thuật nâng cấp, `10 → 14` **không** làm hỏng dữ liệu hiện có trên `english-os-dev`, và vì `english-os-dev` hiện chỉ chạy `eos-api 0.1.0` (chưa mở route `0013`) với 1 tài khoản thử nghiệm đơn thiết bị, xác suất kích hoạt `G1-F-01` trước G2 là rất thấp.
- **Tuy nhiên**, nếu chọn Phương án B, PO sẽ bắt buộc phải tạo thêm một phiên migration + PAT nữa (`0015`) **trước khi duyệt G2** (deploy `eos-api 0.2.0` và bật đồng bộ đa thiết bị). Vì vậy **Antigravity vẫn giữ phán quyết chuyên môn: `G1 Local Readiness = NO-GO`** theo Phương án A.

---

## 7. Danh Mục Hồ Sơ Bàn Giao (Nhánh `antigravity/g1-migration-readiness-audit`)

1. `G1_MIGRATION_READINESS_AUDIT_REPORT.md` — Báo cáo kiểm toán tổng hợp & 5 phán quyết tách biệt.
2. `G1_MIGRATION_TEST_REPORT.md` — Báo cáo tái chạy regression 1045 test, audit diff ADR-0007, và 22 adversarial probes.
3. `G1_FINDING_REGISTRY.md` — Sổ quản lý finding (`G1-F-01..04` + tái xác minh `CX-WP11-01`, `BL-05`, `BL-06`, `WP6-F04`, `WP12-F-01/02`, `IDA-08-001`, `IDA-06-004`).
4. `G1_GO_NO_GO_CHECKLIST.md` — Checklist điều kiện local và các điều kiện còn thiếu trước khi chạy G1 remote.
5. `G1_RESTORE_REHEARSAL_REPORT.md` — Báo cáo diễn tập `10 → 14`, backup/restore, giả lập lỗi, và tương thích đa phiên bản thực tế.
6. Scripts kiểm toán tái chạy được:
   - `scripts/g1-audit/g1-migration-probes.mjs`
   - `scripts/g1-audit/g1-srs-v2-adversarial.mjs`
   - `scripts/g1-audit/g1-rehearsal-compat-probes.mjs`
7. Bằng chứng thực thi (đã làm sạch, 100% dữ liệu tổng hợp):
   - `docs/g1-audit/evidence/checksums-944fec8.sha256`
   - `docs/g1-audit/evidence/probe-0013-0014-migrations.{json,log}`
   - `docs/g1-audit/evidence/probe-srs-v2-adversarial.{json,log}`
   - `docs/g1-audit/evidence/probe-rehearsal-compat.{json,log}`
   - `docs/g1-audit/evidence/reg-central-db.txt`
   - `docs/g1-audit/evidence/reg-lac-copilot.txt`
   - `docs/g1-audit/evidence/reg-backend.txt`
   - `docs/g1-audit/evidence/recheck-wp6-e2e.txt`
   - `docs/g1-audit/evidence/codex-cx-wp11-01-verbatim.txt`

**Trạng thái sau bàn giao:** **STANDBY** — Chờ quyết định của PO. Không thực thi G1, không sửa mã production, không merge nhánh.
