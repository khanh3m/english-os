# IDA Wave 2 Summary — Independent Deep Audit (IDA-04, IDA-05, IDA-06)

- **Audit Scope:** Wave 2 (`IDA-04` Phase 4 Central DB, `IDA-05` Phase 5A Backend/Auth/Sync/Connected V3.7, `IDA-06` Phase 5B Supabase Cloud Integration & Operational Safety)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer / Software Quality Auditor)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`) — verified via `git ls-remote --heads origin` (no `WP1.1` pushed yet).
- **Historical Snapshots Audited (Isolated Worktrees / Local Docker `supabase/postgres:17.12.0.006`):**
  - Phase 4: `c6914fa98a1717bf921e66c95b36281f941f3094` (`c6914fa`, `central-db@0.1.0`)
  - Phase 5A: `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` (`4a4cade`, `backend@0.1.0`)
  - Phase 5B: `f1450473c2784e990909ec4e1e88d0b207f831f7` (`f145047`) & `5a6c60624fafa2e39554991478875b63037c8d9c` (`5a6c606`)
- **Production Source Integrity:** **0 production files modified**; baseline `english-os-v3.6-animated-lac.html` SHA-256 unchanged (`6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`).
- **Safety Compliance:** Zero remote Supabase connections, zero STUDY4 calls, zero deploys, zero secret changes; temporary local Docker container `ida-pg-wave2` removed after testing.

---

## 1. Executive Summary & Gate 2 Status

All executed DB and Phase 5B regression suites passed **100%** (`190/190` on `c6914fa`, `315/315` on `decfbc8`, `8/8` on `TLS1..4` + `SF1..4` including live Deno `edge-runtime`, `8/8` `SHA256SUMS.txt`). Independent adversarial testing (**20 probes across 3 scripts**) uncovered **15 NEW `STILL_OPEN` findings** in Wave 2 — including **4 HIGH-severity sync, child-data-loss, account-deletion, and `EOS10` data-resurrection defects** — and re-verified **4 `KNOWN | STILL_OPEN` findings** (`CODEX-QA-03`, `CODEX-QA-04`, `CODEX-QA-05`, `WP1-F-03a`):

| Audit | Report Commit | Regression Suites | Adversarial Probes | NEW Critical | NEW High (`STILL_OPEN`) | NEW Medium (`STILL_OPEN`) | NEW Low (`STILL_OPEN`) | KNOWN `STILL_OPEN` Re-verified |
|---|---|---|---|---:|---:|---:|---:|---|
| [`IDA-04`](docs/ida/IDA-04_REPORT.md) | `3835687` | 190/190 (`c6914fa`), 315/315 (`decfbc8`) | 8 probes (1 PASS / 7 FAIL) | 0 | **2** | 3 | 1 | `CODEX-QA-03`, `CODEX-QA-04` |
| [`IDA-05`](docs/ida/IDA-05_REPORT.md) | `65b0d3a` | 8/8 (`TLS1..4` + `SF1..4`) | 7 probes (2 PASS / 5 FAIL) | 0 | **2** | 3 | 0 | — |
| [`IDA-06`](docs/ida/IDA-06_REPORT.md) | `159bd7c` | 8/8 (`SHA256SUMS.txt`) | 5 probes (1 PASS / 4 FAIL) | 0 | 0 | 2 | 2 | `CODEX-QA-05`, `WP1-F-03a` |
| **Wave 2 Total** | — | **100% PASS** | **20 probes (4 PASS / 16 FAIL)** | **0** | **4** | **8** | **3** | **4** |

> **Gate 2 Assessment:** Wave 2 deliverables (`IDA-04`, `IDA-05`, `IDA-06`, probes/fixtures, normalized [`FINDING_REGISTRY.md`](docs/ida/FINDING_REGISTRY.md), Computer Use checklists, and this summary) are **COMPLETE**. Combined across Wave 1 + Wave 2, **7 NEW `HIGH | STILL_OPEN` findings** (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`, `IDA-04-001`, `IDA-04-002`, `IDA-05-001`, `IDA-05-002`) directly affect multi-device sync durability, child data persistence, account erasure, `EOS10` wipe guarantees, and backup/restore integrity. **Auditing is paused at Gate 2 awaiting PO approval before starting Wave 3 (`IDA-07`..`IDA-09`).**

