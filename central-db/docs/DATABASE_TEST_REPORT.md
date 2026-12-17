# DATABASE TEST REPORT — ENGLISH OS Central Database v0.1.0

> Báo cáo phân biệt rõ: **Đã chạy thật (executed)** — có log, số pass/fail; **Chỉ kiểm tra tĩnh (static)** — đọc/rà soát, không thực thi;
> **Chưa kiểm thử (not tested)**. Không có test nào bị bỏ qua (skip) hay bị đếm là pass khi không chạy. Mọi dữ liệu test là **tổng hợp**.

## 1. Môi trường chạy
| Mục | Giá trị |
|---|---|
| DB | `supabase/postgres:17.12.0.006` (PostgreSQL 17.12) trong Docker, cổng 127.0.0.1:54322 |
| pgTAP | 1.3.3 (schema `extensions`) |
| Node | v22.23.5, `node --test`, `pg` 8.23.1 |
| DB test | `eos_test` — **tạo lại từ đầu mỗi lần chạy**, áp đủ 9 migration, chỉ dữ liệu tổng hợp |
| Lệnh | `npm test` (= `node scripts/db.mjs test-all`: reset → migrate → pgTAP → Node) |
| Ngày chạy cuối | 2026-12-17, sau commit `c1cdebe` (gồm đổi SQLSTATE EOS10) |

**Lưu ý trung thực:** `supabase start` (đủ stack GoTrue/PostgREST/Studio) **không chạy được** trong môi trường này vì không kéo được các image phụ.
Vì vậy DB chạy bằng đúng image Postgres của Supabase + một shim (`scripts/supabase-compat-shim.sql`) tạo các vai trò `anon/authenticated/service_role`,
schema `auth`, `auth.users`, `auth.uid()` — chỉ khi chúng chưa tồn tại (image Supabase đã có sẵn phần lớn). JWT được mô phỏng bằng
`set_config('request.jwt.claims', …)` + `set role authenticated`, đúng cơ chế `auth.uid()` đọc. **PostgREST/GoTrue thật chưa được kiểm thử.**

## 2. Kết quả lần chạy cuối (executed)

| Bộ | File | Plan | Pass | Fail | Skip |
|---|---|---|---|---|---|
| pgTAP A — Schema | `supabase/tests/010_schema.test.sql` | 30 | 30 | 0 | 0 |
| pgTAP B — Quyền sở hữu & bảo mật (RLS) | `020_rls_ownership.test.sql` | 42 | 42 | 0 | 0 |
| pgTAP E — Dữ liệu học tập | `030_learning_data.test.sql` | 32 | 32 | 0 | 0 |
| pgTAP F — Thống kê thời gian | `040_time_analytics.test.sql` | 26 | 26 | 0 | 0 |
| pgTAP G — Quyền riêng tư, đồng ý, xoá | `050_privacy_deletion.test.sql` | 30 | 30 | 0 | 0 |
| **Tổng pgTAP** | 5 file | **160** | **160** | **0** | **0** |
| Node I — Hợp đồng dữ liệu & tương thích | `tests/node/contract.test.js` | 11 | 11 | 0 | 0 |
| Node C, D — Idempotency, thứ tự, đồng thời, giới hạn | `tests/node/idempotency.test.js` | 12 | 12 | 0 | 0 |
| Node H — Migration, khôi phục, sao lưu | `tests/node/migration_recovery.test.js` | 7 | 7 | 0 | 0 |
| **Tổng Node** | 3 file | **30** | **30** | **0** | **0** |
| **Tổng cộng** | | **190** | **190** | **0** | **0** |

Thời gian: toàn bộ `npm test` ≈ 7.8 s (gồm tạo lại DB). Runner đã được kiểm chứng **phát hiện thất bại**: một assert cố ý sai làm `npm test`
thoát mã 1 (thử rồi gỡ bỏ trước khi commit). Runner pgTAP coi file là thất bại nếu psql lỗi, có `not ok`, số `ok` ≠ plan hoặc plan = 0; dòng `# SKIP` được đếm riêng, không tính là pass.

### Nhóm J — Hiệu năng (executed, không phải test pass/fail)
`scripts/perf.mjs` nạp 1k/10k/100k event và chạy EXPLAIN ANALYZE; kết quả ở DATABASE_PERFORMANCE_REPORT.md. Không có ngưỡng pass/fail.

## 3. Nội dung kiểm thử theo nhóm

