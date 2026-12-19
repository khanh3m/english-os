# WP1 — Kế hoạch triển khai migration 0011 lên Supabase dev (để PO duyệt G1)

> **Trạng thái:** CHỜ PHÊ DUYỆT — cập nhật ở **WP1.1** (2026-12-19) sau NO-GO tại `decfbc8`. Chưa có bước nào dưới đây được chạy
> trên Supabase. 0011 mới chỉ được áp lên các DB test `eos_*` trong container local. **Không có PAT** trong môi trường hiện tại
> (PAT Phase 5B đã bị thu hồi). Không tự triển khai G1.

## 0. Phạm vi

| Mục | Giá trị |
|---|---|
| Dự án | `english-os-dev` — ref `jtcpsngwjogwugbesmiu`, eu-west-1 (gắn cứng trong `central-db/scripts/remote.mjs`; ref khác bị từ chối) |
| Migration | `20261218000100_knowledge_bank_v2.sql` — **bản WP1.1**: 955 dòng, một giao dịch, không có BEGIN/COMMIT tường minh. SHA-256 **`ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`** (bản `decfbc8` `87c55eba…6c7dc` đã bị thay — **không** được áp bản cũ) |
| Kết quả | `db_version` 0.2.0 → **0.3.0**; 20 → **21** bảng (thêm `eos.knowledge_review_log`); 5 cột mới trên `eos.knowledge_entries`; hàm mới/thay thế (xem `WP1_SCHEMA_FIELD_MAPPING.md` §7); `db_meta` thêm `srs_max_interval_days = 3650`, `extension_recommended_version = ''` |
| Không thay đổi | Secret của Edge Function, cấu hình Auth/signup, consent, cron, Edge Function `eos-api` (vẫn v1), extension đang cài (0.3.1), dữ liệu E7 (không xoá, không sửa giá trị 1.2) |
| Production | Không có. Kế hoạch này **chỉ** cho dev |

Theo thiết kế, client 0.3.1 và backend 0.1 tiếp tục chạy bình thường sau 0011 (ma trận C2). G1 **không** kéo theo deploy backend
hay phát hành extension. Sau G1, `sync_status.upgradeRecommended` vẫn là `false` (F-09) cho tới khi có bản phát hành tương thích.

## 1. Điều kiện trước khi bắt đầu

1. Antigravity nghiệm thu độc lập lần hai nhánh `feature/phase6b-wp1` (WP1.1) và PO chấp nhận kết quả.
2. PO trả lời rõ: "Duyệt G1: áp 0011 (SHA-256 `ed5c1294…7305bff`) lên english-os-dev".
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
      với remote, rồi **diễn tập chính 0011** trên bản khôi phục (ảnh chụp trước = sau, parity = 0) và xoá DB. Mã thoát 0 = đạt.
      Chỉ đi tiếp khi **mọi** kiểm tra đạt. (Công cụ đã được kiểm bằng dữ liệu tổng hợp: `central-db/tests/node/g1_restore_rehearsal.test.js`, 3/3.)
   5. Phương án bổ sung (không thay thế bước 2–4): xuất JSON dữ liệu của tài khoản E7 qua V3.7 / `GET /v1/privacy/export` (`export_my_data`).
   6. Bản sao lưu của Supabase (Dashboard → Database → Backups, nếu gói có) chỉ là lớp dự phòng thứ hai, không phải điều kiện.

## 2. Các bước

Các bước **[RO]** chỉ đọc. Bước **[GHI]** chỉ chạy sau khi có phê duyệt G1. Mọi lệnh `remote.mjs` chạy với `NODE_USE_ENV_PROXY=1` trong `central-db/`.

