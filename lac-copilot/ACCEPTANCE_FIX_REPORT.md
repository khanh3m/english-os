# LAC AI Copilot v0.1.1 — Báo cáo sửa lỗi nghiệm thu (Phase 2.1)

Ngày: 16/12/2026 · Phiên bản: **0.1.0 → 0.1.1** · Nhánh: `claude/zen-darwin-ww7sa7` · PR: khanh3m/english-os#1 (chưa merge, chờ duyệt)
Bối cảnh: System Architect đánh giá v0.1.0 là **CONDITIONAL PASS**. Phase 2.1 chỉ vá các điểm P1/P2 và bổ sung khả năng chạy lại test.
Không xây lại, không đổi kiến trúc, không bỏ tính năng, **không thêm quyền** (`permissions` vẫn chỉ là `storage`, `sidePanel`).

> ⚠️ Mọi kiểm thử trong báo cáo này chạy trên **mock fixtures** (unit, mock DOM, Chromium thật + trang STUDY4 giả lập).
> **Chưa kiểm thử trên STUDY4 thật**, không dùng tài khoản STUDY4 thật, không tạo lượt luyện đề nào.

## 1. Tóm tắt

| Hạng mục | Mức | Trạng thái | Bằng chứng |
|---|---|---|---|
| Ghép nhầm kết quả vào phiên | P1 | **Đã tái hiện → đã sửa** | 11 unit + 1 E2E; 9/11 test fail trên v0.1.0 |
| Kiểm tra file import JSON | P1 | **Đã tái hiện → đã sửa** | 12 unit + 1 E2E; 10/12 test fail trên v0.1.0 |
| Cộng trùng thời gian khi học song song | P2 | **Đã tái hiện → đã sửa** | unit + 1 E2E trong Chrome thật |
| Phát hiện phiên mất tín hiệu | P2 | **Đã tái hiện → đã sửa** | unit + mock DOM |
| An toàn khi xoá dữ liệu và outbox | P2 | **Đã tái hiện → đã sửa** | 5 mock DOM + 1 E2E; 2 race tái hiện được trên v0.1.0 |
| Bàn giao source chạy lại được test | — | **Đã làm** | `lac-copilot-v0.1.1-source.zip`, `TESTING.md`; đã giải nén ra thư mục trống, `npm ci`, chạy test (mục 6) |
| Side Panel: chuyển tab không ẩn nội dung tab cũ | P1 | **Đã tái hiện → đã sửa** | 10 E2E (Light/Dark × 320/360/400/600 px); 8/8 tổ hợp fail trên mã cũ |
| UI/UX: hover riêng từng nút điều khiển mascot | — | **Đã làm** | 2 E2E (di chuột/Tab thật trong Chromium) |
| Regression | — | **Đạt** | 112/112 unit · 20/20 mock DOM · 26/26 E2E |
| Baseline ENGLISH OS V3.6 | — | **Không đổi** | SHA-256 khớp trước và sau (mục 4) |

## 2. Chi tiết từng lỗi

Quy ước: **Đã tái hiện** = có test/script chạy trên mã v0.1.0 (commit `b14868e`) cho ra hành vi sai. **Đã sửa** = cùng test đó đạt trên v0.1.1.

### 2.1 P1 — Ghép nhầm kết quả (`sessionTracker.js`)

**Tái hiện (v0.1.0):** phiên ACTIVE, người dùng bấm nộp rồi **huỷ**, sau đó mở một trang kết quả chưa biết (ví dụ kết quả cũ) ở cùng tab. `matchResult` vẫn ghép với confidence `medium`, ghi `EXAM_SUBMITTED` và chuyển phiên sang `COMPLETED`. Phiên đang làm dở bị đóng sai và thống kê bị sai.

**Nguyên nhân gốc:** v0.1.0 coi mọi `submitIntent` (kể cả `canceled`) và "cùng tab" là đủ bằng chứng. Không có rào chắn thời gian hay kiểm tra kết quả cũ.

