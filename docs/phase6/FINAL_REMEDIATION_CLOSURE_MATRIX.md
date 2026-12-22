# Phase 6C Final Remediation — Ma trận đóng finding

Phân loại: **Developer Verified** = developer tái hiện lỗi, sửa và kiểm ở local. Không dòng nào là nghiệm thu độc lập.

| Finding | Mức | Trước khi sửa | Sửa ở | Hồi quy | Probe QA gốc sau sửa | Trạng thái |
|---|---|---|---|---|---|---|
| CX-FS-01 | HIGH | VD-1, VD-2 thất bại (`before-viewDraft.txt`) | `sidepanel.js` `renderData` | VD-1, VD-2, VD-7 | `reload.cjs` 18/18; `QA_TIMER=1` 6/6 | Developer Verified · Independent QA Pending (Codex) |
| CX-FS-02 | MEDIUM | VD-3…VD-6, VD-8 thất bại | `sidepanel.js` `cloudCard`, `syncAccount`, `sticky`, `paint` | VD-3…VD-8 | `reload.cjs`, `panel.cjs` 18/18, `note.cjs` 5 vòng không mất/lặp ghi chú | Developer Verified · Independent QA Pending (Codex) |
| CX-FS-03 / G1-FINAL-F02 | LOW | LT1, LT2, LT4 thất bại (`before-55P03.txt`) | `errors.js` | LT1–LT4 | `retry.mjs` 503/backoff cả hai kiểu; DEEP-05 PASS | Developer Verified · Independent QA Pending (Codex + Antigravity) |
| G1-FINAL-F01 | MEDIUM | FR-1, FR-3, FR-4: deadlock 30/30 vòng mỗi loại (`before-0017-lock-cycles.txt`) | migration 0017 | FR-1…FR-9, pgTAP 130 | DEEP-04: 0/30 deadlock; DEEP 10/10 | Developer Verified · Independent QA Pending (Antigravity) |
| G1-FINAL-F03 | LOW | Runbook nói cả 4 file/0.3.3 lẫn 6 file/0.3.5 | `WP1_G1_MIGRATION_PLAN.md` + khung thay thế ở 28 tài liệu | FR-10, Q2-1 | — (cần người đọc) | Developer Verified · Independent QA Pending (Antigravity) |

## Yêu cầu của brief → bằng chứng

| Yêu cầu | Bằng chứng |
|---|---|
| Nội dung JSON và CSV thực tế | VD-1 tải file thật và đọc nội dung |
| Chuyển tab, blur, tải nền liên tiếp | VD-1, VD-3, VD-6; `reload.cjs`, gồm bộ hẹn giờ thật 30 giây |
| Đổi tài khoản | VD-2, VD-5; ca ô khoá đang có tiêu điểm lúc tài khoản đổi |
| Save, Cancel | VD-4 |
| Không ghi khoá/token vào log hoặc lưu trữ | VD-3 |
| 503, backoff, Retry-After, đa ngôn ngữ | LT1–LT4 |
| Nhiều thiết bị, trùng, retry | FR-1…FR-5 |
| Consent | FR-6 |
| Cô lập tenant | FR-7, DEEP-09 |
| Bia mộ, Q1 | FR-8, DEEP-03 |
| Bảo toàn nhật ký ôn | FR-1 (đủ mọi lượt), FR-5 (chỉ-thêm) |
| SRS v2 không đổi | FR-9, SRS-01…10 |
| 0001–0016 không đổi | `checksums.sha256`, DEEP-01 |
| 10 → 17, lỗi giả lập, sao lưu/khôi phục | Q2-2 (lỗi ở mọi bước 11…17), G1R-1…3, DEEP-10, REH-01…03 |

## Ngoài phạm vi, không đổi

| Mục | Trạng thái |
|---|---|
| Áp 0011…0017 lên dev (G1), deploy backend (G2), phát hành 0.4.0 (G3) | **Blocked** |
| WP8-F04, thuật toán SRS, Q1, quyền STUDY4 | **Deferred** / không đổi |
