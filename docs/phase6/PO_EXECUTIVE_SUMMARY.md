# Tóm tắt cho PO

Ngày 2026-12-26 · mã nguồn `819adc6` · tài liệu trên `feature/g1-readiness-preparation`

## Dự án đang ở đâu

Phần phát triển của Phase 6B và 6C gần xong ở máy local, còn WP7 (bạn đã hoãn) và WP8c (chưa làm). **Chưa phần nào chạy trên Supabase dev và chưa ai nghiệm thu độc lập bản hiện tại.** G1 vẫn NO-GO.

| Đếm được | Kết quả |
|---|---|
| Work package Phase 6 làm xong ở local | 9/13 |
| Work package bạn đã chấp nhận dứt điểm | 3/13 |
| Yêu cầu sản phẩm có ở local | 13/14 (thiếu gợi ý theo luật) |
| Tiêu chí nghiệm thu 6B, 6C đủ bằng chứng | 11/22 |
| Test tự động, developer báo cáo | 1143/1143 |

Không có phần trăm toàn dự án: Master Roadmap Phase 00–10 không có trong repo nên không có mẫu số.

## Đã xong

- **Trên dev:** database nền, backend 0.1.0, đăng nhập OTP, đồng bộ cơ bản với dữ liệu tổng hợp và một bài STUDY4.
- **Ở local:** kho kiến thức, Lưu nhanh, ôn tập, tổng kết phiên, Dashboard V3.8, đồng bộ kiến thức mới, migration tới 0017.

## Đang bị chặn

1. Codex và Antigravity chưa có báo cáo cho `819adc6`.
2. G1 cần thêm: bản sao lưu đã thử khôi phục, quyết định của bạn, PAT mới.

## Tôi tìm thấy gì mới

- **PAT quá hẹp sẽ làm một bước kiểm của G1 báo lỗi giả.** Cần quyết quyền trước.
- **Dự án Supabase Free có thể đã bị tạm dừng** vì hơn một tuần không dùng. Bạn xem giúp trên Dashboard.
- **Runbook viết cho macOS/Linux, máy nghiệm thu là Windows.** Đã soạn lệnh thay thế, chưa chạy thử.
- **"G3" có hai nghĩa** trong hai tài liệu.

Tôi chưa sửa runbook vì nó đang được nghiệm thu.

## Cần bạn quyết

| # | Câu hỏi | Khuyến nghị |
|---|---|---|
| D1 | Duyệt G1 một hay hai lần | Hai: chuẩn bị và sao lưu trước, ghi sau |
| D2 | Sửa runbook theo 8 điểm | Có, sau khi Antigravity đọc |
| D3 | G3 là gì | Dữ liệu thử cho WP7; phát hành 0.4.0 đặt tên riêng |
| D4 | Master Roadmap | Gửi bản gốc |
| D6 | Việc trong lúc chờ | Đã duyệt và xong 2026-12-26: kế hoạch WP7, hồ sơ G2, đặc tả WP8c, đo hiệu năng local |

Danh sách đủ: [`PO_DECISION_REQUIRED.md`](PO_DECISION_REQUIRED.md).

## Thứ tự đề xuất

QA độc lập → G1-A → G1-B → G2 → WP7 → phát hành extension 0.4.0. Song song: đặc tả WP8c, viết mã sau khi có báo cáo Codex. Phase 08 chờ roadmap.

## Tài liệu

[Trạng thái từng Phase](PROJECT_PROGRESS_MASTER_STATUS.md) · [Chức năng](COMPLETE_FEATURE_INVENTORY.md) · [Mức hoàn thành](PROJECT_COMPLETION_ASSESSMENT.md) · [Gói G1](G1_PO_DECISION_PACKAGE.md) · [Checklist G1](G1_READINESS_CHECKLIST.md) · [Rủi ro G1](G1_RISK_REGISTER.md) · [Nợ kỹ thuật](TECHNICAL_DEBT_REGISTER.md) · [Kế hoạch liên tục](DEVELOPMENT_CONTINUITY_PLAN.md) · [Giai đoạn tiếp](NEXT_PHASE_PREPARATION.md) · [Quyết định](PO_DECISION_REQUIRED.md) · [Phối hợp Agent](MULTI_AGENT_COORDINATION_STATUS.md) · [Kế hoạch WP7](WP7_TEST_PLAN.md) · [Hồ sơ G2](G2_DEPLOY_PLAN.md) · [Đặc tả WP8c](WP8C_SPEC.md) · [Số đo hiệu năng](TDR14_PERFORMANCE_REPORT.md)
