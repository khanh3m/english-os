# Runbook G1 — ma trận khép RB-01…RB-08

Ngày 2026-12-26. Runbook: [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). Đầu vào: `G1_PO_DECISION_PACKAGE.md` §4 và ma trận của Antigravity (`5da0be1`, `G1_0017_CLOSURE_MATRIX.md` §2).

**Trạng thái dùng ở đây.** *Đã sửa* = developer sửa và tự kiểm ở local. Không mục nào được coi là **đóng** cho tới khi Antigravity rà lại.

| Mã | Mức (Antigravity) | Sửa thế nào | Ở đâu | Đã kiểm | Còn lại |
|---|---|---|---|---|---|
| **RB-01** | Cao | Bước 9 chỉ chạy `smoke`. `check` chuyển sang G2. PAT của G1 chỉ có Project đọc và Database đọc/ghi | §2 PAT, bước 9; G2 §3 | Đọc mã: `smoke` chỉ gọi URL công khai của function, không dùng PAT | Chưa chạy với PAT thật |
| **RB-02** | Thấp | G3 = dữ liệu tổng hợp WP7. Phát hành extension = **R1** | §0 | Tìm và sửa mọi chỗ dùng G3 trong tài liệu hiện hành | Tài liệu lịch sử giữ nguyên |
| **RB-03** | Trung bình | Toàn bộ G1-A viết bằng Windows PowerShell 5.1: 20 khối lệnh, chạy từng khối. Dùng `npm.cmd` để tránh bị ExecutionPolicy chặn; `icacls` thay `chmod` | §1 A1–A5 | PSScriptAnalyzer, cú pháp 5.1: 0 lỗi (đối chứng `&&` bị bắt). Chạy trọn luồng bằng PowerShell 7 trên Linux với dữ liệu tổng hợp: mã thoát 0 | **Chưa chạy trên Windows**. `icacls`, `Get-Clipboard` và kết nối pooler được thay bằng bản giả khi thử |
| **RB-04** | Cao | Ba lớp: `core.autocrlf=false` khi clone; công cụ `g1-verify-package.mjs` kiểm 7 SHA-256 và CRLF; `g1-restore-rehearsal.mjs` **từ chối chạy** nếu sai gói. Thêm `.gitattributes` | A2, bước 0a | PK-1…PK-4: checkout với `autocrlf=true` bị phát hiện; có `.gitattributes` thì giữ LF | — |
| **RB-05** | Cao | A0 bắt PO xác nhận dự án hoạt động trước mọi bước | A0 | Công cụ tự dừng nếu khác `ACTIVE_HEALTHY` (đọc mã) | **PO phải mở Dashboard** |
| **RB-06** | Trung bình | Bảng kiểm Git, Node, Docker; lệnh tạo và khởi động `eosdb`; `npm ci` | A1, A2 | Lệnh `docker run` khớp cấu hình container đang dùng để test | PO chạy trên máy mình |
| **RB-07** | Trung bình | PO tự xem Exposed schemas ở **ba** thời điểm: G1-A, điểm xác nhận trước khi ghi, và sau khi áp | A3, bước 4, 6 | — (thao tác tay) | PO làm |
| **RB-08** | Thấp | Ghi rõ phạm vi. Thêm truy vấn bổ sung băm **toàn bộ** nội dung 16 bảng mà ảnh chụp chính chỉ đếm dòng hoặc bỏ qua | A4, bước 3, 7; `g1-integrity-supplement.sql` | G1R-1: 16 bảng không đổi khi nâng 10 → 17 | Còn 3 bảng không so và 5 cột mới của kho kiến thức; lý do ở A4 |

**Kết quả rà của Antigravity tại `2521829`** (`f3d4939`, `docs/g1-ops-audit/`): RB-01…RB-04 đóng; RB-05…RB-07 đóng trong runbook, còn việc tay của PO; RB-08 đóng một phần (OPS-F01). G1-A **READY** kèm lưu ý thao tác; G1-B **NOT READY YET**.

## Đợt 2 — OPS-F01…F04 (developer đã sửa, chờ rà lại)

