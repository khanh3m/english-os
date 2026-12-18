# Phase 6 — Kiến trúc Personal Knowledge Bank

> Bản thiết kế, **chưa triển khai**. Đã cập nhật theo Phase 6A review của PO (2026-12-17): Q1–Q4 và refinement 1–7 (§10 tóm tắt chỗ xử lý từng điểm).
> Nguyên tắc: **mở rộng** thực thể `knowledge` hiện có (extension ↔ `eos-api` ↔ `eos.knowledge_entries`), không thiết kế lại hệ thống.
> Mọi thay đổi DB là **migration tiến mới** (0011+); không sửa 10 migration đã áp.

## 1. Tổng quan luồng (local-first)

```
[Side panel / Quick Capture / Ôn tập]           [V3.8 Dashboard — CHỈ ĐỌC ở 6B (Q1)]
          │ (ghi IndexedDB trước)                     │ GET
          ▼                                           ▼
  SessionTracker.saveKnowledge  ──outbox lô bền──►  POST /v1/sync/entities/knowledge  ──►  eos.ingest_entities → knowledge_entries
          ▲                                                                               │ change_seq
          └──────────── pull_entities('knowledge') ◄── GET /v1/sync/changes/knowledge ◄───┘
  [Bộ gợi ý theo luật E0] ── chỉ tạo BẢN NHÁP cục bộ (origin=rules, reviewState=draft); bản nháp KHÔNG rời thiết bị (§8)
  Lượt ôn ── sự kiện REVIEW_GRADED (chỉ-thêm) ──► trạng thái SRS = phát lại có thứ tự xác định (§5)
```

## 2. Data model

### 2.1 Nhóm UI và enum lưu trữ (refinement 3)

| # | Nhóm UI (9) | Giá trị `type` lưu trữ (10) | Ghi chú |
|---|---|---|---|
| 1 | Từ vựng (Vocabulary) | `vocabulary`, `paraphrase` | `paraphrase` là enum **cũ** (client ≤ 1.2), giữ nguyên, **không** di chuyển dữ liệu. Hiện trong nhóm Từ vựng với nhãn phụ "Paraphrase"; vẫn tạo mới được (chọn kiểu con "Paraphrase") để client cũ đọc được |
| 2 | Ngữ pháp (Grammar) | `grammar` | |
| 3 | Collocation | `collocation` | |
| 4 | Phrasal verb | `phrasalVerb` | **mới** |
| 5 | Idiom | `idiom` | **mới** |
| 6 | Mẹo TOEIC (TOEIC tip) | `tip` | đổi nhãn UI, giữ enum |
| 7 | Lỗi thường gặp (Common mistake) | `errorPattern` | đổi nhãn UI, giữ enum |
| 8 | Ghi chú cá nhân (Personal note) | `personalNote` | |
| 9 | Nhận xét học tập (Learning insight) | `insight` | **mới**; chỉ người dùng tự viết ở 6B |

Quy tắc: bộ lọc "Từ vựng" khớp cả `vocabulary` và `paraphrase`; thống kê theo nhóm UI cộng hai enum này; xuất CSV ghi **enum gốc** để nhập lại không mất thông tin. Không có thao tác tự đổi `paraphrase` → `vocabulary`.

### 2.2 Client schema 1.3.0 (mở rộng `Knowledge`, tương thích ngược 1.0–1.2)

