# Phase 6 — Kế hoạch triển khai (Work Packages)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Đã cập nhật theo Phase 6A review của PO (2026-12-17): Q1–Q4, quyết định UX, refinement 1–7, thêm **WP-UX** (sau WP0, trước WP1).
> Hiện trạng: **WP0 đã làm trong phạm vi được phép** (báo cáo `docs/phase6/WP0_REPORT.md`) — dừng chờ PO duyệt. **Chưa** bắt đầu WP-UX hay WP1.
> **Cập nhật tiến độ 2026-12-21:** WP-UX V2 ✔ (PO nghiệm thu); WP1/WP1.1/WP1.2 ✔ local; 6B Integration (WP2–WP4) — *Development Complete —
> Independent QA Pending* (PO chấp nhận, QA độc lập tạm hoãn); **WP5 — Development Complete (Local) — Independent QA Pending**
> (`WP5_ACCEPTANCE_HANDOFF.md`). `GET /v1/knowledge/progress` / `/due` **chuyển sang WP8** (PO duyệt 2026-12-21, WP5-F07).
> **WP6 — Development Complete (Local) — Independent QA Pending** (`WP6_ACCEPTANCE_HANDOFF.md`, nhánh `feature/phase6c-wp6-session-summary`).
> WP5-F02 ("Ôn sớm không giãn") → `ADR-0007` **PO duyệt phương án A (2026-12-21)**: SRS v2 trong extension + migration tiến **0014**
> (DB 0.3.3) — chỉ local (`PHASE6C_SRS_V2_REPORT.md`). Gói G1 = **0011 + 0012 + 0013 + 0014**; phê duyệt này **không** phải phê duyệt
> thực thi G1. WP6-F01 (giữ "Hiện tại"), F02 (TimeStats), F03 (giờ bắt đầu/kết thúc) đã xử lý; F04 theo dõi.
> **Cập nhật 2026-12-21 (sau):** PO chấp nhận WP6 + SRS v2 (Development Complete (Local) — Independent QA Pending), **tạm hoãn WP7**,
> cho phép WP8 song song trên local. **WP8 — Development Complete (Local) — Independent QA Pending** (`WP8_ACCEPTANCE_HANDOFF.md`, nhánh
> `feature/phase6c-wp8-dashboard-v38`): `/v1/knowledge/progress`, `/due` (không migration), V3.8 Connected chỉ đọc + bản demo.
> G1–G4 chưa duyệt. WP7 hoãn; WP8c/WP9/WP10 chưa bắt đầu — chờ PO.
> Mỗi WP kết thúc bằng: test đạt (không skip), tài liệu, commit/push trên nhánh tính năng, báo cáo. Thao tác cloud (migration, deploy, secret, cron, xoá dữ liệu) **luôn** cần phê duyệt riêng.

## 1. Tổng quan giai đoạn

| Giai đoạn | Mục tiêu | WP |
|---|---|---|
| **6A** | Discovery & Architecture — PO chấp nhận định hướng | — |
| **WP0** | Đóng Phase 5B (phần không cần cloud) | WP0 |
| **WP-UX** | Prototype HTML tương tác dựa trên V3.6, dữ liệu demo có nhãn | WP-UX |
| **6B — Knowledge Bank cốt lõi** | Lưu nhanh thủ công, quản lý, tìm kiếm, chuẩn hoá, đồng bộ trường mới, tương thích client cũ | WP1–WP4 |
| **6C — Học và tổng hợp** | Ôn tập SRS, tiến độ, tóm tắt phiên, nghiệm thu đa thiết bị, V3.8 chỉ đọc, gợi ý theo luật E0 | WP5–WP8, WP8c |
| **6D — có điều kiện** | Ghi từ web (sau WP7), AI mô hình (sau PO duyệt chi phí) | WP9, WP10 |

## 2. Work Packages

