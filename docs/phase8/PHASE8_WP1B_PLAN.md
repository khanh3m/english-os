# P8-WP1b — Kế hoạch tạo kho và bật lịch

Ngày 2026-12-26 · **Đã duyệt và đã xong bước 1–5** ([báo cáo](PHASE8_WP1B_REPORT.md)). Bước 6 (bật lịch) chờ PO.

## 1. Mục tiêu

Đưa bộ lấy bài lên kho công khai `english-os-daily`, chạy tay một lần, xác nhận nguồn nào chặn máy chủ GitHub, rồi mới bật lịch.

## 2. Đã chuẩn bị

| Có sẵn | Trạng thái |
|---|---|
| [`daily/wp1b/daily.yml`](../../daily/wp1b/daily.yml): lịch 19:17, 20:47 và kiểm link Chủ nhật 10:23 (giờ Việt Nam) | Là mẫu, **không chạy** trong kho này |
| [`daily/wp1b/export.sh`](../../daily/wp1b/export.sh): chép đúng phần được phép sang kho mới | Đã diễn tập |
| Diễn tập trên kho git tạm ở local | Test 46/46 → tạo danh sách từ feed thật → commit → push → lượt hai tự bỏ qua. Chưa chứng minh gì về GitHub |

## 3. Các bước

| # | Việc | Ai | Dừng nếu |
|---|---|---|---|
| 1 | Tạo kho `english-os-daily`, **công khai** | **PO bấm** trên biểu mẫu tôi mở sẵn | — |
| 2 | Chạy `export.sh`, soát lại từng file, push. Lịch để tắt ở lần push đầu | Tôi | Có file ngoài phạm vi D32 |
| 3 | Ghim hai action của GitHub theo mã commit | Tôi | — |
| 4 | Chạy tay một lượt trên GitHub | PO bấm "Run workflow", hoặc tôi nếu quyền cho phép | Hơn 2 nguồn nhóm A bị chặn → báo PO, không bật lịch |
| 5 | Đọc file kết quả từ một trang web local, đúng cách WP2 sẽ dùng | Tôi | Không đọc được từ trình duyệt |
| 6 | Bật lịch, sang WP1c: chạy ngầm 14 ngày | Tôi, sau khi PO xem kết quả bước 4 | — |

**Hoàn thành khi:** một lượt trên GitHub thành công, có bảng nguồn nào chạy được, và lượt thứ hai trong ngày tự bỏ qua.

## 4. Phạm vi kho (D32 đã chốt)

- **Có:** mã công cụ, cấu hình nguồn, bộ bền vững, danh sách link 30 ngày, nhật ký lượt chạy, test.
- **Không có:** mã sản phẩm, dữ liệu người dùng, bí mật, toàn văn, ảnh, âm thanh, video, thư mục `wp1b/`.
- Quyền duy nhất: lịch được ghi vào chính kho đó.

## 5. Rủi ro

| Rủi ro | Xử lý |
|---|---|
| Nguồn chặn máy chủ GitHub | Các nguồn khác và bộ bền vững vẫn đủ ra danh sách; báo PO |
| Lịch chạy trễ hoặc bị bỏ | Lượt dự phòng 20:47; WP1c đo thật |
| Chủ trang phản đối | Đặt `enabled: false` rồi chạy lại; mục biến khỏi mọi danh sách còn lưu |
| Lịch sử git giữ tiêu đề cũ | Chỉ là tiêu đề và link; nếu chủ trang yêu cầu xoá hẳn thì phải viết lại lịch sử, cần PO duyệt |

**Hoàn tác:** tắt lịch trong tab Actions, hoặc xoá kho. Không ảnh hưởng ENGLISH OS vì chưa trang nào đọc dữ liệu này.

Chi phí dự kiến: 0 đồng. Không AI, không khoá, không Supabase.
