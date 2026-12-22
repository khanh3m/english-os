# Phase 6C / WP8 — Sổ đăng ký finding

> Trạng thái **FIXED_LOCAL** = đã sửa và có test trên nhánh `feature/phase6c-wp8-dashboard-v38`, **chờ QA độc lập xác nhận**. Tác giả
> không tự đánh dấu CLOSED. V3.6 không sửa ở bất kỳ finding nào.

## 1. Finding Antigravity (IDA-07, Wave 3) — kế thừa V3.6

| ID | Mức | Mô tả (theo IDA) | Xử lý trong V3.8 | Test | Trạng thái |
|---|---|---|---|---|---|
| **IDA-07-001** (UX-OBS-3) | MEDIUM | `daily()` V3.6 đọc `a[3]` (mã màu `#f9e6ef`) làm liên kết bài đọc và `b[4]` (URL) làm từ khoá YouTube | Bản dựng V3.8 thay đúng ba chỉ số (`readingURL = … a[4]`, `q = … a[5]`, `qv = … b[5]`) — thay thế được liệt kê và đảo ngược được | FE8-5: liên kết bài đọc là `https://…`, truy vấn video chứa từ khoá chủ đề, không chứa `https://` | FIXED_LOCAL |
| **IDA-07-002** (UX-OBS-4) | LOW | Bấm LAC lần hai vẫn ở "happy" | Bọc `lacReact`: lần bấm thứ hai khi đang "happy" do chính lời chào → về "normal" | FE8-5: normal → happy → normal | FIXED_LOCAL |
| **IDA-07-003** | MEDIUM | Prototype V2 (`frontend/prototype6/proto.js`) lệch ADR-0006 (SRS) và guard phím tắt thiếu `isContentEditable` | V3.8 **không** dùng SRS của prototype: mọi trạng thái ôn lấy từ máy chủ (`eos.srs_replay`, SRS v2). Phím tắt V3.8 (`/`, `Esc`) bỏ qua `INPUT/TEXTAREA/SELECT/contentEditable` | FE8-5 (contentEditable), FE8-1 (không có mã SRS phía web), P3 (khớp `ReviewEngine`) | FIXED_LOCAL **cho V3.8**. Prototype WP-UX V2 (`frontend/prototype6/proto.js`) **giữ nguyên theo quyết định PO 2026-12-21** để bảo toàn lịch sử thiết kế — giới hạn còn tồn tại trong prototype, thuật toán SRS của prototype **không còn là nguồn sự thật** cho SRS (nguồn sự thật: ADR-0006/ADR-0007, `eos.srs_replay` SRS v2, `ReviewEngine` extension) |
| **IDA-07-004** | LOW | `store()` V3.6 không `try/catch` → `QuotaExceededError` khi đổi giao diện | Bản dựng bọc `store()`/`load()` trong `try/catch`, giá trị vẫn có hiệu lực trong tab (`self.__eosMem`), báo một lần | FE8-5: `localStorage.setItem` ném `QuotaExceededError` → đánh dấu bước "Hành trình hôm nay" vẫn giữ trong tab, có thông báo "không cho lưu", không lỗi trang | FIXED_LOCAL |
| **UX-OBS-1** | — | Tên mẫu "Minh" cố định | "Hello, <tên hồ sơ>" hoặc "Hello, bạn!" | FE8-2/FE8-3 | FIXED_LOCAL |
| **UX-OBS-2** | — | Trang luyện đề trống | Đổi tên "STUDY4 Copilot (mô phỏng)" + banner Dữ liệu minh hoạ (trang vẫn là prototype) | FE8-6 | Đã gắn nhãn; nội dung không đổi |

## 2. Finding mới phát hiện trong WP8

