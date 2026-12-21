# ENGLISH OS — Normalized Finding Registry (3-Checkpoint: WP1 `decfbc8` → WP1.1 `f64d572` → WP1.2 `4c8db4c`)

- **Last Updated (UTC):** 2026-12-21 *(IDA Campaign Closed — PO Approved Wave 3 @ `8e40d77`)*
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Verification Checkpoints (3-Column Lifecycle Tracking):**
  - **WP1 Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`)
  - **WP1.1 Checkpoint:** `f64d572bf793f01652746f18d97af72543601bab` (`f64d572`, `feature/phase6b-wp1`)
  - **WP1.2 Checkpoint:** `4c8db4c79a6229ba5394326766abeb061dfe71d8` (`4c8db4c`, `feature/phase6b-wp1-2`; handoff `43ef851`; Codex WP1.2 CONDITIONAL PASS @ `f3cf7d2`)
- **G1 Scope Update (PO Decisions Q1 & Q2):** G1 expanded to **`0011 + 0012 + 0013` (DB `0.3.2`)**; migration **`0013` is NOT YET INDEPENDENTLY AUDITED**; **G1 remains `NO-GO`** (not authorized for execution).
- **Machine-Readable Companion:** `docs/ida/findings-registry.json` (synced 1:1 with this document).
- **Evidence Standard:** **Zero** finding is marked fixed on `4c8db4c` without direct independent test/probe execution on `4c8db4c` (see `WP1_2_ANTIGRAVITY_REQA_REPORT.md`).

---

## 1. Root-Cause Deduplication & Merge Map

| Root-Cause Group | Primary Tracking ID | Merged / Linked IDs | Shared Root Cause & Current Status @ `4c8db4c` |
|---|---|---|---|
| **`RC-ORPHAN-REVIEWLOG`** | **`WP1-F-04`** *(FIXED in `f64d572`)* | **`IDA-03-006`** *(merged duplicate, CLOSED)* | `jsonExport.js` lacked `reviewLog[].knowledgeId` referential check & mastery recompute. Closed atomically in `f64d572`; regression verified in `4c8db4c`. |
| **`RC-TESTDATA-ISOLATION`** | **`IDA-03-001`** *(Ext)* + **`IDA-04-005`** *(DB)* + **`IDA-05-003`** *(API)* | `IDA-03-004(c)`, `WP1-F-07` *(FIXED in `f64d572`)* | End-to-end `testData` propagation & filtering across Extension, Postgres views, and `/v1/analytics/overview`. All 4 layers verified fixed locally in `f64d572` + `4c8db4c` (DB effective at G1; API effective at backend deploy). |
| **`RC-RESULT-SUMMARY-BOUNDS`** | **`IDA-01-003`** *(Ext)* + **`IDA-04-004`** *(DB)* | **`WP12-F-01`** *(new LOW edge case)* | Numeric bounds (`0..100%`, `correct/wrong/skipped <= total`) fixed in both JS & SQL in `4c8db4c`. Minor edge gap `attemptedCount <= totalQuestions` tracked as `WP12-F-01` (LOW). |
| **`RC-REMOTE-SCRIPT-DRIFT`** | **`WP1-F-03`** *(DB script, FIXED in `f64d572`)* + **`IDA-06-002`** *(Backend script, FIXED in `4c8db4c`)* | — | Both `central-db/scripts/remote.mjs` (`--stage post-5b`, `10/11/12`) and `backend/scripts/remote-deploy.mjs` (`10/0.2.0`, `11/0.3.0`, `12/0.3.1`) are now aligned. |
| **`RC-V36-OVERLAY-INHERITANCE`** | **`IDA-07-001`** + **`IDA-07-002`** + **`IDA-07-004`** | `UX-OBS-1`, `UX-OBS-3`, `UX-OBS-4` | Immutable baseline `english-os-v3.6-animated-lac.html` defects propagate to V3.7 & Prototype V2; must be patched in V3.7/V3.8 overlay without editing V3.6. |

---

## 2. Severity Re-Evaluation & Correction Log

| ID | Topic | Original Severity / Text | Updated Severity / Correction | Rationale |
|---|---|---|---|---|
| **`WP1-F-01`..`F-04`** | Wave 2 placeholder summaries | Inaccurate Wave 2 shorthand | **Corrected verbatim from `WP1_ANTIGRAVITY_QA_REPORT.md` (`490b515`)** | Restored exact root causes, SQLSTATE codes, and file/line references. |
| **`IDA-01-001`** | CSRF token value in `study4_dom_probe.js` | `MEDIUM` (Wave 1) | **`LOW` (Dev-Tooling)** → **`FIXED_IN_WP1_2`** | Manual Phase-1 DevTools script; fixed in `aa7ca31` (`4c8db4c` `leaked=[]`). |
| **`IDA-02-003`** | `StorageService` unlocked RMW (`9/10` lost) | `MEDIUM` (Elevated P1) | **`MEDIUM`** → **`FIXED_IN_WP1_2`** | Per-key async lock queue verified `10/10` persisted (`P02-03`). |
| **`WP1-F-07`** | `testData` monotonicity & review-log isolation | `LOW` (initial draft) | **`MEDIUM`** → **`FIXED_IN_WP1_1`** | Fixed in `f64d572` and regression-verified on `4c8db4c`. |

---

## 3. Codex Independent QA Findings (`FINDINGS.md`, `WP1_1_CODEX_QA_REPORT.md` @ `214412f`, `WP1_2_CODEX_QA_REPORT.md` @ `f3cf7d2`)

| Normalized ID | Severity | File / Commits | `decfbc8` (WP1) | `f64d572` (WP1.1) | **`4c8db4c` (WP1.2)** | Independent Verification Evidence |
|---|---|---|---|---|---|---|
| **`CODEX-QA-01`** | `LOW` | `FINDINGS.md` (`143db49`) | `HISTORICAL_FIXED` | `HISTORICAL_FIXED` | **`HISTORICAL_FIXED`** | `P03-06` PASS (`5/5` invalid dates rejected). |
| **`CODEX-QA-02`** | `MEDIUM` | `FINDINGS.md` (`143db49`) | `PARTIAL_FIXED` | `PARTIAL_FIXED` | **`CLOSED_VIA_IDA-02-004`** | Remaining Unicode/cookie/API-key bypasses closed in `4c8db4c` (`P02-04` PASS). |
| **`CODEX-QA-03`** | `MEDIUM` | `0001` / `0012` `try_timestamptz` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P04-07` & pgTAP `090 S1` PASS (RFC 3339 `t`/`z` parity with `SchemaValidator`). |
| **`CODEX-QA-04`** | `LOW` | `central-db/scripts/perf.mjs` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P04-07` (`literal=false`) & `PE1..5` PASS (`perf-env.mjs` checks `system_identifier`). |
| **`CODEX-QA-05`** | `LOW` | `backend/scripts/serve-frontend.mjs` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P06-04` (`GET /favicon.ico` → `204`) & `OPS6` PASS. |
| **`CX-WP11-01`** | `MEDIUM` | `lac-copilot/extension/src/background/jsonExport.js` (`214412f`, `f3cf7d2`) | `STILL_OPEN` | `STILL_OPEN` | **`STILL_OPEN`** *(assigned to Claude Code Track A+B)* | `JsonExport.importBundle` omits the 10,000 reviews/item post-merge cap (enforced by `SessionTracker.appendReview` & migration `0011`). Reproduced by Codex on `decfbc8`, `f64d572`, and `4c8db4c` (`f3cf7d2`, `tests/codex/wp11-local.cjs`: 3,492,392-byte JSON bundle stored 10,001 reviews for 1 item). |

