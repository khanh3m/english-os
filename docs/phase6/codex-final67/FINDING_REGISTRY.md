# Finding mới trên ac005a5

Mức độ và điều kiện đóng dưới đây là đề xuất cho PO. Không có so sánh phiên bản trước để quy nguyên nhân cho một commit cụ thể.

## CX-FS-01 · Mở · Cao · Dữ liệu xuất sai phạm vi

1. Trong hồ sơ thử nghiệm sạch, tạo một phiên EXAM tổng hợp và đánh dấu testData.
2. Mở Dữ liệu, bỏ chọn “Kèm dữ liệu thử nghiệm”. Xuất JSON ngay, đối chiếu data.sessions theo sessionId. Phiên thử nghiệm vắng mặt (đối chứng i=0).
3. Bỏ chọn như trên, để panel hiển thị và chờ một lần tải nền, không đổi tab. Quan sát trước khi bấm Xuất JSON và kiểm tra lại cùng sessionId.

**Thực tế** ô tự bật lại, JSON có phiên đã loại. Tái hiện 5/5 thông báo từ worker và 1/1 khi chờ tải tự nhiên. Probe riêng giữ focus cũng ghi nhận includeTestData=true 5/5. Xem reload.jsonl, timer.jsonl, panel.jsonl. Người dùng phải bấm xuất. Chưa có bằng chứng truyền dữ liệu ra mạng. Chưa kiểm CSV.

**Vị trí** lac-copilot/extension/src/sidepanel/sidepanel.js, renderData (1699, 1826–1849) khởi tạo checked=true mỗi lần dựng lại, guardedLoad (2178–2188) cho phép vẽ lại ở Dữ liệu. Đề nghị giữ lựa chọn theo phiên giao diện và kiểm cả file JSON/CSV sau nhiều lần reload. Xoá trạng thái theo tài khoản khi đổi người dùng.

## CX-FS-02 · Mở · Trung bình · Mất cấu hình chưa lưu khi mất focus

Mở Cài đặt, nhập https://draft.invalid vào #cloud-url, rời ô mà chưa lưu, chờ tải nền. Giá trị còn nguyên ở đối chứng và khi giữ focus (5/5). Sau blur, node bị thay thế và giá trị trở về chuỗi rỗng 5/5 lần kích hoạt, 1/1 lần chờ tự nhiên. Không thao tác lưu hay gửi request đến URL này. Không kết luận mất cấu hình đã lưu.

Xem reload.jsonl và timer.jsonl. Cùng file, cloudCard (259–262), renderSettings (1973), guardedLoad. Đề nghị bảo toàn trường đã chỉnh đến khi lưu hoặc hủy và không đưa khoá vào log hay lưu nháp lâu dài. Thử lại bằng Tab, click và tải nền.

## CX-FS-03 · Mở · Thấp · Phụ thuộc thông điệp lỗi khi ánh xạ 55P03

retry.mjs tạo chờ advisory lock trên hai kết nối loopback. Lỗi thật qua toApiError trả 503, backoff, Retry-After 30. Giữ mã và thay message tổng hợp thành “verrou indisponible” thì trả 500, vẫn backoff, thiếu Retry-After. Xem retry.jsonl. Đây là biến thể tại hàm ánh xạ, chưa quan sát 500 trên máy chủ thật.

backend/supabase/functions/_shared/eos/errors.js dòng 53, 70 nhận diện qua từ timeout, thiếu 55P03 trong TRANSIENT_SQLSTATE. Đề nghị kiểm mã trực tiếp và thêm test thông điệp khác ngôn ngữ. Phần khóa và tính nguyên tử migration thuộc Antigravity.
