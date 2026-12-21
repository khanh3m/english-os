# Phase 6B — Backlog: finding mức Thấp và nợ kỹ thuật KHÔNG chặn triển khai

> Lập ở bước Integration & Final Stabilization (nhánh `feature/phase6b-integration`). Mỗi mục có **tiêu chí xử lý xong** đo được.
> "Không chặn" = không ảnh hưởng toàn vẹn dữ liệu, quyền riêng tư hay tương thích; không chặn G1/G2 khi PO duyệt.
> Nợ kỹ thuật TD-01…TD-12 của WP1.2 (`WP1_2_TECHNICAL_DEBT.md`) vẫn hiệu lực; bảng dưới chỉ thêm mục mới của 6B hoặc mục thay đổi trạng thái.
> Không mục nào ở đây được làm trong 6B Integration (không mở rộng sang WP5).

| ID | Nguồn | Mô tả | Mức | Vì sao không chặn | Tiêu chí xử lý xong | Thời điểm đề xuất |
|---|---|---|---|---|---|---|
| BL-01 | WP2 A2-3, WP4 §7 | axe-core chưa quét hộp trùng/hộp gộp (WP2) và thẻ "Kho kiến thức: xuất CSV & xoá theo nhóm" (WP4). Tab Kho (Lưu nhanh, chi tiết, lọc nâng cao) đã quét sáng + tối, 0 vi phạm (WP3-E6) | Thấp | Thành phần dùng cùng kiểu nút/nhãn đã đạt ở tab Kho; bố cục 280 px đã kiểm | E2E quét axe (WCAG 2.1 A/AA) `#k-merge`, thông báo trùng của Lưu nhanh/form, `#knowledge-data-card` khi `#kdel` mở — sáng và tối — **0 vi phạm**; test thất bại (không skip) nếu thiếu axe | WP5 hoặc đợt a11y kế tiếp |
| BL-02 | WP2 A2-4 | `classifyDuplicates` quét toàn kho mỗi lần lưu (O(n)); 20.000 mục ≈ 28 ms | Thấp | Dưới ngưỡng cảm nhận; giới hạn 20.000 mục/người dùng | Đo lại trên máy QA: 20.000 mục ≤ 50 ms (p95 của 20 lần). Nếu vượt: chỉ mục theo `normalizedKey` — cần đổi contract C-01 + PO duyệt | Trước khi nâng giới hạn kho |
| BL-03 | WP3 §4 | K2 — thời gian tìm một mục (trung vị ≤ 10 giây, 10 lần đo) chưa đo với người dùng | Thấp | Tiêu chí UX, không ảnh hưởng dữ liệu | Phiếu 10 lần đo do người dùng thực hiện, trung vị ≤ 10 s, ghi vào báo cáo WP | Phiên nghiệm thu UX có người dùng |
| BL-04 | WP3 §4, WPUX | K14 — phím tắt "Lưu nhanh" chưa kiểm trên Chrome thật; vì vậy không đặt `suggested_key` | Thấp | Lệnh vẫn gán tay được ở `chrome://extensions/shortcuts`; nút `＋ Lưu nhanh` luôn có | Điền `WPUX_SHORTCUT_TEST_SHEET.md` trên Windows + macOS (ít nhất 1 máy mỗi loại), chọn tổ hợp không xung đột, thêm `suggested_key` + E2E/manual ghi lại | WP7 (QA thiết bị thật) |
| BL-05 | WP4 §7, ma trận C6 | Chưa chạy **mã extension 0.3.1 thật** qua backend 0.2 (C6 mới kiểm ở tầng HTTP — W2) | Thấp–Trung bình | Backend 0.2 giữ nguyên hành vi 3 tham số cho client không gửi `clientSchema`; W2 kiểm hình dạng 1.2 | Test kiểu EXT3b nhưng đảo chiều: dựng mã extension 0.3.1 từ git (`v0.3.1`) chạy với eos-api 0.2.0 + DB 0013: đẩy/kéo/xoá như C2, không mất trường 1.3 | Trước G2 (deploy backend 0.2) — khuyến nghị làm trước khi xin duyệt G2 |
| BL-06 | Tích hợp 6B (Q2) | Backend 0.2 trên DB **thật** dừng ở 11/12 mới kiểm bằng giả lập `db_version` (W5) + phân tích tĩnh (backend 0.2 chỉ gọi hàm mới của 0013 qua route có `minDb` 0.3.2) | Thấp | DB thật ở 11/12 đã kiểm API của backend 0.1/0.2 ở tầng SQL (central-db Q2-2/Q2-3) | Test backend dựng gateway với DB riêng dừng ở 11 và ở 12 (cùng GoTrue), chạy lại các assertion của W5 + smoke | Trước G2 nếu G1 có khả năng dừng giữa chừng |
| BL-07 | WP4 §7 | Xoá theo khoảng ngày dùng nửa đêm **giờ máy**; người dùng đổi múi giờ giữa chừng có thể lệch ±1 ngày | Thấp | Xem trước số mục trước khi xoá; hộp xác nhận nêu khoảng ngày | Ghi chú múi giờ ngay dưới ô ngày + unit test ranh giới DST/múi giờ (UTC+7, UTC−5) cho `dayStart` | WP5 |
| BL-08 | WP4 §7 | Hạn mức `privacy` 5/giờ áp cho xoá theo bộ lọc và lệnh xoá > 10 mục: xoá nhiều đợt lớn trong một giờ sẽ chờ | Thấp | Lệnh bền, tự thử lại; không mất lệnh (W4b) | Thẻ đồng bộ hiển thị "N lệnh xoá đang chờ, thử lại lúc …"; PO quyết định có nâng hạn mức hay không | WP5 |
| BL-09 | Tích hợp 6B | Thông báo "N mục kiến thức đã được xoá trên máy này…" chỉ có số đếm, không có danh sách | Thấp | Đúng quyết định PO Q1 (không hỏi); dữ liệu đã xoá không khôi phục | (Nếu PO muốn) lưu cục bộ tối đa 50 tiêu đề gần nhất (không gửi máy chủ), hiển thị khi bấm "Xem"; xoá khi bấm "Đã hiểu" | Theo yêu cầu PO |
| BL-10 | Tích hợp 6B | Tên test `G1R-1` vẫn viết "diễn tập 0011" trong khi công cụ áp **mọi** migration sau migration thứ 10 (0011 + 0012 + 0013) và kiểm `db_version` 0.3.2 | Thấp | Hành vi đúng; Q2-2 kiểm từng bước | Đổi tên test + assert danh sách 3 version được áp trong `out.checks` | Lần sửa central-db kế tiếp |
| BL-11 | Codex WP1.2 (f3cf7d2) | 41 ca E2E/FE3 bị **BLOCKED** trong môi trường Codex (chờ service worker 15 s; `file://` bị chặn bởi chính sách trình duyệt) — không phải lỗi nghiệp vụ đã chứng minh | Thấp | Trong môi trường của nhánh tích hợp, toàn bộ E2E chạy và đạt (xem báo cáo test) | Codex chạy lại với Playwright 1.63.0 + Chromium khớp phiên bản, cho phép extension và `file://`; 0 BLOCKED | Nghiệm thu độc lập lần này |
| BL-12 | Codex WP1.2 (f3cf7d2) | 3 FAIL của harness IDA (P01-01, P02-01, P06-05) — Codex phân loại là khác biệt harness/mốc, không phải lỗi sản phẩm | Thấp | Cùng TD-08; có đối chứng riêng | Chạy probe IDA gốc với harness chuẩn hoá (TD-08); hoặc IDA xác nhận đóng | Nhóm IDA / Wave 3 |
| BL-13 | E2E `updateCompat` | Ca "cập nhật từ vX" tự skip nếu chạy ngoài kho git (không có commit cũ) | Thấp | Trong checkout git (môi trường nghiệm thu chuẩn) ca này chạy; lần chạy tích hợp: 0 skip | Ghi rõ trong `TESTING.md`; hoặc đóng gói sẵn bản cũ vào fixture để không phụ thuộc git | Đợt phát hành kế tiếp |
| BL-14 | Tích hợp 6B (rà tài liệu) | `central-db/package.json` vẫn ghi `"version": "0.3.0"` trong khi CHANGELOG/`db_meta.db_version` là 0.3.2 (lệch có từ WP1.2 — 0.3.1 cũng không nâng) | Thấp | Runner và công cụ G1 dùng `db_meta.db_version` + số migration, không đọc `package.json` | `package.json` (và lock) = 0.3.2 khớp CHANGELOG; thêm test so `package.json` với mục CHANGELOG mới nhất | Bước tích hợp chính thức (cùng lúc cập nhật CLAUDE.md) |

## Mục đã đóng ở bước tích hợp (không còn trong backlog)

| ID | Trước đây | Đóng bằng |
|---|---|---|
| WP2 A2-1 | Mục bị gộp còn trên máy chủ, thiết bị khác vẫn thấy cho tới khi có WP4 | Tích hợp WP2 × WP4: unit Q1-6, backend EXT12 |
| WP2 A2-2 | Form 7 loại cũ | WP3 (form dùng `C.KnowledgeTypes`) |
| Báo cáo trước | Kiểm axe bị skip khi thiếu `AXE_CORE` | `axe-core` devDependency ghim; WP3-E6 thất bại nếu thiếu (commit `f66781f`) |
| CX-WP11-01 | Nhập JSON vượt 10.000 lượt ôn/mục | Commit `72124c1` (xem `PHASE6B_FINDING_CLOSURE_MATRIX.md`) |
