# IDA-04 — Independent Deep Audit Report: Phase 4 (Central Database)

- **Audit ID:** `IDA-04` (Wave 2 — Phase 4 Central Database `central-db`)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Historical Snapshot Audited:**
  - Phase 4 (`central-db@0.1.0`, migrations `0001`–`0009`): `c6914fa98a1717bf921e66c95b36281f941f3094` (`c6914fa`)
- **Latest Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `central-db@0.3.0`, migrations `0001`–`0011`) — verified via `git ls-remote --heads origin` (no `WP1.1` pushed as of 2026-12-19T08:17Z).
- **Database Environment:** Isolated local Docker `supabase/postgres:17.12.0.006` (`127.0.0.1:55432`). Zero connections to remote Supabase.
- **Production Source Modified:** **NO** (0 production files modified; baseline `english-os-v3.6-animated-lac.html` untouched).

---

## 1. Executive Summary

Both historical (`c6914fa`: **190/190 PASS** = 160 pgTAP + 30 Node) and latest (`decfbc8`: **315/315 PASS** = 272 pgTAP + 43 Node) regression suites pass completely. However, independent adversarial concurrency, child-table sync, analytics, privacy-deletion, and cross-layer tests on real PostgreSQL 17.12 uncovered **6 NEW `STILL_OPEN` findings** (including **2 HIGH-severity sync/data-loss defects**) and re-confirmed **2 `KNOWN | STILL_OPEN` Codex findings (`CODEX-QA-03`, `CODEX-QA-04`)**:

- **2 HIGH (`STILL_OPEN` on `c6914fa`..`decfbc8`) — IMMEDIATE PO ALERT:**
  - **`IDA-04-001`**: Multi-device concurrent first-insert race in `eos.apply_snapshot()` (`0007:793-805, 945-951`). Because `SELECT ... FOR UPDATE` locks zero rows when an entity does not exist yet and `eos.begin_sync_batch` only serializes per `device_id`, two devices of the same user concurrently pushing the same new entity (e.g., imported backup or synced session/knowledge) collide on the primary key (`23505`), which is caught and returned as **`retryable: false` (`constraint:learning_sessions_pkey`)** — permanently dead-lettering a valid record! Reproduced on Round 1.
  - **`IDA-04-002`**: Silent child-data loss in `eos.apply_snapshot()` (`0007:778, 812-818, 937-941`). `apply_snapshot` strips `_tags` and `_children` BEFORE computing row equality (`same`). Updating ONLY `tags` on a `knowledge_entry` or ONLY `focusIntervals`/`visibleIntervals` on a `session` (with unchanged scalar fields, even with explicit `baseRevision: 1`) returns `outcome = 'unchanged'` (`acked`) and **silently skips `replace_knowledge_tags` / `replace_session_children`** — dropping the user's updated tags or study intervals while claiming `acked`!
- **3 MEDIUM (`STILL_OPEN` on `c6914fa`..`decfbc8`):**
  - **`IDA-04-003`**: Unlocked `count(*) >= 20` check in `eos.register_device()` (`0002:99-104`) bypassed under concurrency — firing 8 simultaneous calls at 19/20 active devices succeeded **8/8 → 27 active devices** (same unlocked `count(*) >= 20000` pattern exists in `0011:421` `knowledge_precheck`).
  - **`IDA-04-004`**: `eos.result_summary_error()` (`0001:244`) permits `-1e9..+1e9` without non-negativity or `correct <= total` bounds — impossible scores (`correctCount=150, wrongCount=-50, totalQuestions=100, study4ReportedAccuracy=999`) are accepted and corrupt `v_practice_accuracy` (`150.00%` / `999%`) and `v_practice_accuracy_summary` (`150.00%`), amplifying Wave 1 `IDA-01-003` into cloud analytics.
  - **`IDA-04-005`**: Cross-table `test_data` analytics inconsistency (amplifying Wave 1 `IDA-03-001` & WP1 `F-07`): a `test_data = true` session is hidden from `v_completed_exam_sessions` & `v_learning_time_daily`, yet its linked `exam_results` and `review_items` (`test_data = false`) still pollute `v_practice_accuracy` and `v_review_activity_daily`. Additionally, `v_knowledge_duplicates` (`0009:191-196`) omits `WHERE test_data = false` and on `0011` falsely flags valid distinct-`sense_key` homographs (`bank|finance` vs `bank|river`) as duplicates.
