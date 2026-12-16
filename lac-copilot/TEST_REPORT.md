# LAC AI Copilot v0.2.0 — Báo cáo kiểm thử

Ngày chạy: 16/12/2026 · Node v22.23.5 · Playwright 1.63.0 · Chromium 158.0.8127.88 headless (bản cài sẵn) · Linux, 4 vCPU.
Phạm vi: Phase 3 — tích hợp & QA. Số liệu là **kết quả chạy thật** của `npm test` trên nhánh `feature/phase3-integration`.

## Kết luận ngắn

| Mức | Loại kiểm thử | Môi trường | Số test | Đạt | Lỗi | Bỏ qua | Thời gian |
|---|---|---|---:|---:|---:|---:|---:|
| A | **Unit** | Node `node:test` + fake-indexeddb + jsdom + Ajv | 143 (112 cũ + 31 mới) | **143** | 0 | 0 | ~2,0 s |
| A | **Mock DOM** | Content scripts thật trong JSDOM + service worker thật trong `vm` + mock fixtures | 27 (20 cũ + 7 mới) | **27** | 0 | 0 | ~17,8 s |
| B | **E2E** | Chromium thật + extension thật (Load unpacked) + trang STUDY4 **giả lập** (`ctx.route`) | 36 (26 cũ + 10 mới) | **36** | 0 | 0 | ~176 s |
| C | **STUDY4 thật** | Chrome người dùng, tài khoản thật | 0 | — | — | — | **CHƯA THỰC HIỆN** |
| | **Tổng tự động** | | **206** | **206** | **0** | **0** | |

> ⚠️ **Mức A và B không phải là kiểm thử trên STUDY4 thật.** Trong E2E, Chromium chạy với `--host-resolver-rules=MAP * ~NOTFOUND`
> và `--proxy-server=direct://`; study4.com không truy cập được (mạng môi trường phát triển cũng chặn). Không tạo lượt luyện đề nào
> trên tài khoản thật. Mức C: `REAL_WORLD_TEST_CHECKLIST.md` (người dùng thực hiện).

