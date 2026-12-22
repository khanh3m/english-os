# ENGLISH OS — G1 FINAL RE-QA TEST EVIDENCE INDEX

- **Checkpoint:** `feature/phase6c-final-stabilization` @ `ac005a5`
- **QA Branch:** `antigravity/g1-final-requa`
- **Môi trường chạy thực tế:** Ubuntu 24.04 VM, Node.js v22.23.5, Docker `supabase/postgres:17.12.0.006`, `supabase/gotrue:v2.199.0`, `supabase/edge-runtime:v1.82.0`, Playwright Chromium, `axe-core` 4.14.1.

---

## 1. Tổng hợp toàn bộ bài kiểm thử độc lập đã chạy trên `ac005a5`

| Nhóm | Số ca | PASS | FAIL | SKIP | Tập tin bằng chứng |
|---|---:|---:|---:|---:|---|
| Regression `central-db` (pgTAP 427 + Node 108) | 535 | **535** | 0 | 0 | `evidence/regression-central-db.txt` |
| Regression `lac-copilot` (Unit 358 + DOM 32 + E2E 82) | 472 | **472** | 0 | 0 | `evidence/regression-lac-copilot.txt` |
| Regression `backend` (API + FE8 + TLS + OPS) | 101 | **101** | 0 | 0 | `evidence/regression-backend.txt` |
| Regression `backend` Edge Runtime Smoke | 7 | **7** | 0 | 0 | `evidence/regression-backend.txt` |
| Side Panel E2E Stability Loop (3 vòng × 31 test) | 93 | **93** | 0 | 0 | `evidence/sidepanel-loop-3x.txt` |
| WP8 UI Re-verification Probes (`9750a12` chạy lại trên `ac005a5`) | 10 | **10** | 0 | 0 | `evidence/reverify-wp8-ui.txt`, `reverify-wp8-ui.json` |
| Antigravity G1 Migration Probes (`c8b4787` + patch đã kiểm) `G1M-01..06` | 6 | **6** | 0 | 0 | `evidence/ag-g1m-probes.txt`, `probe-0013-0014-migrations.json` |
| Antigravity SRS v2 Adversarial (`c8b4787` + patch đã kiểm) `SRS-01..10` | 10 | **10** | 0 | 0 | `evidence/ag-srs-probes.txt`, `probe-srs-v2-adversarial.json` |
| Antigravity Rehearsal & Compat (`c8b4787` + patch đã kiểm) `REH-01..03`, `COMPAT-01..03` | 6 | **6** | 0 | 0 | `evidence/ag-reh-compat-probes.txt`, `probe-rehearsal-compat.json` |
| **NEW Deep-Audit Probes (`scripts/g1-final-requa/g1-final-deep-probes.mjs`) `DEEP-01..10`** | 10 | **8** | **2** *(finding mới)* | 0 | `evidence/g1-final-deep-probes.txt`, `g1-final-deep-probes.json` |
| **TỔNG CỘNG** | **1250** | **1248** | **2** *(G1-FINAL-F01, F02)* | **0** | — |

---

## 2. Chi tiết 10 Deep-Audit Probes mới (`DEEP-01` … `DEEP-10`)