| WP | Tên | Nội dung | Phụ thuộc | Ước lượng (ngày công, ±30%) | Rủi ro chính |
|---|---|---|---|---|---|
| **WP0** | Đóng Phase 5B (không cloud) | C1 báo cáo 5B; C12 gói phát hành + checksum; kế hoạch Extension ID; nội dung Draft PR 5B; phân loại checklist | — | 0,5 (**đã làm**) | — |
| **WP-UX** | Prototype HTML | Kế hoạch `WPUX_PROTOTYPE_PLAN.md`: 7 màn hình trên nền V3.6 + mô phỏng side panel; không cloud, không AI thật; dữ liệu demo có nhãn; kiểm phím tắt (UX §3.1) ở mức tài liệu | WP0, PO duyệt kế hoạch | 3–4 | Lệch design system → dùng lại CSS/khung V3.6 |
| **WP1** | Data model 1.3.0 + DB 0.3.0 | `DATA_SCHEMA` 1.3.0 (`constants.js` → `build-schema`); IndexedDB v3 (store `knowledgeDrafts`, `rejectedSuggestions`, `reviewLog`); migration tiến `0011_knowledge_bank_v2` (+ C8 `touch_device`, sự kiện `REVIEW_GRADED`, `sense_key`, quyền sở hữu cột theo schema, chiếu theo schema thiết bị); pgTAP `070`; contract 1.0–1.3 + ma trận tương thích (Architecture §3.2) + kiểm nhất quán tự động (§10); ADR-0006 (SRS nhật ký chỉ-thêm) | WP0, WP-UX | 4 | Mất trường khi client cũ sửa → thiết kế §3.2 + test bắt buộc |
| **WP2** | Chuẩn hoá & chặn trùng | N1–N4; `senseKey`; trùng mục / khác nghĩa / gần trùng; gộp thủ công có bia mộ | WP1 | 2 | Lemma theo luật sai → chỉ gợi ý |
| **WP3** | Quick Capture (thủ công) + Detail + Search/Filter | Nút + phím tắt mở form trống (sau kiểm xung đột); **không** menu chuột phải / vùng chọn (Q2); form theo nhóm; Detail; lọc nâng cao, bỏ dấu; cài đặt ẩn AI | WP1, WP2 | 3,5 | Giữ layout 280–600 px |
| **WP4** | Đồng bộ trường mới + quyền riêng tư | Outbox loại trừ draft/rejected; backend 0.2.0; mã lỗi mới; `upgrade_recommended`; xoá theo nhóm/khoảng ngày; xuất JSON/CSV (không chứa bản nháp) | WP1 | 3 | Thứ tự deploy **DB → backend → extension** |
| **WP5** | Ôn tập SRS + Knowledge Progress | Nhật ký ôn chỉ-thêm, phát lại xác định, clock skew, timestamp bằng nhau; "Ôn 5 phút"; tiến độ trong tab Ôn tập với ngưỡng đủ dữ liệu (`/v1/knowledge/progress`, `/due` → WP8, PO 2026-12-21) | WP1, WP4 | 3 | Sai thứ tự phát lại → bảng giá trị + test hoán vị |
| **WP6** | Session Learning Summary | Chấm thông báo nhẹ; đếm mục theo phiên; chỉ thống kê mô tả; ôn ngay theo phiên; lịch sử tính từ nguồn gốc (không migration) | WP3, WP5 | 1,5 | Lỡ suy luận điểm yếu → kiểm danh sách cụm cấm |
| **WP7** (hoãn — PO 2026-12-21) | Nghiệm thu đa thiết bị + ngoại tuyến + trùng lặp cloud | C5, C6 bằng dữ liệu tổng hợp trên dev; phần tự động hoá được chạy cục bộ (2 context Playwright) | WP4, WP5; PO duyệt (G3) | 2 | Cần PAT đọc + ghi dữ liệu tổng hợp |
| **WP8** ✔ local | Dashboard V3.8 Connected (chỉ đọc) — *Development Complete (Local), QA độc lập chờ* | `GET /v1/knowledge/progress`, `/due` (chuyển từ WP5 — backend 0.2.x, G2); `frontend/src`: Kho tri thức, Tiến độ, Ôn tập (xem mục đến hạn); dựng `english-os-v3.8-connected-lac.html`; FE1 kiểm đảo ngược từng byte V3.6 | WP4, WP5 | 3 | Không có ghi (Q1) |
| **WP8c** | Gợi ý chờ duyệt (E0) | Bộ luật trên máy, hàng chờ draft, review UI, provenance `generator=rules`, tín hiệu strong/weak, chống gợi ý lại | WP3, WP4 | 3 | Giấy phép danh sách từ → chỉ dùng danh sách tự soạn |
| **WP9** | Ghi từ web (6D) | Web thành "thiết bị" đồng bộ | **WP7 đạt** + PO duyệt | 3 | Xung đột đa thiết bị |
| **WP10** | AI mô hình (6D) | E1 hoặc E2 theo quyết định PO | PO duyệt chi phí, điều khoản, đồng ý `ai_processing` | 4+ | Chi phí, dữ liệu, chất lượng |

