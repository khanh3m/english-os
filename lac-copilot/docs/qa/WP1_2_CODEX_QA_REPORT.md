# ENGLISH OS · Nghiệm thu độc lập Phase 6B WP1.2

**CONDITIONAL PASS trong phạm vi local. G1 vẫn NO-GO theo quyết định PO.** Chưa xác nhận đủ 831 ca đạt. Chưa thấy regression mới được chứng minh trong phần chạy được. CX-WP11-01 vẫn mở.

- Mã kiểm tra `4c8db4c79a6229ba5394326766abeb061dfe71d8`, so với `f64d572bf793f01652746f18d97af72543601bab`. D1–D4 lần lượt aa7ca31, 080c832, 2efb1a7, c2f11f9.
- Đã đọc [bàn giao](https://github.com/khanh3m/english-os/blob/43ef851/docs/phase6/WP1_2_ACCEPTANCE_HANDOFF.md). Diff từ đối tượng đến 43ef851 chỉ có CLAUDE.md và tài liệu bàn giao. Đối chiếu ma trận WP1.2 với [trích xuất runner](WP1_2_CODEX_EVIDENCE.md).
- Snapshot tách riêng, dữ liệu tổng hợp. Không sửa production, baseline, nhánh Claude, không merge, deploy hay kết nối Supabase remote. Ảnh do test sinh đã được hoàn nguyên.

## Kết quả

|Bộ|PASS|FAIL chức năng|BLOCKED|
|---|---:|---:|---:|
|Extension unit + mock DOM|255 + 27|0|0|
|Extension E2E|0|0|40|
|DB pgTAP + Node|357 + 78|0|0|
|Backend gồm TLS|66|0|1|
|Edge smoke|7|0|0|
|Tổng regression|790|0|41|
|IDA độc lập với tổng trên|41|3|0|
|Codex WP1.1 bổ sung|3|1|0|

Runner thực tế báo 40 fail do chờ serviceworker 15 giây và FE3 fail tại page.goto file:// với ERR_BLOCKED_BY_ADMINISTRATOR. Phân loại BLOCKED vì chưa tới assertion nghiệp vụ. CDN Playwright trả 403, đã thử Chromium hệ thống 156. Chưa loại trừ lỗi khởi động extension. FE2 qua HTTP đạt. Cần chạy lại 41 ca với Chromium đúng phiên bản trên máy cho phép extension và file local.

## Closure matrix

Mã rút gọn 04-001 tương ứng IDA-04-001. PASS chỉ áp dụng cho hành vi và fixture đã chạy. Dấu * chỉ khác biệt giữa kết quả hiện tại và probe tổng hợp.

|Finding|Kết luận local|Bằng chứng|
|---|---|---|
|01-001|PASS* lọc input nhạy cảm|unit 01-001, P01-01 hiện tại không lộ canary|
|01-002, 003, 004, 005, 006|PASS route, điểm, selector, thời lượng, analytics|P01-02, 06, 04, 05, 03 tương ứng|
|02-001|Đã sửa từ trước*|P02-01 hiện tại từ chối extension_only|
|02-002, 003, 004, 005, 006|PASS mở lại DB, cập nhật đồng thời, che dữ liệu, timestamp, deepMerge|unit cùng ID và P02-02…06|
|02-007|PASS chờ boot|unit 02-007, E2E còn bị chặn|
|03-001, 002, 003, 004, 005|PASS cờ test, ghép kết quả, đồng hồ, DST, phiên chờ|unit và P03-01…05|
|03-006|Đã gộp F-04, PASS|P03-06 và Codex E4|
|04-001, 002, 003|PASS tranh chấp insert, dữ liệu con, giới hạn thiết bị|MD1–9 và P04-01…03|
|04-004, 005, 006|PASS miền điểm, view, xoá counter|P04-04…06, pgTAP 090|
|05-001, 002|PASS retry xoá và EOS10|W12-1, W12-6, D3-1…5, P05-01…02|
|05-003, 004, 005|PASS analytics, IP theo cấu hình local, export generation 0|W12-2…5, P05-03…05. Proxy thật chưa xác minh|
|06-001, 002, 003|PASS TLS, kiểm phiên bản và transaction guard local|OPS1…5, TLS1…4, P06-01…03|
|06-004|DEFER, NOT TESTED|cron và signup cloud ngoài phạm vi|
|CODEX-QA-01…05|PASS local|P03-06, P02-04, P04-07, PE1…5, OPS6 và FE2|
|CX-WP11-01|FAIL còn mở|xem dưới|

### Ba FAIL IDA và giới hạn harness

IDA 01…06 lần lượt đạt 7/8, 7/8, 8/8, 8/8, 7/7, 4/5. P01-01 gộp canary bị lộ ở 70e9cb8. P02-01 gộp quyền cũ v0.1.0 và v0.1.1. Nhãn decfbc8 ghi cứng cho nhánh đọc file hiện hành. P06-05 dùng manifest 5B với cây mới, sai đúng backend/scripts/serve-frontend.mjs (7/8). Chạy sha256sum -c release/phase5b/SHA256SUMS.txt trên archive f145047 đạt 6/6 theo manifest ở chính mốc đó. Không có bằng chứng ZIP hỏng.

Đã so harness với gốc 4015272. 01 và 05 dùng gốc. 02 bổ sung selectorVersion cho P02-05, 03 bắt exception rộng nên cần xem lý do lỗi (đã thấy missing_test_id và orphan_review_log), 04 commit từng giao dịch đăng ký thay vì đợi cả nhóm, 06 xử lý EOS_TX_CONTROL. Vì input và lịch giao dịch thay đổi, 41/44 không chứng minh tương đương tuyệt đối với 44 probe nguyên bản. MD8 là đối chứng riêng cho giới hạn thiết bị. P06 chỉ kiểm guard offline.

## Các điểm cần soi kỹ

1. 0012 dòng 211–224 giữ khoá knowledge_cap của F-06, lấy advisory theo user và loại trước thiết bị rồi dòng thực thể. W1/W1b/W2/W3 và MD1–3 không ghi nhận deadlock. Chưa đo tải dài hạn TD-11.
2. Dòng 173–187 kết hợp scalar_same và child_same. MD4–5 cập nhật riêng thẻ/khoảng thời gian và giữ trường bỏ qua. MD2 phân xử revision. MD6 giữ trường schema 1.3 khi client 1.2 sửa. MD7 cách ly RLS, MD8 dừng ở 20, MD9 chống lặp event. Đây là mô phỏng giao dịch, chưa chạy hai trình duyệt thật.
3. EOS10 với máy nhanh 15 phút đạt. Đo trực tiếp resyncCutoff ở RTT 59.999 và 60.000 ms vẫn hiệu chỉnh, 60.001 ms chuyển bảo thủ. Backend cũ thiếu serverTime có thể giữ cả dữ liệu hợp lệ ở localOnly. Không suy rộng sang mọi biến động đồng hồ.
4. TLS1–4 và OPS1–3 đạt với pg hiện tại. Có cảnh báo ngữ nghĩa sslmode phiên bản pg tương lai. Chưa kiểm thêm biến thể ngoài suite.
5. W12-3/4 xác minh chọn IP từ phải với số hop cấu hình. Chưa xác minh proxy Supabase thực sự ghi đè hoặc nối header như giả định TD-04.
6. Diff resultMatching đổi từ 0 sang 1 candidate cũ có reason result_id_older_than_known nhưng vẫn cấm COMPLETED và resultId tự ghép. Hợp lý để người dùng xem lại, đồng thời kết quả tay không chặn bài nộp thật. PO lưu ý thay đổi hành vi này.
7. OPS5 kiểm lệnh transaction cấp ngoài. BEGIN ATOMIC vẫn có thể bị từ chối theo thiết kế. Chưa xác nhận mọi cú pháp SQL.
8. Unit 03-001 và P03-01 kiểm lan/gỡ cờ testData, con có cờ riêng và bản sao cũ lệch. W12-2 kiểm loại khỏi analytics.
9. 0012 dòng 354–371 và W12-1 cho phép retry sau lỗi Auth, trả alreadyDeleted. Yêu cầu ẩn danh giữ dấu thao tác, không dùng để truy ngược danh tính.
10. M1 và PROBE-A nâng DB có dữ liệu 10→12. G1R-1…3 diễn tập dump/restore mốc 10, phát hiện lệch và kiểm guard. Thử riêng DB trống dừng tại 11, kết nối lại thấy 11 checksum, áp thêm 1 rồi chạy lại thêm 0. Chưa diễn tập ngắt giữa chừng trên dữ liệu cloud.

### SHA-256 đã khớp

- 0011 `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`
- 0012 `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f`
- V3.6 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`

Diff thư mục migration từ f64d572 chỉ thêm 0012.

## CX-WP11-01 và cách tái hiện

Từ lac-copilot sau npm ci, chạy `node --test tests/codex/wp11-local.cjs` (script từ 214412f). Import JSON tổng hợp 3.492.392 byte cho một mục chứa 10.001 lượt ôn. Mong đợi từ chối vượt 10.000, thực tế lưu 10.001. Ca đúng giới hạn, replay và rollback dữ liệu mồ côi đạt. Lỗi có từ WP1.1, không quy cho 0012. Đề nghị PO quyết định xử lý giới hạn import và dữ liệu đã vượt ngưỡng trước khi đóng finding.

## Tái chạy và quyết định

Dùng snapshot dùng một lần, không nạp cấu hình cloud. Theo §2 bàn giao, npm ci từng module. Chạy npm test trong lac-copilot và central-db, trong backend chạy node scripts/stack.mjs up, npm test, npm run edge:smoke rồi node scripts/stack.mjs down. Sinh probe theo đầu scripts/wp1_2/make-ida-harness.py từ archive 4015272. Chỉ dùng DB eos_test dùng một lần và stack loopback.

Lần này dùng Node 24.22.3, npm ci --ignore-scripts, npm run test:fast và Node E2E concurrency 2. PostgreSQL 17.12 native + pgTAP 1.3.3 và shim, adapter gọi pg_dump/pg_restore/psql native. GoTrue v2.199.0 Docker, SMTP giả và Edge Runtime v1.82.0 native. Bản sao launcher test tạm thay bootstrap Docker DB và Edge bằng tiến trình local, tách cổng TLS, giữ assertion. Không xác nhận tương đương môi trường Docker chuẩn. Stack đã dừng.

**Kiến nghị giữ NO-GO G1.** Trình PO kết quả Wave 3, phần bị chặn, rủi ro import và kế hoạch backup/restore trước quyết định riêng theo WP1_G1_MIGRATION_PLAN.md. Chưa có phê duyệt migration, deploy hay cloud. Dừng tại báo cáo này.
