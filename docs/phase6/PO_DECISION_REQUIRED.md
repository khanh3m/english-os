# Quyết định cần PO

Ngày 2026-12-26. Xếp theo mức ảnh hưởng tới tiến độ. Khuyến nghị là của Claude Code.

## 1. Cần sớm

| # | Quyết định | Lựa chọn | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|---|
| **D1** | Cách duyệt G1 | (a) Một lần cho cả runbook. (b) Hai lần: G1-A chuẩn bị và sao lưu, G1-B ghi | **(b)**, chỉ sau khi Antigravity đạt 0017. Không duyệt ghi khi chưa thử khôi phục | G1 chờ |
| **D2** | Sửa runbook theo RB-01…RB-08 | (a) Sửa sau khi Antigravity đọc. (b) Giữ nguyên | **(a)**. RB-01 làm bước 9 báo lỗi giả nếu PAT hẹp | Có thể dừng giữa phiên G1 |
| **D3** | G3 nghĩa là gì | (a) Dữ liệu tổng hợp cho WP7, theo roadmap. (b) Phát hành 0.4.0, theo runbook | **(a)** giữ G3 đúng roadmap; đặt tên riêng cho việc phát hành, ví dụ "R1" | Hai Agent có thể hiểu khác nhau khi PO nói "duyệt G3" |
| **D4** | Master Roadmap Phase 00–10 | PO gửi bản gốc, hoặc yêu cầu soạn bản nháp để PO sửa | **Gửi bản gốc**. Thiếu nó không tính được tiến độ toàn dự án và không biết mục tiêu Phase 08 | Phase 08 không chuẩn bị được |

## 2. Có thể quyết cùng lúc

| # | Quyết định | Lựa chọn | Khuyến nghị và lý do | Nếu chưa quyết |
|---|---|---|---|---|
| **D5** | Đưa sản phẩm vào `main` | (a) Merge PR xếp chồng từ dưới lên. (b) Một PR từ nhánh cuối. (c) Để sau G1 | **(c)** rồi **(b)** bằng merge commit: nhánh cuối đã chứa toàn bộ lịch sử, ít bước hơn | `main` tiếp tục chỉ có baseline |
| **D6** | Việc trong lúc chờ | **PO đã duyệt #2, #3, #4 (chỉ đặc tả), #5 ngày 2026-12-26; đã xong** | Kết quả: `WP7_TEST_PLAN.md`, `G2_DEPLOY_PLAN.md`, `WP8C_SPEC.md`, `TDR14_PERFORMANCE_REPORT.md` | — |
| **D7** | WP8c | (a) Viết đặc tả ngay, viết mã sau báo cáo Codex. (b) Chờ G1 | **(a)**. Không phụ thuộc cloud | R9 chưa có |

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
| **D18** | Lệnh quay lại backend 0.1.0 | Cho thêm lệnh `rollback` có test trước G2. Công cụ hiện tại không deploy lại được 0.1.0 sau G1 |
| **D19** | Bắt đầu bước 1 của WP8c | Bộ trích và danh sách tự soạn, không đụng mã Codex đang kiểm |

## 5. Không cần quyết lại

Q1–Q4, ADR-0007, bản 0015 của Codex, hoãn WP8-F04, giữ prototype WP-UX V2, đóng băng V3.6 và V3.7.