| Probe | Kết quả | Thời gian | Tóm tắt đầu ra thực tế |
|---|---|---:|---|
| `DEEP-01` | **PASS** | 57 ms | 16/16 SHA-256 khớp; `db_version = 0.3.5`, `srs_algorithm_version = 2`; 21/21 bảng bật RLS; 41/41 hàm `SECURITY DEFINER` đặt `search_path=""`; ACL `anon`/`authenticated` chuẩn (thu hồi `begin_sync_batch`). |
| `DEEP-02` | **PASS** | 9550 ms | **Chứng minh thực nghiệm `INT-G1-R04`:** tái hiện sống split-brain trên `0015` (Conn 1 `REPEATABLE READ` ghi lọt `1` event mồ côi dù Conn 2 đã commit bia mộ phiên); trên `0016` toàn bộ **14/14** tổ hợp (`RR` + `SERIALIZABLE` × 7 đường) bị chặn `0A000 eos:isolation_unsupported`. |
| `DEEP-03` | **PASS** | 2377 ms | **6/6 cặp lock-barrier 2 kết nối** (`session delete↔event`, `knowledge delete↔review_log`, `filter delete↔knowledge`, `delete_all↔event`, `delete_account↔event`, `event↔session delete`): đều chứng kiến `blocked: true` trong `pg_locks`, trả `deleted_on_server` / `EOS10` / `device_not_registered`, **`orphans: 0`**. |
| **`DEEP-04`** | **FAIL → `G1-FINAL-F01`** | 32581 ms | 2 thiết bị cùng người dùng đẩy đồng thời 20 `knowledgeId` ngược thứ tự vào `eos.ingest_review_log`: **30/30 vòng gặp `SQLSTATE 40P01` deadlock** do không sort `knowledgeId` trước `pg_advisory_xact_lock` (`0011:614`). |
| **`DEEP-05`** | **FAIL → `G1-FINAL-F02`** | 2 ms | `toApiError` trả `503` cho `55P03` có chữ `"timeout"` và `40P01`, nhưng trả **`500 internal_error`** cho `55P03` không có chữ `"timeout"` (`NOWAIT`/non-English) vì thiếu `'55P03'` trong `TRANSIENT_SQLSTATE`. |
| `DEEP-06` | **PASS** | 365 ms | Tài khoản chưa có `eos.profiles` gọi đủ 4 hàm xoá (`delete_my_records`, `delete_my_knowledge_by_filter`, `delete_all_my_learning_data`, `delete_my_account_data` ×2): `0` lỗi `23503`, `dataGeneration = 2`, `alreadyDeleted = true`. |
| `DEEP-07` | **PASS** | 80 ms | `eos.srs_replay`: đủ **8/8 trường nội dung** khác nhau cùng `reviewId` → `22023 eos:review_conflict`; 40/40 hoán vị hội tụ khớp JS `ReviewLog.replay()`; giữ nguyên 2 bản legacy `reviewId: null`. |
| `DEEP-08` | **PASS** | 20 ms | `WP12-F01` (`attemptedCount: 11 > totalQuestions: 10` → `summary_counts_exceed_total`); `WP12-F02` (`remote.mjs` hỗ trợ thẻ đô-la Unicode `\u0080-\uFFFF`). |
| `DEEP-09` | **PASS** | 699 ms | User A giữ khoá độc quyền `delete_all` trên transaction mở → User B nạp kiến thức với `lock_timeout = 500ms` thành công trong **`40 ms`**, cô lập tenant tuyệt đối. |
| `DEEP-10` | **PASS** | 14840 ms | Diễn tập đầy đủ `pg_dump` ở mốc 10 → restore DB mới khớp MD5 100% → nâng cấp `10→11→12→13→14→15→16` kèm **fault injection rollback nguyên tử tại 0015 và 0016** → snapshot không đổi suốt 6 chặng, parity `0`. |

---

## 3. Kiểm toán `docs/phase6/fs-evidence/antigravity-0016.patch`

Mọi thay đổi trong patch của Claude Code áp lên bộ probe `c8b4787` đã được đọc kiểm trực tiếp:
- `g1-migration-probes.mjs`: thêm SHA `0015`, đổi tổng số file `14 → 16`, đổi `G1M-04` sang khẳng định chặt hơn (`blockedOnAdvisoryLock && deleted_on_server`). **Hợp lệ.**
- `g1-srs-v2-adversarial.mjs`: đổi `SRS-06` `applied === 1 → applied === 3` (tương ứng số migration áp sau mốc 13: `0014 + 0015 + 0016`). **Hợp lệ.**
- `g1-rehearsal-compat-probes.mjs`: thêm chặng `15 (0.3.4)` & `16 (0.3.5)`, đổi `resumedCount 2 → 4`, `deployFullVer → 0.3.5`, chuyển bước `≥ 15` sang `uidB` tránh vượt rate-limit 5 yêu cầu privacy/giờ của `uidA`. **Hợp lệ.**
- **Kết luận:** Không có bất kỳ thao tác nới lỏng hay che lỗi nào trong patch.

---

## 4. Checksum SHA-256 đã xác minh độc lập (`ac005a5`)

- `english-os-v3.6-animated-lac.html`: `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (**OK**)
- `english-os-v3.7-connected-lac.html`: `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5` (**OK**)
- `20261218000100_knowledge_bank_v2.sql` (0011): `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` (**OK**, 0 diff vs `944fec8`)
- `20261219000100_wp1_2_stabilization.sql` (0012): `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` (**OK**, 0 diff vs `944fec8`)
- `20261221000100_knowledge_sync_v2.sql` (0013): `e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` (**OK**, 0 diff vs `944fec8`)
- `20261221000200_srs_v2_early_review.sql` (0014): `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9` (**OK**, 0 diff vs `944fec8`)
- `20261222000100_g1_stabilization.sql` (0015, bản Codex): `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` (**OK**, 0 diff vs `e91401b`)
- `20261222000200_final_stabilization.sql` (0016): `051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc` (**OK**)
