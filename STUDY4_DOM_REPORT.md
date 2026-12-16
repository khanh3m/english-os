# 01 — STUDY4_DOM_REPORT.md

**Dự án:** ENGLISH OS – Learn with LAC · **Hạng mục:** LAC AI Copilot · **Giai đoạn:** Phase 1 — Technical Discovery
**Ngày khảo sát:** 2026-12-16 · **Đề mẫu:** TOEIC LR Collection 1 Test 1 (Test ID `6852`)

---

## 0. Phương pháp và phạm vi khảo sát

| Hạng mục | Chi tiết |
|---|---|
| Công cụ | Trình duyệt tích hợp trong Claude desktop app (Chromium). Tiện ích Claude in Chrome **không kết nối được**, nên không dùng phiên Chrome của người dùng. |
| Đăng nhập | Người dùng tự đăng nhập STUDY4 trong trình duyệt của app. Claude không nhập mật khẩu. |
| Cách đọc | Chạy JavaScript **chỉ đọc** trên trang để lấy tên thẻ, id, class, thuộc tính và tối đa khoảng 25–60 ký tự văn bản mẫu. Không đọc cookie, localStorage, sessionStorage hay token. Không gọi API riêng. |
| Không làm | Không bấm "Bắt đầu" ở layout v2, không sao chép nội dung đề hàng loạt. |
| Bài nộp thử (theo yêu cầu người dùng) | **Cập nhật 2026-12-16:** người dùng yêu cầu Claude tự làm và nộp một bài để khảo sát trang kết quả và chữa đề. Claude làm **Practice Part 1** của đề 6852 (6 câu, không giới hạn thời gian), chọn đáp án tuỳ ý: câu 1 = A, câu 3 = C, câu 5 = A (có đánh dấu review), để trống câu 2, 4, 6. Kết quả 1/6, `resultId = 39997781`. Lượt làm này đã nằm trong thống kê STUDY4 của người dùng. |
| Kích thước viewport | Khoảng 545px (khung browser hẹp). Một số kết luận về bố cục desktop dựa vào **CSS media query đọc từ stylesheet**, không dựa vào quan sát trực tiếp ở màn hình rộng. |

### Quy ước trạng thái selector

- **VERIFIED**: đã thấy phần tử trong DOM thật, có số lượng hoặc mẫu HTML.
- **CSS-ONLY**: class này có trong stylesheet của STUDY4 nhưng **chưa thấy** trong DOM, vì trạng thái đó chưa xuất hiện (ví dụ chưa chọn đáp án, chưa nộp bài). Đây chỉ là ứng viên, cần xác minh lại.
- **UNVERIFIED**: chưa khảo sát được.

---

## 1. Cấu trúc website và route

### 1.1 Bảng route