| ID | Mức | Mô tả | Xử lý | Trạng thái |
|---|---|---|---|---|
| **WP8-F01** | LOW (kế thừa) | V3.6 gán đè `window.performance` bằng hàm (`performance=function(){…}`) → thư viện dùng `performance.now()` hỏng | **Phase 6C Final Stabilization (`33c5efc`):** kiểm thực tế trên trang (FE8-8): V3.6 khai báo `function performance(){…}` toàn cục → `typeof performance === 'function'`, `performance.now/mark` hỏng. Bản dựng V3.8 đổi tên hàm trang thành `v36PerfPage` (3 chỗ, `build-v38.mjs`); V3.8 + demo: `window.performance` gốc, `now/mark/PerformanceObserver` chạy, axe chạy thẳng không cần hoán đổi. V3.6/V3.7 không đổi (V3.7 vẫn còn lỗi kế thừa) | **FIXED_LOCAL (V3.8)** — chờ QA độc lập |
| **WP8-F02** | MEDIUM (kế thừa) | axe trên V3.6/V3.7: ô nhập không nhãn (trang Trò chuyện), tương phản `.warn`, `.eosc-live`, chữ nhỏ trong nút chính, nút trang luyện đề | Sửa trong lớp V3.8 (`v38.css`, nhãn ARIA khi render). V3.7 không đổi | FIXED_LOCAL (V3.8) |
| **WP8-F03** | MEDIUM | V3.7: làm mới phiên thất bại (`auth_400/401/403`) hiện lỗi chung, không hướng dẫn đăng nhập lại | V3.8: trạng thái "Phiên đăng nhập đã hết hạn" + nút "Đăng nhập lại", giữ thông báo sau khi phiên bị xoá; đăng xuất chủ động không bị coi là hết phiên | FIXED_LOCAL (V3.8); V3.7 không đổi |
| **WP8-F04** | LOW | `/v1/knowledge/due` và `/progress` phát lại toàn bộ kho mỗi lần gọi (~1,2 s ở 5 000 mục) | **PO 2026-12-21:** chấp nhận hiệu năng hiện tại cho phạm vi sử dụng cá nhân; **không** thêm migration tối ưu. Chuyển backlog **Phase 10**; bắt buộc đo hiệu năng với dữ liệu lớn trước phát hành | ACCEPTED (PO) — backlog Phase 10 |
| **WP8-F05** | INFO | `eos.to_client_review_entry` không gọi được dưới `authenticated` (dùng `eos.ts_ms` chưa cấp quyền) | Không đổi quyền (0011–0014 đang kiểm toán). API dùng `eos.knowledge_srs_replay`. Chuyển Antigravity tham khảo | OPEN (thông tin cho kiểm toán G1) |
| **WP8-F06** | LOW | Trang Hôm nay (tổng đến hạn + quá hạn) và trang Ôn tập (tách hai số) cùng ghi "Đến hạn hôm nay" → mâu thuẫn bề ngoài | Trang Hôm nay đổi nhãn "Cần ôn hôm nay" (commit `6b75848`) | FIXED_LOCAL |
| **WP8-F07** | INFO | `srs_replay('[]')` trả `srs` = JSON `null` (không phải SQL NULL) | API dùng `nullif(rp->'srs','null'::jsonb)`; mục mới đếm đúng (P2/P3) | Đã xử lý ở API |
| **WP8-F08** | LOW (test) | Test axe FE8-2 có thể đo tương phản giữa lúc `transition: background .16s` (V3.6) đang chạy → vi phạm giả, không ổn định | `axeRun` chờ mọi `CSSTransition` kết thúc trước khi đo (commit `4906064`); vẫn yêu cầu 0 vi phạm; 3 lượt liên tiếp đạt | FIXED_LOCAL |

