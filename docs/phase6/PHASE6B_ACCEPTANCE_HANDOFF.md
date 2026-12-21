# Phase 6B — Bàn giao nghiệm thu độc lập (Integration & Final Stabilization)

> Gửi: Codex (nghiệm thu độc lập) và PO. Phạm vi: **chỉ local, dữ liệu tổng hợp.** Không cần và không được dùng Supabase remote, PAT,
> secret cloud hay dữ liệu STUDY4 thật. Không merge, không deploy, không chạy migration remote.

## 1. Đối tượng nghiệm thu

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-integration` |
| Checkpoint regression (mã + test) | `f66781f24918705e4eac8c1aa1e7bb5ab550ad23` |
| HEAD bàn giao | commit tài liệu ngay sau checkpoint (xem GitHub); `git diff --stat f66781f HEAD` chỉ có `.md`/`.txt` |
| Nguồn | Track A `feature/phase6b-wp2-wp3` @ `0a97405`, Track B `feature/phase6b-wp4` @ `59794ef` (không đổi, nghiệm thu riêng được) |
| Phiên bản trong cây | extension 0.4.0 (schema 1.3.0, IndexedDB v3) · eos-api 0.2.0 · DB `db_version` 0.3.2, 13 migration |
| Baseline V3.6 | SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (không sửa) |

Tài liệu đọc kèm: `PHASE6B_INTEGRATION_REPORT.md`, `PHASE6B_INTEGRATION_TEST_REPORT.md`, `PHASE6B_FINDING_CLOSURE_MATRIX.md`,
`PHASE6B_CONFLICT_AUDIT.md`, `PHASE6B_BACKLOG.md`, trích kết quả runner `phase6b-evidence/`.

## 2. Cách chạy lại

Yêu cầu: Node 22 (đã chạy với v22.23.5), Docker, Playwright 1.63.0 với Chromium **đúng phiên bản đi kèm** (Codex lần trước bị chặn vì
Chromium hệ thống 156 + CDN 403 — xem BL-11), trình duyệt cho phép nạp extension unpacked và `file://`.

1. Checkout `f66781f` (hoặc HEAD nhánh), `npm ci` trong từng module `lac-copilot`, `central-db`, `backend`.
2. Container DB: `supabase/postgres:17.12.0.006` ở 127.0.0.1:54322 (mặc định CLAUDE.md). Backend cần thêm `supabase/gotrue:v2.199.0`
   (stack tự dựng) và `postgres:17-alpine` cho TLS1–4.
3. Extension (không đặt `AXE_CORE` — axe-core là devDependency):
   ```bash
   cd lac-copilot && env -u AXE_CORE npm test
   ```
   Kỳ vọng: 307 unit + 29 DOM + 51 E2E = 387, 0 fail, 0 skip.
4. Database:
   ```bash
   cd central-db && npm test
   ```
   Kỳ vọng: 391 pgTAP + 82 Node, 0 fail, 0 skip. (Container khác cổng: đặt `EOS_DOCKER_CONTAINER`, `EOS_DB_ADMIN_URL`, `EOS_DB_URL` — xem báo cáo test §2.)
5. Backend + edge smoke:
   ```bash
   cd backend && node scripts/stack.mjs up && npm test && npm run edge:smoke && node scripts/stack.mjs down
   ```
   Kỳ vọng: 81/81, smoke 7/7 `ok: true`. Nếu DB `eos_stack` cục bộ còn từ nhánh cũ (< 13 migration), dựng lại DB test đó trước khi `up`.
6. Hoàn nguyên ảnh do test sinh: `git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots`.
7. Kiểm baseline: `sha256sum english-os-v3.6-animated-lac.html`.

Tái hiện riêng CX-WP11-01 bằng script của Codex: chép `lac-copilot/tests/codex/wp11-local.cjs` từ `f3cf7d2` vào bản sao làm việc rồi
`node --test tests/codex/wp11-local.cjs` — kỳ vọng ca 10.001 bị từ chối, lưu 0 (lần chạy của chúng tôi: 4/4).

## 3. Điểm đề nghị soi kỹ

1. **CX-WP11-01** — `lac-copilot/extension/src/background/jsonExport.js` (khối `CX-WP11-01` trước `db.write(ops)`): đếm "đã có trên máy"
   bằng `db.count('reviewLog','byKnowledge',kid)` ngoài transaction ghi. Trong service worker một tiến trình, nhập và ôn cùng lúc trên một mục
   là ca hiếm; nếu cần chặt tuyệt đối thì kiểm lại trong transaction (ghi chú, không phải lỗi đã chứng minh).
2. **Q1 hệ quả** — sửa chưa đồng bộ ở thiết bị khác bị mất khi mục đã bị xoá ở máy A (Q1-3, EXT12). Đúng lựa chọn PO; **PO đã chấp nhận hệ quả này (2026-12-21)** — người nghiệm thu kiểm hành vi đúng như vậy, không coi là lỗi.
3. **INT-E2** giả lập trạng thái đồng bộ ở UI (bọc phản hồi `LAC_CLOUD_STATUS`); luồng dữ liệu thật do EXT10–EXT12 phủ.
4. **Q2** — W5 giả lập `db_version` cho backend 0.2 trên DB 0.3.0/0.3.1; DB thật dừng 11/12 chỉ kiểm ở tầng SQL (Q2-2/Q2-3) → BL-06.
5. **Xung đột hợp nhất** — `lac-copilot/CHANGELOG.md` là xung đột văn bản duy nhất; các điểm gặp nhau về ngữ nghĩa ở conflict audit S7–S11.
6. **axe** — WP3-E6 nay thất bại nếu thiếu axe; phạm vi quét chưa gồm hộp gộp/trùng và thẻ WP4 (BL-01).

## 4. Tiêu chí đạt đề nghị

- 948 test đạt, 0 fail, 0 skip trên cùng checkpoint, trong môi trường của người nghiệm thu (hoặc mọi ca không chạy được được phân loại BLOCKED
  kèm nguyên nhân môi trường, như lần trước).
- CX-WP11-01: ca 9.999+1 nhận; 9.999+2, 10.001 từ chối không ghi gì; nhập lặp idempotent; dữ liệu cũ vượt ngưỡng không bị xoá.
- Q1: 9 tình huống của brief đạt (báo cáo test §3.2). Q2: 6 yêu cầu đạt (§3.3), SHA 0011/0012/0013 khớp giá trị ghim.
- Không thay đổi baseline V3.6; nhánh Track A/Track B không bị sửa; không có thay đổi remote.

## 5. Chờ quyết định PO

| # | Quyết định | Ghi chú |
|---|---|---|
| P1 | Chấp nhận kết quả tích hợp local sau khi Codex nghiệm thu | Điều kiện để chuyển sang bước tích hợp chính thức (cập nhật CLAUDE.md, PR xếp chồng) |
| P2 | Xác nhận hệ quả Q1 (bản sửa chưa đồng bộ trên thiết bị khác bị mất) | **Đã quyết (2026-12-21): PO chấp nhận.** Không đổi mã |
| P3 | Thứ tự xử lý BL-05 / BL-06 trước khi xin G2 | Khuyến nghị: làm cả hai trước G2 |
| P4 | G1 (0011 + 0012 + 0013 lên `english-os-dev`) | **Chưa yêu cầu.** Cần phê duyệt riêng + PAT mới quyền tối thiểu, ngắn hạn, thu hồi sau G1 — theo `WP1_G1_MIGRATION_PLAN.md` |

Không có thao tác nào cần người dùng làm ở bước này ngoài việc chuyển bàn giao cho Codex và quyết định P1–P4.
