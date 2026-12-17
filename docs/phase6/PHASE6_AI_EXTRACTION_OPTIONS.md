# Phase 6 — Phương án AI Knowledge Extraction

> Discovery, **không** đăng ký dịch vụ hay gọi API AI nào. Thông tin về nhà cung cấp lấy từ hiểu biết chung tại thời điểm viết.
> Giá, gói miễn phí, điều khoản dữ liệu và độ sẵn có **phải được xác minh lại** ngay trước khi triển khai; tài liệu này không nêu con số giá cụ thể để tránh sai lệch.

## 1. Ràng buộc nền

- **C1.** Không tự động sao chép câu hỏi, đáp án, transcript, lời giải hay nội dung độc quyền của STUDY4. Extension hiện chỉ lưu **định danh** (`qid`, `testId`…). Phase 6 giữ nguyên nguyên tắc này.
- **C2.** Không suy ra từ vựng, ngữ pháp hay điểm yếu từ metadata phiên (PRD §6).
- **C3.** Ưu tiên miễn phí hoặc chi phí thấp. Không đăng ký dịch vụ trả phí. Không đưa khoá bí mật vào extension hay trình duyệt (CLAUDE.md).
- **C4.** Đầu ra AI luôn là **bản nháp** chờ người dùng xác nhận (Architecture §2.1).

## 2. Ba phương án theo yêu cầu

| | **P1 — Người dùng chủ động lưu** | **P2 — AI phân tích nội dung người dùng cung cấp** | **P3 — AI tổng hợp từ nguồn được phép** |
|---|---|---|---|
| Mô tả | Quick Capture, form theo loại, gợi ý trường bằng luật (không AI) | Người dùng dán đoạn văn, câu tự viết hoặc ghi chú → AI đề xuất các mục (từ, cụm, ngữ pháp, lỗi sai) | AI tóm tắt **chính kho kiến thức và ghi chú đã xác nhận** của người dùng thành "Learning insight", nhóm chủ đề, câu ví dụ mới |
| Đầu vào | Người dùng gõ hoặc bôi đen cụm ngắn | Văn bản người dùng dán hoặc tự viết (≤ 4000 ký tự) | Dữ liệu của chính người dùng đã `confirmed` |
| Chi phí vận hành | **0** | 0 (nếu chạy trên máy) → có phí (nếu dùng API từ xa) | Như P2 |
| Độ chính xác | Cao nhất (do người dùng viết) | Trung bình–khá; phụ thuộc mô hình. Cần bước duyệt | Khá; rủi ro "bịa" insight → bắt buộc nhãn AI và nguồn trích về các mục gốc |
| Mở rộng | Tốt (không phụ thuộc dịch vụ) | Phụ thuộc hạn mức provider | Như P2; tác vụ theo lô, ít thường xuyên |
| Quyền riêng tư | Tốt nhất (cục bộ, đồng bộ theo đồng ý) | Tốt nếu chạy trên máy; nếu gửi ra ngoài cần `ai_processing` + xác nhận mỗi lần | Như P2. Dữ liệu là kho cá nhân, nhạy cảm hơn |
| UX | Cần thao tác; phải rất nhanh | "Dán → nhận gợi ý → duyệt" | Thụ động, giá trị cao khi kho đủ lớn (≥ 50 mục) |
| Rủi ro STUDY4 | Thấp (giới hạn cụm ≤ 6 từ, Q2) | Người dùng có thể dán nội dung STUDY4 → cảnh báo, không chặn kỹ thuật được hoàn toàn. Không có chức năng "gửi trang STUDY4 cho AI" | Thấp |

## 3. Các cách hiện thực "AI" có chi phí thấp

