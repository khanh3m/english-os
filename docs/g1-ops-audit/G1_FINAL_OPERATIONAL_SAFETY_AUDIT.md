# ENGLISH OS — G1 Final Operational Safety Audit

- **Vai trò:** Antigravity — Independent Deep Auditor
- **Repository:** `khanh3m/english-os`
- **Checkpoint kiểm toán:** `25218294595e3f32f211eb1062f22a3e3138d645` (`feature/g1-readiness-preparation`)
- **Nhánh QA độc lập:** `antigravity/g1-operational-safety-audit`
- **Nền đã nghiệm thu trước đó:**
  - Migration `0017` & gói `0011–0017` (`819adc6`): Antigravity PASS local / G1 Conditional GO (`5da0be1`)
  - Ứng dụng, backend (`55P03` / `G1-FINAL-F02`), E2E (`819adc6`): Codex PASS local (`c4f5fe3`)
- **Ngày hoàn thành:** 2026-12-26 (UTC)
- **Phạm vi & giới hạn:** Chỉ kiểm toán cục bộ trên PostgreSQL 17.12 (`supabase/postgres:17.12.0.006`) và dữ liệu tổng hợp 100%. Không lặp lại kiểm toán migration `0017` (do checksum `0001–0017` không đổi). Không truy cập Supabase remote, không yêu cầu PAT, không chạy migration remote, không sửa mã nguồn production hay runbook.

---

## 1. Kết luận tách biệt (Executive Verdict)

| Hạng mục | Kết luận | Tóm tắt căn cứ |
|---|---|---|
| **G1-A** (A0–A6: kiểm tra, sao lưu, diễn tập khôi phục trên máy PO — chỉ đọc remote, chưa cần PAT) | **READY** *(kèm 2 lưu ý thao tác an toàn nhẹ)* | Toàn bộ `0001–0017` không đổi byte nào; `RB-01…RB-08` đã được xử lý thực chất trong runbook và công cụ; 20/20 khối lệnh PowerShell 5.1 sạch lỗi cú pháp; `g1-integrity-supplement.sql` phủ đủ 16/16 bảng còn lại (20/20 bảng ở `0010`, 21/21 ở `0017`, phát hiện 16/16 biến đổi). Hai điểm `OPS-F01`/`OPS-F02` không gây rủi ro ghi/mất dữ liệu cho G1-A (chỉ đọc) và có thể phòng ngừa ngay khi chạy A5/A6. |
| **G1-B** (0–12: áp migration `0011–0017` lên `english-os-dev`) | **NOT READY YET** *(chờ G1-A đạt + khuyến nghị vá nhẹ 3 mục vận hành trước khi chạy)* | **Điều kiện bắt buộc còn thiếu:** (1) G1-A phải hoàn tất 100% (`ACTIVE_HEALTHY`, `Exposed schemas` không có `eos`, dump thật đã diễn tập khôi phục đạt); (2) Khuyến nghị xử lý `OPS-F01` (so `--supplement` trong `g1-restore-rehearsal.mjs`), `OPS-F02` (chống silent exit-0 khi đường dẫn alias/khác hoa-thường trên Windows), `OPS-F03` (sửa đường dẫn `cd ../backend && npm ci` ở Bước 9) — đều ngoài thư mục migration nên không ảnh hưởng SHA `0001–0017`; (3) Câu duyệt G1-B của PO + tạo PAT hạn ngắn chỉ quyền Project Read & Database Read/Write sau khi duyệt. |
| **Migration `0001–0017` & Baselines** | **UNCHANGED (22/22 OK)** | `git diff 819adc6..2521829` trên `central-db/supabase`, `remote.mjs`, `g1-integrity-snapshot.sql`, `g1-parity-check.sql` rỗng hoàn toàn (`0` file thay đổi); `sha256sum -c docs/phase6/fr-evidence/checksums.sha256` đạt **22/22 OK**. |
| **Finding mới phát hiện** | **4 findings (2 Medium, 2 Low · 0 Critical/High)** | `OPS-F01` (Medium), `OPS-F02` (Medium), `OPS-F03` (Low), `OPS-F04` (Low) — xem §5. Không có lỗi DB hay lỗi bảo mật phân quyền. |

