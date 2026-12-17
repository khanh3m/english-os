# Báo cáo bảo mật & quyền riêng tư — Phase 5

> Phạm vi: extension LAC Copilot v0.3.0, backend `eos-api` v0.1.0, database nền v0.2.0 (migration 0010), trang ENGLISH OS V3.7.
> Bằng chứng: test tự động chạy thật trên stack **cục bộ** ngày 2026-12-17 + kiểm tra tĩnh. **Không** có kiểm thử xâm nhập độc lập,
> **không** có gì được triển khai lên Supabase cloud. Không tuyên bố sẵn sàng production.

## 1. Tóm tắt

| Hạng mục | Kết luận |
|---|---|
| Danh tính | Chỉ `auth.uid()` (Supabase Auth). Không dùng thông tin STUDY4. Payload `user_id` bị bỏ qua. |
| Cô lập dữ liệu | RLS trên mọi bảng `eos`; mỗi request `SET LOCAL ROLE authenticated` với claims đã xác minh; ghi chỉ qua hàm `SECURITY DEFINER` (`search_path = ''`). Test isolation ISO1–ISO3 + pgTAP nhóm A/B. |
| Bí mật | Không khoá service-role/secret trong extension, trang web, repo. Extension/trang **từ chối** khoá `sb_secret_…` và JWT `role ≠ anon`. Quét repo: không có giá trị bí mật thật (chỉ chuỗi giả trong test từ chối). |
| Token | Extension: IndexedDB `lac-auth`, chỉ service worker; không `chrome.storage`, không URL, không log. Trang: `sessionStorage`. |
| Đồng ý | Hai đồng ý riêng, mặc định OFF; không tự gửi lịch sử; thu hồi → dừng ngay (kể cả thu hồi từ thiết bị khác). |
| Phụ thuộc | `npm audit` (cả dev): 0 lỗ hổng ở `backend`, `lac-copilot`, `central-db` (2026-12-17). Phiên bản ghim: jose 6.3.1, pg 8.23.1. |

## 2. Mô hình mối đe doạ và biện pháp

| Mối đe doạ | Biện pháp | Bằng chứng |
|---|---|---|
| Người dùng A đọc/ghi dữ liệu B | RLS `user_id = auth.uid()`, không grant ghi trực tiếp, hàm ghi lấy uid từ JWT | ISO1–ISO3, pgTAP 208 |
| Giả mạo JWT (khoá khác, `alg: none`, HS256) | JWKS ES256/RS256; HS256 tắt mặc định; kiểm iss/aud/role/sub/exp/iat; từ chối ẩn danh | AU2–AU4 |
| Token lộ qua URL/log | Chỉ nhận header `Authorization`; token trong query bị từ chối; log không chứa token/email/sub | AU5, AU8 |
| Lộ khoá service-role | Backend dùng vai trò `eos_api` (NOINHERIT, chỉ thành viên `authenticated`), không dùng service-role; extension/trang từ chối khoá bí mật | cloudSync "cấu hình", FE1, `securityStatic.test.js` |
| Thiết bị bị mất | Thu hồi thiết bị → `device_revoked`, dừng, không retry; đăng xuất thu hồi refresh token | AU7, cloudSync "thiết bị bị thu hồi" |
| Replay / gửi trùng | Idempotency `(user_id, event_id)`, batchId bền, `batch_id_conflict` khi cùng id khác nội dung | SY2–SY3, EXT2, MT2 |
| Lô quá lớn / DoS ứng dụng | Giới hạn body 1 MiB + 16 KB, 50 mục, 64 KB/event; rate limit theo người dùng trong DB; IP limiter best-effort | HT5–HT6, SY*, edge smoke "413" |
| Lộ chi tiết lỗi DB | Ánh xạ lỗi an toàn, không trả SQL/SQLSTATE/stack | HT4 |
| CORS lạm dụng | Allowlist `EOS_ALLOWED_ORIGINS`; origin lạ không nhận header CORS | HT2 |
| XSS trên trang V3.7 | Mọi dữ liệu máy chủ chèn qua `textContent`/escape; hành động bằng `data-*` + event delegation (không chèn vào `onclick`); CSP `script-src 'self' 'unsafe-inline'` (bắt buộc do V3.6 là một file), `connect-src` giới hạn, `frame-ancestors 'none'` | FE2 (payload `<img onerror>` trong kiến thức hiển thị dạng chữ, `window.__xss` không đặt), FE4 |
| XSS trong side panel | DOM dựng bằng `el()`/`textContent`, CSP MV3 mặc định | test DOM Phase 3 + v0.3.0 |
| Extension gửi dữ liệu ngoài ý muốn | Mọi `fetch` chỉ ở `authClient.js`/`apiClient.js`; quyền host là **optional**, xin trong cú click của người dùng; CSP `connect-src` giới hạn supabase.co + stack cục bộ | `securityStatic.test.js` |
| Dữ liệu tài khoản cũ lọt sang tài khoản mới | Cửa sổ đồng ý theo tài khoản (đóng tính cả mốc), lô gắn `accountId` | EXT5, cloudSync "chuyển tài khoản" |
| Dữ liệu đã xoá quay lại | Bia mộ, `localDeleted`, EOS10 `generationCutoff` | EXT4, cloudSync "EOS10"/"bia mộ"/"xoá trên máy" |
| Bảo trì bị lạm dụng | `eos.run_maintenance` chỉ `service_role` | MT1 |
| Máy chủ tĩnh cục bộ lộ file | Chỉ bind 127.0.0.1, chỉ phục vụ danh sách file cố định, 404/405 còn lại | FE4 |

