# G1 — Sổ rủi ro

Ngày 2026-12-26. Mức độ và khả năng là **đánh giá của tôi** (Suy luận), không phải số đo. Các test nêu ở đây chạy local với dữ liệu tổng hợp.

## 1. Tóm tắt

| ID | Rủi ro | Mức độ | Khả năng | Còn lại |
|---|---|---|---|---|
| R01 | Deadlock khi nạp đồng thời | Trung bình | Thấp | Chờ QA 0017 |
| R02 | Chờ khoá lâu | Thấp | Thấp với 1–2 thiết bị | Đã đo local, chưa đo cloud |
| R03 | Mất dữ liệu | Cao | Thấp | Thấp nếu sao lưu đạt |
| R04 | Event trùng | Trung bình | Thấp | Thấp |
| R05 | Lượt ôn trùng | Trung bình | Thấp | Thấp |
| R06 | Dữ liệu đã xoá sống lại | Cao | Thấp | Chờ QA 0017; client cũ trên cloud chưa kiểm |
| R07 | Schema không tương thích | Cao | Thấp | Thấp |
| R08 | Lỗi đăng nhập | Trung bình | Thấp | Thấp |
| R09 | RLS sai | Cao | Rất thấp | Thấp |
| R10 | Áp dở gói migration | Trung bình | Thấp | Thấp |
| R11 | Sao lưu hoặc khôi phục hỏng | Cao | **Trung bình** | Cao cho tới khi diễn tập với dump thật |
| R12 | Extension cũ với DB mới | Trung bình | Thấp | Thấp |
| R13 | Dự án dev bị tạm dừng | Trung bình | **Trung bình–Cao** | Cần PO kiểm |
| R14 | PAT thiếu quyền làm G1 dừng giữa chừng | Trung bình | **Trung bình** | Giải bằng RB-01 |
| R15 | SHA lệch do Windows đổi xuống dòng | Trung bình | Trung bình | Giải bằng RB-04 |
| R16 | Lộ PAT hoặc bản dump | Cao | Thấp | Thấp nếu theo quy trình |
| R17 | Collation khác local | Trung bình | Thấp | Kiểm ở bước 4, 8 |

## 2. Chi tiết

| ID | Ảnh hưởng | Phát hiện | Giảm thiểu | Phục hồi | Phụ trách |
|---|---|---|---|---|---|
| R01 | Lô bị trả 503, client gửi lại; không mất dữ liệu | Log `40P01` | 0017 lấy khoá theo (người dùng, loại) trước khi mở lô; FR-1…4: 0/30 deadlock, trước đó 30/30 | Client tự thử lại. Nếu còn chu trình: 0018 | Antigravity kiểm, Claude sửa |
| R02 | Đồng bộ chậm khi một người dùng nhiều thiết bị cùng gửi | Log thời gian, `55P03` | Khoá chỉ trong phạm vi một người; `55P03` → 503 có hẹn thử lại | 0018 đổi phạm vi khoá | Claude đo, Antigravity đánh giá |
| R03 | Mất kiến thức hoặc bài E7 | So ảnh chụp bước 3 và 7 | Migration không xoá dòng; dump; tạm dừng đồng bộ | Nạp lại dump, phê duyệt riêng | PO (sao lưu), Claude |
| R04 | Thống kê sai | Số dòng tăng bất thường | Khoá chính `(user_id, event_id)` ở DB | Không cần dọn: máy chủ trả `duplicate` | Antigravity |
| R05 | Lịch ôn sai | Trả `duplicate` hoặc `review_conflict` | Khoá `(user_id, review_id)`, so nội dung | Phát lại nhật ký | Antigravity |
| R06 | Vi phạm Q1 và quyền xoá | Truy vấn: dòng sống có bia mộ cùng khoá | Khoá 0015, 0016; kiểm lại bia mộ sau khi chờ; chỉ cho `READ COMMITTED` | Xoá lại; 0018 | Antigravity |
| R07 | Backend hoặc extension lỗi sau G1 | Bước 9 `smoke`; `503 db_version_unsupported` | Chiếu schema 1.2 cho client cũ; `minDb` ở từng route | 0018 | Claude |
| R08 | Không đăng nhập được | Smoke 401/200 | G1 không chạm Auth, secret | Không liên quan G1: xem cấu hình Auth | PO |
| R09 | Đọc chéo dữ liệu | `verify`: RLS, quyền anon, quyền ghi | Mọi bảng bật RLS; ghi chỉ qua hàm | Dừng đồng bộ; 0018 ngay | Antigravity |
| R10 | DB ở trạng thái 11–16 | `verify` nhận biết từng mức | Mỗi file một giao dịch; thử lỗi ở từng bước | Chạy tiếp `apply`; không G2 cho tới 17 | Claude |
| R11 | Không khôi phục được khi cần | Diễn tập không thoát 0 | Bắt buộc bước 3b trước khi duyệt ghi | Làm lại dump; chưa có thì không áp | **PO** |
| R12 | Client 0.3.1 lỗi hoặc mất trường mới | Smoke; đồng bộ thử một mục tổng hợp sau G1 | Client cũ không ghi đè trường 1.3; EXT3b, COMPAT | Tạm dừng đồng bộ; dữ liệu vẫn ở máy | Claude, Codex |
| R13 | Không chạy được preflight | Dashboard; `status` khác `ACTIVE_HEALTHY` | Kiểm đầu tiên trong G1-A | Khôi phục dự án trên Dashboard | PO |
| R14 | Dừng ở bước 9 dù DB đúng | `check` báo "token thiếu quyền" | Quyết trước quyền PAT | Dùng `smoke`; không cấp thêm quyền khi đang chạy nếu chưa duyệt | PO, Claude |
| R15 | Diễn tập trên file khác bản sẽ áp | So SHA bằng `Get-FileHash` | `core.autocrlf=false` | Lấy lại mã, diễn tập lại | PO |
| R16 | Lộ dữ liệu học hoặc quyền quản trị dự án | — | PAT qua biểu mẫu, sống ngắn, thu hồi; dump không rời máy PO | Thu hồi PAT ngay; xoá bản dump | PO |
| R17 | Khoá chuẩn hoá SQL khác JS → chặn trùng sai | Bước 4 và parity bước 8 | Dừng nếu khác | 0018 | Claude |

## 3. Ba rủi ro cần PO chú ý trước

1. **R11:** chưa ai từng khôi phục thử bản dump thật của dev.
2. **R13:** dự án Free có thể đã bị tạm dừng vì hơn một tuần không dùng. Đây là suy luận từ quy định gói, chưa kiểm trên Dashboard.
3. **R14:** cấp PAT quá hẹp sẽ làm một bước kiểm báo lỗi giả.
