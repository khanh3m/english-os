# Phase 08 — Daily Discovery Automation: PRD

Ngày 2026-12-26 · Trạng thái: **bản đề xuất, chờ PO duyệt** · Chưa có mã chức năng nào.

Tài liệu đi kèm: [Discovery và nguồn](PHASE8_DISCOVERY_REPORT.md) · [Kiến trúc và chi phí](PHASE8_ARCHITECTURE_AND_COST.md) · [Trải nghiệm](PHASE8_UX_SPEC.md)

## 1. Tóm tắt đề xuất

Mỗi tối, trang **Daily Discovery** đã có sẵn trên web gợi ý **một bài đọc và một nội dung nghe**, hợp sở thích của bạn. Bạn mở bài ở trang gốc, đọc hoặc nghe, rồi tự ghi từ hay vào Kho bằng **Lưu nhanh**.

- **Tự động:** một lịch chạy mỗi ngày lấy bài mới từ danh sách nguồn đã duyệt, kiểm link rồi công bố một file danh sách chung.
- **Cá nhân hoá ngay trên máy bạn:** sở thích không gửi đi đâu.
- **Không AI, dự kiến 0 đồng.** Chọn bài theo luật; không dùng Supabase.
- **Không chép bài báo:** chỉ hiện tiêu đề, tên nguồn và link.
- **Không sửa extension:** checkpoint 0.5.0 giữ nguyên.

## 2. Vấn đề

| Hiện nay (V3.6–V3.8) | Hệ quả |
|---|---|
| Bài đọc luôn mở trang chủ của một báo; video mở trang tìm kiếm YouTube | Người học vẫn phải tự tìm, dễ bỏ cuộc hoặc lạc sang nội dung khác |
| Giao diện ghi "AI chọn cho tôi", nhưng thực tế chỉ xoay vòng chủ đề | Nhãn chưa đúng |
| Chọn độ khó, giọng, thời lượng nhưng chưa có tác dụng | Người học chọn mà không thấy khác |

Nguyên nhân gốc: chưa có danh sách bài cụ thể đã kiểm. Vấn đề không nằm ở thiếu AI.

## 3. Người dùng và mục tiêu

Người dùng: người Việt đi làm, đang luyện TOEIC, muốn tiếp xúc tiếng Anh nhẹ nhàng qua chủ đề nghề nghiệp. Hiện chỉ có PO dùng.

| Mục tiêu | Không phải mục tiêu |
|---|---|
| Biến "hôm nay đọc gì?" thành một lần bấm | Thay bài luyện TOEIC |
| Nối nội dung thật với Kho kiến thức | Tự trích từ vựng từ bài báo |
| Giải trí, không áp lực | Streak, xếp hạng, chấm điểm |

## 4. Phạm vi

**MVP:** 6 chủ đề (kinh tế, công nghệ, marketing, khoa học, tài chính, thiết kế); danh sách hằng ngày; một bài đọc và một bài nghe; đổi bài; đánh dấu đã đọc, đã nghe; lưu để học sau; hướng dẫn reading, listening, shadowing; hướng dẫn mở Lưu nhanh; nội dung dự phòng.

**Đợt sau, cần duyệt riêng:** thẻ nhỏ trong tab "Hiện tại" của extension; điền sẵn nguồn vào Lưu nhanh; trình phát nhúng; đọc toàn văn trong app với nguồn cho phép; thông báo; đồng bộ sở thích.

**Không làm:** dùng AI (thuộc G5); đọc nội dung trang báo bằng extension; vượt tường phí; tải hoặc tách âm thanh video; ghi vào Kho từ web (Q1); thêm tab thứ sáu (D17); đọc STUDY4.

## 5. Yêu cầu chức năng

| Mã | Yêu cầu | Tiêu chí nghiệm thu |
|---|---|---|
| F1 | Có danh sách mới mỗi ngày trước 21:30 giờ Việt Nam | Đo theo KPI 1 |
| F2 | Mỗi mục có tiêu đề, nguồn, chủ đề, link, ngày đăng. Thời lượng, độ khó, giọng chỉ hiện khi biết | Trường không biết ghi "Chưa rõ", không đoán, không ghi 0 |
| F3 | Chọn một bài đọc và một bài nghe theo chủ đề yêu thích | Cùng ngày, cùng sở thích thì cùng kết quả. Có dòng lý do, vd "Vì bạn chọn Marketing" |
| F4 | Đổi bài | Ra bài khác trong kho; hết bài thì nói rõ, không lặp âm thầm |
| F5 | Không lặp bài đã đọc, đã nghe hoặc đã ẩn trong 30 ngày | Test bằng dữ liệu tổng hợp |
| F6 | Hướng dẫn reading, listening, shadowing theo từng loại nội dung | Theo UX §4. Chỉ gợi ý shadowing khi có âm thanh |
| F7 | Lưu từ vựng thủ công | Web chỉ dẫn cách mở Lưu nhanh; người dùng tự gõ; web không ghi vào Kho |
| F8 | Khi thiếu danh sách hôm nay, dùng danh sách gần nhất (tối đa 7 ngày), rồi tới bộ bài bền vững đi kèm | Luôn hiện đúng ngày của danh sách; không gọi bài cũ là "hôm nay" |
| F9 | Phản hồi "chưa phù hợp / bình thường / thú vị" | Chỉ đổi tỉ lệ chủ đề trên máy; xoá được |
| F10 | Tắt hẳn việc tải danh sách | Tắt thì không còn yêu cầu mạng nào của tính năng này |

## 6. Riêng tư, bản quyền, an toàn

