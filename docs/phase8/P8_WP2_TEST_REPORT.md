# P8-WP2 — Báo cáo kiểm thử

Ngày 2026-12-26 · local, dữ liệu mẫu và tổng hợp · log ở [`wp2-evidence/`](wp2-evidence/) · ảnh ở [`wp2/`](wp2/)

| Bộ test | Kết quả |
|---|---|
| Backend + frontend, gồm 25 test mới (DC 14, FE9 11) | 139/139 |
| Extension: unit, DOM, E2E | 514/514 |
| Database: pgTAP + Node | 433/433 + 122/122 |
| Edge smoke | 7/7 |
| Bộ lấy bài `daily/` | 46/46 |

**Về thứ tự chạy:** lượt 139 test diễn ra trước ba sửa nhỏ cuối cùng của V3.9 (nhãn "Bài mới", vẻ mặt LAC, một dòng CSS). Sau đó 11/11 test FE9 đã chạy lại trên bản cuối. Các phần khác không đổi mã.

## Đã kiểm trong Chromium

- Lần đầu mở, chọn chủ đề, đổi bài, đã đọc, để sau, ẩn, hết bài, xem lại từ đầu, tải lại trang.
- Sang ngày mới, mở trước 21:30, danh sách quá 7 ngày.
- Đang tải, chưa có bài mới, mất mạng, lỗi, đã tắt tải, bộ nhớ đầy.
- 280, 390, 768, 1280 px, sáng và tối: không tràn ngang; axe WCAG 2.1 AA không lỗi ở Daily và Hôm nay.
- Bản mặc định: 0 yêu cầu mạng. Bản bật nguồn (chỉ có trong test, mạng giả lập): một lượt tải mỗi ngày, mục trỏ ra tên miền lạ bị loại, tiêu đề chứa HTML hiện thành chữ.
- Bản dựng đảo ngược ra đúng từng byte V3.8 rồi V3.6. V3.6, V3.7, V3.8 giữ nguyên SHA.
- Bộ test đăng nhập và dữ liệu thật của V3.8 (FE8-2, 3, 4, 5, 8, 9, 10) chạy trên V3.9 với stack local: đạt. Bỏ hai phép so chỉ đúng cho V3.8: tiêu đề trang và link Daily cũ.

## Chưa kiểm

Chrome trên Windows, trình đọc màn hình thật, điện thoại thật, nguồn Daily thật, hai tab cùng mở, người học thật.

## Chạy lại

```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```

```bash
cd backend && EOS_SHOTS=1 node --test tests/daily-core.test.js tests/frontend-v39.test.js
```
