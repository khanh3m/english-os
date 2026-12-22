# CHANGELOG — ENGLISH OS Central Database

## 0.3.6 — 2026-12-22 (Phase 6C Final Remediation, chỉ cục bộ — CHƯA áp lên Supabase)

Migration tiến `20261222000300_final_remediation.sql` (0017, SHA-256 `11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d`; 0001–0016 không đổi, 0016 được ghim). Không thêm
bảng/cột/quyền; SRS v2 và quy tắc xoá Q1 không đổi. Gói G1 đề xuất = 0011 … 0017.
- **G1-FINAL-F01** (deadlock 40P01 giữa các lô nạp của nhiều thiết bị cùng người dùng): `ingest_review_log` lấy `eos:knowledge_cap:<uid>`
  (chung với bản chụp kiến thức) và `ingest_event_batch` lấy `eos:snapshot:event:<uid>` trước `begin_sync_batch`. Đóng ba chu trình
  tái hiện 30/30 vòng trên 0016: nhật ký ↔ nhật ký ngược thứ tự (DEEP-04), nhật ký ↔ bản chụp kiến thức, event ↔ event trùng ngược thứ tự.
- **Đính chính 0.3.5:** câu "Thứ tự khoá toàn cục cố định → không deadlock" của 0016 chỉ đúng cho xoá ↔ nạp, không đúng cho nạp ↔ nạp.

## 0.3.5 — 2026-12-22 (Phase 6C Final Stabilization, chỉ cục bộ — CHƯA áp lên Supabase)

Migration tiến `20261222000200_final_stabilization.sql` (0016, một giao dịch; 0001–0015 không đổi, 0015 bản Codex được ghim SHA
`40a4b734…4a2`). Không thêm bảng/cột/quyền. Gói G1 = 0011 … 0016.
- **INT-G1-R01** (split-brain xoá ↔ nạp): một khoá theo người dùng `eos:user_data:<uid>` — `begin_sync_batch` (đường vào của mọi lô
  event / bản chụp / nhật ký ôn) lấy dạng chia sẻ; `delete_my_records`, `delete_my_knowledge_by_filter`, `delete_all_my_learning_data`,
  `delete_my_account_data` lấy dạng độc quyền. Thứ tự khoá toàn cục cố định → không deadlock. Xoá phiên khi event muộn đang tới: event
  bị từ chối `deleted_on_server` hoặc bị xoá cùng phiên — không còn event mồ côi.
- **INT-G1-R02**: lượt ôn đua với xoá mục kiến thức → `deleted_on_server` (trước: `constraint:…_fkey`).
- **INT-G1-R03**: `srs_replay` — cùng `reviewId` khác nội dung → `eos:review_conflict` (khử trùng bản y hệt giữ nguyên như 0015).
- **INT-G1-R04**: nạp/xoá ở mức cô lập khác READ COMMITTED → `eos:isolation_unsupported` (0A000).
- **WP12-F01**: `result_summary_bounds_error` từ chối `attemptedCount` > `totalQuestions`.
- **BL-14 / INT-G1-R05**: `package.json`/`package-lock.json` = 0.3.5 = CHANGELOG = `db_version` (test FS-12).

## 0.3.4 · G1 local, chưa phát hành

0015 giữ SRS v2 của 0014, khử trùng reviewId và đếm applied sau gộp. Khoá xoá đồng bộ với ingest snapshot. Ba RPC xoá đảm bảo profile tồn tại. Verify kiểm metadata SRS từ 0014.

## 0.3.2 — 2026-12-20 (Phase 6B WP4 / Track B, chỉ cục bộ — CHƯA áp lên Supabase; chưa tích hợp chính thức)