- **1 LOW (`STILL_OPEN` on `4a4cade`..`decfbc8`):**
  - **`IDA-04-006`**: `eos.delete_my_account_data()` (`0008:107-120`) leaves the deleted user's UUID inside `eos.api_rate_counters.bucket_key` (no FK to `profiles`, no cleanup on account delete).
- **2 `KNOWN | STILL_OPEN` Codex Findings Re-verified on `decfbc8`:**
  - **`CODEX-QA-03`** (source: `codex/independent-support:lac-copilot/docs/qa/FINDINGS.md`, `c6914fa`..`decfbc8`): `eos.try_timestamptz()` rejects `2026-03-02t00:00:00z` (`invalid_field:timestamp`, `retryable=false`) while accepting `2026-03-02T00:00Z` (exact inverse of extension `SchemaValidator`).
  - **`CODEX-QA-04`** (source: `codex/independent-support:lac-copilot/docs/qa/FINDINGS.md`, `c6914fa`..`decfbc8`): `central-db/scripts/perf.mjs:120` still hardcodes `'supabase/postgres:17.12.0.006 (Docker, cấu hình mặc định)'`.
- **Verified Strong Controls (`P04-08` PASS):**
  - Cross-tenant RLS isolation (`ubSeesA = 0`, `anonExec = 0`), `export_page` SQLi immunity (`3/3` blocked), PostgreSQL DST 25h fall-back day accuracy (`1,800,000 ms` — proving parity drift vs JS `views.js` `0 ms` in `IDA-03-004`), and full `pg_dump -Fc` → `pg_restore --exit-on-error` → `backup.mjs verify` fingerprint (`0` diffs across all tables, policies, grants, and migrations on `0.3.0`).

---

## 2. Regression & Adversarial Execution Matrix

### 2.1 Regression Suites Executed (Isolated Local Docker `supabase/postgres:17.12.0.006`)

| Snapshot | Version | Migrations | pgTAP (`test:sql`) | Node (`test:node`) | Status |
|---|---|---|---|---|---|
| `c6914fa` (Phase 4) | `central-db@0.1.0` | `0001`–`0009` (9) | **160/160 PASS** (5 files) | **30/30 PASS** | **PASS (190/190)** |
| `decfbc8` (WP1 baseline) | `central-db@0.3.0` | `0001`–`0011` (11) | **272/272 PASS** (7 files) | **43/43 PASS** | **PASS (315/315)** |

### 2.2 Independent Adversarial Probe Results (`scripts/ida/ida04-central-db-probes.mjs`)

- **Command:** `EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:55432/eos_test EOS_DOCKER_CONTAINER=ida-pg-wave2 node scripts/ida/ida04-central-db-probes.mjs`
- **Fixtures:** `scripts/ida/fixtures/ida04-db-payloads.json`
- **Summary:** `total=8 | PASS=1 | FAIL=7`

