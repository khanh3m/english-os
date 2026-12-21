# Phase 6C / WP5 — Sổ đăng ký finding

> Trạng thái dùng trong sổ này: **FIXED_LOCAL** (đã sửa + có test ở mức local, chờ QA độc lập — **không** phải CLOSED),
> **OPEN_PO** (chờ PO quyết định), **DEFERRED** (để work package sau), **ACCEPTED_LIMITATION** (hạn chế đã biết, ghi rõ).
> WP5 không đánh dấu CLOSED bất kỳ finding nào; không thay đổi trạng thái nghiệm thu của Phase 6B
> (`PHASE6B_FINDING_CLOSURE_MATRIX.md` giữ nguyên).

## Finding mới của WP5

| ID | Mức | Mô tả | Bằng chứng | Xử lý | Trạng thái |
|---|---|---|---|---|---|
| WP5-F01 | Trung bình | Lượt ôn do **chính thiết bị** ghi (chưa có `effectiveAt`) khi kéo về chỉ được đánh dấu "đã đồng bộ", không nhận `effectiveAt`/`clockSkew` máy chủ gán. Thiết bị có đồng hồ nhanh > 5 phút giữ thời điểm tương lai → thứ tự phát lại và lịch ôn khác thiết bị khác (dù máy chủ đã kẹp). Có từ WP4, lộ ra khi WP5 tính lịch theo ngày | Backend EXT13 thất bại trước bản sửa ("bản có effectiveAt của máy chủ thắng trên cả hai máy"), đạt sau bản sửa | `cloudSync._applyPulledReviewLog`: nếu nội dung trùng (`ReviewLog.sameContent`) và bản trên máy chưa có `effectiveAt` → ghi `effectiveAt`/`clockSkew` của máy chủ, phát lại SRS. Khác nội dung → không đụng. Commit `4ec117c` | FIXED_LOCAL |
| WP5-F02 | Thấp | Ôn sớm "Nhớ rồi" vẫn nhân khoảng ôn như ôn đúng hạn (thuật toán WP1 không biết lượt nào là ôn sớm) → mục ôn sớm nhiều lần có thể giãn lịch nhanh hơn mong muốn | Unit E7 (ôn sớm vào hàng đợi), phân tích `ReviewLog.step` | Không đổi thuật toán (brief cấm). Phương án cho PO: (a) giữ nguyên; (b) ôn sớm chỉ ghi nhận, không tăng khoảng (cần ADR + phiên bản thuật toán, phát lại trên mọi thiết bị); (c) giới hạn số lần ôn sớm/ngày ở giao diện | **FIXED_LOCAL** — PO 2026-12-21 chọn "Ôn sớm không giãn", rồi duyệt `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` phương án A: SRS v2 trong `ReviewLog` + migration 0014 (local, DB 0.3.3); áp lên dev chỉ trong G1 = 0011–0014 (chờ PO duyệt thực thi). Chi tiết `WP6_FINDING_REGISTRY.md` |
| WP5-F03 | Thấp | Nhật ký ôn (schema 1.3.0 đã chốt) không lưu **chế độ** ôn hay cờ **ôn sớm** → tiến độ không tách được ôn sớm / đúng hạn theo lịch sử | `ReviewLog.ENTRY_KEYS` | Thêm trường cần schema 1.4 + migration → ngoài WP5; giao diện ghi rõ ôn sớm trong phiên | DEFERRED |
| WP5-F04 | Thấp | Mục "Đánh dấu đã thuộc" thủ công (WP3, `status_set mastered`) không bao giờ vào nhóm đến hạn — chỉ có thể ôn bằng "Ôn sớm" | Unit E2 | Đúng ngữ nghĩa WP3 (người dùng tuyên bố đã thuộc); ghi nhận để PO xác nhận | ACCEPTED_LIMITATION |
| WP5-F05 | Thấp | "Điền từ" chỉ có thẻ khi mục có câu ví dụ do người dùng viết chứa đúng thuật ngữ → kho nhiều mục không có ví dụ sẽ ít thẻ điền từ | Unit E8 | Theo yêu cầu "không bịa"; Lưu nhanh đã có ô "Ví dụ của bạn" | ACCEPTED_LIMITATION |
| WP5-F06 | Thấp | Ranh giới "hôm nay" theo múi giờ máy; người dùng đổi múi giờ giữa chừng có thể thấy mục chuyển nhóm ±1 ngày | Unit E1 (DST, 29/02) | Không có cấu hình múi giờ; cùng tính chất BL-07 | ACCEPTED_LIMITATION |
| WP5-F07 | Thông tin | `PHASE6_IMPLEMENTATION_PLAN.md` gán `GET /v1/knowledge/progress` và `/due` cho WP5; chưa làm | — | Cần backend 0.2.x + G2; trang web chỉ đọc tiến độ thuộc WP8. Đề nghị PO chuyển hai endpoint sang WP8 | ACCEPTED — PO 2026-12-21 đồng ý chuyển sang WP8; đã cập nhật `PHASE6_IMPLEMENTATION_PLAN.md` |
| WP5-F08 | Thấp | Đồng bộ nhật ký ôn đa thiết bị mới kiểm trên **stack local** (EXT8–EXT13), chưa trên dự án dev cloud | Backend 82/82 local | Cần G1 + G2 (+ G3 cho dữ liệu tổng hợp trên dev) — WP7 | DEFERRED |
| WP5-F09 | Thấp | Phiên ôn đang dở chỉ lưu trên thiết bị (`chrome.storage.local`), không đồng bộ; hết hạn khi sang ngày hoặc sau 12 giờ | E2E E3 | Cố ý (không đưa trạng thái giao diện lên máy chủ); các lượt đã chấm luôn được giữ | ACCEPTED_LIMITATION |
| WP5-F10 | Thấp | Chưa có phím tắt mở nhanh tab Ôn (không gán Alt+Shift+L) | — | Theo brief: chỉ gán sau khi kiểm xung đột trên máy thật (cùng BL-04) | DEFERRED |
| WP5-F11 | Thấp | Mục `testData` (dữ liệu kiểm thử) bị loại khỏi ôn và tiến độ — người dùng không ôn được các mục này | Unit E4 | Đúng nguyên tắc tách dữ liệu tổng hợp/thật; nếu muốn ôn, gỡ cờ ở Kho | ACCEPTED_LIMITATION |
| WP5-F12 | Thông tin | Test `sidepanelTabs.e2e` được **mở rộng có chủ ý** cho tab thứ 5 `review` (thêm vào `VIEWS`, `MARKERS`, thứ tự chuyển tab); không nới assertion nào | Diff commit `b08bcb6` | — | Ghi nhận |
| WP5-F13 | Thấp | "Nghe và đoán từ" vẫn là concept (nút vô hiệu) | E2E E1 | Theo brief: không AI voice, không TTS trả phí | DEFERRED |
| WP5-F14 | Thấp | Ảnh `lac-copilot/docs/screenshots/tabs/*` (test chuyển tab) chưa cập nhật thanh 5 tab — theo quy ước được khôi phục bằng `git checkout` sau mỗi lần chạy | — | Ảnh thật của WP5 nằm ở `docs/phase6/wp5/`; cập nhật bộ ảnh tab khi phát hành | DEFERRED |