| Trang | URL pattern | Page type | Test ID | Dấu hiệu nhận diện | Trạng thái |
|---|---|---|---|---|---|
| Trang chủ | `/` | `HOME` | — | `location.pathname === "/"` | VERIFIED (link trong menu) |
| Danh sách đề | `/tests/` , `/tests/{category}/` (vd `/tests/toeic/`), phân trang `?page=N` | `TEST_LIST` | — | `.testitem-wrapper` (60 thẻ/trang), `.pagination` | VERIFIED |
| Thông tin đề + chọn Part | `/tests/{testId}/{slug}/` | `TEST_INFO` | regex `^/tests/(\d+)/[^/]+/$` | `h1` trong `.practice-test-wrapper.contentblock`, `#test-info`, `#nav-practice`, `#nav-taketest` | VERIFIED |
| Chọn Part (tab trong trang thông tin đề) | cùng URL trên, tab `#nav-practice` | `TEST_INFO` | như trên | `form[action="/tests/{id}/practice/"]` chứa `input[name=part]` | VERIFIED |
| Bắt đầu / đang làm (Practice) | `/tests/{testId}/practice/?part={partId}&part=...&time_limit={phút}&layout=` | `EXAM_PRACTICE` | regex `^/tests/(\d+)/practice/` | `form.test-form` | VERIFIED |
| Bắt đầu / đang làm (Full test, layout mặc định) | `/tests/{testId}/start/?layout=` | `EXAM_FULL` | regex `^/tests/(\d+)/start/` | `form.test-form`, `#test-content` | VERIFIED |
| Full test layout "TOEIC Test v2" | `/tests/{testId}/start/?layout=toeic-v2` | `EXAM_FULL_V2` | như trên | `#toeic-test-root` (không có `form.test-form`) | PARTIAL (chỉ thấy màn chờ "Bắt đầu") |
| Nộp bài | `POST /tests/{testId}/finish/?{query giống trang làm bài}` | (hành động, không phải trang) | — | thuộc tính `action` của `form.test-form` | VERIFIED (chỉ đọc `action`, **không** gửi) |
| Kết quả | `/tests/{testId}/{slug}/results/{resultId}/` | `RESULT` | regex `^/tests/(\d+)/[^/]+/results/(\d+)/$` | `.result-score-details`, title bắt đầu bằng "Kết quả thi:" | **VERIFIED** (Practice). Sau khi xác nhận nộp, server chuyển thẳng sang trang này. Riêng link kết quả cũ của đề 4699 trả 404, có lẽ đề đã bị gỡ. |
| Chữa đề (đáp án chi tiết) | `/tests/{testId}/{slug}/results/{resultId}/details/` | `REVIEW` | regex `^/tests/(\d+)/[^/]+/results/(\d+)/details/` | title "Đáp án chi tiết: …", `#test-content` **không có** `form.test-form`, `input[type=radio][disabled]` | **VERIFIED** (Practice Part 1) |
| Chi tiết 1 câu (iframe trong modal) | `/tests/{testId}/results/{resultId}/q/{qid}/?view=embed` | `REVIEW_EMBED` | — | mở bằng `[Chi tiết]` → `#result-modal` | VERIFIED (link). Nội dung iframe chưa đọc. |
| Làm lại câu sai | `/tests/{testId}/{slug}/results/{resultId}/retake/` | `EXAM_RETAKE` | — | — | Chỉ thấy link, không mở. STUDY4 ghi chú rằng làm lại câu sai không ảnh hưởng điểm trung bình. |
| Lịch sử luyện tập | nằm trong trang thống kê; link "Xem tất cả >>" | `ANALYTICS` | — | bảng "Danh sách đề thi đã làm" | VERIFIED (cấu trúc) |
| Thống kê năng lực | `/tests/analytics/` , `/tests/analytics/u/{userId}/?exam={examTypeId}` , lọc `?qdays=` | `ANALYTICS` | — | `h1` "Thống kê kết quả luyện thi", `canvas#analytics-chart1` | VERIFIED |
| Tài khoản | `/my-account/`, `/my-account/courses/` | `ACCOUNT` | — | — | Thấy link, **không** mở (không cần cho LAC) |
| Đăng nhập / thoát | `/login/?next=...`, `/logout/` | `AUTH` | — | đã đăng nhập ⇔ không còn `a[href^="/login/"]` và có `a[href="/logout/"]` | VERIFIED |

### 1.2 Phát hiện quan trọng về route

1. **Practice và Full Test phân biệt được ngay từ URL**: có `/practice/` hay `/start/`.
2. **Part ID là số riêng của từng đề**, không phải 1–7. Với đề 6852: Part 1 → `19042`, Part 2 → `19043`, … Part 7 → `19048`. Muốn biết "Part mấy" phải đọc nhãn tab (`#pills-tab .nav-link` có chữ "Part 1"…), không suy ra từ ID.
3. **`layout=toeic-v2` là một ứng dụng khác hẳn**: gốc là `#toeic-test-root` và class dạng CSS Modules có hash (`_root_4mh57_1`, `_card_4mh57_12`…). Các class này **thay đổi mỗi lần build**, nên giai đoạn 1 nên chỉ hỗ trợ layout mặc định.
4. Có thẻ `<meta name="turbolinks-cache-control">`, nhưng **không có** `window.Turbolinks` hay `window.Turbo`. Qua các lần điều hướng trong khảo sát, các trang đều tải lại toàn bộ. Dù vậy, lớp phát hiện trang vẫn nên chịu được trường hợp chuyển trang mà không tải lại.
5. Nền tảng: jQuery 3.7.1 và Bootstrap (dùng `data-toggle="tab"`). Trang có nhiều script theo dõi của bên thứ ba (Google, Facebook, TikTok, Yandex…), nhưng không ảnh hưởng đến LAC.
6. **STUDY4 có tiện ích Chrome riêng** (`/extension/download/`) để tra từ điển và tạo flashcard. Trong trang làm bài cũng có sẵn công cụ highlight / Note / Flashcard / Tra từ (`.highlight-icon.highlight-note`, `.highlight-flashcard`, `.highlight-search`) và một popup từ điển cố định (`.jqdictionary-wrapper`). LAC **không nên làm trùng** các chức năng này và cần tránh đè lên chúng.

