# WP-UX — Báo cáo prototype V1

Nhánh `feature/phase6-wpux`, tách từ `feature/phase6a-discovery`. Ngày 2026-12-18.
Kế hoạch: `docs/phase6/WPUX_PROTOTYPE_PLAN.md`. Tiêu chí: UX-1…UX-6 trong `docs/phase6/PHASE6_ACCEPTANCE_CRITERIA.md`.

> **Cập nhật 2026-12-18:** PO duyệt định hướng V1 tại `18237b2`. Bản V2 (sửa QA-UX-01…05, cải thiện UI/UX, Smart Review 6 chế độ) nằm ở `prototypes/english-os-phase6-knowledge-prototype-v2.html`, báo cáo `docs/phase6/WPUX_V2_REPORT.md`. Tài liệu này và file V1 giữ nguyên làm mốc so sánh.

> **Trạng thái: V1 xong, đang chờ PO góp ý.** Chưa bắt đầu WP1, chưa viết mã production cho Phase 6B. Không có thao tác nào lên cloud, Supabase, secret, extension hay PR.

## 1. Bàn giao

| Thành phần | Đường dẫn | Ghi chú |
|---|---|---|
| **Prototype (một file HTML, tự chứa)** | `prototypes/english-os-phase6-knowledge-prototype.html` | 155.367 byte · SHA-256 `e65e2eab132d15ed4156f782ba4cacc72bca38af986caafb848cd514fea7c193` |
| Mã nguồn phần thêm | `frontend/prototype6/proto.css`, `frontend/prototype6/proto.js` | Lớp CSS `p6-*`; JS chạy trong một IIFE, trạng thái chỉ nằm trong bộ nhớ |
| Script dựng | `node frontend/build-prototype6.mjs` | Đọc V3.6, kiểm SHA, thay 6 chuỗi (mỗi chuỗi phải gặp đúng 1 lần), chèn CSS/JS |
| Script kiểm | `node frontend/check-prototype6.mjs [thư-mục-ảnh]` | Playwright + Chromium; trả mã thoát 1 khi có kiểm thất bại |
| Ảnh chụp và kết quả kiểm | `docs/phase6/wpux/*.png`, `docs/phase6/wpux/check-results.json` | Ảnh ở deviceScaleFactor 2 |

V3.6 (`english-os-v3.6-animated-lac.html`) **không đổi**: SHA-256 vẫn là `6f6f8724…ae89`. Script dựng sẽ dừng nếu SHA này khác.

## 2. Hai câu hỏi ở §9 của kế hoạch — xử lý theo mặc định

PO không trả lời riêng hai câu này, nên tôi làm theo đề xuất mặc định trong kế hoạch. Cả hai có thể đổi ở V2.

1. Prototype là **file riêng** `prototypes/english-os-phase6-knowledge-prototype.html`, không gộp vào V3.7.
2. Nhãn menu "Tiến độ & năng lực" đổi thành **"Tiến độ kho" chỉ trong prototype**. V3.6 giữ nguyên.

## 3. Bảy màn hình và cách mở

Mọi trang đều có băng vàng **"DỮ LIỆU MINH HOẠ"** ở đầu, kèm bản đồ 7 nút đánh số để nhảy thẳng tới từng màn.