---

## 4. Antigravity WP1 QA Findings (`WP1_ANTIGRAVITY_QA_REPORT.md` @ `490b515`)

| Normalized ID | Severity | File / Line (`decfbc8`) | `decfbc8` (WP1) | `f64d572` (WP1.1) | **`4c8db4c` (WP1.2)** | Exact Summary & Verification |
|---|---|---|---|---|---|---|
| **`WP1-F-01`** | **`CRITICAL`** | `0011_knowledge_bank_v2.sql:215,235` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | GDPR `delete_my_account_data`, `DELETE auth.users`, `DELETE eos.devices` crashed `42501: eos:review_log_append_only` via FK `ON DELETE SET NULL`. Verified fixed (`f64d572` & `4c8db4c` pgTAP `080` 50/50 + `PROBE-B1..B3`). |
| **`WP1-F-02`** | **`HIGH`** | `0011:255,273`, `reviewLog.js` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `INT4` overflow (`22003`) in `eos.srs_replay` on 20th `'good'` review + missing `maxIntervalDays` cap. Verified fixed (`3650d` JS==SQL parity, `W4` PASS on `f64d572` & `4c8db4c`). |
| **`WP1-F-03`** | **`HIGH`** | `remote.mjs:270`, `WP1_G1_MIGRATION_PLAN.md §1.3` | `STILL_OPEN` | `FIXED_IN_WP1_1_LOCAL` | **`FIXED_IN_WP1_1_LOCAL`** | `remote.mjs` asserted `eos_api.login === false` post-5B + revoked PAT assumption + Free-Tier restore rehearsal gap. Fixed locally (`--stage post-5b`, `G1R-1..3` 3/3; remote verify executes at G1). |
| **`WP1-F-04`** | `MEDIUM` | `jsonExport.js:207-226` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `importBundle` failed to recompute `learningStatus`/`mastery` from `reviewLog` AND persisted orphan `reviewLog` rows *(absorbs `IDA-03-006`)*. Verified fixed (`P03-06`, `R04-1..6` PASS). |
| **`WP1-F-05`** | `MEDIUM` | `0011:428` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `provenance_immutable` falsely rejected updates with explicit `null` optional keys (`ruleId: null`). Verified fixed (`PROBE-E`, `080 R4` PASS). |
| **`WP1-F-06`** | `MEDIUM` | `0011:420-421` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `knowledge_precheck` lacked advisory lock on 20k user cap. Verified fixed (`pg_advisory_xact_lock`, `W1..W3` PASS on `f64d572` & `4c8db4c`). |
| **`WP1-F-07`** | `MEDIUM` | `0011` (`ingest_review_log`, `v_knowledge_progress`, `knowledge_srs_replay`) | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `testData` monotonicity & review-log isolation broken (`false→true` dropped, `testData=true` replayed on real items). Verified fixed (`PROBE-G`, `R07-1..3` PASS). |
| **`WP1-F-08`** | `LOW` | `backend/tests/frontend.test.js:20` | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `MODULE_NOT_FOUND ('playwright')` without `NODE_PATH`. Verified fixed (`requireExt('playwright')`). |
| **`WP1-F-09`** | `LOW` | `0011` (`eos.sync_status`) | `STILL_OPEN` | `FIXED_IN_WP1_1` | **`FIXED_IN_WP1_1`** | `upgradeRecommended: true` emitted prematurely for `0.3.1` post-G1. Verified fixed (`PROBE-J` PASS). |
| **`WP1-F-10`** | `LOW` | `extension.e2e.test.js:135` | `ENV_ONLY` | `ENV_ONLY` | **`ENV_ONLY`** *(40/40 PASS on Chrome 147)* | Chromium 147 `ctx.route` 302 redirect behavior; local HTTPS fixture server mitigation verified **40/40 PASS** on Chromium 147 in WP1.2 Re-QA. |