| Probe ID | Target | Result | Finding ID | Lifecycle Status | Summary Evidence |
|---|---|---|---|---|---|
| `P04-01` | 2-device concurrent first-insert of same `sessionId` | **FAIL** | `IDA-04-001` | `NEW \| STILL_OPEN` | Round 1: `reason="constraint:learning_sessions_pkey", retryable=false` |
| `P04-02` | `apply_snapshot` tags-only & intervals-only update | **FAIL** | `IDA-04-002` | `NEW \| STILL_OPEN` | `ackedAsUnchanged=true`, `storedTags=[old-tag]`, `storedFocusIntervals=1` (expected `2`) |
| `P04-03` | Concurrent `register_device` at 19/20 cap | **FAIL** | `IDA-04-003` | `NEW \| STILL_OPEN` | 8/8 concurrent calls succeeded → `totalActive=27` (cap `20`) |
| `P04-04` | Impossible `ResultSummary` scores → analytics views | **FAIL** | `IDA-04-004` | `NEW \| STILL_OPEN` | `accepted=1`, `overall=150.00%`, `attempted=150.00%`, `reported=999%`, `pooled=150.00%` |
| `P04-05` | Cross-table `test_data` leak + `v_knowledge_duplicates` homograph | **FAIL** | `IDA-04-005` | `NEW \| STILL_OPEN` | `completed=0, dailyTime=0` vs `accuracy=1, reviewActivity=1`; homographs flagged `entries=2` |
| `P04-06` | `delete_my_account_data` residue in `api_rate_counters` | **FAIL** | `IDA-04-006` | `NEW \| STILL_OPEN` | `leftover=1` row containing deleted `user_id` |
| `P04-07` | Codex `QA-03` & `QA-04` verification on `decfbc8` | **FAIL** | `CODEX-QA-03`, `CODEX-QA-04` | `KNOWN \| STILL_OPEN` | `lowercaseRejected=invalid_field:timestamp/retryable=false`, `missingSecAccepted=1`; `perf.mjs` literal `true` |
| `P04-08` | RLS, `export_page` SQLi, SQL DST 25h, `pg_dump`/`pg_restore` | **PASS** | — | Verified Safe | `sqlDst25hMs=1800000`, `ubSeesA=0`, `anonExec=0`, `sqliBlocked=3/3`, `pgDumpRestoreDiffs=0` |

---

## 3. Detailed Findings

### `IDA-04-001` — Multi-Device Concurrent First-Insert in `eos.apply_snapshot` Permanently Rejects Valid Record (`retryable: false`)

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`c6914fa` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000700_ingestion.sql:793-805, 945-951` (and `20261218000100_knowledge_bank_v2.sql:506-511`)
- **Root Cause:** `eos.begin_sync_batch` updates `eos.devices` per `device_id`, serializing only a single device. When two devices of the same user concurrently push the same new `sessionId` / `knowledgeId` / `resultId` / `noteId` (e.g., after importing the same backup file on laptop + desktop), both execute `SELECT ... FOR UPDATE` (locking 0 rows), both see `cur IS NULL`, and both execute `INSERT`. The second transaction fails with SQLSTATE `23505` (`unique_violation`), which falls into `WHEN integrity_constraint_violation` (L945) and emits `outcome = 'rejected', reason = 'constraint:<pkey>', retryable = false`.
- **Reproduction:** Run `P04-01` in `scripts/ida/ida04-central-db-probes.mjs`.
- **Expected:** Concurrent insert of the same key either acquires an advisory transaction lock `pg_advisory_xact_lock(hashtextextended(p_user_id || '|' || p_type || '|' || key_val, 0))` before `SELECT ... FOR UPDATE` (yielding deterministic `unchanged` or `revision_required` with `retryable = true`) or catches `unique_violation` and retries/returns `retryable = true`.
- **Actual:** Reproduced on **Round 1**:
  `{"index":0,"reason":"constraint:learning_sessions_pkey","eventId":"b8cec441-9203-498b-b22b-77de343cea0b","retryable":false}`
- **Impact:** Multi-device sync clients treat `retryable: false` as permanent failure (`dead`), stranding valid records or causing silent divergence between devices.
- **Recommended Fix:** Acquire a per-entity advisory lock `pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|snap|' || p_type || '|' || coalesce(p_row ->> '_key', ''), 0))` at the top of `eos.apply_snapshot` before querying `cur` and inserting/updating.

---

