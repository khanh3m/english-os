# Phase 6C / WP6 — Báo cáo kiểm thử

> Mọi số liệu dưới đây là **đã chạy thật** trong container phát triển, dữ liệu **tổng hợp**; trang STUDY4 trong E2E là **mock**.
> Không có test nào bị skip, xoá hay nới assertion. Log đầy đủ: `docs/phase6/wp6-evidence/`.

## 1. Tổng hợp regression

| Bộ | Baseline `490d0b6` (WP5) | Cuối `d3d5c5e` (WP6) | Lệnh |
|---|---|---|---|
| DB pgTAP | 391 | 391 | `cd central-db && npm test` (container `eosdb-wp4`) |
| DB Node | 82 | 82 | (cùng lệnh) |
| Extension unit | 335 | **354** (+16 WP6 + 3 ADR-0007) | `cd lac-copilot && npm test` |
| Extension DOM | 29 | 29 | (cùng lệnh) |
| Extension E2E (Chromium) | 64 | **77** (+13 WP6) | (cùng lệnh; axe-core bắt buộc, thiếu → thất bại) |
| Backend | 82 | **83** (+EXT14) | `cd backend && node scripts/stack.mjs up && npm test` |
| Edge smoke | 7 | 7 | `npm run edge:smoke` |
| **Tổng** | **990/990** | **1023/1023** | 0 fail, 0 skip, 0 todo |

Baseline và lần cuối chạy trên đúng checkpoint ghi trong `wp6-evidence/` (baseline `490d0b6…`, cuối `d3d5c5e…`). Sau E2E, ảnh WP5/Phase 5 được
khôi phục bằng `git checkout` (không chủ ý cập nhật); ảnh WP6 trong `docs/phase6/wp6/` là ảnh của lần chạy cuối.

## 2. Test mới

### 2.1 Unit — `tests/unit/wp6Summary.test.js` (16; SessionTracker thật + fake-indexeddb, phiên tạo bằng event thô như PageMonitor)
U1 phiên rỗng · U2 nhiều loại · U3 nhiều nghĩa · U4 mục của phiên khác / ngoài phiên · U5 phiên chưa xong · U6 phiên gián đoạn ·
U7 dữ liệu thiếu/không hợp lệ · U8 sự kiện nộp/kết thúc trùng · U9 chống thông báo lặp · U10 khởi động lại extension ·
U11 xoá kiến thức trước khi mở + chống hồi sinh + xoá toàn bộ · U12 consent tắt / công tắc thông báo · U13 testData không lẫn dữ liệu thật ·
U14 không suy luận / không nội dung STUDY4 (chỉ khoá cho phép, không cụm cấm, không qid) · U15 lọc ôn theo phiên · U16 hiệu năng
(30 phiên × 20 mục + 1.500 lượt ôn → danh sách < 1,5 s trên fake-indexeddb; chỉ là ngưỡng hồi quy, không phải số đo trên Chrome thật).

### 2.2 Unit — `tests/unit/wp6SrsEarlyVectors.test.js` (3; ADR-0007, **không** đổi mã đang chạy)
T1 9 vector: v1 khớp thuật toán WP1 đang chạy, v2 khớp bản tham chiếu đề xuất · T2 thuộc tính (v2 ≡ v1 khi không có lượt sớm; "good" sớm
không tăng khoảng/không đẩy hạn; "again" sớm như v1) · T3 v2 xác định đa thiết bị (30 hoán vị + bản trùng → cùng kết quả; ranh giới 24 giờ).