Không có test nào bị xoá, tắt hay đánh dấu bỏ qua. Test `baseline ENGLISH OS V3.6 không bị chỉnh sửa` **đã chạy và đạt**
(SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`, kiểm trước và sau Phase 3).

Chạy lại:

```bash
npm ci
```

```bash
npm test
```

## 1. Test mới của Phase 3

| File | Mức | Số test | Nội dung |
|---|---|---:|---|
| `tests/unit/compatibility.test.js` | A | 13 | Đủ trường đầu ra; ánh xạ pageState; TOEIC mặc định SUPPORTED; nhãn loại đề; IELTS UNVERIFIED không áp cấu trúc/điểm TOEIC; đề không rõ loại LIMITED; loại khác / tiêu đề mơ hồ → UNKNOWN; toeic-v2 chỉ URL → UNKNOWN; DOM chưa có → UNKNOWN; selector đổi tên → tắt đúng khả năng (graceful degradation); route lạ; `summary()`/`can()`; phân loại phiên cũ |
| `tests/unit/migrations.test.js` | A | 7 | v0.1.0 → v0.2.0 chỉ bổ sung; v0.1.1 → v0.2.0 + idempotent; **bị ngắt giữa chừng → chạy tiếp từ con trỏ**; lỗi giữa lô → all-or-nothing + `lastError`; **IndexedDB không mở được → không ném, không xoá**; summary không chứa dữ liệu người dùng; `Db.write` nguyên tử |
| `tests/unit/phase3Regression.test.js` | A | 11 | Nhiều bài cùng testId ở 2 tab; kết quả ở tab khác; **trình duyệt ngắt khi đang nộp**; reload trang kết quả; chỉ bấm nộp → SUBMIT_PENDING; testData chỉ 39997781; không suy ra điểm quy đổi; Kho kiến thức: 5 danh mục, chống trùng, tiêu đề, lưu bền / xoá thật |
| `tests/dom/compatibilityPipeline.test.js` | A | 7 | TOEIC lưu compat; IELTS chỉ đo thời gian; IELTS kết quả không đọc số liệu; DOM đến muộn → nhận diện lại; DOM không bao giờ có → dừng sau 5 lần; điều hướng mềm; router chỉ cho tab gửi 5 lệnh + giới hạn 64 KB + `VALIDATE_DATA` |
| `tests/e2e/mascotPlacement.e2e.test.js` | B | 4 | Mascot không đè vùng cứng/mềm ở 4 loại trang × 6 độ rộng (thiếu chỗ → thu nhỏ / nép mép / tạm ẩn); né dropdown; `prefers-reduced-motion`; **bấm mascot mở Side Panel gốc** (Chromium headless) + lỗi mở → bong bóng hướng dẫn |
| `tests/e2e/sidepanelTabs.e2e.test.js` | B | +4 | Mở rộng từ 4 lên **6 độ rộng** (280/320/360/400/480/600) × sáng/tối; thêm kiểm tra cắt chữ / tràn ngang |
| `tests/e2e/updateCompat.e2e.test.js` | B | 2 | Cài **bản v0.1.0 / v0.1.1 thật** (dựng từ lịch sử git), tạo dữ liệu, đóng Chrome, **chép đè bản v0.2.0 vào cùng thư mục**, mô phỏng "Tải lại" → cùng ID, dữ liệu còn đủ, migration chạy, dữ liệu hợp lệ theo lược đồ |

## 2. Đối chiếu yêu cầu Phase 3 §10 (toàn vẹn dữ liệu)

| Kịch bản | Bằng chứng | Mức |
|---|---|---|
| Đóng trình duyệt / SW bị dừng | `timeAndLiveness` (Chrome đóng đột ngột), `extension.e2e` (SW dừng giữa chừng), `phase3Regression` (ngắt khi nộp) | A, B |
| Khởi động lại / tải lại extension | `updateCompat.e2e` (đóng Chrome + xoá cache SW), `sessionTracker` (SW khởi động lại) | A, B |
| Cập nhật v0.1.0 → v0.1.1 | Phụ lục §0 (Phase 2.1, `importValidation` + legacy export) | A |
| Cập nhật v0.1.0/v0.1.1 → v0.2.0 | `updateCompat.e2e` ×2, `migrations` | A, B |
| Lỗi khởi tạo storage | `migrations` (IndexedDB không mở được) | A |
| Trùng lặp / lệch thứ tự / payload hỏng | `sessionTracker`, `importValidation`, `queueSyncExport` | A |
| Giao dịch dở dang | `migrations` (lỗi giữa lô), `Db.write` nguyên tử, `importValidation` (nhập nguyên tử) | A |
| Nhiều content script đồng thời | `sessionTracker` (nhiều tab), `hardening.e2e` (hai tab), `phase3Regression` (cùng testId 2 tab) | A, B |
| Xoá khi đang có event chờ | `clearData` (5 test), `hardening.e2e` | A, B |
| Migration thành công / bị ngắt / phục hồi | `migrations` (7) | A |

Không có kịch bản nào được giải quyết bằng cách xoá hay reset dữ liệu người dùng.

## 3. Lỗi phát hiện trong Phase 3

| Mức | Lỗi | Trạng thái |
|---|---|---|
| P1 | Content script gọi được lệnh dành cho side panel (xuất, xoá, tổng quan…) | Đã sửa + test router |
| P1 | `Db.write` không nguyên tử khi thao tác lỗi nằm giữa danh sách | Đã sửa + test |
| P1 (tài liệu) | INSTALL_GUIDE hướng dẫn "Load unpacked thư mục mới" khi cập nhật → ID mới, dữ liệu trông như mất | Đã sửa INSTALL_GUIDE + checklist |
| P2 | Mascot "ghost" mờ vẫn đè nội dung ở màn hình hẹp; đè vùng mềm ở trang chữa đề ≤ 966 px | Đã sửa (thu nhỏ → tạm ẩn) + test |
| P2 | Trang IELTS / layout lạ bị xử lý như TOEIC (đếm câu, đọc kết quả) | Đã sửa (Compatibility Engine) + test |
| P3 | Lần đo hiệu năng đầu dùng phiên CDP mới mỗi lần → thời gian script ≈ 0 (sai cách đo) | Đã sửa công cụ, đo lại |
| P3 | Listener tăng ngay sau tạm dừng theo dõi (đo không ép GC) | Mở — chưa phân tích (`PERFORMANCE_REPORT.md` §2) |

## 4. Giới hạn của bộ kiểm thử

- Trang STUDY4 là mock dựng từ khảo sát Phase 1; biến thể IELTS là **mock suy luận** (chưa có DOM IELTS thật).
- "Tải lại extension" được mô phỏng bằng cách xoá bộ nhớ đệm service worker của hồ sơ, vì `chrome.runtime.reload()` /
  `developerPrivate.reload` trong Chromium kiểm thử làm extension bị tắt (`unsupportedDeveloperExtension`).
- Side Panel ở các độ rộng được kiểm bằng `sidepanel.html` mở trong tab có kích thước tương ứng, không phải khung Side Panel thật.
- Chạy từ gói source (không có `.git`), 2 test `updateCompat.e2e` **bị bỏ qua** — bỏ qua không tính là đạt.
- Hiệu năng: một lần đo, mock, headless (`PERFORMANCE_REPORT.md`).

## 5. Ảnh chụp

`docs/screenshots/` — **mock, mức B** (xem `docs/screenshots/README.md`): 48 ảnh 4 tab × 6 độ rộng × sáng/tối, cùng ảnh mascot / màn hình chính.

---

# Phụ lục — Báo cáo kiểm thử v0.1.1 (Phase 2.1, giữ nguyên để đối chiếu)

Ngày chạy: 16/12/2026 · Node v22.23.5 · Playwright 1.63.0 · Chromium (bản cài sẵn `/opt/pw-browsers/chromium-1243`, headless) · Linux.
Phạm vi: Phase 2.1 — hardening & regression. Toàn bộ số liệu dưới đây là **kết quả chạy thật** của các lệnh ghi trong `TESTING.md`
trên mã nguồn trong gói `lac-copilot-v0.1.1-source.zip`. Có thể chạy lại để đối chiếu.

### Kết luận ngắn

| Loại kiểm thử | Môi trường | Số test | Kết quả | Thời gian |
|---|---|---:|---|---:|
| **Unit test** | Node `node:test` + fake-indexeddb + jsdom + Ajv (đối chiếu) | 112 (78 cũ + 33 mới + 1 tách từ test baseline) | **112/112 đạt** | ~2,0 giây |
| **Mock DOM test** | Content scripts thật trong JSDOM + service worker thật trong `vm` (chrome API giả) + mock fixtures | 20 (15 cũ + 5 mới) | **20/20 đạt** | ~18 giây |
| **E2E (mock)** | Chromium thật, extension thật (Load unpacked), trang STUDY4 **giả lập** qua `ctx.route` | 26 (10 cũ + 16 mới) | **26/26 đạt** | ~87 giây |
| **Kiểm thử trên STUDY4 thật** | — | 0 | **CHƯA THỰC HIỆN** | — |

> ⚠️ **Chưa kiểm thử trên STUDY4 thật.** Mọi trang STUDY4 trong báo cáo này là **mock fixtures** dựng theo cấu trúc DOM ghi trong `STUDY4_DOM_REPORT.md` (Phase 1). Nội dung là giả.
> Trong E2E, Chromium được chạy với `--host-resolver-rules=MAP * ~NOTFOUND` và `--proxy-server=direct://`, nên không thể truy cập study4.com thật. Không có lượt luyện đề nào được tạo trên tài khoản thật.

Chạy lại toàn bộ (chi tiết trong `TESTING.md`):

```bash
npm ci
```

```bash
npm test
```

### 0. Kiểm thử mới của Phase 2.1

#### 0.1 File test

| File | Loại | Số test | Nội dung |
|---|---|---:|---|
| `tests/unit/resultMatching.test.js` | Unit | 11 | P1 ghép nhầm kết quả: intent canceled/unresolved/hết hạn, không có intent, nghi tự nộp khi hết giờ, rào chắn resultId cũ, race dialog/navigation + đối soát muộn, xác nhận thủ công |
| `tests/unit/importValidation.test.js` | Unit | 12 | P1 kiểm tra file import: JSON hỏng, > 10 MB, sai kiểu/enum/UUID/timestamp, khoá lạ và khoá nhạy cảm, lồng sâu, id trùng, event mồ côi, nhập nguyên tử, bản xuất v0.1.0, đối chiếu Ajv 400 biến thể |
| `tests/unit/timeAndLiveness.test.js` | Unit | 10 | P2 cộng trùng thời gian (khoảng, hợp, dữ liệu legacy) và P2 phiên mất tín hiệu (liveness, sweep, endedAt) |
| `tests/dom/clearData.test.js` | Mock DOM | 5 | P2 xoá dữ liệu và outbox: event đang bay, PAGE_ENTERED đang bay, outbox ghi muộn + SW khởi động lại, settings/epoch, quét stale khi mở Side Panel |
| `tests/e2e/hardening.e2e.test.js` | E2E | 4 | Các bản sửa P1/P2 trong Chrome thật với extension thật |
| `tests/e2e/mascotControls.e2e.test.js` | E2E | 2 | UI/UX: hover/focus-visible riêng từng nút điều khiển mascot; chức năng nút giữ nguyên |
| `tests/e2e/sidepanelTabs.e2e.test.js` | E2E | 10 | P1 chuyển tab Side Panel: computed display/visibility thực tế của cả 4 tab, Light + Dark × 320/360/400/600 px, làm mới nền, giữ dữ liệu |

#### 0.2 Đối chứng trước / sau (cùng một bộ test chạy trên mã v0.1.0 và v0.1.1)

Mã v0.1.0 lấy từ commit `b14868e`. Test mới được chép sang bản v0.1.0 và chạy nguyên trạng.

| Bộ test | v0.1.0 | v0.1.1 | Ghi chú về nguyên nhân fail trên v0.1.0 |
|---|---|---|---|
| `resultMatching` | 2 đạt / 9 fail | 11/11 | Fail do **hành vi**: phiên bị COMPLETED khi intent đã huỷ, kết quả cũ được ghép… |
| `importValidation` | 2 đạt / 10 fail | 12/12 | Fail do **hành vi**: `sessions:"x"` được chấp nhận rồi ném TypeError; khoá nhạy cảm được nhập… |
| `timeAndLiveness` | 1 đạt / 9 fail | 10/10 | Phần lớn do **hành vi** (cộng trùng 2 giờ, phiên ACTIVE 3 giờ sau khi Chrome đóng); một số do thiếu API mới (`liveness`, `union`) |
| `clearData` | 0 đạt / 5 fail | 5/5 | 2 test fail do **hành vi** (dữ liệu trước khi xoá xuất hiện lại: expected 0, actual 1 và expected 0, actual 2). 3 test fail vì v0.1.0 chưa có trường/API mới (`dropped`, `dataEpoch`, `sweepState`) — không tính là bằng chứng tái hiện |

Script tái hiện độc lập (không qua bộ test) cũng cho cùng kết luận: trên v0.1.0, `matchResult` với intent đã huỷ trả confidence `medium` và phiên thành COMPLETED; `validateBundle({sessions:"x"})` = true; hai tab chồng 30 phút cộng thành 2 giờ; phiên vẫn ACTIVE sau 3 giờ không tín hiệu.

#### 0.3 Kết quả từng test mới (lần chạy cuối)

**Unit — resultMatching (11/11 đạt)**
- ✔ P1 tái hiện: phiên ACTIVE + intent CANCELED + resultId cũ chưa biết, cùng tab/testId, navigate → KHÔNG COMPLETED
- ✔ matchResult trực tiếp: canceled + same_tab → decision candidate, confidence low (không phải medium)
- ✔ chỉ cùng tab + cùng testId, không có ý định nộp → ứng viên no_submit_intent, phiên giữ nguyên
- ✔ nghi tự nộp khi hết giờ (chưa xác minh): ghi lý do possible_timeout_autosubmit, KHÔNG tự xác nhận
- ✔ intent UNRESOLVED (reload khi đang chờ nộp) → không là bằng chứng hoàn thành
- ✔ intent NAVIGATED nhưng đã quá 10 phút → ứng viên submit_intent_expired
- ✔ dialog_open + cùng tab + referrer trang đề (race: SUBMIT_NAVIGATION chưa tới) → COMPLETED
- ✔ dialog_open + chỉ cùng tab (không referrer) → chưa đủ; SUBMIT_NAVIGATION đến muộn → đối soát xác nhận
- ✔ rào chắn: resultId nhỏ hơn resultId lớn nhất đã biết → kết quả cũ, không ghép dù có intent navigated
- ✔ người dùng xác nhận liên kết → COMPLETED (user_linked); không cho xác nhận lần 2 / sai đề / phiên đã xong
- ✔ luồng nộp chuẩn (intent → dialog → navigation → kết quả) vẫn là high + không tạo lượt làm bài phụ

**Unit — importValidation (12/12 đạt)**
- ✔ bản xuất v0.1.1 (dữ liệu phong phú) hợp lệ theo cả validator nhúng và Ajv; nhập thành công
- ✔ P1 tái hiện: data.sessions là chuỗi → bị từ chối (schema_invalid), không ném TypeError, DB giữ nguyên
- ✔ JSON hỏng / không phải object / sai định dạng / sai phiên bản lớn
- ✔ file quá lớn (> 10 MB) bị từ chối TRƯỚC khi parse
- ✔ sai kiểu / thiếu trường bắt buộc / UUID sai / timestamp sai / enum sai / vượt giới hạn số
- ✔ thuộc tính ngoài lược đồ và khoá nhạy cảm bị từ chối (không nhập dữ liệu không được phép)
- ✔ payload lồng quá sâu (> 12 cấp) bị từ chối
- ✔ khoá trùng trong cùng một file → duplicate_id; event không thuộc phiên nào → orphan_event
- ✔ nhập lại nhiều lần không nhân bản dữ liệu; globalSeq vẫn duy nhất
- ✔ nhập là NGUYÊN TỬ: lỗi ghi giữa chừng (vi phạm unique index) → huỷ toàn bộ, DB giữ nguyên
- ✔ settings trong file KHÔNG được nhập; bản xuất v0.1.0 (schema 1.0.0) vẫn nhập được
- ✔ validator nhúng và Ajv cho cùng kết luận trên 400 biến thể ngẫu nhiên của bản xuất

**Unit — timeAndLiveness (10/10 đạt)**
- ✔ TimeAccumulator: tổng các khoảng tuyệt đối = estimatedFocusedMs / visibleMs (mô phỏng ngẫu nhiên)
- ✔ TimeAccumulator: vượt maxIntervals → gộp khe nhỏ nhất, cờ intervalsApproximate, không vượt giới hạn
- ✔ TimeAccumulator.union / total: hợp khoảng chồng lấn, cắt theo ngày
- ✔ P2 tái hiện: hai tab học song song 1 giờ, chồng nhau 30 phút → không trùng lặp = 1g30, tổng từng phiên = 2g
- ✔ dữ liệu cũ (v0.1.0, không có khoảng thời gian) → báo riêng unverifiedLegacy, không suy đoán trùng lặp
- ✔ cleanTime: bỏ khoá lạ, số âm và khoảng hỏng trong snapshot thời gian từ content script
- ✔ P2 tái hiện: Chrome đóng đột ngột, 3 giờ sau sweep → INTERRUPTED stale, endedAt = tín hiệu cuối (không cộng giờ ảo)
- ✔ liveness: ACTIVE ≤ 90s · UNKNOWN (chậm) · STALE · PAUSED · INTERRUPTED · COMPLETED
- ✔ PAGE_LEFT do tạm dừng theo dõi → endReason tracking_paused (PAUSED), không phải rời trang
- ✔ dữ liệu không mất khi SW/Chrome dừng đột ngột: sweep ở lần khởi động sau giữ nguyên thời gian & tiến độ

**Mock DOM — clearData (5/5 đạt)**
- ✔ tin nhắn EVENTS gửi TRƯỚC khi xoá nhưng tới SW SAU khi xoá → bị bỏ (dropped), không tái xuất hiện
- ✔ PAGE_ENTERED đang bay đúng lúc xoá (race enqueue/flush ↔ clearAll) → không tạo lại phiên từ trước khi xoá
- ✔ outbox ghi trước khi xoá (có PAGE_ENTERED) bị ghi lại muộn + SW khởi động lại → không nhập lại dữ liệu cũ
- ✔ xoá dữ liệu: settings giữ nguyên, không phát PAGE_LEFT giả, dataEpoch tăng và content script nhận epoch mới
- ✔ P2 stale: mở Side Panel (GET_OVERVIEW / GET_TAB_VIEW) tự quét phiên mất tín hiệu — không cần quyền alarms

**E2E — hardening (4/4 đạt, Chromium thật + trang mock)**
- ✔ P1: hủy nộp rồi mở kết quả CŨ cùng tab → KHÔNG tự COMPLETED; người dùng xác nhận trong side panel → COMPLETED
- ✔ P1: nhập JSON từ side panel — file hợp lệ được nhập; file sai lược đồ / JSON hỏng bị từ chối, DB không đổi
- ✔ P2: xoá dữ liệu khi trang làm bài đang mở (Chrome thật) → dữ liệu cũ không quay lại, theo dõi tiếp từ thời điểm xoá
- ✔ P2: thời gian học hôm nay không cộng trùng khi mở hai tab cùng lúc (Chrome thật). Số đo lần chạy cuối:
  tổng theo phiên 13 371 ms, không trùng lặp 6 935 ms, phần song song 6 436 ms (13 371 = 6 935 + 6 436).

**E2E — mascotControls (2/2 đạt, Chromium thật + trang mock)**
- ✔ mascot: từng nút điều khiển mờ 0.15, chỉ sáng khi hover/focus-visible CHÍNH nút đó; hover thân mascot không làm nút sáng
- ✔ mascot: chức năng nút thu gọn/mở rộng và nút ẩn giữ nguyên (trang ngoài Exam Mode)

Cách test: mascot nằm trong Shadow DOM `closed`, nên test tìm nút qua CDP (`DOM.getDocument` pierce). Sau đó test **di chuột thật**
(`page.mouse`) và **bấm Tab thật**, rồi đọc opacity đã tính (`CSS.getComputedStyleForNode`). Test không ép trạng thái giả (`forcePseudoState`).
Các điểm đã kiểm:
- mặc định 0.15 / 0.15;
- hover thân mascot vẫn 0.15 / 0.15;
- hover nút thu gọn → 1 / 0.15; hover nút ẩn → 0.15 / 1;
- 60 ms sau khi rời nút, opacity nằm giữa 0.15 và 1 (đang chuyển đổi), sau 350 ms về 0.15;
- `transition` là `opacity 0.2s ease-in-out`; kích thước 20×20, màu nền/chữ giữ nguyên; Tab lần lượt từng nút → chỉ nút có focus-visible = 1, có outline;
- bấm nút thu gọn → 42 px, bấm lại → 68 px; bấm nút ẩn → mascot ẩn.

Đối chứng trên CSS cũ: test thứ nhất fail đúng như mong đợi (nút ẩn hẳn, chỉ hiện khi hover nhóm). Test thứ hai cũng fail trên CSS cũ, nhưng chỉ vì nút bị `display:none` nên không lấy được toạ độ. Đây không phải bằng chứng chức năng cũ hỏng.
Ảnh: `docs/screenshots/mascot-controls-hover.png` (hover nút thu gọn), `mascot-controls-idle.png` (không hover).

**E2E — sidepanelTabs (10/10 đạt, Chromium thật + trang mock)**
- ✔ chuẩn bị dữ liệu: một mục kiến thức + phiên Exam Mode
- ✔ Side Panel light 320px / 360px / 400px / 600px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render) — 4 test
- ✔ Side Panel dark 320px / 360px / 400px / 600px: (như trên) — 4 test
- ✔ làm mới nền (STATE_CHANGED từ trang làm bài) không làm hiện lại tab đã ẩn; dữ liệu đang nhập không mất khi chuyển tab

