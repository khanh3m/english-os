# IDA-02 — Independent Deep Audit Report: Phase 2 & 2.1 (Chrome Extension MV3)

- **Audit ID:** `IDA-02` (Wave 1 — Phase 2 / Phase 2.1 Chrome Extension)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Historical Commits Audited:**
  - Phase 2 (`v0.1.0`): `b14868eedd0b6af857f1c7f3bbc40f201bb7e817` (`b14868e`)
  - Phase 2.1 (`v0.1.1`): `6762ad262e90abb77701610e79df344a76974b21` (`6762ad2`)
- **Latest Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, `feature/phase6b-wp1`, `lac-copilot@0.4.0`) — verified via `git ls-remote --heads origin` (no `WP1.1` pushed as of 2026-12-19T07:56Z).
- **Production Source Modified:** **NO** (0 production files modified; baseline `english-os-v3.6-animated-lac.html` untouched).
- **External Network / Real Data Used:** **NO** (100% synthetic fixtures, JSDOM, `fake-indexeddb`, isolated detached worktrees).

---

## 1. Executive Summary

Despite 100% PASS rates across both historical and latest extension regression suites (`93/93` on `b14868e`, `132/132` on `6762ad2`, and `237/237` on `decfbc8`), independent adversarial auditing of the MV3 Service Worker, IndexedDB lifecycle, storage concurrency, message routing, and sanitization logic uncovered **7 NEW findings**:

- **1 HIGH (`STILL_OPEN` on `decfbc8`) — IMMEDIATE PO ALERT:**
  - **`IDA-02-002`**: `Db.open()` registers `db.onversionchange = () => db.close()` without clearing cached `this._p` (and has no `db.onclose` handler). Once Chrome fires `versionchange` (e.g., during in-place extension upgrade `v0.3.1 → v0.4.0` IDB `v2 → v3`, or concurrent tab/deleteDatabase), the Service Worker is permanently wedged with `InvalidStateError` on every subsequent DB operation until SW termination — causing direct data loss of study events, sessions, and knowledge writes.
- **1 HIGH (`HISTORICAL_FIXED` in `9f3e55a`):**
  - **`IDA-02-001`**: In `v0.1.0` (`b14868e`) and `v0.1.1` (`6762ad2`), compromised/injected content scripts on `study4.com` could invoke `LAC_EXPORT`, `LAC_GET_DIAGNOSTICS`, and `LAC_GET_OVERVIEW` to exfiltrate the entire IndexedDB. Confirmed fixed on `decfbc8` via `TAB_ALLOWED` allowlist (`extension_only`).
- **3 MEDIUM (`STILL_OPEN` on `decfbc8`):**
  - **`IDA-02-003`**: `StorageService.updateDiagnostics` (and `updateSettings` / `setTabState`) perform unlocked async Read-Modify-Write on `chrome.storage.local` — 10 concurrent error writes lost **9/10** updates.
  - **`IDA-02-004`**: `Util.scrubSensitive()` (`QA-02` fix) is bypassed by Unicode Vietnamese emails (`nguyễn.khánh@example.vn`), quoted passwords containing spaces (`"password": "my secret pass"`), and unmapped secret headers (`x-api-key`, `cookie`).
  - **`IDA-02-005`**: `EventQueue.build()` validates `Number.isFinite(raw.ts)` without JS `Date` range bounds (`±8.64e15`), crashing with uncaught `RangeError: Invalid time value` on `ts = 1e16`.
- **2 LOW (`STILL_OPEN` on `decfbc8`):**
  - **`IDA-02-006`**: `Util.deepMerge()` does not block `__proto__` / `constructor` / `prototype` keys (pollutes `Object.getPrototypeOf(merged)` on JSON-parsed input, though global `Object.prototype` is unaffected and `aiAssist: false` remains enforced).
  - **`IDA-02-007`**: `GET_TAB_VIEW`, `GET_OVERVIEW`, and `LIST_KNOWLEDGE` in `service-worker.js` read IndexedDB without awaiting `boot()` / `exclusive()` mutex, creating a cold-start read race while migrations or outbox draining are in flight.
- **2 PASS controls verified:** Side Panel `UI.el` XSS resistance (`P02-07`: `0` rendered `img`/`script` nodes) and Service Worker inflight recovery across SW restart (`P02-08`: `recovered=1, syncStatus=pending`).

