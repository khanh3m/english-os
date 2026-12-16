# 03 — STUDY4_EVENT_MAP.md

Tài liệu này mô tả cách LAC AI Copilot nhận biết hoạt động học trên STUDY4 theo hướng **sự kiện (event-driven)**: chỉ phản ứng khi có thay đổi, không quét lại toàn trang theo chu kỳ.
Selector dùng trong tài liệu này lấy từ `STUDY4_SELECTOR_MAP.json`. Mọi selector có trạng thái khác VERIFIED đều được ghi chú bên cạnh.

## 1. Đánh giá các cơ chế kỹ thuật

| Cơ chế | Dùng cho | Đánh giá trên STUDY4 |
|---|---|---|
| **DOM Events (lắng nghe ở `document`, pha capture)** | `change` trên radio, `click` trên tab Part, `submit` trên form, `play`/`pause`/`ended` của audio | **Phù hợp nhất.** Content script chạy trong "isolated world" nhưng vẫn nhận được sự kiện DOM gốc do người dùng tạo ra. ⚠️ Script nội bộ của STUDY4 dùng jQuery và Bootstrap, nên các sự kiện như `shown.bs.tab` hay `$(…).trigger()` **không** tới được content script. Vì vậy chỉ dựa vào sự kiện DOM gốc hoặc theo dõi thay đổi class. Audio không "nổi bọt" sự kiện `play`, nên bắt buộc dùng `addEventListener(..., true)` (capture). |
| **MutationObserver** | Theo dõi class `active` trên `#pills-tab .nav-link`, class `done`/`marked` trên `.test-questions-listitem` (đã xác minh), text của `#timeleft` | Phù hợp nếu **giới hạn phạm vi**: dùng `attributeFilter: ['class']` trên `#pills-tab` và `.test-questions-list`. **Không** quan sát `subtree` của toàn `#test-content`, vì 200 câu và khoảng 775 radio sẽ gây tốn tài nguyên. |
| **Page Visibility API** (`visibilitychange`) | Rời tab / quay lại tab | Phù hợp và đáng tin cậy để tính "thời gian học thực tế". |
| **`pagehide` / `beforeunload`** | Đóng trang hoặc rời trang | `pagehide` đáng tin hơn. **Không** dùng `beforeunload` để hiện hộp thoại, vì có thể xung đột với cảnh báo của STUDY4. |
| **History API** (`popstate`, bọc `pushState`) | Chuyển trang không tải lại | Hiện **không cần**, vì STUDY4 tải lại toàn trang mỗi lần chuyển (không thấy `window.Turbolinks`). Chỉ nên cài một listener `popstate` để phòng hờ. |
| **Content Script** (`matches: https://study4.com/*`, `run_at: document_idle`) | Toàn bộ lớp nhận diện | Bắt buộc. |
| **Background Service Worker** | Ghi dữ liệu vào storage, hàng đợi đồng bộ, mở Side Panel | Phù hợp. Lưu ý service worker MV3 có thể bị tắt sau khoảng 30 giây không hoạt động, nên **mọi trạng thái phải lưu vào storage**, không giữ trong biến. |
| **Chrome Storage API** (`chrome.storage.local`) | Lưu phiên học và sự kiện | Phù hợp với dữ liệu nhỏ. Kho kiến thức lớn thì nên dùng IndexedDB (xem tài liệu 04). |
| **Đọc trường ẩn của form** (`start_time`, `time_limit`, `timeleft_value`) | Thời gian | Chỉ đọc. Đọc **lúc cần** (khi có sự kiện hoặc theo nhịp 30–60 giây), không cần observer. |

## 2. Bảng sự kiện

Ký hiệu độ tin cậy: **Cao** = dựa trên DOM đã xác minh · **TB** = dựa trên selector CSS-ONLY hoặc suy luận · **Thấp/Không** = chưa khảo sát được.

### SESSION_STARTED
- **Điều kiện:** Trang có URL khớp `^/tests/(\d+)/(start|practice)/` **và** có `form.test-form`.
- **Phương pháp:** Page Detector chạy khi content script được nạp.
- **Dữ liệu ghi:** `testId` (từ URL), `testTitle` (`document.title` bỏ đuôi " - STUDY4"), `mode` (`FULL` nếu `/start/`, `PRACTICE` nếu `/practice/`), `partIds` (từ query `part=` hoặc từ `#pills-tab`), `partLabels` (text tab), `totalQuestions` (đếm `.question-wrapper[data-qid]`), `timeLimitMin` (`input[name=time_limit]`), `study4StartTime` (`input[name=start_time]`, Unix giây), `lacStartedAt` (giờ máy), `layout` (query `layout`).
- **Độ tin cậy:** **Cao**.
- **Giới hạn:** Mỗi lần tải lại trang (F5) sẽ tạo `start_time` mới. LAC phải **gộp** về cùng một phiên nếu `testId`, `mode` và `partIds` giống nhau và cách nhau dưới N phút. Layout `toeic-v2` không có `form.test-form`, nên chỉ ghi được ở mức "mở trang", không theo dõi chi tiết.

