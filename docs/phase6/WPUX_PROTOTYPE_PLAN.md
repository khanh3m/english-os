# WP-UX — Kế hoạch prototype HTML tương tác (chưa bắt đầu)

> Mốc mới do PO thêm: **sau WP0, trước WP1**. Tài liệu này chỉ là kế hoạch; bắt đầu khi PO duyệt (cửa G0).
> Ràng buộc PO: dựa trên **baseline V3.6 đã duyệt**, không tự thiết kế lại toàn app; gửi **đầy đủ file HTML** mỗi lần cập nhật; **không** kết nối cloud; **không** giả lập AI thật; dữ liệu demo **có nhãn rõ ràng**.

## 1. Mục tiêu

- Để PO và người dùng **thấy và bấm thử** luồng Personal Knowledge Bank trước khi viết mã thật (WP1–WP8).
- Chốt bố cục, câu chữ của LAC, trạng thái rỗng/lỗi và số thao tác của Quick Capture — giảm sửa lại ở 6B.
- Không phải sản phẩm: không lưu dữ liệu thật, không thay thế V3.7.

## 2. Cách dựng (bám baseline, không sửa V3.6)

| Hạng mục | Quyết định |
|---|---|
| Nguồn | `english-os-v3.6-animated-lac.html` (SHA-256 `6f6f8724…ae89`) — **chỉ đọc** |
| Lớp prototype | `frontend/prototype6/proto.css` + `frontend/prototype6/proto.js` (mới) |
| Script dựng | `frontend/build-prototype6.mjs`, cùng kiểu `build-v37.mjs`: kiểm SHA V3.6 trước khi dựng; chỉ áp các thay thế liệt kê sẵn, mỗi chuỗi gốc phải xuất hiện đúng 1 lần; dừng nếu lệch |
| Đầu ra | `prototypes/english-os-phase6-knowledge-prototype.html` — **một file tự chứa** (CSS/JS/ảnh LAC nội tuyến như V3.6) |
| Tái sử dụng | Shell, sidebar, biến màu (`--accent`, `--lav`, `--sun`, `--panel`…), card, font, mascot và `lacMood`/animation hiện có của V3.6. Không thêm thư viện ngoài, không font tải từ mạng |
| Trang dùng lại | `vocab` "Kho tri thức", `review` "Ôn tập thông minh", `skills` "Tiến độ & năng lực", `study` "STUDY4 Copilot" (thay bằng khung mô phỏng side panel). Các trang khác giữ nguyên như V3.6 với nhãn "prototype V3.6" |
| Không đụng | V3.6, V3.7, `frontend/src/*` (V3.7), extension, backend, DB |

## 3. Màn hình và kịch bản bấm thử

| # | Màn hình | Đặt ở | Nội dung tương tác | Tài liệu nguồn |
|---|---|---|---|---|
| 1 | **Knowledge Bank** | trang "Kho tri thức" + tab "Kho" trong khung side panel | Tìm (bỏ dấu), chip 9 nhóm có đếm, lọc nâng cao, sắp xếp, thẻ có biểu tượng nguồn ✍️/🔧/📥, nhãn "đến hạn" | UX §2.2, §2.6 |
| 2 | **Quick Capture** | khung side panel (nút "＋ Lưu nhanh"; mô phỏng phím tắt bằng nút "giả lập Alt+Shift+L") | Form thủ công; đoán loại theo luật trên chữ gõ; ô "Từ loại / nghĩa này"; 3 kết quả kiểm trùng (trùng mục / nghĩa khác / gần trùng); bộ đếm thao tác hiển thị để đo ≤ 3 | UX §2.1; Architecture §4 |
| 3 | **Knowledge Detail** | mở từ thẻ | Trường theo loại, "các nghĩa khác", ví dụ của bạn, nguồn gốc (không %), học tập, xoá có hộp xác nhận nêu phạm vi | UX §2.3 |
| 4 | **Session Summary** | khung side panel, tab "Bây giờ" | Nút "giả lập kết thúc phiên" → chỉ hiện **chấm nhỏ**; mở ra mới thấy thẻ; trường hợp N = 0 và N > 0; công tắc tắt thông báo | UX §2.4 |
| 5 | **Smart Review** ("Ôn 5 phút") | trang "Ôn tập thông minh" | Thẻ lật, 3 nút; dừng/tiếp tục; xem `dueAt` thay đổi theo luật SM-2 rút gọn (tính trong trình duyệt, chỉ minh hoạ) | UX §2.8; Architecture §5.1 |
| 6 | **Knowledge Progress** | trang "Tiến độ & năng lực" (đề xuất đổi nhãn trong prototype thành "Tiến độ kho") | Vòng trạng thái, cột theo tuần, phân bố nhóm, đến hạn 7 ngày; **nút chuyển bộ dữ liệu "ít dữ liệu / đủ dữ liệu"** để thấy câu "LAC cần thêm dữ liệu" | UX §2.7; PRD §6 |
| 7 | **AI Extraction Review — concept** | trang "Kho tri thức" → "Gợi ý chờ duyệt" | (a) E0 theo luật: dán câu của bạn → danh sách gợi ý định sẵn từ bộ luật nhỏ chạy trong trình duyệt, tín hiệu "chắc hơn / cần xem kỹ"; (b) khối concept AI mô hình với **băng rôn "Ý tưởng — chưa hoạt động, không có AI thật"**, nút bị vô hiệu | UX §2.5; AI options |
| — | **Cài đặt** | khung side panel | "Ẩn mọi tính năng AI / gợi ý tự động" → ẩn ngay màn 7 và mọi nút liên quan | UX §2.9 |