| Trường | Kiểu | Mới? | Ghi chú |
|---|---|---|---|
| `knowledgeId` | uuid | — | giữ nguyên |
| `type` | enum (10 giá trị §2.1) | **mở rộng** | |
| `title` | string ≤ 200 | — | thuật ngữ chính, ví dụ "take over" |
| `fields` | object ≤ 20 khoá | — | theo loại: `meaning`, `partOfSpeech`, `ipa`, `pattern`, `example`, `wrong`, `right`, `explanation`… Không cho tên khoá nhạy cảm (đã có) |
| `senseKey` | string ≤ 40 | **mới** | phân biệt **nghĩa/từ loại** của cùng một thuật ngữ (refinement 2, §4). Mặc định `''`. Dẫn xuất từ `fields.partOfSpeech` + nhãn nghĩa ngắn do người dùng đặt (tuỳ chọn) |
| `context` | object \| null | **mới** | `{ text ≤ 500, authoredBy: 'user', sourceKind: 'own_sentence' \| 'user_typed' \| 'none' }`. Trên trang STUDY4: **chỉ nhập thủ công** (Q2), không lấy từ vùng chọn, không ghi URL. Không có giá trị `sourceKind` nào cho nội dung STUDY4 tự động |
| `note` | string ≤ 3000 | — | |
| `tags` | string[] ≤ 10 | — | |
| `errorCategory` | string \| null | — | |
| `source` | object | — | `sessionId/testId/resultId/qid/questionNumber/partLabel`: chỉ định danh |
| `origin` | enum | **mở rộng** | `user` \| `rules` (gợi ý theo luật E0, đã được xác nhận) \| `import`. Giá trị `ai` **để dành** cho 6D, chưa chấp nhận ở 6B/6C |
| `reviewState` | enum | **mới** | `confirmed` (mặc định) \| `draft` \| `rejected`. `draft`/`rejected` **chỉ cục bộ** (§8) |
| `provenance` | object \| null | **mới** | Bắt buộc khi `origin ≠ user`. `{ generator: 'rules' \| 'import', generatorVersion, ruleId?, inputHash(sha256), createdAt, signal: 'strong' \| 'weak', editedByUser: bool }`. Không lưu văn bản đầu vào. `signal` **không phải xác suất** (refinement 5, §6.2) |
| `learningStatus` | enum | **mới** | `new` \| `learning` \| `reviewing` \| `mastered` \| `archived` |
| `mastery` | object | — | `level 0–5`, `label`, `reviewCount`, `lastReviewedAt`. Giữ nguyên ngữ nghĩa |
| `srs` | object \| null | **mới (dẫn xuất)** | `{ dueAt, intervalDays, ease, lapses, lastGrade, lastReviewEventId }`, tính từ nhật ký ôn (§5). Không phải nguồn sự thật |
| `normalizedKey` | string | **mới (dẫn xuất)** | khoá chuẩn hoá (§4). Client tính; máy chủ tính lại và dùng giá trị của máy chủ |
| `createdAt/updatedAt/schemaVersion/testData*` | — | — | giữ nguyên |

**Quy tắc:**
- Chỉ bản ghi `reviewState = confirmed` được vào outbox, xuất file và gửi tới bất kỳ đâu ngoài IndexedDB (§8).
- Bản ghi 1.3.0 của client 1.3 luôn mang toàn bộ trường mới; trường không biết giá trị thì để `null`, không bịa giá trị.

### 2.3 Máy chủ — migration tiến `0011_knowledge_bank_v2` (DB 0.3.0) — dự kiến

- `knowledge_entries.type` check: thêm `phrasalVerb`, `idiom`, `insight` (giữ `paraphrase`).
- `origin` check: `('user','rules','import')`.
- Cột mới, đều nullable hoặc có mặc định an toàn:
  - `sense_key text not null default ''`
  - `context jsonb`, `provenance jsonb`
  - `learning_status text not null default 'new'`
  - `normalized_key text` (máy chủ tính bằng `eos.knowledge_normalized_key(type, title)`)
  - `fields_v13_version int` — lần ghi gần nhất bằng client ≥ 1.3 (phục vụ §3.2)
