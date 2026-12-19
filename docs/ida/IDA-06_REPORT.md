# IDA-06 — Independent Deep Audit Report: Phase 5B (Supabase Cloud Integration, Packaging & Operational Safety)

- **Audit ID:** `IDA-06` (Wave 2 — Phase 5B Cloud Integration, TLS, Deployment Guardrails & Release Integrity)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Historical Snapshots Audited:**
  - Phase 5B Development checkpoint: `f1450473c2784e990909ec4e1e88d0b207f831f7` (`f145047`)
  - Phase 5B Closeout (WP0): `5a6c60624fafa2e39554991478875b63037c8d9c` (`5a6c606`)
- **Latest Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`)
- **Remote Network Boundary:** **ZERO requests to remote Supabase or STUDY4.** All script guardrail, TLS parsing, `serve-frontend.mjs`, PG17 `verify` SQL, and SHA-256 checks executed 100% locally.
- **Production Source Modified:** **NO** (0 production files modified; baseline V3.6 untouched).

---

## 1. Executive Summary

Phase 5B baseline tests (`TLS1`–`TLS4` including real Deno `supabase/edge-runtime:v1.82.0`, `SF1`–`SF4`) pass **8/8**, and all **8/8** release artifacts in `release/phase5b/SHA256SUMS.txt` match their checksums cleanly. Independent adversarial auditing uncovered **4 NEW `STILL_OPEN` findings** (2 Medium, 2 Low) and re-verified **2 `KNOWN | STILL_OPEN` findings** (`CODEX-QA-05` and `WP1-F-03a`):

- **2 MEDIUM (`STILL_OPEN` on `f145047`..`decfbc8`):**
  - **`IDA-06-001`**: **TLS Fail-Closed Bypass via Duplicate `sslmode` Query Param (`db.js:23-36`).** When `EOS_DB_CA_CERT` is unset, `connectionConfig()` checks `u.searchParams.get('sslmode') !== 'verify-full'` (which inspects only the **first** occurrence), whereas `pg-connection-string` (`pg@8.23.1`) lets the **last** occurrence win. Passing `?sslmode=verify-full&sslmode=disable` passes the fail-closed check while `pg` parses **`ssl: false`** — downgrading a remote DB connection to cleartext! Additionally, `URLSearchParams.delete(k)` is case-sensitive when `caCert` is set.
  - **`IDA-06-002`**: **Hardcoded `0.2.0 / 10` Migration Check in `remote-deploy.mjs:80-84` Blocks Backend Deploy After G1 (`0011`).** Unlike `central-db/scripts/remote.mjs:28` (updated in WP1 for `10 | 11`), `remote-deploy.mjs:83` still blocks deploy unless `r.v === '0.2.0' && r.n === 10`. Applying `0011` (`0.3.0 / 11`) will immediately break `remote-deploy.mjs check` and `deploy`.
- **2 LOW (`STILL_OPEN` on `f145047`..`decfbc8`):**
  - **`IDA-06-003`**: `central-db/scripts/remote.mjs:171-180` (`buildMigrationRequest`) does not reject migration SQL containing explicit `BEGIN;` / `COMMIT;` statements, which silently breaks the single-request implicit-transaction rollback guarantee verified by `probeAtomicity()`.
  - **`IDA-06-004`**: Operational readiness risk from open Phase 5B Closeout items (`C7` unscheduled `eos.run_maintenance()`, `C11` open signup on Dev) compounding with `IDA-04-006` (`api_rate_counters` growth + deleted-UID retention) and `IDA-05-004` (`XFF` spoofing) on Supabase Free Tier (500 MB).
- **2 `KNOWN | STILL_OPEN` Re-verified on `decfbc8`:**
  - **`CODEX-QA-05`** (`codex/independent-support:lac-copilot/docs/qa/FINDINGS.md`): `backend/scripts/serve-frontend.mjs` still returns `404` on `GET /favicon.ico`.
  - **`WP1-F-03a`** (`antigravity/qa-phase6b-wp1:WP1_ANTIGRAVITY_QA_REPORT.md`): `central-db/scripts/remote.mjs:270` still asserts `r.eos_api.login === false`, which fails on any post-Phase-5B environment where `ALTER ROLE eos_api LOGIN` has been applied.
- **Verified Strong Controls:**
  - `serve-frontend.mjs`: `6/6` path traversal attempts blocked (`404`), `POST` blocked (`405`), binds strictly to `127.0.0.1`, sets strict `CSP` (`frame-ancestors 'none'`).
  - Offline CLI guardrails: `remote-deploy.mjs` & `remote.mjs` fail fast (`exit 1`) on mismatched `SUPABASE_PROJECT_REF` or missing `--confirm`.
  - `release/phase5b/SHA256SUMS.txt`: **8/8 PASS**; `english-os-v3.6-animated-lac.html` intact (`6f6f8724...`).

---

## 2. Regression & Adversarial Execution Matrix

### 2.1 Regression Suites Executed

| Suite | Scope | Result |
|---|---|---|
| `backend/tests/tls.test.js` (`TLS1`–`TLS4`) | Node + live Deno `supabase/edge-runtime:v1.82.0` container | **4/4 PASS** |
| `backend/tests/serveFrontend.test.js` (`SF1`–`SF4`) | Windows/POSIX `isMain` + live HTTP loopback server | **4/4 PASS** |

### 2.2 Independent Adversarial Probe Results (`scripts/ida/ida06-cloud-ops-probes.mjs`)

- **Command:** `EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:55432/eos_test node scripts/ida/ida06-cloud-ops-probes.mjs`
- **Fixtures:** `scripts/ida/fixtures/ida06-ops-cases.json`
- **Summary:** `total=5 | PASS=1 | FAIL=4`

| Probe ID | Target | Result | Finding ID | Lifecycle Status | Summary Evidence |
|---|---|---|---|---|---|
| `P06-01` | `db.js:connectionConfig` duplicate `sslmode` & case sensitivity | **FAIL** | `IDA-06-001` | `NEW \| STILL_OPEN` | `?sslmode=verify-full&sslmode=disable`: `guardAccepted=true`, `pgParsedSsl=false` (cleartext!) |
| `P06-02` | `remote-deploy.mjs` post-0011 check & offline guardrails | **FAIL** | `IDA-06-002` | `NEW \| STILL_OPEN` | `hardcoded(0.2.0 && 10)=true`; offline `badRefExit=1`, `noConfirmExit=1` |
| `P06-03` | `remote.mjs` `verify` SQL (PG17) + `buildMigrationRequest` TX check | **FAIL** | `IDA-06-003`, `WP1-F-03a` | `NEW` & `KNOWN \| STILL_OPEN` | `assertsEosApiNologin=true`, `allowsExplicitBeginCommit=true`; PG17 `authDirectWriteTables=0`, `definerBadSearchPath=0` |
| `P06-04` | `serve-frontend.mjs` traversal/method/CSP/loopback + `CODEX-QA-05` | **FAIL** | `CODEX-QA-05` | `KNOWN \| STILL_OPEN` | `traversal404=6/6`, `post405=true`, `loopbackOnly=true`, `hasCSP=true`; `/favicon.ico status=404` |
| `P06-05` | `release/phase5b/SHA256SUMS.txt` & V3.6 SHA-256 | **PASS** | — | Verified Safe | `SHA256SUMS.txt=8/8 OK`, `v36BaselineIntact=true` |

---

## 3. Detailed Findings

### `IDA-06-001` — TLS Fail-Closed Guard Bypass via Duplicate `sslmode` Query Parameter

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`f145047` through `decfbc8`)
- **Location:** `backend/supabase/functions/_shared/eos/db.js:23-36` (`connectionConfig`)
- **Root Cause:** `URLSearchParams.get('sslmode')` returns the **first** query value, whereas `pg-connection-string.parse()` iterates parameters left-to-right so the **last** value wins. With `caCert` unset, `?sslmode=verify-full&sslmode=disable` satisfies `u.searchParams.get('sslmode') === 'verify-full'` while `pg` disables TLS (`ssl: false`). Additionally, when `caCert` is set, `u.searchParams.delete(k)` only deletes lowercase names, retaining `?SSLMODE=disable` in the URL string.
- **Reproduction:** Run `P06-01` in `scripts/ida/ida06-cloud-ops-probes.mjs`.
- **Expected:** When `caCert` is unset for a non-loopback host, verify `getAll` across all case-insensitive `sslmode` keys has length `1` and value `'verify-full'` (and no `uselibpqcompat=true` or `ssl=false`). When `caCert` is set, delete all case-insensitive matches of `URL_SSL_PARAMS`.
- **Actual:** `guardAccepted=true, pgParsedSsl=false (DOWNGRADED TO CLEARTEXT!)`; `uppercaseParamRetained=true`.
- **Impact:** Misconfigured or concatenated `EOS_DB_URL` secrets containing duplicate `sslmode` parameters silently bypass fail-closed TLS protection and expose `eos_api` credentials in transit.
- **Recommended Fix:** Inspect `[...u.searchParams.entries()]` case-insensitively: reject duplicate or conflicting SSL parameters when `!caCert`, and strip all case-insensitive SSL keys when `caCert` is set.

---

### `IDA-06-002` — `remote-deploy.mjs` Hardcodes `db_version = 0.2.0` & `10` Migrations (Blocks Post-G1 Deploy)

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`f145047` through `decfbc8`)
- **Location:** `backend/scripts/remote-deploy.mjs:80-84`
- **Root Cause:** Blocking pre-deploy check asserts `r.v === '0.2.0' && r.n === 10`. WP1 updated `central-db/scripts/remote.mjs:28` to allow `{ 10: '0.2.0', 11: '0.3.0' }` but omitted `remote-deploy.mjs`.
- **Reproduction:** Run `P06-02` in `scripts/ida/ida06-cloud-ops-probes.mjs`.
- **Expected:** `remote-deploy.mjs` accepts all compatible DB schema states (`0.2.0/10` and `0.3.0/11`, or reads the expected table from shared metadata).
- **Actual:** `hardcoded(r.v === '0.2.0' && r.n === 10) = true` → blocks `remote-deploy.mjs check` and `deploy` immediately after G1 (`0011`) is applied.
- **Recommended Fix:** Align `remote-deploy.mjs:80-84` with `EXPECTED_BY_MIGRATIONS` (`10 → 0.2.0`, `11 → 0.3.0`) before G1 execution.

---

### `IDA-06-003` — `remote.mjs:buildMigrationRequest` Does Not Guard Against Explicit `BEGIN`/`COMMIT` Inside Migration SQL

- **Classification:** `NEW` | **Severity:** `LOW` | **Status:** `STILL_OPEN` (`f145047` through `decfbc8`)
- **Location:** `central-db/scripts/remote.mjs:169-180`
- **Root Cause:** `remote.mjs` relies on PostgreSQL's implicit single-transaction wrapper for multi-statement Query messages (verified via `probeAtomicity()`). If a future migration file embeds explicit `BEGIN;` / `COMMIT;`, PostgreSQL ends the implicit transaction early, leaving partial DDL applied if a later statement fails.
- **Reproduction:** Run `P06-03` in `scripts/ida/ida06-cloud-ops-probes.mjs`.
- **Actual:** `allowsExplicitBeginCommit = true` (no pre-apply check rejects top-level `BEGIN`/`COMMIT`/`ROLLBACK` outside dollar-quoted function bodies).
- **Recommended Fix:** Reject migration SQL containing top-level `BEGIN`/`COMMIT`/`ROLLBACK` (stripping comments and dollar-quoted blocks) before sending to Management API.

---

### `IDA-06-004` — Unclosed Phase 5B Operational Items (`C7`, `C11`) Compound Free-Tier Storage & Abuse Risks

- **Classification:** `NEW` | **Severity:** `LOW` (Operational Readiness) | **Status:** `STILL_OPEN` (`5a6c606` through `decfbc8`)
- **Location:** `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md:25,29` (`C7`, `C11`)
- **Analysis:**
  - `C7`: `eos.run_maintenance()` has no scheduled cron job on Dev/Cloud. Combined with `IDA-04-006` (`api_rate_counters` retains deleted UIDs and never expires rows without maintenance) and `sync_batches` 30-day receipts, tables grow unboundedly toward Supabase Free Tier's 500 MB cap.
  - `C11`: `"Allow new users to sign up"` remains enabled on Dev (`jtcpsngwjogwugbesmiu`), widening exposure to `IDA-05-004` (`XFF` bypass) and `IDA-05-005` (`dataGeneration=0` export error for fresh signups).
  - `C5` / `C6`: Deferred to WP7 — note that Wave 2 `IDA-04-001` (2-device concurrent first-insert `retryable: false`) and `IDA-04-002` (silent child drop) directly affect `C5` multi-device acceptance criteria and should be fixed before WP7 testing.
- **Recommended Fix:** Follow the closeout order in `PHASE5B_CLOSEOUT_CHECKLIST.md` (`C2 → C11 → C7`) once PO authorizes cloud operations, and schedule `eos.run_maintenance()` daily before long-term real usage.

---

## 4. Prior Findings Cross-Check (Normalized by Source)

| Normalized ID | Source | Status on `decfbc8` | Runtime Evidence |
|---|---|---|---|
| **`CODEX-QA-05`** | `codex/independent-support:lac-copilot/docs/qa/FINDINGS.md` (`4a4cade`..`f145047`) | **`KNOWN \| STILL_OPEN`** | `P06-04`: `GET /favicon.ico` returns `404` on `serve-frontend.mjs` (causes `FE2` console error). |
| **`WP1-F-03a`** | `antigravity/qa-phase6b-wp1:WP1_ANTIGRAVITY_QA_REPORT.md` (`decfbc8`) | **`KNOWN \| STILL_OPEN`** | `P06-03`: `central-db/scripts/remote.mjs:270` still asserts `r.eos_api.login === false`. |

---

## 5. Computer Use / Operational Checklist (`CU-06`)

| Check ID | Scenario | Expected | Actual | Acceptance Criteria |
|---|---|---|---|---|
| `CU-06-01` | Windows native `node backend/scripts/serve-frontend.mjs` launch + Chrome DevTools console check | Server starts on `127.0.0.1:8787`, zero 404 console errors (after `CODEX-QA-05` fix) | `NOT RUN (ENV_LIMITATION)` | Zero console errors on load in Windows Chrome |
| `CU-06-02` | Remote Supabase Cloud `remote.mjs verify` & `remote-deploy.mjs check` after G1 | Both scripts pass on `db_version = 0.3.0` (`11` migrations) and `eos_api LOGIN = true` | `BLOCKED (NO REMOTE SUPABASE POLICY)` | Verify only after `IDA-06-002` + `WP1-F-03a` fixes and PO G1 approval |

---

## 6. Reproducibility & Artifacts

- **Probe Script:** `scripts/ida/ida06-cloud-ops-probes.mjs`
- **Synthetic Fixtures:** `scripts/ida/fixtures/ida06-ops-cases.json`
- **No production files modified.**