---

## 2. Regression & Adversarial Execution Matrix

### 2.1 Regression Suites Executed (Isolated Worktrees)

| Snapshot | Version | Command | Unit Tests | DOM Tests | Status |
|---|---|---|---|---|---|
| `b14868e` (Phase 2) | `v0.1.0` | `npm run test:unit && npm run test:dom` | 78/78 PASS | 15/15 PASS | **PASS (93/93)** |
| `6762ad2` (Phase 2.1) | `v0.1.1` | `npm run test:unit && npm run test:dom` | 112/112 PASS | 20/20 PASS | **PASS (132/132)** |
| `decfbc8` (WP1 baseline) | `v0.4.0` | `npm run test:unit && npm run test:dom` | 210/210 PASS | 27/27 PASS | **PASS (237/237)** |

### 2.2 Independent Adversarial Probe Results (`scripts/ida/ida02-extension-probes.mjs`)

- **Command:** `node scripts/ida/ida02-extension-probes.mjs`
- **Fixtures:** `scripts/ida/fixtures/ida02-payloads.json`
- **Summary:** `total=8 | PASS=2 | FAIL=6` (1 historical-fixed defect reproduced, 5 still-open defects reproduced live, 2 security/durability controls passed; plus 1 static concurrency finding `IDA-02-007`).

| Probe ID | Target | Result | Finding ID | Lifecycle Status | Summary Evidence |
|---|---|---|---|---|---|
| `P02-01` | Content-script SW router privilege escalation | **FAIL** (hist) / **PASS** (latest) | `IDA-02-001` | `NEW \| HISTORICAL_FIXED` | `v0.1.0` & `v0.1.1`: `exportOk=true, diagOk=true, ovOk=true`; `decfbc8`: all `extension_only` |
| `P02-02` | `Db.open()` recovery after `onversionchange` | **FAIL** | `IDA-02-002` | `NEW \| STILL_OPEN` | Subsequent `db.write()` throws `InvalidStateError` permanently |
| `P02-03` | `StorageService.updateDiagnostics` concurrent RMW | **FAIL** | `IDA-02-003` | `NEW \| STILL_OPEN` | 10 concurrent `diag.recordError()` calls persisted only `1/10` (`9` lost) |
| `P02-04` | `Util.scrubSensitive()` adversarial bypasses | **FAIL** | `IDA-02-004` | `NEW \| STILL_OPEN` | Unicode email, spaced password, `x-api-key`, `cookie` leaked |
| `P02-05` | `EventQueue.build()` extreme finite `ts = 1e16` | **FAIL** | `IDA-02-005` | `NEW \| STILL_OPEN` | Uncaught `RangeError: Invalid time value` |
| `P02-06` | `Util.deepMerge()` `__proto__` injection | **FAIL** | `IDA-02-006` | `NEW \| STILL_OPEN` | `mergedProtoPolluted=true` (`globalPolluted=false`, `aiAssistForcedFalse=true`) |
| `P02-07` | Side Panel `UI.el` XSS injection | **PASS** | — | Verified Safe | `rendered img/script elements=0`, `textContent` safe |
| `P02-08` | SW kill/restart inflight recovery (`recoverInflight`) | **PASS** | — | Verified Safe | `recovered=1, syncStatus=pending` after 180s > 120s timeout |

---

## 3. Detailed Findings

### `IDA-02-001` — Content Script Privilege Escalation to Full IndexedDB Export (Historical)

- **Classification:** `NEW` | **Severity:** `HIGH` (Historical) | **Status:** `HISTORICAL_FIXED` (Fixed in `9f3e55a` / `v0.2.0`, verified fixed on `decfbc8`)
- **Affected Commits:** `b14868e` (`v0.1.0`), `6762ad2` (`v0.1.1`)
- **Location:** `lac-copilot/extension/src/background/service-worker.js` (message router missing `fromExt` guard on `M.EXPORT`, `M.GET_DIAGNOSTICS`, `M.GET_OVERVIEW`)
- **Reproduction:** Run `node scripts/ida/ida02-extension-probes.mjs` (`P02-01`). Sends `LAC_EXPORT`, `LAC_GET_DIAGNOSTICS`, `LAC_GET_OVERVIEW` from a `study4.com` tab sender (`sender.tab = { id: 77 }`).
- **Expected:** Content scripts only access least-privilege ingestion messages (`TAB_ALLOWED`); read/export commands return `{ ok: false, error: 'extension_only' }`.
- **Actual:**
  - `b14868e` (`v0.1.0`): `exportOk=true, diagOk=true, ovOk=true, clearOk=false`
  - `6762ad2` (`v0.1.1`): `exportOk=true, diagOk=true, ovOk=true, clearOk=false`
  - `decfbc8` (`v0.4.0`): `exportErr=extension_only, diagErr=extension_only, ovErr=extension_only`
