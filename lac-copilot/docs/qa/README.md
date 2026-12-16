# Bộ công cụ hỗ trợ độc lập cho LAC Copilot v0.1.1

Mốc kiểm tra `6762ad262e90abb77701610e79df344a76974b21`. Chạy từ thư mục
`lac-copilot`. Dùng Python 3, Git và Node.js cùng các devDependency đã khóa trong
package-lock.json. Không cần sửa package.json. Bộ này chạy riêng, không thêm điều kiện merge.

## Chạy lại trong checkout không có node_modules

Các lệnh Bash sau cài dependencies vào thư mục tạm và chạy test hiện có ở đó.
Chạy cùng phiên shell để giữ NODE_PATH cho công cụ QA.

```bash
set -e
scratch=$(mktemp -d)
git archive 6762ad262e90abb77701610e79df344a76974b21 . | tar -xC "$scratch"
(cd "$scratch" && npm ci --no-audit --no-fund && npm run test:fast)
export NODE_PATH="$scratch/node_modules"
node --test tests/codex/*.test.js
python3 -B tests/codex/test_integrity.py
python3 qa/integrity.py
node qa/export.js tests/fixtures/sample-import-39997781.json
node qa/repro-date.js
node qa/benchmark.js
```

E2E cần trình duyệt Playwright hỗ trợ nạp unpacked extension. Khi môi trường cho phép,
chạy `(cd "$scratch" && npx playwright install chromium && npm run test:e2e)`.
E2E dùng fixture, không dùng tài khoản STUDY4.

## Cách đọc kết quả

- `python3 qa/integrity.py baseline` so SHA-256 file HTML hiện tại với bản được duyệt.
- `python3 qa/integrity.py release` kiểm tra hai ZIP v0.1.1 bằng cách đọc trực tiếp, so từng file với Git tại `3d5ebdc` theo phạm vi tools/package.js. Commit sau đó bổ sung báo cáo pre-flight ngoài thời điểm đóng gói. Cần có lịch sử Git tương ứng. Phát hiện thiếu, thừa, trùng, thay đổi nội dung, symlink và đường dẫn bất thường. Không xác thực chữ ký nhà phát hành. Không xét ZIP v0.1 cũ.
- `node qa/export.js FILE.json` dùng Ajv với DATA_SCHEMA.json, kiểm ngày tháng, counts, khóa trùng, tham chiếu session và cờ test. Mã thoát 0 khi đạt, 1 khi phát hiện bất thường, 2 khi không đọc hoặc phân tích được. Không in nội dung bản ghi. Chỉ dùng cho bản sao lưu độc lập vừa bộ nhớ. Tham chiếu phiên nằm riêng trong DB có thể bị báo orphan. Khi loại dữ liệu thử, testDataSessions là tổng trước lọc nên không đối chiếu với số phiên xuất.
- `node qa/repro-date.js` in kết quả quan sát với fake IndexedDB. Xem [ghi nhận riêng](FINDINGS.md).
- `node qa/benchmark.js` đo thời gian gộp khoảng học qua bốn tab và parse kèm kiểm tra JSON tổng hợp. Mỗi ca khởi động 10 lượt, đo 60 lượt. Không đo Chrome, mạng hoặc I/O. Không dùng làm ngưỡng nghiệm thu.

## Kết quả trên Linux x64, Node v24.22.3

| Phép kiểm | Kết quả |
|---|---|
| Unit / mock DOM từ git archive | 112/112 và 20/20 |
| Unit / mock DOM từ ZIP source giải nén riêng, npm ci --offline | 112/112 và 20/20 |
| E2E | Bị chặn khi khởi tạo, chưa xác nhận 26 ca |
| Regression độc lập | 10/10 Node và 4/4 Python |
| SHA-256 baseline | Khớp |
| ZIP install / source | Khớp 75/75 và 119/119 file |
| Fixture JSON mẫu và legacy | Cả hai đạt |

Kiểm tra privacy giới hạn ở permission, phạm vi URL, CSP của extension page,
trường ngoài schema và dữ liệu test bị lọc. Chưa xác nhận lưu lượng mạng runtime hay STUDY4 thật.

| Benchmark | Median (ms) | p95 (ms) |
|---|---:|---:|
| Gộp 100 khoảng | 0.025 | 0.047 |
| Gộp 1.000 khoảng | 0.087 | 0.211 |
| Gộp 10.000 khoảng | 0.584 | 3.272 |
| Parse và kiểm tra 7 event | 0.155 | 0.269 |
| Parse và kiểm tra 700 event | 5.119 | 6.011 |

Hai module có thể bổ sung độc lập là công cụ so sánh cấu trúc selector giữa các fixture đã ẩn danh và công cụ so sánh phân vị benchmark giữa hai lần chạy cùng môi trường.
