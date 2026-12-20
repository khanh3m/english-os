# WP1.2 — Báo cáo kiểm thử

Mọi số liệu dưới đây là **kết quả chạy thật** trên container của phiên làm việc. Môi trường:

- DB: `supabase/postgres:17.12.0.006` tại 127.0.0.1:54322.
- GoTrue local; Chromium do Playwright cài sẵn.
- Edge runtime: `supabase/edge-runtime:v1.82.0`.

Chỉ dùng **dữ liệu tổng hợp**: không dùng dữ liệu STUDY4 thật, không gọi STUDY4, không có thao tác nào trên Supabase cloud.

Bằng chứng gốc (log đầu ra) ở `docs/phase6/wp1_2-evidence/`.

## 1. Regression tổng

| Bộ | Checkpoint `f64d572` (WP1.1) | Cuối WP1.2 (mã = `c2f11f9`) | Test thêm |
|---|---|---|---|
| Extension: unit | 224 | **255** | +31 (26 D1 + 5 D3) |
| Extension: DOM | 27 | **27** | 0 |
| Extension: E2E Playwright | 40 | **40** | 0 |
| DB: pgTAP | 322 | **357** (9 file, 0 skip) | +35 (`090_wp1_2.test.sql`) |
| DB: Node | 64 | **78** | +14 (MD1–MD9, PE1–PE5) |
| Backend | 55 | **67** | +12 (W12-1…6, OPS1…6) |
| Edge smoke | 7 | **7** | 0 |
| **Tổng** | **739/739** | **831/831** | **+92** |

Ghi chú về môi trường:

- Mọi runner kết thúc với `EXIT 0`, `fail 0`, không test nào bị skip.
- Backend 67 và smoke 7 chạy ở bước D4 (`wp12_D4_backend.tail.txt`, `wp12_D4_smoke.tail.txt`) trên đúng mã của `c2f11f9`. Sau D4 không còn thay đổi mã, chỉ thêm tài liệu.
- Extension và DB chạy lại lần cuối trên `c2f11f9` (`wp12_final_ext.tail.txt`, `wp12_final_db.tail.txt`).
- E2E sinh lại ảnh trong `lac-copilot/docs/screenshots` và `docs/phase5/screenshots`. Các ảnh này đã được khôi phục bằng `git checkout`, nên không có ảnh nào được cập nhật trong WP1.2.

## 2. Test mới

Mỗi test mới được chạy trên mã baseline `f64d572` để xác nhận nó tái hiện lỗi. Khi test gọi hàm hoặc export **chưa có** trên baseline, file test không nạp được — đó **không** phải bằng chứng tái hiện hành vi. Với những test đó, WP1.2 chạy một **biến thể chỉ dùng API cũ** (lưu ở `wp1_2-evidence/baseline-variants/`) hoặc dựa vào probe IDA tương ứng. Bảng dưới ghi rõ từng trường hợp.