Migration tiến `20261221000100_knowledge_sync_v2.sql` (0013, một giao dịch, SHA-256 tại thời điểm viết
`e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` — chưa áp ở đâu ngoài DB test `eos_*`, có thể còn đổi trước khi
tích hợp; 0001–0012 không đổi). Không thêm bảng/cột; chỉ thêm 3 hàm `security definer` (`search_path = ''`, chỉ `authenticated`):
- `eos.pull_review_log(p_after, p_limit)` — kéo nhật ký ôn theo `change_seq` (khoá 12 trường `to_client_review_entry`, kẹp 1..500,
  `eos:invalid_cursor` khi con trỏ âm).
- `eos.list_my_knowledge(p_after, p_limit)` — kho kiến thức cho web/V3.7 (hình dạng 1.3.0 + `normalizedKey` của máy chủ).
- `eos.delete_my_knowledge_by_filter(p_types, p_from, p_to, p_confirm)` — xoá kiến thức theo loại/khoảng thời gian tạo
  (xác nhận `DELETE_KNOWLEDGE_SELECTION`; lỗi `confirmation_required`, `filter_required`, `invalid_types`, `invalid_range`),
  ghi bia mộ `user_request` (đẩy lại → `deleted_on_server`), nhật ký ôn đi theo cascade, ghi `privacy_requests` `delete_selected`.
- `db_meta.db_version` = 0.3.2. `scripts/remote.mjs` `EXPECTED_BY_MIGRATIONS` thêm 13/0.3.2 và **sửa** đếm `history_rows`
  (`version like '2026121%'` bỏ sót migration `20261221…` → `version >= '20261216000100'`); `remote-deploy.mjs` nhận 13/0.3.2;
  `g1-restore-rehearsal.mjs` `LATEST_DB_VERSION` = 0.3.2; `g1_restore_rehearsal.test.js` đọc `EOS_DOCKER_CONTAINER` (DB test riêng Track B).
- Test: `100_wp4_knowledge_sync.test.sql` (34) → **391 pgTAP + 78 Node** (chạy thật trên container `eosdb-wp4`, 2026-12-20).
  Kỳ vọng số migration / phiên bản trong 010, M1, R3, PROBE-A/H, OPS4 cập nhật sang 13/0.3.2 (không nới: vẫn từ chối 13+0.3.1, 14/0.3.3).
- **Quyết định PO Q2 (2026-12-20): gộp 0013 vào G1** → G1 = 0011 + 0012 + 0013 (một phiên, một PAT; kế hoạch
  `docs/phase6/WP1_G1_MIGRATION_PLAN.md`). Chưa chạy gì trên remote; G1 vẫn chờ nghiệm thu + PO duyệt + PAT ngắn hạn.

## 0.3.1 — 2026-12-19 (Phase 6B WP1.2, chỉ cục bộ — CHƯA áp lên Supabase; G1 = 0011 + 0012, chờ PO duyệt)

Migration tiến `20261219000100_wp1_2_stabilization.sql` (0012, một giao dịch, SHA-256
`13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f`). 0001–0011 không đổi (0011 vẫn `ed5c1294…5bff`). Không thêm bảng/cột;
chỉ `create or replace` hàm/view cùng chữ ký + hàm thuần mới; `v_knowledge_duplicates` thêm cột `sense_key` ở cuối.
- **CODEX-QA-03** `try_timestamptz` = hợp đồng RFC 3339 của extension (bắt buộc giây + múi giờ; nhận `t`/`z` thường).
- **IDA-04-004** `result_summary_bounds_error` (≥ 0, đúng/sai/bỏ trống ≤ tổng, tỷ lệ 0..100) → `invalid_field:summary|manualSummary`
  cho dữ liệu nhận mới; view lọc phòng thủ dòng cũ.
- **IDA-04-001** `ingest_entity_snapshots` khoá advisory theo người dùng + loại thực thể (kiến thức giữ khoá F-06) → hết `23505` khi
  hai thiết bị cùng chèn bản ghi mới.
