# WP1.1 — Báo cáo khắc phục & tăng cường bảo mật

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-wp1` |
| Baseline (trước sửa) | `decfbc894c615ca9d05e57f164c5115191e759c3` |
| Nguồn nghiệm thu | `antigravity/qa-phase6b-wp1` @ `490b515`, `WP1_ANTIGRAVITY_QA_REPORT.md`. Đã đọc toàn bộ; **chỉ đọc**, không merge nhánh này |
| Quyết định trước đó | PO **NO-GO** G1 tại `decfbc8` |
| Ngày | 2026-12-19 |
| Trạng thái | Đã hoàn thành **ở mức local**. Chờ Antigravity nghiệm thu độc lập lần 2, sau đó PO phê duyệt G1 |

**Không thực hiện trong WP1.1:**
- Không chạy migration trên Supabase. Không deploy backend.
- Không phát hành extension 0.4.0. Không đổi secret. Không yêu cầu PAT.
- Không sửa V3.6 (SHA-256 vẫn là `6f6f8724…ae89`, đã kiểm lại) và không sửa WP-UX V2.
- Không triển khai WP2. Không merge, không force push, không tạo PR.

**Dữ liệu:** 100% tổng hợp. Không dùng dữ liệu học tập thật, không dùng STUDY4 thật.

---

## 1. Môi trường kiểm thử (đã chạy thật)

| Thành phần | Giá trị |
|---|---|
| Container phiên | Linux, Node 22, Docker |
| Postgres | `supabase/postgres:17.12.0.006` tại 127.0.0.1:54322. Chỉ dùng DB test `eos_*` |
| Stack backend local | gateway + GoTrue (`eos-gotrue`) + SMTP giả. Edge smoke chạy trong `supabase/edge-runtime` |
| Trình duyệt mặc định | playwright 1.63.0 + Chrome for Testing 158.0.8127.88 |
| Trình duyệt tái hiện F-10 | playwright 1.59.1 + Chrome for Testing **147.0.7727.15**. Đây là bản tải chính thức từ storage.googleapis.com; **không phải** máy của Antigravity |
| Bằng chứng "trước sửa" | git worktree tách tại `decfbc8`. Chạy chính các test mới của WP1.1 trên mã cũ |
| Ghi chú NODE_PATH | Container có sẵn `NODE_PATH` toàn cục, nên F-08 không tự lộ ra. F-08 được kiểm trong clone sạch với `NODE_PATH` để trống (§3, F-08) |

## 2. Xác nhận 0011 chưa từng áp remote (brief §D)

| Bằng chứng | Kết luận |
|---|---|
| Lịch sử git: file `20261218000100_knowledge_bank_v2.sql` xuất hiện lần đầu ở `decfbc8`. Không có commit, nhật ký hay báo cáo G1 nào | Chưa có lần áp nào được ghi nhận |
| `PHASE5B_CLOUD_INTEGRATION_REPORT.md` và Closeout C10 (`f145047`): dev `english-os-dev` dừng ở 10 migration; PAT bị thu hồi ngày 2026-12-17 (HTTP 401) | Sau thời điểm thu hồi không còn công cụ nào để áp |
| Báo cáo Antigravity §Tóm tắt: "migration `0011` **chưa được áp lên bất kỳ môi trường remote nào**" | Khớp |
| Kiểm tra trực tiếp trên dev | **CHƯA CHẠY** vì không có PAT, và brief cấm yêu cầu PAT. Kế hoạch G1 có **bước 0** là câu SQL chỉ đọc để PO tự chạy; nếu thấy 0011 đã có thì dừng |

Kết luận: 0011 được **sửa trực tiếp**, không tạo migration 0012. 10 migration đã phát hành giữ nguyên từng byte: `git diff decfbc8` chỉ có thay đổi ở file 0011 trong `supabase/migrations/`, và runner kiểm checksum đạt khi migrate các DB test.

**Checksum 0011**

| | SHA-256 |
|---|---|
| Cũ (`decfbc8`) | `87c55eba…6c7dc` |
| **Mới (WP1.1)** | **`ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`** |

---

## 3. Finding closure matrix

"Trước" = test mới chạy trên `decfbc8`. "Sau" = chạy trên mã WP1.1. Mọi số liệu đều đã chạy thật.

| ID | Mức | Sửa gì (ở đâu) | Test chứng minh | Trước | Sau | Trạng thái |
|---|---|---|---|---|---|---|
| **F-01** | Critical | `trg_review_log_append_only` chuyển thành SECURITY DEFINER với `search_path=''`. Trigger **chỉ** cho qua một trường hợp: `pg_trigger_depth() > 1` **và** chỉ `source_device_id` đổi từ giá trị sang NULL **và** mọi cột khác giống hệt (so `to_jsonb(new)-'source_device_id'` với old) **và** thiết bị cũ **không còn** trong `eos.devices`. Tức là đúng tác động của `ON DELETE SET NULL` sau khi thiết bị đã bị xoá. Mọi trường hợp khác vẫn raise `eos:review_log_append_only` (42501). Không tắt trigger, không cấp thêm UPDATE. Không dựa riêng vào `pg_trigger_depth`: một trigger tạm ở độ sâu 2 cố sửa `grade` hay gỡ liên kết khi thiết bị còn tồn tại đều bị chặn (080 R1) | pgTAP 080 R1/R2; probe B1/B2/B3; backend **ACC4** (xoá tài khoản qua API `eos-api`, xoá `auth.users`, xoá thiết bị, sửa trái phép → 42501) | B1/B2/B3 FAIL; 080: 13/50 ok, 10 fail | 080 50/50; probe 13/13; ACC4 đạt | **Đóng** |
| **F-02** | High | `MAX_INTERVAL_DAYS = 3650` có ở cả JS (`KnowledgeLimits.maxIntervalDays`, `ReviewLog.capIv`) và SQL (`srs_replay`: `max_iv constant int := 3650`, `db_meta.srs_max_interval_days`). Tính bằng `bigint` rồi mới kẹp. `reviewedAt` phải nằm trong [2000-01-01, 2100-01-01) ở cả JS (`entryError`) và SQL (`eos:invalid_review_time`), nên `dueAt` ≤ 2100 + 3650 ngày | Vector dùng chung `srsLong` (14 case: 19/20/25/100/10 000 lượt good; các chuỗi good/hard/again hỗn hợp) trong unit R02-1 và Node W4 (SQL); R02-2 kiểm bất biến trên 3 000 chuỗi ngẫu nhiên; probe C1/C2 | C1 sập `22003`; C2 cho 18 673 833 ngày; R02 FAIL; W4 FAIL | Tất cả đạt; SQL = JS trên cả 14 case | **Đóng** |
| **F-03** | High | (a) `remote.mjs verify --stage pre-5b\|post-5b`. `post-5b` yêu cầu `eos_api` có LOGIN + CONNECT. Cả hai stage vẫn yêu cầu NOINHERIT, không SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB, REPLICATION, không có quyền CREATE trên database, thành viên duy nhất là `authenticated`, checksum khớp lịch sử. Không nới kiểm tra nào, còn thêm 3 kiểm tra mới. (b) Kế hoạch G1 viết lại: PAT cũ **đã thu hồi**; PAT mới chỉ cấp sau khi PO duyệt, quyền tối thiểu, thời hạn ngắn, nhập qua biểu mẫu network secret, thu hồi ở bước 11 và kiểm lại bằng 401. (c) Backup phục hồi được trên gói Free: `pg_dump` từ máy PO, kèm snapshot JSON, rồi **diễn tập khôi phục** bằng `scripts/g1-restore-rehearsal.mjs` trước khi áp. `export_my_data` là phương án phụ | Probe H (`verifyChecks` + chạy `VERIFY_SQL` trên DB thật, mô phỏng `ALTER ROLE eos_api LOGIN`/`CREATEDB` trong giao dịch rollback); G1R-1/2/3 (khôi phục khớp ảnh chụp; ảnh chụp bị sửa → báo lệch đúng bảng; rào chắn tên DB/dump hỏng) | H FAIL (post-5b bị chặn) | H đạt; G1R 3/3 | **Đóng ở mức local.** Verify trên dev thật **chưa chạy** (không có PAT; đây là bước của G1) |
| **F-04** | Medium | `JsonExport.importBundle`: tính lại `srs`/`learningStatus`/`mastery` qua `ReviewLog.replay` + `applyToKnowledge`; giữ `archived` và `status_set` thủ công hợp lệ. reviewLog mồ côi → `ImportError orphan_review_log`, từ chối **cả file**. Nhập lặp lại không nhân bản. Cùng `reviewId` khác nội dung → giữ bản trên máy và báo `reviewLogConflicts`. Mục có bia mộ máy chủ (`serverDeleted`) không được nhập lại. Toàn bộ chạy trong **một** `db.write`, nên nguyên tử | Unit R04-1…R04-6 (R04-1 = PROBE-E4) | 0/6 | 6/6 | **Đóng** |
| **F-05** | Medium | Thêm `KnowledgeModel.canonicalProvenance` (bỏ khoá null/undefined, upgrade idempotent). SQL `map_knowledge` dùng `jsonb_strip_nulls(provenance)`; precheck `provenance_immutable` so sánh dạng đã chuẩn hoá ở cả hai vế. Đổi `generatorVersion` hay `ruleId` có giá trị vẫn bị chặn | Probe E; unit R05-1; 080 R4 | E FAIL (`ruleId:null` bị chặn nhầm) | Đạt | **Đóng** |
| **F-06** | Medium | `pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:'‖uid,0))` ở đầu `ingest_entity_snapshots` khi `entity_type='knowledge'`, **trước** `begin_sync_batch`, nên thứ tự lấy khoá luôn cố định: cap → devices → change_counters. **Nguyên nhân gốc:** các lô của cùng thiết bị vốn đã tuần tự (vì cập nhật dòng `devices`); lỗi đua chỉ xảy ra khi **nhiều thiết bị** của cùng người dùng đẩy đồng thời | Node W1 (12 giao dịch / 12 thiết bị ở mốc 19 995), W1b (3 vòng × 8), W2 (lô kiến thức + lô nhật ký xen kẽ, không deadlock), W3 (khoá theo người dùng: `pg_locks` thấy đúng khoá advisory; thiết bị khác của A bị `lock_timeout` 55P03; B không bị chặn) | W1: 14 mục mới, vượt lên **20 009**; W1b vượt; W3 FAIL | 5/5; đúng 20 000; 0 deadlock | **Đóng** |
| **F-07** | Medium | `testData` thành **nội dung** của lượt ôn: có trong `content_hash` của SQL và trong `CONTENT_KEYS` của JS. Cùng `reviewId` khác `testData` (false→true hay true→false) → `event_conflict`, không âm thầm bỏ cờ. Lượt test gắn vào mục thật → `test_data_mismatch` (SQL) / `review_test_data_mismatch` (nhập JSON). `knowledge_srs_replay` chỉ dùng lượt test khi mục cha cũng là test; `v_knowledge_progress` loại mục test; `replay(…,{parentTestData})` ở JS làm tương tự. `appendReview` kế thừa cờ của mục | Unit R07-1/2/3; 080 R5; probe G | G FAIL (trả `duplicate`); R07 FAIL | Đạt | **Đóng.** Nợ: phía JS chưa ép đơn điệu cờ `testData` của **mục** knowledge như server (§7) |
| **F-08** | Low | `backend/tests/frontend.test.js` dùng `requireExt('playwright')` (lấy từ `lac-copilot/node_modules` qua đường dẫn tuyệt đối), giống EXT. Không thêm dependency mới vào backend | Clone sạch → `npm ci` → `NODE_PATH=` (rỗng) | Cách cũ `Cannot find module 'playwright'` | Cây chính, không NODE_PATH: FE 4/4. Clone sạch: FE1/3/4 đạt; FE2 lỗi OTP do SMTP giả dùng chung (§5) | **Đóng** |
| **F-09** | Low | `sync_status` trả `recommendedExtensionVersion` (lấy từ `db_meta.extension_recommended_version`, mặc định `''` → null). `upgradeRecommended` chỉ bật khi meta là semver hợp lệ **và** `extension_version` của thiết bị nhỏ hơn. Ở 0.3.0 meta rỗng → không bao giờ gợi ý. Khi phát hành 0.4.0, chỉ cần đặt meta trong migration hoặc thao tác phát hành của backend 0.2, cơ chế vẫn giữ nguyên | Probe J; 080 R6; 070 test 43; Node M1 | J FAIL (0.3.1 → `true`) | Đạt | **Đóng** |
| **F-10** | Low | `tests/helpers/e2e.js`: trên Chrome 147, request đích của redirect do `route.fulfill` trả về **không được route chặn lại** mà đi ra mạng (đã tái hiện bằng script tối giản với mọi mã 301/302/303/307, **không cài extension**). Sửa: ánh xạ `study4.com`/`www.study4.com` về một server HTTPS local trả **cùng** nội dung fixture (hàm `respond` dùng chung, chứng chỉ tự ký sinh trong thư mục tạm, chỉ cho phiên test). Trên Chrome 158, route vẫn xử lý như trước. Không sửa mã extension, không đụng logic chống gắn nhầm kết quả, không xoá, skip hay đổi assertion nào | E2E đầy đủ trên Chrome 147 (worktree git) | **39/40** (test 5 `chrome-error`, khớp số liệu Antigravity) | **40/40**, 0 skip; Chrome 158: 40/40 | **Đóng** |

