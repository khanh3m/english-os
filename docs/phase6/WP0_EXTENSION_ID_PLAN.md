# WP0 — Kế hoạch cố định Extension ID (chỉ lập kế hoạch)

> Phạm vi PO cho phép: **lập kế hoạch**, phải bảo toàn ID hiện tại hoặc có phương án di chuyển dữ liệu an toàn.
> **Không** sửa `manifest.json` của extension đang cài, **không** đổi secret `EOS_ALLOWED_ORIGINS`. Mọi bước thay đổi ở §4 cần phê duyệt riêng.

## 1. Hiện trạng (đã kiểm tĩnh trong repo, 2026-12-18)

| Điểm | Giá trị / nguồn |
|---|---|
| Manifest v0.3.1 | Không có trường `key` (`lac-copilot/extension/manifest.json`) |
| ID máy nghiệm thu | `jpejhdfjddhkdiheomkndkgghfoepodn` (báo cáo 5B §13.1) |
| Cách Chrome tạo ID cho extension unpacked không có `key` | Suy từ **đường dẫn tuyệt đối** của thư mục cài. Quan sát khớp: cập nhật v0.3.1 bằng cách chép đè vào **cùng thư mục** giữ nguyên ID và phiên đăng nhập (báo cáo 5B §15.6) |
| Gắn với ID | IndexedDB (toàn bộ dữ liệu học tập cục bộ, outbox, bia mộ), `chrome.storage` (phiên đăng nhập, `deviceId`, đồng ý), quyền host tuỳ chọn đã cấp cho `*.supabase.co`, phím tắt, ghim side panel |
| Gắn với ID ở phía máy chủ | Origin `chrome-extension://<ID>` trong secret `EOS_ALLOWED_ORIGINS` (CORS). Bảng `eos.devices` gắn với `deviceId` do extension sinh và lưu trong `chrome.storage` — không gắn trực tiếp với ID, nhưng ID mới = bộ nhớ mới = thiết bị mới |

**Kết luận kỹ thuật:** **không thể** giữ ID hiện tại bằng cách thêm `key`. ID từ `key` là 32 ký tự đầu của SHA-256 khoá công khai (mã hoá a–p); tìm một khoá cho ra đúng ID suy từ đường dẫn là bài toán tiền ảnh SHA-256, không làm được. Vì vậy chỉ có hai hướng: **giữ đường dẫn** (giữ ID) hoặc **chuyển sang ID mới có di chuyển dữ liệu**.

## 2. Các phương án

| | **A — Giữ ID bằng cách giữ đường dẫn** (khuyến nghị hiện tại) | **B — ID cố định bằng `key` mới, có di chuyển dữ liệu** | **C — Chrome Web Store (unlisted)** |
|---|---|---|---|
| Giữ ID `jpejhd…podn` | ✅ | ✖ (ID mới) | ✖ (ID do Store cấp) |
| Mất dữ liệu cục bộ | Không | Không, nếu theo §4 | Như B |
| Đổi secret | Không | Thêm origin mới (giữ origin cũ trong thời gian chuyển) | Như B |
| Dùng được trên máy thứ hai | ID khác trên mỗi máy/đường dẫn → phải thêm origin cho từng máy | ✅ cùng ID mọi máy | ✅ |
| Chi phí | 0 | 0 | Phí đăng ký nhà phát triển (phải xác minh) + quy trình duyệt → **cần phê duyệt chi phí**, chưa đề xuất |
| Rủi ro | Người dùng đổi tên/di chuyển thư mục → ID đổi, dữ liệu "mất" (thực ra nằm lại ở ID cũ) | Lỗi trong quá trình xuất/nhập; phải kiểm trước bằng dữ liệu tổng hợp | Như B + phụ thuộc Store |

## 3. Phương án A — quy trình giữ ID (áp dụng ngay, không cần thay đổi gì)

