# ADR-0007 — Ôn sớm không giãn khoảng ôn (WP5-F02)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

- **Trạng thái: ĐÃ DUYỆT — phương án A (PO, 2026-12-21). Đã kích hoạt ở mức LOCAL:** `ReviewLog` (`SRS_ALGORITHM_VERSION = 2`) và
  migration tiến **0014** `20261221000200_srs_v2_early_review.sql` (DB 0.3.3, SHA-256 `35bf7e93…09fc1b9`), chỉ áp trên DB test cục bộ.
  **Chưa** áp lên Supabase: 0014 thuộc gói G1 = 0011 + 0012 + 0013 + 0014, cần PO duyệt **thực thi** G1 riêng. Phê duyệt của PO là
  phê duyệt phát triển 0014 ở local, không phải phê duyệt chạy G1, không deploy, không đổi secrets.
- PO chấp nhận ngưỡng 24 giờ (ôn trong vòng 24 giờ trước hạn không bị coi là sớm) với điều kiện giải thích rõ trên giao diện — đã làm (§7).
- Ngày: 2026-12-21 · Phase 6C, viết trong WP6 theo quyết định PO về WP5-F02.
- Liên quan:
  - `ADR-0006_REVIEW_LOG.md` (nhật ký ôn chỉ-thêm, phát lại xác định);
  - `WP5_FINDING_REGISTRY.md` (WP5-F02, WP5-F03);
  - `WP1_G1_MIGRATION_PLAN.md`.
- Bằng chứng:
  - bản cài tham chiếu `lac-copilot/tests/helpers/srsEarlyReference.js`;
  - test vector `lac-copilot/tests/fixtures/srs-early-review-vectors.json`;
  - test `lac-copilot/tests/unit/wp6SrsEarlyVectors.test.js` (3 test).

## 1. Bối cảnh

Thuật toán SRS hiện tại (v1) có từ WP1. Nó chạy ở hai nơi và hai nơi phải cho cùng kết quả:
- JS: `ReviewLog.step` / `replay`;
- SQL: `eos.srs_replay`, đã nằm trong migration 0011 và bị ghim checksum.

v1 **không phân biệt** lượt ôn sớm với lượt ôn đúng hạn. Khi người dùng chủ động "Ôn sớm" ở WP5 và chọn "Nhớ rồi", khoảng ôn vẫn nhân với hệ số dễ như ôn đúng hạn. Ôn sớm vài lần liên tiếp có thể đẩy một mục từ 3 ngày lên 50 ngày (vector V3).

**Quyết định của PO (2026-12-21):**
- Ôn sớm vẫn ghi nhận lượt ôn.
- Chọn "Nhớ rồi" khi ôn sớm thì **không tăng** khoảng ôn.
- Trả lời sai thì được điều chỉnh lịch để củng cố, theo thuật toán được duyệt.
- **Không** được sửa riêng tầng giao diện, vì như vậy các thiết bị sẽ tính lịch khác nhau.

## 2. Đánh giá ảnh hưởng (thực hiện trước khi sửa)

