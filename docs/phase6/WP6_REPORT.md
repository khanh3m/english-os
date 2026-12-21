# Phase 6C / WP6 — Session Learning Summary · Báo cáo phát triển

> **Trạng thái: WP6 — Development Complete (Local) — Independent QA Pending.**
> Chỉ local, dữ liệu tổng hợp. Không đổi backend `src`, không đổi HTML V3.6/V3.7, không thao tác cloud,
> không AI, không mở rộng quyền thu thập dữ liệu STUDY4. Không bắt đầu WP7/WP8. QA Codex/Antigravity tiếp tục hoãn theo quyết định PO.
>
> **Cập nhật 2026-12-21 — sau quyết định PO:** ADR-0007 phương án A đã duyệt và kích hoạt ở local (SRS v2 trong JS + migration tiến 0014
> `20261221000200_srs_v2_early_review.sql`, DB 0.3.3, **chưa áp lên Supabase**); WP6-F02/F03 đã sửa; F01 giữ nguyên; F04 theo dõi.
> Checkpoint mới `91192da8e1562a9f1b02ad3a38c7d3e2d6dcee3b`, regression **1045/1045, 0 skip**. Chi tiết: `PHASE6C_SRS_V2_REPORT.md`,
> `WP6_TEST_REPORT.md` §6. Các mục bên dưới giữ nguyên mô tả WP6 tại `d3d5c5e`.

## 1. Nhánh, checkpoint, liên kết

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-wp6-session-summary` (tạo từ HEAD WP5 `490d0b6`) |
| Checkpoint mã (regression cuối chạy tại đây) | `d3d5c5e25c52ba6abf7d0e7fb2060e373bda9396` |
| Commit | `1ac10dd` engine + lọc ôn theo phiên + ADR-0007 · `40c7354` UI + E2E · `d3d5c5e` backend EXT14 · commit bàn giao (tài liệu, demo, gói) sau `d3d5c5e` |
| GitHub | https://github.com/khanh3m/english-os/tree/feature/phase6c-wp6-session-summary |
| Regression | **1023/1023, 0 skip** (baseline WP5: 990/990) — chi tiết `WP6_TEST_REPORT.md` |
| V3.6 | SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` — khớp, không đổi |
| V3.7 | `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5` — không đổi so với WP5 |

## 2. Pre-flight (trước khi sửa mã)

- Đọc lại: `CLAUDE.md`, `PHASE6_IMPLEMENTATION_PLAN.md`, PRD/UX (`UX_PROPOSAL`, WP-UX V2), `WP3`/`WP5_REPORT.md`,
  `sessionTracker.js` (mô hình phiên, `saveKnowledge` gắn `source.sessionId`), `reviewService.js`/`reviewEngine.js`.
- Xác minh V3.6 SHA-256 khớp; chạy regression baseline tại `490d0b6`: **990/990, 0 skip** (DB 391 pgTAP + 82 Node; extension
  335 unit + 29 DOM + 64 E2E; backend 82; edge 7). Log: `docs/phase6/wp6-evidence/baseline-*.txt`.

## 3. Quyết định PO về WP5 đã áp dụng

| Quyết định | Việc đã làm |
|---|---|
| WP5 chấp nhận ở "Development Complete (Local) — Independent QA Pending" | Ghi nhận; WP6 dựng trên HEAD WP5 |
| **WP5-F02: "Ôn sớm không giãn"** | **Không sửa mã đang chạy.** Đánh giá ảnh hưởng (schema, review log, phát lại SRS, `effectiveAt`, dữ liệu cũ, đa thiết bị) → `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` (ĐỀ XUẤT), nguyên tắc chuyển phiên bản thuật toán, 9 test vector + bản tham chiếu v2 chạy trong test. Kết luận: phải đổi cả JS **và** `eos.srs_replay` (đã ghim checksum trong 0011) → cần migration tiến mới (0014) đi cùng G1 → **báo PO duyệt riêng**. Không sửa riêng tầng UI |
| WP5-F07: chuyển `/v1/knowledge/progress`, `/due` sang WP8 | Cập nhật `PHASE6_IMPLEMENTATION_PLAN.md` (WP5 → WP8) |
| Tab Ôn tập giữa Kho và Dữ liệu; gộp Tiến độ vào Ôn tập | Đã như vậy từ WP5; ghi nhận là quyết định PO |