Ở mỗi tổ hợp chế độ màu × chiều rộng, test đi qua 9 lần chuyển tab: now → knowledge → data → settings → data → knowledge → now → settings → now.
Mỗi lần chuyển, test kiểm:

1. **Ngay trong lệnh click**, trước mọi thao tác bất đồng bộ:
   - thanh tab chỉ có 1 tab active, `aria-selected="true"`;
   - `getComputedStyle(section).display` = `grid` cho tab active, `none` cho 3 tab còn lại;
   - thời gian xử lý đồng bộ < 100 ms.
2. **Sau khi render xong:**
   - tab active có `display:grid`, `visibility:visible`, kích thước > 0;
   - 3 tab khác có `display:none`, chiều cao 0;
   - `innerText` của `<main>` (chỉ gồm chữ được render) chứa dấu hiệu của tab active và **không** chứa dấu hiệu của 3 tab kia
     (Hiện tại: "Exam Mode", "Tiến độ làm bài"; Kho kiến thức: "Kho kiến thức (", mục thử; Dữ liệu: "Dữ liệu trên máy của bạn",
     "Phiên gần đây", "Xoá dữ liệu"; Cài đặt: "Giao diện", "Chẩn đoán");
   - `elementFromPoint` ở vùng nội dung trả về phần tử thuộc tab active;
   - không tràn ngang.

