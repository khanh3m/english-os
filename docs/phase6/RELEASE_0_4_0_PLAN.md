# R1 — Kế hoạch phát hành extension 0.4.0

Ngày 2026-12-26. **Chuẩn bị, chờ PO duyệt. Chưa phát hành.** R1 là cổng riêng, sau G1, G2 và WP7.

## 1. Điều kiện

| # | Điều kiện | Ai | Hiện tại |
|---|---|---|---|
| 1 | Codex không còn finding chặn trên `819adc6` | Codex | **Đạt ở local** (`c4f5fe3`). Commit đóng gói cần xác nhận lại |
| 2 | G1 đạt (17/0.3.6), G2 đạt (`eos-api` 0.2.0) | PO, Claude | Chưa |
| 3 | WP7 đạt trên đúng gói sẽ phát hành | PO, Codex | Chưa |
| 4 | Kiểm trên Chrome thật (§5) đạt | PO hoặc Computer Use | Chưa |
| 5 | PO duyệt: "Duyệt R1: phát hành extension 0.4.0, gói SHA-256 `<sha>`" | PO | Chưa |

## 2. Gói phát hành

**D22 đã duyệt và đã làm (2026-12-26).** Gói: `release-0.4.0-rc1/lac-copilot-v0.4.0-rc1-install.zip`, SHA-256 `b7cd654038babda8b87523821b2de8630ebe309e2856ed9a977094b2b13db6c3`; bằng chứng ở `release-0.4.0-rc1/README.md`. WP7 dùng đúng gói này. Phần dưới là lý do ban đầu.

**Không dùng gói preview để phát hành.** `fr-demo/lac-copilot-v0.4.0-final-remediation-preview-install.zip` giống mã hiện tại (Đã kiểm) và dùng được cho WP7, nhưng tên hiển thị còn ghi "chưa phát hành".

Cần một commit đóng gói nhỏ, trên nhánh mới, khi PO duyệt (D22):

| Việc | Lý do |
|---|---|
| Đổi `version_name` thành `0.4.0` | Bỏ nhãn "chưa phát hành" |
| Bỏ `127.0.0.1:54321` và `localhost:54321` khỏi `optional_host_permissions` và CSP của **gói phát hành** | Chỉ cần cho stack thử. Bản 0.3.1 đang cài cũng có; đây là giảm quyền, không phải sửa lỗi. Bản để test phải giữ |
| Cập nhật `INSTALL_GUIDE.md`, `CHANGELOG.md` | Hướng dẫn hiện viết cho 0.3.x |
| `npm test`, rồi `npm run package`, ghi SHA-256 của ZIP | Gói đã kiểm = gói sẽ cài |

WP7 phải chạy trên gói **sau** commit này. Nếu WP7 đã chạy trên gói preview thì cần chạy lại M1, M4, M6 và phiếu nâng cấp.

Quyền so với 0.3.1: **không thêm quyền nào**. Chỉ thêm một lệnh phím tắt, không gán phím sẵn.

## 3. Điều quan trọng nhất về dữ liệu

| Sự thật | Bằng chứng |
|---|---|
| Nâng 0.3.1 → 0.4.0 giữ nguyên dữ liệu, chỉ thêm trường | `updateCompat.e2e.test.js`, chạy lại hôm nay: đạt |
| Kho cục bộ nâng từ v2 lên v3. **0.3.1 không mở được kho v3** | `downgradeSafety.e2e.test.js`: `VersionError` |
| Lỡ chép lại 0.3.1 thì **không mất dữ liệu**. Chép lại 0.4.0 là đủ như cũ | Cùng test: từng byte của kho kiến thức không đổi |
| JSON xuất từ 0.3.1 nhập được vào 0.4.0 trên máy trống | Cùng test |
| JSON xuất từ 0.4.0 **không** nhập ngược vào 0.3.1; bị từ chối trước khi ghi | Cùng test |

Các test chạy trên Chromium tự động với dữ liệu tổng hợp. Chrome thật chưa thử.

**Hệ quả:** không có đường quay về 0.3.1 mà vẫn dùng được dữ liệu mới. Lỗi sau phát hành được sửa bằng bản 0.4.1.

## 4. Quy trình nâng cấp trên máy PO

Giữ **đúng thư mục cũ**. Đổi thư mục là đổi Extension ID, và dữ liệu sẽ như biến mất (`WP0_EXTENSION_ID_PLAN.md`).