---

## 5. Independent Deep Audit Findings (`IDA-01` .. `IDA-08` + `WP12-F-01..02`)

### A. Active `STILL_OPEN` & Cloud-Pending/Deferred Findings @ `4c8db4c` (9 Total: 0 HIGH, 3 MEDIUM, 6 LOW)

| ID | Audit & Commit | Severity | `decfbc8` (WP1) | `f64d572` (WP1.1) | **`4c8db4c` (WP1.2)** | File / Line | Summary |
|---|---|---|---|---|---|---|---|
| **`IDA-05-004`** | IDA-05 (`65b0d3a`) | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`CLOUD_PENDING_TD04`** *(code verified fixed locally)* | `app.js:131-155` | Leftmost XFF spoofing fixed in code (`xff-rightmost`, `P05-04`: `0/20`, `R05`: PASS); real Supabase Edge proxy header topology must be verified on dev after backend deploy (`TD-04`). |
| **`IDA-07-001`** | IDA-07 (`aceea68`) | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`STILL_OPEN`** *(Wave 3 / V3.8 overlay)* | `english-os-v3.6-animated-lac.html:82,98` | Daily Discovery `daily()` reads `a[3]` (`#f9e6ef`) as `readingURL` (`UX-OBS-3`) and `b[4]` (URL) as YouTube search query instead of `a[4]`/`b[5]`. Patch in V3.7/V3.8 overlay. |
| **`IDA-07-003`** | IDA-07 (`aceea68`) | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`STILL_OPEN`** *(Wave 3 / WP2)* | `frontend/prototype6/proto.js:56-70,911` | Prototype V2 drifts from `ADR-0006` (`localeCompare`, float `Math.round`, no `MAX_INTERVAL_DAYS`) and omits `isContentEditable` in shortcut guard. |
| **`IDA-06-004`** | IDA-06 (`159bd7c`) | `LOW` *(Ops)* | `STILL_OPEN` | `STILL_OPEN` | **`DEFERRED_OPS_TD01`** | `WP1_G1_MIGRATION_PLAN.md §6` | Open Phase 5B cloud ops (`C7` cron `run_maintenance`, `C11` signup policy, `C2` E7 cleanup); properly documented as `O1–O5` awaiting PO cloud approvals. |
| **`IDA-07-002`** | IDA-07 (`aceea68`) | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`STILL_OPEN`** *(Wave 3 / V3.8 overlay)* | `english-os-v3.6-animated-lac.html:102,120-124` | Clicking LAC mascot twice stays `happy` instead of toggling back to `normal` (`UX-OBS-4`). Patch in V3.8 overlay. |
| **`IDA-07-004`** | IDA-07 (`aceea68`) | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`STILL_OPEN`** *(Wave 3 / V3.8 overlay)* | `english-os-v3.6-animated-lac.html:23,64` | V3.6 `store()` lacks `try/catch` and throws uncaught `QuotaExceededError` on `toggleTheme()`. Patch in V3.7/V3.8 overlay. |
| **`IDA-08-001`** | IDA-08 (`b2899ad`) | `LOW` | `N/A` | `STILL_OPEN` | **`STILL_OPEN`** *(confirmed `R10`)* | `central-db/tests/node/g1_restore_rehearsal.test.js:44` | Hardcodes Docker container `'eosdb'` instead of `process.env.EOS_DOCKER_CONTAINER || 'eosdb'`. |
| **`WP12-F-01`** | WP1.2 Re-QA | `LOW` | `N/A` | `N/A` | **`STILL_OPEN`** *(new in `4c8db4c`, `R02`)* | `central-db/supabase/migrations/20261219000100_wp1_2_stabilization.sql:48-66` | `eos.result_summary_bounds_error` omits `attemptedCount <= totalQuestions` (`attemptedCount=9999` on `totalQuestions=10` returns `NULL`). Fix in `0013`. |
| **`WP12-F-02`** | WP1.2 Re-QA | `LOW` | `N/A` | `N/A` | **`STILL_OPEN`** *(new in `4c8db4c`, `R07`)* | `central-db/scripts/remote.mjs:210` | `transactionControlStatements` dollar-tag regex only matches ASCII (`[A-Za-z_]`), missing PostgreSQL Unicode tags (`$việt$`). |

