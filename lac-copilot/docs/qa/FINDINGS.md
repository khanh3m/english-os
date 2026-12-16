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

## QA-02 — Diagnostics giữ email giả trong thông báo lỗi

Tái hiện trên `ed1db9fe91289ae1b921673c1ca9d3e2e1a7df3b`, production giống `6762ad2`.
Chạy `node qa/privacy.js` trong lac-copilot. Probe tạo backend cô lập, gọi
Diagnostics.recordError với Error có email thuộc miền .invalid, đọc lại
storage.getDiagnostics().errors và chỉ in nhãn. Mong đợi không còn định danh.
Thực tế sau hai lượt probe đều có diagnostic = ["identity"]. Hàm scrub ở
extension/src/background/diagnostics.js dòng 12 xử lý URL và chuỗi số dài,
vẫn giữ mẫu email tại đường ghi dòng 41. Runner --advanced đánh dấu FAIL cho
phép kiểm privacy, độc lập với test xác minh detector hoạt động.

Chưa xác minh đường nhập email thật từ giao diện, chưa có bằng chứng rò rỉ ra mạng.
Đề xuất Product Owner cân nhắc chỉ lưu mã lỗi đã biết hoặc che định danh trước khi lưu.
Chưa sửa production. Không lưu nội dung diagnostic trong báo cáo.