| Mã | Mức | Lỗi | Sửa | Đã kiểm | Chưa kiểm |
|---|---|---|---|---|---|
| **OPS-F01** | Trung bình | Diễn tập không so 16 bảng với ảnh chụp bổ sung của remote: dump mất biên nhận vẫn báo đạt | Thêm `--supplement`. Thiếu một trong hai ảnh chụp thì CLI từ chối chạy, trừ khi có `--dump-only` (kết quả ghi `comparedWithRemote: false`) | G1R-4: cùng một dump hỏng, chỉ có ảnh chụp chính thì vẫn "đạt" (tái hiện lỗi); có bổ sung thì báo lệch, thoát 1. PK-8 | Dump thật từ dev |
| **OPS-F02** | Trung bình | Gọi qua symlink, junction hoặc khác hoa-thường trên Windows thì thoát im lặng mã 0 | Ba công cụ so đường dẫn thật; trên Windows không phân biệt hoa-thường. Runbook yêu cầu thấy JSON `"ok": true`, không chỉ xem mã thoát | PK-6, RB9: symlink thật trên Linux. PK-7: đường dẫn Windows **giả lập** | Windows thật |
| **OPS-F03** | Thấp | Bước 9 sai thư mục và thiếu `npm ci` | `cd ../backend && npm ci && … smoke` | Bản clone sạch: lệnh cũ lỗi đúng như báo cáo; `cd`, `npm ci` và nạp `remote-deploy.mjs` theo lệnh mới chạy được | `smoke` thật: không gọi, vì chưa được truy cập remote |
| **OPS-F04** | Thấp | Chưa ghim SHA 0001–0010; không đọc UTF-16LE; `icacls` có thể không nhận tên tài khoản | Ghim đủ 17 SHA; đọc được UTF-16LE; dùng `USERDOMAIN\USERNAME`; ghi chú không dùng `>` | PK-5, PK-4 | `icacls` trên Windows |

**Tìm thêm khi sửa:** ảnh chụp bổ sung băm cả cách in ngày giờ. Nếu SQL Editor không ở UTC, phép so mới sẽ báo lệch dù dữ liệu đúng. Đã thêm một dòng kiểm ở A3 và cố định UTC trong công cụ.

**Kiểm lại đợt 2 (local, dữ liệu tổng hợp):**

| Bộ | Kết quả |
|---|---|
| Database | pgTAP 433/433, Node 127/127 (5 test mới) |
| Backend | 114/114 (1 test mới), qua hai lần chạy: lần chạy trọn bộ đạt 110, 4 test TLS lỗi vì cổng 54398 trên máy đang bị chiếm; chạy lại file TLS đạt 4/4 |
| Edge smoke cục bộ | Đạt |
| PowerShell | 20 khối, cú pháp 5.1: 0 lỗi. Chạy trọn A1–A5 bằng PowerShell 7 trên Linux từ commit `d890067`: mã thoát 0, `comparedWithRemote: true`. `icacls`, `Get-Clipboard` và kết nối pooler là bản giả lập |

**Chưa sửa:** `central-db/scripts/remote.mjs` (dòng 397) có cùng kiểu so đường dẫn với OPS-F02. Giữ nguyên vì A2 yêu cầu file này giống từng byte bản đã nghiệm thu; sửa thì phải nghiệm thu lại. Theo runbook, chỉ Claude chạy file này, trên Linux. Khi chạy, đầu ra trống phải được coi là **không đạt**.

## Điều mới tìm thấy khi sửa

1. **Ảnh chụp cũ bỏ qua hẳn 9 trong 20 bảng.** Mô tả RB-08 trước đây (của tôi và của Antigravity) chỉ nói các bảng còn lại được đếm dòng. Thực tế `sync_batches`, `sync_receipts`, `knowledge_tags`, `privacy_requests` và 5 bảng khác không được nhìn tới.
2. **0011 có làm `change_counters` tăng.** Migration chuyển mục có mức thành thạo ≥ 4 từ "mới" sang "đang ôn". Đây là chủ đích, ghi trong chú thích của 0011, nhưng runbook cũ không nói. Nội dung do người dùng nhập không đổi.
3. File ảnh chụp lưu bằng PowerShell 5.1 có BOM. Công cụ diễn tập cũ sẽ báo lỗi JSON; nay đọc được.

## Phần đã đổi ngoài tài liệu

| File | Loại |
|---|---|
| `central-db/scripts/g1-verify-package.mjs`, `scripts/sql/g1-integrity-supplement.sql` | Mới, chỉ đọc |
| `central-db/scripts/g1-restore-rehearsal.mjs` | Thêm kiểm gói, đọc BOM/UTF-16LE, so 16 bảng trước/sau và với remote |
| `backend/scripts/remote-deploy.mjs` | Đợt 2: chỉ đổi cách nhận biết chạy trực tiếp |
| `central-db/tests/node/g1_package.test.js`, `g1_restore_rehearsal.test.js` | Test |
| `.gitattributes` | Mới |

Không đổi: migration 0001–0017, `remote.mjs`, hai truy vấn SQL cũ, mã extension, frontend, Edge Function.
