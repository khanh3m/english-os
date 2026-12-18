# Phase 6A — Audit hiện trạng (Current State Audit)

> Cập nhật 2026-12-17: PO chấp nhận định hướng Phase 6A; quyết định Q1–Q4 ghi ở PRD §8. Audit này phản ánh checkpoint `f145047` và không đổi nội dung phân loại.

> Phạm vi: Discovery/Audit. Không thay đổi mã, cloud hay dữ liệu.
> Mốc kiểm tra: nhánh `feature/phase6a-discovery`, tạo từ checkpoint Phase 5B `f145047` (2026-12-17).
> Nguồn: đọc mã và schema trong repo, cùng các báo cáo `docs/phase5/*` và `PHASE5B_CLOUD_INTEGRATION_REPORT.md`.
> Không chạy lại test nào trên cloud. Số test lấy theo CLAUDE.md tại checkpoint.

## 1. Thang phân loại

| Mức | Ý nghĩa |
|---|---|
| **A — Hoạt động thực tế** | Đã chạy với người dùng hoặc dịch vụ thật, có bằng chứng trong báo cáo nghiệm thu: STUDY4 thật, hoặc cloud dev `english-os-dev` |
| **B — Đã triển khai, chưa nghiệm thu đủ** | Có mã và test tự động (fixture, mock, stack cục bộ), nhưng chưa kiểm đầu-cuối thật, hoặc mới kiểm một phần |
| **C — Có cấu trúc dữ liệu, chưa có chức năng** | Có bảng, trường hoặc enum nhưng chưa có luồng người dùng |
| **D — Chưa triển khai** | Chỉ có trong prototype V3.6 (dữ liệu mẫu) hoặc chưa có gì |

## 2. Bảng phân loại theo chức năng

### 2.1 Knowledge Bank

| Chức năng | Mức | Bằng chứng / ghi chú |
|---|---|---|
| Kho kiến thức cục bộ trong extension | **B** | Store IndexedDB `knowledge`, `SessionTracker.saveKnowledge/deleteKnowledge`, tab "Kho kiến thức" ở side panel. Có unit, DOM và E2E test. Chưa có bằng chứng người dùng dùng thật trên STUDY4 |
| Các loại kiến thức | **B** | 7 loại: `vocabulary`, `grammar`, `collocation`, `paraphrase`, `tip`, `errorPattern`, `personalNote` (`DATA_SCHEMA.json` 1.2.0) |
| Mức độ thành thạo | **B** | `mastery.level` 0–5, nhãn "Mới gặp → Vững vàng", `reviewCount`, `lastReviewedAt`. Người dùng tự chọn mức; **chưa có thuật toán ôn** |
| Nguồn gốc / liên kết phiên | **B** | `source.{sessionId,testId,resultId,qid,questionNumber,partLabel}`. Chỉ có định danh, không chứa nội dung câu hỏi |
| `origin` | **C** | Enum chỉ có `user`. Không có khái niệm nội dung do AI tạo |
| Chặn trùng | **B** | Client: `knowledgeKey(type,title)`. Máy chủ: `title_key` (lower + NFC + gộp khoảng trắng + bỏ dấu câu cuối) theo `(user, type)` cho schema ≥ 1.2.0 → `duplicate_knowledge`. Chưa có trùng gần đúng hay trùng khác loại |
| Tag | **B** | Client: `tags[]` ≤ 10. Máy chủ: `knowledge_tags` + `knowledge_entry_tags` |
| Đồng bộ kiến thức lên cloud | **A (một phần)** | Phase 5B S1–S9 dùng dữ liệu tổng hợp trên `english-os-dev` (§15–16). Đồng ý `remote_sync_knowledge` riêng. E7–E9 (STUDY4 thật) có **0** dòng kiến thức lên máy chủ |
| Tìm kiếm / lọc trong side panel | **B** | `knowledgeMatches` lọc theo loại và từ khoá, chạy trên client |
| Kho kiến thức trên V3.7 (máy chủ) | **A (đọc)** | Mục "Kho kiến thức (máy chủ)" trong "Lịch sử học" gọi `GET /v1/knowledge?limit=50`, **chỉ đọc**. S8 trên Windows thật hiện trạng thái rỗng đúng |
| Trang "Kho tri thức" / "Vocabulary Bank" của V3.6 | **D** | Prototype dữ liệu mẫu (`words`, `simple.grammar`…), lưu `localStorage`, đã ghi nhãn mẫu trong V3.7 |

