# 05 — STUDY4_FEASIBILITY_REPORT.md

**Ngày:** 2026-12-16 (đã cập nhật sau bài nộp thử Practice Part 1, `resultId 39997781`)
**Phạm vi:** LAC AI Copilot trên STUDY4 (TOEIC LR, layout mặc định)

## Thang trạng thái
- **VERIFIED** — đã kiểm chứng trên DOM thật.
- **PARTIAL** — khả thi một phần, hoặc chỉ có một phần đã kiểm chứng.
- **UNVERIFIED** — chưa kiểm chứng được.
- **BLOCKED** — có trở ngại kỹ thuật.
- **NOT PERMITTED** — không nên hoặc không được làm (theo điều khoản STUDY4 hoặc theo nguyên tắc của dự án).

## 1. Tóm tắt cho người không chuyên

- ✅ LAC **có thể** nhận biết bạn đang làm đề nào, Full Test hay luyện từng Part, đang ở Part mấy, đã làm bao nhiêu câu, câu nào đánh dấu phân vân, còn bao nhiêu thời gian, và bạn học thực sự bao lâu.
- ✅ Sau khi nộp bài, LAC **có thể** đọc trên trang kết quả: số câu đúng/sai/bỏ qua, độ chính xác, thời gian hoàn thành, và **kết quả theo từng dạng câu hỏi**, ví dụ "[Part 1] Tranh tả người: 100%".
- ✅ Ở trang chữa đề, LAC **biết câu nào đúng, sai hay bỏ trống**, nên có thể lập danh sách câu cần ôn và gắn ghi chú của bạn vào từng câu.
- ⚠️ Bấm "NỘP BÀI" **chưa phải là đã nộp**: STUDY4 còn hiện hộp "Bạn có chắc muốn nộp bài?". LAC chỉ coi là đã nộp khi trang kết quả hiện ra.
- ⛔ STUDY4 có sẵn transcript, "Dịch nghĩa" và đáp án đúng trong trang chữa đề, nhưng LAC **không được tự động chép** chúng vào kho riêng, vì điều khoản STUDY4 cấm. Kho kiến thức sẽ xây từ **ghi chú bạn tự viết** và những đoạn **ngắn** bạn tự chọn.
- ❓ Chưa kiểm chứng: trang kết quả của **Full Test** (có điểm TOEIC quy đổi), và lời giải của Part 5/6/7 (có phân tích ngữ pháp hay không).
- 💡 Sidebar nên dùng **Side Panel có sẵn của Chrome**: nó đẩy trang sang một bên thay vì đè lên, nên không che nút "NỘP BÀI". Kèm theo đó là mascot LAC nhỏ ở góc trái dưới.

## 2. Đánh giá từng chức năng

### 2.1 Nhận diện trang và phiên học

| Chức năng | Trạng thái | Ghi chú |
|---|---|---|
| Nhận diện trang thông tin đề, danh sách đề, thống kê | **VERIFIED** | URL + phần tử mốc |
| Nhận diện trang làm bài (layout mặc định) | **VERIFIED** | `/start/` hoặc `/practice/` + `form.test-form` |
| Nhận diện trang kết quả / chữa đề | **VERIFIED** | `/results/{id}/` và `/results/{id}/details/` |
| Nhận diện layout `toeic-v2` | **PARTIAL** | Nhận biết được trang; DOM bên trong dùng class hash |
| Test ID, tên đề | **VERIFIED** | |
| Chế độ Full Test / Practice | **VERIFIED** | |
| Part đang hiển thị | **VERIFIED** | `#pills-tab .nav-link.active` |
| Thời gian bắt đầu / còn lại | **VERIFIED** | trường ẩn `start_time`, `timeleft_value`, `#timeleft` |
| Thời gian học thực tế | **PARTIAL** | Visibility + idle + audio; phụ thuộc ngưỡng idle |
| Tổng số câu / số câu đã làm | **VERIFIED** | đếm `.question-wrapper`, `:checked`; sự kiện `change` và class `done` đã thử bằng click thật |
| Câu đánh dấu review | **VERIFIED** | class `marked` |
| Sự kiện chuyển Part | **VERIFIED** (cấu trúc) | |
| Rời trang / quay lại | **VERIFIED** (API chuẩn) | |
| Trạng thái nộp bài | **VERIFIED** | `submit` (ý định) + chuyển hướng sang `/results/{id}/` (xác nhận). Trường hợp tự nộp khi hết giờ: **UNVERIFIED** |
| Thời gian hoàn thành | **VERIFIED** | STUDY4 hiển thị trên trang kết quả |

### 2.2 Cấu trúc câu hỏi — **VERIFIED**
Khối câu hỏi, số thứ tự, `qid`, nội dung, các lựa chọn A–D (Part 2 có A–C), radio, trạng thái chọn, nhóm câu Part 3/4/7, đoạn văn Reading, hình ảnh, audio (Plyr), bảng điều hướng. Part 6 chưa đọc chi tiết.

### 2.3 Kết quả và thống kê

