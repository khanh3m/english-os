# WP7 — Phiếu kiểm trên hai thiết bị (Computer Use hoặc PO)

Ngày 2026-12-26. **Phiếu trống, chưa chạy.** Chỉ dùng sau G1, G2 và khi PO đã duyệt **G3**. Kịch bản và lý do: [`WP7_TEST_PLAN.md`](WP7_TEST_PLAN.md).

## 1. Quy tắc cho người hoặc Agent thao tác

1. Chỉ dùng hai profile Chrome `LAC-A`, `LAC-B` và profile `LAC-OLD` (0.3.1, chỉ cho M9). **Không chạm** profile đang dùng hằng ngày.
2. **PO tự nhập email và mã OTP.** Agent dừng ở màn đăng nhập, không đọc hộp thư, không chép mã.
3. Không mở `study4.com`. Mọi mục có tiền tố `[WP7]`.
4. Không bấm "Xoá toàn bộ dữ liệu" trước M8 và phải đúng **tài khoản thử**. Đọc email trên màn, báo PO, chờ PO đồng ý.
5. Ảnh chụp: che email. Không chụp màn OTP, khoá, DevTools có header.
6. Thấy khác "Phải thấy" thì **dừng**, chụp, ghi giờ, không thử sửa.

## 2. Chuẩn bị

| # | Kiểm | Kết quả |
|---|---|---|
| P1 | Câu duyệt G3 của PO, giờ | |
| P2 | SHA-256 gói extension, tính bằng `Get-FileHash` | |
| P3 | Thư mục nạp cho A và B (mới, khác thư mục 0.3.1 đang dùng) | |
| P4 | ID ở A và ở B. Kỳ vọng giống nhau, chưa xác minh | |
| P5 | Origin `chrome-extension://<ID>` đã thêm; origin cũ còn (PO) | |
| P6 | Phiên bản hiển thị 0.4.0 ở A, B; `/health` = 0.2.0 | |
| P7 | A, B cùng tài khoản thử; tên "Máy A", "Máy B" | |
| P8 | Đồng ý kiến thức: bật. Đồng ý hoạt động: tắt | |
| P9 | Số dòng của tài khoản E7 **trước** (PO, SQL Editor) | |
| P10 | Truy vấn `WP7_TEST_PLAN.md` §6 cho tài khoản thử: tất cả = 0 | |

**Ngắt mạng một máy:** `chrome://extensions` → "service worker" → DevTools → Network → **Offline**. Giữ cửa sổ DevTools mở; đóng là có mạng lại. Tắt Wi-Fi sẽ ngắt **cả hai** profile vì cùng một máy tính.

## 3. Phiếu chạy

Cột "Máy chủ" là kết quả truy vấn §6: mục / lượt ôn / bia mộ / sống lại / trùng.

### M1 — Lan truyền
A lưu 5 mục khác loại, có thẻ, nghĩa, ngữ cảnh → A Đồng bộ ngay → B Đồng bộ ngay.
Phải thấy: B có đúng 5 mục, đủ trường.

| Lần | Giờ | A | B | Máy chủ | Đạt? | Ảnh |
|---|---|---|---|---|---|---|
| 1 | | | | | | |

### M2 — Sửa song song (3 lần)
Ngắt mạng A và B → sửa ghi chú **cùng mục** khác nhau → nối lại → đồng bộ A, B → chọn một bản → đồng bộ B, A.
Phải thấy: B có thẻ "Cần xử lý xung đột"; đọc được cả hai bản; cuối cùng A = B.

| Lần | Giờ | A | B | Máy chủ | Đạt? | Ảnh |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

### M3 — Ôn song song (3 lần)
Ngắt mạng → A chấm "Nhớ rồi", B chấm "Chưa nhớ" cùng mục → nối lại → đồng bộ A, B, A.
Phải thấy: lượt ôn tăng đúng 2; ngày ôn tiếp ở A = B; không báo xung đột.

| Lần | Giờ | A | B | Máy chủ | Đạt? | Ảnh |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

### M4 — Mất mạng giữa lúc gửi (3 lần)
A nhập JSON tổng hợp 60 mục → Đồng bộ ngay → bật Offline trong khi đang gửi → tắt Offline → đồng bộ.
Phải thấy: máy chủ tăng đúng 60; hàng chờ = 0. Nếu gửi xong trước khi kịp ngắt thì ghi "không tạo được tình huống" và làm lại, không tính là đạt.

| Lần | Giờ | Ngắt lúc nào | A | Máy chủ | Đạt? | Ảnh |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