Đã bỏ khỏi kế hoạch hiện tại: spike Chrome built-in AI (WP8b cũ) — theo Q3.

**Tổng:** WP-UX ~3,5; 6B ~12,5; 6C ~12,5 ngày công. 6D chưa ước lượng chắc.

## 3. Thứ tự và đường găng

```
WP0 ─► WP-UX ─► WP1 ─┬─► WP2 ─► WP3 ─┬─► WP6
                     │               └─► WP8c
                     └─► WP4 ─┬─► WP5 ─► WP8
                              └─► WP7 ─(đạt)─► WP9 (6D)
```

- **Đường găng:** WP0 → WP-UX → WP1 → WP4 → WP5 → WP8.
- **Song song được:** WP2/WP3 với WP4.
- **Cửa phê duyệt:**
  - G0: PO duyệt kế hoạch WP-UX và báo cáo WP0 (hiện tại);
  - G1: áp migration `0011` lên dev (nay là gói 0011–0017 — `WP1_G1_MIGRATION_PLAN.md`);
  - G2: deploy `eos-api` 0.2.0;
  - G3: dữ liệu tổng hợp lên dev cho WP7;
  - R1: phát hành extension 0.4.0 (`RELEASE_0_4_0_PLAN.md`);
  - G4: ghi từ web (WP9);
  - G5: AI mô hình (WP10).

## 4. Rủi ro tổng hợp

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Vi phạm nội dung STUDY4 | Thấp (sau Q2) | Cao | Chỉ nhập thủ công; nhắc trong form; quét payload/xuất trong test |
| Client cũ làm mất trường mới | Trung bình | Cao | Architecture §3.2: chiếu theo schema thiết bị + quyền sở hữu cột; ma trận contract |
| Gộp nhầm mục khác nghĩa | Trung bình | Trung bình | `senseKey`; không tự gộp |
| Sai lệch SRS đa thiết bị | Thấp | Trung bình | Nhật ký chỉ-thêm + thứ tự xác định |
| Gợi ý luật bị hiểu là "AI chắc chắn" | Trung bình | Trung bình | Không %, nhãn "gợi ý tự động", công tắc ẩn |
| Mất/hồi sinh dữ liệu đa thiết bị | Thấp–Trung bình | Cao | WP7 trước khi mở ghi từ web |
| Đổi Extension ID làm mất dữ liệu cục bộ | Thấp (nếu theo kế hoạch WP0) | Cao | `WP0_EXTENSION_ID_PLAN.md`: giữ đường dẫn; chỉ đổi khi có quy trình xuất/nhập đã kiểm |
| Phạm vi phình to | Trung bình | Trung bình | Duyệt theo cửa G0–G5 |
| Chi phí ngoài ý muốn | Thấp | Cao | Không dịch vụ trả phí khi chưa duyệt |

## 5. Quy tắc nhánh / phát hành

- Nhánh xếp chồng: `feature/phase5b-supabase-cloud` → `feature/phase6a-discovery` (6A + WP0) → `feature/phase6-wpux` → `feature/phase6b-knowledge-core` → …
- Không can thiệp nhánh `codex/*`. Không merge hay force push.
- Phiên bản dự kiến: extension 0.4.0 (schema client 1.3.0); DB 0.3.0; `eos-api` 0.2.0; dashboard V3.8 Connected.
