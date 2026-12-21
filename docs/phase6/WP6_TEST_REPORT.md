# Phase 6C / WP6 — Báo cáo kiểm thử

> Mọi số liệu dưới đây là **đã chạy thật** trong container phát triển, dữ liệu **tổng hợp**; trang STUDY4 trong E2E là **mock**.
> Không có test nào bị skip, xoá hay nới assertion. Log đầy đủ: `docs/phase6/wp6-evidence/`.

## 1. Tổng hợp regression

| Bộ | Baseline `490d0b6` (WP5) | Cuối `d3d5c5e` (WP6) | Lệnh |
|---|---|---|---|
| DB pgTAP | 391 | 391 | `cd central-db && npm test` (container `eosdb-wp4`) |
| DB Node | 82 | 82 | (cùng lệnh) |
| Extension unit | 335 | **354** (+16 WP6 + 3 ADR-0007) | `cd lac-copilot && npm test` |
| Extension DOM | 29 | 29 | (cùng lệnh) |
| Extension E2E (Chromium) | 64 | **77** (+13 WP6) | (cùng lệnh; axe-core bắt buộc, thiếu → thất bại) |
| Backend | 82 | **83** (+EXT14) | `cd backend && node scripts/stack.mjs up && npm test` |
| Edge smoke | 7 | 7 | `npm run edge:smoke` |
| **Tổng** | **990/990** | **1023/1023** | 0 fail, 0 skip, 0 todo |

Baseline và lần cuối chạy trên đúng checkpoint ghi trong `wp6-evidence/` (baseline `490d0b6…`, cuối `d3d5c5e…`). Sau E2E, ảnh WP5/Phase 5 được
khôi phục bằng `git checkout` (không chủ ý cập nhật); ảnh WP6 trong `docs/phase6/wp6/` là ảnh của lần chạy cuối.

## 2. Test mới

### 2.1 Unit — `tests/unit/wp6Summary.test.js` (16; SessionTracker thật + fake-indexeddb, phiên tạo bằng event thô như PageMonitor)
U1 phiên rỗng · U2 nhiều loại · U3 nhiều nghĩa · U4 mục của phiên khác / ngoài phiên · U5 phiên chưa xong · U6 phiên gián đoạn ·
U7 dữ liệu thiếu/không hợp lệ · U8 sự kiện nộp/kết thúc trùng · U9 chống thông báo lặp · U10 khởi động lại extension ·
U11 xoá kiến thức trước khi mở + chống hồi sinh + xoá toàn bộ · U12 consent tắt / công tắc thông báo · U13 testData không lẫn dữ liệu thật ·
U14 không suy luận / không nội dung STUDY4 (chỉ khoá cho phép, không cụm cấm, không qid) · U15 lọc ôn theo phiên · U16 hiệu năng
(30 phiên × 20 mục + 1.500 lượt ôn → danh sách < 1,5 s trên fake-indexeddb; chỉ là ngưỡng hồi quy, không phải số đo trên Chrome thật).

### 2.2 Unit — `tests/unit/wp6SrsEarlyVectors.test.js` (3; ADR-0007, **không** đổi mã đang chạy)
T1 9 vector: v1 khớp thuật toán WP1 đang chạy, v2 khớp bản tham chiếu đề xuất · T2 thuộc tính (v2 ≡ v1 khi không có lượt sớm; "good" sớm
không tăng khoảng/không đẩy hạn; "again" sớm như v1) · T3 v2 xác định đa thiết bị (30 hoán vị + bản trùng → cùng kết quả; ranh giới 24 giờ).

### 2.3 E2E — `tests/e2e/wp6Summary.e2e.test.js` (13; Chromium + extension thật)
E0 chưa có phiên → không chấm · E1 kết thúc phiên → chỉ chấm + một dòng, không popup trên trang STUDY4 · E2 "Xem" bằng bàn phím → nội dung
mô tả, chấm tắt, không cụm cấm · E3 tải lại / khởi động lại service worker → không báo lại · E4 "Ôn ngay" → tab Ôn tập chỉ mục của phiên ·
E5 xoá trước khi mở → không hồi sinh · E6 "Nghỉ thôi" → câu nhắc nghỉ nguyên văn V3.6 · E7 phiên ngắn không lưu gì → không báo vụn; mở từ
lịch sử: LAC hỏi nhẹ + Lưu nhanh · E8 công tắc Cài đặt · E9 ngoại tuyến, không gọi mạng ngoài · E10 sáng/tối × 280/400/600 không tràn + ảnh ·
E11 axe WCAG 2.1 A/AA = 0 vi phạm (sáng, tối) · E12 reduced motion, không lỗi console.

