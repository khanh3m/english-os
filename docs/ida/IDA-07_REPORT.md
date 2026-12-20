# IDA-07 Report — Phase 6A Discovery, Architecture & WP-UX V2 Audit

- **Audit Wave:** Wave 3 (IDA-07)
- **Auditor:** Antigravity (Independent QA Engineer, Security Reviewer & Software Quality Auditor)
- **Date:** 2026-12-20
- **Pinned Snapshots Audited:**
  - Phase 6A Discovery & Architecture: `ca38004` (`origin/feature/phase6a-discovery`, incl. `400e790`, `54eea57`)
  - WP-UX V2 Prototype: `14653aa` (`origin/feature/phase6-wpux`, incl. `8d236c8`, `71f2905`)
  - Cross-check Baseline (WP1): `decfbc8` (`origin/feature/phase6b-wp1`)
  - Immutable UI Baseline: `english-os-v3.6-animated-lac.html` (`sha256: 6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`)
- **Production Source Modified:** **NONE (0 files)**

---

## 1. Executive Summary

IDA-07 audited the Phase 6A product/architecture baseline (`PHASE6_PRODUCT_REQUIREMENTS.md`, `PHASE6_KNOWLEDGE_ARCHITECTURE.md`, `PHASE6_ACCEPTANCE_CRITERIA.md`, `ADR-0006_REVIEW_LOG.md`), the WP-UX V2 interactive prototype (`frontend/prototype6/proto.js`, `proto.css`, `prototypes/english-os-phase6-knowledge-prototype-v2.html`), and performed exact code-line triage of the 4 UI/UX observations (`UX-OBS-1`..`UX-OBS-4`) reported by the PO during interactive preview.

**Headline Results:**
- **Adversarial Probe Suite (`scripts/ida/ida07-phase6a-wpux-probes.mjs`):** `5` probes executed — **2 PASS, 3 FAIL**.
- **PO UX Triage (`UX-OBS-1`..`UX-OBS-4`):**
  - `UX-OBS-1` ("Hello, Việt!") and `UX-OBS-2` (empty Practice page with 12 skeleton bars) are **intentional prototype design choices** (`NOT_A_BUG`), though `UX-OBS-1` requires user-profile binding in V3.8.
  - `UX-OBS-3` (Daily Discovery "Mở nguồn bài đọc" dead link) is a **REAL OFF-BY-ONE BUG (`IDA-07-001`, MEDIUM)** inherited from V3.6 into both Connected V3.7 and Prototype V2: `daily()` reads array index `a[3]` (a CSS hex color such as `#f9e6ef`) instead of `a[4]` (the URL), AND passes `b[4]` (a full `https://` URL) as the YouTube search query instead of `b[5]`.
  - `UX-OBS-4` (LAC mascot click stuck in `happy` mood on 2nd click) is a **REAL INTERACTION BUG (`IDA-07-002`, LOW)** inherited from V3.6.
- **Security & Offline Integrity:** Prototype V2 resisted XSS payloads across Quick Capture, Search, Detail Modal, and Suggest Rules (`P07-02`: PASS), made **0 outbound network calls** across all 7 routes (`P07-05`: PASS), stayed byte-in-sync with `frontend/prototype6/proto.{js,css}` (`P07-05`: PASS), and preserved immutable baseline V3.6 (`sha256` verified).
- **Architecture & Resilience Gaps:** `frontend/prototype6/proto.js` drifts from `ADR-0006` / WP1 on SRS sorting (`localeCompare` vs `COLLATE "C"`), SRS math (float `Math.round` vs integer floor + missing `MAX_INTERVAL_DAYS`), and keyboard shortcut guard (`isContentEditable`) (`IDA-07-003`, MEDIUM); V3.6 `store()` lacks `try/catch` and throws uncaught `QuotaExceededError` (`IDA-07-004`, LOW).

---

## 2. Phase 6A PRD (`R1–R14`, `Q1–Q4`) & `ADR-0006` Consistency Review

