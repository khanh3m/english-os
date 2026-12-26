# G1 — Gói tài liệu quyết định cho PO

Ngày 2026-12-26, cập nhật sau báo cáo Antigravity `5da0be1`. **G1 Remote: chưa duyệt thực thi.** Antigravity: CONDITIONAL GO. Codex: chưa có báo cáo. Tài liệu này giải thích và chuẩn bị; không thay runbook. Runbook duy nhất: [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md).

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
| **G3** | Đưa dữ liệu tổng hợp lên dev để thử nhiều thiết bị (WP7) |
| **R1** | Phát hành extension 0.4.0 |

Extension 0.3.1 đang cài tiếp tục chạy sau G1: test tương thích ở local đạt, Antigravity xác nhận với cả gói 0011–0017.

## 3. Đề xuất

**Có thể duyệt G1-A sau khi Antigravity rà runbook mới; giữ G1-B cho tới khi có báo cáo Codex và G1-A đạt.** Chia phê duyệt làm hai lần:

| Lần | PO cho phép | Có ghi vào dev không |
|---|---|---|
| **G1-A Chuẩn bị** | Bước A0–A6: dự án hoạt động, kiểm máy và gói, đọc lịch sử, sao lưu, ảnh chụp, diễn tập khôi phục. PO làm qua Dashboard và máy PO | Không, và **chưa cần PAT** |
| **G1-B Thực hiện** | Bước 0–12 | Có, ở bước 5 |

Lý do: chỉ biết sao lưu có dùng được hay không sau bước 3b. Chia đôi giúp PO không duyệt ghi khi chưa có bản sao lưu đã thử, và PAT chỉ sống trong G1-B. Điều này đổi **thứ tự phê duyệt**, không đổi lệnh nào. Trước bước 5 có một điểm xác nhận riêng.

Nếu dữ liệu trên dev thay đổi giữa hai lần duyệt thì làm lại A3–A5.

## 4. Đối chiếu runbook với mã nguồn

**Khớp (Đã kiểm):** 7 SHA-256; số file 17; bản đích 0.3.6; 21 bảng; danh sách trạng thái 10–17 trong `remote.mjs` và `remote-deploy.mjs`; mã dự án; tên script; `backups/` đã có trong `.gitignore`.

**RB-01…RB-08 đã sửa trong runbook ngày 2026-12-26** theo chỉ đạo của PO; chi tiết và bằng chứng: [`G1_RUNBOOK_CLOSURE_MATRIX.md`](G1_RUNBOOK_CLOSURE_MATRIX.md). Bảng dưới là mô tả vấn đề ban đầu.

| Mã | Vấn đề | Bằng chứng | Đề xuất |
|---|---|---|---|
| **RB-01** | PAT quyền tối thiểu (chỉ Database) sẽ làm **bước 9 báo lỗi** dù database tốt. `check` coi mục "không đủ quyền đọc" là điều kiện chặn: secret, cấu hình Auth, Data API | `backend/scripts/remote-deploy.mjs`: `if (c.blocking && c.ok !== true) blockingFail++` | Hoặc cấp thêm quyền **đọc** Secrets, Auth config, Data API; hoặc ở G1 chỉ chạy `smoke`, còn `check` để G2 |
| **RB-02** | G3 có hai nghĩa | Runbook §0 và `PHASE6_IMPLEMENTATION_PLAN.md` §3 | PO chốt D3 |
| **RB-03** | Máy PO chạy Windows, runbook viết cho macOS/Linux: `cd … && node …` lỗi trong Windows PowerShell 5.1; `chmod 600` không có tác dụng | Báo cáo 5B §16.2 (máy Windows 11) | Lệnh Windows nay nằm trong runbook §1 |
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

Các bước và lệnh Windows đã chuyển vào runbook, để chỉ còn **một** nơi hướng dẫn: §1 (G1-A) và §2 (G1-B). Danh sách việc của PO: [`PO_WINDOWS_DASHBOARD_ACTIONS.md`](PO_WINDOWS_DASHBOARD_ACTIONS.md).

Sau G1: hai đồng ý đồng bộ vẫn đang thu hồi, nên chưa có gì tự đồng bộ cho tới khi PO bật. Giữ bản dump 30 ngày rồi xoá.

## 7. Bảo vệ và kiểm khôi phục

Cần giữ: file dump, ảnh chụp JSON, đầu ra diễn tập, SHA commit đã dùng. Khôi phục đạt khi: nạp dump không lỗi; ảnh chụp khớp remote; `db_version` là 0.2.0; áp đủ 7 file lên 0.3.6; ảnh chụp trước và sau giống nhau; parity 0.

## 8. PO cần trả lời

Xem [`PO_DECISION_REQUIRED.md`](PO_DECISION_REQUIRED.md): hai câu duyệt G1-A và G1-B.

Liên quan: [checklist](G1_READINESS_CHECKLIST.md) · [rủi ro](G1_RISK_REGISTER.md).
