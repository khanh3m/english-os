# Backend Integration Contract — LAC AI Copilot ↔ ENGLISH OS (bản nháp cho Phase 4)

> **Trạng thái: CHỈ LÀ TÀI LIỆU.** v0.2.0 **không** có backend, **không** tạo bảng Supabase, **không** có Cloudflare Worker,
> **không** xác thực, **không** đồng bộ từ xa, **không** gọi AI API. `SyncEngine` dùng `LocalOnlyAdapter`
> (`isAvailable() = false`) nên mọi event giữ `syncStatus: "pending"` trên máy người dùng. CSP của trang extension là
> `connect-src 'none'`. File baseline `english-os-v3.6-animated-lac.html` không bị sửa để giả lập kết nối.
>
> Tài liệu này mô tả những gì extension **đã** lưu và **sẽ** gửi khi có backend, để Phase 4 thiết kế phía máy chủ
> khớp với dữ liệu thật. Mọi thay đổi phía extension (adapter thật, quyền `host_permissions`, CSP) phải được duyệt riêng ở Phase 4.

## 1. Phiên bản

| Thành phần | Giá trị v0.2.0 | Quy tắc |
|---|---|---|
| `extensionVersion` | `0.2.0` | SemVer |
| `schemaVersion` | `1.2.0` | Cùng MAJOR = tương thích. MINOR tăng khi chỉ **thêm** trường tuỳ chọn. Backend phải chấp nhận mọi `1.x` và bỏ qua trường lạ ở mức MINOR cao hơn nó biết. |
| `selectorVersion` | `s4-default-2026.12.16.2` | Định danh bộ selector STUDY4 lúc ghi event (chẩn đoán / truy vết; không phải dữ liệu học tập) |
| Lược đồ | [`DATA_SCHEMA.json`](DATA_SCHEMA.json) (JSON Schema draft-07, sinh từ code) | Nguồn sự thật duy nhất cho kiểu dữ liệu |

Lịch sử: 1.0.0 (v0.1.0) → 1.1.0 (v0.1.1: strict, khoảng thời gian) → 1.2.0 (v0.2.0: `Session.compat`, loại kiến thức `personalNote`).

## 2. Định danh

| ID | Dạng | Sinh ở | Ghi chú |
|---|---|---|---|
| `eventId` | UUID v4 | content script (event thô) hoặc service worker (event `background` / hành động người dùng ở side panel) | Duy nhất toàn cục. **Là khoá idempotency.** |
| `sessionId` | UUID v4 | service worker | Một lượt làm bài / xem lại / mở trang |
| `instanceId` | UUID v4 | content script | Một lần tải trang (đổi sau reload, tạm dừng, xoá dữ liệu) |
| `testId`, `resultId`, `qid` | chuỗi số (≤ 15 chữ số) | đọc từ URL / thuộc tính `data-qid` của STUDY4 | Không phải định danh người dùng |
| `noteId`, `knowledgeId` | UUID v4 | service worker | `reviewItemId` = `{resultId}:q{qid}` |
| `globalSeq` | số nguyên tăng dần | service worker | Thứ tự ghi trên **một** máy; không so sánh giữa các máy |
| `sequence` | số nguyên tăng dần theo phiên | service worker | Thứ tự trong phiên |

**Không có** userId, email, tên tài khoản STUDY4, cookie hay token trong bất kỳ bản ghi nào. Liên kết dữ liệu với
tài khoản ENGLISH OS là việc của Phase 4 (xác thực phía ENGLISH OS, không phải STUDY4).

## 3. Event (đơn vị đồng bộ)

Trường bắt buộc (xem `definitions.Event` trong `DATA_SCHEMA.json`):

```json
{
  "eventId": "uuid", "idempotencyKey": "= eventId",
  "sessionId": "uuid", "sequence": 12, "globalSeq": 345,
  "schemaVersion": "1.2.0", "selectorVersion": "s4-default-2026.12.16.2",
  "eventType": "QUESTION_ANSWERED",
  "timestamp": "2026-12-16T09:00:00.000Z", "ts": 1797411600000,
  "testId": "900001", "resultId": null,
  "payload": { "qid": "310885", "questionNumber": 5, "answeredCount": 3, "totalQuestions": 6 },
  "syncStatus": "pending", "testData": false
}
```

Tuỳ chọn: `pageType`, `instanceId`, `localSeq`, `source` (`content|outbox|background|sidepanel|import`), `testDataReason`,
`importedGlobalSeq`, các trường đồng bộ (`syncAttempts`, `nextAttemptAt`, `lastSyncError`, `syncedAt`, `inflightAt`, `attemptId`), `createdAt`.

