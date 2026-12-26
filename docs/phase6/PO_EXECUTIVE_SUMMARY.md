# Tóm tắt cho PO

Ngày 2026-12-26 · mã nguồn `819adc6` · tài liệu trên `feature/g1-readiness-preparation`

## Dự án đang ở đâu

Phần phát triển của Phase 6B và 6C gần xong ở máy local, còn WP7 (bạn đã hoãn) và WP8c (chưa làm). **Chưa phần nào chạy trên Supabase dev.** Antigravity đã nghiệm thu phần database ở local (CONDITIONAL GO); Codex đã nghiệm thu ứng dụng ở local (PASS, 1143/1143, ba finding đã đóng). G1 chưa được duyệt thực thi.

| Đếm được | Kết quả |
|---|---|
| Work package Phase 6 làm xong ở local | 9/13 |
| Work package bạn đã chấp nhận dứt điểm | 3/13 |
| Yêu cầu sản phẩm có ở local | 13/14 (thiếu gợi ý theo luật) |
| Tiêu chí nghiệm thu 6B, 6C đủ bằng chứng | 11/22 |
| Test tự động, developer báo cáo | 1143/1143, Codex chạy lại đạt |

Không có phần trăm toàn dự án: Master Roadmap Phase 00–10 không có trong repo nên không có mẫu số.

## Đã xong

- **Trên dev:** database nền, backend 0.1.0, đăng nhập OTP, đồng bộ cơ bản với dữ liệu tổng hợp và một bài STUDY4.
- **Ở local:** kho kiến thức, Lưu nhanh, ôn tập, tổng kết phiên, Dashboard V3.8, đồng bộ kiến thức mới, migration tới 0017.

## Đang bị chặn

1. Runbook mới cần Antigravity rà lại.
2. G1 cần: dự án dev hoạt động, bản sao lưu đã thử khôi phục, hai lần duyệt của bạn, PAT mới.

## Điều cần biết

- **PAT của G1 chỉ cần Project đọc và Database đọc/ghi.** Bước kiểm từng báo lỗi giả đã chuyển sang G2.
- **Dự án Supabase Free có thể đã bị tạm dừng** vì hơn một tuần không dùng. Bạn xem giúp trên Dashboard.
- **Runbook đã có lệnh cho Windows.** Đã chạy thử bằng PowerShell trên Linux, chưa chạy trên máy Windows.
- **Không có đường quay về extension 0.3.1** sau khi lên 0.4.0. Dữ liệu không mất, nhưng 0.3.1 không mở được kho mới.

## Cần bạn quyết

| # | Câu hỏi | Khuyến nghị |
|---|---|---|
| D20 | Duyệt G1-A (kiểm tra, sao lưu, diễn tập) | Có, sau khi Antigravity rà runbook mới |
| D21 | Duyệt G1-B (áp migration) | Chưa: đợi G1-A đạt |
| D4 | Master Roadmap | Gửi bản gốc |
| D6 | Việc trong lúc chờ | Đã duyệt và xong 2026-12-26: kế hoạch WP7, hồ sơ G2, đặc tả WP8c, đo hiệu năng local |

Danh sách đủ: [`PO_DECISION_REQUIRED.md`](PO_DECISION_REQUIRED.md).

## Thứ tự đề xuất

Antigravity rà runbook → G1-A → G1-B → G2 → G3 (WP7) → R1 (phát hành 0.4.0) → merge theo kế hoạch. WP8c giữ ở đặc tả. Phase 08 chờ roadmap.

## Tài liệu

**Mới:** [Báo cáo sẵn sàng vận hành](G1_OPERATIONAL_READINESS_REPORT.md) · [Runbook G1](WP1_G1_MIGRATION_PLAN.md) · [Khép RB-01…08](G1_RUNBOOK_CLOSURE_MATRIX.md) · [Việc PO tự làm](PO_WINDOWS_DASHBOARD_ACTIONS.md) · [Phát hành 0.4.0](RELEASE_0_4_0_PLAN.md) · [Kế hoạch merge](MERGE_PLAN.md) · [Phiếu WP7](WP7_COMPUTER_USE_CHECKLIST.md)

[Trạng thái từng Phase](PROJECT_PROGRESS_MASTER_STATUS.md) · [Chức năng](COMPLETE_FEATURE_INVENTORY.md) · [Mức hoàn thành](PROJECT_COMPLETION_ASSESSMENT.md) · [Gói G1](G1_PO_DECISION_PACKAGE.md) · [Checklist G1](G1_READINESS_CHECKLIST.md) · [Rủi ro G1](G1_RISK_REGISTER.md) · [Nợ kỹ thuật](TECHNICAL_DEBT_REGISTER.md) · [Kế hoạch liên tục](DEVELOPMENT_CONTINUITY_PLAN.md) · [Giai đoạn tiếp](NEXT_PHASE_PREPARATION.md) · [Quyết định](PO_DECISION_REQUIRED.md) · [Phối hợp Agent](MULTI_AGENT_COORDINATION_STATUS.md) · [Kế hoạch WP7](WP7_TEST_PLAN.md) · [Hồ sơ G2](G2_DEPLOY_PLAN.md) · [Đặc tả WP8c](WP8C_SPEC.md) · [Số đo hiệu năng](TDR14_PERFORMANCE_REPORT.md)
