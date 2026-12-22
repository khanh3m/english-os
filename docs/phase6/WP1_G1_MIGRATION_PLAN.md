> **NO-GO — CHƯA ĐƯỢC THỰC THI.** PO (2026-12-22): không chấp nhận G1 GO; sửa finding đã tái hiện rồi chuyển tái nghiệm thu độc lập.
> Gói G1 hiện hành = **0011 … 0016** (6 file, DB **0.3.5**) — xem §R (runbook đề xuất, thay các bước §2 mô tả gói cũ đến 0014).
> Không bước nào dưới đây được chạy trên Supabase; không PAT; không deploy.

## §R. Gói G1 hiện hành và runbook đề xuất (Phase 6C Final Stabilization, 2026-12-22) — CHỜ PO DUYỆT

### R.1 Gói migration (SHA-256 — đổi một byte là lỗi chặn G1)

| # | File | SHA-256 | db_version sau khi áp |
|---|---|---|---|
| 0011 | `20261218000100_knowledge_bank_v2.sql` | `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` | 0.3.0 |
| 0012 | `20261219000100_wp1_2_stabilization.sql` | `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` | 0.3.1 |
| 0013 | `20261221000100_knowledge_sync_v2.sql` | `e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` | 0.3.2 |
| 0014 | `20261221000200_srs_v2_early_review.sql` | `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9` | 0.3.3 |
| 0015 | `20261222000100_g1_stabilization.sql` (bản Codex, PO chọn) | `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` | 0.3.4 |
| 0016 | `20261222000200_final_stabilization.sql` | `051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc` | **0.3.5** |

Trạng thái cuối mong đợi: **16** dòng lịch sử + **16** dòng checksum; **21** bảng (không đổi từ 0011); `srs_algorithm_version = '2'`;
`db_version = '0.3.5'`. 0015 và 0016 không thêm bảng/cột/quyền; 0016 chỉ `create or replace` 7 hàm (cùng chữ ký, cùng ACL) + `db_meta`.

0016 sửa (bằng chứng: `PHASE6C_FINAL_STABILIZATION_REPORT.md`): INT-G1-R01 split-brain xoá phiên ↔ event muộn (khoá theo người dùng
`eos:user_data:<uid>` — lô nạp chia sẻ, lệnh xoá độc quyền), R02 (`deleted_on_server` thay `constraint:…`), R03 (`srs_replay` báo
`eos:review_conflict`), R04 (từ chối mức cô lập khác READ COMMITTED), WP12-F01.

### R.2 Thay đổi so với các bước §2 (áp dụng khi PO duyệt G1)

| Bước | Thay đổi |
|---|---|
| 0 | Kiểm thêm: không có `20261222000100` / `20261222000200` trong lịch sử; `count(*)` checksum của **6** version = 0 |
| 1 | `preflight`: đúng **6** migration chờ áp với SHA ở R.1 |
| 3b | `g1-restore-rehearsal.mjs` diễn tập **0011 … 0016** trên bản khôi phục: số migration = 16, `db_version` = 0.3.5, ảnh chụp trước = sau, parity = 0 |
| 4 | Collation (giữ nguyên, bắt buộc): `select lower('ĐỊA CHỈ') = 'địa chỉ';` = `true`, ghi lại `datcollate/datctype/datlocprovider` vào nhật ký. `false` → DỪNG |
| 5 | `apply --confirm jtcpsngwjogwugbesmiu` áp 6 file, mỗi file một giao dịch. Tách bước bằng `--to` vẫn được phép |
| 6 | `verify --stage post-5b`: 16/16; `db_version` 0.3.5; `srs_algorithm_version` = 2; 21 bảng; quyền 3 hàm 0013 như cũ. Thêm (chỉ đọc): `select current_setting('default_transaction_isolation');` = `read committed` (0016 từ chối mức khác) |
| 9 | `remote-deploy.mjs check` chấp nhận 16/0.3.5 (đã thêm `DB_STATES[16]`, `FULL_DB_VERSION = '0.3.5'`) |

### R.3 Dừng giữa chừng

Mỗi file là một giao dịch nguyên tử: lỗi ở file thứ k → DB ở trạng thái k−1 hoàn chỉnh. Trạng thái trung gian được công cụ chấp nhận:
11/0.3.0, 12/0.3.1, 13/0.3.2, 14/0.3.3, 15/0.3.4. Xử lý:
- **Dừng ở 14 hoặc 15** (lỗi khi áp 0015/0016, PAT hết hạn…): không sửa lịch sử, không reset. Backend 0.1.0 đang chạy vẫn dùng được
  (đã test local trên DB 14/15/16 migration). Không deploy backend 0.2.0 (G2) khi chưa đạt 16/0.3.5. Ghi nhật ký, báo PO, chạy lại
  `apply` (idempotent — chỉ áp file còn thiếu) trong phiên G1 kế tiếp với PAT mới.
