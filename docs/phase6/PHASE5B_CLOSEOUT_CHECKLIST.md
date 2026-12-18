# Phase 5B — Checklist đóng (Closeout)

> Phase 5B được PO chấp nhận trong phạm vi **Development** tại `f145047`. WP0 (2026-12-18) đã làm các mục PO cho phép; phần còn lại phân loại bên dưới.
> Các mục ⛔ cần phê duyệt rõ ràng của PO (và PAT mới nếu cần Management API). WP0 **không** thao tác cloud, không xoá dữ liệu, không merge.

## 1. Phân loại

| Nhóm | Mục |
|---|---|
| ✅ **Đã làm trong WP0** | C1, C12; kế hoạch cho C4; nội dung Draft PR cho C9 |
| ⏸ **Trì hoãn có chủ đích** (gộp vào WP của Phase 6) | C5 → WP7; C6 → WP7; C8 → WP1 (migration 0011) |
| ⛔ **Chờ phê duyệt / quyết định của PO** | C2 (dữ liệu E7), C3 (consent), C4-thực hiện, C7 (cron), C9-tạo PR, C11 (signup) |
| 👤 **Người dùng tự làm, không ảnh hưởng hệ thống** | C10 (xoá network secret vô hiệu) |

## 2. Chi tiết

| # | Việc tồn | Mức cần thiết | Trạng thái sau WP0 | Phương án / bước tiếp | Ai | Cloud/PAT? |
|---|---|---|---|---|---|---|
| C1 | §0 báo cáo 5B lỗi thời | Cao | ✅ **Xong** (`5a6c606`): §0 khớp §12–§17, thêm dòng PO chấp nhận, §18 đóng giai đoạn | — | Claude | Không |
| C2 | Dữ liệu bài E7 còn trên dev | Cao (vệ sinh dữ liệu) | ⛔ Chưa xoá (PO chưa cho phép) | **Cách A (khuyến nghị):** người dùng xoá qua V3.7 → "Xoá toàn bộ dữ liệu máy chủ" (đã kiểm ở S9). **Cách B:** giữ làm mẫu thật cho 6B, ghi rõ trong báo cáo. Xác minh phía máy chủ cần PAT chỉ-đọc mới | Người dùng | Xác minh: PAT đọc |
| C3 | Hai đồng ý đồng bộ đang thu hồi | Trung bình | ⛔ Giữ **tắt** (PO chưa cho bật lại) | Bật lại khi PO quyết định bắt đầu dùng thật; đây là trạng thái chủ đích | PO | Không |
| C4 | Extension ID chưa cố định | Trung bình | ✅ Kế hoạch: `WP0_EXTENSION_ID_PLAN.md`. Manifest **không đổi** | Hiện tại: Phương án A (giữ đường dẫn → giữ ID). Phương án B (key mới + di chuyển dữ liệu) chỉ khi PO duyệt và sau kịch bản ID-MIG trên stack cục bộ | Claude (mã) + người dùng ⛔ (secret) | Secret (chỉ B) |
| C5 | Đa thiết bị / ngoại tuyến chưa nghiệm thu đủ | Cao — chặn ghi từ web (Q1) | ⏸ Gộp **WP7** | 2 profile Chrome cùng tài khoản: sửa song song → xung đột hiển thị; ôn song song → cả hai lượt được tính; ngắt mạng giữa lô → không mất/không trùng; xoá → bia mộ, không hồi sinh | Người dùng + Claude | PAT đọc + ⛔ dữ liệu tổng hợp |
| C6 | Trùng lặp ingest trên cloud chưa kiểm trực tiếp | Trung bình | ⏸ Gộp **WP7** | Gửi cùng lô hai lần → `duplicate`; cùng `eventId` khác nội dung → `event_conflict`; đếm dòng trước/sau | Claude ⛔ | PAT đọc + ⛔ |
| C7 | Cron dọn dẹp chưa có | Thấp (dữ liệu ít) | ⛔ Chưa tạo | `eos-maintenance-daily` lúc `17 3 * * *`; chạy tay một lần trước để đo thời gian | PO ⛔ | Có |
| C8 | `devices.extension_version` không tự cập nhật | Thấp | ⏸ Gộp **WP1** (migration 0011) | `eos.touch_device(...)` khi ingest/`sync/status`; cũng cần cho tương thích client cũ (Architecture §3.2) | Claude → PO ⛔ (áp) | Migration |
| C9 | PR chưa merge; nhánh 5B chưa có PR | Trung bình | ✅ Nội dung Draft PR: `WP0_PHASE5B_DRAFT_PR.md`. ⛔ Chưa tạo PR | Tạo Draft PR khi PO đồng ý; merge từ dưới lên bằng merge commit; Claude không merge | PO | Không |
| C10 | Network secret vô hiệu cho `api.supabase.com` trong môi trường `english-os` | Thấp | 👤 Chưa làm | Người dùng xoá trong cài đặt môi trường, hoặc thay khi cần PAT mới | Người dùng | Không |
| C11 | "Allow new users to sign up" còn bật | Trung bình (bảo mật) | ⛔ Chưa đổi (PO chưa cho phép) | Tắt trên Dashboard → Authentication khi đủ tài khoản thử | Người dùng ⛔ | Dashboard |
| C12 | Gói phát hành cũ so với mã 5B | Thấp | ✅ **Xong** (`5a6c606`): `release/phase5b/english-os-phase5b-f145047-source.zip` (git archive, tái tạo được), manifest SHA-256 từng file, README, SHA256SUMS kiểm đạt | — | Claude | Không |

## 3. Hướng dẫn cho các việc người dùng làm (khi PO phê duyệt — không làm trong WP0)

**C2 — Xoá dữ liệu E7 (Cách A):**
1. Mở V3.7 Connected (`node backend/scripts/serve-frontend.mjs`) → đăng nhập OTP.
2. Tài khoản & đồng bộ → "Xoá toàn bộ dữ liệu máy chủ" → nhập chuỗi xác nhận → xác nhận. Tài khoản được giữ.
3. (Tuỳ chọn) Trong extension: Dữ liệu → Xuất JSON để giữ bản sao, rồi xoá dữ liệu cục bộ nếu muốn. Xoá trên máy chủ **không** tự xoá trên máy.
4. Muốn Claude xác minh phía máy chủ: tạo PAT chỉ-đọc mới và lưu qua biểu mẫu network secret của môi trường (không dán vào chat).

**C11 — Tắt đăng ký mới:** Dashboard → Authentication → Sign In / Providers → tắt "Allow new users to sign up" (tên/vị trí menu có thể khác theo phiên bản Dashboard). Tài khoản đã có vẫn đăng nhập bằng OTP được.

**C10:** Cài đặt môi trường `english-os` → Network secrets → xoá mục `api.supabase.com` đã vô hiệu.

## 4. Thứ tự đề xuất cho phần còn lại
C2 → C11 → (WP1: C8) → (WP7: C5, C6) → C9 (tạo PR khi PO muốn) → C4-B (khi cần máy thứ hai) → C7 → C3 (khi bắt đầu dùng thật). C10 lúc nào cũng được.