---

## 2. Xác minh độc lập `G1_RUNBOOK_CLOSURE_MATRIX.md` (`RB-01…RB-08`)

| Mã | Mức cũ | Trạng thái sau rà độc lập tại `2521829` | Bằng chứng xác minh trực tiếp |
|---|---|---|---|
| **RB-01** | Cao | **CLOSED (VERIFIED)** | `WP1_G1_MIGRATION_PLAN.md` §2 Bước 9 chỉ chạy `remote-deploy.mjs smoke`; `check` chuyển sang `G2_DEPLOY_PLAN.md` §3–§4. Đọc mã `remote-deploy.mjs:187-204` xác nhận `smoke` chỉ gọi URL công khai của Edge Function, không gọi `api.supabase.com` và không dùng PAT. *(Lưu ý lỗi CWD/`npm ci` ở Bước 9 được tách thành `OPS-F03`.)* |
| **RB-02** | Thấp | **CLOSED (VERIFIED)** | Quét toàn bộ tài liệu đang hiệu lực (`WP1_G1_MIGRATION_PLAN.md`, `PHASE6_IMPLEMENTATION_PLAN.md`, `G2_DEPLOY_PLAN.md`, `RELEASE_0_4_0_PLAN.md`, `G1_PO_DECISION_PACKAGE.md`, `G1_RUNBOOK_CLOSURE_MATRIX.md`): thống nhất **G3 = dữ liệu tổng hợp WP7**, **R1 = phát hành extension 0.4.0**. |
| **RB-03** | Trung bình | **CLOSED (VERIFIED — chưa chạy trên Windows thật)** | `OPS-04` quét tự động toàn bộ **20/20 khối PowerShell** trong G1-A (`A0–A6`): `0` lỗi cú pháp PowerShell 5.1 (không còn `&&`, `||`, `chmod`, `npm` trần; đã dùng `npm.cmd ci`, `icacls`, `Set-Location`, `Get-Clipboard | Set-Content -Encoding UTF8`). *(Lưu ý nhỏ về `USERDOMAIN` cho `icacls` và `UTF-16LE` ở `OPS-F04`.)* |
| **RB-04** | Cao | **CLOSED (VERIFIED)** | 3 lớp bảo vệ hoạt động thật: (1) `.gitattributes` mới tại gốc repo ghim `*.sql -text` và `english-os-*.html -text`; (2) `git clone -c core.autocrlf=false`; (3) `g1-verify-package.mjs` kiểm 7/7 SHA-256 + CRLF cả 17 file, và `g1-restore-rehearsal.mjs:78-79` gọi bắt buộc trước khi tạo DB. Test `PK-1..PK-4` đạt `4/4`. *(Xem thêm `OPS-F02` về silent exit-0 khi chạy qua alias/khác chữ hoa-thường và `OPS-F04` về SHA 0001–0010.)* |
| **RB-05** | Cao | **CLOSED IN RUNBOOK · PO MANUAL ACTION REQUIRED** | Runbook §1 A0 yêu cầu rõ PO mở Dashboard kiểm tra/Resume `english-os-dev` về `ACTIVE_HEALTHY` trước mọi bước và dừng nếu không khôi phục được. |
| **RB-06** | Trung bình | **CLOSED IN RUNBOOK · PO EXECUTES LOCALLY** | Runbook §1 A1–A2 liệt kê đủ điều kiện Git, Node ≥ 20, Docker Desktop, trống ~5 GB, lệnh `docker run` / `docker start` / `pg_isready` cho container `eosdb` (`supabase/postgres:17.12.0.006`) và `npm.cmd ci`. |
| **RB-07** | Trung bình | **CLOSED IN RUNBOOK · PO MANUAL ACTION REQUIRED** | Runbook yêu cầu PO tự kiểm `Exposed schemas` (không chứa `eos`) ở **3 thời điểm**: A3 (G1-A), Bước 4 (điểm xác nhận trước khi ghi G1-B) và Bước 6 (sau khi áp), nêu rõ `remote.mjs verify` thoát 0 không thay thế được. |
| **RB-08** | Thấp | **PARTIALLY CLOSED (`OPS-F01` OPEN)** | `g1-integrity-supplement.sql` đã bổ sung kiểm tra nội dung **16 bảng** còn lại (đủ 20/20 bảng tại `0010` và 21/21 tại `0017`, `OPS-01` chứng minh 16/16 biến đổi bị bắt) và giải thích đúng lý do loại trừ `change_counters` (`0011` nâng mục `mastery_level >= 4`). **Tuy nhiên**, trong G1-A A5, `g1-restore-rehearsal.mjs` **chưa nhận và chưa so** với file `supplement_truoc_g1.json` của remote (`OPS-F01`, chứng minh thực nghiệm tại `OPS-02`). |

