# LAC AI Copilot v0.1.0 — Giới hạn đã biết

## Mức độ xác minh

| Hạng mục | Trạng thái |
|---|---|
| Hoạt động trên STUDY4 thật | **Chưa kiểm thử.** Chỉ mới kiểm thử trên mock fixtures (unit / mock DOM / E2E Chromium). |
| Selector | Lấy từ khảo sát Phase 1 (`selectorVersion s4-default-2026.12.16.1`). STUDY4 đổi giao diện thì phải cập nhật `config/selectors.json`. |
| Điều khoản STUDY4 cho phép tự đọc kết quả / chữa đề | **Chưa xác nhận** → các tính năng này TẮT mặc định. |

## Chức năng

1. **Layout `toeic-v2`**: chỉ ghi thời gian (phiên VISIT). Chưa theo dõi tiến độ, Part, nộp bài. Không xác định đã bắt đầu thi hay chưa.
2. **Trang kết quả Full Test**: chưa khảo sát DOM. Điểm quy đổi TOEIC (tổng / Listening / Reading) luôn là `null` + `unverified`. LAC không tự quy đổi điểm.
3. **Tự nộp bài khi hết giờ** (Full Test): chưa xác minh. Nếu STUDY4 nộp mà không có hộp xác nhận, `SUBMIT_INTENT` có thể không được ghi. Kết quả vẫn được ghép nếu mở ở cùng tab (confidence `medium`).
4. **"Làm lại câu sai"** (`/retake/`) và iframe chi tiết câu: được nhận diện nhưng không tạo phiên làm bài.
5. **Tự đọc kết quả, bảng tag, trạng thái câu**: tắt mặc định. Khi tắt, Review Mode dùng câu đã đánh dấu và câu người dùng tự thêm. Kết quả có thể nhập tay.
6. **Kho kiến thức**: người dùng tự ghi. LAC không tự sao chép lời giải, transcript, đáp án hay ngân hàng câu hỏi.
7. **AI Assist**: chưa có (luôn tắt, không bật được).
8. **Đồng bộ với ENGLISH OS**: chưa có backend. `SyncEngine` dùng adapter `local-only`, event giữ trạng thái `pending`. JSON Export chỉ để kiểm thử và sao lưu.

## Kỹ thuật

1. **Bấm mascot để mở Side Panel** gọi `chrome.sidePanel.open()` qua service worker. Chrome yêu cầu thao tác này xuất phát từ hành động của người dùng, nhưng việc giữ được "user gesture" khi chuyển qua tin nhắn **chưa được xác minh** trên Chrome thật. Nếu không mở được, mascot hiện lời nhắc bấm biểu tượng LAC trên thanh công cụ (cách này luôn hoạt động).
2. **Phát hiện phiên mất tín hiệu** (`stale`, `submit_unconfirmed`) chỉ chạy khi service worker khởi động. v0.1 không xin quyền `alarms`. Một phiên có thể hiển thị "đang học" lâu hơn thực tế cho tới lần khởi động sau, hoặc cho tới khi tab đóng / rời trang.
3. **Dữ liệu thời gian** gửi theo heartbeat mỗi 20 giây và khi rời trang. Trình duyệt bị đóng đột ngột có thể làm mất tối đa khoảng 20 giây thời gian cuối.
4. **"Ước tính tập trung"** là ước tính theo quy tắc (tương tác 30 giây, audio, khoảng lặng ≤ 5 phút). Đây không phải thời gian tập trung tuyệt đối.
5. **Gỡ tiện ích sẽ xoá toàn bộ dữ liệu** (IndexedDB và `chrome.storage` của extension). Bấm Reload ở `chrome://extensions` không xoá dữ liệu. Hãy xuất JSON trước khi gỡ.
6. Trang STUDY4 đang mở trước khi cài hoặc cập nhật extension cần **tải lại** để content script chạy.
7. Mascot ở màn hình hẹp sẽ "nép mép" (chỉ ló một phần ở cạnh trái), hoặc ẩn nếu không còn chỗ. Bong bóng lời nhắc có thể tạm đè lên nội dung trong vài giây. Trong Exam Mode, bong bóng chỉ hiện khi thật cần.
8. Chỉ hỗ trợ Chrome máy tính ≥ 116. Chưa thử trên Edge, Brave hay màn hình cảm ứng.
9. Khi mở nhiều tab cùng một đề, mỗi tab là một phiên riêng (`concurrentWith`). LAC không cộng dồn thời gian giữa các tab.
10. Trường `instances` trong phiên lưu `tabId` của Chrome. Đây là số tạm thời của trình duyệt, không phải thông tin tài khoản.