**Sửa:**
- `matchResult` trả về `decision: confirm | candidate | null`, kèm `confidence` và `reason`.
- Chỉ `confirm` khi có bằng chứng nộp bài thật. `navigated` cần cùng tab **hoặc** referrer. `dialog_open`/`pending` cần cùng tab **và** referrer. `canceled`/`unresolved` không bao giờ là bằng chứng.
- Intent phải còn trong 10 phút.
- Rào chắn kết quả cũ: `resultId` nhỏ hơn id lớn nhất đã biết → không tự ghép.
- Trường hợp còn lại → `RESULT_OBSERVED` + ứng viên (`result.candidateSessionIds`, `session.resultCandidates`). Phiên **giữ nguyên trạng thái**.
- Đối soát muộn (`_lateReconcile`, trong 10 phút) cho race "trang kết quả tới trước `SUBMIT_NAVIGATION`".
- Xác nhận thủ công: thẻ "Kết quả này thuộc phiên nào?" trong Side Panel. Nút "Đúng, ghép vào phiên này" gửi `LAC_CONFIRM_RESULT_LINK` → `confirmResultLink`. Hàm này kiểm tra lại phía SW: phiên EXAM, chưa COMPLETED, cùng testId, kết quả chưa ghép.

**Đánh đổi:** nếu STUDY4 tự nộp khi hết giờ mà không có lần bấm nộp, LAC không tự ghép nữa. Người dùng cần bấm xác nhận (lý do `possible_timeout_autosubmit`).

### 2.2 P1 — Kiểm tra file import (`jsonExport.js`)

**Tái hiện (v0.1.0):** `validateBundle({format:…, data:{sessions:"x"}})` trả `true`. `importBundle` sau đó ném `TypeError`. File chứa khoá lạ (ví dụ `password`) được ghi vào IndexedDB. Event không có phiên vẫn được nhập.

**Nguyên nhân gốc:** chỉ kiểm tra `format` và `schemaVersion`. `DATA_SCHEMA.json` không được dùng lúc chạy và không strict.

**Sửa:**
- Kiểm tra theo thứ tự: kiểu đầu vào → **≤ 10 MB** (đếm byte UTF-8 trước khi parse) → JSON hợp lệ → `format` → phiên bản tương thích → **lược đồ strict** `DATA_SCHEMA.json` 1.1.0 → id trùng trong file → event mồ côi.
- Lược đồ strict gồm: `additionalProperties:false` ở mọi đối tượng, giới hạn độ dài/số, UUID, timestamp 2000–2100, enum, độ sâu ≤ 12, chặn khoá nhạy cảm như password/token/cookie/userId.
- Validator draft-07 rút gọn viết tay (`schemaValidator.js`), **không dùng thư viện ngoài hay CDN**. Từ khoá không hỗ trợ → từ chối. Đã đối chiếu với Ajv trên 400 biến thể ngẫu nhiên.
- Nhập **nguyên tử**: một giao dịch IndexedDB, lỗi giữa chừng → không ghi gì. Event ghi bằng `add`, nên không ghi đè. `settings` trong file không bao giờ được nhập.
- Side Panel gửi văn bản thô; SW tự parse. Lỗi trả về mã + thông báo tiếng Việt + tối đa 10 chi tiết.
- Bản xuất v0.1.0 (schema 1.0.0) vẫn nhập được (`tests/fixtures/legacy-v0.1.0-export.json`).

### 2.3 P2 — Cộng trùng thời gian khi học song song (`views.js`, `timeAccumulator.js`)

**Tái hiện (v0.1.0):** hai tab học 1 giờ mỗi tab, chồng nhau 30 phút → "Hôm nay" hiển thị **2 giờ** (đúng ra 1 giờ 30).

**Nguyên nhân gốc:** "Hôm nay" cộng `visibleMs` của từng phiên. Không có thông tin khoảng thời gian để tính hợp.

