# Phase 6B — Kế hoạch phát triển song song (Track A: WP2 → WP3 · Track B: WP4)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

| | |
|---|---|
| Phê duyệt | PO phê duyệt phương án song song (brief "PHASE 6B PARALLEL DEVELOPMENT"). Master Roadmap chính thức vẫn là Phase 00–10 |
| Mục tiêu | Hoàn thành kho kiến thức cốt lõi (WP2, WP3) và đồng bộ dữ liệu (WP4) để Phase 07 — Smart Review Engine (WP5) bắt đầu sớm nhất có thể |
| Baseline | Checkpoint WP1.2 `4c8db4c79a6229ba5394326766abeb061dfe71d8`; gói bàn giao tại `43ef851` (`docs/phase6/WP1_2_ACCEPTANCE_HANDOFF.md`). WP1.2 **đang** được Codex và Antigravity nghiệm thu: baseline chưa phải release candidate cuối cùng |
| Phạm vi được phép | Phát triển và kiểm thử **local** |
| Không được phép | Tích hợp chính thức trước khi WP1.2 được nghiệm thu và PO duyệt · merge nhánh Codex/Antigravity (hay bất kỳ PR nào) · deploy · migration remote · đổi secret · đổi baseline V3.6 · dùng dữ liệu STUDY4 thật · cron · đổi signup/cấu hình cloud · yêu cầu PAT |

Tài liệu đã đọc để lập kế hoạch: PRD, Knowledge Architecture, Implementation Plan, Acceptance Criteria, UX Proposal, WP-UX V2 Report,
WP1 Report, WP1 Compatibility Matrix, Finding Registry (`git show 4015272:docs/ida/FINDING_REGISTRY.md`), cùng mã Knowledge hiện có
(`knowledgeModel.js`, `sessionTracker.saveKnowledge`, `cloudSync.knowledgePullAllowed` / `suggestMerge`, `routes.js`, migration 0011/0012).

---

## 1. Dependency giữa WP2, WP3 và WP4

```
            WP1.2 (đang nghiệm thu) ── baseline 43ef851
                  │
     ┌────────────┴─────────────┐
 Track A                      Track B
 WP2 chuẩn hoá & chặn trùng    WP4 Knowledge Sync (backend 0.2.0 + migration 0013 + extension sync/privacy)
     │  (API C-03/C-04 đóng băng)      │
 WP3 Quick Capture/Detail/Search       │
     └────────────┬─────────────┘
          Tích hợp (sau khi WP1.2 được nghiệm thu + PO duyệt)
                  │
          WP5 Smart Review (Phase 07) — cần reviewLog đồng bộ (WP4) và UI kho (WP3)
```

| Từ → đến | Loại | Nội dung phụ thuộc | Cách gỡ để chạy song song |
|---|---|---|---|
| WP2 → WP3 | Cứng | WP3 hiển thị kết quả kiểm trùng (C-03) và gộp thủ công (C-04) | WP2 đóng băng chữ ký hàm trước; phần WP3 không dùng tới (tìm/lọc, Detail, cài đặt ẩn AI) làm được ngay sau khi C-03 chốt |
| WP4 ↔ WP2 | Mềm (chỉ contract) | Máy chủ chặn trùng theo `(type, normalizedKey, senseKey)` — đã có từ 0011, **không** đổi. Gộp thủ công sinh một lần lưu + một lần xoá bình thường | WP4 không cần mã WP2. Không tạo loại thao tác đồng bộ mới cho "gộp" |
| WP4 ↔ WP3 | Mềm | UI cho xoá theo nhóm/khoảng ngày, xuất CSV, đề xuất nâng cấp | WP4 cung cấp thông điệp service worker (C-09) và UI tối thiểu trong khu "Dữ liệu"; WP3 không sửa khu này |
| WP1.2 → cả hai | Cứng (tích hợp) | Nếu nghiệm thu WP1.2 sinh finding mới, bản sửa nằm ở nhánh WP1.2 (migration 0013-wp1.2 nếu cần, xem §4.3) | Mỗi track rebase/merge lại từ nhánh WP1.2 khi có bản sửa; chưa tích hợp chính thức trước đó |
| WP4 → WP5 | Cứng | Kéo reviewLog giữa các máy, `capabilities.reviewLogSync` | — (WP5 chưa làm) |

