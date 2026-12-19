# ENGLISH OS — Normalized Finding Registry (Wave 1 + Wave 2 + Codex + WP1)

- **Last Updated (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`)
- **Normalization Rule:** Every finding ID is scoped by **source prefix + origin document + pinned commit SHA** so overlapping local labels from different report sets (e.g., Codex `FINDINGS.md` `QA-03`/`QA-04`/`QA-05` vs Phase 2.1 `ACCEPTANCE_FIX_REPORT.md`) are **never conflated or mis-closed**.

---

## 1. Root-Cause Deduplication & Merge Map

| Root-Cause Group | Primary Tracking ID | Merged / Linked IDs | Shared Root Cause |
|---|---|---|---|
| **`RC-ORPHAN-REVIEWLOG`** | **`WP1-F-04`** | **`IDA-03-006`** *(merged duplicate)* | `lac-copilot/extension/src/background/jsonExport.js:208-227` (`importBundle`) validates orphan `events` but lacks referential check on `reviewLog[].knowledgeId`, persisting dangling review logs. Fix once in `WP1-F-04` closes both. |
| **`RC-TESTDATA-ISOLATION`** | **`IDA-03-001`** *(Ext)* + **`IDA-04-005`** *(DB)* + **`IDA-05-003`** *(API)* | `IDA-03-004(c)`, `WP1-F-07` | Incomplete `testData` propagation & filtering across Extension `flagTestData` → `views.js` → Postgres analytics views (`v_practice_accuracy`, `v_review_activity_daily`, `v_knowledge_duplicates`) → `eos-api` `/v1/analytics/overview` → `knowledge_review_log`. |
| **`RC-RESULT-SUMMARY-BOUNDS`** | **`IDA-01-003`** *(Ext)* + **`IDA-04-004`** *(DB)* | — | Missing domain bounds (`>= 0`, `correct <= total`, `0..100%`) in both extension `ResultParser`/`Util.parsePercent` and Postgres `eos.result_summary_error()`, allowing impossible percentages (`150%`/`999%`) into cloud analytics. |
| **`RC-REMOTE-SCRIPT-DRIFT`** | **`WP1-F-03a`** *(DB script)* + **`IDA-06-002`** *(Backend script)* | — | Hardcoded pre-5B/pre-0011 checks in `central-db/scripts/remote.mjs:270` (`eos_api.login === false`) and `backend/scripts/remote-deploy.mjs:83` (`db_version === '0.2.0' && n === 10`). |

---

## 2. Severity Re-Evaluation Log (Wave 1 Findings Reviewed in Wave 2)

| ID | Topic | Wave 1 Severity | Re-Evaluated Severity | Rationale |
|---|---|---|---|---|
| **`IDA-01-001`** | CSRF token value leaked in `study4_dom_probe.js` | `MEDIUM` | **`LOW` (Dev-Tooling)** *(MEDIUM if probe output is shared externally)* | `study4_dom_probe.js` is a manual Phase-1 DevTools developer script NOT shipped inside the Chrome Extension runtime. Risk occurs only when an operator runs it while logged into STUDY4 and shares/commits the JSON output. Still recommended to fix before any future DOM survey. |
| **`IDA-02-004`** | `Util.scrubSensitive()` bypass (Unicode Vietnamese email, spaced password, `x-api-key`, `cookie`) | `MEDIUM` | **`MEDIUM` (Confirmed — Maintain)** | Diagnostics stay local in `chrome.storage.local` (not cloud-synced), so not High; however, Vietnamese learners' PII and HTTP cookies/API keys inside error messages will leak whenever users export diagnostics for support/bug reports. |
| **`IDA-02-003`** | `StorageService` unlocked async RMW lost updates (`9/10` lost) | `MEDIUM` | **`MEDIUM` (Elevated Priority — Top of P1)** | Does not corrupt IndexedDB learning records directly, so kept `MEDIUM`, but affects `setTabState` (Side Panel session binding), `updateDiagnostics`, and `updateSettings` (privacy toggles `trackingPaused`/`consentGiven`) under real Chromium async IPC. Should be fixed early in stabilization. |

---

## 3. Codex Independent Support Findings (`origin/codex/independent-support:lac-copilot/docs/qa/FINDINGS.md`)

*(Explicitly preserved under `CODEX-QA-*` namespace; Wave 1's cross-check table erroneously referenced Phase 2.1 `clearAll` / `testData` items under `QA-03`/`QA-04` — corrected permanently below.)*

| Normalized ID | Source File & Commits | Severity (Codex) | Current Status on `decfbc8` | Verification Evidence |
|---|---|---|---|---|
| **`CODEX-QA-01`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa` → fixed `143db49`) | P3 (Low) | `KNOWN \| HISTORICAL_FIXED` | Verified in `IDA-03` (`P03-06`): `2026-02-30` & `2025-02-29` accepted on `aad77aa`, rejected (`5/5` pass) on `decfbc8`. |
| **`CODEX-QA-02`** | `lac-copilot/docs/qa/FINDINGS.md` (fixed `143db49`) | P2 (Medium) | `KNOWN \| PARTIAL_FIXED` *(gaps → `IDA-02-004`)* | Basic ASCII email/Bearer scrubbed on `decfbc8`; Unicode emails, spaced passwords, `x-api-key`, `cookie` bypass scrubber (`P02-04`). |
| **`CODEX-QA-03`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`, `143db49`, `f145047`) | P2 (Medium) | **`KNOWN \| STILL_OPEN`** | Verified live in `IDA-04` (`P04-07`): `eos.try_timestamptz` rejects `2026-03-02t00:00:00z` (`invalid_field:timestamp`, `retryable=false`) while accepting `2026-03-02T00:00Z` (inverse of extension `SchemaValidator`). **NOT closed.** |
| **`CODEX-QA-04`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`, `143db49`, `f145047`) | P3 (Low) | **`KNOWN \| STILL_OPEN`** | Verified in `IDA-04` (`P04-07`): `central-db/scripts/perf.mjs:120` still hardcodes `'supabase/postgres:17.12.0.006 (Docker, cấu hình mặc định)'`. **NOT closed.** |
| **`CODEX-QA-05`** | `lac-copilot/docs/qa/FINDINGS.md` (`4a4cade`, `143db49`, `f145047`) | P3 (Low) | **`KNOWN \| STILL_OPEN`** | Verified live in `IDA-06` (`P06-04`): `backend/scripts/serve-frontend.mjs` returns `404` for `GET /favicon.ico`. **NOT closed.** |

