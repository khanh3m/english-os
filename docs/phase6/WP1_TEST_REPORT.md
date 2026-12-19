# WP1 — Báo cáo kiểm thử

> **Cập nhật WP1.1 (2026-12-19):** Số liệu trong file này là ảnh chụp tại commit `decfbc8`: 653 test. Sau nghiệm thu lần 1 của Antigravity (PO NO-GO G1), WP1.1 sửa F-01…F-10. Bộ test hiện là **739 test**: extension 291, pgTAP 322, Node 64, backend 55, smoke 7. Kết quả, bằng chứng trước/sau và closure matrix nằm ở `WP1_1_REMEDIATION_REPORT.md`.

Toàn bộ số liệu dưới đây là kết quả **đã chạy thật** trong container của phiên làm việc, trên nhánh `feature/phase6b-wp1`.

**Môi trường**
- Postgres: container local `supabase/postgres:17.12.0.006` tại 127.0.0.1:54322, DB test `eos_*`.
- Backend: stack backend local (gateway, GoTrue, SMTP giả).
- Trình duyệt: Chromium có sẵn (Playwright).

**Dữ liệu:** 100% tổng hợp.

**Phạm vi:** không có thao tác nào trên Supabase dev hay production. Không dùng STUDY4 thật.

## 1. Tổng hợp

| Bộ | Lệnh | Trước WP1 | Sau WP1 | Kết quả |
|---|---|---|---|---|
| Extension — unit | `cd lac-copilot && npm test` | 186 | **210** (+24) | 210/210 đạt |
| Extension — DOM | (cùng lệnh) | 27 | 27 | 27/27 đạt |
| Extension — E2E (Chromium) | (cùng lệnh) | 39 | **40** (+1) | 40/40 đạt |
| central-db — pgTAP | `cd central-db && npm test` | 208 | **272** (+64, file `070`) | 272/272 đạt |
| central-db — Node | (cùng lệnh) | 36 | **43** (+7, M1–M7) | 43/43 đạt |
| backend — tích hợp | `cd backend && npm test` (stack local; DB có 0011; **mã backend không đổi**) | 53 | **54** (+1, EXT3b) | 54/54 đạt |
| backend — edge smoke | `npm run edge:smoke` | 7 | 7 | 7/7 đạt |
| **Tổng** | | **556** | **653** | **653/653 đạt**, 0 skip |

**Kiểm tra bổ sung**

| Kiểm tra | Kết quả |
|---|---|
| SHA-256 V3.6 | Khớp `6f6f8724…ae89` (baseline không đổi) |
| `scripts/sql/g1-parity-check.sql` trên DB local có 0011 | `mismatches = 0` |
| `scripts/sql/g1-integrity-snapshot.sql`, trước/sau 0011 trên `eos_scratch` (200 dòng tổng hợp) | Số dòng và md5 của cột 1.2 (knowledge), events, consent **giống hệt** |
| Parity vector JS ↔ SQL (chuẩn hoá N1–N4, senseKey, readiness, SRS) | 0 sai khác (node M2 + unit KM1) |
| Ảnh `docs/screenshots` và `docs/phase5/screenshots` do E2E/FE sinh lại | Đã khôi phục bằng `git checkout`, không commit |

## 2. Test mới theo yêu cầu của brief

| Yêu cầu (brief §6) | Test |
|---|---|
| Migration với dữ liệu cũ và tổng hợp | node **M1** (DB 0.2 có dữ liệu → 0.3: checksum 10 migration cũ không đổi, mọi dòng giữ nguyên, điền mặc định, RLS); unit **MIG1** (IDB v2 → v3, 500 bản ghi), **MIG2** (bị ngắt rồi chạy tiếp); E2E `updateCompat` (0.1.0 / 0.1.1 / 0.2.0 / 0.3.0 / **0.3.1** → 0.4.0, Chromium thật) |
| Nhiều nghĩa của một thuật ngữ | pgTAP **L2** ("address" n./v.; trùng cùng nghĩa → `duplicate_knowledge`; khác loại → mục riêng; senseKey chưa chuẩn hoá bị từ chối); unit **KT1** |
| Tương thích ngược | pgTAP **L4** (client 1.2 không làm mất trường 1.3; origin/provenance không bị phép chiếu ghi đè), **L5** (phép chiếu 1.2, con trỏ tiến qua dòng ẩn, capabilities); node **M3** (client 1.3 × DB 0.2), **M4** (client 1.2 × DB 0.3: kéo rồi gửi lại → `unchanged`); backend **EXT3b** (client 0.4 × backend 0.1 × DB 0011); unit **SYNC1**, **SYNC2**, **KT2** |
| reviewLog đa thiết bị và trùng sự kiện | unit **RL2** (120 hoán vị → cùng kết quả), **RL3** (timestamp bằng nhau), **RL5** (trùng / xung đột), **SYNC3** (2 máy hội tụ); pgTAP **L6** (duplicate, review_conflict, phát lại không phụ thuộc thứ tự nhận, bất biến kể cả với service_role); node **M5** (2 kết nối đẩy đồng thời cùng lượt → 1 dòng), **M7** (2 thiết bị × 60 lượt giả ngẫu nhiên, SQL = mô phỏng tham chiếu) |
| Lệch đồng hồ | unit **RL4**; pgTAP **L6** (nhanh > 5 phút → `effective_at` = lúc nhận + `clock_skew`; ôn ngoại tuyến 40 ngày trước vẫn hợp lệ) |
| Chống thất thoát / ghi đè | pgTAP **L4**; node **M4**; unit **KT2** (form cũ không làm mất trường), **KM6** (`mergePulled` giữ trường 1.3 khi bản kéo là phép chiếu); EXT3b (client 0.4 không kéo phép chiếu 1.2) |
| Không hồi sinh bản ghi đã xoá | pgTAP **L7** (xoá mục → cascade nhật ký; lượt ôn đến muộn → `deleted_on_server`); unit **SYNC3**, **KT4** |
| Validation và biên | unit **KM4** (giới hạn độ dài, khoá cấm, context, provenance); pgTAP **L3** (draft, origin ai, provenance thiếu/thừa, context STUDY4, `explanation`, `srs`, loại mới ở 1.2); node **M6** (10.000 lượt / mục → `review_log_full`; 20.000 mục / người dùng → `knowledge_limit_reached`) |
| Quyền riêng tư | unit **PRIV1** (bản nháp/gợi ý bị từ chối không vào file xuất và chẩn đoán), **PRIV2** (draft không vào hàng đợi), **PRIV3** (nhập file 1.2); pgTAP **L1** (bảng log không có cột nội dung câu hỏi/đáp án; authenticated chỉ SELECT), **L3**, **L7** (RLS giữa A/B, thu hồi đồng ý chặn ghi log, xuất có `knowledgeReviewLog`, xoá toàn bộ xoá cả log); `securityStatic` (cập nhật) |
| "Chờ bổ sung" | unit **KM3** + vector; pgTAP **L4** (`v_knowledge_progress`); node **M2** |
| SRS xác định | unit **RL1** (bảng chuyển trạng thái số nguyên); pgTAP **L6** (good·good·good → 8 ngày); node **M2**, **M7** |

