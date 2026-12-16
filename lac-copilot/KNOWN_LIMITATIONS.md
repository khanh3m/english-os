# LAC AI Copilot v0.2.0 — Giới hạn đã biết

## Mức độ xác minh

| Hạng mục | Trạng thái |
|---|---|
| Hoạt động trên STUDY4 thật | **Chưa kiểm thử (mức C chưa thực hiện).** Chỉ có mức A (unit / mock DOM) và mức B (Chromium thật + trang STUDY4 giả lập). Xem `REAL_WORLD_TEST_CHECKLIST.md`. |
| Selector | Lấy từ khảo sát Phase 1 (`selectorVersion s4-default-2026.12.16.2`). STUDY4 đổi giao diện thì phải cập nhật `config/selectors.json`. |
| Điều khoản STUDY4 cho phép tự đọc kết quả / chữa đề | **Chưa xác nhận** → các tính năng này TẮT mặc định. |

## Chức năng

1. **Layout `toeic-v2`**: "Hỗ trợ một phần" — chỉ ghi thời gian. Chưa theo dõi tiến độ, Part, câu đánh dấu, nộp bài. Chỉ coi là đang làm bài khi thấy gốc DOM của v2; chỉ có URL thì là `UNKNOWN`.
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

1. **Bấm mascot để mở Side Panel** gọi `chrome.sidePanel.open()` qua service worker. Chrome yêu cầu thao tác này xuất phát từ hành động của người dùng, nhưng việc giữ được "user gesture" khi chuyển qua tin nhắn **chưa được xác minh** trên Chrome thật (v0.2.0: đã hoạt động trong Chromium headless — mục 25). Nếu không mở được, mascot hiện lời nhắc bấm biểu tượng LAC trên thanh công cụ (cách này luôn hoạt động).
2. **Phát hiện phiên mất tín hiệu** chạy khi service worker khởi động, khi mở Side Panel và khi có event mới (tối đa 1 lần/60 giây).
   Không xin quyền `alarms`, nên nếu không có hoạt động nào của LAC thì trạng thái trong DB chỉ được cập nhật ở lần kế tiếp;
   tuy vậy side panel luôn tính trạng thái tín hiệu tại thời điểm mở (`STALE` sau 5 phút không có tín hiệu) và phiên mất tín hiệu
   kết thúc tại **tín hiệu cuối cùng** (không cộng thêm thời gian ảo). Tab bị ẩn lâu (Chrome giãn hẹn giờ của tab ẩn,
   hoặc đóng băng tab) có thể hiện `UNKNOWN`/`STALE` rồi tự nối lại khi trang gửi tín hiệu (`SESSION_RESUMED`). Ngưỡng 90 giây / 5 phút là quy ước, chưa hiệu chỉnh bằng dữ liệu thật.
3. **Dữ liệu thời gian** gửi theo heartbeat mỗi 20 giây và khi rời trang. Trình duyệt bị đóng đột ngột có thể làm mất tối đa khoảng 20 giây thời gian cuối.
4. **"Ước tính tập trung"** là ước tính theo quy tắc (tương tác 30 giây, audio, khoảng lặng ≤ 5 phút). Đây không phải thời gian tập trung tuyệt đối.
5. **Gỡ tiện ích sẽ xoá toàn bộ dữ liệu** (IndexedDB và `chrome.storage` của extension). Bấm Reload ở `chrome://extensions` không xoá dữ liệu. Hãy xuất JSON trước khi gỡ.
6. Trang STUDY4 đang mở trước khi cài hoặc cập nhật extension cần **tải lại** để content script chạy.
7. Mascot ở màn hình hẹp: thử kích thước đầy đủ → tự thu nhỏ (42 px) → nép mép → **tạm ẩn** nếu vẫn chồng lên vùng cấm (quy tắc ở đầu `mascotHost.js`). Bong bóng lời nhắc có thể tạm đè lên nội dung trong vài giây. Trong Exam Mode, bong bóng chỉ hiện khi thật cần.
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
    Trên màn hình cảm ứng (không có hover) nút giữ 0.15 nhưng vẫn bấm được. (Từ v0.2.0 không còn dạng ghost mờ 0.38: thiếu chỗ thì thu nhỏ hoặc tạm ẩn.)
    Trong Exam Mode với cài đặt mặc định "luôn thu gọn", nút – không mở rộng được mascot (hành vi có từ v0.1.0, chưa đổi).
