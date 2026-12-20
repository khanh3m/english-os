# ENGLISH OS — Normalized Finding Registry (Complete IDA-01..IDA-08 + Codex + WP1/WP1.1)

- **Last Updated (UTC):** 2026-12-20
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Verification Checkpoints:**
  - **WP1 Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`)
  - **WP1.1 Checkpoint:** `f64d572bf793f01652746f18d97af72543601bab` (`f64d572`, `feature/phase6b-wp1`)
  - *(Note: `origin/feature/phase6b-wp1-2` is active WP1.2 WIP by Claude Code and is **not** evaluated in this registry.)*
- **Machine-Readable Companion:** `docs/ida/findings-registry.json` (synced 1:1 with this document).
- **Normalization Rule:** Every finding ID is scoped by **source prefix + origin document + pinned commit SHA** so overlapping local labels from different report sets (e.g., Codex `FINDINGS.md` `QA-03`/`QA-04`/`QA-05` vs Phase 2.1 `ACCEPTANCE_FIX_REPORT.md`) are **never conflated or mis-closed**.

---

## 1. Root-Cause Deduplication & Merge Map

| Root-Cause Group | Primary Tracking ID | Merged / Linked IDs | Shared Root Cause |
|---|---|---|---|
| **`RC-ORPHAN-REVIEWLOG`** | **`WP1-F-04`** *(FIXED in `f64d572`)* | **`IDA-03-006`** *(merged duplicate, CLOSED with `WP1-F-04`)* | `lac-copilot/extension/src/background/jsonExport.js:208-227` (`importBundle`) lacked referential validation on `reviewLog[].knowledgeId` (and failed to recompute `learningStatus`/`mastery`). Fixed atomically in WP1.1 `f64d572` (`ImportError orphan_review_log` + `ReviewLog.replay` recompute). |
| **`RC-TESTDATA-ISOLATION`** | **`IDA-03-001`** *(Ext)* + **`IDA-04-005`** *(DB)* + **`IDA-05-003`** *(API)* | `IDA-03-004(c)`, `WP1-F-07` *(FIXED in `f64d572`)* | Incomplete `testData` propagation & filtering across Extension `flagTestData` → `views.js` → Postgres analytics views (`v_practice_accuracy`, `v_review_activity_daily`, `v_knowledge_duplicates`) → `eos-api` `/v1/analytics/overview`. Review-log `testData` isolation (`WP1-F-07`) was fixed in `f64d572`; extension/analytics/API layers remain open for WP1.2. |
| **`RC-RESULT-SUMMARY-BOUNDS`** | **`IDA-01-003`** *(Ext)* + **`IDA-04-004`** *(DB)* | — | Missing domain bounds (`>= 0`, `correct <= total`, `0..100%`) in both extension `ResultParser`/`Util.parsePercent` and Postgres `eos.result_summary_error()`, allowing impossible percentages (`150%`/`999%`) into cloud analytics. |
| **`RC-REMOTE-SCRIPT-DRIFT`** | **`WP1-F-03`** *(DB script, FIXED in `f64d572`)* + **`IDA-06-002`** *(Backend script, STILL OPEN)* | — | Hardcoded pre-5B/pre-0011 checks in `central-db/scripts/remote.mjs:270` (`eos_api.login === false` — fixed via `--stage post-5b` in `f64d572`) and `backend/scripts/remote-deploy.mjs:80-84` (`db_version === '0.2.0' && n === 10` — still open). |
| **`RC-V36-OVERLAY-INHERITANCE`** | **`IDA-07-001`** + **`IDA-07-002`** + **`IDA-07-004`** | `UX-OBS-1`, `UX-OBS-3`, `UX-OBS-4` | Immutable baseline `english-os-v3.6-animated-lac.html` defects (`daily()` array off-by-one `a[3]`/`b[4]`, LAC double-click mood toggle, uncaught `store()` `QuotaExceededError`) propagate to V3.7 & Prototype V2 unless overridden in the V3.7/V3.8 overlay layer. |

---

## 2. Severity Re-Evaluation & Correction Log

| ID | Topic | Original Severity / Text | Updated Severity / Correction | Rationale |
|---|---|---|---|---|
| **`WP1-F-01`..`F-04`** | Wave 2 placeholder summaries in `FINDING_REGISTRY.md` | Inaccurate Wave 2 shorthand descriptions | **Corrected verbatim from `WP1_ANTIGRAVITY_QA_REPORT.md` (`490b515`)** | Wave 2 summarized `WP1-F-01..F-04` hastily from memory; §4 below restores exact root causes, SQLSTATE codes, and file/line references, plus adds `f64d572` verification status. |
| **`IDA-01-001`** | CSRF token value leaked in `study4_dom_probe.js` | `MEDIUM` (Wave 1) | **`LOW` (Dev-Tooling)** *(MEDIUM if output shared)* | Manual Phase-1 DevTools script not shipped in Extension runtime. |
| **`IDA-02-003`** | `StorageService` unlocked async RMW (`9/10` lost) | `MEDIUM` (Wave 1) | **`MEDIUM` (Elevated — Top P1)** | Affects `setTabState`, `updateDiagnostics`, `updateSettings` (privacy toggles) under real Chromium async IPC. |
| **`IDA-02-004`** | `Util.scrubSensitive()` bypass (Unicode Vietnamese email, cookies, API keys) | `MEDIUM` (Wave 1) | **`MEDIUM` (Confirmed)** | Leaks learner PII/tokens when diagnostics are exported for support. |
| **`WP1-F-07`** | `testData` monotonicity & review-log isolation | `LOW` (initial draft) | **`MEDIUM` (Confirmed → FIXED in `f64d572`)** | Re-evaluated in `WP1_ANTIGRAVITY_QA_REPORT.md` because `testData=true` reviews contaminated real items' SRS & progress views. |

---

## 3. Codex Independent Support Findings (`origin/codex/independent-support:lac-copilot/docs/qa/FINDINGS.md`)

| Normalized ID | Source File & Commits | Severity (Codex) | Status @ `decfbc8` | Status @ `f64d572` (WP1.1) | Verification Evidence |
|---|---|---|---|---|---|
| **`CODEX-QA-01`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa` → fixed `143db49`) | `LOW` (P3) | `HISTORICAL_FIXED` | `HISTORICAL_FIXED` | `IDA-03` (`P03-06`): invalid calendar dates rejected `5/5`. |
| **`CODEX-QA-02`** | `lac-copilot/docs/qa/FINDINGS.md` (fixed `143db49`) | `MEDIUM` (P2) | `PARTIAL_FIXED` *(gaps → `IDA-02-004`)* | `PARTIAL_FIXED` *(gaps → `IDA-02-004`)* | Basic ASCII scrubbed; Unicode/cookies/API keys bypass (`P02-04`). |
| **`CODEX-QA-03`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`, `143db49`, `f145047`) | `MEDIUM` (P2) | `STILL_OPEN` | **`STILL_OPEN`** | `IDA-04` (`P04-07`): `eos.try_timestamptz` rejects lowercase `t`/`z` (`2026-03-02t00:00:00z`) while accepting `2026-03-02T00:00Z`. `0001` untouched in `f64d572`. |
| **`CODEX-QA-04`** | `lac-copilot/docs/qa/FINDINGS.md` (`c6914fa`, `143db49`, `f145047`) | `LOW` (P3) | `STILL_OPEN` | **`STILL_OPEN`** | `IDA-04` (`P04-07`): `central-db/scripts/perf.mjs:120` hardcodes Postgres image string. Untouched in `f64d572`. |
| **`CODEX-QA-05`** | `lac-copilot/docs/qa/FINDINGS.md` (`4a4cade`, `143db49`, `f145047`) | `LOW` (P3) | `STILL_OPEN` | **`STILL_OPEN`** | `IDA-06` (`P06-04`): `backend/scripts/serve-frontend.mjs` returns `404` on `/favicon.ico`. Untouched in `f64d572`. |

---

## 4. Antigravity WP1 QA Findings (`origin/antigravity/qa-phase6b-wp1:WP1_ANTIGRAVITY_QA_REPORT.md` @ `490b515`)

*(All descriptions below are corrected verbatim against `WP1_ANTIGRAVITY_QA_REPORT.md` and independently re-verified against **WP1.1 `f64d572`** in `IDA-08`.)*

| Normalized ID | Severity | File / Line (`decfbc8`) | Status @ `decfbc8` | Status @ `f64d572` (WP1.1) | Root-Cause Link | Exact Summary & `f64d572` Verification |
|---|---|---|---|---|---|---|
| **`WP1-F-01`** | **`CRITICAL`** | `20261218000100_knowledge_bank_v2.sql:215,235` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | GDPR account deletion (`eos.delete_my_account_data`), `DELETE FROM auth.users`, and `DELETE FROM eos.devices` ALL crashed & rolled back with **`42501: eos:review_log_append_only`** whenever a user had ≥1 row in `eos.knowledge_review_log`, because FK `ON DELETE SET NULL (source_device_id)` fired the unconditional `BEFORE UPDATE` trigger. **Verified fixed in `f64d572`** (`P08-05` + pgTAP `080` 50/50: `SECURITY DEFINER` trigger permits only `ON DELETE SET NULL` when device no longer exists; unauthorized edits still raise `42501`). |
| **`WP1-F-02`** | **`HIGH`** | `20261218000100_knowledge_bank_v2.sql:255,273`, `reviewLog.js` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | 32-bit integer overflow (**`22003: integer out of range`**) in `eos.srs_replay` / `eos.knowledge_srs_replay` on the 20th consecutive `'good'` review (`iv int := 0`, `18,673,833 * 250 > INT4_MAX`) plus missing `maxIntervalDays` cap in `reviewLog.js`, permanently breaking JS↔SQL parity. **Verified fixed in `f64d572`** (`P08-04` 25× `good` = `3650d` JS==SQL + `W4` 10,000× `good`). |
| **`WP1-F-03`** | **`HIGH`** | `central-db/scripts/remote.mjs:270`, `WP1_G1_MIGRATION_PLAN.md §1.3` | `STILL_OPEN` | **`FIXED_IN_WP1_1_LOCAL`** *(remote verify awaits G1 PAT)* | `RC-REMOTE-SCRIPT-DRIFT` | `WP1_G1_MIGRATION_PLAN.md` was guaranteed to fail on `english-os-dev`: **(a)** `remote.mjs:270` required `eos_api.login === false` whereas post-Phase-5B `english-os-dev` has `LOGIN = true`; **(b)** §1.3 assumed reuse of revoked Phase 5B PAT (`C10`, HTTP 401); **(c)** lacked Free-Tier restorable backup rehearsal. **Verified fixed locally in `f64d572`** (`--stage post-5b`, fresh short-lived PAT plan, `g1-restore-rehearsal.mjs`, `G1R-1..3` 3/3 under `eosdb`). |
| **`WP1-F-04`** | `MEDIUM` | `lac-copilot/extension/src/background/jsonExport.js:207-226` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | **`RC-ORPHAN-REVIEWLOG`** *(absorbs `IDA-03-006`)* | `JsonExport.importText`/`importBundle` failed to recompute `learningStatus` and `mastery` when replaying imported `reviewLog` (leaving `learningStatus='new', mastery.level=0` despite `srs.intervalDays=50`) **AND** persisted orphan `reviewLog` records whose `knowledgeId` does not exist. **Verified fixed in `f64d572`** (`P08-05` + `R04-1..6`: recomputes via `ReviewLog.replay` + atomically rejects `orphan_review_log`). |
| **`WP1-F-05`** | `MEDIUM` | `20261218000100_knowledge_bank_v2.sql:428` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | `provenance_immutable` falsely rejected valid updates when optional keys (`ruleId`, `inputHash`, `signal`) were explicitly sent as `null` (missing `jsonb_strip_nulls`). **Verified fixed in `f64d572`** (`P08-05` + `PROBE-E` + `080 R4`). |
| **`WP1-F-06`** | `MEDIUM` | `20261218000100_knowledge_bank_v2.sql:420-421` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | `knowledge_precheck` lacked advisory lock on the 20,000-entry user cap, allowing multi-device concurrent batches to exceed 20,000 (`20,009`). **Verified fixed in `f64d572`** (`pg_advisory_xact_lock`, `wp1_1_concurrency` `W1`/`W1b`/`W2`/`W3` 5/5 PASS). |
| **`WP1-F-07`** | `MEDIUM` *(re-eval from LOW)* | `20261218000100_knowledge_bank_v2.sql` (`ingest_review_log`, `v_knowledge_progress`, `knowledge_srs_replay`) | `STILL_OPEN` | **`FIXED_IN_WP1_1`** *(client knowledge `testData` monotonicity logged as TD-4)* | `RC-TESTDATA-ISOLATION` | Broke `testData` monotonicity/isolation: `ingest_review_log` silently dropped `testData: false→true` on duplicate `reviewId`; `v_knowledge_progress` omitted `WHERE k.test_data = false`; `knowledge_srs_replay` replayed `r.test_data = true` onto real `k.test_data = false` items. **Verified fixed in `f64d572`** (`P08-05`: `review_conflict` + `test_data_mismatch` + `R07-1..3`). |
| **`WP1-F-08`** | `LOW` | `backend/tests/frontend.test.js:20` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | `cd backend && npm test` threw `MODULE_NOT_FOUND ('playwright')` when `NODE_PATH` was unset. **Verified fixed in `f64d572`** (`requireExt('playwright')`). |
| **`WP1-F-09`** | `LOW` | `20261218000100_knowledge_bank_v2.sql` (`eos.sync_status`) | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | — | `eos.sync_status` immediately set `upgradeRecommended: true` for `0.3.1` devices post-G1 before `0.4.0` was releasable. **Verified fixed in `f64d572`** (`P08-03`: `upgradeRecommended=false, recommendedExtensionVersion=null`). |
| **`WP1-F-10`** | `LOW` | `lac-copilot/tests/e2e/extension.e2e.test.js:135` | `ENV_ONLY` | **`ENV_ONLY` (Mitigated in `e2e.js`)** | — | Chromium 147 `ctx.route` 302 redirect behavior (`navType="reload"`); proven non-regression on `14653aa` & `decfbc8`. Mitigated via local HTTPS fixture server in `f64d572` `e2e.js` (not re-executed on Chromium 147 in IDA-08). |

---

## 5. Independent Deep Audit Findings — Complete Wave 1 + Wave 2 + Wave 3 (`IDA-01` .. `IDA-08`)

### A. Active `STILL_OPEN` Findings on `WP1.1 (f64d572)` (37 Active IDA Findings: 7 HIGH, 18 MEDIUM, 12 LOW)

*(Ordered by Severity, then Audit ID. Every finding below was verified present at `decfbc8` and remains unfixed at `f64d572` unless introduced in `f64d572`.)*

| ID | Audit & Commit | Severity | Status @ `decfbc8` | Status @ `f64d572` (WP1.1) | Root-Cause Group | File / Line | Summary |
|---|---|---|---|---|---|---|---|
| **`IDA-02-002`** | IDA-02 (`f7d5fee`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `lac-copilot/.../db.js:90-101` | `db.onversionchange` closes handle without clearing `this._p` (no `onclose`) → permanent `InvalidStateError` wedge on upgrade (`v0.3.1 → v0.4.0`). |
| **`IDA-03-001`** | IDA-03 (`8947af3`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | `RC-TESTDATA-ISOLATION` | `sessionTracker.js:1407-1420`, `jsonExport.js:21-27` | `flagTestData(true)` omits child cascade → `buildBundle(includeTestData: false)` emits orphan events → backup unimportable (`orphan_event`). |
| **`IDA-03-002`** | IDA-03 (`8947af3`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `sessionTracker.js:112-128, 824, 1345-1366` | `saveManualResult(sessionId=null)` writes `Result.testId=null` (poisons backup schema); `maxKnownResultNum` includes manual/`testData` and blocks lower real exam submissions. |
| **`IDA-04-001`** | IDA-04 (`3835687`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `0007_ingestion.sql:793-805, 945-951` | 2-device concurrent first-insert of same entity collides on PK (`23505`) and returns **`retryable: false`** (`constraint:*_pkey`), permanently dead-lettering valid sync records. |
| **`IDA-04-002`** | IDA-04 (`3835687`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `0007_ingestion.sql:778, 812-825, 937-941` | `apply_snapshot` strips `_tags`/`_children` before equality check → tags-only and intervals-only updates return `unchanged` (`acked`) and **silently drop child updates**. |
| **`IDA-05-001`** | IDA-05 (`65b0d3a`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `app.js:108-121`, `0008:107-120`, `0005:69` | Account deletion Phase-2 retry hits `SQLSTATE 23503` (`privacy_requests_user_id_fkey`) after Phase 1 deleted `eos.profiles` → permanent retry deadlock; user can never delete Auth account. |
| **`IDA-05-002`** | IDA-05 (`65b0d3a`) | **`HIGH`** | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(WP1.2)* | — | `cloudSync.js:540-562`, `syncPolicy.js:51` | `EOS10` `_handleResync` uses `Math.min(clearedAt, this.now())` → fast-clock (`+15m`) device **resurrects wiped server data** right after `acknowledge-generation`. |
| **`IDA-01-002`** | IDA-01 (`ee3d369`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `selectorConfig.js:14-25` | Route regexes require trailing `/` → `/tests/<id>/practice` & `/start` misclassified as `TEST_INFO`. |
| **`IDA-01-003`** | IDA-01 (`ee3d369`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-RESULT-SUMMARY-BOUNDS` | `util.js:33-37`, `resultParser.js:150, 195-218` | `parsePercent` & `manualSummary` allow negative / >100% scores; drifted `.incorrect` maps to `'unanswered'`. |
| **`IDA-02-003`** | IDA-02 (`f7d5fee`) | `MEDIUM` *(Top P1)* | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `storageService.js:53-59, 104-110, 122-128` | Unlocked async RMW loses `9/10` concurrent writes (`updateDiagnostics`, `setTabState`, `updateSettings`). |
| **`IDA-02-004`** | IDA-02 (`f7d5fee`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | *(extends `CODEX-QA-02`)* | `util.js:141-158` | `scrubSensitive()` bypassed by Unicode Vietnamese emails, spaced passwords, `x-api-key`, `cookie`. |
| **`IDA-02-005`** | IDA-02 (`f7d5fee`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `eventQueue.js:26, 35` | Finite `ts = 1e16` throws uncaught `RangeError: Invalid time value`, aborting ingest batch. |
| **`IDA-03-003`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `timeAccumulator.js:80-81, 120-135` | Backward clock jump drops study time (`180s` lost) and drags `lastInteractionTs`/`quietAnchor` backward. |
| **`IDA-03-004`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-TESTDATA-ISOLATION` | `views.js:128-130, 184, 186` | 25h DST fall-back drops `23:00–23:59` (`0ms` vs PG17 `1800000ms`); midnight session contradiction; `knowledgeCount` includes `testData`. |
| **`IDA-03-005`** | IDA-03 (`8947af3`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `sessionTracker.js:694-696, 1114-1126` | `onTabRemoved()` and same-tab `_enterExam()` ignore `SUBMIT_PENDING` sessions. |
| **`IDA-04-003`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** *(20k cap fixed by `WP1-F-06`; 20-device cap still open)* | — | `0002:99-104` | Concurrent `register_device` bypasses 20-device cap (`27` active). *(Note: 20k knowledge cap was fixed via advisory lock in `WP1-F-06` @ `f64d572`.)* |
| **`IDA-04-004`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-RESULT-SUMMARY-BOUNDS` | `0001:244`, `0009:125-159` | `result_summary_error` permits `-1e9..+1e9`, allowing `150%`/`999%` scores to corrupt `v_practice_accuracy` & pooled summary. |
| **`IDA-04-005`** | IDA-04 (`3835687`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-TESTDATA-ISOLATION` | `0009:125-196` | Child `exam_results`/`review_items` of `test_data=true` sessions leak into analytics; `v_knowledge_duplicates` includes `test_data` & falsely flags distinct-`sense_key` homographs. |
| **`IDA-05-003`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-TESTDATA-ISOLATION` | `routes.js:317-323` | `GET /v1/analytics/overview` claims `testDataExcluded: true` while counting `test_data = true` knowledge/review_items/notes. |
| **`IDA-05-004`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `app.js:23, 126-130`, `ratelimit.js:31-48` | Leftmost `X-Forwarded-For` spoofing bypasses IP rate limiter (`20/20` OK vs `limit=5`) & enables bucket eviction. |
| **`IDA-05-005`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `routes.js:372`, `0010:319` | New user without `eos.profiles` row receives `dataGeneration: 0` from manifest, rejected `400` (`min: 1`) by `export/{section}`. |
| **`IDA-06-001`** | IDA-06 (`159bd7c`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `backend/.../eos/db.js:23-36` | Duplicate `?sslmode=verify-full&sslmode=disable` passes fail-closed check while `pg` parses `ssl: false` (cleartext downgrade); case-sensitive param strip. |
| **`IDA-06-002`** | IDA-06 (`159bd7c`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-REMOTE-SCRIPT-DRIFT` | `backend/scripts/remote-deploy.mjs:80-84` | Hardcodes `r.v === '0.2.0' && r.n === 10` as blocking check → blocks backend deploy immediately after G1 (`0011`). |
| **`IDA-07-001`** | IDA-07 (`aceea68`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-V36-OVERLAY-INHERITANCE` | `english-os-v3.6-animated-lac.html:82,98` *(inherited by V3.7 & V2)* | Daily Discovery `daily()` reads `a[3]` (hex color `#f9e6ef`) as `readingURL` (`UX-OBS-3`) and `b[4]` (article URL) as YouTube query instead of `a[4]` / `b[5]`. Patch in V3.7/V3.8 overlay. |
| **`IDA-07-003`** | IDA-07 (`aceea68`) | `MEDIUM` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `frontend/prototype6/proto.js:56-70,911` | Prototype V2 drifts from `ADR-0006` (`localeCompare` vs `COLLATE "C"`, float `Math.round` vs integer floor, no `MAX_INTERVAL_DAYS`) and omits `isContentEditable` in shortcut guard. |
| **`IDA-01-001`** | IDA-01 (`ee3d369`) | `LOW` *(re-eval)* | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `study4_dom_probe.js:22-31` | Manual DevTools probe leaks `csrfmiddlewaretoken` `value` attr into output JSON/clipboard. |
| **`IDA-01-004`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `domObserver.js:47` | Unescaped `pane.id` in `querySelector` throws `SyntaxError`. |
| **`IDA-01-005`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `pageMonitor.js:115` | `readTimeLimitMin` coerces `""`/`null` to `0` instead of `null`. |
| **`IDA-01-006`** | IDA-01 (`ee3d369`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `pageDetector.js:170` | `/tests/analytics/` ignores `errorish`/`loggedOut` signals. |
| **`IDA-02-006`** | IDA-02 (`f7d5fee`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `util.js:70-78` | `deepMerge` lacks `__proto__`/`constructor`/`prototype` key guard (`mergedProtoPolluted=true`, global safe). |
| **`IDA-02-007`** | IDA-02 (`f7d5fee`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `service-worker.js:302-307, 330-333` | Cold-start reads (`GET_TAB_VIEW`, `GET_OVERVIEW`, `LIST_KNOWLEDGE`) bypass `boot()`/`exclusive()`. |
| **`IDA-04-006`** | IDA-04 (`3835687`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `0008:107-120`, `0010:68-73` | `delete_my_account_data()` leaves deleted user's UUID in `eos.api_rate_counters.bucket_key`. |
| **`IDA-06-003`** | IDA-06 (`159bd7c`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `central-db/scripts/remote.mjs:169-180` | `buildMigrationRequest` does not reject top-level `BEGIN`/`COMMIT` breaking single-request atomicity. |
| **`IDA-06-004`** | IDA-06 (`159bd7c`) | `LOW` *(Ops)* | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | — | `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md` | Open Phase 5B ops items (`C7` unscheduled `run_maintenance`, `C11` open signup) compound Free-Tier storage/abuse risk. |
| **`IDA-07-002`** | IDA-07 (`aceea68`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-V36-OVERLAY-INHERITANCE` | `english-os-v3.6-animated-lac.html:102,120-124` | Clicking LAC mascot twice leaves mood stuck at `happy` instead of toggling back to `normal` (`UX-OBS-4`). Patch in V3.8 overlay. |
| **`IDA-07-004`** | IDA-07 (`aceea68`) | `LOW` | `NEW \| STILL_OPEN` | **`STILL_OPEN`** | `RC-V36-OVERLAY-INHERITANCE` | `english-os-v3.6-animated-lac.html:23,64` | V3.6 `store()` lacks `try/catch` and throws uncaught `QuotaExceededError` on `toggleTheme()` / checklist clicks. Patch in V3.7/V3.8 overlay. |
| **`IDA-08-001`** | IDA-08 (`b2899ad`) | `LOW` | `N/A` *(added in `f64d572`)* | **`STILL_OPEN`** | — | `central-db/tests/node/g1_restore_rehearsal.test.js:44` | Hardcodes Docker container name `'eosdb'` instead of reading `process.env.EOS_DOCKER_CONTAINER || 'eosdb'`, breaking `G1R-1..3` in isolated CI containers. |

### B. Historical-Fixed & Merged Duplicate Entries

| ID | Audit & Commit | Original Severity | Lifecycle Status | Notes |
|---|---|---|---|---|
| **`IDA-02-001`** | IDA-02 (`f7d5fee`) | `HIGH` (hist) | `NEW \| HISTORICAL_FIXED` (`9f3e55a`) | Content-script `LAC_EXPORT`/`DIAGNOSTICS`/`OVERVIEW` privilege escalation on `b14868e`/`6762ad2`; fixed via `TAB_ALLOWED` on `decfbc8` & `f64d572`. |
| **`IDA-03-006`** | IDA-03 (`8947af3`) | `LOW` | `MERGED_DUPLICATE` → **`WP1-F-04`** (`FIXED_IN_WP1_1`) | Same root cause (`RC-ORPHAN-REVIEWLOG`) in `jsonExport.js:208-227`. Closed cleanly when `WP1-F-04` was verified fixed in `f64d572`. |

---

## 6. Consolidated Tally (Deduplicated, Pinned to `WP1.1 f64d572`)

| Source / Bucket | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|
| **Active `STILL_OPEN` IDA Findings @ `f64d572`** | 0 | **7** | **18** | **12** | **37** *(excl. 1 hist-fixed + 1 merged dup)* |
| **Active `STILL_OPEN` Codex Findings @ `f64d572`** | 0 | 0 | **1** (`QA-03`) | **2** (`QA-04`, `QA-05`) | **3** |
| **WP1 QA Findings (`WP1-F-01..F-09`) @ `f64d572`** | 0 open *(1 FIXED)* | 0 open *(2 FIXED)* | 0 open *(4 FIXED)* | 0 open *(2 FIXED)* | **0 open (9 FIXED)** |
| **Environment-Only (`WP1-F-10`)** | 0 | 0 | 0 | 1 (`ENV_ONLY`) | **1** |
| **Historical Fixed / Merged Duplicates (`IDA-02-001`, `IDA-03-006`, `CODEX-QA-01/02`)** | 0 | 1 | 1 | 2 | **4** |
| **TOTAL ACTIVE `STILL_OPEN` BACKLOG @ `f64d572`** | **0** | **7** | **19** | **14** | **40** |