- Ở trạng thái 15/0.3.4, split-brain INT-G1-R01 **vẫn còn** trên server → giữ tạm dừng đồng bộ trên mọi thiết bị (§1.5) cho tới khi đạt 16.
- Lỗi checksum/SHA lệch, collation `false`, verify vai trò không đạt → DỪNG, không thử lại.

### R.4 Diễn tập đã chạy (chỉ local, dữ liệu tổng hợp)
- 10 → 11 → … → 16 từng bước có dữ liệu, dừng ở mỗi trạng thái: `central-db/tests/node/phase6b_q2.test.js` Q2-2/Q2-3.
- Sao lưu/khôi phục + diễn tập gói trên bản khôi phục: `central-db/tests/node/g1_restore_rehearsal.test.js`.
- Khoá xoá ↔ nạp nhiều vòng, cả hai thứ tự: `central-db/tests/node/final_stabilization.test.js` (FS-0 … FS-18).

> Lịch sử: bản bổ sung 0015 (DB 0.3.4) — 20261222000100_g1_stabilization.sql SHA-256 `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2`.

# WP1 / WP1.2 / WP4 / ADR-0007 — Kế hoạch triển khai migration 0011 + 0012 + 0013 + 0014 lên Supabase dev (để PO duyệt G1)

> **Trạng thái:** CHỜ PHÊ DUYỆT — cập nhật ở **WP1.2** (2026-12-19, nhánh `feature/phase6b-wp1-2`). Chưa có bước nào dưới đây được
> chạy trên Supabase. 0011 và 0012 mới chỉ được áp lên các DB test `eos_*` trong container local. **Không có PAT** trong môi trường
> hiện tại (PAT Phase 5B đã bị thu hồi). Không tự triển khai G1.
>
> **Thay đổi ở WP1.2:** G1 = **0011 (không đổi so với WP1.1) + 0012** (migration tiến `20261219000100_wp1_2_stabilization.sql`,
> khắc phục IDA-04-001…006, IDA-05-001, CODEX-QA-03 phía DB). 0011 **không** bị sửa (SHA-256 giữ nguyên). Bổ sung: tính nhất quán
> sao lưu khi có thiết bị đang đồng bộ (§1.5), bảo vệ file sao lưu (§1.6), phạm vi dữ liệu phục hồi được (§1.7), điều kiện dừng
> giữa 0011 và 0012 (§3), kế hoạch vận hành tồn đọng IDA-06-004 (§6). Công cụ: `remote.mjs` chặn lệnh BEGIN/COMMIT top-level
> (IDA-06-003); `remote-deploy.mjs check` chấp nhận DB 10/0.2.0, 11/0.3.0, 12/0.3.1 (IDA-06-002).
> Bối cảnh và bằng chứng: `WP1_2_REMEDIATION_REPORT.md`, `WP1_2_FINDING_CLOSURE_MATRIX.md`, `WP1_2_TECHNICAL_DEBT.md` (TD-01, TD-02).
>
> **Thay đổi ở Phase 6B Track B (WP4, 2026-12-20) — quyết định PO Q2 "Gộp vào G1":** G1 = **0011 + 0012 + 0013**
> (`20261221000100_knowledge_sync_v2.sql`, DB **0.3.2**), áp trong **cùng một phiên G1, với cùng một PAT**. 0011 và 0012 không đổi
> (SHA-256 giữ nguyên). 0013 chỉ thêm 3 hàm (không bảng, không cột, không sửa dữ liệu trừ `db_meta.db_version`). **0013 chưa qua nghiệm
> thu độc lập** — điều kiện §1.1 nay gồm cả nhánh WP4. Quyết định này **không** cho phép chạy gì trên remote: G1 vẫn cần WP1.2 được
> nghiệm thu, PO duyệt rõ ràng bằng câu ở §1.2 và một PAT mới quyền tối thiểu, thời hạn ngắn, thu hồi ngay sau G1. Công cụ đã hỗ trợ
> sẵn (chỉ kiểm local): `remote.mjs` chấp nhận trạng thái 10/11/12/13; `remote-deploy.mjs check` chấp nhận 10/0.2.0, 11/0.3.0,
> 12/0.3.1, 13/0.3.2; `g1-restore-rehearsal.mjs` áp mọi migration sau migration thứ 10 và kiểm `db_version` = 0.3.2.
> Ghi chú: phần chú thích đầu file 0013 vẫn viết "G1 hiện = 0011 + 0012; gộp 0013 vào G1 là quyết định riêng" — **không** sửa để giữ
> nguyên SHA-256 đang được dẫn chiếu; quyết định gộp được ghi ở đây và ở `PHASE6B_PARALLEL_PLAN.md` §7.
>
> **Thay đổi ở Phase 6C (2026-12-21) — PO duyệt ADR-0007 phương án A (SRS v2 "ôn sớm không giãn"):** G1 = **0011 + 0012 + 0013 +
> 0014** (`20261221000200_srs_v2_early_review.sql`, DB **0.3.3**), cùng một phiên G1, cùng một PAT. 0011, 0012, 0013 **không đổi**
> (SHA-256 giữ nguyên, test `phase6b_q2` Q2-1 và `srs_v2` V3 kiểm). 0014 chỉ thay **thân** hàm thuần `eos.srs_replay` (cùng chữ ký,
> cùng quyền) và ghi `db_meta` (`db_version` 0.3.3, `srs_algorithm_version` = 2); **không** thêm bảng/cột, **không** sửa/xoá dòng
> nhật ký ôn nào. Phê duyệt này chỉ là phê duyệt **phát triển 0014 ở local**, KHÔNG phải phê duyệt thực thi G1 trên Supabase.
> Công cụ (chỉ kiểm local): `remote.mjs` chấp nhận 10/11/12/13/14; `remote-deploy.mjs check` chấp nhận thêm 14/0.3.3;
> `g1-restore-rehearsal.mjs` kiểm `db_version` = 0.3.3. Diễn tập có dữ liệu 10 → 11 → 12 → 13 → 14: `phase6b_q2.test.js` Q2-2;
> 13 → 14 giữ nguyên nhật ký ôn (md5): `srs_v2.test.js` V3. Bằng chứng: `docs/phase6/ADR-0007_EARLY_REVIEW_NO_EXTENSION.md`, `WP6_REPORT.md`.

