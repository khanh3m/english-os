# G1 — Gói tài liệu quyết định cho PO

Ngày 2026-12-26. **G1 Remote: NO-GO.** Tài liệu này giải thích và chuẩn bị; không thay runbook. Runbook duy nhất: [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md).

## 1. G1 là gì

G1 nâng cấu trúc database trên dự án thử nghiệm `english-os-dev` từ bản 0.2.0 lên 0.3.6, bằng 7 file migration (0011–0017).

| Câu hỏi | Trả lời |
|---|---|
| Để làm gì? | Database phải nâng trước thì backend mới và extension mới mới dùng được |
| Đổi thành phần nào? | Chỉ database: thêm một bảng nhật ký ôn, 5 cột cho kho kiến thức, thêm và thay một số hàm |
| Không đổi gì? | Backend đang chạy, extension đang cài, đăng nhập, secret, đồng ý, lịch chạy tự động |
| Đụng dữ liệu nào? | Các dòng kiến thức cũ được thêm giá trị mặc định cho cột mới. Nội dung cũ phải giữ nguyên; bước 3 và 7 của runbook so ảnh chụp trước và sau |
| Dữ liệu thật? | Có: một bài luyện STUDY4 (E7) còn trên dev. Vì vậy bản sao lưu chỉ nằm ở máy PO |
| Có production không? | Không |

**Nếu thành công:** người dùng chưa thấy gì khác. Đây là nền cho G2.

**Nếu thất bại:** mỗi file là một giao dịch. File lỗi tự quay lui toàn bộ, database dừng ở trạng thái hoàn chỉnh của file trước. Bản đang dùng vẫn chạy (đã thử ở local, chưa thử trên dev). Không có nút "quay về bản cũ" (xem §5).

## 2. Mở khoá gì và chưa mở gì

| Cửa | Mở ra |
|---|---|
| **G1** | Database sẵn sàng. Không có chức năng mới cho người dùng |
| **G2** — deploy backend 0.2.0 | Đồng bộ kiến thức 1.3, nhật ký ôn, xoá theo nhóm, dữ liệu cho V3.8. Sửa các lỗi backend còn trên dev (TD-02) |
| **G3** | Roadmap: đưa dữ liệu tổng hợp lên dev để thử nhiều thiết bị (WP7). Runbook: phát hành extension 0.4.0. **Hai nghĩa khác nhau, PO cần chốt** (D3) |

Extension 0.3.1 đang cài tiếp tục chạy sau G1: test tương thích ở local đạt, Antigravity xác nhận với gói 0011–0016. Với 0017 mới có developer kiểm.

## 3. Đề xuất

**Giữ NO-GO cho tới khi có báo cáo Antigravity cho 0017 trên `819adc6`.** Sau đó chia phê duyệt làm hai lần:

| Lần | PO cho phép | Có ghi vào dev không |
|---|---|---|
| **G1-A Chuẩn bị** | Bước 0, 3, 3b, 4: đọc lịch sử, ảnh chụp, sao lưu, diễn tập khôi phục, kiểm collation. PO làm qua SQL Editor và máy PO | Không, và **chưa cần PAT** |
| **G1-B Thực hiện** | Bước 1, 2, 5–12 | Có, ở bước 5 |

Lý do: chỉ biết sao lưu có dùng được hay không sau bước 3b. Chia đôi giúp PO không duyệt ghi khi chưa có bản sao lưu đã thử, và PAT chỉ sống trong G1-B. Điều này đổi **thứ tự phê duyệt**, không đổi lệnh nào. Bước 1 và 2 phải chạy trước bước 5 như cũ.

Nếu dữ liệu trên dev thay đổi giữa hai lần duyệt thì làm lại bước 3 và 3b.

## 4. Đối chiếu runbook với mã nguồn

**Khớp (Đã kiểm):** 7 SHA-256; số file 17; bản đích 0.3.6; 21 bảng; danh sách trạng thái 10–17 trong `remote.mjs` và `remote-deploy.mjs`; mã dự án; tên script; `backups/` đã có trong `.gitignore`.

**Cần sửa hoặc làm rõ trước khi chạy.** Tôi không sửa runbook vì nó thuộc checkpoint đang được nghiệm thu. Đề nghị Antigravity xem khi QA, rồi PO duyệt sửa.