**Sửa:**
- Mỗi instance lưu `focusIntervals`/`visibleIntervals` (tối đa 200 khoảng, gộp khe nhỏ nhất khi vượt → cờ `intervalsApproximate`).
- "Hôm nay" = độ dài **hợp** các khoảng trong ngày. Phần song song được ghi riêng; tổng theo phiên chỉ để đối chiếu.
- Dữ liệu v0.1.0 không có khoảng → báo riêng `unverifiedLegacy*`, không suy đoán.
- `cleanTime` lọc snapshot thời gian từ content script (khoá lạ, số âm, khoảng hỏng). Khoảng thời gian không ghi vào payload event.

**Sau sửa:** cùng kịch bản → không trùng lặp 1g30, song song 30 phút, tổng theo phiên 2g. E2E (Chrome thật, hai tab): 13 371 ms = 6 935 ms không trùng lặp + 6 436 ms song song.

### 2.4 P2 — Phát hiện phiên mất tín hiệu (`service-worker.js`, `views.js`, `sessionTracker.js`)

**Tái hiện (v0.1.0):** Chrome đóng đột ngột. Phiên vẫn `ACTIVE` 3 giờ sau và Side Panel coi là "đang học". Khi quét, `endedAt` là thời điểm quét, cộng thêm giờ ảo.

**Nguyên nhân gốc:** chỉ quét khi SW khởi động. Trạng thái hiển thị đọc thẳng `status`.

**Sửa (không xin quyền `alarms`):**
- Quét khi SW khởi động, khi mở Side Panel (`GET_TAB_VIEW`/`GET_OVERVIEW`) và khi nhận event (tối đa 1 lần/60 giây).
- Phiên stale kết thúc tại `lastSeenAt`.
- Trạng thái tín hiệu được tính khi đọc: `ACTIVE`/`UNKNOWN`/`STALE`/`PAUSED`/`INTERRUPTED`/`COMPLETED`.
- Tạm dừng theo dõi → `endReason: tracking_paused`.

### 2.5 P2 — An toàn khi xoá dữ liệu và outbox (`storageService.js`, `service-worker.js`, `messenger.js`, `content.js`)

**Tái hiện (v0.1.0)**, bằng test mock DOM chạy trên mã v0.1.0:
- Event `PAGE_ENTERED` đang bay đúng lúc xoá → phiên từ trước khi xoá xuất hiện lại (expected 0, actual 1).
- Outbox ghi trước khi xoá, được ghi lại muộn rồi SW khởi động lại → 2 bản ghi cũ được nhập lại (expected 0, actual 2).

**Nguyên nhân gốc:** `chrome.storage.local.clear()` + xoá DB không ngăn được event/outbox đang trên đường đi. Content script không biết dữ liệu đã bị xoá.

**Sửa:**
- `dataEpoch` tăng **trước** khi xoá. Xoá từng khoá thay vì `clear()`, giữ `dataEpoch` và (tuỳ chọn) `settings`.
- Event và outbox mang epoch; SW bỏ mọi thứ có epoch cũ (trong mutex), chẩn đoán đếm `droppedStaleEpoch`.
- Content script nhận epoch mới → bỏ instance cũ **không** phát `PAGE_LEFT`, bắt đầu phiên mới `after_clear` nếu vẫn đang theo dõi.
- **Không khôi phục** dữ liệu đã xoá.

### 2.7 P1 — Side Panel: chuyển tab không ẩn nội dung tab cũ (`sidepanel.css`, `sidepanel.js`)

**Phát hiện:** khi người dùng kiểm thử v0.1.0 trên Chrome thực tế. Chuyển giữa Hiện tại / Kho kiến thức / Dữ liệu / Cài đặt thì thanh tab đổi trạng thái active nhưng nội dung tab cũ vẫn hiển thị.

**Nguyên nhân gốc:** người dùng đã xác định và tôi kiểm lại đúng. `.view { display: grid; gap: 10px; }` ghi đè `display:none` mặc định của thuộc tính `hidden`. Logic `v.hidden = …` trong JS chạy đúng nhưng không có tác dụng hiển thị.

