# Phase 6C Final Stabilization — Báo cáo kiểm thử

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Mọi số liệu dưới đây **đã chạy thật** trong container local (Docker `supabase/postgres:17.12.0.006`, Chromium Playwright cài sẵn), dữ
> liệu tổng hợp. Không chạy trên Supabase remote, không dữ liệu STUDY4. Không test nào bị xoá, nới assertion hay skip. Log gốc ở
> `docs/phase6/fs-evidence/`.

## 1. Regression đầy đủ — checkpoint `39a085c` (mã cuối; commit sau chỉ thêm tài liệu/bằng chứng/gói)

| Bộ | Kết quả | So baseline `b433212` | Log |
|---|---|---|---|
| DB pgTAP | **427 / 427**, 0 skip, 12 file | 405 → 427 (+22 `120_final_stabilization`) | `regression-db.txt` |
| DB Node | **108 / 108** | 89 → 108 (+FS-0…FS-18) | `regression-db.txt` |
| Extension unit | **358 / 358** | không đổi | `regression-extension.txt` |
| Extension DOM | **32 / 32** | 29 → 32 (+`patchChildren` 3) | `regression-extension.txt` |
| Extension E2E | **82 / 82** (axe bật, không skip) | 77 → 82 (+`noteDraft` 3, WP6-E10b, WP5-E13) | `regression-extension.txt` |
| Backend | **101 / 101** | 97 → 101 (+OPS5b, FE8-8, FE8-9, FE8-10) | `regression-backend.txt` |
| Edge smoke | **7 / 7** (`"ok": true`) | không đổi | `regression-edge-smoke.txt` |
| **Tổng** | **1115 / 1115** | 1062 → 1115 (+53) | `regression-checkpoint.txt` |

## 2. Regression lần 1 (trên `33c5efc`) — 3 sai lệch, không che

| Sai lệch | Nguyên nhân | Xử lý | Log |
|---|---|---|---|
| DB: pgTAP 060 #2 + Node Q2-2/3, Q2-4, Q2-4b | **Môi trường**: probe diễn tập trước đó để `eos_api` LOGIN cấp cluster trên DB test; các test giả định trạng thái pre-5b NOLOGIN (như lưu ý của báo cáo tích hợp) | `alter role eos_api nologin`; không đổi test. Lần 2 đạt | `regression-run1-db-eos_api-login.txt` |
| Extension E2E: WP5-E9…E11 (E10/E11 dây chuyền) | **Lỗi thật** cùng lớp WP6-F04 ở tab Ôn tập (FS-RV-01) | Sửa `review.js` + E2E mới WP5-E13 (fail trước sửa) — commit `39a085c` | `regression-run1-extension-wp5-E9-flake.txt`, `before-wp5-E13-review-detach.txt` |
| Backend OPS4 | Test ghim "16/0.3.5 là trạng thái lạ" — đúng trước 0016, sai sau | Thêm 15/0.3.4 và 16/0.3.5 vào kiểm dương; **giữ** mọi kiểm âm (16/0.3.4, 15/0.3.5, 17/0.3.6) | `regression-run1-backend-OPS4.txt` |

## 3. Probe gốc trước / sau

| Probe | Trước | Sau | Bằng chứng |
|---|---|---|---|
| Xoá phiên ↔ event muộn (INT-G1-R01) | `b433212`: lô **không bị chặn**, ack 1, 1 event mồ côi | bị chặn trước commit, `deleted_on_server`, 0 mồ côi | `after-late-event.txt` (trước: `g1-0015-evidence/claude-comparison/`) |
| `g1_stabilization.probe.js` (14 ca) | 9 / 14 | 13 / 14 (ca còn lại so hằng số `0.3.4` cố định trong probe) | `after-g1s.txt` |
| Antigravity `c8b4787` + `antigravity-0016.patch` | (trên 0015) G1M-04 "mục mới sống sót" | G1M-01…06, SRS-01…10, REH/COMPAT: tất cả PASS | `after-ag-migration.txt`, `after-ag-srs.txt`, `after-ag-reh.txt`, `probe-*.json` |
| CX-G1-01 (`noteDraft` FS-B1) | `b433212`: ô `''`, 2 ghi chú | đạt | `before-noteDraft-on-b433212.txt`, `before-noteDraft-probe-duplicate-on-b433212.txt`, `after-noteDraft-wp6-tabs.txt` |
| WP6-E10b (nút bị gỡ khi STATE_CHANGED) | `b433212`: 4/4 nút tách | giữ nguyên | `before-wp6-E10b-on-b433212.txt` |
| WP5-E13 (tab Ôn tập) | 4/4 nút tách | giữ nguyên | `before-wp5-E13-review-detach.txt` |
| V3.8 yêu cầu muộn khi đổi tài khoản | bộ nhớ đệm của B chứa dữ liệu A | không rò | `before/after-v38-late-request-probe.txt` |
| FE8-8/9/10, wp8 P3 | fail trên mã trước sửa C | đạt | `before-fe8-new-tests-on-HEAD.txt`, `before-wp8-F04-on-HEAD.txt` |