---

## 2. Prioritized Wave 2 Findings & Fix Recommendations

### P0 — HIGH Severity (`STILL_OPEN` on `decfbc8` — Must Fix Before Production / Multi-Device Sync)

| ID | Audit | Location | Summary & Evidence | Recommended Fix |
|---|---|---|---|---|
| **`IDA-04-001`** | IDA-04 | `0007_ingestion.sql:793-805, 945-951` | 2-device concurrent first-insert of the same entity collides on PK (`23505`) and returns **`retryable: false`** (`constraint:learning_sessions_pkey`), permanently dead-lettering valid records (reproduced Round 1). | Acquire per-entity `pg_advisory_xact_lock` at the top of `eos.apply_snapshot` before `SELECT ... FOR UPDATE` / `INSERT`. |
| **`IDA-04-002`** | IDA-04 | `0007_ingestion.sql:778, 812-825, 937-941` | `eos.apply_snapshot` strips `_tags` and `_children` before computing `same` → tags-only and `focusIntervals`-only updates return `unchanged` (`acked`) and **silently drop** `replace_knowledge_tags` / `replace_session_children`. | Compare stored child rows (`knowledge_entry_tags` / `learning_session_instances` + intervals) before returning `unchanged`; increment `revision` & run child sync when changed. |
| **`IDA-05-001`** | IDA-05 | `app.js:108-121`, `0008:107-120`, `0005:69` | If Phase-2 Auth Admin API fails once (`503 account_deletion_incomplete`), retrying `POST /v1/privacy/delete-account` crashes in Phase 1 with **`SQLSTATE 23503`** (`privacy_requests_user_id_fkey`) because `eos.profiles` was deleted on Attempt 1 → permanent zombie auth account! | Make `eos.delete_my_account_data()` idempotent when `eos.profiles` is already absent (insert `user_id = NULL` into `privacy_requests`) so Phase-2 retry always executes. |
| **`IDA-05-002`** | IDA-05 | `cloudSync.js:540-562`, `syncPolicy.js:51` | `EOS10` `_handleResync` sets `cutoff = Math.min(clearedAt, this.now())` → a fast-clock (`+15m`) device treats pre-wipe records (`createdAt > clearedAt`) as `eligible: true` and **resurrects deleted data** onto the server after `acknowledge-generation`. | Set local `generationCutoff = Math.max(clearedAt, this.now(), maxLocalCreatedAt + 1)` (or mark existing local unsynced entities `localOnly: true`) before calling `acknowledge-generation`. |

### P1 — MEDIUM Severity (`STILL_OPEN` on `decfbc8`)

| ID | Audit | Location | Summary |
|---|---|---|---|
| **`IDA-04-003`** | IDA-04 | `0002:99-104`, `0011:421` | Concurrent `eos.register_device()` bypasses 20-device cap (`8/8` succeeded at `19/20` → `27` active); same unlocked `count(*)` pattern on 20,000 knowledge cap. |
| **`IDA-04-004`** | IDA-04 | `0001:244`, `0009:125-159` | `eos.result_summary_error()` accepts `-1e9..+1e9` → impossible scores (`correct=150, wrong=-50, reported=999`) corrupt `v_practice_accuracy` (`150%`/`999%`) & pooled summary (`150%`). |
| **`IDA-04-005`** | IDA-04 | `0009:125-196` | Linked `exam_results`/`review_items` of `test_data=true` sessions still leak into analytics views; `v_knowledge_duplicates` omits `test_data=false` and falsely flags valid distinct-`sense_key` homographs (`bank|finance` vs `bank|river`). |
| **`IDA-05-003`** | IDA-05 | `routes.js:317-323` | `GET /v1/analytics/overview` claims `testDataExcluded: true` while counting `test_data = true` `knowledge_entries`, `review_items`, and `learning_notes`. |
| **`IDA-05-004`** | IDA-05 | `app.js:23, 126-130`, `ratelimit.js:31-48` | Leftmost `X-Forwarded-For` spoofing bypasses in-memory IP rate limiter (`20/20` OK vs `limit=5`) and enables FIFO bucket eviction. |
| **`IDA-05-005`** | IDA-05 | `routes.js:372`, `0010:319` | Brand-new users without `eos.profiles` row receive `dataGeneration: 0` from `/v1/privacy/export`, then `/v1/privacy/export/{section}` rejects `generation=0` with `400` (`min: 1`). |
| **`IDA-06-001`** | IDA-06 | `backend/.../eos/db.js:23-36` | Duplicate `?sslmode=verify-full&sslmode=disable` passes `connectionConfig()` fail-closed guard while `pg-connection-string` parses `ssl: false` (cleartext downgrade). |
| **`IDA-06-002`** | IDA-06 | `backend/scripts/remote-deploy.mjs:80-84` | Hardcodes `db_version === '0.2.0' && n === 10` as a blocking pre-deploy check → will hard-block backend deploys immediately after G1 (`0011`). |