1. Sở thích, lịch sử, phản hồi **chỉ nằm trên trình duyệt**. File tải về giống nhau cho mọi người; yêu cầu tải không kèm sở thích hay định danh.
2. Nói rõ với người dùng: máy chủ chứa file thấy địa chỉ IP như mọi trang web; khi mở bài, trang báo áp dụng chính sách riêng của họ.
3. Chỉ dùng nguồn trong danh sách PO duyệt. Mặc định **chỉ link**; muốn hiện nhiều hơn phải có giấy phép đã đọc tận trang gốc.
4. Không dùng ảnh của báo. Dùng bìa chủ đề và Animated LAC có sẵn.
5. Dữ liệu từ nguồn ngoài là **không tin cậy**: chỉ nhận chữ thuần, link `https`, tên miền trong danh sách; kiểm lại lần nữa trên trình duyệt.
6. Không thêm quyền cho extension, không đổi đồng ý, RLS hay TLS.

## 7. KPI

Ngưỡng là **đề xuất**, chưa có số đo nền.

| # | KPI | Ngưỡng | Cách đo |
|---|---|---|---|
| 1 | Ngày có danh sách đúng hạn | ≥ 28/30 | Nhật ký lịch chạy |
| 2 | Link hỏng | ≤ 2% | Kiểm link tự động, cộng PO báo |
| 3 | Đủ 6 chủ đề có bài đọc trong 7 ngày | ≥ 95% số ngày | Đếm trong file danh sách |
| 4 | Bài bị đổi vì không hợp | ≤ 30% | Trên máy, PO tự xem |
| 5 | Từ PO tự lưu từ Daily | ≥ 5 mỗi tuần | **PO tự ghi nhận** trong 2 tuần; MVP chưa gắn được nguồn tự động |
| 6 | Chi phí | 0 đồng | Hoá đơn |

Không thêm bộ theo dõi hành vi nào để đo các số này.

## 8. Kế hoạch gói việc

| Gói | Nội dung | Kết quả để qua cửa |
|---|---|---|
| **P8-WP0** | Đọc điều khoản và thử feed của từng nguồn trên trang gốc | PO duyệt danh sách nguồn; mỗi chủ đề có ít nhất 2 nguồn đọc |
| **P8-WP1** | Bộ lấy bài, kiểm link, file danh sách; chạy thử 14 ngày, chưa hiện cho người dùng | ≥ 13/14 ngày đạt; PO xem mẫu |
| **P8-WP2** | Trang Daily trên bản web mới (V3.9), dựng từ V3.8 | Test, axe, 280–1280 px, không đổi V3.6–V3.8 |
| **P8-WP3** | Thư viện nghe và shadowing bền vững | Mỗi mục đã kiểm quyền và âm thanh |
| **P8-WP4** (sau) | Thẻ trong extension | Chỉ sau khi 0.4.0 và 0.5.0 qua nghiệm thu |

Phase 08 không phụ thuộc G1/G2/G3 vì không dùng Supabase. WP2 nên đợi V3.8 qua nghiệm thu để tránh sửa trên nền chưa chốt.

## 9. Rủi ro

| Rủi ro | Mức | Cách xử lý |
|---|---|---|
| Hiểu sai quyền sử dụng nguồn | Cao | Chỉ link; WP0 đọc tận gốc; tắt được từng nguồn. Đây không phải tư vấn pháp lý |
| Marketing, tài chính, thiết kế thiếu nguồn giấy phép mở | Cao | Dùng link; bài bền vững; không ép có bài mới mỗi ngày |
| Lịch miễn phí chạy trễ, bị bỏ lượt hoặc bị tắt | Vừa | Hai lượt mỗi tối, nội dung dự phòng, hiện ngày của danh sách |
| Nguồn đổi hoặc đóng feed | Vừa | Báo nguồn không có bài mới; ít nhất 2 nguồn mỗi chủ đề |
| Độ khó ước lượng sai | Vừa | Không có đủ chữ thì ghi "Chưa rõ" |
| Tin nặng nề hoặc không phù hợp | Vừa | Chỉ lấy chuyên mục đã chọn, có danh sách từ chặn, nút ẩn bài |
| App chuyển sang thương mại | Vừa | Xem lại TED, ảnh MIT, YouTube, The Conversation, Guardian (D28) |

## 10. Quyết định cần PO

| # | Quyết định | Khuyến nghị |
|---|---|---|
| **D24** | Duyệt đặc tả và nơi hiển thị | **Trang Daily trên web.** Đã có trong thiết kế, không đụng extension |
| **D25** | Nơi chạy lịch và chứa danh sách | **Một kho GitHub công khai riêng**, chỉ chứa công cụ lấy bài và danh sách. Lịch GitHub chỉ chạy trên nhánh mặc định, nên đặt trong repo này sẽ phải đụng `main` |
| **D26** | Danh sách nguồn | Duyệt **sau WP0**. Bây giờ chỉ cần duyệt nguyên tắc "mặc định chỉ link" |
| **D27** | 8 chủ đề hiện có hay 6 chủ đề trong brief | **6 chủ đề tự động**; Logistics và Lifestyle giữ link như cũ, ghi "chưa tự động" |
| **D28** | App có định thương mại hoá không | **Chọn nguồn theo hướng có thể thương mại**; nguồn phi thương mại chỉ để link |
| **D29** | Nguồn video | **Danh sách video chọn sẵn trước.** API YouTube chỉ thêm khi cần, vì phải có khoá và làm mới dữ liệu trong 30 ngày |

Việc cần làm trước nhất là D24, vì các quyết định khác chỉ có ý nghĩa khi đã chốt nơi hiển thị.
