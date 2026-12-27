# Quyết định cần PO

Ngày 2026-12-26. Xếp theo mức ảnh hưởng tới tiến độ. Khuyến nghị là của Claude Code.

## 1. Cần sớm

| # | Quyết định | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|
| **D20** | Duyệt **G1-A** | Antigravity đã rà: **G1-A READY** (`f3d4939`), 4 finding OPS-F01…F04 developer đã sửa ở `feature/g1-readiness-preparation`. Nên chờ rà lại phần sửa. Không ghi gì vào dev, không cần PAT | Chưa có bản sao lưu đã thử; dự án có thể tiếp tục bị tạm dừng |
| **D21** | Duyệt **G1-B** | Chưa duyệt lúc này. Đợi G1-A đạt. QA của Codex đã đạt | Dev giữ 0.2.0 |
| **D4** | Master Roadmap Phase 00–10 | **Gửi bản gốc**. Thiếu nó không tính được tiến độ toàn dự án. Mục tiêu Phase 08 đã có trong brief của PO | Phase 09–10 chưa chuẩn bị được |

**Đã được PO chỉ đạo ngày 2026-12-26, không cần quyết lại:** D1 (tách G1-A và G1-B), D2 (sửa runbook theo RB-01…RB-08), D3 (G3 = dữ liệu WP7; phát hành = R1). Cả ba đã áp vào runbook ở dạng bản chuẩn bị.

**PO duyệt thêm ngày 2026-12-26:** D22 (gói 0.4.0-rc1 đã dựng, xem `release-0.4.0-rc1/README.md`); D7/D19 (WP8c phát triển trên nhánh riêng `feature/phase6c-wp8c-suggestions`, không vào gói 0.4.0). G1-A và G1-B vẫn **chưa** duyệt.

**PO chốt D17 (2026-12-26):** giữ Gợi ý thông minh trong Kho kiến thức, không tạo tab thứ sáu. PO ghi nhận WP8c Development Complete (Local) và mở Phase 08 ở mức Discovery và PRD.

## 2. Có thể quyết cùng lúc

| # | Quyết định | Lựa chọn | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|---|
| **D5** | Đưa sản phẩm vào `main` (`MERGE_PLAN.md`) | (a) Merge PR xếp chồng từ dưới lên. (b) Một PR từ nhánh cuối. (c) Để sau G1 | **(c)** rồi **(b)** bằng merge commit: nhánh cuối đã chứa toàn bộ lịch sử, ít bước hơn | `main` tiếp tục chỉ có baseline |
| **D6** | Việc trong lúc chờ | **PO đã duyệt #2, #3, #4 (chỉ đặc tả), #5 ngày 2026-12-26; đã xong** | Kết quả: `WP7_TEST_PLAN.md`, `G2_DEPLOY_PLAN.md`, `WP8C_SPEC.md`, `TDR14_PERFORMANCE_REPORT.md` | — |

## 3. Vận hành dev, mỗi mục duyệt riêng

| # | Quyết định | Khuyến nghị |
|---|---|---|
| **D8** (C2) | Giữ hay xoá bài E7 | Xoá qua V3.7 sau khi G1 đạt, trừ khi PO cần làm mẫu |
| **D9** (C11) | Đóng đăng ký tài khoản mới | Đóng khi đủ tài khoản thử |
| **D10** (C7) | Lịch dọn dẹp hằng ngày | Bật sau G1, chạy tay một lần trước |
| **D11** | Dự án Free bị tạm dừng khi không dùng | Kiểm ngay trên Dashboard; chưa cần gói trả phí |
| **D12** (C3) | Khi nào bật lại đồng ý đồng bộ | Sau G2 |

## 4. Sản phẩm, chưa gấp

| # | Quyết định | Ghi chú |
|---|---|---|
| **D13** | "Nghe và đoán từ" | Giọng đọc có sẵn của trình duyệt có thể miễn phí nhưng chưa khảo sát |
| **D14** | Phục hồi bản sửa bị xoá theo (BL-15) | PO đã chấp nhận hệ quả Q1; chỉ làm nếu muốn thay đổi |
| **D15** | Đợt đo với người dùng: Lưu nhanh ≤ 10 giây, phím tắt | Cần khoảng 10 lần đo của PO hoặc người thử |
| **D16** | Extension ID cố định | Cần trước khi cài máy thứ hai |
| **D23** | Người duyệt danh sách tiếng Anh của WP8c | 137 luật ở `WP8C_RULE_LIST.md`; nên duyệt 15 lỗi trước |
| **D18** | Lệnh quay lại backend 0.1.0 | **PO đã duyệt 2026-12-26; đã làm và test ở local.** Dùng trên cloud vẫn cần duyệt riêng |

## 5. Phase 08

PO đã chốt D24–D29 ngày 2026-12-26 (`docs/phase8/PHASE8_PRD.md` §10). P8-WP0 và WP1a (local) đã xong. Trạng thái:

| # | Quyết định | Khuyến nghị |
|---|---|---|
| D30 | Duyệt Source Registry | **Đã duyệt** 2026-12-26: nhóm A, B; chưa dùng C; loại D |
| D31 | Email hỏi quyền Interaction Design Foundation | **Hoãn** theo PO; không chặn tiến độ |
| D32 | Tên và phạm vi kho riêng | **Đã chốt**: `english-os-daily`, chỉ công cụ và danh sách công khai; PO đã tạo |
| D33 | P8-WP1b: tạo kho và chạy thử trên GitHub | **Đã duyệt và xong** 2026-12-26 (`docs/phase8/PHASE8_WP1B_REPORT.md`) |
| D34 | Bật lịch hằng ngày, WP1c | **Đã duyệt** 2026-12-26; chạy ngầm đến 2027-01-09 |

## 5b. Thông báo qua email

Chi tiết: `docs/mvp/EMAIL_NOTIFICATION_PLAN.md`. Không mục nào chặn việc làm ở local.

| # | Quyết định | Khuyến nghị |
|---|---|---|
| D36 | Nhà cung cấp gửi thư | Resend với tên miền phụ nếu PO có tên miền; không có thì Gmail SMTP, App Password riêng |
| D37 | Bật pg_cron và pg_net trên dev | Duyệt cùng cổng EM1, sau G1-B và G2 |
| D38 | Gửi thư thật đầu tiên | Duyệt riêng ở cổng EM2, sau 48 giờ chạy thử không gửi |

## 6. Không cần quyết lại

Q1–Q4, D17, ADR-0007, bản 0015 của Codex, hoãn WP8-F04, giữ prototype WP-UX V2, đóng băng V3.6 và V3.7.
