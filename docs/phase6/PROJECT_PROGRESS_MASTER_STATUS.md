# ENGLISH OS — Trạng thái tổng thể dự án

Ngày 2026-12-26. Nguồn chính: `feature/phase6c-final-remediation` @ `819adc6`. Tài liệu này chỉ tổng hợp, không thay báo cáo gốc.

**Đọc nguồn thông tin như sau**

| Nhãn | Nghĩa |
|---|---|
| Đã kiểm | Tôi kiểm trực tiếp ngày 2026-12-26: Git, checksum, mã nguồn, tài liệu |
| Báo cáo | Số liệu do một Agent ghi trong báo cáo của họ. Phiên này **không chạy lại test** |
| Suy luận | Kết luận tôi rút ra từ các nguồn trên |
| Chưa kiểm | Không có bằng chứng |

SHA, nhánh, trạng thái PR trong tài liệu này là **Đã kiểm**. Mọi con số test là **Báo cáo**.

**Trạng thái dùng trong bảng.** *Developer Verified*: người viết mã tự kiểm đạt. *Independent QA Pending*: Developer Verified nhưng QA độc lập chưa kiểm bản hiện tại. *QA đạt ở local, chờ PO*: QA độc lập đã kiểm bản `819adc6` ở local và đạt; chưa chạy trên cloud, PO chưa chấp nhận. *Accepted*: có quyết định PO được ghi lại. *Developer Verified không phải là Accepted.*

## 1. Bức tranh chung