16. **Đã kiểm thử bằng mock** (unit / mock DOM / E2E Chromium trên trang giả lập) cho toàn bộ bản sửa 0.1.1. **Chưa kiểm thử trên STUDY4 thật.**

## Bổ sung từ v0.2.0 (Phase 3)

17. **Cập nhật bản "Load unpacked"**: ID tiện ích phụ thuộc **đường dẫn thư mục**. Load unpacked thư mục khác = tiện ích mới, dữ liệu
    trống (dữ liệu cũ vẫn ở tiện ích cũ). Phải chép đè vào đúng thư mục cũ rồi bấm **Tải lại** (`INSTALL_GUIDE.md`). Không thêm trường
    `key` vào manifest để cố định ID, vì làm vậy sẽ **đổi ID của người đang dùng** và làm họ mất dữ liệu sau cập nhật.
18. **Chép file mới mà không bấm Tải lại**: trong Chromium (Playwright, headless) đã quan sát thấy sau khi khởi động lại trình duyệt,
    manifest mới được đọc nhưng **service worker cũ vẫn chạy** từ bộ nhớ đệm. Chưa kiểm chứng trên Chrome bản phát hành. Vì vậy
    bước Tải lại là bắt buộc. Kiểm thử tự động mô phỏng "Tải lại" bằng cách xoá bộ nhớ đệm service worker của hồ sơ
    (vì `chrome.runtime.reload()` trong môi trường kiểm thử làm extension bị tắt).
19. **Bảng tương thích** (`STUDY4_COMPATIBILITY_MATRIX.md`): chỉ TOEIC giao diện mặc định là "Hỗ trợ đầy đủ" (theo khảo sát Phase 1,
    kiểm thử trên mock). IELTS Listening/Reading/Writing và đề khác: "Chưa xác minh" — chỉ ghi thời gian, không đếm tiến độ, không đọc
    kết quả, không dùng cấu trúc/thang điểm TOEIC. Nhận diện kỹ năng IELTS dựa trên tiêu đề / nhãn đề, có thể sai nếu STUDY4 đặt tên khác.
20. **Nhận diện lại khi DOM đến muộn**: thử lại sau 0,5 / 1,5 / 3 / 6 / 10 giây. Trang dựng xong sau 10 giây vẫn là `UNKNOWN`
    cho tới lần điều hướng kế tiếp (hoặc tải lại trang).
21. **Điều hướng mềm (SPA)**: theo dõi `popstate` và Navigation API (`navigatesuccess`). Thay đổi URL bằng `history.pushState`
    mà không phát sự kiện nào trong hai sự kiện trên (trình duyệt cũ) sẽ không được phát hiện cho tới khi tải lại trang.
22. **Nâng cấp dữ liệu (migration)** chạy khi service worker khởi động, theo lô 200 bản ghi. Nếu bị ngắt (đóng trình duyệt), lần khởi
    động sau chạy tiếp từ con trỏ đã lưu. Lỗi nâng cấp được ghi ở Chẩn đoán; **dữ liệu không bị xoá hay reset**. Phiên cũ được phân
    loại lại từ `pageType`/`layout` đã lưu, nên phiên IELTS cũ không có tiêu đề chỉ được ghi là "Đề khác / chưa xác định".
23. **Kho kiến thức — chống trùng**: cùng loại + cùng tiêu đề sau chuẩn hoá (bỏ dấu cách thừa, không phân biệt hoa/thường) bị từ chối.
    Hai mục cùng nội dung nhưng khác tiêu đề vẫn được lưu.
24. **Hiệu năng** chỉ đo trên trang giả lập trong Chromium headless (`PERFORMANCE_REPORT.md`). Chưa đo trên STUDY4 thật, máy yếu,
    hay Chrome có nhiều tiện ích khác.
25. **Side Panel gốc của Chrome**: bấm mascot bằng chuột thật đã mở được Side Panel gốc trong **Chromium headless (Playwright)**
    (`chrome.runtime.getContexts` thấy ngữ cảnh `SIDE_PANEL`), tức là "user gesture" được giữ qua tin nhắn ở môi trường đó.
    **Chưa kiểm thử trên Chrome bản phát hành** (giao diện khung Side Panel, độ rộng do người dùng kéo). Kiểm thử bố cục 280–600 px
    mở `sidepanel.html` trong tab thường với kích thước tương ứng.
