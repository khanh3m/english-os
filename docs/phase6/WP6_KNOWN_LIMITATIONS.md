# Phase 6C / WP6 — Hạn chế đã biết

## Phạm vi kiểm thử
- Chỉ dữ liệu tổng hợp; trang STUDY4 trong E2E là mock. **Chưa** kiểm trên STUDY4 thật hay trên Chrome của người dùng.
- Đồng bộ hai thiết bị chỉ kiểm trên **stack cục bộ** (EXT14). Không nói rằng đồng bộ từ xa đã hoạt động.
- Hiệu năng chỉ có ngưỡng hồi quy trên fake-indexeddb (U16), chưa đo trên trình duyệt thật.

## Chức năng
- **Tổng kết chỉ có trên thiết bị đã học.** Phiên (thời lượng, trạng thái, kết quả) không được kéo về thiết bị khác; mục kiến thức kéo về
  vẫn mang `source.sessionId` nhưng **không** sinh tổng kết ở thiết bị nhận (cố ý, EXT14).
- **Trạng thái thông báo theo từng thiết bị** (`chrome.storage.local`), không đồng bộ: xem tổng kết ở máy A không tắt chấm ở máy B
  (máy B vốn cũng không có phiên đó).
- **Phiên nhập từ tệp JSON không bật chấm** (đã kết thúc trước mốc thông báo — không báo dồn lịch sử). Xem trong "Tổng kết các phiên trước".
- **Xoá dữ liệu cục bộ** (`clearAll`) xoá phiên → hết tổng kết; trạng thái thông báo nằm trong `chrome.storage.local` cũng bị xoá theo
  (chỉ `settings`/`dataEpoch` được giữ) → mốc thông báo đặt lại ở lần mở sau, không báo các phiên trước đó.
- **Thời lượng** = hợp các khoảng tab hiển thị hợp lệ, không phải thời gian tập trung thực; không có khoảng hợp lệ → không hiện thời lượng.
- **Kết quả** chỉ hiện khi người dùng tự nhập, hoặc đã thu thập và công tắc thu thập kết quả đang bật (mặc định tắt). Không phần trăm,
  không điểm quy đổi, không so sánh giữa các phiên.
- Tên đề hiển thị là tên STUDY4 đã nhận diện từ trước (Phase 3); WP6 không thu thập thêm. Cụm cấm chỉ áp cho chữ LAC tự viết, không áp cho
  tên đề hay tiêu đề mục do người dùng nhập.
- Danh sách mục trong thẻ tối đa 20 (có dòng "và N mục khác"); lịch sử tối đa 30 phiên gần nhất.
- **"Ôn sớm" vẫn theo thuật toán v1** (ôn sớm "Nhớ rồi" vẫn giãn khoảng) cho tới khi PO duyệt ADR-0007 và migration 0014 qua G1.
  Nút "Ôn sớm các mục này" chỉ là nhãn; không có xử lý riêng ở tầng UI (cố ý — tránh các thiết bị tính lịch khác nhau).
- Giờ trong dòng lịch sử là giờ **kết thúc**; dòng meta trong thẻ là giờ **bắt đầu** (WP6-F03, chờ PO chọn cách hiển thị).

## Kỹ thuật / vận hành
- Tổng kết tính lại mỗi lần side panel tải (15 s/lần và khi có thay đổi) trên ≤ 30 phiên gần nhất; với kho rất lớn có thể chậm hơn U16.
- Gói `lac-copilot-v0.4.0-wp5-wp6-preview-install.zip` là **bản xem trước**, không phải bản phát hành; 0.4.0 chỉ phát hành sau DB 0.3 →
  backend 0.2.
- QA độc lập (Codex/Antigravity) chưa chạy — theo quyết định PO.
