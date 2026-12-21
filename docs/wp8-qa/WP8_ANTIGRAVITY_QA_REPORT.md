# ENGLISH OS — WP8 DASHBOARD V3.8 INDEPENDENT QA REPORT

- **Audit Agent:** Antigravity (Independent QA Engineer & Security Reviewer)
- **Target Branch & Pinned Checkpoint:** `feature/phase6c-wp8-dashboard-v38` @ `c1c765454fb6443f822f3121481e9774bf6e0523` (`c1c7654`, 6 commits sau `944fec8`)
- **QA Branch:** `antigravity/qa-wp8-dashboard-v38`
- **Date (UTC):** 2026-12-21
- **Environment:** Dedicated remote Linux VM (Ubuntu 24.04), Node.js v22.23.5, Docker local `supabase/postgres:17.12.0.006`, `supabase/gotrue:v2.199.0`, `supabase/edge-runtime:v1.82.0`, Playwright Chromium, `axe-core` 4.14.1. **100% local, synthetic data only, zero remote Supabase / STUDY4 access.**

---

## 1. Executive Summary & Verdict

| Hạng mục | Kết luận độc lập | Tóm tắt bằng chứng |
|---|---|---|
| **Backend API WP8** (`GET /v1/knowledge/progress`, `GET /v1/knowledge/due`) | **PASS** | 8/8 independent API probes PASS; 0 Critical/High; cách ly tenant tuyệt đối (40 gọi đồng thời A/B + replay cursor = 0 rò rỉ); 100% khớp `ReviewEngine` thật (SRS v2 ±1 s ranh giới 24h); DB 0.3.2 thật trả `503 db_version_unsupported`; stress 1.000 mục + 6.000 lượt ôn đạt `937–955 ms` (`/progress`). Có 1 quan sát Low (`WP8-QA-F04`). |
| **Frontend V3.8 Connected Dashboard** (`english-os-v3.8-connected-lac.html`) | **CONDITIONAL PASS** | 0 Critical, 0 High; XSS lưu trữ chặn sạch trên mọi trang (`UI-02`), focus trap `Tab`/`Shift+Tab` đạt (`UI-06`), `axe-core` WCAG 2.1 A/AA đạt 0 lỗi cả sáng/tối trên toàn bộ trang (`FE8-2` + `UI-10`). **Phát hiện 3 lỗi Medium mới (`WP8-QA-F01`, `WP8-QA-F02`, `WP8-QA-F03`)** và 1 điểm Low defense-in-depth (`WP8-QA-F05`) tái hiện thực tế bằng Playwright. |
| **Standalone Demo** (`docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html`) | **PASS** | 10/10 trang × sáng/tối (20 tổ hợp): **0 vi phạm `axe-core` WCAG 2.1 A/AA**, **0 tràn ngang** tại `390/768/1280px`, **0 gọi mạng**, mọi thao tác ghi trả `demo_read_only`, nhãn `"DỮ LIỆU MINH HOẠ"` cố định mọi trang. |
| **Regression Suite tổng trên `c1c7654`** | **1058/1059 PASS, 1 FAIL (pre-existing)** | `central-db` 491/491 PASS; `backend` 97/97 PASS (sau re-run `tls.test.js` 4/4 PASS); `edge:smoke` 7/7 PASS; `lac-copilot` 463/464 PASS — **1 FAIL cũ là `WP6-E10` (`WP6-F04`)**, không phải hồi quy do WP8 (WP8 không chạm `lac-copilot`). |
| **Tái kiểm chứng `WP8-F01..F08` & `IDA-07-001..004`** | **VERIFIED** | Xác minh độc lập toàn bộ 8 mục `WP8-F01..F08` và 4 mục `IDA-07-001..004` trên V3.8; ghi rõ `frontend/prototype6/proto.js` vẫn giữ nguyên như artifact lịch sử. |
| **KẾT LUẬN TỔNG WP8** | **CONDITIONAL PASS** | **Khuyến nghị PO giao Codex sửa 3 finding Medium (`WP8-QA-F01`, `WP8-QA-F02`, `WP8-QA-F03`)** trước khi gộp vào checkpoint tích hợp Phase 06–07 (`WP8 + migration 0015`). Không có lỗi Critical/High chặn kiến trúc hay rò dữ liệu xuyên tenant ở tầng DB/API. |

---

## 2. Independent Regression Re-Run (`c1c7654`)

Claude Code báo cáo `1059/1059 PASS, 0 SKIP`. Kết quả chạy lại độc lập của Antigravity trên worktree sạch `c1c7654`:

