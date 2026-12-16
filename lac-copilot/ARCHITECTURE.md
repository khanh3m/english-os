# LAC AI Copilot v0.2.0 — Kiến trúc

Tài liệu này mô tả kiến trúc đã được **hiện thực** trong v0.2.0 (Phase 3). Kiến trúc này tuân theo `LAC_COPILOT_ARCHITECTURE.md` (Phase 1), đã áp dụng các điểm sửa §4.1–4.7 của Architecture Review và các bản vá Phase 2.1 (xem `ACCEPTANCE_FIX_REPORT.md`). v0.2.0 thêm **Compatibility Engine** (`shared/compatibility.js`) và **khung nâng cấp dữ liệu** (`background/migrations.js`); không thêm quyền, không thêm kết nối mạng. Xem §14.

## 1. Tổng quan

```
 STUDY4 tab (https://study4.com/tests/*)                       Service Worker (nguồn sự thật)
┌────────────────────────────────────────────┐   runtime     ┌────────────────────────────────────────────┐
│ content scripts (isolated world)           │  sendMessage  │ Router (kiểm tra sender) → mutex          │
│  PageDetector ─ SelectorRegistry           │ ────────────▶ │  SessionTracker ── EventQueue              │
│  PageMonitor ─ DOMObserver ─ EventCollector│   EVENTS/ack  │       │                │                    │
│     │  SubmitWatcher  TimeAccumulator      │ ◀──────────── │  StorageService   SyncEngine (local-only)  │
│  Messenger ── outbox:<instanceId>          │               │       │           JsonExport · Diagnostics │
│  MascotHost (Shadow DOM đóng)              │               │  IndexedDB "lac-copilot" + chrome.storage  │
│   └ LacAnimationController                 │               └───────────────▲────────────────────────────┘
└────────────────────────────────────────────┘                               │ GET_TAB_VIEW / SAVE_* / EXPORT
                                                               ┌─────────────┴──────────────┐
                                                               │ Side Panel (Exam / Review  │
                                                               │ / Kho kiến thức / Dữ liệu) │
                                                               └────────────────────────────┘
```

- **Content script** chỉ quan sát rồi phát *raw event*. Nó không tự quyết định phiên.
- **Service worker** là nơi duy nhất ghi dữ liệu. Mọi thao tác đọc-sửa-ghi chạy tuần tự qua một mutex. Mỗi lô event được commit trong **một** transaction IndexedDB.
- **Side panel** chỉ đọc *view* đã tổng hợp và gửi hành động của người dùng (ghi chú, câu cần ôn, kiến thức, cài đặt).

Mọi file trong `src/shared` và `src/background` dùng pattern UMD: đăng ký vào `globalThis.LAC.*` và đồng thời `module.exports`. Nhờ vậy cùng một mã chạy được trong extension (`importScripts` / content script) và trong Node để kiểm thử.

## 2. Module

