# Kế hoạch phát triển liên tục trong lúc chờ G1

Ngày 2026-12-26. Đây là đề xuất. **Không việc nào được bắt đầu khi PO chưa duyệt.** PO đã duyệt #2, #3, #4 (chỉ đặc tả), #5 ngày 2026-12-26 và bốn việc này đã xong; các việc khác vẫn chờ.

> **Cập nhật 2026-12-26:** B1 (runbook), B2 (WP7), hồ sơ G2, B5 (kế hoạch 0.4.0) và kế hoạch merge đã viết xong. Trạng thái mới nhất: [`G1_OPERATIONAL_READINESS_REPORT.md`](G1_OPERATIONAL_READINESS_REPORT.md). WP8c tạm giữ ở đặc tả. Phần dưới là kế hoạch ban đầu.

**Nguyên tắc.** Không sửa mã sản phẩm trên bản đang nghiệm thu. Việc ở nhóm A làm trên nhánh riêng tách từ `819adc6` và chỉ thêm test, công cụ đo hoặc tài liệu. Nếu QA yêu cầu sửa, bản sửa được ưu tiên trước mọi việc dưới đây.

Độ phức tạp: S dưới 1 ngày công, M 1–3, L trên 3 (ước lượng cho người, sai số lớn).

## 1. Top 10 đề xuất

| # | Việc | Nhóm | Giá trị | Phụ thuộc | Độ phức tạp |
|---|---|---|---|---|---|
| 1 | Bổ sung runbook G1 và bộ lệnh Windows (RB-01…RB-08) | B | G1 không dừng vì lỗi giả | QA đọc, D2 | S |
| 2 | Kế hoạch kiểm WP7: hai thiết bị, offline, trùng lặp | B | Chứng minh "mất, trùng, sống lại = 0" | D3 | M |
| 3 | Hồ sơ G2: deploy 0.2.0, kiểm sau deploy, quay lại bản cũ | B | Rút ngắn thời gian sau G1 | — | S |
| 4 | Đặc tả WP8c: gợi ý theo luật | B | Yêu cầu R9, mục cuối của 6C chạy được ở local | D4 | M |
| 5 | Đo local: khoá của 0017 và phát lại SRS với kho lớn | A | Có số thật cho R02, BL-16 | — | S |
| 6 | Quy trình phát hành 0.4.0 và phiếu kiểm Chrome thật | B | Bảo toàn dữ liệu khi nâng cấp | — | S |
| 7 | CI cho test nhanh | A | Phát hiện hồi quy ngay khi push | D6 | M |
| 8 | Test bổ sung: axe BL-01, múi giờ BL-07 | A | Đóng hai mục backlog | — | S |
| 9 | Kế hoạch đưa sản phẩm vào `main` | B | Một bản chuẩn duy nhất | D5 | S |
| 10 | Bản mô tả Phase 08 để PO duyệt | B | Biết phải làm gì tiếp | D4 | M |

Thứ tự theo đường găng của roadmap: phục vụ G1, rồi WP7 và G2, rồi WP8c, cuối cùng Phase 08.

## 2. Nhóm A — làm ngay ở local

