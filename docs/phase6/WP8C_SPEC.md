# WP8c — Đặc tả: gợi ý theo luật (E0)

Ngày 2026-12-26. **PO đã duyệt (D7/D19); đã làm xong ở local**, xem [`WP8C_REPORT.md`](WP8C_REPORT.md). Nội dung dưới đây giữ nguyên như lúc duyệt. Yêu cầu R9, R14; tiêu chí L8, K9, K13. Căn cứ: `PHASE6_KNOWLEDGE_ARCHITECTURE.md` §6–8, `PHASE6_UX_PROPOSAL.md` §2.5, prototype WP-UX V2 và mã `819adc6`.

## 1. Mục tiêu

Người dùng dán câu hoặc ghi chú **tự viết** vào ô của LAC. LAC dò theo danh sách có sẵn trên máy và đề xuất cụm từ hoặc lỗi hay gặp. Người dùng chấp nhận, sửa hoặc từ chối từng mục.

Không thuộc phạm vi: mô hình AI, gọi mạng, đọc trang STUDY4, tự chạy khi chưa bấm, phần trăm tin cậy, sinh nghĩa tiếng Việt, dashboard web.

## 2. Có sẵn và cần thêm

| Phần | Hiện trạng (đã đọc mã) | WP8c thêm |
|---|---|---|
| Chỗ lưu bản nháp, mục bị từ chối | `knowledgeDrafts`, `rejectedSuggestions` trong IndexedDB v3; bị xoá khi xoá dữ liệu cục bộ; không vào file xuất (đã có test PG-1) | Đọc và ghi |
| Nguồn gốc | `origin: 'rules'`; `provenance` bắt buộc `ruleId`, `inputHash`, `signal`; JS và SQL cùng kiểm | Tạo giá trị đúng |
| Lưu mục | `saveKnowledge` nhận `origin`, `provenance` khi tạo mới, chặn trùng, chuyển `editedByUser` thành `true` khi sửa | Dùng lại |
| Kiểm trùng | `checkKnowledgeDuplicates` | Dùng lại |
| Công tắc ẩn | `hideAiFeatures` | Áp cho màn mới |
| Bộ trích, màn duyệt | Chưa có | Làm mới |

**Không cần** migration, API, schema mới hay quyền mới. Nếu khi làm thấy cần thì dừng và báo PO.

## 3. Luồng dữ liệu

```
Ô nhập (≤ 4.000 ký tự) ─ bấm "Tìm gợi ý" ─► bộ trích (thuần, trên máy)
   ─► bỏ mục đã từ chối, đánh dấu mục đã có trong kho ─► tối đa 20 bản nháp vào knowledgeDrafts
        ├─ Chấp nhận ─► saveKnowledge(origin=rules) ─► đồng bộ như mục thường, nếu đã đồng ý
        ├─ Sửa ─► bản nháp, rồi Chấp nhận với editedByUser=true
        └─ Từ chối ─► rejectedSuggestions; xoá bản nháp
```

Văn bản đã dán không được lưu. Nó chỉ nằm trong bộ nhớ của panel.

## 4. Bộ trích

File mới `extension/src/shared/ruleExtractor.js`: hàm thuần, không I/O, cùng đầu vào cho cùng đầu ra.

```
extract(text, { now }) → [{ type, title, fields, signal, ruleId, rationale }]
```

| Nhóm luật | `ruleId` | Loại mục | Tín hiệu |
|---|---|---|---|
| Cụm động từ, khớp nguyên dạng | `pv.exact` | `phrasalVerb` | strong |
| Cụm động từ, dạng chia hoặc có tân ngữ chen giữa (tối đa 3 từ) | `pv.inflected` | `phrasalVerb` | weak |
| Kết hợp từ, khớp nguyên dạng | `col.exact` | `collocation` | strong |
| Kết hợp từ, khác mạo từ hoặc dạng chia | `col.variant` | `collocation` | weak |
| Lỗi hay gặp, mỗi lỗi một mã | `err.<tên>` | `errorPattern` | strong hoặc weak |

