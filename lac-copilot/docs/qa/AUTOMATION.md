# WP02 · Tự động hóa QA độc lập

Chạy từ `lac-copilot/` bằng Python 3.10+, Git và Node 22 hoặc 24. Dùng devDependencies đã khóa của dự án. Nếu checkout chưa có node_modules, xem phần chuẩn bị thư mục tạm và NODE_PATH trong [README](README.md). Không cần sửa manifest, lockfile hoặc schema.

## Kiểm tra release

```bash
python3 -B qa/run.py
```

Runner xuất JSON ra stdout gồm SHA của HEAD, dirty (có thay đổi chưa commit), tổng thời gian và thời gian mỗi nhóm theo ms. Khi dirty=true, HEAD không chứa đầy đủ mã đang chạy. Mỗi nhóm chạy riêng, timeout 240 giây. Có thể chạy lại lệnh trong rerun để xem chi tiết lỗi. Benchmark có median và p95. Dùng --skip-benchmark để ghi SKIP khi không cần đo. PASS là nhóm chạy đạt, FAIL là có lỗi, BLOCKED là không chạy được hoặc hết thời gian. E2E luôn ghi BLOCKED cho 26 ca ENV-01 trong WP02, không khởi động Chrome. Mã thoát 1 nếu có FAIL, 2 nếu còn BLOCKED, 0 nếu không có hai trạng thái này. Vì vậy không nối lệnh bằng && nếu muốn xử lý JSON khi còn blocker.

## Dữ liệu tổng hợp

```bash
node qa/generate.js 100000 normal 42 | node qa/compat.js data -
node qa/generate.js 101 multi-tab 7 | node qa/compat.js data -
node qa/generate.js 100 missing | node qa/compat.js data -
```

Tham số lần lượt là tổng sessions + events (100–100000), chế độ (mặc định normal), seed uint32 (mặc định 42). Khoảng 1 session trên 10 records. Cùng tham số cho cùng JSON. Mọi bản ghi đều gắn testData. Không lấy dữ liệu cá nhân hoặc đọc lịch sử trình duyệt. Dữ liệu nằm trong bộ nhớ, không mô phỏng toàn bộ lifecycle. Tham số sai trả 2. Các chế độ tạo lỗi vẫn trả 0 khi sinh đúng yêu cầu.

| Chế độ | Mục đích |
|---|---|
| normal | Phiên kết thúc có PAGE_LEFT |
| interrupted | Phiên INTERRUPTED thiếu PAGE_LEFT |
| multi-tab | Các cặp phiên khác tab chồng thời gian |
| duplicate | Trùng eventId |
| missing | Thiếu timestamp |
| orphan | Event không có phiên cha trong file |
| invalid-date | Ngày 30 tháng 2 |

## Phân tích tương thích

```bash
node qa/compat.js data tests/fixtures/legacy-v0.1.0-export.json lac-1.1
node qa/compat.js data tests/fixtures/sample-import-39997781.json os-3.6
node qa/compat.js schema DATA_SCHEMA.json DATA_SCHEMA.json
```

Chế độ data nhận JSON từ file hoặc stdin (-). Mặc định đích lac-1.1. Kiểm tra backup độc lập theo DATA_SCHEMA.json hiện tại, khóa trùng, trường bắt buộc, phiên cha và counts. Hai phiên bản nguồn LAC đã thử là 1.0.0 và 1.1.0. Phiên bản khác cần xem xét. os-3.6 là cấu trúc suy ra từ exportBank của HTML được duyệt, gồm demo và các mảng vocabulary, grammar, tips, errors (5/3/3/3 cột). Các hàng đó không có ID ổn định để đối chiếu. Khác định dạng sẽ báo unmapped-format và các nhóm có nguy cơ thất thoát. Không có bộ chuyển đổi chính thức trong bài kiểm tra này.

Chế độ schema nhận hai JSON Schema theo thứ tự cũ rồi mới. So sánh tĩnh các trường, definitions, items, required, kiểu, enum và một số giới hạn. loss biểu thị trường biến mất, review là thay đổi cần đánh giá thủ công. Không phân giải tham chiếu ngoài, không chứng minh tương thích hoàn toàn cho tổ hợp schema phức tạp. Đầu vào cần là schema hợp lệ. Công cụ không ghi file hoặc migration. Mã thoát 0 khi không có cảnh báo, 1 khi có cảnh báo, 2 khi không đọc được hoặc sai cú pháp.

## Kiểm thử riêng

```bash
node --test tests/codex/automation.test.js
python3 -B tests/codex/test_runner.py
```

Lần chạy WP02 trên Node 24.22.3 đạt 112 unit, 20 mock DOM, 22 regression Node và 7 Python. 9 security test chạy lại đã nằm trong unit. Ca 100.000 bản ghi đạt. Fixture 1.0.0 qua kiểm tra đích LAC. Mẫu Copilot sang os-3.6 báo nguy cơ mất sessions, events, results. Ca missing báo missing:events.timestamp. Không sửa dữ liệu.
