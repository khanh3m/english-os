# Báo cáo bảo mật & quyền riêng tư — LAC AI Copilot v0.2.0

Ngày rà soát: 2026-12-16. Phạm vi: mã nguồn `extension/` tại nhánh `feature/phase3-integration`.
Phương pháp: đọc mã + kiểm thử tự động (mức A unit/mock DOM, mức B Chromium + trang STUDY4 giả lập).
**Không** có kiểm thử xâm nhập độc lập và **chưa** chạy trên STUDY4 thật.

## 1. Tóm tắt

| Hạng mục | Kết luận | Bằng chứng |
|---|---|---|
| Gửi dữ liệu ra ngoài | **Không có.** Không `fetch`/XHR/WebSocket/`sendBeacon` trong mã; CSP trang extension `connect-src 'none'` | `securityStatic.test.js` (quét mã), E2E: danh sách request ra ngoài (`externalRequests`) = `[]` trong mọi kịch bản, kể cả đo hiệu năng |
| AI API / backend / đồng bộ | **Không có.** `SyncEngine` dùng `LocalOnlyAdapter` (`isAvailable() = false`) | `queueSyncExport.test.js`, `BACKEND_INTEGRATION_CONTRACT.md` |
| Quyền extension | Tối thiểu: `storage`, `sidePanel`. Không `host_permissions`, không `tabs`, `cookies`, `scripting`, `webRequest`, `alarms` | `manifest.json`; test "quyền tối thiểu" (unit + E2E) |
| Phạm vi URL | Content script chỉ chạy ở `https://study4.com/tests/*` và `https://www.study4.com/tests/*`, khung chính (`all_frames: false`) | `manifest.json` |
| Thu thập tự động tài khoản | **Không.** Không đọc cookie, token, CSRF, `uid`, mật khẩu, tên/hồ sơ người dùng | Danh sách `doNotRead`; quét rò rỉ chuỗi `SECRET_*` (fixture có `SECRET_UID`, `SECRET_PROFILE_NAME`, CSRF giả, transcript, đáp án, lời giải) |
| Phím gõ | Không đọc nội dung phím; `keydown` chỉ là tín hiệu "có tương tác" | `securityStatic.test.js` |
| Tính năng chưa được duyệt | Tự đọc kết quả, bảng dạng câu, trạng thái chữa đề: **tắt mặc định**; AI Assist: không có, không bật được | `constants.js` DEFAULT_SETTINGS; test cài đặt |
| Baseline ENGLISH OS | Không sửa; SHA-256 khớp `6f6f8724…ae89` | Test `baseline … không bị chỉnh sửa` |

Không phát hiện lỗi P0. Một lỗi P1 về phân quyền tin nhắn đã được sửa trong Phase 3 (mục 3).

## 2. Dữ liệu LAC đọc từ trang STUDY4

| Đọc | Mục đích | Không đọc |
|---|---|---|
| URL (đường dẫn, `testId`, `resultId`, tham số `part`) | Nhận diện trang, ghép kết quả | Query nhạy cảm khác |
| Sự có mặt của phần tử (selector) | Nhận diện loại trang, mức tương thích | — |
| Tiêu đề đề thi (`h1`, ≤ 160 ký tự) và nhãn đề (`span.tag.gray`, ≤ 40 ký tự) | Nhận diện TOEIC / IELTS / kỹ năng | Nội dung câu hỏi |
| Nhãn tab Part (≤ 30 ký tự), số thứ tự câu, `data-qid` | Đổi Part, đếm tiến độ | Lựa chọn của người dùng (chỉ biết "đã chọn") |
| Trạng thái `checked` của radio (đếm), câu được đánh dấu | Tiến độ | Giá trị đáp án đã chọn |
| `input[name=time_limit]` | Thời lượng đề | `start_time`, `timeleft_value`, `extra_data`, `uid`, `csrfmiddlewaretoken` |
| Số liệu trang kết quả, bảng dạng câu, trạng thái câu chữa đề | **Chỉ khi người dùng tự bật** (thử nghiệm, có hộp xác nhận) | Đáp án đúng, transcript, lời giải (`.text-answerkey`, `.context-transcript`, `.question-explanation-wrapper`) |
| Sự kiện audio play/pause/ended | Thời gian nghe | Nội dung audio |

## 3. Ranh giới tin nhắn (message routing)

- Service worker chỉ nhận tin từ chính extension (`sender.id === chrome.runtime.id`); tab chỉ được chấp nhận khi URL thuộc STUDY4.
  Không có `onMessageExternal` / `externally_connectable`.
- **Sửa P1 (Phase 3):** trước v0.2.0, content script (chạy trong trang STUDY4) có thể gửi các lệnh dành cho side panel
  (xuất dữ liệu, đọc tổng quan, xoá…). Nếu trang bị chèn mã, kẻ tấn công không gọi được trực tiếp `chrome.runtime` từ main world,
  nhưng nguyên tắc đặc quyền tối thiểu vẫn bị vi phạm. Từ v0.2.0 tab chỉ được gửi `PING, HELLO, EVENTS, TAB_STATE, OPEN_SIDE_PANEL`;
  lệnh khác trả `extension_only`. Test: `compatibilityPipeline.test.js` (router allowlist).
