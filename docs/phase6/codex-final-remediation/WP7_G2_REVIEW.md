# Rà soát WP7 và G2

Đọc WP7_TEST_PLAN.md và G2_DEPLOY_PLAN.md tại cd05f38c58f03b310ee49921c1202f31ba588118. Đánh giá dưới đây dựa trên tài liệu và regression local tại 819adc6. Chưa thực hiện quy trình trên dev.

| Chủ đề | Bằng chứng trong kế hoạch và local | Nhận xét cho PO |
|---|---|---|
| Nâng 0.3.1 lên 0.4.0 | M9 kiểm hai phiên bản cùng tồn tại. E2E ca 45 nâng cấp tại chỗ, giữ dữ liệu và chạy migration. | Nên thêm bước dùng bản sao profile cũ, đếm và so ID trước/sau nâng cấp tại chỗ, giữ một profile 0.3.1 làm đối chứng. |
| Hai thiết bị, offline và retry | M1–M5 kiểm lan truyền, sửa/ôn đồng thời, ngắt giữa lô và đóng Chrome. E1–E3 có retry, xung đột và đếm phía server. | Kịch bản có kết quả định lượng. M5 trên Chrome/dev và công cụ §5 còn cần bằng chứng lúc thực hiện. |
| Xoá và chống hồi sinh | M6–M8 kiểm sửa chưa gửi trên thiết bị offline, xoá nhóm và toàn bộ. Có điều kiện dừng khi xuất hiện mục cũ, dữ liệu E7 thay đổi hoặc mất dữ liệu. | Lưu danh sách ID và số bản ghi trước/sau mỗi lượt offline/online để truy nguyên sai lệch. |
| Dashboard | M11 đối chiếu số mục, đến hạn, lượt ôn với panel. G2 kiểm version, bốn route mới, 401 và client cũ. FE8 local dùng tài khoản tổng hợp, API thật, có request muộn. | 401 và /health chưa chứng minh đường đọc sau đăng nhập. Ghi bằng chứng M11 trên V3.8 kết nối sau G2 với dữ liệu tổng hợp đã đồng bộ, kiểm trang trống của tài khoản B. |
| Consent, tenant isolation | WP7 dùng tài khoản thử riêng, bật consent và nêu điều kiện dừng khi thấy dữ liệu khác tài khoản. Các ca ACC/EXT/P4 local đã kiểm auth, đồng bộ và cách ly. | Thêm bước chủ động trên hai tài khoản tổng hợp: thu hồi consent khi còn hàng đợi, kết nối lại và kiểm số dòng; đổi sang B và đối chiếu ID trước/sau. |
| Phục hồi khi G2 lỗi | §5 trình bày các phương án quay lại 0.1.0 cùng dấu hiệu phải dừng. §8 dẫn kết quả tương thích local. | Chốt phương án cụ thể và bằng chứng diễn tập trước quyết định deploy. |

Đề nghị dùng kế hoạch để chuẩn bị WP7. G2 và phát hành extension cần quyết định riêng của PO theo các điều kiện trong runbook. Phạm vi rà soát này không xác nhận độ trễ mạng thực, quyền trên dev hay nghiệm thu migration.