**A — Schema (30):** đủ 18 bảng; `db_version`/`client_schema_max_known`; RLS bật trên mọi bảng; mọi view `security_invoker`; mọi hàm SECURITY DEFINER
có `search_path=''`; `anon`/PUBLIC không có quyền hàm/bảng/USAGE schema; `authenticated` không INSERT/DELETE/TRUNCATE và chỉ UPDATE cột hồ sơ an toàn;
không có cột `timestamp` không múi giờ; mọi cột JSONB có CHECK; khoá chính theo chủ sở hữu; testId/resultId là chuỗi; hồ sơ không có email; không lưu
tabIds/tabId; thiết bị không có fingerprint; ràng buộc một kết quả ↔ một phiên hoàn thành; event gắn thiết bị cùng chủ; `idempotency_key = event_id`;
ngày không tồn tại (QA-01, 2026-02-30) bị từ chối.

**B — RLS (42):** User A chỉ thấy dòng của A trên mọi bảng/view; User B không thấy/không sửa/không xoá được dữ liệu A (kể cả khi đoán đúng khoá);
`user_id` trong payload client bị bỏ qua (ghi theo `auth.uid()`); `authenticated` không INSERT/UPDATE/DELETE trực tiếp; `anon` bị từ chối mọi thao tác;
`service_role` đọc được để bảo trì; thiết bị của B không dùng được cho A; view tổng hợp không rò dữ liệu chéo.

**C — Idempotency (9):** phát lại lô; `batch_id_conflict`; event trùng ở lô khác → duplicate; cùng eventId khác nội dung → `event_conflict`,
bản cũ giữ nguyên; **đồng thời** 2 kết nối cùng event → 1 dòng; 3 kết nối cùng batchId → 1 lần xử lý; **ack chỉ sau COMMIT** (rollback không để lại
event/biên nhận); kết quả từng phần; cờ testData một chiều.

**D — Thứ tự & giới hạn (3):** event lệch thứ tự/đến muộn; nhiều thiết bị trùng `globalSeq`; lô 51 mục hoặc > 1 MiB bị từ chối nguyên lô.

**E — Dữ liệu học tập (32):** provenance kết quả; giá trị không biết giữ NULL (không thành 0); `scaledScore` bị từ chối; một phiên COMPLETED/
một kết quả; nhập tay không có resultId; testData chỉ cho 39997781; nguồn kiến thức chỉ `user`; trùng kiến thức (≥1.2.0); thẻ; ghi chú (chỉ siêu dữ liệu
từ event); câu cần ôn; quy tắc xung đột ảnh chụp (accepted/unchanged/stale/revision_required/revision_conflict/status_regression/deleted_on_server).

**F — Thời gian (26):** hợp khoảng giữa tab/thiết bị/phiên (không cộng dồn); cắt nửa đêm theo múi giờ hồ sơ; đổi múi giờ; ước tính ≠ đo; khoảng
xấp xỉ; loại testData; mẫu số rõ ràng; NULL không thành 0; kiểu trả `bigint`.

**G — Quyền riêng tư (30):** không tự cấp đồng ý; đồng ý đồng bộ hoạt động ≠ đồng bộ kiến thức; sổ đồng ý chỉ-thêm (UPDATE/DELETE bị chặn);
thu hồi có hiệu lực ngay cả trong cùng giao dịch; xoá chọn lọc + bia mộ chặn bản gửi muộn; xoá toàn bộ + `data_generation` + `resync_required` (EOS10)
+ acknowledge; thu hồi thiết bị; xoá tài khoản (cần cụm xác nhận); xuất dữ liệu chỉ của mình.

**H — Migration & sao lưu (7):** áp mới; chạy lặp lại không đổi; nâng cấp từng phần có dữ liệu; migration lỗi rollback hoàn toàn và sửa bằng migration
tiến; runner từ chối migration đã áp bị sửa (checksum); backup → restore vào **DB mới** → số dòng/checksum/RLS/policy/quyền khớp; rào chắn từ chối
restore đè lên DB đã tồn tại hoặc tên không phải `eos_*`.

**I — Hợp đồng (11):** nhập bản xuất 1.0.0, 1.1.0, 1.2.0 (bản 1.2.0 sinh bằng chính mã extension v0.2.0) không mục nào bị từ chối, số lượng khớp;
trường loại trừ có chủ đích không được lưu; 1.3.0 giả định: trường lạ an toàn bỏ qua + báo tên, trường lạ nhạy cảm bị từ chối; 1.2.0 có trường lạ →
`unknown_field`; 2.0.0 bị từ chối; khoá nhạy cảm lồng sâu, payload quá sâu/lớn bị từ chối.