### 2.3 E2E — `tests/e2e/wp6Summary.e2e.test.js` (13; Chromium + extension thật)
E0 chưa có phiên → không chấm · E1 kết thúc phiên → chỉ chấm + một dòng, không popup trên trang STUDY4 · E2 "Xem" bằng bàn phím → nội dung
mô tả, chấm tắt, không cụm cấm · E3 tải lại / khởi động lại service worker → không báo lại · E4 "Ôn ngay" → tab Ôn tập chỉ mục của phiên ·
E5 xoá trước khi mở → không hồi sinh · E6 "Nghỉ thôi" → câu nhắc nghỉ nguyên văn V3.6 · E7 phiên ngắn không lưu gì → không báo vụn; mở từ
lịch sử: LAC hỏi nhẹ + Lưu nhanh · E8 công tắc Cài đặt · E9 ngoại tuyến, không gọi mạng ngoài · E10 sáng/tối × 280/400/600 không tràn + ảnh ·
E11 axe WCAG 2.1 A/AA = 0 vi phạm (sáng, tối) · E12 reduced motion, không lỗi console.

### 2.4 Backend — `EXT14` trong `backend/tests/extension.test.js`
Hai "extension" (mã thật) ↔ gateway cục bộ: xoá trên B → A tự xoá theo → tổng kết S tính lại; `sessionId` của phiên thiết bị khác đi qua đồng
bộ thật (assert) nhưng **không** sinh tổng kết; không thông báo lặp; lọc ôn theo phiên; không hồi sinh; không xung đột.

## 3. Ma trận yêu cầu kiểm thử của brief → test

| Yêu cầu | Test |
|---|---|
| Phiên rỗng | U1, E7 |
| Nhiều loại kiến thức | U2, E2 |
| Nhiều nghĩa | U3, E2 |
| Mục thuộc phiên khác | U4, EXT14 |
| Phiên chưa hoàn thành | U5 |
| Phiên gián đoạn | U6, E1 (đóng tab → INTERRUPTED) |
| Dữ liệu thiếu / không hợp lệ | U7 |
| Sự kiện nộp / kết thúc trùng | U8 |
| Tải lại / khởi động lại extension | U10, E3 |
| Offline | E9 |
| Đồng bộ từ thiết bị khác (stack local) | EXT14 |
| Xoá kiến thức trước khi mở tổng kết | U11, E5, EXT14 |
| Chống hồi sinh | U11, E5, EXT14 |
| Consent tắt | U12, E8 |
| testData không lẫn dữ liệu thật | U13 |
| Chống thông báo lặp | U9, E3, EXT14 |
| Không suy luận điểm yếu | U14, E2 (cụm cấm) |
| Không thu thập nội dung STUDY4 | U14; diff WP6 không chạm content script / manifest (kiểm tĩnh `git diff 490d0b6`) |
| Ôn theo phiên, phân biệt sớm/đến hạn | U15, E4 |
| Sáng/tối, 280/400/600, bàn phím, reduced motion, a11y | E2, E3, E10, E11, E12 |

## 4. Thay đổi test hiện có (có chủ ý)
- `tests/helpers/env.js`: nạp thêm `sessionSummary` (shared) và `summaryService` (background). Không đổi assertion nào của WP1–WP5.
- Trong quá trình phát triển, WP6-E11 từng thất bại do **lỗi logic của chính test** (nhánh tối bấm nút lịch sử hai lần → đóng lại). Đã sửa
  test (chỉ bấm khi `aria-expanded` khác `true`, thêm assert `aria-expanded = true`) trước commit `40c7354`; không nới assertion.
  Một lần chạy trước đó E10 báo `#sum-rest` không có boundingBox; không tái hiện ở 3 lần chạy sau (gồm regression cuối) — ghi nhận để QA để ý.

## 5. Chưa kiểm / không thể kiểm ở đây
- Không kiểm trên STUDY4 thật, không trên Chrome cài đặt của người dùng, không trên dự án Supabase dev (cấm thao tác cloud).
- Không đo hiệu năng trên trình duyệt thật (U16 chỉ là ngưỡng trên fake-indexeddb).
- Tệp demo được kiểm nhập thật vào extension trong Chromium (4 phiên, 9 mục, lịch sử + thẻ tổng kết hiển thị đúng) — kiểm bằng script tạm,
  không thành test tự động.
