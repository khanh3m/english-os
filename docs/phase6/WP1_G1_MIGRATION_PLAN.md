# Kế hoạch G1 — áp migration 0011 … 0017 lên Supabase dev `english-os-dev`

> **BẢN CHUẨN BỊ — CHỜ PO DUYỆT THỰC THI. G1 REMOTE CHƯA CHẠY.** Cập nhật 2026-12-26. Gói: **0011 … 0017** (7 file, DB **0.3.6**).
> Không bước nào dưới đây đã chạy trên Supabase; không có PAT; không deploy.
>
> Nghiệm thu: Antigravity đã nghiệm thu độc lập **ở local** migration 0017 và cả gói 0011–0017 tại `819adc6` (báo cáo `5da0be1`, kết luận
> **CONDITIONAL GO**). Codex đã nghiệm thu ứng dụng tại `819adc6`: **PASS local** (`c4f5fe3`). Runbook tại `2521829`: Antigravity rà lại (`f3d4939`),
> **G1-A READY, G1-B NOT READY YET**, kèm 4 finding OPS-F01…F04. Developer đã sửa cả bốn ở bản này; phần sửa **chưa** được rà độc lập.
>
> Đây là runbook **duy nhất** đang hiệu lực. Bản trước: `819adc6`. Số liệu trong các báo cáo WP cũ là ảnh chụp tại thời điểm đó, không phải
> hướng dẫn vận hành.

**G1 chia làm hai lần duyệt (D1):**

| Lần | Bước | Ai làm | Ghi vào dev? | PAT |
|---|---|---|---|---|
| **G1-A** Kiểm tra, sao lưu, diễn tập khôi phục | A0–A6 (§1) | PO, trên máy Windows và Dashboard | Không | Không cần |
| **G1-B** Migration remote | 0–12 (§2) | Claude chạy, PO xác nhận | **Có, chỉ ở bước 5** | Cần, tạo sau khi duyệt G1-B |

Không được duyệt G1-B khi G1-A chưa đạt đủ.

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
hay phát hành extension 0.4.0 (**R1**). Thứ tự bắt buộc: DB 0.3.6 → backend 0.2.0 → extension 0.4.0.

**Tên các cổng (D3):** **G1** = migration DB; **G2** = deploy `eos-api` 0.2.0; **G3** = cho phép đưa **dữ liệu tổng hợp** của WP7 lên dev;
**R1** = phát hành extension 0.4.0. Tài liệu cũ gọi R1 là "G3" thì hiểu theo bảng này.

**Commit dùng để chạy.** Bảy migration, `remote.mjs` và hai truy vấn SQL cũ **giống từng byte** với `819adc6` đã nghiệm thu; nhánh
`feature/g1-readiness-preparation` chỉ thêm công cụ kiểm gói, truy vấn bổ sung và tài liệu. PO ghi SHA đầy đủ của commit bàn giao vào câu duyệt.

## 1. G1-A — kiểm tra, sao lưu, diễn tập khôi phục (PO làm, không ghi vào dev)

**Câu duyệt:** "Duyệt G1-A: kiểm tra, sao lưu và diễn tập khôi phục english-os-dev tại commit `<sha>`".

Bản sao lưu chứa 1 bài luyện E7 thật. Chỉ để trên máy PO: không gửi vào chat, không đưa vào phiên Claude, không commit.

Lệnh dưới đây dành cho **Windows PowerShell 5.1** (cửa sổ PowerShell thường, không dùng ISE). Chạy **từng khối một**; khối nào báo lỗi thì dừng.
Đã kiểm cú pháp 5.1 bằng PSScriptAnalyzer và chạy thử luồng này ở local với dữ liệu tổng hợp; **chưa chạy trên máy Windows của PO**.
macOS/Linux: đổi `npm.cmd` thành `npm`, thay khối `icacls` bằng `chmod 700 backups`.

### A0. Dự án phải đang hoạt động (RB-05)

