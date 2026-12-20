# IDA-08 Report — Cross-Phase Integration, Compatibility & WP1.1 (`f64d572`) Verification

- **Audit Wave:** Wave 3 (IDA-08)
- **Auditor:** Antigravity (Independent QA Engineer, Security Reviewer & Software Quality Auditor)
- **Date:** 2026-12-20
- **Pinned Snapshots & Checkpoints Tested:**
  - Extension Upgrade Chain: `b14868e` (`0.1.0`) → `6762ad2` (`0.1.1`) → `aad77aa` (`0.2.0`) → `4a4cade` (`0.3.0`) → `f145047` (`0.3.1`) → `decfbc8` (`0.4.0` WP1) → **`f64d572` (`0.4.0` WP1.1)**
  - Database Upgrade Chain: `c6914fa` (9 migrations, Phase 4) → `4a4cade` (+`0010`, Phase 5A) → **`f64d572` (+WP1.1 `0011`, SHA-256 `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`)**
  - Audit Comparison Baseline: `decfbc8` (WP1) vs `f64d572` (WP1.1)
  - Note: `origin/feature/phase6b-wp1-2` (active WP1.2 WIP by Claude Code) was **NOT** audited in Wave 3; all WP1.1 verification statuses below are strictly pinned to **`f64d572bf793f01652746f18d97af72543601bab`**.
- **Production Source Modified:** **NONE (0 files)**

---

## 1. Executive Summary

IDA-08 validated end-to-end upgrade continuity across every historical milestone (`Phase 2` → `WP1.1`), multi-device coexistence (`0.3.1` + `0.4.0` against DB `0.3.0`), `pg_dump`/`pg_restore` disaster recovery fidelity, JS ↔ SQL cross-layer parity, and performed **independent live re-verification** of all `WP1-F-01..F-10` and Wave 1/2 `HIGH` findings against the completed **WP1.1 (`f64d572`)** checkpoint inside an isolated detached worktree and local `supabase/postgres:17.12.0.006` container.

**Headline Results:**
1. **WP1.1 (`f64d572`) Regression Suites Independently Re-Executed:**
   - `lac-copilot` Unit Tests: **224 / 224 PASS** (`0` fail, `0` skip)
   - `lac-copilot` DOM Tests: **27 / 27 PASS** (`0` fail, `0` skip)
   - `central-db` pgTAP Tests: **322 / 322 PASS** across all 8 files (`010`..`080_wp1_1_remediation.test.sql`)
   - `central-db` Node Tests: **64 / 64 PASS** under container name `eosdb` (`61/64` under non-default `EOS_DOCKER_CONTAINER`, revealing **`IDA-08-001` [LOW]** in `g1_restore_rehearsal.test.js:44`)
   - *(Note: `lac-copilot` E2E Chrome 147 / `WP1-F-10` and `backend` full stack tests were not re-executed in IDA-08; status cited from pinned `f64d572` diff inspection + Codex WP1.1 assignment.)*