| Mã | Vấn đề | Bằng chứng | Đề xuất |
|---|---|---|---|
| **RB-01** | PAT quyền tối thiểu (chỉ Database) sẽ làm **bước 9 báo lỗi** dù database tốt. `check` coi mục "không đủ quyền đọc" là điều kiện chặn: secret, cấu hình Auth, Data API | `backend/scripts/remote-deploy.mjs`: `if (c.blocking && c.ok !== true) blockingFail++` | Hoặc cấp thêm quyền **đọc** Secrets, Auth config, Data API; hoặc ở G1 chỉ chạy `smoke`, còn `check` để G2 |
| **RB-02** | G3 có hai nghĩa | Runbook §0 và `PHASE6_IMPLEMENTATION_PLAN.md` §3 | PO chốt D3 |
| **RB-03** | Máy PO chạy Windows, runbook viết cho macOS/Linux: `cd … && node …` lỗi trong Windows PowerShell 5.1; `chmod 600` không có tác dụng | Báo cáo 5B §16.2 (máy Windows 11) | Dùng bảng lệnh Windows ở §6 |
| **RB-04** | Repo không có `.gitattributes`. Git trên Windows có thể đổi xuống dòng thành CRLF, khi đó diễn tập chạy trên file **khác SHA** mà công cụ không báo | Không có file; `g1-restore-rehearsal.mjs` không so SHA với §0 | Lấy mã với `core.autocrlf=false`, kiểm SHA trước khi diễn tập |
| **RB-05** | Dự án gói Free bị tạm dừng sau 1 tuần không hoạt động. Lần dùng cuối có ghi là 2026-12-17 | `INFRASTRUCTURE_COST_REPORT.md` dòng 17 | PO xem trạng thái trên Dashboard trước tiên. Công cụ dừng nếu dự án không `ACTIVE_HEALTHY` |
| **RB-06** | Thiếu điều kiện máy PO: Docker, Node ≥ 20, container `eosdb`, `npm ci` trong `central-db` | §1.4 không nhắc | Thêm vào §1.4 |
| **RB-07** | Nếu PAT không đọc được cấu hình Data API, `verify` chỉ cảnh báo và yêu cầu xác nhận tay | `remote.mjs`, hàm `verify` | Thêm bước PO xác nhận `eos` không nằm trong Exposed schemas |

| **RB-08** | Ảnh chụp trước/sau chỉ so **nội dung** của kiến thức, event và đồng ý. Phiên, kết quả, ghi chú, câu cần ôn, bia mộ chỉ so **số dòng** | `g1-integrity-snapshot.sql` | Rủi ro thấp vì 0011–0017 không sửa nội dung các bảng đó. PO biết giới hạn; có thể mở rộng truy vấn sau |
| **RB-09** | Test tương thích backend 0.1.0 dùng commit `4c8db4c`, chú thích là bản trên dev; bản đã deploy khác 4 file | `backend/tests/helpers.js:26`; so với `f145047` | **Đã kiểm bù ở local:** đúng mã đã deploy đạt 53/53 trên DB 0.3.6 (`tdr14-evidence/deployed-010-on-036.txt`). Sửa chú thích khi được phép sửa mã |

Suy luận: RB-01 rút ra từ đọc mã, chưa chạy với PAT thật. Bảng quyền đề xuất để giải RB-01: [`G2_DEPLOY_PLAN.md`](G2_DEPLOY_PLAN.md) §3.

## 5. Quay lui được đến đâu

| Tình huống | Xử lý |
|---|---|
| Một file lỗi khi đang áp | Tự quay lui file đó. Sửa nguyên nhân rồi chạy tiếp |
| Đã áp xong, phát hiện lỗi hàm | Migration tiến **0018**, cần PO duyệt |
| Muốn quay SRS về v1 | 0018 và phải đổi extension cùng lúc |
| Mất hoặc lệch dữ liệu cũ | Dừng ghi, so với bản dump, lập kế hoạch khôi phục riêng |
| Gỡ hẳn gói 0011–0017 | Không khuyến nghị: mất dữ liệu 1.3 |

Nạp lại bản dump lên dev là thao tác phá huỷ và cần phê duyệt riêng. Bản dump **không** chứa tài khoản Auth, secret, cấu hình, lịch sử migration và dữ liệu ghi sau lúc dump.

