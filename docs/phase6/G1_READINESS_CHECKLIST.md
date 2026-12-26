# G1 — Checklist sẵn sàng

Ngày 2026-12-26. Gói 0011–0017, DB 0.3.6, mã `d8e0f29`, bàn giao `819adc6`. **Kết luận: chưa sẵn sàng. G1 Remote NO-GO.**

**Cách chấm**

- **PASS** chỉ khi có bằng chứng ngoài lời tự báo cáo của developer và mục đó không phụ thuộc phần đang chờ nghiệm thu.
- **PENDING:** developer kiểm đạt ở local, chờ QA độc lập hoặc chờ một việc phải làm.
- **BLOCKED:** chưa thể làm vì thiếu phê duyệt, PAT hoặc điều kiện trước.
- **NOT VERIFIED:** chưa có bằng chứng.

QA độc lập đã kiểm gói 0011–0016 trên `ac005a5`. Kết quả đó **không** chuyển sang 0017, và trạng thái cuối 17/0.3.6 chưa được ai ngoài developer kiểm.

## 1. Nguồn và gói

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Source checkpoint | PENDING | Remote khớp `819adc6` (Đã kiểm). QA chưa ký bản này |
| Migration manifest | PENDING | 17 file, đúng thứ tự; 7 file của gói khớp runbook (Đã kiểm). 0017 chờ QA |
| SHA-256 của 0001–0016 | **PASS** | Đã kiểm hôm nay; trùng giá trị Antigravity xác nhận trên `ac005a5` |
| SHA-256 của 0017 | PENDING | Khớp runbook (Đã kiểm). Nội dung chưa nghiệm thu |
| Baseline V3.6, V3.7 không đổi | **PASS** | Đã kiểm; Codex và Antigravity xác nhận trước đó |
| Runbook thống nhất | PENDING | FR-10 đạt (Báo cáo). Còn RB-01…RB-08 cần PO, QA xem |

## 2. Tương thích

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Database version trên dev | NOT VERIFIED | Lần kiểm cuối 2026-12-17: 10 migration, 0.2.0. Không truy cập lại |
| Database capabilities sau G1 | PENDING | FR-9, Q2-2 (Báo cáo, local) |
| Backend 0.1.0 với DB mới | PENDING | COMPAT đạt ở 0011–0016 (Antigravity); với 0017 do developer chạy |
| Backend 0.2.0 với DB mới | PENDING | 105/105 local (Báo cáo). Không thuộc G1 |
| Extension 0.3.1 với DB mới | PENDING | COMPAT-01/02 (như trên) |
| Extension 0.4.0 với DB mới | PENDING | E2E local; phát hành sau G2 |
| Authentication | PENDING | G1 không đổi Auth. Trạng thái Auth trên dev chưa kiểm lại |

## 3. An toàn dữ liệu

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| RLS trên 21 bảng | PENDING | Antigravity đạt ở 0.3.5; 0017 chỉ thay 2 hàm và số phiên bản (Đã kiểm mã) |
| Tenant isolation | PENDING | DEEP-09 (0011–0016), FR-7 (0017, developer) |
| Data integrity | PENDING | Diễn tập 10 → 17: ảnh chụp trước = sau (Báo cáo) |
| Idempotency | PENDING | FR-1…FR-5 (Báo cáo) |
| Tombstone, không hồi sinh | PENDING | DEEP-03 đạt ở 0.3.5; FR-8 cho 0017 |
| Concurrent synchronization | PENDING | FR-1…FR-4, DEEP-04: 0 deadlock (developer chạy). **Trọng tâm QA của 0017** |
| Lock contention | NOT VERIFIED | 0017 làm các lô cùng loại của một người xếp hàng. Đã đo local: event 3 thiết bị 60 → 181 ms mỗi lô, 0 lỗi (`TDR14_PERFORMANCE_REPORT.md`). Chưa đo trên cloud, chờ Antigravity đánh giá |
| Retry (40P01, 55P03 → 503) | PENDING | LT1–LT4, `retry.mjs` (developer chạy) |

## 4. Sao lưu và phục hồi

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Backup prerequisites | PENDING | Quy trình có. Máy PO chưa xác nhận Docker, Node, `eosdb` (RB-06) |
| Bản dump dữ liệu dev hiện tại | NOT VERIFIED | Chưa làm |
| Restore prerequisites | PENDING | Công cụ đạt với dữ liệu tổng hợp (G1R-1…3) |
| Diễn tập với dump thật | BLOCKED | Chờ PO làm bước 3b |
| Rollback strategy | PENDING | Quay lui theo từng file được thử ở mọi bước 11…17 (Báo cáo). Không có quay lui sau khi áp xong |
| Recovery strategy | PENDING | Chỉ tiến, migration 0018. Khôi phục phá huỷ cần phê duyệt riêng |

## 5. Vận hành

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Dự án dev đang hoạt động | NOT VERIFIED | Có thể đã bị tạm dừng (RB-05) |
| PAT mới, quyền tối thiểu | BLOCKED | Chỉ cấp sau khi PO duyệt; cần giải RB-01 |
| Collation và mức cô lập trên dev | BLOCKED | Bước 4, chưa chạy |
| Post-migration verification | PENDING | Bước 6–10 có tiêu chí; chưa chạy với dev |
| Monitoring | PENDING | Chỉ có truy vấn tay hằng tuần (O4) và log của function. Không có cảnh báo |
| Stop conditions | PENDING | Có trong runbook §3; Antigravity cần đọc lại bản mới |
| PO phê duyệt G1 | BLOCKED | Quyết định của PO |

## 6. Tổng

| PASS | PENDING | BLOCKED | NOT VERIFIED | FAIL |
|---|---|---|---|---|
| 2 | 25 | 4 | 4 | 0 |

Không có FAIL đã biết ở gói hiện tại. Ba FAIL của Codex trên `ac005a5` đã sửa trong mã nhưng chỉ Codex mới đóng được.

## 7. Điều kiện chuyển sang GO

1. Antigravity nghiệm thu 0017 và gói 0011–0017 trên đúng commit sẽ dùng để áp.
2. Không còn finding Critical, High chưa xử lý.
3. PO quyết RB-01…RB-08.
4. Dự án dev hoạt động; bước 0, 3, 4 đạt.
5. Dump thật và diễn tập khôi phục đạt.
6. PO duyệt bằng văn bản kèm SHA; sau đó mới cấp PAT.

Báo cáo Codex (UI, backend) không chặn việc áp database về kỹ thuật, nhưng chặn G2 và phát hành 0.4.0.
