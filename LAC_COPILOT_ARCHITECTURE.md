# 04 — LAC_COPILOT_ARCHITECTURE.md

Đây là đề xuất kiến trúc cho **LAC AI Copilot**, một Chrome Extension Manifest V3 chạy trên STUDY4. Tài liệu chỉ ở mức thiết kế: chưa có backend và chưa gọi AI API. Mọi selector tham chiếu tới `STUDY4_SELECTOR_MAP.json`.

---

## 1. Nguyên tắc thiết kế

1. **Quan sát, không can thiệp.** LAC không chọn đáp án, không nộp bài, không sửa DOM câu hỏi.
2. **Event-driven.** Chỉ dùng listener và MutationObserver có phạm vi hẹp. Không quét toàn trang theo chu kỳ.
3. **Local-first.** Toàn bộ dữ liệu nằm trên máy người dùng. Không gửi ra máy chủ ngoài trong giai đoạn này.
4. **Selector tách khỏi code.** Code chỉ đọc selector từ một file cấu hình (`selectors.json`, sinh ra từ SELECTOR_MAP). Khi STUDY4 đổi giao diện thì chỉ cần sửa file này.
5. **Hỏng thì im lặng.** Nếu không tìm thấy selector, LAC chuyển sang chế độ "chỉ ghi thời gian", hiện một cảnh báo nhỏ trong sidebar, và **không bao giờ** làm hỏng trang STUDY4.
6. **Quyền tối thiểu.**
7. **Không lưu nội dung đề.** Kho kiến thức chỉ chứa ghi chú của người dùng, tham chiếu `{testId, qid}`, và đoạn trích ngắn do chính người dùng chọn.

---

## 2. Sơ đồ tổng thể

```
┌──────────────────────────── study4.com tab ────────────────────────────┐
│  Content Script (isolated world)                                       │
│   ├─ PageDetector ──► pageType, testId, mode                           │
│   ├─ DomObserver  ──► MutationObserver (#pills-tab, .test-questions-list)│
│   ├─ EventCollector ► DOM events (change/submit/play/visibility/pagehide)│
│   ├─ SessionTracker ► gộp sự kiện thành phiên học, đếm thời gian       │
│   ├─ ReviewAnalyzer ► (Review Mode — chờ xác minh DOM)                 │
│   └─ MascotHost (Shadow DOM) ► nút mascot LAC + animation              │
│            │ chrome.runtime.sendMessage / Port                         │
└────────────┼───────────────────────────────────────────────────────────┘
             ▼
┌──────── Background Service Worker ────────┐      ┌──── Side Panel (extension page) ────┐
│  EventQueue (persist → storage)           │◄────►│  Sidebar UI (340–380px)              │
│  StorageService (chrome.storage + IDB)    │      │  LAC Animation Controller            │
│  SyncEngine (export/import ENGLISH OS)    │      │  Exam Mode / Review Mode views       │
│  SidePanel controller                     │      │  Ghi chú, Knowledge Bank             │
└───────────────────────────────────────────┘      └──────────────────────────────────────┘
```

---

## 3. Manifest V3 (đề xuất)

```json
{
  "manifest_version": 3,
  "name": "LAC AI Copilot",
  "version": "0.1.0",
  "description": "Trợ lý học TOEIC cá nhân của ENGLISH OS trên STUDY4",
  "permissions": ["storage", "sidePanel"],
  "host_permissions": ["https://study4.com/*"],
  "background": { "service_worker": "background.js", "type": "module" },
  "content_scripts": [{
    "matches": ["https://study4.com/*"],
    "js": ["content.js"],
    "run_at": "document_idle"
  }],
  "side_panel": { "default_path": "sidepanel.html" },
  "action": { "default_title": "LAC AI Copilot" },
  "web_accessible_resources": [{
    "resources": ["assets/lac/*"],
    "matches": ["https://study4.com/*"]
  }]
}
```

**Các quyền không xin (cố ý):** `cookies`, `webRequest`, `tabs`, `history`, `scripting` (đã có content_scripts tĩnh nên không cần), `<all_urls>`, `downloads` (xuất file bằng `<a download>` từ trang extension, không cần quyền này), `unlimitedStorage` (chỉ thêm khi Knowledge Bank thực sự lớn).

**Phạm vi khớp URL:** có thể thu hẹp `matches` thành `https://study4.com/tests/*` để LAC chỉ chạy ở khu vực đề thi.

---

## 4. Các thành phần