### 2.4 Backend — `EXT14` trong `backend/tests/extension.test.js`
Hai "extension" (mã thật) ↔ gateway cục bộ: xoá trên B → A tự xoá theo → tổng kết S tính lại; `sessionId` của phiên thiết bị khác đi qua đồng
bộ thật (assert) nhưng **không** sinh tổng kết; không thông báo lặp; lọc ôn theo phiên; không hồi sinh; không xung đột.

## 3. Ma trận yêu cầu kiểm thử của brief → test

| Yêu cầu | Test |
|---|---|
| Phiên rỗng | U1, E7 |
| Nhiều loại kiến thức | U2, E2 |
| Nhiều nghĩa | U3, E2 |
| Mục thuộc phiên khác | U4, EXT14 |
| Phiên chưa hoàn thành | U5 |
| Phiên gián đoạn | U6, E1 (đóng tab → INTERRUPTED) |
| Dữ liệu thiếu / không hợp lệ | U7 |
| Sự kiện nộp / kết thúc trùng | U8 |
| Tải lại / khởi động lại extension | U10, E3 |
| Offline | E9 |
| Đồng bộ từ thiết bị khác (stack local) | EXT14 |
| Xoá kiến thức trước khi mở tổng kết | U11, E5, EXT14 |
| Chống hồi sinh | U11, E5, EXT14 |
| Consent tắt | U12, E8 |
| testData không lẫn dữ liệu thật | U13 |
| Chống thông báo lặp | U9, E3, EXT14 |
| Không suy luận điểm yếu | U14, E2 (cụm cấm) |
| Không thu thập nội dung STUDY4 | U14; diff WP6 không chạm content script / manifest (kiểm tĩnh `git diff 490d0b6`) |
| Ôn theo phiên, phân biệt sớm/đến hạn | U15, E4 |
| Sáng/tối, 280/400/600, bàn phím, reduced motion, a11y | E2, E3, E10, E11, E12 |

## 4. Thay đổi test hiện có (có chủ ý)
- `tests/helpers/env.js`: nạp thêm `sessionSummary` (shared) và `summaryService` (background). Không đổi assertion nào của WP1–WP5.
- Trong quá trình phát triển, WP6-E11 từng thất bại do **lỗi logic của chính test** (nhánh tối bấm nút lịch sử hai lần → đóng lại). Đã sửa
  test (chỉ bấm khi `aria-expanded` khác `true`, thêm assert `aria-expanded = true`) trước commit `40c7354`; không nới assertion.
  Một lần chạy trước đó E10 báo `#sum-rest` không có boundingBox; không tái hiện ở 3 lần chạy sau (gồm regression cuối) — ghi nhận để QA để ý.

## 5. Chưa kiểm / không thể kiểm ở đây
- Không kiểm trên STUDY4 thật, không trên Chrome cài đặt của người dùng, không trên dự án Supabase dev (cấm thao tác cloud).
- Không đo hiệu năng trên trình duyệt thật (U16 chỉ là ngưỡng trên fake-indexeddb).
- Tệp demo được kiểm nhập thật vào extension trong Chromium (4 phiên, 9 mục, lịch sử + thẻ tổng kết hiển thị đúng) — kiểm bằng script tạm,
  không thành test tự động.

## 6. Bổ sung sau quyết định PO — SRS v2 (ADR-0007 phương án A) + WP6-F02/F03/F04

> Đã chạy thật, chỉ local, dữ liệu tổng hợp. Checkpoint mã `91192da8e1562a9f1b02ad3a38c7d3e2d6dcee3b`. Log: `wp6-evidence/srs2-final-*.txt`
> (`srs2-final-checkpoint.txt` ghi checkpoint và tổng). Migration 0014 **chưa** áp lên Supabase; G1 chưa thực thi.

### 6.1 Regression

| Bộ | WP6 `d3d5c5e` | SRS v2 + F02/F03 `91192da` | Thay đổi |
|---|---|---|---|
| DB pgTAP | 391 | **405** | +14 (`110_srs_v2.test.sql`) |
| DB Node | 82 | **86** | +4 (`srs_v2.test.js` V1, V2, V3/V5, V4) |
| Extension unit | 354 | **358** | +4 (`wp6TimeStatsF02.test.js` F02-1…4) |
| Extension DOM | 29 | 29 | |
| Extension E2E (Chromium) | 77 | 77 | assertion mới trong E1/E3 (WP5) và E2/E3 (WP6) |
| Backend | 83 | 83 | chạy trên DB 14 migration (0.3.3) |
| Edge smoke | 7 | 7 | |
| **Tổng** | **1023/1023** | **1045/1045** | 0 fail, 0 skip, 0 todo |

V3.6 SHA-256 `6f6f8724…ae89` khớp; V3.7 không đổi. Quét log tìm token/khoá: không thấy. Sau E2E chỉ khôi phục ảnh `lac-copilot/docs/screenshots`
và `docs/phase5/screenshots`; ảnh `docs/phase6/wp5/` và `docs/phase6/wp6/` được cập nhật có chủ ý (câu giải thích ngưỡng 24 giờ, giờ bắt đầu/kết thúc).