| Suite | Lệnh chạy | Kết quả độc lập | Ghi chú kỹ thuật & Log |
|---|---|---|---|
| `central-db` (pgTAP + Node) | `npm test` | **491/491 PASS** (405 pgTAP + 86 Node, 0 FAIL, 0 SKIP) | `docs/wp8-qa/evidence/regression-central-db.log` |
| `backend` (API + FE8 + TLS) | `node scripts/stack.mjs up && npm test` | **93/97 PASS, 4 FAIL** lần 1 → **97/97 PASS** sau re-run `tls.test.js` (4/4 PASS) | Lần 1 `tls.test.js` lỗi bind cổng tạm `127.0.0.1:54398` (`address already in use`); re-run `node --test tests/tls.test.js` đạt **4/4 PASS**. Toàn bộ 7/7 `wp8.test.js` (`P1–P7`) và 7/7 `frontend-v38.test.js` (`FE8-1..FE8-7`) PASS ngay lần đầu. Logs: `regression-backend.log`, `regression-backend-tls.log`. |
| `backend` Edge Runtime Smoke | `npm run edge:smoke` | **7/7 PASS** | `supabase/edge-runtime:v1.82.0`. Log: `regression-edge-smoke.log`. |
| `lac-copilot` (Unit + DOM + E2E) | `env -u AXE_CORE npm test` | **463/464 PASS, 1 FAIL** (358/358 unit, 29/29 DOM, **76/77 E2E**) | **1 FAIL:** `WP6-E10` (`light/600 #sum-close nằm trong khung`). Đây là finding cũ **`WP6-F04`** đã tái hiện từ `944fec8` (không do WP8 gây ra vì WP8 không sửa file nào trong `lac-copilot/`). Log: `regression-lac-copilot.log`. |
| **Tổng cộng** | — | **1058/1059 PASS, 1 FAIL (cũ `WP6-F04`)** | Không phát hiện hồi quy mới do WP8 trong regression suite. |

---

## 3. Independent Adversarial Probes (18 Probes)

Toàn bộ script tự động nằm trong `scripts/wp8-qa/` và kết quả JSON/log lưu tại `docs/wp8-qa/evidence/`.

### 3.1 API Adversarial Suite (`scripts/wp8-qa/wp8-api-adversarial.mjs`) — **8/8 PASS**

| Probe | Mục tiêu kiểm thử đối kháng | Kết quả | Bằng chứng đo thực tế |
|---|---|---|---|
| `API-01` | Auth thiếu token, JWT HS256 giả mạo, method non-GET (`POST/PUT/PATCH/DELETE`) trên `/progress` & `/due` | **PASS** (405 ms) | Forged JWT → `401`; 4 method ghi → `405`. |
| `API-02` | Cách ly tenant A vs B dưới tải đồng thời (40 request đan xen) + replay `nextCursor` của A sang B qua 4 nhóm (`all/due/new/upcoming`) | **PASS** (1938 ms) | `concurrentCalls: 40`, `leaks: 0`; không trộn số đếm, múi giờ hay tiêu đề. |
| `API-03` | Thử lưu IANA timezone không hợp lệ (`"Mars/Olympus"`) qua `PATCH /v1/me` để kiểm tra nguy cơ crash `AT TIME ZONE` | **PASS** (389 ms) | `PATCH /v1/me` chặn sẵn ở `400 invalid_request` (DB kiểm `pg_timezone_names`); `/progress`, `/due`, `/analytics/daily` không bị hỏng (`200`). |
| `API-04` | Biên cực trị `after` cursor (`-999999999999999`..`999999999999999`), tràn 16 chữ số, SQLi trong `group`/`after`, `limit` âm/thập phân, và phân trang 15 mục trùng timestamp `createdAt` | **PASS** (788 ms) | Tie-breaking theo `knowledgeId` đủ 15 mục qua 4 trang, 0 trùng/0 sót; biên hợp lệ `200`; tham số sai `400`. |
| `API-05` | Đối khớp độc lập SRS v2 (`0014` ADR-0007) với `ReviewEngine` thật: ranh giới 24h `±1s`, ôn sớm chọn `again`, đẩy ngược thứ tự thời gian, trùng `reviewId`, `mastered→again`, `archived` hôm nay, lệch đồng hồ `+10 ngày` | **PASS** (760 ms) | `earlyNoAdvanceInterval=3`, `earlyWithin24hInterval=8`, `earlyAgainInterval=1`, `archivedExcludedFromReviewsToday=true`. Đồng thời ghi nhận quan sát Low **`WP8-QA-F04`**: `skew10d` có `clockSkew=true` trong log nhưng `clockAnomaly=false` trong `/progress` vì `ingest_review_log` đã kẹp `effective_at <= now()`. |
| `API-06` | Múi giờ có DST (`America/New_York`, `Pacific/Auckland`) và tài khoản chưa có dòng `eos.profiles` | **PASS** (1365 ms) | Tài khoản trần mặc định `UTC` (`T00:00:00.000Z`); NY `T05:00:00.000Z`; Auckland `T11:00:00.000Z`. |
| `API-07` | Benchmark hiệu năng chịu tải (`WP8-F04`): **1.000 mục + 6.000 lượt ôn** (gồm 1 mục nặng có **1.005 lượt ôn**) trên PG17 cục bộ | **PASS** (16351 ms tổng cả seed) | `GET /progress`: **955 ms** (cold) / **937 ms** (warm); `GET /due?group=due&limit=50`: **932 ms**; `GET /due?group=all&limit=200` (5 trang đủ 1.000 mục): **4.764 ms** (~953 ms/trang). Dưới `statement_timeout 15s`, nhưng xác nhận `WP8-F04` tăng tuyến tính theo trang (mỗi trang đều phát lại toàn bộ 1.000 mục). |
| `API-08` | **DB thật dừng ở migration 0013 (`db_version = 0.3.2`, chưa cài 0014)** trong database tách biệt `eos_wp8_m13` | **PASS** (4595 ms) | `/v1/knowledge/progress` → `503 db_version_unsupported` (có `Retry-After`); `/v1/knowledge/due` → `503`; trong khi `/v1/knowledge` và `/v1/sessions` vẫn trả **`200`** (hạ cấp êm, không `500`). |