### 4.1 Page Detector (content script)
- Input: `location.pathname`, `location.search`, và sự có mặt của các phần tử mốc.
- Output: `{ pageType, testId, mode, layout, partIds, resultId }`.
- Bảng luật lấy từ `routes` trong SELECTOR_MAP. Thứ tự kiểm tra: `examFull` → `examPractice` → `result` → `analytics` → `testInfo` → `testList` → `OTHER`.
- `layout=toeic-v2` trả về `EXAM_FULL_V2`. Với loại trang này chỉ theo dõi thời gian và visibility.
- Gọi lại khi có `popstate` (phòng trường hợp STUDY4 chuyển sang SPA sau này).

### 4.2 DOM Observer
- **Observer 1:** `#pills-tab`, `attributes:true, attributeFilter:['class'], subtree:true` → PART_CHANGED.
- **Observer 2 (tuỳ chọn, sau khi xác minh `.done`/`.marked`):** `.test-questions-list`, `attributeFilter:['class'], subtree:true`.
- **Không** observe `#test-content` với subtree.
- Ngắt tất cả observer khi `pagehide`.

### 4.3 Event Collector
- Listener ở `document`, capture, passive: `change` (radio), `submit` (form), `play`/`pause`/`ended` (audio), `click` (`.question-number[data-markable]`, `#restore-test-btn`), `visibilitychange`, `pagehide`, các sự kiện tương tác (`pointerdown`, `keydown`, throttle 10 giây) để đo idle.
- Chuẩn hoá thành event `{ type, ts, testId, payload }`, gửi cho SessionTracker.

### 4.4 Session Tracker
- Một **máy trạng thái** cho mỗi phiên: `IDLE → ACTIVE ⇄ PAUSED (hidden/idle) → SUBMITTED_PENDING → COMPLETED | ABANDONED`.
- Khoá gộp phiên: `testId + mode + sorted(partIds)`. Nếu mở lại trong vòng 30 phút thì tiếp tục phiên cũ.
- Lưu snapshot vào `chrome.storage.session` (mất khi đóng trình duyệt) và snapshot cuối cùng vào `chrome.storage.local`.
- Cấu trúc phiên:
```json
{
  "sessionId": "uuid",
  "testId": 6852, "testTitle": "TOEIC LR Collection 1 Test 1",
  "mode": "FULL|PRACTICE", "layout": "", "partIds": [19042],
  "startedAt": 0, "endedAt": 0, "activeSec": 0, "idleSec": 0,
  "perPartSec": { "19042": 0 },
  "answeredCount": 0, "totalQuestions": 200, "markedQids": [],
  "timeLimitMin": 120, "lastTimeLeftMin": 0,
  "status": "ACTIVE", "resultId": null
}
```

### 4.5 Review Analyzer (Review Mode)
- **Đã gỡ chặn** cho Practice: DOM trang kết quả và trang chữa đề đã xác minh (xem DOM_REPORT mục 5–6).
- **Trang kết quả** (`/results/{id}/`): đọc các con số tổng (đúng/sai/bỏ qua, độ chính xác, thời gian) và bảng theo tag. Lưu vào phiên, ghép với `SUBMIT_INTENT` để chốt EXAM_SUBMITTED.
- **Trang chữa đề** (`/results/{id}/details/`): đọc danh sách `qid` kèm trạng thái `correct`/`wrong`/`unanswered` từ `.test-questions-listitem`, sinh danh sách "câu cần ôn" = sai + bỏ trống + những câu đã đánh dấu `marked` trong phiên làm bài.
- Với mỗi câu sai mà người dùng **chọn**, sidebar hiện vùng ghi chú để người dùng phân loại lỗi (từ vựng, ngữ pháp, paraphrase, bẫy, nghe sót…). Mỗi ghi chú neo vào `{testId, resultId, qid, questionNumber}`.
- **Không** tự động trích xuất hàng loạt giải thích, "Dịch nghĩa", transcript hay đáp án đúng, dù chúng có sẵn trong DOM (xem tài liệu 05). Người dùng có thể tự bôi đen một đoạn ngắn để lưu kèm ghi chú.
- Tránh trùng chức năng: STUDY4 đã có Note, Flashcard và highlight trên trang chữa đề. LAC tập trung vào **phân loại lỗi và tổng hợp liên đề**, phần mà STUDY4 không có.

### 4.6 Local Storage
| Kho | Công nghệ | Nội dung |
|---|---|---|
| Phiên đang chạy | `chrome.storage.session` | snapshot phiên hiện tại |
| Lịch sử phiên, cấu hình | `chrome.storage.local` (giới hạn mặc định 10 MB) | sessions, settings, selector version |
| Knowledge Bank | IndexedDB (trong extension origin) | notes, vocab, grammar, collocations, paraphrases, tips. Mỗi mục có `source:{testId,qid,questionNumber,partLabel}` |
| Event Queue | `chrome.storage.local` | sự kiện chưa đồng bộ |