| Việc | Mục tiêu | File | Rủi ro | Song song | Agent | Xong khi |
|---|---|---|---|---|---|---|
| A1 Đo hiệu năng (#5) | p50, p95 cho 1 và 3 thiết bị, lô 100–500; `/progress`, `/due` ở 1.000, 5.000, 20.000 mục | `central-db/scripts/perf*.mjs`, `backend/scripts/bench.mjs` (chạy; nếu phải sửa thì thêm file mới) | Số local không đại diện dev | Có | Claude | Báo cáo có số đo và cấu hình máy |
| A2 CI (#7) | Tự chạy unit, DOM, DB, backend | `.github/workflows/` | E2E có thể chập chờn trên máy CI | Có | Claude | Một lần chạy xanh, không skip |
| A3 Test bổ sung (#8) | Đóng BL-01, BL-07 phần test | `lac-copilot/tests/**` | Test mới có thể lộ lỗi cần sửa mã | Có | Claude | 0 vi phạm axe; test đạt ở UTC+7, UTC−5, ngày đổi giờ |
| A4 Tài liệu lỗi thời | README đúng trạng thái | `README.md` | Không | Có | Claude | Khớp CLAUDE.md |

A2 và A4 thêm file vào repo nhưng không đổi mã sản phẩm. Kết quả đo ở A1 không tự động dẫn tới sửa: WP8-F04 vẫn hoãn.

## 3. Nhóm B — chuẩn bị trước

| Việc | Nội dung cần viết | File dự kiến | Rủi ro | Song song | Agent | Xong khi |
|---|---|---|---|---|---|---|
| B1 Runbook (#1) | Sửa RB-01…RB-08 | `WP1_G1_MIGRATION_PLAN.md` | Sửa khi QA đang đọc: chỉ làm sau khi có kết luận | Không | Claude, Antigravity rà | QA không thấy mâu thuẫn |
| B2 WP7 (#2) | Kịch bản hai profile Chrome, dữ liệu tổng hợp, cách đếm dòng, dọn sau thử | `WP7_TEST_PLAN.md` | Phụ thuộc định nghĩa G3 | Có | Claude, Codex | Mỗi tiêu chí C5, C6, L4, L5, K10 có bước và kết quả mong đợi |
| B3 G2 (#3) | Điều kiện, lệnh, smoke, theo dõi header IP, quay lại bản 0.1.0 | `G2_DEPLOY_PLAN.md` | Bản 0.1.0 phải còn build được | Có | Claude, Codex | PO duyệt được chỉ từ tài liệu |
| B4 WP8c (#4) | Bộ luật, danh sách tự soạn, luồng dữ liệu, màn duyệt, tiêu chí L8 | `WP8C_SPEC.md` | Giấy phép danh sách từ | Có | Claude | PO duyệt phạm vi và UI |
| B5 Phát hành 0.4.0 (#6) | Gói không có quyền localhost, giữ thư mục cài, xuất JSON trước, phiếu CU-01…06, K14 | `RELEASE_0_4_0_PLAN.md` | Đổi thư mục làm đổi ID | Có | Claude, Codex | Diễn tập nâng cấp ở local đạt |
| B6 Vào `main` (#9) | Merge commit từ dưới lên hoặc một PR tích hợp | `MERGE_PLAN.md` | Xung đột khi chọn sai cách | Có | Claude | PO chọn được phương án |
| B7 Phase 08 (#10) | Mục tiêu, nguồn, quyền, chi phí, riêng tư, tiêu chí | `PHASE8_CHARTER_DRAFT.md` | Đoán sai ý PO | Có | Claude, ChatGPT | PO xác nhận mục tiêu |

## 4. Nhóm C — phải chờ cửa

| Việc | Chờ | Vì sao |
|---|---|---|
| Áp 0011–0017 | G1 | Ghi vào database dev |
| Deploy backend 0.2.0 | G1 rồi G2 | Backend cần DB 0.3.x; công cụ chặn nếu thiếu |
| V3.8 với dữ liệu dev | G2 | Cần hai route mới |
| WP7 | G1, G2, G3 | Kiểm đồng bộ mới trên cloud |
| Phát hành 0.4.0 | G2 | Phát hành trước sẽ đồng bộ sai với máy chủ cũ |
| Lịch dọn dẹp, đóng đăng ký, xoá E7 | PO duyệt từng mục | Thao tác cloud |
| WP9 ghi từ web | WP7 đạt và G4 | Theo Q1 |
| WP10 AI | G5, chi phí, đồng ý `ai_processing` | Dữ liệu và tiền |

## 5. Nhóm D — cần PO

Danh sách đầy đủ và khuyến nghị ở [`PO_DECISION_REQUIRED.md`](PO_DECISION_REQUIRED.md).

## 6. Đề xuất chạy song song

| Luồng | Trong lúc chờ QA | Sau khi QA đạt |
|---|---|---|
| Codex | Nghiệm thu UI, backend | Rà B2, B3 |
| Antigravity | Nghiệm thu 0017, đọc runbook với RB-01…RB-08 | Rà B1 |
| Claude Code | Nếu PO duyệt: A1, B2, B3, B4 | B1, sửa finding |
| PO | D1–D6, kiểm trạng thái dự án dev | G1-A |
