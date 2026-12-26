# G1-A — phiếu chạy cho PO

PO duyệt G1-A ngày 2026-12-26. Commit dùng để chạy: `66c2f826518690382f176438127562659bbc1bc1`.

Lệnh lấy từ runbook `docs/phase6/WP1_G1_MIGRATION_PLAN.md` §1, đã điền sẵn commit. Không bước nào ghi vào bảng dữ liệu của `english-os-dev`. Bước 1 có thể cần bật lại dự án nếu đang tạm dừng.

**Cách chạy:** mở Windows PowerShell thường, dán từng khối, xong khối này mới sang khối kia. Khối nào báo lỗi thì dừng và gửi thông báo lỗi cho Claude. **Không gửi mật khẩu, chuỗi kết nối hay file sao lưu vào chat.**

## 1. Dashboard (2 phút)

- [ ] `english-os-dev` đang hoạt động. Nếu thấy Paused, bấm Restore và chờ xong.
- [ ] Project Settings → Data API → Exposed schemas: **không** có `eos`. Có thì dừng.

## 2. Chuẩn bị máy

Cần Git, Node.js 20 trở lên và Docker Desktop đang chạy.

```powershell
git --version; node --version; docker info --format '{{.ServerVersion}}'
```

Tạo database thử trên máy. Nếu báo tên `eosdb` đã tồn tại thì bỏ qua lỗi đó.

```powershell
docker run -d --name eosdb -p 127.0.0.1:54322:5432 -e POSTGRES_PASSWORD=postgres supabase/postgres:17.12.0.006
```

```powershell
docker start eosdb
```

Chờ 30 giây. Lệnh sau phải in `accepting connections`.

```powershell
docker exec eosdb pg_isready -U postgres
```

## 3. Lấy đúng gói

```powershell
git clone -c core.autocrlf=false -b feature/g1-readiness-preparation https://github.com/khanh3m/english-os.git english-os-g1
```

```powershell
Set-Location english-os-g1
```

```powershell
git checkout --detach 66c2f826518690382f176438127562659bbc1bc1
```

Lệnh sau phải **không in gì**.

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

- [ ] Dòng cuối là `Đúng gói G1: 7/7 SHA-256 khớp`.

## 4. Tạm dừng đồng bộ và kiểm (SQL Editor)

- [ ] Trên mọi thiết bị: LAC Copilot → Tài khoản & đồng bộ → Tạm dừng, hoặc đóng Chrome. **Giữ tạm dừng tới khi xong G1-B.**

Chạy từng truy vấn, ghi kết quả vào bảng ở cuối.

```sql
select version from supabase_migrations.schema_migrations order by version;
```

```sql
select datcollate, datctype, datlocprovider from pg_database where datname = current_database();
```

```sql
select lower('ĐỊA CHỈ') = 'địa chỉ';
```

```sql
select current_setting('TimeZone'), current_setting('DateStyle');
```

```sql
select current_setting('default_transaction_isolation');
```

```sql
select count(*), max(received_at) from eos.sync_batches;
```

## 5. Sao lưu

```powershell
New-Item -ItemType Directory -Force backups
```

```powershell
icacls backups /inheritance:r /grant:r "${env:USERDOMAIN}\${env:USERNAME}:(OI)(CI)F"
```

Dashboard → **Connect** → **Session pooler** (cổng 5432): lấy tên máy chủ, thay vào `<host-session-pooler>`. Mật khẩu database nhập khi được hỏi, không viết vào lệnh. Quên mật khẩu thì dừng và báo Claude, chưa đặt lại.

```powershell
docker exec -it eosdb pg_dump "postgresql://postgres.jtcpsngwjogwugbesmiu@<host-session-pooler>:5432/postgres?sslmode=require" -W --data-only --schema=eos --no-owner -f /tmp/eos_data_truoc_g1.sql
```

```powershell
docker cp eosdb:/tmp/eos_data_truoc_g1.sql backups\eos_data_truoc_g1.sql
```

```powershell
docker exec eosdb rm /tmp/eos_data_truoc_g1.sql
```

Ảnh chụp 1: chạy nội dung [`g1-integrity-snapshot.sql`](https://github.com/khanh3m/english-os/blob/66c2f826518690382f176438127562659bbc1bc1/central-db/scripts/sql/g1-integrity-snapshot.sql) trong SQL Editor, sao chép ô `g1_snapshot`, rồi chạy:

```powershell
Get-Clipboard | Set-Content -Encoding UTF8 backups\snapshot_truoc_g1.json
```

Ảnh chụp 2: chạy nội dung [`g1-integrity-supplement.sql`](https://github.com/khanh3m/english-os/blob/66c2f826518690382f176438127562659bbc1bc1/central-db/scripts/sql/g1-integrity-supplement.sql), sao chép ô `g1_supplement`, rồi chạy:

```powershell
Get-Clipboard | Set-Content -Encoding UTF8 backups\supplement_truoc_g1.json
```

Chạy lại truy vấn `eos.sync_batches` ở mục 4.

- [ ] Kết quả giống lần đầu. Khác thì làm lại từ mục 4.

## 6. Diễn tập khôi phục (chỉ trên máy bạn)

```powershell
node scripts\g1-restore-rehearsal.mjs --dump backups\eos_data_truoc_g1.sql --snapshot backups\snapshot_truoc_g1.json --supplement backups\supplement_truoc_g1.json
```

```powershell
$LASTEXITCODE
```

- [ ] In `0`, và JSON có cả `"ok": true` lẫn `"comparedWithRemote": true`. Màn hình trống là **chưa đạt**.

## 7. Gửi lại cho Claude

Sao chép bảng này đã điền, kèm phần `checks` ở mục 6. Không gửi các file trong `backups`.

| Mục | Phải là | Kết quả |
|---|---|---|
| Trạng thái dự án | ACTIVE | |
| `eos` trong Exposed schemas | Không | |
| Kiểm gói | 7/7 | |
| Lịch sử migration | 10 dòng, cuối `20261217000100` | |
| Collation | Ghi lại | |
| Tiếng Việt | `true` | |
| Múi giờ, DateStyle | `UTC`, `ISO, MDY` | |
| Mức cô lập | `read committed` | |
| Mốc lô lần 1 và lần 2 | Giống nhau | |
| Diễn tập | mã 0, `ok`, `comparedWithRemote` | |

Đạt đủ mới sang G1-B, và G1-B cần câu duyệt riêng.
