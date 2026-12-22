# ENGLISH OS · Bàn giao cho Claude Code sau tiếp quản G1

**PO đã kết thúc điều chuyển. Codex trở lại Independent QA Engineer và STANDBY.** Các lần chạy dưới đây do bên phát triển thực hiện. Antigravity phụ trách nghiệm thu độc lập phần production do Codex viết. **G1 vẫn NO-GO.** Chưa chạy G1/G2/G3, không deploy, không thao tác Supabase remote, không merge main.

## Điểm tiếp tục

Dùng [codex/integration-g1-0015-wp8](https://github.com/khanh3m/english-os/tree/codex/integration-g1-0015-wp8). Checkpoint mới nhất trước commit chỉ chứa tài liệu bàn giao này là `13759a8c032ab6739b60ab089ff114cc54b487af`. Mã đã test là `914e7485ae862723417b92851eaf256a67eba537`. Lấy SHA commit bàn giao bằng `git log -1 --format=%H -- docs/phase6/CONTINUATION_HANDOFF_FOR_CLAUDE.md` trên nhánh tích hợp. Không cần ghép lại.

|Mốc|Commit|
|---|---|
|WP6 + ADR-0007, feature/phase6c-wp6-session-summary|944fec85b5c3b92f0b974023a5052295ce757bf5|
|Audit độc lập trên WP6, antigravity/g1-migration-readiness-audit|c8b4787f8ec6d0122805d25e2cf600bb0a14cf0a|
|Bản sửa G1|ba88a75c91aec28266ce06443610882ec0561b80|
|codex/dev-g1-stabilization-0015, kèm báo cáo|e91401ba84a952e59fe493002f6c0a0977ac3764|
|WP8 nguồn, feature/phase6c-wp8-dashboard-v38|c1c765454fb6443f822f3121481e9774bf6e0523|

## Đã hoàn thành

- DB local 0.3.4, 21 bảng, SRS v2. Migration tiến 0015 tuần tự hoá xoá và ingest snapshot, tạo profile trước khi ghi yêu cầu privacy và gộp reviewId trước replay. 0001–0014, V3.6, V3.7 giữ nguyên. Kiểm từ root bằng `sha256sum -c docs/phase6/g1-0015-evidence/checksums.sha256`.
- Bổ sung metadata guard, capabilities.srsAlgorithmVersion và kiểm thử. WP6-E10 đo ba nút cùng khung hình, giữ nguyên kiểm tràn. WP8 Dashboard chỉ đọc, giữ frontend và ngưỡng 0.3.3 cho hai endpoint đọc, full G1 là 0.3.4. Không đổi Q1, WP-UX V2 hay phạm vi thu thập STUDY4.
- [Regression tích hợp](g1-0015-evidence/integration-914e748.txt) đạt **1.062/1.062** gồm pgTAP 405, DB Node 89, unit 358, DOM 29, E2E 77, backend 97 và Edge 7. Các ca 37 và 75 đạt. Dùng PG17 native, GoTrue Docker, Edge native, adapter TLS và Chrome for Testing 159, dữ liệu tổng hợp. 22/22 [probe chuyển thể](g1-0015-evidence/probes.txt) đạt trước tích hợp, không cộng vào 1.062. Xem [kết quả và sai lệch môi trường](G1_STABILIZATION_TEST_REPORT.md).
- Không còn lượt test đang chạy. Đã dừng stack, lưu bằng chứng, tách ảnh sinh bởi test khỏi ảnh chuẩn. Không thay đổi báo cáo QA lịch sử.

## Đang chờ và finding mở

|Mục|Tình trạng và việc cần làm|
|---|---|
|G1-F01…04|Đã sửa và kiểm local. Chờ Antigravity xác nhận độc lập, lưu ý khác biệt harness ở khoá, số migration và hạn mức privacy. Không tự đóng finding.|
|WP6-F04|E10 đạt cả trên đối chứng và ứng viên ở máy Codex. Chưa chứng minh hết flaky. Chạy lặp đủ file và lưu trace ở sáu tổ hợp theme/width.|
|CX-G1-01|Trước tích hợp, E2E 37 đọc chuỗi rỗng thay cho BAN_NHAP_CHUA_LUU sau STATE_CHANGED. Chạy lại cả file đạt 14/14, tích hợp đạt 77/77. Chưa chứng minh mất dữ liệu lưu trữ. Cần ghi trace autosave và render.|
|WP12-F-01, WP12-F-02, BL-14, IDA-06-004|Giữ trạng thái theo audit, ngoài đợt sửa này. WP8-F04 vẫn hoãn tối ưu kho lớn.|
|G1/G2/G3|Runbook cũ tới 0014 chưa đủ cho 0015. Chưa xác minh proxy, collation và backup thực tế trên cloud. Cần PO duyệt riêng. Không có thay đổi production đang viết dở.|

## Thứ tự tiếp tục cho Claude

1. Đối chiếu SHA và diff từ 914e748. Xem [thay đổi](G1_STABILIZATION_REPORT.md) và [ma trận](G1_FINDING_CLOSURE_MATRIX.md). Giữ nguyên checkpoint và nhánh audit.
2. Nhận kết quả Antigravity theo [gói re-QA](G1_REQA_HANDOFF.md). Ưu tiên concurrent delete/ingest, tombstone, RLS, profile mới, replay trùng, nâng cấp 10→15, restore và guard SRS. Dùng cluster tách biệt cho role LOGIN và test pre-5b NOLOGIN.
3. Tái hiện CX-G1-01 bằng trọn file sidepanelTabs.e2e.test.js để có fixture. Không nới assertion. Chỉ sửa tiếp theo phân công của PO. Không mở WP8c hay Phase 08.
4. Trước mọi đề xuất vận hành, cập nhật kế hoạch 15 migration với điểm dừng tại 14, người giữ backup, kiểm tra sau restore và quy trình xử lý sai lệch. Đợi PO quyết định. Không dùng tài liệu này làm lệnh triển khai.