1. **Không** đổi tên, di chuyển hay xoá thư mục cài extension. Ghi lại đường dẫn hiện tại.
2. Cập nhật phiên bản: tải gói mới → giải nén ra chỗ tạm → **chép đè** vào đúng thư mục cũ → `chrome://extensions` → "Tải lại". (Đây là cách đã dùng thành công cho v0.3.1.)
3. Trước mỗi lần cập nhật: side panel → Dữ liệu → **Xuất JSON** (sao lưu cục bộ).
4. Sau cập nhật: kiểm ID trong `chrome://extensions` vẫn là `jpejhdfjddhkdiheomkndkgghfoepodn`; "Kiểm tra dữ liệu" báo hợp lệ.
5. **Không** bấm "Xoá" extension cũ: xoá extension sẽ xoá IndexedDB và `chrome.storage` của ID đó.
6. Profile Chrome thứ hai trên **cùng máy, cùng thư mục** (cho kịch bản đa thiết bị WP7): kỳ vọng cùng ID vì cùng đường dẫn — **chưa xác minh**, kiểm ở WP7 trước khi dựa vào.

## 4. Phương án B — chuyển sang ID cố định (chỉ khi PO yêu cầu; ⛔ cần phê duyệt)

**Khi nào cần:** dùng trên máy thứ hai, phân phối cho người thử khác, hoặc trước khi mở ghi từ web (nếu cần origin ổn định).

**Điều kiện trước (cổng B0):** kịch bản "ID-MIG" bên dưới đã chạy đạt trên **stack cục bộ** với **dữ liệu tổng hợp** (WP1 hoặc WP7), gồm: nhập JSON vào bản cài mới không mất mục; đồng bộ từ thiết bị mới không tạo bản ghi trùng (sự kiện → `duplicate`; thực thể cùng id → không tạo dòng mới); không hồi sinh mục đã xoá.

| Bước | Ai | Việc | Hoàn tác |
|---|---|---|---|
| B1 | Người dùng | Sinh cặp khoá **mới** trên máy mình (ví dụ `openssl genrsa`), giữ khoá riêng ngoài repo (trình quản lý mật khẩu). Gửi Claude **chỉ khoá công khai** (không phải bí mật) | — |
| B2 | Claude (⛔ duyệt) | Thêm `key` (khoá công khai) vào manifest ở một bản **mới** (thư mục mới), ghi ID mới vào tài liệu. Không sửa thư mục đang cài | Bỏ trường `key` |
| B3 | Người dùng | Trong bản cũ: đảm bảo "0 bản ghi chờ" đồng bộ (hoặc đồng ý đang tắt) → **Xuất JSON** | — |
| B4 | Người dùng (⛔ duyệt) | Thêm `chrome-extension://<ID mới>` vào `EOS_ALLOWED_ORIGINS`, **giữ** origin cũ | Bỏ origin mới |
| B5 | Người dùng | Cài bản mới từ **thư mục mới** song song; bản cũ **tắt** (không xoá) | Bật lại bản cũ |
| B6 | Người dùng | Bản mới → **Nhập JSON** (chỉ thêm mục chưa có) → "Kiểm tra dữ liệu" → so số phiên/sự kiện/kiến thức với bản cũ | Xoá dữ liệu cục bộ của bản mới |
| B7 | Người dùng | Đăng nhập OTP ở bản mới, cấp lại đồng ý nếu muốn → thiết bị mới được đăng ký | Đăng xuất |
| B8 | Claude (cần PAT đọc ⛔) | Đếm phía máy chủ: không có dòng trùng, không có lô bị từ chối bất thường | — |
| B9 | Người dùng, sau ≥ 14 ngày ổn định | Thu hồi thiết bị cũ trong side panel; bỏ origin cũ khỏi secret (⛔); lúc đó mới được xoá extension cũ | — |

## 5. Khuyến nghị

- **Bây giờ:** Phương án A. Không thay đổi gì trên cloud hay manifest.
- **Trước khi cần máy thứ hai hoặc người thử khác:** PO duyệt Phương án B; Claude chuẩn bị kịch bản ID-MIG chạy trên stack cục bộ trước (có thể gộp vào WP7).
- Phương án C chỉ cân nhắc khi có kế hoạch phát hành và phê duyệt chi phí.

## 6. Việc cần người dùng (khi đến lúc; không làm trong WP0)

| Việc | Khi nào | Phê duyệt |
|---|---|---|
| Ghi lại đường dẫn thư mục cài hiện tại | Ngay (không thay đổi gì) | Không cần |
| Sinh cặp khoá, giữ khoá riêng | Chỉ khi chọn B | Cần |
| Sửa `EOS_ALLOWED_ORIGINS` | Chỉ khi chọn B | Cần |
