# Hướng dẫn cài đặt và nâng cấp LAC AI Copilot 0.4.0

> **Đang ở bản xem trước 0.5.0?** Đừng làm theo phần "Nâng cấp" bên dưới. Giải nén vào **thư mục mới** rồi nạp bằng *Load unpacked*, tốt nhất trong một
> profile Chrome riêng. Không chép đè bản đang dùng. Các bước dưới đây dành cho 0.4.0.

Cần Google Chrome 116 trở lên trên máy tính. Dữ liệu nằm trong trình duyệt của bạn. Đồng bộ đám mây **mặc định tắt**.

## Nâng cấp từ 0.3.1 (giữ dữ liệu)

> Chrome nhận diện tiện ích theo **đường dẫn thư mục**. Phải chép đè vào **đúng thư mục cũ**. Nạp thư mục khác thì dữ liệu cũ sẽ không hiện.
>
> **Sau khi lên 0.4.0 không quay lại 0.3.1 được.** Dữ liệu không mất, nhưng 0.3.1 không mở được kho mới, và cũng không nhập được file JSON xuất từ 0.4.0.

1. Mở `chrome://extensions`, bật **Developer mode**. Ghi lại **ID** và **đường dẫn thư mục** của thẻ LAC.
2. Trong bảng LAC: **Dữ liệu → Xuất JSON**. Lưu ngoài thư mục tiện ích. Làm việc này cho **từng profile Chrome** dùng cùng thư mục.
3. Ghi số mục kiến thức, số phiên, số kết quả.
4. Đóng bảng LAC và các tab STUDY4. Sao chép thư mục tiện ích cũ ra nơi khác, ví dụ `extension-0.3.1-backup`.
5. Kiểm mã băm của file ZIP bằng PowerShell, so với mã trong tài liệu phát hành:

   ```powershell
   Get-FileHash .\lac-copilot-v0.4.0-rc1-install.zip -Algorithm SHA256
   ```

6. Giải nén ZIP ra chỗ tạm. Chép **toàn bộ nội dung bên trong** `lac-copilot-v0.4.0\extension` đè vào thư mục cũ, chọn thay thế tất cả.
7. Ở `chrome://extensions`, bấm **Tải lại** trên thẻ LAC. **Không bấm Xoá**: xoá tiện ích là xoá dữ liệu.
8. Kiểm tra: phiên bản **0.4.0**, **ID không đổi**, các con số ở bước 3 không đổi, **Dữ liệu → Kiểm tra tính hợp lệ của dữ liệu** báo hợp lệ.
9. Tải lại (F5) các tab STUDY4.

**Nếu ID khác:** đừng xoá gì. Trả thư mục về đúng đường dẫn cũ rồi tải lại.

**Nếu số liệu ít đi:** dừng dùng, xuất JSON và giữ nguyên máy như vậy.

## Cài mới

1. Giải nén vào một nơi cố định. Không đổi tên hay di chuyển thư mục sau khi cài.
2. `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension` có file `manifest.json`.
3. Ghim biểu tượng LAC, mở bảng, đọc phần giới thiệu rồi bấm **Bắt đầu đồng hành**. Trước khi bấm, LAC không ghi dữ liệu nào.

## Có gì mới so với 0.3.1

- Kho kiến thức mở rộng, **Lưu nhanh**, tìm kiếm và lọc, chặn mục trùng, gộp thủ công.
- Tab **Ôn tập**: thẻ ghi nhớ, điền từ, sửa lỗi, ghép từ, lịch ôn.
- Tổng kết sau phiên học.
- Nội dung đang nhập không bị mất khi bảng tự làm mới.

Không thêm quyền nào của Chrome. Có một lệnh phím tắt **Lưu nhanh**, chưa gán phím; tự gán tại `chrome://extensions/shortcuts`.

## Đồng bộ

Phần đồng bộ kiến thức giữa các thiết bị của 0.4.0 cần máy chủ phiên bản mới. **Máy chủ đó chưa được triển khai**, nên hãy để đồng bộ tắt cho tới khi có thông báo.

Không dán khoá bí mật, mật khẩu hay mã truy cập vào tiện ích hoặc khung chat.

## Gỡ cài đặt

Xuất JSON trước. `chrome://extensions` → **Xoá** sẽ xoá toàn bộ dữ liệu cục bộ.

## Câu hỏi thường gặp

**LAC có gửi dữ liệu đi đâu không?** Không, trừ khi bạn tự cấu hình máy chủ, đăng nhập và bật đồng ý đồng bộ.

**Vì sao kết quả không tự điền?** Tính năng đọc kết quả tắt mặc định vì chưa xác nhận điều khoản STUDY4. Bạn có thể tự nhập ở Review Mode.

**Thời gian tập trung có chính xác không?** Đây là ước tính theo tương tác, audio và khoảng lặng ngắn.
