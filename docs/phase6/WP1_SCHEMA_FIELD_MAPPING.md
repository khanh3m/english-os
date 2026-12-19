# WP1 — Ma trận ánh xạ trường: Knowledge 1.2 → 1.3, nhật ký ôn, IndexedDB v3, DB 0.3.0

Nguồn sự thật gồm:
- `lac-copilot/DATA_SCHEMA.json` (1.3.0; sinh từ `tools/build-schema.js`);
- `lac-copilot/extension/src/shared/knowledgeModel.js`, `reviewLog.js`;
- migration `central-db/supabase/migrations/20261218000100_knowledge_bank_v2.sql`.

Bảng ánh xạ chi tiết cho mọi định nghĩa (gồm kiểu cột DB, nullable, default) được **sinh tự động** tại `central-db/docs/DATA_CONTRACT_MAPPING.md` (`node scripts/gen-contract-mapping.mjs`; 10 định nghĩa, 198 trường). Tài liệu này tóm tắt phần thay đổi ở WP1.

**Ký hiệu**

- **Ghi theo client:** cột nào được ghi khi máy chủ nhận ảnh chụp, tuỳ theo `schemaVersion` của bản ghi client gửi.
- **Chiếu 1.2:** những gì client ≤ 0.3.1 nhận về khi gọi `pull_entities` hoặc `get_entity` bản cũ.

## 1. Knowledge — trường của 1.2 (không đổi ý nghĩa)

| Trường client | Cột DB | Ghi theo client < 1.3 | Ghi theo client ≥ 1.3 | Chiếu 1.2 | Ghi chú 1.3 |
|---|---|---|---|---|---|
| `knowledgeId` | `knowledge_id` | ✔ | ✔ | ✔ | |
| `type` | `type` | ✔ (chỉ 7 loại) | ✔ (10 loại) | loại mới **bị ẩn** | `insight` không vào ôn tập |
| `title` | `title` (+ `title_key`, `normalized_key` sinh) | ✔ | ✔ | ✔ | Chặn trùng (xem §4) |
| `fields` | `fields` | ✔ | ✔ | ✔ | Khoá chuẩn 1.3: `meaning`, `pattern`/`usage`, `tipText`, `wrong`/`right`, `text`. `explanation` **bị cấm** |
| `note`, `tags`, `errorCategory`, `source.*`, `mastery.*`, `testData*`, `createdAt`, `updatedAt` | như 1.2 | ✔ | ✔ | ✔ | |
| `origin` | `origin` | **không ghi** (insert mặc định `user`) | ✔ `user` \| `rules` \| `import`; bất biến | luôn `'user'` | `'ai'` để dành cho 6D |
| `schemaVersion` | `schema_version` | ✔, trừ khi bản lưu ≥ 1.3 (giữ bản lưu) | ✔ | bản lưu ≥ 1.3 → `'1.2.0'` | |

## 2. Knowledge — trường mới của 1.3

| Trường client | Kiểu / giới hạn | Cột DB | Client < 1.3 | Chiếu 1.2 | Quy tắc |
|---|---|---|---|---|---|
| `senseKey` | chuỗi ≤ 40, đã chuẩn hoá (NFC, chữ thường, gộp khoảng trắng); `''` = chưa phân nghĩa | `sense_key text not null default ''` | không ghi | không có | Chưa chuẩn hoá → `sense_key_not_normalized` (máy chủ không tự sửa khoá) |
| `context` | `null` \| `{text ≤ 500, authoredBy:'user', sourceKind: own_sentence\|user_typed\|none}` | `context jsonb` (CHECK) | không ghi | không có | Chỉ câu người dùng tự soạn. Không có loại nguồn cho STUDY4; khoá lạ (vd. `url`) → `invalid_context` |
| `provenance` | `null` \| `{generator = origin, generatorVersion, ruleId?, inputHash? (sha256), createdAt, signal? strong\|weak, editedByUser}` | `provenance jsonb` (CHECK với `origin`) | không ghi | không có | Bắt buộc khi origin ≠ user. Không lưu văn bản đầu vào. Bất biến trừ `editedByUser` (chỉ đổi false → true) |
| `reviewState` | chỉ `'confirmed'` | — (không lưu) | — | không có | `draft`/`rejected` → `draft_not_syncable`. Bản nháp chỉ ở store `knowledgeDrafts` / `rejectedSuggestions` |
| `learningStatus` | `new\|learning\|reviewing\|mastered\|archived` | `learning_status text not null default 'new'` | không ghi | không có | Dẫn xuất từ nhật ký ôn. "Chờ bổ sung" **không** lưu (xem §5) |
| `srs` | object dẫn xuất | — | — | — | Client không gửi (`toWire` bỏ; gửi kèm → `unknown_field`). Máy chủ tính bằng `eos.srs_replay` |
| `normalizedKey` | chuỗi dẫn xuất | `normalized_key` (cột sinh) | — | — | Client không gửi; máy chủ tự sinh |