Test làm mới nền:
- tạo sự kiện thật ở trang làm bài; service worker phát `STATE_CHANGED`, side panel tự tải lại (số sự kiện tăng);
- tab Dữ liệu vẫn là tab duy nhất hiển thị;
- Kho kiến thức hiện mục đã lưu ngay khi chuyển tab;
- bản nháp ghi chú chưa lưu ở tab Hiện tại còn nguyên khi quay lại.

**Đối chứng trên mã cũ** (thay `sidepanel.css`/`sidepanel.js` bằng bản trước khi sửa, chạy cùng test):

| Mã | Kết quả |
|---|---|
| CSS cũ + JS cũ | 8/8 tổ hợp fail ngay lúc mở panel: "section knowledge phải display:none (đang ở tab now)", tức computed `display` = `grid`. **Lỗi được tái hiện.** |
| CSS mới + JS cũ | 8/8 tổ hợp fail: tab Kho kiến thức không hiện mục đã lưu sau khi chuyển tab. **Lỗi phụ được tái hiện.** |
| CSS mới + JS mới | 10/10 đạt |
| JS trước khi chuyển "Phiên gần đây" (commit `db77a7c`) | 9/10 fail: tab Hiện tại vẫn hiển thị "Phiên gần đây". Test xác nhận thẻ đã chuyển hẳn sang tab Dữ liệu |