### `IDA-04-002` — `eos.apply_snapshot` Silently Drops Tags-Only and Intervals-Only Updates While Reporting `acked`

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`c6914fa` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000700_ingestion.sql:778, 812-825, 937-941` (inherited unchanged in `20261218000100_knowledge_bank_v2.sql:501-505`)
- **Root Cause:** `apply_snapshot` strips `_tags` and `_children` on line 778 (`data := p_row - '_key' - '_ignored' - '_children' - '_tags'`) BEFORE computing `same` on line 812. Whenever an update modifies ONLY `knowledge.tags` or ONLY `session.instances[].time.focusIntervals`/`visibleIntervals` (leaving parent scalar columns equal — e.g. same-ms edit or `baseRevision` replay), `apply_snapshot` returns `outcome = 'unchanged'` (`acked`), causing `ingest_entity_snapshots` lines 937–941 (`if outcome = 'accepted'`) to skip `replace_knowledge_tags` and `replace_session_children`.
- **Reproduction:** Run `P04-02` in `scripts/ida/ida04-central-db-probes.mjs`.
- **Expected:** Changes to child collections (`_tags`, `_children`) are compared against current stored child rows (or always synced when `baseRevision` matches) and increment `revision`/`change_seq`.
- **Actual:**
  - `tagsUpdate`: `ackedAsUnchanged=true`, `storedTags=[old-tag]` (new tags `['new-tag-a','new-tag-b']` silently lost).
  - `intervalsUpdate`: `ackedAsUnchanged=true`, `storedFocusIntervals=1` (expected `2`; new interval silently lost).
- **Impact:** Silent data loss of user knowledge tags and study-time intervals with a misleading `acked` receipt, so the client never retries.
- **Recommended Fix:** Compare incoming `_tags` against current `knowledge_entry_tags` labels (ordered by `position`) and incoming `_children` against current instances/intervals before declaring `outcome = 'unchanged'`; if child data differs, increment `revision` + `server_updated_at` and run `replace_knowledge_tags` / `replace_session_children`.

---

### `IDA-04-003` — Concurrent Cap Bypass in `eos.register_device` (and Same Pattern in `knowledge_precheck`)

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`c6914fa` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000200_identity_devices_consent.sql:99-104`; same unlocked `count(*)` pattern at `20261218000100_knowledge_bank_v2.sql:421` (`knowledge_precheck` 20,000 cap).
- **Reproduction:** Run `P04-03` in `scripts/ida/ida04-central-db-probes.mjs` (19 active devices, then 8 concurrent `register_device` transactions).
- **Expected:** At most 1 of the 8 concurrent requests succeeds (`totalActive <= 20`).
- **Actual:** **8/8 succeeded → `totalActive = 27`** (exceeding the 20-device limit).
- **Recommended Fix:** Lock the user's profile row (`SELECT data_generation INTO gen FROM eos.profiles WHERE user_id = uid FOR UPDATE`) before `SELECT count(*)` in `register_device`, and acquire a user-scoped advisory lock when checking the 20,000-entry cap in `knowledge_precheck`.

---

### `IDA-04-004` — Unbounded `ResultSummary` Numbers Accepted & Corrupt Cloud Accuracy Views

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`c6914fa` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000100_eos_foundation.sql:244` (`result_summary_error`), `20261216000900_analytics_views.sql:125-159` (`v_practice_accuracy`, `v_practice_accuracy_summary`)
- **Cross-Wave Interaction:** Amplifies Wave 1 `IDA-01-003` (extension `parsePercent` & `manualSummary` allowing negative/over-100% scores) directly into persisted cloud analytics.
- **Reproduction:** Run `P04-04` with `scripts/ida/fixtures/ida04-db-payloads.json` (`correctCount=150, wrongCount=-50, totalQuestions=100, study4ReportedAccuracy=999`).
- **Expected:** Counts (`totalQuestions`, `correctCount`, `wrongCount`, `skippedCount`, `attemptedCount`, `completionDurationSec`) require `>= 0`, `correctCount <= totalQuestions`, and accuracies bounded to `[0, 100]`.
- **Actual:** `accepted=1`, `v_practice_accuracy` returns `overall=150.00%, attempted=150.00%, reported=999%`, `v_practice_accuracy_summary` returns `pooled=150.00%`.
- **Recommended Fix:** Tighten `eos.result_summary_error()` in a forward migration to require non-negative counts, `correct + wrong + skipped <= total` (when all non-null), and `0..100` for percentage fields; add defensive `CHECK`/filters in analytics views for any legacy out-of-range rows.

---

### `IDA-04-005` — Cross-Table `test_data` Analytics Pollution & `v_knowledge_duplicates` Homograph / `test_data` Defect

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`c6914fa` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000900_analytics_views.sql:125-196` (`v_practice_accuracy`, `v_review_activity_daily`, `v_knowledge_duplicates`)
- **Cross-Wave Interaction:** Directly amplifies Wave 1 `IDA-03-001` (`flagTestData` not cascading to child records) and WP1 `F-07` (`testData` propagation).
- **Reproduction:** Run `P04-05` in `scripts/ida/ida04-central-db-probes.mjs`.
- **Expected:**
  1. Results and review items linked to a `test_data = true` session are excluded from `v_practice_accuracy` and `v_review_activity_daily` (or `test_data` cascades on session flag).
  2. `v_knowledge_duplicates` filters `WHERE test_data = false` and groups by `(user_id, type, normalized_key, sense_key)` under `0011` (never flagging distinct-`sense_key` homographs as duplicates).
