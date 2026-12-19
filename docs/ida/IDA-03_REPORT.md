# IDA-03 — Independent Deep Audit Report: Phase 3 (Tracking, Time Recording, Exam Results & Knowledge Bank)

- **Audit ID:** `IDA-03` (Wave 1 — Phase 3 Tracking, Time, Exam Results, Knowledge & Backup/Migrations)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Historical Commit Audited:**
  - Phase 3 (`v0.2.0`): `aad77aaefd78900c55e600394cb985e442800216` (`aad77aa`)
- **Latest Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`, `lac-copilot@0.4.0`) — verified via `git ls-remote --heads origin` (no `WP1.1` pushed as of 2026-12-19T07:56Z).
- **Production Source Modified:** **NO** (0 production files modified; baseline `english-os-v3.6-animated-lac.html` untouched).
- **External Network / Real Data Used:** **NO** (100% synthetic fixtures, `fake-indexeddb`, isolated detached worktrees).

---

## 1. Executive Summary

Although Phase 3 (`aad77aa`) passes **170/170** historical regression tests (`143` unit + `27` DOM) and the latest baseline (`decfbc8`) passes **237/237** tests (`210` unit + `27` DOM), independent adversarial probing uncovered **6 NEW `STILL_OPEN` findings** — including **2 HIGH-severity data-integrity / backup-corruption defects** that remain unpatched on `decfbc8`:

- **2 HIGH (`STILL_OPEN` on `decfbc8`) — IMMEDIATE PO ALERT:**
  - **`IDA-03-001`**: `SessionTracker.flagTestData({ sessionId, testData: true })` flags ONLY the `sessions` record without cascading to its `events`, `results`, `notes`, or `reviewItems`. Exporting a backup with `includeTestData: false` drops the session while still exporting its pre-existing events (`testData: false`), causing `JsonExport.importBundle()` on restore to fail with `ImportError('orphan_event')` — **corrupting the entire backup file**. Confirmed on both `aad77aa` and `decfbc8`.
  - **`IDA-03-002`**: Dual defect in manual result handling & result matching:
    1. `saveManualResult({ sessionId: null, resultId, values })` falls back to the `PERSONAL` session (`testId: null`) and writes a `Result` with `testId: null` into IndexedDB — violating `DATA_SCHEMA` (`Result.testId` non-null numeric string) and **permanently breaking `VALIDATE_DATA` and every future JSON backup import (`schema_invalid`)**.
    2. `Batch.maxKnownResultNum()` takes the global maximum numeric `resultId` across ALL `results` (including `manual` and `testData: true` entries), and `matchResult()` hard-rejects (`decision: null`, `candidates: []`) any real exam submission with a lower `resultId` — even when `SUBMIT_NAVIGATION` + `same_tab` + `referrer_exam_page` are all verified.
- **3 MEDIUM (`STILL_OPEN` on `decfbc8`):**
  - **`IDA-03-003`**: `TimeAccumulator` backward clock jump (`-10m` NTP/OS sync) freezes `lastTs` in the future (losing 100% of study time until wall clock catches up: `180,000 ms` lost) while `interaction()`/`setVisible()`/`setAudio()` still overwrite `lastInteractionTs`/`visibleSince`/`audioStopTs` backwards, corrupting `quietAnchor` and losing `interactionMs` even after recovery.
  - **`IDA-03-004`**: `Views.learningTime()` uses `from + 24 * 3600000` instead of local next midnight (silently dropping `23:00–23:59` study on 25-hour DST fall-back days: `0 ms / 1,800,000 ms` counted); `Views.getOverview()` produces contradictory midnight-spanning metrics (`today.sessions = 0, sessionSumFocusedMs = 0` vs `uniqueFocusedMs = 1,800,000`) and includes `testData: true` entries in `knowledgeCount`.
  - **`IDA-03-005`**: `SessionTracker.onTabRemoved()` and same-tab `_enterExam()` only check `status === ST.ACTIVE`, leaving `SUBMIT_PENDING` sessions stuck open with `inst.endedAt = null` after tab close or same-tab exam restart until the 15-minute `sweep()` timeout.
- **1 LOW (`STILL_OPEN` on `decfbc8`):**
  - **`IDA-03-006`**: `JsonExport.importBundle()` rejects orphan `events` (`orphan_event`) but silently accepts and persists orphan `reviewLog` records whose `knowledgeId` does not exist in bundle or DB.
- **Verified Fixed / Verified Safe Controls:**
  - **`QA-01` (`KNOWN | HISTORICAL_FIXED`)**: Confirmed calendar date rollover (`2026-02-30`, `2025-02-29`) was accepted on `aad77aa` and is properly rejected on `decfbc8` (`5/5` cases pass).
  - **`P03-07` (`PASS`)**: `Migrations.run()` interrupt (`batchSize: 2, maxBatches: 1`), cursor persistence, resume, and idempotency verified cleanly (`r1.migrated=2, r2.migrated=5, r3.ran=0, allMigrated=true`).
  - **`P03-08` (`PASS`)**: `Compatibility.assess()` graceful degradation on IELTS Reading, TOEIC v2 missing DOM root, and ambiguous titles verified safely (`scaledScore` always disabled).

---

## 2. Regression & Adversarial Execution Matrix

### 2.1 Regression Suites Executed

| Snapshot | Version | Command | Unit Tests | DOM Tests | Status |
|---|---|---|---|---|---|
| `aad77aa` (Phase 3) | `v0.2.0` | `npm run test:unit && npm run test:dom` | 143/143 PASS | 27/27 PASS | **PASS (170/170)** |
| `decfbc8` (WP1 baseline) | `v0.4.0` | `npm run test:unit && npm run test:dom` | 210/210 PASS | 27/27 PASS | **PASS (237/237)** |

### 2.2 Independent Adversarial Probe Results (`scripts/ida/ida03-tracking-probes.mjs`)

- **Command:** `node scripts/ida/ida03-tracking-probes.mjs`
- **Fixtures:** `scripts/ida/fixtures/ida03-synthetic-data.json`
- **Summary:** `total=8 | PASS=2 | FAIL=6` (all 6 FAILs reproduce live defects on `decfbc8`).

| Probe ID | Target | Result | Finding ID | Lifecycle Status | Summary Evidence |
|---|---|---|---|---|---|
| `P03-01` | `flagTestData(true)` → `buildBundle(includeTestData: false)` → `importBundle()` | **FAIL** | `IDA-03-001` | `NEW \| STILL_OPEN` | `sessions=0, leakedEvents=2, importErr=orphan_event` on both `aad77aa` & `decfbc8` |
| `P03-02` | `saveManualResult(sessionId=null)` schema poison + `maxKnownResultNum` blocker | **FAIL** | `IDA-03-002` | `NEW \| STILL_OPEN` | `schema_invalid: /data/results/0/testId phải là string, nhận null` + real submit stuck `SUBMIT_PENDING, candidates=0` |
| `P03-03` | `TimeAccumulator` backward clock rollback (`-10m`) | **FAIL** | `IDA-03-003` | `NEW \| STILL_OPEN` | `during3mRollbackDeltaMs=0` (`180,000ms` lost), `lastInteractionTsDraggedBack=true`, `after10sRecoveryInteractionDeltaMs=0` |
| `P03-04` | `Views` midnight contradiction, 25h DST drop, `testData` `knowledgeCount` | **FAIL** | `IDA-03-004` | `NEW \| STILL_OPEN` | Midnight `sessions=0` vs `uniqueFocusedMs=1800000`; DST `countedMs=0/1800000`; `knowledgeCount=2` (expected `1`) |
| `P03-05` | `SUBMIT_PENDING` tab close + same-tab new exam supersede | **FAIL** | `IDA-03-005` | `NEW \| STILL_OPEN` | `afterTabRemoved(42): status=SUBMIT_PENDING, instEndedAt=null`; `afterSameTabNewExam: s1Status=SUBMIT_PENDING` |
| `P03-06` | `QA-01` date rollover (`aad77aa` vs `decfbc8`) + orphan `reviewLog` import | **FAIL** | `IDA-03-006` (+ `QA-01` fixed) | `NEW \| STILL_OPEN` (`QA-01`: `HISTORICAL_FIXED`) | `aad77aa feb30=true` → `decfbc8 5/5 pass`; `decfbc8 orphanReviewLogAccepted=1` |
| `P03-07` | `Migrations.run()` interrupt (`maxBatches=1`) + resume + idempotency | **PASS** | — | Verified Safe | `r1(done=false,migrated=2,cursorSaved=true), r2(done=true,migrated=5), r3(ran=0), allMigrated=true` |
| `P03-08` | `Compatibility.assess()` IELTS / TOEIC v2 / ambiguous degradation | **PASS** | — | Verified Safe | All 3 cases degraded safely; `scaledScore` always off |

---

## 3. Detailed Findings

### `IDA-03-001` — `flagTestData(true)` Leaves Child Events Unflagged, Permanently Corrupting `includeTestData: false` Backups

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`aad77aa` through `decfbc8`)
- **Location:**
  - `lac-copilot/extension/src/background/sessionTracker.js:1413-1420` (`flagTestData`)
  - `lac-copilot/extension/src/background/jsonExport.js:21-27, 156-167` (`buildBundle`, `importBundle`)
- **Reproduction:** Run `node scripts/ida/ida03-tracking-probes.mjs` (`P03-01`). Record an exam session, call `tracker.flagTestData({ sessionId, testData: true })`, export with `includeTestData: false`, then import into a clean DB via `JsonExport.importBundle()`.
- **Expected:** Either `flagTestData()` cascades `testData` to the session's `events`, `results`, `notes`, and `reviewItems`, OR `buildBundle(includeTestData: false)` excludes child records belonging to excluded sessions so the exported bundle is 100% self-consistent and importable.
- **Actual:**
  - `decfbc8`: `sessions=0, leakedEvents=2, importErr=orphan_event: Có event không thuộc phiên nào`
  - `aad77aa`: `sessions=0, leakedEvents=2, importErr=orphan_event`
- **Impact:** Any user who marks a practice/test session as `testData` and creates a clean backup (`includeTestData: false`) gets a **silently broken backup file** that fails completely when restored (`importBundle` is atomic and aborts the entire restore on `orphan_event`).
- **Recommended Fix:**
  1. In `flagTestData()`, cascade `testData` flag to all `events` (`bySession`), `notes` (`bySession`), `reviewItems` (`bySession`), and linked `result` in the same transaction.
  2. As defense-in-depth in `JsonExport.buildBundle()`, filter `events`, `notes`, and `reviewItems` against the exported `sessionIds` set when `includeTestData === false`.

---

### `IDA-03-002` — `saveManualResult` Without Exam Session Poisons Backup Schema & `maxKnownResultNum` Permanently Blocks Valid Submissions

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`aad77aa` through `decfbc8`)
- **Location:**
  - `lac-copilot/extension/src/background/sessionTracker.js:1351-1366` (`saveManualResult`)
  - `lac-copilot/extension/src/background/sessionTracker.js:112-128, 824, 846-848` (`maxKnownResultNum`, `matchResult`)
- **Reproduction:** Run `P03-02` in `ida03-tracking-probes.mjs`.
  - Part A: Call `tracker.saveManualResult({ sessionId: null, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } })`, then call `JsonExport.buildBundle()` + `JsonExport.validateBundle()`.
  - Part B: Record a real exam session (`testId: '1001'`), fire `SUBMIT_INTENT` + `SUBMIT_NAVIGATION`, then enter `RESULT` page `resultId: '500001'` (`< 999999999`) with `sameTab=true, referrerFromExam=true, navType='navigate'`.
- **Expected:**
  - Part A: `saveManualResult` validates `resultId` (`^\d{1,15}$`) and requires a valid numeric `testId` (never storing `testId: null` into `results`), keeping backups schema-valid.
  - Part B: `maxKnownResultNum` excludes `manual` and `testData` results, and even when `num < maxKnownResultNum`, strong submission evidence (`SUBMIT_NAVIGATION` + `same_tab` + `referrer_exam_page`) still confirms or creates a user-confirmable candidate instead of silently dropping the submission.
- **Actual:**
  - Part A: `validateBundle` fails with `schema_invalid: /data/results/0/testId phải là string, nhận null` — **every subsequent backup export is unimportable**!
  - Part B: `examStatus = SUBMIT_PENDING`, `resultOrigin = observed`, `candidates = 0` — the legitimate exam submission is **never marked `COMPLETED` and never offered for user confirmation**.
- **Impact:** Directly corrupts exam results, blocks submission completion, and permanently poisons backup/restore validation.
- **Recommended Fix:**
  1. In `saveManualResult`, validate `resultId` against `/^\d{1,15}$/` and require a valid `testId` (from `session` or explicit `testId` param); reject with `TrackerError('missing_test_id')` if `testId == null`.
  2. In `Batch.maxKnownResultNum()`, ignore `testData: true` and `origin === 'manual'` results; in `matchResult()`, downgrade `olderThanKnown` to `decision = 'candidate'` (user-confirmable) rather than `decision = null` whenever `SUBMIT_NAVIGATION` + `same_tab`/`referrer` is observed.

---

### `IDA-03-003` — `TimeAccumulator` Loses Study Time & Corrupts Interaction Anchor on Backward Clock Jump

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`aad77aa` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/shared/timeAccumulator.js:80-81, 120-135`
- **Reproduction:** Run `P03-03` in `ida03-tracking-probes.mjs` (60s normal study, `-10m` backward clock jump, 3 minutes active study, then clock catches up `+10s`).
- **Expected:** Backward wall-clock jumps (NTP sync, VM clock drift, user timezone/clock adjustment) do not drop subsequent study intervals or corrupt `lastInteractionTs`/`visibleSince`/`audioStopTs` relative to `lastTs`.
- **Actual:**
  - `during3mRollbackDeltaMs = 0` (`180,000 ms` of active study dropped).
  - `lastInteractionTsDraggedBack = true` (overwritten to `T0 - 540000` while `lastTs` remained `T0 + 60000`).
  - `after10sRecoveryInteractionDeltaMs = 0` (lost interaction credit even after wall clock recovered).
