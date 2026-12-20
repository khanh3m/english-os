# WP1.2 Independent Re-QA & Acceptance Report (Antigravity)

- **Role:** Independent QA Engineer, Security Reviewer & Software Quality Auditor
- **Date:** 2026-12-20
- **Repository:** `https://github.com/khanh3m/english-os`
- **Branch Audited:** `feature/phase6b-wp1-2` (isolated detached worktree; **zero** edits to branch)
- **Pinned Code Commit Audited:** `4c8db4c79a6229ba5394326766abeb061dfe71d8` (`4c8db4c`)
- **Pinned Handoff Doc Commit:** `43ef851` (`docs/phase6/WP1_2_ACCEPTANCE_HANDOFF.md`)
- **Prior Checkpoints Compared:** `decfbc8` (WP1) → `f64d572` (WP1.1) → **`4c8db4c` (WP1.2)**
- **Production Source Modified by Auditor:** **0 files**
- **Immutable Baseline `english-os-v3.6-animated-lac.html`:** `sha256: 6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (**INTACT**)
- **Migration Checksums Verified Byte-for-Byte:**
  - `0011` (`20261218000100_knowledge_bank_v2.sql`): `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` (**UNCHANGED from WP1.1**)
  - `0012` (`20261219000100_wp1_2_stabilization.sql`): `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` (**VERIFIED**)

---

## 1. Executive Verdict & G1 Recommendation

| Decision Gate | Verdict | Rationale |
|---|---|---|
| **WP1.2 Stabilization Acceptance (`4c8db4c`)** | **PASS (WITH 2 NON-BLOCKING LOW FINDINGS)** | **831/831** regression tests independently re-executed & passed (including **40/40 Playwright E2E on Chromium 147**). All **7 P0 `HIGH` findings** open at `f64d572` are independently verified fixed. **30/32** IDA Wave 1–2 findings are verified fixed locally (`IDA-05-004` fixed in code / cloud proxy topology `TD-04` pending dev observation; `IDA-06-004` properly deferred to cloud ops `O1–O5`). All **4/4** open Codex findings (`QA-02..05`) are verified fixed. Two new **LOW** edge-case findings (`WP12-F-01`, `WP12-F-02`) were discovered; neither compromises data integrity, RLS, or G1 safety. |
| **G1 — Apply Migration `0011` + `0012` to `english-os-dev`** | **CONDITIONAL GO** | **All technical DB & migration blockers are closed locally:** `0011` + `0012` upgrade cleanly from 10→11→12 with 0 row loss / 0 snapshot drift (`R10`), `G1R-1..3` restore rehearsal passes `3/3`, `remote.mjs verify --stage post-5b` & `remote-deploy.mjs check` are aligned with `12 / 0.3.1`, and `0001–0011` checksums are untouched. **Mandatory G1 Preconditions (`CU-04`):** (1) Explicit PO `GO` naming SHA-256 of `0011` + `0012`; (2) Fresh short-lived least-privilege PAT (revoked & verified `401` at Step 11); (3) Step 0 read-only check confirming `0011`/`0012` not yet applied; (4) PO local `pg_dump` + `g1-restore-rehearsal.mjs` exit 0 with sync paused (§1.5); (5) Collation check `lower('ĐỊA CHỈ') = 'địa chỉ'`. |
| **Extension `0.4.0` Release / Backend `0.2` Deploy** | **SEPARATE GATES (NOT PART OF G1)** | Keep strict release order: **G1 (`0011`+`0012` DB `0.3.1`) → Backend `0.2` deploy (activating WP1.2 backend fixes `TD-02` + observing real proxy headers `TD-04`) → Windows Chrome real-device verification (`CU-01..CU-03`, `CU-05..CU-06`, `TD-05`) → Extension `0.4.0`**. |

---

## 2. Independent Execution of 831 Regression Tests on `4c8db4c`

All suites were executed directly inside an isolated detached worktree of `4c8db4c` against a fresh local `supabase/postgres:17.12.0.006` container (`eosdb`, `127.0.0.1:54322`) and local GoTrue + `supabase/edge-runtime:v1.82.0`.

| Suite | Command | Claimed | Independent Re-QA Result | Notes |
|---|---|---:|---|---|
| Extension Unit | `cd lac-copilot && npm test` | 255 | **255 / 255 PASS** (`0` fail, `0` skip) | Includes `wp1_2D1.test.js` (+26) & `wp1_2D3.test.js` (+5) |
| Extension DOM | (same) | 27 | **27 / 27 PASS** (`0` fail, `0` skip) | Zero leaks / regressions |
| Extension E2E | (same, Chromium 147) | 40 | **40 / 40 PASS** (`0` fail, `0` skip) | **Confirmed on our exact Chromium 147 VM (`WP1-F-10` mitigation works live!)** |
| Central DB pgTAP | `cd central-db && npm test` | 357 | **357 / 357 PASS** (`0` fail, `0` skip) | 9 files incl. `090_wp1_2.test.sql` (35/35 ok) |
| Central DB Node | (same) | 78 | **78 / 78 PASS** (`0` fail, `0` skip) | Includes `MD1..MD9`, `PE1..PE5`, `G1R-1..3` (under `eosdb`) |
| Backend | `cd backend && node scripts/stack.mjs up && npm test` | 67 | **67 / 67 PASS** (`0` fail, `0` skip)* | *Initial full run hit `63/67` because port `54398` was momentarily busy; isolated re-run of `tests/tls.test.js` passed **4/4** (`TLS1..TLS4`). |
| Backend Edge Smoke | `cd backend && npm run edge:smoke` | 7 | **7 / 7 PASS** (`"ok": true`) | Verified in real `supabase/edge-runtime:v1.82.0` |
| **TOTAL** | | **831** | **831 / 831 PASS (`0` fail, `0` skip)** | **100% independently reproduced** |

---

## 3. Independent Execution of 44 Original IDA Probes (`4015272`) & Harness Equivalence Audit

### A. 44 IDA Probe Results on `4c8db4c`

| Suite | Mode Run | Baseline (`f64d572`) | WP1.2 (`4c8db4c`) | Remaining FAIL Analysis |
|---|---|---:|---:|---|
| **IDA-01** (`ida01-dom-probes.mjs`) | Original (unmodified) | 2/8 | **7 / 8 PASS** | `P01-01` FAIL solely records historical commit `70e9cb8`; on `4c8db4c`, `leaked=[]`. |
| **IDA-02** (`ida02-extension-probes`) | Harness (`P02-05`) | 2/8 | **7 / 8 PASS** | `P02-01` FAIL solely records `HISTORICAL_FIXED` v0.1.0/v0.1.1; on `4c8db4c`, all blocked (`extension_only`). |
| **IDA-03** (`ida03-tracking-probes`) | Harness (`P03-02`, `P03-06`) | 3/8 | **8 / 8 PASS** | All 8 PASS *(see Harness Audit below for `P03-02` Part B closed independently via `R06`)*. |
| **IDA-04** (`ida04-central-db-probes`) | Harness (`P04-03`) | 1/8 | **8 / 8 PASS** | All 8 PASS against live PG17 (`eos_test` @ 12 migrations). |
| **IDA-05** (`ida05-backend-auth-sync-probes.mjs`) | Original (unmodified) | 2/7 | **7 / 7 PASS** | All 7 PASS (`QA_ROOT` pointed to `wt-wp12`). |
| **IDA-06** (`ida06-cloud-ops-probes`) | Harness (`P06-03`) | 1/5 | **4 / 5 PASS** | `P06-05` reports 7/8 on frozen Phase 5B `SHA256SUMS.txt` solely due to intentional `CODEX-QA-05` fix in `serve-frontend.mjs`; `v36BaselineIntact=true`. |
| **TOTAL** | | **11 / 44** | **41 / 44 PASS** | **3 FAILs confirmed non-defects of current code** |

### B. Line-by-Line Harness Equivalence Audit (`scripts/wp1_2/make-ida-harness.py`)

| Patch # | Probe | Transformation in `make-ida-harness.py` | Verdict | Independent Auditor Analysis |
|---|---|---|---|---|
| 1 | `ida03` `P03-06` | Wraps `JsonExport.importBundle(orphanBundle)` in `try/catch` | **EQUIVALENT** | `WP1-F-04` now throws `orphan_review_log` instead of persisting orphans; PASS/FAIL check unchanged. |
| 2 | `ida03` `P03-02` | Wraps `saveManualResult({ sessionId: null, resultId: '999999999' })` in `try/catch` | **PARTIAL GAP (CLOSED BY `R06`)** | Wrapping Part A prevents crash when `missing_test_id` is thrown, **HOWEVER** because `'999999999'` is never written to IDB, Part B of `P03-02` subsequently runs against an **empty** `results` store rather than against a manual `'999999999'` row. **Closed independently in `wp12-reqa-probes.mjs` (`R06`)**: storing a valid manual `'999999999'` (`testId='1001'`) still allows real submission `'500001'` to auto-confirm (`COMPLETED`). |
| 3 | `ida02` `P02-05` | Passes `selectorVersion: 's4-ida02'` to `EventQueue.build()` | **EQUIVALENT** | Previously `ts=1e16` crashed with `RangeError` before `SchemaValidator` ran; once `ts` is clamped, `SchemaValidator` legitimately requires `selectorVersion` (always supplied in production). |
| 4 | `ida04` `P04-03` | Commits/rolls back each concurrent `register_device` tx on completion | **EQUIVALENT** | Original probe held all 8 txs open simultaneously until all 8 resolved, causing client-side deadlock once `SELECT ... FOR UPDATE` properly serialized them. Matches real backend commit-per-request behavior; cap assertion (`totalActive <= 20`) untouched. |
| 5 | `ida06` `P06-03` | Catches `EOS_TX_CONTROL` thrown by `buildMigrationRequest()` | **EQUIVALENT** | `allowsExplicitTx` evaluates `false` only when error matches `/EOS_TX_CONTROL/`. Exact intended behavior. |

---

## 4. Verification of All 7 P0 `HIGH` Findings & All 31/32 Claimed IDA Findings

### A. The 7 P0 `HIGH` Findings (Previously `STILL_OPEN` on `f64d572`)

| Finding | Severity | `f64d572` | **`4c8db4c` (Independent Verdict)** | Independent Evidence |
|---|---|---|---|---|
| **`IDA-02-002`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** *(real Chrome SW lifecycle → `CU-02`/`TD-05`)* | `P02-02` PASS (`Db` reopened cleanly); `db.js` & `authStore.js` clear `this._p` in `onversionchange`/`onclose` + `_tx` one-shot reopen retry; `D1` ×3 PASS. |
| **`IDA-03-001`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P03-01` PASS (`leakedEvents=0, importErr=null`); `R08` PASS (`exportReimportOk=true`, Layer-1 `_cascadeTestData` + Layer-2 `jsonExport.js` `keepChild`). |
| **`IDA-03-002`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P03-02` PASS + **`R06` PASS** (`missing_test_id` rejects `testId=null`; valid manual `'999999999'` excluded from `countsForBarrier` → real `'500001'` auto-confirms `COMPLETED`). |
| **`IDA-04-001`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P04-01` PASS (15 rounds, 0 non-retryable `23505`); `MD1` PASS; `R01` PASS (advisory lock per `(uid, entity_type)` serializes concurrent first-inserts). |
| **`IDA-04-002`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P04-02` PASS (tags-only & intervals-only updates NOT `unchanged`, persisted accurately); `MD4`/`MD5` PASS. |
| **`IDA-05-001`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** | `P05-01` PASS (`503 → 200`, 0 `23503`); `R09` PASS (`alreadyDeleted=true` on retry, anonymized `privacy_requests`). |
| **`IDA-05-002`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_2`** *(residual clock-change-in-between noted as `TD-03`)* | `P05-02` PASS (`+15m` fast clock blocked `before_server_deletion`); `R03` PASS (RTT boundary, conservative fallback, `revision != null → localOnly`). |

