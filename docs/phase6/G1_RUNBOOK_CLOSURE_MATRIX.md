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

## Điều mới tìm thấy khi sửa

1. **Ảnh chụp cũ bỏ qua hẳn 9 trong 20 bảng.** Mô tả RB-08 trước đây (của tôi và của Antigravity) chỉ nói các bảng còn lại được đếm dòng. Thực tế `sync_batches`, `sync_receipts`, `knowledge_tags`, `privacy_requests` và 5 bảng khác không được nhìn tới.
2. **0011 có làm `change_counters` tăng.** Migration chuyển mục có mức thành thạo ≥ 4 từ "mới" sang "đang ôn". Đây là chủ đích, ghi trong chú thích của 0011, nhưng runbook cũ không nói. Nội dung do người dùng nhập không đổi.
3. File ảnh chụp lưu bằng PowerShell 5.1 có BOM. Công cụ diễn tập cũ sẽ báo lỗi JSON; nay đọc được.

## Phần đã đổi ngoài tài liệu

| File | Loại |
|---|---|
| `central-db/scripts/g1-verify-package.mjs`, `scripts/sql/g1-integrity-supplement.sql` | Mới, chỉ đọc |
| `central-db/scripts/g1-restore-rehearsal.mjs` | Thêm kiểm gói, đọc BOM, so 16 bảng |
| `central-db/tests/node/g1_package.test.js`, `g1_restore_rehearsal.test.js` | Test |
| `.gitattributes` | Mới |

Không đổi: migration 0001–0017, `remote.mjs`, hai truy vấn SQL cũ, mã extension, frontend, Edge Function.
