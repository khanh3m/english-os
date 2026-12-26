# ENGLISH OS — Báo cáo Benchmark & Diễn tập Migration 0017 (DB 0.3.6)

- **Vai trò:** Antigravity — Independent Deep Auditor
- **Checkpoint nghiệm thu:** `819adc618377b14611c02032de1e130215ec4ac3` (`feature/phase6c-final-remediation`)
- **Nhánh QA độc lập:** `antigravity/g1-final-remediation-reaudit`
- **Ngày thực hiện:** 2026-12-26 (UTC)
- **Phạm vi & giới hạn:** Chỉ PostgreSQL 17.12 cục bộ cô lập (`supabase/postgres:17.12.0.006`), dữ liệu tổng hợp 100%, không truy cập Supabase remote, không sửa production source hay migration `0001–0017`.
- **Bằng chứng thô:**
  - [`evidence/ab-deadlock-bench-rehearsal.json`](evidence/ab-deadlock-bench-rehearsal.json)
  - [`evidence/ab-deadlock-bench-rehearsal.txt`](evidence/ab-deadlock-bench-rehearsal.txt)
  - [`evidence/prior-g1-rehearsal-compat-0017.txt`](evidence/prior-g1-rehearsal-compat-0017.txt)
  - [`evidence/probe-rehearsal-compat.json`](evidence/probe-rehearsal-compat.json)
  - [`../../scripts/g1-0017-reaudit/g1-0017-ab-and-bench.mjs`](../../scripts/g1-0017-reaudit/g1-0017-ab-and-bench.mjs)

---

## 1. Môi trường đo & ngưỡng nghiệm thu

### 1.1 Môi trường cục bộ
- **PostgreSQL:** `PostgreSQL 17.12 on x86_64-pc-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` (`supabase/postgres:17.12.0.006`, Docker cấu hình mặc định, `127.0.0.1:54322`)
- **Host:** Linux `6.18.65`, 4 vCPU (`Intel(R) Xeon(R) CPU @ 2.00GHz`), 16 GiB RAM
- **Client:** Node.js `v22.23.5`, `pg` (node-postgres), nhiều kết nối TCP thật song song (một kết nối/thiết bị hoặc một kết nối/tài khoản)
- **Lock timeout trong benchmark:** `set_config('lock_timeout', '5s', true)` mỗi giao dịch để phát hiện sớm mọi nguy cơ nghẽn `55P03`

### 1.2 Ngưỡng nghiệm thu đã được dự án phê duyệt (đối chiếu thực tế)
- Qua rà soát toàn bộ tài liệu Phase 6 (`WP1_2_TECHNICAL_DEBT.md` dòng 150, `PHASE6B_BACKLOG.md`, `central-db/scripts/perf.mjs`, `central-db/docs/perf/db-perf-v0.1.0.json`, `backend/supabase/functions/_shared/eos/db.js`):
  - **Chưa có ngưỡng số tuyệt đối được PO phê duyệt riêng cho mức độ tranh chấp khoá advisory của `0017`** (`WP1_2_TECHNICAL_DEBT.md` dòng 150 ghi *"ngưỡng chấp nhận do PO đặt trước WP5"*).
  - **Các ngưỡng vận hành thực tế đang áp dụng trong mã nguồn dự án:**
    1. `backend/supabase/functions/_shared/eos/db.js:52,77`: `statement_timeout = 15.000 ms` (15 s), `idle_in_transaction_session_timeout = 20.000 ms` (20 s), pool `max = 3` kết nối/Edge isolate; không đặt `lock_timeout` riêng trong `db.js` (bị chặn trên bởi `statement_timeout = 15 s`, hoặc bởi `lock_timeout` nếu role/phiên có cấu hình).
    2. Baseline đơn kết nối `central-db/docs/perf/db-perf-v0.1.0.json` (lô 50 event, 1 kết nối tuần tự): `p50 = 62,56 ms`, `p95 = 80,29 ms`.
    3. Ngưỡng an toàn kiểm toán tự đặt cho benchmark đối kháng: `0 deadlock (40P01)`, `0 lock_timeout (55P03)` dưới `lock_timeout = 5.000 ms`, và `p99` nhỏ hơn nhiều lần so với `statement_timeout = 15.000 ms`.