| Module | File | Vai trò |
|---|---|---|
| PageDetector | `shared/pageDetector.js` | URL + DOM markers → `pageType`, `confidence`, `evidence`, `degraded`. |
| Compatibility | `shared/compatibility.js` | (v0.2.0) Từ kết quả PageDetector + DOM → `pageState`, `examFamily`, `layoutFamily`, `supportLevel`, `verificationStatus`, danh sách chức năng bật/tắt (`capabilities`), selector bắt buộc còn thiếu. |
| Migrations | `background/migrations.js` | (v0.2.0) Các bước nâng cấp dữ liệu có id, chạy theo lô, tiếp tục được khi bị ngắt, không xoá. |
| SelectorRegistry | `shared/selectorRegistry.js` | Selector chính → dự phòng; bắt selector hỏng; key `UNVERIFIED` luôn trả null; `healthCheck`. |
| DOMObserver | `content/domObserver.js` | MutationObserver: tab Part, lớp `done`/`marked` của bảng câu, hộp xác nhận nộp bài, overlay. |
| EventCollector | `content/eventCollector.js` | Listener *passive*: tương tác (chỉ thời điểm), visibility, pagehide/pageshow, audio, change radio, click đánh dấu/khôi phục, submit. |
| SubmitWatcher | `content/submitWatcher.js` | Máy trạng thái của ý định nộp bài (§4.3). |
| TimeAccumulator | `shared/timeAccumulator.js` | Thời gian tách biệt (§4.5). |
| PageMonitor | `content/pageMonitor.js` | Một instance cho mỗi lần tải trang học. Đếm tiến độ từ DOM, phát event. |
| Messenger | `content/messenger.js` | Outbox bền vững + gửi lại + ack. |
| SessionTracker | `background/sessionTracker.js` | Quy tắc phiên, ghép kết quả, testData, hành động người dùng. |
| ResultParser / ReviewDetector | `shared/resultParser.js`, `shared/reviewDetector.js` | Đọc số liệu kết quả, tag, trạng thái câu. **Chỉ chạy khi người dùng bật thử nghiệm.** |
| StorageService | `background/storageService.js` | Settings, trạng thái tab, outbox, chẩn đoán, xoá dữ liệu. |
| EventQueue | `background/eventQueue.js` | Bản ghi event chuẩn hoá, trạng thái đồng bộ, retry, recover, prune. |
| SyncEngine | `background/syncEngine.js` | Interface adapter + backoff. v0.1 dùng `LocalOnlyAdapter` (không gửi gì). |
| JsonExport | `background/jsonExport.js` | Xuất/nhập `lac-copilot-export` (kiểm thử và sao lưu). |
| Diagnostics | `background/diagnostics.js` | Số lần SW khởi động, lỗi (đã che URL/số), thống kê hàng đợi, health check. |
| Views | `background/views.js` | Tổng hợp dữ liệu cho side panel. |
| MascotHost | `content/mascotHost.js` | Mascot trong Shadow DOM đóng, kéo thả, né vùng bảo vệ. |
| LacAnimationController | `shared/lacAnimationController.js` | 6 trạng thái; Exam Mode không có hoạt ảnh lặp, giới hạn tần suất, không âm thanh. |

## 3. Nhận diện trang (§4.1)

Route được khai báo trong `config/selectors.json` và kiểm tra theo thứ tự **từ cụ thể đến tổng quát**:

`auth → reviewEmbed → retake → review → result → analytics → examPractice/examFull → examSubmit → account → testInfo → testList → home`

- Kiểm tra **REVIEW** (`…/results/{id}/details/`) trước **RESULT** (`…/results/{id}/`). Kiểm tra analytics trước danh sách đề. Kiểm tra trang làm bài trước trang thông tin đề.
- URL phải kèm DOM marker: REVIEW cần `#test-content` và **không** có `form.test-form`. Nếu có form → `UNKNOWN` (mơ hồ, không đoán). RESULT cần `.result-score-details`. Nếu chỉ có tiêu đề "Kết quả" → `RESULT` với `degraded`.
- Trang đăng nhập, trang chưa đăng nhập và trang lỗi (404, "không tìm thấy"…) luôn được xếp thành `AUTH`/`ERROR`, **không bao giờ** thành trang làm bài hay trang kết quả.
- `layout=toeic-v2` hoặc có `#toeic-test-root` → `EXAM_V2`, `examStarted = null`. URL không được dùng làm bằng chứng đã bắt đầu thi.
- Selector chưa xác minh có `selectors: []` và `status: UNVERIFIED`. Registry không bao giờ truy vấn các selector này.

## 4. Phiên học (§4.2)

Loại phiên: `EXAM` (làm bài layout mặc định), `VISIT` (toeic-v2, chỉ thời gian), `REVIEW` (kết quả/chữa đề), `PERSONAL` (kiến thức/ghi chú không gắn phiên).
Trạng thái: `ACTIVE`, `SUBMIT_PENDING`, `COMPLETED`, `INTERRUPTED`, `ENDED`. `startKind`: `NEW`, `RELOAD`, `BACK_FORWARD`, `BFCACHE`, `RESTORED_STATE`.

Mỗi lần tải trang có một `instanceId` (UUID). Service worker ánh xạ `instanceId → sessionId`.