---

## 4. 14 probe đối kháng của Antigravity — tái hiện trước/sau

13 probe DB nằm trong `central-db/tests/node/wp1_1_probes.test.js`. PROBE-E4 là unit test `R04-1` trong `lac-copilot/tests/unit/wp1_1Remediation.test.js`. Assertion **chặt hơn** bản của Antigravity: C2 yêu cầu đúng 3650; G yêu cầu `testData` là nội dung; J yêu cầu `upgradeRecommended=false`. Vì vậy một số probe Antigravity ghi "PASS (cảnh báo)" sẽ FAIL ở cột trước.

| Probe | Nội dung | Antigravity @decfbc8 | Tái chạy @decfbc8 | **Sau WP1.1** |
|---|---|---|---|---|
| A | Nâng cấp DB có dữ liệu 10 → 11; snapshot trước = sau; parity 0 | PASS | PASS | **PASS** |
| B1 | `delete_my_account_data` khi có nhật ký | FAIL 42501 | FAIL | **PASS** |
| B2 | `DELETE FROM auth.users` khi có nhật ký | FAIL 42501 | FAIL | **PASS** |
| B3 | `DELETE FROM eos.devices`: nhật ký giữ nội dung, mất liên kết | FAIL 42501 | FAIL | **PASS** |
| C1 | 20 lượt good: không tràn số, khớp JS | FAIL 22003 | FAIL | **PASS** |
| C2 | Biên 19 lượt: interval = 3650 | PASS (cảnh báo 18 673 833) | FAIL | **PASS** |
| D | RLS / cách ly A–B / anon / revoke / export_page | PASS | PASS | **PASS** |
| E | `provenance_immutable` với `ruleId:null` | FAIL | FAIL | **PASS** |
| E4 | Nhập JSON: recompute + chặn mồ côi | FAIL | FAIL | **PASS** |
| F | Parity chuẩn hoá Unicode JS ↔ SQL | PASS | PASS | **PASS** |
| G | Lệch đồng hồ, giả mạo effectiveAt, testData, bản nháp | PASS (ghi nhận F-07) | FAIL | **PASS** |
| H | `remote.mjs verify` sau Phase 5B | FAIL | FAIL | **PASS** |
| I | Bia mộ & chống hồi sinh | PASS | PASS | **PASS** |
| J | 0.3.1 + 0.4.0 đồng tồn tại; F-09 | PASS (ghi nhận F-09) | FAIL | **PASS** |
| **Tổng** | | 7 PASS / 7 FAIL | **4 PASS / 10 FAIL** | **14/14** |