### 2.2 Learning Notes và Review Items

| Chức năng | Mức | Ghi chú |
|---|---|---|
| Ghi chú theo phiên/câu (`Note`) | **B** | `scope`, `qid`, `questionNumber`, `text` ≤ 2000. Người dùng tự viết |
| Câu cần ôn (`ReviewItem`) | **B** | `status` todo/done, `errorCategory`, `sources`. Phát hiện từ trang review STUDY4 (`reviewDetector`), chỉ lưu định danh câu, **không** lưu nội dung câu hỏi |
| Đồng bộ note/review_item | **A (một phần)** | Cùng luồng với knowledge (S1–S9 tổng hợp) |
| Lịch ôn / nhắc ôn | **D** | Chưa có |

### 2.3 Session Tracking và Exam Results

| Chức năng | Mức | Ghi chú |
|---|---|---|
| Theo dõi phiên EXAM/REVIEW/VISIT trên STUDY4 | **A** | E7 (Phase 5B §17) chạy trên STUDY4 thật, 1 bài luyện do Computer Use thao tác. Trước đó là Phase 3 fixture |
| Thời gian học (khoảng hiển thị/hoạt động) | **A (một phần)** | Có số liệu E7. Unknown giữ `null` |
| Kết quả bài thi (`resultParser`) | **A (một phần)** | E7: 1 kết quả. Không lưu điểm quy đổi chưa xác minh |
| Thống kê theo tag/câu (`tagStats`, `questionStatuses`) | **B** | Có trong schema. Độ phủ trên STUDY4 thật chưa đánh giá rộng |
| Suy ra điểm yếu từ metadata | **D — và không nên làm** | Metadata (thời gian, đúng/sai theo câu) **không đủ** để suy ra từ vựng hay ngữ pháp cụ thể (xem PRD §6) |

### 2.4 Cloud Sync, Consent, Backend, DB

| Chức năng | Mức | Ghi chú |
|---|---|---|
| Backend `eos-api` (28 route, 27 private, JWT ES256 qua JWKS) | **A** | Deploy trên dev; smoke 5/5 chạy lại lúc 16:07 UTC 2026-12-17; deep health → DB ok |
| Auth Email OTP (6 số, SMTP Gmail) | **A** | Nhận OTP thật; đăng nhập extension và V3.7 |
| Đồng bộ lô bền, idempotency, xung đột không LWW, bia mộ | **A (tổng hợp)** + **B** | S1–S9 tổng hợp trên cloud. Trùng lặp ở phía cloud **chưa kiểm trực tiếp** (Closeout C6) |
| Hai đồng ý riêng (`remote_sync_activity`, `remote_sync_knowledge`) | **A** | E9: thu hồi → không có lô mới. Hiện cả hai đang **tắt** |
| Loại đồng ý `ai_processing`, `optional_analytics` | **C** | Có trong check constraint `consent_records.consent_type`, chưa có luồng nào dùng |
| Xoá dữ liệu máy chủ (EOS10, delete-all) | **A (tổng hợp)** | S9 trên cloud |
| Đa thiết bị, phục hồi ngoại tuyến | **B** | Có test cục bộ; chưa nghiệm thu đầy đủ trên cloud (Closeout C5) |
| Analytics daily/weekly/monthly/overview | **A (đọc)** | V3.7 gọi được; dữ liệu thật mới rất ít |
| DB `eos` v0.2.0: 20 bảng, 14 view, 88 hàm, RLS mọi bảng | **A** | Áp trên cloud, verify 12/12 |