| File | Số test | Kết quả trên `f64d572` | Bằng chứng "trước" |
|---|---|---|---|
| `lac-copilot/tests/unit/wp1_2D1.test.js` | 26 | 26/26 FAIL, **đều do hành vi**: `InvalidStateError` (IDA-02-002), mất lỗi/thiết lập khi ghi đồng thời, email Unicode không bị che, `RangeError: Invalid time value`, `__proto__` lọt, đọc không chờ `bootReady`, event không mang `testData`, `saveManualResult` không từ chối, mất thời gian học khi đồng hồ lùi, selector không hợp lệ, rò `SYNTH_CSRF_SECRET_1`… | `wp12_D1_before.txt` |
| `lac-copilot/tests/unit/wp1_2D3.test.js` | 5 | 5/5 FAIL. D3-3, D3-4, D3-5 **do hành vi** (D3-3 tái hiện "hồi sinh"). D3-1, D3-2 FAIL vì hàm `resyncCutoff` chưa có | `wp12_D3_before_ext.txt` |
| `central-db/supabase/tests/090_wp1_2.test.sql` | 35 | Bản gốc dừng ở hàm chưa tồn tại (`result_summary_bounds_error`). Biến thể chỉ dùng API cũ: **8 FAIL** ở S1–S3 (timestamp `t`/`z` bị từ chối, thiếu giây/múi giờ được nhận, kết quả 116.67% được nhận, view đếm phiên test_data), rồi **dừng ở S4** (truy vấn view cũ lỗi `more than one row returned`) — **S4, S5 không chạy được trên DB cũ**. Bằng chứng trước cho S4/S5 là probe P04-05, P04-06, P05-01 (đều FAIL trên baseline) | `wp12_D2_before_pgtap*.txt`, `wp12_before_ida04*.txt`, `wp12_before_ida05*.txt` |
| `central-db/tests/node/wp1_2_multidevice.test.js` | 9 | MD1 (`constraint:learning_sessions_pkey`), MD4 (chỉ đổi thẻ bị coi unchanged), MD8 (vượt giới hạn 6 lần) FAIL do hành vi | `wp12_D2_before_md.txt` |
| `central-db/tests/node/wp1_2_perf_env.test.js` | 5 | Không nạp được — file mới `scripts/perf-env.mjs` chưa có. Bằng chứng trước của CODEX-QA-04 là P04-07 (perf.mjs cứng tên image) FAIL | `wp12_review_before_PE.txt`, `wp12_before_ida04*.txt` |
| `backend/tests/wp1_2.test.js` | 6 | Bản gốc không nạp được (thiếu export `clientIp`). Biến thể baseline (bỏ W12-4 — unit của hàm mới): **5/5 FAIL do hành vi** — W12-1 thử lại trả 500; W12-2 đếm 2/2/3 thay vì 1/1/1; W12-3 8/8 request lọt; W12-5 trả 400; W12-6 thiếu `serverTime` | `wp12_review_before_backend_variant.txt` |
| `backend/tests/wp1_2_ops.test.js` | 6 | Bản gốc không nạp được (thiếu export `DB_STATES`). Biến thể baseline: OPS1, OPS2, OPS3, OPS6 chạy **nguyên văn** → FAIL (sslmode trùng được nhận; `SSLMODE=` chữ hoa không bị xoá; `?host=` được nhận; favicon 404). OPS4, OPS5 thay bằng bản kiểm tương đương trên API cũ → FAIL (cứng `0.2.0/10`; `COMMIT` không bị chặn) | `wp12_review_before_backend_variant.txt`, `wp12_D4_before_tls.txt` |

Các biến thể baseline được chạy lại khi rà soát tài liệu (2026-12-20) trên stack dựng từ chính mã `f64d572` (11 migration). Sau đó stack được dựng lại từ mã hiện tại và chạy: W12 + OPS **12/12 PASS** (`wp12_review_after_backend_W12_OPS.txt`), backend đầy đủ **67/67 PASS** (`wp12_review_backend_full.tail.txt`).

Các test MD2, MD3, MD5, MD6, MD7, MD9 PASS ngay trên DB cũ. Đây là test **bảo vệ** cho các kịch bản đa thiết bị bắt buộc (xem `WP1_2_MULTI_DEVICE_SYNC_REPORT.md`), không phải test tái hiện lỗi.

### 2.1 Adversarial test độc lập cho mã mới

Những test này tấn công trực tiếp chính bản sửa, không chỉ kiểm lại kịch bản IDA:

| Test | Tấn công |
|---|---|
| MD1 | 2 thiết bị × 8 vòng chèn đồng thời cùng bản ghi mới |
| MD8 | 8 lần `register_device` đồng thời khi đang 19/20 |
| MD9 | Cùng `eventId` từ hai thiết bị cùng lúc |
| OPS1 | `sslmode` trùng, khác hoa thường, kèm `ssl=`, kèm `uselibpqcompat` |
| OPS2 | Đối chiếu bằng chính `pg-connection-string` rằng mọi cấu hình được chấp nhận đều bật TLS thật |
| OPS3 | **Đường vòng mới tìm thấy trong WP1.2**: `127.0.0.1?host=<máy-từ-xa>` qua được kiểm tra loopback và kết nối **không TLS** |
| OPS5 | `BEGIN` / `COMMIT` ẩn trong `$tag$`, chú thích, chuỗi `E'…'`, định danh `"…"`; và `BEGIN ATOMIC` (cố ý fail-closed) |
| W12-3 | Xoay vòng phần bên trái của XFF trong khi hop bên phải giữ nguyên |
| W12-4 | Cấu hình nguồn IP sai bị từ chối |
| D3-1, D3-2 | Đồng hồ nhanh / chậm; RTT > 60 s; `clearedAt` > `serverTime`; NaN |
| D3-3 | Event tạo trước mốc xoá trên thiết bị nhanh 15 phút |
| D1 / IDA-03-001 phòng thủ lớp 2 | Dữ liệu cũ đã lệch cờ vẫn xuất ra file nhất quán |
| D1 / IDA-02-002 | `onversionchange` gọi trực tiếp (handle bị đóng bất ngờ) |
| D1 / IDA-02-004 | Email Unicode tiếng Việt, mật khẩu trong ngoặc có khoảng trắng, `set-cookie`, csrf |

## 3. Thay đổi test cũ — không phải nới assertion

| Test | Thay đổi | Lý do |
|---|---|---|
| `010_schema.test.sql` (db_version) | `0.3.0` → `0.3.1` | Thêm migration tiến 0012 |
| `knowledge_v2` M1 | 11 → 12 migration; áp `1` → `2`; `0.3.0` → `0.3.1` | Như trên. Vẫn kiểm checksum 10 migration cũ không đổi và mọi dòng giữ nguyên |
| `remote_apply` R3 | `v: '0.3.0'` → `'0.3.1'` | Như trên |
| `wp1_1_probes` PROBE-A | 10 → 12 migration; áp `2` | Như trên. Vẫn so snapshot toàn vẹn trước = sau |
| `wp1_1_probes` PROBE-H | Trạng thái chuẩn 12/0.3.1, **thêm 3 assertion** | Mới: dừng ở 11/0.3.0 hợp lệ; 12 migration + 0.3.0 → lệch; 13 migration → lệch. Đây là **siết chặt hơn**, không nới |
| `resultMatching.test.js` (rào chắn resultId) | **Đổi đặc tả có chủ đích (IDA-03-002).** Trước: kết quả có `resultId` nhỏ hơn mốc bị bỏ qua im lặng (0 ứng viên, phiên kẹt `SUBMIT_PENDING`). Nay: vẫn **không tự ghép** (`resultId` null, assertion giữ nguyên), nhưng có đúng 1 ứng viên `result_id_older_than_known` để người dùng xác nhận | Bản gốc chính là hành vi IDA-03-002 mô tả: kết quả nhập tay với số lớn làm mốc lệch, chặn bài nộp thật. Test mới kiểm **nhiều hơn** (4 assertion thay vì 1) |

Không test nào bị xoá, skip hoặc chuyển sang `todo`.

## 4. Probe IDA Wave 1 + Wave 2

Chạy probe gốc từ `4015272` (`scripts/ida/*.mjs`) trong một git worktree tách riêng. Worktree đã được gỡ sau khi chạy xong.

| Bộ | Trước (`f64d572`) | Sau (`c2f11f9`) | FAIL còn lại |
|---|---|---|---|
| IDA-01 | 2/8 | **7/8** | P01-01: ghi nhận lịch sử `70e9cb8`; mã hiện tại `leaked=[]` |
| IDA-02 | 2/8 | **7/8** (harness) / 6/8 (gốc) | P02-01 HISTORICAL_FIXED. Bản gốc còn FAIL P02-05 vì probe gọi `EventQueue.build` thiếu `selectorVersion` (mã production luôn truyền) |
| IDA-03 | 3/8 (harness) | **8/8** (harness) | Bản gốc sập ở `saveManualResult` vì nay hàm ném `missing_test_id`, đúng khuyến nghị IDA |
| IDA-04 | 1/8 (gốc); harness 2/8 | **8/8** (harness) | Bản gốc tự kẹt ở P04-03 (giải thích bên dưới) |
| IDA-05 | 2/7 | **7/7** (gốc) | — |
| IDA-06 | 1/5 | **4/5** (harness) | P06-05: `SHA256SUMS.txt` đóng băng của 5B (xem ma trận §5) |
| **Tổng** | **11/44** | **41/44** | 3 FAIL đều không phải lỗi mã hiện tại |