Dashboard Supabase → `english-os-dev`. Gói Free tự tạm dừng sau khoảng 1 tuần không hoạt động; lần dùng cuối có ghi là 2026-12-17, nên **nhiều khả năng
đang tạm dừng**. Nếu thấy "Paused", bấm Restore/Resume và chờ trạng thái hoạt động bình thường. PO xác nhận bằng ảnh màn hình trạng thái hoặc ghi "ACTIVE" vào phiếu.
Không khôi phục được → **DỪNG**.

### A1. Chuẩn bị máy (RB-06)

| Cần có | Kiểm | Đạt khi |
|---|---|---|
| Git | `git --version` | Có phiên bản |
| Node ≥ 20 | `node --version` | `v20` trở lên |
| Docker Desktop đang chạy | `docker info --format '{{.ServerVersion}}'` | In phiên bản, không báo lỗi |
| Trống khoảng 5 GB ổ đĩa (ước lượng) | — | — |

Tạo container `eosdb` nếu chưa có:

```powershell
docker run -d --name eosdb -p 127.0.0.1:54322:5432 -e POSTGRES_PASSWORD=postgres supabase/postgres:17.12.0.006
```

Đã có từ trước thì chỉ cần khởi động (chạy lệnh này trong cả hai trường hợp đều được):

```powershell
docker start eosdb
```

Chờ khoảng 30 giây, lệnh sau phải in `accepting connections`:

```powershell
docker exec eosdb pg_isready -U postgres
```

### A2. Lấy đúng gói và kiểm đủ 7 SHA-256 (RB-04)

Lấy mã vào **thư mục mới**. `core.autocrlf=false` giữ xuống dòng LF; nếu Git đổi sang CRLF thì diễn tập sẽ chạy trên file khác bản sẽ áp.

```powershell
git clone -c core.autocrlf=false -b feature/g1-readiness-preparation https://github.com/khanh3m/english-os.git english-os-g1
```
```powershell
Set-Location english-os-g1
```
```powershell
git checkout --detach <sha trong câu duyệt>
```

Lệnh sau phải **không in gì** (mã sẽ áp giống bản Antigravity đã nghiệm thu):

```powershell
git diff --stat 819adc618377b14611c02032de1e130215ec4ac3 HEAD -- central-db/supabase central-db/scripts/remote.mjs central-db/scripts/sql/g1-integrity-snapshot.sql central-db/scripts/sql/g1-parity-check.sql
```
```powershell
Set-Location central-db
```
```powershell
npm.cmd ci
```
```powershell
node scripts\g1-verify-package.mjs
```

Phải thấy `Đúng gói G1: 7/7 SHA-256 khớp`. Công cụ diễn tập ở A5 cũng tự kiểm và từ chối chạy nếu sai. Kiểm chéo không phụ thuộc công cụ của dự án, so với bảng §0:

```powershell
Get-ChildItem supabase\migrations\*.sql | Sort-Object Name | Select-Object -Last 7 | Get-FileHash -Algorithm SHA256 | Format-List Hash, Path
```

### A3. Tạm dừng đồng bộ và kiểm trên Dashboard

1. Tạm dừng đồng bộ trên **mọi thiết bị** (extension → Tài khoản & đồng bộ → Tạm dừng, hoặc đóng Chrome). Dữ liệu mới vẫn ghi cục bộ và gửi sau. Giữ tạm dừng tới hết bước 11.
2. SQL Editor, chạy lần lượt (đều chỉ đọc):

| Kiểm | Truy vấn | Đạt khi |
|---|---|---|
| Lịch sử | `select version from supabase_migrations.schema_migrations order by version;` | Đúng 10 dòng, dòng cuối `20261217000100` |
| Collation | `select datcollate, datctype, datlocprovider from pg_database where datname = current_database();` | Ghi lại |
| Tiếng Việt | `select lower('ĐỊA CHỈ') = 'địa chỉ';` | `true` |
| Cách in ngày giờ | `select current_setting('TimeZone'), current_setting('DateStyle');` | `UTC`, `ISO, MDY`. Khác → **DỪNG** và báo Claude: ảnh chụp bổ sung sẽ lệch dù dữ liệu đúng |
| Mức cô lập | `select current_setting('default_transaction_isolation');` | `read committed` |
| Mốc lô **trước** | `select count(*), max(received_at) from eos.sync_batches;` | Ghi lại |