---

## 4. Antigravity WP1 QA Findings (`origin/antigravity/qa-phase6b-wp1:WP1_ANTIGRAVITY_QA_REPORT.md` @ `490b515`, baseline `decfbc8`)

| Normalized ID | Severity | Status on `decfbc8` | Root-Cause Link | Summary |
|---|---|---|---|---|
| **`WP1-F-01`** | `CRITICAL` | `KNOWN \| STILL_OPEN` | — | `eos.knowledge_precheck` / `0011` `sense_key` / duplicate / upgrade critical defect (see `WP1_ANTIGRAVITY_QA_REPORT.md`). |
| **`WP1-F-02`** | `HIGH` | `KNOWN \| STILL_OPEN` | — | High WP1 schema / compatibility defect. |
| **`WP1-F-03`** (`F-03a`) | `HIGH` | `KNOWN \| STILL_OPEN` | `RC-REMOTE-SCRIPT-DRIFT` | `central-db/scripts/remote.mjs:270` asserts `eos_api.login === false` post-5B + G1 rollback/verify gaps. |
| **`WP1-F-04`** | `MEDIUM` | `KNOWN \| STILL_OPEN` | **`RC-ORPHAN-REVIEWLOG`** *(absorbs `IDA-03-006`)* | `jsonExport.js:208-227` imports orphan `reviewLog` records without checking `knowledge` existence. |
| **`WP1-F-05`..`F-09`** | `MEDIUM` / `LOW` | `KNOWN \| STILL_OPEN` | `WP1-F-07` → `RC-TESTDATA-ISOLATION` | Remaining WP1 QA findings (see `WP1_ANTIGRAVITY_QA_REPORT.md`). |
| **`WP1-F-10`** | `LOW` | `KNOWN \| ENV_ONLY` | — | Chromium 147 headless E2E environment discrepancy (proven non-regression). |

---

## 5. Independent Deep Audit Findings — Wave 1 & Wave 2 (`IDA-01` .. `IDA-06`)

### Active `STILL_OPEN` Findings (Ordered by Severity)