| Khía cạnh | Ảnh hưởng của phương án A (đánh giá trước khi sửa — đã xác nhận khi kích hoạt) |
|---|---|
| **Schema dữ liệu** (client 1.3.0, bảng `eos.knowledge_review_log`) | **Không đổi.** Lượt "sớm" được suy ra khi phát lại, từ trạng thái ngay trước lượt đó. Không thêm trường, không thêm cột |
| **Nhật ký ôn** | **Không đổi.** Vẫn chỉ-thêm. Mỗi lượt sớm vẫn là một dòng `graded` như cũ. Không sửa, không xoá dòng nào |
| **Phát lại SRS** | Hàm bước đổi **chỉ** với lượt sớm có grade `good` hoặc `hard`. Lượt đúng hạn, quá hạn, mục mới, `again` và `status_set` giữ y hệt v1 (T2 kiểm thuộc tính này) |
| **effectiveAt / lệch đồng hồ** | Lượt có sớm hay không được xét theo `effAt(e) = effectiveAt ?? reviewedAt`, so với `dueAt` của trạng thái trước. Máy chủ kẹp `effectiveAt` khi đồng hồ lệch quá 5 phút, nên mọi thiết bị đồng bộ đều thấy cùng một mốc. Thiết bị chưa đồng bộ có thể tạm thấy khác; khi đồng bộ, bản sửa WP5-F01 đưa về cùng một kết quả |
| **Múi giờ** | Ngưỡng "sớm" là **24 giờ tuyệt đối** trước `dueAt`, không dùng "hôm nay" theo giờ máy. Vì vậy thiết bị ở múi giờ khác (và SQL ở UTC) cho cùng kết quả. Hệ quả: ôn trong vòng 24 giờ trước hạn **không** bị coi là sớm (V6), kể cả khi giao diện WP5 xếp mục đó vào "chưa đến hạn". Sai lệch tối đa 1 ngày và luôn có lợi cho người học |
| **Dữ liệu cũ** | Extension v0.3.1 (bản đang cài) **không có** nhật ký ôn. Extension 0.4.0 và DB 0.3 **chưa phát hành**, G1 chưa áp. Như vậy **chưa có dữ liệu thật nào** tính theo v1. Nếu kích hoạt trước khi phát hành 0.4.0, v2 là thuật toán của bản phát hành đầu tiên và không cần chuyển đổi dữ liệu. Nhật ký sinh trong lúc thử local sẽ được phát lại theo v2, nên lịch có thể đổi; nhật ký không mất gì |
| **Đa thiết bị** | Phát lại vẫn theo thứ tự toàn phần của WP1, nên kết quả không phụ thuộc thứ tự nhận (T3: 30 hoán vị + bản trùng). Điều kiện: **mọi** client và SQL cùng dùng v2. Vì vậy không được bật trên một nơi riêng lẻ |
| **SQL (máy chủ)** | Cần **migration tiến mới** (dự kiến `0014`, `create or replace function eos.srs_replay`), vì không được sửa 0011 đã ghim checksum. Hiện chưa có endpoint nào gọi `eos.knowledge_srs_replay`; `GET /v1/knowledge/due` đã chuyển sang WP8. Như vậy máy chủ chưa có hành vi nào phụ thuộc v1 |
| **Kế hoạch G1** | Gói G1 tăng từ `0011 + 0012 + 0013` lên **`0011 + 0012 + 0013 + 0014`**. Cần: diễn tập lại, cập nhật `WP1_G1_MIGRATION_PLAN.md`, chạy test so khớp JS ↔ SQL (`knowledge_v2.test.js`, `wp1_1_probes.test.js`) với vector v2 |
| **Backend `eos-api`** | Không đổi mã |
| **Giao diện WP5** | Bỏ câu "mỗi lượt vẫn vào lịch ôn". Thay bằng: "Ôn sớm được ghi lại nhưng không làm giãn lịch ôn; trả lời 'Chưa nhớ' thì LAC đưa mục về ôn sớm hơn". Không có logic riêng ở giao diện |

## 3. Các phương án

| | Phương án | Schema / migration | Xác định đa thiết bị | Đánh giá |
|---|---|---|---|---|
| **A** (PO duyệt) | Suy ra "sớm" khi phát lại: `effAt(e) < dueAt_trước − 24h` | Không đổi schema. Thêm 1 migration hàm (`0014`) | Có, vì chỉ phụ thuộc vào nhật ký | Chi phí thấp nhất; không đụng hợp đồng đồng bộ |
| B | Ghi cờ `early` vào từng lượt ôn (trường nội dung mới) | Schema 1.4.0, thêm cột, đổi `content_hash` và hợp đồng 1.0–1.3 | Có | Biết chính xác người dùng bấm "Ôn sớm" (cũng giải được WP5-F03), nhưng đổi hợp đồng đồng bộ và cần client cũ tương thích. Chi phí cao |
| C | Chỉ chặn ở giao diện (không ghi, hoặc ghi mà bỏ qua khi tính) | — | **Không**: thiết bị khác và SQL tính khác nhau | **Loại**, theo quyết định PO |
| D | Giữ v1 | — | Có | Không đáp ứng định hướng PO |

## 4. Quy tắc v2 (đã duyệt, đang chạy ở local)

Gọi `s` là trạng thái ngay trước lượt `e`. Lượt `e` là **sớm** khi thoả cả ba điều kiện:
- `e.kind = 'graded'`;
- `s.reviewCount > 0` và `s.dueAt` khác null;
- `effAt(e) < s.dueAt − 86 400 000 ms`.

Xử lý từng trường hợp:

| Lượt | v1 (đã thay thế) | v2 (đang chạy) |
|---|---|---|
| `good` sớm | interval × ease (hoặc 1→3); streak + 1; dueAt = e + interval | Ghi nhận: reviewCount + 1, lastGrade, lastReviewId, lastReviewedAt. **Giữ nguyên** interval, ease, streak, dueAt |
| `hard` sớm | interval × 1,2; streak = 0 | Như `good` sớm nhưng **streak = 0**. Không giãn, không rút |
| `again` sớm | interval = 1; lapses + 1; ease − 0,20; streak = 0 | **Như v1**: củng cố, hẹn lại sau 1 ngày |
| Còn lại | — | **Như v1** |