- Không lưu `srs` thành cột nguồn: trạng thái SRS tính từ bảng/sự kiện ôn (§5). Có thể thêm cột cache `srs_due_at` chỉ do máy chủ tính để phục vụ `/due`.
- Sự kiện mới `REVIEW_GRADED` trong `eos.event_types()` (payload: `knowledgeId`, `grade`, `reviewedAt`, `clientSeq`) — chỉ-thêm, idempotent theo `(user_id, event_id)` như mọi sự kiện.
- Ràng buộc: hàm `eos.knowledge_context_error(jsonb)` (độ dài, `authoredBy`, `sourceKind`); `check (origin = 'user' or provenance is not null)`.
- Máy chủ **từ chối** `reviewState` khác `confirmed` (`draft_not_syncable`) — lớp phòng thủ thứ hai cho §8.
- Chặn trùng: thay luật `(type, title_key)` bằng `(type, normalized_key, sense_key)` cho schema ≥ 1.3.0; schema ≤ 1.2 vẫn theo luật cũ (§4).
- `eos.touch_device(...)` (Closeout C8): ghi `extension_version`/`schema_version` của thiết bị khi ingest — dùng cho §3.2.
- View `eos.v_knowledge_progress` (đếm theo `learning_status`/nhóm UI/tuần), `eos.v_knowledge_due` (đến hạn ôn). RLS theo chủ sở hữu.
- Test: nhóm pgTAP mới `070_knowledge_v2`, cập nhật nhóm A/B (catalog), contract mapping, `schema:export`.
- **Không** áp lên cloud khi chưa có kế hoạch + phê duyệt riêng (cửa G1, `REMOTE_MIGRATION_PLAN.md`).

### 2.4 Liên kết phiên học

- `source.sessionId` giữ là liên kết **tuỳ chọn**.
- Quick Capture tự điền khi đang có phiên ACTIVE/vừa kết thúc ≤ 30 phút; người dùng có thể bỏ.
- Session Learning Summary đếm mục theo chỉ mục cục bộ `bySession` (thêm ở IndexedDB v3).

## 3. API contract và tương thích phiên bản

### 3.1 Endpoint

| Endpoint | Thay đổi |
|---|---|
| `POST /v1/sync/entities/knowledge` | Nhận thêm trường 1.3.0. Từ chối có lý do: `draft_not_syncable`, `invalid_context`, `missing_provenance`, `duplicate_knowledge` (đã có) |
| `GET /v1/sync/changes/knowledge` | Trả bản ghi **theo schema của thiết bị gọi** (§3.2) |
| `GET /v1/knowledge` | Trả đủ trường 1.3 (chỉ V3.8 dùng, chỉ đọc) |
| `GET /v1/knowledge/progress` | **mới**, chỉ đọc: tổng hợp theo trạng thái/nhóm UI/tuần |
| `GET /v1/knowledge/due?limit=` | **mới**, chỉ đọc: mục đến hạn (cho V3.8) |
| `POST /v1/ai/extract` | **không làm** ở 6B/6C (Q3). Chỉ là ghi chú thiết kế cho 6D |

**Phiên bản:** `eos-api` 0.2.0. Thêm route và trường, không đổi nghĩa trường cũ. Cập nhật `API_REFERENCE.md` và OpenAPI.

### 3.2 Client cũ (1.2, extension v0.3.1) đọc/sửa/đồng bộ entity schema mới (refinement 1)

**Hiện trạng đã kiểm trong mã (kiểm tĩnh, chưa chạy thử):**

| Điểm | Hành vi hiện tại | Rủi ro với dữ liệu 1.3 |
|---|---|---|
| Kéo về (`cloudSync._applyPulled`) | Lưu nguyên `record` máy chủ trả vào IndexedDB, không lọc khoá | Giữ được trường mới **khi chưa sửa** |
| Sửa (`SessionTracker.saveKnowledge`) | Dựng lại bản ghi **từ form** (knowledgeId, type, title, fields, note, tags, …); từ chối `type` không biết (`invalid_knowledge_type`) | **Mất** context/provenance/learningStatus/senseKey khi sửa; không sửa được mục `phrasalVerb`/`idiom`/`insight` |
| Kiểm lược đồ cục bộ | `Knowledge.additionalProperties = false` | Mục 1.3 kéo về bị báo "✗ không đúng lược đồ" trong "Kiểm tra dữ liệu" |
| Máy chủ nhận (`eos.filter_top_keys`) | Khoá lạ ở minor mới hơn → bỏ vào `_ignored`; ở cùng phiên bản → `unknown_field` | Nếu client 1.3 gửi lên DB 0.2 → **mất** trường mới (vì vậy thứ tự deploy DB → backend → extension) |
| Áp ảnh chụp (`ingest_entities`) | Ghi đè toàn bộ cột từ ảnh chụp | Ảnh chụp của client 1.2 sẽ **xoá** các cột 1.3 |