### M5 — Tắt Chrome khi còn hàng chờ
A Offline → lưu 10 mục → đóng hẳn Chrome → mở lại → đồng bộ. Phải thấy: đủ 10, không trùng.

### M6 — Xoá một mục (3 lần)
B Offline và sửa mục X → A xoá X, đồng bộ → B nối mạng, đồng bộ hai lần.
Phải thấy: X và bản sửa của B biến mất; B có thông báo; `sống lại` = 0. Đây là hệ quả PO đã chấp nhận.

### M7 — Xoá theo nhóm
A xoá theo một loại → đồng bộ B. Phải thấy: B chỉ mất nhóm đó.

### M8 — Xoá toàn bộ (chạy **cuối cùng**)
B Offline, lưu một mục → A xoá toàn bộ trên máy chủ → B nối mạng, đồng bộ.
Phải thấy: dữ liệu cũ không quay lại; mục cũ trên máy chủ = 0.

### M9 — Bản cũ và bản mới
`LAC-OLD` nạp thư mục 0.3.1 **riêng**, cùng tài khoản thử → sửa tên một mục 1.2 mà A đã thêm ngữ cảnh → đồng bộ LAC-OLD, A.
Phải thấy: ngữ cảnh của A còn; loại chỉ có ở 1.3 không hiện ở LAC-OLD. ID của LAC-OLD khác nên cần thêm origin riêng.

### M10 — Đồng hồ lệch
Hai profile chung đồng hồ Windows nên phải làm **tuần tự**: đóng A → PO chỉnh giờ Windows nhanh 2 giờ → B ôn một mục, đồng bộ → trả giờ về tự động → mở A, đồng bộ.
Phải thấy: lượt ôn được nhận; ngày ôn tiếp A = B. Không được phép chỉnh giờ thì ghi "chưa chạy".

### M11 — Dashboard
Mở V3.8 cục bộ, đăng nhập tài khoản thử. Phải thấy: số mục, đến hạn, lượt ôn = panel A; không có nút ghi.

### M12 — Thu hồi đồng ý khi còn hàng chờ
A Offline, lưu 5 mục → tắt đồng ý kiến thức → nối mạng, đồng bộ hai lần. Phải thấy: máy chủ không tăng mục; A vẫn có 5 mục. Xong thì bật lại đồng ý.

### M13 — Đổi tài khoản
A Offline, lưu 2 mục → nối mạng nhưng **chưa** đồng bộ → đăng xuất → PO đăng nhập tài khoản thử thứ hai, tên "Máy A2" → đồng bộ → mở V3.8 bằng tài khoản thứ hai.
Phải thấy: tài khoản thứ hai 0 dòng, Dashboard trống; danh sách ID tài khoản đầu không đổi. Đăng nhập lại tài khoản đầu, đồng bộ: 2 mục được gửi, không trùng.

### M14 — Nâng cấp tại chỗ (chỉ thư mục của `LAC-OLD`)
Sau M9: LAC-OLD xuất JSON → chép 0.4.0 vào thư mục **của LAC-OLD** → Reload → xuất JSON lại.
Phải thấy: số mục và danh sách ID giống nhau; đồng bộ không tạo trùng. Đọc lại đường dẫn trước khi chép: không phải thư mục 0.3.1 đang dùng hằng ngày.

| Mã | Lần | Giờ | A | B / khác | Máy chủ | Đạt? | Ảnh |
|---|---|---|---|---|---|---|---|
| M5 | 1 | | | | | | |
| M6 | 1 | | | | | | |
| M6 | 2 | | | | | | |
| M6 | 3 | | | | | | |
| M7 | 1 | | | | | | |
| M9 | 1 | | | | | | |
| M10 | 1 | | | | | | |
| M11 | 1 | | | | | | |
| M12 | 1 | | | | | | |
| M13 | 1 | | | | | | |
| M14 | 1 | | | | | | |
| M8 | 1 | | | | | | |

Thứ tự chạy: M1 → M7, M9, M14, M10, M11, M12, M13, rồi M8. E1–E3 do script, không thuộc phiếu này.

## 4. Kết thúc

| # | Kiểm | Kết quả |
|---|---|---|
| K1 | Mất / trùng / sống lại, tổng | |
| K2 | Tài khoản thử sau khi dọn: 0 dòng | |
| K3 | Số dòng tài khoản E7 **bằng** P9 | |
| K4 | Đăng xuất các profile; bỏ origin thử | |
| K5 | Mã chưa chạy và lý do | |

Người chạy: ______ · Ngày: ______ · Kết luận: ĐẠT / KHÔNG ĐẠT / THIẾU