---

## 5. Regression đầy đủ sau sửa (đã chạy thật)

| Bộ | Lệnh | @decfbc8 | Sau WP1.1 | Kết quả |
|---|---|---|---|---|
| Extension unit | `cd lac-copilot && npm test` | 210 | **224** (+14 `wp1_1Remediation`) | 224/224 |
| Extension DOM | (cùng lệnh) | 27 | 27 | 27/27 |
| Extension E2E (Chrome 158) | (cùng lệnh) | 40 | 40 | 40/40, 0 skip |
| central-db pgTAP | `cd central-db && npm test` | 272 | **322** (+50, file `080`) | 322/322 (8 file) |
| central-db Node | (cùng lệnh) | 43 | **64** (+13 probe, +5 concurrency, +3 G1R) | 64/64 |
| backend | `cd backend && npm test` (stack local) | 54 | **55** (+ACC4) | 55/55 |
| backend edge smoke | `npm run edge:smoke` | 7 | 7 | 7/7 |
| **Tổng** | | **653** | **739** (+86) | **739/739**, 0 fail, 0 skip |

Đã chạy lại toàn bộ 653 test cũ. Không xoá, skip hay nới assertion nào. Chỉ đổi kỳ vọng ở đúng 3 chỗ, mỗi chỗ là hành vi được brief yêu cầu thay đổi:
- 070 test 43 và Node M1: kỳ vọng `upgradeRecommended` false/null (F-09).
- `srs_replay` trong 070: `reviewedAt` dời vào khoảng thời gian hợp lệ (F-02). Giá trị cũ `1`/`2` ms (năm 1970) giờ đúng là bị từ chối.