---

## 2. Kết quả đối chứng A/B: `0016` nguyên trạng vs `0017` (35 vòng/chu trình)

### 2.1 Thiết kế workload A/B
- Hai database độc lập trong cùng cụm PostgreSQL 17:
  - **Đối chứng (`DB16`):** Áp nguyên trạng `0001–0016` (`db_version = 0.3.5`).
  - **Ứng viên (`DB17`):** Áp đầy đủ `0001–0017` (`db_version = 0.3.6`).
- **Số vòng:** **35 vòng/chu trình** trên mỗi phiên bản (vượt yêu cầu tối thiểu 30 vòng), mỗi lô **20 mục**, 2 kết nối TCP thật chạy song song (`Promise.allSettled`), `lock_timeout = '5s'`.
- Khi giao dịch gặp `40P01` (deadlock) hoặc `55P03` (lock timeout), harness ghi nhận lỗi + thông điệp PG đầy đủ rồi thử lại tuần tự sau khi bên thắng commit để kiểm tra khả năng phục hồi và tính toàn vẹn dữ liệu sau giao dịch.

### 2.2 Bảng kết quả đối chứng A/B

| Chu trình | Phiên bản | Số vòng | `40P01` Deadlock | `55P03` Timeout | Retry thử / thành công | Wall time (ms) | Latency `p50 / p95 / max` (ms) | Toàn vẹn dữ liệu sau giao dịch |
|---|---|---:|---:|---:|---:|---:|---|---|
| **Cycle 1: `review ↔ review`** (`[K1..K20]` vs `[K20..K1]`) | `0016` (0.3.5) | 35 | **35** | 0 | 35 / 35 | 103.889,2 | 1.014,5 / 4.456,3 / 34.415,3 | **PASS** (1.400/1.400 dòng, 0 trùng, 0 mồ côi) |
| **Cycle 1: `review ↔ review`** (`[K1..K20]` vs `[K20..K1]`) | `0017` (0.3.6) | 35 | **0** | 0 | 0 / 0 | **3.182,9** | **74,8 / 107,3 / 170,3** | **PASS** (1.400/1.400 dòng, 0 trùng, 0 mồ côi) |
| **Cycle 2: `review ↔ knowledge snapshot`** (20 mục trùng, `baseRevision` tăng dần) | `0016` (0.3.5) | 35 | **32** | 0 | 32 / 32 | 35.759,2 | 115,6 / 1.019,2 / 1.127,0 | **PASS** (700/700 review, 20/20 knowledge, `note="rev-34"`) |
| **Cycle 2: `review ↔ knowledge snapshot`** (20 mục trùng, `baseRevision` tăng dần) | `0017` (0.3.6) | 35 | **0** | 0 | 0 / 0 | **4.305,4** | **111,5 / 132,5 / 162,5** | **PASS** (700/700 review, 20/20 knowledge, `note="rev-34"`) |
| **Cycle 3: `event ↔ event`** (20 `eventId` trùng, thứ tự ngược) | `0016` (0.3.5) | 35 | **35** | 0 | 35 / 35 | 38.669,6 | 1.046,0 / 1.060,6 / 1.076,3 | **PASS** (700/700 event duy nhất, 0 trùng) |
| **Cycle 3: `event ↔ event`** (20 `eventId` trùng, thứ tự ngược) | `0017` (0.3.6) | 35 | **0** | 0 | 0 / 0 | **3.239,1** | **85,0 / 100,3 / 128,8** | **PASS** (700/700 event duy nhất, 0 trùng) |

