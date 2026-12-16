# Checklist kiểm thử thực tế (mức C) — LAC AI Copilot v0.2.0

Dành cho người dùng tự kiểm thử trên **Chrome máy tính** và **STUDY4 thật**, với tài khoản của chính mình.
Toàn bộ kiểm thử tự động trước đây chỉ là mức A (unit / mock DOM) và mức B (Chromium + trang giả lập).
Kết quả của checklist này là bằng chứng duy nhất cho câu hỏi "LAC có chạy đúng trên STUDY4 không".

## Nguyên tắc an toàn (đọc trước)

- **Chỉ dùng buổi luyện đề bạn vốn định làm.** Không mở thêm lượt làm bài chỉ để thử LAC (sẽ ảnh hưởng thống kê tài khoản STUDY4).
- Không cần nộp bài nếu bạn không định nộp. Bước 15 chỉ làm khi bạn **tự nhiên** nộp một bài thật.
- LAC không tự bấm, không tự chọn đáp án, không tự nộp. Nếu thấy điều ngược lại → dừng ngay, ghi lỗi **P0**.
- Khi gửi ảnh chụp / file để báo lỗi: **che tên tài khoản, email, ảnh đại diện**. Không gửi cookie, mật khẩu, nội dung đề.
- File JSON xuất từ LAC không chứa nội dung đề hay thông tin tài khoản; vẫn nên xem qua trước khi gửi cho người khác.

## Ghi kết quả

Với mỗi bước, ghi: **Đạt / Không đạt / Bỏ qua (lý do)**, thời điểm, phiên bản Chrome (`chrome://settings/help`), ảnh chụp nếu không đạt.
Mức lỗi: **P0** mất/hỏng dữ liệu, rò rỉ dữ liệu, LAC thao tác thay người dùng, che nút nộp bài/đồng hồ không gỡ được ·
**P1** chức năng chính sai (ghép sai kết quả, thời gian sai rõ rệt, side panel không dùng được) ·
**P2** sai một phần, có cách tránh (bố cục lệch, nhận diện chậm) · **P3** chữ, màu, chi tiết nhỏ.

