# Phiếu kiểm phím tắt Quick Capture (UX §3.1)

Người làm: **người dùng, trên máy thật**. Claude không làm được bước này vì cần Windows, bộ gõ tiếng Việt và Chrome đã đăng nhập của anh/chị.
Thời gian: khoảng 15 phút. Cần có kết quả **trước WP3**.
Công cụ: extension dò `prototypes/shortcut-probe/`. Extension này không xin quyền, không gọi mạng, không đọc trang và **không** đụng tới LAC Copilot đang cài.

## A. Cài extension dò (2 phút)

1. Lấy thư mục `prototypes/shortcut-probe/` từ nhánh `feature/phase6-wpux` về máy, đặt ở thư mục riêng (ví dụ `D:\eos-shortcut-probe`).
2. Chrome → `chrome://extensions` → bật **Chế độ dành cho nhà phát triển** → **Tải tiện ích đã giải nén** → chọn thư mục đó.
3. Ghim biểu tượng "LAC Shortcut Probe", rồi bấm vào biểu tượng. Bảng hiện ra cho biết Chrome **đã gán** hay **chưa gán** từng ứng viên.

> Kiểm tự động đã chạy (Chromium trên Linux, hồ sơ sạch, không có extension khác): cả 3 ứng viên đều được gán. Kết quả này **không** thay cho kiểm trên máy anh/chị, vì xung đột thường đến từ extension khác, hệ điều hành hoặc bộ gõ.

## B. Các bước kiểm

Ghi **Đạt / Không đạt / Không áp dụng** vào cột của từng ứng viên.
- Ứng viên 1: **Alt+Shift+L** (đề xuất chính)
- Ứng viên 2: **Alt+Shift+K**
- Ứng viên 3: **Ctrl+Shift+Y** (trên macOS là Cmd+Shift+Y)

| # | Bước | Đạt khi | 1 | 2 | 3 |
|---|---|---|---|---|---|
| B1 | Mở popup của extension dò | Ứng viên hiện màu xanh, không phải "chưa gán" | | | |
| B2 | Mở một trang bất kỳ, bấm vào vùng trống của trang, nhấn phím | Huy hiệu hiện đúng chữ L / K / Y | | | |
| B3 | Bấm vào một ô nhập (ví dụ ô tìm kiếm của trang), nhấn phím | Huy hiệu vẫn hiện; ô nhập **không** bị gõ thêm ký tự lạ | | | |
| B4 | **Windows có từ 2 ngôn ngữ nhập trở lên** (Cài đặt → Thời gian và ngôn ngữ → Ngôn ngữ): nhấn phím | Ngôn ngữ nhập ở thanh tác vụ **không** đổi | | | |
| B5 | **Bộ gõ tiếng Việt** (Unikey / EVKey / OpenKey) đang bật, gõ thử "Việt" trong ô nhập, rồi nhấn phím | Bộ gõ không bị tắt hay đổi bảng mã; huy hiệu vẫn hiện | | | |
| B6 | Như B5 nhưng bộ gõ đang **tắt** | Huy hiệu hiện | | | |
| B7 | Mở trang luyện đề STUDY4 (chỉ mở trang, **không** cần làm bài), bấm vào vùng trống rồi nhấn phím | Huy hiệu hiện; trang không phản ứng gì khác | | | |
| B8 | `chrome://extensions/shortcuts` → đổi ứng viên 1 sang một phím khác rồi nhấn thử | Phím mới hoạt động. Mục này chỉ để xác nhận người dùng luôn tự đổi được | | | |
| B9 | *(chỉ khi có máy Mac)* Lặp lại B2–B3 với Option+Shift+L | Huy hiệu hiện; ô nhập không sinh ký tự đặc biệt | | | |

Thông tin máy, cần ghi để đối chiếu:

| Mục | Giá trị |
|---|---|
| Hệ điều hành và phiên bản | |
| Phiên bản Chrome (`chrome://version`) | |
| Ngôn ngữ nhập của Windows | |
| Bộ gõ tiếng Việt, phiên bản, phím bật/tắt đang cấu hình | |
| Các extension khác đang bật có phím tắt (xem `chrome://extensions/shortcuts`) | |

## C. Quy tắc quyết định (theo UX §3.1)

- Ứng viên **đạt mọi dòng áp dụng** → dùng làm `suggested_key` ở WP3 (ưu tiên theo thứ tự 1 → 2 → 3).
- Không ứng viên nào đạt → **không** đặt `suggested_key`; onboarding mời người dùng tự chọn phím.
- Kết quả ghi vào báo cáo WP3 cùng bảng thông tin máy ở trên.

## D. Dọn dẹp

`chrome://extensions` → LAC Shortcut Probe → **Xoá**. Extension không lưu dữ liệu nên không còn gì phải dọn thêm.
