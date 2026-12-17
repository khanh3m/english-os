# Hướng dẫn cài đặt LAC AI Copilot

> **v0.3.0 (Phase 5):** dùng `phase5/INSTALL_GUIDE.md` trong gói cài (trong repo: `docs/phase5/INSTALL_GUIDE.md`) — gồm cập nhật từ v0.2.0
> giữ dữ liệu, quyền mới `alarms` và phần đồng bộ đám mây tuỳ chọn (mặc định TẮT). Nội dung dưới đây là hướng dẫn v0.2.0, vẫn đúng cho các
> bước cài đặt cơ bản (thay `0.2.0` bằng `0.3.0` trong tên file/thư mục).

## Hướng dẫn v0.2.0

Thời gian: khoảng 3 phút. Không cần tài khoản, máy chủ hay API key.

## Yêu cầu

- Google Chrome **phiên bản 116 trở lên** trên máy tính (Windows / macOS / Linux). Kiểm tra tại `chrome://settings/help`.
- File `lac-copilot-v0.2.0-install.zip`.

## Bước 1. Giải nén

Giải nén `lac-copilot-v0.2.0-install.zip`, bạn sẽ có thư mục:

```
lac-copilot-v0.2.0/
├── extension/        ← thư mục cần chọn ở Bước 3
├── README.md, INSTALL_GUIDE.md, ...
```

Đặt thư mục này ở nơi cố định, ví dụ `Documents/lac-copilot-v0.2.0`. **Không xoá hoặc di chuyển thư mục sau khi cài.** Chrome tải tiện ích trực tiếp từ thư mục này.

## Bước 2. Bật chế độ nhà phát triển

1. Mở tab mới, gõ `chrome://extensions` rồi Enter.
2. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.

## Bước 3. Tải tiện ích

1. Bấm **Load unpacked** (Tải tiện ích đã giải nén).
2. Chọn thư mục `lac-copilot-v0.2.0/extension`. Đây là thư mục chứa file `manifest.json`.
3. Thẻ **LAC AI Copilot 0.2.0** xuất hiện, không có dòng lỗi màu đỏ.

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
| Xem LAC hỗ trợ trang hiện tại tới mức nào | Tab **Hiện tại** → thẻ mức hỗ trợ (Hỗ trợ đầy đủ / một phần / Chưa xác minh) |
| Kiểm tra LAC còn nhận đúng trang STUDY4 | **Cài đặt** → Chẩn đoán kỹ thuật → **Kiểm tra selector trang hiện tại** |
| Kiểm tra dữ liệu có hợp lệ không | **Dữ liệu** → **Kiểm tra tính hợp lệ của dữ liệu** |

## Cập nhật lên phiên bản mới (giữ nguyên dữ liệu)

> **Quan trọng.** Với tiện ích "Load unpacked", Chrome tính **ID tiện ích theo đường dẫn thư mục**. Dữ liệu LAC (IndexedDB,
> `chrome.storage`) gắn với ID đó. Nếu bạn **Load unpacked một thư mục khác**, Chrome coi đó là **một tiện ích mới, dữ liệu trống**
> (dữ liệu cũ vẫn nằm ở tiện ích cũ, chưa mất, nhưng không hiện ở bản mới). Vì vậy hãy cập nhật **đè vào đúng thư mục cũ**.

1. **Sao lưu**: Side Panel → **Dữ liệu** → **Xuất JSON**. Giữ file này cho tới khi kiểm tra xong bản mới.
2. Ghi lại **ID** của thẻ LAC AI Copilot ở `chrome://extensions` (dòng "ID: …").
3. Giải nén `lac-copilot-v0.2.0-install.zip` ra một chỗ tạm. Mở thư mục `lac-copilot-v0.2.0/extension` vừa giải nén,
   chọn **toàn bộ** file và thư mục con bên trong, **chép đè** vào thư mục `extension` cũ mà Chrome đang dùng
   (đường dẫn hiển thị ở thẻ tiện ích, ví dụ `Documents/lac-copilot-v0.1.1/extension`). Chọn "Thay thế tất cả" khi được hỏi.
   Tên thư mục cũ có chữ `v0.1.1` cũng không sao — **đừng đổi tên hoặc di chuyển nó**.
4. **Không bấm Remove (Xoá).** Ở `chrome://extensions`, bấm nút ↻ **Tải lại** (Reload) trên thẻ LAC AI Copilot.
   Bước này bắt buộc: chỉ chép file mà không bấm Tải lại thì Chrome có thể vẫn chạy service worker cũ.
5. Kiểm tra: thẻ hiện **0.2.0**, **ID giống bước 2**, không có nút "Lỗi" màu đỏ. Mở Side Panel → **Dữ liệu** → lịch sử phiên cũ vẫn còn.
6. Tải lại (F5) các tab STUDY4 đang mở.

Dữ liệu được nâng cấp tự động, theo từng lô, không xoá gì: phiên cũ được bổ sung phân loại tương thích (`compat`, nguồn `migration`).
Trạng thái nâng cấp xem ở **Cài đặt → Chẩn đoán kỹ thuật** (mục `migrations`). File JSON xuất từ 0.1.0 / 0.1.1 vẫn nhập được.

**Lỡ Load unpacked thư mục mới và thấy dữ liệu trống?** Đừng gỡ tiện ích cũ. Cách 1: tắt bản mới, bật lại bản cũ, rồi làm lại theo
các bước trên. Cách 2: ở bản mới, **Dữ liệu → Nhập JSON** file đã xuất ở bước 1.

Bấm Tải lại **không xoá dữ liệu**. **Gỡ tiện ích (Remove) sẽ xoá toàn bộ dữ liệu cục bộ**, vì vậy hãy xuất JSON trước khi gỡ.

## Gỡ cài đặt

`chrome://extensions` → **Remove** trên thẻ LAC AI Copilot.

## Câu hỏi thường gặp

**LAC có gửi dữ liệu của tôi đi đâu không?**
Không. v0.2.0 không có máy chủ, không gọi AI, không đồng bộ. Trang extension bị chặn mọi kết nối mạng bằng CSP (`connect-src 'none'`). Dữ liệu nằm trong IndexedDB và `chrome.storage` của trình duyệt trên máy bạn.

**Tại sao kết quả không tự điền?**
Tính năng tự đọc kết quả đang tắt mặc định, vì chưa xác nhận điều khoản STUDY4 cho phép. Bạn có thể tự nhập ở Review Mode, hoặc tự bật mục thử nghiệm trong Cài đặt (có hộp xác nhận).

**"Ước tính tập trung" có chính xác không?**
Đây là **ước tính**. LAC tính thời gian tab hiển thị khi bạn có tương tác, đang nghe audio, hoặc đang trong một khoảng lặng ngắn (mặc định dưới 5 phút, ví dụ khi đọc đoạn văn dài). Con số này không phải thời gian tập trung tuyệt đối.

**Đề có layout "TOEIC Test v2" thì sao?**
LAC nhận ra layout này ("Hỗ trợ một phần") và chỉ ghi thời gian. Chưa theo dõi tiến độ, Part, câu đánh dấu hay nộp bài.

**Đề IELTS thì sao?**
LAC nhận diện kỹ năng (Listening / Reading / Writing) từ tiêu đề đề thi và ghi thời gian, nhưng **chưa xác minh** giao diện IELTS
nên không đếm tiến độ, không đọc kết quả và **không dùng cấu trúc hay thang điểm TOEIC** cho IELTS.
