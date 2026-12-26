# P8-WP2 — Daily Discovery V3.9

Ngày 2026-12-26 · Nhánh `feature/phase08-wp2-daily-v39` (từ `d9f31e1`)

**Trạng thái: WP2 — Development Complete (Local) — Independent QA Pending — WP1c Gate Pending.**

Trang Daily của V3.9 dùng được đầy đủ ở local. Dữ liệu là danh sách mẫu nhúng trong file; nguồn thật đã viết sẵn bộ nối nhưng **đang tắt**.

## Mở xem

| File | Dùng để |
|---|---|
| [`wp2-demo/english-os-v3.9-demo-lac.html`](wp2-demo/english-os-v3.9-demo-lac.html) | Tải về, bấm đúp để mở. Có "Bảng xem thử" chuyển nhanh giữa các trạng thái |
| [`english-os-v3.9-connected-lac.html`](../../english-os-v3.9-connected-lac.html) | Bản chính. Trang Daily mở trực tiếp được; đăng nhập cloud cần `node backend/scripts/serve-frontend.mjs` rồi mở `http://localhost:8787/v3.9` |

Cả hai là một file HTML, không cần tài nguyên ngoài, nên không có gói kèm.

## Đã làm

| Yêu cầu | Kết quả |
|---|---|
| Tích hợp giao diện Daily hiện có | Giữ thẻ, màu, bìa, LAC của V3.6. Trang Hôm nay hiện đúng hai bài của Daily |
| Chủ đề yêu thích | Hỏi một lần khi mở lần đầu; đổi được trong Sở thích |
| LAC gợi ý | Luật cố định trên máy, không AI: chủ đề yêu thích → độ khó → bài mới → chủ đề lâu chưa gặp |
| Bài mới mỗi ngày | Đổi lúc 21:30 giờ Việt Nam, chỉnh được. Trong ngày giữ nguyên bài |
| Bài dự phòng | Danh sách gần nhất trong 7 ngày, rồi 71 bài bền lâu. Luôn ghi đúng ngày |
| Đã đọc, để sau, ẩn | Lưu trên trình duyệt. Bài đã đọc hoặc ẩn không quay lại trong 30 ngày |
| Nguồn, ngày đăng, link gốc | Có trên mỗi thẻ; không biết thì ghi "Chưa rõ" |
| Đang tải, trống, mất mạng, lỗi | Đủ, thêm "chưa có bài mới" và "đã tắt tải". Lỗi thì vẫn có bài để đọc |
| Sáng/tối, responsive | 280–1280 px |

## Bộ nối nguồn thật

- `remoteEnabled: false` là hằng số trong bản dựng. Không bật được bằng URL, localStorage hay thao tác trong trang. Máy chủ local cũng chưa cho phép tên miền đó trong CSP.
- Khi bật: mỗi ngày tải tối đa một lần `index.json` và tối đa 7 danh sách. Không gửi cookie, sở thích hay lịch sử.
- Mỗi mục được kiểm lại trên trình duyệt: https, đúng tên miền của nguồn đã duyệt, chữ thuần.
- Bật cần ba việc, sau khi PO duyệt: đổi hằng số, thêm `https://raw.githubusercontent.com` vào `connect-src`, dựng lại và chạy lại test.

## Finding Registry

| Mã | Mức | Nội dung | Trạng thái |
|---|---|---|---|
| WP2-F01 | Cao | Bài đã lưu, đã đọc mất khi mở lại trang, vì hàm làm sạch không nhận lại chính kết quả của nó | Đã sửa, có test DC-1, DC-7, DC-10, FE9-3. **Chờ QA độc lập đóng** |
| WP2-F02 | Trung bình | Thao tác nhanh ngay sau khi mở một khung làm khung tự đóng | Đã sửa, test FE9-5 |
| WP2-F03 | Trung bình | Danh sách cũ vẫn mang nhãn "Bài mới" | Đã sửa, test FE9-6 |
| WP2-F04 | Thấp | LAC không chuyển vẻ buồn ngủ khi danh sách tải xong mà không có bài mới | Đã sửa, test FE9-6 |
| WP2-T01 | Khung test | Chromium mất `localStorage` khi tải lại trang `file://` nếu script nạp của Playwright có chạm vào nó. Trang trống cũng bị (13/80), HTTP thì không (0/160) | Test chuyển sang HTTP. Mở V3.9 bằng `file://` không có script nạp: giữ dữ liệu 40/40 |

## Known Limitations

1. Dữ liệu là danh sách mẫu ngày 26/12. Từ tối 27/12 trang sẽ ghi "chưa có bài mới"; từ 2/1 chỉ còn bài bền lâu.
2. Bài đọc mới phần lớn ở mức khó (14/20 bài đo được). Thiết kế và Tài chính ít bài mới.
3. 71 bài bền lâu đã kiểm link, chưa có người đọc duyệt hết.
4. Bài nghe chỉ có từ VOA Learning English, không có ngày đăng.
5. Logistics và Lifestyle chưa có nguồn tự động; trang nói rõ, không tự đổi sang chủ đề khác.
6. Sở thích và bài đã lưu không đồng bộ giữa các máy.
7. Tốc độ đọc 150 từ/phút là giả định, chưa chỉnh được theo người học.
8. "Lịch sử đã lưu" của Daily V3.6 không hiện ở V3.9; dữ liệu cũ vẫn còn trong trình duyệt.