- **Impact:** On `v0.1.0` and `v0.1.1`, any XSS or malicious script running in the `study4.com` page context that bridged to the content script could dump all user learning history, notes, and diagnostics. Fully mitigated from `v0.2.0` onward via `TAB_ALLOWED`.
- **Recommendation:** Keep regression test explicitly asserting `fromStudy4Tab` is denied on `EXPORT`, `GET_DIAGNOSTICS`, `GET_OVERVIEW`, `LIST_KNOWLEDGE`, and all sync/auth messages.

---

### `IDA-02-002` — `Db.open()` Permanent `InvalidStateError` Wedge After `onversionchange` (CRITICAL DATA-DURABILITY RISK)

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (Present from `b14868e` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/background/db.js:90-101`
  ```js
  req.onsuccess = () => {
    const db = req.result;
    db.onversionchange = () => db.close(); // <-- BUG: this._p is NEVER cleared!
    resolve(db);
  };
  ```
- **Reproduction:** Run `node scripts/ida/ida02-extension-probes.mjs` (`P02-02`). Open DB, perform one write, fire `handle.onversionchange({ oldVersion: 3, newVersion: 4 })`, then invoke `db.write(...)`.
- **Expected:** When Chrome triggers `onversionchange` (or `onclose` after abnormal close/storage eviction), `Db` invalidates `this._p = null` so the next `open()` transparently acquires a fresh `IDBDatabase` handle.
- **Actual:** `this._p` remains resolved to the closed `IDBDatabase` handle. Every subsequent read/write throws:
  ```
  InvalidStateError: An operation was called on an object on which it is not allowed or at a time when it is not allowed.
  ```
- **Impact:** High operational risk during **in-place extension upgrade (`v0.3.1 → v0.4.0`, IDB `v2 → v3`)**, concurrent DevTools/Side Panel DB access, or `deleteDatabase` calls. The Service Worker stays wedged in an unusable state until Chrome happens to terminate and respawn it, causing **silent loss or failure of incoming study events, session updates, knowledge saves, and cloud sync checkpoints**.
- **Recommended Fix:**
  ```js
  db.onversionchange = () => {
    this._p = null;
    db.close();
  };
  db.onclose = () => {
    this._p = null;
  };
  ```
  Also guard `open()` so if an existing resolved handle is closing/closed, `this._p` is reset and reopened.

---

### `IDA-02-003` — `StorageService` Unlocked Async Read-Modify-Write Lost Updates

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`b14868e` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/background/storageService.js:104-110` (`updateDiagnostics`), `53-59` (`updateSettings`), `122-128` (`setTabState`)
- **Reproduction:** Run `P02-03` in `ida02-extension-probes.mjs` using an async `chrome.storage.local` mock (5ms `get` + 5ms `set`, reflecting real Chromium IPC latency) and firing 10 concurrent `diag.recordError()` calls via `Promise.all`.
- **Expected:** All 10 error records persisted in `diagnostics.errors`.
- **Actual:** Only **1/10** persisted (**9/10 lost**). Every concurrent caller reads the same stale snapshot before any `set()` completes, so the last writer overwrites all earlier updates.
- **Impact:** Diagnostic error trails, ingest counters, tab state patches (from concurrent `HELLO`/`TAB_STATE`/`EVENTS` messages), and settings updates can silently drop concurrent updates under real Chrome async IPC.
- **Recommended Fix:** Serialize per-key (or storage-wide) RMW mutations in `StorageService` using a lightweight promise-chain lock (`_withLock(key, fn)`).

---

### `IDA-02-004` — Incomplete `Util.scrubSensitive()` Redaction (`QA-02` Bypass)

- **Classification:** `NEW` (extends `KNOWN` `QA-02` fix) | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`143db49` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/shared/util.js:141-158`
- **Reproduction:** Run `P02-04` in `ida02-extension-probes.mjs` against `scripts/ida/fixtures/ida02-payloads.json`.
- **Expected:** Emails (including Vietnamese diacritics), JSON password values with spaces, and sensitive HTTP headers (`x-api-key`, `cookie`, `set-cookie`) are completely redacted before writing to diagnostics/logs.
- **Actual:**
  - Unicode email: `"Auth fail for nguyễn.khánh@example.vn"` → `"Auth fail for nguyễn.khá<email>"` (leaks user's real Vietnamese name prefix because regex uses ASCII `[A-Za-z0-9._%+-]+`).
  - Spaced password: `'{"password": "my secret pass", "ok": false}'` → `'{"password": "<redacted> secret pass", "ok": false}'` (regex stops at first whitespace `[^\s"',}]+`).
  - Unmapped headers: `'x-api-key: sk_live_abc123; cookie: sessionid=xyz999'` → leaked **100% verbatim**.
- **Impact:** Vietnamese learners' PII (names in email addresses) or credentials/cookies inside HTTP error strings can leak into `diagnostics.errors` and exported diagnostic bundles.
- **Recommended Fix:**
  1. Match Unicode local-part emails with `[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu`.
  2. Match quoted values fully (`"[^"]*"|'[^']*'`) before falling back to `[^\s,;}"']+`.
  3. Add `x-api-key`, `apikey`, `cookie`, `set-cookie`, `sessionid`, `csrf`, `csrftoken`, `supabase_key` to the redacted key list.

---

### `IDA-02-005` — `EventQueue.build()` Uncaught `RangeError` on Extreme Finite Timestamps

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`b14868e` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/background/eventQueue.js:26,35`
- **Reproduction:** Run `P02-05` in `ida02-extension-probes.mjs` with `raw.ts = 1e16` (finite number > `±8.64e15` JS Date limit).
- **Expected:** Out-of-range timestamps fall back to `this._now()` or return a structured rejection instead of throwing an uncaught exception.
- **Actual:** `Number.isFinite(1e16)` is `true`, so line 35 `new Date(ts).toISOString()` throws `RangeError: Invalid time value`, aborting the entire `ingest()` batch inside `exclusive()`.
- **Impact:** A single corrupted event (e.g., clock glitch, malformed content-script payload, or tampered page bridge) in a batch of up to 500 events aborts ingestion of all valid events in that batch.
- **Recommended Fix:** Enforce `const MAX_DATE_MS = 8.64e15; const validTs = Number.isFinite(raw.ts) && Math.abs(raw.ts) <= MAX_DATE_MS;` (or clamp to a plausible epoch range `2020-01-01 .. now + 10y`).

---

### `IDA-02-006` — `Util.deepMerge()` Missing Prototype Pollution Key Guard

- **Classification:** `NEW` | **Severity:** `LOW` | **Status:** `STILL_OPEN` (`b14868e` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/shared/util.js:70-78`
- **Reproduction:** Run `P02-06` in `ida02-extension-probes.mjs` with `JSON.parse('{"__proto__":{"idaPolluted":true},"features":{"aiAssist":true}}')`.
- **Expected:** Keys `__proto__`, `constructor`, and `prototype` are ignored during recursive merge.
- **Actual:** `out['__proto__']` sets the prototype of the returned `merged` object (`mergedProtoPolluted=true`). Global `Object.prototype` is NOT polluted (`globalPolluted=false`), and `StorageService.updateSettings` still enforces `features.aiAssist === false`.
- **Impact:** Low direct exploitability today (only extension pages can call `UPDATE_SETTINGS`), but violates defensive-coding hygiene for any future caller passing untrusted JSON into `deepMerge`.
- **Recommended Fix:** Skip `k === '__proto__' || k === 'constructor' || k === 'prototype'` in `deepMerge`.

---

### `IDA-02-007` — Cold-Start Read Race Bypassing `boot()` / `exclusive()` Mutex

- **Classification:** `NEW` | **Severity:** `LOW` | **Status:** `STILL_OPEN` (`b14868e` through `decfbc8`)
- **Location:** `lac-copilot/extension/src/background/service-worker.js:154-170,302-307,330-333`
- **Analysis (Static + Lifecycle Trace):** `boot('wake')` runs `migrations.run()`, `tracker.sweep()`, `drainOutboxes()`, and `queue.prune()` inside `exclusive()`. However, `M.GET_TAB_VIEW` (L302), `M.GET_OVERVIEW` (L305), and `M.LIST_KNOWLEDGE` (L330) do not await `boot()` or `exclusive()` (note `maybeSweep(false)` immediately returns `Promise.resolve(0)` whenever `sweepState.lastAt` was updated within 60s).
- **Impact:** Opening the Side Panel immediately on SW cold wake after an upgrade can momentarily display pre-migration or partially drained state (and could race with `migrations.run()` mutating records).
- **Recommended Fix:** Await a shared `bootReady` promise (or wrap read-heavy handlers in `exclusive()` / await `bootPromise` on first wake).

---

## 4. Prior Codex Findings Cross-Check (Phase 2 / 2.1 Scope)

| Prior ID | Description | Status on `decfbc8` | Evidence |
|---|---|---|---|
| `QA-02` | Diagnostic error scrubbing for tokens/emails | **PARTIAL (`IDA-02-004`)** | Basic ASCII emails/Bearer tokens scrubbed, but Unicode Vietnamese emails, spaced passwords, `x-api-key`, and `cookie` bypass scrubber |
| `QA-03` | `clearAll` stale-epoch race | **VERIFIED FIXED** | `service-worker.js:250-261` checks `epoch` inside `exclusive()` mutex; `drainOutboxes()` filters stale epoch |
| `C1` (Phase 5B) | `manifest.json` pinned `"key"` for stable Extension ID | **ENV_LIMITATION** | Verified in manifest on `decfbc8`; real Windows Chrome upgrade ID preservation requires Computer Use (`CU-02`) |

---

## 5. Computer Use Verification Checklist (`CU-02` — Chrome Extension Lifecycle)

*(Items that cannot be emulated in Node/JSDOM and must be verified on real Chrome Windows via Computer Use)*

| Check ID | Scenario | Steps | Expected | Actual | Acceptance Criteria |
|---|---|---|---|---|---|
| `CU-02-01` | Real Chrome MV3 in-place upgrade (`v0.3.1` → `v0.4.0`) + `onversionchange` | Load `v0.3.1` unpacked, record 1 synthetic session + 1 knowledge item, keep Side Panel open, overwrite folder with `v0.4.0` and click Reload | Extension ID unchanged; IDB migrates `v2 → v3`; subsequent event writes succeed without `InvalidStateError` | `NOT RUN (ENV_LIMITATION)` | Zero `InvalidStateError` in SW console & `diagnostics.errors`; pre-upgrade session + knowledge preserved |
| `CU-02-02` | Real Chrome MV3 SW 30s idle termination + wake | Record study session, wait >35s until `chrome://serviceworker-internals` shows `STOPPED`, trigger interaction on synthetic page | SW wakes cleanly, drains `chrome.storage.local` outbox, recovers any inflight sync items | `NOT RUN (ENV_LIMITATION)` | 0 lost events, session timer resumes cleanly |
| `CU-02-03` | Side Panel opening & real `chrome.sidePanel.open` gesture | Click extension icon and in-page LAC mascot button on Windows Chrome | Side Panel opens bound to active tab with live state | `NOT RUN (ENV_LIMITATION)` | No `open_failed` errors in diagnostics |
| `CU-02-04` | `chrome.storage.local` concurrent write stress in real Chromium IPC | Trigger rapid burst of tab switches + errors + settings toggles | Diagnostics and tab state remain consistent without dropped updates | `NOT RUN (ENV_LIMITATION)` | Requires `IDA-02-003` fix verified under real Chrome IPC |

---

## 6. Reproducibility & Artifacts

- **Probe Script:** `scripts/ida/ida02-extension-probes.mjs`
- **Synthetic Fixtures:** `scripts/ida/fixtures/ida02-payloads.json`
- **Command:** `node scripts/ida/ida02-extension-probes.mjs`
- **No production files modified.**