### 2.5 Dashboard V3.7 Connected

| Trang | Mức | Ghi chú |
|---|---|---|
| Tài khoản & đồng bộ, Lịch sử học (máy chủ), thẻ "Hôm nay" | **A** | Dữ liệu thật qua API (S8) |
| Kho tri thức, Ôn tập thông minh (AI Training Center), Daily Digest, Tiến độ, AI Coach, STUDY4 Copilot (mô phỏng) | **D** | Prototype V3.6, dữ liệu mẫu. Ghi rõ "chưa kết nối mô hình AI" |
| Design system V3.6 (shell, card, LAC mascot, animation) | **A (đã duyệt)** | Baseline được bảo vệ (SHA-256 `6f6f8724…ae89`). V3.7 = V3.6 + `frontend/src/*` qua `build-v37.mjs` |

### 2.6 AI

| Chức năng | Mức | Ghi chú |
|---|---|---|
| Bất kỳ lời gọi mô hình AI nào | **D** | Không có provider, key hay endpoint. "AI Coach" và "AI đề xuất" trong V3.6 là mô phỏng |

## 3. Thành phần nên tái sử dụng (ưu tiên)

1. **Thực thể `knowledge` đầu-cuối**: IndexedDB store, `saveKnowledge`, sự kiện `KNOWLEDGE_SAVED/DELETED`, outbox lô bền, `POST /v1/sync/entities/knowledge`, `pull_entities('knowledge')`, bảng `eos.knowledge_entries`, chặn trùng `title_key`. → **Mở rộng**, không tạo thực thể mới.
2. **Mô hình xung đột không LWW + `revision/baseRevision`** cho chỉnh sửa trên nhiều thiết bị.
3. **Sổ đồng ý chỉ-thêm** + loại `ai_processing` đã có sẵn → dùng làm ranh giới cho AI.
4. **Quy ước "unknown = null"**, kiểm tra trường nhạy cảm (`SafeValue`, tên khoá cấm) trong `fields`.
5. **Design system V3.6** + quy trình dựng V3.7 từ `frontend/src` → trang mới dựng theo cùng cơ chế, ra file **V3.8** (không sửa baseline).
6. **Prototype V3.6** (Vocabulary Bank, AI Training Center): dùng làm mẫu UX đã duyệt; chỉ thay nguồn dữ liệu mẫu bằng dữ liệu thật.

## 4. Khoảng trống chính so với mục tiêu Phase 6

| # | Khoảng trống | Tác động |
|---|---|---|
| G1 | Thiếu loại `phrasalVerb`, `idiom`, `learningInsight`. "TOEIC tips" và "common mistakes" đang nằm trong `tip` và `errorPattern` | Phải mở rộng enum (migration tiến + schema 1.3.0) |
| G2 | `origin` chỉ có `user`; không có trạng thái duyệt, độ tin cậy hay provenance của AI | Bắt buộc trước khi có AI |
| G3 | Không có trạng thái học hay lịch ôn (SRS); `mastery` do người dùng tự đặt | Cần cho Knowledge Progress |
| G4 | Không có ngữ cảnh (câu ví dụ của chính người dùng) tách khỏi `fields` | Thiết kế trường `context` có kiểm soát |
| G5 | Không có Quick Capture (nút, phím tắt) | UX chính của Phase 6. Theo Q2: chỉ nhập thủ công, không lấy từ vùng chọn STUDY4 |
| G6 | V3.7 chỉ **đọc** kiến thức trên máy chủ; web không có đường ghi | Cần quyết định web là thiết bị đồng bộ hay chỉ xem |
| G7 | Chưa có Session Learning Summary | Chỉ dựng từ dữ liệu có thật (đếm, thời gian, mục do người dùng lưu) |
| G8 | Chưa có AI | Xem `PHASE6_AI_EXTRACTION_OPTIONS.md` |
