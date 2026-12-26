# P8-WP2 — Bàn giao nghiệm thu

Ngày 2026-12-26 · Nhánh `feature/phase08-wp2-daily-v39` · [Báo cáo](P8_WP2_REPORT.md) · [Kiểm thử](P8_WP2_TEST_REPORT.md)

## PO xem thử (khoảng 5 phút)

Mở `wp2-demo/english-os-v3.9-demo-lac.html`, vào **Daily Discovery**.

| # | Làm | Mong đợi |
|---|---|---|
| 1 | Chọn Marketing → "Xong, xem bài thôi" | Thẻ ghi "Vì bạn chọn Marketing", có nguồn, ngày đăng, trang gốc |
| 2 | Bấm "Mở bài đọc" | Trang gốc mở ở tab mới |
| 3 | Đánh dấu "Đã đọc" | LAC vui, hỏi có từ nào muốn giữ |
| 4 | "Đổi bài", rồi "Để sau" | Bài khác; bài vào mục Đã lưu |
| 5 | Mở "Bảng xem thử", bấm từng trạng thái | Mỗi trạng thái có lời giải thích, vẫn có bài để đọc |
| 6 | Chuyển giao diện tối, thu hẹp cửa sổ | Đọc được, không tràn ngang |

## Codex — Functional QA

- Chạy lại lệnh trong báo cáo kiểm thử; tự viết ca riêng cho lưu và khôi phục trạng thái (WP2-F01).
- Thử hai tab cùng mở: bản hiện tại **ghi đè theo tab lưu sau cùng**, chưa trộn.
- Bàn phím và trình đọc màn hình thật (test tự động chỉ có axe).
- Chrome trên Windows, mở bằng `file://`.

## Antigravity — Security

- Đưa danh sách độc vào bộ nối (`build({ remote: true })`): tên miền giả, HTML, ký tự đảo chiều, file lớn.
- Xác nhận bản mặc định không gọi mạng và không có đường bật ngoài bản dựng.
- Xác nhận không có thay đổi ở `central-db/`, `backend/supabase/`, `lac-copilot/`.

## Chưa làm

Chưa bật nguồn thật, chưa deploy, chưa merge, chưa kiểm trên Chrome Windows thật.