- **IDA-04-002** `apply_snapshot` so cả dữ liệu con (thẻ; instance + khoảng thời gian) → không còn bỏ qua cập nhật chỉ-thẻ/chỉ-khoảng.
- **IDA-04-003** `register_device` khoá dòng hồ sơ trước khi đếm (giới hạn 20 thiết bị an toàn đồng thời).
- **IDA-04-005** view phân tích loại bản ghi thuộc phiên `test_data`; `v_knowledge_duplicates` bỏ testData, phân biệt `sense_key`.
- **IDA-05-001 / IDA-04-006** `delete_my_account_data` chạy lại được (`alreadyDeleted`, yêu cầu ẩn danh) và xoá `api_rate_counters` của người dùng.
- **CODEX-QA-04** `scripts/perf-env.mjs`: image ghi theo container có cùng `system_identifier`; `perf.mjs` không còn literal image.
- **IDA-06-003** `scripts/remote.mjs`: `transactionControlStatements` + `EOS_TX_CONTROL`; `apply` kiểm mọi file trước khi gửi;
  `EXPECTED_BY_MIGRATIONS` gồm 12/0.3.1 (dừng ở 11/0.3.0 hợp lệ). `g1-restore-rehearsal.mjs` áp mọi migration sau 0010.
- Test: `090_wp1_2.test.sql` (35), `wp1_2_multidevice` (9), `wp1_2_perf_env` (5) → **357 pgTAP + 78 Node**. Kỳ vọng số migration /
  db_version trong 010, M1, R3, PROBE-A, PROBE-H cập nhật (PROBE-H thêm 3 assertion). Chi tiết `docs/phase6/WP1_2_TEST_REPORT.md`.

## 0.3.0 — 2026-12-19 (Phase 6B WP1, chỉ cục bộ — CHƯA áp lên Supabase; chờ PO duyệt G1)

### WP1.1 — Remediation & Security Hardening (2026-12-19; 0011 sửa trực tiếp vì CHƯA áp ở đâu ngoài local)
SHA-256 mới của 0011: `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` (thay `87c55eba…6c7dc`). 10 migration cũ không đổi.
- **F-01** trigger chỉ-thêm thành SECURITY DEFINER; ngoại lệ hẹp nhiều điều kiện cho `ON DELETE SET NULL (source_device_id)` → xoá
  thiết bị / tài khoản / `auth.users` chạy được, mọi UPDATE nội dung vẫn bị chặn.
- **F-02** `srs_replay`: `bigint` + kẹp 3650; thời điểm ngoài [2000, 2100] → `eos:invalid_review_time`; `db_meta.srs_max_interval_days`.
- **F-05** provenance lưu `jsonb_strip_nulls`; so sánh bất biến trên dạng chuẩn.
- **F-06** khoá tư vấn theo người dùng ở đầu lô kiến thức (giới hạn 20 000 an toàn đồng thời nhiều thiết bị).
- **F-07** `testData` trong `content_hash`; `test_data_mismatch`; phát lại bỏ lượt test cho mục thật; `v_knowledge_progress` bỏ mục test.
- **F-09** `sync_status.upgradeRecommended` chỉ khi `db_meta.extension_recommended_version` (mặc định `''`) có giá trị và thiết bị cũ hơn;
  thêm `recommendedExtensionVersion`.
- **F-03** `scripts/remote.mjs`: `verifyChecks(r, {stage})` (`pre-5b`|`post-5b`, mặc định post-5b), `verify --stage`; thêm kiểm
  CREATEDB/REPLICATION/quyền CREATE + CONNECT trên database. Mới: `scripts/g1-restore-rehearsal.mjs` (diễn tập khôi phục dump trước G1).
- Test: `080_wp1_1_remediation.test.sql` (50), `wp1_1_probes` (13), `wp1_1_concurrency` (5), `g1_restore_rehearsal` (3); 070 và M1 cập
  nhật theo F-02/F-09 → 322 pgTAP + 64 Node.

Migration tiến duy nhất `20261218000100_knowledge_bank_v2.sql` (một giao dịch); 10 migration của 0.2.0 không đổi (runner kiểm checksum).

