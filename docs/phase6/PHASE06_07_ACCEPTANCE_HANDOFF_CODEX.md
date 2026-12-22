# Phase 06–07 — Bàn giao nghiệm thu tổng hợp cho Codex (checkpoint tích hợp WP8 + G1 0015)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Gửi: Codex (nghiệm thu độc lập) và PO. **Chỉ local, dữ liệu tổng hợp.** Không cần và không được dùng Supabase remote, PAT, secret cloud
> hay dữ liệu STUDY4 thật. Không merge, không deploy, không migration remote. Trạng thái các WP giữ nguyên "Development Complete (Local) —
> Independent QA Pending"; tác giả không tự đánh dấu đã nghiệm thu.

## 1. Đối tượng nghiệm thu

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-integration-wp8-g1` — commit HEAD ghi trong `PHASE6C_INTEGRATION_WP8_G1_REPORT.md` §1 |
| Nền | `codex/integration-g1-0015-wp8` @ `914e748` = WP8 `c1c7654` + G1 0015 bản Codex (`ba88a75`/`e91401b`) — PO chọn bản Codex (2026-12-21) |
| Thành phần | DB 0.3.4 (15 migration, 0011–0015 chỉ local), backend 0.2 + WP8 (34 route), extension 0.4.0 preview (schema 1.3.0, IndexedDB v3), V3.8 Connected + demo |
| Baseline | V3.6 `6f6f8724…ae89`, V3.7 `e0b50920…eaf5` — không đổi |
| Regression trên checkpoint | `PHASE6C_INTEGRATION_WP8_G1_REPORT.md` §3, log `docs/phase6/int-wp8-g1-evidence/` |

## 2. Phạm vi Phase 06–07 và tài liệu từng phần

| Phần | Nội dung | Bàn giao / báo cáo | Finding đang mở |
|---|---|---|---|
| 6B Integration | WP2 chặn trùng/gộp, WP3 Quick Capture/chi tiết/lọc, WP4 backend 0.2 Knowledge Sync, 0013, Q1 (C-12 tự xoá theo), Q2 | `PHASE6B_ACCEPTANCE_HANDOFF.md`, `PHASE6B_*` | `PHASE6B_BACKLOG.md` BL-01…BL-16 |
| WP5 | SRS engine, Review Queue, 4 chế độ ôn, Progress, offline/đa thiết bị | `WP5_ACCEPTANCE_HANDOFF.md`, `WP5_FINDING_REGISTRY.md` | theo registry |
| WP6 + SRS v2 | Session Summary, ôn theo phiên, lịch sử; ADR-0007 phương án A, migration 0014; WP6-F01…F04 | `WP6_ACCEPTANCE_HANDOFF.md`, `PHASE6C_SRS_V2_REPORT.md`, `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` | WP6-F04 (xem §4) |
| WP8 | Dashboard V3.8 Connected chỉ đọc, `/v1/knowledge/progress`, `/due`, bản demo, IDA-07 | `WP8_ACCEPTANCE_HANDOFF.md`, `WP8_FINDING_REGISTRY.md`, `V38_USER_GUIDE.md` | WP8-F01 (QA kiểm thực tế), WP8-F04 (PO chấp nhận → BL-16), WP8-QA-F01…F05 |
| G1 0015 | Ổn định xoá ↔ ingest, ensure_profile, dedup reviewId, guardrail | `G1_STABILIZATION_REPORT.md`, `G1_REQA_HANDOFF.md`, `G1_0015_REQA_ADDENDUM_INTEGRATION.md` | INT-G1-R01…R07 — **tái nghiệm thu do Antigravity** |
| WP7 | Nghiệm thu đa thiết bị trên dev | — | **Tạm hoãn theo PO** — ngoài phạm vi |

**Xung đột vai trò cần PO lưu ý:** Codex là tác giả 0015 được chọn. Đề nghị Codex **không** tự nghiệm thu 0015; phần G1 do Antigravity tái
nghiệm thu (`G1_0015_REQA_ADDENDUM_INTEGRATION.md`). Codex nghiệm thu các phần còn lại và tương tác của chúng với 0015 (mốc `minDb` 0.3.3
cho Dashboard, capability `srsAlgorithmVersion`, FULL 0.3.4).

## 3. Đề nghị kiểm
1. Chạy lại regression đầy đủ trên đúng commit (lệnh ở `CLAUDE.md` → Kiểm thử; DB test cần cluster sạch, `eos_api` NOLOGIN). So số với §3
   báo cáo tích hợp; ghi mọi ca fail/flaky, không đếm skip là pass.
2. Tích hợp WP8 × 0015: `routes.js` giữ `/v1/knowledge/progress`, `/due` (minDb 0.3.3) và `capabilities.srsAlgorithmVersion`;
   `remote-deploy.mjs` FULL 0.3.4; V3.8 báo "Máy chủ chưa nâng cấp" khi DB < 0.3.3 (P5, FE8-4).
3. Bản dựng: FE8-1 (V3.8 đảo ngược đúng byte V3.6; V3.7 không đổi), FE1 (V3.7). SHA ở `V38_USER_GUIDE.md` §1.
4. Quyền riêng tư: dashboard chỉ `GET`; không dữ liệu STUDY4; không điểm/%/dự đoán TOEIC; hai đồng ý riêng; xoá cục bộ ≠ xoá máy chủ.
5. Finding QA WP8 của Antigravity (WP8-QA-F01…F05): xác nhận tái hiện trên checkpoint tích hợp (mã frontend không đổi so với `c1c7654`).
6. Quyết định PO 2026-12-21 đã phản ánh đúng trong tài liệu: WP8-F04 → BL-16 Phase 10; IDA-07-003 FIXED_LOCAL chỉ trên V3.8, prototype giữ
   nguyên (`WPUX_V2_REPORT.md` ghi chú); WP8-F01 cần QA kiểm thực tế.

## 4. Điểm đã biết, không che
- WP6-F04: checkpoint dùng cách đo mới của Codex (không đổi mã side panel). Nguyên nhân gốc (render thay `#view-now` khi tab cập nhật) đã
  được chứng minh trên nhánh tham chiếu `feature/g1-stabilization-0015` nhưng **chưa** đưa vào checkpoint — chờ PO.
- CX-G1-01 (Codex): bản nháp trong "Hiện tại" đọc lại rỗng sau STATE_CHANGED — chưa xác minh; có thể cùng nguyên nhân WP6-F04.
- Rủi ro G1 INT-G1-R01 (xoá phiên ↔ event muộn, split-brain) tái hiện được trên checkpoint — chờ Antigravity và PO.

## 5. Không thuộc phạm vi
G1/G2/G3 thực thi, WP7, WP8c, WP9, WP10, Phase 08 Daily Discovery Automation, mọi thao tác cloud.