3. **Exposed schemas (RB-07):** Dashboard → Project Settings → Data API → *Exposed schemas* (tên menu có thể khác). PO xác nhận `eos` **không** có trong danh sách.
   Phải làm tay vì `remote.mjs verify` vẫn thoát mã 0 khi PAT không đọc được mục này. Có `eos` → **DỪNG**.

### A4. Sao lưu và ảnh chụp

Lấy chuỗi kết nối **Session pooler** (cổng 5432) ở nút **Connect**. Mật khẩu database do PO giữ, nhập khi được hỏi, không ghi vào lệnh hay file.

```powershell
New-Item -ItemType Directory -Force backups
```

Chỉ tài khoản Windows hiện tại đọc được thư mục này:

```powershell
icacls backups /inheritance:r /grant:r "${env:USERDOMAIN}\${env:USERNAME}:(OI)(CI)F"
```
```powershell
docker exec -it eosdb pg_dump "postgresql://postgres.jtcpsngwjogwugbesmiu@<host-session-pooler>:5432/postgres?sslmode=require" -W --data-only --schema=eos --no-owner -f /tmp/eos_data_truoc_g1.sql
```
```powershell
docker cp eosdb:/tmp/eos_data_truoc_g1.sql backups\eos_data_truoc_g1.sql
```
```powershell
docker exec eosdb rm /tmp/eos_data_truoc_g1.sql
```

Tiếp theo, trong SQL Editor (giữ nguyên `Set-Content -Encoding UTF8`, không thay bằng `>`):

1. Chạy nội dung `central-db\scripts\sql\g1-integrity-snapshot.sql`, sao chép ô `g1_snapshot`, rồi:
   ```powershell
   Get-Clipboard | Set-Content -Encoding UTF8 backups\snapshot_truoc_g1.json
   ```
2. Chạy nội dung `central-db\scripts\sql\g1-integrity-supplement.sql`, sao chép ô `g1_supplement`, rồi:
   ```powershell
   Get-Clipboard | Set-Content -Encoding UTF8 backups\supplement_truoc_g1.json
   ```
3. Chạy lại truy vấn mốc lô ở A3. Kết quả phải **giống** lần trước. Khác nghĩa là có lô vừa được ghi: làm lại từ A3.

**Phạm vi và giới hạn của ảnh chụp (RB-08).** Cả hai chỉ trả số dòng và md5, không trả nội dung học.

| Nhóm | Cách so |
|---|---|
| `knowledge_entries` | md5 các cột 1.2 (ảnh chụp chính). Năm cột mới của 0011 không được so |
| 16 bảng dữ liệu, thiết bị, lô, biên nhận, bia mộ, đồng ý | md5 **toàn bộ** nội dung (ảnh chụp bổ sung) |
| `change_counters` | Không so. 0011 chuyển mục thành thạo ≥ 4 từ "mới" sang "đang ôn", nên bộ đếm tăng **có chủ đích** |
| `db_meta`, `api_rate_counters` | Không so: đổi có chủ đích, hoặc bộ đếm tạm |
| `auth.users`, secret, cấu hình | Ngoài phạm vi; migration không chạm tới |

Ảnh chụp chỉ chứng minh dữ liệu **không đổi**, không chứng minh dữ liệu trước đó đúng. md5 dùng để phát hiện lệch, không chống giả mạo.

### A5. Diễn tập khôi phục

```powershell
node scripts\g1-restore-rehearsal.mjs --dump backups\eos_data_truoc_g1.sql --snapshot backups\snapshot_truoc_g1.json --supplement backups\supplement_truoc_g1.json
```
```powershell
$LASTEXITCODE
```

Phải là `0` **và** màn hình in JSON có `"ok": true`, `"comparedWithRemote": true`. Màn hình trống mà mã là 0 thì coi như **chưa đạt** (OPS-F02).

