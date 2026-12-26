# P8-WP1a — Báo cáo bộ lấy bài

Ngày 2026-12-26 · Nhánh `feature/phase08-wp1-daily-pipeline` · Thư mục [`daily/`](../../daily/README.md)

## 1. Kết luận

**WP1a hoàn thành ở mức local.** 46/46 test đạt bằng dữ liệu tổng hợp. Ba lượt chạy với feed thật đều ra danh sách hợp lệ, mỗi lượt khoảng 85 giây. Chưa tạo kho, chưa có lịch chạy, chưa thử từ máy chủ GitHub, chưa nghiệm thu độc lập.

Mẫu để PO xem: [Danh sách ngày 2026-12-26](PHASE8_WP1A_SAMPLE.md).

## 2. Yêu cầu và kết quả

| Yêu cầu | Đã làm |
|---|---|
| Lấy RSS, chuẩn hoá | RSS 2.0 và Atom từ 20 feed của 6 nguồn nhóm A. Tiêu đề luôn là chữ thuần |
| Lọc ngôn ngữ | Xét nội dung trước, nhãn khai báo sau |
| Lọc trùng | Theo link đã chuẩn hoá và theo tiêu đề; bài đã dùng trong 30 ngày không lặp |
| Lọc ngày | Bỏ bài thiếu ngày, ngày hỏng, ở tương lai quá 12 giờ, hoặc quá cũ (7–60 ngày tuỳ chủ đề) |
| Chỉ nguồn đã duyệt | Chỉ nhóm A, B. Nguồn nhóm C/D làm cấu hình báo lỗi. Tên miền kiểm lại ở từng bước chuyển hướng |
| Kiểm link | Chỉ kiểm bài được chọn; link hỏng thì thay bài khác |
| Giới hạn tần suất | Mỗi tên miền một yêu cầu một lúc, cách ≥ 3 giây (Global Voices và Digital.gov: 10 giây); theo `robots.txt`; gặp 429/503 thì dừng nguồn đó |
| Bài dự phòng | 71 bài, xem §3 |
| Chế độ 5/10/20 phút | Xem §4 |
| Không chép toàn văn, không tải video | Có test soi mọi file ghi ra. Âm thanh chỉ đọc tối đa 128 KB đầu file để đo |
| Không AI trả phí | Không gọi AI nào; không cần khoá; không cài gói ngoài |

Phần thêm để an toàn: từ chặn nội dung nhạy cảm (tự tử, bạo hành, lạm dụng…), gỡ một nguồn khỏi mọi danh sách còn lưu, giữ bản cũ khi danh sách mới không đạt.

## 3. Bộ bền vững

| Nhóm | Mục tiêu | Có | Vừa 5 / 10 / 20 phút |
|---|---|---|---|
| Marketing | 8 | **12** | 2 / 9 / 1 |
| Tài chính | 12 | **16** | 10 / 4 / 2 |
| Thiết kế | 12 | **16** | 3 / 11 / 2 |
| Nghe | 20 | **27** (21 VOA, 6 NASA) | 3 / 18 / 0; 6 bài NASA dài hơn mức này |

Cả 71 link đã mở được trong ngày 2026-12-26. **Mới duyệt một phần:** tôi đọc tiêu đề, đoạn mở đầu và quét từ chặn trên toàn bài, chưa đọc hết từng bài. Vì vậy điều kiện "mỗi bài có người đọc duyệt" của kế hoạch WP1 **chưa đạt**; PO cần lướt `daily/config/evergreen.json` trước khi hiện cho người dùng ở WP2.

SBA nằm trong danh sách nguồn duyệt nhưng chưa có bài: trang hiện gộp nhiều mục, dài 4.600–7.100 từ, không hợp cho một buổi học.

## 4. Chế độ học 5, 10, 20 phút

| | Dựa trên | Vừa trọn 5 | Vừa trọn 10 | Vừa trọn 20 |
|---|---|---|---|---|
| Nghe | **Thời lượng đo từ file MP3** | ≤ 4:00 | ≤ 8:00 | ≤ 16:00 |
| Đọc | **Số từ đếm được** ÷ 150 từ/phút | ≤ 600 từ | ≤ 1.200 từ | ≤ 2.400 từ |

- Mỗi chế độ chừa 20% thời gian để chọn từ, nghe lại hoặc shadowing.
- Bài dài hơn chỉ được gợi ý **phần đầu**, kèm điểm dừng. Không đo được thì ghi "không rõ", không đoán phút.
- **150 từ/phút là giả định thiết kế**, chưa đo trên người dùng. Người bản ngữ trưởng thành đọc thầm bài phi hư cấu trung bình 238 từ/phút ([Brysbaert 2019](https://www.bps.org.uk/research-digest/most-comprehensive-review-date-finds-average-persons-reading-speed-slower)); tôi chưa có số đáng tin cho người Việt học tiếng Anh. WP2 nên cho người học tự chỉnh.
- Mỗi ngày bộ lấy bài cố có ít nhất 2 bài vừa trọn 5 phút.
- Đối chiếu độc lập một bài VOA: 1.771.355 byte ở 64 kbps là 221 giây, khớp số đọc từ file.

## 5. Lượt chạy thật

| Chỉ số | Kết quả |
|---|---|
| Feed đọc được | 20/20 |
| Bài trong danh sách | 26: 21 bài mới, 5 bài bền vững |
| Bị loại | chủ yếu quá cũ (417 ở lượt đầu); 5 vì từ chặn; 4 vì là mục hành chính; 3 ngoài tên miền; 16 trùng |
| Link hỏng | 0 |
| Số yêu cầu | 55 trên 9 tên miền, khoảng 5,7 MB |

**Lỗi chỉ lộ ra khi chạy thật, đã sửa và thêm test:** bài hoá học "Bond-breaking reactions…" bị xếp vào Tài chính vì từ "bond"; và cả ngày chỉ có 1 bài vừa 5 phút.

## 6. Giới hạn cần biết

1. **Bài mới khá khó.** 14 trong 20 bài mới đo được ở mức "khó" (cấp lớp Mỹ từ 11 trở lên), Khoa học thì toàn bộ. Người học trình độ thấp nên dựa vào phần nghe VOA.
2. Phân chủ đề bằng từ khoá sẽ còn sai lẻ tẻ. WP1c cần người xem danh sách mỗi vài ngày.
3. Chạy trong dịp lễ cuối năm; số bài các tuần thường có thể khác.
4. NIST không đưa toàn văn vào feed nên bài của họ không có số phút.
5. Gỡ nguồn sẽ xoá mục khỏi file đang công bố, nhưng **lịch sử git vẫn còn** tiêu đề và link cũ.
6. "Độ khó" là tương đối, tính từ độ dài câu, từ và tốc độ nói; không phải CEFR.

## 7. Không ảnh hưởng phần khác

Không đổi V3.6–V3.8, extension, frontend, backend hay database. Checkpoint WP8c `f05a0ef` giữ nguyên. Không chạm G1/G2/G3 hay Supabase.

Môi trường làm việc được PO cho mở thêm một tên miền `voa-audio.voanews.eu` để đo thời lượng. Cùng 20 tên miền của WP0, có thể gỡ hết khi không còn cần chạy thử với feed thật ở đây.
