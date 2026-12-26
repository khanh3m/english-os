# P8-WP0 — Báo cáo xác minh nguồn

Ngày 2026-12-26 · Chỉ nghiên cứu và tài liệu, không có mã chức năng.

## 1. Kết luận

1. **Đủ điều kiện sang P8-WP1**, với 6 nguồn tự động và 5 nguồn chọn tay đã đọc điều khoản tại trang chính thức.
2. **Kinh tế, công nghệ, khoa học** có bài mới dồi dào. **Marketing** có khoảng 15 bài mỗi 30 ngày nhưng dựa vào một nguồn. **Tài chính và thiết kế** phải dựa vào bộ bền vững.
3. **Bài nghe tốt nhất không phải YouTube** mà là podcast NASA và VOA: có âm thanh lẫn chữ ngay trên trang, không cần API.
4. **VOA đã ngừng ra podcast mới từ 2025-03-31.** Dùng làm kho bài cũ, không dùng làm nguồn hằng ngày.

Danh sách đầy đủ: [Source Registry](PHASE8_SOURCE_REGISTRY.md). Bước tiếp: [Kế hoạch P8-WP1](PHASE8_WP1_PLAN.md).

Cửa của WP0 trong PRD là mỗi chủ đề có ít nhất 2 nguồn đọc. **Đạt khi tính cả bộ bền vững.** Nếu chỉ tính nguồn tự động nhóm A thì marketing và tài chính mới có một nguồn.

## 2. Đã kiểm gì

| Việc | Kết quả |
|---|---|
| Mở `robots.txt` | 19 tên miền; 16 có nội dung, 2 không có file, 1 không trả lời |
| Đọc điều khoản tại trang chính thức | 6 nguồn nhóm A, 5 nguồn nhóm B, thêm IxDF, TED, YouTube, IBL News |
| Chạy thử feed | 6 nguồn nhóm A đều trả bài; ngày bài mới nhất trong khoảng 18–24/12, trừ các feed chủ đề hẹp |
| Kiểm feed với `robots.txt` bằng công cụ | Mọi feed đại diện của nhóm A được phép |
| Mở bài mẫu | Mỗi nguồn nhóm A và B ít nhất 1 bài; không thấy tường phí hay yêu cầu đăng nhập |
| Bộ bền vững | 18 link trong Registry đều mở được |

**Giới hạn:** đây là ảnh chụp của một ngày. Kiểm tường phí bằng cách tìm cụm từ trong trang, chưa xem bằng mắt trên trình duyệt. Chưa thử từ máy chủ của GitHub Actions; nguồn có thể chặn máy chủ đó. Không kiểm trên điện thoại.

## 3. Bảng đánh giá nguồn

Mỗi tiêu chí 0–2 điểm, do tôi chấm theo bằng chứng ở Registry. **Quyền = 0 thì không dùng, bất kể tổng điểm.**

| Nguồn | Quyền rõ | Hợp thương mại | Bài mới | Hợp học tiếng Anh | Kỹ thuật | Tổng |
|---|---|---|---|---|---|---|
| Our World in Data | 2 | 2 | 1 | 2 | 2 | **9** |
| The Conversation | 2 | 1 | 2 | 1 | 2 | **8** |
| NIST | 2 | 2 | 1 | 1 | 2 | **8** |
| Global Voices | 2 | 2 | 2 | 0 | 1 | **7** |
| MIT News | 2 | 1 | 2 | 0 | 2 | **7** |
| NASA (bài đọc) | 2 | 2 | 1 | 0 | 2 | **7** |
| NASA (podcast) | 2 | 2 | 1 | 2 | 1 | **8** |
| VOA Learning English | 2 | 2 | 0 | 2 | 1 | **7** |
| CFPB (hướng dẫn) | 2 | 2 | 0 | 2 | 1 | **7** |
| Digital.gov | 2 | 2 | 0 | 1 | 1 | **6** |
| SBA | 2 | 2 | 0 | 1 | 1 | **6** |
| Federal Reserve (hỏi đáp) | 2 | 2 | 0 | 1 | 1 | **6** |
| Interaction Design Foundation | 0 | 0 | 2 | 2 | 2 | Chờ trả lời |
| Smashing Magazine | 0 | 0 | 2 | 1 | 2 | Chờ trả lời |
| TED | 1 | 0 | — | 2 | 0 | Loại |