### 4.7 Event Queue
- Danh sách sự kiện chỉ thêm vào (append-only), có `seq` tăng dần. Mỗi sự kiện có trạng thái `pending → synced`.
- Ghi theo lô (debounce 1–2 giây) để không ghi storage liên tục.
- Dọn các sự kiện đã đồng bộ và cũ hơn 30 ngày.

### 4.8 Sync Engine (ENGLISH OS)
**Giai đoạn này:** không có server và không sửa `english-os-v3.6-animated-lac.html`.
- **Bước 1 (đề xuất):** Sidebar có nút "Xuất dữ liệu cho ENGLISH OS", tải xuống file `lac-export-YYYYMMDD.json` gồm sessions và knowledge, kèm `schemaVersion`. Sau này ENGLISH OS bổ sung chức năng "Nhập" (đó là việc của giai đoạn sau, không làm bây giờ).
- **Bước 2 (sau này):** Đóng gói ENGLISH OS như một trang của extension (`chrome-extension://…/englishos.html`), đọc trực tiếp IndexedDB. Hoặc đồng bộ qua backend nếu người dùng muốn.
- Định dạng trao đổi phải **giữ ổn định qua các phiên bản** (có `schemaVersion`) để ENGLISH OS và LAC phát triển độc lập.

### 4.9 Sidebar UI
Xem phân tích ở mục 5. Đề xuất: **Chrome Side Panel** cho sidebar, cộng một **mascot nổi trong Shadow DOM** trên trang.
- Exam Mode: đồng hồ học, tiến độ (x/200), thời gian theo Part, ô ghi chú nhanh, danh sách câu đã đánh dấu. **Không** có nút "gợi ý" hay "giải thích".
- Review Mode: danh sách câu sai, ghi chú theo câu, lưu vào Knowledge Bank. Phần AI giải thích sẽ làm ở giai đoạn sau.
- Ngoài trang làm bài: tổng kết hôm nay, chuỗi ngày học, nút xuất dữ liệu.

### 4.10 LAC Animation Controller
- Một **máy trạng thái hoạt ảnh** được điều khiển bằng sự kiện:

| Sự kiện | Trạng thái mascot |
|---|---|
| SESSION_STARTED | `focus` (gật đầu, rồi thu nhỏ để không làm phiền) |
| PAGE_HIDDEN quá lâu | `sleepy` |
| PART_CHANGED | `cheer-small` |
| EXAM_SUBMITTED | `celebrate` |
| Review Mode | `teacher` |
| KNOWLEDGE_SAVED | `nod` |

- Dùng CSS animation hoặc sprite sheet. Tôn trọng `prefers-reduced-motion`.
- **Trong Exam Mode, tối đa 1 hoạt ảnh ngắn mỗi sự kiện, không lặp vô hạn**, để không làm mất tập trung, nhất là trong lúc nghe Listening.
- Không phát âm thanh, để không xen vào audio bài thi.
- Tài sản đồ hoạ lấy từ ENGLISH OS v3.6. Chỉ **sao chép** vào thư mục `assets/lac/` của extension, không sửa file gốc.

---

## 5. Phân tích tích hợp sidebar (Phase 1.7)

**Thực tế bố cục STUDY4 (đã xác minh qua CSS):** `.test-wrapper` là flex row. `#test-navigation` rộng **200px, nằm sát BÊN PHẢI** nội dung, chứa đồng hồ, nút **NỘP BÀI** và lưới câu hỏi. Đã có sẵn các phần tử cố định: `.topnav1` (menu trên), `.jqdictionary-wrapper` (từ điển STUDY4), `.site-elevator` (nút cuộn lên đầu), các modal. Khi màn hình ≤768px, bố cục xuống dòng.

⇒ **Mọi sidebar đè lên mép phải màn hình đều sẽ che bảng điều hướng và nút nộp bài**, vi phạm yêu cầu.