Đường găng không đổi: WP1 → **WP4** → WP5 → WP8. Track A không nằm trên đường găng nên không được chặn Track B.

---

## 2. Contract dữ liệu dùng chung (ĐÃ CHỐT cho cả hai track)

Đổi bất kỳ mục nào dưới đây = **thay đổi contract**: ghi vào §7 (nhật ký thay đổi contract), cập nhật cả hai track, chạy lại test của cả hai.

| ID | Contract | Giá trị chốt | Nguồn sự thật |
|---|---|---|---|
| **C-01** | Schema client Knowledge **1.3.0**, IndexedDB **v3**, extension **0.4.0** | Không thêm/bớt trường bản ghi, không thêm store, không nâng IDB version trong cả hai track. `DATA_SCHEMA.json` SHA-256 `556151cc…a8670`, `dataSchema.js` `f8a84496…bba7c` giữ nguyên | `lac-copilot/DATA_SCHEMA.json`, `shared/knowledgeModel.js` |
| **C-02** | Chuẩn hoá N1–N4 + `senseKey` | Đóng băng đúng như WP1/WP1.1: `KnowledgeModel.normalizeKey` / `normalizeSenseKey` ↔ `eos.knowledge_normalized_key` / `eos.knowledge_sense_key`. Bộ vector dùng chung SHA-256 `b389fb06…d7d6ab` (hai bản sao phải giống hệt) | `tests/fixtures/knowledge-v13-vectors.json` (ext) = `central-db/tests/fixtures/extension/knowledge-v13-vectors.json` |
| **C-03** | Phân loại trùng (WP2, chỉ client) | `KnowledgeModel.classifyDuplicates(candidate, existing[])` → `{ exact, senseAmbiguous, otherSenses[], otherTypes[], near[] }`. Chỉ `exact` chặn (`duplicate_knowledge`). `senseAmbiguous` (mục mới chưa có senseKey, mục cũ đã có) → hỏi người dùng; mặc định **không** chặn. `otherSenses` → cho lưu, hiện danh sách nghĩa. `otherTypes` → cảnh báo nhẹ. `near` (Levenshtein ≤ 1 với khoá ≥ 5 ký tự, hoặc cùng lemma bỏ `-s/-es/-ed/-ing`) → chỉ gợi ý. Máy chủ **chỉ** chặn `exact` (đã có) và luật 1.2 cho client cũ | Architecture §4, Acceptance K4 |
| **C-04** | Gộp thủ công (WP2) | Người dùng chọn mục giữ lại; mặc định giữ mục có nhiều lượt ôn hơn. Kết quả = **một** giao dịch IndexedDB gồm `KNOWLEDGE_SAVED` cho mục giữ lại + `KNOWLEDGE_DELETED` cho mục kia (xoá cùng nhật ký ôn của nó; bia mộ máy chủ theo C-12). Trường: giữ giá trị không rỗng của mục giữ lại, bổ sung trường trống từ mục kia; thẻ hợp nhất (≤ 10); ghi chú nối bằng `\n---\n` (≤ 3.000). `origin`/`provenance` của mục giữ lại không đổi (bất biến). Nhật ký ôn của mục bị gộp **không** chuyển (log chỉ-thêm, gắn `knowledgeId`; xoá mục xoá log) — UI phải nói rõ trước khi xác nhận. Không có loại event/thao tác đồng bộ mới. Không bao giờ tự gộp | Architecture §4 "không tự gộp", ADR-0006 |
| **C-05** | API `eos-api` **0.2.0** (WP4) | Giữ nguyên mọi route 0.1 và hình dạng 1.2 cho client không khai báo schema ≥ 1.3 (ma trận C6). Bổ sung: `capabilities` trong `GET /v1/sync/status` thêm `apiVersion: '0.2.0'`, `knowledgePull: 'client_schema'`, `reviewLogSync: true`; `GET /v1/sync/changes/knowledge` và `GET /v1/entities/knowledge/{key}` nhận `clientSchema` (gọi bản 4/3 tham số); `POST /v1/sync/review-log`; `GET /v1/sync/changes/review-log`; `POST /v1/privacy/delete-knowledge` (theo nhóm loại và/hoặc khoảng ngày, có `confirm`); `GET /v1/knowledge` trả hình dạng 1.3 kèm `normalizedKey`/`senseKey` (T5). Khởi động: kiểm `db_meta.db_version ≥ 0.3.0`, nếu không → 503 `db_version_unsupported` (C7). Chi tiết cuối cùng ghi ở `docs/phase5/API_REFERENCE.md` khi WP4 xong | Implementation Plan WP4, Compatibility Matrix C5–C7 |
| **C-06** | Mã lỗi | Giữ mọi mã hiện có. Mã máy chủ mới/đưa ra HTTP ở WP4: `draft_not_syncable`, `sense_key_not_normalized`, `type_not_supported_by_client`, `review_conflict`, `review_log_limit`, `db_version_unsupported`; cờ (không phải lỗi) `clock_skew`, `upgradeRecommended`. Mã client WP2: `duplicate_knowledge` (đã có), `merge_same_item`, `merge_type_mismatch`, `merge_not_found`, `merge_stale` (dữ liệu đổi sau khi xem trước). Mỗi mã mới phải có thông điệp tiếng Việt ở UI | `backend/.../errors.js`, `TrackerError` |
| **C-07** | Định dạng xuất | JSON bundle hiện có (`jsonExport.js`, không chứa bản nháp/gợi ý bị từ chối) giữ nguyên. CSV (WP4): một dòng/mục, giữ enum gốc (`type`, `learningStatus`, `origin`), UTF-8 có BOM, thoát `"` theo RFC 4180, chặn công thức (ô bắt đầu bằng `= + - @` được thêm `'`), không chứa draft/rejected | Acceptance K11, PRD R12 |
| **C-08** | Cài đặt | `settings.hideAiFeatures` (boolean, mặc định `false`) — WP3 sở hữu. `settings.sessionSummaryNotice` — WP3. WP4 không thêm khoá cài đặt mới ngoài khu đồng bộ hiện có | UX §2.9 |
| **C-09** | Không gian tên thông điệp sidepanel ↔ service worker | Track A: `KNOWLEDGE_*` mới (`KNOWLEDGE_CHECK_DUPLICATE`, `KNOWLEDGE_MERGE_PREVIEW`, `KNOWLEDGE_MERGE`, `KNOWLEDGE_SEARCH` nếu cần). Track B: `CLOUD_*` mới và `PRIVACY_DELETE_KNOWLEDGE`, `EXPORT_CSV`. Không đổi tên hay hành vi thông điệp hiện có (`SAVE_KNOWLEDGE`, `DELETE_KNOWLEDGE`, `LIST_KNOWLEDGE`, `EXPORT`, `IMPORT`, …) | `service-worker.js` |
| **C-10** | Phiên bản | Extension giữ **0.4.0** (chưa phát hành). Backend **0.1.0 → 0.2.0** (Track B). DB **0.3.1 → 0.3.2** với migration 0013 (Track B). Thứ tự phát hành bắt buộc không đổi: DB 0.3 → backend 0.2 → extension 0.4.0 | CLAUDE.md |
| **C-12** | Lan truyền xoá một mục knowledge (K10, UX §2.3) | Hiện tại (baseline) xoá một mục chỉ xoá trên máy; máy chủ chỉ xoá qua thao tác máy chủ tường minh. WP4 (Track B) bổ sung: khi đồng bộ kiến thức đang bật, mỗi `KNOWLEDGE_DELETED` (event bền, cùng giao dịch với lần xoá) dẫn tới lệnh xoá máy chủ đưa vào hàng đợi bền → bia mộ → thiết bị khác xoá bản cục bộ. Track A **không** sửa `cloudSync.js`; gộp thủ công (C-04) và xoá thường cùng phát `KNOWLEDGE_DELETED` nên dùng chung cơ chế này. Trước khi tích hợp, mục bị gộp vẫn còn trên máy chủ nhưng **không** hồi sinh trên máy đã gộp (unit MRG7) | UX §2.3, Acceptance K10 |
| **C-11** | Độ dài chuỗi (T6) | Giữ quy tắc an toàn hiện tại: client đếm UTF-16 (chặt hơn), máy chủ đếm code point. WP4 chỉ ghi lại; không nới giới hạn ở bên nào | WP1 Report T6 |

