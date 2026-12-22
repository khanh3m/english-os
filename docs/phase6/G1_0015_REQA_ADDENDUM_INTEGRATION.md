# G1 · 0015 (bản Codex) — Phụ lục bàn giao tái nghiệm thu cho Antigravity, trên checkpoint tích hợp WP8 + G1

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Bổ sung cho `G1_REQA_HANDOFF.md` (Codex viết, giữ nguyên). Trạng thái: **G1 Local Readiness — chờ Antigravity tái nghiệm thu; G1 vẫn
> NO-GO.** Không thực thi G1/G2/G3, không Supabase remote, không PAT, không deploy, không đổi secrets, không merge main, không dữ liệu học
> thật. Tác giả không tự đánh dấu đã nghiệm thu độc lập.

## 1. Đối tượng tái nghiệm thu

| Mục | Giá trị |
|---|---|
| Lựa chọn PO (2026-12-21) | **0015 bản Codex** làm nền cho gói G1 và nhánh tích hợp |
| Nhánh tích hợp | `feature/phase6c-integration-wp8-g1` (từ `codex/integration-g1-0015-wp8` @ `914e7485ae862723417b92851eaf256a67eba537`) |
| Mã | Không đổi so với `914e748`: các commit Claude trên nhánh chỉ đổi tài liệu và bằng chứng (kiểm: `git diff --stat 914e748 HEAD -- . ':!docs' ':!CLAUDE.md'` rỗng) |
| Migration 0015 | `central-db/supabase/migrations/20261222000100_g1_stabilization.sql`, SHA-256 `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2`, DB 0.3.4 |
| 0001–0014 | Không đổi so với `c1c7654` (WP8) — gói G1 = 0011 + 0012 + 0013 + 0014 + 0015 |
| Nguồn audit | Antigravity `c8b4787` trên `944fec8` (G1-F-01…F-04, WP6-F04, WP12-F01/F02, BL-14) |
| Regression trên checkpoint | `PHASE6C_INTEGRATION_WP8_G1_REPORT.md` §3 |

Ứng viên 0015 của Claude (`feature/g1-stabilization-0015` @ `2667ae8`, SHA `4841e63d…60d5`) **không** được chọn; nhánh đó giữ làm tham chiếu,
không áp, không tích hợp.

## 2. Rủi ro còn lại do bên phát triển tự phát hiện — đề nghị Antigravity đánh giá độc lập

Bằng chứng trong `g1-0015-evidence/claude-comparison/` (chạy thật trên checkpoint tích hợp, DB test `eos_*` cục bộ, dữ liệu tổng hợp).

