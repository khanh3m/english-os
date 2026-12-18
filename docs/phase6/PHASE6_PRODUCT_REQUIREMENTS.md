# Phase 6 — Product Requirements: Personal Knowledge Bank

> Trạng thái: **PO chấp nhận định hướng (Phase 6A review, 2026-12-17)**, đã cập nhật theo quyết định Q1–Q4 và UX (§8, §9). Chưa có mã nào được viết.

## 1. Mục tiêu

- Biến những gì người dùng **tự nhận ra** khi học tiếng Anh (chủ yếu với STUDY4/TOEIC) thành **kho kiến thức cá nhân**: tích luỹ lâu dài, tìm kiếm được, phân tích được, và ôn tập nhẹ nhàng cùng LAC.
- Chuyển trọng tâm từ "thu thập dữ liệu" sang "trí tuệ học tập". Mọi trí tuệ phải dựa trên dữ liệu **có thật** và **người dùng kiểm soát được**.

## 2. Người dùng và bối cảnh

- **Người dùng chính:** người Việt tự luyện TOEIC trên STUDY4, dùng LAC Copilot trong Chrome và xem tổng quan trên ENGLISH OS (V3.7 → V3.8).
- **Bối cảnh:**
  - Học ngắt quãng, nhiều thiết bị.
  - Không muốn áp lực.
  - Thích ghi nhanh rồi ôn sau.

## 3. Phạm vi (In scope)

| Mã | Yêu cầu | Ưu tiên |
|---|---|---|
| R1 | 9 **nhóm UI**: Vocabulary, Grammar, Collocation, Phrasal verb, Idiom, TOEIC tip, Common mistake, Personal note, Learning insight. Lưu trữ dùng **10 giá trị enum** (9 nhóm + `paraphrase` cũ hiển thị trong nhóm Vocabulary) — xem Architecture §2.1 | P0 |
| R2 | Mỗi mục có: **nguồn gốc** (origin + provenance), **ngữ cảnh** (do người dùng cung cấp), **ngày tạo/sửa**, **trạng thái học**, **mức thành thạo**, **liên kết phiên học** (tuỳ chọn) | P0 |
| R3 | Quick Capture **nhập thủ công**: lưu một mục trong ≤ 3 thao tác từ side panel hoặc phím tắt (đề xuất Alt+Shift+L, **phải kiểm xung đột**, UX §3.1). **Không** lấy nội dung từ vùng bôi đen trên STUDY4, **không** menu chuột phải theo vùng chọn ở 6B (Q2) | P0 |
| R4 | Knowledge Detail: xem, sửa, đổi loại, gắn tag, liên kết phiên, xoá | P0 |
| R5 | Search & Filter: theo từ khoá, loại, tag, trạng thái học, mức thành thạo, nguồn (người dùng/AI), phiên/bài thi | P0 |
| R6 | Ôn tập nhẹ (SRS đơn giản, local-first): phiên ôn 5 phút, tự đánh giá "Chưa nhớ / Hơi nhớ / Nhớ rồi" | P1 |
| R7 | Knowledge Progress: số mục theo trạng thái/loại, đường tích luỹ theo tuần, mục đến hạn ôn. **Không** chấm điểm TOEIC, **không** đánh giá năng lực khi chưa đủ dữ liệu (ngưỡng §6) | P1 |
| R8 | Session Learning Summary: sau mỗi phiên, hiện thời gian, kết quả (nếu có), số câu cần ôn, **các mục người dùng đã lưu trong phiên**, gợi ý "lưu điều bạn vừa học". Chỉ là **thông báo nhẹ** (huy hiệu/dòng trong side panel), **không** tự bật cửa sổ hay chiếm màn hình | P1 |
| R9 | Gợi ý tự động: 6B/6C chỉ dùng **bộ luật cục bộ (P1 + E0)**, miễn phí, không gọi mạng. Mọi gợi ý là **bản nháp** cục bộ; người dùng xác nhận, sửa hoặc từ chối từng mục. AI mô hình (E1/E2) chỉ ở dạng **concept** trong prototype WP-UX, không triển khai | P2 |
| R10 | Đồng bộ cloud theo đồng ý `remote_sync_knowledge` sẵn có; mọi trường mới đi kèm | P0 |
| R11 | Xoá theo quyền riêng tư: xoá một mục, xoá theo loại/khoảng thời gian, xoá toàn bộ; bia mộ đồng bộ; xoá cục bộ không tự xoá máy chủ (giữ nguyên tắc Phase 5) | P0 |
| R12 | Xuất/nhập kho (JSON, CSV cho từ vựng) để người dùng sở hữu dữ liệu | P1 |
| R13 | Dashboard V3.8: trang Kho tri thức dùng **dữ liệu thật**, **chỉ đọc** ở 6B (Q1); giữ design system, mascot, animation V3.6; baseline V3.6 không đổi | P1 |
| R14 | Cài đặt "Ẩn mọi tính năng AI / gợi ý tự động": khi bật, không hiện nút, hàng chờ, nhãn hay thông báo liên quan AI ở mọi màn hình | P1 |

## 4. Ngoài phạm vi Phase 6

