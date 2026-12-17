# DATABASE PERFORMANCE REPORT — ENGLISH OS Central Database v0.1.0

> Mọi con số dưới đây là **đo thật** bằng `scripts/perf.mjs` trên môi trường phát triển cục bộ; dữ liệu gốc ở `docs/perf/db-perf-v0.1.0.json`
> (đo lúc 2026-12-17T01:27:47Z). **Đây không phải số liệu production**, không đại diện cho Supabase cloud, mạng thật hay tải đồng thời.
> Không có số nào bị ước lượng hay suy ra. RAM của tiến trình PostgreSQL **không đo** (không có công cụ đo đáng tin cậy trong container) nên không báo cáo.

## 1. Môi trường
| Mục | Giá trị |
|---|---|
| DB | PostgreSQL 17.12, image `supabase/postgres:17.12.0.006` (Docker, cấu hình mặc định) |
| Máy | 4 vCPU Intel Xeon @ 2.10GHz, 16 GiB, Linux 6.18 (container dùng chung với client) |
| Client | Node v22.23.5, `pg` 8.23.1, **một kết nối, tuần tự** |
| Phương pháp | Nạp qua `eos.ingest_event_batch` (lô 50 event) + `eos.ingest_entity_snapshots` (ảnh chụp phiên, lô 50); 1 người dùng chính + 4 người dùng nhiễu (5% event); truy vấn bằng `EXPLAIN (ANALYZE)` dưới vai trò `authenticated` (RLS có hiệu lực) |
| Dữ liệu | Tổng hợp (synthetic), sinh bởi script; không có dữ liệu người dùng thật |

## 2. Ghi (ingest)
| Mốc (event người dùng chính) | Tổng event mọi người dùng | Số lô đoạn này | Lô p50 | Lô p95 | Lô max | Tốc độ đoạn |
|---|---|---|---|---|---|---|
| 1 000 | 1 050 | 20 | 62.56 ms | 80.29 ms | 80.29 ms | 716 event/s |
| 10 000 | 10 500 | 180 | 61.93 ms | 91.31 ms | 102.36 ms | 708 event/s |
| 100 000 | 105 000 | 1 800 | 61.10 ms | 78.48 ms | 100.83 ms | 730 event/s |

- Thời gian xử lý lô **không tăng** theo kích thước bảng trong khoảng 1k→100k (chi phí chủ yếu là kiểm tra từng event + ghi biên nhận, không phải tra cứu).
- Ảnh chụp phiên (lô 50): p50 145.46 ms (mốc 10k), 160.63 ms (mốc 100k). Mốc 1k: không có lô ảnh chụp đủ để tính (`null`).
- Gửi lại lô 50 event đã có (đường trùng): 58.1 ms (1k), 95.67 ms (10k), 84.74 ms (100k).
- Con số tốc độ là **một kết nối tuần tự**, không phải thông lượng tối đa của máy chủ; tải đồng thời **chưa đo**.

## 3. Đọc (EXPLAIN ANALYZE, thời gian thực thi)
| Truy vấn | 1k | 10k | 100k | Kế hoạch ở 100k |
|---|---|---|---|---|
| Event của một phiên (100 dòng, theo sequence) | 0.089 ms | 0.094 ms | 0.064 ms | Index Scan `learning_events_session_seq_idx` |
| Đếm event trong 1 ngày | 0.034 ms | 1.667 ms | 1.001 ms | Index Only Scan `learning_events_user_client_ts_idx` |
| Event của thiết bị sau `global_seq` (500 dòng) | 0.468 ms | 0.359 ms | 0.352 ms | Index Scan `learning_events_device_seq_idx` (ở 1k planner chọn Seq Scan — hợp lý với bảng nhỏ) |
| Thời gian học theo ngày, toàn bộ (`v_time_union_by_day`) | 0.666 ms | 3.256 ms | 43.182 ms | hợp khoảng gaps-and-islands, quét các khoảng của người dùng |
| Thời gian học theo tháng | 0.493 ms | 2.821 ms | 34.926 ms | như trên |
| 10 bài thi đã hoàn thành gần nhất | 0.089 ms | 0.488 ms | 2.191 ms | Hash Join phiên ↔ kết quả |

**Tối ưu do đo tìm ra (PERF-1):** lần đo đầu `v_time_union_by_day` dùng truy vấn con tương quan: 143.9 ms ở mốc 100k. Viết lại bằng CTE
`materialized` + join → 43.2 ms (số trong bảng). Thay đổi có test pgTAP nhóm F giữ đúng kết quả.

## 4. Xuất dữ liệu
| Mốc | `eos.export_my_data()` | Kích thước JSON |
|---|---|---|
| 1k | 34.4 ms | ≈ 1.0 MB (1 008 099 byte) |
| 10k | 384.7 ms | ≈ 10.1 MB |
| 100k | 3 738.6 ms | ≈ 101 MB |
Tăng tuyến tính; ở 100k một lời gọi trả ~101 MB → Phase 5 **phải** phân trang/stream (đã ghi trong PHASE5_BACKEND_CONTRACT §14 và KNOWN_LIMITATIONS).

## 5. Dung lượng (pg_total_relation_size, mốc 100k, gồm 105 000 event mọi người dùng)
| Bảng | Tổng | Heap | Index |
|---|---|---|---|
| learning_events | 75 592 KB | 42 000 KB | 33 544 KB |
| sync_receipts | 23 136 KB | 14 648 KB | 8 448 KB |
| sync_batches | 904 KB | 400 KB | 464 KB |
| learning_time_intervals | 896 KB | 320 KB | 536 KB |
| learning_sessions | 584 KB | 352 KB | 200 KB |

≈ 737 byte/event (tổng heap+index) cho `learning_events` (payload tổng hợp; payload thật có thể khác). `sync_receipts` được dọn sau 30 ngày bằng
`eos.purge_expired_sync_batches` (chỉ service_role; lịch chạy là việc của Phase 5).

## 6. Giới hạn của phép đo
- Một máy dev, container dùng chung CPU với client; không có độ trễ mạng; không có PostgREST/GoTrue/pooler ở giữa.
- Một kết nối tuần tự; chưa đo tranh chấp khoá/đồng thời ở quy mô (chỉ có test tính đúng đắn đồng thời C5/C6).
- Một người dùng chính có 100k event; chưa đo nhiều người dùng lớn cùng lúc, chưa đo autovacuum/bloat dài hạn.
- Không đo RAM, IOPS hay chi phí cloud. Không suy diễn số liệu production từ báo cáo này.
- Đo trước khi đổi SQLSTATE `resync_required` (40P02 → EOS10); thay đổi đó không chạm đường ghi/đọc được đo.
