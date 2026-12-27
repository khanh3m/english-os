# ENGLISH OS MVP — Critical path 27–31/12/2026

Lập ngày 2026-12-26. Đích: **PO dùng được hằng ngày trên máy của mình trước 31/12**.

## Checkpoint đã rà trên GitHub

| Ai | SHA | Kết luận |
|---|---|---|
| Codex | `c4f5fe3` | Phase 6C trên `819adc6`: PASS local |
| Antigravity | `f3d4939` | G1-A **READY**. G1-B **NOT READY YET**: chờ G1-A đạt và 3 điểm vận hành |
| Claude Code | `66c2f82` | Đã sửa OPS-F01…F04, chờ Antigravity rà lại |
| Claude Code | `f05a0ef` | WP8c, extension 0.5.0 xem trước, chờ QA |

## MVP gồm gì

| Có | Không có trong MVP |
|---|---|
| Extension 0.4.0 trên STUDY4: thu thập, Kho, ôn tập, tổng kết phiên | WP8c / extension 0.5.0 |
| Đồng bộ cloud lên `english-os-dev` (G1 → G2) | WP9 sửa trên web, WP10 |
| Web: Hôm nay, Kho, Ôn tập, Tiến độ, Lịch sử, Daily | AI trả phí, chấm phát âm |
| Listening & Shadowing cơ bản; LAC Coach theo luật | Ứng dụng điện thoại, nhiều người dùng |
| Gói cài trên Windows, sao lưu, hướng dẫn một trang | Thông báo qua email: làm sau MVP, xem mục dưới |

## Đường găng

Cloud là đường găng. Phần này phụ thuộc PO, không rút ngắn được bằng viết code nhanh hơn.

| Ngày | PO | Claude Code | Codex | Antigravity |
|---|---|---|---|---|
| 27/12 | **Duyệt G1-A**, làm A0–A6 trên Windows | Listening & Shadowing, LAC Coach; nhánh tích hợp MVP | QA V3.9 | Rà OPS-F01…F04 |
| 28/12 | Gửi kết quả A6. **Duyệt G1-B** nếu đạt | Chạy G1-B theo runbook; sửa lỗi QA | QA Listening, Coach | Rà bằng chứng G1-A |
| 29/12 | **Duyệt G2** | Deploy backend 0.2.0; gói Windows | Tiếp tục QA web | Kiểm sau G1-B |
| 30/12 | **Duyệt G3**, thử 2 profile Chrome | Sửa lỗi; quyết bật nguồn Daily | Kiểm WP7 | Rà bảo mật gói MVP |
| 31/12 | **Duyệt R1**, cài 0.4.0 | Phát hành MVP | Kiểm gói cuối | — |

**Cập nhật 27/12:** PO báo G1-A và G1-B xong sớm hơn lịch. Trong repo chưa có bằng chứng, nên cổng kế tiếp (bật lại đồng bộ, G2) chờ kết quả [`G1B_HAU_KIEM.md`](G1B_HAU_KIEM.md) và Antigravity rà lại.

Trễ G1-A một ngày thì đồng bộ cloud trễ một ngày. **Phương án lùi:** nếu tới hết 29/12 chưa qua G2, phát hành MVP local: extension 0.4.0 lưu trên máy, web chưa có số liệu học thật, cloud bổ sung sau. Không bỏ cổng nào để kịp hạn.

## Sau đường găng: thông báo qua email

PO chọn email làm kênh thông báo duy nhất (2026-12-27). **EN-1…EN-4 xong ở local**, chờ QA độc lập. Thiết kế, backlog EN-0…EN-7 và tiêu chí N1–N14: [`EMAIL_NOTIFICATION_PLAN.md`](EMAIL_NOTIFICATION_PLAN.md).

Thứ tự bắt buộc: G1-A → G1-B → kiểm sau triển khai → G2 → EM1 (chạy thử, không gửi) → EM2 (gửi thật). Phần local làm khi không có lỗi QA hay việc G1/G2 đang chờ, trên nhánh riêng. Migration 0018 không vào nhánh chạy G1.

## Việc cần PO quyết

| # | Quyết định | Khuyến nghị |
|---|---|---|
| D20 | G1-A | **Đã duyệt 2026-12-26**, tại commit `66c2f82`. PO chạy theo `G1A_PHIEU.md` |
| D35 | Bật nguồn Daily thật trước khi WP1c đủ 14 ngày | Quyết ngày 30/12, khi có 3 đêm chạy (27–29/12). WP1c vẫn đếm đủ 14 ngày. Chưa duyệt thì Daily dùng danh sách mẫu và bài bền lâu |
| D36 | Nhà cung cấp gửi email thông báo | **Đã chốt 2026-12-27: Gmail SMTP**, App Password riêng |