---

## 3. Kiểm toán chi tiết từng thành phần (Mục 2–8 của PO)

### 3.1 Runbook `WP1_G1_MIGRATION_PLAN.md` (G1-A, G1-B, thứ tự sao lưu, restore & điều kiện dừng)
- **Tách cổng G1-A / G1-B:** Rõ ràng, an toàn — G1-A chỉ đọc trên remote và không tạo PAT; G1-B chỉ bắt đầu sau khi G1-A đạt 100% và có câu duyệt riêng + điểm xác nhận tay tại Bước 4 trước Bước 5 (`[GHI]`).
- **Thứ tự sao lưu & chống trôi dữ liệu (`A3 → A4 → A5 → Bước 3`):**
  - Tạm dừng đồng bộ mọi thiết bị → lấy mốc `sync_batches` → `pg_dump` → lấy `g1_snapshot` + `g1_supplement` → kiểm tra lại mốc `sync_batches` → diễn tập khôi phục cục bộ → trước Bước 5 chạy lại cả 2 ảnh chụp + mốc lô tại Bước 3.
  - **Giới hạn đã nhận diện:** Mốc `sync_batches` ở A4 không phát hiện thao tác ghi không tạo batch (như `record_consent`, `delete_my_records`, `register_device`) nếu xảy ra *đúng khoảng giữa* `pg_dump` và chụp `g1_snapshot`/`g1_supplement`, và do `OPS-F01`, A5 chỉ đối chiếu bản dump với `snapshot_truoc_g1.json` (11 bảng) mà chưa đối chiếu với `supplement_truoc_g1.json` (16 bảng). Nếu PO tạm dừng extension và không thao tác ghi trên V3.7 trong lúc chạy A4, rủi ro thực tế rất thấp, nhưng bổ sung `--supplement` cho A5 sẽ bịt kín hoàn toàn khoảng hở này.
- **Điều kiện dừng (§3) & phục hồi tiến (§4):** Chặt chẽ, nhất quán — cấm reset/drop schema/sửa lịch sử, liệt kê đầy đủ các trạng thái dừng trung gian 11–16 và điều kiện dừng ngay không thử lại.

### 3.2 Kiểm toán `central-db/scripts/g1-verify-package.mjs`
- **Điểm đạt:** Ghim đúng 7/7 SHA-256 của `0011–0017` khớp từng ký tự với bảng §0; phát hiện CRLF trên cả 17 file (`0001–0017`), phát hiện sửa 1 byte/thiếu file/thừa file trong `0011–0017`; không phụ thuộc `npm ci` hay mạng.
- **Hai điểm cần lưu ý (chứng minh trong `OPS-03`):**
  1. **`OPS-F02` (Medium):** Dòng 47 dùng `import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href`. Nếu gọi script qua symlink/junction hoặc khác chữ hoa-thường ổ đĩa/tên file trên Windows (ví dụ `cd c:\...` hay `node scripts\G1-Verify-Package.mjs`), điều kiện trả `false` → **thoát im lặng với mã `0` và không in gì**.
  2. **`OPS-F04` (Low):** Không kiểm SHA-256 của 10 file `0001–0010` (sửa 1 byte giữ LF ở `0001` vẫn trả `ok: true`); hiện được chặn bởi lệnh `git diff --stat 819adc6...` ở A2 và `remote.mjs preflight` ở Bước 1 G1-B.