| Dimension | Spec Reference | Audit Verification | Status |
|---|---|---|---|
| **Q1 (Read-only V3.8 Dashboard in 6B)** | `PHASE6_KNOWLEDGE_ARCHITECTURE.md:10` | Prototype V2 Dashboard detail modal enforces read-only view (`aria-label="Chi tiết mục (chỉ xem)"`, edit redirects via `openInPanel()`). | **ALIGNED** |
| **Q2 (Zero STUDY4 DOM scraping for AI/Context)** | `PHASE6_KNOWLEDGE_ARCHITECTURE.md:47,195` | `context.sourceKind` restricted to `own_sentence \| user_typed \| none`; `proto.js` Practice page uses 12 non-copyrighted skeleton bars (`.p6-ph`). | **ALIGNED** |
| **Q3 (No remote AI in 6B/6C)** | `PHASE6_KNOWLEDGE_ARCHITECTURE.md:102,189` | `POST /v1/ai/extract` deferred to 6D; Prototype V2 uses local deterministic `runRules()` with 0 network calls (`P07-05`). | **ALIGNED** |
| **R14 (Hide all AI / Suggest toggle)** | `PHASE6_KNOWLEDGE_ARCHITECTURE.md:197` | Prototype V2 supports `settings.hideAi` hiding Suggest tab & badges cleanly. | **ALIGNED** |
| **ADR-0006 SRS Replay & Ordering** | `ADR-0006_REVIEW_LOG.md` vs `frontend/prototype6/proto.js` | **DRIFT DETECTED (`IDA-07-003`):** `proto.js` uses `localeCompare` instead of code-point `COLLATE "C"` order, floating-point `Math.round(s.interval * s.ease)` instead of integer floor, and omits `MAX_INTERVAL_DAYS` cap. | **DRIFT (MEDIUM)** |
| **V3.6 Baseline Immutability** | Project Invariant | `english-os-v3.6-animated-lac.html` SHA-256 unchanged; however V3.6 bugs (`UX-OBS-3`, `UX-OBS-4`, `store()`) propagate into V3.7 & Prototype V2 unless overridden in the overlay layer. | **PATCH IN V3.8 OVERLAY** |

---

## 3. Exact Code-Line Triage of PO's Live UX Observations (`UX-OBS-1`..`UX-OBS-4`)

| Observation | PO Symptom | Exact Code Location | Classification | Root Cause & Action |
|---|---|---|---|---|
| **UX-OBS-1** | Home greeting says `"Hello, Việt!"` — hardcoded or per-user? | `english-os-v3.6-animated-lac.html:31,107` (`<h1>Hello, Việt!</h1>`) | **BY_DESIGN (Prototype)** | Hardcoded persona in immutable V3.6 baseline. **Action:** Bind greeting to `profile.displayName` (fallback `"bạn"`) in Connected V3.8 overlay. |
| **UX-OBS-2** | Practice ("STUDY4 Copilot") left pane appears blank/empty. | `frontend/prototype6/proto.js:742-745` (`panelPage()`) | **BY_DESIGN (Copyright Q2)** | Intentionally renders 12 grey skeleton bars (`.p6-ph`) tagged `"khung minh hoạ"` to simulate STUDY4 beside the Side Panel without embedding STUDY4 exam text. **Action:** Add 1-line Vietnamese helper subtitle explaining it is a mock STUDY4 pane so testers do not mistake it for a broken render. |
| **UX-OBS-3** | Clicking `"Mở nguồn bài đọc ↗"` on Daily Discovery opens nothing / jumps to `#f9e6ef`. | `english-os-v3.6-animated-lac.html:82` (`disTopics`) & `:98` (`daily()`) | **REAL BUG → `IDA-07-001` (MEDIUM)** | Off-by-one array indexing in `daily()`: `disTopics` tuple is `[title(0), desc(1), emoji(2), bgColor(3), url(4), searchQuery(5)]`, but line 98 reads `a[3]` (hex color `#f9e6ef`) as `readingURL` and `b[4]` (article URL) as YouTube search query `qv`! **Action:** Override `daily()` in V3.7/V3.8 overlay using `a[4]` and `b[5]` without modifying immutable V3.6. |
| **UX-OBS-4** | Clicking LAC mascot changes mood once, but clicking again does not return to normal. | `english-os-v3.6-animated-lac.html:102,120-124` (`lacReact`) | **REAL BUG → `IDA-07-002` (LOW)** | Click handler unconditionally calls `lacReact('happy', ...)` and resets the 3.5s timer (`normal -> happy -> happy`), never toggling back to `normal`. **Action:** Toggle `lacMood === 'happy' ? 'normal' : 'happy'` in V3.8 overlay. |