- `tabId` do trang extension gửi phải là số nguyên. Dữ liệu `HELLO.detection` và `TAB_STATE` được nhân bản JSON và giới hạn 64 KB.

## 4. Lưu trữ & toàn vẹn

- Dữ liệu: IndexedDB `lac-copilot` + `chrome.storage.local` + `chrome.storage.session` của extension, trên máy người dùng.
- Mọi bản ghi được kiểm tra theo `DATA_SCHEMA.json` (strict) khi nhập JSON; tên khoá nhạy cảm (password, cookie, token, csrf,
  transcript, explanation, innerhtml, userid, email, phone…) bị từ chối ở mọi độ sâu. File nhập ≤ 10 MB, sai thì từ chối toàn bộ.
- `Db.write` là giao dịch nguyên tử: kiểm tra mọi thao tác trước khi mở transaction; lỗi giữa chừng → `abort` (sửa trong Phase 3, có test).
- Nâng cấp dữ liệu (migration) không xoá / không reset; resumable; trạng thái ở `meta.migrations`.
- Xoá dữ liệu cần gõ `XOA`; tăng `dataEpoch` để event cũ đang trên đường gửi không "hồi sinh" dữ liệu đã xoá.

## 5. Chống XSS / chèn mã

- Side panel dựng DOM bằng `textContent` (`ui.js` `el()`); không `innerHTML` với dữ liệu (test quét mã). Hai chỗ `innerHTML`
  duy nhất gán **nội dung tĩnh của extension** (ảnh SVG LAC trích từ baseline, CSS) — không có dữ liệu trang hay người dùng.
- Mascot nằm trong Shadow DOM `closed` trên trang STUDY4; không tự click, không tự nộp bài, không sửa radio (test quét mã).
- CSP trang extension: `script-src 'self'; object-src 'self'; connect-src 'none'`; không inline script; không tải thư viện từ CDN.

## 6. Quyền riêng tư người dùng

- Không ghi gì trước khi người dùng bấm **Bắt đầu đồng hành** (đồng ý). Có thể tạm dừng, ẩn mascot, xuất JSON, xoá toàn bộ.
- Cài đặt → "Theo dõi & quyền riêng tư" → mục mở rộng **"LAC thu thập gì?"** liệt kê điều trên bằng tiếng Việt.
- `tabId` (số tạm thời của Chrome) có trong phiên để phân biệt tab song song; không phải định danh tài khoản.
- Gỡ tiện ích xoá toàn bộ dữ liệu cục bộ (cảnh báo trong INSTALL_GUIDE).

## 7. Điều khoản STUDY4 — câu hỏi chưa giải quyết

Không truy cập được trang điều khoản STUDY4 từ môi trường phát triển (mạng chặn study4.com) và **chưa có xác nhận bằng văn bản**
từ STUDY4. Vì vậy các câu hỏi sau vẫn **mở**; tính năng liên quan giữ trạng thái tắt mặc định:

1. Extension của bên thứ ba có được đọc DOM trang làm bài / trang kết quả để thống kê cá nhân cho chính người dùng không?
2. Có được tự đọc số câu đúng / bảng dạng câu / trạng thái chữa đề (dù chỉ lưu trên máy) không?
3. Có được hiển thị lớp phủ (mascot) trên trang làm bài không, kể cả khi đã tự né vùng nội dung?
4. Đồng bộ thống kê (không gồm nội dung đề) sang ENGLISH OS ở Phase 4 có phù hợp điều khoản không?
5. STUDY4 có cơ chế chống bot / giới hạn tự động hoá nào áp dụng cho extension đọc thụ động không? (LAC không gửi request tới STUDY4,
   không tự thao tác, nhưng cần xác nhận.)

Người chịu trách nhiệm sản phẩm cần đọc điều khoản hiện hành của STUDY4 và quyết định trước khi bật các tính năng thử nghiệm
cho người dùng khác ngoài chính mình.

## 8. Rủi ro còn lại

| Mức | Rủi ro | Giảm thiểu |
|---|---|---|
| P2 | Selector đổi → LAC đọc nhầm phần tử (vd. đếm sai) | Registry có trạng thái VERIFIED/FALLBACK/UNVERIFIED; UNVERIFIED không bao giờ đọc; mức tương thích tự hạ khi thiếu selector |
| P2 | Tiêu đề / nhãn đề được lưu (≤ 160/40 ký tự) — là thông tin công khai của đề, không phải dữ liệu cá nhân | Không lưu nội dung câu hỏi |
| P3 | Dữ liệu cục bộ không mã hoá ở mức extension (dựa vào bảo vệ hồ sơ Chrome / hệ điều hành) | Không lưu dữ liệu nhạy cảm; người dùng có thể xoá |
| P3 | "Load unpacked" cần Developer mode; người dùng phải tự tin nguồn file zip | Phát hành qua Chrome Web Store ở giai đoạn sau |
