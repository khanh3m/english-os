# ENGLISH OS — G1 GO / NO-GO READINESS CHECKLIST

- **Target Scope:** G1 = `0011 + 0012 + 0013 + 0014` (DB `0.2.0 → 0.3.3`, `10 → 14` migrations)
- **Audited Checkpoint:** `feature/phase6c-wp6-session-summary` @ `944fec85b5c3b92f0b974023a5052295ce757bf5`
- **Audit Branch:** `antigravity/g1-migration-readiness-audit`
- **Date (UTC):** 2026-12-21
- **Antigravity Local Readiness Recommendation:** **`NO-GO`** (khuyến nghị độc lập — PO giữ toàn quyền quyết định cuối cùng)

---

## 1. Local Readiness Gate Checklist (Đã kiểm chứng độc lập trên `944fec8`)

| # | Tiêu chí kiểm tra | Kết quả | Bằng chứng / Ghi chú |
|---:|---|---|---|
| 1 | Checksum 0001–0014 & Baseline V3.6 bất biến, khớp `WP1_G1_MIGRATION_PLAN.md` | **PASS** | `G1M-01`, `checksums-944fec8.sha256` |
| 2 | RLS trên 21/21 bảng `eos`, 15/15 view `security_invoker`, mọi hàm `SECURITY DEFINER` có `search_path=""` | **PASS** | `G1M-02` |
| 3 | Cách ly `anon`/`public` = 0 quyền (schema, bảng, view, mọi hàm gồm 0013 & 0014) | **PASS** | `G1M-02` (5/5 lời gọi thử `anon` → `42501`) |
| 4 | Cách ly tài khoản A/B trên 3 hàm mới của `0013` (`pull_review_log`, `list_my_knowledge`, `delete_my_knowledge_by_filter`) | **PASS** | `G1M-05` |
| 5 | Không có lỗi crash `23503` / HTTP 500 trên các hàm xóa khi user chưa có `eos.profiles` | **FAIL** | **`G1-F-02` (MEDIUM):** `delete_my_knowledge_by_filter` (`0013`), `delete_my_records` (`0008`), `delete_all_my_learning_data` (`0008`) đều crash `SQLSTATE 23503` → HTTP 500 (`G1M-03`). |
| 6 | Chống hồi sinh dữ liệu & an toàn concurrency giữa xóa (`0013`/`0008`) và đồng bộ đồng thời (`ingest_entity_snapshots`) | **FAIL** | **`G1-F-01` (HIGH):** Tái hiện **Split-Brain Resurrection** (dòng sống `revision=1` tồn tại song song với bia mộ trong `eos.data_tombstones`) cho cả `delete_my_knowledge_by_filter` (`0013`) lẫn `delete_my_records` (`0008`) (`G1M-04`). |
| 7 | `0014` SRS v2 (`ADR-0007`): `<24h` không giãn, `again` củng cố, biên `±1 ms`, `status_set`, 500 chuỗi fuzzing JS ↔ SQL (`0` lệch), clock skew `effectiveAt`, trần 3650d, trần 10.000 lượt, `md5` nhật ký ôn bất biến | **PASS** *(có 1 lưu ý LOW)* | `SRS-01..06`, `SRS-08..10` PASS; `SRS-07` ghi nhận **`G1-F-03` (LOW)** chỉ với lời gọi trực tiếp `eos.srs_replay(jsonb)` chưa khử trùng (luồng bảng thật qua PK an toàn 100%). |
| 8 | Diễn tập backup `pg_dump`, restore, nâng cấp từng bước `10 → 11 → 12 → 13 → 14`, lỗi giả lập giữa chừng & phục hồi tiến | **PASS** | `REH-01`, `REH-02`, `REH-03` |
| 9 | Tương thích đa phiên bản: Backend `0.1.0` × DB `0.3.3`, Backend `0.2.0` × DB `10/11/12/13/14` (`BL-06`), Extension `0.3.1` thật × Backend `0.2.0` × DB `0.3.3` (`BL-05`) | **PASS** | `COMPAT-01`, `COMPAT-02`, `REH-02` |
| 10 | Regression suite toàn bộ (DB + Extension + Backend + Edge Smoke) không có fail và không nới assertion | **FAIL (1 E2E)** | `1044/1045 PASS`, **`1 FAIL`** tại `WP6-E10` (`WP6-F04`, tái hiện 2/2). DB (`491/491`) và Backend (`90/90`) đạt 100%. Không có assertion bị nới. |
| 11 | Xác minh đóng `CX-WP11-01` (giới hạn 10.000 lượt ôn khi nhập JSON) | **PASS** | `SRS-09` + chạy trực tiếp `wp11-local.cjs` của Codex. |
| 12 | Guardrail công cụ vận hành đồng bộ với DB `0.3.3` / SRS v2 | **CONDITIONAL (LOW)** | **`G1-F-04` (LOW):** `remote-deploy.mjs` còn `FULL_DB_VERSION = '0.3.2'`; `remote.mjs VERIFY_SQL` chưa kiểm `srs_algorithm_version`; `/v1/sync/status` chưa báo `srsAlgorithmVersion`. |

