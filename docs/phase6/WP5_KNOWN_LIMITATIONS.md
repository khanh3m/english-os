# Phase 6C / WP5 — Hạn chế đã biết

> Danh sách trung thực những gì WP5 **chưa** làm hoặc làm có giới hạn. Chi tiết finding: `WP5_FINDING_REGISTRY.md`.

## Phạm vi kiểm thử
1. **Chỉ local.** Mọi kiểm thử chạy trên máy cục bộ: extension trong Chromium/Playwright với trang STUDY4 **mock**; backend trên stack cục bộ
   (gateway + GoTrue + PostgreSQL); DB trên container local. **Không** có kiểm thử trên dự án Supabase dev, **không** có dữ liệu học thật.
2. **Đồng bộ đa thiết bị chưa nghiệm thu cloud.** Hai thiết bị được mô phỏng bằng hai bản extension trong Node với IndexedDB riêng
   (backend EXT8–EXT13). Không được hiểu là đồng bộ từ xa đã hoạt động; cần G1 + G2 (+ G3) và WP7.
3. **Chưa có QA độc lập.** Codex và Antigravity đã được PO tạm hoãn; WP5 chờ nghiệm thu độc lập.
4. **Chưa kiểm trên Chrome thật của người dùng** (chỉ Chromium của Playwright). Phím tắt toàn cục chưa gán.

## Chức năng
5. **"Nghe và đoán từ"** là concept (nút vô hiệu) — không giọng đọc, không TTS, không AI.
6. **Điền từ** chỉ có thẻ khi mục có câu ví dụ người dùng tự viết chứa đúng thuật ngữ (một lần) — không bịa câu.
7. **Sửa lỗi dạng chọn** cần hai ô tuỳ chọn mới "Câu sai / Câu đúng" trong form lỗi sai; mục cũ chỉ có mô tả + cách khắc phục dùng dạng
   **nhớ lại** (tự kiểm).
8. **Ghép từ** cần ≥ 2 cặp có thuật ngữ và nghĩa không trùng nhau sau chuẩn hoá; tối đa 4 cặp/lượt.
9. **Ôn sớm** dùng đúng thuật toán WP1: "Nhớ rồi" khi ôn sớm vẫn giãn khoảng ôn như ôn đúng hạn (WP5-F02, chờ PO).
10. **Nhật ký ôn không lưu chế độ / ôn sớm** (schema 1.3.0 đã chốt) — lịch sử không tách được hai loại (WP5-F03).
11. **Mục đánh dấu "đã thuộc" thủ công** không tự quay lại hàng đến hạn; ôn được qua "Ôn sớm" (WP5-F04).
12. **Mục dữ liệu kiểm thử (`testData`)** không vào ôn và không tính tiến độ.
13. **"Hôm nay"** theo múi giờ máy; đổi múi giờ có thể dịch nhóm ±1 ngày (WP5-F06).
14. **Phiên ôn dở** chỉ lưu trên thiết bị đó, hết hạn khi sang ngày hoặc sau 12 giờ; lượt đã chấm luôn được giữ.
15. **Tiến độ** chỉ có số đếm mô tả (không phần trăm, không quy đổi TOEIC); nhận xét xu hướng chỉ khi ≥ 3 tuần có lượt ôn và ≥ 20 lượt.
16. **Máy chủ chưa có API tiến độ / đến hạn** (`/v1/knowledge/progress`, `/due`); trang web V3.7 không có màn hình ôn (Q1: web chỉ đọc).

## Kỹ thuật / vận hành
17. Phiên bản extension vẫn **0.4.0 chưa phát hành**; gói cài kèm theo WP5 là **bản xem trước cho PO**, không phải bản phát hành.
18. Tệp demo `docs/phase6/wp5-demo/lac-wp5-demo-data.json` có ngày giờ **tương đối với lúc sinh**; để có đủ nhóm "quá hạn / hôm nay" khi demo
    vào ngày khác, chạy lại `node lac-copilot/tools/make-wp5-demo.js` trước khi nhập.
19. Ảnh bộ test chuyển tab (`lac-copilot/docs/screenshots/tabs/`) chưa cập nhật thanh 5 tab (quy ước khôi phục ảnh sau test); ảnh thật của
    WP5 ở `docs/phase6/wp5/`.
20. Backlog 6B **BL-01, BL-07, BL-08** vẫn mở; **BL-15** (phục hồi bản sửa chưa đồng bộ khi bia mộ thắng — Q1) chỉ được ghi vào backlog.
