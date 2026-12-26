# Phase 08 — Discovery: hiện trạng và nguồn nội dung

Ngày 2026-12-26.

> **Phần nguồn trong tài liệu này đã được thay bằng [Source Registry](PHASE8_SOURCE_REGISTRY.md)** sau khi P8-WP0 đọc điều khoản tận trang gốc. Giữ lại để biết quá trình; khi hai bên khác nhau, theo Registry.

## 1. Mức tin cậy của phần nghiên cứu

- **Mức A — đã mở trang gốc:** tài liệu GitHub và Supabase (bản mã nguồn trên GitHub), header của `raw.githubusercontent.com`, mã của repo này.
- **Mức B — chỉ đọc qua kết quả tìm kiếm** của trang chính thức. Môi trường làm việc chặn các trang báo, YouTube, TED, nên chưa đọc được toàn văn điều khoản.
- **Mức C — chưa xác minh.**

**Mọi nguồn báo chí và video đang ở mức B hoặc C.** Chưa feed nào được chạy thử. P8-WP0 phải đọc lại tận gốc trước khi dùng.

## 2. Hiện trạng trong repo (mức A)

| Phần | Có gì | Dùng lại |
|---|---|---|
| Trang Daily Discovery (V3.6, kế thừa ở V3.8) | 8 chủ đề, chế độ chọn, độ khó, thời lượng, giọng, giờ nhận 21:30, đánh dấu, phản hồi, lịch sử; lưu trong trình duyệt | Gần như toàn bộ giao diện |
| Nhãn ở V3.8 | "nguồn gợi ý mẫu · chưa tự động" | Chỉ gỡ khi có danh sách thật |
| Lưu nhanh (extension) | Nhập tay; bảng bên mở bằng biểu tượng extension | Dùng được khi đang đọc báo ở tab khác, không cần quyền mới |
| Màn Gợi ý WP8c | Đề xuất từ chữ do người dùng tự viết | Hoạt động như cũ với ghi chú người dùng tự gõ |
| Q1 | Web chỉ đọc | Web không ghi được vào Kho |

Điểm cần kiểm khi làm WP2: xác nhận bằng thao tác thật rằng bảng bên mở được cạnh trang báo. Tôi mới kết luận từ `manifest.json` và cấu hình, chưa thử.

## 3. Trả lời 7 câu hỏi mở từ `NEXT_PHASE_PREPARATION.md`

| Câu hỏi | Đề xuất |
|---|---|
| Tự động nghĩa là gì | Tự lấy bài mới từ nguồn đã duyệt, tự kiểm link, chọn theo luật |
| Link hay tóm tắt | Link. Chỉ hiện thêm khi giấy phép cho phép |
| Chạy ở đâu | Lịch chạy ngoài lấy bài; máy người dùng chọn bài |
| Dùng AI không | Không |
| Dữ liệu sở thích | Chỉ trên trình duyệt |
| Ngân sách | 0 đồng cho MVP |
| Từ vựng vào Kho | Lưu nhanh, nhập tay |

## 4. Danh sách nguồn ứng viên

"Được phép" dưới đây là cách hiểu ban đầu, chờ WP0 xác nhận.

### Bài đọc

