# G1 Stabilization — Ma trận đóng finding

> Trạng thái dùng ở đây là **tự đánh giá của nhóm phát triển ở mức local** (`FIXED_LOCAL` = đã sửa và có test/probe chạy thật đạt trên
> nhánh `feature/g1-stabilization-0015`). Không phải nghiệm thu độc lập. Antigravity tái nghiệm thu theo `G1_REQA_HANDOFF.md`.
> Nguồn finding: Antigravity `c8b4787` (`G1_FINDING_REGISTRY.md`, `G1_MIGRATION_READINESS_AUDIT_REPORT.md`) tại checkpoint `944fec8`.
> Đường dẫn `evidence/…` = `docs/phase6/g1-stabilization/evidence/…`.

| ID | Mức | Trạng thái trên `944fec8` (Antigravity) | Trạng thái sau G1 Stabilization | Sửa ở đâu | Regression / bằng chứng "sau" | Bằng chứng "trước" |
|---|---|---|---|---|---|---|
| **G1-F-01** | HIGH | FINDING — split-brain kịch bản B (0013) và D (0008) | **FIXED_LOCAL** | 0015: khoá `eos:user_data:<uid>` (S trong `begin_sync_batch`, X trong 4 hàm xoá); `apply_snapshot` kiểm lại bia mộ sau khoá; chặn mức cô lập ≠ READ COMMITTED (`0A000`) | `g1_stabilization.test.js` G1S-1…G1S-9, G1S-13 (hai thứ tự × 12 vòng, ghi chú/phiên/event muộn, xoá toàn bộ, nhật ký ôn, bão 6 thiết bị × 10 vòng 0 deadlock, cách ly người dùng, 55P03 không ghi dở + thử lại, lệch đồng hồ 1 năm); probe G1M-04 (biến thể không `lock_timeout`) PASS: `evidence/probes-after/g1-migration-probes.adapted.no-lock-timeout.log` | `evidence/probes-before-944fec8/g1-migration-probes.log` (G1M-04 FINDING); G1S chạy trên DB chỉ 14 migration: 11/12 thất bại (`evidence/regression/g1_stabilization.on-14-migrations.negative-control.log`) |
| G1-F-01 (kịch bản A của probe gốc) | — | FINDING (`55P03`, `kNewSurvivedDelete`) | **Theo thiết kế** — xem `G1_STABILIZATION_REPORT.md` §1.3 | Lệnh xoá phải chờ lô chưa commit; với `lock_timeout 2s` do probe đặt → `55P03`, rollback toàn bộ, trạng thái nhất quán; backend 0.2 trả 503 + thử lại | Bản gốc trên cây mới: A vẫn `55P03`, B/D sạch (`evidence/probes-after/g1-migration-probes.original.log`); không `lock_timeout`: A xoá 6/6 + 6 bia mộ | như trên |
| **G1-F-02** | MEDIUM | FINDING — `23503` trên 3 hàm xoá khi chưa có `profiles` | **FIXED_LOCAL** | 0015: `perform eos.ensure_profile(uid)` trong `delete_my_records`, `delete_all_my_learning_data`, `delete_my_knowledge_by_filter`; FK và RLS **không đổi** | pgTAP `120_g1_stabilization` (3 `lives_ok`); G1S-10; probe G1M-03 PASS (bản gốc, `evidence/probes-after/g1-migration-probes.original.log`) | `evidence/probes-before-944fec8/g1-migration-probes.log` (G1M-03 FINDING) |
| **G1-F-03** | LOW | FINDING — `srs_replay` trực tiếp áp bản trùng (`applied` 11 ≠ 8) | **FIXED_LOCAL** | 0015 `srs_replay`: khử trùng theo `reviewId`; khác nội dung → `eos:review_conflict` (22023); JS giữ nguyên (đã báo `conflicts`, chặn `duplicate_id`) | pgTAP `120` (8); G1S-11 (40 hoán vị × bản trùng, SQL = JS); probe SRS-07 PASS (bản gốc) | `evidence/probes-before-944fec8/g1-srs-v2-adversarial.log` (SRS-07 FINDING) |
| **G1-F-04** | LOW | FINDING — `FULL_DB_VERSION` cũ, `VERIFY_SQL` không kiểm SRS, capabilities thiếu `srsAlgorithmVersion`, phiên bản DB/tài liệu lệch | **FIXED_LOCAL** | `remote.mjs` (15/0.3.4 + `srsAlgorithm`), `remote-deploy.mjs` (`FULL_DB_VERSION` 0.3.4, `ROUTES_DB_VERSION` 0.3.2, `srsStateOk`), `routes.js` capabilities, `g1-restore-rehearsal.mjs`, `API_REFERENCE.md`, `WP1_G1_MIGRATION_PLAN.md`, CHANGELOG | `wp1_2_ops.test.js` OPS4/OPS5b/OPS5c; `wp4.test.js` W0/W1/W5; `wp1_1_probes.test.js` PROBE-H; `remote_apply.test.js` R3; probe COMPAT-03 PASS với hằng 0.3.4 (`evidence/probe-adaptations/g1-rehearsal-compat-probes.adapted.patch`) | `evidence/probes-before-944fec8/g1-rehearsal-compat-probes.log` (COMPAT-03 FINDING) |
| **WP6-F04** | LOW/MED (UI) | REPRODUCED 2/2 | **FIXED_LOCAL** | `sidepanel/ui.js` `patchChildren`/`sameTree`; `sidepanel.js` `renderNow` | E2E WP6-E10b (xác định); DOM `patchChildren.test.js` (3); `wp6Summary.e2e.test.js` 10/10 lần 14/14 (`evidence/wp6-f04/wp6Summary.after-fix.10-runs.txt`) | `evidence/wp6-f04/wp6Summary.before-fix.log` (E10 + E10b thất bại), `evidence/wp6-f04/wp6-e10.trace-before-fix.log` (truy vết nguồn `load()`) |
| **WP12-F01** | LOW | STILL_OPEN | **FIXED_LOCAL** | 0015 `result_summary_bounds_error` (`attemptedCount` > tổng) | pgTAP `120` (4); probe G1M-06 `wp12f01_stillOpen = false` | G1M-06 trên `944fec8` |
| **WP12-F02** | LOW | STILL_OPEN | **FIXED_LOCAL** | `remote.mjs` thẻ đô-la Unicode + ranh giới từ `END` | `wp1_2_ops.test.js` OPS5b; probe G1M-06 `wp12f02_hits = []` | G1M-06 trên `944fec8` (`["END $việt$"]`) |
| **BL-14** | LOW | STILL_OPEN | **FIXED_LOCAL** | `central-db/package.json`, `package-lock.json` = 0.3.4 | G1S-12 (package = lock = CHANGELOG = `db_version` = trạng thái cao nhất của `remote.mjs`) | `package.json` 0.3.0 trên `944fec8` |
| CX-WP11-01 | MEDIUM | CLOSED_LOCAL | Không đổi — vẫn đạt | — | probe SRS-09 PASS | — |
| BL-05 | LOW | VERIFIED_LOCAL | Không đổi — vẫn đạt trên DB 0.3.4 | — | probe COMPAT-02 PASS | — |
| BL-06 | LOW | VERIFIED_LOCAL | Không đổi — vẫn đạt; mở rộng 10 → 15 | — | probe REH-02 PASS; `phase6b_q2` Q2-2 (10 → 15) | — |
| IDA-08-001 | LOW | CLOSED_LOCAL | Không đổi | — | probe G1M-06 | — |
| IDA-06-004 | LOW (ops) | DEFERRED | **DEFERRED** (cần phê duyệt cloud) | — | — | — |

