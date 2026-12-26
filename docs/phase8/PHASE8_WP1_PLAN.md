# P8-WP1 — Kế hoạch bộ lấy bài hằng ngày

Ngày 2026-12-26 · **WP1a đã xong** ở mức local ([báo cáo](PHASE8_WP1A_REPORT.md)). **WP1b đã xong** ([báo cáo](PHASE8_WP1B_REPORT.md)). WP1c đang chạy, 2026-12-27 đến 2027-01-09.

## 1. Mục tiêu

Mỗi tối có một file danh sách bài đã kiểm, chạy ổn định 14 ngày trước khi hiện cho người dùng. WP1 không đổi giao diện web và không đổi extension.

## 2. Chia ba bước, duyệt riêng được

| Bước | Làm gì | Cần PO | Điều kiện hoàn thành |
|---|---|---|---|
| **WP1a** | Viết bộ lấy bài và test bằng dữ liệu tổng hợp, chạy ở máy local. Đặt ở thư mục `daily/` trên nhánh `feature/phase08-wp1-daily-pipeline` | Duyệt WP1a | Mọi test đạt; chạy thử một lần với feed thật và PO xem mẫu |
| **WP1b** | Tạo kho riêng, chuyển mã sang, bật lịch | **Duyệt tên và phạm vi kho** | Chạy tay một lần trên GitHub thành công; biết nguồn nào chặn máy chủ GitHub |
| **WP1c** | Chạy ngầm 14 ngày, chưa hiện cho người dùng | — | ≥ 13/14 ngày có danh sách đúng hạn; link hỏng ≤ 2% |

Có thể duyệt WP1a ngay, vì bước này không tạo gì ở bên ngoài.

## 3. Đề xuất kho riêng (D32)

| | |
|---|---|
| Tên | **`english-os-daily`** |
| Hiển thị | Công khai (để dùng lịch chạy miễn phí) |
| Chứa | Mã lấy bài, cấu hình nguồn, bộ bền vững, danh sách 30 ngày gần nhất, test |
| **Không** chứa | Mã sản phẩm, sở thích hay dữ liệu người dùng, bí mật, toàn văn hay ảnh của báo |
| Quyền | Lịch chỉ được ghi trong chính kho này; không có khoá nào |
| Ai cũng thấy | Danh sách link và cấu hình nguồn. Không có thông tin cá nhân; tài khoản GitHub sở hữu kho sẽ hiện công khai như `english-os` |

## 4. Phần việc của WP1a

1. **Cấu hình nguồn:** tên, tên miền, feed, chủ đề, giấy phép, ngày đọc điều khoản, bật/tắt. Nguồn có ngày đọc quá 120 ngày thì cảnh báo.
2. **Lấy feed:** tên công cụ rõ ràng; mỗi feed một lần mỗi lượt; theo `robots.txt` và khoảng nghỉ; giới hạn dung lượng và thời gian; không theo chuyển hướng ra ngoài tên miền đã duyệt.
3. **Làm sạch:** chỉ giữ tiêu đề, link, ngày, ngôn ngữ, số từ và cấp lớp tính được. **Không ghi toàn văn hay tóm tắt xuống đĩa.**
4. **Lọc:** tiếng Anh; ngày hợp lệ, không ở tương lai; từ chặn; bỏ trùng; giới hạn số bài mỗi nguồn để một nguồn không chiếm hết.
5. **Kiểm link:** chỉ với bài được chọn vào danh sách.
6. **Ghi danh sách:** theo định dạng ở [Kiến trúc §3](PHASE8_ARCHITECTURE_AND_COST.md); không đạt kiểm tra thì giữ bản cũ.
7. **Bộ bền vững:** nâng tài chính và thiết kế lên ≥ 12 bài, marketing ≥ 8, nghe ≥ 20; mỗi bài có người đọc duyệt.

Mục tiêu mỗi danh sách: tối đa 5 bài đọc mỗi chủ đề và 8 bài nghe.

## 5. Test dự kiến

- Feed tốt, hỏng, rỗng, quá lớn, sai bảng mã, có mã độc trong tiêu đề, có thực thể ngoài.
- Link lạ tên miền, `http`, `javascript:`; chuyển hướng ra ngoài.
- Ngày tương lai, thiếu ngày, sai múi giờ quanh nửa đêm Việt Nam.
- Bài trùng giữa các feed; tiếng Pháp trong feed tiếng Anh; từ chặn.
- Một nguồn chết, mọi nguồn chết, chạy hai lần trong một ngày.
- Danh sách ghi ra **không có** toàn văn, tóm tắt, ảnh.
- Tắt một nguồn thì bài của nguồn đó biến khỏi mọi danh sách còn lưu.

Test tự động dùng feed tổng hợp, không gọi trang thật. Chạy với feed thật là bước riêng, ghi rõ trong báo cáo.

## 6. Lịch và chi phí

19:17 và 20:47 giờ Việt Nam, như [Kiến trúc §5](PHASE8_ARCHITECTURE_AND_COST.md). Dự kiến 0 đồng. Không AI, không API trả phí, không Supabase.

## 7. Dừng lại khi

- Một nguồn phản đối hoặc đổi điều khoản → tắt ngay nguồn đó.
- Hơn 2 nguồn nhóm A chặn máy chủ GitHub → dừng WP1c, báo PO.
- WP1c không đạt 13/14 ngày → không sang WP2.

## 8. Ngoài phạm vi

Giao diện V3.9 (WP2), đổi nhãn "LAC gợi ý" (WP2), phát âm thanh trong app (WP3), extension, V3.6–V3.8, G1/G2/G3.