---

## 2. Trang thông tin đề (`TEST_INFO`) — VERIFIED

```
div.practice-test-wrapper.contentblock
├── div > span.tag.gray            ("TOEIC")
├── h1#{slug}                      (tên đề: "TOEIC LR Collection 1 Test 1")
├── ul.nav.nav-horizontal.nav-pills
└── div#nav-tabContent.tab-content
    └── div#test-info.tab-pane      (thời lượng | số phần | số câu | số bình luận)
        └── ul.nav.nav-tabs  → a[href="#nav-practice"] "Luyện tập", a[href="#nav-taketest"] "Làm full test", a[href="#test-comments"] "Thảo luận"
            ├── div#nav-practice
            │   └── form[action="/tests/{id}/practice/"][method=get]
            │       ├── div.form-check > input#part-{partId}.form-check-input[type=checkbox][name=part][value={partId}]
            │       │   └── div.checkbox-group-content > label.form-check-label[for=part-{partId}] ("Part 1 (6 câu hỏi)")
            │       │       └── div > span.tag.gray   ("[Part 1] Tranh tả người" …)  ← tag dạng câu hỏi
            │       ├── select[name=time_limit]  ("" | 5 … 135 phút)
            │       ├── select[name=layout]      ("" Mặc định | "toeic-v2")
            │       └── button[type=submit]
            └── div#nav-taketest
                └── form[action="/tests/{id}/start/"][method=get] → select[name=layout], button[type=submit]
```

**Dữ liệu đọc được (công khai):** tên đề, thời lượng (120 phút), số phần (7), số câu (200), danh sách Part kèm số câu, và **tag phân loại dạng câu hỏi theo Part**. Tag này rất hữu ích cho Knowledge Bank vì có sẵn taxonomy của STUDY4.

Khi đã đăng nhập, với đề chưa làm lần nào, trang này **không** hiện bảng kết quả cá nhân (không có `table`). Với đề đã làm thì chưa kiểm chứng.

---

## 3. Trang làm bài — layout mặc định (`EXAM_FULL` / `EXAM_PRACTICE`) — VERIFIED

### 3.1 Khung tổng thể

```
form.test-form[method=post][action="/tests/{id}/finish/?{query}"]
│   hidden: uid, start_time, end_time, time_limit, timeleft_value, extra_data, csrfmiddlewaretoken
└── div.test-wrapper                         (display:flex; row — xuống dòng khi ≤768px)
    ├── div#test-content.test-content.contentblock
    │   ├── div.highlight-toggle-box         ("Highlight nội dung", z-index 101)
    │   ├── div.context-wrapper              ← FULL TEST: chứa trình phát audio duy nhất của cả đề
    │   │   └── div.context-content.context-audio > div.plyr.plyr--audio… > audio.post-audio-item[preload=none] > source[src]
    │   ├── ul#pills-tab
    │   │   └── li > a#pills-{partId}-tab.nav-link(.active)[href="#partcontent-{partId}"]  ("Part 1" … "Part 7")
    │   └── div#pills-tabContent
    │       └── div#partcontent-{partId}.tab-pane(.active.show)   ×7
    │           ├── div.context-wrapper
    │           ├── div.test-questions-wrapper    → các câu hỏi (mục 3.2)
    │           └── div.nextpart-wrapper > a.nextpart[data-nextpart_id={partId kế}]  ("TIẾP THEO"; Part 7 không có)
    └── div#test-navigation.test-navigation   (≥768px: rộng 200px, nằm BÊN PHẢI nội dung)
        └── div#test-navigation__inner
            ├── div.timeleft-wrapper > span#timeleft.timeleft     ("119:34")
            ├── button#submit-test[type=submit]                   ("NỘP BÀI")
            ├── span.link ("Khôi phục/lưu bài làm") + div#restoreTest.collapse
            │   ├── div#legacy-save-status, div#legacy-persistence-error
            │   ├── div#restore-test-btn, div#save-test-btn
            ├── p.text-warning   ("…click vào số thứ tự câu hỏi trong bài để đánh dấu review")
            └── div.test-questions-list
                └── div.test-questions-list-part ×7
                    ├── h6#part-{1..7}
                    └── div.test-questions-list-wrapper
                        └── span#test-questions-lisitem-{qid}.test-questions-listitem[data-qid]  ("1" …)
                            (lưu ý: id viết sai chính tả "lisitem" — đúng như DOM thật)
```