### PART_CHANGED
- **Điều kiện:** `#pills-tab .nav-link.active` đổi sang tab khác.
- **Phương pháp:** MutationObserver với `attributeFilter:['class']` trên `#pills-tab`. Không cần nghe riêng sự kiện click vào tab hay vào `a.nextpart`, vì cả hai đều làm thay đổi class `active`.
- **Dữ liệu:** `fromPartId`, `toPartId`, `toPartLabel` ("Part 5"), thời điểm. Từ đó tính thời gian ở từng Part.
- **Độ tin cậy:** **Cao**. Cấu trúc tab và class `active` đã xác minh. Riêng việc Bootstrap đổi class khi chuyển tab là hành vi chuẩn nhưng chưa được quan sát trực tiếp trong khảo sát.
- **Giới hạn:** Ở Full test, audio chạy liên tục và không phụ thuộc vào tab. Người dùng có thể đang nghe Part 3 nhưng mở tab Part 5. Vì vậy "Part đang làm" chỉ nên hiểu là **Part đang hiển thị**.

### QUESTION_ANSWERED
- **Điều kiện:** Người dùng chọn một radio `input[data-type="question-answer"]`.
- **Phương pháp:** Gắn listener `change` ở `document` (capture) và lọc theo `target.matches('input[data-type="question-answer"]')`.
- **Dữ liệu:** `qid` (`data-qid`), `questionNumber` (`#question-wrapper-{qid} .question-number strong`), `partId` (thuộc `.tab-pane` chứa câu đó), thời điểm, `answeredCount` (đếm `input[data-type="question-answer"]:checked`), cờ `isChange` (câu này đã có đáp án trước đó hay chưa).
  - **Không** ghi lựa chọn A/B/C/D trong Exam Mode. Chỉ ghi "đã trả lời". Nếu sau này cần đối chiếu đáp án ở Review Mode thì lấy từ trang chữa đề.
- **Độ tin cậy:** **Cao**. ✅ **Đã kiểm chứng bằng click thật:** listener capture nhận được `change` với `isTrusted: true`, và ô điều hướng có thêm class `done`.
- **Giới hạn:** Khi STUDY4 tự khôi phục bài (`#restore-test-btn`), các radio được gán `checked` bằng JS, nhiều khả năng **không** phát `change` (chưa thử). Cách xử lý: dùng MutationObserver trên `.test-questions-list` (class `done`, đã xác minh) làm nguồn dữ liệu thứ hai, và đếm lại radio `:checked` khi khởi động.

### QUESTION_MARKED *(bổ sung — không có trong danh sách gốc)*
- **Điều kiện:** Người dùng bấm vào số câu để đánh dấu review.
- **Phương pháp:** Nghe `click` trên `.question-number[data-markable]` rồi kiểm tra class `marked`, hoặc dùng MutationObserver trên `.test-questions-listitem`.
- **Độ tin cậy:** **Cao**. ✅ Đã kiểm chứng: click số câu thêm class `marked` vào cả `.question-number` lẫn ô điều hướng.
- **Giá trị:** Cho biết những câu người dùng **phân vân**. Đây là tín hiệu rất tốt để ôn tập ở Review Mode.

### QUESTION_REVIEWED
- **Điều kiện:** Ở trang chữa đề, người dùng mở "Giải thích chi tiết đáp án" hoặc "Hiện Transcript" của một câu. Hoặc ở trang kết quả, người dùng bấm `[Chi tiết]`.
- **Phương pháp:**
  - Trang chữa đề: nghe `click` (capture) trên `a[data-toggle=collapse][href^="#questionexplanation-"]` (lấy `qid` từ href) và `a[href^="#transcript-"]` (tìm `qid` qua `.question-item-wrapper` cha). Có thể kiểm tra thêm bằng MutationObserver theo class `show` của `.collapse`.
  - Trang kết quả: nghe `click` trên `a.result-answer-detail` / `a.result-question-item` và lấy `qid` từ `data-href` (`/q/{qid}/`).