Thiếu một trong hai ảnh chụp thì công cụ từ chối chạy (OPS-F01). Công cụ kiểm SHA-256 cả 17 file, tạo DB dùng-một-lần `eos_restore_rehearsal` (từ chối nếu đã tồn tại), áp 10 migration đã phát hành, nạp dump, so với ảnh chụp
remote (ảnh chụp chính và nội dung 16 bảng còn lại), áp **chính 0011 … 0017**, rồi kiểm 17 migration, `db_version` 0.3.6, ảnh chụp trước = sau, 16 bảng còn lại không đổi, parity = 0. Xong thì xoá DB.

### A6. Kết quả G1-A

PO gửi Claude phần `checks` in ra màn hình (chỉ số dòng và md5) và phiếu A0–A5. **Không gửi file dump.**

**Dừng, không sang G1-B, nếu** bất kỳ mục nào không đạt. Nếu giữa G1-A và G1-B có dữ liệu mới, bước 3 của §2 sẽ phát hiện và phải làm lại A3–A5.

### Quy tắc giữ file sao lưu

- Chỉ ở máy PO, trong `central-db/backups/` (đã `.gitignore`) hoặc ổ mã hoá (BitLocker). Không để trong thư mục đồng bộ đám mây (Drive/Dropbox/OneDrive).
- Giữ lâu: nén có mật khẩu (7-Zip AES-256), mật khẩu do PO giữ.
- Thời hạn đề xuất: **30 ngày** sau G1 đạt, rồi xoá file và bản nén.
- Bản sao lưu của Supabase (nếu gói có) chỉ là lớp dự phòng thứ hai, không thay A4–A5.

**Phạm vi dữ liệu phục hồi được.** Bản dump `--data-only --schema=eos` phục hồi được: mọi bảng `eos` (hồ sơ, thiết bị, đồng ý,
phiên, event, kết quả, ghi chú, câu cần ôn, kiến thức, lô/biên nhận, bia mộ, yêu cầu quyền riêng tư) tại thời điểm dump.
**Không** gồm: `auth.users` (do Supabase quản lý, migration không chạm tới — phục hồi `eos.profiles` cần người dùng Auth còn tồn
tại), `supabase_migrations` (lịch sử/checksum), secret Edge Function, cấu hình Auth, dữ liệu ghi **sau** dump. Dữ liệu ghi sau dump
vẫn còn trên thiết bị (extension không xoá dữ liệu cục bộ khi đồng bộ) nhưng việc gửi lại sau một lần phục hồi phá huỷ cần kế
hoạch riêng. Nạp dump trở lại remote là thao tác ghi phá huỷ → **phê duyệt riêng**, không thuộc G1.

## 2. Các bước G1-B — migration remote

**Điều kiện bắt đầu:** G1-A đạt đủ; QA của Codex cho nền `819adc6` không có finding chặn (đã đạt: `c4f5fe3`); PO nhắn đúng câu:
"Duyệt G1-B: áp 0011–0017 lên english-os-dev, SHA-256 theo §0 của kế hoạch tại commit `<sha>`".

**PAT — chỉ tạo sau câu duyệt trên:**

- Dashboard → Account → Access Tokens. Chỉ cho dự án `english-os-dev`, hạn ngắn nhất đủ dùng. Quyền: **Project đọc; Database đọc và ghi**. Không cấp quyền khác (RB-01).
  Nếu Dashboard không có tuỳ chọn phạm vi hay thời hạn, PAT vẫn phải thu hồi ngay ở bước 11.
- Nhập qua **biểu mẫu network secret** cho host `api.supabase.com` do Claude mở. Claude không thấy giá trị. **Không** dán vào chat, `.env` hay commit.
- PAT hết hạn, thiếu quyền hoặc trả 401/403 giữa chừng: dừng và báo PO.

**[RO]** chỉ đọc; **[GHI]** ghi vào dev. Claude chạy `remote.mjs` trong `central-db/` trên phiên cloud (Linux) với `NODE_USE_ENV_PROXY=1`. SQL Editor do PO chạy.