Ảnh chụp:
- `docs/screenshots/tabs/{light,dark}-{320,600}-{now,knowledge,data,settings}.png` (16 ảnh, toàn trang);
- `docs/screenshots/tabs/before-fix-settings-light.png`: ảnh do E2E chụp **trước khi sửa** (commit `bcdd11b`). Tab Cài đặt đang active
  nhưng vẫn hiện "Sẵn sàng đồng hành", "Hôm nay", "Dữ liệu trên máy của bạn"…

**Ghi nhận trung thực:** lỗi này đã có trong các ảnh `sidepanel-*-light.png` bàn giao trước đó (ví dụ ảnh Cài đặt cao 4504 px, nay 2698 px;
ảnh Dữ liệu 2134 px, nay 1800 px). Bộ E2E cũ chỉ kiểm phần tử tồn tại hoặc thuộc tính, không kiểm trạng thái hiển thị thực tế, nên không phát hiện được.

#### 0.4 Regression (test cũ của v0.1.0)

Toàn bộ 78 unit + 15 mock DOM + 10 E2E của v0.1.0 vẫn đạt trên v0.1.1. Thay đổi duy nhất trong test cũ là cập nhật theo giao diện mới, không nới lỏng kiểm tra:

| Test cũ | Thay đổi | Lý do |
|---|---|---|
| `securityStatic` (manifest) | Kiểm tra phiên bản `0.1.1` và `EXTENSION_VERSION` khớp manifest | Nâng phiên bản |
| `extension.e2e` (cài đặt) | Kiểm tra `0.1.1` | Nâng phiên bản |
| `contentPipeline` (xuất/nhập) | IMPORT gửi `text` (chuỗi JSON) thay vì object | SW tự parse để kiểm tra kích thước + lược đồ |
| `queueSyncExport` (testData) | Gỡ cờ bằng `testData:false` thay vì xoá trường | Lược đồ strict yêu cầu trường `testData` |
| `securityStatic` (baseline V3.6) | Tách làm 2: (a) `lacArt.js` ghi đúng SHA-256 baseline — luôn chạy; (b) SHA-256 của file baseline — đọc từ thư mục cha hoặc `LAC_BASELINE_FILE`, **skipped** kèm lý do nếu không có file | Gói source không chứa file baseline (nằm ngoài `lac-copilot/`); trước đây test này fail với ENOENT khi chạy từ gói. Phát hiện khi kiểm tra gói source trong thư mục trống |

