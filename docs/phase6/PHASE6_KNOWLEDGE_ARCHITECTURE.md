# Phase 6 — Kiến trúc Personal Knowledge Bank

> Bản thiết kế, **chưa triển khai**.
> Nguyên tắc: **mở rộng** thực thể `knowledge` hiện có (extension ↔ `eos-api` ↔ `eos.knowledge_entries`), không thiết kế lại hệ thống.
> Mọi thay đổi DB là **migration tiến mới** (0011+); không sửa 10 migration đã áp.

## 1. Tổng quan luồng (local-first)

```
[Side panel / Quick Capture / Ôn tập]           [V3.8 Dashboard]
          │ (ghi IndexedDB trước)                     │ (đọc qua API; ghi = quyết định Q1)
          ▼                                           ▼
  SessionTracker.saveKnowledge  ──outbox lô bền──►  POST /v1/sync/entities/knowledge  ──►  eos.ingest_entities → knowledge_entries
          ▲                                                                               │ change_seq
          └──────────── pull_entities('knowledge') ◄── GET /v1/sync/changes/knowledge ◄───┘
  [AI Provider Adapter] ── chỉ tạo BẢN NHÁP cục bộ (origin=ai, reviewState=draft); không đồng bộ bản nháp
```

## 2. Data model

### 2.1 Client schema 1.3.0 (mở rộng `Knowledge`, tương thích ngược 1.0–1.2)

| Trường | Kiểu | Mới? | Ghi chú |
|---|---|---|---|
| `knowledgeId` | uuid | — | giữ nguyên |
| `type` | enum | **mở rộng** | `vocabulary, grammar, collocation, phrasalVerb, idiom, tip, errorPattern, personalNote, insight`. Nhãn UI: `tip` = "TOEIC tip", `errorPattern` = "Common mistake". Giữ `paraphrase` để tương thích; UI gộp vào Collocation/Vocabulary |
| `title` | string ≤ 200 | — | thuật ngữ chính, ví dụ "take over" |
| `fields` | object ≤ 20 khoá | — | theo loại: `meaning`, `partOfSpeech`, `ipa`, `pattern`, `example`, `wrong`, `right`, `explanation`… Không cho dùng tên khoá nhạy cảm (đã có) |
| `context` | object \| null | **mới** | `{ text ≤ 500, authoredBy: 'user' \| 'ai', sourceKind: 'own_sentence' \| 'user_pasted' \| 'none', url?: https ≤ 300 }`. **Không** cho `sourceKind` là nội dung STUDY4 tự động |
| `note` | string ≤ 3000 | — | |
| `tags` | string[] ≤ 10 | — | |
| `errorCategory` | string \| null | — | |
| `source` | object | — | `sessionId/testId/resultId/qid/questionNumber/partLabel`: chỉ định danh |
| `origin` | enum | **mở rộng** | `user` \| `ai` \| `import` |
| `reviewState` | enum | **mới** | `confirmed` (mặc định với `user`/`import`) \| `draft` (AI, chỉ cục bộ) \| `rejected` (chỉ cục bộ, dùng để không gợi ý lại) |
| `provenance` | object \| null | **mới** | Chỉ khi `origin ≠ user`. `{ provider, model, promptVersion, inputHash(sha256), createdAt, confidence 0–1, editedByUser: bool }`. Không lưu nội dung đầu vào |
| `learningStatus` | enum | **mới** | `new` \| `learning` \| `reviewing` \| `mastered` \| `archived` |
| `mastery` | object | — | `level 0–5`, `label`, `reviewCount`, `lastReviewedAt`. Giữ nguyên ngữ nghĩa |
| `srs` | object \| null | **mới** | `{ dueAt, intervalDays, ease, lapses, lastGrade: 'again'\|'hard'\|'good' }` (§5) |
| `normalizedKey` | string | **mới (dẫn xuất)** | Khoá chuẩn hoá (§4). Tính trên client, máy chủ tính lại để đối chiếu |
| `createdAt/updatedAt/schemaVersion/testData*` | — | — | giữ nguyên |

**Quy tắc:**
- Bản ghi `reviewState ∈ {draft, rejected}` **không bao giờ** vào outbox đồng bộ.
- Chỉ bản ghi `confirmed` được đồng bộ.

### 2.2 Máy chủ — migration tiến `0011_knowledge_bank_v2` (DB 0.3.0) — dự kiến

- `knowledge_entries.type` check: thêm `phrasalVerb`, `idiom`, `insight`.
- `origin` check: `('user','ai','import')`.
- Cột mới, đều nullable hoặc có mặc định an toàn:
  - `context jsonb`, `provenance jsonb`
  - `learning_status text default 'new'`
  - `srs_due_at timestamptz`, `srs_interval_days numeric`, `srs_ease numeric`, `srs_lapses int`
  - `normalized_key text generated`
