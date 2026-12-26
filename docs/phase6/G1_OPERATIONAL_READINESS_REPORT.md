# G1 — Báo cáo sẵn sàng vận hành và chuẩn bị phát hành

Ngày 2026-12-26 · nhánh `feature/g1-readiness-preparation`

> **G1 Preparation Complete — Pending Independent Review & PO Approval**

Không truy cập Supabase remote, không PAT, không deploy, không merge, không phát hành. Chỉ kiểm ở local bằng dữ liệu tổng hợp.

## 1. Kết luận

1. **Database đã được Antigravity nghiệm thu độc lập ở local.** 0017 và gói 0011–0017 đạt; kết luận tổng là CONDITIONAL GO. Không cần migration 0018.
2. **RB-01…RB-08 đã sửa trong runbook**, chờ Antigravity rà lại.
3. **G1-A có thể duyệt ngay sau lần rà đó.** G1-A không ghi gì vào dev và không cần PAT.
4. **G1-B chưa nên duyệt.** Còn thiếu báo cáo Codex, bản sao lưu đã thử khôi phục, và xác nhận dự án dev đang hoạt động.

## 2. Checkpoint

| Vai trò | Commit |
|---|---|
| Sản phẩm, đóng băng | `819adc618377b14611c02032de1e130215ec4ac3` |
| Mốc PO nêu cho nhánh chuẩn bị | `cd05f38c58f03b310ee49921c1202f31ba588118` |
| Sau mốc đó, trước brief này | `ab7c4d8dc137cc47933f7e42afd96b378c05b19c`: lệnh `rollback`, PO đã duyệt (D18) |
| Antigravity QA | `5da0be1c61646d763715bc79d76a7903490ad82f` |
| Codex QA cho `819adc6` | **Chưa có nhánh** |

SHA cuối của nhánh chuẩn bị được ghi trong tin nhắn bàn giao; file này không thể tự chứa SHA của chính nó.

## 3. Đối chiếu báo cáo Antigravity

Tôi đọc 3 báo cáo và log, **không** chạy lại script của họ. Nhánh của họ là con trực tiếp của `819adc6`, chỉ thêm 19 file báo cáo và script.

- Số liệu của hai bên cùng xu hướng; bảng chi tiết ở [`MULTI_AGENT_COORDINATION_STATUS.md`](MULTI_AGENT_COORDINATION_STATUS.md) §2.
- G1-FINAL-F01 và F03 đã được họ đóng. F02 họ nhường Codex đóng.
- Bốn điều kiện của họ:

| Điều kiện | Trạng thái |
|---|---|
| 1. Codex đóng F02 và phần backend, giao diện | **Chờ Codex** |
| 2. RB-01, RB-04, RB-05 | RB-01, RB-04 đã sửa. RB-05: PO phải mở Dashboard |
| 3. RB-02, 03, 06, 07, 08 | Đã sửa; phần thao tác tay chờ PO |
| 4. PO duyệt G1-A rồi G1-B | **Chờ PO** |

## 4. Đã làm

| Việc trong brief | Kết quả |
|---|---|
| Runbook duy nhất | [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md): G1-A (A0–A6), G1-B (0–12), nhãn chờ duyệt. Lệnh trùng ở gói quyết định đã bỏ |
| RB-01…RB-08 | [`G1_RUNBOOK_CLOSURE_MATRIX.md`](G1_RUNBOOK_CLOSURE_MATRIX.md) |
| Phát hành 0.4.0 | [`RELEASE_0_4_0_PLAN.md`](RELEASE_0_4_0_PLAN.md) |
| Rà WP7, G2 | Sửa hai chỗ không thực hiện được trên một máy: ngắt mạng từng profile, và lệch đồng hồ. G2 có bảng điều kiện quay lại |
| Rollback backend 0.1.0 | Công cụ đã có từ `ab7c4d8`, test local 8/8. Chưa chạy trên cloud |
| Phiếu hai thiết bị | [`WP7_COMPUTER_USE_CHECKLIST.md`](WP7_COMPUTER_USE_CHECKLIST.md) |
| Merge | [`MERGE_PLAN.md`](MERGE_PLAN.md) |
| Việc PO | [`PO_WINDOWS_DASHBOARD_ACTIONS.md`](PO_WINDOWS_DASHBOARD_ACTIONS.md) |
| WP8c | SPEC COMPLETE, tạm giữ, không viết mã |

