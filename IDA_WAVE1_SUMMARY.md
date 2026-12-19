# IDA Wave 1 Summary — Independent Deep Audit (IDA-01, IDA-02, IDA-03)

- **Audit Scope:** Wave 1 (`IDA-01` Phase 1 DOM/Selectors, `IDA-02` Phase 2/2.1 Chrome Extension MV3, `IDA-03` Phase 3 Tracking/Time/Results/Knowledge/Export/Migrations)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer / Software Quality Auditor)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`, `lac-copilot@0.4.0`) — verified via `git ls-remote --heads origin` (no `WP1.1` pushed as of 2026-12-19T07:56Z).
- **Historical Snapshots Audited (in isolated detached worktrees):**
  - Phase 1: `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` (`70e9cb8`)
  - Phase 2 (`v0.1.0`): `b14868eedd0b6af857f1c7f3bbc40f201bb7e817` (`b14868e`)
  - Phase 2.1 (`v0.1.1`): `6762ad262e90abb77701610e79df344a76974b21` (`6762ad2`)
  - Phase 3 (`v0.2.0`): `aad77aaefd78900c55e600394cb985e442800216` (`aad77aa`)
- **Production Source Integrity:** **0 production files modified**; baseline `english-os-v3.6-animated-lac.html` SHA-256 unchanged (`6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`).
- **Safety Compliance:** 100% synthetic fixtures, isolated local JSDOM/`fake-indexeddb`, zero requests to real STUDY4 or Supabase.

---

## 1. Executive Summary & Gate 1 Status

All historical and latest regression suites passed **100%** (`93/93` on `b14868e`, `132/132` on `6762ad2`, `170/170` on `aad77aa`, and `237/237` on `decfbc8`). However, independent adversarial probing (**24 probes across 3 scripts**) uncovered **19 NEW findings** — of which **18 remain `STILL_OPEN` on `decfbc8`** (including **3 HIGH-severity data-durability / backup-corruption / submission-blocking defects**):

| Audit | Report Commit | Regression Suites | Adversarial Probes | NEW Critical | NEW High (`STILL_OPEN`) | NEW High (`HIST_FIXED`) | NEW Medium (`STILL_OPEN`) | NEW Low (`STILL_OPEN`) |
|---|---|---|---|---:|---:|---:|---:|---:|
| [`IDA-01`](docs/ida/IDA-01_REPORT.md) | `ee3d369` | 27/27 DOM PASS (`decfbc8`) | 8 probes (2 PASS / 6 FAIL) | 0 | 0 | 0 | 3 | 3 |
| [`IDA-02`](docs/ida/IDA-02_REPORT.md) | `f7d5fee` | 93/93 (`b14868e`), 132/132 (`6762ad2`), 237/237 (`decfbc8`) | 8 probes (2 PASS / 6 FAIL) + 1 static | 0 | **1** | 1 | 3 | 2 |
| [`IDA-03`](docs/ida/IDA-03_REPORT.md) | `8947af3` | 170/170 (`aad77aa`), 237/237 (`decfbc8`) | 8 probes (2 PASS / 6 FAIL) | 0 | **2** | 0 | 3 | 1 |
| **Wave 1 Total** | — | **100% PASS** | **24 probes (6 PASS / 18 FAIL)** | **0** | **3** | **1** | **9** | **6** |

> **Gate 1 Assessment:** Wave 1 audit deliverables are **COMPLETE**. Three `NEW | HIGH | STILL_OPEN` defects (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`) directly affect data durability during extension upgrade (`v0.3.1 → v0.4.0`), JSON backup/restore integrity, and real exam submission linking. These should be added to Claude Code's pre-release fix backlog alongside the WP1 `NO-GO` findings (`F-01`..`F-09`). **Auditing is paused at Gate 1 awaiting PO approval before starting Wave 2 (`IDA-04`..`IDA-06`).**

---

## 2. Prioritized Finding Register (All Wave 1 Findings)