**Kiểm tra bổ sung**

| Kiểm tra | Kết quả |
|---|---|
| Nâng cấp DB có dữ liệu 10 → 11 (PROBE-A, G1R-1, `g1-integrity-snapshot.sql`) | Snapshot trước = sau, parity 0 |
| Khôi phục từ dump vào DB mới + diễn tập 0011 (G1R-1) | Khớp ảnh chụp nguồn; 0011 áp sạch; parity 0 |
| Concurrency ở ngưỡng 20 000 (W1/W1b/W2/W3) | Không vượt, không deadlock |
| RLS / quyền riêng tư (PROBE-D, pgTAP 020/070/080) | Đạt; trigger mới bị revoke khỏi public/anon/authenticated |
| Tương thích ngược 0.3.1 ↔ 0.4.0 (PROBE-J, EXT3b, `updateCompat` 5/5) | Đạt |
| Schema catalog | `npm run schema:export` đã sinh lại (21 bảng, 15 view, 107 hàm); `gen-contract-mapping` chạy (10 định nghĩa, 198 trường) — file mapping không đổi |
| SHA-256 V3.6 | Khớp `6f6f8724…ae89` |
| Ảnh `docs/screenshots`, `docs/phase5/screenshots` | Đã khôi phục bằng `git checkout`, không commit |