**Thiết kế bảo toàn (bắt buộc trong WP1/WP4):**
1. **Chiếu theo schema thiết bị khi kéo:** máy chủ biết `schema_version` của thiết bị (C8 `touch_device`). Với thiết bị < 1.3:
   - bản ghi có `type` mới (`phrasalVerb`, `idiom`, `insight`) **không gửi** xuống (client cũ không hiển thị/sửa được); vẫn giữ nguyên trên máy chủ;
   - bản ghi loại cũ được chiếu về **đúng hình dạng 1.2** (bỏ trường 1.3) để không vi phạm lược đồ cục bộ.
2. **Quyền sở hữu cột theo phiên bản khi ghi:** ảnh chụp có `schemaVersion < 1.3.0` chỉ cập nhật các cột của 1.2; các cột 1.3 (`sense_key`, `context`, `provenance`, `learning_status`, `normalized_key`) **giữ nguyên** giá trị hiện có. Không bao giờ ghi `null` đè lên dữ liệu 1.3 từ client cũ.
3. **Chặn trùng nhất quán:** khi client cũ sửa tiêu đề thành trùng `normalized_key` của mục khác, máy chủ trả `duplicate_knowledge` như hiện nay (không gộp).
4. **Client 1.3** giữ "túi trường lạ" (`_unknown`, chỉ cục bộ) khi gặp khoá từ minor mới hơn, và gửi lại nguyên vẹn — chuẩn bị cho 1.4.
5. **Thông báo nâng cấp:** khi máy chủ thấy cùng tài khoản có thiết bị < 1.3 và mục loại mới, `GET /v1/sync/status` trả gợi ý `upgrade_recommended`; side panel 1.2 không hiểu khoá này và bỏ qua (an toàn).

**Ma trận kiểm thử tương thích (contract, dữ liệu tổng hợp):** client 1.2 ↔ DB 0.3/backend 0.2 ↔ client 1.3 trên cùng tài khoản — (a) 1.3 tạo, 1.2 kéo, 1.2 sửa, 1.3 kéo lại → không mất trường; (b) 1.3 tạo loại mới → 1.2 không nhận, không lỗi; (c) 1.2 tạo → 1.3 kéo → có giá trị mặc định đúng; (d) gửi lại cùng lô → `duplicate`, không đổi dữ liệu. Tiêu chí K8 trong Acceptance.

## 4. Chuẩn hoá và phát hiện trùng (refinement 2)

| Bước | Luật (deterministic, không cần AI) |
|---|---|
| N1 | NFC, lowercase, gộp khoảng trắng, bỏ dấu câu cuối (= `knowledge_title_key` hiện tại) |
| N2 | Thống nhất dấu nháy (`’` → `'`), gạch nối (`‐–—` → `-`) |
| N3 | Riêng `vocabulary`/`phrasalVerb`: bỏ tiền tố `to ` ở động từ ("to take over" → "take over"), bỏ mạo từ đầu `a/an/the` với danh từ |
| N4 | Riêng `idiom`/`collocation`: chuẩn hoá placeholder `sb/sth/someone/something` → `sb`/`sth` |

**Ba khái niệm tách bạch:**
- **Trùng thuật ngữ** = cùng `type` + cùng `normalizedKey`. Đây chỉ là dấu hiệu, **không** kết luận trùng mục.
- **Khác nghĩa/từ loại** = cùng thuật ngữ nhưng khác `senseKey` (ví dụ "address" danh từ "địa chỉ" và "address" động từ "giải quyết"; "book" danh từ và "book" động từ "đặt chỗ"). Đây là **hai mục hợp lệ**.
- **Trùng mục** = cùng `type` + `normalizedKey` + `senseKey`. Chỉ trường hợp này bị chặn.

**Hành vi:**

