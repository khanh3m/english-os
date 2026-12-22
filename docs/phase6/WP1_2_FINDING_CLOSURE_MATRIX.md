# WP1.2 — Ma trận đóng finding

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

Nhánh `feature/phase6b-wp1-2`. Baseline: `f64d572` (WP1.1). Commit sửa:

- **D1** `aa7ca31`: extension.
- **D2** `080c832`: DB + migration 0012.
- **D3** `2efb1a7`: backend/EOS10.
- **D4** `c2f11f9`: vận hành cloud.

Nguồn finding: `docs/ida/FINDING_REGISTRY.md` tại `4015272` (32 finding IDA còn mở), báo cáo Codex QA (`lac-copilot/docs/qa/FINDINGS.md`), và WP1-F-01…F-10 (WP1.1).

## Quy ước

**Trạng thái**

| Trạng thái | Ý nghĩa |
|---|---|
| FIXED_VERIFIED | Đã sửa mã. Có bằng chứng **FAIL trên `f64d572`** và **PASS trên `c2f11f9`**, theo một trong ba cách: (1) chính test mới; (2) **biến thể chỉ dùng API cũ** của test đó, khi test gọi hàm/export chưa có trên baseline (`wp1_2-evidence/baseline-variants/`); (3) probe IDA tương ứng. Cột "Test trước → sau" ghi rõ cách nào. Probe IDA tương ứng PASS sau sửa. |
| DEFERRED | Chưa đóng. Lý do, rủi ro, phương án giảm thiểu, WP chịu trách nhiệm và tiêu chí nghiệm thu ghi trong `WP1_2_TECHNICAL_DEBT.md`. |
| HISTORICAL_FIXED | Đã sửa ở commit trước WP1.2. Probe chỉ còn ghi nhận lịch sử. |
| MERGED_DUPLICATE | Trùng nguyên nhân gốc với finding khác và được đóng theo finding đó. |
| ENV_ONLY | Do môi trường gây ra, không phải lỗi mã. |

**Cột "Hiệu lực trên dev"** cho biết bản sửa khi nào thực sự có tác dụng trên dự án `english-os-dev`. Mọi bản sửa hiện **chỉ được kiểm thử local**.

| Giá trị | Bản sửa có hiệu lực khi |
|---|---|
| ext | Phát hành extension 0.4.0 (sau backend 0.2) |
| G1 | Áp 0011 + 0012 lên dev (cần PO duyệt) |
| deploy | Deploy lại `eos-api` (cần phê duyệt) |
| công cụ | Script vận hành chạy cục bộ, có hiệu lực ngay khi dùng nhánh này |

**Ký hiệu test**

| Ký hiệu | Ở đâu |
|---|---|
| D1 | `lac-copilot/tests/unit/wp1_2D1.test.js` |
| D3-n | `lac-copilot/tests/unit/wp1_2D3.test.js` |
| MDn, PEn | `central-db/tests/node/wp1_2_multidevice.test.js` / `wp1_2_perf_env.test.js` |
| S1–S5 | pgTAP `central-db/supabase/tests/090_wp1_2.test.sql` |
| W12-n | `backend/tests/wp1_2.test.js` |
| OPSn | `backend/tests/wp1_2_ops.test.js` |

## 1. Phân loại checkpoint (trước khi sửa, trên `f64d572`)

| Nhóm | Số lượng | Finding |
|---|---|---|
| STILL_OPEN | 30 | Tất cả finding IDA trong §2, trừ IDA-04-003 |
| PARTIAL_FIXED | 1 | IDA-04-003: WP1.1 F-06 đã khoá giới hạn 20k kiến thức; giới hạn 20 thiết bị vẫn hở |
| MERGED_DUPLICATE | 1 | IDA-03-006 → WP1-F-04, đã FIXED_VERIFIED ở WP1.1 |
| HISTORICAL_FIXED | 1 + 1 | IDA-02-001 (sửa ở `9f3e55a`); CODEX-QA-01 (sửa ở `143db49`) |
| STILL_OPEN (Codex) | 3 | CODEX-QA-03, -04, -05 |
| PARTIAL_FIXED (Codex) | 1 | CODEX-QA-02: các trường hợp còn hở chính là IDA-02-004 |
| FIXED_VERIFIED (WP1.1) | 9 | WP1-F-01…F-09. Không sửa lại; regression 739/739 PASS ở checkpoint |
| ENV_ONLY | 1 | WP1-F-10 |

Kết quả probe trước khi sửa:

