# ENGLISH OS — G1 FINAL GO / NO-GO CHECKLIST

- **Checkpoint kiểm toán:** `feature/phase6c-final-stabilization` @ `ac005a5`
- **Gói migration:** `0011–0016` (DB `0.2.0 → 0.3.5`)
- **Auditor:** Antigravity (Independent Deep Auditor)
- **Ngày đánh giá:** 2026-12-22

---

## 1. Kết luận tách biệt (Khuyến nghị của Antigravity — PO quyết định cuối cùng)

| Mục | Khuyến nghị |
|---|---|
| **Migration `0015`** (`40a4b734…fb54a2`) | **CONDITIONAL PASS** *(bắt buộc áp kèm `0016`)* |
| **Migration `0016`** (`051ad6e8…f29dcc`) | **PASS** |
| **Gói nâng cấp `10 → 16`** | **PASS** |
| **G1 Local Readiness** | **GO** *(đủ điều kiện kỹ thuật local để trình PO xem xét cấp phép G1)* |
| **G1 Remote Execution** | **CHỜ PO PHÊ DUYỆT RIÊNG & HOÀN TẤT ĐIỀU KIỆN TIỀN G1 (§3)** |

---

## 2. Checklist Kỹ thuật Local (Đã xác minh độc lập trên `ac005a5`)

| # | Tiêu chí | Trạng thái | Bằng chứng độc lập |
|---|---|---|---|
| 1 | Bảo toàn checksum `0001–0014` (vs `944fec8`) & `0015` (vs `e91401b`), chốt SHA `0016`, bảo toàn V3.6/V3.7 | **PASS** | `DEEP-01`, `G1M-01`, `sha256sum -c checksums.sha256` (21/21 OK) |
| 2 | Full regression suite local (DB + Extension + Backend + Edge Smoke) | **PASS** | **1115 / 1115 PASS** (0 fail, 0 skip) |
| 3 | Side panel E2E lặp nhiều vòng (`WP6-F04`, `CX-G1-01`, `FS-RV-01`) | **PASS** | **93 / 93 PASS** (3 vòng × 31 test, 0 flake) |
| 4 | Đóng toàn bộ `G1-F-01..04`, `INT-G1-R01..07`, `WP12-F01..02` | **PASS** | `G1M-01..06`, `SRS-01..10`, `DEEP-01..03, 06..09` |
| 5 | Đóng toàn bộ `WP8-QA-F01..05` & `WP8-F01` (V3.8) | **PASS** | `reverify-wp8-ui.txt` **10/10 PASS** + `FE8-8..10` + `wp8` 7/7 |
| 6 | Chứng minh thực nghiệm `INT-G1-R04` (`REPEATABLE READ` / `SERIALIZABLE`) | **PASS** | `DEEP-02`: tái hiện sống split-brain trên `0015` + `0016` chặn 14/14 bằng `0A000` |
| 7 | Không rò dữ liệu tenant, RLS 21/21 bảng, `SECURITY DEFINER search_path=""`, `anon` chặn sạch | **PASS** | `DEEP-01`, `DEEP-09`, `G1M-02`, `G1M-05` |
| 8 | SRS v2 parity JS↔SQL (500 chuỗi / 10.039 lượt fuzzing + 40 hoán vị + 8 trường conflict + trần 10k & 3650d) | **PASS** | `SRS-01..10`, `DEEP-07` (0 sai lệch) |
| 9 | Diễn tập nâng cấp `10 → 16` có dữ liệu + `pg_dump`/restore + lỗi giả lập 0013/0015/0016 & forward resume | **PASS** | `REH-01..03`, `DEEP-10` |
| 10 | Tương thích Backend `0.1.0`/`0.2.0` × Extension `0.3.1`/`0.4.0` × DB `10..16` | **PASS** | `REH-02`, `COMPAT-01..03` |
| 11 | Không có lỗi Critical / High mở | **PASS** | **0 Critical, 0 High** (2 finding non-blocking mới: `G1-FINAL-F01` Medium & `G1-FINAL-F02` Low đã định tuyến sau G1 / trước G2) |
| 12 | Không nới test/probe để che lỗi (`antigravity-0016.patch` đã kiểm từng dòng) | **PASS** | `G1_FINAL_TEST_EVIDENCE.md` §3 |

---

## 3. Điều kiện BẮT BUỘC còn thiếu trước khi thực thi G1 lên Supabase Dev (`english-os-dev`)

| # | Điều kiện tiền G1 (Remote) | Trạng thái hiện tại | Người chịu trách nhiệm |
|---|---|---|---|
| R1 | **Phê duyệt riêng của PO cho G1** ghi rõ đúng 6 file & 6 SHA-256 (`0011–0016`, DB `0.3.5`) theo `WP1_G1_MIGRATION_PLAN.md` §R.1 | **PENDING** | PO |
| R2 | Tạm dừng đồng bộ mọi thiết bị tài khoản E7; xác nhận `count(*), max(received_at)` bảng `eos.sync_batches` không đổi trước/sau dump | **PENDING** | PO |
| R3 | PO chạy `pg_dump` 17 (`--data-only --schema=eos --no-owner`) từ `english-os-dev` về máy cục bộ (`chmod 600`) + chạy `g1-restore-rehearsal.mjs` đạt mã thoát `0` trên dump thật | **PENDING** | PO |
| R4 | Chạy các kiểm tra **[RO]** trên remote: lịch sử đúng 10 migration (chưa có `0011..0016`), `preflight` thấy đúng 6 file khớp SHA, `verify --stage post-5b` đạt, `lower('ĐỊA CHỈ') = 'địa chỉ'` = `true`, `default_transaction_isolation = 'read committed'` | **PENDING** | PO + Executor sau khi duyệt |
| R5 | Cấp **PAT mới** quyền tối thiểu, thời hạn ngắn cho đúng phiên G1 và **thu hồi ngay sau bước 11** (kiểm Management API trả `401`) | **PENDING** | PO |
| R6 | Bám sát runbook **§R** (đã cập nhật 6 file / `0.3.5`) thay cho số liệu cũ trong §2 (`G1-FINAL-F03`); lưu toàn bộ đầu ra vào `WP1_G1_EXECUTION_LOG.md` | **PENDING** | Executor |

---

## 4. Hậu G1 (Ngoài phạm vi phê duyệt G1)

- **Trước G2 (Deploy Backend `0.2.0`):** Khắc phục `G1-FINAL-F02` (thêm `'55P03'` vào `TRANSIENT_SQLSTATE` ở `errors.js:53`).
- **Sau G1 (Migration tiến `0017`):** Khắc phục `G1-FINAL-F01` (sắp xếp `knowledgeId` trước khi lấy `pg_advisory_xact_lock` trong `eos.ingest_review_log`).
- **Vận hành Cloud (`IDA-06-004`):** C2 → C11 → C7 theo phê duyệt riêng từng mục.