| ID tạm | Mô tả | Tái hiện | Kết quả trên checkpoint | Liên quan | Mức đề xuất (Antigravity quyết) |
|---|---|---|---|---|---|
| **INT-G1-R01** | Xoá **phiên** (`delete_my_records('session', …)`) chưa commit song song với lô event muộn của chính phiên đó: lô **không chờ** khoá, event được nhận; sau commit còn **1 event sống + bia mộ phiên** (split-brain, trái Q1 "bia mộ thắng") | `probe-session-late-event.test.js` (lệnh ở §3) | `blockedBeforeCommit:false`, `acked:1`, `orphanEventsAfter:1`, `sessionTombstone:1` | G1-F-01 (HIGH) — 0015 Codex khoá theo loại snapshot/knowledge_cap; đường ingest event không lấy chung khoá với xoá phiên | Cùng lớp G1-F-01 |
| **INT-G1-R02** | Ghi nhật ký ôn song song với xoá mục kiến thức: lô nhật ký trả `constraint:knowledge_review_log_user_id_knowledge_id_fkey` thay vì `deleted_on_server`. Không có lượt ôn mồ côi (FK chặn), nhưng mã lỗi không mang nghĩa nghiệp vụ → client có thể phân loại sai (thử lại/không) | `g1_stabilization.probe.js` G1S-5 | FAIL (actual `constraint:…fkey`) | G1-F-02 ("không nới ràng buộc FK chỉ để hết lỗi" — FK vẫn giữ; chỉ là cách báo lỗi) | Thấp–Trung bình |
| INT-G1-R03 | `srs_replay` gặp hai bản ghi **cùng reviewId khác nội dung** trong đầu vào: chọn một bản (`distinct on`), không báo lỗi | G1S-11 (kỳ vọng thiết kế Claude: `eos:review_conflict`) | FAIL theo tiêu chí Claude | G1-F-03: brief PO "Không âm thầm chấp nhận hai bản ghi cùng ID nhưng khác nội dung". Giảm nhẹ: nhật ký đã lưu không thể có cặp này — khoá chính `(user_id, review_id)` và `ingest_review_log` trả `review_conflict` (0011, dòng 553–628); ca chỉ xảy ra khi gọi `srs_replay` trực tiếp với mảng tự lập | Thấp — cần Antigravity xác nhận |
| INT-G1-R04 | Không chặn mức cô lập REPEATABLE READ/SERIALIZABLE cho hàm nạp/xoá (khoá + kiểm tombstone dựa trên READ COMMITTED) | G1S-9 | FAIL theo tiêu chí Claude | Thiết kế; Supabase mặc định READ COMMITTED | Thấp |
| INT-G1-R05 | BL-14 chưa đóng: `central-db/package.json` 0.3.0, `package-lock.json` 0.2.0 ≠ CHANGELOG/db_version 0.3.4 | G1S-12 | FAIL | BL-14 (Codex ghi "không đóng") | Thấp |
| INT-G1-R06 | WP6-F04: Codex chỉ đổi cách đo trong E2E. Nguyên nhân gốc đã được Claude chứng minh trên nhánh tham chiếu: `chrome.tabs.onUpdated(status:'complete')`/STATE_CHANGED → `reload()` → `renderNow` dùng `root.replaceChildren` thay toàn bộ `#view-now` → nút bị tách giữa các lần đo. Mã side panel **không đổi** trên checkpoint. CX-G1-01 của Codex (bản nháp trong "Hiện tại" đọc lại rỗng sau STATE_CHANGED) nhiều khả năng cùng nguyên nhân — chưa xác minh | E2E WP6 (cả file), CX-G1-01 | Xem §3 báo cáo tích hợp | WP6-F04 ("không chỉ tăng timeout để che lỗi") | Thấp (theo dõi) |
| INT-G1-R07 | WP12-F01, WP12-F02 chưa đóng (Codex ghi "không đóng") | — | — | WP12 | Theo audit gốc |

Bộ G1S của Claude trên checkpoint: **9/14** (đạt G1S-0, 1, 2, 4, 6, 7, 8, 10, 13; trượt G1S-3, 5, 9, 11, 12) — log
`claude-comparison/g1_stabilization.probe.on-integration.log.txt`. G1S là tiêu chí **của ứng viên Claude**; một số ca (G1S-9, G1S-11) kiểm lựa
chọn thiết kế mà bản Codex không có — Antigravity tự quyết ca nào là yêu cầu thật. Đối chứng ngược: test Codex `wp1_2_multidevice.test.js`
trên bản Claude đạt 11/11 (`codex-wp1_2_multidevice.test.on-claude-f5f1ae4.log.txt`).

## 3. Cách chạy các probe bổ sung (chỉ DB test cục bộ)

```bash
cd central-db && npm ci && node scripts/db.mjs reset
```
```bash
cd central-db && CDB=$PWD node --test ../docs/phase6/g1-0015-evidence/claude-comparison/probe-session-late-event.test.js
```
```bash
cd central-db && cp ../docs/phase6/g1-0015-evidence/claude-comparison/g1_stabilization.probe.js tests/node/zz_g1s_probe.test.js && node --test --test-concurrency=1 tests/node/zz_g1s_probe.test.js; rm -f tests/node/zz_g1s_probe.test.js
```

Biến `EOS_DB_URL`/`EOS_DB_ADMIN_URL` phải trỏ loopback. Probe G1S tự tạo DB `eos_*`. Không chạy song song với rehearsal trên cùng cluster
(rehearsal đặt `eos_api` LOGIN; trước regression: `ALTER ROLE eos_api WITH NOLOGIN PASSWORD NULL` trên cluster dùng một lần).
`zz_g1s_probe.test.js` là bản sao tạm — xoá sau khi chạy, không commit vào bộ test.

## 4. Đề nghị Antigravity kết luận
1. G1-F-01…F-04, WP6-F04 trên 0015 bản Codex: đóng / còn mở, theo tiêu chí của audit gốc và brief PO.
2. INT-G1-R01…R07: xác nhận hay bác, và mức độ.
3. Kết luận G1 Local Readiness (GO / NO-GO) cho gói 0011–0015 trên checkpoint tích hợp — chuyển PO; **không** phải phê duyệt cloud.