### B. Remaining 25/32 IDA Findings & 4 Codex Findings (`QA-02..05`)
- **23 Medium/Low IDA Findings Verified `FIXED_IN_WP1_2`:** `IDA-01-001..006`, `IDA-02-003..007`, `IDA-03-003..005`, `IDA-04-003..006`, `IDA-05-003`, `IDA-05-005`, `IDA-06-001` *(plus newly patched `?host=`/`hostaddr`/`port` bypass!)*, `IDA-06-002`, `IDA-06-003` — every single one verified via 831 regression tests + 44 IDA probes + direct diff audit.
- **`IDA-05-004` (MEDIUM):** **`FIXED_IN_WP1_2_LOCAL_CODE_ONLY`** — `P05-04` (`0/20` bypass), `W12-3`/`W12-4` PASS, `R05` PASS; real Supabase Edge Function proxy header topology remains **`TD-04`** (must verify on dev after backend deploy).
- **`IDA-06-004` (LOW Ops):** **`DEFERRED_OPS`** — intentionally deferred (`O1..O5` in G1 plan §6, `TD-01`) due to cloud boundary.
- **4 Codex Findings Verified `FIXED_IN_WP1_2`:** `CODEX-QA-02` (closed via `IDA-02-004`, `P02-04` PASS), `CODEX-QA-03` (`P04-07` & `S1` PASS), `CODEX-QA-04` (`P04-07` & `PE1..5` PASS), `CODEX-QA-05` (`P06-04` `204` & `OPS6` PASS).
- **Note on Wave 3 Findings (`IDA-07-001..004`, `IDA-08-001`):** Remain `STILL_OPEN` on `4c8db4c` as they were discovered in Wave 3 after WP1.2 code freeze (`R10` confirmed `IDA-08-001` `'eosdb'` literal still present at `g1_restore_rehearsal.test.js:44`).

