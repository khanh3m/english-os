# ENGLISH OS — Computer Use Verification Suite (`CU-01` .. `CU-06`)

- **Author:** Antigravity (Independent QA Engineer)
- **Date:** 2026-12-20
- **Branch:** `antigravity/independent-deep-audit`
- **Purpose:** Covers all real-browser, Windows Chrome MV3, real STUDY4 DOM, live Supabase Dev (G1), and visual/keyboard/accessibility checks that cannot be fully proved inside headless Linux / Docker sandboxes.
- **Safety Invariants:**
  - **NEVER** commit real STUDY4 HTML/questions/transcripts, real user emails, OTP codes, JWTs, or PATs.
  - **NEVER** modify immutable baseline `english-os-v3.6-animated-lac.html` (`6f6f8724...ae89`).
  - Only run **`CU-04`** (Supabase Dev G1) **after** explicit PO `GO` authorization.

---

## `CU-01` — Real STUDY4 DOM & Selector Validation (Phase 1 / IDA-01)

- **Target Environment:** Windows 10/11 + Google Chrome Stable + LAC Copilot unpacked (`feature/phase6b-wp1` @ `f64d572` or WP1.2)
- **Linked Findings:** `IDA-01-001`, `IDA-01-002`, `IDA-01-003`, `IDA-01-004`, `IDA-01-005`, `IDA-01-006`
- **Preconditions:** Dedicated test STUDY4 account (non-production); DevTools Network & Console open; no probe output committed to git.
- **Steps:**
  1. Navigate to a STUDY4 test info page, then strip the trailing slash on `/tests/<id>/practice` and `/tests/<id>/start` (`IDA-01-002`).
  2. Open a Practice page, verify Side Panel detects `PRACTICE` (not `TEST_INFO`), inspect question container IDs with special characters if any (`IDA-01-004`).
  3. Open a completed Result page and verify score parsing (`correct`, `wrong`, `unanswered`, `%`) matches visible STUDY4 numbers; verify `0 <= pct <= 100` (`IDA-01-003`).
  4. Visit `/tests/analytics/` while logged out (incognito or signed-out tab) and verify LAC does not record an active study session (`IDA-01-006`).
  5. Verify **zero** STUDY4 question text, options, transcripts, or CSRF tokens appear in Export JSON or Diagnostics (`Q2` / `IDA-01-001`).
- **Expected:** Accurate page classification with/without trailing `/`; bounded numeric results; zero STUDY4 copyrighted text or tokens in local storage/export.
- **Actual:** *(To be filled during Windows Chrome execution)*
- **Acceptance Criteria:** 100% route detection accuracy; 0 leaked tokens/content; all findings verified fixed or logged with DOM evidence.

---

## `CU-02` — Chrome MV3 Upgrade, Extension ID Stability & Service Worker Lifecycle (Phase 2/2.1 / IDA-02 / IDA-08)

- **Target Environment:** Windows 10/11 + Google Chrome Stable (`chrome://extensions`, Developer Mode)
- **Linked Findings:** `IDA-02-002` (HIGH), `IDA-02-003`, `IDA-02-007`, `WP0_EXTENSION_ID_PLAN.md`
- **Preconditions:** Clean Chrome profile; `v0.3.1` (`f145047`) unpacked folder + `v0.4.0` (`f64d572` / WP1.2) unpacked folder.
- **Steps:**
  1. Load `v0.3.1` unpacked, record `chrome.runtime.id`, seed 3 synthetic knowledge items and 2 study sessions, export baseline JSON.
  2. Open Side Panel and leave it open while replacing folder contents with `v0.4.0` and clicking **Reload** in `chrome://extensions` (`IDA-02-002` `onversionchange` live test!).
  3. Immediately click Save Quick Capture in the open Side Panel and verify IndexedDB upgrades cleanly from v2→v3 without `InvalidStateError`.
  4. Wait ≥35s (or click **Stop** in `chrome://serviceworker-internals`) to terminate MV3 Service Worker; immediately open Side Panel and click `Overview` & `Knowledge` (`IDA-02-007` cold-start boot test).
  5. Rapidly toggle 2 settings + open 3 tabs simultaneously and inspect Diagnostics / Settings persistence (`IDA-02-003`).
- **Expected:** Stable Extension ID (same folder path or pinned `"key"`); 0 lost records after `0.3.1 → 0.4.0`; Side Panel recovers after `onversionchange`; cold-start reads wait for `boot()` and render full data.
- **Actual:** *(To be filled during Windows Chrome execution)*
- **Acceptance Criteria:** Zero `InvalidStateError` console errors; 100% legacy record preservation; `reviewLog`/`knowledgeDrafts` stores visible in DevTools Application → IndexedDB.

---

## `CU-03` — Real-Browser Study Tracking, Sleep/Resume & Multi-Tab Overlap (Phase 3 / IDA-03)

