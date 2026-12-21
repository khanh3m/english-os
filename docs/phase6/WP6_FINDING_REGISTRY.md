# Phase 6C / WP6 — Sổ đăng ký finding

> Trạng thái: **FIXED_LOCAL** (đã sửa + có test ở mức local, chờ QA độc lập — **không** phải CLOSED), **OPEN_PO** (chờ PO quyết định),
> **DEFERRED** (để work package sau), **ACCEPTED** (PO đã quyết định, đã làm theo), **ACCEPTED_LIMITATION** (hạn chế đã biết, ghi rõ).
> WP6 không đánh dấu CLOSED finding nào và không thay đổi trạng thái QA độc lập của WP5 / Phase 6B.

## Finding chuyển từ WP5 (theo quyết định PO 2026-12-21)

| ID | Mức | Quyết định PO | Việc đã làm trong WP6 | Trạng thái |
|---|---|---|---|---|
| WP5-F02 | Thấp | "Ôn sớm không giãn": ôn sớm vẫn ghi lượt, "Nhớ rồi" không tăng khoảng, trả lời sai được điều chỉnh để củng cố. Đánh giá ảnh hưởng + ADR + test vector trước; cần schema/migration thì báo PO riêng; không sửa riêng UI | Đánh giá ảnh hưởng, `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` (ĐỀ XUẤT; phương án A: suy ra "sớm" khi phát lại, ngưỡng 24 giờ tuyệt đối, **không đổi schema**), nguyên tắc chuyển phiên bản thuật toán, 9 vector + tham chiếu v2 (`wp6SrsEarlyVectors`, 3 test). **Mã đang chạy vẫn là v1.** Kích hoạt cần đổi `eos.srs_replay` (0011 đã ghim checksum) → migration tiến 0014 đi cùng G1 | **OPEN_PO** — chờ PO duyệt ADR-0007 và migration 0014 (riêng) |
| WP5-F07 | Thông tin | Chuyển `GET /v1/knowledge/progress` và `/due` sang WP8 | Cập nhật `PHASE6_IMPLEMENTATION_PLAN.md` (bảng WP + ghi chú tiến độ); `WP5_FINDING_REGISTRY.md` ghi quyết định | **ACCEPTED** (thực hiện ở WP8) |
| — | — | Tab Ôn tập giữa Kho và Dữ liệu; gộp Tiến độ vào tab Ôn tập | Đã như vậy từ WP5; ghi nhận | ACCEPTED |

## Finding mới của WP6

| ID | Mức | Mô tả | Bằng chứng | Xử lý | Trạng thái |
|---|---|---|---|---|---|
| WP6-F01 | Thông tin | Prototype WP-UX V2 gọi tab đầu là "Bây giờ"; extension thật là "Hiện tại" | `sidepanel.html`, `sidepanel.js` | Giữ tên thật "Hiện tại"; tài liệu WP6 dùng tên thật. PO có thể đổi tên ở WP sau nếu muốn | ACCEPTED_LIMITATION |
| WP6-F02 | Thấp (có từ trước WP6) | `SessionTracker` lưu nguyên khối `time` trong payload `PAGE_LEFT`; nếu khối này thiếu trường bắt buộc của `TimeStats`, bản xuất JSON chứa phiên đó **không nhập lại được** (`schema_invalid`). Content script thật luôn gửi đủ trường nên chưa thấy ảnh hưởng tới luồng thật; lộ ra khi viết công cụ demo với payload rút gọn | Nhập tệp demo bản đầu → `schema_invalid` ở `/data/sessions/*/instances/*/time`; sửa công cụ demo (đủ trường) → nhập được | Không sửa trong WP6 (ngoài phạm vi, chạm luồng thu thập). Đề xuất: kiểm/chuẩn hoá `TimeStats` khi ingest, hoặc từ chối payload thiếu trường, kèm test | DEFERRED |
| WP6-F03 | Thấp (UX) | Dòng lịch sử hiển thị giờ **kết thúc**, dòng meta trong thẻ hiển thị giờ **bắt đầu** của cùng phiên → có thể gây khó hiểu | Ảnh `docs/phase6/wp6-demo/demo-import-400-light.png` (07:19 trong lịch sử, 06:54 trong thẻ) | Chưa đổi. Đề xuất: ghi rõ "bắt đầu 06:54 · kết thúc 07:19" trong thẻ, hoặc dùng cùng một mốc. Cần PO chọn | OPEN_PO |
| WP6-F04 | Thông tin | E2E E10 một lần báo `#sum-rest` không có boundingBox (dark/600); không tái hiện ở các lần chạy sau, kể cả regression cuối | `WP6_TEST_REPORT.md` §4 | Theo dõi; nếu QA tái hiện → điều tra vẽ lại do `load()` định kỳ | ACCEPTED_LIMITATION |

## Lỗi nghiêm trọng (mất dữ liệu / bảo mật / kiến trúc)
Không phát hiện trong WP6. WP6 không thêm store, schema, migration, endpoint hay quyền thu thập; không gửi dữ liệu ra ngoài.