---

## 4. Adversarial Probe Results (`scripts/ida/ida07-phase6a-wpux-probes.mjs`)

Command executed: `node scripts/ida/ida07-phase6a-wpux-probes.mjs` (against `14653aa` / `decfbc8` snapshot).

| Probe ID | Target | Result | Measured Evidence |
|---|---|---|---|
| `P07-01-UX-OBS-1-TO-4-TRIAGE` | PO UX observations 1–4 | **FAIL** *(confirms bugs)* | `UX-OBS-1(homeH1="Hello, Việt!") \| UX-OBS-2(studySkeletonBars=12, tag="khung minh hoạ") \| UX-OBS-3(REAL BUG: readingHref="#f9e6ef", videoHasUrl=true) \| UX-OBS-4(REAL BUG: mood normal->happy->happy on 2nd click)` |
| `P07-02-PROTOTYPE-V2-XSS-RESISTANCE` | Quick Capture, Search, Detail Modal, Suggest Rules | **PASS** | `saved=true, xssFired=false, injectedImgOrScript=0` |
| `P07-03-LOCALSTORAGE-CORRUPT-AND-QUOTA` | Corrupt JSON boot & `QuotaExceededError` | **FAIL** | `corruptJsonBootOk=true \| toggleThemeUnderQuotaError=QuotaExceededError: QuotaExceededError` |
| `P07-04-PROTO-VS-ADR0006-WP1-CONSISTENCY` | `proto.js` vs `ADR-0006` & WP1 `KnowledgeModel` | **FAIL** | `srsSort=localeCompare(vs ADR-0006 COLLATE C) \| srsMath=float Math.round(vs ADR-0006 integer floor) \| srsNoMaxIntervalCap \| keydownOmitsContentEditable` |
| `P07-05-BUILD-PARITY-OFFLINE-AND-V36` | Build parity, network calls, V3.6 SHA-256 | **PASS** | `outboundNetCalls=0, v2BuildInSync=true, v36BaselineIntact=true` |

---

## 5. Findings (IDA-07)

### `IDA-07-001` — Daily Discovery `daily()` off-by-one tuple indexing breaks reading link (`#hex`) and corrupts YouTube query
- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status on `14653aa` / `decfbc8` / `f64d572`:** `STILL_OPEN`
- **Commit / File / Lines:** `english-os-v3.6-animated-lac.html:82,98` (inherited by `frontend/v3.7/connected.html` and `prototypes/english-os-phase6-knowledge-prototype-v2.html`)
- **Reproduction:** Open Prototype V2 or V3.7 → navigate to `Daily Discovery` → inspect `<a class="link">` elements (or run `P07-01`).
- **Expected:** Reading card links to a valid `https://` source URL (`a[4]`); video card searches YouTube using the clean topic query (`b[5]`).
- **Actual:** `readingHref="#f9e6ef"` (CSS color string `a[3]`, dead hash link); video search link embeds `https://...` (`b[4]`) inside `https://www.youtube.com/results?search_query=...`.
- **Impact:** Primary Daily Discovery CTA fails completely for learners (reported directly by PO as `UX-OBS-3`).
- **Proposed Fix:** Without editing immutable V3.6 baseline, override `daily()` in `frontend/v3.7/connector.js` (and V3.8) to read `a[4]` for `readingURL` and `b[5]` for `qv`, validating `^https://` before rendering `href`.