| Trường hợp | Hành vi |
|---|---|
| Trùng mục | Chặn lưu; hiện mục cũ, gợi ý "mở để bổ sung" |
| Trùng thuật ngữ, `senseKey` khác | Cho lưu; hiện danh sách nghĩa đã có để người dùng thấy |
| Trùng thuật ngữ, mục mới chưa có `senseKey` và mục cũ đã có | Hỏi "Đây là nghĩa mới hay cùng nghĩa?" — người dùng chọn; mặc định không chặn |
| Cùng khoá, khác `type` | Cảnh báo nhẹ, cho lưu |
| Gần trùng (client): Levenshtein ≤ 1 với khoá ≥ 5 ký tự, hoặc cùng lemma đơn giản (bỏ `-s/-es/-ed/-ing`) | Chỉ gợi ý "có thể liên quan", không chặn |

**Không tự gộp — bao giờ cũng vậy.** Gộp là thao tác của người dùng: chọn mục giữ lại, xem trước kết quả (`suggestMerge` hiện có), mục kia thành bia mộ. Lemma theo luật có sai số (ví dụ "news" ≠ "new") nên chỉ dùng để gợi ý. Không so khớp "trùng nghĩa" bằng ngữ nghĩa/AI ở 6B.

**Tương thích:** client ≤ 1.2 vẫn chặn theo `(type, title)`; máy chủ áp luật cũ cho schema ≤ 1.2 và luật mới cho 1.3. Hai mục "address (n)" và "address (v)" do client 1.3 tạo **không** gửi xuống client 1.2 nếu gây trùng theo luật cũ — chúng vẫn được gửi (vì `type` cũ) nhưng client 1.2 chỉ hiển thị, và nếu người dùng sửa ở 1.2 thì máy chủ áp luật cũ chỉ với tiêu đề **thay đổi**; tiêu đề không đổi không bị chặn lại. Có test riêng trong ma trận §3.2.

## 5. Ôn tập (SRS local-first) — xử lý xung đột và lệch đồng hồ (refinement 4)

### 5.1 Thuật toán
- Biến thể SM-2 rút gọn, 3 mức tự đánh giá: `again` (interval = 1 ngày, lapses+1, ease −0,2, tối thiểu 1,3), `hard` (interval × 1,2), `good` (interval × ease; khởi đầu 1 → 3 → …).
- Ánh xạ hiển thị: `mastery.level` theo chuỗi `good` (0 → 5); `learningStatus`: `new` → `learning` (ôn lần đầu) → `reviewing` (interval ≥ 7) → `mastered` (interval ≥ 30 và ≥ 2 `good` liên tiếp). Người dùng luôn chỉnh tay được (chỉnh tay là sự kiện riêng, xem 5.2).

### 5.2 Nguồn sự thật: nhật ký ôn chỉ-thêm, **không** dùng LWW
- Mỗi lượt ôn là một sự kiện `REVIEW_GRADED { eventId(uuid), knowledgeId, grade, reviewedAt (đồng hồ client), clientSeq, deviceId }`, đi theo đường sự kiện hiện có (idempotent theo `eventId`).
- Trạng thái `srs` = **phát lại** mọi `REVIEW_GRADED` của mục theo **thứ tự xác định**: khoá sắp xếp `(effectiveAt, deviceId, clientSeq, eventId)`. Hai thiết bị có cùng tập sự kiện luôn ra cùng một kết quả, không phụ thuộc thứ tự nhận.
- Ôn song song trên hai thiết bị → **cả hai lượt đều được tính** (không mất lượt nào), không cần hỏi người dùng. Vì vậy không còn ngoại lệ LWW; ADR-0006 ghi quyết định này.
- Chỉnh tay `learningStatus`/`mastery` là sự kiện `KNOWLEDGE_STATUS_SET` cùng thứ tự phát lại; sự kiện sau thắng theo khoá sắp xếp trên.

