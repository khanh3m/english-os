# ENGLISH OS MVP — hướng dẫn cài trên Windows

Gói **ứng viên rc1**. Phần web và extension dùng được trên máy. Đồng bộ cloud **chưa bật**.

## Xem thử, không cài gì

Mở `XEM_THU_KHONG_CAN_CAI.html`. Số liệu trong đó là minh hoạ.

## Mở trang web

1. Cài Node.js bản LTS từ https://nodejs.org (một lần).
2. Bấm đúp `MO_ENGLISH_OS.cmd`. Trình duyệt mở `http://localhost:8787/v4.0`.
3. Đóng cửa sổ đen để tắt.

Luôn mở bằng địa chỉ này. Trang mở bằng cách khác sẽ có bộ nhớ riêng, không thấy bài bạn đã lưu.

## Cài LAC Copilot 0.4.0

**Chỉ cài sau khi PO duyệt R1.** Bản 0.4.0 nâng cấp dữ liệu trên máy và không hạ về 0.3.1 được. Giải nén file trong thư mục `extension/` rồi làm theo `INSTALL_GUIDE.md` bên trong. Đang dùng bản cũ thì xuất JSON trước.

## Giọng đọc và micro

- Windows chưa có giọng tiếng Anh: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → Thêm giọng nói → English, rồi mở lại trình duyệt.
- Trang hỏi quyền micro khi bạn bấm ghi. Bản ghi chỉ nằm trong tab, không lưu.

## Dữ liệu nằm ở đâu

| Dữ liệu | Ở đâu | Sao lưu |
|---|---|---|
| Kho, lịch ôn, phiên học | Trong extension | LAC Copilot → Dữ liệu → Xuất JSON, mỗi tuần một lần |
| Sở thích Daily, bài đã lưu, số câu đã luyện | Trình duyệt, tại `localhost:8787` | Chưa có; xoá dữ liệu duyệt web là mất |

Gỡ extension là xoá dữ liệu của nó trên máy. Xuất JSON trước khi gỡ.