### B. Verified `FIXED_IN_WP1_2` (`4c8db4c`) — 30 IDA Findings (7 HIGH, 15 MEDIUM, 8 LOW)

| ID | Audit | Severity | `decfbc8` (WP1) | `f64d572` (WP1.1) | **`4c8db4c` (WP1.2)** | Effective On Dev | Independent Verification on `4c8db4c` |
|---|---|---|---|---|---|---|---|
| **`IDA-02-002`** | IDA-02 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext *(+ `CU-02`)* | `P02-02` PASS; `D1` ×3 PASS (`db.js` + `authStore.js`). |
| **`IDA-03-001`** | IDA-03 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P03-01` PASS; `R08` PASS (`exportReimportOk=true`, 0 orphans). |
| **`IDA-03-002`** | IDA-03 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P03-02` PASS; **`R06` PASS** (true Part B manual `'999999999'` → real `'500001'` `COMPLETED`). |
| **`IDA-04-001`** | IDA-04 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-01` PASS (15 rounds); `MD1` & `R01` PASS (0 `23505`, 0 deadlock). |
| **`IDA-04-002`** | IDA-04 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-02` PASS (tags + intervals persisted); `MD4`/`MD5` PASS. |
| **`IDA-05-001`** | IDA-05 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 + deploy | `P05-01` PASS (`503→200`, 0 `23503`); `R09`, `S5`, `W12-1` PASS. |
| **`IDA-05-002`** | IDA-05 | **`HIGH`** | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext + deploy | `P05-02` PASS (`+15m` skew blocked); `R03`, `D3-1..5`, `W12-6` PASS. |
| **`IDA-01-002`** | IDA-01 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P01-02` PASS (routes without trailing `/` matched). |
| **`IDA-01-003`** | IDA-01 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P01-06` PASS (bounds & `.incorrect` mapping fixed). |
| **`IDA-02-003`** | IDA-02 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P02-03` PASS (`10/10` concurrent RMW persisted). |
| **`IDA-02-004`** | IDA-02 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P02-04` PASS (Unicode email, spaced password, `x-api-key`, `cookie` scrubbed). |
| **`IDA-02-005`** | IDA-02 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P02-05` PASS (`ts=1e16` clamped cleanly, 0 `RangeError`). |
| **`IDA-03-003`** | IDA-03 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P03-03` PASS (`lost=0ms` on 3m clock rollback). |
| **`IDA-03-004`** | IDA-03 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P03-04` PASS (25h DST `1800000ms`, midnight session consistent, `knowledgeCount` excludes `testData`). |
| **`IDA-03-005`** | IDA-03 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P03-05` PASS (`SUBMIT_PENDING` cleanly `INTERRUPTED` on tab close/re-entry). |
| **`IDA-04-003`** | IDA-04 | `MEDIUM` | `STILL_OPEN` | `PARTIAL_FIXED` *(F-06 20k only)* | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-03` PASS (`1/8` succeeded, exact `20/20` device cap); `MD8` PASS. |
| **`IDA-04-004`** | IDA-04 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-04` PASS (`150%`/`999%` rejected, `0` accepted); `S2` PASS *(minor `attemptedCount` edge → `WP12-F-01`)*. |
| **`IDA-04-005`** | IDA-04 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-05` PASS (`accuracy=0`, `reviewActivity=0`, `v_knowledge_duplicates=[]`); `S3`/`S4` PASS. |
| **`IDA-05-003`** | IDA-05 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | deploy | `P05-03` PASS (`counts={0,0,0}` for `testData=true`); `W12-2` PASS. |
| **`IDA-05-005`** | IDA-05 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | deploy | `P05-05` PASS (`generation=0` returns `200`); `W12-5` PASS. |
| **`IDA-06-001`** | IDA-06 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | deploy | `P06-01`, `OPS1..3`, **`R04` (9/9 attacks)**, `TLS1..4` ALL PASS (incl. `?host=`/`hostaddr`/`port`). |
| **`IDA-06-002`** | IDA-06 | `MEDIUM` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | tool | `P06-02` & `OPS4` PASS (`10/0.2.0`, `11/0.3.0`, `12/0.3.1` accepted). |
| **`IDA-01-001`** | IDA-01 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | tool | `P01-01` current code `leaked=[]`; `D1` PASS. |
| **`IDA-01-004`** | IDA-01 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P01-04` PASS (`CSS.escape` handles special `pane.id`). |
| **`IDA-01-005`** | IDA-01 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P01-05` PASS (`""`/`null` → `null`, not `0`). |
| **`IDA-01-006`** | IDA-01 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P01-03` PASS (`/tests/analytics/` 404+logged-out → `AUTH`). |
| **`IDA-02-006`** | IDA-02 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `P02-06` PASS (`mergedProtoPolluted=false`). |
| **`IDA-02-007`** | IDA-02 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | ext | `service-worker.js` `await bootReady` verified + `D1` PASS. |
| **`IDA-04-006`** | IDA-04 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | G1 (`0012`) | `P04-06` & `R09` PASS (`0` `uid:%` rows left in `api_rate_counters`). |
| **`IDA-06-003`** | IDA-06 | `LOW` | `STILL_OPEN` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | tool | `P06-03` & `OPS5` PASS (`EOS_TX_CONTROL` blocks top-level `BEGIN`/`COMMIT`; Unicode tag gap → `WP12-F-02`). |