### P2 — LOW Severity (`STILL_OPEN` on `decfbc8`)

| ID | Audit | Location | Summary |
|---|---|---|---|
| **`IDA-04-006`** | IDA-04 | `0008:107-120`, `0010:68-73` | `eos.delete_my_account_data()` leaves deleted user's UUID in `eos.api_rate_counters.bucket_key`. |
| **`IDA-06-003`** | IDA-06 | `central-db/scripts/remote.mjs:169-180` | `buildMigrationRequest()` does not reject top-level `BEGIN`/`COMMIT` breaking single-request atomicity. |
| **`IDA-06-004`** | IDA-06 | `PHASE5B_CLOSEOUT_CHECKLIST.md` | Open Phase 5B closeout items (`C7` unscheduled `run_maintenance`, `C11` open signup) compound Free-Tier storage/abuse risk. |

---

## 3. Cross-Wave Interaction Audit (Wave 1 ↔ Wave 2)

| End-to-End Chain | Involved Findings | Verified Live Behavior |
|---|---|---|
| **Impossible Scores → Cloud Analytics** | `IDA-01-003` → `IDA-04-004` | Negative / >100% scores accepted by extension & Postgres `result_summary_error()` produce `overall=150.00%`, `reported=999%`, `pooled=150.00%` in cloud views. |
| **`testData` Fragmentation Across All 3 Tiers** | `IDA-03-001` → `IDA-03-004(c)` → `IDA-04-005` → `IDA-05-003` → `WP1-F-07` | Flagging a session as `testData` hides it from `v_learning_time_daily` & `v_completed_exam_sessions`, yet its child results/review items still pollute `v_practice_accuracy` & `v_review_activity_daily`, and `/v1/analytics/overview` still counts `test_data=true` knowledge/notes/review items while returning `testDataExcluded: true`. |
| **DST Study Time Parity Drift (Extension vs DB)** | `IDA-03-004` ↔ `P04-08` | On a 25h DST fall-back day (`America/New_York`, `2026-11-01` `23:15–23:45`), Extension `views.js` counts **`0 ms`** while Postgres `v_learning_time_daily` accurately counts **`1,800,000 ms`** (`30m`). |
| **Multi-Device Concurrent Sync Dead-Lettering** | `IDA-04-001` → `cloudSync.js:659` | 2-device concurrent push of same new entity yields `retryable: false` (`constraint:*_pkey`), causing `CloudSync` to store `rejectedHash` and never retry the record. |
| **Manual Result Schema Poisoning → Sync Rejection** | `IDA-03-002` → `0004:62` | Standalone `saveManualResult(sessionId=null)` writes `testId: null`, breaking local backup validation AND failing Postgres `exam_results` `CHECK (source_namespace <> 'study4' or test_id is not null)`. |
| **Upgrade `onversionchange` Wedge → Sync Loss** | `IDA-02-002` → `cloudSync.js` | After `v0.3.1 → v0.4.0` IDB `v2 → v3` upgrade triggers `onversionchange`, `Db` throws `InvalidStateError` permanently, breaking sync receipt persistence (`_esPut`, `batches.update`). |

---

## 4. Finding Normalization, Deduplication & Severity Re-Evaluation