## 3. Quyết định PO (2026-12-21)
PO chấp nhận WP8 ở trạng thái **Development Complete (Local) — Independent QA Pending**:
1. **WP8-F04** — chấp nhận hiệu năng hiện tại cho phạm vi cá nhân; không migration tối ưu; backlog Phase 10 (đo dữ liệu lớn trước phát hành).
2. **IDA-07-003** — giữ nguyên prototype WP-UX V2; FIXED_LOCAL chỉ áp cho V3.8; thuật toán prototype không còn là nguồn sự thật SRS.
3. **WP8-F01** — QA kiểm tra `window.performance` thực tế.
4. Chưa bắt đầu WP8c, WP9, WP10. Ưu tiên G1 Stabilization / 0015 (PO chọn bản 0015 của Codex làm nền tích hợp).

## 4. Finding của QA độc lập Antigravity — đã sửa ở Phase 6C Final Stabilization (PO giao 2026-12-22)
Nguồn (chỉ đọc): nhánh `antigravity/qa-wp8-dashboard-v38` @ `9750a12`, `docs/wp8-qa/WP8_FINDING_REGISTRY.md` — kết luận **CONDITIONAL PASS**
trên `c1c7654`. Tác giả WP8 **không** sửa các finding này trong nhánh tích hợp (PO chưa giao; Antigravity khuyến nghị định tuyến Codex) và
**không** đổi trạng thái do QA ghi.

| ID | Mức (theo QA) | Tóm tắt | Trạng thái |
|---|---|---|---|
| WP8-QA-F01 | MEDIUM | Đăng xuất rồi đăng nhập tài khoản khác trong cùng tab không reset `V38.displayName/bank/proto` → lộ tên và từ khoá tìm kiếm của tài khoản trước | **FIXED_LOCAL** (Phase 6C Final Stabilization `33c5efc`): `v38AcctSync` + vé yêu cầu; FE8-9 — chờ QA độc lập |
| WP8-QA-F02 | MEDIUM | Chỉ có phiên ở tuần/tháng cũ → "Tuần này/Tháng này" lấy nhầm dòng cũ thay vì "—" (V3.7 cùng mẫu) | **FIXED_LOCAL** (V3.8, `33c5efc`; FE8-10). V3.7 giữ nguyên (không được sửa) |
| WP8-QA-F03 | MEDIUM | `v38Day/v38When/v38ReviewLoad` không dùng múi giờ hồ sơ → lịch 7 ngày lệch 1 ngày khi múi giờ trình duyệt khác hồ sơ | **FIXED_LOCAL** (`33c5efc`; FE8-10, trình duyệt Los Angeles × hồ sơ Kiritimati) |
| WP8-QA-F04 | LOW | `clock_anomaly` không bao giờ kích hoạt sau `ingest_review_log` (đã kẹp `effective_at`); test chỉ kiểm 0 = 0 | **FIXED_LOCAL** (`33c5efc`): `clockAnomaly` = mục có lượt ôn `clock_skew`; wp8 P3 so với oracle nhật ký (fail trên mã cũ) |
| WP8-QA-F05 | LOW | `v38Bars`/`v38ProgressLoad` nội suy giá trị API vào `aria-label`/`style`/`title` không qua `esc()`/`Number()` (chưa khai thác được) | **FIXED_LOCAL** (`33c5efc`; FE8-10 bơm chuỗi độc vào số liệu) |

QA cũng xác nhận lại: WP8-F02/F03/F05/F06/F08 VERIFIED_CLOSED; WP8-F01, WP8-F04 CONFIRMED_OPEN (đo 1 000 mục + 6 000 lượt ôn: `/progress`
937–955 ms); IDA-07-001/002/003/004 CLOSED_IN_V38 (003: HISTORICAL_IN_PROTO6); WP6-F04 còn mở trên `c1c7654` (ngoài phạm vi WP8).

## 5. Không phải finding (quyết định thiết kế)
- "Hôm nay" theo múi giờ hồ sơ trên máy chủ (khác giờ máy của extension) — `WP8_KNOWN_LIMITATIONS.md` §2.1.
- Thứ tự `/due` theo hạn — §2.2.