- **Actual:**
  - `v_completed_exam_sessions = 0` and `v_learning_time_daily = 0`, YET `v_practice_accuracy = 1` and `v_review_activity_daily = 1`.
  - `v_knowledge_duplicates` returned `[{"type":"vocabulary","title_key":"bank","entries":"2"}]` for two distinct-`sense_key` homographs (`finance` vs `river`, one of which also had `test_data = true`).
- **Recommended Fix:**
  1. Left-join `eos.learning_sessions s` on `(user_id, session_id)` in `v_practice_accuracy` & `v_review_activity_daily` and require `coalesce(s.test_data, false) = false` (plus cascade `test_data` in extension `IDA-03-001` and DB).
  2. Update `v_knowledge_duplicates` in a forward migration to filter `test_data = false` and group by `(user_id, type, normalized_key, sense_key)`.

---

### `IDA-04-006` — `eos.delete_my_account_data` Leaves Deleted User UUID in `eos.api_rate_counters`

- **Classification:** `NEW` | **Severity:** `LOW` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:** `central-db/supabase/migrations/20261216000800_deletion_export.sql:107-120`, `20261217000100_phase5_backend_support.sql:68-73, 90`
- **Reproduction:** Run `P04-06` in `scripts/ida/ida04-central-db-probes.mjs`.
- **Expected:** Deleting account data removes or anonymizes all rows containing `user_id`, including `eos.api_rate_counters`.
- **Actual:** `leftover = 1` row in `eos.api_rate_counters` with `bucket_key = '<deleted_uid>:sync'` persists indefinitely until `eos.run_maintenance()` is run (which is not scheduled in Phase 5B).
- **Recommended Fix:** Add `DELETE FROM eos.api_rate_counters WHERE bucket_key LIKE uid::text || ':%';` inside `eos.delete_my_account_data()`.

---

## 4. Prior Codex Findings Cross-Check (Normalized by Source)

| Normalized ID | Source | Status on `decfbc8` | Runtime Verification |
|---|---|---|---|
| **`CODEX-QA-03`** | `codex/independent-support:lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`..`f145047`) | **`KNOWN \| STILL_OPEN`** | Verified live (`P04-07`): `2026-03-02t00:00:00z` rejected (`invalid_field:timestamp`, `retryable=false`), `2026-03-02T00:00Z` accepted (`1`). **Distinct from Wave 1 `clearAll` epoch guard — NOT closed.** |
| **`CODEX-QA-04`** | `codex/independent-support:lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`..`f145047`) | **`KNOWN \| STILL_OPEN`** | Verified (`P04-07`): `central-db/scripts/perf.mjs:120` still hardcodes `'supabase/postgres:17.12.0.006 (Docker, cấu hình mặc định)'`. **Distinct from Wave 1 `testData` checks — NOT closed.** |

---

## 5. Computer Use / Operational Checklist (`CU-04`)

*(Database logic & RLS were verified directly on local `supabase/postgres:17.12.0.006`; only remote Supabase Managed Platform behaviors remain bounded by policy)*

| Check ID | Scenario | Expected | Actual | Acceptance Criteria |
|---|---|---|---|---|
| `CU-04-01` | Supabase Cloud Staging migration dry-run & backup (`G1`) after WP1.1 + `IDA-04-001/002` fixes | Clean forward migration on Supabase Cloud Dev/Staging with pre-migration `pg_dump` verified | `BLOCKED (NO REMOTE SUPABASE POLICY)` | Executed only after PO approves G1 & WP1.1 fixes |

---

## 6. Reproducibility & Artifacts

- **Probe Script:** `scripts/ida/ida04-central-db-probes.mjs`
- **Synthetic Fixtures:** `scripts/ida/fixtures/ida04-db-payloads.json`
- **No production files modified.**