### 3.2 UI/UX, Security & Data-Accuracy Adversarial Suite (`scripts/wp8-qa/wp8-ui-adversarial.mjs`) — **7/10 PASS, 3 FAIL (= 3 Finding Medium Mới)**

| Probe | Mục tiêu kiểm thử đối kháng | Kết quả | Bằng chứng đo thực tế |
|---|---|---|---|
| `UI-01` | Toàn vẹn SHA-256 baseline V3.6 & V3.7, tái dựng xác định V3.8 Connected/Demo, `unbuild()` khớp từng byte về V3.6, không secret, không phép tính SRS, chỉ `GET` | **PASS** (30 ms) | V3.6 `6f6f8724...ae89`, V3.7 `e0b50920...eaf5`, `unbuildExact: true`. |
| `UI-02` | Stored XSS toàn diện (`<img onerror>`, `<svg onload>`, `"><script>`, `javascript:`) trong `displayName` (kiểm chặn `<>` + escape ngoặc kép), `title`, `senseKey`, `fields`, `note`, `context.text`, `session.testTitle` trên Home, Kho, Detail Modal, Ôn tập, Tiến độ, Lịch sử (mở modal từ accordion) | **PASS** (2603 ms) | `xssExecuted: false`, `displayNameHtmlBlocked: true`, `injectedElements: 0`, `nonGetCalls: 0`, `errors: []`. |
| **`UI-03`** | **Đổi tài khoản trong cùng tab sau khi bấm `Đăng xuất`** (User A có `displayName="Alice Secret"` + tìm `"alice-secret-query"` → đăng xuất → User B có `displayName=null` đăng nhập) | **FAIL → `WP8-QA-F01` (MEDIUM)** | User B thấy lời chào **`"Hello, Alice Secret!"`** vĩnh viễn trên Home và ô tìm kiếm Kho giữ **`"alice-secret-query"`** làm ẩn sạch thẻ của User B (`visibleCards=0`). |
| **`UI-04`** | **Thống kê `"Tuần này"` và `"Tháng này"` khi người dùng chỉ có phiên học từ 45 ngày trước (25 phút)** và 0 phút trong tuần/tháng hiện tại | **FAIL → `WP8-QA-F02` (MEDIUM)** | Lịch sử hiển thị `[Hôm nay, Tuần này, Tháng này] = ["—", "25 phút", "25 phút"]`; Tiến độ hiển thị `[Hôm nay, Tuần này] = ["—", "25 phút"]` thay vì `"—"`! |
| **`UI-05`** | **Lịch ôn 7 ngày tới khi múi giờ trình duyệt (`America/New_York`) khác múi giờ hồ sơ (`Asia/Ho_Chi_Minh`)** | **FAIL → `WP8-QA-F03` (MEDIUM)** | API trả ngày đầu tiên `2026-12-21T17:00:00.000Z` (= **`22/12/2026`** theo `Asia/Ho_Chi_Minh`), nhưng UI hiển thị **`21/12/2026`** (lệch lùi 1 ngày do thiếu `timeZone: p.timezone`) trong khi chân trang vẫn ghi `múi giờ Asia/Ho_Chi_Minh`. |
| `UI-06` | Focus trap bàn phím thực tế trong modal chi tiết `v38Detail`: nhấn `Tab` 6 lần, `Shift+Tab` 6 lần, `Esc` trả focus về thẻ | **PASS** (1675 ms) | 6/6 bước `Tab` & 6/6 bước `Shift+Tab` giữ focus trong `.v38-dialog`; `Esc` trả focus đúng về `[data-v38-id]`. (Khép khoảng trống test chưa tự động trong `WP8_TEST_REPORT.md`.) |
| `UI-07` | Kiểm chứng toàn diện `IDA-07-001..004`: duyệt toàn bộ 8/8 `disTopics`, bấm LAC 4 lần liên tiếp, phím `/` trong `INPUT`/`TEXTAREA`/`contentEditable`, `SecurityError` trên `localStorage` | **PASS** (995 ms) | 8/8 chủ đề link `https://` đúng; LAC đổi `happy→normal→happy→normal`; phím tắt an toàn; lưu bộ nhớ tạm ổn. Ghi nhận `frontend/prototype6/proto.js` vẫn giữ nguyên bản lịch sử. |
| `UI-08` | Trạng thái lỗi bổ sung (`429 rate_limited`, `500` + bấm `"Thử lại"` phục hồi thành công, `503`) và `WP8-F03` hết phiên giữ trạng thái khi chuyển trang vs đăng xuất chủ động | **PASS** (2126 ms) | `rateLimited: OK`, `retryRecovery: OK`, `sessionExpiryPersistsAcrossPages: true`, `manualSignOutClearsExpired: true`. |
| `UI-09` | **Bản Demo độc lập (`english-os-v3.8-demo-lac.html`)**: `axe-core` WCAG 2.1 A/AA tự động trên toàn bộ **10 trang × sáng/tối (20 tổ hợp)** + kiểm tràn ngang `390/768/1280px` + 0 gọi mạng | **PASS** (10806 ms) | `axeViolations: []`, `overflows: []`, `networkRequests: 0`, `errors: []`. (Khép khoảng trống `FE8-6` không chạy `axe-core` cho bản Demo.) |
| `UI-10` | Connected Mode `axe-core` WCAG 2.1 A/AA trên 5 trang còn lại (`account`, `daily`, `play`, `study`, `coach`) × sáng/tối | **PASS** (7647 ms) | `axeViolations: []`, `errors: []`. |