**Số lượng đo được (Full test, đề 6852):**

| Selector | Số lượng | Ghi chú |
|---|---|---|
| `.question-wrapper` / `[id^=question-wrapper-]` | 200 | đúng bằng số câu |
| `.question-item-wrapper` | 200 | |
| `.question-number` | 200 | |
| `.question-answers` | 200 | |
| `.question-text` | 159 | một số câu (vd Part 1, 2) không có chữ trong `.question-text` |
| `.question-group-wrapper` | 42 | nhóm câu Part 3, 4, 6, 7 |
| `input[type=radio]` | 775 | = 175×4 + 25×3 → **Part 2 có 3 lựa chọn** |
| `audio` | 1 (full test) / 6 (practice Part 1+5) | xem 3.4 |
| `img` | 16 | |
| `.context-wrapper` | 250 | class này dùng ở **nhiều cấp**, không dùng làm mốc duy nhất được |

### 3.2 Một câu hỏi đơn (Part 1, 2, 5)

```html
<div class="question-item-wrapper">
  <div class="context-wrapper">
    <div class="context-content context-image"><img class="lazyel" data-src="https://s4-media1.study4.com/…jpg" src="/media/…jpg"></div>  <!-- Part 1 -->
  </div>
  <div class="question-wrapper" data-qid="310880" id="question-wrapper-310880">
    <div class="question-number" data-qid="310880" data-markable="true"><strong>1</strong></div>
    <div class="question-content text-highlightable">
      <div class="question-text"><p>…</p></div>
      <div class="question-answers">
        <div class="form-check">
          <input data-type="question-answer" class="form-check-input" data-qid="310880"
                 type="radio" name="question-310880" id="question-310880-A" value="A">
          <label class="form-check-label" for="question-310880-A">A. …</label>
        </div>
        <!-- B, C, D -->
      </div>
    </div>
  </div>
</div>
```

- **qid** (ID câu hỏi trong CSDL STUDY4): `data-qid`. Đây là khoá ổn định nhất để liên kết giữa câu hỏi, đáp án và ô điều hướng.
- **Số thứ tự câu**: `.question-number > strong` (1–200).
- **Lựa chọn**: `input[type=radio][name="question-{qid}"]`, `value` = `A|B|C|D`.
- **Trạng thái đã chọn**: `input[name="question-{qid}"]:checked`. Selector đúng chuẩn CSS, nhưng chưa thử bằng cách chọn đáp án vì không được can thiệp.
- **Đánh dấu review**: `.question-number[data-markable="true"]`. Bấm vào số câu sẽ thêm class `marked` (VERIFIED, xem 3.5b).

### 3.3 Nhóm câu hỏi

**Part 3/4 (hội thoại/bài nói, 3 câu/nhóm):**
```
div.question-group-wrapper
├── div.context-wrapper                 (ngữ cảnh chung: ảnh/bảng nếu có)
└── div.questions-wrapper.two-cols
    └── div.question-item-wrapper ×3 → div.question-wrapper#question-wrapper-{qid} …
```

**Part 7 (đọc hiểu, 2 cột):**
```
div.question-group-wrapper
└── div.question-twocols
    ├── div.question-twocols-left  > div.context-wrapper > div.context-content.text-highlightable   ← ĐOẠN VĂN READING
    └── div.question-twocols-right > div.questions-wrapper > div.question-item-wrapper ×N
```

Part 6: có `.question-group-wrapper`. Chưa đọc chi tiết cấu trúc con, khả năng cao giống Part 7.

### 3.4 Audio