## 0. Phạm vi

| Mục | Giá trị |
|---|---|
| Dự án | `english-os-dev` — ref `jtcpsngwjogwugbesmiu`, eu-west-1 (gắn cứng trong `central-db/scripts/remote.mjs`; ref khác bị từ chối) |
| Migration 1 | `20261218000100_knowledge_bank_v2.sql` (0011) — **bản WP1.1, không đổi ở WP1.2**: 955 dòng, một giao dịch, không có BEGIN/COMMIT tường minh. SHA-256 **`ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`** (bản `decfbc8` `87c55eba…6c7dc` đã bị thay — **không** được áp bản cũ) |
| Migration 2 | `20261219000100_wp1_2_stabilization.sql` (0012) — 372 dòng, một giao dịch, không BEGIN/COMMIT tường minh (kiểm tự động OPS5). SHA-256 **`13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f`**. Chỉ `create or replace` hàm/view cùng chữ ký + hàm thuần mới; **không** thêm bảng, **không** sửa dữ liệu (trừ `db_meta.db_version`) |
| Migration 3 | `20261221000100_knowledge_sync_v2.sql` (0013, WP4) — 101 dòng, một giao dịch, không BEGIN/COMMIT tường minh. SHA-256 **`e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc`**. Chỉ `create function` 3 hàm mới (`eos.pull_review_log`, `eos.list_my_knowledge`, `eos.delete_my_knowledge_by_filter`) + `revoke` từ `public, anon` / `grant execute` cho `authenticated`; **không** thêm bảng/cột, **không** đổi hàm cũ, **không** sửa dữ liệu (trừ `db_meta.db_version`) |
| Migration 4 | `20261221000200_srs_v2_early_review.sql` (0014, ADR-0007) — một giao dịch, không BEGIN/COMMIT tường minh. SHA-256 **`35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9`**. Chỉ `create or replace function eos.srs_replay(jsonb)` (cùng chữ ký, `immutable`, `search_path` rỗng — quyền/owner giữ nguyên) + `db_meta` (`db_version`, `srs_algorithm_version`); **không** thêm bảng/cột, **không** đổi hàm khác, **không** sửa dữ liệu học tập hay nhật ký ôn |
| Kết quả | Sau 0011: `db_version` 0.2.0 → **0.3.0**; 20 → **21** bảng (thêm `eos.knowledge_review_log`); 5 cột mới trên `eos.knowledge_entries`; hàm mới/thay thế (xem `WP1_SCHEMA_FIELD_MAPPING.md` §7); `db_meta` thêm `srs_max_interval_days = 3650`, `extension_recommended_version = ''`. Sau 0012: `db_version` **0.3.1**, vẫn 21 bảng; khoá advisory cấp lô, so dữ liệu con, khoá thiết bị, miền giá trị kết quả, view loại test_data, xoá tài khoản chạy lại được, thời điểm RFC 3339. Sau 0013: `db_version` **0.3.2**, vẫn 21 bảng; thêm 3 hàm cho `eos-api` 0.2.0 (kéo nhật ký ôn, kho 1.3 chỉ đọc, xoá theo bộ lọc) — chỉ được dùng sau G2. Sau 0014: `db_version` **0.3.3**, vẫn 21 bảng; `db_meta.srs_algorithm_version = '2'`; `eos.knowledge_srs_replay` tính theo SRS v2 (lượt ôn sớm hơn hạn quá 24 giờ không giãn lịch) — trên dev nhật ký ôn đang rỗng nên không kết quả nào đổi |
| Không thay đổi | Secret của Edge Function, cấu hình Auth/signup, consent, cron, Edge Function `eos-api` (vẫn v1), extension đang cài (0.3.1), dữ liệu E7 (không xoá, không sửa giá trị 1.2) |
| Production | Không có. Kế hoạch này **chỉ** cho dev |