---

## 4. Chi tiết các Finding mới phát hiện (Chuyển Codex xử lý)

### `WP8-QA-F01` — Rò trạng thái phiên giữa hai tài khoản trong cùng tab sau khi đăng xuất (`V38.displayName`, `V38.bank`, `V38.proto`)
- **Mức độ:** **MEDIUM** (Privacy / UX state corruption trên máy dùng chung hoặc đổi tài khoản)
- **Commit:** `c1c765454fb6443f822f3121481e9774bf6e0523`
- **Vị trí mã nguồn:** `frontend/src/v38.js` các dòng `13-17`, `540`, `565-566`, `604-605` (và tương tác với `frontend/src/connected.js:259`)
- **Nguyên nhân gốc:**
  1. Khi đăng xuất, `EOSC.signOut` (`v38.js:605`) chỉ đặt `V38.expired = false` rồi gọi `v38SignOutPrev()` (chỉ xoá `EOSC.st.cache`), **không xoá** `V38.displayName`, `V38.bank` (`q`, `group`, `status`, `sort`, `show`) và `V38.proto`.
  2. Ở `v38OverviewLoad` (`v38.js:565-566`): `if (name && V38.displayName !== name)` bỏ qua khi `name` rỗng (`""`/`null`), nên `V38.displayName` cũ **không bao giờ bị ghi đè** nếu User B chưa đặt tên hiển thị (hoặc nếu chính User A xoá trắng tên hiển thị ở trang Tài khoản).