- **Impact:** Learners on laptops resuming from sleep or experiencing NTP adjustments silently lose study minutes and get misclassified as idle.
- **Recommended Fix:** Use monotonic elapsed time (`performance.now()`) for delta measurement while anchoring absolute intervals to wall clock (resetting anchor cleanly on backward jump), OR on `ts < this.lastTs` resync `this.lastTs = ts` (without recording negative delta) and clamp `lastInteractionTs`/`visibleSince`/`audioStopTs` so they never desynchronize from `this.lastTs`.

---

### `IDA-03-004` — `Views` DST 25-Hour Drop, Midnight-Spanning Contradiction & `testData` Count Leak

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`aad77aa` through `decfbc8`)
- **Location:**
  - `lac-copilot/extension/src/background/views.js:128-130` (`learningTime` fixed `24 * 3600000` day span)
  - `lac-copilot/extension/src/background/views.js:184` (`getOverview` `todays` filter by `startedAt` only)
  - `lac-copilot/extension/src/background/views.js:186` (`knowledgeCount` includes `testData: true`)
- **Reproduction:** Run `P03-04` in `ida03-tracking-probes.mjs` (includes `TZ=America/New_York` subprocess for `2026-11-01` 25-hour fall-back day).
- **Expected:**
  - Day end `to` equals local next midnight (`new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()`).
  - Midnight-spanning sessions (`23:45 → 00:30`) are consistently reflected in `today.sessions` / `today` stats.
  - `knowledgeCount` excludes `testData: true` entries, matching `sessions` filtering.
