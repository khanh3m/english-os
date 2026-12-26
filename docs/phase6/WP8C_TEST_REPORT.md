# WP8c — Báo cáo kiểm thử

Ngày 2026-12-26. Chạy trên stack cục bộ, Chromium của Playwright, dữ liệu tổng hợp. **Chưa** chạy trên Chrome của người dùng, STUDY4 thật hay Supabase remote.

## 1. Regression toàn bộ trên mã 0.5.0

| Bộ | Kết quả | Trong đó mới cho WP8c |
|---|---|---|
| Extension: unit và DOM | 412/412 | 19 |
| Extension: E2E | 102/102 | 11 |
| Backend | 114/114 | 1 |
| Edge smoke cục bộ | 7/7 | 0 |
| Database pgTAP | 433/433 | 0 |
| Database Node | 122/122 | 0 |
| **Tổng** | **1190/1190, 0 bỏ qua** | **31** |

## 2. Theo tiêu chí của đặc tả

| Mã | Kết quả | Test |
|---|---|---|
| W8C-1 | Đạt | Unit W8C-1a…1f |
| W8C-2 | Đạt, xem §3 | Unit W8C-2 |
| W8C-3 | Đạt | Unit W8C-3 (ngưỡng 50 ms) |
| W8C-4 | Đạt | Unit W8C-4a, 4b; phía SQL qua W8C-13 |
| W8C-5 | Đạt | Unit, E2E E4 |
| W8C-6 | Đạt | Unit, E2E E7 |
| W8C-7 | Đạt | Unit W8C-7, 7b; E2E E5; DOM router |
| W8C-8 | Đạt | Unit, E2E E3 |
| W8C-9 | Đạt | Unit, DOM, E2E E10 |
| W8C-10 | Đạt | E2E E11 |
| W8C-11 | Đạt | E2E E2 |
| W8C-12 | Đạt | Unit, E2E E11 |
| W8C-13 | Đạt | Backend: hai máy, backend và database cục bộ |

axe-core: 0 vi phạm WCAG 2.1 A/AA ở theme sáng và tối. Ảnh 280, 400, 600 px: `docs/phase6/wp8c/`.

## 3. Chất lượng gợi ý trên 86 câu tự viết

| | Số |
|---|---|
| Đúng | 60 |
| Báo sai | 0 |
| Bỏ sót | 4 |

Bỏ sót: "placed a large order", "pay more attention", "made great progress" (tính từ chen giữa) và "contract was signed" (bị động).

**Đọc số này thận trọng.** Câu và luật do cùng một người viết, và bộ câu đã được dùng để chỉnh một luật. Mỗi luật lỗi chỉ có 1–2 câu trong bộ này. Con số không dự đoán được tỷ lệ đúng trên câu thật của người học.

## 4. Lỗi tìm thấy và đã sửa khi kiểm

| Lỗi | Sửa |
|---|---|
| Nút chính trong màn Gợi ý thiếu tương phản ở theme tối (axe) | Dùng màu nền đậm như các nút đã đạt |
| E2 và E11 hết giờ chờ vẽ lại | Lỗi của test: panel cố ý không vẽ lại khi ô nhập đang có tiêu điểm. Test nay kiểm cả hai trường hợp: đang gõ, và sau khi rời ô |
| Test E7 gọi sai tên lệnh xuất | Sửa test; thêm đối chứng cả JSON lẫn CSV có mục đã duyệt |
| `although_but` báo nhầm "small, but clean" | Thu hẹp luật |

## 5. Chạy lại

```bash
cd lac-copilot && npm ci && npm test
```
```bash
cd central-db && npm ci && cd ../backend && npm ci && node scripts/stack.mjs up && npm test
```
