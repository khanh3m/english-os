# Kế hoạch G1 — áp migration 0011 … 0017 lên Supabase dev `english-os-dev`

> **G1 REMOTE: NO-GO — CHƯA ĐƯỢC THỰC THI.** Cập nhật 2026-12-22 (Phase 6C Final Remediation). Gói đề xuất: **0011 … 0017** (7 file, DB **0.3.6**).
> Không bước nào dưới đây đã chạy trên Supabase; không có PAT; không deploy. Cần: nghiệm thu độc lập 0017 → PO duyệt G1 → PAT mới.
>
> Đây là runbook **duy nhất** đang hiệu lực. Các bản cũ (gói 0011–0014/0.3.3, 0011–0016/0.3.5) đã được thay hoàn toàn; xem lịch sử git của
> file này (bản trước: `ac005a5`) và §7. Số liệu trong các báo cáo WP cũ là ảnh chụp tại thời điểm đó, không phải hướng dẫn vận hành.

## 0. Phạm vi và gói migration (SHA-256 — đổi một byte là lỗi chặn G1)

| # | File | SHA-256 | db_version sau khi áp | Nội dung |
|---|---|---|---|---|
| 0011 | `20261218000100_knowledge_bank_v2.sql` | `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` | 0.3.0 | Bảng `knowledge_review_log` (20 → 21 bảng), 5 cột mới trên `knowledge_entries`, hàm Knowledge 1.3 |
| 0012 | `20261219000100_wp1_2_stabilization.sql` | `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` | 0.3.1 | Thay thân hàm/view cùng chữ ký + hàm thuần mới; khoá advisory cấp lô cho bản chụp |
| 0013 | `20261221000100_knowledge_sync_v2.sql` | `e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` | 0.3.2 | 3 hàm mới: `pull_review_log`, `list_my_knowledge`, `delete_my_knowledge_by_filter` (chỉ `authenticated` EXECUTE) |
| 0014 | `20261221000200_srs_v2_early_review.sql` | `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9` | 0.3.3 | Thân `srs_replay` (SRS v2, ADR-0007) + `srs_algorithm_version = '2'` |
| 0015 | `20261222000100_g1_stabilization.sql` | `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` | 0.3.4 | Bản Codex (PO chọn): khoá xoá ↔ bản chụp, khử trùng `reviewId`, hồ sơ trước khi xoá |
| 0016 | `20261222000200_final_stabilization.sql` | `051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc` | 0.3.5 | Khoá `eos:user_data` xoá ↔ nạp (hết split-brain), chặn mức cô lập khác READ COMMITTED, mã lỗi đúng |
| 0017 | `20261222000300_final_remediation.sql` | `11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d` | **0.3.6** | Khoá theo loại cho `ingest_review_log` và `ingest_event_batch` (hết deadlock nạp ↔ nạp, G1-FINAL-F01) |

Mỗi file là một giao dịch, không chứa BEGIN/COMMIT top-level (công cụ tự kiểm). Test `phase6b_q2` Q2-1 kiểm bảy SHA này với file trong repo.

| Mục | Giá trị |
|---|---|
| Dự án | `english-os-dev` — ref `jtcpsngwjogwugbesmiu`, eu-west-1 (gắn cứng trong `central-db/scripts/remote.mjs`) |
| Trạng thái trước | 10 migration, DB 0.2.0, 20 bảng |
| Trạng thái sau | **17** dòng lịch sử + **17** dòng checksum; DB **0.3.6**; **21** bảng; `srs_algorithm_version = '2'`; `extension_recommended_version = ''` |
| Không thay đổi | Secret Edge Function, cấu hình Auth, consent, cron, `eos-api` v1 (0.1.0), extension đang cài (0.3.1), dữ liệu E7, giá trị cột 1.2 |
| Production | Không có. Kế hoạch này chỉ cho dev |

Client 0.3.1 và backend 0.1.0 tiếp tục chạy ở mọi trạng thái 10 … 17 (test local: `phase6b_q2` Q2-2, `EXT3b`). G1 không kéo theo deploy backend (**G2**)
hay phát hành extension 0.4.0 (**G3**). Thứ tự bắt buộc: DB 0.3.6 → backend 0.2.0 → extension 0.4.0.

