# ENGLISH OS Central Database v0.1.0 — Kiến trúc

> Phạm vi Phase 4: **nền tảng** database trung tâm và bộ nhớ học tập. Chạy và kiểm thử **cục bộ**. Chưa có HTTP API, chưa có
> project Supabase production, chưa có đồng bộ thật từ extension. Extension LAC Copilot vẫn ở **v0.2.0, local-only**.

## 1. Tổng quan

```
LAC Copilot v0.2.0 (IndexedDB, local-only)          Phase 5 (chưa làm)                    Phase 4 (bản này)
  SessionTracker → EventQueue → SyncEngine  ──X──►  HTTP backend (xác thực JWT,  ──►  PostgreSQL schema "eos"
  (adapter local-only, không gọi mạng)              gọi hàm eos.*, trả ack SAU commit)     RLS + hàm SECURITY DEFINER
```

- **Database:** PostgreSQL (mục tiêu: Supabase Postgres 17; kiểm thử trên image `supabase/postgres:17.12.0.006`; migration cũng áp được trên PostgreSQL 16 thuần qua shim).
- **Schema:** `eos` — tách khỏi `public`; **không** nằm trong `api.schemas` của `supabase/config.jsonc` → Data API (PostgREST) không mở schema này ở Phase 4.
- **Danh tính:** `auth.users.id` của ENGLISH OS (Supabase Auth). `user_id` của mọi bảng = `auth.uid()` lúc ghi. Không dùng định danh STUDY4.
- **Đường ghi:** chỉ qua hàm `SECURITY DEFINER` (`set search_path = ''`, kiểm `auth.uid()`, thiết bị, đồng ý). `authenticated` chỉ đọc dòng của mình (RLS).
- **Phiên bản:** `eos.db_meta.db_version = 0.1.0` — độc lập với phiên bản extension (0.2.0) và schema client (1.0.0–1.2.0).

## 2. ADR-0001 — Chọn PostgreSQL, tương thích Supabase, tránh khoá chặt nhà cung cấp

**Bối cảnh.** Extension đã có hợp đồng dữ liệu chặt (DATA_SCHEMA 1.2.0) và hợp đồng đồng bộ (`push({batchId, events}) → {acked, rejected[]}`). Cần một
kho trung tâm hỗ trợ: quyền sở hữu theo người dùng, idempotency, giao dịch, ràng buộc chặt, truy vấn thống kê, xoá theo yêu cầu, sao lưu.

**Quyết định.**
1. **PostgreSQL** — giao dịch ACID (ack chỉ sau commit), ràng buộc CHECK/FK/UNIQUE ở mức DB, JSONB có kiểm tra cho payload linh hoạt,
   window function cho hợp khoảng thời gian, RLS gốc, công cụ sao lưu logic chuẩn (`pg_dump`).
2. **Tương thích Supabase** — migration theo thư mục `supabase/migrations/<timestamp>_<name>.sql`, `config.jsonc` do Supabase CLI 3.6.0 tạo,
   dùng các vai trò `anon/authenticated/service_role` và `auth.uid()` mà Supabase cung cấp. **Không** dùng API Supabase nào khác
   (không Storage, Realtime, Edge Functions, Vault) → không có API "bịa".
3. **Tránh khoá chặt** — mọi logic nằm trong SQL chuẩn PostgreSQL ≥ 15 (`on delete set null (col)`, `security_invoker` view là PG15+).
   Phụ thuộc Supabase chỉ gồm: 3 vai trò + `auth.users(id)` + `auth.uid()`. `scripts/supabase-compat-shim.sql` tạo tối thiểu các thứ đó trên
   PostgreSQL thuần — đã kiểm chứng trên PostgreSQL 16.15 (xem DATABASE_TEST_REPORT.md).
4. **Không phụ thuộc extension PostgreSQL nào** (`gen_random_uuid`, `sha256`, `normalize` là hàm lõi). pgTAP chỉ dùng cho test.

**Cục bộ vs production.**

| | Cục bộ (Phase 4) | Production (chưa làm — cần người dùng duyệt) |
|---|---|---|
| Hạ tầng | Docker `supabase/postgres:17.12.0.006`, cổng `127.0.0.1:54322` | Project Supabase (chưa tạo; không tạo khi chưa được duyệt) |
| Migration | `node scripts/db.mjs migrate` (bảng lịch sử tương thích CLI) | `supabase db push` / `supabase migration up` (CLI) |
| Dữ liệu | Chỉ tổng hợp | Dữ liệu thật — chỉ sau khi có đồng ý đồng bộ |
| Bí mật | Mật khẩu mặc định container cục bộ | Khoá service-role chỉ ở backend; **không bao giờ** vào repo/extension |