Theo thiết kế, client 0.3.1 và backend 0.1 tiếp tục chạy bình thường sau 0011 (ma trận C2) và sau 0013 (0013 không đổi hàm cũ; EXT3b
chạy mã eos-api 0.1.0 thật trên DB 0013 — ma trận C4) và sau 0014 (backend 0.1 không gọi `srs_replay`; backend 0.2 có cổng
`minDb` 0.3.2 so theo semver nên chạy với 0.3.3 — chạy thật trong test backend trên DB 14 migration). G1 **không** kéo theo deploy backend
hay phát hành extension. Sau G1, `sync_status.upgradeRecommended` vẫn là `false` (F-09) cho tới khi có bản phát hành tương thích.

## 1. Điều kiện trước khi bắt đầu

1. Nghiệm thu độc lập nhánh `feature/phase6b-wp1-2` (WP1.2, gồm WP1.1) đạt và PO chấp nhận kết quả; **và** migration 0013 của WP4
   (`feature/phase6b-wp4`) được nghiệm thu (tối thiểu: pgTAP `100`, diễn tập G1 trên dữ liệu tổng hợp). G1 chạy từ commit đã nghiệm
   thu chứa cả bốn file với đúng SHA-256 ở §0 (thường là commit tích hợp chính thức sau khi PO phê duyệt). 0014 (ADR-0007) cũng phải
   qua nghiệm thu độc lập (tối thiểu: vector JS ↔ SQL, `srs_v2.test.js`, diễn tập 10 → 14).
2. PO trả lời rõ: "Duyệt G1: áp 0011 (SHA-256 `ed5c1294…7305bff`), 0012 (SHA-256 `13f3154c…69a5a18f`), 0013 (SHA-256
   `e43551dd…a6ebdcc`) và 0014 (SHA-256 `35bf7e93…09fc1b9`) lên english-os-dev".
3. **PAT mới — chỉ cấp sau khi PO đã duyệt G1** (PAT Phase 5B đã thu hồi ngày 2026-12-17, commit `f145047`; Management API trả 401):
   - PO tạo PAT trên Dashboard Supabase (Account → Access Tokens). **Quyền tối thiểu**: nếu Dashboard cho chọn phạm vi, chỉ cấp
     quyền cần cho Database/migration của **đúng dự án** `english-os-dev`; nếu cho chọn thời hạn, chọn **ngắn nhất** đủ cho phiên G1
     (vài giờ – 1 ngày). Tài liệu này không khẳng định Dashboard có các tuỳ chọn đó; nếu không có, PAT vẫn phải được thu hồi ngay ở bước 11.
   - PAT được lưu bằng **biểu mẫu network secret** của môi trường cloud cho host `api.supabase.com` (Claude mở biểu mẫu bằng
     `request_credential`; Claude không thấy giá trị). **Không** dán PAT vào chat, không đặt vào `.env`, không commit.
   - Nếu PAT hết hạn, thiếu quyền hoặc trả 401/403 giữa chừng: dừng và báo PO; không tự xử lý.
4. **Sao lưu có khả năng phục hồi thực tế (bắt buộc, không phụ thuộc gói Free có backup hay không).** PO làm trên **máy của mình**
   (bản sao lưu chứa 1 bài luyện E7 thật — không đưa vào phiên Claude, không gửi vào chat, không commit):
   1. Lấy chuỗi kết nối **Session pooler** (cổng 5432) ở Dashboard → nút **Connect**; người dùng `postgres.jtcpsngwjogwugbesmiu`.
      Mật khẩu database do PO giữ (nhập khi được hỏi nhờ `-W`), không ghi vào lệnh hay file.
   2. Dump dữ liệu schema `eos` bằng `pg_dump` **17** (dùng chính container cục bộ để chắc đúng phiên bản):
      ```bash
      docker exec -it eosdb pg_dump "postgresql://postgres.jtcpsngwjogwugbesmiu@<host-session-pooler>:5432/postgres" -W --data-only --schema=eos --no-owner -f /tmp/eos_data_truoc_g1.sql
      ```
      ```bash
      docker cp eosdb:/tmp/eos_data_truoc_g1.sql central-db/backups/eos_data_truoc_g1.sql
      ```
      (Tương đương: `supabase db dump --db-url "<chuỗi kết nối>" --data-only --schema eos -f central-db/backups/eos_data_truoc_g1.sql`.)
      Thư mục `central-db/backups/` đã nằm trong `.gitignore`. Xoá `/tmp/eos_data_truoc_g1.sql` trong container sau khi chép.
   3. Chạy bước 3 bên dưới (ảnh chụp toàn vẹn TRƯỚC) và lưu ô kết quả `g1_snapshot` thành `central-db/backups/snapshot_truoc_g1.json`.
   4. **Diễn tập khôi phục** (máy PO, container cục bộ `eosdb`):
      ```bash
      cd central-db && node scripts/g1-restore-rehearsal.mjs --dump backups/eos_data_truoc_g1.sql --snapshot backups/snapshot_truoc_g1.json
      ```
      Công cụ tạo DB mới `eos_restore_rehearsal` (từ chối nếu đã tồn tại), áp đúng 10 migration đã phát hành, nạp dump, so ảnh chụp
      với remote, rồi **diễn tập chính 0011 + 0012 + 0013 + 0014** trên bản khôi phục (kiểm số migration = 14, `db_version` = 0.3.3, ảnh
      chụp trước = sau, parity = 0) và xoá DB. Mã thoát 0 = đạt.
      Chỉ đi tiếp khi **mọi** kiểm tra đạt. (Công cụ đã được kiểm bằng dữ liệu tổng hợp: `central-db/tests/node/g1_restore_rehearsal.test.js`, 3/3.)
   5. Phương án bổ sung (không thay thế bước 2–4): xuất JSON dữ liệu của tài khoản E7 qua V3.7 / `GET /v1/privacy/export` (`export_my_data`).
   6. Bản sao lưu của Supabase (Dashboard → Database → Backups, nếu gói có) chỉ là lớp dự phòng thứ hai, không phải điều kiện.
