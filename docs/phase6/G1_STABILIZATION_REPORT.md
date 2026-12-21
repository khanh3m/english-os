# G1 Stabilization — Báo cáo khắc phục (migration 0015, DB 0.3.4)

> **Đã thay thế (2026-12-21):** PO chọn migration 0015 **bản Codex** làm nền cho gói G1. Nhánh này chỉ còn là **tham chiếu** —
> không áp, không tích hợp, không chuyển tái nghiệm thu. Checkpoint hiện hành: `feature/phase6c-integration-wp8-g1`
> (`docs/phase6/PHASE6C_INTEGRATION_WP8_G1_REPORT.md`).


> **Trạng thái:** Hoàn thành ở mức **local** — **chờ Antigravity tái nghiệm thu**. Không phải nghiệm thu độc lập; không phải phê
> duyệt G1. Không thực thi G1/G2/G3, không truy cập Supabase remote, không yêu cầu PAT, không deploy, không đổi secret, không merge
> `main`, không dùng dữ liệu học thật. Đồng bộ từ xa **chưa** được tuyên bố là hoạt động; không có gì ở đây là sẵn sàng production.

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/g1-stabilization-0015` (tạo từ checkpoint audit `944fec85b5c3b92f0b974023a5052295ce757bf5`) |
| Audit đầu vào | Antigravity, nhánh `antigravity/g1-migration-readiness-audit`, commit `c8b4787f8ec6d0122805d25e2cf600bb0a14cf0a` — 1044/1045 PASS, 0013 FAIL, 0014 CONDITIONAL PASS, **G1 Local Readiness NO-GO** |
| Migration mới | `central-db/supabase/migrations/20261221000300_g1_stabilization.sql` (0015), 437 dòng, một giao dịch, SHA-256 **`4841e63df0056437dfaf6f6dbdceee530cadcf221cffc3bda8085bafbee260d5`** |
| 0011–0014 | **Không đổi** (SHA-256 `ed5c1294…7305bff`, `13f3154c…69a5a18f`, `e43551dd…a6ebdcc`, `35bf7e93…09fc1b9`; `phase6b_q2` Q2-1 kiểm) |
| Phiên bản | DB **0.3.4** (`db_version`), `srs_algorithm_version` vẫn `2`; `central-db/package.json` 0.3.4 (BL-14); backend 0.2.0 và extension 0.4.0 **không đổi số phiên bản** |
| Gói G1 đề xuất | **0011 + 0012 + 0013 + 0014 + 0015** — `docs/phase6/WP1_G1_MIGRATION_PLAN.md` (đã cập nhật) |
| Baseline | V3.6 `6f6f8724…b323ae89`, V3.7 `e0b50920…b43b08eaf5` — không đổi |

Tài liệu đi kèm: `G1_STABILIZATION_TEST_REPORT.md` (kết quả chạy thật), `G1_FINDING_CLOSURE_MATRIX.md` (từng finding → bằng chứng),
`G1_REQA_HANDOFF.md` (gói chuyển Antigravity). Bằng chứng thô: `docs/phase6/g1-stabilization/evidence/`.

## 1. G1-F-01 (HIGH) — split-brain khi xoá chạy đồng thời với đồng bộ

### 1.1 Nguyên nhân gốc (đã tái hiện trên `944fec8`, `evidence/probes-before-944fec8/g1-migration-probes.log` G1M-04)

- `eos.apply_snapshot` kiểm bia mộ **trước** khi khoá dòng thực thể. Lô nạp đến sau lệnh xoá nhưng trước khi lệnh xoá commit sẽ chờ
  khoá dòng; khi được chạy tiếp nó **không kiểm lại** bia mộ và `INSERT` lại dòng → dòng sống + bia mộ cùng tồn tại (kịch bản B với
  `delete_my_knowledge_by_filter`, kịch bản D với `delete_my_records`).
- Hàm xoá và hàm nạp không có khoá chung → lệnh xoá theo bộ lọc không thấy dòng do một lô **chưa commit** chèn (MVCC), lô commit sau
  đó → mục mới sống sót dù người dùng vừa yêu cầu xoá cả loại đó.

### 1.2 Sửa (0015)

Khoá advisory **dữ liệu người dùng** `hashtextextended('eos:user_data:' || uid, 0)`:

| Hàm | Khoá | Ghi chú |
|---|---|---|
| `eos.begin_sync_batch` (dùng chung cho lô sự kiện, ảnh chụp thực thể, nhật ký ôn) | `pg_advisory_xact_lock_shared` — câu lệnh **đầu tiên** | Các lô của cùng người dùng vẫn chạy song song |
| `eos.delete_my_records`, `eos.delete_my_knowledge_by_filter`, `eos.delete_all_my_learning_data`, `eos.delete_my_account_data` | `pg_advisory_xact_lock` (độc quyền) — ngay đầu hàm | Xoá ↔ nạp của cùng người dùng tuần tự hoá hoàn toàn |
| `eos.apply_snapshot` | — | Phòng thủ nhiều lớp: kiểm lại bia mộ **sau** `FOR UPDATE` khi dòng chưa tồn tại, ngay trước `INSERT` |

Kết quả theo thứ tự commit (READ COMMITTED: mỗi câu lệnh lấy snapshot mới sau khi có khoá):
- **nạp commit trước** → lệnh xoá thấy dữ liệu mới → xoá luôn, ghi bia mộ (Q1: bia mộ thắng);
- **xoá commit trước** → lô nạp thấy bia mộ / thế hệ dữ liệu mới → `deleted_on_server` / `resync_required`, không ghi gì.

Thứ tự khoá không có chu trình: [khoá loại lô `eos:knowledge_cap:` / `eos:snapshot:`] → `user_data` (S) → dòng thiết bị → dòng thực
thể → khoá chặn trùng nhật ký ôn. Hàm xoá chỉ lấy `user_data` (X) rồi khoá dòng, không bao giờ lấy khoá loại lô; hàm nạp không bao
giờ lấy `user_data` (X). G1S-6 (6 thiết bị + 2 luồng xoá × 10 vòng) không có 40P01.

Bảo đảm trên chỉ đúng ở **READ COMMITTED** (mặc định của Postgres/Supabase và của `eos-api`). Ở REPEATABLE READ / SERIALIZABLE ảnh chụp
không làm mới sau khi chờ khoá, nên cả 5 hàm từ chối rõ ràng `eos:isolation_unsupported` (SQLSTATE `0A000`) thay vì âm thầm sai (G1S-9).

### 1.3 Ngữ nghĩa khi chờ khoá — kịch bản A của probe gốc

Probe gốc G1M-04 kịch bản A giữ Tx1 (lô chèn mục mới) **mở** rồi gọi xoá với `SET LOCAL lock_timeout = '2s'`. Với 0015, lệnh xoá
**phải** chờ Tx1 (đó chính là sửa lỗi) → hết 2 giây → `55P03`, giao dịch xoá rollback toàn bộ (không ghi dở; 6 mục sống, 0 bia mộ —
trạng thái nhất quán, người dùng nhận lỗi tạm thời và thử lại). Probe gốc chấm FINDING vì `kNewSurvivedDelete = true`.
- Biến thể **không** có `lock_timeout` giả lập (như backend thật: chỉ `statement_timeout` 15 s, không đặt `lock_timeout`): lệnh xoá chờ
  Tx1 commit rồi xoá cả 6 mục, 6 bia mộ, `kNewSurvivedDelete = false` → G1M-04 **PASS**
  (`evidence/probes-after/g1-migration-probes.adapted.no-lock-timeout.log`).
- Backend 0.2 của nhánh này map `55P03` thành **503 + thử lại** (`errors.js`, test OPS5c) thay vì 500. Backend 0.1 đang chạy trên dev
  không map 55P03, nhưng nó không đặt `lock_timeout` nên không gặp mã này (hết `statement_timeout` là `57014`, vốn đã là 503).

### 1.4 Ảnh hưởng tới Phase 5B dev (`english-os-dev`, 10 migration, backend 0.1.0 v1) — chỉ đánh giá, không vá remote

- Cửa sổ race của kịch bản D (`delete_my_records` 0008 ↔ `apply_snapshot` 0700) **có tồn tại** trên dev ở mức mã. `delete_my_knowledge_by_filter`
  (0013) chưa có trên dev.
- Điều kiện kích hoạt: cùng một người dùng xoá một thực thể trong khi một thiết bị khác của chính họ đang gửi lô sửa đúng thực thể đó, và
  lô tới trong khoảng mili giây trước khi giao dịch xoá commit. Dữ liệu trên dev là dữ liệu tổng hợp + 1 bài luyện E7 do Computer Use thao tác;
  không có cron, không có nhiều thiết bị đồng thời. Claude **không** truy cập remote nên **không xác minh** được dev có dòng split-brain hay không.
- Đề xuất (chỉ đọc, PO tự chạy nếu muốn, không thuộc G1): truy vấn `splitBrain` trong `central-db/tests/node/g1_stabilization.test.js`
  (đếm dòng sống có bia mộ cùng khoá) trong SQL Editor. Nếu > 0: không sửa tay, báo lại để lập kế hoạch. Lỗi đóng khi G1 (gồm 0015) được áp.

## 2. G1-F-02 (MEDIUM) — 23503 / HTTP 500 khi người dùng chưa có `eos.profiles`

- Gốc: `delete_my_records`, `delete_all_my_learning_data`, `delete_my_knowledge_by_filter` ghi `eos.privacy_requests` (khoá ngoại
  `privacy_requests_user_id_fkey` → `profiles`) trong khi người dùng hợp lệ (đã đăng nhập, chưa từng gọi hàm tạo hồ sơ) chưa có dòng
  `profiles` → `23503` → backend trả 500.
- Sửa: ba hàm gọi `eos.ensure_profile(uid)` (cùng cơ chế với `register_device`/`record_consent`) **sau** khi lấy khoá, trước khi ghi sổ.
  **Không** nới RLS, **không** bỏ khoá ngoại (G1S-10 kiểm FK và RLS không đổi). `delete_my_account_data` không gọi `ensure_profile` (nó xoá
  hồ sơ; chạy lại được như WP1.2).
- Kiểm: pgTAP `120` (3 `lives_ok`), G1S-10 (thành công, thử lại an toàn, bia mộ vẫn được ghi để chặn bản gửi muộn), probe gốc G1M-03 **PASS**.

## 3. G1-F-03 (LOW) — `reviewId` trùng trong `srs_replay`

- Gốc: gọi trực tiếp `eos.srs_replay(jsonb)` với mảng có `reviewId` lặp → áp nhiều lần (probe SRS-07: `applied` 11 thay vì 8). Đường
  qua bảng (`ingest_review_log` + `knowledge_srs_replay`) vốn đã an toàn nhờ khoá chính.
- Sửa: khử trùng theo `reviewId` như `ReviewLog.merge` (JS): trùng **y hệt nội dung** → áp một lần (`effectiveAt`/`clockSkew` lấy từ lần
  xuất hiện đầu tiên có `effectiveAt` là số — hội tụ bất kể thứ tự); cùng `reviewId` **khác nội dung** (khoá `CONTENT_KEYS` của JS:
  `reviewId, knowledgeId, kind, grade, status, reviewedAt, installId, clientSeq, testData`) → lỗi `eos:review_conflict` (22023) —
  **không** âm thầm chọn một. Thân thuật toán v2 (0014) giữ nguyên; `srs_algorithm_version` vẫn 2.
- JS: `ReviewLog.merge` đã trả `conflicts` cho cùng tình huống; nhập JSON từ chối `duplicate_id`; IndexedDB `reviewLog` có keyPath
  `reviewId` → JS không thể giữ hai bản cùng ID. **Không đổi mã JS.** Nhất quán JS/SQL: G1S-11 (40 hoán vị × bản trùng, SQL = JS) và
  probe SRS-07 **PASS** (`directSqlDupApplied` 8 = kỳ vọng).

## 4. G1-F-04 (LOW) — guardrail vận hành

| Thành phần | Thay đổi |
|---|---|
| `central-db/scripts/remote.mjs` | Trạng thái 15/0.3.4; mỗi trạng thái có `srsAlgorithm` kỳ vọng (10–13 không có, 14–15 = `2`); `VERIFY_SQL` đọc `srs_algorithm_version`; `verifyChecks` báo lệch |
| `backend/scripts/remote-deploy.mjs` | `DB_STATES` thêm 15/0.3.4; `srsStateOk`; `ROUTES_DB_VERSION` = 0.3.2 (route 0013), `FULL_DB_VERSION` = **0.3.4** (gói đầy đủ); `check` cảnh báo (không chặn) khi DB thấp hơn gói đầy đủ |
| `/v1/sync/status` (`routes.js`) | `capabilities.srsAlgorithmVersion`: 2 (DB ≥ 0.3.3), 1 (0.3.0–0.3.2), `null` (thấp hơn) — `docs/phase5/API_REFERENCE.md` |
| `backend/.../errors.js` | `55P03` → 503 tạm thời |
| `central-db/scripts/g1-restore-rehearsal.mjs` | `db_version` kỳ vọng 0.3.4 |
| Tài liệu | `WP1_G1_MIGRATION_PLAN.md` (gói 0011–0015, SHA 0015, điều kiện dừng 14/0.3.3, phục hồi tiến nay là 0016; sửa đường dẫn ADR-0007 sai thành `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md`); `central-db/CHANGELOG.md` (0.3.4 + mục 0.3.3 bị thiếu trước đây) |

Probe gốc COMPAT-03 vẫn ghi FINDING vì cố định `FULL_DB_VERSION === '0.3.3'`; giá trị đúng sau 0015 là `0.3.4` (gói đầy đủ). Hai điều kiện
còn lại của COMPAT-03 (`srsAlgorithmVersion` trong capabilities, `VERIFY_SQL` kiểm `srs_algorithm_version`) đều đạt. Bản điều chỉnh tối thiểu
(chỉ đổi hằng `0.3.3` → `0.3.4`) đạt — `evidence/probe-adaptations/g1-rehearsal-compat-probes.adapted.patch`.

## 5. WP6-F04 — E2E WP6-E10 `boundingBox() = null`

- **Nguyên nhân gốc (đã truy vết, không phải đoán):** MutationObserver + stack trên `#view-now` cho thấy luồng mở tổng kết vẽ 3 lần (bấm
  lịch sử → đang tải → kết quả), rồi một lần thứ 4 `renderNow ← render ← load` ~100–200 ms sau. Nguồn: `chrome.tabs.onUpdated(status:
  'complete')` của chính tab → `reload()` (debounce 250 ms) → `load()` → `render()` → `root.replaceChildren(...)` thay **toàn bộ** tab "Hiện
  tại" dù nội dung y hệt → các nút test vừa tìm thấy bị gỡ khỏi trang → `boundingBox()` null. Trong sử dụng thật, cùng cơ chế xảy ra mỗi
  khi trang STUDY4 gửi dữ liệu (`STATE_CHANGED`), khi tab tải xong hoặc theo chu kỳ 15 giây: cú bấm có thể rơi vào nút vừa bị gỡ, tiêu điểm và
  vị trí trình đọc màn hình bị mất, thẻ `role="alert"` bị đọc lại. Bằng chứng: `evidence/wp6-f04/wp6-e10.trace-before-fix.log`.