## 4. Lỗi do test tìm ra (đã sửa, có test hồi quy)
| Mã | Phát hiện bởi | Lỗi | Sửa |
|---|---|---|---|
| BUG-1 | smoke + A | `ALTER DEFAULT PRIVILEGES IN SCHEMA` không thu hồi được EXECUTE mặc định của PUBLIC → `anon` gọi được mọi hàm | REVOKE/GRANT tường minh; `revoke execute on all functions … from public, anon` cuối 0900; test A kiểm tra |
| BUG-2 | E | regex `sync_receipts.reason` chỉ chữ thường → `invalid_field:errorCategory` làm hỏng **cả lô** | cho phép A–Z |
| BUG-3 | F | tổng trong view trả `numeric` | ép `::bigint` |
| BUG-4 | G | cấp rồi thu hồi đồng ý trong cùng giao dịch → "bản mới nhất" không xác định → sau thu hồi vẫn đồng bộ được | `record_seq` identity + `recorded_at clock_timestamp()`, sắp xếp `effective_at, record_seq` |
| BUG-5 | smoke | `retryable` NULL trong phản hồi ảnh chụp | `coalesce` |
| ORDER-1 | I | thiếu `eventId` bị báo `idempotency_key_mismatch` | kiểm `eventId` trước |
| PERF-1 | J | view thời gian theo ngày 143.9 ms ở 100k | CTE materialized + join → 43.2 ms |
| PKG-1 | kiểm chứng gói zip (chạy test từ bản giải nén) | 2 test nhóm I đọc fixture từ `../lac-copilot` → gói tách rời fail 2/30 | đưa bản sao fixture vào `tests/fixtures/extension/`; trong repo đầy đủ, loader kiểm tra bản sao giống byte-cho-byte bản gốc (đã thử làm lệch → test lỗi đúng) |
| CODE-1 | rà soát hợp đồng | `resync_required` dùng SQLSTATE 40P02 (lớp 40 = transaction rollback, client/driver thường tự retry → có thể retry nhầm) | SQLSTATE riêng `EOS10`; test G cập nhật |

Lỗi nằm trong chính test (đã sửa, không làm yếu assert): đếm sai plan; kỳ vọng số lô của user B; insert thiết bị thiếu `extension_version`;
`navType` hợp lệ trong payload event bị hiểu nhầm là trường loại trừ.

## 5. Kiểm thử tính di động — PostgreSQL 16.15 thuần (executed, một lần)
PostgreSQL 16.15 cài trên host (không phải Supabase), DB tạm ở `/var/tmp` (đã dừng, xoá). Kết quả: shim + 9 migration áp thành công;
Node `contract` + `idempotency` **23/23 pass**. pgTAP **không chạy** trên PG16 (không cài extension) → nhóm A/B/E/F/G **chưa kiểm** trên PG16.
`migration_recovery` không chạy ở PG16 (backup dùng `docker exec` vào container PG17).

## 6. Hồi quy extension lac-copilot v0.2.0 (executed)
Thư mục `lac-copilot/` không bị sửa ở Phase 4 (`git diff aad77aa -- lac-copilot` rỗng). Kết quả xem PHASE4_ACCEPTANCE_REPORT.md §Kiểm thử.
Ảnh chụp màn hình do E2E sinh lại được khôi phục bằng `git checkout` để không tạo diff.

## 7. Chỉ kiểm tra tĩnh (static)
- Rà soát bí mật: `git grep` các mẫu khoá/JWT/`service_role` key/`postgres://` có mật khẩu thật trong `central-db/` → không có (chỉ mật khẩu dev
  `postgres` của container cục bộ trong `.env.example` và test, có ghi chú).
- `supabase/config.jsonc` sinh bằng Supabase CLI 3.6.0 (`supabase init`) — chưa dùng để chạy stack.
- Tài liệu Phase 5 (PHASE5_BACKEND_CONTRACT) — đặc tả, không có mã.
- DATA_CONTRACT_MAPPING và cột của TABLE_CATALOG **sinh tự động** từ DATA_SCHEMA.json và schema thật (`scripts/gen-contract-mapping.mjs`, dừng lỗi nếu
  thiếu ánh xạ) — là kiểm tra tĩnh nhưng có máy kiểm.

## 8. Chưa kiểm thử (not tested)
- Supabase stack thật: GoTrue (JWT thật, refresh), PostgREST, Studio, Supabase cloud/production.
- Backend HTTP (Phase 5), rate limiting, mạng thật.
- Đẩy dữ liệu từ extension thật tới DB (không có adapter; không được phép trong Phase 4).
- Dữ liệu học tập thật của người dùng (cố ý không dùng).
- Tải đồng thời ở quy mô lớn; vận hành dài hạn (vacuum, bloat, purge định kỳ).
- STUDY4 thật — điều kiện CONDITIONAL của Phase 3 vẫn còn nguyên.