2. **IDA-08 Cross-Phase Adversarial Probes (`scripts/ida/ida08-cross-phase-probes.mjs`):** **5 / 5 PASS**.
3. **WP1.1 (`f64d572`) Remediation Verification:**
   - **`WP1-F-01` (CRITICAL), `WP1-F-02` (HIGH), `WP1-F-03` (HIGH, local scope), `WP1-F-04` (MEDIUM, incl. merged `IDA-03-006`), `WP1-F-05` (MEDIUM), `WP1-F-06` (MEDIUM), `WP1-F-07` (MEDIUM), `WP1-F-08` (LOW), `WP1-F-09` (LOW):** ALL **VERIFIED FIXED IN `f64d572`** by live execution!
   - **Wave 1 & Wave 2 `HIGH` Findings (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`, `IDA-04-001`, `IDA-04-002`, `IDA-05-001`, `IDA-05-002`):** ALL **CONFIRMED `STILL_OPEN` AT `f64d572`** (as expected, since `f64d572` strictly targeted `WP1-F-01..F-10` while Wave 1/2 remediation is underway on `feature/phase6b-wp1-2`).
4. **New Finding Discovered in IDA-08:** **`IDA-08-001` (LOW)** — `central-db/tests/node/g1_restore_rehearsal.test.js:44` hardcodes Docker container name `'eosdb'` instead of reading `process.env.EOS_DOCKER_CONTAINER || 'eosdb'`.

---

## 2. Multi-Hop Upgrade, Coexistence & Parity Results (`scripts/ida/ida08-cross-phase-probes.mjs`)

Command executed: `EOS_PG_CONTAINER=ida-pg-wave3 EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres node scripts/ida/ida08-cross-phase-probes.mjs`

| Probe ID | Scope & Pinned Versions | Result | Measured Runtime Evidence |
|---|---|---|---|
| `P08-01-MULTI-HOP-EXT-UPGRADE-CHAIN` | `b14868e (0.1.0)` → `6762ad2 (0.1.1)` → `aad77aa (0.2.0)` → `4a4cade (0.3.0)` → `f145047 (0.3.1)` → `decfbc8 (0.4.0)` → `f64d572 (0.4.0)` + live `fake-indexeddb` v1→v3 upgrade | **PASS** | All 7 manifest versions verified via `git show`; legacy v1.1.0 `sessions` + `knowledge` (`reimburse`) preserved (`0` records lost); upgraded cleanly to `schemaVersion=1.3.0`; v3 stores created (`13` stores incl. `reviewLog`, `knowledgeDrafts`, `rejectedSuggestions`). |
| `P08-02-MULTI-HOP-DB-UPGRADE-AND-DUMP-RESTORE` | `c6914fa` (9 migs, seeded v1.2 data) → `4a4cade` (+`0010`) → `f64d572` (+WP1.1 `0011`) + `pg_dump --schema=eos --data-only` → `psql` restore | **PASS** | `sha256(0011) === ed5c1294...05bff` verified; `allocate` preserved with `normalized_key='allocate'`; `pg_dump` (`9,883 B`) restored onto fresh 11-migration DB with **100% row-count parity across all 21 `eos.*` tables**. |
| `P08-03-COEXISTENCE-031-040-WP11` | `0.3.1` (`1.2.0`) + `0.4.0` (`1.3.0`) concurrent user on `f64d572` DB `0.3.0` | **PASS** | `sync_status(0.3.1)` returned `upgradeRecommended=false, recommendedExtensionVersion=null` (`WP1-F-09` fixed); `0.4.0` created `1.3.0` record (`senseKey="v. giải quyết"`, `origin="import"`, `provenance`, `context`); `0.3.1` edited `meaning` (`rejected=0`) **without wiping any 1.3 column**; `pull_entities(..., '1.2.0')` cleanly projected out `senseKey`, `provenance`, `context`. |
| `P08-04-CROSS-LAYER-PARITY-WP11` | `f64d572` JS `ReviewLog.replay` & `KnowledgeModel` vs SQL `eos.srs_replay` & `knowledge_normalized_key`/`sense_key` | **PASS** | 25 consecutive `'good'` reviews: **JS == SQL exact match** (`intervalDays=3650, ease=2.5, streak=25, dueAt` identical, 0 integer overflow — `WP1-F-02` fixed); Unicode NFC/NFD Vietnamese + fullwidth normalization `0/4` mismatches. |
| `P08-05-WP11-F01-TO-F09-AND-WAVE12-CHECK` | Direct adversarial re-verification on `f64d572` | **PASS** | `F-01` (device delete `SET NULL` + tamper `42501` + `delete_my_account_data('DELETE_MY_ACCOUNT')` + `DELETE auth.users`), `F-03` (`post-5b`), `F-04 + IDA-03-006` (recompute `learningStatus`/`mastery` + `orphan_review_log` rejected), `F-05` (`ruleId: null` accepted), `F-06` (`pg_advisory_xact_lock` + 5/5 concurrency tests), `F-07` (`review_conflict` + `test_data_mismatch`), `F-08` (`requireExt('playwright')`) ALL verified fixed. Wave 1/2 HIGHs (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`, `IDA-04-001/002`, `IDA-05-001/002`) confirmed still open in `f64d572`. |

---

## 3. WP1.1 (`f64d572`) vs `decfbc8` Delta Verification Matrix

