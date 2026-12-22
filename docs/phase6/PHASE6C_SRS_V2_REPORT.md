# Phase 6C — SRS v2 "ôn sớm không giãn" (ADR-0007 phương án A) + quyết định WP6-F01…F04 · Báo cáo phát triển

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **Trạng thái: Development Complete (Local) — Independent QA Pending.** Nhánh `feature/phase6c-wp6-session-summary`.
> Phê duyệt của PO (2026-12-21) là phê duyệt **phát triển migration 0014 ở local** — **không** phải phê duyệt thực thi G1 trên Supabase.
> Không deploy, không truy cập remote, không đổi secrets, không merge `main`, không bắt đầu WP7. Dữ liệu tổng hợp, chỉ local.

## 1. Quyết định PO và việc đã làm

| Quyết định PO | Việc đã làm | Bằng chứng |
|---|---|---|
| Triển khai SRS v2 theo ADR-0007 (phương án A) | `ReviewLog.step`: lượt `good`/`hard` sớm (mục đã có lịch, `effAt < dueAt − 24 giờ`) chỉ được ghi nhận; `hard` sớm đặt streak = 0; `again` và lượt không sớm như v1. `SRS_ALGORITHM_VERSION = 2`, `EARLY_THRESHOLD_MS = 86 400 000` | `wp6SrsEarlyVectors` (3), `knowledgeV13`, `wp1_1Remediation` |
| Chấp nhận ngưỡng 24 giờ, **giải thích rõ trên giao diện** | Tab Ôn tập `#rv-early-rule`; thẻ ôn sớm; tổng kết phiên (nút "Ôn sớm các mục này"). Bỏ câu "mỗi lượt vẫn vào lịch ôn" | E2E `WP5-E1`, `WP5-E3`; ảnh `docs/phase6/wp5/home-*.png` |
| Forward migration 0014 trên local | `central-db/supabase/migrations/20261221000200_srs_v2_early_review.sql` — SHA-256 `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9`; DB **0.3.3**; `db_meta.srs_algorithm_version = 2`; chỉ thay thân `eos.srs_replay` (cùng chữ ký, `immutable`, `search_path` rỗng) | pgTAP `110_srs_v2` (14), `srs_v2.test.js` (4) |
| Giữ nguyên schema client nếu đúng đánh giá ADR | **Đúng — schema client giữ 1.3.0**, IndexedDB v3, không thêm trường; "sớm" suy ra khi phát lại | Không đổi `constants.js` / `DATA_SCHEMA.json` |
| Không sửa checksum 0011–0013 | 0011 `ed5c1294…5bff`, 0012 `13f3154c…a18f`, 0013 `e43551dd…bdcc` **không đổi** | `phase6b_q2` Q2-1, `srs_v2` V3 (so file + sổ checksum) |
| Đồng bộ thuật toán JS và SQL | Một bộ vector dùng chung (`srs-early-review-vectors.json`, `knowledge-v13-vectors.json` — bản sao trong `central-db/tests/fixtures/extension/` phải khớp từng byte) | `srs_v2` V1 (9 vector, mọi trường), V2 (400 nhật ký ngẫu nhiên) |
| Bảo toàn toàn bộ nhật ký ôn | 0014 không chạm `knowledge_review_log`; nâng 13 → 14 có dữ liệu: md5 mọi cột mọi dòng trước = sau, số dòng không đổi | `srs_v2` V3 |
| G1 = 0011 + 0012 + 0013 + 0014 | `WP1_G1_MIGRATION_PLAN.md`: phạm vi, câu duyệt, bước 0/1/5/6/9, điều kiện dừng (13/0.3.2 hợp lệ nhưng **không** phát hành extension 0.4.0), phục hồi (quay về v1 = migration tiến 0015). Công cụ: `remote.mjs` 14/0.3.3, `remote-deploy.mjs` 14/0.3.3, `g1-restore-rehearsal.mjs` đích 0.3.3 | `phase6b_q2`, `remote_apply`, `wp1_1_probes` PROBE-H, backend `OPS4`, `wp4` |
| Diễn tập nâng cấp 10 → 14 | Có dữ liệu, từng bước 10 → 11 → 12 → 13 → 14: verify `remote.mjs` đạt, ảnh chụp toàn vẹn G1 không đổi, parity khoá = 0, API backend 0.1/0.2 chạy ở mỗi bước, `srs_algorithm_version` chỉ có từ 14 | `phase6b_q2` Q2-2; `knowledge_v2` M1 (0.2 → 0.3.3, 299 mục); `wp1_1_probes` PROBE-A |
| Backup/restore | Diễn tập sao lưu → khôi phục → áp G1 (0011–0014) trên bản khôi phục, đích `db_version` 0.3.3 | `g1_restore_rehearsal.test.js` (3) |
| Tương thích phiên bản | DB 13 (0.3.2) vẫn v1, DB 14 (0.3.3) v2; backend 0.1 không gọi `srs_replay`; backend 0.2 cổng `minDb` 0.3.2 so semver → chạy với 0.3.3 (toàn bộ test backend chạy trên DB 14 migration, gồm EXT3b mã eos-api 0.1.0 thật); client 1.2 / 1.3 không đổi hợp đồng | `srs_v2` V3/V5, backend 83 |
| Clock skew | Lượt có `reviewedAt` ở tương lai bị máy chủ kẹp `effectiveAt` → "sớm" xét theo `effectiveAt` (SQL = JS); client chưa đồng bộ tạm tin `reviewedAt`, hội tụ sau khi gộp bản của máy chủ | `srs_v2` V4; pgTAP `110` V5; `wp6SrsEarlyVectors` T3 (±1 ms) |
| JS/SQL parity | 9 vector ADR + 400 nhật ký ngẫu nhiên xác định (3 thiết bị, 1/3 lượt nhắm mép 24 giờ ± 2 phút, status_set) + chuỗi dài `srsLong` + chuỗi đúng hạn `srsOnTime` + mô phỏng độc lập M7 | `srs_v2` V1/V2, `wp1_1_concurrency` W4, `knowledge_v2` M2/M7 |
| Đa thiết bị | Đảo thứ tự nhận → cùng kết quả (JS và SQL); nhật ký 2 thiết bị qua ingest; backend EXT8/EXT9/EXT13/EXT14 (mã extension thật, 2 bản cài) chạy với v2 | `srs_v2` V2, `knowledge_v2` M7, `wp1_2_multidevice`, backend |
| WP6-F01 giữ "Hiện tại" | Không đổi mã | Sổ finding: ACCEPTED |
| WP6-F02 sửa TimeStats, không suy diễn | `TimeAccumulator.normalize` dùng chung ingest / xuất / nhập; thiếu trường bắt buộc → `null` + `timeBlocksOmitted`, không điền 0 | `wp6TimeStatsF02` (4) |
| WP6-F03 giờ bắt đầu + kết thúc | Thẻ: "Bắt đầu HH:MM dd-MM · kết thúc HH:MM · mã phiên …"; lịch sử cùng cách ghi | E2E `WP6-E2`, `WP6-E3` |
| WP6-F04 theo dõi, không tắt test | Không đổi test E10; ở regression cuối E10 đạt | `WP6_TEST_REPORT.md` |