5. **Nhất quán sao lưu khi có thiết bị đang đồng bộ (WP1.2).** `pg_dump` đọc trong MỘT snapshot giao dịch nên bản dump tự nhất quán
   (không có lô nửa vời: lô, biên nhận và bản ghi được commit cùng giao dịch). Rủi ro còn lại là **ghi xen giữa** dump và ảnh chụp
   toàn vẹn (§1.4.3) → so sánh ở diễn tập lệch dù dump đúng. Quy trình:
   1. PO **tạm dừng đồng bộ trên mọi thiết bị** (extension → Tài khoản & đồng bộ → Tạm dừng, hoặc đóng Chrome). Dữ liệu mới vẫn
      được ghi cục bộ và tự gửi sau G1 (client 0.3.1 tương thích DB 0.3.x) — không mất dữ liệu.
   2. Ngay trước dump và ngay sau ảnh chụp chạy `select count(*), max(received_at) from eos.sync_batches;` — hai kết quả phải
      **giống nhau** (không có lô nào được nhận trong khoảng đó). Khác → làm lại từ bước 1.
   3. Giữ tạm dừng tới hết bước 8 (parity). Bật lại đồng bộ sau bước 11.
6. **Bảo vệ file sao lưu.** File dump chứa dữ liệu học tập thật của tài khoản E7:
   - Chỉ ở máy PO, trong `central-db/backups/` (đã `.gitignore`) hoặc ổ được mã hoá; quyền đọc chỉ chủ sở hữu (`chmod 600` trên
     macOS/Linux). Không để trong thư mục đồng bộ đám mây (Drive/Dropbox/OneDrive), không gửi qua chat/email, không đưa vào phiên Claude.
   - Nếu cần giữ lâu: nén có mật khẩu (vd. 7-Zip AES-256) hoặc `gpg --symmetric`; mật khẩu do PO giữ.
   - Thời hạn giữ đề xuất: **30 ngày** sau G1 đạt (hoặc tới khi PO xoá dữ liệu E7 theo C2), sau đó xoá file và bản nén.
   - Ảnh chụp `snapshot_truoc_g1.json` chỉ có số dòng + md5 (không nội dung học tập) — vẫn giữ cùng chỗ với dump.
7. **Phạm vi dữ liệu phục hồi được.** Bản dump `--data-only --schema=eos` phục hồi được: mọi bảng `eos` (hồ sơ, thiết bị, đồng ý,
   phiên, event, kết quả, ghi chú, câu cần ôn, kiến thức, lô/biên nhận, bia mộ, yêu cầu quyền riêng tư) tại thời điểm dump.
   **Không** gồm: `auth.users` (do Supabase quản lý, migration không chạm tới — phục hồi `eos.profiles` cần người dùng Auth còn tồn
   tại), `supabase_migrations` (lịch sử/checksum), secret Edge Function, cấu hình Auth, dữ liệu ghi **sau** dump. Dữ liệu ghi sau dump
   vẫn còn trên thiết bị (extension không xoá dữ liệu cục bộ khi đồng bộ) nhưng việc gửi lại sau một lần phục hồi phá huỷ cần kế
   hoạch riêng. Nạp dump trở lại remote là thao tác ghi phá huỷ → **phê duyệt riêng**, không thuộc G1.

## 2. Các bước

Các bước **[RO]** chỉ đọc. Bước **[GHI]** chỉ chạy sau khi có phê duyệt G1. Mọi lệnh `remote.mjs` chạy với `NODE_USE_ENV_PROXY=1` trong `central-db/`.