## 4. Độ khó của bài

Tính trên toàn văn trong feed, chỉ để đo, không lưu lại:

| Nguồn | Cấp lớp trung vị | Độ dài trung vị |
|---|---|---|
| Our World in Data — Data Insights | 8,8 | 161 từ |
| The Conversation — kinh tế Mỹ | 11,4 | 1.240 từ |
| The Conversation — marketing | 12,1 | 1.006 từ |
| The Conversation — công nghệ Anh | 12,5 | 981 từ |
| MIT News — nghiên cứu | 13,8 | 1.082 từ |
| Global Voices — kinh tế | 14,0 | 1.414 từ |

Hệ quả cho sản phẩm:

- Bài báo thật **khá khó và dài**: khoảng 1.000 từ. Mục tiêu 10 phút của người học TOEIC trung bình có thể không đủ cho cả bài. Nên gợi ý "đọc 3 đoạn đầu" thay vì "đọc hết".
- **Data Insights** ngắn và dễ nhất, nên ưu tiên cho ngày bận.
- Bài đọc mức dễ gần như chỉ có ở VOA và các trang hướng dẫn.

## 5. Phát hiện từ dữ liệu thật mà WP1 phải xử lý

| Gặp thật | Cách xử lý |
|---|---|
| Feed "design" của The Conversation chủ yếu là **tiếng Pháp** | Lọc ngôn ngữ |
| NIST có mục đề ngày **2027-02-24** | Bỏ ngày ở tương lai |
| Feed Data Insights có bài về **tự tử**; The Conversation có bài về bạo hành | Danh sách từ chặn, cộng nút ẩn bài |
| Một bài xuất hiện ở nhiều feed | Bỏ trùng theo link |
| Tiêu đề có xuống dòng và mã HTML | Làm sạch chữ |
| Feed podcast NASA chuyển sang `feeds.megaphone.fm` | Chọn tay, link về trang nasa.gov |
| Global Voices yêu cầu cách 10 giây | Gọi lần lượt theo từng tên miền |
| Trang SBA đã chuyển địa chỉ | Kiểm link định kỳ |

## 6. Phương án dự phòng

| Khi | Làm |
|---|---|
| Không có bài mới trong 7 ngày cho một chủ đề | Lấy bộ bền vững, ghi rõ "bài đọc bền lâu" |
| The Conversation ngừng hoặc đổi điều khoản | Tắt nguồn. Kinh tế, công nghệ, khoa học vẫn đủ; marketing chuyển sang SBA và Digital.gov |
| Nguồn chặn máy chủ GitHub | Dùng bộ bền vững; không giả làm trình duyệt để vượt |
| Cả hệ thống hỏng | Bộ bền vững nằm sẵn trong trang web |

Để tránh lặp trong 30 ngày, tài chính và thiết kế cần **ít nhất 12 bài bền vững mỗi chủ đề**. Hiện có 3 và 4 bài đã kiểm. Phần bổ sung nằm trong WP1.

## 7. Điều chỉnh so với bản Discovery

- TED: từ "chỉ link" thành **loại**, vì D28 và vì chính sách yêu cầu công ty gửi yêu cầu cho cả việc đặt link.
- IBL News: từ ứng viên thành **loại**.
- Interaction Design Foundation: từ ứng viên thành **chờ hỏi**.
- YouTube: không lấy danh sách tự động dưới bất kỳ hình thức nào ở MVP.
- Thêm NIST, CFPB, Federal Reserve, SBA, Digital.gov.

## 8. Quyết định cần PO

| # | Quyết định | Khuyến nghị |
|---|---|---|
| **D30** | Duyệt Source Registry | Duyệt nhóm A và B; chưa dùng nhóm C; loại nhóm D |
| **D31** | Gửi email hỏi quyền Interaction Design Foundation | **Nên gửi.** Đây là cách rẻ nhất để giải quyết mảng thiết kế. PO gửi, vì là thay mặt doanh nghiệp |
| **D32** | Tên và phạm vi kho riêng (D25) | Xem Kế hoạch WP1 §3 |

Môi trường làm việc đã được PO cho phép mở thêm 20 tên miền. WP1a dùng dữ liệu tổng hợp nên không cần các tên miền này; có thể gỡ sau khi duyệt WP0.
