# Báo cáo hiệu năng — Phase 5

> **Phạm vi trung thực:** mọi số dưới đây **đo thật** trên stack **cục bộ** ngày 2026-12-17, một lần chạy (`npm run bench` trong `backend/`,
> dữ liệu tổng hợp). Kết quả thô: `docs/phase5/perf/bench-local.json`.
> **Không** đo trên Supabase cloud, **không** đo độ trễ mạng Việt Nam ↔ eu-west-1 (Ireland), **không** đo cold start Edge Function,
> **không** chạy trong Deno edge-runtime (bench dùng gateway Node chạy cùng mã `eos-api`). Không dùng số này làm SLA.

## 1. Môi trường đo

| Thành phần | Giá trị |
|---|---|
| Máy | container Linux 6.18, 4 vCPU Intel Xeon 2.10 GHz, 16 GiB RAM |
| Node | v22.23.5 |
| PostgreSQL | `supabase/postgres:17.12.0.006` (Docker, 127.0.0.1:54322), database `eos_stack`, 10 migration |
| Auth | GoTrue (Docker) + SMTP giả |
| Runtime API | `backend/scripts/gateway.mjs` (Node) — cùng mã handler với Edge Function, **không** phải Deno |
| Mạng | loopback |
| Rate limit | nới **chỉ** cho tiến trình đo (biến môi trường của gateway con); mặc định trong mã không đổi |

## 2. Độ trễ phía máy chủ (ms, đo từ client HTTP trên cùng máy)

| Thao tác | n | p50 | p95 | p99 | max |
|---|---|---|---|---|---|
| `GET /health` (không DB) | 100 | 1,24 | 2,45 | 3,41 | 8,38 |
| `GET /v1/sync/status` | 100 | 6,31 | 8,39 | 9,60 | 10,35 |
| `POST /v1/sync/events` — 1 event | 100 | 11,75 | 13,79 | 15,60 | 15,61 |
| `POST /v1/sync/events` — 50 event (34.411 byte) | 40 | 88,26 | 109,61 | 118,66 | 118,66 |
| Gửi lại cùng lô 50 event (phát lại biên nhận) | 50 | 9,13 | 16,50 | 32,96 | 32,96 |
| `POST /v1/sync/entities/knowledge` — 50 bản ghi | 20 | 104,07 | 141,92 | 142,10 | 142,10 |
| `GET /v1/sync/changes/knowledge?limit=200` | 50 | 35,12 | 50,36 | 58,19 | 58,19 |
| `GET /v1/sessions?limit=50` | 50 | 5,83 | 8,90 | 12,13 | 12,13 |
| `GET /v1/analytics/daily` | 50 | 7,28 | 8,82 | 11,19 | 11,19 |
| `GET /v1/analytics/overview` | 50 | 8,62 | 9,98 | 11,32 | 11,32 |
| `GET /v1/privacy/export` (manifest) | 20 | 7,24 | 8,20 | 8,97 | 8,97 |
| `GET /v1/privacy/export/learning_events?limit=500` | 20 | 6,17 | 8,10 | 9,03 | 9,03 |
| `eos.api_rate_hit` (SQL trực tiếp, một câu `insert … on conflict`) | 500 | 0,35 | 0,66 | 0,84 | 1,91 |

**Đồng thời:** 8 người dùng × 10 lô × 50 event song song → p50 249 ms, p95 306 ms mỗi lô; tổng 4.000 event trong 2.575 ms
(≈ 1.553 event/s) trên 4 vCPU dùng chung cho Postgres + GoTrue + gateway + client đo.

## 3. Phía client (mã extension thật trong Node)

| Thao tác | n | p50 | p95 | max |
|---|---|---|---|---|
| `eventToWire` + `packBatch` + băm chuẩn hoá cho 50 event | 500 | 0,97 ms | 1,28 ms | 2,99 ms |

Chi phí chuẩn bị một lô không đáng kể so với thời gian gửi. Hiệu năng side panel/content script của Phase 3 không đổi (không có mã
mới chạy trên trang STUDY4); xem `lac-copilot/PERFORMANCE_REPORT.md` (đo ở v0.2.0, chưa đo lại cho v0.3.0).

## 4. Diễn giải

- Lô 50 event ≈ 88 ms p50 cục bộ: chi phí chủ yếu là hợp lệ hoá từng event trong PL/pgSQL + chèn + index trong một giao dịch.
  Trên cloud cần cộng độ trễ mạng (VN ↔ Ireland, **chưa đo**) và overhead Edge Function — giới hạn CPU 2 s/worker vẫn còn dư nhiều
  vì phần nặng chạy trong Postgres (I/O bất đồng bộ không tính vào CPU của worker).
- Phát lại biên nhận (≈ 9 ms) rẻ hơn nhiều so với ghi lại — retry sau mất phản hồi không tạo tải ghi.
- Kéo 200 kiến thức ≈ 35 ms; xuất 500 dòng ≈ 6 ms → xuất phân trang ≤ 500 dòng nằm rất xa giới hạn 150 s wall clock.
- Bộ đếm rate limit trong DB thêm ≈ 0,35 ms/yêu cầu.

## 5. Tối ưu lượt gọi (phát hiện và sửa trong Phase 5)

Khi tính lượt gọi Edge Function, một lượt đồng bộ **rảnh** (alarm 5 phút, không có gì mới) tốn 5 yêu cầu (status + 3 changes + tombstones).
Đã sửa: extension ghi `pullSeenCursor` sau lượt kéo hoàn chỉnh và bỏ qua kéo về khi `status.changeCursor` không đổi → **1 yêu cầu/lượt rảnh**.
Kiểm bằng unit test (máy chủ giả) và EXT1 (máy chủ thật: lượt thứ ba có `pullSkipped = true`). Ước tính lượt gọi cập nhật trong
`INFRASTRUCTURE_COST_REPORT.md`.

## 6. Chưa đo / cần đo ở Level B (sau khi người dùng phê duyệt triển khai dev)

| Hạng mục | Cách đo |
|---|---|
| Độ trễ thật VN ↔ eu-west-1 (status, lô 50 event) | chạy `npm run bench` trỏ tới dự án dev (cần chỉnh script dùng URL/khoá dev) hoặc đọc thời gian trong side panel |
| Cold start Edge Function | lần gọi đầu sau ≥ 10 phút không hoạt động, so với lần sau |
| Lượt gọi / dung lượng / egress thực tế | trang Usage của dự án sau 7 ngày học thật |
| Hiệu năng trong Deno edge-runtime cục bộ | `npm run edge:smoke` chỉ kiểm chức năng (7/7 pass, chạy lại 2026-12-17), không đo thời gian |
