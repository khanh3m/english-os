# Changelog

## [0.1.0] — 2026-12-16

Bản đầu tiên của LAC AI Copilot (Phase 2). Chỉ lưu cục bộ, chưa có backend, chưa có AI API.

### Thêm mới
- Chrome Extension Manifest V3, cài bằng Load unpacked. Quyền: `storage`, `sidePanel`. Content script giới hạn ở `study4.com/tests/*`.
- **PageDetector + SelectorRegistry**: route theo thứ tự cụ thể → tổng quát, kết hợp URL với DOM marker, selector dự phòng, `selectorVersion`, health check.
- **SessionTracker**: phiên UUID, phân biệt phiên mới / reload / back-forward / bfcache / khôi phục bài / nhiều tab / gián đoạn / hoàn thành. Không gộp phiên chỉ vì cùng testId.
- **SubmitWatcher**: SUBMIT_INTENT → dialog → hủy / điều hướng. `EXAM_SUBMITTED` chỉ được xác nhận khi có trang kết quả mới hợp lệ. Mở lại kết quả cũ → `RESULT_VIEWED`.
- **TimeAccumulator**: wall clock, thời gian hiển thị, tương tác, audio, idle, ước tính tập trung, suspended.
- **EventQueue + outbox**: event có `eventId`/`sequence`/`globalSeq`/`schemaVersion`/`selectorVersion`/`syncStatus`; chống mất khi service worker bị dừng; chống trùng.
- **SyncEngine interface**: adapter, retry + backoff + jitter, idempotency, dead-letter, khôi phục inflight. v0.1 dùng adapter `local-only`.
- **ResultParser / ReviewDetector**: đúng / sai / bỏ trống / đã làm, 3 loại độ chính xác, thống kê theo tag, trạng thái câu. Dữ liệu thiếu = `null` + `fieldStatus`. TẮT mặc định.
- **Side Panel** tiếng Việt: Exam Mode, Review Mode (câu cần ôn, phân loại lỗi, ghi chú, nhập kết quả tay), Kho kiến thức (6 loại + mức thành thạo 0–5), Dữ liệu (xem / xuất / nhập / xoá / đánh dấu testData), Cài đặt (đồng ý, tạm dừng, sáng/tối, mascot, khoảng lặng, chẩn đoán).
- **Mascot LAC** trong Shadow DOM đóng: trích từ baseline V3.6 (chỉ đọc), 6 trạng thái, kéo thả, thu gọn, ẩn, né vùng bảo vệ, nép mép khi màn hình hẹp. Exam Mode không có hoạt ảnh lặp, không âm thanh.
- **JSON Export / Import** (`lac-copilot-export`, schema 1.0.0) + `DATA_SCHEMA.json`.
- **Diagnostics**: số lần SW khởi động, lỗi (đã che URL/số), thống kê hàng đợi, kiểm tra selector.
- `resultId 39997781` (khảo sát Phase 1) tự động được gắn `testData`.
- **STUDY4_DOM_PROBE_V1.1.js** (privacy hardened): mặc định chỉ xuất cấu trúc, che số, không xuất text / giá trị input / URL / hồ sơ.
- Bộ kiểm thử: 78 unit + 15 mock DOM + 10 E2E (Chromium thật, trang STUDY4 giả lập).

### Bảo mật
- CSP `connect-src 'none'` cho trang extension. Router chỉ nhận tin nhắn từ chính extension.
- Không đọc cookie / token / mật khẩu / hidden input / nội dung phím / nội dung câu hỏi và đáp án.

### Chưa làm (xem KNOWN_LIMITATIONS.md)
- Kiểm thử trên STUDY4 thật; layout toeic-v2; trang kết quả Full Test; đồng bộ với backend; AI Assist.