| # | Bước | Lệnh / cách làm | Tiêu chí đạt |
|---|---|---|---|
| 0 | **[RO]** Xác nhận 0011 CHƯA từng được áp | PO chạy trong SQL Editor: `select version from supabase_migrations.schema_migrations order by version;` và `select count(*) from supabase_migrations.eos_migration_checksums where version = '20261218000100';` | Đúng 10 dòng, dòng cuối `20261217000100`; không có `20261218000100`; count = 0. **Nếu đã có 0011: DỪNG**, báo PO, không sửa lịch sử |
| 1 | **[RO]** Preflight | `node scripts/remote.mjs preflight` | Đúng ref, tên, region; lịch sử 10 migration, checksum khớp repo; đúng 1 migration chờ áp (0011, SHA `ed5c1294…`) |
| 2 | **[RO]** Verify trạng thái hiện tại | `node scripts/remote.mjs verify --stage post-5b` | `db_version` 0.2.0; 20 bảng; mọi bảng bật RLS; anon không có quyền; authenticated không ghi trực tiếp; `eos_api` **LOGIN + CONNECT** (sau Phase 5B), **NOINHERIT**, không SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION, **không quyền CREATE trên database**, chỉ thành viên `authenticated`. Nếu một kiểm tra vai trò không đạt: **DỪNG**, báo PO — không nới kiểm tra |
| 3 | **[RO]** Ảnh chụp toàn vẹn TRƯỚC | `central-db/scripts/sql/g1-integrity-snapshot.sql` (PO chạy trong SQL Editor). Lưu JSON (§1.4.3) | Có JSON. Chỉ chứa số dòng và md5, không chứa nội dung học tập |
| 3b | **[RO, máy PO]** Sao lưu + diễn tập khôi phục | §1.4 | `g1-restore-rehearsal.mjs` thoát 0 |
| 4 | **[RO]** Kiểm collation | `select datcollate, datctype, datlocprovider, daticulocale from pg_database where datname = current_database();` và `select lower('ĐỊA CHỈ') = 'địa chỉ';` | `true`. Nếu `false`: **DỪNG** (khoá chuẩn hoá tiếng Việt sẽ lệch client) |
| 5 | **[GHI]** Áp 0011 | `node scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu` | Công cụ tự kiểm: endpoint ghi chạy bằng `postgres`; probe nguyên tử đạt; một request = một giao dịch; checksum được ghi và xác nhận |
| 6 | **[RO]** Verify sau khi áp | `node scripts/remote.mjs verify --stage post-5b` | 11/11 migration; `db_version` 0.3.0; 21 bảng; `knowledge_review_log` bật RLS, 1 policy SELECT; authenticated chỉ SELECT; anon không có quyền; số dòng checksum = lịch sử; mọi kiểm tra vai trò như bước 2 |
| 7 | **[RO]** Ảnh chụp toàn vẹn SAU | Chạy lại bước 3 | JSON giống hệt bước 3 (đã diễn tập ở 3b). Kèm `select count(*) from eos.knowledge_review_log` = 0 |
| 8 | **[RO]** Parity khoá | `central-db/scripts/sql/g1-parity-check.sql` | `mismatches = 0` |
| 9 | **[RO]** Smoke backend hiện tại | `cd backend && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke` | 5/5 như Phase 5B. Backend 0.1 không đổi và chạy được trên DB 0.3 |
| 10 | **[RO]** Kiểm F-09 | PO chạy `select value from eos.db_meta where key = 'extension_recommended_version';` | `''` (rỗng) → `upgradeRecommended = false` cho mọi thiết bị |
| 11 | **Thu hồi PAT** | PO thu hồi PAT trên Dashboard và xoá network secret của `api.supabase.com`; Claude chạy lại `node scripts/remote.mjs preflight` | Management API trả **401** (giống Phase 5B E10). Ghi nhận thời điểm thu hồi |
| 12 | Ghi nhật ký | `docs/phase6/WP1_G1_EXECUTION_LOG.md`: thời điểm, đầu ra bước 0–11 (không có secret, không có dữ liệu học tập), kết quả | Commit + push lên nhánh WP1 |