**Tái hiện:**
- E2E mới chạy trên mã cũ: 8/8 tổ hợp chế độ màu × chiều rộng fail, section ẩn có computed `display: grid`.
- Ảnh E2E bàn giao trước đó cũng chứa lỗi (`docs/screenshots/tabs/before-fix-settings-light.png`).
- **Tôi đã không phát hiện lỗi này ở các lần nghiệm thu trước**, vì E2E cũ không kiểm trạng thái hiển thị thực tế.

**Sửa:**
- `sidepanel.css`: thêm `[hidden] { display: none !important; }`.
- `sidepanel.js`:
  - thêm `applyView()` làm nơi duy nhất đặt active / `aria-selected` / `hidden` theo `S.view`;
  - gọi đồng bộ khi bấm tab (phản hồi ngay) và ở đầu mọi `render()`, nên làm mới nền (STATE_CHANGED, đổi tab Chrome, chu kỳ 15 giây) không thể làm hiện lại tab đã ẩn.
- **Lỗi phụ lộ ra sau khi sửa CSS:** Kho kiến thức chỉ được tải khi panel mở sẵn ở tab đó, nên chuyển sang tab này thấy danh sách rỗng tới 15 giây. Nay danh sách được tải lại khi chuyển tab. Đối chứng: CSS mới + JS cũ → 8/8 tổ hợp fail.
- Giữ nguyên: nội dung, bố cục, chức năng từng tab, bản nháp ghi chú (`noteDrafts`), hành vi bàn phím của thanh tab.

**Phạm vi nội dung từng tab:**
- Hiện tại: phiên học hiện tại / Exam Mode / Review Mode và thẻ "Hôm nay".
  Thẻ "Phiên gần đây" (lịch sử) đã chuyển sang tab Dữ liệu theo yêu cầu của người dùng; nội dung thẻ không đổi.
- Kho kiến thức: quản lý kiến thức.
- Dữ liệu: số liệu lưu trữ, xuất/nhập JSON, "Phiên gần đây", lịch sử phiên + cờ thử nghiệm, xoá dữ liệu.
- Cài đặt: các tuỳ chọn cấu hình và chẩn đoán.
- Thẻ đồng ý (consent) nằm ngoài 4 tab và hiện ở đầu panel cho tới khi người dùng đồng ý, như trước.

**Kiểm chứng:** `tests/e2e/sidepanelTabs.e2e.test.js`, 10/10 đạt. Đo computed display/visibility, kích thước, chữ được render và `elementFromPoint` của cả 4 tab, ở Light + Dark × 320/360/400/600 px; kèm làm mới nền và giữ dữ liệu. Chi tiết ở `TEST_REPORT.md` mục 0.3.

### 2.6 UI/UX — Hover riêng từng nút điều khiển Floating LAC Mascot (`mascotHost.js`, chỉ CSS)

**Trước:** hai nút (– thu gọn/mở rộng, × ẩn) bị `display:none`. Chúng chỉ hiện cùng lúc khi hover hoặc focus **toàn bộ** mascot (`.wrap:hover .tools`, `.wrap:focus-within .tools`), tức là hover nhóm.

**Sau:**
- Nhóm nút luôn hiển thị. Mỗi nút có `opacity: .15; transition: opacity 200ms ease-in-out`.
- Chỉ `.tools button:hover` và `.tools button:focus-visible` của **chính nút đó** mới lên `opacity: 1`.
- Không còn selector hover/focus của phần tử cha. Hover thân mascot không làm nút nào sáng.
- Giữ nguyên: vị trí, kích thước 20×20, màu (sáng/tối), viền focus, chức năng, SVG/hoạt ảnh mascot. Không đổi JS.

**Kiểm chứng:** `tests/e2e/mascotControls.e2e.test.js`, 2/2 đạt, chi tiết ở `TEST_REPORT.md` mục 0.3.