- Phần phát triển 6B và 6C (trừ WP7) đã xong ở máy local. Chưa phần nào của 6B/6C chạy trên Supabase dev.
- Dev vẫn ở DB 0.2.0, `eos-api` 0.1.0, extension 0.3.1 (Báo cáo, lần kiểm cuối 2026-12-17; hôm nay không truy cập remote).
- Bản `819adc6`: Antigravity nghiệm thu phần database và gói 0011–0017 ở local, **CONDITIONAL GO** (`5da0be1`). Codex nghiệm thu ứng dụng ở local, **PASS** (`c4f5fe3`, 1143/1143). PO chưa chấp nhận dứt điểm.
- `main` chỉ có baseline và tài liệu Phase 1. Bốn PR xếp chồng (#1–#4) đang mở, chưa merge; từ 5B trở đi chưa có PR.
- **Master Roadmap "Phase 00–10" không có trong repo.** Tôi đã tìm ở mọi nhánh và lịch sử thêm file. Chỉ có câu nhắc tên trong `PHASE6B_PARALLEL_PLAN.md`. Phase 07 được PO nói gồm WP5; Phase 08 có mục tiêu theo brief của PO ngày 2026-12-26. Kế hoạch chi tiết hiện hành là `PHASE6_IMPLEMENTATION_PLAN.md`.

## 2. Bảng tổng hợp

| Mốc | Nội dung | Trạng thái | Commit cuối |
|---|---|---|---|
| Phase 00 | Khởi đầu / baseline V3.6 | NOT VERIFIED | `70e9cb8` |
| Phase 1 | Khảo sát STUDY4 và kiến trúc extension | COMPLETED | `70e9cb8` |
| Phase 2 / 2.1 | LAC Copilot thu thập cục bộ | DEVELOPER VERIFIED | `3d5ebdc` |
| Phase 3 | Tích hợp thực tế và QA extension | DEVELOPER VERIFIED | `aad77aa` |
| Phase 4 | Database trung tâm | DEVELOPER VERIFIED | `c6914fa` |
| Phase 5 | Backend, đăng nhập OTP, đồng bộ | DEVELOPER VERIFIED | `4a4cade` |
| Phase 5B | Đưa lên Supabase dev | ACCEPTED | `5a6c606` |
| Phase 6A + WP0 | Khảo sát, PRD, kiến trúc kho kiến thức; đóng 5B | ACCEPTED | `ca38004` |
| WP-UX V2 | Prototype tương tác | ACCEPTED | `14653aa` |
| 6B · WP1, 1.1, 1.2 | Mô hình Knowledge 1.3, nhật ký ôn | ACCEPTED | `43ef851` |
| 6B · WP2, WP3 | Chặn trùng, Lưu nhanh, chi tiết, tìm kiếm | QA ĐẠT Ở LOCAL, CHỜ PO | `c598cb0` |
| 6B · WP4 | Đồng bộ kiến thức, quyền riêng tư | QA ĐẠT Ở LOCAL, CHỜ PO | `59794ef` |
| 6C · WP5 | Ôn tập thông minh (Phase 07) | QA ĐẠT Ở LOCAL, CHỜ PO | `490d0b6` |
| 6C · WP6 + SRS v2 | Tổng kết phiên; ôn sớm không giãn | QA ĐẠT Ở LOCAL, CHỜ PO | `944fec8` |
| 6C · WP7 | Nghiệm thu đa thiết bị trên cloud | DEFERRED | — |
| 6C · WP8 | Dashboard V3.8 | QA ĐẠT Ở LOCAL, CHỜ PO | `c1c7654` |
| G1 Stabilization + tích hợp WP8 | Migration 0015 bản Codex | DEVELOPER VERIFIED | `b433212` |
| Phase 6C Final Stabilization | Migration 0016, sửa UI | DEVELOPER VERIFIED | `ac005a5` |
| Phase 6C Final Remediation | Migration 0017, sửa 5 finding | QA ĐẠT Ở LOCAL, CHỜ PO | `819adc6` |
| G1 | Áp 0011–0017 lên dev | PO báo xong 2026-12-27; **NOT VERIFIED**: chưa có bằng chứng trong repo (`docs/mvp/G1B_HAU_KIEM.md`) | — |
| G2 · G3 · R1 | Deploy backend 0.2; dữ liệu tổng hợp WP7; phát hành 0.4.0 | BLOCKED | — |
| 6C · WP8c | Gợi ý theo luật E0 | DEVELOPMENT COMPLETE (LOCAL), PO đã ghi nhận, chờ QA độc lập | — |
| 6D · WP9, WP10 | Ghi từ web; AI mô hình | PLANNED | — |
| Phase 08 | Daily Discovery Automation | P8-WP0, WP1a, WP1b xong; kho `english-os-daily` chạy tay được; lịch đã bật, WP1c chạy đến 2027-01-09 | — |
| Email Notification | Nhắc học, nhắc ôn, báo cáo tuần. Hoãn: mục tiêu TOEIC, lỗi đồng bộ | DEVELOPER VERIFIED (LOCAL), chờ QA độc lập; chưa lên cloud, chưa gửi thư thật (`docs/mvp/EMAIL_NOTIFICATION_PLAN.md`) | `feature/email-notifications` |
| Phase 09, 10 | Không có tài liệu | NOT VERIFIED | — |

`PARTIALLY COMPLETED` áp cho **toàn Phase 6C** (WP5, WP6, WP8, WP8c xong ở local; WP7 hoãn).

## 3. Chi tiết từng mốc

### Phase 00 — Khởi đầu / baseline V3.6

**NOT VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Có giao diện nền ENGLISH OS V3.6 làm chuẩn thiết kế. |
| Đã triển khai | File V3.6 (SHA `6f6f8724…ae89`), mọi trang dùng dữ liệu mẫu. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `main` @ `70e9cb8` |
| Phiên bản | V3.6 |
| Test tự động | Không có bộ test riêng; hash được kiểm trong test extension/backend |
| QA độc lập | Hash được cả hai QA xác nhận không đổi |
| Finding còn mở | IDA-07-001…004 (chỉ sửa ở V3.8, V3.6 đóng băng) |
| Phụ thuộc | — |
| Quyết định PO | Baseline được bảo vệ, không sửa |
| Còn lại | Repo không có tài liệu mô tả Phase 00; tên gọi này lấy từ câu "Master Roadmap Phase 00–10" |

### Phase 1 — Khảo sát STUDY4 và kiến trúc extension

**COMPLETED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Hiểu DOM, sự kiện, tính khả thi; đề xuất kiến trúc LAC Copilot. |
| Đã triển khai | 4 tài liệu `STUDY4_*`, probe DOM, `LAC_COPILOT_ARCHITECTURE.md`. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `main` @ `70e9cb8` |
| Phiên bản | — |
| Test tự động | Không (tài liệu) |
| QA độc lập | Antigravity IDA-01 (rà selector) |
| Finding còn mở | Điều khoản STUDY4 về tự đọc kết quả chưa xác nhận |
| Phụ thuộc | — |
| Quyết định PO | PO cho sang Phase 2 |
| Còn lại | — |

### Phase 2 / 2.1 — LAC Copilot thu thập cục bộ

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Extension MV3 ghi phiên học trên STUDY4, lưu trên máy. |
| Đã triển khai | Theo dõi phiên, thời gian, side panel, xuất/nhập JSON, xoá dữ liệu. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `claude/zen-darwin-ww7sa7` @ `3d5ebdc` (PR #1 đang mở) |
| Phiên bản | ext 0.1.0 → 0.1.1 |
| Test tự động | 158/158 (112 unit, 20 DOM, 26 E2E) |
| QA độc lập | Antigravity IDA-02: có finding, đã sửa ở WP1.2 |
| Finding còn mở | — |
| Phụ thuộc | Phase 1 |
| Quyết định PO | PO cho sang Phase 3; PR #1 chưa merge |
| Còn lại | Merge vào `main` |

### Phase 3 — Tích hợp thực tế và QA extension

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Chịu được nhiều bố cục STUDY4; ghi kết quả, câu cần ôn, kiến thức. |
| Đã triển khai | Engine tương thích, kết quả, chữa đề, di trú dữ liệu. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase3-integration` @ `aad77aa` (PR #2 đang mở) |
| Phiên bản | ext 0.2.0 |
| Test tự động | 206/206 |
| QA độc lập | Antigravity IDA-03: finding đã sửa ở WP1.2 |
| Finding còn mở | Kiểm trên STUDY4 thật mới có 1 bài (E7, Phase 5B) |
| Phụ thuộc | Phase 2 |
| Quyết định PO | Báo cáo tự kết luận CONDITIONAL PASS |
| Còn lại | Checklist STUDY4 thật; merge |

### Phase 4 — Database trung tâm

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Schema `eos`, RLS, nhập idempotent, xoá, xuất. |
| Đã triển khai | 9 migration đầu, 18 bảng, RLS mọi bảng. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase4-central-database` @ `c6914fa` (PR #3 đang mở) |
| Phiên bản | DB 0.1.0 |
| Test tự động | Có trong tổng Phase 5 |
| QA độc lập | Antigravity IDA-04: finding đã sửa ở 0012 |
| Finding còn mở | — |
| Phụ thuộc | Phase 3 |
| Quyết định PO | Báo cáo tự kết luận CONDITIONAL PASS |
| Còn lại | Merge |

### Phase 5 — Backend, đăng nhập OTP, đồng bộ

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | API `eos-api`, xác thực, đồng bộ lô bền, trang V3.7. |
| Đã triển khai | Migration 0010, extension 0.3.0, V3.7. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase5-backend-sync` @ `4a4cade` (PR #4 đang mở) |
| Phiên bản | backend 0.1.0, DB 0.2.0, ext 0.3.0 |
| Test tự động | 528/528 |
| QA độc lập | Antigravity IDA-05: đã sửa trong mã, chưa có trên dev |
| Finding còn mở | IDA-05-004 (proxy thật, TD-04) |
| Phụ thuộc | Phase 4 |
| Quyết định PO | CONDITIONAL PASS (tự kết luận) |
| Còn lại | Merge |

### Phase 5B — Đưa lên Supabase dev

**ACCEPTED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Chạy thật trên `english-os-dev`. |
| Đã triển khai | 10 migration, `eos-api` v1, đồng bộ dữ liệu tổng hợp S1–S9, một bài STUDY4 do Computer Use thao tác (E7–E9). |
| Đang làm / chưa triển khai | Cron, đóng đăng ký mới, xử lý dữ liệu E7. |
| Nhánh, commit | `feature/phase5b-supabase-cloud` @ `5a6c606` (mã chấp nhận `f145047`; chưa có PR) |
| Phiên bản | ext 0.3.1, DB 0.2.0, backend 0.1.0 |
| Test tự động | Smoke 5/5, S1–S9, E7–E9 |
| QA độc lập | Antigravity IPV-04: PASS phần local |
| Finding còn mở | IDA-06-004 (C2, C7, C11); C3, C9, C10 |
| Phụ thuộc | Phase 5 |
| Quyết định PO | **PO chấp nhận trong phạm vi Development** tại `f145047` |
| Còn lại | Các mục checklist đóng 5B chờ PO |

### Phase 6A + WP0 — Khảo sát, PRD, kiến trúc kho kiến thức; đóng 5B

**ACCEPTED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Định hướng Personal Knowledge Bank (R1–R14). |
| Đã triển khai | 8 tài liệu 6A, gói phát hành 5B, kế hoạch Extension ID. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase6a-discovery` @ `ca38004` |
| Phiên bản | — |
| Test tự động | Không (tài liệu) |
| QA độc lập | Antigravity IDA-07/08 |
| Finding còn mở | — |
| Phụ thuộc | 5B |
| Quyết định PO | **PO chấp nhận định hướng**, quyết Q1–Q4 |
| Còn lại | — |

### WP-UX V2 — Prototype tương tác

**ACCEPTED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Chốt UX trước khi code. |
| Đã triển khai | Prototype 7 màn hình, dữ liệu minh hoạ. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase6-wpux` @ `14653aa` |
| Phiên bản | V2 |
| Test tự động | Playwright + axe |
| QA độc lập | Antigravity IPV-04: CONDITIONAL PASS |
| Finding còn mở | SRS trong prototype khác ADR-0007 (giữ nguyên theo PO) |
| Phụ thuộc | 6A |
| Quyết định PO | **PO nghiệm thu 2026-12-18** |
| Còn lại | — |

### 6B · WP1, 1.1, 1.2 — Mô hình Knowledge 1.3, nhật ký ôn

**ACCEPTED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Mở rộng kho kiến thức mà không làm hỏng client cũ. |
| Đã triển khai | Schema 1.3.0, IndexedDB v3, migration 0011, 0012. |
| Đang làm / chưa triển khai | Áp lên dev (G1). |
| Nhánh, commit | `feature/phase6b-wp1` @ `f64d572`; `feature/phase6b-wp1-2` @ `43ef851` |
| Phiên bản | ext 0.4.0 (chưa phát hành), DB 0.3.1 |
| Test tự động | 653 → 739 → 831 |
| QA độc lập | WP1 NO-GO → WP1.2: Antigravity PASS, Codex CONDITIONAL PASS |
| Finding còn mở | TD-01…TD-12 còn hiệu lực một phần |
| Phụ thuộc | WP-UX |
| Quyết định PO | **PO chấp nhận WP1.2, phạm vi local** (2026-12-21, ghi trong IDA-09) |
| Còn lại | G1 |

### 6B · WP2, WP3 — Chặn trùng, Lưu nhanh, chi tiết, tìm kiếm

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R1–R5, R14. |
| Đã triển khai | Lưu nhanh, 10 loại mục, gộp thủ công, tìm bỏ dấu, ẩn gợi ý. |
| Đang làm / chưa triển khai | Đo 10 giây với người dùng (K2), phím tắt trên máy thật (K14). |
| Nhánh, commit | `feature/phase6b-wp2-wp3` @ `0a97405` → `feature/phase6b-integration` @ `c598cb0` |
| Phiên bản | ext 0.4.0 |
| Test tự động | 948/948 (sau tích hợp 6B) |
| QA độc lập | Codex kiểm mẫu Kho PASS trên `ac005a5` và `819adc6` (local) |
| Finding còn mở | BL-01…BL-04 |
| Phụ thuộc | WP1 |
| Quyết định PO | Chấp nhận ở trạng thái Development Complete |
| Còn lại | QA lại, đo người dùng |

### 6B · WP4 — Đồng bộ kiến thức, quyền riêng tư

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R10–R12. |
| Đã triển khai | Backend 0.2.0, migration 0013, xoá theo nhóm, CSV. |
| Đang làm / chưa triển khai | Deploy (G2). |
| Nhánh, commit | `feature/phase6b-wp4` @ `59794ef` → `feature/phase6b-integration` |
| Phiên bản | backend 0.2.0, DB 0.3.2 |
| Test tự động | 948/948 |
| QA độc lập | Antigravity (0011–0016) PASS trên `ac005a5` |
| Finding còn mở | BL-05…BL-09, TD-02…TD-04 |
| Phụ thuộc | WP1 |
| Quyết định PO | Chấp nhận ở trạng thái Development Complete; Q1 tự xoá, Q2 gộp vào G1 |
| Còn lại | G1 → G2 |

### 6C · WP5 — Ôn tập thông minh (Phase 07)

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R6, R7. |
| Đã triển khai | Tab Ôn tập, 5 chế độ dùng được, hàng đợi, tiến độ. |
| Đang làm / chưa triển khai | "Nghe và đoán từ" chỉ là concept. |
| Nhánh, commit | `feature/phase6c-wp5-smart-review` @ `490d0b6` |
| Phiên bản | ext 0.4.0 |
| Test tự động | 990/990 |
| QA độc lập | Codex PASS WP5-E9/E13 trên `ac005a5` và `819adc6` (local) |
| Finding còn mở | WP5-F03, F08, F10, F13, F14 trì hoãn |
| Phụ thuộc | WP1, WP4 |
| Quyết định PO | Chấp nhận ở trạng thái Development Complete (Local) |
| Còn lại | QA lại; đa thiết bị trên cloud |

### 6C · WP6 + SRS v2 — Tổng kết phiên; ôn sớm không giãn

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R8; ADR-0007. |
| Đã triển khai | Chấm thông báo, tổng kết, lịch sử, migration 0014. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase6c-wp6-session-summary` @ `944fec8` |
| Phiên bản | DB 0.3.3, SRS 2 |
| Test tự động | 1045/1045 |
| QA độc lập | Codex PASS WP6-F04; Antigravity: 0 sai lệch JS↔SQL (trên `ac005a5`) |
| Finding còn mở | WP6-F04 theo dõi |
| Phụ thuộc | WP3, WP5 |
| Quyết định PO | **ADR-0007 phương án A được duyệt**; WP6 chấp nhận ở trạng thái Development Complete |
| Còn lại | QA lại |

### 6C · WP7 — Nghiệm thu đa thiết bị trên cloud

**DEFERRED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | C5, C6, L4, L5, K10 trên dev. |
| Đã triển khai | — |
| Đang làm / chưa triển khai | Toàn bộ. |
| Nhánh, commit | — |
| Phiên bản | — |
| Test tự động | — |
| QA độc lập | — |
| Finding còn mở | — |
| Phụ thuộc | G1, G2 và cửa dữ liệu tổng hợp |
| Quyết định PO | **PO hoãn 2026-12-21** |
| Còn lại | Toàn bộ |

### 6C · WP8 — Dashboard V3.8

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R13, chỉ đọc. |
| Đã triển khai | Kho, Ôn tập, Tiến độ, Lịch sử với dữ liệu máy chủ; bản demo. |
| Đang làm / chưa triển khai | Trang mẫu còn lại (Digest, Coach, Góc giải trí, STUDY4 Copilot). |
| Nhánh, commit | `feature/phase6c-wp8-dashboard-v38` @ `c1c7654` |
| Phiên bản | V3.8; backend 0.2.0 thêm 2 route |
| Test tự động | 1059/1059 |
| QA độc lập | Antigravity CONDITIONAL PASS → 10/10 probe đạt trên `ac005a5` |
| Finding còn mở | WP8-F04 (Phase 10) |
| Phụ thuộc | WP4, WP5 |
| Quyết định PO | Chấp nhận ở trạng thái Development Complete; WP8-F04 hoãn |
| Còn lại | Deploy sau G1, G2 |

### G1 Stabilization + tích hợp WP8 — Migration 0015 bản Codex

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Đóng G1-F-01…04. |
| Đã triển khai | 0015, nhánh tích hợp. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `codex/dev-g1-stabilization-0015` @ `e91401b`; `feature/phase6c-integration-wp8-g1` @ `b433212` |
| Phiên bản | DB 0.3.4 |
| Test tự động | 1062/1062 |
| QA độc lập | Antigravity: 0015 CONDITIONAL PASS (phải đi kèm 0016) |
| Finding còn mở | INT-G1-R01…R07 → 0016 |
| Phụ thuộc | WP8 |
| Quyết định PO | **PO chọn bản Codex**; bản Claude `ca7a6e1` chỉ tham chiếu |
| Còn lại | — |

### Phase 6C Final Stabilization — Migration 0016, sửa UI

**DEVELOPER VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Đóng finding đã tái hiện trước khi tái nghiệm thu. |
| Đã triển khai | 0016, sửa side panel và V3.8. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase6c-final-stabilization` @ `ac005a5` |
| Phiên bản | DB 0.3.5 |
| Test tự động | 1115/1115 (cả hai QA chạy lại đạt) |
| QA độc lập | **Codex FAIL** (3 finding); **Antigravity: G1 Local GO** (3 finding không chặn) |
| Finding còn mở | Chuyển sang Final Remediation |
| Phụ thuộc | tích hợp WP8 |
| Quyết định PO | Không chấp nhận G1 GO |
| Còn lại | — |

### Phase 6C Final Remediation — Migration 0017, sửa 5 finding

**QA ĐẠT Ở LOCAL, CHỜ PO**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Đóng CX-FS-01…03, G1-FINAL-F01…F03. |
| Đã triển khai | 0017, giữ nội dung chưa lưu, 55P03 → 503, runbook thống nhất. |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | `feature/phase6c-final-remediation` @ `819adc6` (mã `d8e0f29`) |
| Phiên bản | DB 0.3.6, backend 0.2.0, ext 0.4.0 |
| Test tự động | 1143/1143; E2E 450/450 |
| QA độc lập | **Antigravity: 0017 PASS, gói 0011–0017 PASS local** (`5da0be1`; 551/551 DB). **Codex: PASS local** (`c4f5fe3`; 1143/1143) |
| Finding còn mở | Không còn. Antigravity đóng G1-FINAL-F01, F03; Codex đóng CX-FS-01, 02, 03 (= G1-FINAL-F02) |
| Phụ thuộc | Final Stabilization |
| Quyết định PO | Đã nhận bàn giao; chưa nghiệm thu |
| Còn lại | PO chấp nhận |

### G1 — Áp 0011–0017 lên dev

**BLOCKED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | DB dev 0.2.0 → 0.3.6. |
| Đã triển khai | Runbook G1-A/G1-B đã sửa RB-01…RB-08, công cụ kiểm gói, diễn tập local bằng PowerShell. |
| Đang làm / chưa triển khai | Toàn bộ thao tác remote. |
| Nhánh, commit | Runbook `WP1_G1_MIGRATION_PLAN.md` |
| Phiên bản | — |
| Test tự động | Diễn tập local đạt |
| QA độc lập | Migration: Antigravity PASS local. Runbook mới: chưa rà |
| Finding còn mở | Xem `G1_READINESS_CHECKLIST.md` |
| Phụ thuộc | Antigravity rà runbook, PO, sao lưu, PAT |
| Quyết định PO | Cho chuẩn bị; **chưa duyệt thực thi** |
| Còn lại | Xem `G1_OPERATIONAL_READINESS_REPORT.md` |

### G2 · G3 · R1 — Deploy backend 0.2; dữ liệu tổng hợp WP7; phát hành 0.4.0

**BLOCKED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Đưa backend mới lên dev; dùng extension 0.4.0. |
| Đã triển khai | Kế hoạch G2, WP7, R1; `remote-deploy.mjs` có kiểm điều kiện DB và lệnh `rollback` (local). |
| Đang làm / chưa triển khai | Toàn bộ. |
| Nhánh, commit | — |
| Phiên bản | — |
| Test tự động | — |
| QA độc lập | — |
| Finding còn mở | — (D3 đã chốt: G3 = WP7, R1 = phát hành) |
| Phụ thuộc | G1 |
| Quyết định PO | Chưa duyệt |
| Còn lại | — |

### 6C · WP8c — Gợi ý theo luật E0

**DEVELOPMENT COMPLETE (LOCAL), chờ nghiệm thu độc lập**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | R9. |
| Đã triển khai | Bộ 137 luật, bộ trích, dịch vụ bản nháp, màn duyệt trong Kho (`WP8C_REPORT.md`). |
| Đang làm / chưa triển khai | Khôi phục mục đã từ chối; tính từ chen giữa; câu bị động. |
| Nhánh, commit | `feature/phase6c-wp8c-suggestions` |
| Phiên bản | Extension 0.5.0 (bản xem trước; không thuộc gói 0.4.0) |
| Test tự động | 1190/1190 local, 31 mới |
| QA độc lập | Chưa có |
| Finding còn mở | — |
| Phụ thuộc | WP3, WP4 (đã có ở local) |
| Quyết định PO | D7/D19 đã duyệt. D17 đã chốt: giữ trong Kho, không thêm tab. Còn D23 (người duyệt tiếng Anh) |
| Còn lại | QA độc lập, duyệt danh sách, thử trên Chrome thật |

### 6D · WP9, WP10 — Ghi từ web; AI mô hình

**PLANNED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Có điều kiện. |
| Đã triển khai | — |
| Đang làm / chưa triển khai | Toàn bộ. |
| Nhánh, commit | — |
| Phiên bản | — |
| Test tự động | — |
| QA độc lập | — |
| Finding còn mở | — |
| Phụ thuộc | WP9: WP7 đạt. WP10: PO duyệt chi phí, đồng ý `ai_processing` |
| Quyết định PO | Chưa duyệt |
| Còn lại | — |

### Phase 08 — Daily Discovery Automation

**P8-WP0, WP1a, WP1b xong; WP1c đang chạy ngầm 14 ngày**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Brief của PO ngày 2026-12-26. Đặc tả `docs/phase8/PHASE8_PRD.md`, PO duyệt D24. |
| Đã triển khai | Bộ lấy bài `daily/` 0.1.0 (WP1a, local). Chưa có giao diện. |
| Đang làm / chưa triển khai | WP1c, WP2…WP4. |
| Nhánh, commit | `feature/phase08-daily-discovery-prd` (tài liệu), `feature/phase08-wp1-daily-pipeline` (WP1a) |
| Phiên bản | `daily` 0.1.0 |
| Test tự động | 46/46 (dữ liệu tổng hợp); 3 lượt với feed thật ở local, 3 lượt trên GitHub |
| QA độc lập | — |
| Finding còn mở | Tài chính và thiết kế thiếu nguồn tự động; bài mới phần lớn ở mức khó; bộ bền vững chưa có người đọc duyệt hết |
| Phụ thuộc | Kho riêng (D32) cho WP1b; không phụ thuộc G1/G2/G3 |
| Quyết định PO | D24–D30, D32 đã chốt; D31 hoãn; D33, D34 đã duyệt |
| Còn lại | WP1c, rồi WP2 |

### Phase 09, 10 — Không có tài liệu

**NOT VERIFIED**

| | |
|---|---|
| Mục tiêu, phạm vi duyệt | Phase 10: chỉ biết có đo hiệu năng dữ liệu lớn trước phát hành (BL-16). |
| Đã triển khai | — |
| Đang làm / chưa triển khai | — |
| Nhánh, commit | — |
| Phiên bản | — |
| Test tự động | — |
| QA độc lập | — |
| Finding còn mở | BL-16 |
| Phụ thuộc | Master Roadmap |
| Quyết định PO | WP8-F04 hoãn tới Phase 10 |
| Còn lại | Cần PO cung cấp |

## 4. Tiến trình regression (Báo cáo của developer)

| Mốc | Tổng |
|---|---|
| Phase 3 | 206 |
| Phase 5 | 528 (gồm 7 edge smoke) |
| WP1 → WP1.1 → WP1.2 | 653 → 739 → 831 |
| 6B tích hợp | 948 |
| WP5 → WP6 → SRS v2 | 990 → 1023 → 1045 |
| WP8 → tích hợp 0015 | 1059 → 1062 |
| Final Stabilization | 1115 (Codex và Antigravity cùng chạy lại đạt) |
| Final Remediation | 1143 (Codex chạy lại đủ 1143; Antigravity chạy lại database 551) |

## 5. Quyết định PO đang có hiệu lực

Q1 web chỉ đọc và xoá lan theo bia mộ · Q2 nhập thủ công · Q3 gợi ý theo luật, miễn phí · Q4 không nhập dữ liệu prototype · ADR-0007 phương án A · bản 0015 của Codex · hoãn WP7 · hoãn WP8-F04 tới Phase 10 · giữ prototype WP-UX V2 · giữ tên tab "Hiện tại" · tách G1-A/G1-B · G3 = dữ liệu WP7, R1 = phát hành 0.4.0 · WP8c tạm giữ ở đặc tả · G1, G2, G3, R1 chưa duyệt thực thi.