1. Mở `chrome://extensions`, ghi lại ID (`jpejhdfjddhkdiheomkndkgghfoepodn`) và đường dẫn thư mục đang nạp.
2. Mở side panel: chờ phiên học kết thúc, không để mục nào đang nhập dở.
3. Dữ liệu → **Xuất JSON**. Lưu ngoài thư mục extension. Mở file, thấy `"schemaVersion": "1.2.0"`.
4. Ghi số mục kiến thức, số phiên, số kết quả đang có.
5. Đóng các tab STUDY4 và side panel.
6. Sao chép thư mục extension cũ ra chỗ khác, ví dụ `extension-0.3.1-backup`.
7. Kiểm SHA-256 của ZIP bằng `Get-FileHash`, giải nén ra chỗ tạm.
8. Chép **toàn bộ** nội dung bên trong thư mục `extension` mới, đè vào thư mục cũ.
9. `chrome://extensions` → **Tải lại**. **Không bấm Xoá**: xoá extension sẽ xoá toàn bộ dữ liệu cục bộ.
10. Kiểm: ID không đổi; phiên bản 0.4.0; số mục, phiên, kết quả bằng bước 4; "Kiểm tra dữ liệu" hợp lệ.
11. Tải lại các tab STUDY4.

Profile Chrome nào nạp cùng thư mục cũng đổi phiên bản và phải bấm Tải lại. Làm bước 3 cho **từng** profile trước.

Đồng ý đồng bộ đang bị thu hồi và giữ nguyên như vậy. PO bật lại riêng (D12).

## 5. Phiếu kiểm trên Chrome thật

| Mã | Kiểm | Đạt khi |
|---|---|---|
| R1-1 | Nâng cấp theo §4 | Đủ bước 10 |
| R1-2 | Đóng, mở lại Chrome | Dữ liệu còn; panel mở được |
| R1-3 | Để yên trên 1 phút cho service worker tắt, rồi lưu một mục | Lưu được |
| R1-4 | Hai cửa sổ Chrome cùng mở panel, lưu ở một bên | Bên kia thấy mục mới |
| R1-5 | Đang gõ dở ghi chú, đổi tab rồi quay lại | Nội dung còn (CX-FS-01, 02) |
| R1-6 | Gán phím cho "Lưu nhanh" tại `chrome://extensions/shortcuts` | Mở đúng màn. Ghi phím nào bị trùng (K14) |
| R1-7 | Ôn 5 mục, có một mục trả lời sai | Lịch ôn cập nhật; mục sai quay lại |
| R1-8 | Một phiên STUDY4 do PO **tự học** | Có tổng kết; số câu đúng thực tế. Không chụp nội dung đề |
| R1-9 | Xuất JSON từ 0.4.0, kiểm hợp lệ | Nhập được vào profile thử trống |

R1-1…R1-7 và R1-9 làm trước trên một **profile thử có dữ liệu tổng hợp**, sau đó mới tới profile đang dùng. Antigravity có bộ CU-01…06 cho cùng mục đích; ánh xạ hai bộ khi chạy.

## 6. Dừng và phục hồi

| Tình huống | Làm gì |
|---|---|
| ID khác sau khi tải lại | **Không xoá gì.** Trả thư mục về đúng đường dẫn cũ, tải lại |
| Số mục ít hơn bước 4 | Dừng dùng, xuất JSON và chẩn đoán, báo Claude |
| Panel không mở, báo lỗi kho dữ liệu | Kiểm lại phiên bản. Nếu lỡ là 0.3.1 thì chép lại 0.4.0 |
| 0.4.0 lỗi nặng, cần học ngay | Tạo **profile Chrome mới**, nạp bản sao `extension-0.3.1-backup`, nhập JSON ở bước 3. Dữ liệu sau nâng cấp vẫn nằm ở profile cũ, chờ 0.4.1. Hai bên không tự gộp |
| Lỡ xoá extension | Nạp lại 0.4.0 cùng thư mục, nhập JSON. Mất phần sau lần xuất cuối, trừ phần đã đồng bộ |

## 7. Sau phát hành

- Đặt `extension_recommended_version = '0.4.0'` trên dev là thao tác **ghi riêng**, cần PO duyệt. Chỉ làm sau 48 giờ ổn định.
- Giữ `extension-0.3.1-backup` và JSON trước nâng cấp 30 ngày.
- Theo dõi: lỗi trong Chẩn đoán, hàng chờ đồng bộ, số mục.

## 8. Chưa giải quyết

- ID cố định cho máy thứ hai (D16) nằm ngoài R1.
- Chưa có số đo Lưu nhanh ≤ 10 giây với người dùng (K2, D15). Tôi đề xuất không chặn R1 vì mục này.
