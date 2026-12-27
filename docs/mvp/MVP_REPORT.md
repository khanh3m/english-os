# ENGLISH OS MVP rc1 — kết quả

Ngày 2026-12-26 · Nhánh `feature/mvp-release` · [Critical path](MVP_SPRINT.md) · [Hướng dẫn cài](HUONG_DAN.md)

**Trạng thái: Developer Verified (Local) — chờ QA độc lập. Đồng bộ cloud chưa bật. Chưa phát hành.**

## Có gì

| Phần | Kết quả |
|---|---|
| Gộp mã | V3.9 + bản sửa OPS-F01…F04 của G1 (`66c2f82`), không xung đột |
| Nghe & nhắc lại | Nghe, chép lại, so từng từ, ghi giọng mình rồi nghe lại. 22 câu tự viết ở 3 mức, hoặc câu ví dụ trong Kho |
| LAC Coach | Tối đa 3 gợi ý mỗi ngày kèm lý do bằng số, 3 câu hỏi có sẵn, gợi ý nghỉ khi đủ phút. Không AI |
| Bản web mới | [`english-os-v4.0-mvp-lac.html`](../../english-os-v4.0-mvp-lac.html); bản mở ngay: [`demo/`](demo/) |
| Gói Windows | [`package/english-os-mvp-rc1.zip`](package/): web, máy chủ cục bộ, extension 0.4.0-rc1, hướng dẫn |

Phase 09 và phần nghe chưa có đặc tả riêng, nên tôi làm bản nhỏ nhất đúng câu chữ trong brief sprint. PO xem và chỉnh.

## Riêng tư

- Chỉ dùng giọng đọc cài sẵn trên máy. Giọng trực tuyến của trình duyệt gửi câu ra ngoài nên bị loại.
- Bản ghi âm chỉ ở trong tab. Micro tắt khi dừng, sang câu khác hoặc rời trang.
- Câu bạn gõ không được lưu. Chỉ V4.0 được xin quyền micro; V3.6–V3.9 giữ header cũ.

## Test

| Bộ | Kết quả |
|---|---|
| Backend + frontend | 158/158, thêm FE10-11 (gói MVP) đạt sau đó |
| Database | pgTAP 433/433, Node 127/127 |
| Edge smoke | 7/7 |
| Extension | 514/514 chạy ở nhánh WP2; mã extension ở nhánh này giống hệt |
| Đăng nhập và dữ liệu thật trên V4.0, stack local | FE8-2, 3, 4, 5, 8, 9, 10: 7/7 |

Log: [`evidence/`](evidence/). Giọng đọc trong test là giả lập, micro là thiết bị giả của Chromium.

## Finding Registry

| Mã | Mức | Nội dung | Trạng thái |
|---|---|---|---|
| MVP-F01 | Thấp | Link "Mở bài nghe" chỉ phân biệt bằng màu | Đã sửa, test FE10-9 |
| MVP-F02 | Thấp | Máy chủ cục bộ sập nếu mở bản demo không có trong gói | Đã sửa, test FE10-11 |
| WP2-F01 | Cao | Bài đã lưu mất khi mở lại trang | Đã sửa, **chờ QA độc lập đóng** |
| OPS-F01…F04 | 2 Trung bình, 2 Thấp | Vận hành G1 | Đã sửa, **chờ Antigravity đóng** |

## Giới hạn

1. Chưa thử trên Windows thật: tệp `.cmd`, giọng đọc, micro.
2. Chưa có đồng bộ cloud trên bản MVP: cần G1, G2. Chưa đăng nhập thì Coach chỉ biết Daily và phần luyện nghe trên trình duyệt.
3. LAC không chấm phát âm. So từ chỉ so chữ: "it's" và "it is" bị tính là khác.
4. Daily dùng danh sách mẫu cho tới khi PO bật nguồn thật.
5. Web cần Node.js. Dữ liệu Daily và số câu đã luyện chỉ ở trình duyệt, chưa sao lưu được.
6. Thông báo qua email: mới có thiết kế ([`EMAIL_NOTIFICATION_PLAN.md`](EMAIL_NOTIFICATION_PLAN.md)), chưa có mã.

## QA cần kiểm

- **Codex:** V3.9 theo `docs/phase8/P8_WP2_ACCEPTANCE_HANDOFF.md`, rồi trang Nghe & nhắc lại, Coach, mở gói trên Windows.
- **Antigravity:** OPS-F01…F04 tại `66c2f82`; header và quyền micro của `/v4.0`; nội dung gói; đường đi của bản ghi âm.