---

## 6. FAIL / BLOCKED / chưa chạy

| Hạng mục | Trạng thái | Lý do |
|---|---|---|
| Áp 0011 lên `english-os-dev` (G1) | **CHƯA CHẠY** (cấm) | Chờ Antigravity lần 2 và PO duyệt G1 |
| Kiểm trực tiếp 0011 chưa có trên dev | **BLOCKED** | Không có PAT. Bước 0 của kế hoạch G1 |
| `remote.mjs verify --stage post-5b` trên dev thật | **BLOCKED** | Không có PAT. Đã kiểm trên DB local có mô phỏng LOGIN. Chưa biết trên Supabase thật `has_database_privilege(eos_api, CREATE)` có trả false không; nếu true thì verify sẽ dừng G1 đúng thiết kế và cần PO quyết |
| FE2 trong **clone sạch** | **FAIL (hạ tầng test)** | SMTP giả dùng chung của stack ghi mailbox vào `.local` của cây chính, nên clone không đọc được OTP. Ở cây chính không có NODE_PATH: 4/4. Không phải lỗi F-08 |
| F-10 trên đúng máy Antigravity | **Chưa chạy** | Đã tái hiện bằng Chrome 147.0.7727.15 tải chính thức (cùng revision), cho kết quả trước 39/40 khớp Antigravity. Cần Antigravity xác nhận lại ở lần 2 |
| Diễn tập khôi phục với dữ liệu dev thật | **Chưa chạy** | Chỉ chạy bằng dữ liệu tổng hợp. Dữ liệu thật sẽ được diễn tập trên máy PO trong G1 (bước 3–4 của kế hoạch) |
| Đồng bộ từ xa | Không tuyên bố | Không có gì trong WP1.1 cho thấy đồng bộ từ xa đã hoạt động với dữ liệu thật |