## 1. Điều kiện trước khi bắt đầu

1. Nghiệm thu độc lập **cả bảy** migration ở §0 đạt và PO chấp nhận kết quả. Hiện trạng: 0011–0016 — Antigravity báo G1 Local Readiness GO
   (nhánh `antigravity/g1-final-requa`); **0017 — CHƯA nghiệm thu độc lập**. Kết quả của 0011–0016 không được dùng thay cho 0017. G1 chạy từ
   commit đã nghiệm thu chứa đúng bảy SHA-256 ở §0.
2. PO trả lời rõ: "Duyệt G1: áp 0011–0017 lên english-os-dev, SHA-256 theo §0 của kế hoạch tại commit `<sha>`".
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
      với remote, rồi **diễn tập chính 0011 … 0017** trên bản khôi phục (kiểm số migration = 17, `db_version` = 0.3.6, ảnh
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

**[RO]** chỉ đọc; **[GHI]** chỉ sau khi PO duyệt G1. Lệnh `remote.mjs` chạy với `NODE_USE_ENV_PROXY=1` trong `central-db/`.

| # | Bước | Lệnh / cách làm | Tiêu chí đạt |
|---|---|---|---|
| 0 | **[RO]** Xác nhận 0011–0017 chưa từng được áp | SQL Editor: `select version from supabase_migrations.schema_migrations order by version;` và `select count(*) from supabase_migrations.eos_migration_checksums where version in ('20261218000100', '20261219000100', '20261221000100', '20261221000200', '20261222000100', '20261222000200', '20261222000300');` | Đúng 10 dòng, dòng cuối `20261217000100`; count = 0. Có bất kỳ version nào của gói → **DỪNG** |
| 1 | **[RO]** Preflight | `node scripts/remote.mjs preflight` | Đúng ref/tên/region; checksum 10 migration cũ khớp; đúng **7** migration chờ áp với SHA ở §0; không file nào có lệnh điều khiển giao dịch |
| 2 | **[RO]** Verify trước | `node scripts/remote.mjs verify --stage post-5b` | 10/0.2.0; 20 bảng; RLS mọi bảng; anon không quyền; `eos_api` LOGIN + CONNECT, NOINHERIT, không đặc quyền, chỉ thành viên `authenticated`. Không đạt → **DỪNG**, không nới kiểm tra |
| 3 | **[RO]** Ảnh chụp toàn vẹn TRƯỚC | `central-db/scripts/sql/g1-integrity-snapshot.sql` trong SQL Editor, lưu JSON (§1.4.3) | Có JSON (chỉ số dòng + md5) |
| 3b | **[RO, máy PO]** Sao lưu + diễn tập khôi phục | §1.4 | `g1-restore-rehearsal.mjs` thoát 0: khôi phục khớp ảnh chụp; 0011 … 0017 áp được trên bản khôi phục; 17 migration; 0.3.6; ảnh trước = sau; parity 0 |
| 4 | **[RO]** Collation và mức cô lập | `select datcollate, datctype, datlocprovider from pg_database where datname = current_database();` · `select lower('ĐỊA CHỈ') = 'địa chỉ';` · `select current_setting('default_transaction_isolation');` | `true` và `read committed` (0016 từ chối mức khác). Khác → **DỪNG** |
| 5 | **[GHI]** Áp 0011 … 0017 | `node scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu` | 7 file, mỗi file một giao dịch, checksum ghi trong cùng giao dịch. Tách bước: thêm `--to <version>` rồi chạy lại không có `--to` |
| 6 | **[RO]** Verify sau | `node scripts/remote.mjs verify --stage post-5b`, rồi SQL Editor (truy vấn A, B bên dưới) | 17/17; 0.3.6; `srs_algorithm_version` = 2; 21 bảng; vai trò như bước 2; A: 5 dòng `anon=false, auth=true, definer=true`; B: `true, true` |
| 7 | **[RO]** Ảnh chụp toàn vẹn SAU | Như bước 3 | Giống hệt bước 3; `select count(*) from eos.knowledge_review_log` = 0 |
| 8 | **[RO]** Parity khoá | `central-db/scripts/sql/g1-parity-check.sql` | `mismatches = 0` |
| 9 | **[RO]** Kiểm backend hiện tại | `cd backend && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs check` rồi `… smoke` | `check` chấp nhận 17/0.3.6; smoke 5/5 với `eos-api` 0.1.0. Không deploy |
| 10 | **[RO]** Không đề xuất nâng cấp | `select value from eos.db_meta where key = 'extension_recommended_version';` | `''` |
| 11 | **Thu hồi PAT** | PO thu hồi trên Dashboard, xoá network secret `api.supabase.com`; chạy lại `preflight` | Management API trả **401** |
| 12 | Ghi nhật ký | `docs/phase6/WP1_G1_EXECUTION_LOG.md` (đầu ra bước 0–11, không secret, không dữ liệu học tập) | Commit + push lên nhánh PO chỉ định |

Truy vấn A (quyền các hàm mới/đổi):
```sql
select proname, prosecdef as definer, has_function_privilege('anon', oid, 'EXECUTE') as anon, has_function_privilege('authenticated', oid, 'EXECUTE') as auth
from pg_proc where pronamespace = 'eos'::regnamespace
  and proname in ('pull_review_log', 'list_my_knowledge', 'delete_my_knowledge_by_filter', 'ingest_review_log', 'ingest_event_batch');
```
Truy vấn B (0017 có hiệu lực — khoá đứng trước `begin_sync_batch`):
```sql
select strpos(prosrc, case proname when 'ingest_review_log' then 'eos:knowledge_cap:' else 'eos:snapshot:event:' end)
       between 1 and strpos(prosrc, 'eos.begin_sync_batch') as ok
from pg_proc where pronamespace = 'eos'::regnamespace and proname in ('ingest_review_log', 'ingest_event_batch');
```

`alter table eos.knowledge_entries` (0011) giữ khoá ACCESS EXCLUSIVE khi ghi lại bảng — với vài chục dòng trên dev là rất ngắn (chưa đo trên remote).

## 3. Dừng giữa chừng

Lỗi ở file thứ k → giao dịch của file đó rollback, các file sau không được gửi, DB ở trạng thái k−1 **hoàn chỉnh**. Mọi trạng thái dưới đây được
`remote.mjs verify` và `remote-deploy.mjs check` nhận diện; backend 0.1.0 + extension 0.3.1 vẫn chạy.

| Dừng ở | DB | Còn thiếu gì trên máy chủ | Xử lý |
|---|---|---|---|
| 11 | 0.3.0 | Lỗi đa thiết bị IDA-04; 3 hàm 0013 | Giữ tạm dừng đồng bộ; không G2 |
| 12 | 0.3.1 | 3 hàm 0013 (backend 0.2 sẽ trả 503 ở route tương ứng) | Như trên |
| 13 | 0.3.2 | SRS vẫn v1, lệch với extension 0.4.0 | Như trên; không G3 |
| 14 | 0.3.3 | Xoá ↔ nạp chưa khoá | Như trên |
| 15 | 0.3.4 | Split-brain INT-G1-R01 | Như trên |
| 16 | 0.3.5 | Deadlock nạp ↔ nạp (G1-FINAL-F01): lô bị 40P01 → 503, client gửi lại; không mất dữ liệu | Như trên; không G2 cho tới khi đạt 17/0.3.6 |

Ở mọi trạng thái trung gian: không sửa lịch sử, không reset, ghi nhật ký, báo PO. Khi nguyên nhân đã rõ, chạy lại `apply` (chỉ áp file còn thiếu).

**Dừng ngay, không thử lại:** bước 0 thấy version của gói; checksum/SHA lệch; số migration chờ áp khác 7; có lô đồng bộ trong lúc sao lưu mà không
làm lại được (§1.5.2); chưa có bản sao lưu hoặc diễn tập 3b không đạt; collation/mức cô lập sai; verify vai trò, ảnh chụp, parity hay smoke không
đạt; PAT trả 401/403 bất ngờ.

## 4. Phục hồi

**Chỉ phục hồi tiến.** Không reset, không drop schema, không xoá dòng lịch sử, không sửa file đã áp. Migration sửa tiếp theo có số **0018**.

| Tình huống | Xử lý |
|---|---|
| `apply` lỗi ở file bất kỳ của gói | Theo bảng §3. Không có gì phải dọn |
| Áp xong nhưng verify/parity không đạt | Backend 0.1.0/extension 0.3.1 vẫn dùng được (phép chiếu 1.2). Viết migration tiến 0018, test local, xin phê duyệt riêng |
| Cần tắt tính năng 1.3 trên máy chủ | 0018 đổi `sync_status.capabilities.knowledgeSchema` về `'1.2.0'` |
| Phát hiện mất/lệch dữ liệu 1.2 | Dừng mọi ghi (tạm dừng extension), so với dump §1.4, lập kế hoạch khôi phục riêng (nạp dump vào remote là ghi phá huỷ → phê duyệt riêng) |
| Muốn quay SRS về v1 | 0018 khôi phục thân `srs_replay` của 0011 và `srs_algorithm_version = '1'`; extension phải đổi đồng thời (ADR-0007 §5) |
| Khoá của 0017 gây chờ quá lâu | 0018 khôi phục thân hai hàm của 0007/0011. Không khuyến nghị: deadlock quay lại |
| Muốn gỡ hẳn gói | Không khuyến nghị; phá huỷ dữ liệu 1.3 → phê duyệt riêng |

## 5. Sau G1 (ngoài phạm vi phê duyệt này)

- Backend 0.2 (WP4) và deploy của nó (**G2**) cần phê duyệt riêng; `remote-deploy.mjs check` phải xanh với **17/0.3.6** (công cụ cũng nhận 11–16 để không chặn chẩn đoán, và ghi rõ "chưa đủ G1"; quy trình thì không cho G2 ở trạng thái đó — §3). Extension 0.4.0 chỉ phát hành sau backend 0.2 (`WP1_COMPATIBILITY_MATRIX.md` §4).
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
| O5 | Deploy lại `eos-api` có sửa WP1.2 | Đưa IDA-05-003/004/005 + `serverTime` + TLS lên cloud | `remote-deploy.mjs check` → `deploy --confirm <ref>` (phê duyệt riêng, thường cùng WP4) | `check` đạt với DB 0.3.6; smoke đạt; `/v1/me` có `serverTime` |

## 7. Diễn tập đã chạy (chỉ local, dữ liệu tổng hợp) và lịch sử gói

- 10 → 11 → … → 17 từng bước có dữ liệu; ở **mỗi** bước: lỗi giả lập cuối file → rollback về đúng trạng thái trước, verify đạt, rồi áp tiếp:
  `central-db/tests/node/phase6b_q2.test.js` Q2-2/Q2-3.
- Sao lưu/khôi phục + diễn tập gói trên bản khôi phục: `central-db/tests/node/g1_restore_rehearsal.test.js` G1R-1…3.
- Khoá xoá ↔ nạp: `final_stabilization.test.js` FS-0…FS-18. Khoá nạp ↔ nạp: `final_remediation.test.js` FR-1…FR-9.

| Thời điểm | Gói đề xuất | DB cuối |
|---|---|---|
| WP1.2 (2026-12-19) | 0011–0012 | 0.3.1 |
| WP4, PO Q2 (2026-12-20) | 0011–0013 | 0.3.2 |
| ADR-0007 (2026-12-21) | 0011–0014 | 0.3.3 |
| G1 Stabilization (2026-12-22) | 0011–0015 | 0.3.4 |
| Final Stabilization (2026-12-22) | 0011–0016 | 0.3.5 |
| **Final Remediation (2026-12-22) — hiện hành** | **0011–0017** | **0.3.6** |