| # | Bước | Lệnh / cách làm | Tiêu chí đạt |
|---|---|---|---|
| 0a | **[RO]** Đúng gói | `git rev-parse HEAD` và `node scripts/g1-verify-package.mjs` | HEAD = `<sha>` trong câu duyệt; 7/7 SHA-256 |
| 0 | **[RO]** Xác nhận 0011–0017 chưa từng được áp | SQL Editor: `select version from supabase_migrations.schema_migrations order by version;` và `select count(*) from supabase_migrations.eos_migration_checksums where version in ('20261218000100', '20261219000100', '20261221000100', '20261221000200', '20261222000100', '20261222000200', '20261222000300');` | Đúng 10 dòng, dòng cuối `20261217000100`; count = 0. Có bất kỳ version nào của gói → **DỪNG** |
| 1 | **[RO]** Preflight | `node scripts/remote.mjs preflight` | Đúng ref/tên/region; checksum 10 migration cũ khớp; đúng **7** migration chờ áp với SHA ở §0; không file nào có lệnh điều khiển giao dịch |
| 2 | **[RO]** Verify trước | `node scripts/remote.mjs verify --stage post-5b` | 10/0.2.0; 20 bảng; RLS mọi bảng; anon không quyền; `eos_api` LOGIN + CONNECT, NOINHERIT, không đặc quyền, chỉ thành viên `authenticated`. Không đạt → **DỪNG**, không nới kiểm tra |
| 3 | **[RO]** Dữ liệu chưa đổi từ G1-A | Chạy lại hai ảnh chụp và truy vấn mốc lô của A3–A4 | Giống hệt G1-A. Khác → làm lại A3–A5 |
| 4 | **Điểm xác nhận** | Claude báo PO kết quả 0a–3, PO kiểm Exposed schemas còn đúng như A3 | PO trả lời "tiếp tục áp migration". Chưa có câu này thì không sang bước 5 |
| 5 | **[GHI]** Áp 0011 … 0017 | `node scripts/remote.mjs apply --confirm jtcpsngwjogwugbesmiu` | 7 file, mỗi file một giao dịch, checksum ghi trong cùng giao dịch. Tách bước: thêm `--to <version>` rồi chạy lại không có `--to` |
| 6 | **[RO]** Verify sau | `node scripts/remote.mjs verify --stage post-5b`, rồi SQL Editor (truy vấn A, B bên dưới). **PO mở lại Exposed schemas** (RB-07): `verify` thoát 0 không thay được bước này | 17/17; 0.3.6; `srs_algorithm_version` = 2; 21 bảng; vai trò như bước 2; A: 5 dòng `anon=false, auth=true, definer=true`; B: `true, true`; `eos` không có trong Exposed schemas |
| 7 | **[RO]** Ảnh chụp toàn vẹn SAU | Hai truy vấn ảnh chụp như bước 3 | Cả hai giống hệt bước 3; `select count(*) from eos.knowledge_review_log` = 0 |
| 8 | **[RO]** Parity khoá | `central-db/scripts/sql/g1-parity-check.sql` | `mismatches = 0` |
| 9 | **[RO]** Smoke backend hiện tại (RB-01) | Từ `central-db/`: `cd ../backend && npm ci && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke` | 5/5 với `eos-api` 0.1.0 trên DB 17/0.3.6. Lệnh này không dùng PAT. **Không** chạy `check` ở G1: nó cần thêm quyền đọc secret, Auth, Data API và thuộc G2 |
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
| 13 | 0.3.2 | SRS vẫn v1, lệch với extension 0.4.0 | Như trên; không R1 |
| 14 | 0.3.3 | Xoá ↔ nạp chưa khoá | Như trên |
| 15 | 0.3.4 | Split-brain INT-G1-R01 | Như trên |
| 16 | 0.3.5 | Deadlock nạp ↔ nạp (G1-FINAL-F01): lô bị 40P01 → 503, client gửi lại; không mất dữ liệu | Như trên; không G2 cho tới khi đạt 17/0.3.6 |