**Lưu ý:**
- Nút "thu nhỏ" và "mở rộng" là **cùng một nút** (–) dạng bật/tắt, như thiết kế hiện có. Tôi không thêm nút mới để giữ nguyên chức năng.
- Khi mascot ở dạng mờ (ghost, opacity 0.38 cho cả mascot — thiết kế cũ, giữ nguyên), độ mờ nhìn thấy của nút = 0.15 × 0.38. Hover vào mascot ghost làm cả mascot rõ lên (thiết kế cũ), nhưng opacity riêng của mỗi nút vẫn 0.15.
- Trên màn hình cảm ứng không có hover: nút giữ 0.15 nhưng vẫn bấm được.
- Hành vi có sẵn, không đổi: trong Exam Mode với cài đặt mặc định "luôn thu gọn", nút – không mở rộng được mascot.

## 3. Phân loại theo mức xác minh

### 3.1 Lỗi đã tái hiện (trên mã v0.1.0, bằng test hoặc script)

| Lỗi | Cách tái hiện | Kết quả v0.1.0 |
|---|---|---|
| Ghép kết quả khi intent đã huỷ | `resultMatching.test.js`, script `repro.js` | phiên COMPLETED, confidence medium |
| Import không kiểm tra lược đồ | `importValidation.test.js`, `repro.js` | `validateBundle` = true, `TypeError` khi import |
| Cộng trùng thời gian | `timeAndLiveness.test.js`, `repro.js` | 2 giờ thay vì 1g30 |
| Phiên ACTIVE mãi sau khi Chrome đóng | `timeAndLiveness.test.js`, `repro.js` | ACTIVE sau 3 giờ |
| Dữ liệu cũ quay lại sau khi xoá | `clearData.test.js` (2/5 test) | actual 1 và actual 2 bản ghi cũ |
| Side Panel hiển thị chồng nội dung cả 4 tab | `sidepanelTabs.e2e.test.js` trên CSS/JS cũ; ảnh `before-fix-settings-light.png` | 8/8 tổ hợp: section ẩn có `display: grid` |
| Kho kiến thức rỗng sau khi chuyển tab (lộ ra sau khi sửa CSS) | `sidepanelTabs.e2e.test.js` với CSS mới + JS cũ | 8/8 tổ hợp không hiện mục đã lưu |
| `manual_entry` thiếu trong lược đồ (phát hiện thêm) | `importValidation.test.js` với seed phong phú | bản xuất có kết quả nhập tay không hợp lệ theo `DATA_SCHEMA.json` của chính LAC |

Ghi chú trung thực: trong `clearData.test.js`, 3/5 test fail trên v0.1.0 chỉ vì v0.1.0 chưa có trường/API mới (`dropped`, `dataEpoch`, `sweepState`). Chúng không được tính là bằng chứng tái hiện.

### 3.2 Lỗi đã sửa

Tất cả các mục ở 3.1. Mỗi mục có test đạt trên v0.1.1 (mục 5).

### 3.3 Rủi ro chưa tái hiện (đã phòng ngừa, chưa thấy xảy ra)

| Rủi ro | Biện pháp |
|---|---|
| Race tab kết quả / tab đề (kết quả tới trước `SUBMIT_NAVIGATION`) | Quy tắc `dialog_open` + tab + referrer, đối soát muộn 10 phút. Mới mô phỏng bằng giữ/thả tin nhắn trong harness |
| STUDY4 cấp resultId không tăng dần | Nếu sai, chỉ làm giảm tự ghép (không ghép nhầm). Người dùng xác nhận tay |
| Content script bản cũ chưa tải lại trang sau khi cập nhật | Event không có epoch bị bỏ sau lần xoá đầu tiên |
| File import cực lớn hoặc lồng rất sâu | Giới hạn 10 MB + độ sâu 12 trước khi xử lý |
| Tab bị Chrome đóng băng / giãn hẹn giờ lâu | Hiển thị `UNKNOWN`/`STALE`, tự nối lại bằng `SESSION_RESUMED` |

### 3.4 Tính năng chưa kiểm thử thực tế (chỉ chạy trên mock)

