# G1 — Sổ rủi ro

Ngày 2026-12-26, cập nhật sau báo cáo Antigravity `5da0be1` và bản runbook mới. Mức độ và khả năng là **đánh giá của tôi** (Suy luận), không phải số đo. Các test nêu ở đây chạy local với dữ liệu tổng hợp.

## 1. Tóm tắt

| ID | Rủi ro | Mức độ | Khả năng | Còn lại |
|---|---|---|---|---|
| R01 | Deadlock khi nạp đồng thời | Trung bình | Rất thấp | Antigravity: 0/35 ở cả ba chu trình (local) |
| R02 | Chờ khoá lâu | Thấp | Thấp với 1–2 thiết bị | Hai bên đo local, 0 timeout; chưa đo cloud |
| R03 | Mất dữ liệu | Cao | Thấp | Thấp nếu sao lưu đạt |
| R04 | Event trùng | Trung bình | Thấp | Thấp |
| R05 | Lượt ôn trùng | Trung bình | Thấp | Thấp |
| R06 | Dữ liệu đã xoá sống lại | Cao | Thấp | Antigravity: 0 sống lại (local); client cũ trên cloud chưa kiểm |
| R07 | Schema không tương thích | Cao | Thấp | Thấp |
| R08 | Lỗi đăng nhập | Trung bình | Thấp | Thấp |
| R09 | RLS sai | Cao | Rất thấp | Thấp |
| R10 | Áp dở gói migration | Trung bình | Thấp | Thấp |
| R11 | Sao lưu hoặc khôi phục hỏng | Cao | **Trung bình** | Cao cho tới khi diễn tập với dump thật |
| R12 | Extension cũ với DB mới | Trung bình | Thấp | Thấp |
| R13 | Dự án dev bị tạm dừng | Trung bình | **Trung bình–Cao** | Cần PO kiểm |
| R14 | PAT thiếu quyền làm G1 dừng giữa chừng | Trung bình | Thấp | RB-01 đã sửa: `check` chuyển sang G2 |
| R15 | SHA lệch do Windows đổi xuống dòng | Trung bình | Rất thấp | RB-04 đã sửa: công cụ từ chối chạy |
| R18 | Lệnh Windows lỗi trên máy thật | Thấp | Trung bình | Mới thử trên PowerShell ở Linux |
| R16 | Lộ PAT hoặc bản dump | Cao | Thấp | Thấp nếu theo quy trình |
| R17 | Collation khác local | Trung bình | Thấp | Kiểm ở A3 và bước 8 |

## 2. Chi tiết

| ID | Ảnh hưởng | Phát hiện | Giảm thiểu | Phục hồi | Phụ trách |
|---|---|---|---|---|---|
| R01 | Lô bị trả 503, client gửi lại; không mất dữ liệu | Log `40P01` | 0017 lấy khoá theo (người dùng, loại) trước khi mở lô; FR-1…4: 0/30 deadlock, trước đó 30/30 | Client tự thử lại. Nếu còn chu trình: 0018 | Antigravity kiểm, Claude sửa |
| R02 | Đồng bộ chậm khi một người dùng nhiều thiết bị cùng gửi | Log thời gian, `55P03` | Khoá chỉ trong phạm vi một người; `55P03` → 503 có hẹn thử lại | 0018 đổi phạm vi khoá | Claude đo, Antigravity đánh giá |
| R03 | Mất kiến thức hoặc bài E7 | So hai ảnh chụp ở bước 3 và 7 (nội dung mọi bảng dữ liệu) | Migration không xoá dòng; dump; tạm dừng đồng bộ | Nạp lại dump, phê duyệt riêng | PO (sao lưu), Claude |
| R04 | Thống kê sai | Số dòng tăng bất thường | Khoá chính `(user_id, event_id)` ở DB | Không cần dọn: máy chủ trả `duplicate` | Antigravity |
| R05 | Lịch ôn sai | Trả `duplicate` hoặc `review_conflict` | Khoá `(user_id, review_id)`, so nội dung | Phát lại nhật ký | Antigravity |
| R06 | Vi phạm Q1 và quyền xoá | Truy vấn: dòng sống có bia mộ cùng khoá | Khoá 0015, 0016; kiểm lại bia mộ sau khi chờ; chỉ cho `READ COMMITTED` | Xoá lại; 0018 | Antigravity |
| R07 | Backend hoặc extension lỗi sau G1 | Bước 9 `smoke`; `503 db_version_unsupported` | Chiếu schema 1.2 cho client cũ; `minDb` ở từng route | 0018 | Claude |
| R08 | Không đăng nhập được | Smoke 401/200 | G1 không chạm Auth, secret | Không liên quan G1: xem cấu hình Auth | PO |
| R09 | Đọc chéo dữ liệu | `verify`: RLS, quyền anon, quyền ghi | Mọi bảng bật RLS; ghi chỉ qua hàm | Dừng đồng bộ; 0018 ngay | Antigravity |
| R10 | DB ở trạng thái 11–16 | `verify` nhận biết từng mức | Mỗi file một giao dịch; thử lỗi ở từng bước | Chạy tiếp `apply`; không G2 cho tới 17 | Claude |
| R11 | Không khôi phục được khi cần | Diễn tập không thoát 0 | Bắt buộc G1-A đạt trước khi duyệt ghi | Làm lại dump; chưa có thì không áp | **PO** |
| R12 | Client 0.3.1 lỗi hoặc mất trường mới | Smoke; đồng bộ thử một mục tổng hợp sau G1 | Client cũ không ghi đè trường 1.3; EXT3b, COMPAT | Tạm dừng đồng bộ; dữ liệu vẫn ở máy | Claude, Codex |
| R13 | Không chạy được preflight | Dashboard; `status` khác `ACTIVE_HEALTHY` | Kiểm đầu tiên trong G1-A | Khôi phục dự án trên Dashboard | PO |
| R14 | Dừng ở bước 9 dù DB đúng | 401/403 khi chạy `preflight` | Quyền PAT ghi rõ ở runbook §2 | Dừng, báo PO; không cấp thêm quyền khi đang chạy nếu chưa duyệt | PO, Claude |
| R15 | Diễn tập trên file khác bản sẽ áp | `g1-verify-package.mjs`, `Get-FileHash` | `core.autocrlf=false`, `.gitattributes` | Lấy lại mã, diễn tập lại | PO |
| R16 | Lộ dữ liệu học hoặc quyền quản trị dự án | — | PAT qua biểu mẫu, sống ngắn, thu hồi; dump không rời máy PO | Thu hồi PAT ngay; xoá bản dump | PO |
| R18 | PO phải dừng giữa G1-A; chưa ghi gì vào dev | Khối lệnh báo lỗi | Chạy từng khối; đã kiểm cú pháp 5.1 | Gửi thông báo lỗi cho Claude, đã bỏ mật khẩu và host | PO, Claude |
| R17 | Khoá chuẩn hoá SQL khác JS → chặn trùng sai | Runbook A3 và parity bước 8 | Dừng nếu khác | 0018 | Claude |

## 3. Ba rủi ro cần PO chú ý trước

1. **R11:** chưa ai từng khôi phục thử bản dump thật của dev.
2. **R13:** dự án Free có thể đã bị tạm dừng vì hơn một tuần không dùng. Đây là suy luận từ quy định gói, chưa kiểm trên Dashboard.
3. **R18:** bộ lệnh Windows chưa chạy trên máy PO. Lỗi ở đây chỉ làm chậm, không làm hỏng dữ liệu vì G1-A không ghi gì.