**Bằng chứng deadlock gốc trên `0016` (trích từ `ab-deadlock-bench-rehearsal.json`):**
- **Cycle 1 (`0016`):** `Process 5028 waits for ShareLock on transaction ...; Process 5027 waits for ExclusiveLock on advisory lock [...,1]` tại `change_counters` (`trg_change_seq`) ↔ advisory lock `|review|<kid>` trong `eos.ingest_review_log`.
- **Cycle 2 (`0016`):** `while inserting index tuple in relation "change_counters"` trong `eos.apply_snapshot` ↔ `FOR KEY SHARE` trên `knowledge_entries` trong `eos.ingest_review_log`.
- **Cycle 3 (`0016`):** `while inserting index tuple in relation "learning_events"` (`ON CONFLICT (user_id, event_id) DO NOTHING`) trong `eos.ingest_event_batch`.

**Kiểm tra đồ thị khoá mở rộng trên `0017` (không thuộc 3 chu trình trên):**
- **A4 — 4-way cross-type cùng tài khoản (30 vòng, 4 kết nối/4 thiết bị đồng thời đẩy `review_log` + `knowledge` + `event` + `session`):** `0 deadlock`, `0 timeout`, `0 error`, `wallMs = 2.300,4 ms`, `intact = true` (450 review, 300 event, 30 session).
- **A5 — 3-way concurrent delete ↔ ingest + anti-resurrection (30 vòng, 3 kết nối: 2 thiết bị nạp review+event ngược thứ tự vs 1 thiết bị gọi `delete_my_records('knowledge')` + `delete_my_records('session')`, sau đó phát lại bản ghi đã xoá):** `0 deadlock`, `0 timeout`, `0 error`, `lateResurrected = 0`, `split_k = 0`, `orphan_rev = 0`, `orphan_ev = 0`, `kept_rev = 180` (`30 × 3 × 2`), `intact = true`.

---

## 3. Benchmark tác động của khoá mới trên `0017` vs `0016`

### 3.1 Thiết kế workload cô lập chi phí tuần tự hoá
Để đo **đúng chi phí thuần tuý của khoá advisory mới** (không bị sai lệch bởi 1.000 ms `deadlock_timeout` của `0016`), toàn bộ benchmark Part B sử dụng **tập khoá hoàn toàn rời nhau** giữa các thiết bị (`disjoint knowledgeId` cho review và `disjoint eventId` cho event):
- **B1 — Nhiều thiết bị cùng một tài khoản (`2`, `4`, `8` thiết bị song song):** mỗi thiết bị đẩy `20` lô × `10` mục/lô → tổng mẫu `N = 40 / 80 / 160` lô (`400 / 800 / 1.600` mục), chạy riêng cho đường `review_log` và đường `event_batch`.
- **B2 — Nhiều tài khoản độc lập (`8` tài khoản song song):** mỗi tài khoản đẩy `20` lô hỗn hợp (`10` lô review + `10` lô event, `10` mục/lô) → tổng mẫu `N = 160` lô (`1.600` mục).

### 3.2 Bảng kết quả benchmark chi tiết (`0016` vs `0017`)

