# Checklist kiểm thử thực tế — Phase 5 (LAC Copilot v0.3.0 + ENGLISH OS cloud)

> **Level A** (tự động, cục bộ): đã chạy — xem `PHASE5_TEST_REPORT.md`.
> **Level B** (dự án Supabase dev `english-os-dev`, eu-west-1): **chờ phê duyệt** — cần người dùng hoàn tất `SUPABASE_SETUP_GUIDE.md`
> (vai trò `eos_api`, migration, secret, deploy). Chưa bước nào được thực hiện.
> **Level C** (STUDY4 thật trên Chrome của người dùng): **chờ người dùng thực hiện**.
> Kết quả checklist này là bằng chứng duy nhất cho câu hỏi "đồng bộ có chạy thật không". Trước khi có kết quả, không được nói đồng bộ từ xa đã hoạt động.

## Nguyên tắc an toàn

- Chỉ dùng buổi luyện đề bạn vốn định làm; LAC không tự bấm/chọn/nộp. Thấy điều ngược lại → dừng, ghi **P0**.
- Dự án Supabase **chỉ** là `english-os-dev` (dev). Không tạo dự án khác, không nâng gói trả phí.
- Không dán khoá bí mật/service-role/mật khẩu database/access token vào extension, trang web hay khung chat. Chỉ **khoá publishable**.
- Ảnh chụp báo lỗi: che email, ảnh đại diện, mã dự án nếu không muốn chia sẻ.

Ghi mỗi bước: **Đạt / Không đạt / Bỏ qua (lý do)**, thời điểm, phiên bản Chrome. Mức lỗi: **P0** mất/rò rỉ dữ liệu, dữ liệu sang nhầm tài khoản,
dữ liệu đã xoá quay lại · **P1** chức năng chính sai · **P2** sai một phần có cách tránh · **P3** chi tiết nhỏ.

