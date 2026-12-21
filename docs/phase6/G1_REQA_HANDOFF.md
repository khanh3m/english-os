# G1 Stabilization — Bàn giao tái nghiệm thu cho Antigravity (migration 0015)

> **Đã thay thế (2026-12-21):** PO chọn migration 0015 **bản Codex** làm nền cho gói G1. Nhánh này chỉ còn là **tham chiếu** —
> không áp, không tích hợp, không chuyển tái nghiệm thu. Checkpoint hiện hành: `feature/phase6c-integration-wp8-g1`
> (`docs/phase6/PHASE6C_INTEGRATION_WP8_G1_REPORT.md`).


> Gói này do nhóm phát triển chuẩn bị. **Chưa** được nghiệm thu độc lập; không tự đánh dấu đã nghiệm thu. Chờ PO chuyển cho Antigravity.
> Phạm vi: chỉ local, dữ liệu tổng hợp. Không có bước nào cần Supabase remote, PAT, deploy hay secret.

## 1. Định danh gói

| Mục | Giá trị |
|---|---|
| Repo | `khanh3m/english-os` |
| Nhánh | `feature/g1-stabilization-0015` (từ `944fec85b5c3b92f0b974023a5052295ce757bf5`) — commit mã + test: `a4f317043510e97266bf6252122d04d36694a904` (xem `G1_STABILIZATION_TEST_REPORT.md` §0) |
| Migration mới | `central-db/supabase/migrations/20261221000300_g1_stabilization.sql` — SHA-256 `4841e63df0056437dfaf6f6dbdceee530cadcf221cffc3bda8085bafbee260d5` |
| Gói G1 đề xuất | 0011 `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` · 0012 `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` · 0013 `e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc` · 0014 `35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9` · 0015 `4841e63df0056437dfaf6f6dbdceee530cadcf221cffc3bda8085bafbee260d5` |
| DB sau gói | `db_version` 0.3.4, `srs_algorithm_version` 2, 21 bảng, 15 view, 115 hàm (`central-db/schema/eos_schema.json`) |
| Baseline | V3.6 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`, V3.7 `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5` |

## 2. Thay đổi cần soát (diff so với `944fec8`)

| Vùng | File |
|---|---|
| DB | `20261221000300_g1_stabilization.sql` (mới); `scripts/remote.mjs`; `scripts/g1-restore-rehearsal.mjs`; `package.json`/`package-lock.json`; `CHANGELOG.md`; `schema/eos_schema.{sql,json}` (sinh lại) |
| DB test | mới: `supabase/tests/120_g1_stabilization.test.sql` (16), `tests/node/g1_stabilization.test.js` (14); cập nhật số migration/phiên bản (thêm ca chặn, không nới): `010_schema`, `110_srs_v2`, `phase6b_q2`, `knowledge_v2`, `remote_apply`, `srs_v2` (thêm khối 14 → 15: md5 nhật ký ôn/kho, ACL, SRS không đổi), `wp1_1_probes` (PROBE-A 10 → 15; PROBE-H thêm ca 14/0.3.3 hợp lệ, 15/0.3.3 lệch, 16 lạ, thiếu/sai `srs_algorithm_version`) |
| Backend | `_shared/eos/routes.js` (`capabilities.srsAlgorithmVersion`), `_shared/eos/errors.js` (55P03 → 503), `scripts/remote-deploy.mjs`; test `wp1_2_ops` (OPS4, OPS5b, OPS5c), `wp4` (W0, W1, W5) |
| Extension | `extension/src/sidepanel/ui.js` (`patchChildren`, `sameTree`), `sidepanel.js` (`renderNow`); test `tests/e2e/wp6Summary.e2e.test.js` (+WP6-E10b), `tests/dom/patchChildren.test.js` (mới); `CHANGELOG.md` |
| Tài liệu | `docs/phase6/G1_STABILIZATION_REPORT.md`, `G1_STABILIZATION_TEST_REPORT.md`, `G1_FINDING_CLOSURE_MATRIX.md`, `G1_REQA_HANDOFF.md`, `WP1_G1_MIGRATION_PLAN.md`, `docs/phase5/API_REFERENCE.md`, `central-db/docs/DATABASE_ARCHITECTURE.md` §12, `CLAUDE.md`; bằng chứng `docs/phase6/g1-stabilization/evidence/` |

## 3. Cách chạy lại

Container: `supabase/postgres:17.12.0.006` (cổng 54322 hoặc tuỳ chọn), `postgres:17-alpine` cho TLS backend.

```bash
cd central-db && npm ci && npm test
```

```bash
cd lac-copilot && npm ci && npm test
```

```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```

Probe gốc của Antigravity (script trên nhánh `antigravity/g1-migration-readiness-audit`, chép vào `scripts/g1-audit/` của cây cần kiểm):

```bash
node scripts/g1-audit/g1-migration-probes.mjs
```

```bash
node scripts/g1-audit/g1-srs-v2-adversarial.mjs
```

```bash
node scripts/g1-audit/g1-rehearsal-compat-probes.mjs
```

Lưu ý khi chạy:
1. `g1-rehearsal-compat-probes.mjs` (dòng 116) đặt `ALTER ROLE eos_api WITH LOGIN PASSWORD …` ở mức **cluster** và không hoàn nguyên. Chạy
   `npm test` của `central-db` trên cùng container ngay sau đó sẽ làm 5 test "eos_api NOLOGIN" thất bại (pgTAP `060` #2, Node Q2-2, Q2-4,
   Q2-4b, PROBE-H). Hoàn nguyên trước khi chạy regression:
   ```bash
   docker exec <container> psql -U postgres -c "ALTER ROLE eos_api WITH NOLOGIN PASSWORD NULL"
   ```
2. Ba script gốc cố định số migration/phiên bản của trạng thái 14/0.3.3 (G1M-01 `=== 14`, SRS-06 `applied === 1`, REH-03 `resumedCount === 2`
   và `0.3.3`, COMPAT-03 `FULL_DB_VERSION === '0.3.3'`). Trên cây 15 migration các kiểm này **thất bại theo cấu trúc** dù mọi kiểm nội dung đạt.
   Bản điều chỉnh tối thiểu dùng để đối chứng ở `docs/phase6/g1-stabilization/evidence/probe-adaptations/*.patch` (chỉ đổi các hằng đó, và thêm
   biến thể G1M-04 kịch bản A không có `lock_timeout` bật bằng `G1_ADAPT_NO_LOCK_TIMEOUT=1`). Đề nghị Antigravity tự quyết cách cập nhật probe.
3. Test DB tạo DB riêng `eos_*`; pgTAP chạy trước Node (`npm test`). Chạy pgTAP **sau** Node trên cùng `eos_test` có thể làm `090` #35 thất bại
   (đếm toàn cục `privacy_requests` có `user_id` null) — có sẵn từ trước, không thuộc quy trình chuẩn.

## 4. Điểm đề nghị tập trung kiểm

1. **G1-F-01**: tuần tự hoá bằng khoá advisory theo người dùng — có đường nạp/xoá nào **không** đi qua `begin_sync_batch` hoặc 4 hàm xoá không?
   (Danh sách hàm ghi: `central-db/docs/DATABASE_ARCHITECTURE.md`; G1S-0 kiểm chữ ký/quyền.) Thứ tự khoá có chu trình nào không? Hành vi ở
   READ COMMITTED khi chờ khoá; từ chối `0A000` ở REPEATABLE READ/SERIALIZABLE.
2. Kịch bản A của G1M-04 (`55P03` khi đặt `lock_timeout`) — chúng tôi coi là đúng thiết kế (rollback toàn bộ, nhất quán, backend 0.2 trả 503).
   Nếu Antigravity muốn hành vi khác (ví dụ chờ vô hạn hoặc xoá không chờ lô chưa commit), cần quyết định của PO vì đụng Q1.
3. **G1-F-02**: `ensure_profile` trong 3 hàm xoá — không nới RLS/FK (G1S-10 kiểm).
4. **G1-F-03**: `eos:review_conflict` khi cùng `reviewId` khác nội dung; trùng y hệt → áp một lần; `effectiveAt` hội tụ; nhất quán với JS.
5. **WP6-F04**: E2E WP6-E10 lặp nhiều lần; WP6-E10b; kiểm thực tế side panel (bấm nút trong lúc có `STATE_CHANGED`).
6. Diễn tập 10 → 15 có dữ liệu, sao lưu/khôi phục, lỗi giữa chừng (REH-01…03, `g1_restore_rehearsal.test.js`, `phase6b_q2` Q2-2).
7. Tương thích extension 0.3.1/0.4.0 × backend 0.1/0.2 × DB 0.3.4 (COMPAT-01/02, test backend EXT/FE).

## 5. Ngoài phạm vi

G1/G2/G3 trên Supabase; deploy `eos-api`; cron; secret; phát hành extension; dữ liệu học thật; WP8c/WP9/WP10. IDA-06-004 vẫn trì hoãn.
