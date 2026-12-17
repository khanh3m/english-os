# Báo cáo sẵn sàng cho Phase 6

> Báo cáo này **không** bắt đầu Phase 6. Nó liệt kê điều kiện cần trước khi Phase 6 có thể bắt đầu an toàn, nền tảng Phase 5 đã cung cấp,
> và nợ kỹ thuật cần biết. Phạm vi Phase 6 do người dùng quyết định.

## 1. Điều kiện chặn (phải xong trước Phase 6)

| # | Điều kiện | Trạng thái | Ai làm |
|---|---|---|---|
| 1 | Người dùng nghiệm thu Phase 5 (PR xếp chồng) | Chờ | Người dùng |
| 2 | Thiết lập dự án dev `english-os-dev`: vai trò `eos_api` + mật khẩu, migration 0001–0010, secret `EOS_DB_URL`, deploy `eos-api`, template email OTP | Chờ phê duyệt — chưa bước nào làm | Người dùng (bước có bí mật) + Claude (khi được phê duyệt rõ ràng) |
| 3 | Level B của `PHASE5_REAL_WORLD_CHECKLIST.md` đạt (không lỗi P0/P1) | Chưa chạy | Người dùng + Claude |
| 4 | Level C (STUDY4 thật) — ít nhất bước 1–5, 10 | Chưa chạy | Người dùng |
| 5 | Số Usage thật 7 ngày (dung lượng, lượt gọi, egress) so với ước tính | Chưa có | Người dùng |

Phase 6 dựa trên dữ liệu đồng bộ (thống kê, gợi ý ôn tập…) **không nên** bắt đầu khi chưa có #3: mọi tính năng trên dữ liệu máy chủ sẽ chỉ được kiểm
trên dữ liệu tổng hợp.

## 2. Nền tảng Phase 5 cung cấp

| Năng lực | Vị trí | Mức xác minh |
|---|---|---|
| Danh tính + JWT + RLS theo người dùng | `eos-api`, migration 0001–0010 | Test cục bộ |
| Event chỉ-thêm + thực thể có revision + kéo tăng dần (`change_seq`) | DB 0.2.0, `/v1/sync/*` | Test cục bộ |
| Thống kê thời gian (hợp khoảng, theo múi giờ hồ sơ), tổng quan độ chính xác gộp | `/v1/analytics/*` | Test cục bộ; unknown giữ NULL, không suy điểm TOEIC |
| Xuất dữ liệu phân trang theo thế hệ | `/v1/privacy/export*` | Test cục bộ |
| Hợp đồng API + OpenAPI | `API_REFERENCE.md`, `OPENAPI.json` | Sinh từ route thật |
| Trang V3.7 với dữ liệu thật | `english-os-v3.7-connected-lac.html` | Test Chromium cục bộ |

## 3. Nợ kỹ thuật / việc nên làm sớm

| Mục | Ưu tiên | Ghi chú |
|---|---|---|
| Nút xoá từng bản ghi trên máy chủ trong UI | P2 | API + extension đã có |
| Bỏ host `localhost:54321` khỏi `optional_host_permissions` cho bản phát hành | P2 | chỉ cần cho thử nghiệm |
| Session/result kéo về thiết bị khác (hiện chỉ đẩy lên) | P3 | cần thiết kế gộp phiên giữa thiết bị |
| Đo độ trễ VN ↔ eu-west-1 và cold start | P1 khi có cloud | `PHASE5_PERFORMANCE_REPORT.md` §6 |
| Lịch bảo trì `run_maintenance` (Supabase Cron) | P1 khi có cloud | cần phê duyệt |
| SMTP riêng (vượt 2 email/giờ) | P2 | nếu nhiều thiết bị/người dùng |
| Trang prototype V3.6 (Kho tri thức, Ôn tập, Tiến độ…) nối dữ liệu thật | tuỳ Phase 6 | hiện ghi nhãn dữ liệu mẫu |
| Máy chủ giả trong unit test không kiểm schema | P2 | dùng EXT/FE làm cổng bắt buộc; có thể nạp DATA_SCHEMA vào máy chủ giả |

## 4. Rủi ro mang sang Phase 6

- Điều khoản STUDY4 về đọc kết quả tự động vẫn **chưa xác nhận** (các tính năng tương ứng tắt mặc định) — ảnh hưởng mọi tính năng dựa trên kết quả chi tiết.
- Hạn mức Free: dung lượng 500 MB là giới hạn chạm sớm nhất khi nhiều người dùng học nặng (`INFRASTRUCTURE_COST_REPORT.md`).
- Bất kỳ tính năng AI nào sẽ cần đồng ý mới, chính sách dữ liệu mới và đánh giá chi phí riêng — chưa có trong mô hình đồng ý hiện tại
  (`remote_sync_activity`, `remote_sync_knowledge`).

## 5. Kết luận

Về mã: nền tảng đủ cho Phase 6 bắt đầu thiết kế. Về vận hành: **chưa sẵn sàng** cho tới khi điều kiện #1–#3 hoàn tất.