## 4. Chức năng đã hoàn thành

### WP6.1 — Summary Engine (`shared/sessionSummary.js`, `background/summaryService.js`)
- Tính **từ dữ liệu gốc mỗi lần mở** (phiên + kiến thức + nhật ký ôn trong IndexedDB); **không** lưu bản sao tổng kết, không store mới,
  không đổi schema/IndexedDB.
- Nội dung: tên đề (như STUDY4 hiển thị, đã có từ trước), mã phiên ngắn, loại phiên, trạng thái (đang làm / đã dừng / đã nộp bài),
  **thời lượng hợp lệ** = hợp các khoảng hiển thị hợp lệ (khoảng hỏng bị bỏ; không có khoảng nào → không hiện thời lượng, không ghi 0),
  số mục đã lưu trong phiên, đếm theo nhóm, số lỗi sai tự ghi (`errorPattern`), danh sách ≤ 20 mục (cùng thuật ngữ nhiều nghĩa → kèm nghĩa
  **đã lưu**), số mục ôn được (mới / đến hạn / ôn sớm / chờ bổ sung tách riêng), số câu đã đánh dấu (chỉ số đếm).
- **Kết quả** chỉ hiện khi hợp lệ **và** được phép: người dùng tự nhập, hoặc đã thu thập **và** công tắc thu thập kết quả đang bật; số
  phải là số nguyên ≥ 0 và đúng + sai + bỏ qua ≤ tổng — sai → không hiện (null), không bao giờ suy ra 0. Chỉ số đếm, **không** phần trăm,
  không điểm quy đổi.
- Một mục thuộc phiên khi: `source.sessionId` trùng, `reviewState = confirmed` (không bản nháp / bị từ chối), cờ `testData` khớp phiên.
  Mục đã xoá không còn trong store → tự biến mất. Phiên `testData` → không đề nghị ôn, không kết quả, không thông báo.
- Danh sách cụm cấm (`BANNED_PHRASES`: "điểm yếu", "yếu", "kém", "năng lực", "TOEIC", "band", "dự đoán", "chưa biết", "cần cải thiện",
  "thất bại", "lười", "%") áp cho mọi chữ LAC tự viết; test kiểm.

### WP6.2 — Thông báo nhẹ
- Chỉ **một chấm 8 px** trên tab "Hiện tại" (không animation, có nhãn cho trình đọc màn hình) + **một dòng** trong tab:
  "Phiên vừa rồi đã sẵn sàng để xem." với hai nút **Xem** / **Bỏ qua**. Không popup, không chạm trang STUDY4, không tự mở.
- Chỉ báo khi phiên **đã kết thúc**, không `testData`, và (đã nộp bài, hoặc có lưu mục, hoặc ≥ 60 giây) — phiên vụn không báo.
- Chống lặp: trạng thái `lac.sessionSummaryNotice` {since, acked[]} trong `chrome.storage.local`; Xem/Bỏ qua một lần là hết, bền qua tải lại
  và khởi động lại service worker; lần cài/mở đầu tiên không báo dồn lịch sử; phiên cũ hơn mốc không báo; trùng sự kiện nộp → một thông báo.
- Cần đồng ý theo dõi (`consentGiven`); có công tắc **"Báo khi có tổng kết phiên"** trong Cài đặt (mặc định bật; tắt → không chấm, vẫn
  xem lại được).

### WP6.3 — Ôn ngay
- Tái dùng `ReviewService` + `reviewEngine`: bộ lọc thêm khoá `sessionId` (chỉ khi là UUID hợp lệ; hình dạng bộ lọc WP5 giữ nguyên).
- Nút "Ôn ngay các mục này" / "Ôn sớm các mục này" (khi chưa có mục đến hạn) — **người dùng bấm mới bắt đầu**; chuyển sang tab Ôn tập
  với hộp "Chỉ mục đã lưu trong phiên: …" + nút "Ôn toàn bộ kho". Không đổi ownership, schema hay định dạng nhật ký ôn; không đưa
  testData / bản nháp / bị từ chối / đã xoá / chờ bổ sung vào ôn.