## 3. Quyền riêng tư

- Không thu thập cookie, token, mật khẩu, email, userId STUDY4, phím gõ, hidden input; không gọi API riêng tư của STUDY4 (không đổi so với Phase 3).
- Email chỉ là định danh đăng nhập trong Supabase Auth; **không** nằm trong bảng `eos` và không được gửi kèm dữ liệu học tập.
- Dữ liệu đồng bộ: thời gian, phiên, kết quả tổng hợp, ghi chú, câu cần ôn, kho kiến thức — **không** nội dung câu hỏi/đáp án/transcript.
- Xoá dữ liệu cục bộ không xoá máy chủ; xoá máy chủ (một bản ghi hoặc toàn bộ) không xoá dữ liệu trên máy. Xuất dữ liệu đám mây phân trang.
- Sổ đồng ý chỉ-thêm (bảng `consent_records`, view `v_consent_current`), có `policyVersion` (`lac-sync-2026-12`).

## 4. Rủi ro còn lại (chấp nhận có điều kiện, ghi ở `KNOWN_LIMITATIONS.md`)

| Rủi ro | Mức | Ghi chú |
|---|---|---|
| Access token còn hiệu lực tới khi hết hạn sau đăng xuất | Thấp | Đặc tính JWT; token đã bị xoá khỏi máy; refresh token bị thu hồi. |
| IP limiter chỉ trong một isolate | Thấp | Giới hạn chính là theo người dùng trong DB. |
| Token trang V3.7 trong `sessionStorage` | Trung bình | Mọi script trên origin đọc được; giảm thiểu bằng CSP + không dùng thư viện ngoài + chỉ phục vụ từ 127.0.0.1. |
| `'unsafe-inline'` trong CSP của V3.7 | Trung bình | Bắt buộc để giữ nguyên kiến trúc một-file của V3.6; không có nguồn script bên ngoài. |
| Host `localhost:54321` trong optional permissions | Thấp | Chỉ để thử nghiệm cục bộ; chỉ xin khi người dùng nhập URL đó. Nên bỏ ở bản phát hành công khai. |
| EOS10 so đồng hồ client với đồng hồ máy chủ | Thấp | Lệch đồng hồ lớn có thể xếp sai bản ghi sát mốc xoá. |
| SMTP mặc định của Supabase (2 email/giờ) | Vận hành | Có thể chặn đăng nhập nhiều thiết bị; cấu hình SMTP riêng khi cần. |
| Chưa có kiểm thử trên Supabase cloud / STUDY4 thật | — | Level B/C của `PHASE5_REAL_WORLD_CHECKLIST.md`. |

## 5. Việc cần người dùng phê duyệt trước khi chạy trên cloud

Tạo vai trò `eos_api` có mật khẩu, áp migration lên `english-os-dev`, đặt secret `EOS_DB_URL`, deploy `eos-api`, bật lịch bảo trì —
xem `SUPABASE_SETUP_GUIDE.md` và `REMOTE_MIGRATION_PLAN.md`. Không bước nào đã được thực hiện.