### 5.3 Lệch đồng hồ (clock skew)
- `effectiveAt = min(reviewedAt, receivedAt + 5 phút)` với `receivedAt` = thời điểm máy chủ ghi; trên client, sự kiện chưa đồng bộ dùng `reviewedAt` (cục bộ). Sau khi đồng bộ, client dùng `effectiveAt` do máy chủ trả → hội tụ.
- `reviewedAt` lệch tương lai > 5 phút so với máy chủ → kẹp về `receivedAt`, gắn cờ `clock_skew` (chẩn đoán, không lỗi).
- `reviewedAt` quá cũ (> 30 ngày trước `receivedAt`, ví dụ ôn ngoại tuyến lâu): vẫn chấp nhận, vẫn phát lại đúng chỗ theo thời gian.
- Đồng hồ client chạy lùi giữa hai lượt cùng thiết bị: `clientSeq` (tăng đơn điệu cục bộ) giữ thứ tự trong cùng thiết bị.
- `dueAt` tính theo `effectiveAt` của lượt cuối; UI hiện "đến hạn" theo giờ máy cục bộ, sai số do lệch đồng hồ chỉ ảnh hưởng hiển thị.

### 5.4 Timestamp bằng nhau
- Cùng `effectiveAt` → so `deviceId` (chuỗi), rồi `clientSeq`, rồi `eventId` (UUID, so chuỗi). Luôn có thứ tự toàn phần, không ngẫu nhiên.
- Hai sự kiện có **cùng** `eventId` → idempotency hiện có: cùng nội dung → `duplicate`; khác nội dung → `event_conflict` (không ghi đè).

### 5.5 Khác
- Không có thông báo đẩy mặc định. Chỉ hiện "đến hạn" khi người dùng mở side panel hoặc dashboard.
- Xoá mục → các `REVIEW_GRADED` của mục bị loại khỏi phát lại (bia mộ thắng).

## 6. Bộ gợi ý (provider abstraction) và độ tin cậy

### 6.1 Interface
```
interface KnowledgeExtractor {
  id: 'none' | 'rules'            // 6B/6C. 'chrome_builtin' | 'byok_remote' chỉ là ghi chú thiết kế cho sau (Q3)
  available(): Promise<{ ok, reason }>
  extract(input: { text ≤ 4000, lang }, opts): Promise<Draft[]>   // không side-effect, không lưu, không gọi mạng
}
Draft = { type, title, fields, senseKey?, signal: 'strong' | 'weak', ruleId, rationale ≤ 200 }
```
- Đầu vào: **chỉ văn bản người dùng tự gõ/dán vào ô của LAC** (ghi chú riêng, câu tự viết). Không đọc DOM STUDY4, không đọc vùng chọn trên STUDY4 (Q2).
- Mỗi lần gợi ý: cần thao tác chủ động; kết quả vào hàng chờ "Gợi ý chờ duyệt" dạng `draft` cục bộ; giới hạn 20 bản nháp/lần; huỷ được.
- Cài đặt **"Ẩn mọi tính năng AI / gợi ý tự động"** (R14): `extractor = 'none'`, ẩn nút, hàng chờ và nhãn.

### 6.2 Độ tin cậy không phải xác suất (refinement 5)
- E0 không có xác suất. `signal` chỉ có hai mức định tính: `strong` (khớp mẫu đầy đủ, ví dụ cụm có trong từ điển cục bộ) và `weak` (khớp một phần).
- UI hiển thị "Gợi ý chắc hơn / Cần bạn xem kỹ", **không** hiện %, không hiện "độ chính xác".
- Nếu sau này có mô hình trả điểm số: lưu là `modelScore` kèm `calibrated: false`; chỉ được hiển thị như xác suất khi đã hiệu chuẩn trên **dữ liệu chấp nhận/từ chối thật** của người dùng (≥ 200 quyết định, có báo cáo độ tin cậy, PO duyệt). Trước đó chỉ dùng để sắp thứ tự.
- Tỷ lệ chấp nhận (KPI) đo theo `ruleId`, dùng để tắt luật kém, không dùng để khẳng định độ chính xác.

## 7. Ranh giới đồng ý

