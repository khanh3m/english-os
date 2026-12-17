# Giới hạn đã biết — Phase 5 (extension v0.3.0, backend v0.1.0, DB nền v0.2.0, trang V3.7)

Các giới hạn của Phase 3 (STUDY4, selector, layout `toeic-v2`, điều khoản…) vẫn áp dụng: `lac-copilot/KNOWN_LIMITATIONS.md`.

## 1. Mức độ xác minh

| Hạng mục | Trạng thái |
|---|---|
| Backend trên Supabase cloud (`english-os-dev`) | **Chưa triển khai** — chờ người dùng phê duyệt và tự thực hiện các bước có bí mật (`SUPABASE_SETUP_GUIDE.md`). |
| Migration remote | **Chưa áp dụng.** Kế hoạch: `REMOTE_MIGRATION_PLAN.md`. |
| Đồng bộ từ xa cho người dùng thật | **Chưa hoạt động.** Chỉ chạy trên stack cục bộ (PostgreSQL + GoTrue + gateway Node; Deno edge-runtime cục bộ cho smoke test). |
| STUDY4 thật | **Chưa kiểm thử** (Level C). |
| Hiệu năng | Đo cục bộ loopback; chưa đo độ trễ VN ↔ eu-west-1, chưa đo cold start (`PHASE5_PERFORMANCE_REPORT.md`). |
| Kiểm thử xâm nhập độc lập | Chưa có. |

## 2. Xác thực & bảo mật

1. **Access token còn hiệu lực tới khi hết hạn** (mặc định 1 giờ) sau khi đăng xuất — đặc tính JWT không trạng thái. Token đã bị xoá khỏi máy và
   refresh token bị thu hồi (AU7).
2. **IP limiter** chỉ trong bộ nhớ một isolate (best-effort). Giới hạn chính là theo người dùng trong DB.
3. Trang V3.7 lưu token trong **`sessionStorage`** (mất khi đóng tab; đọc được bởi script cùng origin). Giảm thiểu: CSP, không thư viện ngoài,
   máy chủ tĩnh chỉ 127.0.0.1.
4. CSP của V3.7 cần **`'unsafe-inline'`** vì giữ nguyên kiến trúc một-file của V3.6.
5. `optional_host_permissions` gồm `http://127.0.0.1:54321/*`, `http://localhost:54321/*` (stack thử nghiệm). Nên bỏ ở bản phát hành công khai.
6. Email OTP qua SMTP mặc định của Supabase bị giới hạn **2 email/giờ** — đăng nhập nhiều thiết bị trong cùng giờ có thể bị chặn; cần SMTP riêng.
7. Template email trên cloud phải được sửa để chứa `{{ .Token }}` (mặc định là magic link) — bước thủ công.

## 3. Đồng bộ

1. **EOS10** so `createdAt` (đồng hồ client) với `dataClearedAt` (đồng hồ máy chủ): đồng hồ máy lệch nhiều phút có thể xếp sai bản ghi tạo sát mốc xoá.
2. Session/result **chỉ đẩy lên** (không kéo về thiết bị khác) trong v0.3.0; chỉ note/review_item/knowledge đồng bộ hai chiều.
3. Phiên `ACTIVE` chỉ gửi khi đã kết thúc hoặc đứng yên ≥ 10 phút → dashboard có thể trễ tới lúc đó.
4. Alarm tối thiểu 5 phút; service worker chỉ chạy khi Chrome mở — không đồng bộ khi trình duyệt đóng.
5. **Không có nút xoá từng bản ghi trên máy chủ** trong UI v0.3.0 (API + xử lý bia mộ phía extension đã có, kiểm bằng test). Chỉ có "Xoá toàn bộ".
6. Trang V3.7 thu hồi **mọi** đồng ý cùng lúc; tắt riêng từng loại dùng side panel.
7. Event bị máy chủ từ chối vĩnh viễn (lỗi hợp lệ hoá) thành `dead`, được giữ và hiển thị; người dùng có thể "Thử lại", nhưng nếu nội dung không đổi
   máy chủ sẽ từ chối lại.
8. Gửi lại một lô cũ hơn 30 ngày (biên nhận đã bị dọn) không phát lại được biên nhận; vẫn idempotent (mọi event thành `duplicates`).
9. Lỗi đã sửa trong Phase 5 (để kiểm tra khi nâng cấp): v0.3.0 trước bản sửa `07ef948` không gửi `nextSequence` của phiên → máy chủ từ chối phiên.

## 4. Trang ENGLISH OS V3.7

1. Phải mở qua máy chủ cục bộ (`node backend/scripts/serve-frontend.mjs` → `http://127.0.0.1:8787`); mở bằng `file://` chỉ chạy phần prototype và hiện cảnh báo.
2. Các trang prototype của V3.6 (Kho tri thức, Ôn tập thông minh, Daily Discovery, Tiến độ, Trò chuyện với LAC, Góc giải trí, STUDY4 Copilot)
   **vẫn là dữ liệu mẫu**, được ghi nhãn; chỉ "Tài khoản & đồng bộ", "Lịch sử học (máy chủ)" và thẻ trên "Hôm nay" dùng dữ liệu thật.
3. Thời gian học hiển thị "—" khi chưa có dữ liệu thời gian hiển thị (không suy ra 0); không có điểm TOEIC quy đổi.

## 5. Chi phí & vận hành

1. Hành vi khi vượt hạn mức Free (500 MB DB, 500.000 lượt gọi) **chưa xác minh**.
2. Lịch bảo trì (`eos.run_maintenance` qua Supabase Cron) chưa bật — biên nhận lô và bộ đếm rate limit tích luỹ cho tới khi bật.
3. Ước tính lượt gọi/dung lượng là giả định (`INFRASTRUCTURE_COST_REPORT.md`) cho tới khi có số Usage thật.
