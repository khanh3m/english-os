# STUDY4 Compatibility Matrix — LAC AI Copilot v0.2.0

> **Mức bằng chứng của tài liệu này.** Mọi dòng "Đã kiểm" bên dưới là kiểm thử loại **A (unit / mock DOM)** hoặc
> **B (Chromium thật + trang STUDY4 giả lập)**. **Chưa có dòng nào được kiểm tra trên STUDY4 thật (loại C).**
> Cấu trúc DOM lấy từ khảo sát Phase 1 (`STUDY4_DOM_REPORT.md`, `STUDY4_SELECTOR_MAP.json`, ngày 2026-12-16), chỉ gồm
> **TOEIC, layout mặc định**. Không có bất kỳ dữ liệu khảo sát nào về IELTS hay layout khác.
>
> Bộ selector: `s4-default-2026.12.16.2` (v0.2.0 thêm `testInfo.examTag` — đã có trong DOM report §2 — và `protect.dropdown` mức FALLBACK, chỉ để mascot tránh).

## 1. Ý nghĩa các mức

| Mức hỗ trợ (`supportLevel`) | Ý nghĩa | LAC làm gì |
|---|---|---|
| `SUPPORTED` | Bố cục khớp khảo sát DOM Phase 1 (TOEIC, layout mặc định) | Mọi khả năng bật (trừ điểm quy đổi, luôn "Chưa xác minh") |
| `LIMITED_SUPPORT` | Bố cục chưa khảo sát đầy đủ nhưng dùng chung khung đã biết | Chỉ bật khả năng chắc chắn đúng |
| `UNVERIFIED` | Dạng đề chưa khảo sát (IELTS, đề khác) | Chỉ đo thời gian. Không đếm câu, không đánh dấu, không đọc số liệu kết quả |
| `NOT_APPLICABLE` | Trang không phải trang học (danh sách đề, thống kê, đăng nhập…) | Không theo dõi |

| Trạng thái xác minh (`verificationStatus`) | Ý nghĩa |
|---|---|
| `VERIFIED` | Đủ mọi dấu hiệu DOM bắt buộc của khả năng đang bật |
| `PARTIAL` | Thiếu một phần (selector đổi tên/không thấy) hoặc layout hỗ trợ một phần → các khả năng liên quan bị tắt |
| `UNVERIFIED` | Trang/dạng đề chưa được xác minh |

## 2. Trạng thái trang (`pageState`)

| pageState | PageType cũ (giữ nguyên tên event) | Điều kiện nhận diện | Kiểm thử |
|---|---|---|---|
| `TEST_LIST` | `TEST_LIST` | URL `/tests/` hoặc `/tests/{category}/` | A |
| `TEST_INFO` | `TEST_INFO` | URL `/tests/{id}/{slug}/` (+ DOM `.practice-test-wrapper.contentblock`) | A |
| `PRACTICE_EXAM` | `EXAM_PRACTICE` (hoặc `EXAM_V2` có `#toeic-test-root`, mode PRACTICE) | URL `/practice/` **và** DOM `form.test-form` + `#test-content` | A, B |
| `FULL_EXAM` | `EXAM_FULL` (hoặc `EXAM_V2` có `#toeic-test-root`) | URL `/start/` **và** DOM như trên | A, B |
| `RESULT` | `RESULT` | URL `/results/{id}/` **và** `.result-score-details` (hoặc tiêu đề "Kết quả…" → degraded) | A, B |
| `REVIEW` | `REVIEW` | URL `/results/{id}/details/` **và** `#test-content` không có form | A, B |
| `ANALYTICS` | `ANALYTICS` | URL `/tests/analytics/` | A |
| `LOGIN_REQUIRED` | `AUTH` | URL đăng nhập, hoặc route học nhưng trang hiện link đăng nhập | A, B |
| `ERROR` | `ERROR` | Route học nhưng trang báo lỗi (404…) | A, B |
| `UNKNOWN` | `UNKNOWN`, `HOME`, `ACCOUNT`, `REVIEW_EMBED`, `EXAM_RETAKE`, `NOT_STUDY4`; hoặc `EXAM_V2` chỉ có URL | Mọi trường hợp còn lại | A |

**Không bao giờ coi là đang làm bài chỉ từ URL**: `/practice/` hay `?layout=toeic-v2` mà không thấy DOM tương ứng → `UNKNOWN`.

