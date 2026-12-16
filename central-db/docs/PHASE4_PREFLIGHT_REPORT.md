# PHASE 4 — PRE-FLIGHT REPORT

**ENGLISH OS Central Database v0.1.0** · Phase 4 — Central Database & Learning Memory Foundation
Ngày: 2026-12-16 · Branch: `feature/phase4-central-database`

> Báo cáo này chỉ ghi điều đã kiểm tra thật. Phase 3 **chưa** được kiểm thử trên STUDY4 thật — Phase 4 không thay đổi kết luận đó.

## 1. Tài liệu đã đọc

| Tài liệu | Có trong repo | Ghi chú |
|---|---|---|
| `CLAUDE.md` | **Không** (chưa từng tồn tại) | Tạo mới ở Phase 4 (gốc repo) |
| `README.md` (gốc + `lac-copilot/`) | Có | |
| `lac-copilot/CHANGELOG.md`, `ARCHITECTURE.md` | Có | v0.2.0 |
| `lac-copilot/DATA_SCHEMA.json` | Có | schema 1.2.0, strict (`additionalProperties: false`) |
| `lac-copilot/BACKEND_INTEGRATION_CONTRACT.md` | Có | push({batchId, events}) → {acked, rejected[]} |
| `PHASE3_PREFLIGHT_REPORT.md`, `PHASE3_ACCEPTANCE_REPORT.md` | Có | Kết luận Phase 3: CONDITIONAL PASS |
| `TEST_REPORT.md`, `SECURITY_PRIVACY_REPORT.md`, `PERFORMANCE_REPORT.md` | Có | |
| `STUDY4_COMPATIBILITY_MATRIX.md`, `KNOWN_LIMITATIONS.md`, `REAL_WORLD_TEST_CHECKLIST.md` | Có | |

Mã nguồn đã đối chiếu: `extension/src/background/{db,sessionTracker,eventQueue,syncEngine,jsonExport,migrations,storageService,diagnostics}.js`,
`extension/src/shared/{constants,schemaValidator,resultParser,timeAccumulator,compatibility}.js`.

Các điểm hợp đồng dữ liệu rút ra (dùng cho thiết kế DB):
- IndexedDB `lac-copilot`: stores `sessions, events, results, notes, reviewItems, knowledge, meta`.
- Event bất biến, `idempotencyKey = eventId` (UUID), `sequence` theo phiên, `globalSeq` theo thiết bị. `HEARTBEAT` không lưu thành Event.
- SyncEngine (giữ nguyên): lô 50, backoff 30 s ×2 + jitter, trần 6 h, tối đa 20 lần, inflight 120 s, adapter `local-only`.
- Khoảng thời gian `focusIntervals`/`visibleIntervals` lưu theo instance (≤ 400, ms tuyệt đối) → nền tảng tính hợp khoảng.
- Payload event của ghi chú/kiến thức chỉ chứa siêu dữ liệu (`noteId`, `textLength`, `knowledgeId`, `type`, `masteryLevel`), không chứa nội dung.
- `ResultParser` luôn để `scaledScore/listeningScore/readingScore = null` (`unverified`).

## 2. Trạng thái Git (kiểm tra 2026-12-16)

| Ref | SHA | Ghi chú |
|---|---|---|
| `main` | `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` | |
| `claude/zen-darwin-ww7sa7` | `3d5ebdc4ddfe110845cbd865f21fbbe791e456b9` | Phase 2.1 |
| `feature/phase3-integration` | `aad77aaefd78900c55e600394cb985e442800216` | Phase 3 v0.2.0 |
| `codex/independent-support` | `dff08ae05a25edb57528f6580b446b2244372fb0` | Nhánh QA độc lập — **không** thuộc dòng phát triển đã duyệt |

