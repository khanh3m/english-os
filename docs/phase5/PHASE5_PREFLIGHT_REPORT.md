# PHASE 5 — PRE-FLIGHT REPORT

Ngày kiểm tra: 2026-12-17 · nhánh mới `feature/phase5-backend-sync` · tách từ `c6914fa98a1717bf921e66c95b36281f941f3094` (đỉnh Phase 4).

## 1. Tài liệu và mã đã đọc
- **Gốc repo:** `CLAUDE.md`, `README.md`.
- **lac-copilot:** `ARCHITECTURE.md`, `DATA_SCHEMA.json`, `BACKEND_INTEGRATION_CONTRACT.md`, `PHASE3_ACCEPTANCE_REPORT.md`, `SECURITY_PRIVACY_REPORT.md`.
- **central-db:** 15 tài liệu trong danh sách của brief, cùng 9 migration và 5 file pgTAP + 3 file test Node.
- **Mã extension đã kiểm tra:**
  - `syncEngine.js`: `LocalOnlyAdapter`, chính sách 50/lô, 30 s → 6 h, 20 lần, inflight 120 s.
  - `eventQueue.js`: pending → inflight → synced | failed | dead.
  - `db.js`: IndexedDB `lac-copilot` v1, 7 store.
  - `storageService.js`: `dataEpoch`, `clearAll`.
  - `content/messenger.js`: outbox của content script trong `chrome.storage.local`.
  - `sessionTracker.js`: HEARTBEAT; `service-worker.js`: drainOutboxes, epoch, kiểm tra người gửi.
  - Các phần còn lại: `jsonExport.js`, side panel, Knowledge Bank.

## 2. Git và quan hệ PR (gh api, 2026-12-17)
| PR | Base ← Head | Head SHA | Trạng thái |
|---|---|---|---|
| [khanh3m/english-os#1](https://github.com/khanh3m/english-os/pull/1) | `main` ← `claude/zen-darwin-ww7sa7` | `3d5ebdc` | mở, chưa merge, clean |
| [khanh3m/english-os#2](https://github.com/khanh3m/english-os/pull/2) | `claude/zen-darwin-ww7sa7` ← `feature/phase3-integration` | `aad77aa` | mở, chưa merge, clean |
| [khanh3m/english-os#3](https://github.com/khanh3m/english-os/pull/3) | `feature/phase3-integration` ← `feature/phase4-central-database` | `c6914fa` | mở, chưa merge, clean |

- Tổ tiên: `3d5ebdc` ⊂ `aad77aa` ⊂ `c6914fa` (đã xác minh bằng `git merge-base --is-ancestor`).
- `main` vẫn là `70e9cb8` (Phase 1), quá cũ, nên không tách nhánh từ `main`.
- Không merge PR nào.

## 3. Test chạy lại độc lập tại điểm bắt đầu (không dựa vào báo cáo cũ)
| Bộ | Báo cáo Phase 4 | Chạy lại 2026-12-17 |
|---|---|---|
| Database pgTAP | 160 | **160/160 pass**, 0 skip |
| Database Node | 30 | **30/30 pass**, 0 skip |
| Extension unit / DOM / E2E | 143 / 27 / 36 | **143/143, 27/27, 36/36 pass**, 0 skip |
| PostgreSQL 16 thuần (23 test) | 23/23 | **Không chạy lại** — môi trường PG16 đã dỡ sau Phase 4. Được coi là số liệu đã báo cáo, chưa được xác minh lại. |

- Số đếm tĩnh: 9 migration, 18 bảng, 178 trường ánh xạ (`gen-contract-mapping.mjs`) — khớp báo cáo.
- Baseline `english-os-v3.6-animated-lac.html`: SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` — khớp.

## 4. Kiểm tra DB-009 — HEARTBEAT (đọc mã thật)
- `constants.js`: `EPHEMERAL_EVENTS = [HEARTBEAT]`.
- `content/messenger.js`: HEARTBEAT không vào outbox.
- `sessionTracker.ingest()`: HEARTBEAT chỉ cập nhật ảnh chụp phiên (`_heartbeat`), **không** ghi vào store `events`.
- Kết luận: v0.2.0 không bao giờ đưa HEARTBEAT vào hàng đợi đồng bộ. Database cũng từ chối `HEARTBEAT` bằng `unknown_event_type`.
- Phase 5 vẫn bổ sung chính sách đủ điều kiện đồng bộ **tường minh** (`syncPolicy.js`) và test hồi quy. Mục đích: nếu một bản xuất/nhập hay mã tương lai đưa HEARTBEAT vào store `events`, nó vẫn được phân loại "chỉ lưu cục bộ", không bị gửi đi, không thành `failed`/`dead`.

## 5. Môi trường
| Thành phần | Trạng thái |
|---|---|
| Docker + `supabase/postgres:17.12.0.006` | chạy được (khởi động lại thủ công sau khi môi trường restart) |
| **GoTrue thật** `supabase/gotrue:v2.199.0` | **tải được và chạy được** (Phase 4 bị chặn vì blob registry; lần này Docker Hub cho phép). Đã thử: đăng ký, cấp JWT **ES256** kèm JWKS, refresh xoay vòng refresh token, admin `generate_link` lấy mã OTP 6 số, `/verify` OTP → phiên hợp lệ. `/otp` gửi email cần SMTP → dựng SMTP giả cục bộ cho test. |
| PostgREST `v13.0.8`, edge-runtime `v1.82.0` | đã tải; edge-runtime dùng để chạy thử backend trong runtime Deno của Supabase |
| `supabase start` (CLI) | không dùng — các image từ ECR/GHCR vẫn bị proxy chặn. Stack được dựng từng thành phần bằng Docker. |
| Truy cập `supabase.com` / `*.supabase.co` / `api.supabase.com` | **bị chặn** bởi chính sách mạng của môi trường. Tài liệu chính thức được đọc từ mã nguồn docs trên GitHub `supabase/supabase` (raw.githubusercontent.com). |
| MCP Supabase | có trong danh mục connector nhưng **chưa cài** cho tổ chức; không có công cụ Supabase trong phiên này |

## 6. Hệ quả cho Phase 5
- DB-001 và DB-002 giải quyết được **cục bộ** với GoTrue thật. Đây là Level A, không phải Level B (cloud).
- Mọi thao tác với dự án `english-os-dev` đều cần người dùng cấp quyền mạng và khoá qua kênh an toàn. Chưa có thao tác remote nào được thực hiện.