---

## 3. Quyền sở hữu file / module

**Quy tắc:** chỉ track sở hữu được sửa. Track kia cần thay đổi → ghi vào §6 (yêu cầu phối hợp) và để chủ sở hữu làm, hoặc làm trong
**khối riêng có đánh dấu** theo §4.

| Vùng | Chủ sở hữu | Ghi chú |
|---|---|---|
| `lac-copilot/extension/src/shared/knowledgeModel.js` | **A** | Thêm hàm WP2 (C-03, C-04). Không đổi N1–N4 (C-02) |
| `lac-copilot/extension/src/sidepanel/*` (Kho, Lưu nhanh, Chi tiết, Tìm/Lọc, Cài đặt ẩn AI) | **A** | Trừ khu "Dữ liệu → Đồng bộ / Xuất / Xoá" (dùng chung, §4) |
| `lac-copilot/extension/manifest.json` (`commands`, `suggested_key`) | **A** | Chỉ khối `commands`. Không đổi `key`, `version`, quyền |
| `lac-copilot/tests/unit/knowledge*`, `tests/unit/wp2*`, `tests/unit/wp3*`, `tests/dom/*` mới của WP3, `tests/e2e/*` UI kho | **A** | |
| `lac-copilot/docs/screenshots/*` | **A** | Track B chạy E2E xong phải `git checkout -- lac-copilot/docs/screenshots` |
| `lac-copilot/extension/src/background/cloudSync.js`, `syncPolicy.js`, `apiClient.js`, `batchStore.js` | **B** | Kéo 1.3, đồng bộ reviewLog, upgrade_recommended |
| `lac-copilot/extension/src/background/jsonExport.js` | **B** | Thêm CSV (C-07) |
| `lac-copilot/tests/unit/cloud*`, `sync*`, `wp4*`, `export*` | **B** | |
| `backend/**` | **B** | Gồm `scripts/stack.mjs` và tài nguyên stack cục bộ (§5) |
| `central-db/**` (migration, pgTAP, Node test, `scripts/gen-contract-mapping.mjs`, `schema/*`, `docs/*`) | **B** | Track A **không** thêm migration (§4.3) |
| `frontend/**`, `english-os-v3.7-connected-lac.html` | **B** | Chỉ nếu `GET /v1/knowledge` đổi hình dạng làm V3.7 cần sửa (FE1 phải đạt) |
| `docs/phase5/API_REFERENCE.md`, `docs/phase5/CHANGELOG.md` | **B** | |
| `docs/phase6/WP2_*`, `WP3_*` | **A** | |
| `docs/phase6/WP4_*` | **B** | |
| `english-os-v3.6-animated-lac.html` | **Không ai** | Không sửa (SHA-256 `6f6f8724…ae89`) |

