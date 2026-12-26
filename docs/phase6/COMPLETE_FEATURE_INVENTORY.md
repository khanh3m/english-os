# ENGLISH OS — Danh mục chức năng

Ngày 2026-12-26, mã nguồn `819adc6`. Phân loại dựa trên đọc mã, tài liệu và báo cáo test đã có; phiên này không chạy lại test.

**Các mức phân loại**

| Mức | Nghĩa |
|---|---|
| Dev | Đã chạy thật trên Supabase dev hoặc STUDY4 thật, trong phạm vi hẹp đã ghi |
| Local | Có mã thật và test tự động, chỉ chạy ở máy local với dữ liệu tổng hợp |
| Mẫu | Hiển thị dữ liệu minh hoạ, không nối dữ liệu thật |
| Concept | Chỉ có nhãn hoặc nút vô hiệu |
| Chưa có | Chưa viết |

**Không chức năng nào ở mức "hoạt động hoàn chỉnh cho người dùng thật".** Bản đang cài (extension 0.3.1, V3.7, backend 0.1.0) mới được thử ở phạm vi phát triển. Mọi chức năng 6B/6C chờ QA độc lập trên `819adc6`.

## 1. Theo thành phần

| Thành phần | Chức năng | Mức | Cần cửa nào | Ghi chú |
|---|---|---|---|---|
| **ENGLISH OS Web V3.7** | Tài khoản, đồng ý, xoá toàn bộ, lịch sử học | Dev | — | Đang là bản dùng với dev. Đóng băng, giữ một số lỗi đã biết |
| | Kho, Ôn tập, Tiến độ, Digest, Coach | Mẫu | — | Kế thừa V3.6 |
| **LAC Copilot Extension** | Theo dõi phiên, thời gian, kết quả trên STUDY4 | Dev (0.3.1) | — | STUDY4 thật mới có một bài (E7) |
| | Bản 0.4.0 | Local | G1, G2 rồi phát hành | Chưa cài cho người dùng thật |
| | Phím tắt Lưu nhanh | Local | — | Chưa gán sẵn; chờ thử trên máy thật (K14) |
| **Side Panel** | 5 tab: Hiện tại, Kho kiến thức, Ôn tập, Dữ liệu, Cài đặt | Local | Phát hành 0.4.0 | Giữ nội dung chưa lưu khi làm mới nền (CX-FS-01/02, Codex đã đóng) |
| **Knowledge Bank** | 10 loại mục, Lưu nhanh, chi tiết, thẻ, chặn trùng, gộp, tìm bỏ dấu, lọc | Local | G1, G2 để đồng bộ trường mới | Dùng được không cần mạng |
| **Smart Review** | Lật thẻ, điền từ, sửa lỗi, ghép từ, ôn 5 phút; hàng đợi; tiến độ | Local | — | |
| | Nghe và đoán từ | Concept | Quyết định PO | Nút vô hiệu, không giọng đọc |
| **Session Summary** | Chấm thông báo, tổng kết, ôn theo phiên, lịch sử | Local | — | Chỉ có trên máy đã học |
| **SRS v2** | Ôn sớm không giãn khoảng (ADR-0007), phát lại nhật ký | Local | G1 cho phía máy chủ | JS và SQL khớp trong test; Antigravity báo 0 sai lệch |
| **Dashboard V3.8** | Hôm nay, Kho, Ôn tập, Tiến độ, Lịch sử — chỉ đọc | Local | G1, G2 | Trên dev hiện tại sẽ báo máy chủ chưa cập nhật |
| | Daily Digest, Góc giải trí, STUDY4 Copilot | Mẫu | Phase 08 (Digest) | Có nhãn "Dữ liệu minh hoạ" |
| | Trò chuyện với LAC, Năng lực theo kỹ năng | Concept | WP10 / PO | Không có mô hình AI |
| **Central Database** | 0001–0010 | Dev | — | DB 0.2.0 |
| | 0011–0017 | Local | **G1** | DB 0.3.6; 0017 chưa nghiệm thu |
| **Backend API** | `eos-api` 0.1.0 | Dev | — | Có lỗi đã biết, sửa trong mã nhưng chưa deploy (TD-02) |
| | `eos-api` 0.2.0, 34 route | Local | G1 → **G2** | |
| **Sync Engine** | Event, phiên, kết quả, kiến thức 1.2 | Dev | — | Dữ liệu tổng hợp S1–S9 và một bài E7 |
| | Kiến thức 1.3, nhật ký ôn, xoá lan | Local | G1, G2 | Hai thiết bị mới được mô phỏng |
| **Authentication** | OTP email, làm mới phiên, đăng xuất | Dev | — | Đăng ký mới vẫn mở (C11) |
| **Privacy & Consent** | Hai đồng ý riêng, thu hồi, xoá toàn bộ | Dev | — | Đồng ý hiện đang thu hồi |
| | Xoá một mục, xoá theo nhóm và ngày trên máy chủ | Local | G1, G2 | |
| **Export / Import** | JSON | Local (bản cũ đã phát hành ở 0.3.1) | — | Có kiểm lược đồ khi nhập |
| | CSV kho kiến thức | Local | — | |
| **Backup / Restore** | Diễn tập khôi phục có kiểm ảnh chụp | Local | — | **Chưa từng làm với bản dump thật của dev** |
| **Development Tools** | Chạy migration, dựng stack, đo hiệu năng, gói cài | Local | — | |
| | `remote.mjs`, `remote-deploy.mjs` | Dev | — | Đã dùng ở 5B; bản nhận 0011–0017 chưa chạy với dev |
| **QA & Automated Tests** | 1143 test | Local | — | Chạy bằng tay; repo không có CI |