- **Full test:** chỉ **1** thẻ `audio.post-audio-item` cho cả bài, nằm trong `#test-content > .context-wrapper > .context-content.context-audio > .plyr`. Player là thư viện **Plyr**, `controls=false`, `autoplay=false`, `preload=none`. File nằm trên `s4-media1.study4.com`.
- **Practice:** mỗi câu Listening có audio riêng, nằm trong `#partcontent-{partId}`. Ví dụ Part 1 có 6 audio.
- LAC **chỉ được lắng nghe** các sự kiện `play`/`pause`/`ended` (dùng listener ở pha capture). Không được điều khiển, tải xuống hay chèn phần tử vào trong `.plyr`.

### 3.5 Đồng hồ và trường ẩn của form

| Trường | Giá trị đo được | Ý nghĩa (suy luận từ giá trị) |
|---|---|---|
| `start_time` | `1797405905.911` | Unix timestamp (giây) lúc mở trang |
| `end_time` | `0` | được điền khi nộp |
| `time_limit` | `120.0` (full) / `0` (practice không giới hạn) | phút |
| `timeleft_value` | `119.85` | phút còn lại, **cập nhật theo thời gian thực** |
| `#timeleft` | `"119:34"` (full) | Full test: đếm ngược. Practice không giới hạn thì nhãn đổi thành "Thời gian làm bài: 00:00" (đếm lên) |
| `uid`, `extra_data`, `csrfmiddlewaretoken` | — | **LAC không đọc.** `uid` có thể là định danh lượt làm, `csrf` là token bảo mật. |

### 3.5b Trạng thái khi làm bài — VERIFIED bằng thao tác thật

| Hành động | Thay đổi DOM / sự kiện quan sát được |
|---|---|
| Click chọn đáp án | Phát sự kiện `change` gốc (`isTrusted: true`), listener ở pha capture của `document` nhận được. Ô điều hướng `#test-questions-lisitem-{qid}` có thêm class **`done`**. |
| Click số câu (`.question-number`) | Số câu có thêm class **`marked`**, ô điều hướng có thêm class **`marked`** (`test-questions-listitem done marked`). |
| Click "NỘP BÀI" (`#submit-test`) | ⚠️ Sự kiện `submit` của `form.test-form` **phát ngay lần click đầu**, trước khi người dùng xác nhận. Sau đó STUDY4 mở hộp xác nhận `dialog.modal.test-confirmation`, nằm trong `#legacy-test-persistence-root` (component React, class có hash `_dialog_16kl3_1`), với tiêu đề "Bạn có chắc muốn nộp bài?" và 2 nút "Hủy" / "Nộp bài". |
| Bấm "Nộp bài" trong hộp xác nhận | POST tới `/tests/{id}/finish/…`, sau đó **chuyển hướng tới `/tests/{id}/{slug}/results/{resultId}/`**. |

⇒ Sự kiện `submit` **không** có nghĩa là đã nộp bài, vì người dùng còn có thể bấm "Hủy". Bằng chứng chắc chắn duy nhất là tải được trang `/results/{resultId}/`.

### 3.6 Các class trạng thái lấy từ stylesheet (ban đầu là CSS-ONLY; cột "Cập nhật" ghi kết quả xác minh sau khi nộp bài)

| Class | Áp dụng cho | Ý nghĩa | Cập nhật |
|---|---|---|---|
| `.test-questions-listitem.done` | ô điều hướng | đã trả lời | **VERIFIED** |
| `.test-questions-listitem.marked` | ô điều hướng | đánh dấu review | **VERIFIED** |
| `.question-number.marked` | số câu | đánh dấu review | **VERIFIED** |
| `.test-questions-listitem.correct` / `.wrong` / `.unanswered` | ô điều hướng trang chữa đề | đúng / sai / bỏ trống | **VERIFIED** |
| `.question-number.correct` / `.wrong` | số câu | — | **Không xuất hiện** ở trang chữa đề (0 phần tử) |
| `input[type=radio].correct` / `.wrong` | radio trang chữa đề | **lựa chọn của người dùng**: đúng thì `.correct`, sai thì `.wrong`. Radio của đáp án đúng **không** có class riêng. | **VERIFIED** |
| `.context-transcript` | câu hỏi | transcript Listening | **VERIFIED** |
| `.question-explanation-wrapper` | câu hỏi | giải thích / dịch nghĩa | **VERIFIED** |
| `.result-stats-*`, `.result-score-box`, `.text-correct`, `.text-wrong`, `.result-question-item.correct/.wrong` | trang kết quả | khối thống kê | **VERIFIED** (xem mục 5) |