## 3. Test cũ được sửa (và lý do)

| Test | Thay đổi | Lý do |
|---|---|---|
| `updateCompat.e2e` | Thêm gói 0.3.1 (`143db49`); kỳ vọng IDB v3; so knowledge theo từng trường cũ + kiểm các trường 1.3 được điền | Bản ghi được nâng cấp lên 1.3 một cách hợp lệ. Mọi trường cũ vẫn phải giữ nguyên giá trị |
| `migrations.test`, `securityStatic`, `extension.e2e`, helper `env.js` / `fakeEos.js` | Store mới, migration 0002, capabilities | Thay đổi theo thiết kế |
| `010_schema.test.sql` | 21 bảng; db_version 0.3.0; max_known 1.3.0 | Bảng mới |
| node `contract` I6 | Dùng 1.4.0 làm "minor tương lai" | 1.3.0 nay đã là known |
| node `remote_apply` R3 | Kỳ vọng `{0.3.0, 21}` | Như trên |
| backend `EXT3` | Kịch bản xung đột chuyển từ knowledge sang **ghi chú** | Theo thiết kế, client 0.4 không kéo knowledge qua backend 0.1 (xem `WP1_COMPATIBILITY_MATRIX.md` C4). Ý nghĩa của test (xung đột thì giữ bản máy chủ, không mất dữ liệu) được giữ nguyên. Hành vi mới được kiểm riêng bằng EXT3b |

Không có test nào bị xoá hay bị skip.

## 4. Chưa thể thực hiện (và lý do)

| Hạng mục | Lý do | Khi nào |
|---|---|---|
| Áp 0011 lên Supabase dev; verify, parity, snapshot trên remote | Cần PO phê duyệt **G1** | Sau G1 (`WP1_G1_MIGRATION_PLAN.md`) |
| Collation / ICU của DB remote (ảnh hưởng `lower()` tiếng Việt trong khoá chuẩn hoá) | Chỉ kiểm được trên remote | Bước parity-check trong kế hoạch G1 |
| Client 0.4 × backend **0.2** qua HTTP (kéo 1.3, đồng bộ reviewLog) | Backend 0.2 thuộc WP4. Hiện chỉ mô phỏng bằng FakeEos (SYNC3) và test hợp đồng DB (L5–L7, M7) | WP4 |
| Client **0.3.1** (gói thật) qua HTTP với DB 0.3 | Bộ EXT chạy mã extension hiện tại (0.4.0). Tương thích 0.3.1 được chứng minh ở tầng DB (L4/L5, M4) với đúng hình dạng payload 1.2 | Có thể thêm ở WP4 (dựng gói 0.3.1 như `updateCompat`) |
| Hạ cấp extension 0.4.0 → 0.3.1 | Chrome không mở IDB v3 bằng mã v2; chỉ phân tích | Không dự kiến hỗ trợ |
| UI side panel cho 3 loại mới, nhãn "Chờ bổ sung", màn ôn | WP3 (không được làm ở WP1) | WP3 |
| Bộ đệm SRS phía máy chủ, `/due` | WP5 | WP5 |
| Hiệu năng `knowledge_precheck` / `srs_replay` ở quy mô 20.000 mục / 10.000 lượt | M6 chỉ kiểm đúng/sai ở giới hạn, chưa đo thời gian chính thức | Trước khi bật `/due` (WP5) |
| STUDY4 thật | Không thuộc phạm vi WP1 (không có thay đổi thu thập dữ liệu) | — |