### P0 — HIGH Severity (`STILL_OPEN` on `decfbc8` — Fix Before v0.4.0 / Production Rollout)

| ID | Audit | Classification / Status | Location | Summary & User Impact | Recommended Fix |
|---|---|---|---|---|---|
| **`IDA-02-002`** | IDA-02 | `NEW \| HIGH \| STILL_OPEN` (`b14868e`..`decfbc8`) | `lac-copilot/extension/src/background/db.js:90-101` | `db.onversionchange = () => db.close()` never clears cached `this._p` (and lacks `db.onclose`). After `versionchange` (e.g., `v0.3.1 → v0.4.0` IDB `v2 → v3` upgrade), every subsequent DB read/write permanently throws `InvalidStateError` until SW dies → **silent loss of events, sessions, and knowledge**. | Set `this._p = null` inside both `db.onversionchange` and `db.onclose`, and guard `open()` against closed handles. |
| **`IDA-03-001`** | IDA-03 | `NEW \| HIGH \| STILL_OPEN` (`aad77aa`..`decfbc8`) | `sessionTracker.js:1413-1420`, `jsonExport.js:21-27` | `flagTestData({ sessionId, testData: true })` flags ONLY `sessions`, leaving child `events`/`results`/`notes`/`reviewItems` with `testData: false`. Exporting with `includeTestData: false` emits orphan events → `importBundle()` crashes atomically with `orphan_event` (**entire backup unimportable**). | Cascade `testData` flag to child `events`/`results`/`notes`/`reviewItems` in `flagTestData()`, AND filter child records by exported `sessionIds` in `buildBundle()`. |
| **`IDA-03-002`** | IDA-03 | `NEW \| HIGH \| STILL_OPEN` (`aad77aa`..`decfbc8`) | `sessionTracker.js:1351-1366, 112-128, 824, 846-848` | (A) `saveManualResult({ sessionId: null, resultId })` writes `Result` with `testId: null`, violating `DATA_SCHEMA` and **permanently breaking `VALIDATE_DATA` and all future backup imports (`schema_invalid`)**. (B) `maxKnownResultNum()` includes `manual`/`testData` results and hard-rejects (`decision: null`, `candidates: []`) any real exam submission with a lower `resultId`, even with verified `SUBMIT_NAVIGATION` + `same_tab` + `referrer`. | Validate `resultId` (`^\d{1,15}$`) and require numeric `testId` in `saveManualResult`; exclude `manual`/`testData` from `maxKnownResultNum()` and downgrade `olderThanKnown` to `candidate` when strong submit evidence exists. |

### P1 — MEDIUM Severity (`STILL_OPEN` on `decfbc8` — Fix in Next Stabilization Pass)