| ID | Audit & Commit | Severity | Status on `decfbc8` | Root-Cause Group | File / Line | Summary |
|---|---|---|---|---|---|---|
| **`IDA-02-002`** | IDA-02 (`f7d5fee`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `lac-copilot/.../db.js:90-101` | `db.onversionchange` closes handle without clearing `this._p` (no `onclose`) → permanent `InvalidStateError` wedge on upgrade (`v0.3.1 → v0.4.0`). |
| **`IDA-03-001`** | IDA-03 (`8947af3`) | **`HIGH`** | `NEW \| STILL_OPEN` | `RC-TESTDATA-ISOLATION` | `sessionTracker.js:1413-1420`, `jsonExport.js:21-27` | `flagTestData(true)` omits child cascade → `buildBundle(includeTestData: false)` emits orphan events → backup unimportable (`orphan_event`). |
| **`IDA-03-002`** | IDA-03 (`8947af3`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `sessionTracker.js:1351-1366, 112-128, 824` | `saveManualResult(sessionId=null)` writes `Result.testId=null` (poisons backup schema); `maxKnownResultNum` includes manual/`testData` and blocks lower real exam submissions. |
| **`IDA-04-001`** | IDA-04 (`3835687`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `0007_ingestion.sql:793-805, 945-951` | 2-device concurrent first-insert of same entity collides on PK (`23505`) and returns **`retryable: false`** (`constraint:*_pkey`), permanently dead-lettering valid sync records. |
| **`IDA-04-002`** | IDA-04 (`3835687`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `0007_ingestion.sql:778, 812-825, 937-941` | `apply_snapshot` strips `_tags`/`_children` before equality check → tags-only and intervals-only updates return `unchanged` (`acked`) and **silently drop child updates**. |
| **`IDA-05-001`** | IDA-05 (`65b0d3a`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `app.js:108-121`, `0008:107-120`, `0005:69` | Account deletion Phase-2 retry hits `SQLSTATE 23503` (`privacy_requests_user_id_fkey`) after Phase 1 deleted `eos.profiles` → permanent retry deadlock; user can never delete Auth account. |
| **`IDA-05-002`** | IDA-05 (`65b0d3a`) | **`HIGH`** | `NEW \| STILL_OPEN` | — | `cloudSync.js:540-562`, `syncPolicy.js:51` | `EOS10` `_handleResync` uses `Math.min(clearedAt, this.now())` → fast-clock (`+15m`) device **resurrects wiped server data** right after `acknowledge-generation`. |
| **`IDA-01-002`** | IDA-01 (`ee3d369`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `selectorConfig.js:14-25` | Route regexes require trailing `/` → `/tests/<id>/practice` & `/start` misclassified as `TEST_INFO`. |
| **`IDA-01-003`** | IDA-01 (`ee3d369`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-RESULT-SUMMARY-BOUNDS` | `util.js:33-37`, `resultParser.js:150, 195-218` | `parsePercent` & `manualSummary` allow negative / >100% scores; drifted `.incorrect` maps to `'unanswered'`. |
| **`IDA-02-003`** | IDA-02 (`f7d5fee`) | `MEDIUM` *(Top P1)* | `NEW \| STILL_OPEN` | — | `storageService.js:53-59, 104-110, 122-128` | Unlocked async RMW loses `9/10` concurrent writes (`updateDiagnostics`, `setTabState`, `updateSettings`). |
| **`IDA-02-004`** | IDA-02 (`f7d5fee`) | `MEDIUM` *(Confirmed)* | `NEW \| STILL_OPEN` | *(extends `CODEX-QA-02`)* | `util.js:141-158` | `scrubSensitive()` bypassed by Unicode Vietnamese emails, spaced passwords, `x-api-key`, `cookie`. |
| **`IDA-02-005`** | IDA-02 (`f7d5fee`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `eventQueue.js:26, 35` | Finite `ts = 1e16` throws uncaught `RangeError: Invalid time value`, aborting ingest batch. |
| **`IDA-03-003`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `timeAccumulator.js:80-81, 120-135` | Backward clock jump drops study time (`180s` lost) and drags `lastInteractionTs`/`quietAnchor` backward. |
| **`IDA-03-004`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-TESTDATA-ISOLATION` | `views.js:128-130, 184, 186` | 25h DST fall-back drops `23:00–23:59` (`0ms` vs PG17 `1800000ms`); midnight session contradiction; `knowledgeCount` includes `testData`. |
| **`IDA-03-005`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `sessionTracker.js:694-696, 1114-1126` | `onTabRemoved()` and same-tab `_enterExam()` ignore `SUBMIT_PENDING` sessions. |
| **`IDA-04-003`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `0002:99-104`, `0011:421` | Concurrent `register_device` bypasses 20-device cap (`27` active); same unlocked `count(*)` pattern on 20k knowledge cap. |
| **`IDA-04-004`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-RESULT-SUMMARY-BOUNDS` | `0001:244`, `0009:125-159` | `result_summary_error` permits `-1e9..+1e9`, allowing `150%`/`999%` scores to corrupt `v_practice_accuracy` & pooled summary. |
| **`IDA-04-005`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-TESTDATA-ISOLATION` | `0009:125-196` | Child `exam_results`/`review_items` of `test_data=true` sessions leak into analytics; `v_knowledge_duplicates` includes `test_data` & falsely flags distinct-`sense_key` homographs. |
| **`IDA-05-003`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-TESTDATA-ISOLATION` | `routes.js:317-323` | `GET /v1/analytics/overview` claims `testDataExcluded: true` while counting `test_data = true` knowledge/review_items/notes. |
| **`IDA-05-004`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `app.js:23, 126-130`, `ratelimit.js:31-48` | Leftmost `X-Forwarded-For` spoofing bypasses IP rate limiter (`20/20` OK vs `limit=5`) & enables bucket eviction. |
| **`IDA-05-005`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `routes.js:372`, `0010:319` | New user without `eos.profiles` row receives `dataGeneration: 0` from manifest, rejected `400` (`min: 1`) by `export/{section}`. |
| **`IDA-06-001`** | IDA-06 (`159bd7c`) | `MEDIUM` | `NEW \| STILL_OPEN` | — | `backend/.../eos/db.js:23-36` | Duplicate `?sslmode=verify-full&sslmode=disable` passes fail-closed check while `pg` parses `ssl: false` (cleartext downgrade); case-sensitive param strip. |
| **`IDA-06-002`** | IDA-06 (`159bd7c`) | `MEDIUM` | `NEW \| STILL_OPEN` | `RC-REMOTE-SCRIPT-DRIFT` | `backend/scripts/remote-deploy.mjs:80-84` | Hardcodes `r.v === '0.2.0' && r.n === 10` as blocking check → blocks backend deploy immediately after G1 (`0011`). |
| **`IDA-01-001`** | IDA-01 (`ee3d369`) | `LOW` *(re-eval from MED)* | `NEW \| STILL_OPEN` | — | `study4_dom_probe.js:22-31` | Manual DevTools probe leaks `csrfmiddlewaretoken` `value` attr into output JSON/clipboard. |
| **`IDA-01-004`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | — | `domObserver.js:47` | Unescaped `pane.id` in `querySelector` throws `SyntaxError`. |
| **`IDA-01-005`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | — | `pageMonitor.js:115` | `readTimeLimitMin` coerces `""`/`null` to `0` instead of `null`. |
| **`IDA-01-006`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | — | `pageDetector.js:170` | `/tests/analytics/` ignores `errorish`/`loggedOut` signals. |
| **`IDA-02-006`** | IDA-02 (`f7d5fee`) | `LOW` | `NEW \| STILL_OPEN` | — | `util.js:70-78` | `deepMerge` lacks `__proto__`/`constructor`/`prototype` key guard (`mergedProtoPolluted=true`, global safe). |
| **`IDA-02-007`** | IDA-02 (`f7d5fee`) | `LOW` | `NEW \| STILL_OPEN` | — | `service-worker.js:302-307, 330-333` | Cold-start reads (`GET_TAB_VIEW`, `GET_OVERVIEW`, `LIST_KNOWLEDGE`) bypass `boot()`/`exclusive()`. |
| **`IDA-04-006`** | IDA-04 (`3835687`) | `LOW` | `NEW \| STILL_OPEN` | — | `0008:107-120`, `0010:68-73` | `delete_my_account_data()` leaves deleted user's UUID in `eos.api_rate_counters.bucket_key`. |
| **`IDA-06-003`** | IDA-06 (`159bd7c`) | `LOW` | `NEW \| STILL_OPEN` | — | `central-db/scripts/remote.mjs:169-180` | `buildMigrationRequest` does not reject top-level `BEGIN`/`COMMIT` breaking single-request atomicity. |
| **`IDA-06-004`** | IDA-06 (`159bd7c`) | `LOW` *(Ops)* | `NEW \| STILL_OPEN` | — | `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md` | Open Phase 5B ops items (`C7` unscheduled `run_maintenance`, `C11` open signup) compound Free-Tier storage/abuse risk. |

### Historical-Fixed & Merged Duplicate Entries

| ID | Audit & Commit | Original Severity | Lifecycle Status | Notes |
|---|---|---|---|---|
| **`IDA-02-001`** | IDA-02 (`f7d5fee`) | `HIGH` (hist) | `NEW \| HISTORICAL_FIXED` (`9f3e55a`) | Content-script `LAC_EXPORT`/`DIAGNOSTICS`/`OVERVIEW` privilege escalation on `b14868e`/`6762ad2`; fixed via `TAB_ALLOWED` on `decfbc8`. |
| **`IDA-03-006`** | IDA-03 (`8947af3`) | `LOW` | `MERGED_DUPLICATE` → **`WP1-F-04`** | Same root cause (`RC-ORPHAN-REVIEWLOG`) in `jsonExport.js:208-227`. Tracked and closed via `WP1-F-04`. |