Các class `.app-view .app-result-*` (ví dụ `.app-result-concept`, `.app-result-chip.is-correct`, `.app-result-tip`) cũng có trong stylesheet. Đây có thể là giao diện kết quả dành cho **webview của ứng dụng di động**. Nếu web cũng dùng các class này thì trang kết quả có cả "chủ điểm kiến thức (concept)" và "mẹo (tip)", nhưng điều này **chưa xác minh**.

### 3.7 Bố cục và lớp phủ (cho sidebar)

- `.test-wrapper { display:flex; flex-direction:row }`; ở `max-width:768px` thì `flex-wrap:wrap`.
- `.test-navigation`: ở ≥768px có `width:200px; margin-left`, nằm **cạnh phải** nội dung, `z-index:99`. ⚠️ Một sidebar 340–380px chèn đè ở mép phải **sẽ che bảng điều hướng và nút NỘP BÀI** (xem tài liệu 04).
- Phần tử cố định (`position:fixed`) đang có: `.topnav1.topnav-wrapper` (thanh menu trên), `.jqdictionary-wrapper` (từ điển STUDY4), `.site-elevator` (nút cuộn lên đầu), các modal Bootstrap `#site-modal-lg`, `#site-modal-md`, `#highlight-modal`. Giá trị `z-index` lớn nhất trên trang là `9999999`.

---

## 4. Trang thống kê và lịch sử (`ANALYTICS`) — VERIFIED (cấu trúc)

```
div.container
├── h1  "Thống kê kết quả luyện thi"
├── ul.nav.nav-tabs > a.nav-link[href="/tests/analytics/u/{userId}/?exam={id}"]   ("TOEIC" …)
└── div.col-12.col-md-9
    ├── form > select[name=qdays]  ("all","3D","7D","30D","60D","90D","6T","1N"); mặc định 30 ngày gần nhất
    ├── div.result-score-box-wrapper
    │   └── div.result-score-box ×3 → div.result-score-icontext (nhãn) + div.result-score-text (giá trị) + span (đơn vị)
    │       ("Số đề đã làm", "Thời gian luyện thi" (phút), "Điểm mục tiêu")
    ├── ul.nav.nav-horizontal.nav-pills → a[href="#nav-section2"] "Listening", a[href="#nav-section1"] "Reading"
    └── div#nav-tabContent-sections.analytics-section-wrapper.tab-content
        └── div#nav-section{1|2}.tab-pane
            ├── canvas#analytics-chart1
            ├── table.table.table-sm.table-striped     ← LỊCH SỬ: Ngày làm | Đề thi (+ span.result-badge-practice "Luyện tập", "Part 6"…) | Kết quả ("x/y") | Thời gian làm bài ("h:mm:ss") | a[href=".../results/{resultId}/"] "Xem chi tiết"
            └── div#nav-tabContent > div#nav-partpart-{n}.tab-pane
                └── table.table.table-sm.table-striped ← THEO TAG: Phân loại câu hỏi ("[Grammar] Đại từ") | Số câu đúng | Số câu sai | Độ chính xác (%)
```

- Badge chế độ: `.result-badge-practice` (Luyện tập / Part), và trong CSS còn có `.result-badge-full`, `.result-badge-highlighted`.
- Đây là **nguồn dữ liệu kết quả đáng tin cậy nhất đã xác minh**: ngày, tên đề, chế độ, các Part đã làm, số câu đúng/tổng, thời gian làm, link kết quả, cùng **độ chính xác theo từng tag dạng câu hỏi**. Toàn bộ là dữ liệu của chính người dùng, hiển thị dạng bảng.
- ⚠️ URL `/tests/analytics/u/{userId}/` chứa **ID người dùng**. LAC không cần lưu giá trị này.

---

## 5. Trang kết quả (`RESULT`) — VERIFIED (Practice)