## 4. Đồng thời và chạy lặp
- **DB** (bộ Node `final_stabilization.test.js`): xoá ↔ nạp trên 2 kết nối, **cả hai thứ tự**, 10–12 vòng mỗi loại — FS-1/FS-2 (xoá theo
  bộ lọc ↔ snapshot), FS-3 (`delete_my_records`: kiến thức, ghi chú, phiên + event muộn), FS-4 và FS-16 (xoá toàn bộ), FS-5 (nhật ký ôn),
  FS-7 (hai lệnh xoá đồng thời), FS-14 (xoá phiên ↔ event muộn, INT-G1-R01), FS-15 (xoá event ↔ gửi lại), FS-17 (xoá tài khoản); bão
  đồng thời FS-6 (6 thiết bị + 2 luồng xoá × 10 vòng) và FS-18 (5 thiết bị, đủ loại dữ liệu). Bất biến mỗi vòng: không event/bản ghi con
  sống trái bia mộ cha, không ack cho dữ liệu đã xoá, 0 deadlock, ngoài phạm vi nguyên vẹn.
- **RLS / cô lập người dùng**: khoá theo `auth.uid()` — xoá của A không chặn B (FS-8); pgTAP nhóm A/B không đổi.
- **Retry / khoá**: chờ khoá quá `lock_timeout` → 55P03, không ghi dở, thử lại thành công (FS-8); backend ánh xạ 55P03 → 503 có thể thử lại.
- **Mức cô lập**: REPEATABLE READ / SERIALIZABLE → `eos:isolation_unsupported` cho nạp và xoá (FS-9).
- **Lệch giờ / bia mộ / offline**: thiết bị ngoại tuyến đồng hồ nhanh 1 năm không thắng bia mộ (FS-13); bia mộ thắng theo Q1 (FS-1…FS-4).
- **Hồ sơ chưa có** (G1-F-02): ba hàm xoá thành công, thử lại an toàn (FS-10).
- **SRS v2 / parity JS↔SQL**: `srs_replay` khử trùng giống JS, `effectiveAt` hội tụ, khác nội dung → `eos:review_conflict`, 40 hoán vị (FS-11);
  `srs_v2.test.js` + vector dùng chung không đổi.
- **Phiên bản** (BL-14): package = lock = CHANGELOG = `db_version` = trạng thái cao nhất của công cụ remote (FS-12).
- **Tương thích client**: probe REH/COMPAT — backend 0.1 (f145047) × DB 0.3.5, extension 0.3.1 × backend 0.2 × DB 0.3.5 (nhãn trong
  probe vẫn in 0.3.4), capability `srsAlgorithmVersion` 2.
- **Side panel**: `wp6Summary`, `sidepanelTabs`, `noteDraft` × 5 vòng (15/15, `after-sidepanel-e2e-loop-5x3.txt`); WP5-E9 + E13 × 5 vòng
  (`after-wp5-E9-E13-loop-5x.txt`); toàn bộ E2E 82/82 trong regression. Không tăng timeout, không đổi cách đo.
- **V3.8**: FE8-9 đổi tài khoản A → B cùng tab, giữ yêu cầu của A bằng `page.route` cho tới sau khi B đăng nhập → không dữ liệu A trên B.

## 5. Diễn tập gói và sao lưu / khôi phục (0016)
- **Q2-2/Q2-3** (bộ Node): DB có dữ liệu nâng cấp 10 → 11 → 12 → 13 → 14 → 15 → 16; ở **mỗi** bước verify đạt, dữ liệu không đổi, parity 0,
  API backend 0.1/0.2 chạy → dừng giữa chừng ở 14 hoặc 15 rồi đi tiếp là trạng thái được kiểm.
- **M1, PROBE-A**: 0.2 → 0.3.5 có dữ liệu (1.1/1.2, lịch sử trùng, bia mộ), checksum 10 migration cũ không đổi.
- **G1R-1/G1R-2** (`g1-restore-rehearsal.mjs`): dump DB 10 migration có dữ liệu → khôi phục vào DB mới → khớp ảnh chụp nguồn → áp phần còn
  lại của gói trên bản khôi phục, kiểm `db_version` = 0.3.5; ảnh chụp lệch thì báo lệch. (Tiêu đề test vẫn ghi "diễn tập 0011" từ WP1.1;
  mã áp mọi migration sau 0010.) **H6/H7**: sao lưu logic → khôi phục DB mới, rào chắn không khôi phục đè.
- `remote.mjs verify` / `remote-deploy check` (chỉ đọc, chạy với DB local): nhận đúng 16/0.3.5; từ chối trạng thái lạ (OPS4, OPS5b, wp4).

## 6. Lệnh tái lập
Xem `G1_FINAL_REQA_HANDOFF.md` §3. Sau E2E, khôi phục ảnh sinh lại nếu không chủ ý:
`git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots docs/phase6/wp5 docs/phase6/wp6 docs/phase6/wp8`.

## 7. Giới hạn
- Chỉ local; không đo trên Supabase dev (đang 0.2.0). Hiệu năng `/progress` (WP8-F04) không đo lại — Phase 10.
- INT-G1-R04 dưới REPEATABLE READ: kết luận bằng phân tích + kiểm guard từ chối (FS-9), không dựng ca split-brain dưới RR.
- Kho / Dữ liệu / Cài đặt: chưa có E2E tái hiện cho mẫu vẽ lại.
