# INFRASTRUCTURE COST REPORT — Phase 5 (Supabase `english-os-dev`, free-tier)

> **Ngày xác minh:** 2026-12-17.
> **Cách xác minh:** `supabase.com` bị chặn trong môi trường làm việc. Vì vậy số liệu được đọc từ **mã nguồn chính thức** của trang giá và tài liệu
> Supabase trong repo công khai `supabase/supabase`, nhánh `master`, qua `raw.githubusercontent.com`. Nguồn cụ thể ghi ở từng dòng.
> Giá có thể đổi. Trước khi nâng gói, hãy kiểm tra lại tại trang giá chính thức.
> **Không** có hoá đơn hay số đo sử dụng thật: dự án dev chưa được dùng trong Phase 5 (chưa deploy).

## 1. Hạn mức gói Free (đã xác minh từ nguồn chính thức)

| Hạng mục | Free | Pro (để so sánh) | Nguồn |
|---|---|---|---|
| Dung lượng database | 500 MB / dự án | 8 GB disk, sau đó $0.125/GB | `packages/shared-data/pricing.ts` |
| Egress | 5 GB | 250 GB, sau đó $0.09/GB | `pricing.ts` |
| Auth MAU | 50.000 | 100.000, sau đó $0.00325/MAU | `pricing.ts` |
| Edge Function — lượt gọi | 500.000 / tháng | 2 triệu, sau đó $2 / 1 triệu | `pricing.ts` |
| Tạm dừng dự án | sau **1 tuần** không hoạt động | không bao giờ | `pricing.ts` |
| Sao lưu tự động | không | 7 ngày | `pricing.ts` |
| Point-in-time recovery | không | $100/tháng cho 7 ngày | `pricing.ts` |
| Giữ log | 24 giờ (log nền tảng) | dài hơn | `pricing.ts` |
| Edge Function — bộ nhớ | 256 MB | 256 MB | `apps/docs/content/guides/functions/limits.mdx` |
| Edge Function — wall clock | 150 s | 400 s | `limits.mdx` |
| Edge Function — CPU / worker | 2 s (không tính I/O bất đồng bộ) | 2 s | `limits.mdx` |
| Edge Function — số hàm | 100 | 1000 | `limits.mdx` |
| Edge Function — kích thước | 20 MB (bundle bằng CLI), 5 MB (bundle phía server) | như Free | `limits.mdx` |
| Secret Edge Function | 100 / dự án, 48 KiB / secret | như Free | `limits.mdx` |
| Email Auth bằng SMTP có sẵn | **2 email / giờ** (mọi gói) | như Free; đổi được khi dùng SMTP riêng | `apps/docs/.../rate-limits` + `shared-data/config.ts` |
| OTP email | mỗi lần cách nhau 60 s, hiệu lực 1 giờ | như Free | `config.ts` |
| Đăng nhập/đăng ký | 30 / 5 phút / IP (burst 30) | như Free | `config.ts` |

**Giá gói Pro ($25/tháng/tổ chức):** **không** có trong `pricing.ts` (con số này nằm ở thành phần giao diện khác). Trong phiên này tôi chỉ thấy con số qua
nguồn thứ ba, **chưa xác minh** từ nguồn chính thức. Phase 5 **không** nâng gói.

## 2. Ước tính sử dụng của ENGLISH OS (giả định — chưa đo thật)

Đơn vị đã đo **cục bộ** ở Phase 4 (`central-db/docs/DATABASE_PERFORMANCE_REPORT.md` §5, payload tổng hợp):
- ≈ 737 byte/event cho `learning_events` (heap + index);
- ≈ 220 byte/event cho `sync_receipts` (được dọn sau 30 ngày).

| Giả định (không phải số đo) | Giá trị |
|---|---|
| Người dùng hoạt động | 1–5 (giai đoạn dev/thử nghiệm cá nhân) |
| Event đồng bộ / người dùng / ngày học | 300–1.500 (phụ thuộc số câu làm; HEARTBEAT không đồng bộ) |
| Ngày học / tháng | 20 |
| Kích thước lô trung bình | 25 event |

| Chỉ số | 1 người dùng | 5 người dùng | Hạn mức Free |
|---|---|---|---|
| Event / tháng | 6.000 – 30.000 | 30.000 – 150.000 | – |
| Dung lượng event tăng / tháng | ≈ 4,4 – 22 MB | ≈ 22 – 110 MB | 500 MB tổng |
| Lượt gọi Edge Function / tháng (xem cách tính bên dưới) | ≈ 7.000 – 20.000 | ≈ 35.000 – 100.000 | 500.000 |
| Egress / tháng (phản hồi JSON, dashboard, xuất dữ liệu 1 lần/tháng) | < 100 MB | < 0,5 GB | 5 GB |
| MAU | 1 | 5 | 50.000 |