| Phương án | Ưu điểm | Nhược điểm trên STUDY4 |
|---|---|---|
| **1. Injected Sidebar (DOM thường)** | Dễ làm; tương tác trực tiếp với trang | CSS của STUDY4 (Bootstrap, `.form-check`, `.nav-link`…) "rò" vào sidebar và ngược lại. Chế độ đè (overlay) sẽ che `#test-navigation`. Chế độ đẩy (thêm `margin-right` cho `body`) không đẩy được `.topnav1` và các modal vốn là `position:fixed`, phải vá thêm CSS, dễ hỏng khi STUDY4 cập nhật. |
| **2. Shadow DOM (injected + cô lập CSS)** | Cô lập CSS hai chiều; phù hợp cho widget nhỏ; animation chạy ngay trên trang | Vẫn gặp vấn đề **không gian**: sidebar 360px đè lên thì vẫn che. Cần `z-index` cao nhưng phải nhường cho modal của STUDY4 (`z-index` lớn nhất trên trang là 9999999). |
| **3. Chrome Native Side Panel** | **Chrome tự thu hẹp vùng hiển thị trang**, nên không che gì cả. STUDY4 tự co giãn: với màn 1366px trừ khoảng 360px còn khoảng 1000px, lớn hơn 768px nên vẫn giữ bố cục 2 cột. Không xung đột CSS. Panel vẫn mở khi chuyển trang trong cùng tab. Là trang extension nên dùng IndexedDB của extension trực tiếp. | Người dùng tự kéo được độ rộng, extension không cố định được đúng 340–380px. Mở panel cần thao tác của người dùng: `chrome.sidePanel.open()` chỉ gọi được khi phản hồi một hành động người dùng. Việc mở panel khi người dùng click mascot trong content script (gửi tin nhắn rồi background gọi `open`) **chưa được thử nghiệm**. Phương án dự phòng: click icon extension với `setPanelBehavior({openPanelOnActionClick:true})`. Màn hình nhỏ (≤1100px) thì nội dung bài thi sẽ bị hẹp. |
| **4. Floating Mascot Button** | Nhỏ (khoảng 56–72px), luôn hiện, là "linh hồn" của LAC, hiển thị được trạng thái và animation | Một mình nó không đủ để ghi chú hay xem dữ liệu. Phải đặt vị trí cẩn thận để không che `#submit-test`, `.site-elevator` và `.jqdictionary-wrapper`. |

### Đề xuất: **Hybrid 4 + 2 + 3**
1. **Mascot nổi trong Shadow DOM** (`attachShadow({mode:'closed'})`), đặt `position:fixed` ở **góc dưới bên TRÁI**, vì bên phải là `#test-navigation`. Mascot kéo thả được, ghi nhớ vị trí, và có nút "ẩn trong Exam Mode".
2. **Click mascot → mở Chrome Side Panel** để có sidebar đầy đủ (Exam/Review Mode).
3. **Dự phòng:** nếu việc mở Side Panel từ mascot không chạy, hoặc người dùng thích dạng cũ, cung cấp **sidebar Shadow DOM ở chế độ "thu gọn"**: một dải 48px ở mép trái, mở ra tối đa 360px **đè lên phần nội dung trái**, không bao giờ đè lên `#test-navigation`.
4. `z-index` của mascot: 2147483000. Mascot tự ẩn khi `.modal.show` của STUDY4 đang mở (quan sát class của `body`).

### Kiểm tra bắt buộc ở giai đoạn prototype UI
- [ ] Màn 1366×768 và 1920×1080 khi Side Panel mở: `#test-navigation` và `#submit-test` vẫn hiển thị đầy đủ.
- [ ] Audio Plyr không bị ảnh hưởng khi mở hoặc đóng panel.
- [ ] Mascot không che `.site-elevator`, `.jqdictionary-wrapper` hay popup highlight của STUDY4.
- [ ] Gọi `chrome.sidePanel.open()` từ click của content script chạy được trên bản Chrome hiện tại.

---

## 6. Cấu trúc thư mục đề xuất

```
lac-copilot/
├── manifest.json
├── config/selectors.json          ← sinh từ STUDY4_SELECTOR_MAP.json
├── src/content/
│   ├── index.js                   (bootstrap, chọn module theo pageType)
│   ├── pageDetector.js
│   ├── domObserver.js
│   ├── eventCollector.js
│   ├── sessionTracker.js
│   ├── reviewAnalyzer.js          (stub — chờ xác minh DOM)
│   └── mascotHost.js              (Shadow DOM)
├── src/background/
│   ├── background.js
│   ├── eventQueue.js
│   ├── storageService.js
│   └── syncEngine.js              (export JSON)
├── src/sidepanel/
│   ├── sidepanel.html / .js / .css
│   └── lacAnimationController.js
└── assets/lac/                    (sprite/CSS mascot copy từ ENGLISH OS)
```

## 7. Lộ trình gợi ý cho AI System Architect kế tiếp

1. **P1.8 – Bổ sung khảo sát:** trang kết quả và chữa đề của Practice Part 1 **đã xác minh**. Còn lại: trang kết quả của **Full Test** (điểm quy đổi), trang chữa đề Part 5/6/7 (giải thích có thêm phân tích ngữ pháp/từ vựng không), và luồng tự nộp khi hết giờ.
2. **P2 – Khung extension:** manifest, PageDetector, SessionTracker, chỉ ghi thời gian và tiến độ. Sidebar hiển thị thống kê phiên.
3. **P3 – Mascot và Side Panel**, kèm các kiểm tra ở mục 5.
4. **P4 – Review Mode** (sau khi xác minh DOM): ghi chú theo câu sai và Knowledge Bank.
5. **P5 – Xuất/nhập với ENGLISH OS**, sau đó mới tính đến AI.
