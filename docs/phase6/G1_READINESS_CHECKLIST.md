# G1 — Checklist sẵn sàng

Ngày 2026-12-26, cập nhật sau báo cáo Antigravity `5da0be1` và Codex `c4f5fe3`. Gói 0011–0017, DB 0.3.6, bàn giao `819adc6`.

**Kết luận: database và ứng dụng đều đạt nghiệm thu độc lập ở local. G1 Remote chưa được duyệt thực thi.** Còn thiếu lần rà lại runbook và toàn bộ việc trên máy PO.

**Cách chấm**

- **PASS** chỉ khi có bằng chứng ngoài lời tự báo cáo của developer và mục đó không phụ thuộc phần đang chờ nghiệm thu.
- **PENDING:** developer kiểm đạt ở local, chờ QA độc lập hoặc chờ một việc phải làm.
- **BLOCKED:** chưa thể làm vì thiếu phê duyệt, PAT hoặc điều kiện trước.
- **NOT VERIFIED:** chưa có bằng chứng.

**PASS** dưới đây dựa trên bằng chứng của Antigravity và Codex ở local với dữ liệu tổng hợp. Tôi đọc báo cáo và log của họ, không chạy lại script của họ. PASS không có nghĩa là đã đúng trên Supabase thật.

## 1. Nguồn và gói

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Source checkpoint | **PASS** | Antigravity `5da0be1` và Codex `c4f5fe3` cùng nghiệm thu đúng `819adc6` |
| Migration manifest | **PASS** | 17 file; Antigravity `5da0be1`, 22/22 checksum |
| SHA-256 của 0001–0016 | **PASS** | Đã kiểm hôm nay; trùng giá trị Antigravity xác nhận trên `ac005a5` |
| SHA-256 của 0017 | **PASS** | Antigravity `5da0be1`; công cụ `g1-verify-package.mjs` 7/7 |
| Baseline V3.6, V3.7 không đổi | **PASS** | Đã kiểm; Codex và Antigravity xác nhận trước đó |
| Runbook thống nhất | PENDING | RB-01…RB-08 đã sửa và tự kiểm; chờ Antigravity rà bản mới |

## 2. Tương thích

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Database version trên dev | NOT VERIFIED | Lần kiểm cuối 2026-12-17: 10 migration, 0.2.0. Không truy cập lại |
| Database capabilities sau G1 | **PASS** | Antigravity `5da0be1`: G1M-02, REH-02 (local) |
| Backend 0.1.0 với DB mới | **PASS** | Antigravity `5da0be1`: COMPAT-01 (local). Thêm: đúng mã đã deploy 53/53 (developer) |
| Backend 0.2.0 với DB mới | **PASS** | Codex `c4f5fe3`: 105/105, edge smoke 7/7 (local). Không thuộc G1 |
| Extension 0.3.1 với DB mới | **PASS** | Antigravity `5da0be1`: COMPAT-02 (local) |
| Extension 0.4.0 với DB mới | **PASS** | Codex `c4f5fe3`: E2E 90/90, cả 5 vòng (local). Phát hành là cổng R1 |
| Authentication | PENDING | G1 không đổi Auth. Trạng thái Auth trên dev chưa kiểm lại |

## 3. An toàn dữ liệu

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| RLS trên 21 bảng | **PASS** | Antigravity `5da0be1`: DEEP-01, G1M-02 |
| Tenant isolation | **PASS** | Antigravity `5da0be1`: DEEP-09, G1M-05 |
| Data integrity | **PASS** | Antigravity `5da0be1`: 10 → 17, 16 → 17, khôi phục khớp md5 (local, dữ liệu tổng hợp) |
| Idempotency | **PASS** | Antigravity `5da0be1`: 551/551, đối chứng event trùng id |
| Tombstone, không hồi sinh | **PASS** | Antigravity `5da0be1`: DEEP-03, 30 vòng xoá ↔ nạp: 0 sống lại |
| Concurrent synchronization | **PASS** | Antigravity `5da0be1`: deadlock 35/35, 32/35, 35/35 trên 0016 → 0/35 cả ba trên 0017 |
| Lock contention | **PASS** (local) | Antigravity `5da0be1`: event 8 thiết bị giảm khoảng 70% thông lượng, chậm nhất 290 ms, 0 timeout; đánh giá chấp nhận được. Chưa đo trên cloud |
| Retry (40P01, 55P03 → 503) | **PASS** | Codex `c4f5fe3` đóng CX-FS-03 bằng 55P03 thật qua HTTP; Antigravity DEEP-05 đạt |

## 4. Sao lưu và phục hồi

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Backup prerequisites | PENDING | Runbook A1 có đủ bảng kiểm. Máy PO chưa xác nhận |
| Bản dump dữ liệu dev hiện tại | NOT VERIFIED | Chưa làm |
| Restore prerequisites | PENDING | Antigravity diễn tập đạt với công cụ cũ. Công cụ vừa thêm kiểm gói và ảnh chụp bổ sung: developer kiểm G1R-1…3, PK-1…4 |
| Diễn tập với dump thật | BLOCKED | Chờ PO làm G1-A |
| Rollback strategy | **PASS** | Antigravity `5da0be1`: lỗi giả lập ở 0013, 0015–0017 đều quay lui nguyên vẹn. Không có quay lui sau khi áp xong |
| Recovery strategy | PENDING | Chỉ tiến, migration 0018. Khôi phục phá huỷ cần phê duyệt riêng |

## 5. Vận hành

| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Dự án dev đang hoạt động | NOT VERIFIED | Có thể đã bị tạm dừng (RB-05) |
| PAT mới, quyền tối thiểu | BLOCKED | Chỉ cấp sau khi PO duyệt G1-B. RB-01 đã giải: Project đọc, Database đọc/ghi |
| Collation và mức cô lập trên dev | BLOCKED | Runbook A3, chưa chạy |
| Post-migration verification | PENDING | Bước 6–10 có tiêu chí; chưa chạy với dev |
| Monitoring | PENDING | Chỉ có truy vấn tay hằng tuần (O4) và log của function. Không có cảnh báo |
| Stop conditions | PENDING | Runbook §3; Antigravity cần đọc lại bản mới |
| PO phê duyệt G1 | BLOCKED | Hai câu duyệt riêng: G1-A, G1-B |

## 6. Tổng

| PASS | PENDING | BLOCKED | NOT VERIFIED | FAIL |
|---|---|---|---|---|
| 19 | 8 | 4 | 3 | 0 |

Tổng 34 mục. Không có FAIL đã biết ở gói hiện tại. Ba finding của Codex trên `ac005a5` đã được Codex đóng trên `819adc6`.

## 7. Điều kiện còn lại

**Để chạy G1-A:** Antigravity rà runbook mới; PO nhắn câu duyệt G1-A.

**Để chạy G1-B:**

1. G1-A đạt đủ: dự án hoạt động, dump thật, diễn tập khôi phục mã thoát 0.
2. ~~Codex có báo cáo, không còn finding chặn~~ — **đã đạt** (`c4f5fe3`).
3. PO nhắn câu duyệt G1-B kèm SHA; sau đó mới cấp PAT.