---

## 2. Những Điều Kiện Bắt Buộc Còn Thiếu Trước Khi Thực Thi G1 Remote

### A. Điều kiện kỹ thuật cần xử lý ở local trước khi xin duyệt lại G1 (Khuyến nghị mạnh)
1. **Khắc phục `G1-F-01` (HIGH) và `G1-F-02` (MEDIUM) bằng migration tiến `0015`** (tuyệt đối **không** sửa 4 file `0011–0014` đã ghim checksum):
   - Sửa `eos.apply_snapshot` (kiểm tra lại `eos.data_tombstones` sau `SELECT ... FOR UPDATE` khi `cur IS NULL`) và đồng bộ khóa tư vấn per-user giữa `delete_my_knowledge_by_filter`, `delete_my_records`, và `ingest_entity_snapshots`.
   - Thêm `perform eos.ensure_profile(uid)` (hoặc nhánh xử lý sạch khi chưa có `eos.profiles`) trong `delete_my_knowledge_by_filter`, `delete_my_records`, và `delete_all_my_learning_data`.
   - (Khuyến nghị gộp cùng `0015`): khử trùng `DISTINCT ON (reviewId)` trong `eos.srs_replay(jsonb)` (`G1-F-03`) và cập nhật `remote.mjs` / `remote-deploy.mjs` (`G1-F-04`).
   - *Lợi ích vận hành:* Gộp `0015` vào cùng đợt G1 (`0011–0015`) giúp chỉ cần **một phiên PAT duy nhất** thay vì phải xin PAT thứ hai trước G2.
2. **Tái nghiệm thu độc lập `0015`** bằng các probe tái hiện `G1M-03`, `G1M-04` (Scenario B & D), và diễn tập `10 → 15`.
3. **Ổn định `WP6-F04` (`WP6-E10`)** trong nhánh extension trước khi tích hợp/phát hành extension `0.4.0` (không bắt buộc chặn DB G1, nhưng cần đóng để regression đạt `1045/1045` ổn định).

### B. Điều kiện vận hành & phê duyệt bắt buộc cho phiên G1 Remote (trên `english-os-dev`)
4. **Hợp nhất commit tích hợp chính thức** được PO chỉ định (ghi rõ SHA-256 của từng file migration trong gói G1 cuối cùng).
5. **PO phê duyệt G1 rõ ràng bằng văn bản** theo đúng mẫu tại `WP1_G1_MIGRATION_PLAN.md §1.2`.
6. **Cấp PAT mới quyền tối thiểu, thời hạn ngắn** (chỉ sau khi PO duyệt; nhập qua secret form cho `api.supabase.com`, không dán chat/không commit; thu hồi ngay sau Bước 11 và kiểm chứng trả `401`).
7. **Tạm dừng đồng bộ trên mọi thiết bị đang kết nối `english-os-dev`**, kiểm tra `select count(*), max(received_at) from eos.sync_batches` không đổi trước/sau backup.
8. **PO tự chạy sao lưu `pg_dump` PG17 dữ liệu thật của `english-os-dev` trên máy cá nhân** + chạy `g1-restore-rehearsal.mjs` đối chiếu với `g1-integrity-snapshot.sql` thật (mã thoát `0`).
9. **Kiểm tra trực tiếp trên `english-os-dev` trước khi `apply`:**
   - Lịch sử có đúng `10` migration (`20261217000100` là cuối cùng; chưa có `0011+`).
   - `remote.mjs preflight` & `remote.mjs verify --stage post-5b` đạt 100%.
   - Collation thực tế: `select lower('ĐỊA CHỈ') = 'địa chỉ';` trả `true`.
10. **Giữ đúng thứ tự phát hành:** Hoàn tất & verify G1 (`DB 0.3.x`) → mới xét G2 (`eos-api 0.2.0`) → mới phát hành Extension `0.4.0`.