**Điền mặc định khi nâng cấp dữ liệu cũ** (`KnowledgeModel.upgrade` ở client và 0011 ở DB cho cùng kết quả):

| Trường | Giá trị mặc định |
|---|---|
| `senseKey` | `''` |
| `context` | `null` |
| `provenance` | `null` |
| `reviewState` | `'confirmed'` |
| `learningStatus` | `'reviewing'` nếu `mastery.level ≥ 4`, ngược lại `'new'` |
| `srs` | `null` |
| `normalizedKey` | tính bằng N1–N4 |

Hàm `upgrade` idempotent: chạy lại không đổi gì.

## 3. Nhật ký ôn — `ReviewEntry` (mới)

| Trường client | Cột `eos.knowledge_review_log` | Quy tắc |
|---|---|---|
| `reviewId` | `review_id` (PK cùng `user_id`) | Trùng → `duplicate`; khác nội dung (kể cả khác `testData`, WP1.1 F-07) → `review_conflict` |
| `knowledgeId` | `knowledge_id` (FK, xoá cascade) | Mục có bia mộ → `deleted_on_server`; chưa có trên máy chủ → `knowledge_not_found` (thử lại được) |
| `kind`, `grade`, `status` | `kind`, `grade`, `status` | `graded` cần `grade`, không có `status`. `status_set` không có `grade`; `status = null` = bỏ đặt tay |
| `reviewedAt` | `reviewed_at` | Ép tăng đơn điệu trong một bản cài |
| `installId`, `clientSeq` | `install_id`, `client_seq` | Dùng để sắp thứ tự toàn phần |
| `effectiveAt`, `clockSkew` | `effective_at`, `clock_skew` | **Máy chủ gán**; giá trị client gửi bị bỏ qua |
| `schemaVersion`, `testData` | `schema_version` (≥ 1.3.0), `test_data` | `testData` nằm trong `content_hash` (WP1.1 F-07). `testData = true` trên mục học thật → `test_data_mismatch` (không thử lại). Lượt test không bao giờ vào SRS của mục thật |
| `createdAt` | — | Kiểm kiểu, không lưu (`received_at` do máy chủ ghi) |

Bảng không có trường nào chứa nội dung câu hỏi, đáp án hay transcript.

**Bất biến (WP1.1 F-01).** Trigger `trg_review_log_append_only` (SECURITY DEFINER, `search_path = ''`) chặn mọi UPDATE — kể cả
`service_role` và chủ DB. Ngoại lệ duy nhất: hành động RI `ON DELETE SET NULL (source_device_id)` khi thiết bị nguồn bị xoá, chỉ khi
đồng thời (1) `pg_trigger_depth() > 1`, (2) chỉ `source_device_id` đổi từ giá trị sang NULL, (3) mọi cột khác giữ nguyên, (4) thiết bị đó
đã không còn trong `eos.devices`. Nhờ vậy xoá thiết bị / xoá tài khoản / xoá `auth.users` chạy được mà nội dung nhật ký không đổi.

**SRS (WP1.1 F-02).** `intervalDays ≤ 3650` (`KnowledgeLimits.maxIntervalDays` = `db_meta.srs_max_interval_days`), tính bằng `bigint`
trước khi kẹp. Thời điểm ngoài [2000-01-01, 2100-01-01] (ms) → `eos:invalid_review_time` (SQL) / bị loại (JS `entryError`).

## 4. Khoá chuẩn hoá và chặn trùng

| Khoá | Định nghĩa | Nơi tính |
|---|---|---|
| N1 | NFC, chữ thường, gộp khoảng trắng, bỏ dấu câu cuối (= `knowledge_title_key` cũ) | `KM.baseKey` / `eos.knowledge_base_key` |
| N2 | Thống nhất nháy ‘’‚‛ʼ`´ → `'`, “”„‟ → `"`, gạch ‐‑‒–—―− → `-` | như trên |
| N3 | `vocabulary`/`phrasalVerb` bỏ "to " đầu; `vocabulary` bỏ a/an/the đầu (chỉ khi còn nội dung) | `KM.normalizeKey` / `eos.knowledge_normalized_key` |
| N4 | `idiom`/`collocation`: someone/somebody/smb → sb; something/smth → sth | như trên |

Quy tắc chặn trùng, **chỉ áp dụng khi tạo mới hoặc khi khoá thay đổi**. Sửa một mục mà không đổi khoá luôn được phép, kể cả khi dữ liệu cũ đã trùng.