| # | Màn hình | Mở ở đâu | Bấm thử được |
|---|---|---|---|
| 1 | Knowledge Bank | Menu "Kho tri thức" (dashboard, **chỉ đọc**) và tab "Kho" trong side panel | Tìm không dấu ("dia chi" ra address), chip 9 nhóm có đếm, "Đến hạn hôm nay", "Lỗi sai của tôi", lọc nâng cao (trạng thái / nguồn / tag / phiên), sắp xếp, biểu tượng nguồn ✍️/🔧/📥, chấm "demo" |
| 2 | Quick Capture | Side panel → nút "＋ Lưu nhanh" hoặc nút "giả lập Alt+Shift+L" | Nhập thủ công; LAC đoán loại theo luật; ô "Từ loại / nghĩa này"; ba kết quả kiểm trùng (trùng mục → chặn; cùng thuật ngữ khác nghĩa → hỏi; gần trùng hoặc khác loại → gợi ý); đếm số thao tác, thời gian và trung vị |
| 3 | Knowledge Detail | Bấm một thẻ | Trường theo loại, "Các nghĩa khác", nguồn gốc (không có %), học tập; trong side panel có Sửa / Đã thuộc / Lưu trữ / Xoá (xác nhận nêu bia mộ đồng bộ) |
| 4 | Session Summary | Side panel, tab "Bây giờ" → "giả lập phiên học" → kết thúc | Chỉ hiện **chấm nhỏ** trên tab; người dùng bấm mới mở thẻ; có trường hợp N = 0 và N > 0; công tắc tắt thông báo ở Cài đặt |
| 5 | Smart Review ("Ôn 5 phút") | Side panel, tab "Ôn". Trang "Ôn tập thông minh" chỉ xem lịch | Tối đa 10 thẻ; phím cách để lật; phím 1/2/3 để chấm; hiện lần ôn tới; nút "Dừng (đã lưu)" |
| 6 | Knowledge Progress | Menu "Tiến độ kho" và tab "Tiến độ" | Đổi giữa hai bộ dữ liệu "Đủ dữ liệu (6 tuần)" và "Người dùng mới (ít dữ liệu)"; thanh trạng thái + chú giải + "Xem dạng bảng"; 2 biểu đồ cột theo tuần; phân bố theo nhóm; đến hạn 7 ngày |
| 7 | AI Extraction Review (concept) | Side panel, tab "Gợi ý" | (a) E0 theo luật: dán câu tự viết hoặc bấm "Dùng đoạn mẫu tự viết" → gợi ý kèm tín hiệu "Gợi ý chắc hơn / cần xem kỹ" (không có %), Chấp nhận / Sửa / Từ chối; (b) khối concept AI có băng "chưa hoạt động", nút bị vô hiệu |
| — | Cài đặt | Side panel, tab "Cài đặt" | "Ẩn mọi tính năng AI / gợi ý tự động" làm mất ngay tab Gợi ý và nút số 7; công tắc thông báo tóm tắt; bảng số đo Quick Capture; nút đặt lại (tải lại trang để về dữ liệu gốc) |

Có thể đổi bề rộng khung side panel giữa **280 / 400 / 600 px**.

## 4. Lệch so với kế hoạch (cần PO xác nhận)

| Kế hoạch | V1 làm | Lý do |
|---|---|---|
| "Gợi ý chờ duyệt" đặt trên trang Kho tri thức | Đặt ở **tab "Gợi ý" trong side panel** | Theo Q1, web chỉ đọc ở 6B, mà chấp nhận hay từ chối gợi ý là thao tác ghi |
| Smart Review đặt ở trang "Ôn tập thông minh" | Phần ôn tương tác đặt ở **tab "Ôn" trong side panel**; trang web chỉ hiện lịch đến hạn | Cùng lý do Q1: chấm điểm ôn sẽ ghi vào `reviewLog` |
| Progress dùng "vòng trạng thái" | Dùng **thanh xếp chồng ngang** kèm chú giải và bảng | Đọc tỷ lệ chính xác hơn và vừa khung 280 px; bảng màu một sắc độ đã chạy kiểm tra thứ tự, đạt cả sáng lẫn tối |
| — | Ngày giả lập của prototype là **16/12/2026** | Khớp badge "DEMO · 16/12/2026" có sẵn trong V3.6, để các con số "đến hạn" không mâu thuẫn với badge |

## 5. Kiểm tra — đã chạy thật