Các bất biến giữ nguyên:
- thứ tự phát lại `(effAt, installId, clientSeq, reviewId)`;
- kẹp khoảng ôn ≤ 3650 ngày;
- lượt `testData` không ảnh hưởng mục thật;
- bia mộ thắng (xoá mục thì xoá luôn nhật ký của mục).

## 5. Nguyên tắc chuyển đổi phiên bản thuật toán

1. **Phiên bản thuật toán là thuộc tính của mã phát lại, không của dữ liệu.** Không lưu SRS dẫn xuất làm nguồn sự thật; `knowledge.srs` chỉ là bộ nhớ đệm và luôn được tính lại từ nhật ký.
2. Có hằng số `SRS_ALGORITHM_VERSION` ở cả JS (`reviewLog.js`) và SQL (`eos.db_meta.srs_algorithm_version`, ghi bởi 0014, kèm test so khớp). JS và SQL đổi **cùng một lúc**, trong cùng một bộ test vector.
3. **Trước phát hành đầu tiên** (đã áp dụng 2026-12-21): chuyển thẳng sang v2, không cần mốc chuyển. Lý do: chưa có client phát hành nào sinh nhật ký ôn; trên dev `knowledge_review_log` chưa tồn tại (G1 chưa áp). Hệ quả cho G1: nếu 0014 không áp được thì **không** phát hành extension 0.4.0 (máy chủ v1, client v2 sẽ lệch) — ghi ở `WP1_G1_MIGRATION_PLAN.md` §3.
4. **Sau khi đã phát hành** (nếu sau này đổi lần nữa): dùng mốc `T_cutover`, ghi cứng trong mã:
   - lượt có `effAt < T_cutover` phát lại theo luật cũ;
   - lượt từ mốc trở đi phát lại theo luật mới.

   Cách này giữ được lịch sử đã hiển thị cho người dùng và vẫn xác định trên mọi thiết bị. Trong giai đoạn có nhiều phiên bản cùng chạy, client cũ có thể **hiển thị** hạn ôn khác; nhật ký không bị ảnh hưởng. Máy chủ dùng `upgrade_recommended` để nhắc cập nhật.
5. Thứ tự phát hành không đổi: **DB (migration `0014`) → backend (không đổi mã) → extension.**
6. Mỗi lần đổi thuật toán phải có ba thứ: ADR, bảng test vector cho v_cũ và v_mới, và test so khớp JS ↔ SQL.

## 6. Test vector

Thời điểm gốc `t0` = 2027-01-04 01:00 UTC; `dueAt` tính bằng số ngày kể từ `t0`. Chi tiết đầy đủ ở `srs-early-review-vectors.json`.

| # | Chuỗi lượt (ngày: grade) | v1: interval / dueAt / streak / trạng thái | v2: interval / dueAt / streak / trạng thái | Lượt sớm |
|---|---|---|---|---|
| V1 | 0 good, 1 good, 4 good, 12 good | 20 / 32 / 4 / đang ôn | giống v1 | 0 |
| V2 | 0, 1, **1,5** good | 8 / 9,5 / 3 / đang ôn | **3 / 4 / 2 / đang học** | 1 |
| V3 | 0, 1, **1,2, 1,4, 1,6** good | 50 / 51,6 / 5 / **đã thuộc** | **3 / 4 / 2 / đang học** | 3 |
| V4 | 0 good, 1 good, **2 again** | 1 / 3 / 0 (ease 2,3; lapses 1) | giống v1 (củng cố) | 1 |
| V5 | 0, 1, 4 good, **5 hard** | 10 / 15 / 0 | **8 / 12 / 0** | 1 |
| V6 | 0, 1, 3,5 good (12 giờ trước hạn) | 8 / 11,5 / 3 | giống v1 (không sớm) | 0 |
| V7 | 0, 1, **2**, 4 good | 20 / 24 / 4 | **8 / 12 / 3** | 1 |
| V8 | 0, 1, 64 good (bỏ học 60 ngày) | 8 / 72 / 3 | giống v1 (không phạt) | 0 |
| V9 | 0 good (mục mới) | 1 / 1 / 1 | giống v1 | 0 |