### 6.2 Test mới
- `central-db/supabase/tests/110_srs_v2.test.sql` (14): `srs_algorithm_version` = 2, `db_version` 0.3.3; `srs_replay` immutable,
  `SECURITY DEFINER`, `search_path = ''`, quyền; sớm 2 ngày không giãn; đúng −24 giờ = đúng hạn; −24 giờ −1 ms = sớm; "hard" sớm chỉ
  đặt streak 0; "again" sớm như v1; `effectiveAt` quyết định; đảo thứ tự nhận → cùng kết quả.
- `central-db/tests/node/srs_v2.test.js` (4): V1 parity 9 vector ADR (mọi trường) · V2 400 nhật ký ngẫu nhiên xác định (seed 20261221,
  3 thiết bị, 1/3 lượt sát mép 24 giờ, có xáo trộn thứ tự) JS = SQL · V3/V5 nâng 13 → 14 có dữ liệu (2 người dùng × 6 mục × 24 lượt):
  md5 nhật ký trước = sau, checksum 0011–0013 không đổi, ACL mọi hàm giữ nguyên, đúng 4 mục đổi trạng thái theo v2, pull/ingest chạy ·
  V4 clock skew (`reviewedAt` tương lai bị kẹp → "sớm" xét theo `effectiveAt`).
- `lac-copilot/tests/unit/wp6TimeStatsF02.test.js` (4): tái hiện lỗi F02 (TimeStats thiếu trường → xuất/nhập không tương thích) và
  hồi quy: thiếu trường bắt buộc → `null` + đếm `timeBlocksOmitted`, **không** điền 0 hay suy diễn; TimeStats đầy đủ đi qua xuất → nhập
  nguyên vẹn; `session.time` hỏng được tính lại từ khối thời gian hợp lệ của chính phiên.

### 6.3 Test có sẵn đổi có chủ ý (không xoá, không skip, không nới)
- **Thuật toán đổi → giá trị đổi** (có ghi chú giá trị v1): vector `knowledge-v13-vectors.json` (`srs.cases` thêm `dueDay`, `srsLong`,
  thêm họ `srsOnTime`; bản sao trong `central-db/tests/fixtures/extension/` khớp từng byte), `wp6SrsEarlyVectors` (mã chạy = v2, v1 giữ làm
  tham chiếu đóng băng trong `tests/helpers/srsEarlyReference.js`), `phase6bImportLimit` CX-WP11-01 c, `knowledge_v2` M2/M7.
- **Ý định là kiểm giãn khoảng / kẹp 3650 → chuyển sang lượt đúng hạn, giữ kỳ vọng cũ:** `knowledgeV13` RL1/KT4, `wp1_1Remediation`
  R02-1/R04-2/R04-3/R07-2, pgTAP 070 và 080, `wp1_1_concurrency` W4, `wp1_1_probes` C2.
- **Số migration / phiên bản DB 13 → 14, 0.3.2 → 0.3.3:** pgTAP 010, `phase6b_q2`, `knowledge_v2` M1, `remote_apply` R3, `wp1_1_probes`
  PROBE-A/PROBE-H, backend `wp1_2_ops` OPS4, `wp4`.
- **F02:** `timeAndLiveness` (test `cleanTime` viết lại theo quy tắc mới, giữ mọi ca từ chối), `wp6Summary` (dữ liệu đầu vào dùng TimeStats
  đầy đủ thay cho payload rút gọn — kỳ vọng không đổi).
- **Giao diện:** E2E `wp5Review` E1 (`#rv-early-rule` nêu ngưỡng 24 giờ, câu cũ không còn) và E3 (câu trên thẻ ôn sớm); `wp6Summary` E2
  (thẻ "Bắt đầu … · kết thúc … · mã phiên …") và E3 (lịch sử "bắt đầu … · kết thúc …").

### 6.4 WP6-F04 (theo dõi, không tắt test)
E10 không đổi. Ở regression cuối `91192da` E10 **đạt** (cả 6 tổ hợp sáng/tối × 280/400/600); lỗi `#sum-rest` không có boundingBox chưa tái
hiện. F04 vẫn ở trạng thái theo dõi trong `WP6_FINDING_REGISTRY.md`.

### 6.5 Chưa kiểm
- Không áp 0014 lên Supabase dev, không chạy G1, không đo trên Chrome cài đặt của người dùng hay STUDY4 thật.
- Gói xem trước dựng lại từ `91192da` (`wp6-demo/SHA256SUMS.txt`); tệp demo nhập lại trong Chromium bằng script tạm: 4 phiên, 9 mục,
  thẻ và lịch sử hiện "bắt đầu … · kết thúc …" (ảnh `wp6-demo/demo-import-400-light.png`) — không phải test tự động.