Thời gian dự kiến 15–25 phút (chưa kể sao lưu trên máy PO). `alter table eos.knowledge_entries` (cột sinh `normalized_key`) giữ khoá
ACCESS EXCLUSIVE trong lúc ghi lại bảng; với vài chục dòng trên dev, khoá chỉ kéo dài cỡ mili giây. Không cần ngừng dịch vụ. Với DB
lớn hơn trong tương lai cần đo lại thời gian khoá trước khi áp.

## 3. Điều kiện dừng

Dừng ngay và báo PO, **không** thử sửa trên remote, khi gặp một trong các trường hợp sau:
- Bước 0 thấy 0011 (bất kỳ checksum nào) đã có trong lịch sử.
- Preflight thấy lịch sử hoặc checksum lệch, hoặc có nhiều hơn 1 migration chờ áp.
- Verify vai trò `eos_api` không đạt ở giai đoạn `post-5b` (không đổi sang `pre-5b`, không nới kiểm tra).
- Chưa có bản sao lưu, hoặc diễn tập khôi phục (3b) không đạt.
- Collation không xử lý được tiếng Việt (bước 4).
- `apply` thất bại. Giao dịch đã tự rollback: công cụ ghi lịch sử và checksum trong **cùng** giao dịch, nên remote vẫn ở 10 migration.
- Verify, snapshot hoặc parity không đạt; smoke backend không đạt; PAT trả 401/403 bất ngờ.

## 4. Phục hồi

Nguyên tắc: **chỉ phục hồi tiến**. Không reset, không drop schema, không xoá dòng lịch sử, không sửa file 0011 đã áp.

| Tình huống | Xử lý |
|---|---|
| `apply` lỗi | Tự động rollback toàn bộ. Không còn gì phải dọn. Nếu 0011 **chưa** được áp ở đâu ngoài local, sửa file rồi xin G1 lại |
| Áp xong nhưng verify / parity không đạt | Client 0.3.1 và backend 0.1 vẫn dùng được (phép chiếu 1.2). Viết migration tiến **0012** để sửa; test local; xin phê duyệt riêng |
| Cần vô hiệu hoá tính năng 1.3 trên máy chủ | Migration 0012 đổi `sync_status.capabilities.knowledgeSchema` về `'1.2.0'`, để client 0.4 (nếu có) giữ knowledge 1.3 trên máy (ma trận C3) |
| Phát hiện mất / lệch dữ liệu 1.2 (snapshot lệch) | Theo thiết kế không thể xảy ra (0011 không sửa giá trị cột 1.2; đã diễn tập trên bản khôi phục ở 3b). Nếu vẫn xảy ra: **dừng mọi ghi** (PO tạm dừng extension), so khớp với bản dump §1.4, lập kế hoạch khôi phục dữ liệu riêng (nạp lại từ dump vào remote là thao tác ghi phá huỷ → cần phê duyệt riêng). Bản dump đã được chứng minh khôi phục được ở 3b |
| Muốn gỡ hẳn 0011 | Không khuyến nghị. Nếu PO yêu cầu: migration tiến 0012 xoá `knowledge_review_log` và 5 cột, khôi phục hàm từ 0010, đặt `db_version` 0.2.x. Phá huỷ dữ liệu 1.3 → cần phê duyệt riêng |

## 5. Sau G1 (ngoài phạm vi phê duyệt này)

- Backend 0.2 (WP4) và deploy của nó cần phê duyệt riêng. Extension 0.4.0 chỉ phát hành sau backend 0.2 (`WP1_COMPATIBILITY_MATRIX.md` §4).
- Đặt `extension_recommended_version = '0.4.0'` (để bật đề xuất nâng cấp) là thao tác ghi riêng, chỉ khi 0.4.0 thật sự phát hành, cần PO duyệt.
- Không tạo cron, không đổi secret, không bật lại consent nhân dịp G1.