### C. Historical-Fixed & Merged Duplicate Entries

| ID | Audit & Commit | Original Severity | `decfbc8` | `f64d572` | **`4c8db4c`** | Notes |
|---|---|---|---|---|---|---|
| **`IDA-02-001`** | IDA-02 (`f7d5fee`) | `HIGH` (hist) | `HISTORICAL_FIXED` | `HISTORICAL_FIXED` | **`HISTORICAL_FIXED`** | Content-script privilege escalation on `v0.1.0`/`v0.1.1`; fixed `9f3e55a`. |
| **`IDA-03-006`** | IDA-03 (`8947af3`) | `LOW` | `MERGED_DUPLICATE` | `MERGED_DUPLICATE` | **`MERGED_DUPLICATE`** | Same root cause (`RC-ORPHAN-REVIEWLOG`) as `WP1-F-04` (closed in `f64d572`). |

---

## 6. Consolidated 3-Checkpoint Disjoint Tally (`57` Total Tracked Findings)

| Lifecycle Bucket at **`WP1.2 (4c8db4c)`** | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|
| **Active `STILL_OPEN` Code/Test Findings @ `4c8db4c`** *(Wave 3 `IDA-07/08`, new `WP12-F-01/02`, Codex **`CX-WP11-01`**)* | 0 | **0** | **3** | **5** | **8** |
| **Cloud-Pending / Ops-Deferred @ `4c8db4c`** *(`IDA-05-004` `TD-04`, `IDA-06-004` `TD-01`)* | 0 | **0** | **1** | **1** | **2** |
| **Verified `FIXED_IN_WP1_2` (`4c8db4c`)** *(30 IDA Wave 1–2 + 3 Codex `QA-03..05`)* | 0 | **7** | **16** | **10** | **33** |
| **Verified `FIXED_IN_WP1_1` (`f64d572`)** *(`WP1-F-01..F-09`)* | **1** | **2** | **4** | **2** | **9** |
| **Environment-Only (`WP1-F-10` — 40/40 PASS on Chrome 147)** | 0 | 0 | 0 | 1 | **1** |
| **Historical Fixed / Merged Duplicates** *(`IDA-02-001`, `IDA-03-006`, `CODEX-QA-01`, `CODEX-QA-02`)* | 0 | 1 | 1 | 2 | **4** |
| **TOTAL TRACKED & NORMALIZED (`8 + 2 + 33 + 9 + 1 + 4 = 57`)** | **1** | **10** | **25** | **21** | **57** |
