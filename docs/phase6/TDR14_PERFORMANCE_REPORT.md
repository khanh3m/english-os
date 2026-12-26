# Đo hiệu năng local: khoá 0017 và phát lại lịch ôn

Ngày 2026-12-26. Mã `819adc6`, DB 0.3.6, dữ liệu tổng hợp. **Đo trên một máy, qua loopback. Không phải số của cloud và không thay nghiệm thu độc lập.**

Không sửa mã sản phẩm. WP8-F04 vẫn hoãn theo quyết định PO.

## 1. Kết luận

1. **0017 làm việc gửi event của cùng một người chậm hơn khi có từ 3 thiết bị gửi cùng lúc:** trung vị 60 ms thành 181 ms (3 máy), 116 ms thành 453 ms (8 máy). Một thiết bị gần như không đổi. Không có lỗi hay mất dữ liệu.
2. Kiến thức và lượt ôn không chậm đi rõ rệt: trước 0017 chúng đã xếp hàng.
3. **`/progress` và `/due` phụ thuộc số lượt ôn nhiều hơn số mục.** Với 6 lượt mỗi mục, 5.000 mục mất 2,7 giây và 20.000 mục mất 10,8 giây. Số cũ "khoảng 1,2 giây ở 5.000 mục" chỉ khớp khi có khoảng 2 lượt mỗi mục.
4. **Một người có thể làm chậm người khác:** backend chỉ có 3 kết nối cho mỗi tiến trình. Khi người A mở dashboard với kho 5.000 mục, 5% yêu cầu chậm nhất của người B lên 2,7 giây.

**Ý nghĩa cho G1:** không thấy lý do hiệu năng để dừng 0017 với một người dùng, 1–2 thiết bị. Antigravity đo độc lập và kết luận đánh đổi này an toàn cho dùng cá nhân (`5da0be1`).

## 2. Cách đo

| Mục | Giá trị |
|---|---|
| Máy | 4 CPU Xeon 2,1 GHz, 16 GiB; Postgres 17 trong Docker, `shared_buffers` 128 MB |
| Khoá | So 0016 và 0017 trên hai database riêng; mỗi thiết bị gửi 10 lô × 50 bản ghi, 3 vòng |
| Đọc | Qua API thật trên stack local; 10 lần mỗi cỡ, 5 lần ở 20.000 mục; mỗi mục 6 lượt ôn |
| Người dùng B | Gọi `/v1/sync/status` trong khi A tạo tải, chung một pool 3 kết nối |

Lô 50 là mức tối đa của API nên không đo lô 100–500 như kế hoạch ban đầu.

## 3. Khoá ghi (mili giây mỗi lô)

| Loại | Thiết bị | p50 0016 → 0017 | p95 0016 → 0017 | Bản ghi/giây 0016 → 0017 |
|---|---|---|---|---|
| Event | 1 | 55 → 57 | 69 → 72 | 863 → 846 |
| Event | 3 | **60 → 181** | 94 → 261 | 2.263 → 772 |
| Event | 8 | **116 → 453** | 186 → 603 | 3.160 → 829 |
| Kiến thức | 1 | 98 → 94 | 151 → 106 | 487 → 523 |
| Kiến thức | 3 | 374 → 346 | 476 → 495 | 391 → 415 |
| Kiến thức | 8 | 1.212 → 1.307 | 1.545 → 1.707 | 318 → 301 |
| Lượt ôn | 1 | 45 → 47 | 58 → 77 | 1.084 → 945 |
| Lượt ôn | 3 | 184 → 138 | 277 → 189 | 774 → 1.018 |
| Lượt ôn | 8 | 595 → 533 | 709 → 649 | 678 → 742 |

0 lỗi ở mọi trường hợp. Chênh dưới khoảng 25% nên coi là nhiễu.

Đây là cái giá có chủ đích: 0017 cho các lô event của một người xếp hàng để không trộn với thao tác xoá.