## Backlog 6B liên quan WP5

| ID | Trạng thái sau WP5 | Ghi chú |
|---|---|---|
| BL-01 (axe hộp gộp / thẻ xoá theo nhóm) | Vẫn mở | WP5 quét axe toàn bộ tab Ôn (0 vi phạm), chưa quét `#k-merge` / `#kdel` |
| BL-07 (xoá theo ngày dùng nửa đêm giờ máy) | Vẫn mở | `reviewEngine.dayStart` đã có test DST/29-02 nhưng **không** dùng cho xoá theo ngày của WP4; chưa sửa để không mở rộng phạm vi |
| BL-08 (hạn mức privacy 5/giờ) | Vẫn mở | Không thuộc luồng ôn |
| BL-15 (mới, theo quyết định PO về Q1) | Mở | Khả năng phục hồi bản sửa chưa đồng bộ khi bia mộ thắng — ghi vào `PHASE6B_BACKLOG.md`, **không** làm trong WP5 |

## Lỗi nghiêm trọng (mất dữ liệu / bảo mật / kiến trúc)

Không phát hiện lỗi nghiêm trọng. WP5-F01 (mức Trung bình) gây lệch lịch ôn giữa thiết bị, **không** mất hay sai lệch nhật ký ôn (nội dung
lượt ôn và máy chủ luôn đúng); đã sửa ở mức local trong phạm vi WP5.8 vì đúng thiết kế đã duyệt (ADR-0006) và không cần migration.