---

## 4. File dùng chung cần phối hợp

| File | Ai sửa gì | Quy tắc tránh xung đột |
|---|---|---|
| `lac-copilot/extension/src/background/service-worker.js` | A: handler `KNOWLEDGE_*` mới · B: handler `CLOUD_*`/`PRIVACY_DELETE_KNOWLEDGE`/`EXPORT_CSV` mới | Chỉ **thêm** handler, mỗi track một khối có chú thích `// ── WP2/WP3 (Track A)` / `// ── WP4 (Track B)`. Không sắp xếp lại, không đổi handler cũ |
| `lac-copilot/extension/src/background/sessionTracker.js` | A: `saveKnowledge` (kiểm trùng C-03), `mergeKnowledge` mới · B: `deleteKnowledgeByFilter` mới (xoá cục bộ theo nhóm/khoảng ngày) | A sở hữu `saveKnowledge`/`deleteKnowledge`. B chỉ thêm phương thức mới ở **cuối lớp**, gọi lại `deleteKnowledge` theo lô, không sửa phương thức của A |
| `lac-copilot/extension/src/shared/constants.js` | A: hằng gần trùng, nhãn UI · B: mã lỗi/capability | Chỉ thêm khoá mới trong khối riêng; không đổi giá trị cũ; không đổi danh sách event (C-01) |
| `lac-copilot/extension/src/sidepanel/sidepanel.js`/`.html`/`.css` | A: gần như toàn bộ · B: khu "Dữ liệu" (xoá theo nhóm/khoảng ngày, xuất CSV, thông báo nâng cấp) | B chỉ sửa trong `renderData()` và `cloudCard()` / `conflictsCard()`; A sở hữu `renderKnowledge()`, `knowledgeForm()`, `renderSettings()` (trừ phần đồng bộ trong `cloudCard`). Mỗi bên chạy đủ DOM + E2E của cả extension trước khi push |
| `lac-copilot/CHANGELOG.md` | cả hai | Mỗi track một tiểu mục riêng dưới 0.4.0 (`### WP2/WP3` / `### WP4`) |
| `lac-copilot/package.json` / `manifest.json` `version` | không ai | Giữ 0.4.0 (C-10) |
| `CLAUDE.md` | chỉ bước tích hợp | Track không sửa CLAUDE.md; trạng thái ghi trong báo cáo WP của mình |
| `docs/phase6/WP1_COMPATIBILITY_MATRIX.md` | B | A đọc |
| `lac-copilot/tests/fixtures/knowledge-v13-vectors.json` + bản sao ở central-db | không ai (C-02) | Đóng băng |