Khung side panel mô phỏng đổi được bề rộng **280 / 400 / 600 px** để xem bố cục như extension thật.

## 4. Dữ liệu demo

- Khoảng 30–40 mục do dự án tự soạn (từ vựng TOEIC thông dụng, câu ví dụ tự viết), **không** lấy câu hỏi, đáp án, transcript hay nội dung nào của STUDY4.
- Có sẵn ca minh hoạ: "address (n)" và "address (v)" (khác nghĩa); một mục `paraphrase` trong nhóm Từ vựng; một mục gợi ý đã duyệt (🔧); một mục nhập file (📥).
- **Nhãn:** băng rôn cố định "Dữ liệu minh hoạ — prototype, không lưu, không kết nối máy chủ" trên mọi màn hình; mỗi thẻ có chấm "demo".
- Trạng thái chỉ giữ trong bộ nhớ trang (tải lại = về dữ liệu gốc). **Không** ghi `localStorage` để không lẫn với dữ liệu prototype V3.6.

## 5. Không làm

- Không `fetch`/`XMLHttpRequest`/WebSocket/`navigator.sendBeacon`; không URL máy chủ, không khoá, không JWT.
- Không mô hình AI, không gọi dịch vụ; concept AI chỉ là ảnh tĩnh/khối HTML có băng rôn.
- Không hiện % độ tin cậy, không điểm TOEIC dự đoán, không câu "điểm yếu".
- Không sửa V3.6/V3.7, không sửa extension/backend/DB.

## 6. Kiểm tra trước khi gửi (đã chạy thật mỗi lần)

| Kiểm | Cách |
|---|---|
| V3.6 không đổi | SHA-256 trước/sau dựng |
| Bản dựng khớp nguồn | Dựng lại → cùng SHA-256 (test FE-P1, cùng kiểu FE1 của V3.7) |
| Không gọi mạng | Quét chuỗi (`fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `http`) trong phần prototype + Playwright chặn mọi request ngoài `file://` và đếm = 0 |
| Nhãn dữ liệu demo | Playwright: băng rôn hiện ở mọi màn hình (7 màn + cài đặt) |
| Không % / không "điểm yếu" | Quét chuỗi hiển thị |
| Bề rộng | Ảnh chụp ở 280/400/600 px và desktop (deviceScaleFactor 1 cho ảnh kiểm; ảnh gửi PO dùng 2) |
| Bàn phím | Tab/Enter trong Quick Capture và Ôn tập |
| Console | Không lỗi |

Kết quả ghi trong `docs/phase6/WPUX_REPORT.md` khi làm.

## 7. Bàn giao và vòng lặp

- Mỗi vòng gửi **đầy đủ** file `english-os-phase6-knowledge-prototype.html` (không gửi bản vá) kèm ảnh chụp chính và danh sách thay đổi.
- Dự kiến 2 vòng: V1 (đủ 7 màn) → PO góp ý → V2 (chốt). Các quyết định chốt được ghi ngược vào `PHASE6_UX_PROPOSAL.md` trước WP1.
- Phần phím tắt (UX §3.1): prototype chỉ mô phỏng; **ma trận kiểm xung đột** cần máy thật của người dùng (Windows + bộ gõ tiếng Việt). Claude chuẩn bị phiếu kiểm; người dùng điền khi tiện — kết quả cần có trước WP3.

## 8. Ước lượng, nhánh, điều kiện xong

- Ước lượng: 3–4 ngày công (V1 ~2,5; V2 ~1).
- Nhánh: `feature/phase6-wpux` tạo từ `feature/phase6a-discovery`.
- Xong khi: UX-1…UX-6 trong `PHASE6_ACCEPTANCE_CRITERIA.md` đạt và PO chốt V2.

## 9. Câu hỏi cho PO trước khi bắt đầu

1. Đồng ý đặt prototype ở file riêng `prototypes/english-os-phase6-knowledge-prototype.html` (không gộp vào V3.7)?
2. Đồng ý đổi nhãn "Tiến độ & năng lực" thành "Tiến độ kho" **trong prototype** (phù hợp quyết định không đánh giá năng lực)? V3.6 vẫn giữ nguyên.
