# Phase 6C Final Remediation — Báo cáo khắc phục

**Trạng thái: Developer Verified — Independent QA Pending.** G1 Remote vẫn **NO-GO**. Ngày 2026-12-22.
Nhánh `feature/phase6c-final-remediation`, tạo từ `ac005a5`. Không truy cập Supabase remote, không G1/G2/G3, không deploy, không đổi secret,
không yêu cầu PAT, chỉ dữ liệu tổng hợp. V3.6, V3.7, V3.8 và migration 0001–0016 không đổi một byte.

## 1. Kết luận

Cả 5 finding hợp nhất đã sửa và có test hồi quy từng thất bại trên mã cũ (trừ F03 là tài liệu, có test khớp runbook ↔ repo). Migration **0017
mới, chưa ai nghiệm thu độc lập**; kết quả GO của Antigravity cho 0011–0016 không áp dụng cho nó.

| Finding | Mức | Nguyên nhân gốc | Cách sửa |
|---|---|---|---|
| CX-FS-01 | HIGH | Ô "Kèm dữ liệu thử nghiệm" được dựng lại với `checked: true` ở mỗi lần làm mới nền; nút xuất đọc ô đó | Lựa chọn nằm trong `S.ui`; nút xuất đọc lúc bấm; đổi tài khoản/đăng xuất → về mặc định |
| CX-FS-02 | MEDIUM | Nội dung chưa lưu chỉ tồn tại trong ô nhập; `load()` nền vẽ lại từ dữ liệu đã lưu, chỉ được chặn khi ô đang có tiêu điểm | Bản nháp trong bộ nhớ panel, độc lập với tiêu điểm; Save/Huỷ/đổi tài khoản xoá đúng lúc |
| CX-FS-03 / G1-FINAL-F02 | LOW | `55P03` chỉ được nhận qua chữ "timeout" tiếng Anh trong thông báo | Ánh xạ thẳng SQLSTATE → 503, `backoff`, `Retry-After: 30` |
| G1-FINAL-F01 | MEDIUM | Hai lô nạp cùng người dùng khoá từng dòng theo thứ tự trong lô, không có khoá chung đứng trước | Migration 0017 |
| G1-FINAL-F03 | LOW | Runbook gộp nhiều thế hệ gói (4 file/0.3.3 và 6 file/0.3.5) | Viết lại một runbook duy nhất 0011–0017 / 0.3.6 |

## 2. Migration 0017 — khoá khi nạp

`20261222000300_final_remediation.sql`, SHA-256 `11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d`, DB **0.3.6**. Chỉ `create or
replace` hai hàm cùng chữ ký, chủ sở hữu, `SECURITY DEFINER`, `search_path` rỗng và quyền:

- `ingest_review_log`: lấy khoá advisory `eos:knowledge_cap:<uid>` — cùng khoá `ingest_entity_snapshots` đã dùng — **trước** `begin_sync_batch`.
- `ingest_event_batch`: lấy khoá `eos:snapshot:event:<uid>` trước `begin_sync_batch`.

Đồ thị khoá sau 0017 (thứ tự toàn cục trong một người dùng): khoá loại dữ liệu → `eos:user_data` (chia sẻ khi nạp, độc quyền khi xoá) → khoá
từng mục/dòng. Hai lô cùng loại xếp hàng ở khoá đầu nên không thể giữ dòng của nhau. Người dùng khác nhau có khoá khác nhau.

Trên 0016 tôi tái hiện **ba** chu trình, mỗi loại 30/30 vòng: nhật ký ↔ nhật ký (DEEP-04), nhật ký ↔ bản chụp kiến thức, và event trùng gửi ngược
thứ tự. Hai loại sau QA chưa nêu. Sau 0017: 0 deadlock.

**Đính chính của developer:** báo cáo Final Stabilization và ghi chú trong 0016 viết "thứ tự khoá cố định → không deadlock". Điều đó chỉ đúng cho
xoá ↔ nạp, sai cho nạp ↔ nạp.

