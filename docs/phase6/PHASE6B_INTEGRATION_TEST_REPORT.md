# Phase 6B — Báo cáo kiểm thử tích hợp (local)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **Đã chạy thật** trên một checkpoint duy nhất, ngày 2026-12-21, môi trường container local, **dữ liệu tổng hợp**.
> Không chạy trên Supabase remote, không chạy trên STUDY4 thật (E2E dùng mock STUDY4, mạng ngoài bị chặn).
> Checkpoint: **`f66781f24918705e4eac8c1aa1e7bb5ab550ad23`** (nhánh `feature/phase6b-integration`).

## 1. Kết quả

| Bộ | Lệnh | Tổng | Đạt | Fail | Skip | Thời gian |
|---|---|---:|---:|---:|---:|---|
| Extension unit | `cd lac-copilot && env -u AXE_CORE npm test` | 307 | 307 | 0 | 0 | |
| Extension DOM (jsdom) | (cùng lệnh) | 29 | 29 | 0 | 0 | |
| Extension E2E (Playwright + extension thật, mock STUDY4) | (cùng lệnh) | 51 | 51 | 0 | 0 | 251,7 s |
| — trong đó axe WCAG 2.1 A/AA (WP3-E6, sáng + tối) | | 1 | 1 | 0 | 0 | |
| Database pgTAP (10 file) | `cd central-db && npm test` | 391 | 391 | 0 | 0 | |
| Database Node | (cùng lệnh) | 82 | 82 | 0 | 0 | |
| Backend (gồm EXT/FE chạy mã extension thật + Chromium, TLS1–4) | `cd backend && node scripts/stack.mjs up && npm test` | 81 | 81 | 0 | 0 | |
| Edge smoke | `cd backend && npm run edge:smoke` | 7 | 7 | 0 | 0 | |
| **Tổng** | | **948** | **948** | **0** | **0** | |

- Runner kết thúc `exit=0` ở cả 4 lệnh; `# cancelled 0`, `# todo 0`. Trích dòng kết quả TAP: `phase6b-evidence/int-ext.tap.txt`,
  `int-db.tap.txt`, `int-backend.tap.txt`, `int-edge.txt` (chỉ tên test và trạng thái; không chứa secret hay dữ liệu thật).