Ở mọi trạng thái trung gian: không sửa lịch sử, không reset, ghi nhật ký, báo PO. Khi nguyên nhân đã rõ, chạy lại `apply` (chỉ áp file còn thiếu).

**Dừng ngay, không thử lại:** bước 0 thấy version của gói; checksum/SHA lệch; số migration chờ áp khác 7; có lô đồng bộ trong lúc sao lưu mà không
làm lại được (A4); G1-A chưa đạt đủ; SHA hoặc CRLF sai ở A2/0a; `eos` có trong Exposed schemas; dự án không hoạt động; collation/mức cô lập sai; verify vai trò, ảnh chụp, parity hay smoke không
đạt; PAT trả 401/403 bất ngờ.

## 4. Phục hồi

**Chỉ phục hồi tiến.** Không reset, không drop schema, không xoá dòng lịch sử, không sửa file đã áp. Migration sửa tiếp theo có số **0018**.

| Tình huống | Xử lý |
|---|---|
| `apply` lỗi ở file bất kỳ của gói | Theo bảng §3. Không có gì phải dọn |
| Áp xong nhưng verify/parity không đạt | Backend 0.1.0/extension 0.3.1 vẫn dùng được (phép chiếu 1.2). Viết migration tiến 0018, test local, xin phê duyệt riêng |
| Cần tắt tính năng 1.3 trên máy chủ | 0018 đổi `sync_status.capabilities.knowledgeSchema` về `'1.2.0'` |
| Phát hiện mất/lệch dữ liệu 1.2 | Dừng mọi ghi (tạm dừng extension), so với dump A4, lập kế hoạch khôi phục riêng (nạp dump vào remote là ghi phá huỷ → phê duyệt riêng) |
| Muốn quay SRS về v1 | 0018 khôi phục thân `srs_replay` của 0011 và `srs_algorithm_version = '1'`; extension phải đổi đồng thời (ADR-0007 §5) |
| Khoá của 0017 gây chờ quá lâu | 0018 khôi phục thân hai hàm của 0007/0011. Không khuyến nghị: deadlock quay lại |
| Muốn gỡ hẳn gói | Không khuyến nghị; phá huỷ dữ liệu 1.3 → phê duyệt riêng |

## 5. Sau G1 (ngoài phạm vi phê duyệt này)

- Backend 0.2 (WP4) và deploy của nó (**G2**) cần phê duyệt riêng; `remote-deploy.mjs check` phải xanh với **17/0.3.6** (công cụ cũng nhận 11–16 để không chặn chẩn đoán, và ghi rõ "chưa đủ G1"; quy trình thì không cho G2 ở trạng thái đó — §3). Extension 0.4.0 chỉ phát hành (**R1**, `RELEASE_0_4_0_PLAN.md`) sau backend 0.2 và WP7 (`WP1_COMPATIBILITY_MATRIX.md` §4).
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
- Antigravity tự diễn tập độc lập ở local: cài mới, 10 → 17, 16 → 17, lỗi giữa chừng, sao lưu/khôi phục (`5da0be1`, `G1_0017_BENCHMARK_AND_REHEARSAL.md` §4).
- Kiểm gói trên cây checkout kiểu Windows (`core.autocrlf=true`): `central-db/tests/node/g1_package.test.js` PK-1…4.

| Thời điểm | Gói đề xuất | DB cuối |
|---|---|---|
| WP1.2 (2026-12-19) | 0011–0012 | 0.3.1 |
| WP4, PO Q2 (2026-12-20) | 0011–0013 | 0.3.2 |
| ADR-0007 (2026-12-21) | 0011–0014 | 0.3.3 |
| G1 Stabilization (2026-12-22) | 0011–0015 | 0.3.4 |
| Final Stabilization (2026-12-22) | 0011–0016 | 0.3.5 |
| **Final Remediation (2026-12-22) — hiện hành** | **0011–0017** | **0.3.6** |

2026-12-26: gói **không đổi**; chỉ đổi quy trình (G1-A/G1-B, RB-01…RB-08). Đối chiếu: `G1_RUNBOOK_CLOSURE_MATRIX.md`.