---

## 7. Nợ kỹ thuật còn lại

| # | Nợ | Ảnh hưởng | Đề xuất |
|---|---|---|---|
| TD-1 | Endpoint `eos-api` cho reviewLog (đẩy/kéo) chưa có, thuộc WP4/backend 0.2 | Nhật ký ôn chỉ ở thiết bị cho đến WP4 | WP4 |
| TD-2 | Client chưa đọc `upgradeRecommended` / `recommendedExtensionVersion` | Không có (server không bật cờ cho đến khi meta được đặt) | Đọc ở 0.4.0 khi phát hành theo thứ tự DB 0.3 → backend 0.2 → ext 0.4.0 |
| TD-3 | Xung đột reviewLog khi nhập JSON: luôn giữ bản trên máy, chỉ báo số lượng | Người dùng không chọn được bản nào thắng | Cân nhắc UI so sánh ở WP sau |
| TD-4 | JS chưa ép đơn điệu cờ `testData` của **mục** knowledge (server đã ép) | Thấp; nhập JSON đã chặn lượt test gắn vào mục thật | Thống nhất ở WP4 |
| TD-5 | Kiểm `CREATE` trên database của vai trò trên Supabase thật chưa xác minh | Có thể làm verify dừng G1 | Kiểm ở bước 2 của G1; PO quyết nếu xảy ra |
| TD-6 | Diễn tập khôi phục cần Docker + container `supabase/postgres` trên máy PO | Thêm bước chuẩn bị cho G1 | Hướng dẫn trong kế hoạch G1 §1 |
| TD-7 | Bộ đệm SRS phía server (replay mỗi lần đọc) | Hiệu năng khi nhật ký lớn | WP5 |
| TD-8 | T6 (theo Antigravity): JS đếm độ dài theo UTF-16, SQL theo code point (emoji) | Thấp, an toàn theo hướng chặn ở client | Thống nhất ở WP4 |
| TD-9 | Khoá cap F-06 tuần tự hoá **mọi** lô kiến thức của cùng người dùng | Chi phí nhỏ (lô ≤ 200, người dùng hiếm khi có nhiều thiết bị đẩy cùng lúc) | Theo dõi khi có số liệu thật |
| TD-10 | F-10: E2E phụ thuộc `openssl` để tạo chứng chỉ tạm; không có `openssl` thì quay về hành vi cũ | Chỉ ảnh hưởng môi trường Chrome 147 không có openssl | Chấp nhận |