Loại event (giữ nguyên tên từ v0.1.0): `PAGE_ENTERED, PAGE_LEFT, PAGE_HIDDEN, PAGE_VISIBLE, HEARTBEAT, PART_CHANGED,
QUESTION_ANSWERED, QUESTION_MARKED, QUESTION_UNMARKED, PROGRESS_RECOUNTED, AUDIO_PLAY, AUDIO_PAUSE, AUDIO_ENDED,
SUBMIT_INTENT, SUBMIT_DIALOG_OPENED, SUBMIT_CANCELED, SUBMIT_NAVIGATION, QUESTION_REVIEWED, SESSION_STARTED,
SESSION_RESUMED, SESSION_INTERRUPTED, EXAM_SUBMITTED, RESULT_VIEWED, RESULT_OBSERVED, RESULT_PARSED, REVIEW_STARTED,
REVIEW_STATUS_PARSED, NOTE_SAVED, REVIEW_ITEM_SAVED, KNOWLEDGE_SAVED, KNOWLEDGE_DELETED, RESULT_MANUAL_ENTRY,
SESSION_TEST_DATA_FLAGGED`.

**Payload không bao giờ chứa**: lựa chọn đáp án, đáp án đúng, nội dung câu hỏi, transcript, lời giải, HTML, phím gõ,
cookie/token/mật khẩu. Lược đồ từ chối tên khoá nhạy cảm (`password, cookie, token, secret, csrf, transcript, explanation,
innerhtml, userid, email, phone…`). `QUESTION_ANSWERED` chỉ ghi *đã chọn* (qid + số đếm), không ghi *chọn gì*.

## 4. Thời gian

- `ts`: epoch ms theo **đồng hồ máy người dùng**; `timestamp`: cùng giá trị dạng ISO-8601 UTC.
- Backend **không** được tin tuyệt đối vào đồng hồ máy khách: lưu thêm `receivedAt` phía máy chủ; dùng `sequence` để sắp thứ tự trong phiên.
- Thống kê thời gian trong phiên (`Session.time`): `wallClockMs, visibleMs, hiddenMs, interactionMs, audioMs, idleMs,
  estimatedFocusedMs, suspendedMs` + khoảng tuyệt đối `visibleIntervals/focusIntervals` (≤ 200 khoảng, cờ `intervalsApproximate`).
  `estimatedFocusedMs` và `interactionMs`/`idleMs` là **ước tính**; `wallClockMs/visibleMs/hiddenMs/audioMs/suspendedMs` là **đo trực tiếp**.
- Tổng "không trùng lặp" theo ngày phải tính bằng **hợp các khoảng** (không cộng từng phiên) — xem `views.js`.

## 5. Nguồn gốc dữ liệu (provenance)

| Trường | Giá trị | Ý nghĩa |
|---|---|---|
| `Event.source` | `content`, `outbox`, `background`, `sidepanel`, `import` | Ai tạo event |
| `Knowledge.origin` | `user` | Kho kiến thức chỉ do người dùng nhập tay (không AI, không tự thu thập) |
| `Result.origin` | `submitted`, `observed`, `observed_review`, `user_linked`, `imported`, `manual` | Cách LAC biết kết quả |
| `ResultSummary.source` | `study4_result_page`, `manual_entry`, `manual`, `not_collected` | Số liệu đọc từ trang (chỉ khi người dùng bật) / tự nhập / không thu |
| `fieldStatus.*` | `collected, derived, manual, missing, not_collected, unverified, undefined` | Trạng thái từng trường — **không bao giờ dùng 0 thay cho "không biết"** |
| `Session.compat.source` | `detection`, `migration` | Phân loại tương thích lúc ghi / suy ra khi nâng cấp |
| `testData` + `testDataReason` | `true` + `phase1_survey_result` / người dùng gắn | **Loại khỏi phân tích mặc định**. Chỉ resultId `39997781` được gắn tự động |
| Điểm quy đổi (`scaledScore`, `listeningScore`, `readingScore`) | luôn `null` + `unverified` | Backend **không** được tự quy đổi từ số câu đúng |

## 6. Trạng thái đồng bộ, gửi lại, xác nhận

Vòng đời một event: `pending → inflight → synced` | `failed` (thử lại có backoff) | `dead` (vượt số lần thử).

| Tham số (`SyncEngine` DEFAULT_POLICY) | Giá trị |
|---|---|
| Kích thước lô | 50 event |
| Backoff | `30 s · 2^(n−1)` + jitter, tối đa 6 giờ |
| Số lần thử tối đa | 20 → `dead` (giữ lại trên máy, không xoá) |
| Inflight quá hạn | 120 s → quay lại `pending` (service worker có thể bị dừng giữa chừng) |