### Tình huống điều hướng (kiểm thử)

| Tình huống | Hành vi | Kiểm thử |
|---|---|---|
| DOM hiển thị chậm | Nhận diện lại sau 0,5 / 1,5 / 3 / 6 / 10 giây (tối đa 5 lần), chỉ khi đang ở route học mà thiếu dấu hiệu DOM; giữ `navType` gốc | A (`compatibilityPipeline`) |
| DOM không bao giờ xuất hiện | Dừng sau 5 lần, không tạo phiên | A |
| DOM thiếu một phần (selector đổi tên) | Tắt đúng khả năng liên quan (`missingRequired`), phần còn lại chạy | A |
| Chuyển trang mềm (History API) | Chỉ khi pathname/search đổi (bỏ qua `#hash` của tab Part): `PAGE_LEFT` reason `soft_navigation`, nhận diện lại | A |
| Back/forward, reload | Theo `navType` (Phase 2.1, không đổi) | A, B |
| bfcache | `PAGE_LEFT persisted` → `bfcache` khi quay lại (Phase 2.1) | A |
| Route không hợp lệ | `UNKNOWN` / `NOT_APPLICABLE` | A |
| Chưa đăng nhập | `LOGIN_REQUIRED`, không tạo phiên | A, B |

## 3. Ma trận theo dạng đề

Cột "Khả năng": ⏱ thời gian · 🧭 Part đang xem · ✅ đếm câu đã chọn · 🔖 câu đánh dấu · 📨 nhận biết nộp bài ·
📊 số liệu kết quả (khi người dùng bật) · 🏷 thống kê dạng câu (khi bật) · 🔍 đúng/sai ở trang chữa đề (khi bật) · 🎯 điểm quy đổi.

| Dạng đề / layout | `layoutFamily` | Mức | Khả năng bật | Khả năng tắt | Bằng chứng DOM | Kiểm thử |
|---|---|---|---|---|---|---|
| **TOEIC — layout mặc định** (Practice, Full) | `TOEIC_DEFAULT` | `SUPPORTED` | ⏱ 🧭 ✅ 🔖 📨 📊 🏷 🔍 | 🎯 (luôn "Chưa xác minh") | Phase 1, TOEIC LR, Practice Part 1 + Part 5 | A, B — **chưa C** |
| TOEIC — trang kết quả **Full Test** | `TOEIC_DEFAULT` | `SUPPORTED`* | ⏱ 📊 🏷 | 🎯 | **Chưa khảo sát** (Phase 1 chỉ có kết quả Practice) | A (dùng cấu trúc Practice) |
| **TOEIC v2** (`layout=toeic-v2`) | `TOEIC_V2` | `LIMITED_SUPPORT` | ⏱ | 🧭 ✅ 🔖 📨 (chưa khảo sát DOM, CSS module băm) | Chỉ thấy `#toeic-test-root` | A, B |
| TOEIC Part 1–4 (Listening) | `TOEIC_DEFAULT` | `SUPPORTED` | như TOEIC mặc định | 🎯 | Part 1 có trong khảo sát; Part 2–4 cùng khung nhưng **chưa thấy riêng** | A |
| TOEIC Part 5–7 (Reading) | `TOEIC_DEFAULT` | `SUPPORTED` | như TOEIC mặc định | 🎯 | Part 5 có trong khảo sát; Part 6–7 (đoạn văn nhóm câu) **chưa thấy riêng** | A |
| **IELTS Listening** | `IELTS_LISTENING` | `UNVERIFIED` | ⏱ 🧭 📨 (nếu thấy selector) | ✅ 🔖 📊 🏷 🔍 🎯 | **Không có** | A (biến thể mock đổi tiêu đề) |
| **IELTS Reading** | `IELTS_READING` | `UNVERIFIED` | ⏱ 🧭 📨 | ✅ 🔖 📊 🏷 🔍 🎯 | **Không có** | A |
| **IELTS Writing** | `IELTS_WRITING` | `UNVERIFIED` | ⏱ 🧭 📨 | ✅ 🔖 📊 🏷 🔍 🎯 | **Không có** | A |
| IELTS (không rõ kỹ năng) / Speaking | `IELTS_OTHER` | `UNVERIFIED` | ⏱ | như trên | **Không có** | A |
| Đề khác (HSK, TOEFL, VSTEP…) | `OTHER` | `UNVERIFIED` | ⏱ | như IELTS | **Không có** | A |
| Layout mặc định, **không rõ loại đề** | `DEFAULT_UNKNOWN_EXAM` | `LIMITED_SUPPORT` | ⏱ 🧭 ✅ 🔖 📨 | 📊 🏷 🎯 | Khung trang làm bài đã biết, tiêu đề không có "TOEIC"/"IELTS" | A |