### 3.3 Kiểm toán `central-db/scripts/g1-restore-rehearsal.mjs`
- **Điểm đạt:**
  - Từ chối DB không có tiền tố `eos_*`, từ chối DB đã tồn tại, từ chối máy chủ không phải loopback, bắt buộc gọi `verifyG1Package()` trước khi tạo DB, luôn dọn DB tạm trong `finally` (trừ `--keep`).
  - `readSnapshot()` xử lý được UTF-8 BOM (Windows PowerShell 5.1 `Set-Content -Encoding UTF8`), mảng `[{ "g1_snapshot": ... }]` và chuỗi JSON bọc hai lớp; từ chối cấu trúc rỗng/sai dạng (`PK-4`).
  - Hoạt động sạch với `pg_dump` 17.12 (kể cả meta-command `\restrict` / `\unrestrict` mới của PG 17.6+) và chịu được file dump bị đổi sang CRLF (`OPS-02` Attack B PASS).
- **Điểm yếu phát hiện (`OPS-F01`, `OPS-F02`):**
  - **`OPS-F01` (Medium):** Không có tham số `--supplement` để so `supBefore` (từ dump) với `supplement_truoc_g1.json` (từ remote) — thực nghiệm `OPS-02` Attack A đã sửa nội dung `eos.learning_notes` và xoá sạch 35 dòng `eos.sync_receipts` trong dump nhưng script vẫn báo `ok: true` (exit `0`).
  - **`OPS-F02` (Medium):** Dòng 129 có cùng mẫu `import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href` gây nguy cơ silent exit-0 (`$LASTEXITCODE = 0`) nếu đường dẫn có alias/khác hoa-thường.

### 3.4 Kiểm toán `central-db/scripts/sql/g1-integrity-supplement.sql`
- **Kiểm chứng thực nghiệm (`OPS-01` — PASS 100%):**
  - Tại `0010`, schema `eos` có đúng **20 bảng**; tại `0017` có **21 bảng** (thêm `knowledge_review_log`).
  - `g1-integrity-supplement.sql` băm `x::text` (sắp xếp `ORDER BY x::text COLLATE "C"`, tách biệt collation hệ thống) cho **16 bảng**; 4 bảng còn lại ở `0010` được loại trừ có lý do hợp lệ và ghi rõ trong runbook (`knowledge_entries` đã băm các cột 1.2 ở snapshot chính; `db_meta` đổi `db_version`/`srs_algorithm_version`; `change_counters` tăng có chủ đích bởi `0011` khi có mục `mastery_level >= 4` — đã xác minh tăng `17 → 18` trong `OPS-01` trong khi cả snapshot chính và supplement giữ nguyên 100%; `api_rate_counters` là bộ đếm tạm).
  - **Không bỏ sót bất kỳ bảng quan trọng nào (`uncovered10 = []`).**
  - **Không báo PASS giả:** Đã biến đổi 1 trường trên từng bảng trong cả **16/16 bảng** (trong giao dịch rollback cục bộ) — `g1-integrity-supplement.sql` phát hiện lệch MD5 ở **16/16 bảng (100%)**.

### 3.5 Kiểm toán lệnh rollback Backend (`remote-deploy.mjs`) & các bộ test mới
- **Kết quả chạy lại test mới cục bộ:**
  - `central-db`: `g1_package.test.js` (`4/4`) + `g1_restore_rehearsal.test.js` (`3/3`) + `phase6b_q2.test.js` (`4/4`) = **11/11 PASS, 0 FAIL** ([`evidence/new-tests-central-db.txt`](evidence/new-tests-central-db.txt)).
  - `backend`: `rollback.test.js` (`8/8`: `RB1–RB8`) + `wp1_2_ops.test.js` (`7/7`: `OPS1–OPS6`) = **15/15 PASS, 0 FAIL** ([`evidence/new-tests-backend.txt`](evidence/new-tests-backend.txt)).
  - `node scripts/remote-deploy.mjs rollback --to 0.1.0 --dry-run`: **PASS** (11 file, commit `fa3f4a4`, không gọi mạng, không để lại file tạm — [`evidence/rollback-dry-run.txt`](evidence/rollback-dry-run.txt)).