- Ràng buộc: hàm `eos.knowledge_context_error(jsonb)` (độ dài, `authoredBy`, `sourceKind`, url https). Thêm `check (origin = 'user' or provenance is not null)`.
- Máy chủ **từ chối** `review_state` khác `confirmed`, vì bản nháp không được lên cloud.
- Chặn trùng: giữ luật `title_key` cho schema ≥ 1.2.0, thêm `normalized_key` cho schema ≥ 1.3.0 (§4).
- View `eos.v_knowledge_progress` (đếm theo `learning_status`/type/tuần), `eos.v_knowledge_due` (đến hạn ôn). RLS theo chủ sở hữu.
- Test: nhóm pgTAP mới `070_knowledge_v2`, cập nhật nhóm A/B (catalog), contract mapping, `schema:export`.
- **Không** áp lên cloud khi chưa có kế hoạch + phê duyệt riêng (theo `REMOTE_MIGRATION_PLAN.md`).

### 2.3 Liên kết phiên học

- `source.sessionId` giữ là liên kết **tuỳ chọn**.
- Quick Capture tự điền khi đang có phiên ACTIVE/vừa kết thúc ≤ 30 phút; người dùng có thể bỏ.
- Session Learning Summary dùng view hoặc chỉ mục `byGroupSession` cục bộ (đã có `byType`) để đếm mục theo phiên.

## 3. API contract (thay đổi tối thiểu)

| Endpoint | Thay đổi |
|---|---|
| `POST /v1/sync/entities/knowledge` | Nhận thêm trường 1.3.0. Từ chối có lý do: `draft_not_syncable`, `invalid_context`, `missing_provenance`, `duplicate_knowledge` (đã có) |
| `GET /v1/sync/changes/knowledge`, `GET /v1/knowledge` | Trả thêm trường mới. Client 1.2 bỏ qua trường lạ (đã có cơ chế `_ignored`) |
| `GET /v1/knowledge/progress` | **mới**, chỉ đọc: tổng hợp theo trạng thái/loại/tuần (từ `v_knowledge_progress`) |
| `GET /v1/knowledge/due?limit=` | **mới**, chỉ đọc: mục đến hạn (cho V3.8). Tính lịch vẫn ở client |
| `POST /v1/ai/extract` | **chỉ thiết kế, chưa làm**. Xem `PHASE6_AI_EXTRACTION_OPTIONS.md` §5; yêu cầu đồng ý `ai_processing` |

**Phiên bản:**
- `eos-api` 0.2.0. Thêm route và trường, không đổi nghĩa trường cũ.
- Cập nhật `API_REFERENCE.md` và OpenAPI (`npm run openapi`).

## 4. Chuẩn hoá và phát hiện trùng

| Bước | Luật (deterministic, không cần AI) |
|---|---|
| N1 | NFC, lowercase, gộp khoảng trắng, bỏ dấu câu cuối (= `knowledge_title_key` hiện tại) |
| N2 | Thống nhất dấu nháy (`’` → `'`), gạch nối (`‐–—` → `-`) |
| N3 | Riêng `vocabulary`/`phrasalVerb`: bỏ tiền tố `to ` ở động từ ("to take over" → "take over"), bỏ mạo từ đầu `a/an/the` với danh từ |
| N4 | Riêng `idiom`/`collocation`: chuẩn hoá placeholder `sb/sth/someone/something` → `sb`/`sth` |

**Mức trùng:**
- **trùng chắc chắn**: cùng loại + cùng `normalizedKey` → chặn, gợi ý mở mục cũ.
- **trùng khác loại**: cùng khoá, khác loại → cảnh báo, cho lưu.
- **gần trùng** (chỉ trên client): khoảng cách Levenshtein ≤ 1 với khoá ≥ 5 ký tự, hoặc cùng lemma đơn giản (bỏ `-s/-es/-ed/-ing` theo luật). Chỉ gợi ý, không chặn.

Lemma đơn giản có sai số: hiển thị "có thể trùng", không tự gộp. **Không** tự gộp hai mục; gộp là thao tác của người dùng, giữ mục cũ, mục kia thành bia mộ.

## 5. Ôn tập (SRS local-first)

- Thuật toán: biến thể SM-2 rút gọn, 3 mức tự đánh giá:
  - `again`: interval = 1 ngày, lapses+1, ease −0.2 (min 1.3)
  - `hard`: interval × 1.2
  - `good`: interval × ease (khởi đầu 1 → 3 → …)
- Tính hoàn toàn trên client.
- Ánh xạ mức thành thạo (hiển thị, không ép người dùng):
  - `mastery.level` cập nhật theo chuỗi `good` (0 → 5);
  - `learningStatus`: `new` → `learning` (ôn lần đầu) → `reviewing` (interval ≥ 7) → `mastered` (interval ≥ 30 và ≥ 2 `good` liên tiếp).
  - Người dùng luôn chỉnh tay được.