- So với Track B trước tích hợp (ext 334, DB 391 + 78, backend 80): +53 extension (Track A + 15 test tích hợp), +4 DB Node (Q2), +1 backend (EXT12).
- Baseline V3.6: SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` khớp sau toàn bộ lượt chạy.
- Ảnh do E2E/backend sinh lại đã được khôi phục (`git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots`); không có ảnh mới cần commit.

### axe không còn bị skip (yêu cầu 5)
Trước đây WP3-E6 **skip** khi thiếu biến `AXE_CORE`. Nay `axe-core` 4.14.1 là devDependency ghim trong `lac-copilot/package.json`
(+ lock), test lấy `AXE_CORE` nếu có, không thì `require.resolve('axe-core/axe.min.js')`, và **`assert.ok` thất bại** nếu không tìm thấy.
Lượt chạy chính thức dùng `env -u AXE_CORE` để chứng minh không phụ thuộc biến môi trường: WP3-E6 đạt, 0 vi phạm ở cả giao diện sáng và tối.
Phạm vi quét axe vẫn là tab Kho (Lưu nhanh, chi tiết, lọc nâng cao); hộp gộp/trùng và thẻ WP4 chưa quét → BL-01.

## 2. Môi trường

| Thành phần | Phiên bản |
|---|---|
| Node.js | v22.23.5 (npm ci từng module) |
| Playwright / Chromium | 1.63.0 / Chromium đi kèm (`/opt/pw-browsers`) |
| PostgreSQL (DB test central-db) | container `supabase/postgres:17.12.0.006` @ 127.0.0.1:54332 (`eosdb-wp4`), DB `eos_*` tự tạo |
| PostgreSQL (stack backend) | container `supabase/postgres:17.12.0.006` @ 127.0.0.1:54322 (`eosdb`), DB `eos_stack` dựng mới (13 migration) |
| GoTrue | `supabase/gotrue:v2.199.0` @ :9999, SMTP giả cục bộ |
| TLS1–4 | image `postgres:17-alpine` |
| axe-core | 4.14.1 (devDependency) |

Lệnh central-db dùng container riêng:
```bash
cd central-db && EOS_DOCKER_CONTAINER=eosdb-wp4 EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:54332/postgres EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:54332/eos_test npm test
```
(Với container mặc định ở 54322 thì chỉ cần `npm test` như CLAUDE.md.)

## 3. Ánh xạ yêu cầu → kiểm thử

### 3.1 CX-WP11-01 — giới hạn 10.000 lượt ôn mỗi mục khi nhập (`lac-copilot/tests/unit/phase6bImportLimit.test.js`)

| Yêu cầu | Test | Kết quả |
|---|---|---|
| Kiểm giới hạn sau khi hợp nhất | a–f đều dựng dữ liệu "đã có trên máy" rồi nhập | đạt |
| 9.999 + 1 | **a**: nhận, mục có đúng 10.000 | đạt |
| 9.999 + 2 | **b**: từ chối `review_log_limit`; snapshot mọi store không đổi; mục khác trong cùng file cũng không được ghi | đạt |
| Nhập 10.001 lượt | **c**: máy trống, 10.001 → từ chối, 0 mục / 0 lượt ôn ghi; đối chứng 10.000 → nhận | đạt |
| File nhập lặp lại | **d**: cùng file hai lần → lần 2 thêm 0 (idempotent); file một phần lần 2 → thêm 0; `reviewId` lặp trong một file (cùng hoặc khác nội dung) → `duplicate_id`, không ghi gì | đạt |
| Từ chối không ghi dở dang | b, c, d so snapshot toàn bộ store trước/sau | đạt |
| Không tự xoá lịch sử cũ vượt giới hạn | **e**: ghi thẳng 10.005 lượt → nhập lại file không thêm lượt mới vẫn được, 10.005 giữ nguyên; thêm lượt mới bị từ chối; `recordReview` → `review_log_limit` | đạt |
| Giới hạn tính riêng từng mục | **f**: hai mục × 10.000 trong một file → nhận | đạt |

Đối chứng chéo: script tái hiện của Codex `tests/codex/wp11-local.cjs` (từ `f3cf7d2`) chạy trên bản sửa bằng bản sao tạm — **4/4 đạt**,
ca 10.001 lưu 0 (trước sửa: lưu 10.001). Bản sao tạm đã xoá, không commit vào nhánh tích hợp (script thuộc nhánh Codex).

### 3.2 Q1 — C-12 "tự xoá theo"

Unit `lac-copilot/tests/unit/phase6bQ1.test.js` chạy mã `cloudSync`/`sessionTracker` thật của hai "máy" với máy chủ giả (FakeEos);
backend EXT10–EXT12 chạy mã extension thật với eos-api + DB 13 + GoTrue thật; E2E dùng side panel thật.

| Yêu cầu | Test | Kết quả |
|---|---|---|
| Máy A xoá, máy B tự xoá theo | **Q1-1** (unit); **EXT10** (backend, end-to-end qua HTTP + DB) | đạt |
| Máy B đang offline | **Q1-2**: lượt đồng bộ khi mất mạng → trạng thái offline, không mất/hỏng gì, còn mục; có mạng → xoá theo. **EXT12**: B offline thật (fetch giả lập mất mạng) | đạt |
| Máy B có thay đổi chưa đồng bộ | **Q1-3**: B sửa mục (vocab v2) + thêm lượt ôn chưa đẩy → máy chủ từ chối (`deleted_on_server`), B xoá theo, máy chủ không hồi sinh, 1 bia mộ; A không thấy lại. **EXT12**: sửa chưa đồng bộ trên mục bị gộp | đạt (bản sửa của B mất — đúng Q1, xem báo cáo tích hợp §5) |
| Mục được đánh dấu chỉ lưu trên máy | **Q1-4**: mục `localOnly` trên B giữ bản, không hỏi; sửa mục `localOnly` không gửi lên; mục thường vẫn xoá | đạt |
| Tắt rồi bật lại consent | **WP4-S3** (`wp4TrackB.test.js`): consent kiến thức tắt → không kéo bia mộ, không tự xoá; bật lại → xoá theo | đạt |
| Xoá nhật ký ôn và bản ghi liên quan | Q1-1, Q1-3, Q1-7: `reviewLog` của mục, thẻ xung đột, bản ghi hàng đợi đều bị xoá; EXT10/EXT12 kiểm cascade ở máy chủ | đạt |
| Không sinh vòng lặp đồng bộ lệnh xoá | **Q1-5**: 4 vòng đồng bộ xen kẽ hai máy — số lệnh xoá máy chủ nhận không tăng, 0 `KNOWLEDGE_DELETED` trên B, đúng 1 bia mộ | đạt |
| Không hồi sinh dữ liệu đã xoá | Q1-3, Q1-5; EXT12: `GET` mục → 410, `eos.data_tombstones` (knowledge) = 1 sau nhiều lượt | đạt |
| Hộp thoại xác nhận giải thích đúng phạm vi | **INT-E1** (đồng bộ tắt): chỉ "trên máy này", không nhắc máy chủ/thiết bị khác. **INT-E2** (đồng bộ bật, giả lập trạng thái ở UI): xoá ở chi tiết, gộp (`#k-merge-scope` nêu "các thiết bị khác"), xoá theo nhóm ("thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng"), "Chỉ trên máy chủ" ("Dữ liệu trên máy này KHÔNG bị xoá"); mọi hộp đều được huỷ, 0 `KNOWLEDGE_DELETED` | đạt |
| Tích hợp WP2 × WP4 (gộp) | **Q1-6**, **EXT12**: gộp trên A → mục bị gộp có bia mộ, B xoá, nhận nội dung gộp; `learningStatus` mastered (WP3 `status_set`) đi qua | đạt |
| Xoá theo nhóm (WP4) | **Q1-7**: B xoá đúng các mục khớp có trên B; bia mộ của mục B chưa từng có không tạo gì | đạt |