## 5. Phát hiện mới

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Ảnh chụp toàn vẹn cũ **không xem 9 trong 20 bảng**. Cả tôi và Antigravity đều mô tả thiếu | Thêm truy vấn bổ sung cho 16 bảng |
| 2 | 0011 làm bộ đếm `change_counters` tăng khi có mục thành thạo ≥ 4 | Có chủ đích; ghi vào runbook để không bị hiểu là lỗi |
| 3 | Extension 0.3.1 **không mở được** kho dữ liệu của 0.4.0. Không mất dữ liệu | R1 chỉ sửa tiến; có đường cứu bằng JSON |
| 4 | JSON của 0.4.0 không nhập ngược được vào 0.3.1 | Bắt buộc xuất JSON **trước** khi nâng cấp |
| 5 | Gói preview 0.4.0 còn nhãn "chưa phát hành" và quyền localhost tuỳ chọn | Cần một commit đóng gói trước WP7 (D22) |

## 6. Kiểm thử hôm nay

| Kiểm | Kết quả |
|---|---|
| Database đầy đủ | **555/555**: 433 pgTAP, 122 Node, 0 skip |
| Lệnh Windows | PSScriptAnalyzer cú pháp 5.1: 0 lỗi. Chạy trọn G1-A bằng PowerShell 7 trên Linux: mã thoát 0 |
| Nâng cấp 0.3.1 → 0.4.0 | 1/1 trên Chromium |
| Hạ phiên bản, sao lưu, nhập lại | 1/1 trên Chromium (test mới) |

- Lần chạy database đầu có 5 lỗi. Nguyên nhân: stack backend để vai trò `eos_api` ở LOGIN trên cùng container. Đưa vai trò về mặc định rồi chạy lại thì đạt toàn bộ; mã không đổi giữa hai lần.
- **Không chạy lại:** backend 113/113 và edge smoke 7/7 (đạt tại `ab7c4d8`, mã backend không đổi từ đó); bộ extension đầy đủ (mã extension không đổi so với `819adc6`).

## 7. Blocker còn lại

| # | Blocker | Chặn | Ai gỡ |
|---|---|---|---|
| 1 | Antigravity chưa rà runbook và công cụ mới | G1-A | Antigravity |
| 2 | Chưa biết dự án dev còn hoạt động hay đã tạm dừng | G1-A | PO |
| 3 | Chưa có dump thật đã thử khôi phục | G1-B | PO, trong G1-A |
| 4 | Codex chưa có báo cáo cho `819adc6` | G1-B, G2, R1, WP8c | Codex |
| 5 | PO chưa duyệt G1-A, G1-B | G1 | PO |
| 6 | PAT | G1-B | PO, sau khi duyệt |
| 7 | Master Roadmap Phase 00–10 không có trong repo | Phase 08 | PO |

## 8. Cần Antigravity kiểm lại

1. Runbook mới so với closure matrix, nhất là thứ tự A3 → A5 và điểm xác nhận ở bước 4.
2. `g1-verify-package.mjs`, `g1-restore-rehearsal.mjs`, `g1-integrity-supplement.sql`: có báo đạt nhầm không; danh sách bảng không so có hợp lý không.
3. Lệnh `rollback` của `backend/scripts/remote-deploy.mjs` và 8 test của nó.
4. Xác nhận migration, `remote.mjs` và hai truy vấn cũ giống `819adc6`.

Cần Codex: QA `819adc6` như đã giao; thêm test `downgradeSafety.e2e.test.js`.

## 9. Cần PO quyết định

| # | Quyết định | Khuyến nghị |
|---|---|---|
| D20 | Duyệt G1-A | Có, ngay sau khi Antigravity rà xong |
| D21 | Duyệt G1-B | Chưa. Đợi G1-A đạt và báo cáo Codex |
| D22 | Commit đóng gói 0.4.0 trước WP7 | Có, sau báo cáo Codex |
| D5 | Merge vào `main` | Sau G1-B, một PR, merge commit |
| D4 | Master Roadmap | Gửi bản gốc |

**Làm được ngay, không cần duyệt:** mở Dashboard xem `english-os-dev` có bị tạm dừng không.

## 10. Giới hạn

- Chưa có gì chạy trên Windows thật, Chrome thật hay Supabase thật trong đợt này.
- Tên menu trên Supabase Dashboard ghi theo hiểu biết của tôi, có thể khác.
- Đánh giá "đạt" của Antigravity chỉ áp dụng cho local.
