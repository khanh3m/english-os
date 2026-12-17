# Hướng dẫn cài đặt — LAC Copilot v0.3.1 và ENGLISH OS V3.7 Connected

> Không cần tài khoản hay máy chủ để dùng như trước: **đồng bộ đám mây mặc định TẮT**. Phần "Đồng bộ (tuỳ chọn)" chỉ dùng được sau khi
> dự án Supabase dev được thiết lập theo `SUPABASE_SETUP_GUIDE.md` — việc này **chưa được thực hiện**.

## A. Extension LAC Copilot v0.3.1

### Yêu cầu
- Google Chrome ≥ 116 trên máy tính. File `lac-copilot-v0.3.1-install.zip` (v0.3.1 = v0.3.0 + sửa lỗi QA-01/QA-02; thư mục bên trong là `lac-copilot-v0.3.1/extension`).

### A0. Đang dùng v0.3.0 — cập nhật lên v0.3.1 GIỮ ID, đăng nhập và dữ liệu
1. `chrome://extensions` → bật **Developer mode** → ghi lại **ID** và **đường dẫn** thư mục đang cài (dòng "Loaded from" / "Đã tải từ").
2. Giải nén `lac-copilot-v0.3.1-install.zip` ra chỗ tạm. Chép **toàn bộ nội dung** của `lac-copilot-v0.3.1/extension` **đè vào đúng thư mục ở bước 1**
   (chọn "Replace" khi được hỏi). **Không** Load unpacked thư mục `lac-copilot-v0.3.1/extension` mới — ID sẽ đổi.
3. Bấm ↻ **Tải lại** trên thẻ. **Không** bấm Remove.
4. Kiểm tra: phiên bản **0.3.1**, ID **giống bước 1**; side panel → Cài đặt › Đồng bộ đám mây vẫn đăng nhập, đồng ý giữ nguyên.
   Không có thay đổi IndexedDB (vẫn v2); lỗi chẩn đoán cũ được làm sạch khi service worker khởi động.

### A1. Đang dùng v0.2.0 (hoặc 0.1.x) — cập nhật GIỮ dữ liệu
1. Side panel → **Dữ liệu** → **Xuất JSON** (sao lưu). Ghi lại **ID** tiện ích ở `chrome://extensions`.
2. Giải nén zip ra chỗ tạm. Chép **toàn bộ nội dung** `lac-copilot-v0.3.1/extension` **đè vào thư mục `extension` đang được Chrome dùng**
   (đường dẫn hiện trên thẻ tiện ích khi bật Developer mode).
3. Bấm ↻ **Tải lại** trên thẻ. **Không** bấm Remove, **không** Load unpacked thư mục mới (ID sẽ đổi và dữ liệu cũ nằm ở bản cũ).
4. Kiểm tra: phiên bản **0.3.1**, ID **giống bước 1**, dữ liệu cũ còn nguyên. Cơ sở dữ liệu cục bộ tự nâng lên phiên bản 2 (thêm 3 kho cho đồng bộ),
   không sửa dữ liệu cũ (kiểm bằng `updateCompat.e2e.test.js`).

### A2. Cài mới
1. Giải nén vào nơi cố định (ví dụ `Documents/lac-copilot-v0.3.1`). Không xoá/di chuyển sau khi cài.
2. `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension` (chứa `manifest.json`).
3. Ghim biểu tượng LAC, mở side panel, bấm **Bắt đầu đồng hành**.

### Quyền
`storage`, `sidePanel`, `alarms` (mới: hẹn giờ đồng bộ 5 phút — không làm gì khi đồng bộ đang tắt). Quyền truy cập máy chủ đồng bộ là **tuỳ chọn**,
chỉ được hỏi khi bạn bấm "Lưu & cấp quyền truy cập máy chủ" và chỉ cho đúng địa chỉ bạn nhập.

## B. Trang ENGLISH OS V3.7 Connected

V3.7 = V3.6 giữ nguyên toàn bộ giao diện + 2 trang kết nối ("Tài khoản & đồng bộ", "Lịch sử học (máy chủ)"). Các trang prototype vẫn là dữ liệu mẫu.

1. Cần Node.js ≥ 20. Từ thư mục mã nguồn backend (`english-os-backend-v0.1.0-source.zip`, hoặc repo):
   ```bash
   node backend/scripts/serve-frontend.mjs
   ```
2. Mở `http://127.0.0.1:8787`. Máy chủ chỉ nghe trên 127.0.0.1 và chỉ phục vụ file V3.7 (và V3.6 tại `/v3.6`).
3. Mở file trực tiếp (`file://`) vẫn xem được phần prototype nhưng phần kết nối bị tắt và có cảnh báo (trình duyệt chặn đăng nhập từ `file://`).

## C. Đồng bộ (tuỳ chọn — chỉ sau khi dự án dev sẵn sàng)

1. Người quản trị (bạn) hoàn tất `SUPABASE_SETUP_GUIDE.md` cho dự án `english-os-dev` và có: **URL dự án** `https://<ref>.supabase.co` và **khoá publishable**
   (`sb_publishable_…`). Hai giá trị này không phải bí mật.
2. Extension → **Cài đặt** → **Đồng bộ đám mây (ENGLISH OS)** → nhập URL + khoá publishable → **Lưu & cấp quyền** → Chrome hỏi quyền cho đúng host đó.
3. Nhập email → nhận mã 6 số → đăng nhập, đặt tên thiết bị.
4. Bật **Đồng bộ hoạt động** và/hoặc **Đồng bộ kiến thức** (hai đồng ý riêng). Dữ liệu cũ trên máy **không** tự gửi — muốn gửi, bật riêng "Gửi cả dữ liệu cũ".
5. Trang V3.7 → **Tài khoản & đồng bộ** → nhập cùng URL + khoá → đăng nhập cùng email để xem dữ liệu đã đồng bộ.

**Không bao giờ** dán khoá bí mật (`sb_secret_…`), khoá service-role, mật khẩu database hay access token vào extension, trang web hay khung chat —
extension và trang sẽ từ chối các khoá bí mật nhận dạng được.

## D. Gỡ / tắt

- Tắt đồng bộ: tắt hai công tắc đồng ý, hoặc "Tạm dừng", hoặc "Đăng xuất" — dữ liệu trên máy giữ nguyên.
- Xoá dữ liệu trên máy chủ: Cài đặt → (chi tiết) → "Xoá dữ liệu trên máy chủ" hoặc trang V3.7. Không xoá dữ liệu trên máy.
- Gỡ extension sẽ xoá dữ liệu cục bộ của Chrome cho tiện ích — hãy **Xuất JSON** trước.