URL: `/tests/{testId}/{slug}/results/{resultId}/`. Ví dụ đã khảo sát: `/tests/6852/toeic-lr-collection-1-test-1/results/39997781/`. Tiêu đề trang: "Kết quả thi: {tên đề} - STUDY4".

```
div.contentblock
├── div.alert.alert-warning / .alert-success       (nhắc tạo mục tiêu, mẹo flashcard)
├── h1.h2.mb-3      "Kết quả luyện tập: {tên đề}" + "Part 1"   ← Practice ghi "luyện tập"; Full test: CHƯA KIỂM CHỨNG
├── div.mb-3        → a "Xem đáp án" (href="#result-answers"), a "Tới trang đề thi"
├── div.result-score-details
│   └── div.row
│       ├── div.col-md-3 > div.result-stats-box
│       │   └── div.result-stats-item ×3
│       │       ├── span.result-stats-icon.ph.ph-check   + span.result-stats-label "Kết quả làm bài"          + span.result-stats-text "1/6"
│       │       ├── span.result-stats-icon.ph.ph-target  + …label "Độ chính xác (#đúng/#tổng)"                 + …text "33.3%"
│       │       └── span.result-stats-icon.ph.ph-clock   + …label "Thời gian hoàn thành"                       + …text "0:01:23"
│       └── div.col-md-9 > div.row > div.col ×3 > div.result-score-box
│           ├── div.result-score-icontext.text-correct    "Trả lời đúng" + div.result-score-text "1" + div.result-score-sub "câu hỏi"
│           ├── div.result-score-icontext.text-wrong      "Trả lời sai"  + … "2"
│           └── div.result-score-icontext.text-unanswered "Bỏ qua"       + … "3"
├── h4 "Phân tích chi tiết"
├── ul.nav.nav-horizontal.nav-pills → a[href="#nav-partpart-{n}"] "Part 1", a[href="#nav-overview"] "Tổng quát"
├── div#nav-tabContent.tab-content
│   └── div#nav-partpart-{n} | div#nav-overview  > div.table-wrapper > table.table.table-striped
│       thead: Phân loại câu hỏi | Số câu đúng | Số câu sai | Số câu bỏ qua | Độ chính xác | Danh sách câu hỏi
│       tbody tr: "[Part 1] Tranh tả người" | 1 | 0 | 1 | 100.00% |
│                 a.result-question-item(.correct|.wrong| rỗng=bỏ trống)[data-href="/tests/{id}/results/{rid}/q/{qid}/?view=embed"] "3"
├── h4 "Đáp án" + a "Xem chi tiết đáp án" (…/details/) + a "Làm lại các câu sai" (…/retake/)
├── h5#part-{n}
└── div.result-answers-list
    └── div.result-answers-item
        ├── span.question-number > strong "1"
        ├── span > span.text-answerkey "A"  ":"  i.mr-1 "A" (lựa chọn của người dùng | "chưa trả lời")
        │         + span.text-correct.ph.ph-check | span.text-wrong.ph.ph-x | span.text-unanswer.ph.ph-minus
        └── a.result-answer-detail[data-toggle=modal][data-target="#result-modal"][data-href=".../q/{qid}/?view=embed"] "[Chi tiết]"
```

**Dữ liệu STUDY4 hiển thị sẵn trên trang kết quả (Practice):** số câu đúng/tổng, độ chính xác, thời gian hoàn thành, số câu đúng/sai/bỏ qua, bảng theo **tag dạng câu hỏi** (đúng/sai/bỏ qua/%/danh sách câu), và **đáp án đúng của mọi câu** kèm lựa chọn của người dùng.

**Không có ở Practice:** điểm TOEIC quy đổi và điểm Listening/Reading. Theo trang thông tin đề, điểm quy đổi chỉ có ở chế độ Full Test. Cấu trúc trang kết quả Full Test **chưa kiểm chứng**.

Chú thích: class bỏ trống là `.text-unanswered` ở khối tổng và `.text-unanswer` (không có "ed") ở danh sách đáp án. Đây là hai class khác nhau, đúng như DOM thật.

## 6. Trang chữa đề (`REVIEW`) — VERIFIED (Practice Part 1)

URL: `/tests/{testId}/{slug}/results/{resultId}/details/`. Tiêu đề trang: "Đáp án chi tiết: {tên đề} - STUDY4".

