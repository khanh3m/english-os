# Closure matrix

Các bước dưới đây tái hiện thao tác từng gây lỗi trên ac005a5. Kết quả quan sát trên 819adc6.

| Finding | Thao tác, kỳ vọng và kết quả thực tế | Kết luận |
|---|---|---|
| CX-FS-01 · High | Tạo phiên và mục kiến thức thường/thử, tắt tùy chọn, blur, phát STATE_CHANGED, chuyển qua các tab, xuất file rồi bật lại. Phiên, event, mục thử trong JSON và tên mục thử trong CSV đi theo lựa chọn, mục thường vẫn có. VD-2 đổi tài khoản qua trạng thái cloud giả lập, panel khôi phục mặc định. Probe timer xác nhận JSON sau tải tự nhiên. | CLOSED |
| CX-FS-02 · Medium | Nhập URL và khóa, rời ô hoặc giữ focus, tải nền, đổi tab. VD-3/4 xác minh giữ bản nháp, Huỷ, Lưu thành công, từ chối quyền và xử lý khóa bị từ chối. VD-5 kiểm email, OTP, tên thiết bị và xoá nháp khi chuyển tài khoản ngay cả lúc focus. VD-6/8 kiểm Thêm kiến thức, Lưu nhanh, Review Mode và kết quả tự nhập. Probe edit giữ ghi chú khi sửa mục, lưu đúng ID một lần. Probe note nối tiếp ghi chú phiên. | CLOSED |
| CX-FS-03 / G1-FINAL-F02 · Low, tầng backend | Hai kết nối PostgreSQL tạo 55P03 thật. LT1/4 dùng lỗi đa ngôn ngữ, rỗng và thiếu message. LT3 gây chờ khóa qua HTTP, xác minh 503, Retry-After 30, backoff, nội dung phản hồi, trạng thái sau rollback và gửi lại cùng batchId thành công. retry.mjs xác nhận mapper gốc và biến thể. | CLOSED |

**Dữ liệu nhạy cảm.** Sau blur, chuyển tab và 32 giây chờ, probe tìm ba chuỗi đánh dấu tổng hợp (khóa chưa lưu, email, OTP) trong chrome.storage local/session/sync, các store IndexedDB liệt kê được, localStorage, sessionStorage, console của browser context và nội dung báo cáo chẩn đoán. Cả hai thời điểm đọc đều không thấy các chuỗi. Đây là kiểm tra các bản nháp và các kênh nêu trên. FE8-9 bổ sung kiểm tài khoản thật qua GoTrue local. VD-2/5 mô phỏng trạng thái tài khoản của worker để điều khiển được thời điểm chuyển.

**Finding mới về sản phẩm:** không ghi nhận lỗi mới tái hiện được. Các lần lỗi hạ tầng và phạm vi chưa chạy trên dev được ghi riêng trong tài liệu bằng chứng và rà soát kế hoạch.
