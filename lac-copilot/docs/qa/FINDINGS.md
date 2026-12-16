# Ghi nhận dành cho Product Owner

## QA-01 — Import chấp nhận ngày xuất không tồn tại

Tái hiện trên commit `6762ad2`, Node v24.22.3, fake IndexedDB trống.
Chạy `node qa/repro-date.js` theo [hướng dẫn](README.md).

1. Sao chép fixture sample-import-39997781.json trong bộ nhớ.
2. Chỉ đổi exportedAt thành `2026-02-30T12:00:00Z`.
3. Kiểm tra bản sao bằng công cụ độc lập và gọi JsonExport.importText trên cùng dữ liệu.

Schema khai báo date-time. Ngày 30 tháng 2 không tồn tại. Công cụ độc lập trả schema:format.
Runtime nhận 2 sessions, 7 events, 1 result, skipped 0 và flaggedTestData 10.
Hàm validDateTime trong extension/src/shared/schemaValidator.js kiểm mẫu và Date.parse hữu hạn.
Node chuẩn hóa ngày này thành 02/03/2026. Bằng chứng cho thấy metadata sai vẫn qua validation.
Chưa có bằng chứng sai thời lượng học hoặc mất dữ liệu. Chưa sửa production. Product Owner quyết định mức ưu tiên.

## ENV-01 — E2E bị chặn ở bước nạp extension

Playwright 1.63.0 tải Chromium 153.0.8010.12 từ CDN trả HTTP 403.
Khi dùng Chromium hệ thống 156.0.8078.79 trong vùng tạm, helper chờ service worker 15 giây rồi timeout.
Log trình duyệt khi thử nạp trực tiếp ghi “Loading of unpacked extensions is disabled”.
Đã dừng lượt chạy. Không quy các ca phụ thuộc setup thành lỗi sản phẩm.
Chưa tái xác minh hai vấn đề mascot trong báo cáo pre-flight.
