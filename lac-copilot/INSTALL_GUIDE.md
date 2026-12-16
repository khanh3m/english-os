# Hướng dẫn cài đặt LAC AI Copilot v0.1.1

Thời gian: khoảng 3 phút. Không cần tài khoản, máy chủ hay API key.

## Yêu cầu

- Google Chrome **phiên bản 116 trở lên** trên máy tính (Windows / macOS / Linux). Kiểm tra tại `chrome://settings/help`.
- File `lac-copilot-v0.1.1-install.zip`.

## Bước 1. Giải nén

Giải nén `lac-copilot-v0.1.1-install.zip`, bạn sẽ có thư mục:

```
lac-copilot-v0.1.1/
├── extension/        ← thư mục cần chọn ở Bước 3
├── README.md, INSTALL_GUIDE.md, ...
```

Đặt thư mục này ở nơi cố định, ví dụ `Documents/lac-copilot-v0.1.1`. **Không xoá hoặc di chuyển thư mục sau khi cài.** Chrome tải tiện ích trực tiếp từ thư mục này.

## Bước 2. Bật chế độ nhà phát triển

1. Mở tab mới, gõ `chrome://extensions` rồi Enter.
2. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.

## Bước 3. Tải tiện ích

1. Bấm **Load unpacked** (Tải tiện ích đã giải nén).
2. Chọn thư mục `lac-copilot-v0.1.1/extension`. Đây là thư mục chứa file `manifest.json`.
3. Thẻ **LAC AI Copilot 0.1.0** xuất hiện, không có dòng lỗi màu đỏ.

Nếu Chrome báo *"Manifest file is missing or unreadable"*, bạn đã chọn nhầm thư mục ngoài. Hãy chọn thư mục `extension` bên trong.

## Bước 4. Ghim biểu tượng và bật đồng hành

1. Bấm biểu tượng mảnh ghép 🧩 trên thanh công cụ → ghim **LAC AI Copilot**.
2. Bấm biểu tượng LAC → bảng điều khiển (Side Panel) mở bên phải.
3. Đọc thẻ giới thiệu rồi bấm **Bắt đầu đồng hành**.

Trước khi bấm nút này, LAC **không ghi lại bất kỳ dữ liệu nào**.

## Bước 5. Dùng thử

1. Mở một đề trên STUDY4 (`study4.com/tests/...`) và bắt đầu luyện tập với **giao diện mặc định**.
   Nếu trang đề đã mở từ trước khi cài, hãy tải lại trang (F5).
2. Mascot LAC nhỏ sẽ hiện ở lề trái, thu gọn trong lúc làm bài. Bấm vào mascot để mở bảng điều khiển. Nếu không mở được, hãy bấm biểu tượng LAC trên thanh công cụ.
3. Sau khi nộp bài, trang kết quả mở ra. Side Panel chuyển sang **Review Mode** để bạn ghi chú, phân loại lỗi và lưu kiến thức.

## Thao tác thường dùng

| Việc | Cách làm |
|---|---|
| Tạm dừng theo dõi | Side Panel → **Cài đặt** → tắt "Đồng hành khi luyện đề" |
| Ẩn mascot trên trang | Rê chuột vào mascot → bấm `×`. Muốn tắt hẳn: **Cài đặt** → tắt "Hiện mascot LAC trên trang STUDY4" |
| Di chuyển mascot | Kéo thả. LAC tự né khu vực câu hỏi, đồng hồ, nút nộp bài, bảng câu hỏi |
| Giao diện sáng/tối | Nút ◐ ở đầu Side Panel hoặc **Cài đặt** → Giao diện |
| Xuất dữ liệu (sao lưu) | **Dữ liệu** → **Xuất JSON** |
| Xoá toàn bộ dữ liệu | **Dữ liệu** → Xoá dữ liệu → gõ `XOA` để xác nhận |
| Kiểm tra LAC còn nhận đúng trang STUDY4 | **Cài đặt** → Chẩn đoán → **Kiểm tra selector trang hiện tại** |

## Cập nhật lên phiên bản mới

1. Xuất JSON để sao lưu.
2. Giải nén bản mới đè lên thư mục cũ, hoặc đặt ở thư mục mới rồi Load unpacked lại.
3. Ở `chrome://extensions`, bấm nút ↻ (Reload) trên thẻ LAC AI Copilot. Tải lại các tab STUDY4 đang mở.
4. Từ 0.1.0 lên 0.1.1: dữ liệu cũ được giữ nguyên. Phiên cũ không có mốc thời gian chi tiết nên phần "Hôm nay" ghi riêng thời gian đó là "dữ liệu phiên bản cũ". File JSON xuất từ 0.1.0 vẫn nhập được.

Bấm Reload **không xoá dữ liệu**. **Gỡ tiện ích (Remove) sẽ xoá toàn bộ dữ liệu cục bộ**, vì vậy hãy xuất JSON trước khi gỡ.

## Gỡ cài đặt

`chrome://extensions` → **Remove** trên thẻ LAC AI Copilot.

## Câu hỏi thường gặp

**LAC có gửi dữ liệu của tôi đi đâu không?**
Không. v0.1 không có máy chủ. Trang extension bị chặn mọi kết nối mạng bằng CSP (`connect-src 'none'`). Dữ liệu nằm trong IndexedDB và `chrome.storage` của trình duyệt trên máy bạn.

**Tại sao kết quả không tự điền?**
Tính năng tự đọc kết quả đang tắt mặc định, vì chưa xác nhận điều khoản STUDY4 cho phép. Bạn có thể tự nhập ở Review Mode, hoặc tự bật mục thử nghiệm trong Cài đặt (có hộp xác nhận).

**"Ước tính tập trung" có chính xác không?**
Đây là **ước tính**. LAC tính thời gian tab hiển thị khi bạn có tương tác, đang nghe audio, hoặc đang trong một khoảng lặng ngắn (mặc định dưới 5 phút, ví dụ khi đọc đoạn văn dài). Con số này không phải thời gian tập trung tuyệt đối.

**Đề có layout "TOEIC Test v2" thì sao?**
v0.1 chỉ ghi thời gian ở layout này, chưa theo dõi tiến độ.
