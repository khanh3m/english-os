# Phase 6C / WP8 — Bàn giao nghiệm thu (cho PO và QA độc lập)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **WP8 — Development Complete (Local) — Independent QA Pending.** Nhánh `feature/phase6c-wp8-dashboard-v38` (từ
> `feature/phase6c-wp6-session-summary` @ `944fec8`). Checkpoint mã: **`4906064`** (xem `wp8-evidence/final-checkpoint.txt`). Regression **1059/1059, 0 skip**.
> Dữ liệu tổng hợp, chỉ local. **Không** migration mới; 0011–0014 không đổi; G1/G2/G3 không thực thi; không deploy; không remote.
> Đồng bộ từ xa cho người dùng thật **chưa** hoạt động.

## 1. Cần nghiệm thu gì

| Hạng mục | Vị trí |
|---|---|
| Báo cáo | `WP8_REPORT.md` (chức năng WP8.1–8.7, hợp đồng API, phân loại widget, local vs cloud) |
| Kiểm thử | `WP8_TEST_REPORT.md` |
| Hạn chế | `WP8_KNOWN_LIMITATIONS.md` — đọc trước khi demo |
| Finding | `WP8_FINDING_REGISTRY.md` (IDA-07-001…004 FIXED_LOCAL; WP8-F01…F08) |
| Trang Connected | `english-os-v3.8-connected-lac.html` (gốc repo; dựng bằng `node frontend/build-v38.mjs`) |
| Bản demo độc lập | `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` + `README.md` |
| API | `backend/supabase/functions/_shared/eos/knowledgeProgress.js`, `routes.js`; `docs/phase5/OPENAPI.json` |
| Ảnh thật | `docs/phase6/wp8/` (16 ảnh, Chromium + mã extension thật + stack cục bộ, dữ liệu tổng hợp) |
| Bằng chứng | `docs/phase6/wp8-evidence/` (baseline `944fec8` + cuối WP8) |

Ảnh: `v38-home` (Hôm nay), `v38-vocab`, `v38-vocab-detail`, `v38-review`, `v38-review-dark`, `v38-review-390`, `v38-progress`,
`v38-history`, `v38-vocab-empty-390` (tài khoản trống), `v38-state-db-version`, `v38-state-offline`, `v38-state-unauthorized`,
`v38-demo-{home,vocab,review,history}`.

## 2. Xem nhanh không cần máy chủ
Mở `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` bằng Chrome/Edge (kéo thả tệp vào trình duyệt). Mọi trang ghi
"BẢN DEMO · DỮ LIỆU MINH HOẠ"; không có yêu cầu mạng nào.

## 3. Chạy V3.8 Connected trên stack cục bộ
Yêu cầu: Docker, Node ≥ 20, container Postgres cục bộ theo `CLAUDE.md` (127.0.0.1:54322). Ba terminal:

```bash
cd backend && npm ci && node scripts/stack.mjs up
```
```bash
cd backend && node scripts/gateway.mjs
```
```bash
cd backend && node scripts/serve-frontend.mjs
```

1. Mở http://localhost:8787/v3.8 (bản demo: http://localhost:8787/v3.8-demo; `/` vẫn là V3.7).
2. **Tài khoản & đồng bộ** → URL máy chủ `http://127.0.0.1:54321`, khoá publishable cục bộ `sb_publishable_eos_local_only_not_a_secret`
   (chỉ dùng cho stack cục bộ, không phải bí mật) → nhập email thử (vd. `qa1@example.test`) → mã OTP nằm trong
   `backend/.local/mail/*.json` (SMTP giả, không gửi ra ngoài).
3. Có dữ liệu: cài extension 0.4.0 preview (`docs/phase6/wp6-demo/…install.zip`), trỏ extension tới cùng gateway, đăng nhập cùng email,
   bật hai đồng ý (hoạt động + kiến thức), nhập `docs/phase6/wp6-demo/lac-wp6-demo-data.json` rồi đồng bộ. Hoặc chạy test FE8-2
   (tự gieo dữ liệu tổng hợp bằng mã extension thật).