**Kết nối Phase 5.** Backend (Phase 5) xác thực JWT của Supabase Auth, mở kết nối với vai trò `authenticated` (hoặc chuyển vai trò) và gọi
`eos.ingest_event_batch` / `eos.ingest_entity_snapshots` trong một giao dịch; **chỉ** trả `acked` cho extension **sau** khi giao dịch commit.
Chi tiết: `PHASE5_BACKEND_CONTRACT.md`.

**Hệ quả.** Logic kiểm tra nằm ở DB (an toàn cả khi backend có lỗi), đổi lại hàm SQL dài hơn; mọi thay đổi schema phải qua migration mới.

## 3. Mô hình miền

| Miền | Bảng | Ghi chú |
|---|---|---|
| Danh tính | `profiles`, `devices` | Hồ sơ tối thiểu (không email/SĐT). Thiết bị = bản cài extension, UUID do máy chủ sinh, không serial/MAC/fingerprint. |
| Đồng ý | `consent_records` (+ view `v_consent_current`) | Sổ chỉ-thêm; 5 loại đồng ý tách biệt. |
| Hoạt động học | `learning_sessions`, `learning_session_instances`, `learning_time_intervals`, `learning_events` | Event bất biến; phiên là ảnh chụp đã kiểm tra; khoảng thời gian tuyệt đối UTC. |
| Kết quả | `exam_results` | Nguồn gốc (`origin`), `summary_status`, `fieldStatus`; một resultId STUDY4 = một dòng. |
| Bộ nhớ học tập | `learning_notes`, `review_items`, `knowledge_entries`, `knowledge_tags`, `knowledge_entry_tags` | Chỉ do người dùng tạo. |
| Đồng bộ | `sync_batches`, `sync_receipts` | Biên nhận bền vững, có hạn giữ. |
| Quyền riêng tư | `data_tombstones`, `privacy_requests` | Chặn tái tạo dữ liệu đã xoá; nhật ký yêu cầu (chỉ số lượng). |
| Hệ thống | `db_meta` | Phiên bản DB, dải schema client, giới hạn lô. |

Quyết định gộp/bỏ so với IndexedDB:
- `meta` (IndexedDB) → **không** đưa lên máy chủ (bộ đếm `globalSeq`, trạng thái migration cục bộ là của từng thiết bị).
- `settings` (bản xuất) → **không** đồng bộ ở v0.1.0; tuỳ chọn học tập tối thiểu ở `profiles.learning_preferences` (JSONB ≤ 4 KB, khoá an toàn).
- `Session.instances` → tách thành `learning_session_instances` + `learning_time_intervals` (để hợp khoảng bằng SQL).
- `Knowledge.tags` → chuẩn hoá thành `knowledge_tags` + `knowledge_entry_tags` (giữ thứ tự).
- `Session.resultSummary`, `manualResultSummary` → **không lưu** (bản sao suy ra từ `exam_results`; tránh hai nguồn sự thật).
- `tabId`, `tabIds`, `lastTabId`, `navType` → **không lưu** (định danh tạm của Chrome, vô nghĩa giữa thiết bị).

## 4. Khoá và liên kết

- Mọi khoá chính bắt đầu bằng `user_id` → tính duy nhất **theo chủ sở hữu**; cùng UUID ở hai người dùng không va chạm, không rò rỉ sự tồn tại.
- UUID do client sinh (`eventId`, `sessionId`, `noteId`, `knowledgeId`, `instanceId`) giữ nguyên; `devices.device_id`, `exam_results.result_uid`,
  `knowledge_tags.tag_id`, `privacy_requests.request_id` do máy chủ sinh.
- Định danh STUDY4 (`testId`, `resultId`, `qid`, `partIds`) lưu dạng **chuỗi** số (`^[0-9]{1,15}$`), không ép sang số.
- **Liên kết cứng (FK)** cho quan hệ do máy chủ sở hữu: hồ sơ, thiết bị, instance → phiên, khoảng → instance, thẻ, biên nhận → lô.
- **Liên kết mềm** (không FK) cho tham chiếu chéo do client sinh: event → phiên, kết quả → phiên, ghi chú/câu cần ôn → phiên, kiến thức → nguồn.
  Lý do: dữ liệu offline-first đến lệch thứ tự; event có thể đến trước ảnh chụp phiên và không được phép bị từ chối vì thế.