## 2. Hệ quả của SRS v2 lên test có sẵn (thay đổi có chủ ý — không xoá, không skip, không nới)

- Chuỗi lượt cách nhau 1 ngày dưới v2 phần lớn là **ôn sớm** → không còn giãn tới mức kẹp 3650. Để giữ độ phủ F-02 (tràn số, kẹp),
  thêm họ vector **`srsOnTime`** (mỗi lượt đúng vào `dueAt` trước đó): `g×10`, `g×16`, `gggggh×12` … chạm 3650 (JS, pgTAP 080, Node W4, PROBE-C2).
- Test có **ý định** là kiểm giãn khoảng / trạng thái (RL1, KT4, R04-2, R04-3, R07-2, pgTAP 070) chuyển sang lượt **đúng hạn** và giữ nguyên
  kỳ vọng cũ. Test kiểm **chính thuật toán** (vector `srs.cases`, `srsLong`, CX-WP11-01 c, M7) đổi giá trị theo v2, có ghi chú giá trị v1.
- `srs.cases` thêm cột `dueDay` (hạn tính từ lượt đầu) vì lượt sớm không dời hạn; `knowledge_v2` M2 kiểm `dueAt` theo cột này.

## 3. Kết quả regression

Xem `WP6_TEST_REPORT.md` §6 (bảng đầy đủ, checkpoint, log `docs/phase6/wp6-evidence/srs2-*`).

## 4. Không làm (cần phê duyệt riêng)

- Không áp 0014 (hay 0011–0013) lên Supabase; không G1, không PAT, không gọi Management API.
- Không deploy backend, không đổi secrets, không phát hành extension 0.4.0, không merge `main`, không bắt đầu WP7.
- Không đổi baseline V3.6 (SHA-256 `6f6f8724…ae89` khớp) hay V3.7; không đổi content script, manifest, quyền thu thập STUDY4.
- Không xử lý dữ liệu học tập thật; không thay đổi trạng thái QA độc lập.