| Mã | Cách | Chi phí | Ghi chú cần xác minh |
|---|---|---|---|
| **E0 `rules`** | Bộ trích theo luật trên máy: tách token, so mẫu phrasal verb, collocation hay idiom phổ biến bằng **danh sách nhỏ do dự án tự soạn hoặc có giấy phép mở**; nhận diện mẫu lỗi ("despite of", "discuss about"…) | 0 | Phải kiểm giấy phép nếu dùng danh sách bên ngoài (ví dụ WordNet hay Wiktionary có điều kiện riêng). Độ phủ hạn chế, nhưng dự đoán được và kiểm thử được |
| **E1 `chrome_builtin`** | API AI tích hợp trong Chrome (Prompt/Summarizer API với mô hình chạy trên máy) | 0, chạy cục bộ, dữ liệu không rời máy | Độ sẵn có tuỳ phiên bản Chrome, phần cứng (bộ nhớ, GPU, dung lượng tải mô hình) và ngôn ngữ hỗ trợ; đầu ra tiếng Việt có thể hạn chế; trạng thái API (thử nghiệm hay ổn định) với extension **phải xác minh** trên máy người dùng. Thiết kế theo kiểu "nếu có thì dùng" |
| **E2 `byok_remote`** | Người dùng tự mang API key của nhà cung cấp LLM. Gọi **qua backend** (không lưu key trong extension), hoặc key giữ phía máy chủ trong Vault | Người dùng chịu phí theo token, hoặc gói miễn phí của nhà cung cấp | Một số gói miễn phí có điều khoản cho phép dùng dữ liệu để cải thiện mô hình → **xung đột quyền riêng tư**, phải đọc điều khoản. Cần quyết định PO + phê duyệt chi phí. **Không triển khai trong 6B** |
| E3 | Mô hình mã nguồn mở tự host | Hạ tầng có GPU → có phí | Edge Functions không có GPU. **Loại** ở giai đoạn này |

## 4. Đánh giá và khuyến nghị

Chấm 1–5, càng cao càng tốt. Trọng số theo ưu tiên của dự án: riêng tư và chi phí trước.

| Tiêu chí (trọng số) | P1 + E0 | P2 + E1 | P2 + E2 | P3 + E1 |
|---|---|---|---|---|
| Chi phí (25%) | 5 | 5 | 2 | 5 |
| Riêng tư (25%) | 5 | 5 | 3 | 5 |
| Độ chính xác (20%) | 5 (người dùng viết) | 3 | 4 | 3 |
| Khả năng mở rộng (15%) | 5 | 3 (phụ thuộc máy) | 3 | 3 |
| Trải nghiệm (15%) | 3 | 4 | 4 | 4 |
| **Điểm** | **4,70** | **4,15** | **3,10** | **4,15** |

**Khuyến nghị theo giai đoạn:**
1. **6B:** P1 + E0. Quick Capture, form thông minh, chuẩn hoá và chặn trùng, gợi ý trường bằng luật. Giá trị ngay, chi phí 0, không rủi ro dữ liệu.
2. **6C (có điều kiện):** P2 + E1.
   - Chạy spike kỹ thuật 1–2 ngày trên máy người dùng để xác minh Chrome built-in AI có sẵn và chất lượng tiếng Anh → tiếng Việt.
   - Đạt ngưỡng (tỷ lệ chấp nhận ≥ 60% trên bộ mẫu do người dùng tự viết) mới bật.
3. **6D (sau khi PO duyệt chi phí và điều khoản):** P2/P3 + E2 qua backend. Đồng ý `ai_processing` riêng và xác nhận mỗi lần.

## 5. Thiết kế `POST /v1/ai/extract` (để dành cho 6D, chưa làm)

- **Yêu cầu:** JWT; `ai_processing = granted`; header `X-EOS-AI-Confirm: 1` cho mỗi lần; body `{ text ≤ 4000, lang: 'en', purpose: 'extract' | 'insight' }`.
- **Máy chủ:**
  - không lưu `text`, chỉ ghi `inputHash`;
  - giới hạn tốc độ riêng (scope `ai`);
  - hạn mức ngày theo người dùng.
- **Trả về:** `drafts[]` + `provenance`. Không ghi vào `knowledge_entries`; client lưu thành bản nháp cục bộ.
- **Lỗi:**
  - `ai_unavailable` → retry backoff;
  - `ai_quota` → báo người dùng;
  - `consent_required`.

## 6. Kiểm soát chất lượng đầu ra AI

1. **Kiểm cấu trúc:** loại hợp lệ, `title` ≤ 200, `fields` qua bộ lọc khoá nhạy cảm; bỏ đề xuất rỗng.
2. **Neo vào đầu vào:** với P2, `title` phải xuất hiện, hoặc có lemma xuất hiện, trong văn bản người dùng đưa vào. Không neo được → hạ `confidence` và gắn nhãn "AI suy luận".
3. **Chặn trùng:** chạy chuẩn hoá N1–N4. Mục đã có thì đề xuất "cập nhật mục cũ" thay vì tạo mới.
4. **Đề xuất bị từ chối:** ghi `normalizedKey + inputHash` cục bộ để không gợi ý lại.
5. **P3 insight:** bắt buộc liệt kê `knowledgeId` nguồn. Không có nguồn → không hiển thị.
