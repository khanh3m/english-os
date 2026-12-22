# Phase 6B — Báo cáo Integration & Final Stabilization (local)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> Trạng thái: **hoàn thành ở môi trường local, chờ Codex nghiệm thu độc lập và PO phê duyệt.**
> Không merge `main`, không G1/G2, không truy cập Supabase remote, không yêu cầu PAT, không sửa baseline V3.6, không làm WP5.
> Đồng bộ từ xa **chưa** hoạt động cho người dùng thật: DB 0.3.2 và backend 0.2.0 chưa áp/chưa deploy lên `english-os-dev`.

## 1. Nguồn tích hợp

| Vai trò | Nhánh | Commit (đã push trước khi tích hợp) |
|---|---|---|
| Gốc chung (merge-base) | `feature/phase6b-parallel-base` | `27aad45` |
| Track A — WP2 (chặn trùng, gộp) + WP3 (Lưu nhanh, chi tiết, tìm/lọc) | `feature/phase6b-wp2-wp3` | `0a974050847a9ee72976fa4d5307501f49b85e3d` |
| Track B — WP4 (Knowledge Sync: DB 0013, eos-api 0.2.0, extension) + quyết định PO Q1/Q2 | `feature/phase6b-wp4` | `59794ef96a4d28f27b4668e8e3e8fcd353202f1c` |
| **Nhánh tích hợp** | **`feature/phase6b-integration`** | tạo từ `59794ef` |

Hai nhánh nguồn **không bị sửa** (không commit, không rebase, không force push) — giữ nguyên để nghiệm thu độc lập từng track.
Nhánh `antigravity/*`, `codex/*`, `feature/phase6b-wp1`, `feature/phase6b-wp1-2` chỉ được đọc.

## 2. Các commit trên nhánh tích hợp (first-parent)

| Commit | Nội dung | Loại |
|---|---|---|
| `5f2963c` | Merge Track A vào Track B. Một xung đột văn bản duy nhất: `lac-copilot/CHANGELOG.md` (hai mục WP2/WP3 và WP4 cùng chèn dưới `[0.4.0]`) — giữ cả hai mục. Cây kết quả trùng từng byte với bản thử tích hợp local `8d77675` đã kiểm 371 test + 6 axe trước đó | merge |
| `72124c1` | **CX-WP11-01**: nhập JSON tôn trọng giới hạn 10.000 lượt ôn mỗi mục sau hợp nhất + thông điệp lỗi nhập tiếng Việt + 6 unit | sửa lỗi |
| `40188c6` | Kiểm thử Q1 (C-12 "tự xoá theo") xuyên WP2 × WP3 × WP4: 7 unit, 2 E2E hộp thoại, backend EXT12 | chỉ test |
| `ddf6e5a` | Kiểm tra Q2 (G1 = 0011 + 0012 + 0013) ở DB cục bộ: 4 test Node; backend W5 mở rộng cho DB 0.3.0 | chỉ test |
| `f66781f` | `axe-core` 4.14.1 là devDependency ghim; WP3-E6 thất bại thay vì skip | test/dev |
| (commit tài liệu) | Bàn giao: 4 tài liệu PHASE6B_*, conflict audit, backlog, trích kết quả runner, CHANGELOG | chỉ tài liệu |

**Checkpoint regression = `f66781f24918705e4eac8c1aa1e7bb5ab550ad23`.** Mọi bộ test (extension, DOM, E2E, database, backend, edge smoke, axe)
chạy trên đúng cây này. Commit sau checkpoint chỉ thêm/sửa tệp `.md` và tệp trích kết quả `.txt` — không đổi mã hay test
(kiểm được bằng `git diff --stat f66781f HEAD`).

## 3. Rà soát xung đột (tóm tắt — chi tiết `PHASE6B_CONFLICT_AUDIT.md`)

