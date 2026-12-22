# Phase 6C / WP6 — Hạn chế đã biết

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

## Phạm vi kiểm thử
- Chỉ dữ liệu tổng hợp; trang STUDY4 trong E2E là mock. **Chưa** kiểm trên STUDY4 thật hay trên Chrome của người dùng.
- Đồng bộ hai thiết bị chỉ kiểm trên **stack cục bộ** (EXT14). Không nói rằng đồng bộ từ xa đã hoạt động.
- Hiệu năng chỉ có ngưỡng hồi quy trên fake-indexeddb (U16), chưa đo trên trình duyệt thật.

## Chức năng
- **Tổng kết chỉ có trên thiết bị đã học.** Phiên (thời lượng, trạng thái, kết quả) không được kéo về thiết bị khác; mục kiến thức kéo về
  vẫn mang `source.sessionId` nhưng **không** sinh tổng kết ở thiết bị nhận (cố ý, EXT14).
- **Trạng thái thông báo theo từng thiết bị** (`chrome.storage.local`), không đồng bộ: xem tổng kết ở máy A không tắt chấm ở máy B
  (máy B vốn cũng không có phiên đó).
- **Phiên nhập từ tệp JSON không bật chấm** (đã kết thúc trước mốc thông báo — không báo dồn lịch sử). Xem trong "Tổng kết các phiên trước".
- **Xoá dữ liệu cục bộ** (`clearAll`) xoá phiên → hết tổng kết; trạng thái thông báo nằm trong `chrome.storage.local` cũng bị xoá theo
  (chỉ `settings`/`dataEpoch` được giữ) → mốc thông báo đặt lại ở lần mở sau, không báo các phiên trước đó.
- **Thời lượng** = hợp các khoảng tab hiển thị hợp lệ, không phải thời gian tập trung thực; không có khoảng hợp lệ → không hiện thời lượng.
- **Kết quả** chỉ hiện khi người dùng tự nhập, hoặc đã thu thập và công tắc thu thập kết quả đang bật (mặc định tắt). Không phần trăm,
  không điểm quy đổi, không so sánh giữa các phiên.
- Tên đề hiển thị là tên STUDY4 đã nhận diện từ trước (Phase 3); WP6 không thu thập thêm. Cụm cấm chỉ áp cho chữ LAC tự viết, không áp cho
  tên đề hay tiêu đề mục do người dùng nhập.
- Danh sách mục trong thẻ tối đa 20 (có dòng "và N mục khác"); lịch sử tối đa 30 phiên gần nhất.
- **SRS v2 (ADR-0007, PO duyệt 2026-12-21) chỉ chạy ở local.** Extension (mã nguồn nhánh này) và DB test cục bộ (migration 0014) tính v2;
  Supabase dev **chưa** có 0011–0014 (chờ PO duyệt thực thi G1). Không phát hành extension 0.4.0 khi máy chủ chưa ở 14/0.3.3.
- **Ngưỡng 24 giờ tuyệt đối:** ôn khi còn dưới 24 giờ tới hạn được tính như ôn đúng hạn, kể cả khi tab Ôn tập xếp mục đó vào "chưa đến
  hạn" (nút "Ôn sớm"). Giao diện giải thích điều này (`#rv-early-rule`, thẻ ôn sớm); sai lệch tối đa 1 ngày, luôn có lợi cho người học.
- **"Sớm" xét theo `effectiveAt`.** Thiết bị chưa đồng bộ tạm dùng `reviewedAt` của chính nó; nếu đồng hồ máy chạy nhanh, lịch hiển thị trên
  máy đó có thể tạm khác cho tới khi nhận `effectiveAt` của máy chủ (rồi hội tụ — `srs_v2` V4). Như v1, không mất lượt ôn nào.
- Nhật ký ôn sinh khi thử local trước bản sửa được phát lại theo v2 → lịch có thể đổi so với trước; nhật ký không đổi.
- **WP6-F02:** khối thời gian thiếu trường bắt buộc bị bỏ (null), không điền 0. Hệ quả: một instance chỉ từng gửi khối rút gọn không có thời
  lượng; số lần ingest từ chối khối chỉ đếm trong bộ nhớ service worker (`timeRejected`, mất khi SW khởi động lại) vì lược đồ Session strict;
  bản xuất/nhập ghi số khối bị bỏ ở `counts.timeBlocksOmitted`.
- **WP6-F03:** thẻ và lịch sử ghi "bắt đầu … · kết thúc …" theo giờ máy (`vi-VN`); phiên đang diễn ra ghi "kết thúc đang học".

## Kỹ thuật / vận hành
- Tổng kết tính lại mỗi lần side panel tải (15 s/lần và khi có thay đổi) trên ≤ 30 phiên gần nhất; với kho rất lớn có thể chậm hơn U16.
- Gói `lac-copilot-v0.4.0-wp5-wp6-preview-install.zip` là **bản xem trước**, không phải bản phát hành; 0.4.0 chỉ phát hành sau DB 0.3 →
  backend 0.2.
- QA độc lập (Codex/Antigravity) chưa chạy — theo quyết định PO.
