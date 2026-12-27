# CLAUDE.md — ENGLISH OS – Learn with LAC

## Trạng thái hiện tại · Phase 6C Final Remediation · G1 Remote NO-GO

Nhánh `feature/phase6c-final-remediation` (từ `ac005a5`; Claude Code = Main Developer, Codex = Independent QA, Antigravity = Independent
Deep Audit). Sửa 5 finding tái nghiệm thu: migration tiến **0017** `20261222000300_final_remediation.sql` (SHA `11a557e2…0c6d`, DB local
**0.3.6**) hết deadlock nạp ↔ nạp (G1-FINAL-F01); backend ánh xạ `55P03` → 503 (CX-FS-03/F02); side panel giữ phạm vi xuất và nội dung chưa
lưu (CX-FS-01/02); runbook G1 thống nhất (F03). Trạng thái **Developer Verified — Independent QA Pending**. Tài liệu:
`docs/phase6/FINAL_REMEDIATION_{REPORT,TEST_REPORT,CLOSURE_MATRIX,ACCEPTANCE_HANDOFF}.md`.
**Gói G1 hiện hành = 0011 … 0017 / 0.3.6** (`docs/phase6/WP1_G1_MIGRATION_PLAN.md`); mọi chỗ khác trong file này ghi gói G1 nhỏ hơn là lịch sử.
Antigravity đã nghiệm thu 0017 và gói 0011–0017 ở local tại `819adc6` (`5da0be1`, CONDITIONAL GO); Codex nghiệm thu ứng dụng ở local (`c4f5fe3`, PASS, đóng CX-FS-01/02/03). Không sửa 0001–0017.
Cổng: G1 (tách G1-A chuẩn bị / G1-B ghi) · G2 deploy backend · **G3 = dữ liệu tổng hợp WP7** · **R1 = phát hành extension 0.4.0**. PO duyệt G1-A (2026-12-26) và báo G1-A/G1-B đã xong (2026-12-27) nhưng **chưa có bằng chứng trong repo**: không coi dev là 0.3.6, không bật lại đồng bộ cho tới khi có kết quả `docs/mvp/G1B_HAU_KIEM.md`. G2, G3, R1, EM1, EM2 chưa duyệt.
**Email Notification** (nhánh `feature/email-notifications`, thay Telegram): 3 loại thư, `eos-notify`, eos-api 0.3.0, V4.1 xong ở local; migration 0018 nằm ở `central-db/supabase/migrations-next/`, **không** đưa vào gói G1; chỉ SMTP giả, **không gửi email thật** trước EM2 (`docs/mvp/EMAIL_NOTIFICATION_PLAN.md`; `cd backend && npm run notify:smoke`).