| # | Bước | Lệnh / cách làm | Tiêu chí đạt |
|---|---|---|---|
| 0 | **[RO]** Xác nhận 0011, 0012, 0013, 0014 CHƯA từng được áp | PO chạy trong SQL Editor: `select version from supabase_migrations.schema_migrations order by version;` và `select count(*) from supabase_migrations.eos_migration_checksums where version in ('20261218000100', '20261219000100', '20261221000100', '20261221000200');` | Đúng 10 dòng, dòng cuối `20261217000100`; không có `20261218000100` / `20261219000100` / `20261221000100` / `20261221000200`; count = 0. **Nếu đã có 0011, 0012, 0013 hoặc 0014: DỪNG**, báo PO, không sửa lịch sử |
| 1 | **[RO]** Preflight | `node scripts/remote.mjs preflight` | Đúng ref, tên, region; lịch sử 10 migration, checksum khớp repo; đúng **4** migration chờ áp (0011 SHA `ed5c1294…`, 0012 SHA `13f3154c…`, 0013 SHA `e43551dd…`, 0014 SHA `35bf7e93…`); không file nào chứa lệnh điều khiển giao dịch top-level (IDA-06-003) |
| 2 | **[RO]** Verify trạng thái hiện tại | `node scripts/remote.mjs verify --stage post-5b` | `db_version` 0.2.0; 20 bảng; mọi bảng bật RLS; anon không có quyền; authenticated không ghi trực tiếp; `eos_api` **LOGIN + CONNECT** (sau Phase 5B), **NOINHERIT**, không SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION, **không quyền CREATE trên database**, chỉ thành viên `authenticated`. Nếu một kiểm tra vai trò không đạt: **DỪNG**, báo PO — không nới kiểm tra |
| 3 | **[RO]** Ảnh chụp toàn vẹn TRƯỚC | `central-db/scripts/sql/g1-integrity-snapshot.sql` (PO chạy trong SQL Editor). Lưu JSON (§1.4.3) | Có JSON. Chỉ chứa số dòng và md5, không chứa nội dung học tập |
| 3b | **[RO, máy PO]** Sao lưu + diễn tập khôi phục | §1.4 | `g1-restore-rehearsal.mjs` thoát 0 |
| 4 | **[RO]** Kiểm collation | `select datcollate, datctype, datlocprovider, daticulocale from pg_database where datname = current_database();` và `select lower('ĐỊA CHỈ') = 'địa chỉ';` | `true`. Nếu `false`: **DỪNG** (khoá chuẩn hoá tiếng Việt sẽ lệch client) |
| 5 | **[GHI]** Áp 0011, 0012, 0013 rồi 0014 | `node scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu` (áp lần lượt; **mỗi file một giao dịch riêng**; kiểm mọi file trước khi gửi file đầu) | Công cụ tự kiểm: endpoint ghi chạy bằng `postgres`; probe nguyên tử đạt; một request = một giao dịch; checksum từng file được ghi và xác nhận. Muốn tách bước: `--to 20261218000100`, `--to 20261219000100`, `--to 20261221000100`, rồi chạy lại không có `--to` (cùng PAT, cùng phiên G1) |
| 6 | **[RO]** Verify sau khi áp | `node scripts/remote.mjs verify --stage post-5b` | 14/14 migration; `db_version` 0.3.3; `select value from eos.db_meta where key = 'srs_algorithm_version'` = `2`; 21 bảng; 3 hàm 0013 chỉ `authenticated` được EXECUTE — `verify` chưa kiểm quyền hàm nên PO chạy thêm (chỉ đọc): `select proname, has_function_privilege('anon', oid, 'EXECUTE') as anon, has_function_privilege('authenticated', oid, 'EXECUTE') as auth from pg_proc where pronamespace = 'eos'::regnamespace and proname in ('pull_review_log','list_my_knowledge','delete_my_knowledge_by_filter');` → 3 dòng, `anon = false`, `auth = true`; `knowledge_review_log` bật RLS, 1 policy SELECT; authenticated chỉ SELECT; anon không có quyền; số dòng checksum = lịch sử; mọi kiểm tra vai trò như bước 2. (Dừng giữa chừng: 11/0.3.0, 12/0.3.1 và 13/0.3.2 cũng là trạng thái verify chấp nhận) |
| 7 | **[RO]** Ảnh chụp toàn vẹn SAU | Chạy lại bước 3 | JSON giống hệt bước 3 (đã diễn tập ở 3b). Kèm `select count(*) from eos.knowledge_review_log` = 0 |
| 8 | **[RO]** Parity khoá | `central-db/scripts/sql/g1-parity-check.sql` | `mismatches = 0` |
| 9 | **[RO]** Kiểm điều kiện deploy + smoke backend hiện tại | `cd backend && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs check` rồi `… smoke` | `check`: mục migration đạt với 14/0.3.3 (IDA-06-002 — trước WP1.2 công cụ này chặn). `smoke` 5/5 như Phase 5B. Backend `eos-api` v1 (0.1.0 cũ trên cloud) không đổi và chạy được trên DB 0.3.3 (đã test local: EXT3b chạy mã eos-api 0.1.0 thật trên DB 14 migration). Deploy 0.2.0 là **G2**, không thuộc G1 |
| 10 | **[RO]** Kiểm F-09 | PO chạy `select value from eos.db_meta where key = 'extension_recommended_version';` | `''` (rỗng) → `upgradeRecommended = false` cho mọi thiết bị |
| 11 | **Thu hồi PAT** | PO thu hồi PAT trên Dashboard và xoá network secret của `api.supabase.com`; Claude chạy lại `node scripts/remote.mjs preflight` | Management API trả **401** (giống Phase 5B E10). Ghi nhận thời điểm thu hồi |
| 12 | Ghi nhật ký | `docs/phase6/WP1_G1_EXECUTION_LOG.md`: thời điểm, đầu ra bước 0–11 (không có secret, không có dữ liệu học tập), kết quả | Commit + push lên nhánh được PO chỉ định |