- **Kiểm toán sâu `remote-deploy.mjs rollback` (`OPS-05` — PASS):**
  - `fa3f4a4077d9a0d0e5a1c1fafb4a43dcdd42294a:backend/supabase` khớp chính xác tree `94b3198bff4207facc7dc6ba57f40dfdcad7feb5` và **trùng từng byte** với `f145047:backend/supabase` (mã đã test chạy 53/53 trên DB 0.3.6).
  - `prepareRollback()` đọc thẳng Git blob theo tree đã ghim, từ chối symlink/submodule, không đụng working tree, chống `core.autocrlf`, tự dọn thư mục tạm trong `finally`.
  - Khi `rollback`: cấu hình Auth/Data API được chuyển sang không chặn để không cản trở xử lý sự cố khẩn cấp, nhưng vẫn chặn nếu dự án không `ACTIVE_HEALTHY`, thiếu secret bắt buộc, sai vai trò `eos_api`, DB ở trạng thái lạ hoặc chưa có function; `deploy`/`rollback` đều chờ đúng phiên bản mới (tối đa 60 s) rồi mới chạy `smoke` (tránh false PASS từ bản cũ còn warm).
  - **Giới hạn còn lại:** Chưa chạy trên cloud thật (chỉ test mock Management API + fake CLI); `spawnSync(cli, ...)` không dùng `shell: true` (an toàn trên Linux cloud nơi G2 chạy, nhưng không dùng được với wrapper `.cmd` trên Windows).

### 3.6 Xác minh Checksum Migration `0001–0017`
- `git diff --stat 819adc618377b14611c02032de1e130215ec4ac3 25218294595e3f32f211eb1062f22a3e3138d645 -- central-db/supabase central-db/scripts/remote.mjs central-db/scripts/sql/g1-integrity-snapshot.sql central-db/scripts/sql/g1-parity-check.sql`: **rỗng (0 thay đổi)**.
- `sha256sum -c docs/phase6/fr-evidence/checksums.sha256`: **22/22 OK** (gồm toàn bộ `0001–0017`, `V3.6`, `V3.7`, `V3.8`, demo HTML và preview zip).
- Vì SHA `0001–0017` không đổi, kết quả nghiệm thu migration `0017` tại `5da0be1` giữ nguyên hiệu lực hoàn toàn.

### 3.7 Rà khả năng thực thi trên Windows 11 & PowerShell 5.1
- **Đạt:** 20/20 khối PowerShell trong G1-A không chứa toán tử POSIX (`&&`, `||`, `chmod`), dùng `npm.cmd ci` (tránh bị `ExecutionPolicy Restricted` chặn `npm.ps1`), dùng `Set-Location`, `New-Item`, `Get-ChildItem | Sort-Object | Select-Object -Last 7 | Get-FileHash`, và `Get-Clipboard | Set-Content -Encoding UTF8`; `readSnapshot()` đã xử lý UTF-8 BOM + CRLF.
- **Lưu ý thực thi trên Windows 11 thật (chưa có máy Windows thật để chạy E2E):**
  1. Tránh gọi script qua đường dẫn khác hoa-thường ổ đĩa/tên file hoặc thư mục junction cho tới khi vá `OPS-F02`; **luôn kiểm tra màn hình in ra đầy đủ bảng JSON `checks` (`"ok": true`) chứ không chỉ nhìn `$LASTEXITCODE` = 0**.
  2. Không thay `Set-Content -Encoding UTF8` bằng toán tử `>` trong PowerShell 5.1 (vì `>` ghi **UTF-16LE**, `readSnapshot()` sẽ báo lỗi JSON — `OPS-F04`).
  3. Lệnh `icacls backups /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F"` có thể kén tài khoản Microsoft/domain trên một số máy Windows 11; nếu báo lỗi phân giải tên, thay bằng `"${env:USERDOMAIN}\${env:USERNAME}:(OI)(CI)F"`.
  4. Kiểm tra trong hộp thoại *Connect* trên Supabase Dashboard chọn đúng **Session pooler (cổng 5432)** (không chọn Transaction pooler 6543, không dùng Direct IPv6 nếu mạng nội bộ không có IPv6).