- **Dữ liệu:** `qid`, `questionNumber`, `kind` (`explanation` | `transcript` | `detail`), thời điểm, trạng thái câu (`correct`/`wrong`/`unanswered`, lấy từ `.test-questions-listitem[data-qid]`).
- **Độ tin cậy:** **Cao** về cấu trúc (link và `qid` đã xác minh). Sự kiện click trên các link này chưa được ghi log thực tế.

### EXAM_SUBMITTED
- **Điều kiện:** Người dùng **tự** bấm `#submit-test` và form `form.test-form` được gửi đi.
- **Phương pháp:** Gắn listener `submit` ở `document` (capture). Nếu `event.defaultPrevented === false` sau khi tất cả handler đã chạy (kiểm tra bằng `setTimeout(0)`), xem như đã gửi. Đồng thời ghi lại một "ứng viên nộp bài" vào storage, kèm `testId` và `answeredCount`.
  - LAC **chỉ quan sát**: không gọi `preventDefault`, không gọi `submit()`, không click.
- **Dữ liệu:** `testId`, `submittedAt`, `answeredCount`, `totalQuestions`, `timeLeftMin` (`timeleft_value`), `elapsedSec`.
- **Độ tin cậy:** **TB**. ✅ **Đã quan sát luồng thật** và phát hiện: sự kiện `submit` phát **ngay khi bấm "NỘP BÀI" lần đầu**, *trước* hộp xác nhận React `dialog.modal.test-confirmation` ("Bạn có chắc muốn nộp bài?" Hủy / Nộp bài). Nếu người dùng bấm "Hủy" thì bài **chưa** nộp. Vì vậy `submit` chỉ là **ứng viên** (`SUBMIT_INTENT`). Trường hợp tự nộp khi hết giờ chưa kiểm chứng.
- **Quy tắc chốt:** EXAM_SUBMITTED chỉ được ghi khi có RESULT_AVAILABLE cùng `testId` trong vòng vài phút sau `SUBMIT_INTENT`. Đã xác minh: sau khi bấm "Nộp bài", server chuyển thẳng sang `/results/{resultId}/`.

### RESULT_AVAILABLE
- **Điều kiện:** Tải một trang có URL khớp `^/tests/(\d+)/[^/]+/results/(\d+)/` và trang không phải 404.
- **Phương pháp:** Page Detector. Ghép với "ứng viên nộp bài" đang chờ cùng `testId` để chốt phiên học.
- **Dữ liệu (selector đã xác minh, xem SELECTOR_MAP → `resultPage`):** `testId`, `resultId`, `scoreRatio` ("1/6"), `accuracy` ("33.3%"), `duration` ("0:01:23"), `correct`/`wrong`/`skipped`, bảng theo tag (đúng/sai/bỏ qua/% cùng danh sách số câu), danh sách đáp án (số câu, đáp án đúng, lựa chọn người dùng, trạng thái).
  - Về bản quyền: danh sách đáp án đúng là nội dung của STUDY4. LAC chỉ nên lưu **trạng thái đúng/sai/bỏ trống theo `qid`**, không lưu đáp án đúng.
- **Độ tin cậy:** **Cao** với Practice. Trang kết quả Full Test (điểm quy đổi) **chưa kiểm chứng**.
- **Nguồn thay thế đã xác minh:** Trang `/tests/analytics/` có bảng lịch sử (Ngày làm | Đề thi | Kết quả x/y | Thời gian | link `results/{id}`) và bảng độ chính xác theo tag. Khi người dùng mở trang thống kê, LAC có thể đối soát (sự kiện **ANALYTICS_SYNCED**, xem bên dưới).

### REVIEW_STARTED
- **Điều kiện:** Tải trang chữa đề.
- **Phương pháp:** Page Detector. URL `^/tests/(\d+)/[^/]+/results/(\d+)/details/` và trang **không** có `form.test-form`.
- **Dữ liệu:** `testId`, `resultId`, danh sách `qid` kèm trạng thái `correct`/`wrong`/`unanswered` (lấy từ `.test-questions-listitem`). Đây là đầu vào để LAC chuyển sang **Review Mode** và tạo danh sách câu sai cần ôn.
- **Độ tin cậy:** **Cao** (đã xác minh với Practice Part 1).

### KNOWLEDGE_SAVED
- **Điều kiện:** Người dùng chủ động lưu ghi chú hoặc kiến thức từ sidebar LAC.
- **Phương pháp:** Sự kiện **nội bộ của LAC** (UI của LAC phát ra), không phụ thuộc DOM của STUDY4.
- **Dữ liệu:** Ghi chú do người dùng viết, tham chiếu `{testId, qid, questionNumber, partLabel}`, loại kiến thức (vocab, grammar, collocation, paraphrase, tip), và một đoạn trích **ngắn** do người dùng tự bôi đen, nếu có.
- **Độ tin cậy:** **Cao**, vì LAC tự kiểm soát hoàn toàn.