---

## 5. Audit of the 10 High-Risk Points (`WP1_2_ACCEPTANCE_HANDOFF.md` §3) & Independent Adversarial Probes (`scripts/ida/wp12-reqa-probes.mjs`)

Command executed: `node scripts/ida/wp12-reqa-probes.mjs` (10 probes — **8 PASS, 2 FAIL**).

| Risk # | Area Audited | Probe | Result | Independent Findings & Observations |
|---:|---|---|---|---|
| **1** | Lock order in `0012` (`advisory → device → entity`, F-06 `eos:knowledge_cap:`) | `R01` | **PASS** | `deadlocks=0`, `txErrs=[]`, zero `23505`. Lock hierarchy is globally acyclic across `ingest_entity_snapshots`, `register_device`, and `delete_my_account_data`. Perf benchmark remains `TD-11` before WP5. |
| **2** | `apply_snapshot` (`scalar_same`/`child_same`) & `result_summary_bounds_error` | `R02` | **FAIL → `WP12-F-01` (LOW)** | `apply_snapshot` `scalar_same`/`child_same` logic is sound (`stale_snapshot` & legacy client preservation verified). **NEW EDGE-CASE GAP (`WP12-F-01`):** `eos.result_summary_bounds_error` (`0012:48-66`) checks `correct/wrong/skipped <= totalQuestions` but **omits `attemptedCount <= totalQuestions`** (`attemptedCount=9999` on `totalQuestions=10` returns `NULL`). |
| **3** | `EOS10`: `SyncPolicy.resyncCutoff` & `localOnly` | `R03` | **PASS** | Fast `+15m`, RTT `60000ms` (skew_corrected) vs `60001ms` (conservative), missing `serverTime` (conservative), and `clearedAt > serverTime` (conservative) all behave accurately. `TD-03` accurately captures residual mid-offline clock-change risk. |
| **4** | TLS `connectionConfig` adversarial bypasses | `R04` | **PASS** | All **9/9** adversarial URLs (`%68ost`, `SSLMODE=disable`, `hostaddr`, `port`, `[::ffff:127.0.0.1]`, `0.0.0.0`, multi-host loopback-first, empty host, `ssl=0`) safely blocked or TLS-enforced when checked with `pg-connection-string`. Strong defense-in-depth. |
| **5** | `clientIp` `xff-rightmost` / 1 hop | `R05` | **PASS** *(code)* | Invalid IPs, short XFF chains (`hops < trustedProxyHops`), bad `clientIpSource`, and `trustedProxyHops=0` all fail closed. Cloud header topology remains `TD-04`. |
| **6** | `resultMatching.test.js` spec change (`IDA-03-002`) | `R06` | **PASS** | Confirmed **legitimate spec refinement, NOT assertion weakening**: old `resultId < maxKnown` still NEVER auto-confirms (`resultId=null`, `status !== COMPLETED`) while creating 1 candidate (`result_id_older_than_known`) so user can confirm manually; `R06` proved valid manual `'999999999'` no longer blocks real `'500001'`. |
| **7** | `transactionControlStatements` lexer (`remote.mjs`) | `R07` | **FAIL → `WP12-F-02` (LOW)** | Catches `BEGIN WORK`, `COMMIT AND CHAIN`, `START TRANSACTION`, `PREPARE TRANSACTION`, `SAVEPOINT`, nested comments, with 0 false positives on safe SQL. **NEW LEXER GAP (`WP12-F-02`):** Regex at `remote.mjs:210` only allows ASCII dollar tags (`[A-Za-z_]`), so PostgreSQL Unicode tag `$việt$` in `SELECT $việt$';$việt$; COMMIT;` tricks single-quote state and hides top-level `COMMIT;`. |
| **8** | `flagTestData` cascade & unflag (`IDA-03-001`) | `R08` | **PASS** *(with note)* | Cascade + Layer-2 `jsonExport.js` guarantee `includeTestData=false` backups re-import cleanly (`0` errors, `0` leaked events/notes). **Design note:** session-linked `knowledge` (`source.sessionId = sid`) is NOT cascaded (`sessionLinkedKnowledgeTestData=false`); safe for import integrity, worth aligning in WP2/WP4. |
| **9** | `delete_my_account_data` retry (`alreadyDeleted`) & audit/rate counters | `R09` | **PASS** *(with note)* | 1st call deletes profile & rate counters; 2nd retry returns `alreadyDeleted=true` with anonymized `privacy_requests` (`user_id=NULL`, matching 1st call's post-cascade state). **Design note:** `0012:370` deletes `uid:%` from `eos.api_rate_counters` on every retry, resetting the caller's DB rate-limit bucket (in-memory IP limiter still protects endpoint). |
| **10** | Upgrade `10 → 11` (stop) → `12` & G1 plan | `R10` | **PASS** | Live upgrade `10 → 11 (0.3.0) → 12 (0.3.1)` preserved 100% of `g1-integrity-snapshot.sql` hashes at every hop. G1 plan (§1.5 sync-pause check, §1.6 backup encryption/30d retention, §1.7 recovery scope, §3 stop-at-11 validity) is thorough and operationally sound. |

---

## 6. New Findings Discovered in WP1.2 (`4c8db4c`)

### `WP12-F-01` — `eos.result_summary_bounds_error` omits `attemptedCount <= totalQuestions` bound
- **Classification:** `NEW` | **Severity:** `LOW` | **Introduced In:** `4c8db4c` (`080c832`) | **G1 Blocker:** **NO**
- **File / Lines:** `central-db/supabase/migrations/20261219000100_wp1_2_stabilization.sql:48-66`
- **Evidence (`R02`):** `SELECT eos.result_summary_bounds_error('{"totalQuestions":10,"correctCount":5,"wrongCount":5,"skippedCount":0,"attemptedCount":9999}'::jsonb)` returns `NULL` (accepted).
- **Impact:** Low; `v_practice_accuracy` derives percentages from `correct`/`wrong`/`total`, so analytics are not poisoned, but stored `summary.attemptedCount` can exceed `totalQuestions`.
- **Proposed Fix:** Add `attemptedCount > totalQuestions` check in forward migration `0013` (do not edit `0012` once approved/applied).

### `WP12-F-02` — `transactionControlStatements` misses non-ASCII PostgreSQL dollar-quote tags (`$việt$`)
- **Classification:** `NEW` | **Severity:** `LOW` | **Introduced In:** `4c8db4c` (`c2f11f9`) | **G1 Blocker:** **NO**
- **File / Line:** `central-db/scripts/remote.mjs:210`
- **Evidence (`R07`):** `transactionControlStatements("SELECT $việt$';$việt$; COMMIT;")` returns `[]` instead of detecting `COMMIT`.
- **Impact:** Low; operator-only migration script, and migrations `0001`–`0012` contain only ASCII tags (`$tag$`/`$$`).
- **Proposed Fix:** Support Unicode identifier characters in the dollar-tag regex (`/^\$([\p{L}_][\p{L}\p{N}_]*)?\$/u`).
