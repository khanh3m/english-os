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

## IPV-03 · Kết quả tái kiểm tra

A = `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` (Phase 5, extension 0.3.0).
B = `143db491a6d144a60a5b71d773c7b175fd1fb1e0` (Phase 5B, extension 0.3.1).
Cả hai dùng eos-api 0.1.0. Kết luận mới bên dưới thay trạng thái cũ trong phạm vi đã chạy.

### QA-01 · FIXED — VERIFIED trên B

schemaValidator.js và JsonExport. Lặp lại qa/repro-date.js với exportedAt 30/02 như trên.
Kết quả schema_invalid đúng kỳ vọng. Unit qaV031Regression kiểm tra dữ liệu cũ không đổi và ngày nhuận.
P3 trước sửa, có thể nhập metadata sai. Giữ kiểm lịch tại biên import và các ca tháng ngắn.
Không dùng kết quả này để đóng QA-03. Không thấy exportedAt của file nhập trong payload đồng bộ học tập.

### QA-02 · FIXED — VERIFIED trên B

diagnostics.js và util.js. Chạy qa/privacy.js, ghi lỗi có email giả rồi đọc getDiagnostics().errors.
Không còn identity trong diagnostic, phù hợp kỳ vọng. Unit v0.3.1 qua. P2 trước sửa do thông tin cá nhân
có thể còn trên máy. Giữ scrub trước lưu và test dữ liệu cũ. Chưa chứng minh có đường đồng bộ diagnostics.
Không suy rộng kết quả sang mọi mẫu thông tin cá nhân.

### QA-03 · OPEN — CONFIRMED trên B

Đề xuất P2, ảnh hưởng đồng bộ lịch sử nhập. Xem ba ca IPV-02. Bổ sung bằng chứng xuyên tầng trên B.
Trong harness EXT1 của backend/tests/extension.test.js dùng OTP cục bộ, fixture v12() mới từ helpers.js.
Đổi riêng timestamp của event đầu thành chữ thường, giữ ts. Nhập bằng JsonExport.importText,
bật activity và setIncludeHistory(true), chạy cloud.run. Quan sát body POST /v1/sync/events,
đọc lại IndexedDB và truy vấn learning_events theo user_id cùng event_id trên DB test.
Kỳ vọng event hợp lệ theo DATE_TIME_PARTS được đồng bộ. Thực tế chuỗi 2026-12-16t02:00:00.000z
giữ nguyên trên dây, 18 accepted, 1 rejected invalid_field:timestamp, retryable=false, 0 dòng cho ID này.
Event còn trong IndexedDB ở trạng thái dead. Trạng thái chung run.state là ok. Không chứng minh mất bản gốc.
Chiều ngược lại HTTP nhận chuỗi thiếu giây dù extension từ chối. Đề xuất thống nhất parser với hợp đồng
date-time ở RPC qua migration tiến nếu được duyệt. Kiểm thử lại ma trận IPV-03 qua import, HTTP và DB,
gồm retry bản ghi dead sau sửa. Khác trường exportedAt của QA-01.

### QA-04 · OPEN — CONFIRMED trên B

P3, central-db/scripts/perf.mjs dòng 120. Chạy --max 1000 --out trong thư mục tạm trên PostgreSQL Debian
17.12. environment.postgres ghi Debian nhưng environment.image vẫn ghi supabase/postgres:17.12.0.006.
Kỳ vọng chỉ ghi image nếu xác minh được. Đề xuất để trống khi chưa biết và kiểm thử cả host lẫn Docker.
Ảnh hưởng diễn giải phép đo, độc lập với dữ liệu học.

### QA-05 · OPEN — CONFIRMED trên A và B

P3, máy chủ V3.7 cục bộ backend/scripts/serve-frontend.mjs và FE2. Chạy npm test với Chromium 156.0.8078.79
qua Playwright. FE2 mong không có console error nhưng nhận 404 sau khi các assertion chức năng đã qua.
Mở lại trang gốc localhost:8787 trên B, quan sát Network.responseReceived qua CDP thấy GET /favicon.ico 404.
Không thấy lỗi đăng nhập hay dữ liệu do request này. Đề xuất khai báo icon nội bộ hoặc xử lý riêng đường dẫn
favicon, giữ 404 cho file ngoài allowlist. Chạy FE2 và FE4 làm regression. Độc lập với FE3 bị policy chặn.

## Tái kiểm Development · f1450473c2784e990909ec4e1e88d0b207f831f7

[Biên bản và các bước tái hiện](IPV-02-03-f145047.md). Không mở ID mới.

- QA-01 và QA-02 vẫn FIXED — VERIFIED trên 0.3.1. Probe nâng cấp từ 3b61dc5 giữ nguyên 32 bản ghi và làm sạch email cũ sau hai lượt khởi động trong Node.
- QA-03 OPEN — CONFIRMED. 18/19 event được nhận, event có t/z thường còn ở máy dưới trạng thái dead.
- QA-04 OPEN — CONFIRMED. Benchmark trên PostgreSQL Debian ghi nhãn Docker.
- QA-05 OPEN — CONFIRMED. FE2 console 404 và launcher trả 404 cho favicon.
- Chrome cập nhật tại chỗ BLOCKED khi chờ service worker. Windows native NOT TESTED. SF1–4 PASS trong Linux.
