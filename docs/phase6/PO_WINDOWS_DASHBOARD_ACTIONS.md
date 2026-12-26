# Việc PO cần tự làm trên Windows và Supabase Dashboard

Ngày 2026-12-26. Đánh dấu khi xong. **Không gửi mật khẩu, PAT, mã OTP hay file dump vào chat.** Chi tiết lệnh nằm trong tài liệu ghi ở cột cuối.

## Làm được ngay (chỉ xem, không cần duyệt)

| # | Nơi | Việc | Chi tiết |
|---|---|---|---|
| ☐ 1 | Dashboard | Xem `english-os-dev` đang hoạt động hay Paused. Nếu Paused: Restore | Runbook A0 |
| ☐ 2 | Dashboard | Data API → Exposed schemas: `eos` không có trong danh sách | Runbook A3 |
| ☐ 3 | Windows | Kiểm Git, Node ≥ 20, Docker Desktop | Runbook A1 |
| ☐ 4 | GitHub | (Nên làm) Settings → tắt Squash và Rebase merge | `MERGE_PLAN.md` §7 |

## G1-A — sau câu "Duyệt G1-A"

| # | Nơi | Việc | Chi tiết |
|---|---|---|---|
| ☐ 5 | Windows | Tạo `eosdb`, lấy mã, `npm.cmd ci`, kiểm 7 SHA-256 | A1, A2 |
| ☐ 6 | Extension | Tạm dừng đồng bộ trên mọi thiết bị | A3 |
| ☐ 7 | SQL Editor | 5 truy vấn kiểm | A3 |
| ☐ 8 | Windows | Dump, giới hạn quyền thư mục | A4 |
| ☐ 9 | SQL Editor | Hai ảnh chụp, truy vấn mốc lô lần hai | A4 |
| ☐ 10 | Windows | Diễn tập khôi phục, mã thoát 0 | A5 |
| ☐ 11 | Chat | Gửi phần `checks` và phiếu. Không gửi dump | A6 |

## G1-B — sau câu "Duyệt G1-B"

| # | Nơi | Việc | Chi tiết |
|---|---|---|---|
| ☐ 12 | Dashboard | Tạo PAT: Project đọc, Database đọc/ghi, chỉ dự án dev, hạn ngắn | Runbook §2 |
| ☐ 13 | Biểu mẫu bảo mật | Nhập PAT khi Claude mở biểu mẫu | §2 |
| ☐ 14 | SQL Editor | Chạy lại bước 0, 3; xem Exposed schemas; trả lời "tiếp tục áp migration" | Bước 0–4 |
| ☐ 15 | SQL Editor | Truy vấn A, B, ảnh chụp sau, parity, bước 10; xem lại Exposed schemas | Bước 6–10 |
| ☐ 16 | Dashboard | **Thu hồi PAT**; xoá network secret | Bước 11 |
| ☐ 17 | Extension | Bỏ tạm dừng đồng bộ | A3 |

## G2, WP7, R1 — mỗi cổng duyệt riêng

| # | Nơi | Việc | Chi tiết |
|---|---|---|---|
| ☐ 18 | Dashboard | PAT mới cho G2 (quyền khác G1); thu hồi khi xong | `G2_DEPLOY_PLAN.md` §3 |
| ☐ 19 | Chrome | Sau G2: 0.3.1 và V3.7 vẫn dùng được | G2 bước 9 |
| ☐ 20 | Dashboard | Tạo tài khoản thử **trước khi** đóng đăng ký mới | `WP7_TEST_PLAN.md` §2 |
| ☐ 21 | Dashboard | Thêm origin của profile thử vào `EOS_ALLOWED_ORIGINS`, giữ origin cũ | WP7 §3 |
| ☐ 22 | Windows | Hai profile thử, tự nhập OTP | `WP7_COMPUTER_USE_CHECKLIST.md` |
| ☐ 23 | Windows | Xuất JSON, sao chép thư mục, nâng cấp 0.4.0 | `RELEASE_0_4_0_PLAN.md` §4 |

## Dọn sau cùng

| # | Việc |
|---|---|
| ☐ 24 | Xoá dump và ảnh chụp 30 ngày sau G1 |
| ☐ 25 | Quyết bài E7 (D8), đóng đăng ký mới (D9), lịch dọn dẹp (D10) |
