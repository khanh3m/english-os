# Phase 6C / WP5 — Bàn giao nghiệm thu (cho PO và QA độc lập)

> **Trạng thái: WP5 — Development Complete (Local) — Independent QA Pending.**
> Phase 6B giữ nguyên trạng thái "Development Complete — Independent QA Pending" (không thay đổi). G1/G2/G3/G4 **chưa** được duyệt và
> **không** được thực hiện trong WP5. Sau WP5: **dừng**, chờ PO trước khi chuyển WP6.

## 1. Cần nghiệm thu gì

| Hạng mục | Tài liệu | Cách kiểm |
|---|---|---|
| Chức năng WP5.1–5.8 | `WP5_REPORT.md` §3 | Demo §4 + test §5 |
| Kết quả test | `WP5_TEST_REPORT.md` | Chạy lại §5 trên checkpoint `24061cf` |
| Finding mới | `WP5_FINDING_REGISTRY.md` | Xác nhận WP5-F01 (FIXED_LOCAL); quyết WP5-F02, WP5-F07 |
| Hạn chế | `WP5_KNOWN_LIMITATIONS.md` | Đọc trước khi demo |

- Nhánh `feature/phase6c-wp5-smart-review`; checkpoint mã + test **`24061cf3a023486454ecf47080006e0ab220a9aa`**.
- GitHub: https://github.com/khanh3m/english-os/tree/feature/phase6c-wp5-smart-review
- V3.6 không đổi (SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`). **HTML V3.7 không đổi** (web chỉ đọc) →
  không có HTML mới; demo WP5 ở **side panel của extension**.

## 2. Gói extension cho PO

- Bản xem trước: `docs/phase6/wp5-demo/lac-copilot-v0.4.0-wp5-preview-install.zip` (dựng bằng `npm run package` từ checkpoint trên; SHA-256
  ghi trong `docs/phase6/wp5-demo/SHA256SUMS.txt`). **Không phải bản phát hành** — phiên bản 0.4.0 chỉ phát hành sau DB 0.3 → backend 0.2.
- Bản cài này **không** cấu hình đồng bộ đám mây; mọi thứ lưu trong trình duyệt.

## 3. Cài extension (Chrome / Edge, chế độ nhà phát triển)

1. Giải nén `lac-copilot-v0.4.0-wp5-preview-install.zip` vào một thư mục (vd. `LAC-WP5`).
   Hoặc dùng thẳng mã nguồn: thư mục `lac-copilot/extension` trong nhánh trên.
2. Mở `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `lac-copilot-v0.4.0/extension` bên trong thư mục vừa
   giải nén (thư mục có `manifest.json`).
3. **Nên dùng một hồ sơ Chrome riêng để thử** nếu máy đang cài bản v0.3.1: hai bản cùng tồn tại sẽ có Extension ID khác nhau, dữ liệu tách biệt.
   Không gỡ bản v0.3.1 đang dùng thật.
4. Bấm biểu tượng LAC → mở **side panel**. Theo thiết kế, tab Ôn tập không phụ thuộc đồng ý theo dõi luyện đề (thông điệp ôn chỉ cần đến từ
   trang của extension) — E2E của WP5 chạy ở trạng thái đã đồng ý, chưa có ca riêng cho trạng thái chưa đồng ý. Đồng bộ đám mây để **tắt**.

## 4. Chạy demo local (dữ liệu tổng hợp)

1. (Khuyến nghị) sinh lại tệp demo theo ngày hôm nay — cần Node 22 và `npm ci` trong `lac-copilot`:
   ```bash
   cd lac-copilot && npm ci && node tools/make-wp5-demo.js
   ```
   Tệp ra: `docs/phase6/wp5-demo/lac-wp5-demo-data.json` (13 mục, mọi mục có thẻ `demo-tong-hop` và ghi chú "[DEMO tổng hợp]").
   Có sẵn một bản sinh ngày 21/12/2026 trong nhánh; dùng ngày khác vẫn nhập được nhưng số mục "quá hạn/hôm nay" sẽ khác.
2. Side panel → tab **Dữ liệu** → **Nhập JSON** → chọn tệp demo.
3. Tab **Ôn tập**:
   - Kiểm nhóm "Quá hạn / Đến hạn hôm nay / Mới / Cần củng cố / Đã vững"; thẻ "Nghe và đoán từ" ghi **Concept — chưa hoạt động** (nút vô hiệu).
   - **Flashcard**: Phím cách lật, 1/2/3 chấm; "Tạm dừng (đã lưu)" → đóng side panel → mở lại → "Tiếp tục".
   - **Điền từ**: gõ sai → xem đáp án và câu của bạn; Enter đi tiếp.
   - **Sửa lỗi sai**: "He go to work every day." — chọn sai → giải thích → "Thử lại".
   - **Ghép từ và nghĩa**: chọn từ rồi chọn nghĩa.
   - Xong phiên → tổng kết + câu nhắc nghỉ "Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!".
   - **Ôn sớm · +N**: thẻ ghi "Ôn sớm — thẻ này chưa đến hạn."
   - Thẻ **Tiến độ ôn tập**: số đếm, lịch 6 tuần, lịch 7 ngày tới, theo nhóm — không có phần trăm.
   - Nút ◐ (sáng/tối), thu hẹp side panel về ~280 px.
4. Thử ngoại tuyến: tắt mạng máy → tab Ôn tập vẫn ôn được và ghi "Đang ngoại tuyến — bạn vẫn ôn được…".
5. Dọn dẹp: tab Dữ liệu → **Xoá dữ liệu cục bộ** (xoá cả phiên ôn dở), hoặc gỡ extension thử.

## 5. Chạy lại kiểm thử (QA)

```bash
cd lac-copilot && npm ci && env -u AXE_CORE npm test
```
```bash
cd central-db && npm ci && npm test
```
```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```
- DB cần container `supabase/postgres:17.12.0.006` (xem `CLAUDE.md`); backend cần thêm image `postgres:17-alpine`.
- Sau E2E/backend: `git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots` (ảnh sinh lại). Ảnh WP5 ghi vào `docs/phase6/wp5/`.
- Test chính của WP5: `tests/unit/wp5Engine.test.js` (13), `wp5Service.test.js` (8), `wp5Adversarial.test.js` (7),
  `tests/e2e/wp5Review.e2e.test.js` (13), backend `EXT13` trong `backend/tests/extension.test.js`.

## 6. Quyết định PO cần đưa ra

1. **WP5-F02** — ôn sớm có được giãn khoảng ôn như ôn đúng hạn không (giữ / chỉ ghi nhận / giới hạn ở giao diện).
2. **WP5-F07** — chuyển `GET /v1/knowledge/progress` và `/due` sang WP8 (cần backend 0.2.x + G2).
3. Xác nhận vị trí tab "Ôn tập" (giữa Kho và Dữ liệu) và việc gộp "Tiến độ" vào tab này (khác prototype).
4. Có cho bắt đầu **WP6 — Session Learning Summary** không (đề xuất ở `WP5_REPORT.md` §9).

## 7. Điều WP5 KHÔNG làm (để QA không tìm nhầm)
Không migration remote; không deploy; không đổi secret; không G1–G4; không merge `main`; không sửa migration đã ghim checksum (không thêm
migration nào); không sửa nhánh Codex/Antigravity; không đổi baseline V3.6; không dùng AI/dịch vụ trả phí; không gửi nội dung học tập ra
bên thứ ba; không đọc cookie/mật khẩu/token; không thu thập câu hỏi/đáp án/transcript STUDY4; không tự nộp bài hay chọn đáp án.