- **Actual:**
  - DST fall-back (`2026-11-01` `23:15–23:45` EST): `countedMs = 0 / actualMs = 1,800,000` (30 minutes dropped).
  - Midnight-spanning session (`23:45 → 00:30`): `today.sessions = 0, sessionSumFocusedMs = 0`, yet `uniqueFocusedMs = 1,800,000`.
  - `knowledgeCount = 2` (includes `testData: true` record; expected `1`).
- **Impact:** Inaccurate daily study totals for users in DST timezones or studying past midnight, plus inflated knowledge counts when test data is present.
- **Recommended Fix:**
  1. Compute `to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime()`.
  2. Include sessions overlapping `[from, to)` (`s.lastSeenAt >= from && s.startedAt < to`) in `todays` (or expose `startedToday` vs `activeToday` explicitly).
  3. Filter `knowledge` with `!k.testData` when computing `knowledgeCount`.

---

### `IDA-03-005` — `SUBMIT_PENDING` Sessions Ignored by `onTabRemoved()` and Same-Tab New Exam Navigation

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`aad77aa` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/background/sessionTracker.js:694-696` (`_enterExam`), `1114-1126` (`onTabRemoved`)
- **Reproduction:** Run `P03-05` in `ida03-tracking-probes.mjs`. Start exam on `tabId = 42`, emit `SUBMIT_INTENT` (`status = SUBMIT_PENDING`), then call `onTabRemoved(42)` and start a new exam on `tabId = 42`.
- **Expected:** Closing the tab or navigating the same tab to a new exam marks the `SUBMIT_PENDING` instance ended and interrupts the session (setting unresolved intents to `UNRESOLVED`).
- **Actual:**
  - After `onTabRemoved(42)`: `status = SUBMIT_PENDING`, `instEndedAt = null`.
  - After same-tab new exam: `s1Status = SUBMIT_PENDING` (two open sessions exist simultaneously on the same tab!).
- **Impact:** Side Panel shows ghost "đang chờ nộp" state for up to 15 minutes after the user closed or navigated away from the exam tab.
- **Recommended Fix:** Query both `ST.ACTIVE` and `ST.SUBMIT_PENDING` in `onTabRemoved()` (or mark instance `endedAt = now` while letting short result navigation reconcile if redirected), and interrupt same-tab `ST.SUBMIT_PENDING` sessions in `_enterExam()`.

---

### `IDA-03-006` — `JsonExport.importBundle()` Accepts Orphan `reviewLog` Entries Without Referential Check

- **Classification:** `NEW` | **Severity:** `LOW` | **Status:** `STILL_OPEN` (`decfbc8`, introduced in WP1 v0.4.0)
- **Location:** `lac-copilot/extension/src/background/jsonExport.js:208-227`
- **Reproduction:** Run `P03-06` in `ida03-tracking-probes.mjs` with a schema-valid v1.3.0 export bundle containing 1 `reviewLog` entry pointing to a non-existent `knowledgeId`.
- **Expected:** `importBundle()` enforces referential integrity for `reviewLog` (matching the existing `orphan_event` guard for `events`), rejecting or explicitly reporting orphan `reviewLog` entries.
- **Actual:** `counts.reviewLog = 1` and `db.getAll('reviewLog').length === 1` — orphan review log persisted silently in IndexedDB (and would later be skipped on export by `kIds.has(e.knowledgeId)`).
- **Impact:** Allows dangling review-log records to accumulate in local IndexedDB from tampered/partial backup files.
- **Recommended Fix:** Verify each `reviewLog` entry's `knowledgeId` exists in `bundle.data.knowledge` or `db.get('knowledge', e.knowledgeId)` before writing; throw `ImportError('orphan_review_log', ...)` on mismatch.

---

## 4. Prior Codex Findings Cross-Check (Phase 3 Scope)

| Prior ID | Description | Status on `decfbc8` | Evidence |
|---|---|---|---|
| `QA-01` | Calendar date rollover (`2026-02-30`, `2025-02-29`) in `SchemaValidator` | **`KNOWN \| HISTORICAL_FIXED`** | Reproduced FAIL on `aad77aa` (`feb30Valid=true, nonLeapFeb29=true`); verified **5/5 PASS** on `decfbc8` (`P03-06`) |
| `QA-04` | `testData` isolation across analytics/export | **PARTIAL (`IDA-03-001`, `IDA-03-004`)** | `flagTestData()` does not cascade to child events/results (`orphan_event` on `includeTestData: false` backup); `getOverview().knowledgeCount` still counts `testData: true` |

---

## 5. Computer Use Verification Checklist (`CU-03` — Real Browser Tracking & Result Linking)

| Check ID | Scenario | Steps | Expected | Actual | Acceptance Criteria |
|---|---|---|---|---|---|
| `CU-03-01` | Real Chrome tab sleep / hibernate + wake study time | Open synthetic exam fixture in Chrome, study 2m, suspend/sleep system 5m, resume and study 2m | `suspendedMs ≈ 5m`, `estimatedFocusedMs ≈ 4m`, no negative/dropped deltas | `NOT RUN (ENV_LIMITATION)` | `visibleMs === estimatedFocusedMs + idleMs` invariant holds |
| `CU-03-02` | Real Chrome multi-tab concurrent study overlap deduction | Open 2 tabs of synthetic exam simultaneously for 3m overlapping | `sessionSumFocusedMs ≈ 6m`, `uniqueFocusedMs ≈ 3m`, `overlapFocusedMs ≈ 3m` | `NOT RUN (ENV_LIMITATION)` | Side Panel displays both session sum and non-overlapping unique time accurately |
| `CU-03-03` | Flag session as Test Data → Export (`includeTestData: false`) → Import on fresh Chrome profile | Flag 1 recorded session via Side Panel UI, export without test data, import on clean profile | Backup imports cleanly with 0 errors | `NOT RUN (ENV_LIMITATION)` | Blocked until `IDA-03-001` is fixed; verify `0` `orphan_event` errors after fix |
| `CU-03-04` | Manual result entry from Side Panel on non-exam tab → Validate Data | Enter manual result while on Home/Overview tab, click Validate Data & Export | Validation passes and subsequent exam submissions link normally | `NOT RUN (ENV_LIMITATION)` | Blocked until `IDA-03-002` is fixed |

---

## 6. Reproducibility & Artifacts

- **Probe Script:** `scripts/ida/ida03-tracking-probes.mjs`
- **Synthetic Fixtures:** `scripts/ida/fixtures/ida03-synthetic-data.json`
- **Command:** `node scripts/ida/ida03-tracking-probes.mjs`
- **No production files modified.**