\* Mức `SUPPORTED` của trang kết quả Full Test dựa trên giả định cùng cấu trúc với Practice — **chưa xác minh**.

### Cách xác định loại đề

Chỉ từ chữ **"TOEIC" / "IELTS"** (và một số tên kỳ thi khác) trong tiêu đề trang, `<h1>` hoặc nhãn loại đề
`.practice-test-wrapper.contentblock > div > span.tag.gray` (DOM report §2). Có cả hai chữ → `UNKNOWN` (không đoán).
Kỹ năng IELTS lấy từ chữ Listening/Reading/Writing/Speaking (hoặc Nghe/Đọc/Viết/Nói) trong tiêu đề.
**LAC không suy ra loại đề từ cấu trúc DOM** và **không áp dụng cấu trúc câu hỏi / thang điểm TOEIC cho IELTS**.

## 4. Suy giảm từng phần (graceful degradation)

| Khả năng | Selector bắt buộc | Thiếu → |
|---|---|---|
| ⏱ Đo thời gian | — | luôn chạy trên trang học |
| 🧭 Part đang xem | `exam.partTab` | Part = "Chưa xác định" |
| ✅ Đếm câu đã chọn | `exam.questionWrapper`, `exam.answerRadio` | tổng/đã chọn = `null` ("Chưa xác định"), không ghi `QUESTION_ANSWERED` |
| 🔖 Câu đánh dấu | `exam.navItem` | `markedCount = null`, không ghi event đánh dấu |
| 📨 Nhận biết nộp bài | `exam.submitButton` | không có `SUBMIT_INTENT`; kết quả mở sau đó chỉ là `RESULT_OBSERVED` (người dùng tự ghép) |
| 📊 Số liệu kết quả | `result.container` | không đọc; có thể nhập tay |
| 🏷 Thống kê dạng câu | `result.tagTable` | không đọc |
| 🔍 Đúng/sai trang chữa đề | `review.navItem` | không đọc |
| 🎯 Điểm quy đổi | `result.toeicScore` (UNVERIFIED) | luôn "Chưa xác minh" |

Kết quả mỗi lần nhận diện (gửi vào tab state và `PAGE_ENTERED.detection.compat`, lưu tóm tắt vào `Session.compat`):
`pageState, pageType, confidence, selectorVersion, examFamily, section, layoutFamily, supportLevel, verificationStatus,
capabilities{available, reason, missing}, missingRequired, evidence` — evidence chỉ là tên dấu hiệu (`url:examPractice`,
`dom:form.test-form`, `family:toeic`…), **không chứa văn bản trang**.

## 5. Câu hỏi còn mở (cần người dùng kiểm tra trên STUDY4 thật, loại C)

1. Trang làm bài IELTS (Listening/Reading/Writing) có dùng cùng khung `form.test-form` / `#test-content` không? Nếu khác, LAC sẽ ở `UNKNOWN` (không theo dõi).
2. Trang kết quả Full Test và trang kết quả IELTS có cấu trúc nào? (chưa khảo sát)
3. Part 6–7 TOEIC (nhóm câu theo đoạn văn) có đếm đúng số câu không?
4. Layout `toeic-v2` có cấu trúc ổn định để hỗ trợ đầy đủ không? (CSS module băm → không nên dùng selector theo class)
5. STUDY4 có chuyển trang bằng History API ở đâu không? (Phase 1 chưa thấy; LAC đã xử lý nếu có)
6. Điều khoản STUDY4 (mục 4, 13.2(h)) có cho phép đọc số liệu kết quả của chính người dùng không? (vì vậy 📊 🏷 🔍 tắt mặc định)

Hướng dẫn kiểm tra an toàn: [REAL_WORLD_TEST_CHECKLIST.md](REAL_WORLD_TEST_CHECKLIST.md), bước 11.
