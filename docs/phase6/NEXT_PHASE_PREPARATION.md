# Chuẩn bị giai đoạn tiếp theo

Ngày 2026-12-26. Bản dự thảo cho PO. Không bắt đầu WP8c hay Phase 08.

## 1. Trả lời ngắn

| Câu hỏi | Trả lời | Mức chắc chắn |
|---|---|---|
| Phase tiếp theo là gì? | Theo kế hoạch trong repo, còn lại của 6C là **WP7** (hoãn, cần cloud) và **WP8c** (local). Theo tên Phase, sau Phase 07 là Phase 08 | WP: Đã kiểm. Phase 08: chỉ biết tên |
| WP8c ở đâu? | Thuộc 6C, phụ thuộc WP3 và WP4, đều đã xong ở local. Không cần G1 | Đã kiểm |
| Phase 07 đến đâu? | WP5 (Smart Review Engine) xong ở local, chờ QA. PO nói WP5 là "phần Smart Review Engine thuộc Phase 07"; phần khác của Phase 07, nếu có, không có tài liệu | Một phần |
| Mục tiêu Phase 08? | Tên là "Daily Discovery Automation". **Không có đặc tả trong repo** | NOT VERIFIED |

**Vì sao không trả lời chắc hơn được:** "Master Roadmap Phase 00–10" được nhắc trong brief ngày 2026-12-20 nhưng không có file nào trong repo. Tôi không tự dựng lại roadmap. Đề nghị PO cung cấp (D4).

## 2. Điều kiện bắt đầu và kết thúc

| Mốc | Bắt đầu khi | Kết thúc khi | Nguồn |
|---|---|---|---|
| Phase 07 / WP5 | Đã bắt đầu | L1 và L2 đủ bằng chứng gồm phần cloud; QA độc lập đạt; PO chấp nhận | Tiêu chí nghiệm thu |
| 6C | — | WP5, WP6, WP8, WP7, WP8c đều đạt L1–L6, L8 | Roadmap |
| WP7 | G1, G2, cửa dữ liệu tổng hợp | C5, C6, L4, L5, K10 đạt trên dev | Roadmap, checklist 5B |
| WP8c | WP3, WP4 xong; PO cho phép | L8 đạt; QA; PO chấp nhận | Roadmap |
| WP9 | WP7 đạt, G4 | D1 | Roadmap |
| WP10 | G5, chi phí, đồng ý `ai_processing` | X1–X3 | Roadmap |
| Phase 08 | **PO xác nhận mục tiêu** | Chưa định nghĩa | — |

## 3. Song song và tuần tự

- **Song song được:** WP8c với QA độc lập và G1, nếu làm trên nhánh riêng và không đụng migration. Đặc tả Phase 08 cũng vậy.
- **Tuần tự:** QA → G1 → G2 → WP7 → WP9. Extension 0.4.0 sau G2.
- **Đụng nhau:** WP8c sửa `sidepanel.js` và `service-worker.js`, đúng vùng Codex vừa nghiệm thu (`c4f5fe3`). Khi viết mã phải dùng nhánh riêng; đặc tả thì viết trước được.

## 4. Dự thảo WP8c

**Mục tiêu.** Khi người dùng tự gõ một câu hay ghi chú vào LAC, LAC gợi ý mục có thể lưu. Mọi gợi ý là bản nháp; người dùng nhận, sửa hoặc bỏ.

**Ranh giới giữ nguyên.** Chạy trên máy, không gọi mạng, không AI. Chỉ xử lý chữ người dùng gõ trong LAC, không đọc trang STUDY4. Bản nháp không đồng bộ, không xuất. Không hiện phần trăm.

| Bước | Nội dung | File dự kiến | Kiểm |
|---|---|---|---|
| 1 | Chốt bộ luật và danh sách mẫu tự soạn (cụm động từ, kết hợp từ, lỗi thường gặp) | Tài liệu, `shared/` file mới | Mỗi mẫu có `ruleId`, có ví dụ đúng và sai |
| 2 | Bộ trích thuần, không giao diện | `shared/ruleExtractor.js` (mới) | Unit; đo số gợi ý sai trên bộ câu tổng hợp |
| 3 | Lưu bản nháp vào `knowledgeDrafts` đã có | `service-worker.js`, `storageService.js` | Không vào hàng đợi đồng bộ, file xuất hay chẩn đoán (K9) |
| 4 | Màn duyệt: nhận, sửa, bỏ | `sidepanel.js` hoặc file riêng | Theo UI đã duyệt ở WP-UX V2; axe; 280–600 px |
| 5 | Không gợi ý lại mục đã bỏ | `rejectedSuggestions` đã có | Unit, E2E |
| 6 | Ẩn hoàn toàn khi bật "Ẩn mọi tính năng AI và gợi ý" | — | K13 |
| 7 | Tỷ lệ nhận theo `ruleId`, chỉ trên máy | — | L8 |

Cần từ PO: cho phép bắt đầu; ai soạn và duyệt danh sách mẫu; nơi đặt màn duyệt. Roadmap ước lượng 3 ngày công (±30%). Dự kiến không cần migration, API mới hay đổi schema; nếu phát hiện cần thì dừng và báo.

Rủi ro chính: gợi ý sai làm phiền người học, và giấy phép nếu lấy danh sách từ nguồn ngoài. Vì vậy đề nghị chỉ dùng danh sách tự soạn.

## 5. Phase 08 — câu hỏi cần trả lời trước

Trang mẫu V3.6 "Daily English Digest" có một bài đọc và một video mỗi ngày theo sở thích nghề nghiệp, và ghi rằng bản thật sẽ chọn, xác minh link mỗi ngày. Đây là gợi ý duy nhất về ý định; không coi là đặc tả.

1. Tự động nghĩa là gì: tự tìm bài, tự chọn từ danh sách, hay chỉ nhắc học?
2. Nguồn nào được phép? Chỉ lưu link, hay có tóm tắt?
3. Chạy ở đâu: máy người dùng hay máy chủ có lịch chạy?
4. Có dùng AI không? Nếu có thì thuộc G5.
5. Dữ liệu sở thích nào được dùng, theo đồng ý nào?
6. Ngân sách hằng tháng?
7. Từ vựng trong bài đi vào kho bằng cách nào: Lưu nhanh, hay gợi ý của WP8c?

Suy luận: câu 7 cho thấy làm WP8c trước Phase 08 là hợp lý, vì Phase 08 có thể dùng lại màn duyệt.

## 6. Đề xuất thứ tự

QA độc lập → G1 → G2 → WP7. Song song: đặc tả WP8c, rồi viết mã sau khi Codex báo cáo. Phase 08 chỉ khởi động khi có roadmap và câu trả lời ở §5. Đề xuất này giữ nguyên thứ tự đã duyệt.