4. Kiểm: Hôm nay → "Tổng quan hôm nay" (nhãn Dữ liệu thật); Kho tri thức (tìm không dấu, `/`, lọc, chi tiết Enter/Esc); Ôn tập thông minh
   (không có nút chấm; hướng dẫn mở LAC Copilot); Tiến độ (không %); Lịch sử học (bắt đầu · kết thúc, kết quả, kiến thức theo phiên).
5. Trạng thái lỗi: tắt gateway → "Không kết nối được máy chủ"; DevTools → Offline → "Bạn đang ngoại tuyến"; đặt `expiresAt` = 0 và làm hỏng
   `refreshToken` trong `sessionStorage` (khoá `eosc_session`) → "Phiên đăng nhập đã hết hạn"; đăng xuất → "Chưa đăng nhập".

Gọi API trực tiếp (token `accessToken` trong `sessionStorage` của tab, khoá `eosc_session` — chỉ trên máy cục bộ):
```bash
curl -s -H "apikey: sb_publishable_eos_local_only_not_a_secret" -H "Authorization: Bearer $TOKEN" http://127.0.0.1:54321/functions/v1/eos-api/v1/knowledge/progress
```

## 4. Chạy lại kiểm thử
```bash
cd central-db && npm ci && npm test
```
```bash
cd lac-copilot && npm ci && npm test
```
```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```
- Riêng WP8: `cd backend && node --test --test-concurrency=1 tests/wp8.test.js tests/frontend-v38.test.js`.
- FE8 chạy Chromium (Playwright có sẵn) và sinh lại ảnh `docs/phase6/wp8/`; test V3.7 sinh lại `docs/phase5/screenshots/`. Khôi phục:
  `git checkout -- docs/phase5/screenshots docs/phase6/wp8`. Extension E2E: `git checkout -- lac-copilot/docs/screenshots`.
- Dựng lại trang: `node frontend/build-v38.mjs` và `node frontend/build-v38.mjs --demo` (FE8-1 kiểm tệp trong repo khớp bản dựng và đảo
  ngược ra đúng từng byte V3.6).

## 5. Quyết định PO (đã đưa ra 2026-12-21)
1. Chấp nhận WP8 ở trạng thái **Development Complete (Local) — Independent QA Pending**.
2. **WP8-F04** — chấp nhận hiệu năng hiện tại cho phạm vi cá nhân; không migration tối ưu; backlog Phase 10, đo dữ liệu lớn trước phát hành.
3. **IDA-07-003** — giữ nguyên prototype WP-UX V2; thuật toán prototype không còn là nguồn sự thật SRS; FIXED_LOCAL chỉ cho V3.8.
4. **WP8-F01** — QA kiểm `window.performance` thực tế.
5. Chưa bắt đầu WP8c/WP9/WP10; ưu tiên G1 Stabilization + 0015; sau 0015 tích hợp WP8 + G1 trên một checkpoint — xem
   `PHASE6C_INTEGRATION_WP8_G1_REPORT.md` (nhánh `feature/phase6c-integration-wp8-g1`, nền 0015 bản Codex theo lựa chọn PO).
6. Thứ tự phát hành không đổi: G1 (nay là DB **0.3.4**, 0011–0015) → G2 (backend có WP8) → extension 0.4.0.
7. QA độc lập Antigravity WP8 (`antigravity/qa-wp8-dashboard-v38` @ `9750a12`, CONDITIONAL PASS) nêu 5 finding mới WP8-QA-F01…F05 — ghi
   nhận ở `WP8_FINDING_REGISTRY.md` §4, chờ PO định tuyến; chưa sửa.

## 6. Điều WP8 KHÔNG làm
- Không migration, không đổi 0011–0014, không đổi quyền DB, không đổi extension (0.4.0, schema 1.3.0).
- Không ghi từ web (không ôn, sửa, xoá kiến thức trên dashboard); không chấm điểm, không %, không dự đoán TOEIC.
- Không Daily Discovery Automation (Phase 08), không AI, không gửi nội dung học tập ra bên thứ ba.
- Không thao tác cloud, không đổi secrets, không merge, không PR, không đổi trạng thái QA độc lập.