### 1. Mock fixtures (`tests/fixtures/`)

Sinh bằng `node tests/fixtures/generate.js`. Đề giả: testId `900001` "Mock TOEIC Test A".

| Fixture | Mô phỏng |
|---|---|
| `exam-practice.html` | Luyện tập Part 1 + Part 5 (6 câu): tab Part, nút TIẾP THEO, lớp `done`/`marked`, đánh dấu câu, nút Khôi phục (gán `checked` bằng JS, không phát `change`, giống STUDY4), hộp xác nhận `<dialog>` Hủy/Nộp bài, đồng hồ |
| `exam-full.html` | Full Test 7 Part (14 câu), một audio chung, `time_limit=120` |
| `exam-full-v2.html` | Layout `toeic-v2` (`#toeic-test-root`) |
| `exam-missing-selectors.html` | Trang làm bài với selector bị đổi tên (giả lập STUDY4 đổi giao diện) |
| `exam-logged-out.html` | URL làm bài khi chưa đăng nhập |
| `result-practice.template.html` | Trang kết quả: 3 đúng / 4 sai / 3 bỏ qua, 30%, 0:05:12, bảng tag, danh sách đáp án |
| `review-practice.template.html` | Trang chữa đề: transcript, giải thích, đáp án đúng, trạng thái câu |
| `test-info.html`, `test-list.html`, `analytics.html`, `login.html`, `error-404.html` | Các trang khác |
| `sample-import-39997781.json` | Mẫu JSON Export (schema 1.1.0) chứa result 39997781 (đã gỡ cờ testData để kiểm tra việc tự gắn lại). Sinh lại bằng `generate-sample-import.js` |
| `legacy-v0.1.0-export.json` | Bản xuất thật do v0.1.0 tạo (schema 1.0.0), dùng để kiểm tra nâng cấp và dữ liệu thời gian legacy |

**Chuỗi canh gác:** câu hỏi, lựa chọn, đáp án, lựa chọn của người dùng, transcript, lời giải, đáp án đúng, csrf token, uid, extra_data và tên hồ sơ đều chứa chuỗi `SECRET_*`. Các test bảo mật khẳng định chuỗi này **không bao giờ** xuất hiện trong IndexedDB, `chrome.storage`, file xuất, chẩn đoán hay kết quả probe.

### 2. Đối chiếu yêu cầu kiểm thử của brief