### WP6.4 — Lịch sử tổng kết
- Khối "Tổng kết các phiên trước" (thu gọn mặc định, `aria-expanded`) — 30 phiên gần nhất, **tính từ nguồn gốc**, không bản sao,
  không migration.

### WP6.5 — UI/UX
- Giữ nhận diện LAC/V3.6 và quy ước WP-UX V2; thẻ tổng kết dùng chữ mô tả ("Bạn đã lưu 6 mục trong phiên này"), dòng chân
  "LAC chỉ tóm tắt những gì bạn làm, không chấm điểm."; phiên rỗng: "Có điều gì bạn muốn nhớ từ bài này không?" + Lưu nhanh (không bịa mục).
- Nút **"Nghỉ thôi"** đóng tổng kết và hiện **nguyên văn** câu nhắc nghỉ V3.6; không bắt làm thêm nhiệm vụ, không phạt bỏ học.
- Sáng/tối, 280/400/600 px không tràn ngang, bàn phím (focus chuyển vào tiêu đề thẻ khi mở), reduced motion, axe WCAG 2.1 A/AA = 0 vi phạm.
- Ngoại tuyến: tổng kết vẫn mở (tính trên máy), có ghi chú.

## 5. Đồng bộ đa thiết bị (stack local)
- Backend **EXT14**: mã extension thật ↔ gateway cục bộ (GoTrue + eos-api + PostgreSQL). B xoá mục của phiên S → A tự xoá theo (C-12)
  → tổng kết S trên A tính lại còn 1 mục, không hồi sinh, không báo lại; kiến thức kéo về mang `sessionId` của phiên trên thiết bị khác
  → **không** sinh tổng kết (không dựng phiên từ kiến thức); lọc ôn theo phiên chỉ còn mục hợp lệ.
- Không nói rằng đồng bộ từ xa đã hoạt động: đây chỉ là stack cục bộ.

## 6. Quyết định kỹ thuật
| Quyết định | Lý do |
|---|---|
| Tính lại khi mở, không lưu tổng kết | Xoá/gộp/đồng bộ tự phản ánh; không thêm dữ liệu cá nhân; không cần migration |
| Trạng thái thông báo trong `chrome.storage.local`, không đồng bộ | Chỉ là trạng thái giao diện của thiết bị; không cần schema mới |
| Không dựng tổng kết từ kiến thức kéo về | Phiên (thời lượng, trạng thái) chỉ có trên thiết bị đã học; tránh tổng kết thiếu căn cứ |
| Lọc `sessionId` chỉ thêm khoá khi hợp lệ | Giữ nguyên hợp đồng bộ lọc WP5 (test WP5 không đổi) |
| Không động vào thuật toán SRS (WP5-F02) | Cần migration + G1 → PO duyệt riêng (ADR-0007) |

## 7. Điểm khác với PRD / prototype
- Prototype ghi tab "Bây giờ"; extension thật là **"Hiện tại"** — giữ tên thật (WP6-F01).
- Không có màn hình tổng kết riêng/popup: thẻ nằm trong tab Hiện tại theo yêu cầu "chỉ chấm nhỏ, mở khi người dùng muốn".

## 8. Ảnh hưởng phát hành / cổng
- Không thay đổi thứ tự phát hành (DB 0.3 → backend 0.2 → extension 0.4.0). WP6 không cần backend hay DB mới.
- PO đã duyệt ADR-0007: migration 0014 đã viết và kiểm ở local, gói G1 = 0011 + 0012 + 0013 + 0014 (`WP1_G1_MIGRATION_PLAN.md`).
  **Thực thi G1 trên Supabase chưa được phê duyệt và chưa làm.**

## 9. Chưa làm / ngoài phạm vi
- WP7, WP8 (gồm `/v1/knowledge/progress`, `/due`), thực thi G1, mọi thao tác cloud, AI.
- Xem `WP6_KNOWN_LIMITATIONS.md` và `WP6_FINDING_REGISTRY.md`.
