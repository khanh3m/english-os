# WP8c — Bàn giao nghiệm thu

Ngày 2026-12-26. Nhánh `feature/phase6c-wp8c-suggestions`; so với `d0b76f2`. Trạng thái: **chờ nghiệm thu độc lập**.

## 1. PO xem thử

Dùng `docs/phase6/wp8c-demo/`; đọc `README.md` trong đó trước khi cài. **Cài vào thư mục riêng, không đè bản đang dùng.**

| # | Làm | Mong đợi |
|---|---|---|
| 1 | Kho kiến thức → **🔧 Gợi ý** | Mở màn dán câu |
| 2 | Dán `We put off the picnic. She met the deadline. We discussed about it.` → **Tìm gợi ý** | 3 gợi ý: put off, meet a deadline, discuss about |
| 3 | Từ chối một mục, tìm lại cùng câu | Mục đó không hiện, có dòng "Bỏ qua 1 mục bạn đã từ chối" |
| 4 | Sửa một mục, thêm nghĩa, rồi Chấp nhận | Vào Kho, có nhãn nguồn 🔧 |
| 5 | Tìm lại | Mục đã lưu ghi "Đã có trong kho" |
| 6 | Cài đặt → bật "Ẩn mọi tính năng AI và gợi ý" | Nút Gợi ý biến mất |

## 2. Codex

- Chạy lại regression ([lệnh và số mong đợi](WP8C_TEST_REPORT.md)).
- **Viết bộ câu riêng**, không đọc `suggestCorpus.js` trước. Đây là phần tôi không tự kiểm khách quan được. Ưu tiên câu đúng dễ bị 15 luật lỗi báo nhầm.
- Làm mới panel khi đang gõ, đang sửa, đang hỏi thay thế; đổi tài khoản giữa chừng.
- Hai panel cùng chấp nhận một bản nháp.

## 3. Antigravity

- Xác nhận không có migration, API hay quyền mới: so `manifest.json`, `central-db/supabase`, `backend/supabase` với `819adc6`.
- Văn bản dán, bản nháp, từ chối, bộ đếm có rời máy theo đường nào không: đồng bộ, xuất, chẩn đoán, log.
- `inputHash` có đoán ngược được khi không có chuỗi ngẫu nhiên của máy không.

## 4. Chưa làm

Chưa merge, chưa phát hành, chưa đưa vào gói 0.4.0, chưa kiểm trên STUDY4 thật. Bản 0.5.0 chỉ được tính phát hành sau 0.4.0.
