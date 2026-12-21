# Phase 6C / WP6 — Sổ đăng ký finding

> Trạng thái: **FIXED_LOCAL** (đã sửa + có test ở mức local, chờ QA độc lập — **không** phải CLOSED), **OPEN_PO** (chờ PO quyết định),
> **DEFERRED** (để work package sau), **ACCEPTED** (PO đã quyết định, đã làm theo), **ACCEPTED_LIMITATION** (hạn chế đã biết, ghi rõ).
> WP6 không đánh dấu CLOSED finding nào và không thay đổi trạng thái QA độc lập của WP5 / Phase 6B.

## Finding chuyển từ WP5 (theo quyết định PO 2026-12-21)

| ID | Mức | Quyết định PO | Việc đã làm trong WP6 | Trạng thái |
|---|---|---|---|---|
| WP5-F02 | Thấp | "Ôn sớm không giãn". **PO 2026-12-21 duyệt ADR-0007 phương án A**: ngưỡng 24 giờ (giải thích rõ trên UI), migration tiến 0014 ở local, không đổi schema client, không sửa checksum 0011–0013, bảo toàn nhật ký, G1 = 0011–0014 | `ReviewLog` v2 (`SRS_ALGORITHM_VERSION` 2) + migration 0014 `20261221000200_srs_v2_early_review.sql` (DB 0.3.3) + vector dùng chung JS ↔ SQL (`wp6SrsEarlyVectors` 3, `srs_v2.test.js` 4, pgTAP `110` 14, `srsOnTime`) + diễn tập 10 → 14 + câu giải thích trên tab Ôn tập; schema client giữ 1.3.0; nhật ký ôn giữ nguyên từng byte khi nâng 13 → 14 | **FIXED_LOCAL** — chờ QA độc lập; áp 0014 lên dev chỉ trong G1 (cần PO duyệt thực thi riêng) |
| WP5-F07 | Thông tin | Chuyển `GET /v1/knowledge/progress` và `/due` sang WP8 | Cập nhật `PHASE6_IMPLEMENTATION_PLAN.md` (bảng WP + ghi chú tiến độ); `WP5_FINDING_REGISTRY.md` ghi quyết định | **ACCEPTED** (thực hiện ở WP8) |
| — | — | Tab Ôn tập giữa Kho và Dữ liệu; gộp Tiến độ vào tab Ôn tập | Đã như vậy từ WP5; ghi nhận | ACCEPTED |

## Finding mới của WP6

| ID | Mức | Mô tả | Bằng chứng | Xử lý | Trạng thái |
|---|---|---|---|---|---|
| WP6-F01 | Thông tin | Prototype WP-UX V2 gọi tab đầu là "Bây giờ"; extension thật là "Hiện tại" | `sidepanel.html`, `sidepanel.js` | **PO 2026-12-21: giữ tên "Hiện tại".** Không đổi mã; tài liệu dùng tên thật | **ACCEPTED** |
| WP6-F02 | Thấp (có từ trước WP6) | `SessionTracker` lưu nguyên khối `time` trong payload `PAGE_LEFT`; nếu khối này thiếu trường bắt buộc của `TimeStats`, bản xuất JSON chứa phiên đó **không nhập lại được** (`schema_invalid`) | Nhập tệp demo bản đầu → `schema_invalid` ở `/data/sessions/*/instances/*/time`. Test tái hiện `wp6TimeStatsF02.test.js` F02-1 (điều kiện tái hiện: bundle chứa khối rút gọn bị DATA_SCHEMA từ chối) | **PO 2026-12-21: sửa, không suy diễn dữ liệu thiếu.** `TimeAccumulator.normalize` dùng chung: ingest — khối thiếu trường bị từ chối, giữ snapshot hợp lệ gần nhất (hoặc null), không điền 0; xuất — khối hỏng đã lưu → `null` + `counts.timeBlocksOmitted`, không sửa IndexedDB; nhập — tệp xuất cũ được chuẩn hoá như trên (null + đếm), lỗi lược đồ khác vẫn bị từ chối; khối hợp lệ đi qua xuất → nhập không đổi một giá trị. 4 test mới + sửa input rút gọn trong test WP6 cũ thành TimeStats đầy đủ | **FIXED_LOCAL** |
| WP6-F03 | Thấp (UX) | Dòng lịch sử hiển thị giờ **kết thúc**, dòng meta trong thẻ hiển thị giờ **bắt đầu** của cùng phiên → có thể gây khó hiểu | Ảnh `docs/phase6/wp6-demo/demo-import-400-light.png` (07:19 trong lịch sử, 06:54 trong thẻ) | **PO 2026-12-21: hiển thị rõ cả giờ bắt đầu và kết thúc.** Thẻ: "Bắt đầu 06:54 21/12 · kết thúc 07:19 · mã phiên …" (`#sum-span`; khác ngày thì ghi cả ngày kết thúc; phiên đang học: "kết thúc đang học", không bịa giờ). Lịch sử dùng cùng cách ghi. E2E E3 kiểm cả thẻ và lịch sử | **FIXED_LOCAL** |
| WP6-F04 | Thông tin | E2E E10 một lần báo `#sum-rest` không có boundingBox (dark/600); không tái hiện ở các lần chạy sau | `WP6_TEST_REPORT.md` §4 | **PO 2026-12-21: tiếp tục theo dõi, không vô hiệu hoá test.** Test giữ nguyên, không skip, không nới assertion; ghi kết quả mỗi lần regression (`WP6_TEST_REPORT.md` §SRS v2) | ACCEPTED_LIMITATION (theo dõi) |

## Lỗi nghiêm trọng (mất dữ liệu / bảo mật / kiến trúc)
Không phát hiện trong WP6. WP6 không thêm store, schema client, endpoint hay quyền thu thập; không gửi dữ liệu ra ngoài. Migration
duy nhất là 0014 (SRS v2, theo PO duyệt ADR-0007) — chỉ local, không thêm bảng/cột, không đổi nhật ký ôn.
