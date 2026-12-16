# LAC AI Copilot v0.1.0 — Báo cáo kiểm thử

Ngày chạy: 16/12/2026 · Node v22.23.5 · Playwright 1.63.0 · Chromium 158.0.8127.88 (headless) · Linux.

## Kết luận ngắn

| Loại kiểm thử | Môi trường | Số test | Kết quả | Thời gian |
|---|---|---:|---|---:|
| **Unit test** | Node `node:test` + fake-indexeddb + jsdom | 78 | **78/78 đạt** | ~1,4 giây |
| **Mock DOM test** | Content scripts thật trong JSDOM + service worker thật trong `vm` (chrome API giả) + mock fixtures | 15 | **15/15 đạt** | ~18 giây |
| **E2E (mock)** | Chromium thật, extension thật (Load unpacked), trang STUDY4 **giả lập** qua `ctx.route` | 10 | **10/10 đạt** | ~38 giây |
| **Kiểm thử trên STUDY4 thật** | — | 0 | **CHƯA THỰC HIỆN** | — |

> ⚠️ **Chưa kiểm thử trên STUDY4 thật.** Mọi trang STUDY4 trong báo cáo này là **mock fixtures** dựng theo cấu trúc DOM ghi trong `STUDY4_DOM_REPORT.md` (Phase 1). Nội dung là giả.
> Trong E2E, Chromium được chạy với `--host-resolver-rules=MAP * ~NOTFOUND` và `--proxy-server=direct://`, nên không thể truy cập study4.com thật. Không có lượt luyện đề nào được tạo trên tài khoản thật.

Chạy lại toàn bộ:

```bash
npm install && npm test
```

## 1. Mock fixtures (`tests/fixtures/`)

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
| `sample-import-39997781.json` | Mẫu JSON Export chứa result 39997781 (đã gỡ cờ testData để kiểm tra việc tự gắn lại) |

**Chuỗi canh gác:** câu hỏi, lựa chọn, đáp án, lựa chọn của người dùng, transcript, lời giải, đáp án đúng, csrf token, uid, extra_data và tên hồ sơ đều chứa chuỗi `SECRET_*`. Các test bảo mật khẳng định chuỗi này **không bao giờ** xuất hiện trong IndexedDB, `chrome.storage`, file xuất, chẩn đoán hay kết quả probe.

## 2. Đối chiếu yêu cầu kiểm thử của brief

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
| JSON Export / Import | ✅ | ✅ | ✅ | Hợp lệ theo `DATA_SCHEMA.json` (ajv); loại trừ testData; import chống trùng |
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
| Sync interface (retry/backoff/idempotency/dead-letter/inflight recovery) | ✅ | | | Dùng adapter giả. v0.1 thực tế là `local-only` |

## 3. Lỗi phát hiện và đã sửa trong quá trình kiểm thử

| # | Phát hiện bởi | Lỗi | Sửa |
|---|---|---|---|
| 1 | E2E | Khi side panel được mở dưới dạng tab, `sender.tab` có giá trị nên router từ chối lệnh của side panel | Nhận diện trang extension bằng `sender.id` + origin, không dựa vào `sender.tab` |
| 2 | E2E | Hộp xác nhận mở rồi đóng trong < 50 ms thì không ghi được `SUBMIT_DIALOG_OPENED`/`SUBMIT_CANCELED` (do observer có debounce) | Bỏ debounce. Đọc `addedNodes` để nhận cả hộp xác nhận xuất hiện rất ngắn |
| 3 | Unit | Registry vẫn truy vấn key `UNVERIFIED` nếu key đó có selector | Ép key `UNVERIFIED` luôn trả null/[] |
| 4 | Test tĩnh | Mascot đọc `e.key` để hỗ trợ bàn phím | Dùng `click` có `detail === 0` của `<button>`, không đọc phím |
| 5 | E2E | Ở màn hình ≤ 1024 px, mascot mờ nhưng vẫn đè lên vùng câu hỏi | Thêm vị trí "nép mép" cạnh trái trước khi phải dùng dạng mờ |

## 4. Giới hạn của chính bộ kiểm thử

- Fixture được dựng **theo mô tả** cấu trúc DOM của Phase 1, không phải bản sao trang thật. STUDY4 thật có thể khác ở chi tiết: script của STUDY4, thời điểm render, modal, iframe, layout trên các kích thước màn hình khác.
- Chưa kiểm thử: tự nộp bài khi hết giờ, trang kết quả Full Test, layout toeic-v2 sau khi bấm bắt đầu, trang "Làm lại câu sai", màn hình cảm ứng.
- `chrome.sidePanel.open()` khi bấm mascot **chưa được kiểm thử**. Headless Chromium không hiển thị side panel thật, nên E2E mở side panel dưới dạng tab (`sidepanel.html?tabId=…`).
- Giới hạn của Playwright: khi một trang `chrome-extension://` đang mở, redirect 302 do `ctx.route` trả về ở tab khác không được chặn tiếp. Vì vậy test đóng side panel trước khi nộp bài. Đây không phải hành vi của extension.
- Mock DOM test chạy content script và service worker chung tiến trình, không có isolated world thật. E2E bù phần này.

## 5. Ảnh chụp (E2E trên mock, `docs/screenshots/`)

`sidepanel-consent-light.png`, `sidepanel-exam-light.png`, `sidepanel-review-light.png`, `sidepanel-review-dark.png`, `sidepanel-data-light.png`, `sidepanel-settings-light.png`, `exam-page-mascot.png`.

## 6. Đề xuất kiểm thử trên STUDY4 thật (người dùng thực hiện)

1. Đọc lại điều khoản STUDY4 (§4, §13.2(h) trong `STUDY4_FEASIBILITY_REPORT.md`) trước khi bật bất kỳ tính năng thu thập nào.
2. Cài extension, bấm **Bắt đầu đồng hành**, mở một đề luyện tập ngắn mà bạn **vốn định làm**. Không tạo lượt làm bài chỉ để thử.
3. Side Panel → Cài đặt → Chẩn đoán → **Kiểm tra selector trang hiện tại**. Mọi key bắt buộc phải "found".
4. Chạy `STUDY4_DOM_PROBE_V1.1.js` trên trang làm bài, trang kết quả, trang chữa đề. So sánh `missing` với `selectors.json`.
5. Kiểm tra: đổi Part, đánh dấu, hủy nộp, nộp → Review Mode, mở lại kết quả cũ, reload, hai tab.
6. Ghi kết quả vào phần "Kiểm thử trên STUDY4 thật" của báo cáo này. Chỉ đánh dấu ✅ cho mục đã thực sự kiểm tra.