- **Target Environment:** Windows 10/11 + Google Chrome Stable
- **Linked Findings:** `IDA-03-001` (HIGH), `IDA-03-002` (HIGH), `IDA-03-003`, `IDA-03-004`, `IDA-03-005`
- **Preconditions:** Extension loaded; test-data flag workflow enabled.
- **Steps:**
  1. Start a Practice session in Tab A; open a second Practice tab (Tab B) concurrently; switch focus between Tab A, Tab B, and an unrelated tab over 3 minutes; confirm total daily study time never double-counts overlapping intervals.
  2. Put Windows to sleep (or lock screen) for 2 minutes mid-session, then wake; confirm idle time is excluded and active time does not spike or drop negative (`IDA-03-003`).
  3. Flag a session as `testData = true`, export backup with `includeTestData = false`, wipe local DB, and re-import that backup (`IDA-03-001` round-trip check!).
  4. Record a manual result with `sessionId = null`, export backup, and re-import; then complete a real exam with a lower numeric result ID (`IDA-03-002`).
  5. Close Tab A while a session is in `SUBMIT_PENDING` state and verify session finalizes cleanly instead of staying orphaned (`IDA-03-005`).
- **Expected:** Accurate non-overlapping active time; `includeTestData=false` backup re-imports with `0` `orphan_event` errors; manual result valid per schema and does not block subsequent real results.
- **Actual:** *(To be filled during Windows Chrome execution)*
- **Acceptance Criteria:** Zero `ImportError` on round-trip restore; active time within ±2s of stopwatch; 0 stuck `SUBMIT_PENDING` sessions.

---

## `CU-04` — Supabase Dev G1 Preflight, Backup Rehearsal & Post-Apply Verification (Phase 4/5B/6B / `0011` + `0012`)

- **Target Environment:** PO Local Machine (Docker Desktop + `supabase/postgres:17.12.0.006` container `eosdb` + `central-db` CLI @ `4c8db4c`) + Supabase Dashboard (`english-os-dev`)
- **Linked Findings:** `WP1-F-03`, `IDA-06-002`, `IDA-06-003`, `IDA-06-004` (`TD-01`), `IDA-08-001`
- **Preconditions:** **Explicit PO `GO` for G1** naming `0011` (`ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff`) and `0012` (`13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f`); fresh short-lived least-privilege PAT via secure secret form; `WP1_G1_MIGRATION_PLAN.md` (`4c8db4c`) open.
- **Steps:**
  1. **Step 0 (Read-Only):** Confirm migrations `20261218000100` (`0011`) and `20261219000100` (`0012`) are NOT yet applied on `english-os-dev` (`schema_migrations` count = `10`).
  2. Run `node central-db/scripts/remote.mjs preflight` & `verify --stage post-5b` confirming `eos_api` role checks (`LOGIN`, `CONNECT`, `NOINHERIT`, no `SUPERUSER`/`BYPASSRLS`/`CREATEDB`/`CREATEROLE`, no `CREATE` on DB) and collation check `lower('ĐỊA CHỈ') = 'địa chỉ'`.
  3. Pause sync on all devices (§1.5), verify `select count(*), max(received_at) from eos.sync_batches;` matches before dump and after snapshot, capture `pg_dump --schema=eos --data-only` + `g1-integrity-snapshot.sql`, and run `node central-db/scripts/g1-restore-rehearsal.mjs` locally against `eosdb` (must exit `0` with `12 / 0.3.1` parity = `0`).
  4. Apply `0011` then `0012` (`remote.mjs apply --confirm jtcpsngwjogwugbesmiu`), re-run `verify --stage post-5b`, `g1-integrity-snapshot.sql`, `g1-parity-check.sql` (`mismatches = 0`), and `backend/scripts/remote-deploy.mjs check` + `smoke`.
  5. Immediately **revoke** the temporary G1 PAT in Supabase Dashboard and verify `HTTP 401` against Management API (`C10`).
  6. Keep `O1` (`C2` E7 cleanup) → `O2` (`C11` disable signup) → `O3` (`C7` daily `run_maintenance` cron) & backend `0.2` deploy (`TD-02`/`TD-04`) as separate PO-approved operations.
- **Expected:** Pre-apply rehearsal 100% matched; `0011` + `0012` applied cleanly (`12 / 0.3.1`) with `0` row/parity drift; `remote-deploy.mjs check` & `smoke` PASS; PAT verified `401` post-revocation.
- **Actual:** *(BLOCKED pending PO G1 GO)*
- **Acceptance Criteria:** Zero data loss; `remote.mjs verify --stage post-5b` PASS (`12 / 0.3.1`); PAT verified `401` post-revocation.

---

