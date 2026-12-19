# IDA-01 — Báo cáo Kiểm toán Độc lập Phase 1 (STUDY4 DOM & Selector)

| Mục | Giá trị |
|---|---|
| **Giai đoạn kiểm toán** | **IDA-01: Phase 1 — STUDY4 DOM, Selector, Classification & Parser Privacy** |
| **Snapshot lịch sử (Phase 1)** | `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` (`70e9cb8`) |
| **Snapshot đối chiếu mới nhất** | `decfbc894c615ca9d05e57f164c5115191e759c3` (`decfbc8`, xác minh `origin/feature/phase6b-wp1` chưa có WP1.1 tại thời điểm chạy) |
| **Môi trường kiểm thử** | Node.js `v22.23.5`, JSDOM cục bộ, 100% fixture tổng hợp (`scripts/ida/fixtures/ida01-synthetic-doms.json`), **0 request mạng ra ngoài / 0 dữ liệu STUDY4 thật** |
| **Regression Suite** | `lac-copilot npm run test:dom` @ `decfbc8`: **27/27 PASS** (0 fail, 0 skip) |
| **Adversarial Probes** | `scripts/ida/ida01-dom-probes.mjs`: **8 probes — 2 PASS / 6 FAIL** |
| **Findings phát hiện** | **6 NEW findings** (**0 Critical, 0 High, 3 Medium, 3 Low**) — cả 6 đều **`STILL_OPEN`** trên `decfbc8` |

---

## 1. Tóm tắt Kết quả Kiểm thử

### 1.1. Regression Suite (Snapshot mới nhất `decfbc8`)
- `npm run test:dom` (`clearData.test.js`, `compatibilityPipeline.test.js`, `contentPipeline.test.js`): **27/27 PASS** (kể cả test quét rò rỉ `SECRET_*`).
- Lưu ý: Tại snapshot `70e9cb8` (Phase 1) chưa có mã extension `lac-copilot/`; chỉ có tài liệu kiến trúc/DOM (`STUDY4_DOM_REPORT.md`, `STUDY4_SELECTOR_MAP.json`, `study4_dom_probe.js`) và baseline V3.6.

### 1.2. Kết quả 8 Adversarial Probes (`scripts/ida/ida01-dom-probes.mjs`)

| Mã Probe | Mốc kiểm thử | Kết quả | Tóm tắt đầu ra thực tế | Finding |
|---|---|---|---|---|
| `P01-01-PROBE-SECRET-LEAK` | `70e9cb8` & `decfbc8` | **FAIL** | `70e9cb8 leaked=["SYNTH_CSRF_SECRET_TOKEN_99999"]; decfbc8 leaked=["SYNTH_CSRF_SECRET_TOKEN_99999"]` | `IDA-01-001` (Medium) |
| `P01-02-ROUTE-TRAILING-SLASH` | `decfbc8` | **FAIL** | 5/5 URL thiếu dấu `/` cuối bị phân loại sai (`/practice`, `/start`, `/finish` → `TEST_INFO`; `/login`, `/details` → `UNKNOWN`) | `IDA-01-002` (Medium) |
| `P01-03-ANALYTICS-404-MASKING` | `decfbc8` | **FAIL** | Trang 404 + đăng xuất ở `/tests/analytics/` vẫn bị gán `ANALYTICS` (`confidence=high`) | `IDA-01-006` (Low) |
| `P01-04-DOMOBSERVER-SELECTOR-CRASH` | `decfbc8` | **FAIL** | `SyntaxError: '#pills-tab a.nav-link[href="#partcontent-1"]"]' is not a valid selector` | `IDA-01-004` (Low) |
| `P01-05-TIMELIMIT-EMPTY-COERCION` | `decfbc8` | **FAIL** | `value="" => 0`, thiếu thuộc tính `value` => `0` (thay vì `null`) | `IDA-01-005` (Low) |
| `P01-06-RESULTPARSER-BOUNDS-AND-DRIFT` | `decfbc8` | **FAIL** | `parsePercent("-150%")=-150`, `manualSummary(150/100)=>150%`, `missing wrongCount => fieldStatus.attemptedAccuracy='undefined'`, `.incorrect => 'unanswered'` | `IDA-01-003` (Medium) |
| `P01-07-COPYRIGHT-PRIVACY-CANARY` | `decfbc8` | **PASS** | `leakedCanaries=[]` (0/9 canary đề thi/đáp án/transcript/giải thích bị rò); `ReviewDetector` trả `null` cho class lạ | — |
| `P01-08-SELECTOR-MAP-PARITY` | `70e9cb8` vs `decfbc8` | **PASS** | `Phase1 routes=13, selectorConfig routes=13, unverifiedWithSelectors=0, cssOnlyInRuntime=0` | — |