`node frontend/check-prototype6.mjs docs/phase6/wpux` (Chromium headless, file://) → **47/47 kiểm đạt**. Chi tiết từng kiểm trong `docs/phase6/wpux/check-results.json`.

| Nhóm | Kết quả |
|---|---|
| UX-1 | V3.6 không đổi SHA; dựng lại cho cùng nội dung file đã dựng |
| UX-2 | Đủ 7 màn hình; từng luồng ở §3 được bấm thử tự động |
| UX-3 | Quét mã phần prototype không thấy `fetch(` / `XMLHttpRequest` / `WebSocket` / `sendBeacon` / `EventSource` / `import(` / `localStorage` / URL http(s). Playwright chặn mọi request ngoài `file:`/`data:`/`blob:` và đếm được **0**. Băng "Dữ liệu minh hoạ" có trên 4 trang p6 và 4 trang V3.6 cũ |
| UX-4 | Không có ký tự % và không có cụm đánh giá năng lực trên 5 màn chính; concept AI có băng "chưa hoạt động" |
| UX-5 | Không tràn ngang ở 280/400/600 px × 5 tab, và ở cửa sổ 900 px; bàn phím: con trỏ vào ô Thuật ngữ, lưu bằng Enter (2 thao tác), Esc đóng hộp, phím cách và 1/2/3 trong Ôn |
| Khác | 0 lỗi console; chế độ tối bật bằng nút của V3.6 và biểu đồ dùng bảng màu tối |
| Bộ nhớ trình duyệt | Phần prototype không tạo khoá nào. Khi mở các trang V3.6 cũ, chính V3.6 vẫn ghi khoá `eos_*` của nó (`eos_discoveryDayV34`, `eos_theme_playful_v34`). Đây là hành vi baseline, không phải dữ liệu prototype |

### Lỗi tìm thấy khi xem ảnh và đã sửa trong V1

1. Cột biểu đồ bị dẹt thành viên thuốc cao 8 px: lớp `.bar` của V3.6 (`height:8px`) đè lên `<rect class="bar">`. Đã đổi thành `p6bar` và thêm kiểm hồi quy.
2. Lượt ôn vừa làm trong prototype không được tính vào "Tuần này". Đã sửa cửa sổ tuần.
3. Dữ liệu minh hoạ phi thực tế (31/32 mục đến hạn, 0 mục "Đã vững"). Đã viết lại chuỗi ôn, giờ là 3 "Đã vững" và 7 "Đang ôn".
4. Nút nổi "＋ Lưu nhanh" che dòng cuối trong side panel. Đã chừa khoảng trống phía dưới.
5. Số phím "3" trên nút xanh gần như không đọc được. Đã chỉnh màu.
6. Đổi sáng/tối không vẽ lại biểu đồ. Đã nối vào `applyTheme` của V3.6 mà không sửa V3.6.
7. Ô "Sắp xếp" chưa có kiểu. Đã áp kiểu theo biến màu V3.6.

## 6. Chưa kiểm / giới hạn

- **Phím tắt Alt+Shift+L chưa kiểm trên máy thật.** Prototype chỉ mô phỏng bằng nút; ma trận kiểm xung đột (UX §3.1, Windows + bộ gõ tiếng Việt) vẫn cần người dùng làm trên máy của mình trước WP3.
- Chưa kiểm bằng trình đọc màn hình. Chưa thử Firefox hoặc Safari (chỉ Chromium headless).
- Số đo "2 thao tác · 1 giây" là thao tác tự động của Playwright, **không** phải số đo người dùng thật. Bảng số đo trong Cài đặt dùng để PO tự bấm thử.
- E0 dùng một bộ luật nhỏ tự soạn (danh sách phrasal verb, collocation, lỗi thường gặp) chạy trong trình duyệt. Đây **không** phải AI và không đại diện độ phủ của bộ luật thật ở WP6.
- Thuật toán ôn là SM-2 rút gọn, chỉ để minh hoạ cách `dueAt` thay đổi. Thông số thật chốt ở WP4.
- Đồng bộ chỉ là mô phỏng: dashboard và side panel đọc cùng một mảng trong bộ nhớ. Không có kết nối máy chủ nào.

## 7. Câu hỏi cho PO (vòng góp ý V1 → V2)

1. Đồng ý đặt Gợi ý chờ duyệt và Ôn tương tác trong side panel (§4) không?
2. Thanh xếp chồng thay cho vòng trạng thái có được không?
3. Trong Quick Capture, 9 chip loại nằm trên một hàng cuộn ngang; ở bề rộng 400 px chỉ thấy 4 chip đầu (Từ vựng, Ngữ pháp, Collocation, Phrasal verb). Thứ tự này đã hợp chưa, hay nên xuống dòng?
4. Lời của LAC sau khi lưu ("Lưu lại rồi nè! Mai mình ôn nhẹ 1 phút nhé 🌱") có hợp giọng không?
5. Ngoài các mục trên, màn nào cần sửa trước khi chốt V2?
