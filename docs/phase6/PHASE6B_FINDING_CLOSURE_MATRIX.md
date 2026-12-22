# Phase 6B — Ma trận đóng finding (Integration & Final Stabilization)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Nhánh `feature/phase6b-integration`, checkpoint regression `f66781f`. Mọi trạng thái "đóng" là **đóng ở mức local, chờ nghiệm thu độc lập**.
> Nguồn finding: báo cáo Codex WP1.2 tại `f3cf7d26ab4ee7be90b32dc11f353f353a8e823b` (`lac-copilot/docs/qa/WP1_2_CODEX_QA_REPORT.md`,
> chỉ đọc trên nhánh Codex), báo cáo WP2/WP3/WP4, conflict audit 6B. Ma trận 32 finding IDA + CODEX-QA-01…05 của WP1.2 vẫn ở
> `WP1_2_FINDING_CLOSURE_MATRIX.md`; Codex đã xác nhận PASS local cho các mục đó, trừ phần nêu dưới.

## Trạng thái

| Mã | Nghĩa |
|---|---|
| CLOSED_LOCAL | Đã sửa + có test tái hiện thất bại trước sửa / đạt sau sửa, chạy thật trên checkpoint |
| VERIFIED_LOCAL | Không cần sửa mã; đã thêm test chứng minh hành vi đúng |
| NOTED | Ghi nhận rủi ro/quan sát, không phải lỗi; đã có test hoặc đã vào nợ kỹ thuật |
| ACCEPTED_PO | Hệ quả có chủ ý của một quyết định sản phẩm; PO đã chấp nhận rõ ràng; có test khoá hành vi |
| BACKLOG | Không chặn triển khai; chuyển `PHASE6B_BACKLOG.md` với tiêu chí xử lý xong |
| DEFERRED | Chưa đóng, cần phê duyệt ngoài phạm vi local (cloud) |

## 1. Finding mở từ Codex WP1.2

| Finding | Mức | Mô tả | Trạng thái | Bằng chứng |
|---|---|---|---|---|
| **CX-WP11-01** | Trung bình (toàn vẹn dữ liệu cục bộ) | Nhập JSON 10.001 lượt ôn cho một mục được lưu đủ, vượt giới hạn 10.000/mục | **CLOSED_LOCAL** | Commit `72124c1`; `phase6bImportLimit` a–f (9.999+1, 9.999+2, 10.001, nhập lặp, không ghi dở dang, không xoá dữ liệu cũ, riêng từng mục); script Codex `wp11-local.cjs` 4/4 trên bản sửa (bản sao tạm). Chi tiết: báo cáo test §3.1 |
| 41 ca E2E/FE3 BLOCKED (môi trường Codex) | — | Chờ service worker 15 s; `file://` bị chặn bởi chính sách trình duyệt | **BACKLOG BL-11** | Trên checkpoint tích hợp: 51/51 E2E + FE1–FE3 backend đạt, 0 skip. Cần Codex chạy lại với Playwright 1.63.0 |
| 3 FAIL harness IDA (P01-01, P02-01, P06-05) | Thấp | Codex phân loại khác biệt harness/mốc, không phải lỗi sản phẩm | **BACKLOG BL-12** (cùng TD-08) | Phân tích của Codex trong báo cáo `f3cf7d2` |
| IDA-06-004 | Thấp (Ops) | Cron bảo trì, signup cloud, dung lượng Free Tier | **DEFERRED** (TD-01) | Cần phê duyệt cloud riêng; không làm trong 6B |

## 2. "Các điểm cần soi kỹ" của Codex (1–10)