- 75 tệp đổi ở Track A, 43 ở Track B, 5 tệp chung; 1 xung đột văn bản (CHANGELOG) — đã giải quyết.
- **API/thông điệp**: 51 khoá `Msg` sau merge, 0 trùng khoá, 0 trùng giá trị. Không thông điệp nào đổi nghĩa.
- **Schema dữ liệu client**: `DATA_SCHEMA` 1.3.0 không đổi (SHA-256 `556151cc…8670` trước/sau, kể cả khi sinh lại). IndexedDB v3 không đổi.
- **Migration**: Track A không có migration; Track B chỉ thêm 0013. 0001–0012 không đổi; SHA 0011/0012/0013 khớp giá trị ghim (test Q2-1).
- **Backend**: chỉ Track B sửa `backend/`. Hợp đồng C-05/C-06 giữ nguyên.
- **Manifest**: chỉ thêm `commands["quick-capture"]` (Track A), không thêm quyền, không đổi `key`.
- **Ngữ nghĩa chéo** (không phải xung đột văn bản, nhưng là chỗ hai track gặp nhau) đã kiểm bằng test mới: gộp WP2 × lan truyền xoá C-12
  (Q1-6, EXT12), `status_set` WP3 × đồng bộ WP4 (EXT12), trang chi tiết khi mục bị xoá từ xa (S9), hộp thoại xoá nêu phạm vi (INT-E1/E2).

## 4. Thay đổi mã trong bước tích hợp

Chỉ một thay đổi hành vi sản phẩm: **CX-WP11-01** (`lac-copilot/extension/src/background/jsonExport.js`, `sidepanel.js`).

- Trước: `importBundle` không áp giới hạn 10.000 lượt ôn mỗi mục (giới hạn chỉ có ở `recordReview` và ở bước kéo của `cloudSync`);
  file 10.001 lượt cho một mục được lưu đủ 10.001 (Codex tái hiện tại `f3cf7d2`).
- Sau: với mỗi mục, `đã có trên máy (db.count reviewLog byKnowledge) + lượt ôn mới của file > 10.000` → ném `ImportError('review_log_limit')`
  ở pha kiểm tra, **trước** lệnh ghi duy nhất `db.write(ops)` (một transaction IndexedDB), nên không có dữ liệu dở dang. `reviewId` đã có trên máy được bỏ qua (nhập lại idempotent);
  `reviewId` lặp trong cùng file bị `validateBundle` từ chối (`duplicate_id`).
- Dữ liệu cũ đã vượt ngưỡng: **không** tự xoá. File không thêm lượt mới cho mục đó vẫn nhập được; ghi lượt ôn mới qua `recordReview`
  vẫn bị chặn như trước (`review_log_limit`).
- Máy chủ (DB 0011) đã có giới hạn tương ứng (`review_log_full`), không cần đổi.

Không đổi giao diện V3.7 → **không** dựng lại `english-os-v3.7-connected-lac.html`. Side panel extension chỉ thêm 3 thông điệp lỗi nhập
(văn bản), không đổi bố cục → không cần ảnh/HTML mới.

## 5. Quyết định PO và cách thể hiện trong bản tích hợp

### Q1 — C-12 "Tự xoá theo"
Máy A xoá mục kiến thức khi đồng bộ kiến thức BẬT → máy chủ ghi bia mộ → máy B (đồng bộ kiến thức BẬT) ở lần kéo kế tiếp tự xoá bản cục bộ,
thẻ xung đột và nhật ký ôn của mục, không hỏi, không ghi `KNOWLEDGE_DELETED` (không sinh lệnh xoá ngược), hiện thông báo đếm số mục.
Ngoại lệ: mục `localOnly` và máy tắt consent kiến thức giữ bản. Kiểm thử chi tiết: `PHASE6B_INTEGRATION_TEST_REPORT.md` §3.2.

**Hệ quả của Q1 — PO đã chấp nhận (2026-12-21):** nếu máy B có **sửa chưa đồng bộ** cho một mục mà
máy A đã xoá, bia mộ thắng — bản sửa của B **mất** và không khôi phục được (Q1-3, EXT12). Hộp xác nhận ở máy A đã nói rõ
"thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng". Không đổi mã; Q1-3 và EXT12 khoá hành vi này.