### SESSION_ENDED
- **Điều kiện:** Xảy ra một trong các trường hợp:
  - (a) EXAM_SUBMITTED được xác nhận.
  - (b) `pagehide` trên trang làm bài mà không có nộp bài. Khi đó trạng thái là `ABANDONED_OR_PAUSED`, vì người dùng có thể quay lại.
  - (c) Không hoạt động quá N phút: tab bị ẩn và không có tương tác.
- **Phương pháp:** Kết hợp `pagehide` và `visibilitychange`, gửi một heartbeat định kỳ tới service worker (`chrome.storage` cùng thời điểm của sự kiện cuối).
- **Dữ liệu:** `endedAt`, `activeSec` (thời gian tab hiển thị **và** có tương tác hoặc audio đang phát), `idleSec`, `answeredCount/total`, `endReason`.
- **Độ tin cậy:** **Cao** với (b) và (c). Với (a) thì phụ thuộc vào EXAM_SUBMITTED.

### Các sự kiện bổ sung đề xuất

| Sự kiện | Kích hoạt | Phương pháp | Độ tin cậy |
|---|---|---|---|
| `PAGE_HIDDEN` / `PAGE_VISIBLE` | Rời tab / quay lại | `visibilitychange` | Cao |
| `AUDIO_PLAY` / `AUDIO_PAUSE` / `AUDIO_ENDED` | Audio Listening | listener capture trên `document` cho `play`/`pause`/`ended`, lọc `audio.post-audio-item` | Cao. Dùng để tính thời gian học Listening ngay cả khi người dùng không thao tác. |
| `TIMER_TICK` (nội bộ) | Mỗi 30–60 giây khi tab hiển thị | Đọc `input[name=timeleft_value]` hoặc `#timeleft` | Cao |
| `ANALYTICS_SYNCED` | Người dùng mở `/tests/analytics/` | Page Detector, đọc 2 bảng đã xác minh | Cao (cấu trúc), nhưng chỉ có khi người dùng tự mở trang này |

## 3. Bảng tổng hợp khả năng phát hiện

| Sự kiện | Phát hiện được? | Phương pháp chính | Độ tin cậy |
|---|---|---|---|
| SESSION_STARTED | ✅ | URL + `form.test-form` | Cao |
| PART_CHANGED | ✅ | MutationObserver class `#pills-tab .nav-link` | Cao |
| QUESTION_ANSWERED | ✅ | `change` (capture) trên radio + class `done` | Cao (đã thử bằng click thật) |
| QUESTION_MARKED | ✅ | class `marked` | Cao (đã thử) |
| QUESTION_REVIEWED | ✅ | click toggle giải thích/transcript, `[Chi tiết]` | Cao (cấu trúc) |
| EXAM_SUBMITTED | ✅ | `submit` (chỉ là ý định) + **bắt buộc** có trang kết quả | Cao khi ghép 2 tín hiệu; `submit` riêng lẻ là không đủ |
| RESULT_AVAILABLE | ✅ | URL `/results/{id}/` + `.result-score-details` | Cao (Practice) |
| REVIEW_STARTED | ✅ | URL `/results/{id}/details/` | Cao |
| KNOWLEDGE_SAVED | ✅ | Sự kiện nội bộ LAC | Cao |
| SESSION_ENDED | ✅ | `pagehide` + `visibilitychange` + idle | Cao |

## 4. Các tính toán ENGLISH OS phải tự làm

- **Thời gian học thực tế** = tổng khoảng thời gian tab hiển thị, trừ khoảng idle (không click, không gõ phím, audio không phát) dài quá 2 phút.
- **Thời gian theo Part** = tổng khoảng thời gian giữa các PART_CHANGED.
- **Tiến độ** = `answeredCount / totalQuestions`.
- **Thời gian còn lại**: đọc trực tiếp, không cần tính.
- **Gộp phiên** khi người dùng tải lại trang hoặc khôi phục bài.

## 5. Nguyên tắc an toàn khi lắng nghe sự kiện

1. Mọi listener đều **passive**: không `preventDefault`, không `stopPropagation`.
2. Không bao giờ gán `checked`, gọi `click()`, `submit()` hay `requestSubmit()` trên phần tử của STUDY4.
3. Debounce việc ghi storage (≥1 giây). Mỗi lần ghi chỉ ghi phần thay đổi.
4. Trong Exam Mode, không ghi nội dung câu hỏi hay đáp án vào storage.
