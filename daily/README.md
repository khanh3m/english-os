# english-os-daily

> Bản lưu của WP1a. Mã đang dùng nằm ở kho [english-os-daily](https://github.com/khanh3m/english-os-daily); không sửa ở đây.

Mỗi tối tạo một danh sách link bài đọc và bài nghe tiếng Anh cho người học. Chạy bằng luật cố định, không dùng AI, không cần khoá hay tài khoản nào.

Chỉ lưu **tiêu đề, link gốc, nguồn, ngày, giấy phép và số đo** (số từ, cấp lớp, thời lượng). Không lưu toàn văn, tóm tắt, ảnh, âm thanh hay video. Người học luôn đọc và nghe ở trang gốc.

## Chạy

Cần Node 22 trở lên, không cần cài gói nào.

```bash
npm test
```

```bash
npm run check
```

```bash
npm run build
```

`npm run build` gọi các trang thật và ghi vào `out/` (đổi bằng `-- --out thư_mục`). `npm run links` kiểm toàn bộ link của bộ bền vững.
Sau proxy, thêm `NODE_OPTIONS=--use-env-proxy`.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `config/sources.json` | Nguồn đã duyệt: tên miền, feed, giấy phép, ngày đọc điều khoản |
| `config/rules.json` | Tuổi bài, giới hạn số bài, từ chặn, phân chủ đề, tốc độ đọc giả định |
| `config/evergreen.json` | Bộ bền vững: bài không lỗi thời, dùng khi thiếu bài mới |
| `src/` | Mã chạy |
| `tools/survey.js` | Đo ứng viên mới cho bộ bền vững |

## Đầu ra

`lists/YYYY-MM-DD.json` (theo ngày Việt Nam), `index.json` (`latest` và các ngày còn lưu), `reports/` (nhật ký từng lượt). Giữ 30 ngày.

Mỗi mục có `modes` cho 5, 10, 20 phút: `full` là vừa trọn bài, `part` là chỉ nên học phần đầu, `unknown` là không đo được nên không được ghi số phút.

## Phép lịch sự với nguồn

Gọi bằng tên `english-os-daily`, theo `robots.txt`, mỗi tên miền một yêu cầu tại một thời điểm và cách nhau ít nhất 3 giây (10 giây nếu nguồn yêu cầu). Gặp 429 hoặc 503 thì dừng hẳn nguồn đó trong lượt chạy.

**Là chủ trang và muốn gỡ?** Mở một issue. Chúng tôi đặt `enabled: false`; lượt sau mọi link của trang biến khỏi tất cả danh sách còn lưu. Lịch sử git cũ vẫn còn tiêu đề và link.