| ID | Audit | Classification / Status | Location | Summary & User Impact | Recommended Fix |
|---|---|---|---|---|---|
| **`IDA-01-001`** | IDA-01 | `NEW \| MEDIUM \| STILL_OPEN` (`70e9cb8`..`decfbc8`) | `tools/study4_dom_probe.js:22-31` | DOM probe filters `csrfmiddlewaretoken` on `name` attr only, leaking actual CSRF token string via `value` attr into output JSON/clipboard. | Strip/redact `value` attribute unconditionally on all `<input>`/`<textarea>` elements or skip hidden/token inputs entirely. |
| **`IDA-01-002`** | IDA-01 | `NEW \| MEDIUM \| STILL_OPEN` (`70e9cb8`..`decfbc8`) | `extension/src/shared/selectorConfig.js:14-25` | Regexes for `examPractice`, `examFull`, `examSubmit`, `auth`, `review` require trailing `/`, so `/tests/900001/practice` and `/start` fall through to `TEST_INFO` (breaking exam tracking) and `/login` & `/details` fall through to `UNKNOWN`. | Append optional trailing slash `\/?` to all path route regexes. |
| **`IDA-01-003`** | IDA-01 | `NEW \| MEDIUM \| STILL_OPEN` (`70e9cb8`..`decfbc8`) | `util.js:33-37`, `resultParser.js:150, 195-218` | `parsePercent` accepts `-150%`/`999%`; `manualSummary` allows `correct > total` (`overallAccuracy=150%`) and sets `fieldStatus.attemptedAccuracy='undefined'` instead of `'missing'` when `wrongCount` is blank; unknown/drifted review CSS class `.incorrect` silently maps to `'unanswered'`. | Bound percents to `[0, 100]`, enforce `0 <= correct+wrong+skipped <= total`, distinguish `'missing'` vs `'undefined'`, and map unrecognized review classes to `'unknown'`. |
| **`IDA-02-003`** | IDA-02 | `NEW \| MEDIUM \| STILL_OPEN` (`b14868e`..`decfbc8`) | `extension/src/background/storageService.js:53-59, 104-110, 122-128` | Async Read-Modify-Write without mutex in `updateDiagnostics`, `updateSettings`, `setTabState` — 10 concurrent error writes lost **9/10** updates under 5ms async IPC. | Add per-key promise-chain mutex around all RMW helpers in `StorageService`. |
| **`IDA-02-004`** | IDA-02 | `NEW \| MEDIUM \| STILL_OPEN` (`143db49`..`decfbc8`, partial `QA-02`) | `extension/src/shared/util.js:141-158` | `Util.scrubSensitive()` bypassed by Unicode Vietnamese emails (`nguyễn.khánh@example.vn` leaks `nguyễn.khá`), quoted passwords with spaces, and `x-api-key`/`cookie` headers. | Use Unicode `\p{L}\p{N}` email regex, full quoted-string secret matching, and add `x-api-key`/`apikey`/`cookie`/`csrf` headers. |
| **`IDA-02-005`** | IDA-02 | `NEW \| MEDIUM \| STILL_OPEN` (`b14868e`..`decfbc8`) | `extension/src/background/eventQueue.js:26, 35` | `Number.isFinite(raw.ts)` does not bound against JS Date range (`±8.64e15`) → `ts = 1e16` throws uncaught `RangeError: Invalid time value`, aborting the entire ingest batch. | Enforce `Math.abs(raw.ts) <= 8.64e15` (or plausible epoch range) and fallback/reject cleanly. |
| **`IDA-03-003`** | IDA-03 | `NEW \| MEDIUM \| STILL_OPEN` (`aad77aa`..`decfbc8`) | `extension/src/shared/timeAccumulator.js:80-81, 120-135` | Backward clock jump (`-10m` NTP sync) freezes `lastTs` in the future (dropping 100% of study time until wall clock catches up: `180,000ms` lost) and drags `lastInteractionTs`/`visibleSince`/`audioStopTs` backwards, corrupting `quietAnchor`. | Measure deltas via monotonic clock or resync `lastTs` and anchor fields cleanly when `ts < this.lastTs`. |
| **`IDA-03-004`** | IDA-03 | `NEW \| MEDIUM \| STILL_OPEN` (`aad77aa`..`decfbc8`) | `extension/src/background/views.js:128-130, 184, 186` | `learningTime()` hardcodes `from + 24 * 3600000` (dropping `23:00–23:59` on 25h DST fall-back days); `getOverview()` midnight-spanning sessions show `sessions=0` yet `uniqueFocusedMs=30m`; `knowledgeCount` includes `testData: true`. | Use local next midnight (`d.setDate(d.getDate() + 1)`), align `todays` with `[from, to)` overlap, and exclude `testData: true` from `knowledgeCount`. |
| **`IDA-03-005`** | IDA-03 | `NEW \| MEDIUM \| STILL_OPEN` (`aad77aa`..`decfbc8`) | `extension/src/background/sessionTracker.js:694-696, 1114-1126` | `onTabRemoved()` and same-tab `_enterExam()` check only `ST.ACTIVE`, leaving `SUBMIT_PENDING` sessions stuck open (`inst.endedAt=null`) after tab close or same-tab exam restart for up to 15 minutes. | Handle both `ST.ACTIVE` and `ST.SUBMIT_PENDING` in `onTabRemoved()` and same-tab `_enterExam()`. |