| Tình huống | Quyết định |
|---|---|
| Điều hướng mới tới đề (kể cả cùng testId, cách < 30 phút) | **Phiên mới.** Phiên đang mở ở cùng tab được đánh dấu `INTERRUPTED superseded_same_tab`. Không gộp. |
| Reload / back-forward | Chỉ tiếp tục khi **cùng tab + cùng `examKey` (`testId|mode|partIds|layout`) + chưa COMPLETED + trong 6 giờ**. |
| bfcache (pageshow persisted, cùng instance) | Tiếp tục. Nếu phiên đã COMPLETED → phiên mới `BFCACHE` + `linkCandidates`. |
| Trang mở ra đã có đáp án | Phiên mới `RESTORED_STATE`. Các phiên cũ chỉ được ghi vào `linkCandidates`, không gộp. |
| Bấm "Khôi phục" của STUDY4 | `study4RestoreUsed = true`. Phiên INTERRUPTED cùng `examKey` được ghi vào `linkCandidates`. |
| Hai tab cùng một đề | Hai phiên, ghi `concurrentWith` theo hai chiều. |
| Phiên COMPLETED | Không bao giờ được tiếp tục hay gộp. |
| Mất tín hiệu > 5 phút (quét khi SW khởi động, mở Side Panel, nhận event; tối đa 1 lần/60 giây) | `INTERRUPTED stale`, `endedAt = lastSeenAt`. Nếu heartbeat quay lại → `SESSION_RESUMED`. |
| Đóng tab / rời trang | `INTERRUPTED tab_closed` / `page_left`, trừ khi còn instance khác đang sống. |
| Tạm dừng theo dõi / rút đồng ý | `INTERRUPTED tracking_paused`. |

**Trạng thái tín hiệu (liveness, v0.1.1)** được tính khi đọc, không lưu: `ACTIVE` (tín hiệu cuối ≤ 90 giây), `UNKNOWN` (90 giây – 5 phút; với `SUBMIT_PENDING` tới 15 phút), `STALE` (quá ngưỡng, hoặc đã bị kết thúc vì `stale`/`submit_unconfirmed`), `PAUSED` (đang tạm dừng theo dõi), `INTERRUPTED`, `COMPLETED`. Side Panel hiển thị nhãn này thay vì luôn coi phiên `ACTIVE` là "đang học".

## 5. Nộp bài và kết quả (§4.3)

```
click NỘP BÀI ─▶ SUBMIT_INTENT ─▶ (dialog mở) SUBMIT_DIALOG_OPENED
                     │                 ├─ đóng, không rời trang trong 1,5 giây ─▶ SUBMIT_CANCELED
                     │                 └─ beforeunload/pagehide ─▶ SUBMIT_NAVIGATION
                     └─ không có dialog, không rời trang trong 15 giây ─▶ SUBMIT_CANCELED (no_dialog_no_navigation)

Trang kết quả (resultId) ─▶ resultId đã biết? ── có ─▶ RESULT_VIEWED (mở lại kết quả cũ, không phải bài nộp mới)
                                              └─ chưa ─▶ matchResult() (v0.1.1) ─▶ decision ∈ {confirm, candidate, null}
```

**matchResult() v0.1.1.** Ứng viên là phiên `EXAM` chưa COMPLETED, cùng `testId`, mode không lệch, `navType ∈ {navigate, unknown}`.
Các rào chắn theo thứ tự:

1. **Kết quả cũ:** `resultId` (số) nhỏ hơn resultId lớn nhất đã biết → `candidate` (`result_id_older_than_known`). Giả định STUDY4 cấp id tăng dần, chưa xác minh.
2. **Bằng chứng nộp bài** từ `submitIntent` gần nhất (≤ 10 phút trước khi thấy kết quả):

   | intent.state | Điều kiện để `confirm` | confidence |
   |---|---|---|
   | `navigated` | cùng tab **hoặc** referrer là trang làm bài của đề | high |
   | `dialog_open`, `pending` | cùng tab **và** referrer | high |
   | `canceled`, `unresolved` | không bao giờ | — (`candidate`) |
   | không có intent | không bao giờ | — (`candidate`, `possible_timeout_autosubmit` nếu đã gần hết giờ, ngược lại `no_submit_intent`) |