### 4.3 Migration

- Track B sở hữu **0013**: `central-db/supabase/migrations/20261221000100_<mô_tả>.sql` (đồng bộ reviewLog có con trỏ, xoá knowledge theo bộ lọc, DB 0.3.2).
- Track A **không** viết migration. Nếu WP2/WP3 thấy cần thay đổi DB → yêu cầu phối hợp (§6); Track B đưa vào 0013 hoặc migration sau.
- Nếu nghiệm thu WP1.2 cần migration sửa lỗi, migration đó thuộc nhánh WP1.2 và lấy timestamp **trước** `20261221000100`
  (dành `20261220xxxxxx`). Track B đổi tên 0013 nếu cần để giữ thứ tự, trước khi tích hợp.
- Không sửa 0011 (`ed5c1294…5bff`) và 0012 (`13f3154c…a18f`). Không áp migration nào lên remote. PO đã chọn **gộp 0013 vào G1**
  (2026-12-20): `WP1_G1_MIGRATION_PLAN.md` cập nhật trên nhánh `feature/phase6b-wp4` (`146ace0`) thành 0011 + 0012 + 0013. G1 vẫn cần
  nghiệm thu + PO duyệt rõ ràng + PAT ngắn hạn; không track nào chạy remote.

---

## 5. Branch, worktree và database test riêng

