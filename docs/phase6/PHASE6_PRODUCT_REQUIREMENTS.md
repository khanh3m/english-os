# Phase 6 — Product Requirements: Personal Knowledge Bank

> Trạng thái: **bản nháp Discovery, chờ Product Owner duyệt**. Chưa có mã nào được viết.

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
| R1 | 9 nhóm kiến thức: Vocabulary, Grammar, Collocation, Phrasal verb, Idiom, TOEIC tip, Common mistake, Personal note, Learning insight | P0 |
| R2 | Mỗi mục có: **nguồn gốc** (origin + provenance), **ngữ cảnh** (do người dùng cung cấp), **ngày tạo/sửa**, **trạng thái học**, **mức thành thạo**, **liên kết phiên học** (tuỳ chọn) | P0 |
| R3 | Quick Capture: lưu một mục trong ≤ 3 thao tác từ side panel, menu chuột phải hoặc phím tắt | P0 |
| R4 | Knowledge Detail: xem, sửa, đổi loại, gắn tag, liên kết phiên, xoá | P0 |
| R5 | Search & Filter: theo từ khoá, loại, tag, trạng thái học, mức thành thạo, nguồn (người dùng/AI), phiên/bài thi | P0 |
| R6 | Ôn tập nhẹ (SRS đơn giản, local-first): phiên ôn 5 phút, tự đánh giá "Chưa nhớ / Hơi nhớ / Nhớ rồi" | P1 |
| R7 | Knowledge Progress: số mục theo trạng thái/loại, đường tích luỹ theo tuần, mục đến hạn ôn. **Không** chấm điểm TOEIC | P1 |
| R8 | Session Learning Summary: sau mỗi phiên, hiện thời gian, kết quả (nếu có), số câu cần ôn, **các mục người dùng đã lưu trong phiên**, gợi ý "lưu điều bạn vừa học" | P1 |
| R9 | AI Extraction Review: AI chỉ **đề xuất** từ nội dung **do người dùng cung cấp**; người dùng xác nhận, sửa hoặc từ chối từng đề xuất | P2 (sau quyết định ở AI_OPTIONS) |
| R10 | Đồng bộ cloud theo đồng ý `remote_sync_knowledge` sẵn có; mọi trường mới đi kèm | P0 |
| R11 | Xoá theo quyền riêng tư: xoá một mục, xoá theo loại/khoảng thời gian, xoá toàn bộ; bia mộ đồng bộ; xoá cục bộ không tự xoá máy chủ (giữ nguyên tắc Phase 5) | P0 |
| R12 | Xuất/nhập kho (JSON, CSV cho từ vựng) để người dùng sở hữu dữ liệu | P1 |
| R13 | Dashboard V3.8: trang Kho tri thức dùng **dữ liệu thật** (thay dữ liệu mẫu), giữ design system V3.6 | P1 |

## 4. Ngoài phạm vi Phase 6

- Tự động thu thập câu hỏi, đáp án, transcript, lời giải hoặc nội dung độc quyền của STUDY4.
- Suy ra từ vựng, ngữ pháp hay điểm yếu chỉ từ metadata phiên (thời gian, đúng/sai theo câu).
- Dịch vụ AI trả phí; production; ứng dụng di động; chia sẻ kho giữa người dùng; gamification có xếp hạng.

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

## 7. Chỉ số thành công (đo trên dev với người dùng thử, không phải production)

| KPI | Định nghĩa | Mục tiêu gợi ý |
|---|---|---|
| Thời gian lưu nhanh | Từ lúc mở Quick Capture đến khi lưu xong | Trung vị ≤ 10 giây |
| Tỷ lệ phiên có lưu kiến thức | Số phiên STUDY4 có ≥ 1 mục được lưu ÷ tổng số phiên | Theo dõi, chưa đặt mục tiêu |
| Tỷ lệ đề xuất AI được chấp nhận | (chấp nhận + sửa rồi chấp nhận) ÷ tổng số đề xuất | ≥ 60% thì mới mở rộng AI |
| Tỷ lệ trùng bị chặn | Số lần cảnh báo trùng ÷ số lần lưu | Theo dõi, để tinh chỉnh chuẩn hoá |
| Ôn tập | Số mục được ôn mỗi tuần; tỷ lệ "Nhớ rồi" ở lần ôn thứ 2 | Theo dõi |
| Toàn vẹn | Số mục mất, trùng hoặc hồi sinh sau đồng bộ đa thiết bị | **0** |

## 8. Câu hỏi mở cho Product Owner

| # | Câu hỏi | Đề xuất mặc định |
|---|---|---|
| Q1 | Web V3.8 có được **ghi** kiến thức (thành một "thiết bị" đồng bộ) hay chỉ đọc? | Chỉ đọc ở 6B; ghi ở 6C sau khi multi-device được nghiệm thu |
| Q2 | Quick Capture trên trang STUDY4: cho phép lưu **cụm từ ngắn** người dùng bôi đen không? | Có, giới hạn ≤ 6 từ / 60 ký tự, **không** lưu câu chứa nó. Ngữ cảnh do người dùng tự gõ. Cần PO xác nhận về điều khoản STUDY4 |
| Q3 | AI: chọn phương án nào ở `PHASE6_AI_EXTRACTION_OPTIONS.md`? | Bắt đầu với phương án 1 (người dùng tự lưu) + bộ chuẩn hoá theo luật. AI chỉ bật sau quyết định riêng |
| Q4 | Có cần nhập kho từ V3.6 prototype (`localStorage`) không? | Không. Đó là dữ liệu mẫu |
