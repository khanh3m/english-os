# Bằng chứng tái nghiệm thu local

Mã nguồn 819adc618377b14611c02032de1e130215ec4ac3, mã đã kiểm của Claude d8e0f29. Bộ probe lịch sử lấy nguyên văn từ 6796d70. Đọc tài liệu và log dưới đây theo đúng SHA. Các tổng là số ca duy nhất ở lần chạy hoàn chỉnh trên môi trường hoạt động.

| Bộ | PASS/tổng | Log |
|---|---:|---|
| Extension unit + DOM | 358/358 + 32/32 | fast |
| Extension E2E | 90/90 | e1.tap |
| Backend gồm frontend và TLS | 87 + 14 + 4 = 105/105 | be, fe, tls3 |
| Edge smoke | 7/7 | smoke2 |
| DB pgTAP + Node | 433/433 + 118/118 | db2 |
| Tổng | **1143/1143** | logs/ |

**Độ ổn định.** e1 đến e5 có cùng danh sách 90 tên ca, từng vòng 90 PASS, 0 FAIL, 0 SKIP, 0 cancelled. Thời lượng lần lượt 385,1 / 372,0 / 367,4 / 381,7 / 367,2 giây. 450 lượt gồm vòng đầu đã tính vào baseline và 360 lượt bổ sung. Khi kiểm tra trước đó e1 mới hiện 46 ca. Bản log cùng đường dẫn sau đó có tổng kết 90 ca và đủ e2–e5. Không có bằng chứng runner dừng ở ca 46. Các log TAP được giữ trọn. Trong đó có WP5 Smart Review, WP6 Session Summary, updateCompat và viewDraft.

**Tái hiện.** Dùng clone tạm từ SHA nguồn, Node 24.22.3, Playwright 1.63 và Chrome for Testing 159.0.8154.59. Cài dependency theo lockfile của lac-copilot, backend và central-db. Dùng SMTP thử, GoTrue v2.199.0, PG 17.12 và pgTAP 1.3.3, dữ liệu tổng hợp. Môi trường local dùng PG native tại loopback:54322, psql/pg_dump 17.12 trong container client. Stack test bỏ bước start eosdb vì PG native đã chạy. Bản sao harness TLS dùng cổng riêng cho hai lượt Edge và cùng các assertion, xem tls-local-ports.diff. Edge native dùng binary lấy từ layer linux/amd64 của image v1.82.0, kiểm SHA layer, dùng CA hệ thống, đường dẫn local của cùng source functions. Docker/Chrome nguyên bản gặp các lỗi mô tả bên dưới.

Lệnh chuẩn của repo chạy trong snapshot cô lập, sau khi đã chuẩn bị stack local:

```bash
(cd central-db && npm test)
(cd lac-copilot && npm run test:fast)
(cd lac-copilot && for round in 1 2 3 4 5; do node --test --test-force-exit --test-concurrency=1 --test-reporter=tap 'tests/e2e/*.test.js' > "/tmp/qa-e2e-$round.tap" 2>&1; done)
(cd backend && npm test && npm run edge:smoke)
sha256sum -c docs/phase6/fr-evidence/checksums.sha256
```

Trong lần đo đã tách frontend và TLS khỏi 87 ca backend để cấu hình browser/CA. lock2 (4/4), vd3 (8/8), csvtimer (1/1) là chạy bổ sung các ca đã có. csvtimer dùng bản sao VD-1, thêm chờ 32 giây ngay sau lần bỏ chọn đầu tiên, giữ kiểm nội dung cả hai file và toàn bộ assertion.

**Probe ngoài baseline.** Từ thư mục gốc chạy node trên từng file trong lac-copilot/tests/codex/final67. Dùng QA_TIMER=1 với reload.cjs để quan sát tải tự nhiên. Các file fr-panel, fr-reload, timer, fr-note, dash, retry ghi kết quả gốc. Dashboard 13/13 kiểm ngày theo múi giờ, số liệu biểu đồ và năm lượt A→B→A nhận phản hồi muộn. FE8-9 bổ sung thao tác đăng nhập qua stack local. privacy.cjs và edit.cjs là probe mới. Trong privacy2 bốn cờ hits theo thứ tự là Chrome storage/IndexedDB, web storage, diagnostics và console. Các cờ đều false sau 32 giây ở hai tình huống. edit.txt đối chiếu giá trị trước Lưu, sau Lưu và ID của mục. VD-1/2 đọc JSON và CSV tải xuống với cả mẫu thường và mẫu thử.

**Artifact.** checksums.txt có 22/22 mục khớp manifest, gồm baseline V3.6/V3.7. ZIP preview vượt kiểm tra CRC, danh sách và nội dung của 56 file extension khớp source từng byte. E2E chạy trên source local.

**Các lần chưa đạt.** attempts.txt giữ trạng thái và lỗi ban đầu. Chromium hệ thống timeout khi chờ MV3 service worker. LT3/4 gặp thiếu role trước khi dựng xong stack. Docker Edge chưa tải được dependency vì CA và native TLS lần đầu gặp trùng cổng. Lần Node DB đầu báo 93 PASS/26 FAIL gồm lỗi hook khi ổ thử hết dung lượng. Sau khi giải phóng dung lượng, chạy lại cả bộ DB từ database thử sạch. Một lần đọc Chrome storage gặp lỗi LOCK, chạy lại toàn probe với profile mới đạt. Không phát hiện E2E flaky trong năm vòng hoàn chỉnh. Các lỗi khởi động hạ tầng và lần lặp đều không cộng vào tổng duy nhất. Không chạy cloud hay dùng dữ liệu học tập cá nhân.
