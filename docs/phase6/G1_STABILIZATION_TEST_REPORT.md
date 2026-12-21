# G1 Stabilization — Báo cáo kiểm thử

> Mọi số liệu dưới đây là **đã chạy thật** trên container cục bộ của phiên phát triển (dữ liệu tổng hợp), trừ khi ghi khác. Không có test
> nào bị xoá, bị skip hay bị nới assertion; các test đã có chỉ được cập nhật số migration/phiên bản (14 → 15, 0.3.3 → 0.3.4) và **thêm** ca
> chặn mới. Không truy cập Supabase remote. Đây không phải nghiệm thu độc lập.

## 0. Checkpoint

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/g1-stabilization-0015` (từ `944fec85b5c3b92f0b974023a5052295ce757bf5`) |
| Commit kiểm | commit đầu tiên của nhánh (cùng nội dung với cây đã chạy regression ở §1; SHA ghi trong tin nhắn bàn giao và GitHub) |
| 0015 | `20261221000300_g1_stabilization.sql`, SHA-256 `4841e63df0056437dfaf6f6dbdceee530cadcf221cffc3bda8085bafbee260d5` |
| Môi trường | `supabase/postgres:17.12.0.006` (container riêng cổng 54332 cho DB; 54322 cho stack backend), `postgres:17-alpine` (TLS backend), Chromium Playwright cài sẵn, Node 22, `supabase/edge-runtime:v1.82.0` (edge smoke) |

## 1. Regression đầy đủ (cùng cây mã)

| Bộ | `944fec8` (Antigravity chạy) | Sau G1 Stabilization | Fail | Skip | Ghi chú | Log |
|---|---:|---:|---:|---:|---|---|
| `central-db` pgTAP (12 file) | 405 | **421** | 0 | 0 | +16: `120_g1_stabilization.test.sql` | `evidence/regression/central-db.log` |
| `central-db` Node | 86 | **100** | 0 | 0 | +14: `g1_stabilization.test.js` (G1S-0…G1S-13) | `evidence/regression/central-db.log` |
| `lac-copilot` unit | 358 | **358** | 0 | 0 | — | `evidence/regression/lac-copilot.log` |
| `lac-copilot` DOM | 29 | **32** | 0 | 0 | +3: `patchChildren.test.js` | `evidence/regression/lac-copilot.log` |
| `lac-copilot` E2E (Playwright + axe-core, không skip) | 77 (76 đạt, 1 fail WP6-E10) | **78** | 0 | 0 | +1: WP6-E10b | `evidence/regression/lac-copilot.log` |
| `backend` (API/TLS/EXT/FE) | 83 | **85** | 0 | 0 | +2: OPS5b (WP12-F02), OPS5c (55P03 → 503) | `evidence/regression/backend.log` |
| `backend` edge smoke | 7 | **7** | 0 | 0 | — | `evidence/regression/backend.log` |
| **Tổng** | **1045** (1044 đạt) | **1081** | **0** | **0** | +36 test mới | — |

## 2. Probe gốc Antigravity — trước (`944fec8`) và sau

Chạy nguyên văn 3 script của nhánh `antigravity/g1-migration-readiness-audit` (`c8b4787`) trên worktree tách tại `944fec8` và trên cây mới.
Chi tiết từng ca và lý do khác biệt giữa bản gốc và bản điều chỉnh: `G1_FINDING_CLOSURE_MATRIX.md` (mục "Probe gốc").

| Script | `944fec8` | Sau — script gốc | Sau — điều chỉnh tối thiểu |
|---|---|---|---|
| `g1-migration-probes.mjs` (6) | 4 PASS, **2 FINDING** (G1M-03, G1M-04) | 4 PASS, 1 FAIL (G1M-01: hằng `=== 14`), 1 FINDING (G1M-04 chỉ còn kịch bản A `55P03`) | 5 PASS + G1M-04 FINDING (có `lock_timeout 2s`) / **6 PASS** (không `lock_timeout`) |
| `g1-srs-v2-adversarial.mjs` (10) | 9 PASS, **1 FINDING** (SRS-07) | 9 PASS, 1 FAIL (SRS-06: hằng `applied === 1`) | **10 PASS** |
| `g1-rehearsal-compat-probes.mjs` (6) | 5 PASS, **1 FINDING** (COMPAT-03) | 4 PASS, 1 FAIL (REH-03: hằng `2`/`0.3.3`), 1 FINDING (COMPAT-03: hằng `0.3.3`) | **6 PASS** |

Bản điều chỉnh = patch trong `evidence/probe-adaptations/` (chỉ thay các hằng số trạng thái 14/0.3.3 và thêm biến thể G1M-04 không có
`lock_timeout`); script gốc không bị sửa trong repo. Log: `evidence/probes-before-944fec8/`, `evidence/probes-after/`.

## 3. Kiểm thử theo yêu cầu của brief

| Yêu cầu | Cách kiểm | Kết quả |
|---|---|---|
| Probe gốc của Antigravity | §2 | Đạt (FAIL còn lại chỉ do hằng số cố định; xem ma trận) |
| Regression từng finding | G1-F-01: G1S-1…9, 13; G1-F-02: pgTAP 120 + G1S-10; G1-F-03: pgTAP 120 + G1S-11; G1-F-04: OPS4/5b/5c, W0/W1/W5, PROBE-H, R3; WP6-F04: WP6-E10b + DOM; WP12-F01: pgTAP 120; WP12-F02: OPS5b; BL-14: G1S-12 | Đạt |
| Đối chứng âm (test mới bắt được lỗi cũ) | `g1_stabilization.test.js` chạy trên DB chỉ áp 14 migration: 11/12 ca thất bại (G1S-7 vốn không phải lỗi) — `evidence/regression/g1_stabilization.on-14-migrations.negative-control.log`; WP6-E10b trên mã sidepanel cũ: thất bại — `evidence/wp6-f04/wp6Summary.before-fix.log` | Test mới phân biệt được trước/sau |
| Concurrency nhiều vòng, giao dịch thật | G1S-1/G1S-2: 12 vòng mỗi thứ tự với hai kết nối Postgres thật, chờ khoá xác nhận qua `pg_stat_activity.wait_event_type = 'Lock'`; G1S-6: 6 thiết bị + 2 luồng xoá × 10 vòng (hạt giống cố định) | 0 split-brain, 0 deadlock (40P01), 0 lỗi 23505/23503 |
| Hai thứ tự commit | G1S-1 (xoá trước) / G1S-2 (nạp trước); G1S-3, G1S-4, G1S-5 kiểm cả hai | Bia mộ thắng ở cả hai |
| Retry / offline / clock skew | G1S-2 (gửi lại muộn của lô đã xoá → `deleted_on_server`); G1S-3 (event muộn của phiên đã xoá); G1S-8 (`55P03` không ghi dở, thử lại thành công); G1S-13 (máy ngoại tuyến đồng hồ nhanh 1 năm, tuần tự và đồng thời, kiến thức + ghi chú); SRS-06 / G1S-11 (`effectiveAt` hội tụ) | Đạt |
| Deadlock | G1S-6 + phân tích thứ tự khoá (`G1_STABILIZATION_REPORT.md` §1.2) | Không có 40P01 |
| Tenant isolation / RLS / quyền hàm | G1S-0 (SECURITY DEFINER, `search_path` rỗng, `anon`/`public` không EXECUTE), G1S-8 (khoá người dùng A không chặn B), G1S-10 (FK/RLS không đổi), pgTAP nhóm A/B, probe G1M-02/G1M-05 | Đạt |
| Không có dòng vừa sống vừa tombstone | `splitBrain()` sau mỗi vòng (kiến thức, ghi chú, phiên, event phiên, event) | 0 |
| Không hồi sinh | G1S-1…5, 13; probe SRS-10, G1M-05 | Đạt |
| Không mất dữ liệu ngoài phạm vi | G1S-1 (loại khác nguyên vẹn), G1S-6 (người dùng/loại ngoài phạm vi nguyên vẹn), G1M-05 (`[from,to)`, người dùng B) | Đạt |
| SRS v2 / JS-SQL parity | `srs_v2.test.js`, pgTAP 110, G1S-11, probe SRS-01…10 (500 chuỗi fuzz, 0 lệch) | Đạt |
| Diễn tập 10 → 15, backup/restore, lỗi giữa chừng | `phase6b_q2` Q2-2 (10 → 15 có dữ liệu, verify + parity + API backend 0.1/0.2 ở mỗi bước); `srs_v2` V3/V5 (14 → 15: md5 nhật ký ôn và kho không đổi, ACL không đổi); `g1_restore_rehearsal.test.js` (dump → khôi phục → 0011…0015, `db_version` 0.3.4); probe REH-01/02/03 (điều chỉnh: lỗi giả lập ở 13 → rollback nguyên tử → tiến tiếp 12 → 15) | Đạt |
| Extension 0.3.1 / 0.4.0 × backend 0.1 / 0.2 | COMPAT-01 (backend 0.1 thật × DB 0.3.4), COMPAT-02 (ext 0.3.1 thật × backend 0.2 × DB 0.3.4 — BL-05), test backend EXT/FE (ext 0.4.0 + Chromium), Q2-2 (backend 0.1/0.2 ở 10…15 — BL-06) | Đạt |
| WP6-E10 lặp lại | `wp6Summary.e2e.test.js` 10 lần liên tiếp | 10/10 lần, 14/14 mỗi lần (`evidence/wp6-f04/wp6Summary.after-fix.10-runs.txt`); trước sửa WP6-E10 thất bại 5/6 lần chạy |

## 4. Sự cố môi trường trong quá trình kiểm (đã xử lý, không phải lỗi sản phẩm)

1. Lần chạy regression DB đầu tiên sau khi chạy probe rehearsal gốc: 5 test thất bại (pgTAP `060` #2, Node Q2-2, Q2-4, Q2-4b, PROBE-H) vì
   probe (dòng 116) đặt `eos_api` LOGIN + mật khẩu ở mức cluster mà không hoàn nguyên. Đã chạy `ALTER ROLE eos_api WITH NOLOGIN PASSWORD NULL`
   và chạy lại: đạt toàn bộ. Log lần lỗi giữ lại: `evidence/regression/central-db.contaminated-by-probe.log`.
2. Chạy pgTAP **sau** Node trên cùng `eos_test` có thể làm `090` #35 thất bại (đếm toàn cục `privacy_requests` có `user_id` null; G1S-10 tạo
   thêm). Quy trình chuẩn `npm test` chạy pgTAP trước — đạt. Có sẵn từ trước 0015.
3. E2E sinh lại ảnh `docs/phase6/wp5|wp6`, `docs/screenshots` và file thừa `lac-copilot/docs/screenshots/tabs/*-review.png`; đã khôi phục bằng
   `git checkout` / `git clean` (không đổi giao diện).

## 5. Chưa kiểm / giới hạn

- Không kiểm trên Supabase remote (cấm theo brief). Không kiểm trên STUDY4 thật. Không đo hiệu năng dưới tải lớn (khoá `user_data` chỉ
  tuần tự hoá xoá ↔ nạp của **cùng** người dùng; các lô của cùng người dùng vẫn song song — chưa đo định lượng).
- Kiểm thực tế side panel bằng tay (ngoài Playwright) cho WP6-F04 chưa làm — đề nghị QA độc lập kiểm.