### Thêm
- `knowledge_entries`: 10 loại (thêm `phrasalVerb`, `idiom`, `insight`), `origin` user|rules|import (+ kiểm `provenance`), `sense_key`,
  `normalized_key` (cột sinh, N1–N4), `context` (chỉ câu người dùng tự soạn), `learning_status`. Dòng cũ nhận mặc định
  (mastery ≥ 4 → `reviewing`). Index chặn trùng `(user_id, type, normalized_key, sense_key)`.
- `knowledge_review_log` (bảng thứ 21): nhật ký ôn chỉ-thêm, RLS SELECT theo chủ sở hữu, không ghi trực tiếp, trigger cấm UPDATE,
  FK cascade theo mục, `change_seq`; `eos.ingest_review_log` (batch_kind `review_log`, đồng ý `remote_sync_knowledge`): duplicate /
  `review_conflict` / `deleted_on_server` / `knowledge_not_found` (thử lại được) / `review_log_full`; lệch đồng hồ > 5 phút → `clock_skew`.
- `eos.srs_replay` (thuần, số nguyên — khớp JS), `eos.knowledge_srs_replay`, `eos.knowledge_review_readiness` ("Chờ bổ sung" dẫn xuất),
  `eos.knowledge_normalized_key`, `eos.knowledge_sense_key`, `eos.schema_at_least`, `eos.touch_device`, view `v_knowledge_progress`.
- `pull_entities(…, p_client_schema)` và `get_entity(…, p_client_schema)` 4/3 tham số trả hình dạng 1.3.

### Đổi (cùng chữ ký, `create or replace`)
- `classify_schema_version`: 1.3 là `known` (1.4+ là tương lai); `db_meta.client_schema_max_known` = 1.3.0; `db_version` = 0.3.0.
- `map_knowledge`: ảnh chụp < 1.3 không ghi cột 1.3 và không ghi `origin` (client 0.3.1 không làm mất trường mới); ≥ 1.3 kiểm đủ,
  `reviewState ≠ confirmed` → `draft_not_syncable`.
- `ingest_entity_snapshots`: chặn trùng qua `eos.knowledge_precheck` — chỉ khi tạo mới hoặc khi khoá đổi; origin/provenance bất biến
  (editedByUser chỉ false → true); ảnh chụp < 1.3 lên mục loại mới → `type_not_supported_by_client`; 20 000 mục / người dùng.
- `pull_entities`/`get_entity` bản cũ = phép chiếu 1.2 (ẩn loại mới nhưng con trỏ vẫn tiến; origin 'user'; schemaVersion ≤ 1.2).
- `sync_status` thêm `capabilities` + `upgradeRecommended`; `export_my_data`/`export_sections`/`export_manifest` có nhật ký ôn.

### Test
- `070_knowledge_v2.test.sql` (64) + `tests/node/knowledge_v2.test.js` (7: nâng cấp DB có dữ liệu 0.2 → 0.3, parity vector JS ↔ SQL,
  client 1.3 × DB 0.2, client 1.2 × DB 0.3, đồng thời, giới hạn, nhật ký đa thiết bị) → 272 pgTAP + 43 Node, chạy thật trên container cục bộ.
- `scripts/remote.mjs verify` chấp nhận trạng thái 10 hoặc 11 migration (chỉ đọc). Catalog: 21 bảng, 15 view, 107 hàm.

## 0.2.0 — 2026-12-17 (Phase 5, chỉ cục bộ — CHƯA áp dụng lên Supabase cloud)

Migration tiến duy nhất `20261217000100_phase5_backend_support.sql`; 9 migration của 0.1.0 không đổi (runner kiểm checksum).

### Thêm
- Vai trò `eos_api` (NOLOGIN + NOINHERIT, chỉ thành viên `authenticated`) cho backend; LOGIN/mật khẩu đặt thủ công ngoài repo.
- `change_seq` trên session/result/note/review_item/knowledge/bia mộ + bảng `change_counters` → kéo tăng dần theo người dùng.
- `api_rate_counters` + `eos.api_rate_hit` (giới hạn tốc độ theo người dùng, cửa sổ cố định, nhất quán giữa các instance).
- `batch_receipt` trả thêm `revisions`; hàm đọc `pull_entities`, `pull_tombstones`, `get_entity`, `sync_status` (kèm `changeCursor`);
  chuyển đổi DB → định dạng client cho note/review_item/knowledge.