Full details are maintained in [`docs/ida/FINDING_REGISTRY.md`](docs/ida/FINDING_REGISTRY.md):
- **Normalized Codex IDs (never mis-closed):** `CODEX-QA-03` (timestamp case/seconds mismatch), `CODEX-QA-04` (`perf.mjs:120` Docker literal), and `CODEX-QA-05` (`serve-frontend.mjs` `/favicon.ico` 404) are all **re-verified `STILL_OPEN` on `decfbc8`**.
- **Deduplicated Root Causes:** `IDA-03-006` merged into **`WP1-F-04`** (`RC-ORPHAN-REVIEWLOG`); cross-layer `testData` defects linked under `RC-TESTDATA-ISOLATION`; `ResultSummary` bounds linked under `RC-RESULT-SUMMARY-BOUNDS`; remote deploy/verify drift linked under `RC-REMOTE-SCRIPT-DRIFT`.
- **Re-Evaluated Wave 1 Severities:** `IDA-01-001` (CSRF in manual dev probe) → **`LOW` (Dev-Tooling)**; `IDA-02-004` (diagnostics redaction bypass) → **`MEDIUM` (Confirmed)**; `IDA-02-003` (`StorageService` RMW race) → **`MEDIUM` (Top P1)**.

---

## 5. Consolidated Wave 2 Computer Use / Operational Checklists

- **`CU-04-01`** ([`IDA-04_REPORT.md`](docs/ida/IDA-04_REPORT.md)): Remote Supabase Dev/Staging migration & `pg_dump` verification after PO G1 approval + WP1.1 fixes.
- **`CU-05-01` / `CU-05-02`** ([`IDA-05_REPORT.md`](docs/ida/IDA-05_REPORT.md)): V3.7 Connected OTP login `sessionStorage` cleanup in Chrome + brand-new user (`dataGeneration=0`) Cloud Export after `IDA-05-005` fix.
- **`CU-06-01` / `CU-06-02`** ([`IDA-06_REPORT.md`](docs/ida/IDA-06_REPORT.md)): Windows native `serve-frontend.mjs` console check (after `CODEX-QA-05` fix) + post-G1 `remote.mjs verify` & `remote-deploy.mjs check` (after `WP1-F-03a` & `IDA-06-002` fixes).

---

## 6. Artifacts & Reproducibility Index

| Artifact | Path | Commit |
|---|---|---|
| IDA-04 Report | [`docs/ida/IDA-04_REPORT.md`](docs/ida/IDA-04_REPORT.md) | `3835687` |
| IDA-04 Probes & Fixtures | `scripts/ida/ida04-central-db-probes.mjs`, `scripts/ida/fixtures/ida04-db-payloads.json` | `3835687` |
| IDA-05 Report | [`docs/ida/IDA-05_REPORT.md`](docs/ida/IDA-05_REPORT.md) | `65b0d3a` |
| IDA-05 Probes & Fixtures | `scripts/ida/ida05-backend-auth-sync-probes.mjs`, `scripts/ida/fixtures/ida05-api-payloads.json` | `65b0d3a` |
| IDA-06 Report | [`docs/ida/IDA-06_REPORT.md`](docs/ida/IDA-06_REPORT.md) | `159bd7c` |
| IDA-06 Probes & Fixtures | `scripts/ida/ida06-cloud-ops-probes.mjs`, `scripts/ida/fixtures/ida06-ops-cases.json` | `159bd7c` |
| Normalized Finding Registry | [`docs/ida/FINDING_REGISTRY.md`](docs/ida/FINDING_REGISTRY.md) | *(this commit)* |

---

## 7. Next Step — Gate 2 Decision Required

- **Current State:** **STOPPED AT GATE 2.** Wave 3 (`IDA-07` Phase 6A/WP-UX V2, `IDA-08` Cross-Phase Integration, `IDA-09` Consolidated Audit Report) has **NOT** started.
- **Awaiting PO Approval:** Approve **Gate 2** to proceed with Wave 3, and/or assign the 4 new Wave 2 `HIGH` findings (`IDA-04-001`, `IDA-04-002`, `IDA-05-001`, `IDA-05-002`) into Claude Code's stabilization plan.