## 2. Đối chiếu yêu cầu sản phẩm R1–R14

| Mã | Yêu cầu | Ưu tiên | Local | Dev | Còn thiếu |
|---|---|---|---|---|---|
| R1 | 9 nhóm kiến thức | P0 | Có | Chưa | G1 + phát hành |
| R2 | Nguồn gốc, ngữ cảnh, trạng thái, liên kết phiên | P0 | Có | Chưa | Như trên |
| R3 | Lưu nhanh ≤ 3 thao tác | P0 | Có | — | Phím tắt chưa thử máy thật; chưa đo 10 giây |
| R4 | Xem, sửa, đổi loại, gắn thẻ, xoá | P0 | Có | Chưa | — |
| R5 | Tìm và lọc | P0 | Có | — | — |
| R6 | Ôn tập SRS nhẹ | P1 | Có | Chưa | — |
| R7 | Tiến độ kiến thức | P1 | Có | Chưa | API cần G1, G2 |
| R8 | Tổng kết phiên | P1 | Có | — | — |
| R9 | Gợi ý theo luật, có duyệt | P2 | **Chưa có** | — | WP8c. Hiện chỉ có đoán loại và báo gần trùng |
| R10 | Đồng bộ trường mới | P0 | Có | **Chưa** | G1, G2, WP7 |
| R11 | Xoá theo quyền riêng tư | P0 | Có | Một phần | Xoá theo nhóm cần G1, G2 |
| R12 | Xuất và nhập kho | P1 | Có | — | — |
| R13 | Dashboard V3.8 dữ liệu thật, chỉ đọc | P1 | Có | Chưa | G1, G2 |
| R14 | Ẩn mọi gợi ý/AI | P1 | Có | — | — |

13/14 yêu cầu đã có mã và test local; R9 còn thiếu. Con số này đếm yêu cầu có triển khai, không phải yêu cầu được nghiệm thu.

## 3. Mục phải làm thật trước khi gọi là "chạy với dữ liệu thật"

1. Đồng bộ kiến thức 1.3 và nhật ký ôn trên dev.
2. V3.8 đọc dữ liệu dev.
3. Hai thiết bị thật (WP7).
4. Khôi phục từ bản dump thật.
5. Extension 0.4.0 trên Chrome của người dùng và STUDY4 thật.