**Gói chuẩn bị vận hành (2026-12-26, nhánh `feature/g1-readiness-preparation` từ `819adc6`; tài liệu, công cụ vận hành và test, không đổi mã sản phẩm):** bắt đầu từ
`docs/phase6/G1_OPERATIONAL_READINESS_REPORT.md`; quyết định chờ PO ở `PO_DECISION_REQUIRED.md`; `G2_DEPLOY_PLAN.md`, `WP7_TEST_PLAN.md`, `RELEASE_0_4_0_PLAN.md`, `MERGE_PLAN.md` chưa duyệt chạy;
PO duyệt D22: gói `docs/phase6/release-0.4.0-rc1/` (nhánh `feature/release-0.4.0-rc`, dựng bằng `node lac-copilot/tools/release.js --rc N`), dùng cho WP7, **chưa phát hành**. PO duyệt D7/D19: WP8c làm trên nhánh `feature/phase6c-wp8c-suggestions`, **không** đưa vào gói 0.4.0 — extension **0.5.0** xem trước, xong ở local, chờ QA (`WP8C_REPORT.md`; 514 test extension = 412 unit/DOM + 102 E2E). Đổi luật thì tăng `GENERATOR_VERSION` và cập nhật `WP8C_RULE_LIST.md`. Runbook G1: Antigravity rà tại `2521829` (`f3d4939`: G1-A READY, G1-B NOT READY YET); OPS-F01…F04 đã sửa ở `feature/g1-readiness-preparation`, chờ rà lại; bản runbook đúng nằm ở nhánh đó. Master Roadmap Phase 00–10 không có trong repo:
không suy đoán mục tiêu Phase 09–10. **Phase 08** (nhánh `feature/phase08-daily-discovery-prd`): PO duyệt D24–D29; P8-WP0 xong (`docs/phase8/PHASE8_WP0_REPORT.md`, `PHASE8_SOURCE_REGISTRY.md`). **WP1a** (nhánh `feature/phase08-wp1-daily-pipeline`, thư mục `daily/`): bộ lấy bài xong ở local, `cd daily && npm test` (46). **WP1b** xong: mã đang dùng ở kho `khanh3m/english-os-daily` (`daily/` ở đây chỉ là bản lưu). **WP1c** đang chạy ngầm 2026-12-27 → 2027-01-09 (D34); **P8-WP2** (nhánh `feature/phase08-wp2-daily-v39`): V3.9 Daily Discovery xong ở local, PO cho làm song song WP1c; nguồn thật TẮT bằng hằng số `remoteEnabled: false` trong `frontend/src/v39.js`, chỉ bật khi PO duyệt (`docs/phase8/P8_WP2_REPORT.md`). Deadline MVP 31/12/2026, critical path: `docs/mvp/MVP_SPRINT.md`. **MVP rc1** (nhánh `feature/mvp-release`): V4.0 = V3.9 + Nghe & nhắc lại + LAC Coach theo luật, đã gộp `66c2f82`; kết quả `docs/mvp/MVP_REPORT.md`. Chưa phát hành, cloud chưa bật. **Email Notification** (kênh thông báo duy nhất, PO chốt 2026-12-27): mới là thiết kế, `docs/mvp/EMAIL_NOTIFICATION_PLAN.md`; làm trên nhánh `feature/email-notifications`, migration từ 0018 **không** được vào nhánh chạy G1; lên cloud chỉ sau G1-B, kiểm sau triển khai và G2, qua cổng EM1/EM2 riêng. Chỉ dùng nguồn nhóm A/B trong Registry. PO chốt D17: Gợi ý ở trong Kho, không thêm tab thứ sáu; checkpoint WP8c `f05a0ef` giữ nguyên để QA.

Hướng dẫn cho tác tử lập trình (và người) làm việc trong repo này. Giao tiếp và báo cáo bằng **tiếng Việt**.