| PR | Head → Base | Trạng thái | Mergeable |
|---|---|---|---|
| [PR #1](https://github.com/khanh3m/english-os/pull/1) | `claude/zen-darwin-ww7sa7` → `main` | open, chưa merge | clean |
| [PR #2](https://github.com/khanh3m/english-os/pull/2) | `feature/phase3-integration` → `claude/zen-darwin-ww7sa7` | open, chưa merge | clean |

Quan hệ tổ tiên tuyến tính: `main 70e9cb8 → (6 commit) → zen 3d5ebdc → (6 commit) → feature aad77aa`.

**Quyết định:** Phase 3 chưa merge vào `main` → **không** tách nhánh từ `main` (sẽ thiếu Phase 2.1 + Phase 3).
`feature/phase4-central-database` được tạo từ **`aad77aaefd78900c55e600394cb985e442800216`** (đầu `feature/phase3-integration`).
PR Phase 4 sẽ là PR xếp chồng (stacked) với base `feature/phase3-integration`. Không merge PR #1, #2 hay Phase 4.

Lưu ý merge (đã mô phỏng ở bàn giao Phase 3): merge PR #1 bằng *merge commit* rồi PR #2 → không xung đột; *squash* PR #1 rồi PR #2 → 55 file xung đột. Khuyến nghị: không squash/rebase PR #1, #2 (và PR Phase 4).

## 3. Nhánh QA độc lập `codex/independent-support`

Nhánh do người dùng/QA độc lập tạo (dựa trên `6762ad2`), không nằm trong dòng đã duyệt; Phase 4 **không** merge nó. Các ghi nhận trong `lac-copilot/docs/qa/FINDINGS.md` của nhánh đó được xem xét:

| Mã | Nội dung | Ảnh hưởng tới Phase 4 |
|---|---|---|
| QA-01 | Import của extension chấp nhận ngày không tồn tại (`2026-02-30T12:00:00Z`) vì `validDateTime` dùng `Date.parse` | DB **không** dựa vào kiểm tra của client: `eos.try_timestamptz` dùng ép kiểu `timestamptz` của PostgreSQL → ngày không tồn tại bị từ chối (`invalid_field:timestamp`). Có test riêng. Extension **không** được sửa ở Phase 4 (ngoài phạm vi). |
| QA-02 | Diagnostics của extension giữ email giả trong thông báo lỗi | DB **không** có bảng diagnostics và **không** lưu `lastSyncError` của event (trường đồng bộ phía client bị loại trừ). Ghi vào KNOWN_LIMITATIONS; sửa extension thuộc phase sau. |
| ENV-01 | E2E của nhánh QA bị chặn khi nạp extension | Không liên quan DB. E2E của Phase 3 chạy được trong môi trường này (mục 4). |

## 4. Kiểm thử hồi quy extension tại điểm bắt đầu

`npm test` trong `lac-copilot/` tại `aad77aa` (môi trường này, Node v22.23.5, Chromium cài sẵn):

| Nhóm | Pass | Fail | Skip |
|---|---|---|---|
| Unit | 143 | 0 | 0 |
| DOM | 27 | 0 | 0 |
| E2E (Playwright, extension thật trong Chromium) | 36 | 0 | 0 |
| **Tổng** | **206** | **0** | **0** |

Exit code 0. (Ảnh chụp màn hình do E2E sinh lại đã được khôi phục về bản đã commit — không commit thay đổi nhị phân phát sinh khi chạy test.)
Đây là test với mock fixtures — **không** phải kiểm thử trên STUDY4 thật.

## 5. Baseline

`english-os-v3.6-animated-lac.html` SHA-256 = `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` ✔ (khớp, trước khi bắt đầu Phase 4).
Phase 4 không sửa/thay file này, không tạo V3.6.1, không reset IndexedDB, không bật đồng bộ từ xa. Extension giữ **v0.2.0**.

## 6. Môi trường database

| Thành phần | Kết quả |
|---|---|
| Docker | Có (daemon khởi động thủ công trong container) |
| Supabase CLI | 3.6.0 (npm, cài tạm ngoài repo). `supabase init` tạo `config.jsonc` (db major 17). |
| `supabase start` | **Thất bại**: kéo các image phụ (studio, kong, gotrue, realtime, storage…) bị chặn (giới hạn dữ liệu registry / host không có trong allowlist mạng). Không bịa kết quả. |
| `supabase/postgres:17.12.0.006` | Kéo được và chạy trực tiếp bằng Docker (`127.0.0.1:54322`). PostgreSQL **17.12**, có sẵn role `anon/authenticated/service_role/authenticator/supabase_admin`, schema `auth` (`auth.users`, `auth.uid()`), `pgcrypto`, `pgtap 1.3.3`. |
| PostgreSQL host | 16.15 (client `psql`; server binaries có nhưng không dùng làm mục tiêu chính) |

Hệ quả: toàn bộ migration và test DB được **chạy thật** trên image Postgres chính thức của Supabase (cùng phiên bản Postgres với `config.jsonc`). Các dịch vụ khác của stack Supabase (Auth server GoTrue, PostgREST, Studio) **không** chạy được ở đây — Phase 4 không cần chúng (không có HTTP API, không có UI đăng nhập).

## 7. Quyết định kiến trúc ban đầu (chi tiết: `DATABASE_ARCHITECTURE.md` §ADR)

1. PostgreSQL + migration tương thích Supabase (`central-db/supabase/migrations`, một vị trí chuẩn duy nhất).
2. Schema riêng `eos`, **không** mở qua Data API ở Phase 4 (`api.schemas` chỉ `public, graphql_public`).
3. Danh tính = `auth.users.id` (ENGLISH OS); không dùng định danh STUDY4; `user_id` luôn từ `auth.uid()`.
4. RLS trên mọi bảng; `authenticated` chỉ đọc dòng của mình; mọi ghi qua hàm `SECURITY DEFINER` (`search_path = ''`, kiểm quyền tường minh).
5. Event bất biến + ảnh chụp thực thể có revision; idempotency ở mức DB; ack chỉ sau commit.
6. Không triển khai production, không tạo project Supabase, không HTTP endpoint, không đổi permission/CSP extension.
