# Đọc trước khi tiếp tục ENGLISH OS

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

1. Mốc 944fec8 WP6 → ba88a75 G1 stabilization trên codex/dev-g1-stabilization-0015. Không sửa 0001–0014. SHA 0015 là 40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2. Xem [tóm tắt thay đổi](G1_STABILIZATION_REPORT.md).
2. WP8 nguồn feature/phase6c-wp8-dashboard-v38 tại c1c7654. Nhánh tích hợp dự kiến codex/integration-g1-0015-wp8. Kiểm HEAD của nhánh đó và báo cáo tích hợp trước khi làm tiếp. Không lấy WP8 đơn lẻ để ghi đè routes.js. Giữ hai endpoint đọc và capability mới trong sync/status. Kiểm SRS v2, mốc minDb 0.3.3 của Dashboard và full G1 0.3.4.
3. [Kết quả](G1_STABILIZATION_TEST_REPORT.md), [ma trận](G1_FINDING_CLOSURE_MATRIX.md), [hướng dẫn re-QA](G1_REQA_HANDOFF.md). Ưu tiên tái hiện CX-G1-01 với đầy đủ fixture, chạy lặp E10 và kiểm lại F01–04 bằng oracle độc lập. Không suy ra đã hết flaky. Không đóng thay Antigravity.
4. NO-GO G1. Chưa vận hành G1/G2/G3. Không dùng kế hoạch cũ đến 0014 để chạy gói 0015. Cần đề xuất runbook mới cho PO, gồm kiểm collation, backup/restore, đối chiếu 15 checksum, 21 bảng, SRS=2 và xử lý khi dừng ở 14. Không tự rollback hoặc deploy. Không thay đổi Q1, ADR-0007, prototype WP-UX V2, WP8-F04, quyền STUDY4. WP8c và Phase 08 chưa duyệt.