- **Tái hiện (`UI-03`):**
  1. User A (`displayName: "Alice Secret"`) đăng nhập, mở Hôm nay (thấy `"Hello, Alice Secret!"`), sang Kho tri thức gõ `"alice-secret-query"` vào `#v38-q`.
  2. Bấm `Đăng xuất` ở trang Tài khoản.
  3. User B (`displayName: null`, có mục `bob-term`) đăng nhập trong cùng tab.
  4. **Actual:** Home hiển thị **`"Hello, Alice Secret!"`** (ngay cả sau khi `GET /v1/me` hoàn tất); Kho tri thức giữ nguyên `#v38-q = "alice-secret-query"` khiến toàn bộ kiến thức của User B bị ẩn (`visibleCards = 0`) và lộ từ khoá tìm kiếm của User A.
  5. **Expected:** Home hiển thị `"Hello, bạn!"`; Kho tri thức reset bộ lọc/từ khoá về mặc định và hiển thị thẻ của User B.
- **Đề xuất sửa cho Codex:**
  - Trong wrapper `EOSC.signOut` (`v38.js:605`) và khi `verifyOtp` đổi `userId`: reset `V38.displayName = ''`, `V38.proto = {}`, `V38.bank = { q: '', group: 'all', status: 'all', sort: 'new', show: 60 }`.
  - Ở `v38OverviewLoad` (`v38.js:565-566`): luôn cập nhật `const next = name || ''; if (V38.displayName !== next) { V38.displayName = next; ... h1.textContent = ... }`.
  - Bổ sung test regression trong `backend/tests/frontend-v38.test.js`.

### `WP8-QA-F02` — Thời gian học của tuần cũ / tháng cũ bị gắn nhãn sai là `"Tuần này"` và `"Tháng này"`
- **Mức độ:** **MEDIUM** (Data Accuracy — vi phạm trực tiếp nguyên tắc `"chưa có dữ liệu → —, không hiện số sai"` của WP8)
- **Commit:** `c1c765454fb6443f822f3121481e9774bf6e0523`
- **Vị trí mã nguồn:** `frontend/src/v38.js` dòng `414` (Tiến độ), `495-496` (Lịch sử học); lưu ý mẫu tương tự cũng tồn tại ở V3.7 `frontend/src/connected.js` dòng `223-224` (giữ V3.7 không đổi theo ràng buộc baseline, nhưng cần sửa dứt điểm ở V3.8).
- **Nguyên nhân gốc:**
  - View `eos.v_learning_time_weekly` và `eos.v_learning_time_monthly` chỉ phát ra các dòng cho những tuần/tháng có dữ liệu (sparse rows).
  - `v38.js:414, 495-496` viết:
    ```js
    const wRow = (H.weekly.items || []).filter((x) => x.week_start <= today).pop();
    const mRow = (H.monthly.items || []).filter((x) => x.month_start <= today).pop();
    ```
  - Khi người dùng **chưa học phút nào trong tuần này hoặc tháng này**, bất kỳ tuần/tháng nào trong quá khứ đều thoả `<= today`, nên `.pop()` lấy **dòng gần nhất trong quá khứ** (ví dụ từ 45 ngày trước!) rồi hiển thị dưới nhãn `"Tuần này"` và `"Tháng này"`.
- **Tái hiện (`UI-04`):**
  1. Tạo tài khoản có duy nhất 1 phiên học cách đây 45 ngày (thời lượng hiển thị `25 phút`), không có phiên nào trong tuần/tháng hiện tại.
  2. Mở trang **Lịch sử học** và **Tiến độ**.
  3. **Actual:** Lịch sử học hiển thị `Hôm nay: —`, **`Tuần này: 25 phút`**, **`Tháng này: 25 phút`**; Tiến độ hiển thị `Hôm nay: —`, **`Tuần này: 25 phút`**.
  4. **Expected:** Cả `"Hôm nay"`, `"Tuần này"`, `"Tháng này"` đều phải hiển thị **`"—"`**.
- **Đề xuất sửa cho Codex:**
  - Tính chính xác `curWeekStart` (thứ Hai của tuần chứa `today` dạng `YYYY-MM-DD`, khớp `date_trunc('week', local_day)::date` của PostgreSQL) và `curMonthStart = today.slice(0, 7) + '-01'` (khớp `date_trunc('month', local_day)::date`).
  - Tìm đúng bằng so sánh bằng: `x.week_start === curWeekStart` và `x.month_start === curMonthStart`.
  - Bổ sung test regression có phiên cũ (tháng/tuần trước) trong `frontend-v38.test.js`.