## 6. Chuẩn bị theo giai đoạn

### Trước (G1-A)

| Việc | Ai | Dừng nếu |
|---|---|---|
| Báo cáo Antigravity cho 0017 và báo cáo Codex cho UI, backend | QA | Còn finding chặn |
| Mở Dashboard, xem dự án có đang hoạt động | PO | Bị tạm dừng: khôi phục rồi báo lại |
| Tạm dừng đồng bộ trên mọi thiết bị, giữ tạm dừng tới sau bước 11 | PO | Số lô nhận trước dump và sau ảnh chụp khác nhau (runbook §1.5): làm lại |
| Bước 0, 3, 4 trong SQL Editor | PO | Lịch sử khác 10 dòng, collation sai, mức cô lập khác `read committed` |
| Dump, rồi diễn tập khôi phục | PO | Diễn tập không thoát mã 0 |

**Lệnh cho Windows PowerShell** (thay phần tương ứng ở runbook §1.4; chưa chạy thử trên máy PO):

```powershell
git -c core.autocrlf=false clone https://github.com/khanh3m/english-os.git english-os-g1
```
```powershell
Set-Location english-os-g1; git checkout 819adc6; Set-Location central-db; npm ci
```
```powershell
Get-FileHash supabase\migrations\2026121[89]*.sql, supabase\migrations\2026122*.sql -Algorithm SHA256 | Format-List Hash, Path
```

Bảy giá trị phải trùng bảng §0 của runbook (không phân biệt hoa thường). Dùng SHA của commit được nghiệm thu nếu khác `819adc6`.

```powershell
New-Item -ItemType Directory -Force backups
```
```powershell
docker exec -it eosdb pg_dump "postgresql://postgres.jtcpsngwjogwugbesmiu@<host-session-pooler>:5432/postgres" -W --data-only --schema=eos --no-owner -f /tmp/eos_data_truoc_g1.sql
```
```powershell
docker cp eosdb:/tmp/eos_data_truoc_g1.sql backups\eos_data_truoc_g1.sql; docker exec eosdb rm /tmp/eos_data_truoc_g1.sql
```
```powershell
node scripts\g1-restore-rehearsal.mjs --dump backups\eos_data_truoc_g1.sql --snapshot backups\snapshot_truoc_g1.json
```

Lưu file ảnh chụp dạng UTF-8 không BOM. Trên Windows, giới hạn quyền đọc thư mục `backups` bằng quyền NTFS hoặc để trên ổ BitLocker.

### Trong (G1-B)

1. PO nhắn đúng câu phê duyệt ở runbook §1.2, kèm SHA commit.
2. PO tạo PAT và nhập qua biểu mẫu bảo mật. **Không dán vào chat.**
3. Claude chạy bước 1, 2 rồi báo PO.
4. **Điểm xác nhận:** PO trả lời "tiếp tục" trước bước 5.
5. Bước 5 áp 7 file, sau đó bước 6–10 kiểm.
6. Dừng theo danh sách ở runbook §3. Không tự thử lại.

### Sau

- PO thu hồi PAT; `preflight` phải trả 401.
- Ghi `WP1_G1_EXECUTION_LOG.md`, không kèm secret hay nội dung học.
- Bật lại đồng bộ. Lưu ý: hai đồng ý đang ở trạng thái thu hồi, nên chưa có gì tự đồng bộ cho tới khi PO bật.
- Theo dõi hằng tuần theo runbook §6 (O4). Chưa có cảnh báo tự động.
- Giữ bản dump 30 ngày rồi xoá.

## 7. Bảo vệ và kiểm khôi phục

Cần giữ: file dump, ảnh chụp JSON, đầu ra diễn tập, SHA commit đã dùng. Khôi phục đạt khi: nạp dump không lỗi; ảnh chụp khớp remote; `db_version` là 0.2.0; áp đủ 7 file lên 0.3.6; ảnh chụp trước và sau giống nhau; parity 0.

## 8. PO cần trả lời

Xem [`PO_DECISION_REQUIRED.md`](PO_DECISION_REQUIRED.md): D1 (cách duyệt G1), D2 (sửa runbook), D3 (nghĩa của G3).

Liên quan: [checklist](G1_READINESS_CHECKLIST.md) · [rủi ro](G1_RISK_REGISTER.md).