### Q2 — "Gộp vào G1"
G1 = 0011 + 0012 + 0013 trong một phiên, một PAT (`WP1_G1_MIGRATION_PLAN.md`). Bản tích hợp kiểm ở DB cục bộ: nâng có dữ liệu 10 → 11 → 12 → 13
từng bước, dừng ở 11 hoặc 12 vẫn nhất quán, rehearsal backup/restore, quyền 3 hàm mới, cách ly tài khoản, tương thích backend 0.1/0.2,
checksum ghim (§3.3 báo cáo test). **G1 chưa chạy** — vẫn cần nghiệm thu + PO duyệt + PAT ngắn hạn.

## 6. Kết quả tổng hợp (chạy thật, 2026-12-21, checkpoint `f66781f`)

| Bộ | Kết quả |
|---|---|
| Extension unit / DOM / E2E (Playwright + extension thật, mock STUDY4) | 307 / 29 / 51 = **387 đạt**, 0 fail, 0 skip |
| axe-core (WP3-E6, sáng + tối) | đạt, 0 vi phạm; **không** cần biến `AXE_CORE` |
| Database pgTAP + Node | 391 + 82 = **473 đạt**, 0 fail, 0 skip |
| Backend (stack cục bộ dựng mới, 13 migration) | **81 đạt**, 0 skip |
| Edge smoke | **7/7**, `ok: true` |
| **Tổng** | **948 đạt, 0 lỗi, 0 skip** |
| Baseline V3.6 SHA-256 | `6f6f8724…ae89` khớp |

Chi tiết, môi trường, lệnh tái hiện: `PHASE6B_INTEGRATION_TEST_REPORT.md`. Trích dòng kết quả runner: `phase6b-evidence/`.

## 7. Finding và backlog

- CX-WP11-01: **đóng ở mức local** (`72124c1`) — chờ Codex xác nhận.
- Ma trận đóng finding: `PHASE6B_FINDING_CLOSURE_MATRIX.md`.
- Finding mức Thấp và nợ kỹ thuật không chặn: `PHASE6B_BACKLOG.md` (BL-01…BL-14, mỗi mục có tiêu chí xử lý xong); TD-01…TD-12 của WP1.2 vẫn hiệu lực.

## 8. Rủi ro còn lại (không chặn nghiệm thu local, chặn hoặc cần trước G1/G2)

| Rủi ro | Ảnh hưởng | Xử lý |
|---|---|---|
| Mọi kiểm thử là local + dữ liệu tổng hợp; chưa chạy trên `english-os-dev` với DB 0.3.2 | Có thể khác biệt môi trường cloud (pooler, proxy, Auth) | G1 theo kế hoạch có verify trước/sau; smoke sau G2 |
| Mã extension 0.3.1 thật chưa chạy qua backend 0.2 (BL-05) | Người dùng còn bản 0.3.1 khi deploy backend 0.2 | Làm BL-05 trước khi xin G2 |
| Backend 0.2 trên DB thật dừng ở 11/12 mới giả lập (BL-06) | Nếu G1 dừng giữa chừng | Làm BL-06 trước G2; kế hoạch G1 có quy trình dừng |
| Q1 làm mất sửa chưa đồng bộ ở thiết bị khác | Mất dữ liệu người dùng chấp nhận theo quyết định | PO đã chấp nhận 2026-12-21 (§5) |
| IDA-06-004 / TD-01 (cron, signup cloud) | Vận hành cloud | Vẫn DEFER, cần phê duyệt cloud riêng |

## 9. Thứ tự phát hành (không đổi)

DB 0.3.2 (G1 = 0011 + 0012 + 0013) → backend 0.2.0 (G2) → extension 0.4.0. Không bước nào được thực hiện trong 6B Integration.
CLAUDE.md chưa cập nhật — sẽ cập nhật ở bước tích hợp chính thức sau khi PO duyệt.