| # | Lv | Bước | Kết quả mong đợi | Dấu hiệu lỗi |
|---|---|---|---|---|
| 1 | C | **Sao lưu**: bản 0.2.0 → Dữ liệu → Xuất JSON; ghi ID tiện ích và số phiên. | Có file `lac-export-*.json`. | File có email/tên tài khoản → **P0** |
| 2 | C | **Cập nhật tại chỗ**: chép `extension/` của gói v0.3.0 đè thư mục cũ, bấm ↻ Tải lại (không Remove). | Không lỗi đỏ; phiên bản 0.3.0, **ID giữ nguyên**. | ID đổi → dữ liệu cũ ở bản cũ (P1) |
| 3 | C | Mở side panel → so dữ liệu với bước 1. | Dữ liệu cũ còn nguyên; chip "Đang đồng hành · lưu cục bộ". | Dữ liệu mất → **P0** |
| 4 | C | Cài đặt → "Đồng bộ đám mây": đọc mô tả. | Mặc định TẮT; ghi rõ dữ liệu gửi gì, không gửi nội dung câu hỏi/thông tin STUDY4. | Có yêu cầu mạng trước khi đăng nhập (xem DevTools của service worker) → P1 |
| 5 | C | Luyện một phần đề như bình thường **khi chưa đăng nhập**. | Thời gian/phiên ghi như v0.2.0; không yêu cầu mạng tới supabase.co. | Có yêu cầu mạng → **P0** |
| 6 | B | Nhập `https://<ref>.supabase.co` + khoá publishable → "Lưu & cấp quyền". | Chrome hỏi quyền truy cập đúng một host `<ref>.supabase.co`. | Hỏi quyền "mọi trang web" → P1 |
| 7 | B | Thử dán một khoá bắt đầu `sb_secret_` (có thể gõ giả). | Bị từ chối với cảnh báo "khoá BÍ MẬT". | Được chấp nhận → **P0** |
| 8 | B | Nhập email → nhận mã 6 số → đăng nhập, đặt tên thiết bị. | Đăng nhập thành công; trạng thái "Chỉ lưu trên thiết bị" (chưa đồng ý ⇒ chưa đồng bộ); thiết bị xuất hiện trong danh sách. | Chip xanh ngay khi chỉ mới đăng nhập → P1 |
| 9 | B | Bật **Đồng bộ hoạt động** (không bật "Gửi cả dữ liệu cũ"). Bấm "Đồng bộ ngay". | Trạng thái → "Đã đồng bộ"; chỉ dữ liệu tạo **sau** khi bật được gửi (lịch sử bước 1–5 không lên). | Lịch sử cũ lên máy chủ → **P0** |
| 10 | B+C | Luyện một phần đề, vào trang kết quả. Chờ ≤ 5 phút hoặc bấm "Đồng bộ ngay". | Phiên + kết quả lên máy chủ; không event nào "lỗi vĩnh viễn". | Event `dead` với `invalid_field:*` → P1 (gửi ảnh mục "Chẩn đoán") |
| 11 | B | Chạy `node backend/scripts/serve-frontend.mjs`, mở `http://127.0.0.1:8787`, cấu hình cùng URL/khoá, đăng nhập cùng email. | "Lịch sử học (máy chủ)" hiện phiên/kết quả vừa làm; ô thời gian hiện "—" khi chưa có dữ liệu, không hiện 0 giả; không có điểm TOEIC quy đổi. | Số liệu không khớp side panel → P1 |
| 12 | B | Bật **Đồng bộ kiến thức**; lưu 1 mục kiến thức. Đồng bộ. | Mục xuất hiện trong "Kho kiến thức (máy chủ)" của trang V3.7 với `rev 1`. | — |
| 13 | B | Chrome profile thứ hai (hoặc máy khác): cài v0.3.0, đăng nhập cùng email, bật đồng bộ kiến thức. | Kiến thức từ thiết bị 1 được kéo về; danh sách thiết bị có 2 mục. | Kiến thức không về sau 2 lượt → P1 |
| 14 | B | Sửa ghi chú của cùng mục kiến thức trên **cả hai** thiết bị trước khi đồng bộ; đồng bộ cả hai. | Thiết bị sau thấy thẻ "Cần xử lý xung đột"; không bản nào bị ghi đè âm thầm; "Gộp cả hai" cho xem trước. | Một bản biến mất không hỏi → **P0** |
| 15 | B | Tắt mạng (DevTools → Offline hoặc rút mạng), luyện tiếp, rồi bật lại. | Trạng thái "Đang ngoại tuyến" / "Có dữ liệu chờ đồng bộ"; khi có mạng tự gửi, không trùng. | Dữ liệu mất hoặc nhân đôi → **P0** |
| 16 | B | Trên thiết bị 2: "Thu hồi" thiết bị 1. Trên thiết bị 1 bấm "Đồng bộ ngay". | Thiết bị 1 dừng ("Đã tạm dừng"), báo bị thu hồi, dữ liệu trên máy giữ nguyên, không thử lại liên tục. | Vẫn gửi được → **P0** |
| 17 | B | Trang V3.7 → Tài khoản → "Thu hồi mọi đồng ý đồng bộ". Đồng bộ thiết bị 2. | Thiết bị 2 tắt cả hai đồng ý và dừng gửi ngay; dữ liệu mới chỉ lưu trên máy. (Tắt riêng từng loại: dùng công tắc trong side panel.) | Vẫn gửi → **P0** |
| 18 | B | Đăng xuất trên thiết bị 2. | Token bị xoá; dữ liệu học tập trên máy còn nguyên; hàng đợi không bị xoá. | Dữ liệu cục bộ mất → **P0** |
| 19 | B | Đăng nhập thiết bị 2 bằng **email khác** (tài khoản B), bật đồng bộ + "Gửi cả dữ liệu cũ". | Dữ liệu tạo trong thời gian đồng bộ cho tài khoản A **không** lên tài khoản B. | Dữ liệu A xuất hiện ở B → **P0** |
| 20 | — | ~~Xoá một bản ghi trên máy chủ~~ — **chưa có nút trong UI v0.3.0** (API `DELETE /v1/entities/...` và xử lý bia mộ phía extension đã có, kiểm bằng test tự động). Ghi "Bỏ qua (không có UI)". | — | — |
| 21 | B | Trang V3.7: "Xoá toàn bộ dữ liệu trên máy chủ" (gõ xác nhận). Đồng bộ một thiết bị còn hoạt động. | Thiết bị nhận thông báo dữ liệu máy chủ đã xoá; dữ liệu cũ **không** được gửi lại; dữ liệu mới sau đó đồng bộ bình thường; dữ liệu trên máy còn. | Dữ liệu cũ quay lại máy chủ → **P0** |
| 22 | B | Xuất dữ liệu đám mây (side panel hoặc trang V3.7). Đóng/mở lại Chrome giữa chừng nếu xuất lâu. | Có file JSON gồm các mục của tài khoản, tiếp tục được sau khi mở lại. | Thiếu mục/chứa dữ liệu người khác → **P0** |
| 23 | B | Supabase Dashboard → Usage sau 7 ngày học. | Ghi lại: dung lượng DB, lượt gọi Edge Function, egress — so với `INFRASTRUCTURE_COST_REPORT.md`. | Lượt gọi vượt xa ước tính → P2 |
| 24 | B | Dashboard → Edge Functions → Logs của `eos-api`. | Log không chứa token, email, nội dung học tập; chỉ mã lỗi + requestId. | Có token/email trong log → **P0** |

## Sau khi hoàn tất

Gửi bảng kết quả (không kèm bí mật). Chỉ khi các bước Level B đạt mới được ghi "đồng bộ hoạt động trên dự án dev"; chỉ khi Level C đạt mới
được ghi "đã kiểm thử trên STUDY4 thật".