| Hành động | Đồng ý cần có |
|---|---|
| Lưu và ôn cục bộ | Không cần (dữ liệu của người dùng, trên máy người dùng) |
| Đồng bộ kiến thức (`confirmed`) và sự kiện ôn | `remote_sync_knowledge` (đã có). Sự kiện `REVIEW_GRADED` đi theo đồng ý **kiến thức**, không theo đồng ý hoạt động |
| Gợi ý theo luật E0 (trên máy) | Không cần `ai_processing`; vẫn ghi `provenance` và nhãn "Gợi ý tự động" |
| Gửi văn bản ra ngoài máy cho AI | **Không có ở 6B/6C.** Nếu mở ở 6D: `ai_processing` + xác nhận mỗi lần |
| Tiến độ ẩn danh | Không thu (`optional_analytics` để trống) |

## 8. Bản nháp và mục bị từ chối không rời thiết bị (refinement 7)

| Lối ra | Chặn bằng | Test |
|---|---|---|
| Outbox đồng bộ | `syncPolicy.entityDecision` loại `reviewState ≠ confirmed` | unit |
| Máy chủ (phòng thủ lần 2) | `map_knowledge` từ chối `draft_not_syncable` | pgTAP |
| Xuất JSON/CSV cục bộ | Bộ xuất bỏ `draft`/`rejected` và store `rejectedSuggestions` | unit + E2E (quét file xuất) |
| Bản xuất đám mây | Không có trên máy chủ → không thể có | pgTAP (đếm) |
| Chẩn đoán / báo lỗi (QA-02) | Bộ làm sạch chẩn đoán bỏ store nháp | unit |
| V3.8 | Chỉ đọc API → không thấy | FE |
| Đồng bộ trình duyệt (`chrome.storage.sync`) | Không dùng cho kiến thức | kiểm tĩnh |

- Bản nháp nằm ở store riêng `knowledgeDrafts` (không phải store `knowledge`), nên mọi đường đọc `knowledge` hiện có mặc định **không** thấy bản nháp.
- Gợi ý bị từ chối: chỉ lưu `{ inputHash, normalizedKey, senseKey, ruleId, rejectedAt }` trong `rejectedSuggestions` để không gợi ý lại; không lưu nội dung.
- Xoá dữ liệu cục bộ xoá cả hai store này.

## 9. Ngoại tuyến và phục hồi lỗi

- **Ghi:** luôn vào IndexedDB trước; outbox lô bền đẩy khi có mạng và đồng ý (đã có).
- **Gợi ý:** chạy trên máy, không phụ thuộc mạng.
- **Migration client 1.2 → 1.3 (IndexedDB v3):** thêm index `byStatus`, `byDue`, `bySession`, store `knowledgeDrafts`, `rejectedSuggestions`, `reviewLog`. Bản ghi cũ: `learningStatus = mastery.level ≥ 4 ? 'reviewing' : 'new'`, `reviewState = 'confirmed'`, `senseKey = ''`, `context = null`, `origin` giữ nguyên. Có test nâng cấp (khung migration Phase 3). Khuyến nghị "Xuất JSON" trước khi cập nhật (đã có trong UI).
- **Máy chủ từ chối một mục:** giữ mục cục bộ, đánh dấu lý do, hiện trong "Dữ liệu → Đồng bộ"; không xoá, không thử lại vô hạn (`user_action`).
- **Xoá:** bia mộ như Phase 5; mục đã xoá không hồi sinh khi kéo về.

## 10. Ma trận nhất quán (refinement 6)

Mỗi trường mới phải khớp ở mọi tầng. Ô "—" nghĩa là chủ đích không có.