## Tóm tắt

| Nhóm | Số | Ghi chú |
|---|---:|---|
| Finding mới của audit G1 | 4 | 4/4 FIXED_LOCAL (G1-F-01 HIGH, G1-F-02 MEDIUM, G1-F-03 LOW, G1-F-04 LOW) |
| Finding đã theo dõi còn mở | 4 | 4/4 FIXED_LOCAL (WP6-F04, WP12-F01, WP12-F02, BL-14) |
| Đã đóng trước đó | 4 | Vẫn đạt (CX-WP11-01, BL-05, BL-06, IDA-08-001) |
| Trì hoãn | 1 | IDA-06-004 |

## Probe gốc Antigravity — trước / sau

| Probe | `944fec8` (trước) | Bản mới, script **gốc** | Bản mới, script **điều chỉnh tối thiểu** | Lý do khác giữa gốc và điều chỉnh |
|---|---|---|---|---|
| G1M-01 checksum | PASS | FAIL | PASS | Script gốc cố định `migs.length === 14`; nay 15 (0001–0014 không lệch, `mismatches = []`) |
| G1M-02 catalog/RLS/quyền | PASS | PASS | PASS | — |
| G1M-03 (G1-F-02) | **FINDING** | **PASS** | PASS | — |
| G1M-04 (G1-F-01) | **FINDING** (A 55P03; B, D split-brain) | FINDING (chỉ còn A 55P03; B, D sạch) | FINDING với `lock_timeout 2s`; **PASS** không `lock_timeout` | Kịch bản A đo ngữ nghĩa chờ khoá (xem trên) |
| G1M-05 cách ly / phân trang / chống hồi sinh | PASS | PASS | PASS | — |
| G1M-06 (WP12-F01, WP12-F02, IDA-08-001) | PASS (ghi nhận F01/F02 còn mở) | PASS (F01/F02 đã đóng) | PASS | — |
| SRS-01…05, 08…10 | PASS | PASS | PASS | — |
| SRS-06 | PASS | FAIL | PASS | Script gốc cố định `applied === 1` (13 → 14); nay 13 → mới nhất áp 2 (0014 + 0015); mọi kiểm nội dung (md5, v1 = 8, v2 = 3, clock skew, parity) đạt |
| SRS-07 (G1-F-03) | **FINDING** | **PASS** | PASS | — |
| REH-01, REH-02 | PASS | PASS | PASS | — |
| REH-03 | PASS | FAIL | PASS | Script gốc cố định `resumedCount === 2`, `0.3.3`; nay 12 → mới nhất = 3 migration, 0.3.4; mọi kiểm khác đạt |
| COMPAT-01, COMPAT-02 | PASS | PASS | PASS | — |
| COMPAT-03 (G1-F-04) | **FINDING** | FINDING | **PASS** | Script gốc cố định `FULL_DB_VERSION === '0.3.3'`; giá trị đúng sau 0015 là 0.3.4; hai điều kiện còn lại đạt ở cả hai bản |