Quy tắc:

- Khớp theo ranh giới từ, không theo chuỗi con. Một cụm chỉ đề xuất một lần; strong thắng weak.
- Dạng bất quy tắc phải khai báo trong dữ liệu (`run / ran`), không đoán bằng hậu tố.
- Luật lỗi phải có ví dụ **đúng** không bị báo nhầm. Bài học QA-UX-05: "look forward to meeting" không được báo lỗi.
- `errorPattern` có `fields.wrong`, `fields.right`, `fields.remedy` (khoá form hiện có). **Không dùng khoá `explanation`**, vì mọi tầng đang chặn khoá này.
- Cụm từ không có nghĩa tiếng Việt: để trống, vào "Chờ bổ sung" sau khi chấp nhận. LAC không tự bịa nghĩa.
- `generatorVersion` tăng mỗi khi danh sách hoặc luật đổi.

**Danh sách** (`shared/ruleData.js`): tự soạn, đề xuất đợt đầu 60 cụm động từ, 60 kết hợp từ, 15 lỗi. Mỗi dòng có một câu đúng và một câu không được khớp; hai câu đó đồng thời là test. Không chép từ từ điển, sách, hay đề STUDY4. PO hoặc người PO chỉ định duyệt nội dung tiếng Anh.

## 5. Quyết định kỹ thuật đề xuất

| Vấn đề | Đề xuất | Lý do |
|---|---|---|
| `inputHash` đi lên máy chủ cùng mục đã chấp nhận | Băm văn bản **kèm một chuỗi ngẫu nhiên chỉ có trên máy** | Băm thẳng câu ngắn có thể bị đoán ngược. Định dạng 64 ký tự hex không đổi nên hợp đồng giữ nguyên |
| `rejectedSuggestions` không có trường loại mục | `id` = băm của khoá mục (gồm loại, từ, nghĩa); so theo `id` | Cùng một cụm có thể là hai loại khác nhau |
| Tỷ lệ chấp nhận theo luật | Bộ đếm `{ruleId: {accepted, edited, rejected}}` trong bộ nhớ extension; xoá cùng dữ liệu cục bộ; không đồng bộ, không xuất | Đếm từ kho sẽ sai khi người dùng xoá mục |
| Bản nháp còn lại từ lần trước | Lần tìm mới thay thế bản nháp cũ, có hỏi nếu còn mục chưa duyệt | Tránh hàng chờ phình to |
| Chấp nhận nhiều mục | Lưu từng mục, báo rõ mục nào không lưu được | `saveKnowledge` có thể từ chối vì trùng hoặc đầy kho |

Hai lần bấm nhanh "Chấp nhận" không được tạo hai mục: dùng cùng `knowledgeId` đã sinh khi tạo bản nháp.

## 6. Giao diện

Theo thiết kế đã duyệt: ô nhập, nút "Tìm gợi ý", danh sách có ô chọn, nhãn nhóm, lý do ngắn, "Gợi ý chắc hơn" hoặc "Cần bạn xem kỹ", "Đã có trong kho", nút Chấp nhận / Sửa / Từ chối, "Chấp nhận đã chọn".

Trên ô nhập có dòng: *"Dán câu bạn tự viết. Đừng dán câu hỏi, đáp án hay transcript của STUDY4."* LAC không thể tự kiểm nguồn văn bản; đây là giới hạn cần PO biết.

**Vị trí cần PO chốt.** UX đã duyệt đặt ở tab "Gợi ý". Panel thật nay đã có 5 tab; tab thứ sáu có thể không vừa ở 280 px.

| Phương án | Ưu | Nhược |
|---|---|---|
| A. Tab "Gợi ý" như đã duyệt | Đúng thiết kế | Chật ở 280 px |
| **B. Mục con trong "Kho kiến thức", cạnh Lưu nhanh** | Không thêm tab; gần nơi lưu | Khác bản đã duyệt |

Khuyến nghị B. Chưa có quyết định thì làm bộ trích trước, giao diện sau.