- **Sửa:** `LAC.UI.patchChildren` / `sameTree` (`lac-copilot/extension/src/sidepanel/ui.js`); `renderNow` chỉ thay thẻ có nội dung khác
  (thuộc tính, văn bản, và `value`/`checked`/`selected` của ô nhập — thuộc tính JS không phản chiếu ra HTML), giữ nguyên đối tượng DOM,
  trình xử lý và tiêu điểm của thẻ không đổi. Không đổi giao diện, không tăng timeout, không tắt/nới test.
- **Test:** E2E **WP6-E10b** (xác định: phát `STATE_CHANGED` sau khi mở tổng kết → 4 nút giữ nguyên đối tượng DOM, thẻ bị đánh dấu "cũ"
  vẫn được vẽ lại; trên mã cũ thất bại); DOM `patchChildren.test.js` (3). `wp6Summary.e2e.test.js` chạy **10/10 lần đạt 14/14** sau sửa;
  trước sửa WP6-E10 thất bại 5/6 lần chạy trên cùng máy.
- Ảnh giao diện không đổi (không đổi CSS/bố cục); không cần gói extension preview mới — xem §8.

## 6. Finding đã theo dõi khác

| ID | Kết quả |
|---|---|
| WP12-F01 | **Sửa trong 0015**: `result_summary_bounds_error` trả `summary_counts_exceed_total` khi `attemptedCount` > `totalQuestions`. An toàn với extension (`attemptedCount` = đúng + sai ≤ tổng). CHECK của bảng không đổi (khôi phục bản sao lưu cũ không hỏng). pgTAP `120` (4), probe G1M-06 |
| WP12-F02 | **Sửa trong `remote.mjs`**: nhận diện thẻ đô-la có ký tự Unicode (`$việt$`) và không coi `…_end`/`xend` là `END` (kiểm ký tự đứng trước). Test OPS5b; probe G1M-06 `wp12f02_hits = []` |
| BL-14 | **Sửa**: `central-db/package.json`/`package-lock.json` = 0.3.4; G1S-12 khoá đồng bộ package = lock = CHANGELOG mới nhất = `db_version` = trạng thái cao nhất của `remote.mjs` |
| BL-05, BL-06, CX-WP11-01, IDA-08-001 | Vẫn đạt (probe COMPAT-02, REH-02, SRS-09, G1M-06 chạy lại trên bản mới) |
| IDA-06-004 | Vẫn trì hoãn (vận hành cloud, cần phê duyệt) |