## `CU-05` — Connected V3.7 Dashboard Auth, OTP, Export/Delete & CSP Check (Phase 5A/5B / IDA-05 / IDA-06)

- **Target Environment:** Windows 10/11 + Google Chrome Stable + `node backend/scripts/serve-frontend.mjs` (localhost)
- **Linked Findings:** `IDA-05-001` (HIGH), `IDA-05-002` (HIGH), `IDA-05-003`, `IDA-05-005`, `CODEX-QA-05`
- **Preconditions:** Local or dev `eos-api` running; disposable synthetic test email; DevTools Console + Network open.
- **Steps:**
  1. Open Connected V3.7 (`http://127.0.0.1:<port>/connected.html`), inspect DevTools Console for **0 CSP violations** and check `GET /favicon.ico` status (`CODEX-QA-05`).
  2. Sign in with a brand-new user via Email OTP; immediately click **Export My Data** before creating any sessions (`IDA-05-005` `dataGeneration: 0` test).
  3. Toggle Cloud Sync ON with `testData` items present; verify `/v1/analytics/overview` counts match real-only items (`IDA-05-003`).
  4. Verify `Delete All Learning Data` (`EOS10`) does NOT allow a device with skewed clock (`+15m`) to resurrect deleted items (`IDA-05-002`).
  5. Test full **Delete Account** flow (including simulated Phase-2 retry if possible) and verify clean Auth + `eos.*` removal (`WP1-F-01` & `IDA-05-001`).
- **Expected:** Clean OTP login; 0 CSP errors; empty-account export succeeds (`200`); `testData` excluded from overview; account deletion completes cleanly.
- **Actual:** *(To be filled during Windows Chrome execution)*
- **Acceptance Criteria:** Zero uncaught console errors; zero PII/token leaks in `localStorage`/Network logs; GDPR delete completes `200`.

---

## `CU-06` — WP-UX V2 Visual, Keyboard, Accessibility, Responsive & PO `UX-OBS-1..4` Verification (Phase 6A / WP-UX V2 / IDA-07)

- **Target Environment:** Windows 10/11 + Google Chrome Stable (Desktop `1440×900`, Laptop `1280×720`, Side Panel `320px` & `280px`, Mobile `390×844`)
- **Linked Findings:** `IDA-07-001`, `IDA-07-002`, `IDA-07-003`, `IDA-07-004`, `UX-OBS-1`..`UX-OBS-4`
- **Preconditions:** Prototype V2 (`prototypes/english-os-phase6-knowledge-prototype-v2.html`) or V3.8 overlay served via localhost.
- **Steps:**
  1. **Light & Dark Themes:** Visit all 7 routes (`Hôm nay`, `Kho tri thức`, `Ôn tập thông minh`, `Daily Discovery`, `Tiến độ & năng lực`, `STUDY4 Copilot`, `Play Corner`) in both Light & Dark modes; check contrast and `0` horizontal overflow at `280px`, `320px`, `390px`, `1280px`, `1440px`.
  2. **Keyboard Shortcuts (`WPUX_SHORTCUT_TEST_SHEET.md`):** Test `Alt+Shift+S` / `Space` / `1-3` / `Escape` on Windows Chrome; confirm no collision with OS/IME shortcuts (UniKey/EVKey) and shortcuts do **not** fire inside inputs or `contentEditable` (`IDA-07-003`).
  3. **PO `UX-OBS-1..4` Verification:**
     - `UX-OBS-1`: Confirm V3.8 binds greeting to user display name (fallback `"bạn"`), not hardcoded `"Hello, Việt!"`.
     - `UX-OBS-2`: Confirm `"STUDY4 Copilot"` left pane clearly displays mock-frame guidance label so learners recognize skeleton bars.
     - `UX-OBS-3` (`IDA-07-001`): On `Daily Discovery`, click `"Mở nguồn bài đọc ↗"` and `"Mở video ↗"` — verify valid `https://` reading source opens (NOT `#f9e6ef`) and YouTube search contains topic keywords (NOT an `https://` URL).
     - `UX-OBS-4` (`IDA-07-002`): Click LAC mascot twice on Home — verify mood toggles `normal → happy → normal`.
  4. **Accessibility & Offline:** Run axe DevTools (`0` critical/serious violations), verify Tab focus ring visibility, verify `0` outbound network requests on Prototype V2, and verify `prefers-reduced-motion: reduce` stops LAC animations.
- **Expected:** 0 visual overflow, 0 axe violations, 0 outbound requests, all 4 `UX-OBS` items clearly resolved/documented, keyboard shortcuts clean on Windows Vietnamese IME.
- **Actual:** *(To be filled during Windows Chrome execution)*
- **Acceptance Criteria:** 100% pass across all viewports, light/dark modes, and `UX-OBS-1..4` checks; V3.6 baseline SHA-256 unchanged.