**Cách tính lượt gọi (giả định, chưa đo trên cloud — sửa ngày 2026-12-17):**
- Lượt rảnh (alarm 5 phút khi Chrome đang mở): **1** yêu cầu `GET /v1/sync/status` nhờ bỏ qua kéo về khi `changeCursor` không đổi
  (trước bản sửa: 5 yêu cầu/lượt). Chrome mở 8–24 giờ/ngày → 96–288 lượt/ngày → ≈ 2.900 – 8.600/tháng.
- Lượt khi học (debounce 5 s sau sự kiện): ≈ 2 yêu cầu (trạng thái + lô event), + đẩy thực thể và một lượt kéo (4 yêu cầu) khi
  phiên/kết quả/kiến thức đổi. Giả định 100–250 lượt/ngày học × 20 ngày → ≈ 4.000 – 11.000/tháng.
- Ước tính cũ (3.000 – 8.000) chưa tính lượt rảnh của alarm nên **thấp hơn thực tế**; con số trên thay thế nó. Vẫn < 5 % hạn mức Free
  cho 1–5 người dùng. Số thật lấy từ trang Usage sau Level B.

**Kết luận dự kiến:**
- Với 1–5 người dùng, Free đủ dùng nhiều tháng.
- Giới hạn chạm sớm nhất là **dung lượng 500 MB**: khoảng 2–9 năm với 1 người dùng, nhưng chỉ vài tháng với 5 người dùng học nặng.
- Kế đến là **email OTP 2/giờ** nếu dùng SMTP có sẵn: một người đăng nhập trên 3 thiết bị trong cùng một giờ sẽ bị chặn.
- Cả hai ước tính trên phải được thay bằng số đo thật sau khi chạy Level B (`PHASE5_REAL_WORLD_CHECKLIST.md`).

## 3. Rủi ro chi phí và vận hành

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Dự án Free tự tạm dừng sau 1 tuần không hoạt động | đồng bộ trả lỗi mạng → extension giữ dữ liệu cục bộ và thử lại theo backoff (không mất dữ liệu) | người dùng mở dashboard Supabase để khôi phục; không dùng cron "giữ ấm" khi chưa duyệt |
| Không có sao lưu tự động trên Free | mất dữ liệu máy chủ nếu dự án hỏng | dữ liệu gốc vẫn ở extension (local-first); có xuất đám mây phân trang; cân nhắc Pro trước khi có người dùng thật |
| SMTP có sẵn 2 email/giờ | không đăng nhập được thêm trong giờ đó | cấu hình SMTP riêng (miễn phí ở một số nhà cung cấp; **chưa chọn**, cần người dùng quyết) |
| Bảng `api_rate_counters`, `sync_batches` phình | tốn dung lượng | `eos.run_maintenance` hằng ngày (pg_cron — cần phê duyệt) |
| Vượt 500.000 lượt gọi/tháng | hành vi khi vượt hạn mức Free **chưa xác minh** trong phiên này (có thể bị giới hạn hoặc phải nâng gói) | debounce 5 s + alarm 5 phút + lô 50 event; không polling dày |
| Edge Function CPU 2 s | yêu cầu nặng bị ngắt | việc nặng ở Postgres; JSON ≤ 1 MiB; xuất phân trang ≤ 500 dòng |

## 4. Những gì Phase 5 KHÔNG làm

- Không nâng gói, không bật add-on trả phí (PITR, compute lớn hơn, custom domain, branching).
- Không tạo dự án thứ hai; không tạo hạ tầng production.
- Không dùng dịch vụ trả phí ngoài Supabase (Cloudflare, VM, SMTP trả phí).
- Không đặt cron trên cloud khi chưa được phê duyệt.

## 5. Việc cần làm để có số liệu thật (Level B)

1. Sau khi deploy được phê duyệt: chạy 7 ngày học thật, ghi `Database size`, `Edge Function invocations`, `Egress` từ trang **Usage** của dự án.
2. Đo kích thước bảng: `select relname, pg_total_relation_size(oid) from pg_class where relnamespace = 'eos'::regnamespace order by 2 desc;`
   (SQL editor, chỉ đọc).
3. Cập nhật bảng §2 bằng số đo thật, ghi rõ ngày đo.
