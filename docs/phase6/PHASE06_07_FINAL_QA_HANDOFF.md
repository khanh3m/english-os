# Phase 06–07 — Bàn giao nghiệm thu cuối cho Codex (Independent QA) · Phase 6C Final Stabilization

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Gửi: Codex (Independent QA) và PO. **Chỉ local, dữ liệu tổng hợp.** Không cần và không được dùng Supabase remote, PAT, secret cloud hay
> dữ liệu STUDY4 thật. Không merge, không deploy, không migration remote. Trạng thái: **Stabilization Complete (Local) — Independent QA
> Pending**; Main Developer không tự đánh dấu đã nghiệm thu. G1 vẫn NO-GO.

## 1. Đối tượng nghiệm thu

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-final-stabilization` (từ `feature/phase6c-integration-wp8-g1` @ `b433212`; mã nền Codex `914e748`) |
| Commit | A `1a2f27e` DB 0016 · B `52c7808` side panel · C `33c5efc` V3.8 + backend F04 · D `39a085c` tab Ôn tập + OPS4 · tài liệu: HEAD nhánh |
| Thành phần | DB **0.3.5** (16 migration, 0011–0016 chỉ local), backend 0.2 + WP8, extension 0.4.0 preview (schema 1.3.0, IndexedDB v3), V3.8 + demo |
| Baseline | V3.6 `6f6f8724…ae89`, V3.7 `e0b50920…eaf5` — không đổi |
| Regression | `PHASE6C_FINAL_STABILIZATION_TEST_REPORT.md`; log `docs/phase6/fs-evidence/regression-*.txt` |
| Ma trận | `PHASE6C_FINAL_FINDING_CLOSURE_MATRIX.md` |

**Phân vai (giữ như bàn giao trước):** Codex là tác giả 0015. Phần DB/G1 (0015 + 0016) do **Antigravity** tái nghiệm thu
(`G1_FINAL_REQA_HANDOFF.md`). Codex nghiệm thu side panel, V3.8, backend WP8 và tương tác với 0016 (khoá có thể trả 55P03 → 503 retry;
`remote-deploy` FULL 0.3.5).

## 2. Thay đổi cần nghiệm thu (ngoài DB)

| Phần | Thay đổi | Test |
|---|---|---|
| Side panel `#view-now` | `patchChildren` thay `replaceChildren` (WP6-F04 gốc); ô ghi chú bền theo phiên (CX-G1-01) | WP6-E10, WP6-E10b, `noteDraft` FS-B1…B3, DOM `patchChildren` |
| Side panel `#view-review` | `draw()` dùng `patchChildren` (cùng lớp, phát hiện trong regression lần 1) | WP5-E9, WP5-E13 |
| V3.8 | Cô lập theo tài khoản + bỏ yêu cầu muộn (F01); tuần/tháng đúng kỳ (F02); múi giờ hồ sơ (F03); ép số/esc (F05); không che `window.performance` (WP8-F01) | FE8-8, FE8-9, FE8-10 (+ FE8-1…7 cũ) |
| Backend | `clockAnomaly` từ `clock_skew` (F04) | wp8 P3 |
| Công cụ | `remote.mjs` regex thẻ đô-la Unicode (WP12-F02); `remote-deploy`/`remote.mjs` trạng thái 16/0.3.5 | OPS4, OPS5b, wp4 |

## 3. Đề nghị kiểm
1. **Regression đầy đủ** trên đúng commit (lệnh `G1_FINAL_REQA_HANDOFF.md` §3). So với số ở báo cáo test; ghi mọi ca fail/flaky.
2. **CX-G1-01 bằng kịch bản gốc của Codex** (sidepanelTabs ca 37: gõ `BAN_NHAP_CHUA_LUU`, sang Dữ liệu, đổi radio → STATE_CHANGED, sang
   Kho, về Hiện tại) — và thử tay: gõ ghi chú, đợi "Đã lưu", chuyển tab qua lại, gõ tiếp → vẫn **một** ghi chú.
3. **Chạy lặp** WP6 / sidepanelTabs / noteDraft / WP5 ≥ 5 vòng (Claude: 5×3 + E9/E13 5 vòng, đều đạt). Không tăng timeout.
4. **Đổi tài khoản cùng tab trên V3.8** (thử tay ngoài FE8-9): A đăng nhập → tìm kiếm, lọc, mở bản mẫu → đăng xuất → B đăng nhập: không còn
   tên/từ khoá/bộ lọc/bản mẫu của A; mạng chậm (DevTools throttling) khi chuyển → không thấy dữ liệu A trên trang B.
5. **Múi giờ**: đặt hồ sơ khác múi giờ máy (vd. máy UTC−8, hồ sơ UTC+7/+14) → ngày ở Kho/chi tiết/Lịch sử/lịch 7 ngày theo hồ sơ.
6. **WP8-F01 thực tế**: mở V3.8 → DevTools console: `typeof performance` = `"object"`, `performance.now()` là số; mở trang Tiến độ bản
   mẫu; chạy Lighthouse/axe tuỳ chọn. V3.7 vẫn trả `"function"` (kế thừa, không sửa).
7. **Bản dựng**: FE8-1 (V3.8 đảo ngược đúng byte V3.6 sau 3 thay thế mới `v36PerfPage`), FE1 (V3.7). SHA ở `V38_USER_GUIDE.md` §1.
8. **Quyền riêng tư**: dashboard chỉ `GET`; không nội dung STUDY4; không điểm/%/dự đoán; bộ nhớ đệm tài khoản cũ bị xoá khi đổi tài khoản.

## 4. Gói xem trước cho PO
- Extension: `docs/phase6/fs-demo/lac-copilot-v0.4.0-final-stabilization-preview-install.zip` (dựng bằng `npm run package`), SHA trong
  `docs/phase6/fs-demo/SHA256SUMS.txt`. **Không phải bản phát hành.** Cài: giải nén → `chrome://extensions` → Chế độ nhà phát triển →
  xoá bản preview cũ → "Tải tiện ích đã giải nén" → thư mục `lac-copilot-v0.4.0/extension`.
- V3.8: `english-os-v3.8-connected-lac.html` (stack cục bộ) và demo `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` (mở thẳng,
  không mạng). Hướng dẫn: `V38_USER_GUIDE.md`. Ảnh: `docs/phase6/wp8/` (gồm `v38-account-switch.png`), `docs/phase6/wp5/`, `docs/phase6/wp6/`.

## 5. Điểm đã biết, không che
- Regression lần 1 trên `33c5efc` có 3 sai lệch, xử lý ở `39a085c` / môi trường — chi tiết ở báo cáo test §2.
- Kho / Dữ liệu / Cài đặt của side panel vẫn vẽ lại toàn bộ khi `load()` nền — cùng lớp WP6-F04, chưa có ca tái hiện, chưa đổi.
- V3.7 giữ lỗi kế thừa WP8-F01 và mẫu WP8-QA-F02 (đóng băng).
- WP8-F04 hiệu năng `/progress` → Phase 10 (PO).

## 6. Không thuộc phạm vi
G1/G2/G3 thực thi, WP7, WP8c, WP9, WP10, Phase 08, mọi thao tác cloud.