## Cấu trúc repo
| Đường dẫn | Là gì | Trạng thái |
|---|---|---|
| `english-os-v3.6-animated-lac.html` | Ứng dụng baseline (V3.6) | **Không sửa, không thay thế.** SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` |
| `STUDY4_*.md`, `study4_dom_probe.js`, `LAC_COPILOT_ARCHITECTURE.md` | Tài liệu kỹ thuật Phase 1 | tham khảo |
| `lac-copilot/` | Extension Chrome MV3 LAC Copilot **v0.4.0** trên nhánh `feature/phase6b-wp1` → `feature/phase6b-integration` → `feature/phase6c-wp5-smart-review` (WP5: tab Ôn tập) → `feature/phase6c-wp6-session-summary` (WP6: tổng kết phiên) (schema dữ liệu client 1.3.0; IndexedDB v3; **chưa phát hành** — chỉ sau backend 0.2). Bản đang cài/đã kiểm trên dev: **v0.3.1** (schema 1.2.0; IndexedDB v2) | Phase 6B WP1 + WP1.1 (sửa F-01…F-10 sau nghiệm thu Antigravity lần 1) — Knowledge 1.3 + nhật ký ôn (chờ Antigravity nghiệm thu lần 2). Phase 5 — auth/đồng ý/đồng bộ lô bền; v0.3.1 sửa QA-01 (date-time) + QA-02 (làm sạch chẩn đoán). Đồng bộ đầu-cuối bằng **dữ liệu tổng hợp** trên dev đã đạt (S1–S9, 2026-12-17); E7–E9 trên STUDY4 thật (1 bài luyện do Computer Use thao tác, không phải việc học thật) đạt trên dev |
| `central-db/` | ENGLISH OS Central Database **v0.3.1** trên nhánh `feature/phase6b-wp1-2` (12 migration; 0011 = Knowledge Bank v2 + `knowledge_review_log`, bản WP1.1 SHA-256 `ed5c1294…5bff` không đổi; 0012 = ổn định hoá WP1.2 `20261219000100_wp1_2_stabilization.sql` SHA-256 `13f3154c…a18f`, không thêm bảng; **chỉ test local**, chưa áp remote — chờ G1 = 0011 + 0012). Nhánh `feature/phase6c-wp6-session-summary`: **v0.3.3**, 14 migration (+0013 WP4 `e43551dd…bdcc`, +0014 SRS v2 `35bf7e93…c1b9`), G1 = 0011–0014, chỉ local. Nhánh `feature/phase6c-final-remediation`: **v0.3.6**, 17 migration, G1 = 0011–0017, chỉ local. Nhánh `feature/phase6b-wp1` (WP1.1) vẫn ở v0.3.0 / 11 migration. Dev `english-os-dev` đang ở **v0.2.0** (10 migration) | Phase 4 + migration tiến 0010 — đã áp lên dự án dev (Phase 5B, 2026-12-17) |
| `backend/` | ENGLISH OS backend **v0.1.0** — Edge Function `eos-api` + stack cục bộ (gateway, GoTrue, SMTP giả) | Phase 5 — đã deploy lên dự án dev `english-os-dev` (function v1, Phase 5B, 2026-12-17); đầu-cuối với dữ liệu tổng hợp đạt; chưa với dữ liệu thật |
| `frontend/`, `english-os-v3.7-connected-lac.html` | V3.7 Connected = V3.6 + trang kết nối (dựng bằng `node frontend/build-v37.mjs`) | Phase 5 |
| `english-os-v3.8-connected-lac.html`, `docs/phase6/wp8-demo/` | V3.8 Connected (WP8, nhánh `feature/phase6c-wp8-dashboard-v38`) = V3.6 + `connected.*` + `v38.*`, dashboard **chỉ đọc** (dựng bằng `node frontend/build-v38.mjs`; bản demo độc lập `--demo`, không gọi mạng) | Phase 6C WP8 — Development Complete (Local) — Independent QA Pending |
| `docs/phase5/` | Tài liệu Phase 5 (kiến trúc, API, xác thực, đồng bộ, bảo mật, test, checklist) | |

## Ranh giới phase
- Phase 2/2.1/3: extension thu thập dữ liệu học tập **cục bộ** (IndexedDB), không gửi ra ngoài.
- Phase 4: database trung tâm, RLS, hàm nhập/xoá/xuất, test — **không** có backend HTTP, **không** đồng bộ từ xa, **không** production.
- Phase 5: backend `eos-api` + auth OTP + đồng bộ — **đã cài đặt và test trên stack cục bộ**; dự án Supabase dev `english-os-dev` (eu-west-1)
  **đã** áp 10 migration; eos_api + 4 Edge Function secret do người dùng đặt; **đã** deploy `eos-api` v1 (smoke 5/5, CORS 3 origin). Đầu-cuối bằng dữ liệu tổng hợp đạt (đồng bộ, đọc V3.7, xoá toàn bộ); E7–E9 với 1 bài luyện STUDY4 thật do Computer Use thao tác đạt (đồng bộ, V3.7, thu hồi đồng ý); chưa cron. Mọi thao tác remote (migration, secret, deploy, cron) cần phê duyệt rõ ràng của người dùng.
- Phase 5B (nhánh `feature/phase5b-supabase-cloud`): công cụ `central-db/scripts/remote.mjs` (preflight/status/verify chỉ đọc; `apply` cần
  `--confirm <ref>` và phê duyệt); `backend/scripts/remote-deploy.mjs` (check/smoke chỉ đọc; `deploy --confirm <ref>` và `rollback --to 0.1.0 --confirm <ref>` cần phê duyệt; `rollback … --dry-run` chỉ cục bộ). Nhật ký: `docs/phase5/PHASE5B_CLOUD_INTEGRATION_REPORT.md`. PAT do proxy gắn, không có trong repo/env.
- Phase 6: 6A (discovery), WP0, WP-UX V2 đã được PO nghiệm thu. **6B WP1** (nhánh `feature/phase6b-wp1`): mô hình Knowledge 1.3, nhật ký ôn,
  migration 0011 — hoàn thành ở mức local. Antigravity nghiệm thu lần 1: PO **NO-GO** G1 tại `decfbc8`; **WP1.1** (`docs/phase6/WP1_1_REMEDIATION_REPORT.md`) sửa F-01…F-10 ở mức local, chờ Antigravity nghiệm thu lần 2. **WP1.2** (nhánh `feature/phase6b-wp1-2` từ `f64d572`; `docs/phase6/WP1_2_REMEDIATION_REPORT.md`) khắc phục 31/32 finding IDA Wave 1–2 + CODEX-QA-02…05 ở mức local (IDA-06-004 trì hoãn — cần phê duyệt cloud), migration tiến 0012 → DB 0.3.1; đã chuyển nghiệm thu độc lập Wave 3 (`docs/phase6/WP1_2_ACCEPTANCE_HANDOFF.md`). Áp 0011 + 0012 lên dev cần PO duyệt **G1** (`docs/phase6/WP1_G1_MIGRATION_PLAN.md`) và một PAT mới quyền tối thiểu, thời hạn ngắn, thu hồi sau G1.
  Thứ tự phát hành bắt buộc: DB 0.3 → backend 0.2 (WP4) → extension 0.4.0.
- **Phase 6B Integration** (nhánh `feature/phase6b-integration`, mã `f66781f`, ghi nhận Q1 `c598cb0`): WP2 + WP3 (Track A) + WP4 (Track B:
  backend 0.2.0, migration 0013 → DB 0.3.2) — PO chấp nhận ở trạng thái "Development Complete — Independent QA Pending"; QA độc lập
  (Codex, Antigravity) tạm hoãn. Q1: C-12 "tự xoá theo" (PO chấp nhận hệ quả; phục hồi bản sửa chưa đồng bộ = backlog BL-15). Q2: 0011/0012/0013
  cùng kế hoạch G1. G1/G2/G3/G4 **chưa** duyệt. Tài liệu: `docs/phase6/PHASE6B_*`.
- **Phase 6C WP5 — Smart Review Engine** (nhánh `feature/phase6c-wp5-smart-review` từ `c598cb0`; checkpoint mã `24061cf`): `shared/reviewEngine.js`,
  `background/reviewService.js`, tab "Ôn tập" `sidepanel/review.js`, sửa hội tụ `effectiveAt` trong `cloudSync` (WP5-F01). **Không** migration,
  **không** đổi backend (chỉ test EXT13), HTML V3.7 không đổi; extension vẫn 0.4.0 chưa phát hành. Trạng thái: **WP5 — Development Complete (Local)
  — Independent QA Pending**. Tài liệu: `docs/phase6/WP5_*.md`, ảnh `docs/phase6/wp5/`, demo `docs/phase6/wp5-demo/`. PO 2026-12-21: WP5-F07
  → `/progress`, `/due` chuyển WP8; WP5-F02 "Ôn sớm không giãn" → `docs/phase6/ADR-0007_EARLY_REVIEW_NO_EXTENSION.md` (PO duyệt phương án A
  2026-12-21 — xem mục SRS v2 bên dưới).
- **Phase 6C WP6 — Session Learning Summary** (nhánh `feature/phase6c-wp6-session-summary` từ `490d0b6`; checkpoint mã `d3d5c5e`):
  `shared/sessionSummary.js`, `background/summaryService.js`, `sidepanel/summary.js` (thẻ tổng kết + chấm trên tab "Hiện tại" + lịch sử),
  lọc ôn theo `sessionId`. Tổng kết **tính lại từ dữ liệu gốc** (không bản sao, không migration, không đổi DB/backend `src`/HTML/content script).
  Trạng thái: **WP6 — Development Complete (Local) — Independent QA Pending**. Tài liệu `docs/phase6/WP6_*.md`, ảnh `docs/phase6/wp6/`, demo + gói
  xem trước WP5+WP6 `docs/phase6/wp6-demo/`.
- **Phase 6C — SRS v2 (ADR-0007 phương án A, PO duyệt 2026-12-21) + WP6-F01…F04** (cùng nhánh WP6; `docs/phase6/PHASE6C_SRS_V2_REPORT.md`):
  `ReviewLog` `SRS_ALGORITHM_VERSION = 2` (lượt good/hard sớm hơn hạn quá 24 giờ không giãn lịch; giải thích trên tab Ôn tập) + migration
  tiến **0014** `20261221000200_srs_v2_early_review.sql` (SHA-256 `35bf7e93…09fc1b9`; DB **0.3.3**; `db_meta.srs_algorithm_version = 2`;
  chỉ thay thân `eos.srs_replay`) — **chỉ local**; 0011–0013 không sửa; schema client giữ 1.3.0; nhật ký ôn giữ nguyên. **G1 = 0011 + 0012 +
  0013 + 0014** (`docs/phase6/WP1_G1_MIGRATION_PLAN.md`) — phê duyệt của PO là phát triển 0014 ở local, **không** phải thực thi G1; không
  phát hành extension 0.4.0 khi remote chưa ở 14/0.3.3. WP6-F02: `TimeAccumulator.normalize` (khối time thiếu trường → null, không điền 0).
  WP6-F03: thẻ/lịch sử ghi giờ bắt đầu + kết thúc. Trạng thái: **Development Complete (Local) — Independent QA Pending**.
- **Phase 6C WP8 — Dashboard V3.8 Connected** (PO cho phép 2026-12-21; nhánh `feature/phase6c-wp8-dashboard-v38` từ `944fec8`):
  `GET /v1/knowledge/progress`, `GET /v1/knowledge/due` (chỉ đọc, `minDb` 0.3.3, **không migration**, dùng `eos.knowledge_srs_replay`);
  `english-os-v3.8-connected-lac.html` (Kho tri thức, Ôn tập, Tiến độ, Lịch sử học, Hôm nay — mỗi khối ghi nguồn: Dữ liệu thật / Chưa đủ dữ
  liệu / Concept / Dữ liệu minh hoạ; không %, không dự đoán TOEIC; web chỉ GET) + bản demo độc lập; IDA-07-001…004 FIXED_LOCAL trong lớp V3.8
  (V3.6 không sửa). Tài liệu `docs/phase6/WP8_*.md`, ảnh `docs/phase6/wp8/`. Trạng thái: **WP8 — Development Complete (Local) — Independent
  QA Pending**. **WP7 tạm hoãn** theo PO; không tự bắt đầu WP7, WP8c, WP9, WP10.
  PO 2026-12-21: chấp nhận WP8 ở trạng thái trên; WP8-F04 → backlog Phase 10 (BL-16, đo dữ liệu lớn trước phát hành, không migration tối
  ưu); IDA-07-003 FIXED_LOCAL chỉ trên V3.8, prototype WP-UX V2 giữ nguyên (thuật toán prototype không còn là nguồn sự thật SRS); WP8-F01 để QA
  kiểm thực tế. QA Antigravity WP8 (`antigravity/qa-wp8-dashboard-v38` @ `9750a12`): CONDITIONAL PASS, 5 finding WP8-QA-F01…F05 chưa sửa.
- **G1 Stabilization / 0015** (brief PO sau audit Antigravity `c8b4787`): PO chọn **bản Codex** làm nền; tích hợp với WP8 trên
  `feature/phase6c-integration-wp8-g1`. Rủi ro còn lại do Claude tự phát hiện (INT-G1-R01 xoá phiên ↔ event muộn split-brain, R02…R07) ghi ở
  phụ lục tái nghiệm thu — chờ Antigravity và PO. Gói G1 = 0011 + 0012 + 0013 + 0014 + 0015.
- **Phase 6C Final Stabilization** (PO giao 2026-12-22, nhánh `feature/phase6c-final-stabilization`): PO không chấp nhận G1 GO, yêu cầu sửa
  finding đã tái hiện trước tái nghiệm thu. 0016 (DB 0.3.5) sửa INT-G1-R01…R05, WP12-F01/F02; side panel WP6-F04/R06, CX-G1-01; V3.8
  WP8-QA-F01…F05, WP8-F01. Regression local 1115/1115. Gói G1 lúc đó = 0011…0016. Không bắt đầu WP8c, WP9, WP10, Phase 08.
- **Phase 6C Final Remediation** (PO giao 2026-12-22): Codex FAIL, Antigravity G1 Local GO cho 0011–0016; PO giữ G1 Remote NO-GO và yêu cầu 0017.
  Quy tắc khoá khi nạp: mỗi hàm nạp lấy khoá advisory theo (người dùng, loại) TRƯỚC `begin_sync_batch`; hàm nạp mới phải theo cùng thứ tự.
  Quy tắc side panel: nội dung chưa lưu phải nằm trong `S` (hoặc `sticky()`), không chỉ trong ô nhập — mọi `load()` nền đều vẽ lại; bản nháp
  gắn tài khoản xoá trong `syncAccount()`.
- Không bao giờ nói/viết rằng đồng bộ từ xa đã hoạt động.

## Kiến trúc database (tóm tắt — chi tiết `central-db/docs/DATABASE_ARCHITECTURE.md`)
- Schema `eos`, không mở qua PostgREST. RLS trên mọi bảng; `authenticated` chỉ SELECT dòng `user_id = auth.uid()`; **mọi ghi** qua hàm
  `SECURITY DEFINER` có `set search_path = ''` và tên đầy đủ schema; `anon` không có quyền gì.
- Danh tính = `auth.uid()` (Supabase Auth). **Không bao giờ** tin `user_id` trong payload client; không dùng định danh tài khoản STUDY4 làm định danh người dùng.
- Event chỉ-thêm, idempotency ở DB `(user_id, event_id)`; trùng → `duplicate`; cùng id khác nội dung → `event_conflict` (không ghi đè).
- Ack chỉ được tạo **sau khi giao dịch commit**.
- Unknown giữ `NULL`, không bao giờ thành 0. Không lưu điểm quy đổi chưa xác minh.

## Quyền sở hữu dữ liệu và quyền riêng tư
- Mặc định **không** cấp đồng ý; đồng bộ hoạt động và đồng bộ kiến thức là hai đồng ý riêng; sổ đồng ý chỉ-thêm.
- Không thu thập cookie, token, mật khẩu, email, userId STUDY4, nội dung phím gõ, hidden input nhạy cảm; không gọi API riêng tư của STUDY4.
- Xoá dữ liệu cục bộ **không** tự xoá dữ liệu máy chủ; dữ liệu đã xoá **không** tự khôi phục.
- Test chỉ dùng **dữ liệu tổng hợp**. Không xử lý dữ liệu học tập thật trong test tự động.

## Quy tắc migration
- Migration ở `central-db/supabase/migrations/`, tên `YYYYMMDDHHMMSS_<mô_tả>.sql`, mỗi file một giao dịch.
- **Không sửa migration đã áp dụng** (runner kiểm checksum) — luôn viết migration tiến mới.
- Không giải quyết sự cố migration bằng cách reset database có dữ liệu. `reset` chỉ dành cho database test `eos_*`.
- Mỗi bảng mới: bật RLS, policy SELECT theo chủ sở hữu, không grant ghi trực tiếp, cập nhật test nhóm A/B và tài liệu catalog
  (`node scripts/gen-contract-mapping.mjs`, `npm run schema:export`).

## Bí mật và GitHub
- Không commit `.env`, khoá service-role, mật khẩu thật, access token, dump database hay bản xuất dữ liệu cá nhân.
- Không đưa khoá service-role vào extension/trình duyệt.
- Không tạo dự án Supabase production, không deploy, không dùng hạ tầng trả phí khi chưa có phê duyệt rõ ràng của người dùng.
- Làm việc trên nhánh tính năng; PR xếp chồng theo phase (`claude/zen-darwin-ww7sa7` ← `feature/phase3-integration` ← `feature/phase4-central-database` ← `feature/phase5-backend-sync`).
- **Không tự merge** PR nào vào `main` hoặc nhánh khác; không force push. Merge PR xếp chồng bằng merge commit (squash PR #1 gây xung đột).

## Kiểm thử
- Extension: `cd lac-copilot && env -u AXE_CORE npm test` (nhánh final-remediation: 480 = 358 unit + 32 DOM + 90 E2E; nhánh final-stabilization: 472 = 358 unit + 32 DOM + 82 E2E Playwright; nhánh tích hợp WP8 + G1: 464 = 358 + 29 + 77; axe-core là devDependency, thiếu → E2E thất bại, không skip; E2E sinh lại ảnh trong `docs/screenshots` — khôi phục bằng `git checkout` nếu không chủ ý cập nhật; ảnh WP5 ghi vào `docs/phase6/wp5/`, WP6 vào `docs/phase6/wp6/`).
- Database: cần container `supabase/postgres:17.12.0.006` ở 127.0.0.1:54322 → `cd central-db && npm ci && npm test` (nhánh g1-readiness-preparation: 433 pgTAP + 122 Node = 555, gồm `g1_package` 4; nếu vừa chạy `backend/scripts/stack.mjs up` trên cùng container thì 5 test báo lỗi giả vì `eos_api` đang LOGIN → `alter role eos_api nologin` rồi chạy lại; nhánh final-remediation, 17 migration: 433 pgTAP + 118 Node; chạy một file Node riêng thì phải `node scripts/db.mjs reset` trước; nhánh final-stabilization, 16 migration: 427 pgTAP + 108 Node — cần cluster sạch và `eos_api` NOLOGIN; nhánh tích hợp WP8 + G1, 15 migration: 405 pgTAP + 89 Node; nhánh WP6 sau SRS v2, 14 migration: 405 pgTAP + 86 Node; test Node tự tạo DB `eos_*` riêng; có thể chạy container riêng qua `EOS_DOCKER_CONTAINER`, `EOS_DB_ADMIN_URL`, `EOS_DB_URL`).
- Backend: `cd backend && npm ci && node scripts/stack.mjs up && npm test` (nhánh g1-readiness-preparation: 113 = 105 + `rollback` 8; nhánh final-remediation: 105; nhánh final-stabilization: 101; nhánh WP8: 97 = 83 + `wp8` 7 + `frontend-v38` 7; nhánh WP6: 83, gồm EXT/FE chạy mã extension thật + Chromium và TLS1–3 cần image `postgres:17-alpine`) và `npm run edge:smoke` (7).
- Trang V3.7: sửa `frontend/src/*` rồi `node frontend/build-v37.mjs`; FE1 kiểm V3.7 khớp bản dựng và đảo ngược đúng từng byte V3.6.
- Trang V4.0: sửa `frontend/src/{practice-core,v40}.js`, `v40.css` rồi `node frontend/build-v40.mjs && node frontend/build-v40.mjs --demo && node tools/package-mvp.mjs` (gói phải dựng lại, FE10-11 so mã băm); test MC + FE10. Không dùng giọng đọc `localService=false`.
- Trang V3.9: sửa `frontend/src/{daily-core,v39,v39-demo}.js`, `v39.css` rồi `node frontend/build-v39.mjs && node frontend/build-v39.mjs --demo`; test DC + FE9 (không cần database). Không dùng `addInitScript` chạm localStorage với trang `file://` có tải lại (WP2-T01).
- Trang V3.8: sửa `frontend/src/v38*.{js,css}` rồi `node frontend/build-v38.mjs && node frontend/build-v38.mjs --demo`; FE8-1 kiểm V3.8 + demo khớp bản dựng, đảo ngược đúng từng byte V3.6, V3.7 không đổi. FE8 sinh lại ảnh `docs/phase6/wp8/`.
- Không xoá test có ý nghĩa; không đếm test bị skip là pass; runner phải thất bại khi có test thất bại.

## Trung thực khi báo cáo
- **Không bịa** kết quả test, số đo hiệu năng, triển khai hay thao tác GitHub. Ghi rõ: đã chạy thật / chỉ kiểm tra tĩnh / chưa kiểm thử / chờ phê duyệt.
- Không tuyên bố đã kiểm thử trên STUDY4 khi chỉ chạy fixture/mock. Không tuyên bố sẵn sàng production.