### `IDA-07-002` — LAC mascot click handler does not toggle back to `normal` on second click
- **Classification:** `NEW` | **Severity:** `LOW` | **Status on `14653aa` / `decfbc8` / `f64d572`:** `STILL_OPEN`
- **Commit / File / Lines:** `english-os-v3.6-animated-lac.html:102,120-124` (inherited by V3.7 & Prototype V2)
- **Reproduction:** On Home screen, click `.lac-art` SVG twice consecutively (or run `P07-01`).
- **Expected:** 1st click sets `data-mood="happy"`, 2nd click toggles back to `data-mood="normal"`.
- **Actual:** `normal -> happy -> happy` (timer resets for another 3.5s; reported by PO as `UX-OBS-4`).
- **Proposed Fix:** Override click binding in V3.8 overlay so clicking while `lacMood !== 'normal'` immediately restores `lacMood = 'normal'` and clears `lacTimeout`.

### `IDA-07-003` — Prototype V2 `proto.js` drifts from `ADR-0006` SRS math/ordering and omits `isContentEditable` in shortcut guard
- **Classification:** `NEW` | **Severity:** `MEDIUM` | **Status on `14653aa` / `decfbc8` / `f64d572`:** `STILL_OPEN`
- **Commit / File / Lines:** `frontend/prototype6/proto.js:56-70,911`
- **Reproduction:** Run `P07-04-PROTO-VS-ADR0006-WP1-CONSISTENCY`.
- **Expected:** Reference UI logic uses `ADR-0006` code-point tie-breaking, integer floor SRS replay with `MAX_INTERVAL_DAYS` cap, and ignores keyboard shortcuts inside `contentEditable` elements.
- **Actual:** Uses `localeCompare`, floating-point `Math.round(s.interval * s.ease)` without cap, and `/INPUT|TEXTAREA|SELECT/.test(...)` without `isContentEditable`.
- **Impact:** If WP2/WP4 developers port SRS or shortcut handlers directly from `proto.js` instead of importing `lac-copilot/extension/src/shared/reviewLog.js`, JS↔SQL SRS drift (`WP1-F-02` class) and shortcut hijacking in rich editors will be introduced.
- **Proposed Fix:** Do NOT port SRS logic from `proto.js` into WP2/WP4; import the canonical shared `reviewLog.js` module and add `|| target.isContentEditable` to the global `keydown` guard in WP2/WP4 UI code.

### `IDA-07-004` — V3.6 `store()` lacks `try/catch` and throws uncaught `QuotaExceededError` on storage failure
- **Classification:** `NEW` | **Severity:** `LOW` | **Status on `14653aa` / `decfbc8` / `f64d572`:** `STILL_OPEN`
- **Commit / File / Lines:** `english-os-v3.6-animated-lac.html:23,64` (inherited by V3.7 & Prototype V2)
- **Reproduction:** Simulate full/blocked `localStorage` (`Storage.prototype.setItem` throws `QuotaExceededError`) and call `toggleTheme()` (`P07-03`).
- **Expected:** Graceful degradation (theme still toggles in-memory, optional non-blocking warning).
- **Actual:** Uncaught `QuotaExceededError` aborts `toggleTheme()` before `applyTheme()` executes.
- **Proposed Fix:** Wrap `store()` in `try { ... } catch {}` in the V3.7/V3.8 overlay layer (keeping immutable V3.6 untouched).

---

## 6. Computer Use Handoff Pointer
Visual layout, Windows Chrome keyboard shortcut collision (`Alt+Shift+S` / `Ctrl+Shift+Y`), dark/light contrast, and responsive 280px–1440px verification are consolidated into **`CU-06`** in `docs/ida/COMPUTER_USE_TEST_SUITE.md`.
