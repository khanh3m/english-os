# LAC AI Copilot v0.1.1 — Giới hạn đã biết

## Mức độ xác minh

| Hạng mục | Trạng thái |
|---|---|
| Hoạt động trên STUDY4 thật | **Chưa kiểm thử.** Chỉ mới kiểm thử trên mock fixtures (unit / mock DOM / E2E Chromium). |
| Selector | Lấy từ khảo sát Phase 1 (`selectorVersion s4-default-2026.12.16.1`). STUDY4 đổi giao diện thì phải cập nhật `config/selectors.json`. |
| Điều khoản STUDY4 cho phép tự đọc kết quả / chữa đề | **Chưa xác nhận** → các tính năng này TẮT mặc định. |

## Chức năng

1. **Layout `toeic-v2`**: chỉ ghi thời gian (phiên VISIT). Chưa theo dõi tiến độ, Part, nộp bài. Không xác định đã bắt đầu thi hay chưa.
2. **Trang kết quả Full Test**: chưa khảo sát DOM. Điểm quy đổi TOEIC (tổng / Listening / Reading) luôn là `null` + `unverified`. LAC không tự quy đổi điểm.
3. **Tự nộp bài khi hết giờ** (Full Test): hành vi của STUDY4 **chưa xác minh**. Từ v0.1.1, khi không thấy người dùng bấm nộp, LAC
   **không tự** chuyển phiên sang "đã nộp": kết quả được ghi `RESULT_OBSERVED` kèm ứng viên (lý do `possible_timeout_autosubmit` nếu
   đã gần hết thời gian làm bài) và người dùng tự xác nhận bằng nút **"Đúng, ghép vào phiên này"** trong Review Mode.
   Đổi lại, một bài nộp thật nhưng LAC không thấy lần bấm nộp sẽ ở trạng thái "chờ xác nhận" cho tới khi người dùng xác nhận.
4. **"Làm lại câu sai"** (`/retake/`) và iframe chi tiết câu: được nhận diện nhưng không tạo phiên làm bài.
5. **Tự đọc kết quả, bảng tag, trạng thái câu**: tắt mặc định. Khi tắt, Review Mode dùng câu đã đánh dấu và câu người dùng tự thêm. Kết quả có thể nhập tay.
6. **Kho kiến thức**: người dùng tự ghi. LAC không tự sao chép lời giải, transcript, đáp án hay ngân hàng câu hỏi.
7. **AI Assist**: chưa có (luôn tắt, không bật được).
8. **Đồng bộ với ENGLISH OS**: chưa có backend. `SyncEngine` dùng adapter `local-only`, event giữ trạng thái `pending`. JSON Export chỉ để kiểm thử và sao lưu.

## Kỹ thuật

1. **Bấm mascot để mở Side Panel** gọi `chrome.sidePanel.open()` qua service worker. Chrome yêu cầu thao tác này xuất phát từ hành động của người dùng, nhưng việc giữ được "user gesture" khi chuyển qua tin nhắn **chưa được xác minh** trên Chrome thật. Nếu không mở được, mascot hiện lời nhắc bấm biểu tượng LAC trên thanh công cụ (cách này luôn hoạt động).
2. **Phát hiện phiên mất tín hiệu** chạy khi service worker khởi động, khi mở Side Panel và khi có event mới (tối đa 1 lần/60 giây).
   Không xin quyền `alarms`, nên nếu không có hoạt động nào của LAC thì trạng thái trong DB chỉ được cập nhật ở lần kế tiếp;
   tuy vậy side panel luôn tính trạng thái tín hiệu tại thời điểm mở (`STALE` sau 5 phút không có tín hiệu) và phiên mất tín hiệu
   kết thúc tại **tín hiệu cuối cùng** (không cộng thêm thời gian ảo). Tab bị ẩn lâu (Chrome giãn hẹn giờ của tab ẩn,
   hoặc đóng băng tab) có thể hiện `UNKNOWN`/`STALE` rồi tự nối lại khi trang gửi tín hiệu (`SESSION_RESUMED`). Ngưỡng 90 giây / 5 phút là quy ước, chưa hiệu chỉnh bằng dữ liệu thật.
