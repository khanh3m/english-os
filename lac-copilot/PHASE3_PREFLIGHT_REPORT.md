# PHASE 3 — Báo cáo kiểm tra trước (Pre-flight) cho Phase 2.1 / v0.1.1

Ngày: 16/12/2026 · Người thực hiện: Claude Code (phiên cloud) · Mục đích: xác minh lại Phase 2.1 **bằng chạy thật**, không dựa vào báo cáo cũ.

> Môi trường: A = Unit/Mock DOM (Node), B = Chromium thật + trang STUDY4 **giả lập**. **C = STUDY4 thật: không thực hiện** (proxy mạng chặn study4.com; không dùng tài khoản thật).

## 1. Trạng thái repository

| Kiểm tra | Kết quả |
|---|---|
| Remote `origin` | `https://github.com/khanh3m/english-os` |
| Nhánh hiện tại | `claude/zen-darwin-ww7sa7` |
| Commit Phase 2.1 mới nhất | `3d5ebdc4ddfe110845cbd865f21fbbe791e456b9` ("move Phiên gần đây card to Data tab") |
| Đồng bộ với GitHub | `HEAD` = `origin/claude/zen-darwin-ww7sa7` = `3d5ebdc` ✅ |
| Working tree | sạch (0 thay đổi chưa commit) ✅ |
| `origin/main` | `70e9cb8` (Phase 1). PR khanh3m/english-os#1 (Phase 2 + 2.1) **chưa merge** → Phase 3 phải tách nhánh từ `3d5ebdc`, **không** từ `main` |
| `CLAUDE.md` | **Không tồn tại** trong repository (đã tìm toàn repo). Không có quy ước bổ sung nào cần tuân theo |
| Tài liệu đã đọc | README, ARCHITECTURE, DATA_SCHEMA.json, TEST_REPORT, KNOWN_LIMITATIONS, ACCEPTANCE_FIX_REPORT, CHANGELOG, TESTING; Phase 1: LAC_COPILOT_ARCHITECTURE, STUDY4_DOM_REPORT, STUDY4_EVENT_MAP, STUDY4_FEASIBILITY_REPORT, STUDY4_SELECTOR_MAP.json |

## 2. Baseline

`english-os-v3.6-animated-lac.html` — SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` ✅ khớp (đo lúc bắt đầu Phase 3).

## 3. Chạy lại toàn bộ test hiện có (Node v22.23.5, Playwright 1.63.0, Chromium headless)

| Bộ | Tổng | Đạt | Fail | Bỏ qua | Thời gian |
|---|---:|---:|---:|---:|---:|
| Unit (`tests/unit`) | 112 | 112 | 0 | 0 | 1,5 giây |
| Mock DOM (`tests/dom`) | 20 | 20 | 0 | 0 | 17,7 giây |
| E2E (`tests/e2e`) | 26 | 26 | 0 | 0 | 88 giây |

Ngoài ra chạy lại script tái hiện độc lập của Phase 2.1 (`repro.js`, không thuộc bộ test) trên mã hiện tại: kết quả **giống hệt** lần đo sau khi sửa của Phase 2.1.

## 4. Xác minh 12 hạng mục

| # | Hạng mục | Cách xác minh trong pre-flight | Kết quả |
|---|---|---|---|
| 1 | Ghép nhầm kết quả | 11 unit `resultMatching` + E2E hủy nộp/kết quả cũ + `repro.js` (intent canceled → `candidate`/`low`, phiên vẫn ACTIVE) | ✅ Đã giải quyết |
| 2 | Kiểm tra JSON Import khi chạy | 12 unit `importValidation` (gồm đối chiếu Ajv 400 biến thể) + E2E nhập qua side panel + `repro.js` (`sessions:"x"` bị từ chối) | ✅ |
| 3 | Bàn giao đủ source test | Gói `lac-copilot-v0.1.1-source.zip` đã được giải nén vào thư mục trống → `npm ci` → `npm test` đạt toàn bộ (lần cuối ở commit `3d5ebdc`) | ✅ |
| 4 | Thời gian chồng lấn | 10 unit `timeAndLiveness` + E2E hai tab (tổng = không trùng lặp + song song) | ✅ |
| 5 | Phát hiện phiên mất tín hiệu | unit + mock DOM (quét khi mở Side Panel) + `repro.js` (STALE → INTERRUPTED, `endedAt = lastSeenAt`) | ✅ |
| 6 | Xoá dữ liệu / Outbox race | 5 mock DOM `clearData` + E2E xoá khi trang đang mở | ✅ |
| 7 | Hover độc lập nút mascot | 2 E2E `mascotControls` (chuột/Tab thật) | ✅ — **thiếu** `prefers-reduced-motion` (yêu cầu mới của Phase 3, P3) |
| 8 | Chuyển tab Side Panel | 10 E2E `sidepanelTabs` (computed display/visibility, Light/Dark × 320/360/400/600) | ✅ |
| 9 | Mascot che nội dung | E2E cũ (3 kích thước, trang làm bài) ✅. **Probe mới** trên 4 loại trang × 5 chiều rộng (1366/966/800/600/420): trang làm bài + kết quả không che gì; **trang chữa đề ≤ 966 px: mascot (dạng mờ) chồng lên vùng câu hỏi** | ⚠️ **Lỗi P2 mới phát hiện** → sửa trong Phase 3 |
| 10 | Side Panel responsive | E2E 320–600 ✅. **Probe mới 280 px và 480 px**, Light/Dark, 4 tab: không tràn ngang, không phần tử nào bị cắt | ✅ (thêm 280/480 vào E2E ở Phase 3) |
| 11 | Đồng bộ GitHub | `HEAD` = `origin/claude/zen-darwin-ww7sa7` | ✅ |
| 12 | Toàn vẹn baseline | SHA-256 khớp | ✅ |

**Phát hiện thêm (tích cực, môi trường B):** bấm mascot bằng cú bấm thật trong Chromium headless làm `chrome.sidePanel.open()` **thành công**: `chrome.runtime.getContexts()` trả về một context `SIDE_PANEL` của `sidepanel.html`, và không ghi lỗi `sidePanel.open`. Đây là Chromium của Playwright, **chưa** phải Chrome bản phát hành, nên vẫn cần người dùng kiểm tra thực tế.

## 5. Lỗi phát hiện trong pre-flight

| Mức | Lỗi | Quyết định |
|---|---|---|
| P0 | Không có | — |
| P1 | Không có | — |
| P2 | Trang chữa đề, cửa sổ ≤ 966 px: không còn vị trí an toàn nên mascot chuyển dạng mờ nhưng vẫn **nằm trên** vùng câu hỏi và vẫn nhận click (có thể chặn thao tác trên nội dung bên dưới) | Sửa trong Phase 3 (mục 9 brief: thu nhỏ/tạm ẩn theo quy tắc) |
| P3 | Nút điều khiển mascot chưa tôn trọng `prefers-reduced-motion` | Sửa trong Phase 3 |

**Kết luận pre-flight:** không có P0/P1 → được phép bắt đầu Phase 3 từ commit `3d5ebdc`.