| # | Nội dung | Trạng thái | Ghi chú tích hợp |
|---|---|---|---|
| 1 | Khoá `knowledge_cap` / advisory trong 0012 — chưa đo tải dài hạn | NOTED → TD-11 | 0012 không đổi (SHA ghim khớp) |
| 2 | Hợp nhất scalar/child 0012 — mô phỏng giao dịch, chưa hai trình duyệt thật | NOTED → TD-05 | 6B thêm EXT12 (hai client extension thật, một máy chủ) cho nhánh gộp/xoá |
| 3 | EOS10 resyncCutoff ở RTT biên | NOTED → TD-03 | Không đổi |
| 4 | Cảnh báo ngữ nghĩa `sslmode` của pg tương lai | NOTED | TLS1–4 đạt trên checkpoint với `pg` hiện ghim; kiểm lại TLS1–4 mỗi khi nâng `pg` (không có thay đổi phụ thuộc trong 6B) |
| 5 | Topology proxy thật cho `X-Forwarded-For` | NOTED → TD-04 | Cần môi trường cloud |
| 6 | `resultMatching` có 1 ứng viên `result_id_older_than_known` (vẫn cấm COMPLETED) | NOTED | Thay đổi hành vi có chủ ý của WP1.2; PO lưu ý (báo cáo tích hợp không đổi phần này) |
| 7 | `BEGIN ATOMIC` bị guard từ chối | NOTED → TD-07 | 0013 không dùng cú pháp này |
| 8 | Lan/gỡ cờ testData | VERIFIED (WP1.2) | 6B thêm `review_test_data_mismatch` thông điệp tiếng Việt |
| 9 | Retry xoá sau lỗi Auth, `alreadyDeleted` | VERIFIED (WP1.2) | Không đổi |
| 10 | Nâng DB 10→12, rehearsal mốc 10, dừng tại 11 trên DB trống | **VERIFIED_LOCAL mở rộng** | Q2-2/Q2-3: nâng **có dữ liệu** 10→11→12→13 từng bước, dừng ở 11/12 kiểm verify + parity + API; G1R-1…3 đạt với G1 = 3 migration. Ngắt giữa chừng trên dữ liệu cloud vẫn chưa diễn tập (cần G1) |

## 3. Finding/điểm mở của Track A, Track B và tích hợp

| Mã | Nguồn | Mô tả | Trạng thái | Bằng chứng |
|---|---|---|---|---|
| A2-1 | WP2 | Mục bị gộp còn trên máy chủ; thiết bị khác vẫn thấy | **CLOSED_LOCAL** (qua tích hợp WP4) | Q1-6, EXT12 |
| A2-2 | WP2 | Form 7 loại cũ | **CLOSED_LOCAL** (WP3) | Form dùng `C.KnowledgeTypes`; wp3Knowledge E2E |
| A2-3 / WP4 §7 | WP2, WP4 | axe chưa quét hộp gộp/trùng, thẻ WP4 | BACKLOG BL-01 | |
| A2-4 | WP2 | `classifyDuplicates` O(n) | BACKLOG BL-02 | |
| AXE-SKIP | Báo cáo trước | WP3-E6 skip khi thiếu `AXE_CORE` | **CLOSED_LOCAL** | Commit `f66781f`; chạy `env -u AXE_CORE` đạt |
| Q1 | PO | C-12 tự xoá theo — 9 tình huống yêu cầu | **VERIFIED_LOCAL** | Q1-1…Q1-7, WP4-S3, EXT10–12, INT-E1/E2 (báo cáo test §3.2) |
| Q1-hệ quả | Tích hợp | Sửa chưa đồng bộ trên thiết bị khác mất khi mục bị xoá ở máy A | **ACCEPTED_PO** (2026-12-21) | Đúng mô tả lựa chọn Q1; PO chấp nhận hệ quả; Q1-3, EXT12 khoá hành vi |
| Q2 | PO | G1 = 0011 + 0012 + 0013 | **VERIFIED_LOCAL** | Q2-1…Q2-4b, G1R-1…3, M1, W5, EXT3b (báo cáo test §3.3) |
| BL-05 | WP4 | Extension 0.3.1 thật × backend 0.2 chưa chạy | BACKLOG (khuyến nghị trước G2) | |
| BL-06 | Tích hợp | Backend 0.2 × DB thật dừng 11/12 qua HTTP chưa chạy | BACKLOG (trước G2 nếu G1 có thể dừng giữa chừng) | |
| BL-07…BL-10, BL-13, BL-14 | WP4 / tích hợp | Múi giờ, hạn mức privacy, thông báo, tên test, updateCompat, phiên bản `package.json` central-db | BACKLOG | `PHASE6B_BACKLOG.md` |
| BL-03, BL-04 | WP3 | K2 đo UX, K14 phím tắt Chrome thật | BACKLOG | |

## 4. Tổng hợp

| Trạng thái | Số mục |
|---|---:|
| CLOSED_LOCAL | 4 (CX-WP11-01, A2-1, A2-2, AXE-SKIP) |
| VERIFIED_LOCAL | 3 (Q1, Q2, điểm Codex #10 mở rộng) |
| NOTED | 7 (điểm Codex #1–#7) |
| ACCEPTED_PO | 1 (hệ quả Q1) |
| BACKLOG | 14 (BL-01…BL-14) |
| DEFERRED | 1 (IDA-06-004 / TD-01) |

Không finding mức Cao/Nghiêm trọng nào còn mở ở mức local. G1/G2 vẫn chờ nghiệm thu độc lập và phê duyệt PO.