### Harness (`scripts/wp1_2/make-ida-harness.py`)

Harness **không đổi điều kiện PASS/FAIL** của probe. Nó chỉ sửa những chỗ probe gốc không chạy được khi gặp hành vi đúng sau khi sửa:

| Probe | Thay đổi của harness | Vì sao |
|---|---|---|
| ida03 P03-02, P03-06 | Bọc `saveManualResult` / `importBundle` bằng `try/catch` | Hàm nay từ chối đầu vào hỏng (`missing_test_id`, `orphan_review_log`) thay vì ghi dữ liệu |
| ida02 P02-05 | Thêm `selectorVersion` vào lời gọi | Để đo đúng lỗi `RangeError` |
| ida04 P04-03 | Commit/rollback **ngay khi từng lời gọi** `register_device` trả về | Probe gốc chờ mọi lời gọi xong rồi mới commit. Với khoá hàng `for update` đúng, lời gọi thứ 2 chờ lời gọi thứ 1 commit → deadlock phía client. Đã chạy bản gốc và xác nhận nó treo; tiến trình được dừng và backend bị terminate |
| ida06 P06-03 | Bắt exception `EOS_TX_CONTROL` | `buildMigrationRequest` nay ném lỗi khi gặp `BEGIN` / `COMMIT` top-level |

Trên `f64d572`, **probe gốc** ida04 tái hiện P04-03: 8/8 lần đăng ký đồng thời đều lọt, tổng 27 thiết bị (`wp12_before_ida04-central-db-probes.txt`). Harness ida04 trên `f64d572` cho 6/8 FAIL (`wp12_before_ida04_harness.txt`); riêng P04-03 không tái hiện trong lần chạy harness đó vì kết quả phụ thuộc thời điểm. MD8 là bằng chứng tái hiện tất định cho cùng lỗi (vượt giới hạn 6 lần).

## 5. Các tiêu chí khác

| Tiêu chí | Kết quả | Cách kiểm |
|---|---|---|
| Baseline V3.6 | SHA-256 `6f6f8724…ae89` khớp | `sha256sum`; P06-05 `v36BaselineIntact=true` |
| WP-UX V2 | Không có file `docs/phase6/wpux*` hay prototype nào bị đổi | `git diff --stat f64d572` |
| Không mất dữ liệu khi nâng cấp extension | E2E 37–40 (v0.1.1 / v0.2.0 / v0.3.0 / v0.3.1 → v0.4.0) PASS | — |
| Không mất dữ liệu khi nâng cấp DB | M1, PROBE-A (10 → 12 migration, snapshot trước = sau); G1R-1 (dump → khôi phục → diễn tập áp mọi migration sau 0010, tức 0011 + 0012) PASS | — |
| Migration 0011 | SHA-256 `ed5c1294…5bff`, không đổi | — |
| Migration 0012 | `20261219000100_wp1_2_stabilization.sql`, SHA-256 `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` | — |
| Schema export | Sinh lại: 21 bảng, 15 view, 112 hàm | — |

## 6. Chưa kiểm thử

| Hạng mục | Lý do | Theo dõi |
|---|---|---|
| Chrome thật: SW bị kill thật, nhiều cửa sổ, nâng cấp qua Chrome Web Store / "Load unpacked" | Mới kiểm bằng mô phỏng (fake-indexeddb, `onversionchange` giả, E2E Playwright với extension) | TD-05 |
| Supabase cloud | Không có thao tác cloud nào. 0012 và backend mới **chưa** áp / deploy | G1 + deploy |
| STUDY4 thật | Không chạy | — |
