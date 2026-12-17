# Phase 6 — Kế hoạch triển khai (Work Packages)

> Bản đề xuất cho PO duyệt. **Chưa bắt đầu Implementation.**
> Mỗi WP kết thúc bằng: test đạt (không skip), tài liệu, commit/push trên nhánh tính năng, báo cáo. Thao tác cloud (migration, deploy) **luôn** cần phê duyệt riêng và PAT mới.

## 1. Tổng quan giai đoạn

| Giai đoạn | Mục tiêu | WP |
|---|---|---|
| **6A** (xong khi PO duyệt bộ tài liệu này) | Discovery & Architecture | — |
| **6B — Knowledge Bank cốt lõi (local-first, không AI ngoài máy)** | Lưu nhanh, quản lý, tìm kiếm, chuẩn hoá, đồng bộ trường mới | WP0, WP1, WP2, WP3, WP4 |
| **6C — Học và tổng hợp** | Ôn tập SRS, tiến độ, tóm tắt phiên, V3.8, nghiệm thu đa thiết bị; spike AI trên máy | WP5, WP6, WP7, WP8 |
| **6D — AI mở rộng (có điều kiện)** | AI qua backend (BYOK), insight | WP9 |

## 2. Work Packages

| WP | Tên | Nội dung | Phụ thuộc | Ước lượng (ngày công, ±30%) | Rủi ro chính |
|---|---|---|---|---|---|
| **WP0** | Đóng Phase 5B | C1, C2, C11, C12 trong `PHASE5B_CLOSEOUT_CHECKLIST.md`. Tạo PR 5B nếu PO yêu cầu | PO quyết định | 0,5 | Cần PAT đọc để xác minh xoá E7 |
| **WP1** | Data model 1.3.0 + DB 0.3.0 | `DATA_SCHEMA` 1.3.0 (`constants.js` → `build-schema`); IndexedDB v3 + migration; migration tiến `0011_knowledge_bank_v2` (+ C8 `touch_device`); pgTAP `070`; contract nhóm I 1.0–1.3; catalog/schema export; ADR-0006 (SRS) | WP0 (C1) | 3 | Lệch giữa client và máy chủ; enum mới phá client 1.2 → kiểm `_ignored` / tương thích |
| **WP2** | Chuẩn hoá & chặn trùng | N1–N4 (client) + `normalized_key` (DB); UI trùng chắc / khác loại / gần trùng; thao tác "gộp" có bia mộ | WP1 | 2 | Lemma theo luật sai → chỉ cảnh báo, không tự gộp |
| **WP3** | Quick Capture + Knowledge Detail + Search/Filter (extension) | Nút, menu chuột phải (`contextMenus`), phím tắt (`commands`), form theo loại, Detail, bộ lọc nâng cao, bỏ dấu khi tìm; giới hạn cụm ≤ 6 từ trên STUDY4 (sau khi PO trả lời Q2) | WP1, WP2 | 4 | Quyền manifest mới (`contextMenus`) → cập nhật tài liệu quyền riêng tư; giữ layout 280–600 px |
| **WP4** | Đồng bộ trường mới + quyền riêng tư | Outbox loại trừ draft/rejected; backend 0.2.0 nhận/trả trường mới; mã lỗi mới; xoá theo loại/khoảng ngày; xuất JSON/CSV | WP1 | 2,5 | Thứ tự deploy: **DB → backend → extension** để client mới không bị từ chối |
| **WP5** | Ôn tập SRS + Knowledge Progress | Thuật toán §5 Architecture; "Ôn 5 phút với LAC"; tab tiến độ; `GET /v1/knowledge/progress`, `/due` | WP1, WP4 | 3 | Xung đột srs đa thiết bị → ngoại lệ có chủ đích (ADR-0006) |
| **WP6** | Session Learning Summary | Thẻ sau phiên; đếm mục theo `source.sessionId`; chỉ thống kê mô tả | WP3 | 1,5 | Vô tình "suy luận điểm yếu" → review nội dung theo PRD §6 |
| **WP7** | Nghiệm thu đa thiết bị + ngoại tuyến + trùng lặp cloud | Kịch bản C5, C6 bằng dữ liệu tổng hợp trên dev; tự động hoá phần làm được (2 context Playwright cục bộ) | WP4; PO duyệt kế hoạch dữ liệu tổng hợp trên cloud | 2 | Cần PAT đọc và ghi dữ liệu tổng hợp trên dev |
| **WP8** | Dashboard V3.8 Connected | `frontend/src` thêm trang Kho tri thức thật (đọc), Tiến độ, Ôn tập (đọc mục đến hạn); dựng `english-os-v3.8-connected-lac.html` (V3.6 baseline giữ nguyên; FE1 kiểm đảo ngược từng byte) | WP4, WP5; Q1 | 3 | Ghi từ web phụ thuộc Q1 → mặc định chỉ đọc |
| **WP8b** | Spike AI trên máy (E1) | 1–2 ngày: kiểm Chrome built-in AI trên máy người dùng, đo chất lượng trên ≥ 30 văn bản tự viết; báo cáo go/no-go | WP3 | 1,5 | Không sẵn có trên phần cứng người dùng → giữ `rules` |
| **WP8c** | AI Extraction Review (rules + chrome_builtin) | Provider abstraction, hàng chờ draft, review UI, provenance, chống gợi ý lại | WP8b = go | 3 | Chất lượng tiếng Việt; người dùng dán nội dung STUDY4 → cảnh báo |
| **WP9** | AI qua backend (BYOK) — 6D | `POST /v1/ai/extract`, đồng ý `ai_processing`, hạn mức, Vault cho key, insight P3 | PO duyệt chi phí + điều khoản provider | 4 | Chi phí, điều khoản dữ liệu, lộ key |