Giới hạn: INT-E2 giả lập trạng thái "đã đăng nhập + bật đồng bộ" ở tầng UI (bọc phản hồi `LAC_CLOUD_STATUS`), không gọi máy chủ; luồng
dữ liệu thật đã được EXT10–EXT12 phủ. Chưa chạy hai trình duyệt thật trên hai máy thật.

### 3.3 Q2 — G1 = 0011 + 0012 + 0013 (`central-db/tests/node/phase6b_q2.test.js` + test sẵn có)

| Yêu cầu | Test | Kết quả |
|---|---|---|
| Nâng cấp DB 10 → 11 → 12 → 13 | **Q2-2/Q2-3**: DB `eos_q2_stepwise` có dữ liệu (2 người dùng × 20 mục schema 1.2, event, 1 xoá) nâng **từng bước**; **M1** (10 → 13 một lần, có dữ liệu) | đạt |
| Dừng tại 11 hoặc 12 | Q2-2/Q2-3 ở mỗi bước: `remote.verifyChecks` đạt, `db_version` đúng, snapshot (38 knowledge_entries, 8 events) không đổi, parity 0, chạy lại migrate = 0 | đạt |
| Backup và restore rehearsal | **G1R-1…G1R-3** (`g1_restore_rehearsal.test.js`): dump mốc 10 → áp G1 → restore → so khớp; phát hiện lệch; guard chặn | đạt |
| Quyền ba hàm mới của 0013 | **Q2-4**: `pull_review_log`, `list_my_knowledge`, `delete_my_knowledge_by_filter` — `SECURITY DEFINER`, `proconfig` `search_path=""`, `anon`/`public` không EXECUTE, `authenticated` có; anon gọi → `42501`. pgTAP `100_wp4_knowledge_sync` (34) | đạt |
| Cách ly tài khoản | **Q2-4b**: A không thấy mục B; A kéo đúng lượt ôn của A; A xoá theo bộ lọc chỉ mất dữ liệu A, B nguyên vẹn; nhóm A/B pgTAP sẵn có | đạt |
| Tương thích backend 0.1 | Q2-2/Q2-3: ở bước 11, 12, 13 các hàm backend 0.1 dùng (pull 3 tham số, ingest, ingest_review_log) chạy; **EXT3b**: mã eos-api **0.1.0 thật** (lấy từ git) + DB 13 + extension 0.4.0 | đạt |
| Tương thích backend 0.2 | Q2-2/Q2-3: pull 4 tham số (`clientSchema`) ở mỗi bước; hàm 0013 chỉ có ở 13. **W5**: backend 0.2 trên DB 0.3.1 **và** 0.3.0 (giả lập `db_version`) → route 0013 trả 503 `db_version_unsupported`, route khác chạy; DB 0.2.0 → mọi route `/v1` 503. Phân tích tĩnh: backend 0.2 chỉ gọi hàm mới của 0013 qua route `minDb` 0.3.2, không gọi trực tiếp hàm mới của 0012 | đạt (giả lập + tĩnh — DB thật dừng ở 11/12 chưa chạy qua HTTP → BL-06) |
| Giữ nguyên checksum đã ghim | **Q2-1**: SHA-256 0011 `ed5c1294…7305bff`, 0012 `13f3154c…69a5a18f`, 0013 `e43551dd…6ebdcc` = file; repo đúng 13 migration; sau nâng từng bước sổ checksum DB = giá trị ghim | đạt |

### 3.4 Regression toàn bộ (yêu cầu 4)
Toàn bộ test có sẵn của Track A, Track B, WP1.2 và các phase trước chạy lại trên cùng checkpoint (§1). Không xoá, không skip, không nới
assertion nào. Hai thay đổi test có chủ ý: (1) W5 thêm vòng lặp DB 0.3.0 (mở rộng, không nới); (2) WP3-E6 từ skip → fail khi thiếu axe (chặt hơn).

## 4. Tái hiện

```bash
cd lac-copilot && npm ci && env -u AXE_CORE npm test
```
```bash
cd central-db && npm ci && npm test
```
```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke && node scripts/stack.mjs down
```
Nếu `eos_stack` đã có từ nhánh cũ (ít migration hơn), dựng lại DB test cục bộ trước khi `up` (chỉ DB `eos_*` cục bộ, không bao giờ remote).
Sau lượt chạy: `git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots`.

## 5. Chưa kiểm / ngoài phạm vi

- Supabase remote (`english-os-dev`): không truy cập. G1/G2 chưa chạy.
- STUDY4 thật: không dùng.
- Extension 0.3.1 thật × backend 0.2 (BL-05); backend 0.2 × DB thật dừng 11/12 qua HTTP (BL-06).
- Hai trình duyệt thật trên hai thiết bị thật; phím tắt Chrome thật (BL-04); đo UX K2 (BL-03).
- Không có số đo hiệu năng mới trong bước tích hợp (số liệu hiệu năng trước đó giữ nguyên ở WP2/WP3/WP4 report).
