# Phase 6C / WP6 — Bàn giao nghiệm thu (cho PO và QA độc lập)

> **WP6 — Development Complete (Local) — Independent QA Pending.** Nhánh `feature/phase6c-wp6-session-summary`, checkpoint mã
> `d3d5c5e25c52ba6abf7d0e7fb2060e373bda9396`. Regression **1023/1023, 0 skip**. Dữ liệu tổng hợp, chỉ local.

## 1. Cần nghiệm thu gì

| Hạng mục | Tài liệu | Ghi chú |
|---|---|---|
| Báo cáo | `WP6_REPORT.md` | Chức năng WP6.1–6.5, quyết định PO về WP5 |
| Kiểm thử | `WP6_TEST_REPORT.md` | Ma trận yêu cầu → test |
| Hạn chế | `WP6_KNOWN_LIMITATIONS.md` | Đọc trước khi demo |
| Finding | `WP6_FINDING_REGISTRY.md` | WP5-F02 (OPEN_PO), WP5-F07 (ACCEPTED), WP6-F01…F04 |
| ADR | `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` | Đề xuất "Ôn sớm không giãn" — **chưa kích hoạt** |
| Ảnh thật | `docs/phase6/wp6/` (9 ảnh, Chromium + extension thật, dữ liệu tổng hợp) | sáng/tối × 280/400/600, thông báo, lịch sử, phiên rỗng |
| Bằng chứng | `docs/phase6/wp6-evidence/` | log baseline + cuối của DB/extension/backend/edge |

HTML: **không có HTML mới**, V3.6 và V3.7 không đổi; demo WP6 ở **side panel của extension** (tab "Hiện tại").

## 2. Gói extension cho PO
- `docs/phase6/wp6-demo/lac-copilot-v0.4.0-wp5-wp6-preview-install.zip` — dựng bằng `npm run package` từ checkpoint trên, gồm WP5 + WP6.
  SHA-256 trong `docs/phase6/wp6-demo/SHA256SUMS.txt`. **Không phải bản phát hành.**
- Dữ liệu demo: `docs/phase6/wp6-demo/lac-wp6-demo-data.json` (4 phiên, 9 mục, thẻ `demo-tong-hop`, ghi chú "[DEMO tổng hợp]",
  tên đề "Đề DEMO tổng hợp …"; không có nội dung STUDY4).

## 3. Cài extension (Chrome / Edge, chế độ nhà phát triển)
1. Giải nén zip vào một thư mục (vd. `LAC-WP6`).
2. Mở `chrome://extensions` (Edge: `edge://extensions`) → bật **Chế độ nhà phát triển**.
3. Nếu đang cài bản WP5 preview: **Xoá** bản đó trước (hoặc dùng hồ sơ trình duyệt riêng để thử) — tránh hai bản cùng chạy.
4. **Tải tiện ích đã giải nén** → chọn thư mục `lac-copilot-v0.4.0/extension`.
5. Mở side panel LAC → đồng ý theo dõi cục bộ (bước đầu).

## 4. Chạy demo local (dữ liệu tổng hợp)
1. (Khuyến nghị) sinh lại tệp demo theo giờ hiện tại — cần Node 22 và `npm ci` trong `lac-copilot`:
   ```bash
   cd lac-copilot && npm ci && node tools/make-wp6-demo.js
   ```
2. Side panel → tab **Dữ liệu** → **Nhập JSON** → chọn `lac-wp6-demo-data.json`.
3. Tab **Hiện tại** → **Tổng kết các phiên trước (4)** → chọn "Đề DEMO tổng hợp 1 · Luyện đề":
   thời lượng ~25 phút, kết quả tự nhập (21 đúng · 6 sai · 3 bỏ qua / 30 câu), 6 mục theo nhóm, `address` hai nghĩa, 1 lỗi sai tự ghi,
   1 mục "Chờ bổ sung"; "Có thể ôn: 5 mục mới".
4. Bấm **Ôn ngay các mục này** → tab Ôn tập chỉ với mục của phiên; **Ôn toàn bộ kho** để bỏ lọc.
5. Mở "Đề DEMO tổng hợp 3" (phiên ngắn, không lưu gì) → LAC hỏi nhẹ + nút Lưu nhanh, không bịa mục.
6. **Nghỉ thôi** → câu nhắc nghỉ nguyên văn V3.6.
7. Chấm thông báo: phiên nhập từ tệp **không** bật chấm (cố ý — không báo dồn lịch sử). Chấm chỉ xuất hiện khi một phiên kết thúc **sau**
   lần đầu mở side panel. Hình chấm + dòng thông báo có trong ảnh `docs/phase6/wp6/notice-400-light.png` (E2E, trang STUDY4 mock).
   Nếu PO tự mở một đề trên STUDY4 để xem chấm, đó là thao tác của PO — không thuộc kiểm thử tự động.
8. Cài đặt → **Báo khi có tổng kết phiên** để tắt/bật chấm.

## 5. Chạy lại kiểm thử (QA)
```bash
cd lac-copilot && npm ci && npm test
```
```bash
cd central-db && npm ci && npm test
```
```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```
- Extension: 354 unit + 29 DOM + 77 E2E. Riêng WP6: `node --test tests/unit/wp6Summary.test.js tests/unit/wp6SrsEarlyVectors.test.js`
  và `node --test tests/e2e/wp6Summary.e2e.test.js`. Sau E2E: `git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots docs/phase6/wp5`.
- Backend riêng WP6: `node --test --test-name-pattern EXT14 tests/extension.test.js` (cần stack cục bộ).
- DB cần container `supabase/postgres:17.12.0.006` (xem `CLAUDE.md`).

## 6. Quyết định PO cần đưa ra
1. **ADR-0007 (WP5-F02):** duyệt phương án A? Nếu duyệt → cho phép viết migration tiến 0014 (`create or replace eos.srs_replay` v2) và đưa vào
   gói G1 (0011 + 0012 + 0013 + 0014) — thao tác cloud vẫn cần phê duyệt G1 riêng.
2. **WP6-F03:** cách hiển thị giờ trong thẻ tổng kết (bắt đầu + kết thúc, hay một mốc).
3. **WP6-F02:** cho phép xử lý ở WP sau (chuẩn hoá `TimeStats` khi ingest)?
4. Nghiệm thu WP6 ở trạng thái "Development Complete (Local) — Independent QA Pending", và WP tiếp theo (WP7/WP8 chưa bắt đầu).

## 7. Điều WP6 KHÔNG làm (để QA không tìm nhầm)
- Không migration, không đổi DB/backend `src`, không endpoint mới, không đồng bộ tổng kết/trạng thái thông báo.
- Không đổi thuật toán SRS (ADR-0007 chỉ đề xuất). Không điểm năng lực, phần trăm, dự đoán, nhận xét điểm yếu.
- Không đổi content script / manifest / quyền; không thu thập thêm dữ liệu STUDY4; không popup trên trang STUDY4.
- Không thao tác cloud, không AI, không đổi secrets, không merge, không đổi trạng thái QA độc lập. Không bắt đầu WP7/WP8.
