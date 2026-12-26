# P8-WP1b — Báo cáo chạy thử trên GitHub

Ngày 2026-12-26 · Kho [khanh3m/english-os-daily](https://github.com/khanh3m/english-os-daily) (công khai, do PO tạo) · commit `6b5c8d6`

## 1. Kết luận

**WP1b hoàn thành.** Cuối WP1b lịch còn tắt; PO duyệt D34 và lịch được **bật** cùng ngày (commit `6213bcb`). Bộ lấy bài chạy được trên máy chủ GitHub và trình duyệt đọc được danh sách.

## 2. Ba lượt chạy (đều bấm tay)

| Lượt | Kết quả |
|---|---|
| [Lấy bài](https://github.com/khanh3m/english-os-daily/actions/runs/51968296275) | Đạt, 26 bài, khoảng 1,5 phút. Tự commit danh sách vào kho |
| [Kiểm 71 link bộ bền vững](https://github.com/khanh3m/english-os-daily/actions/runs/51968625156) | Đạt, 71/71 mở được, khoảng 3 phút |
| [Lấy bài lần hai trong ngày](https://github.com/khanh3m/english-os-daily/actions/runs/51969000380) | Đạt, tự bỏ qua, 9 giây, không tạo commit |

Test trên GitHub: 46/46. Chromium ở local đọc được `index.json` và danh sách qua `raw.githubusercontent.com`.

## 3. Nguồn từ máy chủ GitHub

| Nguồn | Kết quả |
|---|---|
| The Conversation, Global Voices, Our World in Data, MIT News, NIST | Đọc được mọi feed |
| **NASA** | **Lúc được lúc không.** Lượt đầu bị trả 429 ngay ở `robots.txt`, công cụ dừng nguồn này đúng thiết kế. Vài phút sau, 6 bài NASA mở được bình thường |
| VOA, CFPB, Federal Reserve, Digital.gov | Mở được mọi link |
| SBA | Chưa có bài nên chưa thử |

Khi NASA bị chặn, danh sách vẫn đủ; phần nghe thay bằng bài VOA nên hôm đó thiếu bài nghe mức khó. Không lách chặn. WP1c sẽ cho biết việc này hay xảy ra đến đâu.

## 4. Sửa trong lúc chạy thử

- Báo cáo từng tính "nguồn tạm chặn" là "link hỏng". Đã tách thành `deadLinks` và `blockedLinks`, có test, để chỉ tiêu link hỏng ≤ 2% đo đúng.
- Có thể chạy tay riêng phần kiểm link.
- Hai action của GitHub ghim theo mã commit.

## 5. Từ nay

- **Bản gốc của mã là kho `english-os-daily`.** Thư mục `daily/` trong kho này là bản lưu của WP1a, không sửa tiếp.
- Tắt lịch = thêm dấu `#` ở khối `schedule` trong `.github/workflows/daily.yml`.
- Chưa kiểm được: lịch có chạy đúng giờ không, và chạy ổn định nhiều ngày.

## 6. WP1c — đang chạy từ 2026-12-27

Xem sổ theo dõi trong kho `english-os-daily`: `npm run ledger -- 2026-12-27 14`. Sổ chỉ tính lượt do lịch kích hoạt, không tính lượt bấm tay.

Chạy ngầm 14 ngày, chưa hiện cho người dùng. Đạt khi ≥ 13/14 ngày có danh sách trước 21:30 giờ Việt Nam và link hỏng ≤ 2%. Trong thời gian đó PO xem vài danh sách và đọc duyệt bộ bền vững.