| Dữ liệu | STUDY4 hiển thị? | Trạng thái | ENGLISH OS phải tự tính? |
|---|---|---|---|
| Điểm TOEIC tổng (scaled) | Chỉ ở Full Test (theo ghi chú của STUDY4) | **UNVERIFIED** | Không, nếu đọc được ở Full Test |
| Điểm Listening / Reading | Practice: không | **UNVERIFIED** (Full Test) | Có thể tự quy đổi, độ tin cậy thấp |
| Số câu đúng / tổng | Có ("1/6") | **VERIFIED** | — |
| Số câu sai | Có | **VERIFIED** | — |
| Số câu bỏ trống | Có ("Bỏ qua") | **VERIFIED** | — |
| Độ chính xác | Có ("33.3%") và theo tag | **VERIFIED** | — |
| Thời gian hoàn thành | Có ("0:01:23") | **VERIFIED** | — |
| Kết quả từng Part | Có tab theo Part và tab "Tổng quát" | **VERIFIED** | — |
| Kết quả theo dạng câu hỏi | Có (bảng tag: đúng/sai/bỏ qua/%/danh sách câu) | **VERIFIED** | — |
| Chủ điểm ngữ pháp | Có dạng tag `[Grammar] …` (thấy ở trang thống kê) | **PARTIAL** | — |
| Nhóm kiến thức yếu | Không có sẵn | — | **Có**: gộp các tag qua nhiều bài, xếp theo độ chính xác |
| Lịch sử luyện đề | Có (trang thống kê) | **VERIFIED** | — |

### 2.4 Chữa đề (Review)

| Chức năng | Trạng thái | Ghi chú |
|---|---|---|
| Lựa chọn của người dùng | **VERIFIED** | radio `:checked`, kèm `.correct`/`.wrong` |
| Đáp án đúng | **VERIFIED** | `.text-success` "Đáp án đúng: X" (khi sai hoặc bỏ trống); nếu đúng thì đáp án = lựa chọn `.correct` |
| Trạng thái đúng/sai/bỏ trống | **VERIFIED** | `.test-questions-listitem.correct/.wrong/.unanswered` |
| Transcript Listening | **VERIFIED** (Part 1) | `[id^=transcript-]`, thu gọn, có sẵn trong DOM |
| Giải thích đáp án | **VERIFIED** (Part 1) | `#questionexplanation-{qid}`; ở Part 1 chỉ có "Dịch nghĩa" |
| Bản dịch tiếng Việt | **PARTIAL** | nằm trong khối giải thích, sau nhãn "Dịch nghĩa:"; không có selector riêng |
| Từ vựng / ngữ pháp / collocations / paraphrases / mẹo | **UNVERIFIED** | không có ở Part 1; Part 5–7 chưa kiểm chứng. Nhiều khả năng ENGLISH OS phải tự tổng hợp từ ghi chú |
| Tags theo từng câu | **PARTIAL** | không có trên trang chữa đề; có ở bảng tag của trang kết quả (tag → danh sách số câu), nên suy ra được tag của từng câu |
| Ghi chú cá nhân theo câu | **PARTIAL** | Kỹ thuật khả thi (neo theo `qid`); UI chưa dựng |
| Tự động trích xuất hàng loạt lời giải, dịch, transcript, đáp án vào kho riêng | **NOT PERMITTED** | Điều khoản §4, §13.2(h) |
| Người dùng tự bôi đen đoạn ngắn rồi lưu kèm ghi chú | **PARTIAL** | Giới hạn ≤300 ký tự, chỉ dùng cá nhân |
| AI giải thích lỗi sai (giai đoạn sau) | **PARTIAL** | Chỉ gửi đoạn người dùng chọn cùng ghi chú; cần xem lại điều khoản trước khi tích hợp |

### 2.5 Exam Mode / Review Mode

| Yêu cầu | Trạng thái |
|---|---|
| Không đưa đáp án hay lời giải trong Exam Mode | **VERIFIED** (do thiết kế) |
| Không tự chọn đáp án, không tự nộp | **VERIFIED** (do thiết kế: listener passive) |
| Tự chuyển sang Review Mode sau khi nộp | **VERIFIED** (Practice): trang kết quả và chữa đề nhận diện được qua URL |

### 2.6 Sidebar

| Phương án | Trạng thái |
|---|---|
| Chrome Side Panel không che `#test-navigation` | **PARTIAL**: đúng về nguyên lý và CSS responsive đã xác minh; chưa thử trên màn hình thật |
| Mở Side Panel từ click mascot | **UNVERIFIED** |
| Mascot Shadow DOM không xung đột CSS | **PARTIAL** |
| Sidebar 360px đè mép phải | **BLOCKED**: che bảng điều hướng và nút nộp bài |

### 2.7 Đồng bộ ENGLISH OS

| Chức năng | Trạng thái |
|---|---|
| LAC hoạt động độc lập, không cần mở ENGLISH OS | **VERIFIED** (về kiến trúc) |
| Xuất JSON để ENGLISH OS nhập | **PARTIAL**: ENGLISH OS chưa có chức năng nhập (không sửa v3.6 ở giai đoạn này) |
| Đồng bộ thời gian thực | **BLOCKED** ở giai đoạn này: không có backend |