---

## 4. Danh sách các bước PO bắt buộc phải tự thực hiện trên Supabase Dashboard

Những thao tác này không thể (hoặc cố ý không được) tự động hoá bằng PAT/CLI của G1:

| Giai đoạn | Thao tác bắt buộc trên Supabase Dashboard (`english-os-dev` · `jtcpsngwjogwugbesmiu`) | Mục đích & tiêu chí đạt |
|---|---|---|
| **Trước G1-A (A0)** | Mở Dashboard → xem trạng thái dự án `english-os-dev`. Nếu **Paused** → bấm **Restore / Resume** | Dự án chuyển sang **ACTIVE / Healthy** (đã > 7 ngày từ 2026-12-17, rủi ro cao đang tạm dừng) |
| **G1-A (A3)** | **Project Settings → Data API → Exposed schemas** | Xác nhận `eos` **KHÔNG** nằm trong danh sách (`RB-07` — `verify` không thay thế được) |
| **G1-A (A3)** | **SQL Editor**: chạy 5 truy vấn kiểm tra chỉ đọc (lịch sử 10 dòng cuối `20261217000100`, collation, `lower('ĐỊA CHỈ')='địa chỉ'`, `default_transaction_isolation='read committed'`, mốc `sync_batches`) | Tất cả đạt tiêu chí bảng A3 |
| **G1-A (A4)** | Bấm nút **Connect** → lấy host **Session pooler (cổng 5432)** (nhập mật khẩu DB trực tiếp vào `-W` trên máy PO, không dán chat) | Chạy `pg_dump` về `backups\eos_data_truoc_g1.sql` |
| **G1-A (A4)** | **SQL Editor**: chạy `g1-integrity-snapshot.sql`, `g1-integrity-supplement.sql` (lưu JSON cục bộ) và chạy lại mốc `sync_batches` lần 2 | Hai lần mốc `sync_batches` khớp tuyệt đối |
| **G1-B (khởi tạo)** | **Account → Access Tokens**: tạo PAT mới chỉ cho `english-os-dev`, hạn ngắn nhất, quyền **Project: Read** và **Database: Read & Write** (không cấp quyền khác), nhập qua biểu mẫu network secret `api.supabase.com` | Không dán PAT vào chat/repo |
| **G1-B (Bước 0, 3, 4)** | **SQL Editor**: xác nhận 0 dòng trong `0011–0017`, chạy lại 2 ảnh chụp + mốc lô khớp G1-A; mở lại **Exposed schemas** xác nhận không có `eos`; nhắn *"tiếp tục áp migration"* | Chặn ghi nếu có thay đổi từ sau G1-A |
| **G1-B (Bước 6, 7, 8, 10)** | **SQL Editor**: chạy Truy vấn A (5 dòng `anon=false, auth=true, definer=true`), Truy vấn B (`true, true`), 2 ảnh chụp SAU + `count(knowledge_review_log)=0`, `g1-parity-check.sql` (`mismatches=0`), `extension_recommended_version=''`; kiểm lại **Exposed schemas** lần 3 | Xác nhận 100% toàn vẹn dữ liệu & bảo mật sau áp |
| **G1-B (Bước 11)** | **Account → Access Tokens**: **Revoke / Delete PAT ngay lập tức**, xoá network secret `api.supabase.com` | Chạy lại `preflight` trả **401** |

*(Ngoài Dashboard, PO cũng tự thao tác trên máy Windows 11/Chrome: tạm dừng đồng bộ extension trước A3 và bật lại sau Bước 11; chạy các lệnh G1-A A1–A5 trên PowerShell; giữ file dump nội bộ trong 30 ngày rồi xoá.)*

---

## 5. Danh sách Finding mới phát hiện trong đợt Operational Safety Audit