**Đánh đổi:** hai thiết bị cùng tài khoản gửi cùng loại dữ liệu nay xếp hàng thay vì chạy song song. Lô chờ lâu hơn `lock_timeout` → 503 và gửi
lại. Độ trễ khi tải thật chưa đo.

SRS v2 (`srs_replay`) và quy tắc xoá Q1 không đổi (FR-8, FR-9).

## 3. Side panel

Sửa theo nguyên nhân chung thay vì từng ô: mọi `load()` nền đều vẽ lại, nên nội dung chưa lưu phải nằm ngoài nút DOM.

- Rà Hiện tại, Kho, Ôn tập, Dữ liệu, Cài đặt. Ngoài hai finding, tìm thấy và sửa cùng lỗi ở: form Thêm/Sửa kiến thức, cảnh báo trùng của Lưu nhanh, hộp gộp,
  email/mã OTP/tên thiết bị, ô xác nhận điều khoản, chẩn đoán, "Xem dữ liệu", khung thu gọn, kết quả tự nhập, ghi chú câu cần ôn, ô "Số câu".
- Một lỗi hiển thị kéo theo: bộ chuyển tab ẩn mọi phần tử `.view`, gồm cả khung lồng trong form Kho; nay chỉ chọn `.view[data-view]`.
- **Tài khoản:** đổi tài khoản hoặc đăng xuất xoá mọi bản nháp gắn tài khoản, kể cả khi ô đang có tiêu điểm. Phiên hết hạn của cùng tài khoản thì giữ.
- **Bí mật:** khoá, email, OTP chỉ ở bộ nhớ của trang panel; không vào `chrome.storage`, IndexedDB hay log. VD-3 kiểm thật
  với địa chỉ và khoá máy chủ; với bản nháp email/OTP mới chỉ rà mã nguồn. Đóng panel là mất — chủ ý.
- Thay đổi nhìn thấy được: thêm nút **Huỷ** ở "Đồng bộ đám mây" (`fr-demo/side-panel-cloud-cancel.png`).

## 4. Backend

`TRANSIENT_SQLSTATE` thêm `55P03`, và ba mã cùng họ `57P05`, `25P03`, `25P04`. Kiểm bằng khoá thật trên PostgreSQL và thông báo giả lập ở nhiều ngôn
ngữ. Phiên bản backend vẫn 0.2.0, chưa deploy.

## 5. Tài liệu vận hành

[`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md) là runbook duy nhất: 7 file + SHA đầy đủ, preflight/verify, dừng ở 11…16, phục hồi tiến (0018),
diễn tập. 28 tài liệu cũ có khung "gói đã được thay thế" ở đầu; nội dung lịch sử giữ nguyên. FR-10 làm test thất bại nếu runbook lệch với repo.

## 6. Sửa dữ liệu mẫu của test có sẵn

`FE8-2` và `P3` (backend) thất bại khi chạy ngay sau nửa đêm giờ Việt Nam: lượt ôn "cách đây 2–3 giờ" rơi sang hôm qua. Sản phẩm phân nhóm đúng; chỉ dữ
liệu mẫu sai giả định. Tôi neo lượt đó vào hôm nay; **không** đổi hay bớt assertion. Cả hai đạt trong chính khung giờ gây lỗi.

## 7. Giới hạn còn lại

| Mục | Phân loại |
|---|---|
| Nghiệm thu độc lập 0017, side panel, ánh xạ 55P03, runbook | **Independent QA Pending** |
| G1 remote (0011–0017), G2, G3; đo trên hạ tầng thật | **Blocked** — chờ QA rồi PO duyệt; G1 cần PAT mới |
| WP8-F04; độ trễ nạp khi nhiều thiết bị tải cao; kiểm trên STUDY4 thật | **Deferred** |

Muốn bỏ 0017 sau khi đã áp thì phải viết migration tiến 0018 (không khuyến nghị: deadlock quay lại).
