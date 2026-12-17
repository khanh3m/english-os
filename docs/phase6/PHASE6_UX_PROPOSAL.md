# Phase 6 — Đề xuất UI/UX

> Giữ nguyên design system đã duyệt: shell, card, bảng màu, font, mascot LAC và animation của V3.6, cùng side panel 280–600 px của LAC Copilot.
> Baseline `english-os-v3.6-animated-lac.html` **không sửa**. Trang dashboard mới dựng qua `frontend/src` thành file **V3.8 Connected**.
> Đây là bản mô tả wireframe bằng chữ; mockup trực quan làm ở WP-UX sau khi PO duyệt hướng đi.

## 1. Giọng điệu LAC

- Thân thiện, thư giãn, không phán xét. Ví dụ: "Lưu lại rồi nè! Mai mình ôn nhẹ 1 phút nhé 🌱"; "Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn."
- Không có đếm ngược, không có thông báo "bạn đã bỏ lỡ", không xếp hạng.
- Animation của LAC (đã có `lacAnimationController`): vui khi lưu, gật đầu khi ôn đúng, động viên khi "Chưa nhớ".

## 2. Màn hình

### 2.1 Quick Capture (extension, P0)

- **Mở bằng một trong ba cách:**
  - nút "＋ Lưu nhanh" cố định ở side panel;
  - menu chuột phải "Lưu vào kho LAC" khi bôi đen chữ;
  - phím tắt (ví dụ `Alt+Shift+L`, cấu hình qua `chrome://extensions/shortcuts`).
- **Form một màn hình:**
  - Ô **Thuật ngữ** (điền sẵn phần bôi đen; trên STUDY4 tối đa 6 từ / 60 ký tự, có giải thích ngắn).
  - Chip **Loại** (9 loại; đoán sẵn bằng luật, ví dụ có `sb/sth` → Idiom/Phrasal).
  - Ô **Nghĩa/ghi chú** (tuỳ chọn).
  - Ô **Ví dụ của bạn** (tuỳ chọn; placeholder "Viết một câu của riêng bạn…").
  - Công tắc "Gắn vào phiên đang học" (mặc định bật nếu có phiên).
- **Lưu** = Enter. Nếu trùng, hiện thẻ mục cũ với hai nút "Mở mục cũ" và "Vẫn lưu (khác loại)".
- **Mục tiêu:** ≤ 3 thao tác, trung vị ≤ 10 giây.

### 2.2 Knowledge Bank (extension tab "Kho" + V3.8 trang "Kho tri thức")

- **Đầu trang:**
  - ô tìm kiếm;
  - chip lọc loại (có số đếm);
  - menu lọc nâng cao: trạng thái học, mức thành thạo, nguồn "Bạn viết / AI gợi ý / Nhập file", tag, phiên/bài thi, khoảng ngày.
- **Danh sách thẻ:**
  - thuật ngữ, loại (màu theo loại, dùng lại bảng màu tab của V3.6 prototype), nghĩa ngắn;
  - thanh mức 0–5;
  - biểu tượng nguồn (✍️ bạn / ✨ AI đã duyệt / 📥 nhập);
  - nhãn "đến hạn ôn".
- **Sắp xếp:** mới nhất, đến hạn, A–Z, mức thấp nhất.
- **V3.8:** layout lưới card như trang "Vocabulary Bank" prototype, thay dữ liệu mẫu bằng `/v1/knowledge`. Nhãn "dữ liệu mẫu" được gỡ **chỉ** ở trang đã nối dữ liệu thật.

### 2.3 Knowledge Detail

- **Tiêu đề, loại, nút sửa.**
  - Trường theo loại: Vocabulary = nghĩa, từ loại, IPA (tuỳ chọn); Grammar = cấu trúc, giải thích; Common mistake = Sai → Đúng + vì sao; …
- **"Ví dụ của bạn"**, với nhãn nguồn của ngữ cảnh.
- **Nguồn gốc:**
  - "Bạn tạo ngày …, từ phiên *Mock Test A – Part 5* (link mở phiên)";
  - với mục AI: "✨ AI gợi ý (rules / Chrome AI), bạn đã duyệt ngày …, độ tin cậy …".
- **Học tập:** trạng thái, mức, lần ôn gần nhất, lần ôn tới; nút "Ôn ngay", "Đánh dấu đã thuộc", "Lưu trữ".
- **Liên quan:** cùng tag, cùng phiên.
- **Nguy hiểm:** "Xoá mục này". Hộp xác nhận nói rõ: xoá ở máy này; nếu đang đồng bộ thì cũng xoá ở máy chủ và các thiết bị khác qua bia mộ.