3. **Dữ liệu thời gian** gửi theo heartbeat mỗi 20 giây và khi rời trang. Trình duyệt bị đóng đột ngột có thể làm mất tối đa khoảng 20 giây thời gian cuối.
4. **"Ước tính tập trung"** là ước tính theo quy tắc (tương tác 30 giây, audio, khoảng lặng ≤ 5 phút). Đây không phải thời gian tập trung tuyệt đối.
5. **Gỡ tiện ích sẽ xoá toàn bộ dữ liệu** (IndexedDB và `chrome.storage` của extension). Bấm Reload ở `chrome://extensions` không xoá dữ liệu. Hãy xuất JSON trước khi gỡ.
6. Trang STUDY4 đang mở trước khi cài hoặc cập nhật extension cần **tải lại** để content script chạy.
7. Mascot ở màn hình hẹp sẽ "nép mép" (chỉ ló một phần ở cạnh trái), hoặc ẩn nếu không còn chỗ. Bong bóng lời nhắc có thể tạm đè lên nội dung trong vài giây. Trong Exam Mode, bong bóng chỉ hiện khi thật cần.
8. Chỉ hỗ trợ Chrome máy tính ≥ 116. Chưa thử trên Edge, Brave hay màn hình cảm ứng.
9. Khi mở nhiều tab cùng một đề, mỗi tab là một phiên riêng (`concurrentWith`). Từ v0.1.1, "Hôm nay" hiển thị thời gian
   **không trùng lặp** (hợp các khoảng thời gian) và ghi riêng phần học song song. Giới hạn:
   - Dữ liệu tạo bởi v0.1.0 **không có khoảng thời gian** → được báo riêng là "dữ liệu phiên bản cũ", không tính vào tổng không trùng lặp và không suy đoán trùng lặp.
   - Mỗi instance lưu tối đa 200 khoảng; vượt ngưỡng thì gộp khe nhỏ nhất → tổng không trùng lặp là **cận trên** (cờ `intervalsApproximate`, side panel ghi "gần đúng").
   - Hai tab cùng *hiển thị* (ví dụ hai cửa sổ cạnh nhau) đều được coi là đang học; LAC không biết mắt người dùng đang nhìn tab nào.
   - Phần khoảng thời gian sau heartbeat cuối (≤ 20 giây) có thể không được ghi nếu trình duyệt đóng đột ngột.
10. Trường `instances` trong phiên lưu `tabId` của Chrome. Đây là số tạm thời của trình duyệt, không phải thông tin tài khoản.

## Bổ sung từ v0.1.1 (Phase 2.1)

11. **Rào chắn "kết quả cũ" theo resultId** giả định STUDY4 cấp resultId tăng dần. Điều này **chưa xác minh**. Nếu sai, một kết quả
    mới có id nhỏ hơn id đã biết sẽ không tự ghép (chỉ ghi `RESULT_OBSERVED`); người dùng vẫn có thể ghép thủ công.
12. **Ghép kết quả khi chỉ có `dialog_open`/`pending`** cần cả cùng tab và referrer là trang đề. Nếu trình duyệt không gửi referrer
    (chính sách referrer của trang, tiện ích chặn referrer…), LAC chờ `SUBMIT_NAVIGATION` đến muộn (đối soát trong 10 phút) hoặc người dùng xác nhận.
13. **Nhập JSON**: giới hạn 10 MB; lược đồ strict nên file chỉnh tay có thêm trường lạ sẽ bị từ chối toàn bộ (không nhập một phần).
    Event phải thuộc một phiên có trong file hoặc đã có trên máy. Validator nhúng chỉ hỗ trợ tập con từ khoá JSON Schema mà
    `DATA_SCHEMA.json` dùng (từ khoá khác → từ chối) và đã được đối chiếu với Ajv trên 400 biến thể ngẫu nhiên, không phải chứng minh hình thức.
14. **Xoá dữ liệu khi trang STUDY4 đang mở**: nếu vẫn đang theo dõi, LAC bắt đầu phiên MỚI từ thời điểm xoá (`navType: after_clear`).
    Đây là dữ liệu mới, không phải dữ liệu cũ được khôi phục. Content script của bản cũ (trước khi cập nhật, chưa tải lại trang)
    không gửi epoch → event của nó bị bỏ sau lần xoá đầu tiên cho tới khi trang được tải lại.
15. **Nút điều khiển mascot** (– thu gọn/mở rộng, × ẩn) luôn hiện mờ (0.15) và chỉ rõ khi hover hoặc focus bằng bàn phím vào chính nút đó.
    Trên màn hình cảm ứng (không có hover) nút giữ 0.15 nhưng vẫn bấm được. Ở dạng ghost, cả mascot mờ 0.38 nên nút còn mờ hơn.
    Trong Exam Mode với cài đặt mặc định "luôn thu gọn", nút – không mở rộng được mascot (hành vi có từ v0.1.0, chưa đổi).
16. **Đã kiểm thử bằng mock** (unit / mock DOM / E2E Chromium trên trang giả lập) cho toàn bộ bản sửa 0.1.1. **Chưa kiểm thử trên STUDY4 thật.**