## 7. Tương thích

| Tổ hợp | Kết quả (local, dữ liệu tổng hợp) |
|---|---|
| Backend 0.1.0 thật (`f145047`) × DB 0.3.4 | COMPAT-01 PASS (bản gốc chạy trên cây có 15 migration) |
| Extension 0.3.1 thật × backend 0.2.0 × DB 0.3.4 (BL-05) | COMPAT-02 PASS |
| Backend 0.2.0 × DB 10/11/12/13/14/15 (BL-06) | REH-02 (10…14) + `phase6b_q2` Q2-2 (10 → 15, API backend 0.1/0.2 ở mỗi bước) |
| Extension 0.4.0 × backend 0.2.0 × DB 0.3.4 | test backend EXT/FE chạy mã extension thật + Chromium |
| Client đang chạy ở REPEATABLE READ | Không có client nào như vậy (backend dùng mặc định); nếu có sẽ nhận `0A000` rõ ràng |

## 8. Giao diện / gói extension

Thay đổi extension duy nhất là cách vẽ lại tab "Hiện tại" (giữ nút không đổi). Không đổi HTML/CSS, không đổi bố cục, ảnh `docs/phase6/wp6`
sinh lại giống về nội dung (đã khôi phục bằng `git checkout` để không tạo diff ảnh vô nghĩa). Vì vậy **không** tạo gói preview/HTML mới cho
G1 Stabilization; gói tích hợp với WP8 (V3.8) sẽ được bàn giao ở bước tích hợp theo quyết định PO.

## 9. Không làm / còn mở

- Không chạm 0001–0014, không chạm nhánh `antigravity/*`, `codex/*`, `main`; script audit gốc của Antigravity **không** bị sửa — bản điều
  chỉnh chỉ ở dạng patch trong `evidence/probe-adaptations/` (đổi hằng số migration/phiên bản, thêm biến thể không `lock_timeout`).
- Probe rehearsal gốc của Antigravity (`g1-rehearsal-compat-probes.mjs` dòng 116) đặt `ALTER ROLE eos_api WITH LOGIN PASSWORD …` ở mức
  cluster mà không hoàn nguyên; chạy regression DB ngay sau đó làm 5 test "eos_api NOLOGIN" thất bại. Đã khôi phục `NOLOGIN` trước khi chạy
  regression chính thức (`G1_STABILIZATION_TEST_REPORT.md` §4). Đề nghị Antigravity cho probe tự hoàn nguyên.
- G1 vẫn **chưa** được duyệt. Áp lên dev cần: Antigravity tái nghiệm thu 0015, PO duyệt bằng câu ở `WP1_G1_MIGRATION_PLAN.md` §1.2, PAT mới
  quyền tối thiểu, thời hạn ngắn, thu hồi sau G1.