Yêu cầu khác: nội dung đang gõ và đang sửa phải nằm trong `S` hoặc `sticky()` để không mất khi panel làm mới (bài học CX-FS-02); dùng được bằng bàn phím; axe 0 vi phạm; 280, 400, 600 px; tôn trọng giảm chuyển động.

Khi bật "Ẩn mọi tính năng AI và gợi ý": màn này biến mất, không chạy bộ trích. Nhãn nguồn 🔧 trên mục đã lưu vẫn giữ, như hiện nay.

## 7. File và thứ tự làm

| Bước | File | Có đụng vùng Codex đang kiểm |
|---|---|---|
| 1. Dữ liệu luật và bộ trích | `shared/ruleData.js`, `shared/ruleExtractor.js`, test mới | Không |
| 2. Dịch vụ bản nháp | `background/suggestionService.js` (mới), thêm message ở `constants.js`, `service-worker.js` | Có |
| 3. Màn duyệt | `sidepanel/suggest.js` (mới), nối ở `sidepanel.js`, `sidepanel.html` | Có |
| 4. E2E, axe, regression, bàn giao | `tests/`, `docs/phase6/` | Có |

Cả bốn bước làm được khi PO duyệt phạm vi, trên nhánh mới tách từ bản nền đã nghiệm thu.

## 8. Kiểm thử và điều kiện hoàn thành

| Mã | Kiểm | Loại |
|---|---|---|
| W8C-1 | Mỗi dòng dữ liệu: câu đúng khớp, câu sai không khớp | Unit |
| W8C-2 | Bộ câu tổng hợp riêng (ít nhất 60 câu, không lấy từ dữ liệu luật): ghi số đúng, sai, sót theo từng luật | Unit, có báo cáo |
| W8C-3 | 4.000 ký tự, ký tự lạ, chuỗi dài lặp: xong dưới 50 ms, không treo | Unit |
| W8C-4 | Provenance hợp lệ ở cả JS và SQL | Unit + pgTAP có sẵn |
| W8C-5 | Từ chối rồi tìm lại: không xuất hiện, kể cả sau khi khởi động lại | E2E |
| W8C-6 | Bản nháp và từ chối không có trong lô đồng bộ, file JSON, CSV, chẩn đoán | Unit + E2E (K9) |
| W8C-7 | Đã có trong kho, trùng giữa hai bản nháp, bấm đúp: không tạo mục trùng | E2E |
| W8C-8 | Sửa rồi chấp nhận: `editedByUser = true` | Unit |
| W8C-9 | Bật ẩn gợi ý: không có màn, không chạy | DOM (K13) |
| W8C-10 | Mạng bằng 0 trong toàn luồng | E2E |
| W8C-11 | Làm mới panel khi đang gõ hoặc sửa: không mất | E2E |
| W8C-12 | Xoá dữ liệu cục bộ: bản nháp, từ chối, bộ đếm đều mất | Unit |
| W8C-13 | Đồng bộ mục `rules` qua backend 0.2 và kéo về máy thứ hai đủ provenance | Backend |

Hoàn thành khi 13 mục đạt, regression toàn bộ không giảm, QA độc lập đạt và PO chấp nhận. L8 còn phần "Người dùng": đo tỷ lệ chấp nhận. PRD §7 đặt mốc 60% cho đề xuất AI trước khi mở rộng; có thể dùng làm mốc tham khảo cho luật.

## 9. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Báo lỗi sai làm người học hiểu sai | Chỉ nhận luật có câu đối chứng; luật mơ hồ là weak; tắt luật có tỷ lệ nhận thấp |
| Dán nội dung có bản quyền | Lời nhắc; không lưu văn bản; chỉ cụm ngắn được lưu |
| Đụng mã đang nghiệm thu | Chia bước như §7 |

## 10. Cần PO

1. Cho phép bắt đầu bước 1.
2. Vị trí màn duyệt: A hay B.
3. Người duyệt danh sách tiếng Anh.

Ước lượng theo roadmap: 3 ngày công (±30%).