| Schema của bản ghi | Khoá trùng |
|---|---|
| ≥ 1.3 | `(type, normalized_key, sense_key)` |
| 1.2.x | `(type, title_key)` (luật cũ) |
| < 1.2 | không chặn (dữ liệu lịch sử; hiển thị qua `v_knowledge_duplicates`) |

**Không** tự gộp hay xoá mục nào. Gộp thủ công thuộc WP2.

## 5. "Chờ bổ sung" (dẫn xuất, không lưu)

Hàm `KM.reviewReadiness` và `eos.knowledge_review_readiness` trả một trong 4 giá trị:
- `archived`: ưu tiên cao nhất;
- `not_reviewable`: loại `insight`;
- `incomplete`: tương ứng nhãn "Chờ bổ sung";
- `ready`.

Mục được coi là `incomplete` khi tiêu đề trống, hoặc thiếu ít nhất một khoá bắt buộc theo loại. Mỗi loại chấp nhận khoá chuẩn 1.3 hoặc khoá cũ của form ≤ 0.3.1, nên dữ liệu hiện có không phải đổi tên khoá:

| Loại | Khoá chuẩn 1.3 | Khoá cũ chấp nhận |
|---|---|---|
| vocabulary / collocation / phrasalVerb / idiom | `meaning` | `meaningVi` |
| paraphrase | `meaning` | `meaningVi`, `paraphrase` |
| grammar | `pattern`, `usage` | `rule` |
| tip | `tipText` | `content` |
| errorPattern | `wrong` **và** `right` | `description` / `remedy` |
| personalNote | `text` | `content` |

Chỉ mục `ready` mới ôn được. `appendReview` từ chối mục chưa đủ với lý do `knowledge_incomplete` hoặc `not_reviewable`.

## 6. IndexedDB v2 → v3 (extension 0.4.0)

| Store | Thay đổi |
|---|---|
| `knowledge` | Thêm index `byStatus` (`learningStatus`), `bySession` (`source.sessionId`), `byDue` (`srs.dueAt`), `byNormalized` (`normalizedKey`). Bản ghi được nâng 1.3 bởi migration dữ liệu `0002-knowledge-v13-backfill` (theo lô, chạy tiếp được, idempotent) |
| `knowledgeDrafts` (mới) | Bản nháp. **Không** xuất, **không** đồng bộ, **không** có trong chẩn đoán. Bị xoá khi "Xoá dữ liệu cục bộ" |
| `rejectedSuggestions` (mới) | Gợi ý bị từ chối (chỉ băm và khoá, để không gợi ý lại). Quy tắc như `knowledgeDrafts` |
| `reviewLog` (mới) | Nhật ký ôn chỉ-thêm, index `byKnowledge`. Có trong file xuất. Đồng bộ thuộc WP4 |
| `meta` key `reviewLog` | Con trỏ của bản cài: `{installId, lastReviewedAt, lastSeq}` |
| Store khác | Không đổi. Nâng cấp chỉ **thêm** index còn thiếu |

## 7. Hàm DB mới hoặc thay đổi chữ ký

| Hàm | Dùng cho |
|---|---|
| `pull_entities(type, after, limit)` | **Phép chiếu 1.2** (backend 0.1). Con trỏ vẫn tiến qua dòng bị ẩn |
| `pull_entities(type, after, limit, client_schema)` | Hình dạng 1.3 khi `client_schema ≥ 1.3`; thêm `knowledgeShape` |
| `get_entity(type, key)` / `get_entity(type, key, client_schema)` | Như trên. Client cũ hỏi mục loại mới → `null` |
| `sync_status(device)` | Thêm `capabilities {knowledgeSchema, reviewLog, knowledgePull}`, `recommendedExtensionVersion` và `upgradeRecommended`. WP1.1 F-09: `upgradeRecommended` = có `db_meta.extension_recommended_version` (semver, mặc định `''`) **và** `devices.extension_version` thấp hơn bản đó |
| `touch_device(device, extVersion, schemaVersion)` | C8: thiết bị báo phiên bản đang chạy |
| `ingest_review_log(device, batch, entries)` | Nhận nhật ký ôn |
| `knowledge_srs_replay(knowledge_id)`, `srs_replay(entries)` | SRS chuẩn phía máy chủ. WP1.1: phát lại bỏ lượt `test_data` khi mục cha là mục thật; kẹp 3650; kiểm thời điểm |
| `ingest_entity_snapshots(…, 'knowledge', …)` | WP1.1 F-06: lấy `pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:'‖uid, 0))` ở đầu lô → giới hạn 20 000 mục/người dùng an toàn khi nhiều thiết bị đẩy đồng thời |
| `v_knowledge_progress` | WP1.1 F-07: chỉ đếm mục `test_data = false` |
| `export_my_data()`, `export_sections()`, `export_manifest()` | Có `knowledgeReviewLog` / `knowledge_review_log` |
