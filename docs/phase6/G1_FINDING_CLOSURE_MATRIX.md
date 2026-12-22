# G1 · Ma trận chuyển nghiệm thu

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

Trạng thái do bên phát triển tự kiểm tra. Antigravity quyết định kết quả re-QA độc lập. Không dùng bảng này để phê duyệt cloud.

|ID|Mức theo audit|Bằng chứng trước|Thay đổi và bằng chứng sau|Trạng thái đề nghị|
|---|---|---|---|---|
|G1-F01|High|G1M-04 B/D cùng tồn tại dòng sống và tombstone|0015 dùng chung khoá với ingest. G1M-04 B/D mỗi lần 0 accepted, 1 rejected, không còn dòng sống. Test G1-F01 kiểm thứ tự ngược bằng hai connection và pg_blocking_pids|Đã sửa local, cần re-QA|
|G1-F02|Medium|G1M-03 ghi privacy_requests trên Auth user chưa có profile trả 23503|0015 đảm bảo profile. G1M-03 và test G1-F02 kiểm ba RPC, mỗi user có một yêu cầu privacy|Đã sửa local, cần re-QA|
|G1-F03|Low|SRS-07 SQL trực tiếp đếm 11 thay vì 8, JS gộp đúng|0015 gộp trước replay, đếm sau gộp. SRS-07, G1-F03 và bộ vector ADR-0007 đạt|Đã sửa local, cần re-QA|
|G1-F04|Low|COMPAT-03 full DB 0.3.2, thiếu kiểm metadata và capability|Full 0.3.4, VERIFY_SQL, deploy guard, capability, sửa đường dẫn ADR. COMPAT-03, REH-02, OPS4, W0, W1, W5, PROBE-H|Đã sửa local, chưa kiểm vận hành remote|
|WP6-F04|Thấp, theo dõi|Audit báo boundingBox null tại light/280. Không tái hiện ổn định ở máy Codex|Đọc ba nút cùng khung, kiểm khống chế tràn ngang và nút mất trên fixture. Xem WP6-E10 trong test report|Đã thay cách đo, chưa đủ bằng chứng hết flaky|

[Trích xuất trước/sau](g1-0015-evidence/probes.txt) · [Giải thích thay đổi harness](G1_REQA_HANDOFF.md). Không đóng WP12-F-01, WP12-F-02 hoặc BL-14. G1M-06 kiểm sự tồn tại của vấn đề lịch sử, nhãn PASS của probe đó không có nghĩa các vấn đề này đã được sửa.