---

## 2. Danh sách Findings Chi tiết

### `IDA-01-001` — `study4_dom_probe.js` rò rỉ giá trị `csrfmiddlewaretoken` qua thuộc tính `value` dù đã khai báo lọc CSRF/token

- **Phân loại:** `NEW` | **Mức độ:** `MEDIUM` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** `70e9cb8` → xác minh còn nguyên tại `decfbc8`
- **File / dòng:** `study4_dom_probe.js` dòng 22–31 (`SAFE_ATTRS`, hàm `attrs(el)`)
- **Nguyên nhân gốc:** `SAFE_ATTRS` cho phép đọc thuộc tính `value`. Trong vòng lặp `for (const a of el.attributes)`, dòng 27 chỉ bỏ qua thuộc tính `name` khi `/csrf|token/i.test(a.value)`, **nhưng không kiểm tra `el.name` hay `el.type` khi xử lý thuộc tính `a.name === 'value'`**. Kết quả là thẻ `<input type="hidden" name="csrfmiddlewaretoken" value="...">` bị lược bỏ `name` nhưng **vẫn chép nguyên chuỗi token bí mật trong `value`** vào báo cáo JSON in ra Console và tự động `copy()` vào clipboard để người dùng gửi đi.
- **Bước tái hiện:** Chạy `node scripts/ida/ida01-dom-probes.mjs` (probe `P01-01-PROBE-SECRET-LEAK`) nạp `probeCsrfFormHtml` có `<input type="hidden" name="csrfmiddlewaretoken" value="SYNTH_CSRF_SECRET_TOKEN_99999">`.
- **Expected:** Không có giá trị nào của input ẩn/mật khẩu/CSRF/token xuất hiện trong JSON đầu ra của `study4_dom_probe.js`.
- **Actual:** `70e9cb8 leaked=["SYNTH_CSRF_SECRET_TOKEN_99999"]; decfbc8 leaked=["SYNTH_CSRF_SECRET_TOKEN_99999"]`.
- **Tác động:** Nếu người dùng hoặc kỹ sư chạy `study4_dom_probe.js` trên phiên STUDY4 đã đăng nhập để khảo sát DOM mới (ví dụ layout IELTS hoặc `toeic-v2`) và gửi file JSON báo cáo, token CSRF thật của phiên STUDY4 có thể bị lộ trong file JSON. (Không ảnh hưởng runtime của extension vì extension không nạp file này.)
- **Đề xuất khắc phục:** Loại bỏ `value` khỏi `SAFE_ATTRS` trong `study4_dom_probe.js` (hoặc chỉ giữ `value` cho `type="checkbox"` / `name="part"` và cấm tuyệt đối trên `type="hidden"|"password"|"email"` hoặc khi `el.name` khớp `/csrf|token|pass|secret|email/i`).

---

### `IDA-01-002` — Route regex trong `selectorConfig.js` thiếu dấu `/` cuối tuỳ chọn, làm URL không có `/` cuối bị phân loại sai sang `TEST_INFO` hoặc `UNKNOWN`