| | Track A | Track B | Điều phối |
|---|---|---|---|
| Nhánh | `feature/phase6b-wp2-wp3` | `feature/phase6b-wp4` | `feature/phase6b-parallel-base` (chỉ tài liệu này, từ `43ef851`) |
| Tạo từ | `feature/phase6b-parallel-base` | `feature/phase6b-parallel-base` | `43ef851` |
| Worktree | `/home/user/english-os-wt/track-a` | `/home/user/english-os-wt/track-b` | checkout chính `/home/user/english-os` |
| Postgres test | container `eosdb` @ `127.0.0.1:54322` (mặc định) | container riêng `eosdb-wp4` @ `127.0.0.1:54332` (cùng image `supabase/postgres:17.12.0.006`) | |
| Biến môi trường central-db | mặc định | `EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:54332/postgres` · `EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:54332/eos_test` · `EOS_DOCKER_CONTAINER=eosdb-wp4` (pg_dump/pg_restore/psql trong test sao lưu) | |
| Stack backend (`eos_stack`, GoTrue :9999, SMTP giả :2500, gateway :54321) | Chỉ khi chạy hồi quy backend, có **khoá** | **Chủ sở hữu** | Tài nguyên duy nhất (cổng cố định) |

**Khoá stack backend:** trước khi `node scripts/stack.mjs up --recreate` ở một worktree, tạo thư mục khoá
`mkdir /tmp/claude-0/s/463108422496/scratchpad/locks/backend-stack` (thất bại = track kia đang dùng); dừng tiến trình `smtp-sink.mjs`
của worktree trước (bài học WP1.2: OTP rơi sang thư mục mail của worktree khác); xong thì `rmdir` khoá. Stack luôn được dựng lại
(`--recreate`) từ worktree đang chạy test để `eos_stack` có đúng tập migration của nhánh đó.

**Không dùng chung DB test:** central-db test Node tạo DB `eos_*` cố định tên (`eos_k13_upgrade`, `eos_mig_*` …), nên hai track chạy
đồng thời trên một container sẽ giẫm nhau. Tách container giải quyết điều này mà không phải sửa logic test. Kiểm chứng 2026-12-20 trên `eosdb-wp4`: pgTAP 357/357; Node 78/78 sau khi test `g1_restore_rehearsal` đọc `EOS_DOCKER_CONTAINER` thay vì tên cứng `eosdb` (commit đầu của Track B; assertion không đổi). Mọi DB là DB test `eos_*`
dùng một lần với **dữ liệu tổng hợp**.

---

## 6. Quy tắc làm việc và tích hợp

1. Mỗi track commit + push lên nhánh của mình; push `git push -u origin <nhánh>`. Không force push, không merge vào nhánh khác, không PR khi chưa được yêu cầu.
2. Trước mỗi push: test đầy đủ của phần mình sửa **và** toàn bộ extension (`npm test`, 322+), V3.6 SHA khớp, 0011/0012 SHA khớp, quét bí mật.
3. **Đồng bộ định kỳ:** khi nhánh WP1.2 có commit mới (bản sửa sau nghiệm thu), mỗi track merge (không rebase lịch sử đã push) từ nhánh WP1.2 và chạy lại test.
4. **Thử tích hợp local (không chính thức):** được phép tạo nhánh tạm cục bộ gộp A + B để chạy hồi quy chéo; không push nhánh đó.
5. **Tích hợp chính thức** chỉ sau: (a) WP1.2 được Codex/Antigravity nghiệm thu, (b) PO duyệt. Thứ tự đề xuất: B (WP4) trước vì nằm trên đường găng, rồi A; giải quyết xung đột theo bảng §3/§4.
6. Yêu cầu phối hợp và thay đổi contract ghi ở §7; báo cáo trung thực: đã chạy thật / chỉ kiểm tĩnh / chưa kiểm thử / chờ phê duyệt.
7. Không bao giờ nói/viết rằng đồng bộ từ xa đã hoạt động. WP4 chỉ được chứng minh trên stack local.