## 3. Rủi ro

### 3.1 DOM thay đổi — **Cao**
- STUDY4 đang chạy song song hai giao diện thi. Giao diện mới (`toeic-v2`) và cả hộp xác nhận nộp bài (`#legacy-test-persistence-root`, `_dialog_16kl3_1`) đều dùng React với class hash. Tên "legacy" cho thấy giao diện mặc định **có thể sắp bị thay thế**.
- Giảm rủi ro: tách selector ra file cấu hình; ưu tiên `data-qid`, `name="question-{qid}"`, id cố định, pattern URL; health-check khi khởi động; lưu `selectorVersion`.
- Id `test-questions-lisitem-…` viết sai chính tả. Hai class `.text-unanswered` và `.text-unanswer` cùng tồn tại. Nếu STUDY4 sửa các lỗi này thì selector sẽ hỏng, nên ưu tiên dùng `[data-qid]`.

### 3.2 Quyền truy cập và tài khoản — **TB**
- Chỉ đọc DOM mà người dùng đang thấy khi đã đăng nhập. Không gọi API riêng (kể cả `?view=embed`). Không vượt paywall.
- URL trang thống kê chứa **userId**. Không lưu giá trị này.

### 3.3 Bản quyền và điều khoản STUDY4 — **Cao**
Tóm tắt (đọc `study4.com/terms/` và `/ai-policy/` ngày 2026-12-16; không phải tư vấn pháp lý):
- **Mục 4:** câu hỏi, tài liệu và dữ liệu thuộc quyền của công ty; cấm sao chép hoặc phân phối ngoài phạm vi được cấp.
- **Mục 13.2(h):** cấm sao chép, tải xuống, phát tán đề thi; cấm dùng công cụ hoặc phần mềm để khai thác hay sao chép dữ liệu.
- **Mục 5:** chỉ dùng cho mục đích học tập.
- Không có điều khoản riêng về tiện ích trình duyệt.

⇒ Trang chữa đề có sẵn **toàn bộ** transcript, dịch nghĩa và đáp án trong DOM, nên về kỹ thuật rất dễ chép. Đây chính là chỗ **phải tự kiềm chế**: LAC chỉ lưu trạng thái đúng/sai theo `qid`, ghi chú của người dùng, và đoạn trích ngắn do người dùng chọn. Nếu muốn gửi trích đoạn tới AI bên ngoài, nên hỏi STUDY4 trước.

### 3.4 Hiệu năng — **Thấp** (nếu tuân thủ thiết kế)
Trang làm bài có khoảng 775 radio, trang chữa đề có nhiều `.collapse` và audio. Dùng observer phạm vi hẹp, event delegation và ghi storage theo lô.

### 3.5 Đồng bộ dữ liệu — **TB**
Service worker MV3 có thể bị tắt bất cứ lúc nào; một đề có thể mở nhiều tab hoặc tải lại; giới hạn `chrome.storage.local`; cần `schemaVersion` và ID duy nhất khi xuất/nhập.

### 3.6 Trải nghiệm thi — **TB**
Mascot mặc định ở trạng thái yên lặng trong Exam Mode; không phát âm thanh; không chặn phím tắt. Mascot phải tự ẩn khi hộp xác nhận nộp bài hoặc các modal của STUDY4 đang mở.

### 3.7 Ảnh hưởng tới thống kê của người dùng — **Thấp**
Bài nộp thử (Practice Part 1, 1/6, khoảng 1 phút) đã được ghi vào thống kê STUDY4 của người dùng. Các lần khảo sát sau nên dùng tính năng "Làm lại các câu sai" (STUDY4 ghi rõ không ảnh hưởng điểm trung bình) hoặc để người dùng tự nộp.

## 4. Việc cần làm tiếp

1. Khảo sát **trang kết quả Full Test** khi người dùng làm Full Test thật (điểm quy đổi, điểm L/R).
2. Khảo sát **trang chữa đề Part 5/6/7** sau một bài luyện của người dùng, để xem khối giải thích có thêm mục ngữ pháp hay từ vựng không.
3. Kiểm tra trường hợp **hết giờ tự nộp** (có hộp xác nhận không, có phát `submit` không).
4. Dựng thử Side Panel để đo bố cục STUDY4 ở 1366px và 1920px.

Cả ba việc đầu đều làm được bằng `study4_dom_probe.js` (chỉ đọc).

## 5. Các tệp bàn giao

| Tệp | Nội dung |
|---|---|
| `STUDY4_DOM_REPORT.md` | Báo cáo DOM chi tiết |
| `STUDY4_SELECTOR_MAP.json` | Bản đồ selector có trạng thái (selector của trang kết quả và chữa đề đã chạy thử trên trang thật) |
| `STUDY4_EVENT_MAP.md` | Bản đồ sự kiện |
| `LAC_COPILOT_ARCHITECTURE.md` | Kiến trúc đề xuất và phân tích sidebar |
| `STUDY4_FEASIBILITY_REPORT.md` | Tài liệu này |
| `study4_dom_probe.js` | Script khảo sát chỉ đọc |
