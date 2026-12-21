# Kiểm thử nội bộ 0015 · nền WP6

**Đã chạy 1.048 trường hợp khác nhau**, gồm 1.045 ca nền và 3 ca G1 thêm mới. Tất cả có lần đạt, cần giữ cảnh báo về độ ổn định. Không có lần chạy liền mạch toàn bộ đạt ngay. [Trích kết quả từng runner](g1-0015-evidence/regression.txt). Các lần chạy lại không cộng thêm vào mẫu số.

|Bộ|Kết quả|Chi tiết|
|---|---|---|
|DB|405/405 pgTAP + 89/89 Node|db3. M1, PROBE-A, Q2 10→15, rollback, RLS, MD, F01/F02/F03, H6/H7, G1R|
|Extension|358/358 unit + 29/29 DOM|fast, có CX-WP11-01 và Q1|
|E2E|76/77, sau đó 14/14 file liên quan|cfte2e và english-os.tabs. E10 đạt cả sáu tổ hợp|
|Backend|83 ca có lần đạt|be 78/83. Thay kết quả 4 FE và 4 TLS bằng hai lượt đầy đủ cftfe 4/4, tls3 4/4, 75 ca khác đạt|
|Edge|7/7|edge, local|
|Antigravity chuyển sang 0015|22/22 ngoài tổng|6 G1M, 10 SRS, 3 REH, 3 COMPAT. Xem [harness](G1_REQA_HANDOFF.md)|
|WP8 thử ghép tạm|13/14, FE8-6 chạy lại đạt|previewlog, cftdemo. Bản thử từ git merge-tree ba88a75 với c1c7654. Không tính vào WP6|

## Sai lệch cần giữ trong báo cáo

- **CX-G1-01, cần xác minh**. Chrome for Testing, sidepanelTabs.e2e.test.js dòng 207, ca 37. Điền BAN_NHAP_CHUA_LUU trong Hiện tại, đổi sang Dữ liệu, tạo STATE_CHANGED từ radio fixture, sang Kho, về Hiện tại. Chuỗi đọc lại rỗng. Chưa chứng minh mất lưu trữ. Chạy lại trọn file trên ứng viên 14/14. Bản 944fec8 đạt ca bản nháp nhưng một ca chuyển tab light/360 mất 118,2 ms vượt ngưỡng. Hai cây giống nhau ở extension và file test này. Chạy riêng theo tên thiếu fixture tạo ở test đầu nên cả hai timeout, không dùng để kết luận. Đề nghị ghi trace thứ tự autosave, render và cập nhật dữ liệu khi tái hiện. Chưa sửa UI.
- WP6-E10 trước sửa không tái hiện boundingBox null. Snapshot gốc lần đầu thiếu HTML khiến E6 lỗi ENOENT, sau bổ sung đúng baseline đạt 13/13. Sau sửa E10 đạt. Fixture DOM riêng kiểm 6 lần xuất hiện trễ, phát hiện tràn và mất nút, không thay E2E. Không kết luận hết flaky.
- Lần chạy DB khi cluster vừa chạy rehearsal bị lỗi pre-5b vì role LOGIN. Đã tách thời điểm, khôi phục NOLOGIN chỉ trên cluster dùng một lần và chạy lại từ đầu. SRS-07 ban đầu còn đếm 11 thay vì 8 dù đã gộp, sửa bộ đếm rồi chạy lại. REH-02 từng nhận 429, xem tài liệu re-QA.
- Playwright CDN 403. Chromium hệ thống timeout serviceworker trên 77 ca, chặn file:// FE3 và FE8-6. Đã chạy bằng Chrome for Testing 159.0.8154.59 tách riêng (Selenium, layer sha256:bee79ecd1461634bfd0da7f612becfda6e0f7876be9c1e74ac7ce448a2c41f02). Không sửa chính sách trình duyệt. Không coi lần bị chặn là PASS.

## Môi trường và giới hạn

Node 24.22.3, npm ci --ignore-scripts, PostgreSQL 17.12 native loopback và pgTAP 1.3.3 với shim. GoTrue v2.199.0 Docker, SMTP giả. Docker VFS thiếu đĩa khi nạp thêm image. Adapter tạm dùng pg_dump/pg_restore/psql thật cùng phiên bản, bootstrap DB native, Edge Runtime từ image supabase/edge-runtime:v1.82.0 (index sha256:fbb04a1cd39e603ea1fd9da2277dd5ce45368ee069ded446a9e6601ee955ee22) với CA hệ thống. TLS tách cổng hai lượt Edge để tránh tranh chấp. Không đổi assertion. Lệnh extension npm run test:fast và node --test --test-force-exit --test-concurrency=1 --test-reporter=tap 'tests/e2e/*.test.js'. Không kiểm Docker chuẩn trọn bộ, Windows, Supabase thật hoặc tải sản xuất. Dữ liệu tổng hợp. Báo cáo của bên phát triển, chờ Antigravity.