| ID | Mức độ | Thành phần | Mô tả & bằng chứng tái hiện | Khuyến nghị khắc phục |
|---|---|---|---|---|
| **OPS-F01** | **Medium** | `central-db/scripts/g1-restore-rehearsal.mjs` + `WP1_G1_MIGRATION_PLAN.md` §1 A5 | **Diễn tập khôi phục không đối chiếu `supplement_truoc_g1.json` của remote → False PASS nếu dump hỏng/thiếu dữ liệu ở 9 bảng ngoài snapshot chính hoặc sai nội dung ở 7 bảng chỉ đếm dòng.**<br>**Bằng chứng thực nghiệm (`OPS-02`):** Sửa nội dung `eos.learning_notes.body` (`md5` đổi `f821c14d… → 1ddfade1…`, số dòng giữ nguyên) và xoá sạch toàn bộ 35 dòng `eos.sync_receipts` trong file dump → `g1-restore-rehearsal.mjs --dump ... --snapshot ...` vẫn trả **`ok: true` (exit `0`)**. | Thêm tuỳ chọn `--supplement <supplement_truoc_g1.json>` vào `g1-restore-rehearsal.mjs` (đọc qua helper chấp nhận BOM tương tự `readSnapshot`) để so `supBefore` với remote `supplement_truoc_g1.json`, và cập nhật lệnh A5. *Workaround ngay cho G1-A nếu chưa vá:* PO so tay (hoặc so JSON) `supplement_truoc_g1.json` với `out.supplement` (hiện `rehearse()` có gán `out.supplement` nhưng CLI dòng 134 chỉ in `{ ok, checks }` nên cần in thêm hoặc vá `--supplement`). |
| **OPS-F02** | **Medium** | `central-db/scripts/g1-verify-package.mjs:47`<br>`central-db/scripts/g1-restore-rehearsal.mjs:129`<br>`backend/scripts/remote-deploy.mjs:255` | **Nguy cơ thoát im lặng mã `0` (Silent False PASS) khi gọi CLI qua symlink/junction hoặc đường dẫn khác hoa-thường trên Windows.**<br>**Bằng chứng thực nghiệm (`OPS-03`):** Cả 3 script so sánh trực tiếp `import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href`. Khi gọi qua symlink/alias (kể cả truyền `--dump /nonexistent.sql` hay lệnh sai `invalid-cmd`), cả 3 đều in **0 byte** và thoát **mã `0`**. Trên Windows, ổ đĩa viết thường (`cd c:\...`), khác hoa-thường tên file hay directory junction gây hành vi tương tự, làm bước kiểm tra `$LASTEXITCODE` = 0 ở A5 bị đánh lừa. | Dùng `fs.realpathSync(process.argv[1])` ở cả 2 vế (`fileURLToPath(import.meta.url)` vs `fs.realpathSync(process.argv[1])`), và so sánh không phân biệt hoa-thường trên `process.platform === 'win32'`. *Workaround ngay cho G1-A:* PO chạy đúng câu lệnh như runbook và **bắt buộc xác nhận màn hình in ra JSON `checks` (`"ok": true`)**. |
| **OPS-F03** | **Low** | `docs/phase6/WP1_G1_MIGRATION_PLAN.md` §2 Bước 9 (dòng 237 vs 252) | **Lệnh Bước 9 (`cd backend && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke`) sai thư mục tương đối và thiếu `npm ci` cho `backend/`.**<br>**Bằng chứng thực nghiệm:** Dòng 237 đặt CWD phiên Claude ở `central-db/` → `cd backend` sẽ báo không tồn tại thư mục; đồng thời `remote-deploy.mjs:18` import `app.js` → `auth.js` → gói `jose`, nên khi chưa cài `backend/node_modules`, chạy `smoke` thất bại ngay với `ERR_MODULE_NOT_FOUND: Cannot find package 'jose'` (tái hiện trực tiếp trong phiên kiểm toán). | Sửa Bước 9 thành `cd ../backend && npm ci && NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs smoke` (hoặc ghi rõ chạy từ thư mục gốc repo kèm `npm ci`). |
| **OPS-F04** | **Low** | `g1-verify-package.mjs` · `g1-restore-rehearsal.mjs` · `WP1_G1_MIGRATION_PLAN.md` A4 | **Ba điểm gia cố nhỏ cho Windows & kiểm gói cục bộ:**<br>1. `g1-verify-package.mjs` kiểm CRLF cả 17 file nhưng chỉ kiểm SHA-256 của `0011–0017` (sửa 1 byte giữ LF ở `0001` vẫn trả `ok: true` trong `OPS-03`; đã có lớp chắn phụ là `git diff --stat 819adc6...` ở A2 và `preflight` ở Bước 1).<br>2. `readSnapshot()` không đọc được file **UTF-16LE** nếu PO lỡ dùng `>` thay vì `Set-Content -Encoding UTF8` trong PowerShell 5.1 (`OPS-04`).<br>3. Lệnh `icacls` ở A4 dòng 157 dùng `${env:USERNAME}` thay vì `${env:USERDOMAIN}\${env:USERNAME}`, có thể gặp lỗi phân giải tên trên một số tài khoản Microsoft/domain Windows 11. | Ghi chú rõ cho PO trong phiếu G1-A (không thay `Set-Content -Encoding UTF8` bằng `>`; nếu `icacls` báo lỗi tên thì thêm `${env:USERDOMAIN}\`); cân nhắc ghim thêm SHA `0001–0010` vào `g1-verify-package.mjs` ở đợt dọn kỹ thuật sau. |

---

## 6. Rủi ro vận hành còn lại (Residual Operational Risks)

1. **Chưa thực nghiệm trên Windows 11 thật & Supabase Cloud thật:** Toàn bộ kiểm thử đến nay đều chạy trên Linux + Docker + dữ liệu tổng hợp; tên menu Dashboard Supabase (`Data API → Exposed schemas`, `Connect → Session pooler`) hoặc hành vi `icacls`/`Get-Clipboard` có thể khác nhẹ trên máy PO.
2. **Trạng thái Auto-Pause của `english-os-dev` (Free Tier):** Khả năng cao dự án đang Paused sau > 7 ngày từ 2026-12-17; cần PO kiểm tra A0 trước khi ấn định khung giờ G1-B.
3. **Bản dump A4 chứa 1 bài luyện E7 thật:** Chỉ được lưu nội bộ trên máy PO (`central-db/backups/`, đã `.gitignore`), không gửi chat, không đưa vào thư mục đồng bộ đám mây (OneDrive/Drive), xoá sau 30 ngày.
4. **`remote-deploy.mjs rollback` chưa thử trên cloud thật:** Lệnh đã chứng minh 8/8 test cục bộ với mock API/CLI và khớp tree `0.1.0` (`fa3f4a4`/`f145047`), nhưng vẫn là thao tác chưa kiểm chứng trên hạ tầng Edge Function thật (và chỉ thuộc phạm vi G2, không dùng trong G1).
5. **Tác vụ hậu G1 (O1–O5):** Dọn `api_rate_counters`/`sync_batches` (`O3`), tắt đăng ký mới (`O2`), xử lý bài E7 (`O1`), deploy `eos-api 0.2.0` (`G2` / `O5`) đều nằm ngoài G1 và cần phê duyệt riêng của PO sau khi G1-B hoàn tất.

---

## 7. Danh mục bằng chứng đi kèm

- Script probe đối kháng độc lập: [`../../scripts/g1-ops-audit/g1-ops-adversarial-probes.mjs`](../../scripts/g1-ops-audit/g1-ops-adversarial-probes.mjs)
- Kết quả JSON & text probe `OPS-01..05`: [`evidence/ops-adversarial-probes.json`](evidence/ops-adversarial-probes.json) · [`evidence/ops-adversarial-probes.txt`](evidence/ops-adversarial-probes.txt)
- Log chạy test mới `central-db` (11/11 PASS): [`evidence/new-tests-central-db.txt`](evidence/new-tests-central-db.txt)
- Log chạy test mới `backend` (15/15 PASS): [`evidence/new-tests-backend.txt`](evidence/new-tests-backend.txt)
- Log chạy trực tiếp `g1-verify-package.mjs` & `rollback --dry-run`: [`evidence/verify-package-live.txt`](evidence/verify-package-live.txt) · [`evidence/rollback-dry-run.txt`](evidence/rollback-dry-run.txt)