## 5. Event store

- Giữ đủ trường hợp đồng của Event (xem DATA_CONTRACT_MAPPING.md). `idempotency_key = event_id` (CHECK).
- **Dedupe ở DB:** `primary key (user_id, event_id)` + `insert … on conflict do nothing`. Trùng đồng thời được PostgreSQL tuần tự hoá trên khoá.
- `content_hash` = sha256 của các trường **bất biến** (`eventId, sessionId, sequence, eventType, ts, testId, resultId, pageType, instanceId, payload,
  schemaVersion, selectorVersion`). Cùng eventId + cùng hash → `duplicate` (ack). Khác hash → `event_conflict` (không ghi đè, không retry, không
  trả nội dung đã lưu). `globalSeq`, `source`, `testData`, trường đồng bộ không băm vì có thể đổi hợp lệ khi nhập lại/gắn cờ.
- Lưu cả `client_ts` (đồng hồ client) và `received_at` (đồng hồ máy chủ), `sequence`, `global_seq`, `source`, `device_id`, `schema_version`, `test_data`.
- Lệch thứ tự / đến muộn: luôn nhận; thứ tự trong phiên tái dựng bằng `sequence`; `global_seq` chỉ có nghĩa **trong một thiết bị**.
- Payload: object, ≤ 32 KB, độ sâu ≤ 12, chuỗi ≤ 2000, mảng ≤ 500, ≤ 60 khoá, cấm khoá nhạy cảm ở **mọi** tầng (password, cookie, token, secret,
  csrf, authorization, apikey, credential, answerkey, correctanswer, transcript, explanation, innerHTML/outerHTML, userid, email, phone,
  `__proto__`, constructor, prototype). Event ≤ 64 KB. Lô ≤ 50 mục, ≤ 1 MiB.

## 6. Phiên học và ma trận tái dựng

Phiên là **ảnh chụp** (snapshot) do extension tính, được kiểm tra chặt rồi lưu; không tái dựng hoàn toàn từ event vì extension dùng cả tín hiệu
không lưu thành event (HEARTBEAT, thời gian theo instance).

| Thực thể | Từ event | Từ ảnh chụp | Ghi chú |
|---|---|---|---|
| Thứ tự hành vi trong phiên | ✔ (`sequence`) | — | |
| Trạng thái nộp bài | Một phần (`SUBMIT_*`, `EXAM_SUBMITTED`) | ✔ `status`, `submit` | Mở trang kết quả **không** phải nộp bài |
| Thời gian (ms, khoảng) | ✘ (HEARTBEAT không lưu) | ✔ `time`, instances | |
| Liên kết kết quả | Gợi ý (`RESULT_*`) | ✔ `resultId`, `resultCandidates` | Ứng viên mơ hồ giữ nguyên, không tự xác nhận |
| Ghi chú/kiến thức | Chỉ siêu dữ liệu (id, độ dài) | ✔ bản ghi riêng | Nội dung chỉ đi qua ảnh chụp (cần đồng ý kiến thức) |

Không gộp phiên theo testId/thời gian/tab (mỗi `sessionId` là một dòng). Ràng buộc: một `resultId` chỉ làm bằng chứng hoàn thành cho **một** phiên
EXAM `COMPLETED` (unique partial index).

## 7. Kết quả và nguồn gốc

- `origin`: `submitted | observed | observed_review | user_linked | imported | manual` (giữ nguyên giá trị của extension).
- `summary_status`: `not_collected | collected | manual`; `fieldStatus` từng trường: `verified | derived | missing | unverified | manual | not_collected | undefined`.
- Giá trị chưa biết = `null` — không bao giờ thay bằng 0. Ba độ chính xác tách riêng (`study4ReportedAccuracy`, `attemptedAccuracy`, `overallAccuracy`).
- `scaledScore/listeningScore/readingScore` phải `null` (`scaled_score_not_allowed`) — không suy ra điểm TOEIC, không áp thang TOEIC cho IELTS.
- Một resultId STUDY4 = một dòng (`unique (user_id, source_namespace, external_result_id)`), chống đếm trùng.
- Nhập tay: extension luôn gắn với resultId đã thấy (`origin = manual`, `summaryStatus = manual`). Bản nhập tay **không** có resultId dùng
  `source_namespace = 'manual'`, `external_result_id = null`, khoá `result_uid` do máy chủ sinh — không bịa resultId (CHECK).

## 8. Bộ nhớ học tập (kiến thức)