### P2 — LOW Severity (`STILL_OPEN` on `decfbc8`)

| ID | Audit | Classification / Status | Location | Summary |
|---|---|---|---|---|
| **`IDA-01-004`** | IDA-01 | `NEW \| LOW \| STILL_OPEN` | `domObserver.js:47` | Unescaped `pane.id` interpolated into `querySelector` throws uncaught `SyntaxError` on `id='partcontent-1"]'`. |
| **`IDA-01-005`** | IDA-01 | `NEW \| LOW \| STILL_OPEN` | `pageMonitor.js:115` | `readTimeLimitMin` coerces `value=""` or missing `value` attr (`null`) via `Number(...)` to `0` instead of `null`. |
| **`IDA-01-006`** | IDA-01 | `NEW \| LOW \| STILL_OPEN` | `pageDetector.js:170` | `/tests/analytics/` ignores `errorish`/`loggedOut` signals (404 + logged-out still classified `ANALYTICS`, `confidence=high`). |
| **`IDA-02-006`** | IDA-02 | `NEW \| LOW \| STILL_OPEN` | `util.js:70-78` | `Util.deepMerge()` lacks `__proto__`/`constructor`/`prototype` key guard (`mergedProtoPolluted=true`, global `Object.prototype` safe). |
| **`IDA-02-007`** | IDA-02 | `NEW \| LOW \| STILL_OPEN` | `service-worker.js:302-307, 330-333` | `GET_TAB_VIEW`, `GET_OVERVIEW`, `LIST_KNOWLEDGE` bypass `boot()`/`exclusive()` mutex during cold-start migrations/outbox drain. |
| **`IDA-03-006`** | IDA-03 | `NEW \| LOW \| STILL_OPEN` | `jsonExport.js:208-227` | `importBundle()` persists orphan `reviewLog` records whose `knowledgeId` does not exist in bundle or DB. |

### Historical-Fixed & Prior Codex Cross-Check

| ID | Classification / Status | Verification Summary |
|---|---|---|
| **`IDA-02-001`** | `NEW \| HIGH \| HISTORICAL_FIXED` (`9f3e55a`) | Content scripts on `v0.1.0` (`b14868e`) & `v0.1.1` (`6762ad2`) could invoke `LAC_EXPORT` / `LAC_GET_DIAGNOSTICS` / `LAC_GET_OVERVIEW`; confirmed blocked (`extension_only`) via `TAB_ALLOWED` on `decfbc8`. |
| **`QA-01`** | `KNOWN \| HISTORICAL_FIXED` (`143db49`) | Reproduced calendar rollover FAIL (`2026-02-30`, `2025-02-29`) on `aad77aa`; verified `5/5` PASS on `decfbc8`. |
| **`QA-02`** | `KNOWN \| PARTIAL` → `IDA-02-004` | Basic ASCII emails/Bearer scrubbed, but bypassed by Unicode emails, spaced passwords, `x-api-key`, `cookie`. |
| **`QA-03`** | `KNOWN \| VERIFIED FIXED` | `clearAll` stale-epoch race guarded inside `exclusive()` mutex on `decfbc8`. |
| **`QA-04`** | `KNOWN \| PARTIAL` → `IDA-03-001`, `IDA-03-004` | `flagTestData` lacks child cascade; `getOverview().knowledgeCount` includes `testData: true`. |

### Verified Safe Controls in Wave 1

- **Copyright / Privacy Canary (`P01-07`):** `0/9` forbidden question/answer/transcript/cookie strings leaked by DOM extractors.
- **Selector Map Parity (`P01-08`):** Selector registry matches live Phase 1/3 config cleanly.
- **Side Panel `UI.el` XSS Resistance (`P02-07`):** `0` injected `img`/`script` nodes rendered; `textContent` safe.
- **SW Restart Inflight Recovery (`P02-08`):** Stale inflight sync items recovered cleanly to `pending` across SW restart.
- **Interrupted Migration Resume & Idempotency (`P03-07`):** Cursor saved per batch; resumed run migrated remaining records (`2 + 5 = 7`) and 3rd run was a no-op (`ran=0`).
- **Non-TOEIC Compatibility Degradation (`P03-08`):** IELTS Reading, TOEIC v2 missing DOM root, and ambiguous titles degraded safely with `scaledScore` disabled.

