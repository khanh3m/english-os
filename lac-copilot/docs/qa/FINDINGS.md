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

## IPV-01 · Xác nhận lại trên hai bản phát hành

Cả QA-01 và QA-02 tái hiện ở v0.1.1 (6762ad262e90abb77701610e79df344a76974b21)
và v0.2.0 (aad77aaefd78900c55e600394cb985e442800216). Dùng snapshot và lệnh
trong [IPV-00-01.md](IPV-00-01.md). Chỉ sử dụng fixture, miền .invalid và backend giả.

### QA-01 · Đề xuất P3

Chạy `node qa/repro-date.js`. Đổi riêng exportedAt thành 2026-02-30T12:00:00Z
rồi importText vào DB trống. Mong đợi từ chối trước khi ghi. Audit trả schema:format
nhưng runtime nhận 2 sessions, 7 events, 1 result, skipped 0 ở cả hai bản.
Chưa thấy mất dữ liệu. Đề xuất kiểm tra số ngày thực trong tháng theo năm trước Date.parse.
Regression đề xuất: 30/02 và 29/02 năm không nhuận phải từ chối, DB không đổi,
29/02 năm nhuận hợp lệ vẫn được nhập. Kiểm tra trên importer thật, không chỉ detector.

### QA-02 · Đề xuất P2

Chạy `node qa/privacy.js`. Truyền Error có email tổng hợp vào Diagnostics.recordError,
đọc lại storage.getDiagnostics().errors. Mong đợi không còn định danh.
Thực tế diagnostic=["identity"] ở cả hai bản. Không kiểm chứng rò rỉ ra ngoài thiết bị.
Đề xuất dùng mã lỗi cho phép hoặc che định danh trước khi ghi. Regression đề xuất:
kiểm tra sau ghi và đọc lại không còn email trong message, giữ được mã lỗi và không báo
nhầm nhãn trạng thái vô hại. Không sửa production hoặc gửi yêu cầu cho Claude.

## IPV-02 · Cập nhật QA-01 và QA-02

Trên c6914fa và 2cc7caf, qa/repro-date.js vẫn nhập 10 bản ghi với exportedAt là ngày 30/2.
qa/privacy.js vẫn báo diagnostic identity với email tổng hợp. Chưa chứng minh tác động lên lưu trữ trung tâm.
Riêng event.timestamp ngày 30/2 bị PostgreSQL từ chối trên c6914fa.

## QA-03 · Hai bộ kiểm tra event.timestamp không thống nhất

Phase 4 c6914fa98a1717bf921e66c95b36281f941f3094, Node 24.22.3, PostgreSQL 17.12.
Trong central-db/tests/lib/fixtures.js lấy F.v12() mới cho mỗi ca. Đặt data.events[0].ts = 1772409600000.
Đổi timestamp theo bảng. Dùng backend() mới từ lac-copilot/tests/helpers/env để gọi
LAC.JsonExport.importText({db,text:JSON.stringify(bundle)}). Độc lập, với mỗi ca tạo L.syncReadyUser(c)
rồi gọi L.pushEvents(c,uid,device,[event]) từ central-db/tests/lib/db.js trên DB test.

| Timestamp | Extension | RPC |
|---|---|---|
| 2026-03-02T00:00:00Z | nhập 19 event | accepted 1 |
| 2026-03-02t00:00:00z | nhập 19 event | invalid_field:timestamp, retryable false |
| 2026-03-02T00:00Z | schema_invalid | accepted 1 |

Đối chiếu DATE_TIME trong schemaValidator.js, eos.try_timestamptz ở migration 0100 và DATA_CONTRACT_MAPPING.md dòng 62.
Có thể bị từ chối khi gửi nguyên giá trị hợp lệ từ import. Chưa chứng minh mất dữ liệu hoặc lỗi đồng bộ thực tế.
Đề nghị Product Owner xem xét thống nhất định dạng và thêm ba ca trên vào test hợp đồng.

## QA-04 · Báo cáo benchmark gắn cố định tên image

Trên cùng SHA, chạy scripts/perf.mjs với PostgreSQL Debian 17.12 cục bộ. environment.postgres nhận đúng Debian
nhưng environment.image vẫn ghi supabase/postgres:17.12.0.006 Docker do literal ở dòng 120.
Ảnh hưởng đến diễn giải benchmark khi chạy ngoài image mặc định. Chưa thấy ảnh hưởng đến dữ liệu học.