---

## 7. Nhật ký thay đổi contract và yêu cầu phối hợp

| Ngày | ID | Thay đổi | Track yêu cầu | Trạng thái |
|---|---|---|---|---|
| 2026-12-20 | C-01…C-11 | Chốt lần đầu | — | Chốt |
| 2026-12-20 | C-12 (mới), C-04, C-06 | Ghi rõ: xoá một mục hiện chỉ cục bộ; lan bia mộ là việc của WP4 qua `KNOWLEDGE_DELETED`. Thêm mã `merge_stale` | A (phát hiện khi viết MRG7) | Chốt; B nhận việc |
| 2026-12-20 | C-05 | Bổ sung (không phá vỡ): `PATCH /v1/devices/{deviceId}` (`touch_device` của 0011) để thiết bị báo phiên bản sau nâng cấp; `reviewLogSync` = DB ≥ 0.3.2 (không luôn `true`); kiểm `db_version` theo request, đệm 60 s (Edge Function không có pha khởi động có danh tính); backend 0.2 cần DB ≥ 0.3.0, route 0013 cần 0.3.2 → 503 `db_version_unsupported` | B (WP4) | Đã cài đặt local; A không cần đổi gì |
| 2026-12-20 | C-09 | Thêm `CLOUD_DELETE_SERVER_KNOWLEDGE` (không gian `CLOUD_*` của B) cho xoá trên máy chủ theo bộ lọc | B | Đã cài đặt local |
| 2026-12-20 | C-12 | Thiết bị khác nhận bia mộ qua thẻ xung đột `deleted_on_server` (người dùng chọn xoá bản cục bộ) — không tự xoá. Lệnh xoá > 10 mục gộp thành một `delete-records` (hạn mức `privacy` 5/giờ). Câu hỏi PO: có cho tự xoá khi bản cục bộ không có sửa đổi chưa đồng bộ? (`WP4_REPORT.md` Q1) | B | Đã quyết — xem dòng PO bên dưới |
| 2026-12-20 | Sở hữu file | Side panel: thẻ WP4 là hàm lồng trong `renderData()`, đặt **cuối** tab Dữ liệu (không đổi thứ tự thẻ có sẵn; test cũ chọn `button.btn.danger` đầu tiên). Unit `cloudSync.test.js` "xoá trên máy không bị kéo về lại" đổi kỳ vọng theo C-12 (máy chủ cũng xoá) — có chủ ý, không nới assertion | B | Ghi nhận; A lưu ý khi tích hợp |
| 2026-12-20 | C-12 | **Quyết định PO Q1 "Tự xoá theo"**: thiết bị khác đang bật đồng bộ kiến thức nhận bia mộ `knowledge` → tự xoá bản cục bộ (kèm thẻ xung đột và nhật ký ôn của mục), không ghi `KNOWLEDGE_DELETED` nên không có lệnh xoá ngược; hiện thông báo đếm số mục + "Đã hiểu". Giữ bản khi mục `localOnly` (gồm máy vừa ra lệnh "Chỉ trên máy chủ") hoặc consent kiến thức tắt. Ghi chú/câu cần ôn vẫn dùng thẻ hỏi. Câu chữ xoá của WP3 ("cũng sẽ bị xoá trên máy chủ và ở các thiết bị khác khi chúng đồng bộ") đã khớp | PO | Đã cài đặt local ở B (`146ace0`); A không cần đổi mã |
| 2026-12-20 | Phát hành / G1 | **Quyết định PO Q2 "Gộp vào G1"**: G1 = 0011 + 0012 + 0013 (DB 0.3.2) trong một phiên, một PAT. Kế hoạch cập nhật trên nhánh B; công cụ remote đã hỗ trợ 13/0.3.2. Không chạy remote | PO | Kế hoạch đã cập nhật; G1 chờ nghiệm thu + duyệt |