Ghép qua đối soát muộn (dưới đây) có confidence `medium`; ghép do người dùng xác nhận có confidence `user_confirmed`.

3. Intent quá 10 phút → `candidate` (`submit_intent_expired`). Bằng chứng điều hướng yếu → `candidate` (`weak_navigation_evidence`).

`confirm` → `EXAM_SUBMITTED` + phiên `COMPLETED` (`endReason: submitted`, `endedAt` giữ thời điểm rời trang nếu đã có).
`candidate` → `RESULT_OBSERVED` kèm `needsUserConfirmation`, `result.candidateSessionIds`, `session.resultCandidates` (tối đa 5). Phiên **không** bị đổi trạng thái.

**Đối soát muộn:** nếu `SUBMIT_DIALOG_OPENED`/`SUBMIT_NAVIGATION` đến sau trang kết quả (thứ tự event giữa hai tab không đảm bảo), `_lateReconcile` chạy lại quy tắc trên trong 10 phút.

**Xác nhận thủ công:** Review Mode hiển thị thẻ "Kết quả này thuộc phiên nào?" (tối đa 3 phiên phù hợp). Nút "Đúng, ghép vào phiên này" gửi `LAC_CONFIRM_RESULT_LINK` → `confirmResultLink()` kiểm tra lại (phiên EXAM, chưa COMPLETED, cùng testId, kết quả chưa ghép) rồi ghi `EXAM_SUBMITTED` với `origin: user_linked`, `endReason: user_confirmed_submission`. Không có thao tác nào tự động chọn thay người dùng.

`SUBMIT_INTENT` chỉ là ý định. `EXAM_SUBMITTED` chỉ được tạo khi có trang kết quả hợp lệ tương ứng với phiên. `resultId` là khoá chống trùng kết quả.

## 6. Dữ liệu kết quả (§4.4)

Các trường được lưu riêng: `totalQuestions`, `correctCount`, `wrongCount`, `skippedCount`, `attemptedCount`, `study4ReportedAccuracy`, `attemptedAccuracy`, `overallAccuracy`, `completionDurationSec`. Mỗi trường có `fieldStatus` (`verified` / `derived` / `missing` / `unverified` / `manual` / `not_collected` / `undefined`).
Dữ liệu chưa biết luôn là `null`, không dùng `0`. LAC **không quy đổi điểm TOEIC**: `scaledScore`, `listeningScore`, `readingScore` luôn là `null` + `unverified`. Không đọc `.text-answerkey` hay lựa chọn của người dùng.

## 7. Thời gian (§4.5)

`wallClockMs`, `visibleMs`, `hiddenMs`, `interactionMs` (30 giây sau mỗi tương tác), `audioMs` (kể cả khi tab ẩn), `idleMs`, `estimatedFocusedMs`, `suspendedMs` (khoảng trống > 90 giây giữa hai lần đo, ví dụ máy ngủ).
Khoảng lặng ≤ `quietGraceSec` (mặc định 300 giây, chỉnh được) vẫn tính là đang học. LAC không mặc định "không click 2 phút là không học". Bất biến: `visibleMs = estimatedFocusedMs + idleMs`. Giao diện luôn ghi rõ đây là **ước tính**.

**Không cộng trùng (v0.1.1).** Mỗi instance lưu thêm `time.focusIntervals` và `time.visibleIntervals` (`[start,end]`, tối đa 200 khoảng; vượt thì gộp khe nhỏ nhất và đặt `intervalsApproximate`). Thẻ "Hôm nay" tính:

- `uniqueVisibleMs` / `uniqueFocusedMs` = độ dài của **hợp** các khoảng trong ngày (giao với ranh giới ngày theo giờ máy);
- `overlapVisibleMs` / `overlapFocusedMs` = tổng theo phiên − phần không trùng lặp;
- `unverifiedLegacy*Ms` = thời gian của phiên v0.1.0 không có khoảng → báo riêng, không suy đoán trùng lặp;
- `sessionSum*Ms` = tổng theo phiên (chỉ để đối chiếu).

Khoảng thời gian không được ghi vào payload event (chỉ ở bản ghi phiên) để event không phình to.

## 8. Event, hàng đợi và chuẩn bị đồng bộ (§4.6)