- **Toàn bộ extension trên STUDY4 thật**: nhận diện trang, selector, nộp bài, trang kết quả Full Test, layout toeic-v2 sau khi bắt đầu.
- Tự nộp khi hết giờ của STUDY4.
- `chrome.sidePanel.open()` thật khi bấm mascot (headless không có side panel, E2E mở side panel dạng tab).
- Thẻ xác nhận liên kết và thẻ "Hôm nay" mới trên màn hình người dùng thật (đã chụp ảnh trên mock).
- Các tính năng thu thập chưa xác nhận quyền **vẫn TẮT mặc định**. AI/backend **không bật** (`LocalOnlyAdapter`).

## 4. Baseline lock — ENGLISH OS V3.6

File `english-os-v3.6-animated-lac.html` không bị sửa, ghi đè hay xoá.

| Thời điểm | SHA-256 | Khớp |
|---|---|---|
| Trước khi bắt đầu Phase 2.1 | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` | ✅ |
| Sau khi sửa code, trước khi chạy test | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` | ✅ |
| Sau khi chạy toàn bộ test và đóng gói | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` | ✅ |

Ngoài ra test `securityStatic` (unit) tự kiểm SHA-256 này mỗi lần chạy.

## 5. Kết quả kiểm thử (lần chạy cuối, 16/12/2026)

| Bộ | Lệnh | Kết quả | Thời gian |
|---|---|---|---:|
| Unit | `npm run test:unit` | **112/112 đạt** (78 cũ + 33 mới + 1 test tách ra từ test baseline cũ) | ~2,0 giây |
| Mock DOM | `npm run test:dom` | **20/20 đạt** (15 cũ + 5 mới) | ~18 giây |
| E2E (Chromium thật, trang mock) | `npm run test:e2e` | **26/26 đạt** (10 cũ + 4 hardening + 2 nút mascot + 10 chuyển tab Side Panel) | ~87 giây |
| STUDY4 thật | — | **Chưa thực hiện** | — |

Đối chứng cùng bộ test mới trên hai phiên bản:

| Bộ test mới | v0.1.0 | v0.1.1 |
|---|---|---|
| `resultMatching` (11) | 2 đạt / 9 fail | 11/11 |
| `importValidation` (12) | 2 đạt / 10 fail | 12/12 |
| `timeAndLiveness` (10) | 1 đạt / 9 fail | 10/10 |
| `clearData` (5) | 0 đạt / 5 fail (2 do hành vi, 3 do thiếu API mới) | 5/5 |

Danh sách kết quả **từng test** (tên test và trạng thái) nằm trong `TEST_REPORT.md` mục 0.3 và mục 2. Toàn bộ test cũ vẫn đạt. 5 test cũ được cập nhật theo giao diện mới, không nới lỏng kiểm tra (`TEST_REPORT.md` mục 0.4).

## 6. Bàn giao để chạy lại test

`lac-copilot-v0.1.1-source.zip` chứa:
- `package.json`, `package-lock.json`, `.nvmrc` (Node 22);
- toàn bộ `extension/`, `tests/` (unit, dom, e2e, helpers);
- fixtures + fixture generator (`tests/fixtures/generate.js`, `generate-sample-import.js`);
- `tools/` (build schema, đóng gói…), `DATA_SCHEMA.json`;
- `TESTING.md` (cài đặt, chạy từng bộ test, biến môi trường Playwright) và các tài liệu.

Không có `node_modules`. Dependencies cài từ npm registry bằng `npm ci`, không tải thư viện từ CDN lúc chạy.

**Kiểm tra gói:** đã giải nén `source.zip` vào một thư mục trống, chạy `npm ci` rồi `npm test`. Kết quả ghi ở mục 9.
File baseline `english-os-v3.6-animated-lac.html` không nằm trong gói (nằm ở gốc repo). Để chạy test SHA-256 baseline từ gói, đặt `LAC_BASELINE_FILE`.

## 7. Danh sách file thay đổi (so với v0.1.0, commit `b14868e`)

**Extension — sửa**
- `extension/manifest.json` — version 0.1.1; quyền không đổi.
- `extension/src/shared/constants.js` — `EXTENSION_VERSION` 0.1.1, `SCHEMA_VERSION` 1.1.0, `Msg.CONFIRM_RESULT_LINK`.
- `extension/src/shared/timeAccumulator.js` — khoảng thời gian, `union`/`total`/`withoutIntervals`.
- `extension/src/background/sessionTracker.js` — `matchResult` mới, `_confirmSubmission`, `_lateReconcile`, `confirmResultLink`, `cleanTime`, `liveness`, `_interrupt` dùng `lastSeenAt`.
- `extension/src/background/views.js` — `learningTime` không trùng lặp, liveness, `pendingLink`.
- `extension/src/background/service-worker.js` — epoch, `maybeSweep`, IMPORT dạng text, `CONFIRM_RESULT_LINK`.
- `extension/src/background/storageService.js` — `getEpoch`, `clearAll` theo epoch.
- `extension/src/background/jsonExport.js` — kiểm tra import đầy đủ, `ImportError`, `importText`.
- `extension/src/background/diagnostics.js` — `droppedStaleEpoch`.
- `extension/src/content/messenger.js` — epoch trong event/outbox, `resetForEpoch`.
- `extension/src/content/content.js` — `onDataCleared`, `after_clear`.
- `extension/src/content/mascotHost.js` — `data-lac-copilot` lấy theo hằng số phiên bản; CSS hover riêng từng nút điều khiển (2.6).
- `extension/src/sidepanel/sidepanel.css` — `[hidden] { display: none !important; }` (2.7).
- `extension/src/sidepanel/sidepanel.js` — `applyView()` + tải lại Kho kiến thức khi chuyển tab + chuyển "Phiên gần đây" sang tab Dữ liệu (2.7); thẻ xác nhận liên kết, liveness, "Hôm nay" không trùng lặp, lỗi import.

**Extension — mới**
- `extension/src/shared/schemaValidator.js`
- `extension/src/shared/dataSchema.js` — sinh tự động từ `tools/build-schema.js`.

**Lược đồ và công cụ**
- `DATA_SCHEMA.json` (1.1.0 strict).
- `tools/build-schema.js`.
- `tools/package.js`.
- `package.json` (0.1.1, thêm `playwright` 1.63.0 vào devDependencies, `test:fast`).
- `package-lock.json`.
- `.nvmrc` (mới).

**Test**
- Mới: `tests/unit/resultMatching.test.js`, `tests/unit/importValidation.test.js`, `tests/unit/timeAndLiveness.test.js`, `tests/dom/clearData.test.js`, `tests/e2e/hardening.e2e.test.js`, `tests/e2e/mascotControls.e2e.test.js`, `tests/e2e/sidepanelTabs.e2e.test.js`, `tests/fixtures/legacy-v0.1.0-export.json`.
- Sửa: `tests/helpers/harness.js` (`holdEvents`/`releaseEvents`, TextEncoder), `tests/helpers/env.js`, `tests/unit/securityStatic.test.js`, `tests/unit/queueSyncExport.test.js`, `tests/dom/contentPipeline.test.js`, `tests/e2e/extension.e2e.test.js`, `tests/fixtures/generate-sample-import.js`, `tests/fixtures/sample-import-39997781.json`.

**Tài liệu**
- Mới: `ACCEPTANCE_FIX_REPORT.md`, `TESTING.md`.
- Sửa: `CHANGELOG.md`, `README.md`, `INSTALL_GUIDE.md`, `ARCHITECTURE.md`, `KNOWN_LIMITATIONS.md`, `TEST_REPORT.md`.
- Ảnh: `docs/screenshots/*.png` (chụp lại), thêm `sidepanel-link-confirm-light.png`, `mascot-controls-hover.png`, `mascot-controls-idle.png`, thư mục `docs/screenshots/tabs/` (16 ảnh 4 tab × Light/Dark × 320/600 px + `before-fix-settings-light.png`).

**Không đổi:** `english-os-v3.6-animated-lac.html`, `selectors.json`, DOM Probe, mascot, quyền extension.

## 8. Lỗi / giới hạn còn tồn tại

Chi tiết trong `KNOWN_LIMITATIONS.md`. Các điểm chính:

1. Chưa kiểm thử trên STUDY4 thật. Selector và luồng nộp bài mới xác minh trên mock.
2. Tự nộp khi hết giờ cần người dùng xác nhận; giả định resultId tăng dần chưa xác minh.
3. Quét mất tín hiệu chỉ chạy khi có hoạt động của LAC (không dùng `alarms`). Ngưỡng 90 giây / 5 phút chưa hiệu chỉnh bằng dữ liệu thật.
4. Thời gian không trùng lặp là cận trên khi vượt 200 khoảng; dữ liệu v0.1.0 không tính được trùng lặp.
5. Import strict: file chỉnh tay có trường lạ bị từ chối toàn bộ; giới hạn 10 MB.
6. Sau khi xoá dữ liệu, trang STUDY4 đang mở bắt đầu phiên mới `after_clear`.
7. E2E chạy headless, side panel mở dạng tab.

## 9. Phiên bản, commit và kiểm tra gói

- Nhánh: `claude/zen-darwin-ww7sa7`.
- PR: khanh3m/english-os#1, **không tự merge vào `main`**.
- Commit 1 — mã nguồn + tài liệu v0.1.1: `26461949eeeb060aa1ef2c60960ce93fd992e8ae` (`2646194`).
- Commit 2 — `ba7c04f08c265633e3f635b1309617a71194193f` (`ba7c04f`): tách test baseline để chạy được từ gói source,
  thêm hướng dẫn `LAC_BASELINE_FILE` vào `TESTING.md`, điền kết quả kiểm tra gói, thêm 2 gói zip vào `release/`.
- Commit 3 — `bcdd11b929e64a2ea2734800bcdf14fa5efe7ece` (`bcdd11b`): UI/UX hover riêng từng nút điều khiển mascot (mục 2.6),
  test `mascotControls.e2e`, cập nhật tài liệu, đóng gói lại 2 gói zip.
- Commit 4 — `db77a7c`: sửa lỗi P1 chuyển tab Side Panel (mục 2.7),
  test `sidepanelTabs.e2e`, ảnh chụp, cập nhật tài liệu, đóng gói lại 2 gói zip (`db77a7c`).
- Commit 5 — commit cuối của nhánh (hash xem `git log` hoặc tin nhắn bàn giao): chuyển thẻ "Phiên gần đây" sang tab Dữ liệu,
  cập nhật test và tài liệu, đóng gói lại 2 gói zip.
- Gói phát hành (`release/`): `lac-copilot-v0.1.1-install.zip`, `lac-copilot-v0.1.1-source.zip`.

**Kiểm tra gói (đã chạy thật, 16/12/2026):**

| Kiểm tra | Kết quả |
|---|---|
| Giải nén `source.zip` (bản cuối, có sửa lỗi chuyển tab Side Panel và chuyển "Phiên gần đây" sang tab Dữ liệu) vào thư mục trống, không có `node_modules` | ✅ 119 file |
| `npm ci` (theo `package-lock.json`, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, dùng Chromium đã cài sẵn) | ✅ 0 lỗ hổng được báo |
| `npm test` trong thư mục giải nén, có `LAC_BASELINE_FILE` | ✅ unit 112/112 · mock DOM 20/20 · E2E 26/26 (~1 phút 47 giây) |
| Lần kiểm tra đầu tiên (trước khi tách test) | ❌ 110/111 unit: test baseline fail `ENOENT` vì gói không chứa file V3.6 → đã sửa (xem `TEST_REPORT.md` mục 0.4) |
| Không có `LAC_BASELINE_FILE` | Test SHA-256 file baseline báo **skipped** kèm lý do; các test khác đạt |
| `install.zip`: `manifest.json` | ✅ `version` 0.1.1, `permissions` chỉ `storage`, `sidePanel` |

Tải trình duyệt cho E2E trên máy khác: `npx playwright install chromium` (xem `TESTING.md`).