## 4. Đọc tiến độ và danh sách đến hạn

| Mục | Lượt ôn | `/progress` p50 / chậm nhất | `/due` 50 mục p50 / chậm nhất |
|---|---|---|---|
| 1.000 | 6.000 | 0,56 / 0,61 giây | 0,53 / 0,57 giây |
| 5.000 | 30.000 | 2,7 / 4,3 giây | 2,7 / 4,0 giây |
| 20.000 | 120.000 | **10,8 / 11,3 giây** | 10,6 / 10,9 giây |

Tách riêng bước phát lại lịch ôn cho 5.000 mục: 0 lượt mất 0,23 giây; 2 lượt/mục 1,2 giây; 6 lượt/mục 2,5–2,6 giây. Đây là phần chiếm gần hết thời gian.

Giới hạn mỗi truy vấn là 15 giây. Kho 20.000 mục nằm trong hạn mức cho phép, nhưng với nhiều hơn 6 lượt mỗi mục hoặc máy chậm hơn thì có thể vượt và dashboard sẽ báo lỗi. Đây là suy luận từ xu hướng, chưa đo tới mức vỡ.

## 5. Ảnh hưởng tới người dùng khác

| Tải của A | B: p50 | B: p95 |
|---|---|---|
| Không | 5 ms | 8 ms |
| 1 thiết bị gửi event | 6 ms | 8 ms |
| 3 thiết bị | 39 ms | 71 ms |
| 8 thiết bị | **374 ms** | 416 ms |
| Dashboard 5.000 mục, 3 yêu cầu cùng lúc | 6 ms | **2.740 ms** |

Các lô chờ khoá vẫn giữ kết nối nên người khác phải chờ. Kết nối chờ quá 5 giây sẽ báo lỗi; với kho 20.000 mục điều này có thể xảy ra (suy luận). Trên cloud mỗi tiến trình có pool riêng nên mức ảnh hưởng có thể khác.

## 6. Đề xuất, không tự thực hiện

| Khi nào | Việc |
|---|---|
| Bây giờ | Không sửa. Phù hợp dùng cá nhân |
| WP7 | Đo lại E3 trên cloud |
| Trước khi có người dùng thứ hai, hoặc khi một kho vượt khoảng 10.000 lượt ôn | Xem lại WP8-F04: lưu sẵn trạng thái lịch ôn thay vì phát lại mỗi lần đọc. Cần migration mới và PO duyệt |

## 7. Đối chiếu với số đo của Antigravity

Họ dùng máy khác, lô 10 bản ghi; tôi dùng lô 50. Chỉ so được xu hướng, không so mili giây.

| Trường hợp | Antigravity | Bản này |
|---|---|---|
| Event, 2–3 thiết bị | −41% thông lượng (2 máy) | −66% (3 máy) |
| Event, 8 thiết bị | −70%; chậm nhất 290 ms | −74%; p95 603 ms |
| Lượt ôn, 8 thiết bị | +49% | +9% (coi là nhiễu) |
| 8 tài khoản độc lập, thẳng vào database | −2,6%, trong sai số | Không đo |

Hai bên thống nhất: chỉ đường event của **cùng một người** chậm đi, không có timeout. Phép đo nhiều tài khoản của họ nối thẳng database, mỗi người một kết nối, nên **không** kiểm tình huống ở §5: người khác bị chậm vì chung pool 3 kết nối của backend. §4 và §5 vẫn chỉ có số của tôi.

## 8. Chạy lại

Cần container `eosdb`; lệnh thứ hai cần thêm `cd backend && node scripts/stack.mjs up`.

```bash
cd central-db && node scripts/perf-ingest-locks.mjs --rounds 3 --batches 10
```
```bash
cd backend && node scripts/bench-phase6.mjs
```

Dữ liệu thô ở [`tdr14-evidence/`](tdr14-evidence/).