- 7 loại: vocabulary, grammar, collocation, paraphrase, tip, errorPattern, personalNote. `origin` chỉ `'user'`.
- `title_key` (cột sinh) = chuẩn hoá giống `SessionTracker.knowledgeKey` (chữ thường, NFC, gộp khoảng trắng, bỏ dấu câu cuối).
- Trùng: với bản ghi schema ≥ 1.2.0, cùng loại + `title_key` của mục khác → `duplicate_knowledge` (khoá advisory theo giao dịch tránh đua).
  Dữ liệu < 1.2.0 được nhận (lịch sử có thể đã trùng) và hiển thị trong `v_knowledge_duplicates` — không tự gộp, không xoá.
- Không embedding, không AI credits, không lặp lại ngắt quãng, không sinh kiến thức tự động, không lưu đề/đáp án/transcript/lời giải.

## 9. Thời gian học

- Nguồn: `learning_time_intervals` (visible = đo trực tiếp, focus = **ước tính**), UTC `timestamptz`.
- **Hợp khoảng** (gaps-and-islands) theo người dùng × loại × ngày địa phương → không cộng dồn giữa tab/cửa sổ/thiết bị/phiên chồng lấn.
  View công bố cả tổng thô và phần chồng lấn (`visible_overlap_ms`).
- **Nửa đêm:** khoảng được cắt theo ranh giới ngày của múi giờ hồ sơ (`profiles.timezone`, IANA, mặc định `Asia/Ho_Chi_Minh`).
- **Đổi múi giờ:** view luôn dùng múi giờ **hiện tại** → lịch sử được tính lại theo múi giờ mới; dữ liệu gốc UTC không thay đổi, không mất.
  (Phase sau có thể lưu lịch sử múi giờ nếu cần giữ cách chia ngày cũ.)
- **Đầy đủ:** phiên/instance không có khoảng thời gian (schema 1.0.0, trang không có heartbeat) **không** được quy vào ngày nào và được báo
  `incomplete` trong `v_time_completeness` thay vì coi là 0. Khoảng xấp xỉ (`intervalsApproximate`) → `approximate`.
- Dữ liệu test (`test_data = true`) bị loại khỏi mọi view.

| View | Chỉ số | Tử số / mẫu số / bao gồm |
|---|---|---|
| `v_learning_time_daily` | visible/focus hợp khoảng theo ngày | ms hợp các khoảng của phiên không phải test, cắt theo ngày địa phương |
| `v_learning_time_weekly/monthly` | tổng theo tuần (ISO, thứ Hai)/tháng | tổng các ngày (ngày không giao nhau → cộng đúng) |
| `v_time_completeness` | độ đầy đủ theo phiên | instances có/không có khoảng |
| `v_completed_exam_sessions` | bài đã nộp | phiên EXAM `COMPLETED`, không test |
| `v_practice_accuracy` | độ chính xác theo kết quả | attempted = correct/(correct+wrong); overall = correct/total; null nếu thiếu |
| `v_practice_accuracy_summary` | độ chính xác gộp | Σcorrect/Σtotal trên kết quả đủ dữ liệu; công bố số kết quả bị loại |
| `v_review_activity_daily` | câu cần ôn tạo/hoàn thành theo ngày | theo `client_created_at` / `client_updated_at` khi `done` |
| `v_knowledge_added_daily` | kiến thức thêm theo ngày × loại | theo `client_created_at` |
| `v_error_category_frequency` | tần suất loại lỗi do người dùng gán | review items có `error_category`; share = phần trăm trong người dùng |

Không có đánh giá điểm yếu bằng AI.

## 10. Đồng bộ (nền tảng)

SyncEngine giữ nguyên. Hàm `eos.ingest_event_batch(device, batchId, events)` tương ứng `push({batchId, events})`:
1. `auth.uid()` → thiết bị hoạt động của người đó → đồng ý `remote_sync_activity` → thế hệ dữ liệu khớp → 1–50 mục, ≤ 1 MiB.
2. `sync_batches` (khoá `(user_id, batch_id)`, `request_hash`): cùng batchId + cùng nội dung → trả biên nhận đã lưu (`replayed: true`);
   khác nội dung → `eos:batch_id_conflict`. Đồng thời: lần thứ hai chờ khoá rồi phát lại.
3. Từng mục trong subtransaction → `accepted | duplicate | rejected(reason, retryable)`; một mục hỏng không làm hỏng lô.
4. Biên nhận ghi trong **cùng** giao dịch → nếu giao dịch không commit, không có ack nào tồn tại (đã kiểm thử).
5. Biên nhận giữ 30 ngày (`expires_at`), dọn bằng `eos.purge_expired_sync_batches()` (chỉ `service_role`). Không dựa vào bộ nhớ tiến trình.

