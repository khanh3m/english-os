# Phase 6C — Tích hợp WP8 (Dashboard V3.8) + G1 Stabilization 0015 (bản Codex) · Báo cáo

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **Trạng thái: Integration Complete (Local) — Independent QA Pending. G1 vẫn NO-GO.** Chỉ local, dữ liệu tổng hợp. Không thực thi
> G1/G2/G3, không Supabase remote, không đổi secrets, không deploy, không merge main, không PR. Đồng bộ từ xa cho người dùng thật **chưa**
> hoạt động. Không tuyên bố sẵn sàng production. Dừng chờ PO.

## 1. Checkpoint

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-integration-wp8-g1` |
| Nền | `codex/integration-g1-0015-wp8` @ `914e7485ae862723417b92851eaf256a67eba537` (Codex: `git merge` WP8 `c1c7654` + G1 `e91401b`) |
| Mã kiểm thử | Cây mã của `914e748` — commit của Claude trên nhánh **chỉ** thêm/sửa tài liệu và bằng chứng (`docs/`, `CLAUDE.md`). Kiểm: `git diff --stat 914e748 HEAD -- . ':!docs' ':!CLAUDE.md'` rỗng |
| Lựa chọn PO | 0015 bản Codex (trả lời "Chọn bản Codex", 2026-12-21). Ứng viên Claude `feature/g1-stabilization-0015` @ `2667ae8` giữ làm tham chiếu, không tích hợp |
| Nhánh Codex/Antigravity | Chỉ đọc; không sửa, không push |

## 2. Thành phần và kiểm hợp nhất

| Kiểm | Kết quả |
|---|---|
| Migration | 15 file; 0001–0014 **không đổi** so với `c1c7654`; 0015 `20261222000100_g1_stabilization.sql` SHA `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2`, DB 0.3.4 |
| `routes.js` | Giữ `GET /v1/knowledge/progress`, `GET /v1/knowledge/due` (WP8, `minDb` 0.3.3) **và** `capabilities.srsAlgorithmVersion` (0015) trong `/v1/sync/status` |
| `remote-deploy.mjs` / `remote.mjs` | `DB_STATES` 10…15, `FULL_DB_VERSION` 0.3.4 |
| Frontend, extension, V3.8, demo | Không đổi so với `c1c7654` |
| V3.6 / V3.7 | `6f6f8724…ae89` / `e0b50920…eaf5` — không đổi |
| V3.8 / demo | `a85a7bdc…6b64` / `3314b532…d1` — FE8-1 kiểm khớp bản dựng và đảo ngược đúng byte V3.6 |
| Checksum đầy đủ | `int-wp8-g1-evidence/checksums.sha256` |

## 3. Regression đầy đủ trên cùng checkpoint (đã chạy thật, 2026-12-21)

| Bộ | Kết quả | Log |
|---|---|---|
| DB pgTAP | **405/405** | `int-wp8-g1-evidence/regression-db.txt` |
| DB Node | **89/89** | như trên |
| Extension unit | **358/358** | `regression-extension.txt` |
| Extension DOM | **29/29** | như trên |
| Extension E2E (Playwright, axe không skip) | **77/77** — gồm WP6-E10 với cách đo của Codex | như trên |
| Backend (gồm wp8, frontend-v38 FE8-1…7, FE1–4, EXT, TLS1–4) | **97/97** (lần 2) | `regression-backend.txt` |
| Edge smoke | **7/7** | `regression-edge-smoke.txt` |
| **Tổng** | **1062/1062, 0 skip** | |

Sai lệch ghi nhận, không che:
- **Backend lần 1: 93/97.** ACC2, ACC4, AU3, W12-1 fail do môi trường: container `eos-gotrue` (dựng từ worktree khác) giữ khoá ký ES256
  khác khoá của worktree mới → GoTrue trả 403 `bad_jwt` cho lệnh xoá user. Khắc phục bằng cờ có sẵn `node scripts/stack.mjs up --recreate`;
  lần 2 đạt 97/97. Không đổi mã hay test. Log lần 1: `regression-backend-run1-gotrue-key-mismatch.txt`; giải thích `environment.txt`.
- DB chạy trên container riêng `eosdb-wp4` (127.0.0.1:54332) qua `EOS_DOCKER_CONTAINER`/`EOS_DB_*`; trước đó đặt lại `eos_api` NOLOGIN
  (probe rehearsal của Antigravity để lại LOGIN ở cấp cluster).
- Mỗi bộ chạy một lần trên checkpoint này (không chạy lặp để đo độ ổn định). WP6-E10 đạt ở lần chạy này; độ ổn định xem §4.
- Ảnh sinh lại trong lúc test đã khôi phục bằng `git checkout` (không chủ ý cập nhật ảnh).

## 4. Rủi ro và finding còn mở trên checkpoint

| ID | Nguồn | Tóm tắt | Trạng thái |
|---|---|---|---|
| INT-G1-R01 | Claude (probe trên checkpoint) | Xoá phiên chưa commit ↔ event muộn: còn 1 event sống + bia mộ phiên (split-brain, trái Q1) | Mở — chờ Antigravity/PO |
| INT-G1-R02…R07 | Claude | Mã lỗi `constraint:…fkey` khi nhật ký ôn đua với xoá; `srs_replay` chọn một bản khi cùng reviewId khác nội dung (đầu vào tự lập); không chặn REPEATABLE READ; BL-14; WP6-F04 nguyên nhân gốc chưa sửa; WP12-F01/F02 | Mở — xem `G1_0015_REQA_ADDENDUM_INTEGRATION.md` |
| CX-G1-01 | Codex | Bản nháp trong "Hiện tại" đọc lại rỗng sau STATE_CHANGED — chưa xác minh | Mở |
| WP8-QA-F01…F05 | Antigravity QA WP8 (`9750a12`) | 3 MEDIUM (rò trạng thái khi đổi tài khoản, tuần/tháng lấy nhầm dòng cũ, múi giờ lịch 7 ngày), 2 LOW | Mở — chờ PO định tuyến (`WP8_FINDING_REGISTRY.md` §4) |
| WP8-F01 | WP8 | V3.6 gán đè `window.performance` | Mở — QA kiểm thực tế (PO) |
| WP8-F04 → BL-16 | WP8 | Hiệu năng `/progress`/`/due` kho lớn | PO chấp nhận — backlog Phase 10 |

## 5. Tài liệu đã cập nhật theo quyết định PO (2026-12-21)
- `WP8_FINDING_REGISTRY.md` (§1–§4: WP8-F04 ACCEPTED/backlog Phase 10, IDA-07-003 FIXED_LOCAL chỉ V3.8 + prototype giữ nguyên, WP8-F01 QA kiểm
  thực tế, finding QA Antigravity), `WP8_KNOWN_LIMITATIONS.md`, `WP8_ACCEPTANCE_HANDOFF.md` §5, `PHASE6B_BACKLOG.md` (BL-16),
  `WPUX_V2_REPORT.md` (ghi chú prototype không còn là nguồn sự thật SRS), `CLAUDE.md`.
- Mới: `V38_USER_GUIDE.md` (hướng dẫn sử dụng V3.8 + demo, SHA bàn giao), `PHASE06_07_ACCEPTANCE_HANDOFF_CODEX.md`,
  `G1_0015_REQA_ADDENDUM_INTEGRATION.md`, `g1-0015-evidence/claude-comparison/` (so sánh hai ứng viên, probe, log),
  `int-wp8-g1-evidence/` (log regression, checksum, môi trường).

## 6. Bàn giao HTML, ảnh, hướng dẫn (quyết định PO số 8)

| Bàn giao | Vị trí |
|---|---|
| V3.8 Connected | `english-os-v3.8-connected-lac.html` |
| Bản demo độc lập | `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` + `README.md` |
| Ảnh giao diện | `docs/phase6/wp8/` (16 ảnh) |
| Hướng dẫn sử dụng | `docs/phase6/V38_USER_GUIDE.md`; chạy/kiểm cho QA `WP8_ACCEPTANCE_HANDOFF.md` §3–§4 |
| Baseline | V3.6, V3.7 giữ nguyên (SHA ở §2) |

## 7. Việc KHÔNG làm
Không sửa mã/migration so với `914e748`; không sửa nhánh Codex/Antigravity; không sửa WP8-QA-F01…F05, INT-G1-R01…R07 (chưa được giao);
không WP7/WP8c/WP9/WP10; không G1/G2/G3; không remote, secrets, deploy, merge, PR; không dữ liệu học thật.

## 8. Quyết định PO cần đưa ra
1. Chuyển gói cho Codex (`PHASE06_07_ACCEPTANCE_HANDOFF_CODEX.md`) và Antigravity (`G1_REQA_HANDOFF.md` + phụ lục).
2. INT-G1-R01 (split-brain xoá phiên ↔ event muộn): sửa trước tái nghiệm thu (0015 chưa áp nên có thể sửa trong 0015 hoặc viết 0016) hay
   chờ Antigravity kết luận.
3. Định tuyến WP8-QA-F01…F05 và có đưa bản sửa gốc WP6-F04 (side panel chỉ thay phần tử thay đổi, nhánh tham chiếu Claude) vào không.