| Bộ | Kết quả |
|---|---|
| IDA-01 | 2/8 |
| IDA-02 | 2/8 |
| IDA-03 (harness) | 3/8 |
| IDA-04 | 1/8 |
| IDA-05 | 2/7 |
| IDA-06 | 1/5 |
| **Tổng** | **11/44** |

## 2. Finding IDA (Wave 1 + Wave 2)

| Finding | Mức | Tóm tắt | Trạng thái | Commit | Test trước → sau | Probe sau | Hiệu lực trên dev |
|---|---|---|---|---|---|---|---|
| IDA-02-002 | HIGH | `onversionchange` đóng handle nhưng giữ promise → `InvalidStateError` vĩnh viễn | FIXED_VERIFIED | D1 | D1 ×3 (Db, handle đóng, AuthStore): FAIL → PASS | P02-02 PASS | ext |
| IDA-03-001 | HIGH | `flagTestData` không lan xuống bản ghi con → bản sao lưu mồ côi, nhập lại lỗi | FIXED_VERIFIED | D1 | D1 ×3 (lan cờ, gỡ cờ, phòng thủ lớp 2): FAIL → PASS | P03-01 PASS | ext |
| IDA-03-002 | HIGH | Kết quả nhập tay có `testId=null`; `resultId` lớn chặn nhận diện bài nộp thật | FIXED_VERIFIED | D1 | D1 ×2: FAIL → PASS (+ đổi đặc tả `resultMatching`, xem TEST_REPORT §3) | P03-02 PASS (harness) | ext |
| IDA-04-001 | HIGH | Hai thiết bị cùng chèn bản ghi mới → `23505`, `retryable:false` | FIXED_VERIFIED | D2 | MD1: FAIL (`constraint:learning_sessions_pkey`) → PASS; harness P04-01 FAIL → PASS | P04-01 PASS | G1 |
| IDA-04-002 | HIGH | `apply_snapshot` bỏ qua cập nhật chỉ đổi thẻ hoặc chỉ đổi khoảng thời gian | FIXED_VERIFIED | D2 | MD4: FAIL (coi là unchanged) → PASS; MD5 | P04-02 PASS | G1 |
| IDA-05-001 | HIGH | Thử lại xoá tài khoản bị `23503` (FK `privacy_requests`) sau khi bước DB đã xoá | FIXED_VERIFIED | D2 + D3 | W12-1 (biến thể baseline): FAIL — lần thử lại trả 500 → PASS; S5 (pgTAP) PASS sau sửa (không chạy được trên DB cũ, xem TEST_REPORT §2) | P05-01: FAIL (500) → PASS | G1 + deploy |
| IDA-05-002 | HIGH | EOS10: thiết bị đồng hồ nhanh "hồi sinh" dữ liệu đã xoá trên máy chủ | FIXED_VERIFIED | D3 | D3-3, D3-4, D3-5: FAIL do hành vi (D3-3 tái hiện hồi sinh) → PASS; D3-1, D3-2 FAIL vì hàm `resyncCutoff` chưa có → PASS; W12-6 (biến thể baseline): FAIL — thiếu `serverTime` → PASS | P05-02 PASS | ext + deploy (serverTime) |
| IDA-01-002 | MED | Regex route bắt buộc `/` cuối → `/practice`, `/start` bị nhận sai | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P01-02 PASS | ext |
| IDA-01-003 | MED | `parsePercent` / `manualSummary` cho phép điểm âm hoặc > 100%; `.incorrect` bị coi là bỏ trống | FIXED_VERIFIED | D1 (+ DB ở IDA-04-004) | D1 ×2: FAIL → PASS | P01-06 PASS | ext |
| IDA-02-003 | MED | `StorageService` đọc–sửa–ghi không khoá → mất 9/10 cập nhật | FIXED_VERIFIED | D1 | D1 ×2: FAIL → PASS | P02-03 PASS (10/10) | ext |
| IDA-02-004 | MED | `scrubSensitive` bị vượt qua (email Unicode, mật khẩu có khoảng trắng, x-api-key, cookie) | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P02-04 PASS | ext |
| IDA-02-005 | MED | `ts = 1e16` gây `RangeError` → hỏng cả lô ingest | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P02-05 PASS (harness, xem TEST_REPORT §4) | ext |
| IDA-03-003 | MED | Đồng hồ lùi làm mất thời gian học và kéo lùi mốc tương tác | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P03-03 PASS | ext |
| IDA-03-004 | MED | DST 25 giờ mất khung 23:00–23:59; phiên qua nửa đêm mâu thuẫn; `knowledgeCount` đếm testData | FIXED_VERIFIED | D1 | D1 ×2: FAIL → PASS | P03-04 PASS | ext |
| IDA-03-005 | MED | Đóng tab / mở đề cùng tab bỏ qua phiên `SUBMIT_PENDING` | FIXED_VERIFIED | D1 | D1 ×2: FAIL → PASS | P03-05 PASS | ext |
| IDA-04-003 | MED | `register_device` đồng thời vượt giới hạn 20 thiết bị (lên 27) | FIXED_VERIFIED (phần còn lại sau F-06) | D2 | MD8: FAIL (vượt 6 lần) → PASS (đúng 20, 7 lần bị từ chối) | P04-03: probe gốc FAIL trên `f64d572` (8/8 lần đăng ký lọt, 27 thiết bị) → harness PASS | G1 |
| IDA-04-004 | MED | `result_summary_error` cho phép 150% / 999% → làm hỏng `v_practice_accuracy` | FIXED_VERIFIED | D2 | S2 (biến thể trên DB cũ: kết quả 116.67% được nhận) → PASS | P04-04 PASS | G1 |
| IDA-04-005 | MED | Bản ghi con của phiên `test_data` lọt vào view; `v_knowledge_duplicates` gộp sai senseKey | FIXED_VERIFIED | D2 | S3: FAIL → PASS (biến thể trên DB cũ); S4 (senseKey) không chạy được trên DB cũ (truy vấn lỗi) → bằng chứng trước là P04-05 | P04-05: FAIL → PASS | G1 |
| IDA-05-003 | MED | `/v1/analytics/overview` ghi `testDataExcluded:true` nhưng vẫn đếm dữ liệu thử nghiệm | FIXED_VERIFIED | D3 | W12-2 (biến thể baseline): FAIL — đếm 2/2/3 thay vì 1/1/1 → PASS | P05-03: FAIL → PASS | deploy |
| IDA-05-004 | MED | Giả mạo phần bên trái `X-Forwarded-For` né được giới hạn theo IP | FIXED_VERIFIED (mã); topology thật → DEFERRED | D3 | W12-3 (biến thể baseline): FAIL — 8/8 request lọt → PASS; W12-4 là unit của hàm mới `clientIp` | P05-04: FAIL (20/20) → PASS (0/20) | deploy + xác minh trên Supabase thật |
| IDA-05-005 | MED | Tài khoản mới: manifest trả generation 0, trang xuất trả 400 | FIXED_VERIFIED | D3 | W12-5 (biến thể baseline): FAIL — 400 → PASS | P05-05: FAIL → PASS | deploy |
| IDA-06-001 | MED | `sslmode` trùng lặp vượt kiểm tra fail-closed → kết nối không mã hoá | FIXED_VERIFIED, kèm đường vòng mới `?host=` | D4 | OPS1, OPS2, OPS3 (chạy nguyên văn trên mã cũ): FAIL → PASS (`wp12_D4_before_tls.txt`, `wp12_review_before_backend_variant.txt`) | P06-01 PASS | deploy |
| IDA-06-002 | MED | `remote-deploy` cứng 0.2.0/10 → chặn deploy sau G1 | FIXED_VERIFIED | D4 | OPS4-baseline (kiểm mã nguồn cũ): FAIL — cứng `0.2.0/10` → OPS4 PASS | P06-02: FAIL → PASS | công cụ |
| IDA-01-001 | LOW | `study4_dom_probe.js` chép `value` của csrf/ẩn | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P01-01 FAIL **chỉ do ghi nhận lịch sử** (`70e9cb8`); mã hiện tại `leaked=[]` | công cụ |
| IDA-01-004 | LOW | `pane.id` không escape trong `querySelector` → `SyntaxError` | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P01-04 PASS | ext |
| IDA-01-005 | LOW | `readTimeLimitMin` biến `""` / `null` thành 0 | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P01-05 PASS | ext |
| IDA-01-006 | LOW | `/tests/analytics/` bỏ qua dấu hiệu lỗi / đăng xuất | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P01-03 PASS | ext |
| IDA-02-006 | LOW | `deepMerge` không chặn `__proto__` / `constructor` / `prototype` | FIXED_VERIFIED | D1 | D1: FAIL → PASS | P02-06 PASS | ext |
| IDA-02-007 | LOW | Đọc khi cold start bỏ qua `boot()` | FIXED_VERIFIED | D1 | D1: FAIL → PASS | không có probe riêng (IDA-02 xác nhận bằng đọc mã); P02-08 (khôi phục in-flight) PASS | ext |
| IDA-04-006 | LOW | Xoá tài khoản còn để UUID trong `api_rate_counters` | FIXED_VERIFIED | D2 | S5 PASS sau sửa (không chạy được trên DB cũ) | P04-06: FAIL (còn UUID) → PASS | G1 |
| IDA-06-003 | LOW | `buildMigrationRequest` không chặn `BEGIN` / `COMMIT` top-level | FIXED_VERIFIED | D4 | OPS5-baseline: FAIL — `buildMigrationRequest` không chặn `COMMIT` → OPS5 PASS | P06-03: FAIL → PASS (harness) | công cụ |
| IDA-06-004 | LOW (Ops) | Việc 5B còn mở (C7 cron, C11 signup) cộng dồn rủi ro dung lượng Free Tier | **DEFERRED** — cần phê duyệt thao tác cloud | (kế hoạch O1–O5 trong G1 plan §6) | — | không có probe mã | cần phê duyệt cloud |
| IDA-02-001 | HIGH (lịch sử) | Leo thang quyền content-script | HISTORICAL_FIXED (`9f3e55a`) | — | — | P02-01 FAIL **chỉ do ghi nhận lịch sử** v0.1.0/v0.1.1 | — |
| IDA-03-006 | LOW | `reviewLog` mồ côi khi nhập | MERGED_DUPLICATE → WP1-F-04 | WP1.1 | — | P03-06 PASS | ext |