| Yêu cầu | Unit | Mock DOM | E2E (mock) | Ghi chú |
|---|:-:|:-:|:-:|---|
| Page detection | ✅ | ✅ | ✅ | 9 loại trang, độ tin cậy, evidence |
| Route ambiguity | ✅ | | | REVIEW trước RESULT; URL review + form làm bài → UNKNOWN; analytics/list; exam/testInfo |
| Trang đăng nhập / 404 không thành trang học | ✅ | ✅ | ✅ | |
| Radio change | | ✅ | ✅ | Chỉ lưu qid/số câu/đếm; không lưu giá trị lựa chọn |
| Part change | | ✅ | ✅ | |
| Question marked / unmarked | ✅ | ✅ | ✅ | |
| Submit canceled | ✅ | ✅ | ✅ | Kể cả khi hộp xác nhận mở rồi đóng rất nhanh |
| Submit → result available | ✅ | ✅ | ✅ | `EXAM_SUBMITTED` chỉ khi có trang kết quả mới hợp lệ |
| Mở lại kết quả cũ | ✅ | | ✅ | `RESULT_VIEWED`, không phải bài nộp mới |
| Kết quả qua reload / back-forward | ✅ | | | Không phải bằng chứng nộp bài |
| Reload | ✅ | ✅ | ✅ | Tiếp tục khi cùng tab + cùng examKey |
| Không gộp phiên cùng testId < 30 phút | ✅ | | | |
| Restore (trang mở đã có đáp án / nút Khôi phục) | ✅ | ✅ | | Phiên mới + `linkCandidates` |
| Phiên COMPLETED không bị tiếp tục | ✅ | | | Kể cả bfcache |
| Multiple tabs | ✅ | ✅ | ✅ | `concurrentWith` hai chiều |
| Duplicate results / duplicate events | ✅ | ✅ | ✅ | Khoá `resultId`; `eventId` → duplicates |
| Missing selectors | ✅ | ✅ | | Fallback, selector hỏng, UNVERIFIED; health check báo `missingRequired`; tiến độ = null |
| Service worker restart | ✅ | ✅ | ✅ | E2E dùng CDP `ServiceWorker.stopAllWorkers`: event không mất, không trùng |
| Extension storage | ✅ | ✅ | ✅ | Settings mặc định an toàn, `aiAssist` không bật được, clearAll |
| JSON Export / Import | ✅ | ✅ | ✅ | Hợp lệ theo `DATA_SCHEMA.json` 1.1.0 strict (validator nhúng + Ajv); loại trừ testData; import chống trùng, nguyên tử, từ chối file sai lược đồ |
| Ghép kết quả an toàn (P1) | ✅ | | ✅ | Intent huỷ/hết hạn/không có → ứng viên; người dùng xác nhận |
| Xoá dữ liệu + outbox (P2) | ✅ | ✅ | ✅ | dataEpoch; event/outbox cũ bị bỏ |
| Thời gian không cộng trùng (P2) | ✅ | | ✅ | Hợp khoảng; legacy báo riêng |
| Phiên mất tín hiệu (P2) | ✅ | ✅ | | Liveness; quét khi mở Side Panel |
| resultId 39997781 → testData | ✅ | | | Gắn khi gặp trực tiếp và khi nhập JSON; "Hôm nay" không tính |
| Mascot animation | ✅ | | ✅ | Exam Mode không có hoạt ảnh lặp, giới hạn 8 giây, không âm thanh, 6 trạng thái |
| Mascot không che vùng bảo vệ | | | ✅ | 1366×820, 1024×768, 760×900; tự ẩn khi có hộp xác nhận; kéo vào vùng câu hỏi → tự né |
| Side Panel layout | | ✅ | ✅ | Thẻ đồng ý, Exam Mode, Review Mode, Dữ liệu, Cài đặt; light + dark (ảnh chụp ở `docs/screenshots/`) |
| Thời gian tách biệt | ✅ | | | Bất biến visible = focused + idle; audio không bị tính idle; máy ngủ → suspended |
| Tạm dừng / chưa đồng ý | | ✅ | ✅ | Không ghi; bật lại → instance mới |
| Bảo mật tĩnh | ✅ | | | Không fetch/XHR/WebSocket/cookie/localStorage/eval; không đọc `.value` (trừ time_limit), `event.key`, `innerHTML`; không click/submit/gán checked; quyền tối thiểu; CSP `connect-src 'none'` |
| Không có request ra ngoài | | | ✅ | Theo dõi mọi request của context |
| Router từ chối nguồn lạ | | ✅ | | Trang web khác → `forbidden_sender`; content script không gọi được lệnh dành cho side panel |
| Baseline V3.6 không đổi | ✅ | | | sha256 `6f6f8724…b323ae89` |
| DOM Probe V1.1 không rò rỉ | ✅ | | | 5 loại trang × (mặc định, textSamples) |
| Sync interface (retry/backoff/idempotency/dead-letter/inflight recovery) | ✅ | | | Dùng adapter giả. v0.1.1 thực tế là `local-only` |

### 3. Lỗi phát hiện và đã sửa trong quá trình kiểm thử

Phase 2.1 (chi tiết trong `ACCEPTANCE_FIX_REPORT.md`):