- Tự động thu thập câu hỏi, đáp án, transcript, lời giải hoặc nội dung độc quyền của STUDY4.
- Suy ra từ vựng, ngữ pháp hay điểm yếu chỉ từ metadata phiên (thời gian, đúng/sai theo câu).
- Dịch vụ AI trả phí; production; ứng dụng di động; chia sẻ kho giữa người dùng; gamification có xếp hạng.
- Ghi kiến thức từ web ở 6B (Q1) — chỉ mở sau khi nghiệm thu multi-device, xử lý xung đột và phục hồi ngoại tuyến (WP7).
- Trích xuất từ vùng bôi đen trên STUDY4 (Q2) — chờ xác minh quyền sử dụng.
- Nhập dữ liệu mẫu của prototype V3.6/V3.7 (Q4).

## 5. Nguyên tắc sản phẩm

1. **Người dùng là tác giả.** Mục do người dùng nhập có độ tin cậy cao nhất. Mục do AI tạo luôn là **bản nháp** cho tới khi được xác nhận.
2. **Không áp lực.** Không đếm streak gây áp lực, không thông báo dồn dập. LAC dùng giọng thân thiện; cho phép bỏ qua hoặc hoãn ôn.
3. **Local-first.** Mọi chức năng chạy được ngoại tuyến. Cloud chỉ là bản sao có đồng ý.
4. **Minh bạch nguồn gốc.** Mỗi mục cho biết: ai tạo (bạn / AI / nhập file), từ đâu (phiên, URL do bạn dán, ghi tay), khi nào.
5. **Tối thiểu dữ liệu.** Không lưu nội dung độc quyền; ngữ cảnh là câu **người dùng tự viết** hoặc trích ngắn từ nguồn người dùng có quyền dùng.

## 6. Ràng buộc về suy luận (bắt buộc)

- Metadata phiên (thời gian, số câu đúng/sai, part, tag STUDY4, trạng thái câu) chỉ được dùng cho các **thống kê mô tả**. Ví dụ hợp lệ: "Part 5 bạn sai 4/10 câu trong bài này".
- **Không** dùng metadata để kết luận:
  - "bạn yếu thì hiện tại hoàn thành";
  - "bạn chưa biết từ X".
- Một "Learning insight" chỉ có hai cách hình thành:
  - (a) người dùng tự viết;
  - (b) AI tóm tắt từ **chính các mục kiến thức hoặc ghi chú người dùng đã xác nhận**, và được gắn nhãn "do AI tóm tắt, cần bạn xác nhận".
- **Ngưỡng đủ dữ liệu** (quyết định UX của PO: không đánh giá năng lực khi chưa đủ dữ liệu):
  - Mọi con số chỉ là thống kê mô tả ("bạn đã lưu 12 mục", "8 mục đến hạn").
  - Câu mang tính nhận xét xu hướng (ví dụ "bạn ôn đều hơn tuần trước") chỉ hiện khi có ≥ 3 tuần có hoạt động **và** ≥ 20 lượt ôn; dưới ngưỡng thì hiện "LAC cần thêm dữ liệu để nhận xét".
  - Không bao giờ hiện nhận xét về năng lực TOEIC, band điểm hay "điểm yếu".

## 7. Chỉ số thành công (đo trên dev với người dùng thử, không phải production)

| KPI | Định nghĩa | Mục tiêu gợi ý |
|---|---|---|
| Thời gian lưu nhanh | Từ lúc mở Quick Capture đến khi lưu xong | Trung vị ≤ 10 giây |
| Tỷ lệ phiên có lưu kiến thức | Số phiên STUDY4 có ≥ 1 mục được lưu ÷ tổng số phiên | Theo dõi, chưa đặt mục tiêu |
| Tỷ lệ đề xuất AI được chấp nhận | (chấp nhận + sửa rồi chấp nhận) ÷ tổng số đề xuất | ≥ 60% thì mới mở rộng AI |
| Tỷ lệ trùng bị chặn | Số lần cảnh báo trùng ÷ số lần lưu | Theo dõi, để tinh chỉnh chuẩn hoá |
| Ôn tập | Số mục được ôn mỗi tuần; tỷ lệ "Nhớ rồi" ở lần ôn thứ 2 | Theo dõi |
| Toàn vẹn | Số mục mất, trùng hoặc hồi sinh sau đồng bộ đa thiết bị | **0** |

## 8. Quyết định của Product Owner (Phase 6A review, 2026-12-17)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Web V3.8 ghi hay chỉ đọc? | **Chỉ đọc ở 6B.** Chỉ mở ghi sau khi nghiệm thu multi-device, conflict handling và offline recovery (WP7) |
| Q2 | Quick Capture trên STUDY4? | **Chỉ nhập thủ công** ở giai đoạn hiện tại. Chưa trích xuất từ vùng bôi đen của STUDY4 khi chưa xác minh quyền sử dụng. Không thu thập câu hỏi, đáp án hoặc transcript |
| Q3 | Phương án AI? | **P1 + E0**: xử lý theo luật, local-first, miễn phí |
| Q4 | Nhập dữ liệu prototype V3.6/V3.7? | **Không** |

## 9. Quyết định UX của Product Owner

- Có thể đề xuất Alt+Shift+L nhưng phải kiểm tra xung đột phím tắt (UX §3.1).
- Session Summary chỉ thông báo nhẹ, không tự bật gây gián đoạn (R8).
- Cho phép ẩn toàn bộ tính năng AI (R14).
- Giữ nguyên design system, mascot, animation và baseline V3.6 (R13, WP-UX).
- Không đánh giá năng lực khi chưa có đủ dữ liệu (§6).