| # | Bước | Kết quả mong đợi | Dấu hiệu lỗi |
|---|---|---|---|
| 1 | **Sao lưu.** Trên bản đang dùng (0.1.x): Side Panel → Dữ liệu → **Xuất JSON**. Ghi lại **ID** tiện ích ở `chrome://extensions` và số phiên đang thấy trong "Phiên gần đây". | Có file `lac-export-YYYYMMDD.json`, mở được bằng trình soạn thảo, có `"format": "lac-copilot-export"`. | Nút xuất không phản hồi; file rỗng; file có tên tài khoản/email → **P0** |
| 2 | **Cập nhật không gỡ cài đặt.** Giải nén `lac-copilot-v0.2.0-install.zip` ra chỗ tạm; chép **toàn bộ nội dung** thư mục `lac-copilot-v0.2.0/extension` **đè vào thư mục `extension` cũ** (đường dẫn hiển thị trên thẻ tiện ích). **Không** Remove, **không** Load unpacked thư mục mới. Bấm ↻ **Tải lại** trên thẻ. | Thẻ không báo lỗi đỏ. | Có nút "Lỗi"/"Errors" đỏ → chụp nội dung lỗi (P1) |
| 3 | **Xác nhận phiên bản & ID.** Xem thẻ tiện ích. | Phiên bản **0.2.0**, **ID giống bước 1**. Side Panel → Cài đặt → "Thông tin extension" ghi 0.2.0, lược đồ 1.2.0. | ID khác → bạn đã load thư mục khác (xem INSTALL_GUIDE, dữ liệu cũ vẫn ở bản cũ). Phiên bản cũ → chưa chép đè hoặc chưa Tải lại |
| 4 | **Mở Side Panel** bằng biểu tượng LAC trên thanh công cụ. | Panel mở bên phải; dữ liệu cũ còn nguyên (so số phiên với bước 1). | Dữ liệu trống khi ID giống bước 1 → **P0** |
| 5 | **Bốn tab.** Bấm lần lượt **Hiện tại → Kho kiến thức → Dữ liệu → Cài đặt**, rồi quay lại. | Mỗi lần chỉ hiện đúng một nội dung; tab đang chọn được tô; không có nội dung của tab khác lẫn vào. | Hai nội dung chồng nhau; bấm tab không đổi (P1) |
| 6 | **Sáng / tối.** Nút ◐ ở đầu panel (hoặc Cài đặt → Giao diện). | Đổi màu toàn panel, chữ đọc rõ ở cả hai chế độ; giữ tông xanh – trắng – vàng pastel. | Chữ trắng trên nền trắng, nút mất viền (P2/P3) |
| 7 | **Mascot – hover từng nút.** Mở một trang đề STUDY4 (trang thông tin đề, chưa cần làm bài). Rê chuột lên mascot, lần lượt lên nút `–` và `×`. | Mỗi nút mờ (≈ 15%) khi không trỏ, rõ dần (~0,2 giây) khi trỏ **đúng nút đó**; nút kia vẫn mờ. Bật "Giảm chuyển động" trong hệ điều hành → đổi tức thì, không có hiệu ứng. | Cả hai nút cùng sáng; nút không bấm được (P3) |
| 8 | **Kéo / thu gọn.** Kéo mascot đến chỗ khác; bấm `–`; bấm `×`. | Mascot đi theo chuột, không nằm đè lên tiêu đề câu hỏi, đáp án, đồng hồ, nút nộp bài; `–` thu nhỏ; `×` ẩn (bật lại ở Cài đặt). | Mascot đứng đè nút nộp/đồng hồ và không di chuyển được → **P0**; nhảy lung tung (P2) |
| 9 | **Bấm mascot mở Side Panel gốc** (đóng panel trước). | Side Panel của Chrome mở. Nếu Chrome chặn, mascot hiện lời nhắc bấm biểu tượng LAC. | Không mở và không có lời nhắc (P2). *Đây là điểm chưa từng kiểm thử trên Chrome thật.* |
| 10 | **Độ rộng.** Kéo mép Side Panel hẹp nhất có thể rồi rộng dần (khoảng 280 → 600 px); thu nhỏ cửa sổ Chrome để trang STUDY4 hẹp lại. | Panel: không có thanh cuộn ngang, chữ không bị cắt, nút không chồng nhau. Trang: mascot thu nhỏ / nép mép / tạm ẩn thay vì che nội dung. | Chữ tràn ra ngoài, nút đè nhau (P2) |
| 11 | **Nhận diện STUDY4.** Lần lượt mở: danh sách đề, trang thông tin đề, trang làm bài (bài bạn định làm), trang kết quả cũ của chính bạn. Xem tab **Hiện tại** → thẻ mức hỗ trợ; Cài đặt → Chẩn đoán kỹ thuật → **Kiểm tra selector trang hiện tại**. Mở Chrome Task Manager (`Shift+Esc`), ghi "Memory footprint"/"CPU" của tab STUDY4 và của LAC. | TOEIC giao diện mặc định: "Hỗ trợ đầy đủ". Đề IELTS: "Chưa xác minh", chip ghi kỹ năng đúng (Listening/Reading/Writing), **không** hiện cấu trúc Part/điểm TOEIC. TOEIC v2: "Hỗ trợ một phần". Trang không phải đề: không có thẻ mức hỗ trợ. | IELTS bị gọi là TOEIC hoặc hiện điểm quy đổi (P1); trang làm bài bị nhận là "Không áp dụng" (P1); selector báo thiếu nhiều mục ở TOEIC mặc định (P1 – STUDY4 có thể đã đổi giao diện) |
| 12 | **Quyền riêng tư.** Cài đặt → "Theo dõi & quyền riêng tư": đọc mục "LAC thu thập gì?"; tắt "Đồng hành khi luyện đề", thao tác vài giây trên trang đề, rồi bật lại. | Khi tắt: không có event mới (Dữ liệu → số event không tăng). Tính năng tự đọc kết quả / chữa đề đang **tắt** mặc định. | Event vẫn tăng khi đã tắt → **P0** |
| 13 | **Buổi luyện đề bình thường** (bài bạn vốn định làm, giao diện mặc định). Làm như thường lệ: chọn đáp án, đổi Part, đánh dấu câu, nghe audio, chuyển tab khác rồi quay lại. | Tab Hiện tại: tiến độ (số câu đã làm) khớp thực tế; Part hiện tại đúng; thời gian "đo trực tiếp" (hiển thị, ẩn, audio) và "ước tính" (tập trung, nhàn rỗi) tách riêng. Mascot thu gọn, không che nội dung. Trang không chậm đi rõ rệt. | Đếm sai số câu (P1); thời gian không chạy / chạy khi tab ẩn (P1); LAC đổi lựa chọn của bạn → **P0** |
| 14 | **Hủy nộp** (nếu tình cờ bấm "Nộp bài" rồi "Hủy"). | Phiên **không** chuyển sang "Đã nộp". | Phiên thành "Đã nộp" sau khi hủy → P1 |
| 15 | **Kết quả** (chỉ khi bạn tự nộp bài thật). Sau khi trang kết quả hiện ra, mở Side Panel. | Phiên chuyển "Đã nộp" và ghép đúng kết quả của bài vừa làm (đúng `resultId` trên URL). Điểm quy đổi: **"Chưa xác minh"**. Nếu LAC không chắc, phiên ở "chờ xác nhận" và có nút "Đúng, ghép vào phiên này". | Ghép vào kết quả cũ / bài khác → **P1**; tự quy đổi điểm → P1 |
| 16 | **Ghi chú thủ công.** Review Mode: thêm ghi chú câu, thêm mục Kho kiến thức ở mỗi loại (Từ vựng, Ngữ pháp, Paraphrase, Lỗi sai cần ôn tập, Ghi chú cá nhân); sửa một mục; xoá một mục; thử thêm trùng tiêu đề; tìm kiếm. | Lưu/sửa/xoá đúng; bộ lọc hiện số lượng đúng; mục trùng bị từ chối với thông báo; tìm kiếm lọc đúng. | Mất ghi chú sau khi lưu (P1) |
| 17 | **Khởi động lại Chrome.** Đóng hẳn Chrome (mọi cửa sổ), mở lại, mở Side Panel. Sau đó ở `chrome://extensions` bấm Tải lại một lần nữa. | Mọi phiên, ghi chú, kiến thức còn nguyên. Phiên đang làm dở trước khi đóng được đánh dấu bị gián đoạn (không tự thành "Đã nộp"). | Mất dữ liệu → **P0**; phiên dở dang thành "Đã nộp" → P1 |
| 18 | **Xuất & kiểm tra JSON.** Dữ liệu → **Kiểm tra tính hợp lệ của dữ liệu**, rồi **Xuất JSON**. Mở file, tìm (Ctrl+F) tên tài khoản, email, chữ "cookie", "token", "csrf", một câu trong đề vừa làm. | Kiểm tra báo hợp lệ; file **không** chứa tên/email/cookie/token/nội dung đề. `schemaVersion` = `1.2.0`; phiên có trường `compat`. | Kiểm tra báo không hợp lệ (P1); file chứa thông tin tài khoản hoặc nội dung đề → **P0** |

## Ghi lỗi

Với mỗi lỗi: mức (P0–P3), số bước, mô tả, cách tái hiện, ảnh chụp (đã che thông tin cá nhân), và nếu được: Cài đặt → Chẩn đoán kỹ thuật →
**Báo cáo chẩn đoán** (báo cáo không chứa nội dung đề hay thông tin tài khoản).

Kết luận "sẵn sàng phát hành" chỉ được đưa ra khi các bước 2–5, 11–13, 17–18 **Đạt** trên STUDY4 thật và không còn lỗi P0/P1.