### `WP8-QA-F03` — Lệch 1 ngày trên `"Lịch ôn 7 ngày tới"` và định dạng ngày/giờ khi múi giờ trình duyệt khác múi giờ hồ sơ
- **Mức độ:** **MEDIUM** (Data Accuracy / Localization cho người dùng đổi múi giờ hoặc chạy trên trình duyệt khác múi giờ hồ sơ)
- **Commit:** `c1c765454fb6443f822f3121481e9774bf6e0523`
- **Vị trí mã nguồn:** `frontend/src/v38.js` dòng `37-44` (`v38Day`, `v38When`) và dòng `368` (`v38ReviewLoad`)
- **Nguyên nhân gốc:**
  - Backend chia bucket `upcoming[i].from` theo múi giờ hồ sơ (`p.timezone`, ví dụ `Asia/Ho_Chi_Minh` → nửa đêm ngày mai là `T17:00:00.000Z` ngày hôm nay theo UTC).
  - `v38Day()`, `v38When()` và `new Date(u.from).toLocaleDateString('vi-VN', { weekday: 'short' })` ở `v38.js:368` **không truyền `timeZone: p.timezone`**, nên trình duyệt tự quy đổi về múi giờ hệ điều hành của trình duyệt.
- **Tái hiện (`UI-05`):**
  1. Hồ sơ đặt `timezone = "Asia/Ho_Chi_Minh"`.
  2. Mở V3.8 trên trình duyệt có múi giờ `America/New_York` (hoặc `UTC`).
  3. Vào trang **Ôn tập thông minh** → xem `"Lịch ôn 7 ngày tới"`.
  4. **Actual:** `upcoming[0].from = "2026-12-21T17:00:00.000Z"` (= **`22/12/2026`** theo `Asia/Ho_Chi_Minh`) bị hiển thị là **`21/12/2026`** (lùi 1 ngày, trùng với hôm nay!), mâu thuẫn trực tiếp với chân trang `múi giờ Asia/Ho_Chi_Minh`.
  5. **Expected:** Hiển thị **`22/12/2026`** (và nhãn thứ tương ứng theo `p.timezone`), nhất quán với chân trang và quy tắc SRS của máy chủ.
- **Đề xuất sửa cho Codex:**
  - Truyền tham số `tz` vào `v38Day(ms, tz)` và `v38When(ms, tz)` (bọc `try/catch` fallback nếu `tz` không hợp lệ), truyền `p.timezone` ở `v38ReviewLoad`, `v38ProgressLoad`, `v38BankLoad`/`v38Detail`, `v38HistoryLoad`.
  - Bổ sung test regression với `browser.newContext({ timezoneId: 'America/New_York' })` trong `frontend-v38.test.js`.

### `WP8-QA-F04` — Cờ `clockAnomaly` trong `knowledgeProgress.js` là dead code đối với lượt ôn đã đồng bộ qua `/v1/sync/review-log`
- **Mức độ:** **LOW** (Observability / Dead code — không sai lệch lịch ôn vì `effective_at` đã được kẹp an toàn)
- **Commit:** `c1c765454fb6443f822f3121481e9774bf6e0523`
- **Vị trí mã nguồn:** `backend/supabase/functions/_shared/eos/knowledgeProgress.js:61-63`, `frontend/src/v38.js:300`, `backend/tests/wp8.test.js:259`
- **Nguyên nhân & Bằng chứng (`API-05`):**
  - Khi extension đẩy lượt ôn tương lai (`reviewedAt = now + 10 ngày`), `eos.ingest_review_log` kẹp `effective_at = server_received_at` (`<= now()`) và ghi `clock_skew = true`.
  - `eos.knowledge_srs_replay` phát lại theo `effective_at`, nên `last_at <= now()`. Do đó điều kiện `s.last_at > c.now_ms + 300000` ở `knowledgeProgress.js:61` **luôn sai (`false`)** cho mọi lượt ôn đồng bộ hợp lệ (`API-05`: `skew10dClockSkewFlag: true`, nhưng `skew10dProgressClockAnomaly: false`).
  - Test `wp8.test.js:259` chỉ kiểm `p.body.clockAnomalies === plan.rows.filter(...).length` (`0 === 0`) nên không phát hiện cảnh báo `v38.js:300` (`"đồng hồ thiết bị từng chạy nhanh"`) không bao giờ xuất hiện.
- **Đề xuất sửa cho Codex:** Nếu muốn hiển thị cảnh báo lệch đồng hồ cho người dùng trên Dashboard, bổ sung kiểm tra cờ `bool_or(clock_skew)` từ `eos.knowledge_review_log` (hoặc ghi rõ đây là cơ chế phòng vệ phụ chỉ kích hoạt nếu DB có `effective_at` tương lai, và cập nhật test để không nhầm lẫn).

