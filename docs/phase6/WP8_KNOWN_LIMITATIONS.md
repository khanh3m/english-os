# Phase 6C / WP8 — Hạn chế đã biết (đọc trước khi demo / nghiệm thu)

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> WP8 — Development Complete (Local) — Independent QA Pending. Nhánh `feature/phase6c-wp8-dashboard-v38`.

## 1. Phạm vi và môi trường
1. **Chỉ chạy trên stack cục bộ** (Postgres + GoTrue + gateway Node + máy chủ tĩnh). Dự án dev `english-os-dev` vẫn ở DB 0.2.0 /
   backend 0.1.0: hai route mới cần DB **0.3.3** (sau G1 = 0011–0014) và backend có WP8 (chưa deploy, cần G2). Trên dev hiện tại, V3.8 sẽ
   hiện "máy chủ chưa cập nhật" (503 `db_version_unsupported`) — đã kiểm bằng test FE8-4 với DB giả phiên bản thấp.
2. **Đồng bộ từ xa cho người dùng thật chưa hoạt động.** Mọi số liệu trong ảnh là dữ liệu tổng hợp, đồng bộ bằng mã extension thật vào
   stack cục bộ.
3. **Chưa kiểm trên thiết bị thật / trình duyệt khác Chromium** (Playwright Chromium headless). Responsive kiểm ở 390 và 768 px.
4. **Web chỉ đọc.** Ôn, lưu, sửa, xoá kiến thức chỉ trong LAC Copilot. Trang Tài khoản (kế thừa V3.7) vẫn có thao tác Phase 5.

## 2. API `progress` / `due`
1. **"Hôm nay" theo múi giờ hồ sơ** (`eos.profiles.timezone`, mặc định UTC nếu chưa đặt); extension dùng giờ của máy. Hai múi giờ khác nhau
   → số "đến hạn hôm nay" có thể lệch quanh nửa đêm. Số mục từng nhóm khác (mới, củng cố, đã vững) không phụ thuộc ngày.
2. **Thứ tự trong `/due`**: máy chủ sắp theo hạn (keyset ổn định); tab Ôn tập của extension ưu tiên mục "chật vật" trước. Khác thứ tự, không
   khác số đếm (test P3 so tập hợp và số đếm với `ReviewEngine` thật).
3. **Hiệu năng**: mỗi lần gọi phát lại nhật ký của toàn bộ kho (không có bảng trạng thái lưu sẵn). Đo cục bộ: 5 000 mục ≈ 1,2 s
   (`progress`), ≈ 0,9–1,4 s mỗi trang `/due`; ước ~5 s ở 20 000 mục (dưới `statement_timeout` 15 s). Giao diện đệm kết quả 60 s/phiên.
   Tối ưu thật (bảng trạng thái SRS hoặc hàm tổng hợp) **cần migration mới** → **PO 2026-12-21 chấp nhận** hiệu năng hiện tại cho phạm vi
   cá nhân, không thêm migration; chuyển backlog **Phase 10**, bắt buộc đo hiệu năng với dữ liệu lớn trước phát hành (WP8-F04).
4. Đồng hồ thiết bị chạy nhanh (lượt ôn > now + 5 phút) → `clockAnomaly`, hạn tính lại từ thời điểm hiện tại (chỉ hiển thị), như extension.
5. Kho rất lớn: Kho tri thức tải tự động tối đa **2 000 mục/lượt**, có nút "Tải thêm"; tìm kiếm/lọc chạy trên phần đã tải (giao diện ghi rõ).

## 3. Giao diện V3.8
1. **Lịch sử học** tải 20 phiên/lượt (có "Tải thêm phiên") và 100 kết quả gần nhất; kết quả của phiên cũ hơn có thể không hiện cạnh phiên đó.
2. Tổng kết trong V3.8 **khác** tổng kết trong extension (WP6): chỉ dữ liệu đã đồng bộ, không có lỗi sai tự ghi, không "Ôn ngay các mục
   này". Xem `WP8_REPORT.md` §4.
3. Daily Discovery, Góc giải trí, STUDY4 Copilot (mô phỏng) vẫn là prototype V3.6 có nhãn **Dữ liệu minh hoạ**; Trò chuyện với LAC là
   **Concept** (không có mô hình AI). Daily Discovery Automation thuộc Phase 08 — không triển khai.
4. "Hành trình hôm nay" là checklist thủ công V3.6 lưu trong `localStorage` của trình duyệt, không phải dữ liệu học.
5. V3.6 gán đè `window.performance` bằng một hàm (kế thừa, không sửa V3.6). Thư viện bên ngoài cần `performance.now()` (vd. axe) phải chạy
   với bản gốc — test lưu bản gốc trước khi trang tải (WP8-F01). PO yêu cầu QA kiểm tra thực tế, không chỉ dựa vào workaround trong test.
6. Prototype WP-UX V2 (`frontend/prototype6/`) giữ nguyên theo PO để bảo toàn lịch sử thiết kế; SRS và guard phím tắt trong prototype
   **không** phải nguồn sự thật (IDA-07-003 chỉ FIXED_LOCAL trên V3.8).
7. Bản demo độc lập dùng ngày tương đối so với lúc mở; số liệu cố định, không phản ánh ai.

## 4. Chưa làm (ngoài phạm vi WP8 theo brief)
- WP7 (nghiệm thu đa thiết bị trên dev) — **tạm hoãn** theo PO. WP8c, WP9 (ghi từ web), WP10 — chưa bắt đầu.
- G1 / G2 / G3 — không thực thi. Không deploy, không truy cập remote, không đổi secrets.
- Extension không đổi trong WP8 (vẫn 0.4.0 preview, schema 1.3.0).
