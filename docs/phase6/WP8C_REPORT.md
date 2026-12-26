# WP8c — Báo cáo phát triển: gợi ý theo luật

Ngày 2026-12-26. Nhánh `feature/phase6c-wp8c-suggestions`, tách từ `d0b76f2`. Extension **0.5.0, bản xem trước**.

**Trạng thái: phát triển xong ở local, chờ nghiệm thu độc lập.** Chưa kiểm trên Chrome của PO hay STUDY4 thật. Không nằm trong gói 0.4.0-rc1.

## 1. Người dùng có gì mới

Trong **Kho kiến thức** có nút **🔧 Gợi ý**. Người dùng dán câu tự viết, bấm **Tìm gợi ý**, rồi chấp nhận, sửa hoặc từ chối từng mục.

| Nhóm | Số luật | Ví dụ |
|---|---|---|
| Cụm động từ | 60 | put off, carry out |
| Kết hợp từ | 62 | meet a deadline |
| Lỗi hay gặp | 15 | discuss about, look forward to + V |

- Chưa bấm thì không có gì chạy; chưa duyệt thì không có gì vào kho.
- Mỗi lần tối đa 4.000 ký tự và 20 gợi ý.
- LAC không tự đặt nghĩa tiếng Việt. Cụm từ chưa có nghĩa vào "Chờ bổ sung" như hiện nay.
- Mục đã từ chối không hiện lại. Mục đã có trong kho được đánh dấu.
- Có bảng đếm chấp nhận, sửa, từ chối theo từng luật, chỉ trên máy.

## 2. Dữ liệu và quyền riêng tư

| Dữ liệu | Nằm ở đâu | Rời máy? |
|---|---|---|
| Đoạn văn đã dán | Bộ nhớ của panel | Không. Không ghi xuống đĩa |
| Bản nháp | IndexedDB `knowledgeDrafts` | Không: không đồng bộ, không vào JSON, CSV, chẩn đoán |
| Mục bị từ chối | `rejectedSuggestions`: mã băm, mã luật, thời điểm | Không |
| Bộ đếm, chuỗi ngẫu nhiên của máy | `chrome.storage.local` | Không |
| Mục **đã chấp nhận** | Kho kiến thức | Như mọi mục khác: chỉ khi người dùng đã đồng ý đồng bộ kiến thức |

Mục đã chấp nhận mang mã luật và mã băm của đoạn văn. Mã băm trộn chuỗi ngẫu nhiên chỉ có trên máy, nên máy chủ không đoán ngược được câu gốc bằng cách thử câu ngắn.

Không AI, không gọi mạng, không đọc trang STUDY4, không thêm quyền. "Ẩn mọi tính năng AI và gợi ý" tắt cả màn hình lẫn bộ trích.

## 3. Mã

| File trong `lac-copilot/extension/src/` | Vai trò |
|---|---|
| `shared/ruleData.js` | Danh sách luật, mỗi dòng kèm câu khớp và câu đối chứng |
| `shared/ruleExtractor.js` | Bộ trích, hàm thuần |
| `background/suggestionService.js` | Tìm, sửa, chấp nhận, từ chối |
| `sidepanel/suggest.js` | Màn duyệt |
| `constants.js`, `service-worker.js`, `sidepanel.{js,html,css}` | Nối vào phần có sẵn |

Không đổi migration, API, schema dữ liệu, quyền trong manifest, V3.6, V3.7, V3.8, mã backend. Backend chỉ thêm một test (W8C-13).

## 4. Khác với đặc tả

| Điểm | Lý do |
|---|---|
| 62 kết hợp từ thay vì 60 | Đặc tả ghi 60 là đề xuất |
| Bộ câu kiểm riêng đã được dùng để chỉnh một luật (`although_but`) | Luật báo nhầm "small, but clean". Vì vậy kết quả trên bộ câu này không còn hoàn toàn khách quan |

## 5. Cần PO

1. **D17 — vị trí.** PO duyệt làm theo đặc tả nhưng chưa chọn A hay B. Tôi làm theo khuyến nghị **B** (mục con trong Kho). Chuyển sang tab riêng thì chủ yếu sửa giao diện.
2. **Người duyệt tiếng Anh.** Danh sách ở [`WP8C_RULE_LIST.md`](WP8C_RULE_LIST.md) do Claude Code soạn, chưa có người duyệt. Nên duyệt 15 lỗi trước.

Xem thêm: [kiểm thử](WP8C_TEST_REPORT.md) · [giới hạn](WP8C_KNOWN_LIMITATIONS.md) · [bàn giao nghiệm thu](WP8C_ACCEPTANCE_HANDOFF.md).