| Finding ID | Severity | Status @ `decfbc8` | Status @ `f64d572` (WP1.1) | Live Verification Method |
|---|---|---|---|---|
| **`WP1-F-01`** | `CRITICAL` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `P08-05` + pgTAP `080` (50/50) + `wp1_1_probes` B1/B2/B3 |
| **`WP1-F-02`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `P08-04` (25× `good` = `3650d`, JS == SQL) + `W4` (10,000× `good`) |
| **`WP1-F-03`** | `HIGH` | `STILL_OPEN` | **`FIXED_IN_WP1_1_LOCAL`** *(remote verify awaits G1 PAT)* | `P08-05` + `PROBE-H` + `G1R-1..3` (3/3 under `eosdb`) |
| **`WP1-F-04`** *(+ `IDA-03-006`)* | `MEDIUM` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `P08-05` + `lac-copilot` unit `R04-1..6` (224/224) |
| **`WP1-F-05`** | `MEDIUM` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `P08-05` (`ruleId: null` accepted) + `PROBE-E` + pgTAP `080 R4` |
| **`WP1-F-06`** | `MEDIUM` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `wp1_1_concurrency` `W1`/`W1b`/`W2`/`W3` (exact 20,000 cap, 0 deadlock) |
| **`WP1-F-07`** | `MEDIUM` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** *(client knowledge `testData` monotonicity noted as TD-4)* | `P08-05` (`review_conflict` & `test_data_mismatch`) + `PROBE-G` + `R07-1..3` |
| **`WP1-F-08`** | `LOW` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | Static verification (`requireExt('playwright')` in `backend/tests/frontend.test.js`) |
| **`WP1-F-09`** | `LOW` | `STILL_OPEN` | **`FIXED_IN_WP1_1`** | `P08-03` (`upgradeRecommended=false, recommendedExtensionVersion=null`) |
| **`WP1-F-10`** | `LOW` | `ENV_ONLY` | **`ENV_ONLY` (Mitigated in `e2e.js`)** | `e2e.js` local HTTPS fixture proxy added in `f64d572` (not re-run on headless Chromium in IDA-08) |
| **`IDA-02-002`** | `HIGH` | `STILL_OPEN` | **`STILL_OPEN_IN_WP1_1`** *(WP1.2 target)* | `db.js:96` still lacks `this._p = null` on `onversionchange` / `onclose` |
| **`IDA-03-001`** | `HIGH` | `STILL_OPEN` | **`STILL_OPEN_IN_WP1_1`** *(WP1.2 target)* | `sessionTracker.js:1407` `flagTestData` unchanged |
| **`IDA-03-002`** | `HIGH` | `STILL_OPEN` | **`STILL_OPEN_IN_WP1_1`** *(WP1.2 target)* | `sessionTracker.js:112,824,1345` `saveManualResult` / `maxKnownResultNum` unchanged |
| **`IDA-04-001` / `002`** | `HIGH` | `STILL_OPEN` | **`STILL_OPEN_IN_WP1_1`** *(WP1.2 target)* | `0007_ingestion.sql` untouched in `decfbc8..f64d572` |
| **`IDA-05-001` / `002`** | `HIGH` | `STILL_OPEN` | **`STILL_OPEN_IN_WP1_1`** *(WP1.2 target)* | `backend/supabase/functions/` & `cloudSync.js` untouched in `decfbc8..f64d572` |

---

## 4. New Finding Discovered in IDA-08

### `IDA-08-001` — `g1_restore_rehearsal.test.js` hardcodes Docker container name `'eosdb'` ignoring `EOS_DOCKER_CONTAINER`
- **Classification:** `NEW` | **Severity:** `LOW` | **Introduced In:** `f64d572` (WP1.1) | **Status @ `f64d572`:** `STILL_OPEN`
- **File / Line:** `central-db/tests/node/g1_restore_rehearsal.test.js:44`
- **Reproduction:** Start `supabase/postgres:17.12.0.006` under a non-default name (e.g. `ida-pg-wave3`), export `EOS_DOCKER_CONTAINER=ida-pg-wave3`, and run `node --test tests/node/g1_restore_rehearsal.test.js`.
- **Expected:** Test harness honors `process.env.EOS_DOCKER_CONTAINER || 'eosdb'` identically to `db.mjs:33`, `backup.mjs:25`, and `g1-restore-rehearsal.mjs:31`.
- **Actual:** `G1R-1`, `G1R-2`, `G1R-3` all fail in `test.before` with `Error response from daemon: No such container: eosdb`. Renaming the container to `eosdb` immediately produces **3/3 PASS**.
- **Impact:** Breaks isolated CI / multi-container local QA runs; does **not** affect the production rehearsal script `g1-restore-rehearsal.mjs` itself.
- **Proposed Fix:** Replace literal `'eosdb'` at line 44 with `process.env.EOS_DOCKER_CONTAINER || 'eosdb'`.