Thời gian dự kiến 15–25 phút (chưa kể sao lưu trên máy PO). `alter table eos.knowledge_entries` (cột sinh `normalized_key`) giữ khoá
ACCESS EXCLUSIVE trong lúc ghi lại bảng; với vài chục dòng trên dev, khoá chỉ kéo dài cỡ mili giây. Không cần ngừng dịch vụ. Với DB
lớn hơn trong tương lai cần đo lại thời gian khoá trước khi áp.

## 3. Điều kiện dừng

Dừng ngay và báo PO, **không** thử sửa trên remote, khi gặp một trong các trường hợp sau:
- Bước 0 thấy 0011, 0012, 0013 hoặc 0014 (bất kỳ checksum nào) đã có trong lịch sử.
- Preflight thấy lịch sử hoặc checksum lệch, số migration chờ áp khác 4, SHA khác bảng §0, hoặc file chứa BEGIN/COMMIT top-level.
- Lô đồng bộ được nhận trong lúc sao lưu (§1.5.2) và không làm lại được.
- 0011 áp thành công nhưng 0012 thất bại: remote ở **11 migration / db 0.3.0** — trạng thái hợp lệ (client 0.3.1 và backend 0.1
  hoạt động; các lỗi IDA-04 vẫn còn trên remote). **Không** thử lại mù quáng: ghi lỗi, báo PO; sửa bằng migration tiến mới hoặc
  sửa 0012 (chỉ khi xác nhận 0012 chưa áp ở đâu) và xin phê duyệt lại.
- 0012 áp thành công nhưng 0013 thất bại: remote ở **12 migration / db 0.3.1** — trạng thái hợp lệ (client 0.3.1, backend 0.1;
  backend 0.2 nếu sau này deploy thì route 0013 trả 503 — ma trận C8). Xử lý như trên; G2 hoãn tới khi 0013 được áp.
- 0013 áp thành công nhưng 0014 thất bại: remote ở **13 migration / db 0.3.2** — trạng thái hợp lệ; SRS trên máy chủ vẫn là v1 trong
  khi extension 0.4.0 (khi phát hành) tính v2 → lịch ôn hai phía lệch với lượt ôn sớm. Vì vậy **extension 0.4.0 không được phát hành
  khi remote chưa ở 14/0.3.3** (`srs_algorithm_version` = 2). Xử lý như trên.
- Verify vai trò `eos_api` không đạt ở giai đoạn `post-5b` (không đổi sang `pre-5b`, không nới kiểm tra).
- Chưa có bản sao lưu, hoặc diễn tập khôi phục (3b) không đạt.
- Collation không xử lý được tiếng Việt (bước 4).
- `apply` thất bại. Giao dịch đã tự rollback: công cụ ghi lịch sử và checksum trong **cùng** giao dịch, nên remote vẫn ở 10 migration.
- Verify, snapshot hoặc parity không đạt; smoke backend không đạt; PAT trả 401/403 bất ngờ.

## 4. Phục hồi

Nguyên tắc: **chỉ phục hồi tiến**. Không reset, không drop schema, không xoá dòng lịch sử, không sửa file 0011 đã áp.

| Tình huống | Xử lý |
|---|---|
| `apply` lỗi ở 0011 | Giao dịch của 0011 tự rollback; 0012 không được gửi. Remote vẫn 10 migration. Không còn gì phải dọn |
| `apply` lỗi ở 0012 | Giao dịch của 0012 tự rollback; 0013 không được gửi; remote ở 11/0.3.0 (hợp lệ, xem §3) |
| `apply` lỗi ở 0013 | Giao dịch của 0013 tự rollback; 0014 không được gửi; remote ở 12/0.3.1 (hợp lệ, xem §3); G2 hoãn |
| `apply` lỗi ở 0014 | Giao dịch của 0014 tự rollback; remote ở 13/0.3.2 (hợp lệ, xem §3); `srs_replay` vẫn v1; không phát hành extension 0.4.0 |
| Áp xong nhưng verify / parity không đạt | Client 0.3.1 và backend 0.1 vẫn dùng được (phép chiếu 1.2). Viết migration tiến **0015** để sửa; test local; xin phê duyệt riêng |
| Cần vô hiệu hoá tính năng 1.3 trên máy chủ | Migration tiến 0015 đổi `sync_status.capabilities.knowledgeSchema` về `'1.2.0'`, để client 0.4 (nếu có) giữ knowledge 1.3 trên máy (ma trận C3) |
| Phát hiện mất / lệch dữ liệu 1.2 (snapshot lệch) | Theo thiết kế không thể xảy ra (0011 không sửa giá trị cột 1.2; đã diễn tập trên bản khôi phục ở 3b). Nếu vẫn xảy ra: **dừng mọi ghi** (PO tạm dừng extension), so khớp với bản dump §1.4, lập kế hoạch khôi phục dữ liệu riêng (nạp lại từ dump vào remote là thao tác ghi phá huỷ → cần phê duyệt riêng). Bản dump đã được chứng minh khôi phục được ở 3b |
| Muốn quay SRS về v1 | Migration tiến 0015 khôi phục thân `srs_replay` của 0011 (bản WP1.1) và `srs_algorithm_version` = 1 — chỉ thân hàm, nhật ký ôn không đổi nên đảo ngược được hoàn toàn; extension phải đổi đồng thời (ADR-0007 §5) |
| Muốn gỡ hẳn 0011 | Không khuyến nghị. Nếu PO yêu cầu: migration tiến 0015 xoá 3 hàm 0013, `knowledge_review_log` và 5 cột, khôi phục hàm từ 0010, đặt `db_version` 0.2.x. Phá huỷ dữ liệu 1.3 → cần phê duyệt riêng |