| Trường (client 1.3) | IndexedDB | Cột / hàm SQL (0011) | Sync payload / pull | `GET /v1/knowledge` | Xuất JSON | Xuất CSV | Nhập JSON | Acceptance |
|---|---|---|---|---|---|---|---|---|
| `type` (10 enum) | `knowledge.type` | check mở rộng | có; chiếu theo schema thiết bị (§3.2) | có | có | enum gốc | kiểm enum | K1, K8 |
| `senseKey` | có | `sense_key` default `''` | có (≥ 1.3) | có | có | cột `sense` | mặc định `''` | K4 |
| `normalizedKey` | dẫn xuất | `normalized_key` (máy chủ tính) | **không gửi** (máy chủ tự tính) | có | không (dẫn xuất) | — | tính lại | K4 |
| `context` | có | `context jsonb` + `knowledge_context_error` | có | có | có | cột `context` | kiểm như máy chủ | K1, K3 |
| `origin` | có | check `user/rules/import` | có | có | có | có | `import` khi nhập file ngoài | K1 |
| `provenance` | có | `provenance jsonb`, check bắt buộc khi `origin ≠ user` | có | có | có | — | kiểm | K1, L8 |
| `reviewState` | `knowledge` chỉ `confirmed`; nháp ở `knowledgeDrafts` | không lưu (máy chủ từ chối ≠ confirmed) | chỉ `confirmed` | — | chỉ `confirmed` | — | từ chối file có `draft` | K9 |
| `learningStatus` | có | `learning_status` | có | có | có | có | mặc định `new` | L1, L2 |
| `srs` | dẫn xuất từ `reviewLog` | `srs_due_at` cache (máy chủ tính) | **không gửi**; gửi `REVIEW_GRADED` | `dueAt` | có (dẫn xuất) + `reviewLog` | `due` | phát lại từ `reviewLog` | L1 |
| `REVIEW_GRADED` | `reviewLog` | `event_types()` thêm | sự kiện (đồng ý kiến thức) | — | có | — | có | L1, L4 |

Kiểm nhất quán tự động trong WP1: mở rộng `scripts/gen-contract-mapping.mjs` để sinh bảng này từ `DATA_SCHEMA.json` + catalog SQL và **thất bại** khi một trường thiếu ở một tầng mà không nằm trong danh sách "chủ đích không có".

## 11. Chiến lược kiểm thử

| Tầng | Kiểm |
|---|---|
| Unit (extension) | Chuẩn hoá N1–N4; trùng mục / khác nghĩa / gần trùng; SRS phát lại (bảng giá trị, hoán vị thứ tự nhận, timestamp bằng nhau, lệch đồng hồ); migration IndexedDB 1.2 → 1.3; bản nháp không vào outbox/xuất; bộ luật E0 cố định đầu ra |
| DOM / E2E (Playwright) | Quick Capture ≤ 3 thao tác (thủ công); hàng chờ gợi ý xác nhận/sửa/từ chối; công tắc ẩn AI; tìm/lọc; ôn 5 phút; xoá + bia mộ; side panel 280–600 px |
| pgTAP | Enum/check mới, từ chối `draft`, provenance bắt buộc, chặn trùng theo `(normalized_key, sense_key)`, quyền sở hữu cột theo schema, chiếu theo schema thiết bị, RLS, view tiến độ |
| Backend | Route mới, `upgrade_recommended`, giới hạn tốc độ |
| Contract | Ma trận §3.2 (client 1.2 ↔ 0.3 ↔ 1.3) + ma trận nhất quán §10 |
| Đa thiết bị / ngoại tuyến | 2 profile Chrome: sửa song song, ôn song song, mất mạng giữa lô (Closeout C5, WP7) |
| Quyền riêng tư | Quét payload/xuất không chứa nội dung STUDY4 hay bản nháp; dữ liệu tổng hợp trong mọi test tự động |

## 12. Tóm tắt xử lý refinement của PO

| # | Refinement | Xử lý tại |
|---|---|---|
| 1 | Client cũ đọc/sửa/đồng bộ entity mới không mất trường | §3.2 |
| 2 | Trùng thuật ngữ vs trùng nghĩa/từ loại; không tự gộp sai | §4, trường `senseKey` |
| 3 | Tương thích `paraphrase`; 9 nhóm UI vs 10 enum | §2.1 |
| 4 | SRS: xung đột, clock skew, timestamp bằng nhau | §5 (nhật ký chỉ-thêm, thứ tự xác định) |
| 5 | Confidence không phải xác suất | §6.2 |
| 6 | Nhất quán data model / SQL / API / export / import / acceptance | §10 + kiểm tự động |
| 7 | Bản nháp và mục bị từ chối không rời thiết bị | §8 |