| Nguồn | Chủ đề | Điều đã thấy | Đề xuất dùng | Mức |
|---|---|---|---|---|
| [The Conversation](https://theconversation.com/us/republishing-guidelines) | Kinh tế, công nghệ, khoa học, tài chính, [marketing](https://theconversation.com/topics/marketing-13) | CC BY-ND; không sửa bài; đăng lại phải gắn bộ đếm lượt xem; bản tiếng Catalan cấm đăng lại có hệ thống mọi bài và cấm đặt trong khung. Có [feed theo chuyên mục và chủ đề](https://theconversation.com/us/feeds) | **Nguồn chính, chỉ link** | B |
| [Global Voices](https://globalvoices.org/about/global-voices-attribution-policy/) | Kinh tế, công nghệ, xã hội | CC BY (nhiều trang ghi 3.0); một số bài đăng lại có giấy phép khác; có [feed](https://globalvoices.org/feeds/) | Link; ứng viên đọc toàn văn đợt sau | B |
| [Our World in Data](https://ourworldindata.org/faqs) | Kinh tế, khoa học | CC BY trừ khi ghi khác; một trang khác lại ghi CC BY-SA; chưa thấy địa chỉ feed | Link; bài bền vững | B |
| [MIT News](https://news.mit.edu/terms-of-use) | Công nghệ, khoa học | Có [RSS](https://news.mit.edu/rss); đăng lại phải ghi nguồn theo mẫu; ảnh CC BY-NC-ND | Link, không ảnh | B |
| [NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) | Khoa học | Nội dung NASA nhìn chung không có bản quyền ở Mỹ; phần của bên thứ ba thì có; không được ngụ ý NASA bảo trợ | Link; ứng viên nghe | B |
| [St. Louis Fed](https://www.stlouisfed.org/about-us/legal-information) | Tài chính, kinh tế | In lại nguyên bản được, trích đoạn phải xin phép; chưa rõ có áp cho blog [Open Vault](https://www.stlouisfed.org/open-vault) | **Chỉ link, không trích** | B |
| [Interaction Design Foundation](https://ixdf.org/literature/article/what-is-design-thinking-and-why-is-it-so-popular) | Thiết kế | Nhiều bài CC BY-SA 4.0, nhưng khác nhau theo từng bài và ảnh | Link; bài bền vững | B |
| [IBL News](https://iblnews.org/rss-feeds/) | Công nghệ, giáo dục | CC BY 4.0, có RSS | Link; cần xem chất lượng tiếng Anh | B |
| [Guardian Open Platform](https://open-platform.theguardian.com/access/) | Nhiều chủ đề | Khoá miễn phí cho mục đích phi thương mại; hạn mức chưa xác minh | Để dự phòng | B |
| BBC, Investopedia, HubSpot, Creative Bloq, ScienceDaily | Link trong bản mẫu V3.6 | Chưa đọc được điều khoản | Giữ link tay như hiện nay, **không** lấy tự động | C |

### Nghe, xem và shadowing

| Nguồn | Điều đã thấy | Đề xuất dùng | Mức |
|---|---|---|---|
| [VOA Learning English](https://learningenglish.voanews.com/p/6861.html) | Bài, MP3, video do VOA làm thuộc phạm vi công cộng, dùng được cho giáo dục và thương mại nếu ghi nguồn. Phần của AP, Reuters, AFP thì không. [Trang điều khoản chung](https://learningenglish.voanews.com/p/6021.html) hẹp hơn. Chưa rõ hiện còn ra bài mới | **Kho shadowing bền vững tốt nhất:** nói chậm, có chữ kèm âm thanh. Không dựa vào để có bài mới | B |
| [NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) | Như trên; nhạc và cảnh quay của bên thứ ba bị loại trừ | Nghe trình độ khá | B |
| [TED](https://www.ted.com/about/our-organization/our-policies-terms/ted-talks-usage-policy) | CC BY-NC-ND; không dùng trong app có quảng cáo; dùng thương mại phải trả phí | Chỉ link | B |
| [YouTube](https://developers.google.com/youtube/terms/developer-policies) | Dữ liệu lấy qua API phải làm mới hoặc xoá sau 30 ngày; trình phát nhúng [phải gửi Referer](https://developers.google.com/youtube/terms/required-minimum-functionality); tìm kiếm có [hạn mức riêng](https://developers.google.com/youtube/v3/determine_quota_cost) | Link tới video chọn sẵn; chưa nhúng | B |

## 5. Phát hiện chính

1. **Kinh tế, công nghệ, khoa học có nhiều ứng viên.** Marketing, tài chính và thiết kế yếu hơn: chủ yếu dựa vào The Conversation và bài bền vững. Vì vậy không nên hứa mỗi chủ đề đều có bài mới mỗi ngày.
2. **"Đọc được miễn phí" khác với "được chép lại".** Bản mẫu V3.6 trỏ tới nhiều trang mà điều khoản chưa xác minh; giữ link thì ít rủi ro hơn nhiều so với chép bài.
3. **Shadowing cần chữ khớp âm thanh.** Trong các nguồn đã xem, VOA là nơi hợp nhất về cả quyền và độ khó.
4. **Nội dung nghe nên chọn sẵn, bài đọc nên tự động.** Chất lượng nghe khó kiểm bằng máy.

## 6. Việc còn phải xác minh (P8-WP0)

- Đọc toàn văn điều khoản từng nguồn, chụp lại ngày đọc.
- Thử từng feed: có mở được không, bài mới nhất, tần suất, feed có cho tóm tắt không.
- `robots.txt` và quy định về truy cập tự động.
- VOA: tình trạng cập nhật hiện tại và danh sách bài không có nội dung hãng tin.
- PO hoặc môi trường có mạng mở phải làm được các bước này. Nếu làm ở đây, cần mở quyền truy cập các tên miền trong bảng.
