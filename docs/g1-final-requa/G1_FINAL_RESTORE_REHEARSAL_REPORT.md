# ENGLISH OS — G1 FINAL RESTORE REHEARSAL & COMPATIBILITY REPORT (10 → 16)

- **Checkpoint:** `feature/phase6c-final-stabilization` @ `ac005a5`
- **Database Engine:** Local Docker `supabase/postgres:17.12.0.006` (dữ liệu tổng hợp 100%, không kết nối Supabase remote)
- **Bằng chứng thực thi:** `evidence/g1-final-deep-probes.json` (`DEEP-10`), `evidence/probe-rehearsal-compat.json` (`REH-01..03`, `COMPAT-01..03`), `evidence/ag-reh-compat-probes.txt`.

---

## 1. Diễn tập Sao lưu & Khôi phục (`pg_dump` 17 → Restore DB mới → Áp gói `0011–0016`)

Đã thực hiện độc lập theo hai đường riêng biệt:
1. **`REH-01` (sử dụng trực tiếp công cụ `central-db/scripts/g1-restore-rehearsal.mjs`):**
   - Khởi tạo DB nguồn ở đúng 10 migration (`db_version = 0.2.0`), gieo dữ liệu tổng hợp đa bảng (2 profiles, 2 devices, 4 consent_records, 1 learning_session, 2 learning_events, 3 knowledge_entries, 4 knowledge_entry_tags, 1 data_tombstone).
   - Chụp ảnh toàn vẹn `g1-integrity-snapshot.sql` → `pg_dump --data-only --schema=eos --no-owner` (`14.768 bytes`) → chạy `g1-restore-rehearsal.mjs` trên DB sạch mới.
   - **Kết quả:** **9/9 kiểm tra PASS** (`failedChecks: []`) — bản khôi phục khớp 100% snapshot nguồn, nâng cấp thành công tới `16/0.3.5`, snapshot sau = snapshot trước, `g1-parity-check.sql` = `0` lệch.
2. **`DEEP-10` (script diễn tập độc lập của Antigravity có tiếng Việt `ĐỊA CHỈ` + Fault Injection tại 0015 & 0016):**
   - Gieo bản ghi `v1.2.0` có tiêu đề tiếng Việt `ĐỊA CHỈ` + event + device ở mốc 10 → `pg_dump` → `TRUNCATE` + `SET session_replication_role = replica` → nạp vào `eos_g1_reh_rst` → snapshot khớp byte-for-byte.
   - Nâng cấp từng chặng `10 → 11 → 12 → 13 → 14 → 15 → 16`, đối chiếu `g1-integrity-snapshot.sql` tại **mỗi chặng**: **không đổi 1 byte ở cả 6 chặng**, `g1-parity-check.sql` = `0`.

---

## 2. Diễn tập Dừng giữa chừng & Lỗi giả lập (Atomic Rollback + Forward Resume — Không Destructive Reset)

| Kịch bản lỗi giả lập | Hành vi quan sát thực tế | Kết quả |
|---|---|---|
| **Lỗi giữa chừng sau mốc 12 (`REH-03`)** | Giả lập lỗi ở migration 13 (`20261221000100`): rollback nguyên tử, DB giữ sạch ở **`12 / 0.3.1`**, `0` hàm ma (`ghostFn: 0`), snapshot khớp 100%. Chạy tiếp forward-resume áp đúng **4** migration còn lại (`13→14→15→16`) → đạt **`16 / 0.3.5`**, `srs_algorithm_version = 2`; chạy lại thêm lần nữa idempotent (`0` áp mới). | **PASS** |
| **Lỗi giữa chừng tại `0015` (`DEEP-10`)** | Bọc toàn bộ thân `0015` trong `BEGIN ... RAISE EXCEPTION 'simulated_mid_flight_failure_step_15' ... COMMIT`: PostgreSQL rollback nguyên tử, `db_version` giữ nguyên **`0.3.3`**, áp lại `0015` thành công sang `0.3.4`, snapshot không đổi. | **PASS** |
| **Lỗi giữa chừng tại `0016` (`DEEP-10`)** | Bọc toàn bộ thân `0016` trong `BEGIN ... RAISE EXCEPTION 'simulated_mid_flight_failure_step_16' ... COMMIT`: PostgreSQL rollback nguyên tử, `db_version` giữ nguyên **`0.3.4`**, áp lại `0016` thành công sang **`0.3.5`**, snapshot không đổi. | **PASS** |

---

## 3. Ma trận Tương thích Phiên bản tại mọi chặng (`10 → 16`)

| Tổ hợp kiểm thử thực tế | Endpoint / Luồng đã chạy | Kết quả đo thực tế (`REH-02`, `COMPAT-01..03`) | Kết luận |
|---|---|---|---|
| **Backend `0.2.0` × DB `10 (0.2.0)`** | `/health`, `/me`, `/sync/status`, `/knowledge`, `/pullReviewLog`, `/deleteByFilter` | `/health` `200`; route yêu cầu 0011+ trả `503 db_version_unsupported` | **PASS** |
| **Backend `0.2.0` × DB `11 (0.3.0)` & `12 (0.3.1)`** | Như trên | Core routes `200`, `reviewLogSync: false`; route 0013 trả `503 db_version_unsupported` (hạ cấp sạch) | **PASS** |
| **Backend `0.2.0` × DB `13 (0.3.2)`, `14 (0.3.3)`, `15 (0.3.4)`, `16 (0.3.5)`** | Như trên + `remote.mjs verify` + `remote-deploy.mjs check` | Toàn bộ route `200`, `verifyFailedCount: 0`, `parityMismatches: 0`, `depOk: true`, `depForBe02: true` | **PASS** |
| **Backend `0.1.0` thật (`f145047`) × DB `16 (0.3.5)`** | `/health`, `/me`, `/sync/status`, `pullKnowledge`, `getEntity`, `pushEntity`, `exportManifest` | Toàn bộ `200`; `pushCounts: { accepted: 1, rejected: 0 }`; `knowledgePullCap: legacy_1_2` | **PASS** |
| **Extension `0.3.1` thật (`f145047`) × Backend `0.2.0` × DB `16 (0.3.5)` (`BL-05`)** | Kéo 1.2 → sửa `note` → đẩy lại → kiểm tra trực tiếp DB & kéo lại bằng Extension `0.4.0` | 0.3.1 ẩn loại mới (`collocation`), giữ nguyên 100% trường 1.3 (`sense_key`, `context`, `learning_status`, `schema_version: 1.3.0`) và nhật ký ôn không bị mất | **PASS** |
| **Operational Guardrails (`COMPAT-03`)** | `remote-deploy.mjs` `FULL_DB_VERSION`, `VERIFY_SQL`, `/v1/sync/status` capabilities | `FULL_DB_VERSION = '0.3.5'`, `srsAlgorithmVersion: 2`, `verifySqlChecksSrsAlgorithmVersion: true` | **PASS** |

---

## 4. Kết luận Diễn tập

Quy trình sao lưu (`pg_dump` 17) → khôi phục (`g1-restore-rehearsal.mjs`) → nâng cấp `10 → 16` → xử lý sự cố forward-only (không destructive reset) và ma trận tương thích đa phiên bản đã được chứng minh **PASS 100% ở môi trường local**.