Mỗi event có: `eventId` (UUID, cũng là `idempotencyKey`), `sessionId`, `sequence` (tăng dần trong phiên), `globalSeq` (unique toàn cục), `schemaVersion`, `selectorVersion`, `eventType`, `timestamp`, `testId`, `resultId`, `payload`, `syncStatus` (`pending`/`inflight`/`synced`/`failed`/`dead`), `testData`.

**Chống mất dữ liệu**
1. Content script ghi event vào `chrome.storage.local["outbox:<instanceId>"]` **trước** khi gửi.
2. Service worker commit vào IndexedDB rồi trả `accepted`. Chỉ khi đó content script mới xoá khỏi outbox.
3. Gửi thất bại (SW đang khởi động lại) → thử lại với backoff 1 → 60 giây.
4. Mỗi lần khởi động, SW gom mọi outbox (`drainOutboxes`), chạy `sweep()` và `recoverInflight()`.

**Xoá dữ liệu an toàn (dataEpoch, v0.1.1).** `chrome.storage.local.dataEpoch` là số đếm tăng mỗi lần xoá.
- `clearAll`: tăng epoch **trước** → xoá IndexedDB → xoá từng khoá local (trừ `dataEpoch`, và `settings` nếu giữ cài đặt) → xoá `storage.session`.
- Content script lấy epoch từ `HELLO`, gắn `event.epoch` và `outbox.epoch`. SW (trong `exclusive`) bỏ mọi event có epoch cũ (`dropped`, `epochMismatch`), `drainOutboxes` bỏ outbox cũ, chẩn đoán đếm `droppedStaleEpoch`.
- Khi `dataEpoch` đổi (`storage.onChanged` hoặc `epochMismatch`), content script dừng instance cũ **không** phát `PAGE_LEFT`, tạo instance mới và — nếu vẫn đang theo dõi — bắt đầu lại với `navType: after_clear`. Dữ liệu cũ không bao giờ được ghi lại.

**Chống trùng:** `eventId` trùng → `duplicates` (không ghi lại). Kết quả trùng → khoá `resultId`.

**Đồng bộ sau này:** `SyncEngine` gọi `adapter.isAvailable()` và `adapter.push({batchId, events})`, adapter trả về `{acked, rejected:[{eventId, retryable, reason}]}`. Hàng đợi có sẵn exponential backoff + jitter, `maxAttempts → dead`, khôi phục `inflight` khi SW bị dừng giữa chừng, và chỉ dọn event **đã** đồng bộ cũ hơn 30 ngày.
Khi có backend, chỉ cần viết adapter mới (ví dụ HTTPS + token) và thêm `host_permissions` cho đúng máy chủ. Lúc đó event vẫn được ghi và đồng bộ dù ENGLISH OS không mở, vì mọi thứ chạy trong service worker. v0.1 dùng `LocalOnlyAdapter`. JSON Export chỉ để kiểm thử và dự phòng.

## 9. Dữ liệu thử nghiệm (§4.7)

`KNOWN_TEST_DATA_RESULT_IDS = ['39997781']` (Practice Part 1 do Claude làm khi khảo sát Phase 1). Kết quả này, phiên làm bài được ghép, phiên review và event liên quan đều được gắn `testData = true`, cả khi gặp trực tiếp lẫn khi nhập từ JSON. Thống kê "Hôm nay" và phân tích mặc định loại trừ `testData`. Người dùng có thể tự gắn hoặc gỡ cờ cho từng phiên.

## 10. Lưu trữ

- IndexedDB `lac-copilot` v1, các store: `events` (byGlobalSeq unique, bySession, bySyncStatus), `sessions` (byTestId, byStatus, byExamKey, byUpdatedAt), `results`, `notes`, `reviewItems`, `knowledge`, `meta` (`tracker`: globalSeq, instanceMap, personalSessionId).
- `chrome.storage.local`: `settings`, `diagnostics`, `outbox:<instanceId>`, `dataEpoch`.
- `chrome.storage.session`: `tab:<tabId>` (trang hiện tại, sessionId, sức khoẻ selector, trạng thái trực tiếp).

## 11. Bảo mật