### `WP8-QA-F05` — Defense-in-depth: một số trường trong SVG `aria-label` và `v38ProgressLoad` chưa qua `esc()` / `Number()`
- **Mức độ:** **LOW** (Defense-in-Depth — không khai thác được với backend hiện tại vì dữ liệu đều là số/nhãn cố định)
- **Commit:** `c1c765454fb6443f822f3121481e9774bf6e0523`
- **Vị trí mã nguồn:** `frontend/src/v38.js:333` (`v38Bars` `aria-label` nối trực tiếp `${r.label} ${r.v} ${unit}` không bọc `esc()`), `frontend/src/v38.js:419-425` (`s[x[0]]`, `g.total`, `g.due` nội suy trực tiếp vào `style=`/`title=` không ép `Number()`/`esc()`).
- **Đề xuất sửa cho Codex:** Bọc `esc()` cho toàn bộ giá trị `aria-label` ở `v38.js:333` và ép `Number(...) || 0` cho các giá trị số ở `v38.js:419-425`.

---

## 5. Tái kiểm chứng độc lập `WP8-F01..F08` và `IDA-07-001..004`

### 5.1 `WP8-F01` đến `WP8-F08` (từ `docs/phase6/WP8_FINDING_REGISTRY.md`)

| ID | Mô tả gốc | Trạng thái Claude Code báo | Xác minh độc lập của Antigravity (`c1c7654`) |
|---|---|---|---|
| `WP8-F01` | V3.6 gán đè `window.performance` (kế thừa) | OPEN (Low, chấp nhận để giữ V3.6 bất biến) | **CONFIRMED_OPEN (Low)** — Xác nhận V3.6 SHA-256 bất biến; cả `FE8` và `UI-09/10` đều phải hoán đổi `window.__perf` khi chạy `axe-core`. Chấp nhận được theo ràng buộc bất biến V3.6. |
| `WP8-F02` | Tương phản pill/badge/focus ring ở dark mode | FIXED | **VERIFIED_CLOSED** — `axe-core` WCAG 2.1 A/AA đạt **0 vi phạm** trên cả Connected (10 trang sáng/tối) và Demo (10 trang sáng/tối) qua `FE8-2`, `UI-09`, `UI-10`. |
| `WP8-F03` | Phân biệt hết phiên (`unauthorized`) vs đăng xuất chủ động (`signed_out`) | FIXED | **VERIFIED_CLOSED** — `UI-08` xác nhận: `401` + refresh token hỏng giữ `data-v38-state="unauthorized"` xuyên chuyển trang; `EOSC.signOut()` xoá `V38.expired` và hiện `signed_out`. |
| `WP8-F04` | Phát lại toàn bộ `review_log` mỗi request `/progress` & `/due` (chưa cache/materialized state) | OPEN (Medium, theo dõi WP9/Phase 7) | **CONFIRMED_OPEN (Medium — Đã đo thực tế `API-07`)** — Với 1.000 mục + 6.000 lượt ôn (1 mục 1.005 lượt), `/progress` mất **937–955 ms**, `/due?group=all` (5 trang) mất **4.764 ms** (~953 ms/trang). Ổn cho hiện tại (< 15s), nhưng cần snapshot/materialized state khi người dùng vượt > 2.000–3.000 mục hoặc nhiều tab gọi đồng thời. |
| `WP8-F05` | Chống ngôn ngữ/chỉ số cấm (dự đoán điểm TOEIC, `%` năng lực, `"điểm yếu"`) | VERIFIED | **VERIFIED_CLOSED** — Kiểm tra cả API response (`API-05`, `P2`) và UI Connected (`FE8-2`, `UI-02`): 0 dự đoán TOEIC, 0 `%` năng lực, dùng `"Cần củng cố"` thay `"điểm yếu"`. |
| `WP8-F06` | Nhất quán nhãn `"Cần ôn hôm nay"` (`counts.due`) vs `"Đến hạn hôm nay"` (`dueToday`) + `"Quá hạn"` (`overdue`) | FIXED | **VERIFIED_CLOSED** — Xác nhận trực tiếp trong `v38.js:568` (`ov-due` = `p.counts.due`, gợi ý gồm quá hạn) và `v38.js:375` (tách `dueToday` + `overdue`). |
| `WP8-F07` | Kho tri thức chỉ tải tối đa `V38.CAP = 2000` mục/lượt + nút `"Tải thêm"` | ACCEPTED (Known limitation) | **CONFIRMED_ACCEPTED** — Cơ chế rõ ràng, có thông báo số đã tải & nút `"Tải thêm từ máy chủ"`. Ghi chú nhỏ: khi tổng mục > 2.000, thứ tự trang `/v1/knowledge` (`revision`) khác thứ tự `/v1/knowledge/due` (`dueAt`) nên một số thẻ sẽ hiện `"Đang tải trạng thái"` cho đến khi tải hết. |
| `WP8-F08` | V3.6 trang `coach` thiếu `aria-label` trên 3 ô nhập (`#goal`, `#minutes`, `#digesttime`) | FIXED | **VERIFIED_CLOSED** — `v38.js:662` gán `aria-label`; `UI-09` & `UI-10` xác nhận `coach` đạt **0 lỗi `axe-core`** cả sáng & tối. |