### 2.4 Session Learning Summary (extension, hiện khi phiên kết thúc hoặc mở lại phiên)

- **Thẻ "Phiên vừa rồi":** thời lượng (hoặc "—" nếu chưa biết), kết quả nếu có (đúng/sai/bỏ qua của STUDY4, **không** quy đổi điểm), số câu đánh dấu cần ôn.
- **"Bạn đã lưu N mục trong phiên này"** (liệt kê).
  - N = 0 thì LAC hỏi nhẹ: "Có điều gì bạn muốn nhớ từ bài này không?", kèm nút Quick Capture.
- **Không có câu như** "bạn yếu ngữ pháp X". Chỉ mô tả số liệu thật (PRD §6).

### 2.5 AI Extraction Review (6C+, sau quyết định AI)

- **Nhập:** ô dán văn bản (≤ 4000 ký tự) với nhắc "Chỉ dán nội dung bạn có quyền dùng (bài bạn tự viết, ghi chú của bạn…). Không dán đề/đáp án STUDY4."
  - Nếu provider gửi ra ngoài: hiện hộp đồng ý `ai_processing` lần đầu và xác nhận mỗi lần.
- **Danh sách đề xuất:** checkbox, loại, thuật ngữ, nghĩa, độ tin cậy (thanh 3 nấc), lý do ngắn.
  - Nhãn "Đã có trong kho" kèm "Cập nhật mục cũ".
- **Hành động:** từng mục "Chấp nhận / Sửa / Từ chối"; hàng loạt "Chấp nhận đã chọn".
  - Mục chấp nhận → `confirmed`, `origin=ai`.
  - Mục từ chối → không gợi ý lại.
- **Trạng thái lỗi:** "AI trên máy chưa sẵn sàng — bạn vẫn có thể lưu thủ công".

### 2.6 Search & Filter

- Tìm theo tiền tố trên `title`, `fields.meaning`, `note`, `tags`, chạy cục bộ trên IndexedDB.
- Bỏ dấu tiếng Việt khi so khớp ("nghia" khớp "nghĩa").
- Lưu bộ lọc gần nhất. Bộ lọc nhanh: "Đến hạn hôm nay", "Mới tuần này", "Lỗi sai của tôi".

### 2.7 Knowledge Progress (extension tab "Tiến độ kho" + V3.8)

- **Vòng tròn theo trạng thái** (new / learning / reviewing / mastered).
- **Cột chồng theo tuần:** số mục mới và số lượt ôn.
- **Phân bố theo loại.**
- **"Đến hạn 7 ngày tới".**
- Văn bản mô tả, không đánh giá. Ví dụ: "Tuần này bạn thêm 12 mục, ôn 30 lượt."
- Không có điểm TOEIC dự đoán.

### 2.8 Ôn tập nhẹ (P1)

- **"Ôn 5 phút với LAC":** thẻ lật (mặt trước thuật ngữ, mặt sau nghĩa + ví dụ của bạn); 3 nút "Chưa nhớ / Hơi nhớ / Nhớ rồi".
- Dừng lúc nào cũng được; tiến độ vẫn lưu.
- Dùng lại khung "AI Training Center" của V3.6 cho bản dashboard, thay câu hỏi mẫu bằng mục đến hạn thật.

## 3. Trạng thái và khả năng tiếp cận

- **Trạng thái:**
  - **rỗng:** LAC mời "lưu mục đầu tiên";
  - **đang tải:** skeleton;
  - **ngoại tuyến:** chấm cam "đang lưu trên máy";
  - **lỗi đồng bộ:** liên kết tới "Dữ liệu → Đồng bộ".
- **Khả năng tiếp cận:**
  - điều hướng bằng bàn phím trong Quick Capture và ôn tập;
  - `aria-label` tiếng Việt;
  - tương phản theo bảng màu hiện có;
  - side panel kiểm ở 280 / 400 / 600 px như Phase 3.

## 4. Câu hỏi UX cho PO

1. Phím tắt mặc định nào? (đề xuất `Alt+Shift+L`)
2. Session Learning Summary tự bật khi phiên kết thúc hay chỉ hiện chấm thông báo trên tab "Bây giờ"? (đề xuất: chấm thông báo, không tự bật)
3. Cho phép ẩn hẳn mọi tính năng AI trong Cài đặt? (đề xuất: có; mặc định ẩn cho tới 6C)