## 5. Sau G1 (ngoài phạm vi phê duyệt này)

- Backend 0.2 (WP4) và deploy của nó (**G2**) cần phê duyệt riêng; `remote-deploy.mjs check` phải xanh với 14/0.3.3 (cũng chấp nhận 13/0.3.2 cho backend, nhưng extension 0.4.0 cần 14 — §3). Extension 0.4.0 chỉ phát hành sau backend 0.2 (`WP1_COMPATIBILITY_MATRIX.md` §4).
- Đặt `extension_recommended_version = '0.4.0'` (để bật đề xuất nâng cấp) là thao tác ghi riêng, chỉ khi 0.4.0 thật sự phát hành, cần PO duyệt.
- Không tạo cron, không đổi secret, không bật lại consent nhân dịp G1.
- Các sửa backend của WP1.2 (IDA-05-003/004/005, `serverTime`, TLS ?host=) **chỉ có trên cloud sau khi deploy lại** `eos-api` — phê
  duyệt riêng (WP4 / backend 0.2). Trước đó extension 0.4.0 (khi phát hành) sẽ dùng chế độ bảo thủ cho EOS10 vì `/v1/me` của v1
  chưa có `serverTime`. Khi deploy lại: `EOS_DB_URL` không được chứa `host`/`hostaddr`/`port` trong query (backend từ chối).

## 6. Vận hành và tồn đọng sau G1 (IDA-06-004) — chỉ là kế hoạch, mỗi mục cần PO duyệt riêng

Thứ tự đề xuất theo `PHASE5B_CLOSEOUT_CHECKLIST.md`: **C2 → C11 → C7**. WP1.2 không thực hiện mục nào dưới đây.

| # | Việc | Vì sao | Cách làm (khi được duyệt) | Tiêu chí đạt |
|---|---|---|---|---|
| O1 (C2) | Quyết định dữ liệu E7 | Vệ sinh dữ liệu; giảm phạm vi bản sao lưu chứa dữ liệu thật | Người dùng xoá qua V3.7 "Xoá toàn bộ dữ liệu máy chủ" hoặc PO giữ làm mẫu (ghi rõ) | Quyết định được ghi; nếu xoá: `export_manifest` rỗng |
| O2 (C11) | Tắt đăng ký mới | Thu hẹp bề mặt lạm dụng (IDA-05-004 còn trên cloud tới khi deploy lại) | Dashboard → Authentication → tắt "Allow new users to sign up" sau khi đủ tài khoản thử | Đăng ký email mới bị từ chối; tài khoản cũ vẫn OTP được |
| O3 (C7) | Lịch dọn dẹp hằng ngày | `api_rate_counters` (> 1 ngày) và receipt `sync_batches` (30 ngày) tăng dần về giới hạn 500 MB của gói Free | Chạy tay một lần `select eos.run_maintenance();` (vai trò service_role/postgres) và ghi thời gian; rồi tạo lịch `eos-maintenance-daily` `17 3 * * *` (pg_cron/Dashboard) | Lần chạy tay < 5 s; lịch hiển thị trong Dashboard; sau 2 ngày số dòng `api_rate_counters` không tăng đơn điệu |
| O4 | Theo dõi dung lượng | Phát hiện sớm tồn đọng | Hằng tuần chạy (chỉ đọc): `select relname, pg_size_pretty(pg_total_relation_size(c.oid)) from pg_class c where relnamespace = 'eos'::regnamespace and relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 10;` và `select pg_size_pretty(pg_database_size(current_database()));` | Tổng < 70 % hạn mức gói; vượt → báo PO trước khi tăng gói (không tự nâng gói trả phí) |
| O5 | Deploy lại `eos-api` có sửa WP1.2 | Đưa IDA-05-003/004/005 + `serverTime` + TLS lên cloud | `remote-deploy.mjs check` → `deploy --confirm <ref>` (phê duyệt riêng, thường cùng WP4) | `check` đạt với DB 0.3.3; smoke đạt; `/v1/me` có `serverTime` |
