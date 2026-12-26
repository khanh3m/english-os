# Phase 08 — Kiến trúc, lịch cập nhật và chi phí

Ngày 2026-12-26 · Đề xuất, chưa xây gì.

## 1. So sánh phương án

| Phương án | Tự động | Chi phí | Điểm yếu | Kết luận |
|---|---|---|---|---|
| A. Danh sách chọn sẵn đi kèm app | Không | 0 | Cũ dần, phải phát hành lại | Làm **dự phòng** |
| **B. GitHub Actions theo lịch + file JSON tĩnh** | Có | 0 với kho công khai | Có thể trễ hoặc bị tắt | **Khuyến nghị** |
| C. Supabase Cron + Edge Function | Có | 0 ở gói Free, nhưng dự án bị tạm dừng sau 1 tuần không hoạt động | Phụ thuộc G1/G2, thêm bảng và quyền | Chưa cần |
| D. Extension tự đọc feed | Có | 0 | Xin quyền truy cập nhiều trang báo; đụng checkpoint 0.5.0 | Loại |
| E. API tin tức trả phí và AI | Có | Chưa khảo sát giá | Chi phí, điều khoản, thuộc G5 | Chỉ xét khi B không đạt |

Căn cứ, đã đọc trang gốc:

- Runner chuẩn [miễn phí với kho công khai](https://github.com/github/docs/blob/main/content/billing/concepts/product-billing/github-actions.md).
- Lịch chạy [chỉ hoạt động trên nhánh mặc định, có thể trễ, đôi khi bị bỏ khi quá tải, và bị tắt sau 60 ngày kho không có hoạt động](https://github.com/github/docs/blob/main/content/actions/reference/workflows-and-actions/events-that-trigger-workflows.md).
- Supabase Free [tạm dừng sau 1 tuần không hoạt động](https://github.com/supabase/supabase/blob/master/packages/shared-data/pricing.ts).

## 2. Luồng đề xuất

```
Nguồn đã duyệt (RSS/Atom)
      │  mỗi tối, chỉ đọc
      ▼
Lịch GitHub Actions ở kho riêng "daily"
  lấy bài → lọc tên miền, từ chặn → bỏ trùng → kiểm link → gắn chủ đề, độ khó
      │  chỉ công bố khi đạt kiểm tra
      ▼
File danh sách tĩnh (giống nhau cho mọi người, không có dữ liệu cá nhân)
      │  trình duyệt tải tối đa 1 lần mỗi ngày
      ▼
Trang Daily: kiểm lại dữ liệu → chọn theo sở thích NGAY TRÊN MÁY → hiện 1 đọc + 1 nghe
      │  người dùng mở trang gốc
      ▼
Tự gõ từ vào Lưu nhanh (extension) → Kho kiến thức
```

**Kho riêng** tách việc cập nhật dữ liệu khỏi mã sản phẩm: không đụng `main` của `english-os`, không làm rối lịch sử commit, quyền ghi tự động chỉ có trong kho dữ liệu. Tạo kho cần PO duyệt (D25).

Máy chủ `raw.githubusercontent.com` cho phép trình duyệt đọc từ trang khác (đã kiểm header `access-control-allow-origin: *`, lưu tạm 5 phút). Hạn mức tải của địa chỉ này chưa xác minh. Khi có nhiều người dùng nên chuyển sang GitHub Pages: [giới hạn mềm 100 GB mỗi tháng, không dùng làm hosting cho kinh doanh trực tuyến hoặc SaaS](https://github.com/github/docs/blob/main/content/pages/getting-started-with-github-pages/github-pages-limits.md).

## 3. Dữ liệu một mục

| Trường | Bắt buộc | Ghi chú |
|---|---|---|
| Mã, loại (đọc, nghe, xem), chủ đề | Có | Mã tính từ link đã chuẩn hoá để chống trùng |
| Tiêu đề, link, nguồn | Có | Chữ thuần; `https`; tên miền trong danh sách |
| Ngày đăng | Không | Trống nếu nguồn không ghi |
| Số từ, thời lượng, độ khó, giọng | Không | Trống = "Chưa rõ" |
| Cách biết độ khó | Khi có độ khó | "Nguồn ghi" hoặc "ước lượng" |
| Giấy phép, có chữ kèm âm thanh không | Có | "Chưa rõ" là giá trị hợp lệ |
| Hạn dùng | Có | Mặc định 30 ngày; bài bền vững xem lại mỗi 6 tháng |

File có thêm số phiên bản định dạng, ngày theo giờ Việt Nam và thời điểm tạo. Không có tóm tắt, ảnh hay toàn văn trong MVP.

## 4. Chọn bài trên máy

1. Lấy các danh sách trong 7 ngày gần nhất, bỏ mục hết hạn, đã xem hoặc đã ẩn.
2. Giữ mục thuộc chủ đề yêu thích. Không chọn gì thì dùng cả 6.
3. Xoay vòng chủ đề để không lặp hai ngày liền khi còn lựa chọn khác.
4. Phản hồi chỉ tăng hoặc giảm nhẹ tần suất chủ đề, không loại hẳn.
5. Trong một chủ đề: ưu tiên đúng độ khó, rồi bài mới. Mục "Chưa rõ" không bị loại.
6. Hoà điểm thì phân định bằng ngày và mã mục, để kết quả ổn định cả ngày.

## 5. Lịch

| Việc | Giờ Việt Nam | UTC |
|---|---|---|
| Lượt chính | 19:17 hằng ngày | 12:17 |
| Lượt dự phòng, chỉ chạy tiếp khi hôm nay chưa có danh sách | 20:47 hằng ngày | 13:47 |
| Giờ gợi ý trên trang | 21:30 (người dùng đổi được) | 14:30 |
| Kiểm lại link của bộ bền vững | Chủ nhật 10:23 | 03:23 |

Tránh đầu giờ vì GitHub ghi rằng lúc đó dễ quá tải. "Giờ nhận" ở MVP chỉ quyết định khi nào trang đổi sang danh sách mới; **không có thông báo đẩy**.

## 6. Khi có lỗi

| Tình huống | Hành vi |
|---|---|
| Một nguồn lỗi | Bỏ nguồn đó, các nguồn khác vẫn chạy |
| Danh sách không đạt kiểm tra | Không công bố; giữ bản trước |
| Trình duyệt không tải được | Dùng bản đã lưu, rồi tới bộ bền vững; ghi rõ ngày |
| Lịch bị tắt | Trang báo danh sách cũ quá 2 ngày; GitHub cho bật lại bằng tay. Việc ghi file mỗi ngày có được tính là hoạt động để tránh bị tắt hay không: chưa xác minh |
| Nguồn yêu cầu gỡ | Tắt nguồn trong cấu hình; lượt sau không còn mục của nguồn đó, kể cả danh sách cũ |

## 7. An toàn

- Lịch chạy không giữ bí mật nào ở MVP; quyền ghi giới hạn trong kho dữ liệu.
- Khoá phiên bản của mọi thành phần dùng trong lịch theo mã băm.
- Giới hạn kích thước và thời gian cho mỗi feed; tắt thực thể ngoài khi đọc XML; chỉ theo chuyển hướng trong tên miền đã duyệt.
- Trình duyệt không bao giờ chèn dữ liệu nguồn dưới dạng HTML. Link mở với `noopener noreferrer`.
- Tần suất thấp: một lần mỗi feed mỗi lượt, có `If-Modified-Since` khi nguồn hỗ trợ.

## 8. Chi phí

| Mức | Điều kiện | Tiền mỗi tháng |
|---|---|---|
| **MVP** | Kho công khai, danh sách tĩnh, không AI | **0** |
| Thêm API YouTube | Trong hạn mức miễn phí; cần khoá riêng | 0 |
| Kho riêng tư | Gói GitHub Free có [12 USD hạn mức chạy mỗi tháng](https://github.com/github/docs/blob/main/data/reusables/billing/actions-included-quotas.md); GitHub Pages cho kho riêng tư chưa kiểm | Dự kiến 0 |
| AI tóm tắt, chấm độ khó | Cần cửa G5 | Chưa ước tính, vì chưa có nhu cầu đã chứng minh |

Ước tính dung lượng: khoảng 40 mục mỗi ngày × 500 byte ≈ 20 KB; 7 ngày ≈ 140 KB; một người tải khoảng 0,6 MB mỗi tháng nếu chỉ tải file mới. Đây là phép tính, chưa đo.

Chi phí thật sự là **thời gian con người**: duyệt nguồn lúc đầu và xem lại nguồn định kỳ mỗi quý.

## 9. Kiểm thử dự kiến

Feed tổng hợp (đúng, hỏng, rất lớn, chứa mã độc, trùng, sai ngày); thuật toán chọn; dự phòng 0, 1, 7, 8 ngày; đổi múi giờ; tắt tính năng thì không có yêu cầu mạng; axe; bề rộng 280–1280 px; V3.6–V3.8 không đổi từng byte. Test tự động không gọi trang báo thật; chạy thử 14 ngày là bước riêng.