- `permissions: ["storage","sidePanel"]`. Không có `host_permissions`, `web_accessible_resources`, `externally_connectable`.
- CSP trang extension: `script-src 'self'; object-src 'self'; connect-src 'none'`.
- Router chỉ nhận tin nhắn từ chính extension (`sender.id`). Tin nhắn kiểu content chỉ được nhận từ tab `study4.com`. Lệnh ghi cài đặt, xoá, nhập dữ liệu chỉ được nhận từ trang extension.
- Content script không đọc `.value` (ngoại lệ duy nhất: `time_limit`, là số phút), không đọc `event.key`, không dùng `innerHTML` để đọc, không gọi `click()`/`submit()`, không gán `checked`. Có test tĩnh kiểm tra các quy tắc này.
- Side panel dựng DOM bằng `textContent`. `innerHTML` chỉ dùng cho SVG mascot tĩnh của extension.
- Lỗi trong chẩn đoán được che URL và chuỗi số dài.
- Mascot đặt trong Shadow DOM `closed`, gắn vào `documentElement`, không sửa DOM của STUDY4.
- **Nhập JSON (v0.1.1):** Side Panel gửi văn bản thô (`text`), SW tự `JSON.parse`. Thứ tự kiểm tra: kiểu dữ liệu → ≤ 10 MB (đếm UTF-8) → JSON hợp lệ → `format` → `schemaVersion` tương thích → lược đồ strict `DATA_SCHEMA.json` 1.1.0 (`additionalProperties: false`, giới hạn độ dài/độ sâu, chặn khoá nhạy cảm như password/token/cookie/userId) bằng `schemaValidator.js` nhúng (không thư viện ngoài) → id trùng → event mồ côi. Lỗi ở bất kỳ bước nào → không ghi gì (một giao dịch IndexedDB duy nhất). Mã lỗi: `invalid_input`, `file_too_large`, `malformed_json`, `wrong_format`, `incompatible_version`, `schema_invalid`, `duplicate_id`, `orphan_event`.

## 12. Mascot và vùng bảo vệ

- `protect.hard` **không bao giờ** bị che: bảng điều hướng câu hỏi, nút nộp bài, đồng hồ, audio player, tab Part, nút "Tiếp theo", thanh điều hướng trên cùng, công cụ highlight, popup từ điển, nút lên đầu trang.
- `protect.soft` gồm khu vực câu hỏi, khu vực kết quả và danh sách đáp án. Mascot tránh vùng này theo thứ tự:
  1. vị trí người dùng đặt / đã lưu;
  2. lề trái ngoài nội dung (màn hình rộng);
  3. các góc và cạnh trái;
  4. **nép mép**: chỉ ló khoảng 45% mascot ở cạnh trái màn hình;
  5. dạng mờ (ghost), chỉ dùng khi cả bốn cách trên đều không được.
- `protect.overlay` (modal, hộp xác nhận nộp bài, popup chi tiết) → mascot tự ẩn.
- Không còn chỗ nào hợp lệ → mascot ẩn. Vị trí được lưu theo phần trăm. Exam Mode mặc định thu gọn (42 px).

## 13. Mở rộng sau v0.1.1 (một phần đã làm ở v0.2.0 — xem §14)

1. Đối chiếu điều khoản STUDY4 → quyết định bật hay giữ tắt các tính năng thu thập.
2. Kiểm thử trên STUDY4 thật bằng `STUDY4_DOM_PROBE_V1.1.js` → cập nhật `selectors.json` (tăng `selectorVersion`).
3. Backend + adapter đồng bộ (idempotency theo `eventId`). ENGLISH OS đọc dữ liệu từ backend hoặc nhập từ `lac-copilot-export`.
4. Hỗ trợ layout toeic-v2 sau khi khảo sát DOM.

## 14. Bổ sung v0.2.0 (Phase 3)

### 14.1 Compatibility Engine
`content.js` gọi `PageDetector.detect()` rồi `Compatibility.assess(det, {doc, registry, testTitle})`:

| Đầu ra | Ý nghĩa |
|---|---|
| `pageState` | `TEST_LIST, TEST_INFO, PRACTICE_EXAM, FULL_EXAM, RESULT, REVIEW, ANALYTICS, LOGIN_REQUIRED, ERROR, UNKNOWN` — **không bao giờ** suy ra đang làm bài chỉ từ URL: cần DOM marker (`dom:toeic-test-root` cho v2). |
| `examFamily` / `section` | `TOEIC`, `IELTS` (Listening / Reading / Writing), `OTHER`, `UNKNOWN` — từ tiêu đề đề và nhãn `span.tag.gray`. |
| `layoutFamily` | `TOEIC_DEFAULT`, `TOEIC_V2`, `IELTS_*`, `DEFAULT_UNKNOWN_EXAM`, `OTHER`, `NONE`. |
| `supportLevel` | `SUPPORTED` (chỉ TOEIC mặc định), `LIMITED_SUPPORT` (v2, đề chưa rõ loại), `UNVERIFIED` (IELTS, khác), `NOT_APPLICABLE`. |
| `capabilities` | `timeTracking, partNavigation, progressCount, markedQuestions, submitDetection, resultSummary, tagStats, reviewStatuses, scaledScore` — mỗi mục `{available, reason, missing[]}`. `scaledScore` luôn tắt. |

`PageMonitor.can(cap)` chặn từng nhánh xử lý (đếm tiến độ, đọc kết quả…) theo `capabilities`, nên trang chưa xác minh **giảm chức năng**
thay vì đọc sai. Nhận diện lại khi DOM đến muộn (0,5 → 10 s) và khi điều hướng mềm (`popstate`, Navigation API).
Phiên lưu `compat` (đã kiểm tra enum) để thống kê sau này không trộn TOEIC với IELTS. Chi tiết: `STUDY4_COMPATIBILITY_MATRIX.md`.

### 14.2 Nâng cấp dữ liệu
`service-worker.js` khi khởi động: `migrations.run()` sau khi ghi `swStart`. Mỗi bước: đọc lô ≤ 200 bản ghi theo khoá, biến đổi, ghi
bản ghi **và** con trỏ trong một `Db.write` (nguyên tử). Trạng thái ở `meta.migrations` (`applied`, `running`, `lastError`, `history`),
hiển thị ở Chẩn đoán. Bước hiện có: `0001-session-compat-backfill` (thêm `compat` với `source: "migration"`).
`Db.write` kiểm tra mọi thao tác trước khi mở transaction và `abort` nếu lỗi giữa chừng.

### 14.3 Ranh giới tin nhắn
Tin từ tab STUDY4 chỉ được dùng `PING, HELLO, EVENTS, TAB_STATE, OPEN_SIDE_PANEL`; mọi lệnh đọc/ghi dữ liệu khác chỉ dành cho trang
của extension (side panel). Dữ liệu trạng thái tab ≤ 64 KB. Thêm `LAC_VALIDATE_DATA` (kiểm tra toàn bộ dữ liệu theo lược đồ, không sửa gì).

### 14.4 Mascot
Quy tắc đặt vị trí (đầu `mascotHost.js`): vị trí hiện tại → các góc/cạnh không chạm vùng cấm (cứng: câu hỏi, đáp án, audio, đồng hồ,
nút nộp, điều hướng, dialog, dropdown) và vùng mềm → nép mép → **tự thu nhỏ 42 px** và thử lại → **tạm ẩn** (`hidden-no-space`).
Tôn trọng `prefers-reduced-motion`.

### 14.5 Side Panel
Bốn tab độc lập (`[hidden]{display:none!important}`). Hiện tại: thẻ mức hỗ trợ, thời gian tách "đo trực tiếp" / "ước tính".
Kho kiến thức: 5 loại (Từ vựng, Ngữ pháp, Paraphrase, Lỗi sai cần ôn tập, Ghi chú cá nhân), đếm theo loại, tìm kiếm, chống trùng.
Dữ liệu: lịch sử, thống kê, xuất/nhập, kiểm tra hợp lệ, sao lưu & khôi phục, xoá. Cài đặt: giao diện, mascot, theo dõi & quyền riêng tư,
thông tin extension, chẩn đoán (thu gọn mặc định). Bố cục kiểm thử ở 280–600 px.