- **Phân loại:** `NEW` | **Mức độ:** `MEDIUM` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** Từ Phase 2 (`b14868e`) → xác minh còn tại `decfbc8`
- **File / dòng:** `lac-copilot/extension/src/shared/selectorConfig.js` dòng 14–25 (`routes`) & `lac-copilot/extension/src/shared/pageDetector.js` dòng 91–230
- **Nguyên nhân gốc:** Chỉ `result` (`/?$`) và `testInfo` (`/?$`) chấp nhận thiếu dấu `/` cuối; các route `auth`, `review`, `examPractice`, `examFull`, `examSubmit` đều yêu cầu cứng dấu `/` cuối (`^/tests/(\d+)/practice/`). Khi URL thiếu `/` cuối (ví dụ link chia sẻ, redirect hoặc người dùng gõ tay `/tests/900001/practice` hay `/tests/900001/start`), các route cụ thể bị trượt và **rơi xuống nhánh `testInfo`** (`^/tests/(\d+)/([^/]+)/?$`), phân loại sai trang thi thành `TEST_INFO` (`slug="start"`/`"practice"`), làm extension **không kích hoạt phiên làm bài và không ghi thời gian học**.
- **Bước tái hiện:** Chạy `node scripts/ida/ida01-dom-probes.mjs` (probe `P01-02-ROUTE-TRAILING-SLASH`).
- **Expected:** `/tests/900001/practice` → `EXAM_PRACTICE`; `/tests/900001/start` → `EXAM_FULL`; `/login` → `AUTH`; `/tests/900001/mock/results/6001/details` → `REVIEW`.
- **Actual:** `/tests/900001/practice` → `TEST_INFO`, `/tests/900001/start` → `TEST_INFO`, `/tests/900001/finish` → `TEST_INFO`, `/login` → `UNKNOWN`, `/tests/900001/mock/results/6001/details` → `UNKNOWN`.
- **Tác động:** Mất theo dõi phiên làm bài/chữa đề hoặc nhận nhầm trang thi thành `TEST_INFO` nếu STUDY4 hoặc liên kết điều hướng bỏ dấu `/` cuối.
- **Đề xuất khắc phục:** Chuẩn hoá regex các route sang `/?$` (ví dụ `^/tests/(\d+)/practice/?$`, `^/tests/(\d+)/start/?$`, `^/(?:login|logout|signup|register)(?:/|$)`, `^/tests/(\d+)/([^/]+)/results/(\d+)/details/?$`) và thêm unit test cho biến thể có/không có `/` cuối.

---

### `IDA-01-003` — `ResultParser` & `Util.parsePercent` thiếu kiểm tra miền `[0, 100]`, sai `fieldStatus` khi nhập tay thiếu trường, và gán ngầm class lạ thành `'unanswered'`

- **Phân loại:** `NEW` | **Mức độ:** `MEDIUM` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** Từ Phase 2/3 (`b14868e`, `aad77aa`) → xác minh còn tại `decfbc8`
- **File / dòng:** `lac-copilot/extension/src/shared/util.js` dòng 33–37 (`parsePercent`); `lac-copilot/extension/src/shared/resultParser.js` dòng 150 (`parseTagStats`), dòng 195–218 (`manualSummary`)
- **Nguyên nhân gốc:**
  1. `Util.parsePercent` dùng regex `/^(-?\d+(?:\.\d+)?)\s*%$/` cho phép số âm và số > 100 (không kẹp/từ chối ngoài `[0, 100]`).
  2. `ResultParser.manualSummary` không kiểm tra `correctCount + wrongCount <= totalQuestions` hay `correctCount <= totalQuestions` (tính ra `overallAccuracy = 150%`), và đặt `fieldStatus.attemptedAccuracy = FS.UNDEFINED` cả khi `wrongCount` là `null` (lẽ ra phải là `FS.MISSING`, chỉ `FS.UNDEFINED` khi `attemptedCount === 0`).
  3. `ResultParser.parseTagStats` dòng 150 gán nhánh `else` thành `'unanswered'` — tuy STUDY4 hiện không gắn class cho câu bỏ trống, nếu DOM STUDY4 đổi `.wrong` thành `.incorrect`, mọi câu sai sẽ bị âm thầm biến thành `'unanswered'` (sai lệch thống kê phân loại).