---

## 3. Consolidated Computer Use Verification Checklist (Real Chrome Windows)

Items bounded by `ENV_LIMITATION` (headless Linux without real Chrome Windows UI/extension runtime) are documented with Expected / Actual / Acceptance Criteria in each report:

- **`CU-01` (from [`IDA-01_REPORT.md`](docs/ida/IDA-01_REPORT.md)):** Real STUDY4 DOM selector verification on live/staged pages (trailing-slash redirects, TOEIC v2 root mount timing, review nav class drift).
- **`CU-02` (from [`IDA-02_REPORT.md`](docs/ida/IDA-02_REPORT.md)):**
  - `CU-02-01`: In-place Chrome MV3 upgrade (`v0.3.1 → v0.4.0`) verifying Extension ID preservation (`C1`) and zero `InvalidStateError` after `onversionchange` (blocked on `IDA-02-002` fix).
  - `CU-02-02`: Real MV3 30s idle Service Worker termination + wake + outbox drain.
  - `CU-02-03`: Real `chrome.sidePanel.open` user-gesture flow.
  - `CU-02-04`: Real Chromium IPC concurrent `chrome.storage.local` stress (verify after `IDA-02-003` fix).
- **`CU-03` (from [`IDA-03_REPORT.md`](docs/ida/IDA-03_REPORT.md)):**
  - `CU-03-01`: Real OS sleep/hibernate + wake study-time accumulation (`visibleMs === estimatedFocusedMs + idleMs`).
  - `CU-03-02`: Multi-tab concurrent overlap deduction in Side Panel UI.
  - `CU-03-03`: Flag session as `testData` → Export (`includeTestData: false`) → Import on clean Chrome profile (verify after `IDA-03-001` fix).
  - `CU-03-04`: Manual result entry from non-exam tab → Validate Data & submit linking (verify after `IDA-03-002` fix).

---

## 4. Artifacts & Reproducibility Index

| Artifact | Path | Commit |
|---|---|---|
| IDA-01 Report | [`docs/ida/IDA-01_REPORT.md`](docs/ida/IDA-01_REPORT.md) | `ee3d369` |
| IDA-01 Probes & Fixtures | `scripts/ida/ida01-dom-probes.mjs`, `scripts/ida/fixtures/ida01-synthetic-doms.json` | `ee3d369` |
| IDA-02 Report | [`docs/ida/IDA-02_REPORT.md`](docs/ida/IDA-02_REPORT.md) | `f7d5fee` |
| IDA-02 Probes & Fixtures | `scripts/ida/ida02-extension-probes.mjs`, `scripts/ida/fixtures/ida02-payloads.json` | `f7d5fee` |
| IDA-03 Report | [`docs/ida/IDA-03_REPORT.md`](docs/ida/IDA-03_REPORT.md) | `8947af3` |
| IDA-03 Probes & Fixtures | `scripts/ida/ida03-tracking-probes.mjs`, `scripts/ida/fixtures/ida03-synthetic-data.json` | `8947af3` |

---

## 5. Next Step — Gate 1 Decision Required

- **Current State:** **STOPPED AT GATE 1.** Wave 2 (`IDA-04` Central DB, `IDA-05` Backend/Auth/Sync, `IDA-06` Supabase Cloud) has **NOT** started.
- **Awaiting PO Approval:** Approve Gate 1 to proceed with Wave 2 (`IDA-04`, `IDA-05`, `IDA-06`) — and optionally direct Claude Code to address the 3 Wave 1 `HIGH` findings (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`) in `WP1.1`.
