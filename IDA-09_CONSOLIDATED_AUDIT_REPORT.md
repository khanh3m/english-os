# IDA-09 — Consolidated Independent Deep Audit Report (ENGLISH OS)

- **Audit Campaign:** Independent Deep Audit (`IDA-00` through `IDA-09`, Waves 1–3)
- **Auditor:** Antigravity (Independent QA Engineer, Security Reviewer & Software Quality Auditor)
- **Date:** 2026-12-20
- **Repository:** `https://github.com/khanh3m/english-os`
- **Audit Branch:** `antigravity/independent-deep-audit`
- **Pinned Verification Checkpoints:**
  - Historical Milestones Audited: Phase 1–2 (`b14868e`, `6762ad2`), Phase 3 (`aad77aa`), Phase 4 (`c6914fa`), Phase 5A (`4a4cade`), Phase 5B (`f145047`, `5a6c606`), Phase 6A (`ca38004`), WP-UX V2 (`14653aa`)
  - **Initial Audit Baseline (WP1):** `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`)
  - **Latest Verified Checkpoint (WP1.1):** `f64d572bf793f01652746f18d97af72543601bab` (`f64d572`)
  - **Immutable UI Baseline:** `english-os-v3.6-animated-lac.html` (`sha256: 6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`) — **UNMODIFIED**
  - *(Note: Claude Code's active WP1.2 WIP on `feature/phase6b-wp1-2` was NOT audited here; all remediation statuses below reflect verified state at **`f64d572`**.)*
- **Production Source Code Modified by Auditor:** **0 files** (audit reports, adversarial probe scripts, synthetic fixtures, and registries only).

---

## 1. Executive Verdict & Readiness Scorecard

Across **8 independent deep audit modules (`IDA-01`..`IDA-08`)**, **8 custom adversarial probe suites**, and **live PostgreSQL 17 / JSDOM / Fake-IndexedDB / HTTP execution**, the Independent Deep Audit tracked **54 normalized findings** (`39` new IDA findings + `10` WP1 Antigravity QA findings + `5` Codex Independent Support findings).

### Partitioned Tally (Pinned to `WP1.1 f64d572` — Disjoint Partition `40 + 9 + 1 + 4 = 54`)

| Lifecycle Category | Critical | High | Medium | Low | Total |
|---|---:|---:|---:|---:|---:|
| **Active `STILL_OPEN` Backlog @ `f64d572`** *(37 IDA + 3 Codex)* | **0** | **7** | **19** | **14** | **40** |
| **Verified `FIXED_IN_WP1_1` (`f64d572`)** *(`WP1-F-01`..`F-09`)* | 1 | 2 | 4 | 2 | **9** |
| **Environment-Only (`WP1-F-10` — Chromium 147 E2E harness)** | 0 | 0 | 0 | 1 | **1** |
| **Historical Fixed / Merged Duplicates** *(`IDA-02-001`, `IDA-03-006`, `CODEX-QA-01`, `CODEX-QA-02`)* | 0 | 1 | 1 | 2 | **4** |
| **TOTAL TRACKED & NORMALIZED** | **1** | **10** | **24** | **19** | **54** |

### Long-Term Production Readiness Scorecard (at `f64d572`)

| Pillar | Current Grade (`f64d572`) | Assessment & Remaining Blockers |
|---|---|---|
| **1. Data Integrity & Sync** | **C+ (Conditional)** | WP1.1 eliminated the catastrophic `WP1-F-01` GDPR crash, `WP1-F-02` SRS `INT4` overflow, `WP1-F-04` orphan reviewLog/mastery drift, `WP1-F-06` 20k cap race, and `WP1-F-07` review-log `testData` leak. **However**, 6 `HIGH` data/sync integrity defects remain open until WP1.2 lands: IDB upgrade wedge (`IDA-02-002`), broken `includeTestData=false` backup (`IDA-03-001`), manual-result schema/matching corruption (`IDA-03-002`), 2-device PK collision permanent dead-letter (`IDA-04-001`), silent child/tag update loss (`IDA-04-002`), and fast-clock `EOS10` data resurrection (`IDA-05-002`). |
| **2. Privacy, Auth & Security** | **B (Good Core, Targeted Hardening Needed)** | Strong RLS isolation, zero STUDY4 content scraping (`Q2`), zero Prototype V2 XSS/outbound calls (`P07-02`/`P07-05`), and revoked PAT (`C10`). Remaining blockers: Account deletion Phase-2 `23503` retry deadlock (`IDA-05-001`, HIGH), `X-Forwarded-For` rate-limit spoofing (`IDA-05-004`, MED), duplicate `sslmode=disable` TLS parser mismatch (`IDA-06-001`, MED), and `scrubSensitive()` Unicode/cookie/API-key bypass (`IDA-02-004`, MED). |
| **3. Upgrade & Recoverability** | **B+ (Strong DB, G1 Ready Locally)** | Multi-hop DB upgrade (`c6914fa → 4a4cade → f64d572`), `pg_dump`/`pg_restore` 21-table parity (`P08-02`), `0.3.1 ↔ 0.4.0` column-ownership coexistence (`P08-03`), and `G1R-1..3` local restore rehearsal (`3/3` under `eosdb`) all verified PASS. Remaining blockers: `backend/scripts/remote-deploy.mjs` hardcoded `0.2.0`/`10` check (`IDA-06-002`, MED) will block post-G1 deploy, and `IDA-02-002` risks wedging live Chrome tabs during `0.3.1 → 0.4.0` upgrade. |
| **4. UX & Architecture Alignment** | **B- (Solid V2 Prototype, Overlay Fixes Needed)** | Phase 6A PRD (`R1–R14`, `Q1–Q4`) is cleanly enforced; Prototype V2 passed XSS & offline checks. Remaining defects: Daily Discovery `daily()` off-by-one broken reading link (`IDA-07-001` / `UX-OBS-3`, MED), `proto.js` SRS/shortcut drift from `ADR-0006` (`IDA-07-003`, MED), LAC double-click toggle (`IDA-07-002` / `UX-OBS-4`, LOW), and uncaught `localStorage` `QuotaExceededError` (`IDA-07-004`, LOW). |

### Gate & Release Recommendations
1. **G1 (Apply Migration `0011` on `english-os-dev`):** **CONDITIONAL GO (Pending Codex WP1.1 sign-off + `CU-04` execution)** — All WP1 `CRITICAL`/`HIGH` DB blockers (`WP1-F-01`, `WP1-F-02`, `WP1-F-03` local) are verified fixed at `f64d572`. **Must** update `backend/scripts/remote-deploy.mjs` (`IDA-06-002`) before the next backend deploy, and complete `CU-04` (Step 0 check + `post-5b` verify + local `pg_dump` rehearsal + PAT revocation).
2. **Extension `0.4.0` Release & WP2 Start:** **NO-GO until WP1.2 closes all 7 P0 `HIGH` findings** (`IDA-02-002`, `IDA-03-001`, `IDA-03-002`, `IDA-04-001`, `IDA-04-002`, `IDA-05-001`, `IDA-05-002`) and passes independent verification + `CU-01..CU-03`, `CU-05..CU-06`.

---

## 2. Audit Campaign Coverage Summary (`IDA-00` .. `IDA-08`)

| Module | Scope & Snapshots | Probe Script & Fixtures | Live Probes Run | New Findings (Open @ `f64d572`) | Report |
|---|---|---|---|---:|---|
| **IDA-00** | Repo discovery, snapshot pinning, audit plan | — | Git & baseline verification | 0 | `IDA-00_REPORT.md`, `IDA_MASTER_PLAN.md` |
| **IDA-01** | Phase 1 STUDY4 DOM & selectors (`b14868e`, `decfbc8`) | `ida01-dom-probes.mjs` + `ida01-synthetic-doms.json` | 8 probes | 6 (`2M`, `4L`) | `docs/ida/IDA-01_REPORT.md` |
| **IDA-02** | Phase 2/2.1 Chrome MV3 Extension (`b14868e`, `6762ad2`, `decfbc8`) | `ida02-extension-probes.mjs` + `ida02-payloads.json` | 8 probes | 6 open (`1H`, `3M`, `2L`) + 1 hist-fixed | `docs/ida/IDA-02_REPORT.md` |
| **IDA-03** | Phase 3 Tracking, Time, Exam Results, Knowledge Bank (`aad77aa`, `decfbc8`) | `ida03-tracking-probes.mjs` + `ida03-synthetic-data.json` | 7 probes | 5 open (`2H`, `3M`) + 1 merged (`WP1-F-04`) | `docs/ida/IDA-03_REPORT.md` |
| **IDA-04** | Phase 4 Central Database (`c6914fa`, `decfbc8`) | `ida04-central-db-probes.mjs` + `ida04-db-payloads.json` | 7 probes + pgTAP 160/272 + Node 30/43 | 6 (`2H`, `3M`, `1L`) + `CODEX-QA-03/04` | `docs/ida/IDA-04_REPORT.md` |
| **IDA-05** | Phase 5A Backend, Auth & Sync (`4a4cade`, `decfbc8`) | `ida05-backend-auth-sync-probes.mjs` + `ida05-api-payloads.json` | 7 probes + TLS/SF 8/8 | 5 (`2H`, `3M`) | `docs/ida/IDA-05_REPORT.md` |
| **IDA-06** | Phase 5B Cloud Integration & Ops (`f145047`, `5a6c606`, `decfbc8`) | `ida06-cloud-ops-probes.mjs` + `ida06-ops-cases.json` | 5 probes + `SHA256SUMS` 8/8 | 4 (`2M`, `2L`) + `CODEX-QA-05` | `docs/ida/IDA-06_REPORT.md` |
| **IDA-07** | Phase 6A PRD/ADR-0006 & WP-UX V2 (`ca38004`, `14653aa`, `decfbc8`) | `ida07-phase6a-wpux-probes.mjs` + `ida07-ux-cases.json` | 5 probes | 4 (`2M`, `2L`) + `UX-OBS-1..4` triage | `docs/ida/IDA-07_REPORT.md` |
| **IDA-08** | Cross-Phase Upgrades, Coexistence & **WP1.1 `f64d572`** Verification | `ida08-cross-phase-probes.mjs` + `ida08-matrix-data.json` | 5 probes + pgTAP 322/322 + Unit 224/224 + DOM 27/27 + Node 64/64* | 1 (`1L` harness) + verified `WP1-F-01..09` FIXED | `docs/ida/IDA-08_REPORT.md` |

*\*64/64 Node tests PASS under container name `eosdb`; 61/64 under custom `EOS_DOCKER_CONTAINER` due to `IDA-08-001`.*

---

## 3. Prioritized Remediation Roadmap (`P0` → `P3`, Target: `WP1.2` → `WP4`)

### P0 — Mandatory Blockers Before Extension `0.4.0` Release / WP2 (`7 HIGH` — Active in `WP1.2`)
1. **`IDA-02-002` (`db.js:90-101` & `authStore.js:39`):** Reset cached DB promise (`this._p = null`) in `onversionchange` and `onclose` with bounded reopen retry (never retrying non-idempotent writes unsafely).
2. **`IDA-03-001` (`sessionTracker.js:1407`, `jsonExport.js:21-27`):** Cascade `testData` flag atomically across child `events`/`results`/`notes`/`reviewItems`/`knowledge` (and enforce relational filtering on export) so `includeTestData=false` backups are always 100% re-importable.
3. **`IDA-03-002` (`sessionTracker.js:112,824,1345`):** Validate `saveManualResult` against `DATA_SCHEMA` (disallow `testId: null`) and exclude manual/`testData` rows from `maxKnownResultNum` so real exam linking is never blocked.
4. **`IDA-04-001` (`0007_ingestion.sql` / forward migration `0012`):** Handle 2-device concurrent first-insert `23505` PK collision cleanly via retryable/conflict path (`retryable: true` or upsert conflict receipt), never permanent dead-letter (`retryable: false`).
5. **`IDA-04-002` (`0007_ingestion.sql` / `0012`):** Compare child arrays (`_tags`, `_children` / intervals) alongside parent columns before short-circuiting `apply_snapshot` as `unchanged`.
6. **`IDA-05-001` (`0008_deletion_export.sql` / `app.js` / `0012`):** Make `delete_my_account_data` idempotent when `eos.profiles` is already absent (avoiding `23503` FK failure on `eos.privacy_requests`) so Phase-2 Auth deletion retries always succeed.
7. **`IDA-05-002` (`cloudSync.js:540-562`):** Anchor `EOS10` resync cutoff strictly to server generation/ack timestamp rather than `Math.min(clearedAt, this.now())` so skewed-clock clients cannot resurrect wiped cloud data.

### P1 — High-Priority Stabilization & Security Hardening (`11 MEDIUM` — Target `WP1.2` / Pre-Production)
- **Top Concurrency & Privacy:** `IDA-02-003` (`StorageService` serialized RMW queue), `IDA-02-004` (`Util.scrubSensitive` Unicode/cookie/API-key patterns), `IDA-05-004` (trusted rightmost proxy IP / socket IP rate-limiting), `IDA-06-001` (reject duplicate/case-variant `sslmode` params in `eos/db.js`).
- **Deploy & Export Readiness:** `IDA-06-002` (unblock `remote-deploy.mjs` for DB `0.3.0` / `>=11` migrations), `IDA-05-005` (handle `dataGeneration: 0` export for brand-new accounts), `CODEX-QA-03` (align `eos.try_timestamptz` ISO-8601 regex with `SchemaValidator`).
- **`RC-TESTDATA-ISOLATION` & `RC-RESULT-SUMMARY-BOUNDS` Sweep:** `IDA-04-005` + `IDA-05-003` (filter `test_data=true` children & homograph `sense_key` in analytics views + `/v1/analytics/overview`), `IDA-01-003` + `IDA-04-004` (enforce `0..100%` & `correct <= total` bounds in both JS and SQL).

### P2 — Functional & UX Polish (`8 MEDIUM` — Target `WP2` / `V3.8` Overlay)
- **Tracking & Selector Robustness:** `IDA-01-002` (optional trailing `/` on STUDY4 routes), `IDA-02-005` (safe timestamp range guard in `eventQueue.js`), `IDA-03-003` (monotonic guard on backward clock jump), `IDA-03-004` (25h DST day-bucket fix + `testData` exclusion in `views.js`), `IDA-03-005` (`SUBMIT_PENDING` cleanup on tab close/re-entry), `IDA-04-003` (advisory lock on 20-device `register_device` cap).
- **UI/UX Overlay & WP2 Parity:** `IDA-07-001` (override V3.6 `daily()` in V3.7/V3.8 overlay to fix `a[4]` reading URL & `b[5]` video query — resolves PO `UX-OBS-3`), `IDA-07-003` (import shared `reviewLog.js` in WP2/WP4 instead of `proto.js` SRS math + add `isContentEditable` shortcut guard).

### P3 — Low-Severity Hygiene & Ops Backlog (`14 LOW`)
- `IDA-01-001`, `IDA-01-004`, `IDA-01-005`, `IDA-01-006`, `IDA-02-006`, `IDA-02-007`, `IDA-04-006`, `IDA-06-003`, `IDA-06-004` (`C7` cron + `C11` signup policy), `IDA-07-002` (`UX-OBS-4` LAC toggle in V3.8 overlay), `IDA-07-004` (`store()` `try/catch` in overlay), `IDA-08-001` (`EOS_DOCKER_CONTAINER` in `g1_restore_rehearsal.test.js:44`), `CODEX-QA-04`, `CODEX-QA-05`.

---

## 4. Complete Artifact Index (`origin/antigravity/independent-deep-audit`)

- **Master Plan & Wave Summaries:** `IDA-00_REPORT.md`, `IDA_MASTER_PLAN.md`, `IDA_WAVE1_SUMMARY.md`, `IDA_WAVE2_SUMMARY.md`, `IDA-09_CONSOLIDATED_AUDIT_REPORT.md`
- **Normalized Registries:** `docs/ida/FINDING_REGISTRY.md`, `docs/ida/findings-registry.json`
- **Computer Use Suite (`CU-01`..`CU-06`):** `docs/ida/COMPUTER_USE_TEST_SUITE.md`
- **Per-Phase Reports:** `docs/ida/IDA-01_REPORT.md` .. `docs/ida/IDA-08_REPORT.md`
- **Adversarial Probe Suites & Synthetic Fixtures:** `scripts/ida/ida01-dom-probes.mjs` .. `scripts/ida/ida08-cross-phase-probes.mjs` and `scripts/ida/fixtures/ida01-*.json` .. `ida08-*.json`

---

## 5. Gate 3 Sign-Off & Integrity Attestation

- [x] Zero production source files modified (`git diff --name-only decfbc8..HEAD` contains strictly audit docs, probe scripts, and synthetic fixtures).
- [x] Immutable baseline `english-os-v3.6-animated-lac.html` SHA-256 intact (`6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`).
- [x] Zero remote Supabase calls, zero deployments, zero real STUDY4 data, zero touched Claude Code / Codex branches.
- [x] All `WP1-F-01..F-04` registry inaccuracies corrected verbatim against `WP1_ANTIGRAVITY_QA_REPORT.md` and cross-verified live against `WP1.1 (f64d572)`.
- [x] Complete `CU-01`..`CU-06` Computer Use test suite published.

**Status:** **STOPPED AT GATE 3 — Awaiting PO Acceptance.**