- **Bước tái hiện:** Chạy `node scripts/ida/ida01-dom-probes.mjs` (probe `P01-06-RESULTPARSER-BOUNDS-AND-DRIFT`).
- **Expected:** Phần trăm ngoài `[0, 100]` trả `null`; `manualSummary` từ chối hoặc cảnh báo nhất quán khi `correct > total` và phân biệt `MISSING` vs `UNDEFINED`; drift class trong tag stats được phát hiện nhất quán.
- **Actual:** `parsePercent("-150%") = -150`, `manualSummary(150/100)` ra `overallAccuracy = 150%`, `manualSummary({totalQuestions:100, correctCount:10, wrongCount:''})` ra `fieldStatus.attemptedAccuracy = 'undefined'`, `.incorrect` thành `'unanswered'`.
- **Tác động:** Số liệu kết quả bài thi sai (`> 100%` hoặc âm) có thể hiển thị sai trên dashboard hoặc bị Central DB từ chối khi đồng bộ.
- **Đề xuất khắc phục:** Ràng buộc `parsePercent` trong `[0, 100]` (ngoài miền trả `null`); sửa điều kiện `manualSummary` phân biệt `att === 0 ? FS.UNDEFINED : FS.MISSING` và đánh dấu `consistency.sumMatchesTotal = false` / chặn `correctCount > totalQuestions`; cân nhắc ghi nhận `unknown` nếu phần tử có class lạ ngoài whitelist.

---

### `IDA-01-004` — `DOMObserver.partLabelFor()` ném ngoại lệ `SyntaxError` không bắt khi `pane.id` chứa ký tự CSS đặc biệt

- **Phân loại:** `NEW` | **Mức độ:** `LOW` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** Từ Phase 2 (`b14868e`) → xác minh còn tại `decfbc8`
- **File / dòng:** `lac-copilot/extension/src/content/domObserver.js` dòng 44–49
- **Nguyên nhân gốc:** Nội suy trực tiếp `pane.id` vào chuỗi selector `` `#pills-tab a.nav-link[href="#${pane.id}"]` `` mà không kiểm tra định dạng `/^partcontent-\d+$/` hay dùng `CSS.escape`.
- **Bước tái hiện:** Probe `P01-04-DOMOBSERVER-SELECTOR-CRASH` với `<div id='partcontent-1"]' class="tab-pane active">`.
- **Expected:** Trả `null` an toàn.
- **Actual:** Ném `SyntaxError: '#pills-tab a.nav-link[href="#partcontent-1"]"]' is not a valid selector`.
- **Tác động:** Nếu DOM ngoài có `id` dị biệt, callback `onAnswer` gọi `partLabelFor` có thể ném lỗi runtime (dù `EventCollector._on` bọc `try/catch`, lỗi vẫn làm rơi sự kiện `QUESTION_ANSWERED` đó).
- **Đề xuất khắc phục:** Kiểm tra `/^partcontent-\d+$/.test(pane.id)` trước khi truy vấn `querySelector`.

---

### `IDA-01-005` — `PageMonitor.readTimeLimitMin()` ép ngầm `value=""` hoặc thiếu thuộc tính `value` thành `0`

- **Phân loại:** `NEW` | **Mức độ:** `LOW` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** Từ Phase 2 (`b14868e`) → xác minh còn tại `decfbc8`
- **File / dòng:** `lac-copilot/extension/src/content/pageMonitor.js` dòng 111–117
- **Nguyên nhân gốc:** `Number("") === 0` và `Number(null) === 0`, đều vượt qua `Number.isFinite(n)`. Theo `STUDY4_SELECTOR_MAP.json` dòng 48, bài luyện không giới hạn thời gian có `time_limit` rỗng — nhưng khi thiếu thuộc tính `value` (DOM drift) hàm vẫn trả `0` thay vì `null`.
- **Bước tái hiện:** Probe `P01-05-TIMELIMIT-EMPTY-COERCION`.
- **Expected:** Thiếu thuộc tính `value` hoặc chuỗi rỗng không xác định → trả `null` (theo quy tắc "unknown = null").
- **Actual:** Cả hai trường hợp đều trả `0`.
- **Đề xuất khắc phục:** Kiểm tra `const raw = el.getAttribute('value'); if (raw == null || raw.trim() === '') return null;`.

---

### `IDA-01-006` — `PageDetector.detect()` bỏ qua dấu hiệu trang lỗi 404 / đăng xuất trên `/tests/analytics/`