Trang dùng **lại khung của trang làm bài** (`#test-content`, `#pills-tab`, `#pills-tabContent`, `.question-wrapper`, `#test-navigation`), nhưng có các khác biệt sau:
- **Không** có `form.test-form`, `#timeleft` hay `#submit-test`. Đây là cách phân biệt trang chữa đề với trang làm bài.
- Mọi radio đều có `disabled`. Lựa chọn của người dùng có `checked`, kèm class `.correct` (chọn đúng) hoặc `.wrong` (chọn sai).
- Ô điều hướng có class `.correct` / `.wrong` / `.unanswered`.

```
div.question-item-wrapper
├── div.context-wrapper.text-searchable
│   ├── div.context-content.context-audio > div.plyr > audio.post-audio-item      (mỗi câu 1 audio)
│   ├── div.context-content.context-image > img.lazyel
│   └── div.context-content.context-transcript.text-highlightable                 ← TRANSCRIPT
│       ├── p > a[data-toggle=collapse][href="#transcript-{uuid}"]  "Hiện Transcript"
│       └── div#transcript-{uuid}.collapse > div > p  "(A) A man is …"           (ẩn mặc định, có sẵn trong DOM)
├── div.question-wrapper#question-wrapper-{qid}[data-qid]
│   ├── div.question-number > strong
│   └── div.question-content.text-highlightable
│       ├── div.question-text
│       ├── div.question-answers > div.form-check > input.form-check-input[disabled](.correct|.wrong)[checked?] + label
│       └── div.mt-2.text-success  "Đáp án đúng: D"        ← CHỈ có khi người dùng sai hoặc bỏ trống
└── div.question-explanation-wrapper                                             ← GIẢI THÍCH
    ├── p > a[data-toggle=collapse][href="#questionexplanation-{qid}"]  "Giải thích chi tiết đáp án"
    └── div#questionexplanation-{qid}.collapse.text-highlightable
        ├── p > b  "Dịch nghĩa:"                                                  ← BẢN DỊCH TIẾNG VIỆT
        └── div > p  "(A) Một người đàn ông đang …"
```

**Xác định đúng/sai cho từng câu (đã kiểm chứng trên 6 câu):**

| Trường hợp | Radio | `.text-success` | Ô điều hướng |
|---|---|---|---|
| Đúng | lựa chọn `checked` + `.correct` | không có | `.correct` |
| Sai | lựa chọn `checked` + `.wrong` | "Đáp án đúng: X" | `.wrong` |
| Bỏ trống | không radio nào `checked` | "Đáp án đúng: X" | `.unanswered` |

**Có trong Part 1:** transcript (tiếng Anh) và "Dịch nghĩa" (tiếng Việt). Cả hai đã có sẵn trong DOM, chỉ bị thu gọn bằng `.collapse`.

**Không thấy trong Part 1:** từ vựng, ngữ pháp, collocations, paraphrases, mẹo làm bài, tag theo từng câu (`.tag` = 0). Phần giải thích của Part 5/6/7 **có thể** có thêm mục (ví dụ phân tích ngữ pháp), nhưng **chưa kiểm chứng** vì chỉ làm Part 1.

**Công cụ có sẵn của STUDY4 trên trang chữa đề:** highlight, Note, Flashcard, Tra từ (`.highlight-action`). STUDY4 tự hỗ trợ ghi chú và tạo flashcard từ highlight, nên LAC cần bổ sung chứ không thay thế các công cụ này.

## 7. Selector đã xác minh và chưa xác minh — tóm tắt

**Đã xác minh:** toàn bộ trang làm bài (layout mặc định), bao gồm trạng thái `.done`/`.marked` và hộp xác nhận nộp bài; trang kết quả Practice (mục 5); trang chữa đề Practice Part 1 (mục 6); trang thống kê (mục 4).

**Chưa xác minh:** trang kết quả **Full Test** (điểm quy đổi, điểm L/R); trang chữa đề Part 2–7 (giải thích có thêm mục gì không); nội dung iframe `?view=embed`; toàn bộ layout `toeic-v2` sau khi bấm "Bắt đầu"; trang `retake`.

Chi tiết từng selector và trạng thái của nó nằm trong `STUDY4_SELECTOR_MAP.json`.