Kết quả test (đã chạy thật, 2026-12-21, sau khi kích hoạt):
- `wp6SrsEarlyVectors.test.js` 3/3 — T1: cột v2 khớp **mã chạy thật** (`ReviewLog.replay`, `SRS_ALGORITHM_VERSION` = 2) và bản tham
  chiếu độc lập; cột v1 khớp bản v1 **đóng băng** (`srsEarlyReference.stepV1`). T2: thuộc tính §4 + `ReviewLog.step` = tham chiếu từng
  bước. T3: 30 hoán vị cho cùng kết quả; ranh giới 24 giờ đúng đến ±1 ms (đúng −24 giờ → không sớm).
- `central-db/tests/node/srs_v2.test.js` 4 test — V1: 9 vector qua `eos.srs_replay` = v2 = JS (mọi trường); V2: 400 nhật ký ngẫu nhiên
  đa thiết bị (dày quanh mép 24 giờ) JS ↔ SQL khớp, kể cả khi đảo thứ tự nhận; V3/V5: nâng cấp có dữ liệu 13 → 14 giữ nguyên nhật ký
  ôn từng byte (md5), quyền mọi hàm không đổi, checksum 0011–0013 không đổi, SRS chuyển sang v2 = JS trên chính nhật ký đã lưu, API
  backend 0.1/0.2 chạy; V4: lệch đồng hồ — "sớm" xét theo `effectiveAt` do máy chủ kẹp.
- pgTAP `110_srs_v2.test.sql` 14 assertion (metadata, thuộc tính hàm, ranh giới ±1 ms, hard/again sớm, effectiveAt).
- Vector dùng chung `knowledge-v13-vectors.json` sinh lại cho v2 (`srs.cases` thêm cột `dueDay`; `srsLong` v2; họ mới `srsOnTime`
  — mỗi lượt đúng vào hạn trước đó — giữ độ phủ kẹp 3650 của F-02 vì chuỗi cách 1 ngày dưới v2 phần lớn là ôn sớm).
- Các test cũ chạm SRS được sửa theo ý định ban đầu: test kiểm giãn khoảng/kẹp chuyển sang lượt **đúng hạn** (giữ kỳ vọng cũ);
  test kiểm chính thuật toán đổi giá trị theo v2 (có ghi chú giá trị v1 cũ).

## 7. Việc đã làm sau khi PO duyệt (2026-12-21, chỉ local)

1. ✅ `reviewLog.js`: `SRS_ALGORITHM_VERSION = 2`, `EARLY_THRESHOLD_MS = 86 400 000`, `isEarly`; quy tắc §4 trong `step`.
2. ✅ Migration tiến `20261221000200_srs_v2_early_review.sql` (0014): `create or replace function eos.srs_replay` (cùng chữ ký,
   `immutable`, `search_path` rỗng — quyền giữ nguyên), `db_version` 0.3.3, `db_meta.srs_algorithm_version = 2`. **0011–0013 không
   sửa** (checksum kiểm bởi `phase6b_q2` Q2-1 và `srs_v2` V3). Schema client **giữ 1.3.0** — đúng đánh giá §2.
3. ✅ `WP1_G1_MIGRATION_PLAN.md`: G1 = 0011 + 0012 + 0013 + 0014 (SHA 0014, bước, điều kiện dừng, phục hồi). Diễn tập có dữ liệu
   10 → 11 → 12 → 13 → 14 (`phase6b_q2` Q2-2), diễn tập sao lưu/khôi phục (`g1_restore_rehearsal`, đích 0.3.3), công cụ
   `remote.mjs` / `remote-deploy.mjs` chấp nhận 14/0.3.3 — **chỉ kiểm local, không gọi mạng**.
4. ✅ Giao diện: tab "Ôn tập" giải thích ngưỡng (`#rv-early-rule`): *"lượt ôn sớm hơn hạn quá 24 giờ được ghi lại nhưng không làm
   giãn lịch ôn; trả lời “Chưa nhớ” thì LAC đưa mục về ôn sớm hơn. Ôn khi còn dưới 24 giờ tới hạn được tính như ôn đúng hạn."*;
   thẻ ôn sớm và tổng kết phiên có câu tương ứng; câu cũ "mỗi lượt vẫn vào lịch ôn" đã bỏ (E2E kiểm). `ADR-0006` §7 cập nhật.
5. ✅ Regression đầy đủ — kết quả ở `WP6_TEST_REPORT.md` §SRS v2.

**Chưa làm (cần phê duyệt riêng):** áp 0014 lên Supabase (thực thi G1), deploy backend, phát hành extension 0.4.0.
