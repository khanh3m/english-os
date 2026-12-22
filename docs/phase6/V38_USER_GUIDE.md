# Hướng dẫn sử dụng — ENGLISH OS V3.8 Connected (dashboard chỉ đọc)

> Dành cho người học và PO khi xem thử. Hướng dẫn chạy kiểm thử cho QA: `WP8_ACCEPTANCE_HANDOFF.md` §3–§4.
>
> **Hiện trạng (2026-12-22, Phase 6C Final Stabilization):** V3.8 chỉ chạy được với **stack cục bộ** trong repo (dữ liệu tổng hợp). Dự án dev `english-os-dev` vẫn ở
> DB 0.2.0 + backend v1 — **chưa** có API dashboard. V3.8 chỉ dùng được trên dev sau khi PO duyệt và thực hiện G1 (DB 0.3.5 = 0011…0016) rồi G2
> (backend có WP8). Đồng bộ từ xa cho người dùng thật **chưa** hoạt động. Đây không phải bản phát hành production.

## 1. Bàn giao gồm gì

| Tệp | Dùng để | SHA-256 (checkpoint Final Stabilization `33c5efc`) |
|---|---|---|
| `english-os-v3.8-connected-lac.html` (gốc repo) | Trang V3.8 Connected — đọc dữ liệu đã đồng bộ của chính bạn | `347087b11e76165ad3d8f69672d6152186ed2b43fe2e030a16f7673b031edfcb` |
| `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` | Bản demo độc lập — mở thẳng bằng trình duyệt, không mạng, dữ liệu minh hoạ | `b6652b04e2eeef3dcf701665754f8a75d187860afef5ba60c2ed8fe89e3fe9b2` |
| `docs/phase6/wp8/*.png` (17 ảnh, gồm `v38-account-switch.png`) | Ảnh giao diện thật (Chromium, stack cục bộ, dữ liệu tổng hợp) | — |
| `english-os-v3.6-animated-lac.html` | Baseline V3.6 — **không đổi** | `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` |
| `english-os-v3.7-connected-lac.html` | V3.7 Connected — **không đổi** | `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5` |

## 2. Xem nhanh: bản demo
Kéo thả `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` vào Chrome/Edge. Mọi trang có dải **"BẢN DEMO · DỮ LIỆU MINH HOẠ"**.
19 mục kiến thức tiếng Anh tự soạn, 3 phiên. Mọi thao tác ghi bị từ chối. Số liệu không phải của ai và không đo năng lực.

## 3. Dùng bản Connected (stack cục bộ)
1. Chạy stack cục bộ và máy chủ tĩnh theo `WP8_ACCEPTANCE_HANDOFF.md` §3, mở `http://localhost:8787/v3.8`.
   Mở tệp bằng `file://` vẫn xem được phần prototype nhưng **không** đăng nhập được (trình duyệt chặn).
2. Trang **Tài khoản & đồng bộ**: nhập URL máy chủ và khoá publishable của stack cục bộ, nhập email, nhập mã 6 số.
   Không bao giờ dán khoá bí mật (`sb_secret_…`), khoá service-role, mật khẩu hay token vào trang.
3. Dữ liệu đến từ extension LAC Copilot sau khi bạn bật đồng ý: **Đồng bộ hoạt động** (phiên, thời gian, kết quả) và **Đồng bộ kiến thức**
   (kho, lịch ôn). Hai đồng ý riêng, mặc định tắt. Không bật → trang tương ứng trống.

## 4. Các trang

| Trang | Thấy gì | Không có gì |
|---|---|---|
| **Hôm nay** | "Tổng quan hôm nay": cần ôn hôm nay (đến hạn + quá hạn), mục mới, số mục, thời gian học hôm nay. LAC nhắc theo số cần ôn, không thúc ép | Không chuỗi ngày, không điểm |
| **Kho tri thức** | Thẻ theo nhóm; tìm không dấu (phím `/`), lọc loại/trạng thái, sắp xếp; Enter mở chi tiết, Esc đóng. Tải 2 000 mục/lượt, có "Tải thêm từ máy chủ" | Không sửa/xoá từ web |
| **Ôn tập thông minh** | 6 chỉ số, danh sách đến hạn/quá hạn, cần củng cố, lịch 7 ngày, lịch sử 6 tuần (biểu đồ + "Xem dạng bảng"), giải thích SRS v2 / 24 giờ | Không ôn trên web, không nút chấm — ôn trong LAC Copilot |
| **Tiến độ** | Số mục, trạng thái học, theo nhóm, thời gian | Không %, không "điểm yếu", không dự đoán TOEIC |
| **Lịch sử học** | Thời gian hôm nay/tuần/tháng; phiên (bắt đầu · kết thúc, trạng thái, thời lượng, kết quả, kiến thức theo phiên). 20 phiên/lượt | Lỗi sai tự ghi và "Ôn ngay" chỉ có trong extension |
| Daily Discovery, Góc giải trí, STUDY4 Copilot (mô phỏng) | Prototype V3.6, nhãn **Dữ liệu minh hoạ** | Không phải dữ liệu của bạn |
| Trò chuyện với LAC | **Concept** — chưa kết nối mô hình AI nào | — |

**Nhãn nguồn** ở mỗi khối: *Dữ liệu thật* · *Chưa đủ dữ liệu* (hiện "—", không bù số) · *Concept* · *Dữ liệu minh hoạ*.

**Trạng thái lỗi:** "Chưa đăng nhập", "Phiên đăng nhập đã hết hạn" (nút Đăng nhập lại), "Không kết nối được máy chủ", "Bạn đang ngoại
tuyến", "Máy chủ chưa nâng cấp" (DB < 0.3.3).

## 5. Lưu ý quan trọng
- "Hôm nay" tính theo **múi giờ hồ sơ** trên máy chủ; extension tính theo giờ máy → số "cần ôn hôm nay" có thể lệch quanh nửa đêm.
- Kho rất lớn: mỗi lần mở trang Ôn tập/Tiến độ máy chủ tính lại toàn bộ lịch ôn (≈ 1 s ở vài nghìn mục; PO chấp nhận cho dùng cá nhân,
  đo lại với dữ liệu lớn trước phát hành — backlog BL-16, Phase 10).
- 5 điểm QA độc lập nêu (WP8-QA-F01…F05) đã sửa ở mức local, **chờ QA độc lập xác nhận** (`WP8_FINDING_REGISTRY.md` §4):
  đăng xuất / đổi tài khoản trong cùng tab xoá tên, từ khoá tìm kiếm, bộ lọc, lựa chọn "xem bản mẫu" và bộ nhớ đệm của tài khoản trước;
  dữ liệu của yêu cầu gửi trước khi đổi tài khoản bị bỏ; ngày giờ và lịch 7 ngày hiển thị theo **múi giờ hồ sơ**; "Tuần này/Tháng này"
  hiện "—" khi kỳ hiện tại chưa có dữ liệu.
- WP8-F01: V3.8 không còn che `window.performance` của trình duyệt (V3.7 vẫn còn — lỗi kế thừa V3.6, không sửa V3.7).
- Xoá dữ liệu trên máy chủ ở trang Tài khoản (kế thừa V3.7) **không** xoá dữ liệu trong extension, và ngược lại.
- Trang chỉ gọi `GET` tới backend ENGLISH OS; không gọi STUDY4, không gửi nội dung học tập cho bên thứ ba.