| Kịch bản | Mẫu (`N` lô / mục) | Phiên bản | Thành công | `40P01` / `55P03` | Wall (ms) | Throughput (lô/s · mục/s) | Latency `p50 / p95 / p99 / max` (ms) | Chênh lệch throughput `0017` vs `0016` |
|---|---:|---|---:|---:|---:|---:|---|---|
| **Same-user `review` (2 thiết bị)** | 40 / 400 | `0016` | 40 | 0 / 0 | 830,3 | 48,2 · 481,8 | 39,9 / 54,7 / 82,8 / 82,8 | — |
| **Same-user `review` (2 thiết bị)** | 40 / 400 | `0017` | 40 | 0 / 0 | 927,5 | 43,1 · 431,3 | 43,6 / 64,9 / 85,8 / 85,8 | `-10,6%` |
| **Same-user `review` (4 thiết bị)** | 80 / 800 | `0016` | 80 | 0 / 0 | 1.891,4 | 42,3 · 423,0 | 68,1 / 222,9 / 431,4 / 431,4 | — |
| **Same-user `review` (4 thiết bị)** | 80 / 800 | `0017` | 80 | 0 / 0 | 1.913,1 | 41,8 · 418,2 | 91,5 / **127,9** / **171,3** / **171,3** | `-1,2%` (`p95 -42,6%`) |
| **Same-user `review` (8 thiết bị)** | 160 / 1.600 | `0016` | 160 | 0 / 0 | 6.142,0 | 26,1 · 260,5 | 202,5 / 681,4 / 1.004,5 / 1.281,1 | — |
| **Same-user `review` (8 thiết bị)** | 160 / 1.600 | `0017` | 160 | 0 / 0 | **4.117,9** | **38,9 · 388,5** | **198,5 / 257,0 / 355,9 / 389,2** | **`+49,0%` (`p95 -62,3%`, `max -69,6%`)** |
| **Same-user `event` (2 thiết bị)** | 40 / 400 | `0016` | 40 | 0 / 0 | 590,0 | 67,8 · 678,0 | 27,7 / 37,3 / 48,7 / 48,7 | — |
| **Same-user `event` (2 thiết bị)** | 40 / 400 | `0017` | 40 | 0 / 0 | 1.001,4 | 39,9 · 399,4 | 47,5 / 74,8 / 76,9 / 76,9 | `-41,2%` |
| **Same-user `event` (4 thiết bị)** | 80 / 800 | `0016` | 80 | 0 / 0 | 628,7 | 127,2 · 1.272,5 | 28,7 / 40,1 / 44,2 / 44,2 | — |
| **Same-user `event` (4 thiết bị)** | 80 / 800 | `0017` | 80 | 0 / 0 | 2.144,8 | 37,3 · 373,0 | 103,5 / 129,1 / 140,3 / 140,3 | `-70,7%` |
| **Same-user `event` (8 thiết bị)** | 160 / 1.600 | `0016` | 160 | 0 / 0 | 1.273,2 | 125,7 · 1.256,7 | 56,5 / 144,9 / 169,0 / 169,7 | — |
| **Same-user `event` (8 thiết bị)** | 160 / 1.600 | `0017` | 160 | 0 / 0 | 4.259,9 | 37,6 · 375,6 | 207,7 / 229,3 / 277,9 / 290,2 | `-70,1%` |
| **Multi-tenant độc lập (8 tài khoản hỗn hợp)** | 160 / 1.600 | `0016` | 160 | 0 / 0 | 1.173,0 | 136,4 · 1.364,0 | 51,8 / 103,8 / 149,0 / 149,1 | — |
| **Multi-tenant độc lập (8 tài khoản hỗn hợp)** | 160 / 1.600 | `0017` | 160 | 0 / 0 | 1.204,8 | 132,8 · 1.328,0 | 51,7 / 109,9 / 167,7 / 188,0 | `-2,6%` (trong sai số đo) |

### 3.3 Phân tích đánh đổi hiệu năng (Trade-off Analysis)
1. **Cách ly đa tài khoản (`Multi-tenant`):** Không có ảnh hưởng chéo — 8 tài khoản song song đạt `132,8 lô/s` trên `0017` so với `136,4 lô/s` trên `0016` (`p50 = 51,68 ms` vs `51,80 ms`), xác nhận khoá advisory theo `uid` không tạo nghẽn toàn cục.
2. **Đường `ingest_review_log` nhiều thiết bị cùng tài khoản — `0017` NHANH VÀ ỔN ĐỊNH HƠN `0016` ở ≥ 4 thiết bị:** Ở 8 thiết bị song song, `0016` bị kẹt tranh chấp hàng loạt trên một dòng `eos.change_counters(user_id)` trong `trg_change_seq()`, làm `max` vọt lên `1.281,1 ms` và thông lượng tụt còn `26,1 lô/s`. Trên `0017`, khoá `eos:knowledge_cap:<uid>` xếp hàng tuần tự sạch ở đầu giao dịch, tăng thông lượng lên `38,9 lô/s` (`+49%`) và giảm `p95` tới `-62,3%`.
3. **Đường `ingest_event_batch` nhiều thiết bị cùng tài khoản — đánh đổi tuần tự hoá đã đo rõ:** Vì `learning_events` không gọi `trg_change_seq()`, trên `0016` các lô event rời khoá chạy song song tối đa (`~126 lô/s` ở 4–8 thiết bị), còn trên `0017` bị tuần tự hoá theo từng tài khoản ở trần **~37–40 lô/s (~375–400 event/s)**. Tuy nhiên, ngay cả ở tải đối kháng 8 thiết bị cùng một người dùng đẩy liên tục không nghỉ, `p95 = 229,3 ms`, `max = 290,2 ms` (**nhỏ hơn 51 lần** so với `statement_timeout = 15.000 ms` và **17 lần** so với `lock_timeout = 5.000 ms`), **0 timeout**, và đổi lại xoá hoàn toàn deadlock `35/35 → 0/35`. Đánh đổi này **an toàn và chấp nhận được** cho mô hình SyncEngine cá nhân của ENGLISH OS.