## 3. Finding Codex QA

| Finding | Trạng thái | Commit | Bằng chứng |
|---|---|---|---|
| CODEX-QA-01 | HISTORICAL_FIXED (`143db49`) | — | P03-06 PASS |
| CODEX-QA-02 | FIXED_VERIFIED: phần còn hở được đóng qua IDA-02-004 | D1 | D1 (scrub) + P02-04 PASS |
| CODEX-QA-03 | FIXED_VERIFIED: `try_timestamptz` nhận RFC 3339 (`t` / `z` viết thường, thiếu giây bị từ chối như DATE_TIME của extension) | D2 | S1: FAIL → PASS; P04-07 PASS |
| CODEX-QA-04 | FIXED_VERIFIED: `perf.mjs` không còn literal tên image; image xác minh bằng `system_identifier` | D2 | P04-07: FAIL (literal image) → PASS; PE1–PE5 là test của file mới `perf-env.mjs` (không có trên baseline) |
| CODEX-QA-05 | FIXED_VERIFIED: `/favicon.ico` trả 204 | D4 | OPS6: FAIL (404) → PASS; P06-04: FAIL → PASS |

## 4. Finding WP1 (Antigravity) — không sửa lại

| Finding | Trạng thái | Ghi chú |
|---|---|---|
| WP1-F-01, F-02, F-04…F-09 | FIXED_VERIFIED (WP1.1) | Regression chạy lại PASS ở checkpoint và cuối WP1.2 |
| WP1-F-03 | FIXED_VERIFIED (WP1.1) | Phần backend cùng nguyên nhân gốc (`RC-REMOTE-SCRIPT-DRIFT`) là IDA-06-002, đóng ở D4. `remote.mjs` cập nhật bảng trạng thái cho 12 / 0.3.1 |
| WP1-F-10 | ENV_ONLY | Không thay đổi |

## 5. Tổng kết

| Nhóm | Số lượng |
|---|---|
| Finding IDA còn mở ở checkpoint | 32 |
| — FIXED_VERIFIED | 31 (IDA-05-004 phần topology proxy thật → nợ kỹ thuật TD-04) |
| — DEFERRED | 1 (IDA-06-004) |
| Codex còn mở | 4 (QA-02…05) → 4 FIXED_VERIFIED |

Probe Wave 1 + Wave 2: **11/44 → 41/44**. Ba FAIL còn lại không phải lỗi mã hiện tại:

| Probe | Lý do FAIL |
|---|---|
| P01-01 | Ghi nhận lịch sử commit `70e9cb8` |
| P02-01 | Ghi nhận lịch sử v0.1.0 / v0.1.1 |
| P06-05 | `release/phase5b/SHA256SUMS.txt` là ảnh chụp đóng băng của bản phát hành 5B (`f145047`). Từ đó `serve-frontend.mjs` đã đổi có chủ đích (CODEX-QA-05). `git show f145047:backend/scripts/serve-frontend.mjs` khớp `9d4f…`; 7/8 mục còn lại `sha256sum -c` OK; V3.6 nguyên vẹn |

Không có Critical/High nào còn mở trong phạm vi WP1.2.