## 11. Chiến lược xung đột theo thực thể

| Thực thể | Chiến lược |
|---|---|
| Event | Bất biến. Trùng = duplicate; khác nội dung = `event_conflict`. Ngoại lệ một chiều: `test_data` false → true. |
| Session | Ảnh chụp có `revision`. Không có bản → chèn (rev 1). `baseRevision` = hiện tại → cập nhật (rev+1); khác → `revision_conflict` + `currentRevision`. Không có `baseRevision`: nội dung giống → `unchanged`; cùng thiết bị & `updatedAt` mới hơn → cập nhật; cùng thiết bị & cũ hơn/bằng → `stale_snapshot`; thiết bị khác → `revision_required`. Không hạ `COMPLETED` (`status_regression`). Ảnh chụp thay toàn bộ instances/khoảng. |
| Result, Note, ReviewItem, Knowledge | Cùng quy tắc revision như Session. `test_data` không bao giờ bị bỏ cờ. |
| Thẻ kiến thức | Thay theo danh sách của bản kiến thức được chấp nhận; nhãn chuẩn hoá không phân biệt hoa thường. |
| Consent | Chỉ-thêm; bản mới nhất (effective_at, record_seq) quyết định. |

Đồng hồ client **không bao giờ** một mình quyết định thắng thua giữa hai thiết bị. **Chưa giải quyết (Phase 5):** gộp tự động khi hai thiết bị sửa cùng
ghi chú/kiến thức — hiện trả `revision_required`/`revision_conflict` để client tải bản hiện tại, cho người dùng chọn/gộp, rồi gửi kèm `baseRevision`.

## 12. Quyền riêng tư, xoá, bia mộ

- Xoá dữ liệu cục bộ của extension **không** gọi xoá trên máy chủ; xoá trên máy chủ **không** tự xoá/khôi phục cục bộ.
- `eos.delete_my_records(type, keys)`: xoá thật (kể cả event của phiên), ghi bia mộ → retry/thiết bị cũ không tái tạo (`deleted_on_server`).
- `eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`: xoá mọi dữ liệu học tập, tăng `data_generation` → thiết bị cũ nhận
  `eos:resync_required` cho tới khi `eos.acknowledge_data_generation(device)`.
- `eos.revoke_device`, `eos.delete_my_account_data('DELETE_MY_ACCOUNT')` (cascade toàn bộ eos; danh tính auth do backend Phase 5 xoá qua Auth Admin API).
- **Xoá ↔ đồng bộ đồng thời (0015, G1-F-01; quyết định PO Q1: bia mộ thắng).** Khoá advisory theo giao dịch
  `hashtextextended('eos:user_data:' || uid, 0)`: mọi lô nạp (`eos.begin_sync_batch` — sự kiện, ảnh chụp thực thể, nhật ký ôn) lấy khoá
  **chia sẻ** ở câu lệnh đầu; `delete_my_records`, `delete_my_knowledge_by_filter`, `delete_all_my_learning_data`, `delete_my_account_data`
  lấy khoá **độc quyền** ngay đầu. Nạp commit trước → lệnh xoá thấy và xoá luôn; xoá commit trước → lô bị từ chối `deleted_on_server` /
  `resync_required`. `apply_snapshot` kiểm lại bia mộ sau khi khoá dòng. Thứ tự khoá: [khoá loại lô] → `user_data` → thiết bị → thực thể
  → khoá chặn trùng nhật ký ôn (không chu trình). Chỉ hỗ trợ READ COMMITTED; mức khác → `eos:isolation_unsupported` (`0A000`). Hết
  `lock_timeout` khi chờ → `55P03`, rollback toàn bộ (backend 0.2: 503, thử lại).
- Ba hàm xoá gọi `eos.ensure_profile(uid)` trước khi ghi `privacy_requests` (0015, G1-F-02) — người dùng hợp lệ chưa có hồ sơ không còn gặp `23503`.
- Quyền riêng tư được ưu tiên hơn tính bất biến của event. Bản sao lưu cũ có thể còn dữ liệu đã xoá cho tới hết hạn giữ (BACKUP_RECOVERY_GUIDE.md).

## 13. Bảo mật

Xem `DATABASE_SECURITY_REPORT.md` và `RLS_POLICY_MATRIX.md`.
