# KNOWN LIMITATIONS — ENGLISH OS Central Database v0.1.0

Phase 4 là **nền móng database chạy cục bộ**. Những điều dưới đây là giới hạn đã biết, không phải lỗi bị che giấu.

## Chưa có / ngoài phạm vi Phase 4
1. **Không có đồng bộ từ xa.** Extension v0.2.0 không gửi dữ liệu đi đâu; không có adapter, không có HTTP API, không đổi quyền/CSP extension.
2. **Không có production.** Không tạo dự án Supabase cloud, không deploy, không hạ tầng trả phí. Mọi thứ chạy trên container cục bộ.
3. **Không có UI đăng nhập**, không có luồng Supabase Auth thật.
4. Không AI, không embedding, không lặp lại ngắt quãng, không thu thập kết quả STUDY4 tự động.

## Mức độ kiểm thử
5. **GoTrue/PostgREST thật chưa kiểm thử.** `supabase start` không chạy được trong môi trường phát triển (không kéo được image phụ). Test dùng đúng image
   `supabase/postgres:17.12.0.006` + shim vai trò/`auth.uid()`; JWT mô phỏng bằng `request.jwt.claims`. Phase 5 phải chạy lại toàn bộ test trên stack Supabase đủ.
6. pgTAP chỉ chạy trên PostgreSQL 17 (image Supabase). Trên PG16.15 thuần chỉ chạy được 23 test Node (pass).
7. Chưa đo tải đồng thời quy mô lớn, độ trễ mạng, vận hành dài hạn (vacuum/bloat/purge định kỳ). Số hiệu năng là máy dev, một kết nối.
8. **Điều kiện CONDITIONAL của Phase 3 vẫn còn:** extension chưa được kiểm thử trên STUDY4 thật; Phase 4 không thay đổi điều đó.

## Thiết kế có chủ đích nhưng cần lưu ý
9. Schema `eos` **không** mở qua PostgREST (`api.schemas` chỉ có `public`, `graphql_public`). Phase 5 quyết định: backend kết nối Postgres trực tiếp với
   vai trò `authenticated`, hoặc mở schema có chọn lọc (khi đó phải rà lại grant/RLS).
10. Bảng không bật `FORCE ROW LEVEL SECURITY`: chủ sở hữu bảng (`postgres`) — tức các hàm SECURITY DEFINER — bỏ qua RLS và tự kiểm `auth.uid()` tường minh.
    Đây là chủ ý (mọi ghi qua hàm), được test nhóm B bao phủ; mọi hàm mới phải tuân theo cùng mẫu.
11. `export_my_data()` trả một JSON duy nhất (~101 MB ở 100k event) — Phase 5 cần phân trang/stream.
12. Chưa có endpoint đọc `revision` thực thể / liệt kê bia mộ cho client (đặc tả ở PHASE5_BACKEND_CONTRACT §6, §13).
13. Xung đột `revision_required`/`revision_conflict` cần UI gộp ở Phase 5; DB chỉ phát hiện, không tự gộp nội dung.
14. Event chỉ chứa siêu dữ liệu ghi chú/kiến thức (đúng hợp đồng v0.2.0); nội dung ghi chú/kiến thức chỉ đến qua ảnh chụp thực thể và cần đồng ý `remote_sync_knowledge`.
15. `scaledScore`/điểm quy đổi luôn bị từ chối cho tới khi có nguồn đã xác minh.
16. Thời gian học dựa trên khoảng do client đo; đồng hồ client lệch sẽ ảnh hưởng thống kê (thứ tự trong phiên dùng `sequence`, không dùng giờ).
17. Giới hạn 20 thiết bị hoạt động/người dùng và kích thước lô/event là giá trị khởi điểm, chưa hiệu chỉnh theo dữ liệu thật.
18. Dọn biên nhận sau 30 ngày (`purge_expired_sync_batches`) cần lịch chạy ở Phase 5 (pg_cron hoặc job backend).
19. `DATA_PRIVACY_POLICY_DRAFT.md` là bản nháp kỹ thuật, **chưa được rà soát pháp lý**.
20. Sao lưu/khôi phục là công cụ logic cục bộ (`pg_dump` trong container); chưa có PITR, chưa có chính sách lưu giữ production.
21. Hai công cụ phát triển cần monorepo đầy đủ (không chạy trong gói zip tách rời): `scripts/gen-contract-mapping.mjs` (đọc `lac-copilot/DATA_SCHEMA.json`)
    và `tests/fixtures/generate-synthetic-export.js` (dùng mã extension). `npm test` thì tự chạy được trong gói tách rời.