- **Xung đột đa thiết bị:**
  - `srs` dùng luật "lần ôn mới nhất theo `lastReviewedAt` thắng" **cho riêng nhóm trường srs** (sự kiện ôn có thời điểm rõ). Đây là ngoại lệ có chủ đích của nguyên tắc không-LWW. Ghi thành ADR-0006.
  - Các trường nội dung vẫn theo mô hình xung đột hiện có.
- Không có thông báo đẩy mặc định. Chỉ hiện "đến hạn" khi người dùng mở side panel hoặc dashboard.

## 6. AI provider abstraction (thiết kế)

```
interface KnowledgeExtractor {
  id: 'none' | 'rules' | 'chrome_builtin' | 'byok_remote'
  available(): Promise<{ ok, reason }>
  extract(input: { text ≤ 4000, lang, hints }, opts): Promise<Draft[]>   // không side-effect, không lưu
}
Draft = { type, title, fields, context?, confidence, rationale ≤ 200 }
```

- **Mặc định:** `rules`. Đây là bộ tách cụm theo từ điển cục bộ nhỏ và mẫu regex, **không gọi mạng** (xem AI_OPTIONS §3).
- Mỗi lần trích:
  - yêu cầu thao tác chủ động của người dùng;
  - kiểm `ai_processing` (nếu provider gửi dữ liệu ra ngoài);
  - ghi `provenance`;
  - kết quả vào hàng chờ **AI Extraction Review** dưới dạng `draft` cục bộ.
- Giới hạn: `text ≤ 4000` ký tự/lần, tối đa 20 bản nháp/lần.
- Huỷ được giữa chừng; lỗi provider không làm mất văn bản người dùng đã nhập.

## 7. Ranh giới đồng ý

| Hành động | Đồng ý cần có |
|---|---|
| Lưu và ôn cục bộ | Không cần (dữ liệu của người dùng, trên máy người dùng) |
| Đồng bộ kiến thức (`confirmed`) | `remote_sync_knowledge` (đã có) |
| Gửi văn bản tới AI **ra ngoài máy** | `ai_processing` (đã có trong enum) + xác nhận mỗi lần |
| AI chạy hoàn toàn trên máy (`rules`, `chrome_builtin`) | Không cần `ai_processing`; vẫn ghi `provenance` và hiển thị nhãn AI |
| Tiến độ ẩn danh | Không thu (`optional_analytics` để trống) |

## 8. Ngoại tuyến và phục hồi lỗi

- **Ghi:** luôn vào IndexedDB trước; outbox lô bền đẩy khi có mạng và đồng ý (đã có).
- **AI:** provider không sẵn sàng → nút "Gợi ý bằng AI" ẩn hoặc báo rõ; Quick Capture thủ công vẫn chạy.
- **Migration client 1.2 → 1.3:**
  - nâng cấp IndexedDB v3 thêm index `byStatus`, `byDue`, `bySession`;
  - bản ghi cũ: `learningStatus = mastery.level ≥ 4 ? 'reviewing' : 'new'`, `reviewState = 'confirmed'`, `srs = null`.
  - Có test nâng cấp (khung migration đã có từ Phase 3).
- **Máy chủ từ chối một mục:**
  - giữ mục cục bộ, đánh dấu lý do, hiện trong "Dữ liệu → Đồng bộ";
  - không xoá, không thử lại vô hạn (lớp retry `user_action` đã có).
- **Xoá:** bia mộ như Phase 5. Mục đã xoá không hồi sinh khi kéo về; bản nháp AI bị từ chối thì lưu `inputHash + normalizedKey` để không gợi ý lại.

## 9. Chiến lược kiểm thử

| Tầng | Kiểm |
|---|---|
| Unit (extension) | Chuẩn hoá N1–N4, trùng chắc/khác loại/gần trùng; SRS (bảng giá trị); migration IndexedDB 1.2 → 1.3; bản nháp không vào outbox; provider `rules` cố định đầu ra |
| DOM / E2E (Playwright) | Quick Capture ≤ 3 thao tác; AI Review xác nhận/sửa/từ chối; tìm/lọc; ôn 5 phút; xoá + bia mộ; thanh side panel 280–600 px |
| pgTAP | Enum/check mới, từ chối `draft`, provenance bắt buộc với `origin ≠ user`, RLS, view tiến độ, trùng theo `normalized_key` |
| Backend | Route mới, tương thích client 1.2 (bỏ qua trường lạ), giới hạn tốc độ |
| Contract | Client 1.0–1.3 ↔ DB 0.3.0 (nhóm I hiện có) |
| Đa thiết bị / ngoại tuyến | Kịch bản 2 profile Chrome, sửa song song, ôn song song, mất mạng giữa lô (bù lỗ Closeout C5) |
| Quyền riêng tư | Quét payload không chứa nội dung STUDY4; `context.sourceKind` hợp lệ; dữ liệu tổng hợp trong mọi test tự động |