| # | Phát hiện bởi | Lỗi | Sửa |
|---|---|---|---|
| A | Unit (seed dữ liệu phong phú) | `DATA_SCHEMA.json` v0.1.0 thiếu `manual_entry` trong enum `summary.source`, nên bản xuất có kết quả nhập tay không hợp lệ theo chính lược đồ của LAC | Thêm vào enum (schema 1.1.0) |
| B | Mock DOM | Service worker trong `vm` không có `TextEncoder`/`Buffer` → kiểm tra kích thước import ném lỗi | Đếm byte UTF-8 bằng JS thuần, không phụ thuộc API môi trường |

Phase 2 (v0.1.0):

| # | Phát hiện bởi | Lỗi | Sửa |
|---|---|---|---|
| 1 | E2E | Khi side panel được mở dưới dạng tab, `sender.tab` có giá trị nên router từ chối lệnh của side panel | Nhận diện trang extension bằng `sender.id` + origin, không dựa vào `sender.tab` |
| 2 | E2E | Hộp xác nhận mở rồi đóng trong < 50 ms thì không ghi được `SUBMIT_DIALOG_OPENED`/`SUBMIT_CANCELED` (do observer có debounce) | Bỏ debounce. Đọc `addedNodes` để nhận cả hộp xác nhận xuất hiện rất ngắn |
| 3 | Unit | Registry vẫn truy vấn key `UNVERIFIED` nếu key đó có selector | Ép key `UNVERIFIED` luôn trả null/[] |
| 4 | Test tĩnh | Mascot đọc `e.key` để hỗ trợ bàn phím | Dùng `click` có `detail === 0` của `<button>`, không đọc phím |
| 5 | E2E | Ở màn hình ≤ 1024 px, mascot mờ nhưng vẫn đè lên vùng câu hỏi | Thêm vị trí "nép mép" cạnh trái trước khi phải dùng dạng mờ |

### 4. Giới hạn của chính bộ kiểm thử

- Fixture được dựng **theo mô tả** cấu trúc DOM của Phase 1, không phải bản sao trang thật. STUDY4 thật có thể khác ở chi tiết: script của STUDY4, thời điểm render, modal, iframe, layout trên các kích thước màn hình khác.
- Chưa kiểm thử: tự nộp bài khi hết giờ, trang kết quả Full Test, layout toeic-v2 sau khi bấm bắt đầu, trang "Làm lại câu sai", màn hình cảm ứng.
- `chrome.sidePanel.open()` khi bấm mascot **chưa được kiểm thử**. Headless Chromium không hiển thị side panel thật, nên E2E mở side panel dưới dạng tab (`sidepanel.html?tabId=…`).
- Giới hạn của Playwright: khi một trang `chrome-extension://` đang mở, redirect 302 do `ctx.route` trả về ở tab khác không được chặn tiếp. Vì vậy test đóng side panel trước khi nộp bài. Đây không phải hành vi của extension.
- Mock DOM test chạy content script và service worker chung tiến trình, không có isolated world thật. E2E bù phần này.
- Race giữa hai tab (thứ tự event) được tái hiện bằng cách giữ/thả tin nhắn trong harness (`holdEvents`/`releaseEvents`), không phải bằng độ trễ mạng thật.
- Thẻ "Hôm nay" trong E2E đo vài giây; trường hợp nhiều giờ, quá 200 khoảng và qua nửa đêm chỉ được kiểm bằng unit test với đồng hồ giả.
- Chưa kiểm thử: tự nộp bài khi hết giờ trên STUDY4 thật, giả định resultId tăng dần, tab bị Chrome đóng băng lâu.

### 5. Ảnh chụp (E2E trên mock, `docs/screenshots/`)

`sidepanel-consent-light.png`, `sidepanel-exam-light.png`, `sidepanel-review-light.png`, `sidepanel-review-dark.png`, `sidepanel-data-light.png`, `sidepanel-settings-light.png`, `exam-page-mascot.png`, `sidepanel-link-confirm-light.png` (mới: thẻ "Kết quả này thuộc phiên nào?"), `mascot-controls-hover.png`, `mascot-controls-idle.png` (mới: nút điều khiển mascot), thư mục `tabs/` (mới: 4 tab × Light/Dark × 320/600 px + ảnh trước khi sửa). Ảnh `sidepanel-data-light.png` và `sidepanel-settings-light.png` nay chỉ chứa nội dung đúng tab (trước đây bị chồng nội dung do lỗi chuyển tab). Tất cả được E2E chụp lại trên v0.1.1.

### 6. Đề xuất kiểm thử trên STUDY4 thật (người dùng thực hiện)

1. Đọc lại điều khoản STUDY4 (§4, §13.2(h) trong `STUDY4_FEASIBILITY_REPORT.md`) trước khi bật bất kỳ tính năng thu thập nào.
2. Cài extension, bấm **Bắt đầu đồng hành**, mở một đề luyện tập ngắn mà bạn **vốn định làm**. Không tạo lượt làm bài chỉ để thử.
3. Side Panel → Cài đặt → Chẩn đoán → **Kiểm tra selector trang hiện tại**. Mọi key bắt buộc phải "found".
4. Chạy `STUDY4_DOM_PROBE_V1.1.js` trên trang làm bài, trang kết quả, trang chữa đề. So sánh `missing` với `selectors.json`.
5. Kiểm tra: đổi Part, đánh dấu, hủy nộp, nộp → Review Mode, mở lại kết quả cũ, reload, hai tab.
6. Ghi kết quả vào phần "Kiểm thử trên STUDY4 thật" của báo cáo này. Chỉ đánh dấu ✅ cho mục đã thực sự kiểm tra.
