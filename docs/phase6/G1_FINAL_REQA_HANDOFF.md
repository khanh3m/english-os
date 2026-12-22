# G1 Final Re-QA Handoff — Antigravity (Independent Deep Audit)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.
>
> **Đính chính:** nhận định "thứ tự khoá cố định → không deadlock" chỉ đúng cho xoá ↔ nạp. Nạp ↔ nạp có deadlock (G1-FINAL-F01), sửa bằng 0017.

> **Không triển khai. Không Supabase remote, không PAT, không secrets thật, không dữ liệu STUDY4.** G1 giữ **NO-GO** cho tới khi PO
> quyết định sau tái nghiệm thu. Bàn giao này do Main Developer (Claude Code) viết; trạng thái `FIXED_LOCAL` là tự đánh giá, **không**
> phải kết luận nghiệm thu. Nhánh Codex/Antigravity chỉ được đọc, không sửa.

## 1. Đối tượng tái nghiệm thu

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-final-stabilization` (từ `b433212`, mã nền Codex `914e748`) |
| Commit | A `1a2f27e` (0016) · B `52c7808` (side panel) · C `33c5efc` (V3.8 + backend F04) · D `39a085c` (tab Ôn tập, OPS4) · tài liệu: HEAD nhánh |
| Gói G1 đề xuất | **0011 … 0016**, DB **0.3.5** — `WP1_G1_MIGRATION_PLAN.md` §R (SHA, runbook, dừng giữa chừng 14/15) |
| 0015 | Bản Codex (PO chọn), **không đổi**: `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` |
| 0016 | `central-db/supabase/migrations/20261222000200_final_stabilization.sql` — `051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc` |
| Ma trận finding | `PHASE6C_FINAL_FINDING_CLOSURE_MATRIX.md` |
| Báo cáo | `PHASE6C_FINAL_STABILIZATION_REPORT.md`, `PHASE6C_FINAL_STABILIZATION_TEST_REPORT.md` |

0016 chỉ `create or replace` 7 hàm (cùng chữ ký, chủ sở hữu, ACL, `search_path = ''`) và cập nhật `db_meta.db_version`; không bảng, cột,
RLS, grant mới. Không sửa 0001–0015.

## 2. Đề nghị kiểm (theo thứ tự ưu tiên)

1. **INT-G1-R01** — thiết kế khoá `eos:user_data:<uid>` (chia sẻ ở `begin_sync_batch`, độc quyền ở 4 hàm xoá; thứ tự khoá toàn cục ghi ở
   đầu 0016). Kiểm độc lập: không còn đường nạp nào bỏ qua `begin_sync_batch`; không có chu trình khoá (deadlock) với khoá chi tiết của
   0011/0012/0015; xoá tài khoản lấy khoá trước `for update` trên `profiles`.
2. **INT-G1-R04** — có chấp nhận chặn mức cô lập khác READ COMMITTED (`eos:isolation_unsupported`, 0A000) không. Lập luận ở ma trận §1
   là **phân tích**, chưa dựng ca split-brain dưới REPEATABLE READ — đề nghị QA xác nhận hoặc bác.
3. **INT-G1-R03** — `srs_replay` báo `eos:review_conflict` khi cùng `reviewId` khác nội dung; `effectiveAt/clockSkew` không tính là nội dung
   (hội tụ như JS `ReviewLog.replay`). Kiểm parity JS/SQL (`central-db/tests/node/srs_v2.test.js`, FS-11 — 40 hoán vị).
4. **R02, R05, WP12-F01, WP12-F02** — xem ma trận.
5. **Diễn tập gói** 10 → 16 có dữ liệu, dừng ở mỗi trạng thái; sao lưu/khôi phục + áp gói trên bản khôi phục; tương thích backend 0.1/0.2
   với DB 14/15/16; extension 0.3.1/0.4.0.
6. **Side panel** WP6-F04 / CX-G1-01 / FS-RV-01 (tab Ôn tập) — chạy lặp, không chỉ một lần.

## 3. Thiết lập (clone tạm, Postgres local riêng)

- Node 22+, Docker. DB test: container `supabase/postgres:17.12.0.006`. Mọi URL DB trỏ loopback.
- **Không** chạy probe diễn tập (dùng vai trò LOGIN cấp cluster) song song với bộ DB trên cùng cluster. Sau probe diễn tập, kiểm
  `select rolcanlogin from pg_roles where rolname='eos_api'` = `f` trước khi chạy pgTAP (060 #2 và Q2-2 giả định pre-5b NOLOGIN) — đây là
  nguyên nhân sai lệch lần chạy 1 của chính bàn giao này (`fs-evidence/regression-run1-db-eos_api-login.txt`).
- pgTAP cần DB sạch: `node scripts/db.mjs reset` trước `npm test` (090 #35 đếm toàn cục).

```bash
git fetch origin feature/phase6c-final-stabilization && git checkout FETCH_HEAD
sha256sum -c docs/phase6/fs-evidence/checksums.sha256
for d in central-db lac-copilot backend; do (cd "$d" && npm ci); done
(cd central-db && node scripts/db.mjs reset && npm test)
(cd lac-copilot && npm test)
(cd backend && node scripts/stack.mjs up && npm test && npm run edge:smoke)
```

Biến môi trường dùng khi DB test ở cổng khác (ví dụ container riêng 54332):
`EOS_DOCKER_CONTAINER=<tên> EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:54332/postgres EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:54332/eos_test`.
Backend: nếu `eos-gotrue` dựng từ worktree khác, dùng `node scripts/stack.mjs up --recreate` (khoá ký ES256 phải khớp).

## 4. Probe gốc của Antigravity (`c8b4787`) trên gói 16

```bash
git archive c8b4787 scripts/g1-audit | tar -x
git apply --check --unidiff-zero docs/phase6/fs-evidence/antigravity-0016.patch
git apply --unidiff-zero docs/phase6/fs-evidence/antigravity-0016.patch
node scripts/g1-audit/g1-migration-probes.mjs
node scripts/g1-audit/g1-srs-v2-adversarial.mjs
node scripts/g1-audit/g1-rehearsal-compat-probes.mjs
rm -rf scripts/g1-audit docs/g1-audit
```

Patch **chỉ** đổi hằng số theo gói 16 (16 migration, `0.3.5`, thêm SHA 0015, `applied` 3 trong SRS-06, dùng tài khoản B cho bước ≥ 15 vì
giới hạn 5 yêu cầu privacy/giờ/người dùng, G1M-04 kiểm "bị chặn bởi khoá + `deleted_on_server`" thay vì "mục mới sống sót"). Đề nghị
QA đọc diff trước khi áp. Kết quả của Claude: `fs-evidence/after-ag-*.txt`, `probe-*.json` (tất cả PASS). Nhãn trong probe vẫn in
"0.3.4/15" (chuỗi cố định của probe gốc).

## 5. Probe trước/sau của Claude

| Probe | Trước (`b433212` / `914e748`) | Sau |
|---|---|---|
| Xoá phiên ↔ event muộn (`g1-0015-evidence/claude-comparison/probe-session-late-event.test.js`) | `blockedBeforeCommit:false, acked:1, orphanEventsAfter:1` | `true`, `deleted_on_server`, `0` (`fs-evidence/after-late-event.txt`) |
| `g1_stabilization.probe.js` (14 ca, ứng viên tham chiếu) | 9/14 (`…on-integration.log.txt`) | 13/14 — ca còn lại là hằng số `0.3.4` cố định trong probe (`fs-evidence/after-g1s.txt`) |
| FS-0 … FS-18 (`central-db/tests/node/final_stabilization.test.js`) | — (viết mới) | 19/19 trong bộ DB |

## 6. Giới hạn đã biết
- Chỉ dữ liệu tổng hợp, chỉ local. Không đo trên Supabase dev (DB 0.2.0). Đồng bộ từ xa cho người dùng thật chưa hoạt động.
- Đồng thời kiểm bằng nhiều vòng có kiểm soát (2 thiết bị / bão 5–6 thiết bị, 10–12 vòng, cả hai thứ tự) — không phải kiểm hình thức.
- Kho / Dữ liệu / Cài đặt của side panel cùng mẫu vẽ lại như WP6-F04 nhưng chưa có ca tái hiện.

Kết quả QA ghi trên nhánh của Antigravity; Main Developer không đổi trạng thái QA.
