# Quyết định cần PO

Ngày 2026-12-26. Xếp theo mức ảnh hưởng tới tiến độ. Khuyến nghị là của Claude Code.

## 1. Cần sớm

| # | Quyết định | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|
| **D20** | Duyệt **G1-A** | Duyệt sau khi Antigravity rà runbook mới. Không ghi gì vào dev và không cần PAT | Chưa có bản sao lưu đã thử; dự án có thể tiếp tục bị tạm dừng |
| **D21** | Duyệt **G1-B** | Chưa duyệt lúc này. Đợi G1-A đạt. QA của Codex đã đạt | Dev giữ 0.2.0 |
| **D4** | Master Roadmap Phase 00–10 | **Gửi bản gốc**. Thiếu nó không tính được tiến độ toàn dự án và không biết mục tiêu Phase 08 | Phase 08 không chuẩn bị được |

**Đã được PO chỉ đạo ngày 2026-12-26, không cần quyết lại:** D1 (tách G1-A và G1-B), D2 (sửa runbook theo RB-01…RB-08), D3 (G3 = dữ liệu WP7; phát hành = R1). Cả ba đã áp vào runbook ở dạng bản chuẩn bị.

## 2. Có thể quyết cùng lúc

| # | Quyết định | Lựa chọn | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|---|
| **D5** | Đưa sản phẩm vào `main` (`MERGE_PLAN.md`) | (a) Merge PR xếp chồng từ dưới lên. (b) Một PR từ nhánh cuối. (c) Để sau G1 | **(c)** rồi **(b)** bằng merge commit: nhánh cuối đã chứa toàn bộ lịch sử, ít bước hơn | `main` tiếp tục chỉ có baseline |
| **D6** | Việc trong lúc chờ | **PO đã duyệt #2, #3, #4 (chỉ đặc tả), #5 ngày 2026-12-26; đã xong** | Kết quả: `WP7_TEST_PLAN.md`, `G2_DEPLOY_PLAN.md`, `WP8C_SPEC.md`, `TDR14_PERFORMANCE_REPORT.md` | — |
| **D7** | WP8c | **SPEC COMPLETE.** Điều kiện Codex đã đạt; chỉ còn PO duyệt phạm vi | Duyệt được từ bây giờ nếu muốn tận dụng thời gian chờ G1. Làm trên nhánh mới, không vào gói 0.4.0 | R9 chưa có |
| **D22** | Commit đóng gói cho R1 | Duyệt hoặc không | Duyệt được từ bây giờ, làm trước WP7, để WP7 chạy trên đúng gói sẽ phát hành (`RELEASE_0_4_0_PLAN.md` §2) | WP7 phải chạy lại một phần |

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
| **D17** | Vị trí màn "Gợi ý" của WP8c | Tab riêng như bản đã duyệt, hoặc mục con trong Kho. Khuyến nghị mục con vì panel đã có 5 tab |
| **D18** | Lệnh quay lại backend 0.1.0 | **PO đã duyệt 2026-12-26; đã làm và test ở local.** Dùng trên cloud vẫn cần duyệt riêng |
| **D19** | Bắt đầu bước 1 của WP8c | Theo D7 |

## 5. Không cần quyết lại

Q1–Q4, ADR-0007, bản 0015 của Codex, hoãn WP8-F04, giữ prototype WP-UX V2, đóng băng V3.6 và V3.7.