Giao diện adapter (đã có trong code, chưa có bản cài đặt gửi ra ngoài):

```js
{
  id: 'english-os-v1',
  async isAvailable(): boolean,                          // offline / chưa đăng nhập ENGLISH OS → false
  async push({ batchId, events }): {
    acked: string[],                                     // eventId đã lưu (kể cả bản trùng đã có từ trước)
    rejected: { eventId, retryable: boolean, reason }[]  // retryable=false → dead ngay
  }
}
```

**Yêu cầu backend (để Phase 4 cài đặt):**
1. **Idempotent theo `idempotencyKey` (= `eventId`)**: nhận lại event đã có → trả trong `acked`, không tạo bản ghi mới.
2. Chấp nhận lô có event lệch thứ tự; sắp xếp theo (`sessionId`, `sequence`).
3. Event không có trong `acked` lẫn `rejected` → extension coi là lỗi tạm thời và gửi lại.
4. Không sửa / xoá dữ liệu phía máy khách; máy khách chỉ đổi `syncStatus`.
5. Kiểm tra lại theo `DATA_SCHEMA.json` ở máy chủ (không tin máy khách), cùng danh sách tên khoá bị cấm.
6. Từ chối `schemaVersion` khác MAJOR với `retryable: false, reason: "incompatible_schema"`.

Thực thể dẫn xuất (Session, Result, Note, ReviewItem, Knowledge) có thể dựng lại từ event; nếu Phase 4 muốn gửi kèm
ảnh chụp thực thể (`push({ entities })`) thì phải theo đúng lược đồ và cùng cơ chế idempotency theo khoá chính.

## 7. Xoá dữ liệu và epoch

- Người dùng xoá dữ liệu cục bộ → `dataEpoch` tăng; event của epoch cũ bị bỏ (không gửi lại).
- **Chưa thiết kế**: xoá dữ liệu phía máy chủ khi người dùng xoá ở máy. Phase 4 phải có API xoá (quyền riêng tư) và
  quyết định có đồng bộ thao tác xoá hay không. Mặc định an toàn: **không** tự xoá ở máy chủ khi máy khách xoá, và
  **không** tự khôi phục về máy khách dữ liệu người dùng đã xoá.

## 8. Chuyển đổi dữ liệu (migration)

- Máy khách: `background/migrations.js` — các bước có id (`0001-session-compat-backfill`), chạy theo lô, ghi bản ghi + con trỏ
  trong cùng transaction, chạy tiếp được khi bị ngắt, idempotent, **không xoá / không reset**. Trạng thái ở `meta.migrations`.
- Backend phải chấp nhận cả bản ghi có và không có các trường thêm ở MINOR sau (vd `Session.compat` vắng mặt ở dữ liệu 1.0/1.1).
- Không bao giờ hạ cấp dữ liệu (`schemaVersion` mới → cũ).

## 9. Đồng ý (consent) và phạm vi

- Theo dõi chỉ bắt đầu sau khi người dùng bấm **Bắt đầu đồng hành** (`consentGiven`, `consentAt`). Tạm dừng (`trackingPaused`)
  hoặc rút lại đồng ý → content script dừng ghi; service worker trả `paused` và bỏ event tới.
- Đồng bộ lên ENGLISH OS cần **một lần đồng ý riêng** ở Phase 4 (chưa có trong v0.2.0). Đồng ý theo dõi cục bộ không bao hàm đồng ý gửi dữ liệu.
- Các tính năng đọc số liệu kết quả / bảng dạng câu / trạng thái chữa đề **tắt mặc định** vì chưa xác nhận điều khoản STUDY4
  (mục 4, 13.2(h)). Backend không được giả định các trường này luôn có.
- `testData = true` không được đưa vào phân tích năng lực mặc định.

## 10. Việc cần làm ở Phase 4 (chưa làm)

- Chọn backend, thiết kế bảng theo §3–§5, API `push` idempotent, xác thực ENGLISH OS (không dùng thông tin STUDY4).
- Thêm `host_permissions` tối thiểu đúng một origin của ENGLISH OS + CSP `connect-src` tương ứng; rà soát bảo mật lại.
- Màn hình đồng ý đồng bộ riêng; xuất/xoá dữ liệu phía máy chủ.
- Kiểm thử đồng bộ khi offline, SW bị dừng giữa lô, trùng lặp, lệch thứ tự, `dead`.