**Tổng 6B:** khoảng 12 ngày công. **6C:** khoảng 14,5 ngày công, gồm WP8b/8c nếu go. **6D:** khoảng 4 ngày công.

## 3. Thứ tự và đường găng

```
WP0 ─► WP1 ─┬─► WP2 ─► WP3 ─┬─► WP6
            │               └─► WP8b ─(go)─► WP8c ─► (6D) WP9
            └─► WP4 ─┬─► WP5 ─► WP8
                     └─► WP7
```

- **Đường găng:** WP0 → WP1 → WP4 → WP5 → WP8.
- **Song song được:** WP2/WP3 với WP4 (cùng phụ thuộc WP1).
- **Cửa phê duyệt cloud:**
  - G1: sau WP1, áp migration `0011` lên dev;
  - G2: sau WP4, deploy `eos-api` 0.2.0;
  - G3: WP7, dữ liệu tổng hợp lên dev;
  - G4: WP9, chi phí AI.

## 4. Rủi ro tổng hợp

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Vi phạm nội dung STUDY4 qua Quick Capture/AI | Trung bình | Cao | Giới hạn cụm ngắn, không lưu câu, cảnh báo khi dán, không có "gửi trang cho AI"; PO xác nhận Q2 |
| AI bịa hoặc sai | Cao (nếu dùng AI) | Trung bình | Chỉ bản nháp, neo vào đầu vào, người dùng duyệt từng mục, ngưỡng 60% trước khi mở rộng |
| Lệch schema client/máy chủ khi nâng cấp | Trung bình | Cao | Thứ tự deploy DB → backend → extension; contract test 1.0–1.3; tương thích ngược |
| Mất hoặc hồi sinh dữ liệu đa thiết bị | Thấp–Trung bình | Cao | WP7 trước khi mở ghi từ web; bia mộ; không LWW với trường nội dung |
| Phụ thuộc phần cứng cho AI trên máy | Cao | Thấp | `rules` luôn có; AI là tuỳ chọn |
| Phạm vi phình to | Trung bình | Trung bình | Duyệt theo giai đoạn 6B → 6C → 6D; mỗi WP có tiêu chí nghiệm thu riêng |
| Chi phí ngoài ý muốn | Thấp | Cao | Không đăng ký dịch vụ trả phí; WP9 chỉ sau phê duyệt |

## 5. Quy tắc nhánh / phát hành

- **Nhánh:**
  - Mỗi giai đoạn một nhánh xếp chồng: `feature/phase6a-discovery` → `feature/phase6b-knowledge-core` → …
  - Không can thiệp nhánh `codex/*`.
  - Không merge hay force push.
- **Phiên bản:**
  - extension 0.4.0 (schema client 1.3.0);
  - DB 0.3.0;
  - `eos-api` 0.2.0;
  - dashboard V3.8 Connected.