### 5.2 `IDA-07-001` đến `IDA-07-004` (từ chiến dịch IDA Wave 3)

| ID | Mô tả gốc (IDA-07) | Xác minh độc lập trên V3.8 (`c1c7654`) | Ghi chú phạm vi |
|---|---|---|---|
| `IDA-07-001` | Daily Discovery dùng `a[3]` (mã màu `#hex`) làm URL bài đọc & URL làm từ khoá YouTube | **CLOSED_IN_V38** (`UI-07` PASS) | Kiểm đủ **8/8 `disTopics`**: toàn bộ link bài đọc là `https://...` thật, link YouTube tìm theo từ khoá `b[5]`. V3.6 gốc giữ nguyên bất biến. |
| `IDA-07-002` | Bấm LAC mascot lần 2 bị kẹt ở trạng thái `happy`, không về `normal` | **CLOSED_IN_V38** (`UI-07` PASS) | Bấm 4 lần liên tiếp chuyển đúng `happy → normal → happy → normal`. |
| `IDA-07-003` | Prototype SRS math lệch & phím tắt chiếm phím khi đang gõ trong `contentEditable` / input | **CLOSED_IN_V38 / HISTORICAL_IN_PROTO6** (`UI-07` PASS) | Trên V3.8: không có công thức SRS cục bộ (đọc hoàn toàn từ API) và `/` / `Esc` bỏ qua `INPUT`, `TEXTAREA`, `SELECT`, `contentEditable`. **Lưu ý cho PO:** file lịch sử `frontend/prototype6/proto.js` không bị sửa trong WP8 và vẫn chứa công thức SRS mẫu cũ (`prototype6StillHasOldSrs: true`). |
| `IDA-07-004` | `localStorage` đầy (`QuotaExceededError`) hoặc bị chặn (`SecurityError`) làm vỡ UI | **CLOSED_IN_V38** (`UI-07` PASS) | `build-v38.mjs` bọc `store()` với fallback bộ nhớ tab `__eosMem` + cảnh báo 1 lần (`__eosStoreFail`); `EOSC.setCfg` bắt lỗi thân thiện; 0 uncaught error khi thử cả `QuotaExceededError` & `SecurityError`. |

---

## 6. Xác nhận tuân thủ ràng buộc & Danh sách bằng chứng

- **Không sửa production source:** `git diff --name-only c1c7654..HEAD` chỉ chứa các file QA dưới `docs/wp8-qa/` và `scripts/wp8-qa/`.
- **Bảo toàn baseline:**
  - `english-os-v3.6-animated-lac.html`: `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (khớp tuyệt đối).
  - `english-os-v3.7-connected-lac.html`: `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5` (khớp tuyệt đối).
- **An toàn môi trường:** Không chạm Supabase remote, không deploy, không chạy migration remote, không dùng dữ liệu STUDY4 thật, không chạm nhánh Claude Code/Codex hay các nhánh QA trước đó của Antigravity. Đã dọn sạch container Docker (`eosdb`, `eos-gotrue`) và `node_modules` tạm.
- **Tài liệu & Bằng chứng đi kèm:**
  - `docs/wp8-qa/WP8_ANTIGRAVITY_QA_REPORT.md` (báo cáo này)
  - `docs/wp8-qa/WP8_FINDING_REGISTRY.md` (sổ theo dõi finding chuẩn hoá cho Codex)
  - `scripts/wp8-qa/wp8-api-adversarial.mjs` (8 API probes tái chạy độc lập)
  - `scripts/wp8-qa/wp8-ui-adversarial.mjs` (10 UI/XSS/a11y/data-accuracy probes tái chạy độc lập)
  - `docs/wp8-qa/evidence/wp8-api-adversarial.json` & `.log`
  - `docs/wp8-qa/evidence/wp8-ui-adversarial.json` & `.log`
  - `docs/wp8-qa/evidence/regression-{central-db,backend,backend-tls,edge-smoke,lac-copilot}.log`
