# IDA-05 — Independent Deep Audit Report: Phase 5A (Backend `eos-api`, Auth, Sync & Connected Frontend)

- **Audit ID:** `IDA-05` (Wave 2 — Phase 5A Backend `eos-api`, Auth, CloudSync, Connected V3.7)
- **Auditor:** Antigravity (Independent QA Engineer / Security Reviewer)
- **Date (UTC):** 2026-12-19
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Historical Snapshot Audited:**
  - Phase 5A (`backend@0.1.0`, `lac-copilot@0.3.0`): `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` (`4a4cade`)
  - Verified via `git diff --stat 4a4cade..decfbc8 -- backend`: `app.js`, `auth.js`, `routes.js`, `ratelimit.js`, `errors.js`, and `validate.js` are **byte-for-byte identical** from `4a4cade` through `f145047` and `decfbc8`.
- **Latest Verification Baseline:** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`)
- **Test Environment:** Local `eos-api` (`createApp`, `createVerifier`, `createDb` max=1 pool) wired directly to isolated local Docker `supabase/postgres:17.12.0.006` (`127.0.0.1:55432`) + local ES256 JWK keypair + mocked Auth Admin API + `fake-indexeddb` + JSDOM. Zero remote Supabase/STUDY4 calls.
- **Production Source Modified:** **NO** (0 production files modified; baseline V3.6 untouched).

---

## 1. Executive Summary

Independent adversarial auditing of `eos-api`, `CloudSync`, `SyncPolicy`, and `frontend/src/connected.js` uncovered **5 NEW `STILL_OPEN` findings** — including **2 HIGH-severity privacy & account-deletion defects** that remain unpatched across `4a4cade`, `f145047`, and `decfbc8`:

- **2 HIGH (`STILL_OPEN` on `4a4cade`..`decfbc8`) — IMMEDIATE PO ALERT:**
  - **`IDA-05-001`**: **Permanent Phase-2 Account Deletion Retry Deadlock (`SQLSTATE 23503`).** `POST /v1/privacy/delete-account` (`app.js:108-121`) deletes `eos.profiles` in Phase 1 and calls Supabase Auth Admin API in Phase 2. If Phase 2 fails transiently (returning `503 account_deletion_incomplete` instructing `"Hãy thử lại"`), retrying `POST /v1/privacy/delete-account` invokes `eos.delete_my_account_data()` again, which attempts `INSERT INTO eos.privacy_requests (user_id, ...)` referencing `eos.profiles(user_id)` (deleted in Attempt 1) → crashes with **`23503 foreign_key_violation` → `500 internal_error`** and NEVER reaches the Auth Admin API again, permanently trapping the user in a zombie auth account!
  - **`IDA-05-002`**: **`EOS10` Fast-Clock Data Resurrection (`CloudSync._handleResync`).** `cloudSync.js:543` sets `cutoff = Math.min(clearedAt, this.now())` and `syncPolicy.js:51` blocks only records with `createdAt < generationCutoff`. When a device's clock is fast (e.g., `+15 min` ahead of server UTC), local records created **before** a server-side `DELETE_ALL_MY_LEARNING_DATA` have `createdAt > clearedAt` and are **re-uploaded right back to the server** immediately after `acknowledge-generation`, violating the core privacy guarantee that deleted cloud data never resurrects.
- **3 MEDIUM (`STILL_OPEN` on `4a4cade`..`decfbc8`):**
  - **`IDA-05-003`**: `GET /v1/analytics/overview` (`routes.js:317-323`) explicitly returns `testDataExcluded: true`, yet `counts.knowledge`, `counts.reviewItems`, and `counts.notes` omit `AND NOT test_data` — counting `test_data = true` records into overview statistics.
  - **`IDA-05-004`**: `X-Forwarded-For` leftmost-IP spoofing (`app.js:23, 126-130`) completely bypasses the in-memory IP rate limiter (`20/20` returned `200 OK` against `limit=5` while keeping the real proxy IP on the right) and enables FIFO bucket eviction (`maxEntries=10_000`) against legitimate users.
  - **`IDA-05-005`**: New-user cloud export fails with `400 invalid_request` (`routes.js:372` vs `0010:319`): `export_manifest()` returns `dataGeneration: 0` for a newly authenticated user with no `eos.profiles` row yet, while `GET /v1/privacy/export/{section}` enforces `generation >= 1` (`min: 1`) — breaking `eoscExport()` for new accounts.
- **Verified Strong Controls (`P05-06`, `P05-07` PASS + `TLS1..4` / `SF1..4` 8/8 PASS):**
  - JWT verification (`7/7` attacks rejected: `alg:none`, `HS256` with public JWK, non-UUID `sub`, `is_anonymous: true`, `role: service_role`, expired JWT, token in `?access_token=`), CORS spoofing (`4/4` rejected), chunked streaming body > limit without `Content-Length` (`413`), 1-connection pool role isolation under DB fault injection (`poolFaultIsolated=true`), log scrubbing (`0` tokens/`sub` leaked), and `connected.js` XSS escaping (`0` injected nodes, event delegation via `data-*`).

---

## 2. Regression & Adversarial Execution Matrix

### 2.1 Regression Suites Executed

| Suite | Scope / Snapshot | Result | Notes |
|---|---|---|---|
| `backend/tests/tls.test.js` | `TLS1`–`TLS4` (`decfbc8`, incl. live Deno `supabase/edge-runtime:v1.82.0` container) | **4/4 PASS** | Verified TLS fail-closed & pinned CA in Node + Deno |
| `backend/tests/serveFrontend.test.js` | `SF1`–`SF4` (`decfbc8`) | **4/4 PASS** | Verified `127.0.0.1` bind & Windows/POSIX `isMain` |
| Full GoTrue stack (`backend npm test`) | Requires GoTrue + SMTP sink container orchestration | `NOT RUN (COVERED VIA DIRECT EOS-API + LIVE PG17 PROBES)` | Core `eos-api` HTTP, JWT, RLS pool, sync, privacy, export, and frontend security tested live in `ida05-backend-auth-sync-probes.mjs` |

### 2.2 Independent Adversarial Probe Results (`scripts/ida/ida05-backend-auth-sync-probes.mjs`)

- **Command:** `EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:55432/eos_test node scripts/ida/ida05-backend-auth-sync-probes.mjs`
- **Fixtures:** `scripts/ida/fixtures/ida05-api-payloads.json`
- **Summary:** `total=7 | PASS=2 | FAIL=5`

| Probe ID | Target | Result | Finding ID | Lifecycle Status | Summary Evidence |
|---|---|---|---|---|---|
| `P05-01` | `POST /v1/privacy/delete-account` Phase-2 failure → retry | **FAIL** | `IDA-05-001` | `NEW \| STILL_OPEN` | Attempt 1: `503 account_deletion_incomplete`; Retry: `500 internal_error`, `sqlstate=23503`, `authAdminCalls=1` |
| `P05-02` | `CloudSync._handleResync` (`EOS10`) with `+15m` client clock skew | **FAIL** | `IDA-05-002` | `NEW \| STILL_OPEN` | `localCreatedAt=12:15Z > computedCutoff=12:01Z` → `postResyncEligible=true (RESURRECTED)` |
| `P05-03` | `GET /v1/analytics/overview` with `testData: true` knowledge/notes | **FAIL** | `IDA-05-003` | `NEW \| STILL_OPEN` | `testDataExcluded=true`, yet `counts={"knowledge":1,"reviewItems":0,"notes":1}` |
| `P05-04` | `X-Forwarded-For` leftmost spoofing vs IP limiter (`limit=5`) | **FAIL** | `IDA-05-004` | `NEW \| STILL_OPEN` | `sameIpBlockedAt6=true`, rotating leftmost XFF: `20/20` returned `200 OK` |
| `P05-05` | New user (`profiles` absent) `GET /v1/privacy/export` → `export/profile` | **FAIL** | `IDA-05-005` | `NEW \| STILL_OPEN` | Manifest `dataGeneration=0` → `export/profile?generation=0` returned `400 (field=generation, reason=range)` |
| `P05-06` | JWT attacks (7), CORS (4), streaming >4KiB, 1-conn pool fault, logs | **PASS** | — | Verified Safe | `jwt=7/7, corsSafe=true, stream413=true, poolFaultIsolated=true, logClean=true` |
| `P05-07` | Connected V3.7 (`frontend/src/connected.js`) XSS escaping | **PASS** | — | Verified Safe | `inlineRevoke=false, dataAttrDelegation=true, injectedNodes=0` |

---

## 3. Detailed Findings

### `IDA-05-001` — Permanent Phase-2 Account Deletion Retry Deadlock (`SQLSTATE 23503`)

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:**
  - `backend/supabase/functions/_shared/eos/app.js:108-121` (`deleteAccount`)
  - `central-db/supabase/migrations/20261216000800_deletion_export.sql:107-120` (`eos.delete_my_account_data`)
  - `central-db/supabase/migrations/20261216000500_sync_privacy.sql:69` (`privacy_requests.user_id references eos.profiles(user_id) on delete set null`)
- **Root Cause:** `deleteAccount` calls `eos.delete_my_account_data` in Phase 1 (deleting `eos.profiles`) before calling Supabase Auth Admin `DELETE /auth/v1/admin/users/:sub` in Phase 2. If Phase 2 fails once, `app.js:119` returns `503 account_deletion_incomplete` telling the user to retry. On retry, `eos.delete_my_account_data` unconditionally executes `INSERT INTO eos.privacy_requests (user_id, ...) VALUES (uid, ...)` — which violates `privacy_requests_user_id_fkey` (`23503`) because `eos.profiles` no longer exists!
- **Reproduction:** Run `P05-01` in `scripts/ida/ida05-backend-auth-sync-probes.mjs`.
- **Expected:** `delete_my_account_data` is idempotent when `eos.profiles` is already absent (inserting `privacy_requests` with `user_id = NULL` or returning `{ deleted: true, alreadyDeleted: true }`), allowing Phase 2 to execute and finish deleting the Auth user.
- **Actual:**
  - Attempt 1: `status=503, code=account_deletion_incomplete`
  - Retry after Auth Admin recovers: `status=500, code=internal_error, authAdminCalls=1, lastSqlstate=23503` (Auth Admin API is never called again).
- **Impact:** Any transient Auth Admin API outage during account deletion permanently leaves the user with an undeletable Supabase Auth identity and broken GDPR/right-to-erasure self-service.
- **Recommended Fix:** In `eos.delete_my_account_data()`, check `IF EXISTS (SELECT 1 FROM eos.profiles WHERE user_id = uid)` before inserting `user_id` into `privacy_requests` (insert `NULL` when already deleted), AND in `app.js` handle already-deleted profile cleanly so Phase 2 always runs on retry.

---

### `IDA-05-002` — `CloudSync._handleResync` (`EOS10`) Fast-Clock Data Resurrection

- **Classification:** `NEW` | **Severity:** `HIGH` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:**
  - `lac-copilot/extension/src/background/cloudSync.js:540-562` (`_handleResync`)
  - `lac-copilot/extension/src/background/syncPolicy.js:51` (`windowDecision`)
- **Root Cause:** `_handleResync` computes `cutoff = Math.min(clearedAt, this.now())` mixing server UTC (`dataClearedAt`) with client wall clock (`this.now()`). On any device whose clock is ahead of server UTC (e.g., `+15 min` Windows/laptop clock skew), local records created *prior* to server wipe have `rec.createdAt > clearedAt = cutoff`, so `SyncPolicy.entityDecision()` marks them `eligible: true` immediately after `POST /v1/sync/acknowledge-generation`.
- **Reproduction:** Run `P05-02` in `scripts/ida/ida05-backend-auth-sync-probes.mjs` (`+15 min` client clock skew).
- **Expected:** Every local record created before the device acknowledges `EOS10` is permanently excluded from re-uploading regardless of client clock skew.
- **Actual:** `localCreatedAt=2026-06-10T12:15:00.000Z`, `serverClearedAt=2026-06-10T12:01:00.000Z`, `computedCutoff=2026-06-10T12:01:00.000Z`, **`postResyncEligible=true (RESURRECTED)`**.
- **Impact:** Directly violates the `EOS10` privacy invariant: wiped server learning data silently re-appears on the server whenever a fast-clock device syncs.
- **Recommended Fix:** On `EOS10`, mark all existing local unsynced records/events up to `Math.max(clearedAt, this.now(), maxLocalCreatedAt + 1)` (or explicitly stamp existing local entity IDs in `entitySync` with `localOnly: true` / record local `generationCutoff = Math.max(clearedAt, this.now(), maxLocalCreatedAt + 1)`) BEFORE calling `acknowledge-generation`.

---

### `IDA-05-003` — `GET /v1/analytics/overview` Counts `test_data = true` While Reporting `testDataExcluded: true`

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:** `backend/supabase/functions/_shared/eos/routes.js:317-323`
- **Cross-Wave Interaction:** Combines with Wave 1 `IDA-03-004` (`views.js` `knowledgeCount`) and `IDA-04-005` (`v_practice_accuracy` / `v_review_activity_daily`) so test data contaminates overview counts both locally and in the cloud API.
- **Reproduction:** Run `P05-03` in `scripts/ida/ida05-backend-auth-sync-probes.mjs`.
- **Expected:** `counts.knowledge`, `counts.reviewItems`, and `counts.notes` filter `AND NOT test_data`, returning `0` when only `testData: true` records exist.
- **Actual:** `status=200, testDataExcluded=true, counts={"knowledge":1,"reviewItems":0,"notes":1}`.
- **Recommended Fix:** Add `and not test_data` to the three `count(*)` subqueries on lines 317–319 of `routes.js`.

---

### `IDA-05-004` — `X-Forwarded-For` Leftmost-IP Spoofing Bypasses IP Rate Limiter

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:** `backend/supabase/functions/_shared/eos/app.js:23, 126-130`, `ratelimit.js:31-48`
- **Reproduction:** Run `P05-04` in `scripts/ida/ida05-backend-auth-sync-probes.mjs` (same IP blocked on 6th call; rotating leftmost `X-Forwarded-For: 203.0.113.<n>, 198.51.100.10` passes `20/20`).
- **Expected:** When behind a trusted single reverse proxy (Supabase Edge/Cloudflare), extract the proxy-set header (`cf-connecting-ip` / `x-real-ip`) or the **rightmost** untrusted hop in `X-Forwarded-For`, never the attacker-controlled leftmost value.
- **Actual:** `rotatingLeftmostXFFWithSameProxyRight = 20/20` returned `200 OK` against `limit=5`, and rotating keys can evict legitimate clients via FIFO `maxEntries=10_000`.
- **Recommended Fix:** Prefer `cf-connecting-ip` / `fly-client-ip` / `x-real-ip` (or rightmost non-proxy hop of `X-Forwarded-For`) and default `trustForwardedFor` to explicit opt-in with configured trusted proxy hop count.

---

### `IDA-05-005` — Cloud Export Fails `400` for Newly Authenticated Users (`dataGeneration = 0`)

- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status:** `STILL_OPEN` (`4a4cade` through `decfbc8`)
- **Location:** `backend/supabase/functions/_shared/eos/routes.js:372` (`min: 1`) vs `central-db/supabase/migrations/20261217000100_phase5_backend_support.sql:319` (`coalesce(gen, 0)`) & `frontend/src/connected.js:287`
- **Reproduction:** Run `P05-05` in `scripts/ida/ida05-backend-auth-sync-probes.mjs` with a newly created `auth.users` account that has no `eos.profiles` row yet.
- **Expected:** `GET /v1/privacy/export/{section}` accepts the exact `dataGeneration` returned by `GET /v1/privacy/export` (`min: 0`), returning empty sections cleanly.
- **Actual:** `manifest` returns `dataGeneration: 0`, and `GET /v1/privacy/export/profile?generation=0` fails with `400 invalid_request (field: "generation", reason: "range")`.
- **Recommended Fix:** Lower `min: 1` to `min: 0` in `routes.js:372` (matching `coalesce(gen, 0)` in `eos.export_page:367`).

---

## 4. Computer Use Verification Checklist (`CU-05` — Connected Frontend & Auth Flow)

| Check ID | Scenario | Steps | Expected | Actual | Acceptance Criteria |
|---|---|---|---|---|---|
| `CU-05-01` | V3.7 Connected OTP login, `sessionStorage` cleanup on tab close & 401 refresh | Open V3.7 via `serve-frontend.mjs` on Chrome, sign in with local test OTP, close tab and reopen | Token absent after tab close; no token in `localStorage`, URL, or console | `NOT RUN (ENV_LIMITATION)` | Zero token leakage in DevTools Storage/Console |
| `CU-05-02` | V3.7 Cloud Export download for brand-new account (`dataGeneration=0`) | Sign in as brand-new user without editing profile, click "Xuất dữ liệu đám mây" | Downloads valid JSON with empty sections | `NOT RUN (ENV_LIMITATION)` | Blocked until `IDA-05-005` is fixed |

---

## 5. Reproducibility & Artifacts

- **Probe Script:** `scripts/ida/ida05-backend-auth-sync-probes.mjs`
- **Synthetic Fixtures:** `scripts/ida/fixtures/ida05-api-payloads.json`
- **No production files modified.**