---

## 8. Bằng chứng tái hiện (tóm tắt)

Các file log nằm trong scratch của phiên và không commit. Nội dung chính:

| Bằng chứng | Kết quả |
|---|---|
| Probe DB @decfbc8 | 4 pass / 9 fail (B1, B2, B3, C1, C2, E, G, H, J). Log B1–B3: `42501 eos:review_log_append_only` từ `UPDATE ONLY "eos"."knowledge_review_log" SET "source_device_id" = NULL` |
| Probe DB sau | 13/13 |
| Concurrency @decfbc8 | 1/5. W1: 14 mục mới thay vì 5 → tổng **20 009** |
| Concurrency sau | 5/5 |
| pgTAP @decfbc8 | 285 pass / 10 fail / 322 planned. Cả 10 lỗi ở `080`: 13/50 ok, 10 not ok (trigger không phải SECURITY DEFINER; xoá thiết bị, xoá tài khoản, xoá auth.users đều `died: 42501`); 27 test còn lại của file không chạy tới |
| Unit WP1.1 @decfbc8 → sau | 2/14 → 14/14 |
| E2E Chrome 147 trước → sau | 39/40 (test 5: `chrome-error://chromewebdata/`) → 40/40 |
| F-08: clone sạch, `NODE_PATH=` | Cách cũ `MODULE_NOT_FOUND`; `requireExt` OK |

## 9. Danh sách file thay đổi

- **DB:**
  - `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql` (0011, checksum mới);
  - `central-db/scripts/remote.mjs`; `central-db/scripts/g1-restore-rehearsal.mjs` (mới);
  - `central-db/supabase/tests/070_knowledge_v2.test.sql`, `080_wp1_1_remediation.test.sql` (mới);
  - `central-db/tests/node/{knowledge_v2,wp1_1_probes,wp1_1_concurrency,g1_restore_rehearsal}.test.js`;
  - `central-db/schema/*`, `central-db/tests/fixtures/extension/knowledge-v13-vectors.json`, `central-db/CHANGELOG.md`.
- **Extension (0.4.0, chưa phát hành):**
  - `lac-copilot/extension/src/shared/{constants,reviewLog,knowledgeModel}.js`;
  - `lac-copilot/extension/src/background/{sessionTracker,jsonExport}.js`;
  - `lac-copilot/tools/gen-srs-long-vectors.js` (mới);
  - `lac-copilot/tests/unit/wp1_1Remediation.test.js` (mới), `lac-copilot/tests/fixtures/knowledge-v13-vectors.json`, `lac-copilot/tests/helpers/e2e.js`, `lac-copilot/CHANGELOG.md`.
- **Backend (chỉ test, mã backend không đổi):** `backend/tests/account.test.js`, `backend/tests/frontend.test.js`.
- **Tài liệu:**
  - `docs/phase6/WP1_G1_MIGRATION_PLAN.md`, `WP1_SCHEMA_FIELD_MAPPING.md`, `WP1_COMPATIBILITY_MATRIX.md`, `ADR-0006_REVIEW_LOG.md`, `WP1_TEST_REPORT.md`;
  - `CLAUDE.md`; báo cáo này.

## 10. Bước tiếp theo (không tự thực hiện)

1. Antigravity nghiệm thu độc lập lần 2 trên commit WP1.1.
2. PO quyết định G1. Nếu GO: PO cấp **PAT mới** (quyền tối thiểu, thời hạn ngắn) qua biểu mẫu network secret, rồi thực hiện theo `WP1_G1_MIGRATION_PLAN.md`: bước 0 (xác nhận 0011 chưa có) → backup và diễn tập khôi phục → áp → verify → thu hồi PAT.
3. Chỉ sau G1 mới tính đến WP4 (backend 0.2), rồi mới phát hành extension 0.4.0.
