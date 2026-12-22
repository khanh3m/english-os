# WP1.2 — Foundation Stabilization & Independent Audit Remediation

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

## Thông tin chung

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-wp1-2`, tạo từ baseline `f64d572bf793f01652746f18d97af72543601bab` (WP1.1) |
| Nhánh không đụng tới | `feature/phase6b-wp1` (Codex đang nghiệm thu), `antigravity/*`, `codex/*`: không sửa, không merge |
| Trạng thái | Hoàn thành ở mức **local**. Chờ nghiệm thu |
| Đã làm trên cloud | Không có. Chưa G1, chưa deploy, chưa đổi secret/signup/cron, chưa yêu cầu PAT |

### Tài liệu đi kèm

| Tài liệu | Nội dung |
|---|---|
| `WP1_2_FINDING_CLOSURE_MATRIX.md` | Trạng thái từng finding |
| `WP1_2_TEST_REPORT.md` | 831 test, probe, thay đổi test |
| `WP1_2_MULTI_DEVICE_SYNC_REPORT.md` | 7 kịch bản bắt buộc, EOS10 |
| `WP1_2_SECURITY_PRIVACY_REPORT.md` | TLS, XFF, xoá tài khoản, testData |
| `WP1_2_TECHNICAL_DEBT.md` | 12 hạng mục trì hoãn / nợ kỹ thuật (TD-01…TD-12) |
| `WP1_G1_MIGRATION_PLAN.md` | Cập nhật cho G1 = 0011 + 0012 |
| `wp1_2-evidence/` | Log trước/sau |

## 1. Checkpoint trước khi sửa (brief §C)

1. **Git.** Git sạch; `HEAD = f64d572`; nhánh mới tạo từ đúng commit đó.
2. **Regression WP1.1: 739/739 PASS.**

   | Bộ | Số test |
   |---|---|
   | Extension | 291 |
   | pgTAP | 322 |
   | DB Node | 64 |
   | Backend | 55 |
   | Smoke | 7 |

3. **Probe Wave 1 + 2 (IDA-01…06, từ commit `4015272`): 11/44 PASS.** Probe được chạy trong worktree tách riêng. Kết quả tái hiện đúng các finding còn mở.
4. **Tài liệu đã đọc.**
   - Toàn bộ `IDA-01…06_REPORT.md` (nguyên nhân gốc và bằng chứng tái hiện của từng finding).
   - `IDA_WAVE1_SUMMARY.md`, `IDA_WAVE2_SUMMARY.md`, `FINDING_REGISTRY.md`.
   - Các probe trong `scripts/ida/`.
   - Báo cáo WP1 của Antigravity (`490b515`, `WP1_ANTIGRAVITY_QA_REPORT.md`). Ở checkpoint WP1.2, phần này dựa vào lần đọc đầy đủ trong WP1.1 (F-01…F-10 đã FIXED_VERIFIED). Khi rà soát tài liệu (2026-12-20) đã **đọc lại toàn văn**: không có finding nào ngoài F-01…F-10; các nợ kỹ thuật T1–T12 của WP1 vẫn mở và được ghi lại ở `WP1_2_TECHNICAL_DEBT.md` TD-12.
   - Báo cáo Codex QA (`lac-copilot/docs/qa/FINDINGS.md`).
   - `WP1_1_REMEDIATION_REPORT.md`, `WP1_G1_MIGRATION_PLAN.md`.
5. **Phân loại** (chi tiết ở ma trận §1):
   - 30 STILL_OPEN;
   - IDA-04-003 PARTIAL_FIXED (phần kiến thức đã khoá ở F-06);
   - IDA-03-006 MERGED_DUPLICATE → WP1-F-04;
   - IDA-02-001 và CODEX-QA-01 HISTORICAL_FIXED;
   - CODEX-QA-02 PARTIAL_FIXED; CODEX-QA-03/04/05 STILL_OPEN;
   - WP1-F-01…F-09 FIXED_VERIFIED (không sửa lại); WP1-F-10 ENV_ONLY.

## 2. Các nhóm khắc phục

Mỗi nhóm được commit và push riêng.

| Nhóm | Commit | Phạm vi | Finding |
|---|---|---|---|
| D1 | `aa7ca31` | Extension và lưu trữ cục bộ | IDA-01-001…006; IDA-02-002…007; IDA-03-001…005; CODEX-QA-02 |
| D2 | `080c832` | DB và đồng bộ nhiều thiết bị: migration tiến **0012** | IDA-04-001…006; IDA-05-001 (phần DB); CODEX-QA-03, CODEX-QA-04 |
| D3 | `2efb1a7` | Backend, quyền riêng tư, phục hồi dữ liệu | IDA-05-001…005 (EOS10 = IDA-05-002) |
| D4 | `c2f11f9` | An toàn vận hành cloud | IDA-06-001 (+ đường vòng `?host=` mới), IDA-06-002, IDA-06-003, CODEX-QA-05; kế hoạch G1 |
| J | (commit này) | Tài liệu bàn giao, bằng chứng, generator harness | — |

### Điểm đáng chú ý

**IDA-02-002 — vòng đời IndexedDB.**
- `Db` / `AuthStore` xoá promise kết nối khi `onversionchange` hoặc `onclose`.
- Thao tác kế tiếp tự mở lại.
- Nếu handle đã đóng mà chưa kịp nhận sự kiện (mở transaction gặp `InvalidStateError`), bỏ handle cũ và mở lại một lần.

**IDA-03-001, IDA-03-002 — toàn vẹn sao lưu.**
- Lan cờ testData có ghi lý do gắn cờ, nên khi gỡ cờ thì gỡ đúng phần đã gắn.
- `saveManualResult` không bao giờ ghi `testId: null`.
- Kết quả nhập tay không còn làm mốc nhận diện kết quả thật bị lệch.

**IDA-04-001/002/003 — đồng thời.** Thứ tự khoá cố định: advisory theo người dùng + loại thực thể → thiết bị → dòng thực thể. So sánh dữ liệu con được đưa vào `apply_snapshot`. Đăng ký thiết bị khoá hồ sơ trước khi đếm.

**IDA-05-002 (EOS10) — không chỉ sửa phép so sánh.** Gồm ba phần:
- đo lệch đồng hồ bằng `serverTime`;
- chế độ bảo thủ khi không đo được;
- dấu `entitySync` revision để chặn bản ghi thuộc thế hệ cũ bất kể giờ máy.

Extension không xoá dữ liệu local. Dữ liệu mới hợp lệ vẫn được gửi. Chi tiết: `WP1_2_MULTI_DEVICE_SYNC_REPORT.md` §3.

**IDA-06-001 — TLS.** Ngoài lỗi `sslmode` trùng lặp mà IDA báo, WP1.2 tìm thấy thêm một đường vòng **chưa được ghi nhận**: `127.0.0.1?host=<remote>` kết nối tới máy từ xa không TLS. Đã sửa và có test OPS3.

## 3. Migration và quy tắc phát hành

**Không sửa 0001–0011.**
- 0011 vẫn SHA-256 `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`, đúng bản Codex đang nghiệm thu.
- Lý do không sửa trực tiếp 0011, dù 0011 chưa áp remote: sửa sẽ làm sai lệch đối tượng nghiệm thu của Codex. WP1.2 vì vậy dùng migration tiến.

**0012** `20261219000100_wp1_2_stabilization.sql`:
- `db_version` = 0.3.1;
- SHA-256 `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f`;
- không thêm bảng hay cột;
- `v_knowledge_duplicates` thêm cột `sense_key` ở cuối view.

**G1 = 0011 + 0012.**
- Dừng ở 11/0.3.0 là trạng thái hợp lệ (`remote.mjs` và `remote-deploy.mjs` đều chấp nhận). 0012 chỉ siết thêm.
- Kế hoạch G1 đã cập nhật:
  - các bước 0/1/5/6/9;
  - điểm dừng giữa 0011 và 0012 (§3);
  - sửa tiếp phải dùng 0013 (§4);
  - phải deploy lại backend (§5);
  - nhất quán sao lưu, bảo vệ file, phạm vi phục hồi (§1.5–§1.7);
  - vận hành O1–O5 (§6).

**Thứ tự phát hành không đổi:** DB 0.3 (0011 + 0012) → backend 0.2 (WP4) → extension 0.4.0.

**Phiên bản:**

| Thành phần | Phiên bản sau WP1.2 |
|---|---|
| DB | 0.3.1 |
| Extension | 0.4.0, schema 1.3.0, IndexedDB v3 (không đổi) |
| Backend | 0.1.0, chưa phát hành (TD-09) |

**Schema export:** sinh lại; 21 bảng, 15 view, 112 hàm. Catalog bảng không đổi, vì không có bảng mới.

## 4. Kết quả

**Regression: 831/831 PASS.**

| Bộ | Số test |
|---|---|
| Extension | 322 = 255 unit + 27 DOM + 40 E2E |
| pgTAP | 357 |
| DB Node | 78 |
| Backend | 67 |
| Smoke | 7 |

So với checkpoint (739) là +92 test mới. Không test nào bị xoá, skip hay nới. Riêng `resultMatching` có **đổi đặc tả có chủ đích**, kiểm nhiều assertion hơn (xem TEST_REPORT §3).

**Mỗi finding đã sửa có bằng chứng FAIL trên `f64d572` và PASS trên `c2f11f9`** (chi tiết từng finding: ma trận §2; cách tái hiện: TEST_REPORT §2):
- D1: 26/26 FAIL do hành vi → PASS;
- D3: D3-3/4/5 FAIL do hành vi (D3-3 tái hiện "hồi sinh"); D3-1/2 FAIL vì hàm mới chưa có → PASS;
- MD1, MD4, MD8: FAIL → PASS;
- 090: 8 FAIL ở S1–S3 → PASS. S4/S5 không chạy được trên DB cũ; bằng chứng trước là probe P04-05, P04-06, P05-01;
- W12 và OPS: file gốc không nạp được trên baseline (thiếu export mới), nên dùng **biến thể chỉ dùng API cũ**: 11/11 FAIL do hành vi → bản gốc 12/12 PASS trên mã hiện tại;
- PE1–PE5: file mới; bằng chứng trước của CODEX-QA-04 là probe P04-07.

**Probe Wave 1 + 2: 11/44 → 41/44.** Ba FAIL còn lại:
- P01-01, P02-01: ghi nhận lịch sử;
- P06-05: file checksum đóng băng của bản 5B.

Cả ba đều không phải lỗi mã hiện tại.

**Đóng finding:**
- 31/32 finding IDA còn mở → FIXED_VERIFIED. Riêng IDA-05-004 còn phần xác minh topology proxy thật (TD-04).
- 1/32 → DEFERRED: IDA-06-004, cần phê duyệt cloud.
- Codex: QA-02…05 → FIXED_VERIFIED.

**Không phát sinh Critical/High regression.** Baseline V3.6 SHA-256 `6f6f8724…ae89` khớp. WP-UX V2 không đổi.

## 5. Giới hạn — điều KHÔNG được tuyên bố

- **Không** tuyên bố đồng bộ từ xa đã hoạt động.
- **Không** tuyên bố sẵn sàng production.
- Mọi bản sửa DB/backend **chỉ có hiệu lực trên dev sau G1 và deploy**; cả hai đều cần phê duyệt.
- **Chưa** kiểm thử trên Chrome thật (SW kill thật, nhiều cửa sổ, nâng cấp qua Chrome) → TD-05.
- **Chưa** kiểm thử trên STUDY4 thật. Mọi test dùng dữ liệu tổng hợp hoặc mock.
- Harness probe chỉ bọc lời gọi, không đổi điều kiện PASS/FAIL (TEST_REPORT §4).

## 6. Việc cần người dùng / PO quyết định

Chưa thực hiện việc nào trong số này.

1. **Nghiệm thu WP1.2.** Codex / Antigravity / PO; có thể chạy Wave 3 trên nhánh này.
2. **G1:** áp 0011 + 0012 lên `english-os-dev` theo `WP1_G1_MIGRATION_PLAN.md`. Cần PO duyệt và một PAT mới quyền tối thiểu, thời hạn ngắn, thu hồi sau G1. WP1.2 không yêu cầu PAT.
3. **Deploy lại `eos-api`** sau G1 (TD-02). Cần phê duyệt.
4. **Vận hành 5B** (TD-01): cron bảo trì, đóng signup, dữ liệu E7. Mỗi việc cần phê duyệt riêng.