---

## 4. Kết quả diễn tập nâng cấp, tiêm lỗi giữa chừng và backup/restore

| Kịch bản diễn tập | Kết quả | Chi tiết & đối chiếu toàn vẹn |
|---|---|---|
| **Fresh Install `0001 → 0017`** (`C3`) | **PASS** | `migCount = 17`, `db_version = 0.3.6`, `srs_algorithm_version = 2` |
| **Upgrade `0010 → 0017` có dữ liệu tổng hợp v1.2** (`C4`) | **PASS** | `0.2.0 → 0.3.6`; `g1-integrity-snapshot.sql` trước và sau trùng khớp 100%: `knowledge_v12_md5 = 5ef8e20e3bcff169940500aeb57e0cf0`, `events_md5 = 63d9516af293f9c737160ee0a6a5cc76`, `consent_md5 = eb114cf531d311af8575abb25c9b01fd`, số dòng 11 bảng khớp tuyệt đối |
| **Upgrade `0016 → 0017` + Tiêm lỗi giữa migration + Chạy lại + `pg_dump`/`pg_restore`** (`C5`) | **PASS** | Dữ liệu tổng hợp tại `0016` gồm 2 user, 4 thiết bị, 18 knowledge, 36 review log, 30 event, 2 tombstone.<br>• `pg_dump -Fc` tại `0016` thành công.<br>• Tiêm lỗi `22012: division by zero` ngay sau SQL `0017` trước `COMMIT` → **rollback nguyên tử** về `16 / 0.3.5`, toàn bộ MD5 (`review_log_md5 = 63277494eda4fd30b6a3fd81049944c1`, `knowledge_md5 = 97ed77517b32aaa572aaddd6e2d59644`, `events_md5 = 388628069ee74c0e4eb1a047e926855a`) nguyên vẹn.<br>• Chạy lại `0017` sạch → lên `17 / 0.3.6`, bảo toàn 100% số dòng và 3 MD5.<br>• `pg_dump -Fc` tại `0017` → `pg_restore` vào DB trống `eos_reh_restore_17` → toàn bộ 11 bảng + `review_log_count = 36` + mọi MD5 khớp từng byte. |
| **Step-by-step `0010 → 0011 → … → 0017` + Backend 0.2.0 live + `remote.mjs verify`** (`REH-01..03`) | **PASS** | `REH-01`: backup/restore 10→17 đạt 9/9 kiểm tra.<br>`REH-02`: từng chặng 10→17 giữ nguyên `snapMatch=true`, `parityMismatches=0`, `verifyFailedCount=0`, HTTP status Backend 0.2.0 đúng ở mọi chặng.<br>`REH-03`: lỗi giả lập giữa đường tại 0013 → rollback nguyên tử về `12 / 0.3.1` → chạy tiếp 5 file (`13..17`) lên `0.3.6` an toàn (không reset phá huỷ). |
| **Diễn tập `DEEP-10` (`10 → 17` + tiêm lỗi ở 0015, 0016 và 0017)** | **PASS** | Xác minh `backupRestoreExact=true`, `faultRollbackAt15To17=true`, `snapshotPreservedThrough17=true`. |
