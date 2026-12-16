# WP03 · Hướng dẫn kiểm tra độc lập

Từ lac-copilot, dùng dependencies đã khóa như [WP01](README.md), Python 3.10+, Node 22/24,
Git và unzip. Không cần tài khoản hoặc kết nối STUDY4. Chạy toàn bộ bằng
`python3 -B qa/run.py --advanced`. JSON gồm SHA, dirty, thời gian, regression,
stress, privacy, kiểm tra fixture lỗi và snapshot hiệu năng. Replay chạy trong
regression với seed 19. Mã 1 nếu có FAIL, 2 nếu chỉ còn BLOCKED, 0 nếu đạt.
E2E giữ BLOCKED theo ENV-01. Không dùng kết quả làm điều kiện merge.
Chạy riêng test bằng `node --test tests/codex/advanced.test.js` và
`python3 -B -m unittest discover -s tests/codex`.

## Đo hiệu năng

```bash
python3 -B qa/perf.py > docs/qa/local-snapshot.json
python3 -B qa/perf.py docs/qa/before.json docs/qa/after.json --threshold 25
python3 -B qa/perf.py docs/qa/before.json docs/qa/after.json --markdown
```

Mỗi snapshot chạy benchmark WP01 trong 7 tiến trình nối tiếp, mỗi ca có 10 lượt khởi động và
60 lần đo. Giá trị bảng là trung vị giữa các tiến trình. opsSec = 1000 / medianMs cho
một lần gọi. executionMs gồm khởi động Node. RSS là mức cao nhất của từng tiến trình.
Chỉ so cùng OS, CPU, cgroup, Node, flags, hash workload và tập metric. Nếu khác hoặc dưới
5 lần, trả BLOCKED. Lệch hơn 50% so với trung vị gắn ANOMALY. Khi chậm hơn ngưỡng
và hai dải đo không giao nhau, gắn REGRESSION_SIGNAL, còn giao nhau là INCONCLUSIVE.
Đây là tín hiệu rà soát. Không kiểm soát được tải máy chủ. before.json đo ở HEAD WP02 với
thay đổi QA chưa commit để thêm RSS. Hai mẫu dùng cùng benchmark, production không đổi.
Không suy ra thay đổi hiệu năng giữa hai bản phát hành sản phẩm. Không commit snapshot cá nhân.

## Replay

```bash
node qa/replay.js
node qa/replay.js overlap 42
node qa/replay.js storage 42
```

Không có tham số chạy 22 ca. Một tên ca và seed uint32 in timeline có lô sự kiện,
thời gian tương đối, expected và actual. Dùng cùng múi giờ để lặp lại timestamp tuyệt đối.
Dùng page/clock của test, SessionTracker.ingest, TimeAccumulator, Views.learningTime và
JsonExport thật trên fake IndexedDB riêng. Restart tạo lại backend cùng factory và tên DB,
browser restart thêm reload. Storage ngắt một lần trước write rồi retry. Reorder trong một batch.
Không mô phỏng vòng đời Chrome, crash giữa transaction hoặc đồng bộ server.
Các lỗi assertion trả 1, không ghi dữ liệu người dùng.

## Stress

```bash
node qa/stress.js
node qa/stress.js 10000
```

Một worker Node mỗi lần, tuần tự, V8 old space 768 MiB (không phải giới hạn RSS),
timeout 90 giây, bộ nhớ giải phóng khi worker kết thúc. Không ghi dataset ra đĩa.
Bốn ca mỗi cỡ gồm hợp lệ, ID trùng, timestamp sai và cả hai trong bundle có bản ghi hợp lệ.
Accuracy và errorRate tính theo 4 phân loại bundle, không phải tỷ lệ lỗi từng hàng.
Dữ liệu gồm 6 store, phiên chồng thời gian, nhiều tab. Round-trip dùng importText
và buildBundle trên fake IndexedDB, so nội dung sau sắp xếp, bỏ importedGlobalSeq do importer bổ sung.
Tốc độ gồm cả khởi tạo và kiểm tra. Không so trực tiếp các cỡ có phạm vi round-trip khác nhau.
100.000 vượt giới hạn nhập văn bản. Một triệu vượt tổng maxItems của 6 store.

## Privacy và DOM

`node qa/privacy.js` chỉ in nhãn. Probe trả REVIEW khi phát hiện, runner chuyển thành FAIL.
Kiểm tra 7 bề mặt tổng hợp trong advanced.test.js gồm export, diagnostics, logs,
error, metadata phiên, report và release. Thử 12 loại trường và tham số URL trên
mỗi bề mặt. Kiểm tra thực tế chỉ gồm export tổng hợp qua production, metadata,
lỗi giả qua Diagnostics và manifest/config selectors từ hai ZIP bằng unzip -p.
Không quét toàn bộ mã trong archive, dữ liệu người dùng hay traffic. Heuristic theo
tên và mẫu có thể báo nhầm hoặc bỏ sót. Không lưu giá trị nhạy cảm. Xem [QA-02](FINDINGS.md).

`node qa/dom.js exam exam-practice.html exam-missing-selectors.html` đọc hai fixture có sẵn
trong tests/fixtures. Tham số đầu chọn nhóm exam, result hoặc review trong config.
JSDOM không tải tài nguyên hay chạy script. Kết quả JSON ghi cặp fixture, selector,
số match, loại thay đổi, ảnh hưởng và lệnh tái hiện. So thuộc tính và tổ tiên theo
vị trí, các selector thay thế có thể báo nhiều dòng cho một key. Các thay đổi thứ tự
cần kiểm tra thủ công. CLI báo lỗi với đường dẫn ngoài thư mục cho phép.
Test bổ sung HTML tổng hợp trong bộ nhớ để kiểm tra ID trùng và CSS sai cú pháp.

## Kết quả thực tế

Lượt advanced tại ed1db9f, working tree sạch khi bắt đầu, 47,984 giây.
112 unit, 20 mock DOM, 58 Node độc lập, 11 Python đạt. 9 security được chạy lại.
22 replay đạt ở seed 19 và 42. 26 E2E BLOCKED. Privacy FAIL cho QA-02.
DOM báo 46 dòng trên fixture lỗi cố ý (21 removed, 21 count-change, 2 missing-required
cho exam.questionWrapper, 1 attributes và 1 hierarchy). Đối chiếu cùng fixture sạch đạt.

|Records|Tổng ms|Parse ms|Validate ms|Records/s|Peak RSS MiB|Round-trip|
|---:|---:|---:|---:|---:|---:|---|
|100|55,25|0,15|24,76|1810|64,54|PASS|
|1000|160,02|1,21|34,06|6249|75,89|PASS|
|10000|2450,34|11,28|120,90|4081|290,77|PASS|
|100000|1136,71|172,67|662,29|87973|327,34|SKIPPED · 40.810.945 bytes|
|1000000|—|—|—|—|—|SKIPPED · schema tối đa 450000|

16/16 phân loại đúng, không timeout. [Đối chiếu snapshot](PERFORMANCE.md)
có 5 metric nhiễu và p95 parse-audit-700 chưa kết luận được. Mã production giống nhau.
