# Phase 6C / WP6 — Bàn giao nghiệm thu (cho PO và QA độc lập)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **WP6 — Development Complete (Local) — Independent QA Pending.** Nhánh `feature/phase6c-wp6-session-summary`, checkpoint mã
> `91192da8e1562a9f1b02ad3a38c7d3e2d6dcee3b` (WP6 + SRS v2 theo ADR-0007 đã duyệt + WP6-F02/F03). Regression **1045/1045, 0 skip**.
> Dữ liệu tổng hợp, chỉ local. Migration 0014 chỉ ở local — **G1 chưa được phê duyệt thực thi, chưa áp lên Supabase.**
> (Checkpoint WP6 trước quyết định PO: `d3d5c5e`, 1023/1023.)

## 1. Cần nghiệm thu gì

| Hạng mục | Tài liệu | Ghi chú |
|---|---|---|
| Báo cáo | `WP6_REPORT.md` | Chức năng WP6.1–6.5, quyết định PO về WP5 |
| Kiểm thử | `WP6_TEST_REPORT.md` | Ma trận yêu cầu → test; §6 = SRS v2 + F02/F03/F04 (1045) |
| SRS v2 | `PHASE6C_SRS_V2_REPORT.md` | Quyết định PO → việc đã làm → bằng chứng |
| Hạn chế | `WP6_KNOWN_LIMITATIONS.md` | Đọc trước khi demo |
| Finding | `WP6_FINDING_REGISTRY.md` | WP5-F02 FIXED_LOCAL, WP5-F07 ACCEPTED, WP6-F01 ACCEPTED, F02/F03 FIXED_LOCAL, F04 theo dõi |
| ADR | `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` | "Ôn sớm không giãn" — **PO đã duyệt phương án A, kích hoạt ở local** (JS + migration 0014) |
| Migration | `central-db/supabase/migrations/20261221000200_srs_v2_early_review.sql` | 0014, SHA-256 `35bf7e93…c1b9`; 0011–0013 không đổi |
| Kế hoạch G1 | `WP1_G1_MIGRATION_PLAN.md` | Phạm vi 0011 + 0012 + 0013 + 0014, đích DB 0.3.3 |
| Ảnh thật | `docs/phase6/wp6/` (9 ảnh, Chromium + extension thật, dữ liệu tổng hợp) | sáng/tối × 280/400/600, thông báo, lịch sử, phiên rỗng; giờ bắt đầu + kết thúc |
| Ảnh WP5 | `docs/phase6/wp5/` | cập nhật: câu giải thích ngưỡng ôn sớm 24 giờ |
| Bằng chứng | `docs/phase6/wp6-evidence/` | log baseline + cuối WP6 + `srs2-final-*` (checkpoint `91192da`) |

HTML: **không có HTML mới**, V3.6 và V3.7 không đổi; demo WP6 ở **side panel của extension** (tab "Hiện tại").

## 2. Gói extension cho PO
- `docs/phase6/wp6-demo/lac-copilot-v0.4.0-wp5-wp6-preview-install.zip` — dựng lại bằng `npm run package` từ checkpoint `91192da`, gồm
  WP5 + WP6 + SRS v2 (JS) + F02/F03. Cài lên bản preview cũ: xoá bản cũ trước (bước 3 bên dưới).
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
3. Tab **Hiện tại** → **Tổng kết các phiên trước (4)** → mỗi dòng ghi "bắt đầu … · kết thúc …"; chọn "Đề DEMO tổng hợp 1 · Luyện đề":
   thẻ ghi "Bắt đầu HH:MM dd-MM · kết thúc HH:MM · mã phiên …", thời lượng ~25 phút, kết quả tự nhập (21 đúng · 6 sai · 3 bỏ qua / 30 câu), 6 mục theo nhóm, `address` hai nghĩa, 1 lỗi sai tự ghi,
   1 mục "Chờ bổ sung"; "Có thể ôn: 5 mục mới".
4. Bấm **Ôn ngay các mục này** → tab Ôn tập chỉ với mục của phiên; **Ôn toàn bộ kho** để bỏ lọc. Tab Ôn tập nêu quy tắc: lượt ôn sớm hơn
   hạn quá 24 giờ được ghi lại nhưng không làm giãn lịch ôn; còn dưới 24 giờ tới hạn được tính như ôn đúng hạn.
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
- Extension: 358 unit + 29 DOM + 77 E2E. Riêng WP6 / SRS v2:
  `node --test tests/unit/wp6Summary.test.js tests/unit/wp6SrsEarlyVectors.test.js tests/unit/wp6TimeStatsF02.test.js`
  và `node --test tests/e2e/wp6Summary.e2e.test.js tests/e2e/wp5Review.e2e.test.js`.
  Sau E2E: `git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots docs/phase6/wp5 docs/phase6/wp6`.
- DB: 405 pgTAP + 86 Node (14 migration, đích 0.3.3). Riêng SRS v2: `supabase/tests/110_srs_v2.test.sql`, `tests/node/srs_v2.test.js`.
- Backend: 83 + edge smoke 7.
- Backend riêng WP6: `node --test --test-name-pattern EXT14 tests/extension.test.js` (cần stack cục bộ).
- DB cần container `supabase/postgres:17.12.0.006` (xem `CLAUDE.md`).

## 6. Quyết định PO cần đưa ra
Đã quyết (2026-12-21): ADR-0007 phương án A; WP6-F01 giữ "Hiện tại"; WP6-F02 sửa không suy diễn; WP6-F03 hiển thị bắt đầu + kết thúc;
WP6-F04 tiếp tục theo dõi. Còn lại:
1. **G1** — phê duyệt **riêng** việc thực thi 0011 + 0012 + 0013 + 0014 trên dự án dev theo `WP1_G1_MIGRATION_PLAN.md` (cần PAT mới quyền
   tối thiểu, thời hạn ngắn, thu hồi sau G1). Chưa có phê duyệt này; không có thao tác remote nào đã thực hiện.
2. Nghiệm thu WP6 + SRS v2 ở trạng thái "Development Complete (Local) — Independent QA Pending" (QA độc lập chạy lại §5).
3. WP tiếp theo (WP7/WP8 chưa bắt đầu).

## 7. Điều WP6 KHÔNG làm (để QA không tìm nhầm)
- Sau quyết định PO có **một** migration tiến 0014 (chỉ `srs_replay` v2 + `db_meta`), **chỉ local**; không bảng mới, không đổi backend `src`,
  không endpoint mới, không đổi schema client (1.3.0), không đồng bộ tổng kết/trạng thái thông báo.
- Thuật toán SRS đổi sang v2 (ADR-0007): chỉ ảnh hưởng lượt ôn sớm hơn hạn quá 24 giờ; nhật ký ôn không bị sửa. Không điểm năng lực,
  phần trăm, dự đoán, nhận xét điểm yếu.
- Không đổi content script / manifest / quyền; không thu thập thêm dữ liệu STUDY4; không popup trên trang STUDY4.
- Không thao tác cloud (không G1, không deploy), không AI, không đổi secrets, không merge, không đổi trạng thái QA độc lập. Không bắt đầu WP7/WP8.