- **Phân loại:** `NEW` | **Mức độ:** `LOW` | **Trạng thái:** `STILL_OPEN`
- **Commit bị ảnh hưởng:** Từ Phase 2 (`b14868e`) → xác minh còn tại `decfbc8`
- **File / dòng:** `lac-copilot/extension/src/shared/pageDetector.js` dòng 170–174 (và tương tự ở `account` L217, `testList` L232, `home` L237)
- **Nguyên nhân gốc:** Nhánh `m('analytics')` trả thẳng `PT.ANALYTICS` với `confidence: 'high'` mà không kiểm tra cờ `errorish` hay `loggedOut` đã tính sẵn ở dòng 85–86.
- **Bước tái hiện:** Probe `P01-03-ANALYTICS-404-MASKING` với `analyticsError404Html` tại `/tests/analytics/`.
- **Expected:** Phân loại `ERROR` hoặc `AUTH`.
- **Actual:** `pageType = "ANALYTICS"`, `confidence = "high"`, `evidence = ["error_markers", "logged_out", "url:analytics"]`.
- **Tác động:** Thấp (không tạo phiên làm bài), nhưng làm sai trạng thái hiển thị trên Side Panel nếu người dùng mở `/tests/analytics/` khi đã hết phiên đăng nhập hoặc lỗi 404.
- **Đề xuất khắc phục:** Khi `errorish` hoặc `loggedOut` trên route không có DOM marker xác nhận, hạ về `ERROR` / `AUTH` như đã làm ở nhánh `result` và `exam`.

---

## 3. Checklist Bàn giao Computer Use (Hạng mục `CU-01` — STUDY4 thật)

*(Chỉ thực hiện khi PO phê duyệt trên trình duyệt thật; không gửi payload kiểm thử độc hại lên STUDY4 thật.)*

| # | Kịch bản kiểm tra trên STUDY4 thật | Expected | Actual (Computer Use điền) | Điều kiện nghiệm thu |
|---|---|---|---|---|
| `CU01-1` | Mở đề TOEIC Practice (chọn Part 1 + Part 5, không đặt `time_limit`) và kiểm tra Side Panel | Nhận `EXAM_PRACTICE`, `confidence=high`, `totalQuestions` khớp DOM, không thu thập nội dung câu hỏi/đáp án | *(chờ thực hiện)* | Khớp 100% metadata, 0 nội dung đề trong export JSON |
| `CU01-2` | Mở URL đề thi **không có dấu `/` cuối** (nếu STUDY4 không tự 301) | Xác minh STUDY4 có tự redirect sang có `/` hay giữ nguyên (kiểm chứng mức tác động thực của `IDA-01-002`) | *(chờ thực hiện)* | Ghi rõ HTTP status / `location.pathname` cuối cùng |
| `CU01-3` | Mở đề TOEIC Full với `layout=toeic-v2` | Nhận `EXAM_V2`, `examStarted=null`, chỉ đo thời gian, không đoán tiến độ | *(chờ thực hiện)* | Không tạo sai tiến độ hoặc crash |
| `CU01-4` | Mở trang kết quả `/results/{id}/` và trang chữa đề `/results/{id}/details/` của 1 bài đã làm | `ResultParser` khớp đúng số câu đúng/sai/bỏ qua/độ chính xác/thời gian; `tagStats` khớp bảng; không có chuỗi đáp án/transcript trong export | *(chờ thực hiện)* | Sai số = 0; 0 nội dung bản quyền lọt vào export |
| `CU01-5` | Mở 1 đề IELTS trên STUDY4 | Compatibility Engine hạ cấp an toàn (`part`/tiến độ về `null`, không đoán theo TOEIC) | *(chờ thực hiện)* | Không crash, không ghi số liệu đoán |

---

## 4. Hiện vật bàn giao IDA-01

- Báo cáo: `docs/ida/IDA-01_REPORT.md`
- Probe script: `scripts/ida/ida01-dom-probes.mjs`
- Synthetic fixtures: `scripts/ida/fixtures/ida01-synthetic-doms.json`
- Giới hạn kiểm thử: Chưa chạy trên DOM STUDY4 thật (thuộc `CU-01`). Không sửa bất kỳ file source production nào.