- Xuất phân trang `export_manifest` / `export_page` theo `asOf` + thế hệ dữ liệu (`export_generation_changed`).
- `eos.run_maintenance` (chỉ `service_role`): dọn biên nhận hết hạn + bộ đếm cũ.
- Test: `060_phase5_support.test.sql` (48) → 208 pgTAP + 30 Node, 238/238 pass trên máy dev. Catalog: 20 bảng, 14 view, 88 hàm.

## 0.1.0 — 2026-12-17 (Phase 4, chỉ cục bộ, chưa phát hành production)

Phiên bản database độc lập với extension (extension vẫn là lac-copilot v0.2.0, schema dữ liệu client 1.2.0).

### Thêm
- 9 migration PostgreSQL tương thích Supabase (`supabase/migrations/20261216000100…0900`): schema `eos`, 18 bảng, 14 view, 72 hàm.
- Danh tính: hồ sơ gắn `auth.users`, không lưu email/định danh STUDY4; thiết bị do máy chủ sinh UUID, không fingerprint; thu hồi thiết bị.
- Đồng ý: 5 loại, sổ chỉ-thêm, mặc định không cấp; đồng bộ kiến thức cần đồng ý riêng.
- Event store chỉ-thêm với idempotency ở DB, phát hiện xung đột nội dung, cấm trường nhạy cảm, giới hạn kích thước/độ sâu.
- Phiên, instance, khoảng thời gian; kết quả có nguồn gốc (không điểm quy đổi, unknown giữ NULL); ghi chú, câu cần ôn, kiến thức + thẻ.
- Nhập ảnh chụp thực thể với `revision` và quy tắc xung đột theo thực thể.
- Biên nhận lô (`sync_batches`/`sync_receipts`) — ack chỉ sau commit, phát lại theo `batchId`, giữ 30 ngày.
- Xoá chọn lọc (bia mộ), xoá toàn bộ (`data_generation` + `eos:resync_required` SQLSTATE EOS10), xoá tài khoản, xuất dữ liệu.
- RLS trên mọi bảng; `authenticated` chỉ đọc dòng của mình; mọi ghi qua hàm SECURITY DEFINER `search_path=''`; `anon` không có quyền.
- View thống kê thời gian dùng hợp khoảng (gaps-and-islands), cắt theo ngày địa phương theo múi giờ hồ sơ.
- Công cụ: `scripts/db.mjs` (reset/migrate/status/test/export, rào chắn chỉ cục bộ + checksum migration), `scripts/backup.mjs`, `scripts/perf.mjs`,
  `scripts/gen-contract-mapping.mjs`; `supabase/seed.sql` tổng hợp.
- Test: 160 pgTAP + 30 Node (190/190 pass trên máy dev); fixture tổng hợp; báo cáo hiệu năng đo thật.
- Tài liệu: kiến trúc + ADR-0001, ERD, catalog bảng, ánh xạ hợp đồng, bảo mật, ma trận RLS, quyền riêng tư (nháp), đồng ý, migration, sao lưu,
  test, hiệu năng, giới hạn, hợp đồng backend Phase 5.

### Sửa trong quá trình phát triển (do test phát hiện)
- BUG-1 quyền EXECUTE mặc định của PUBLIC; BUG-2 regex mã lý do; BUG-3 kiểu numeric trong view; BUG-4 thứ tự đồng ý cùng giao dịch;
  BUG-5 `retryable` NULL; thứ tự kiểm `eventId`; PERF-1 view thời gian 143.9 → 43.2 ms; SQLSTATE `resync_required` 40P02 → EOS10.
  Chi tiết: `docs/DATABASE_TEST_REPORT.md` §4.
