# CHÍNH SÁCH QUYỀN RIÊNG TƯ DỮ LIỆU HỌC TẬP — BẢN NHÁP (draft-0.1)

> **BẢN NHÁP KỸ THUẬT — CHƯA CÓ HIỆU LỰC, CHƯA ĐƯỢC RÀ SOÁT PHÁP LÝ.** Văn bản này mô tả đúng hành vi của ENGLISH OS Central Database v0.1.0 để
> làm cơ sở cho bản chính thức. Trước khi dùng với người dùng thật cần rà soát theo pháp luật áp dụng (ví dụ Nghị định 13/2023/NĐ-CP về bảo vệ dữ
> liệu cá nhân tại Việt Nam; PDPA nếu phục vụ người dùng Malaysia). Ở Phase 4 **chưa có** dữ liệu người dùng thật nào được gửi lên máy chủ.

## 1. Chúng tôi là ai và phạm vi
ENGLISH OS – Learn with LAC gồm tiện ích LAC Copilot (chạy trên máy bạn) và (trong tương lai) dịch vụ đồng bộ. Chính sách này áp dụng cho dữ liệu
được **đồng bộ lên máy chủ** khi bạn bật đồng bộ. Dữ liệu chỉ nằm trên máy bạn được quản lý bởi chính tiện ích.

## 2. Dữ liệu được lưu khi bạn bật đồng bộ
- **Tài khoản ENGLISH OS:** mã định danh tài khoản (do dịch vụ đăng nhập cấp), tên hiển thị (tuỳ chọn), ngôn ngữ, múi giờ.
- **Thiết bị:** mã thiết bị do máy chủ cấp, nhãn bạn đặt, phiên bản tiện ích. Không thu số serial, địa chỉ MAC hay "dấu vân tay" trình duyệt.
- **Hoạt động học (cần đồng ý "đồng bộ hoạt động"):** sự kiện học (vào/rời trang, trả lời, đánh dấu câu, nộp bài…) gồm mã đề/kết quả/câu của STUDY4
  (mã số công khai), thời điểm, tiến độ, thời gian học (đo trực tiếp và ước tính, được ghi rõ), kết quả bài làm bạn đã xem hoặc tự nhập.
- **Nội dung bạn tự viết (cần đồng ý "đồng bộ kiến thức" riêng):** ghi chú, câu cần ôn và loại lỗi bạn gán, mục kiến thức, thẻ.

## 3. Dữ liệu KHÔNG bao giờ thu thập
Mật khẩu, cookie, token, mã phiên đăng nhập, tài khoản hay mã người dùng STUDY4, email/SĐT trong dữ liệu học, nội dung câu hỏi, lựa chọn, đáp án,
transcript, lời giải, mã HTML trang, nội dung phím bạn gõ. Máy chủ chủ động **từ chối** dữ liệu mang các trường này.

## 4. Mục đích
Đồng bộ giữa các thiết bị của bạn, sao lưu, và hiển thị thống kê học tập **cho chính bạn** (thời gian học không trùng lặp giữa các tab/thiết bị, bài đã
nộp, độ chính xác với mẫu số rõ ràng, hoạt động ôn tập, kiến thức). Không bán dữ liệu, không quảng cáo, không đánh giá bằng AI (chưa có tính năng AI).

## 5. Đồng ý
Mỗi mục đích có đồng ý riêng, mặc định **tắt**; đồng ý theo dõi trên máy **không** có nghĩa là đồng ý đồng bộ. Bạn có thể thu hồi bất cứ lúc nào;
thu hồi dừng các lần đồng bộ tiếp theo. Mỗi lần cấp/thu hồi được ghi lại kèm phiên bản chính sách.

## 6. Quyền của bạn
- **Xuất dữ liệu:** nhận toàn bộ dữ liệu máy chủ đang lưu về bạn.
- **Xoá chọn lọc:** xoá từng phiên (kèm sự kiện của phiên), kết quả, ghi chú, câu cần ôn, mục kiến thức. Bản gửi muộn từ thiết bị cũ sẽ bị từ chối.
- **Xoá toàn bộ dữ liệu học tập** (giữ tài khoản), **thu hồi thiết bị**, **xoá tài khoản**.
- Xoá dữ liệu trên máy **không** tự xoá dữ liệu máy chủ và ngược lại — hai việc độc lập để tránh mất dữ liệu ngoài ý muốn.

## 7. Lưu giữ
Dữ liệu học tập được giữ đến khi bạn xoá. Biên nhận đồng bộ kỹ thuật được giữ 30 ngày. Nhật ký yêu cầu quyền riêng tư chỉ lưu số lượng (không nội dung)
và được ẩn danh khi tài khoản bị xoá. **Bản sao lưu:** dữ liệu đã xoá có thể còn trong bản sao lưu cho tới khi bản đó hết hạn theo lịch giữ của nhà cung
cấp hạ tầng (chưa xác định — sẽ công bố trước khi vận hành); bản sao lưu không được dùng để khôi phục dữ liệu bạn đã xoá.

## 8. Bảo mật
Mỗi người dùng chỉ truy cập được dữ liệu của mình (kiểm soát ở tầng cơ sở dữ liệu). Khoá quản trị chỉ nằm ở máy chủ. Dữ liệu dùng cho kiểm thử là dữ liệu
tổng hợp.

## 9. Liên hệ và thay đổi
(Chưa xác định — cần bổ sung bên chịu trách nhiệm xử lý dữ liệu, kênh liên hệ, quy trình thông báo thay đổi trước khi phát hành.)
