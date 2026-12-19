# DATA CONTRACT MAPPING — LAC Copilot (schema client 1.0.x–1.2.x) → ENGLISH OS Central Database v0.1.0

Nguồn hợp đồng: `lac-copilot/DATA_SCHEMA.json` (1.2.0, strict) và `BACKEND_INTEGRATION_CONTRACT.md`.
Bảng chi tiết ở cuối được **sinh tự động** (`node scripts/gen-contract-mapping.mjs`) từ DATA_SCHEMA.json + catalog DB thật; script dừng
lỗi nếu có trường client chưa được ánh xạ → mọi trường đều được tính đến.

## 1. Quy ước

| Cột | Ý nghĩa |
|---|---|
| Kiểm tra | Ràng buộc của DATA_SCHEMA; DB áp lại cùng ràng buộc (hàm `eos.map_*` + CHECK). DB không tin kiểm tra phía client. |
| Đích DB | `bảng.cột` trong schema `eos`; `—` = không lưu. |
| Phân loại riêng tư | **SYS** hệ thống/định danh do client sinh · **ACT** dữ liệu hoạt động học · **CNT** nội dung người dùng tự viết · **REF** định danh nội dung STUDY4 (đề/kết quả/câu, chuỗi số, **không** phải định danh tài khoản) · **CLI** trạng thái cục bộ của client · **EPH** định danh tạm của trình duyệt |
| Xử lý | **stored** lưu · **derived** suy ra được từ dữ liệu khác nên không lưu bản sao · **excluded** cố ý không lưu |
| Nguồn gốc (provenance) | Mọi dòng lưu `schema_version` của bản ghi, `source_device_id`/`device_id` (máy chủ gán), `server_created_at/received_at` (đồng hồ máy chủ), `revision`. Kết quả có thêm `origin`, `summary_status`, `fieldStatus`. |

`user_id` **không** có trong hợp đồng client và **không bao giờ** được đọc từ payload: luôn là `auth.uid()`. Trường `userId`/`user_id` do
client gửi → `unknown_field` (schema đã biết) hoặc `sensitive_field` (khoá chứa "userid").

## 2. Tương thích phiên bản schema client

| Phiên bản bản ghi | Phân loại (`eos.classify_schema_version`) | Hành vi |
|---|---|---|
| 1.0.x (v0.1.0) | known | Nhận. Trường thiếu ở 1.0.0 được điền mặc định an toàn (`schema_version` → 1.0.0 khi vắng; `client_updated_at` → createdAt/firstSeenAt; mảng → rỗng; `has_intervals = false` → báo `incomplete` thay vì 0). Đã kiểm thử với fixture `legacy-v0.1.0-export.json`. |
| 1.1.x (v0.1.1) | known | Nhận (resultCandidates, intervals). Kiểm thử với `sample-import-39997781.json`. |
| 1.2.x (v0.2.0) | known | Nhận (compat, knowledge title/origin/dedupe). Kiểm thử với bản xuất sinh bằng chính mã extension. |
| 1.3+ (1.x tương lai) | future_minor | Trường **đã biết** được kiểm tra như cũ. Trường **lạ, không nhạy cảm, tên an toàn** bị **bỏ qua** (không lưu) và tên được trả về trong `ignoredFields` của biên nhận. Trường lạ có tên nhạy cảm → `sensitive_field` (từ chối). Không nới lỏng kiểm tra trường đã biết. |
| Mọi bản đã biết có trường lạ | known | `unknown_field` (từ chối) — giữ tính chặt của schema 1.1.0+. |
| 2.x+ | incompatible_major | `incompatible_schema_major` (từ chối, không retry). |
| Sai định dạng | invalid | `invalid_schema_version`. |

Không bao giờ âm thầm lưu trường lạ: trường bị bỏ qua chỉ xuất hiện dưới dạng **tên** trong biên nhận, không có giá trị.

## 3. Trường nhạy cảm bị cấm (mọi tầng lồng nhau)

`password, passwd, cookie, token, secret, csrf, xsrf, authorization, apikey, api_key, credential, answerkey, correctanswer, transcript,
explanation, innerhtml, outerhtml, userid, email, phone, __proto__, constructor, prototype` (không phân biệt hoa thường, khớp chuỗi con) —
cùng danh sách với `DATA_SCHEMA.json`. Áp dụng cho payload event, `fields` của kiến thức, object con của phiên/kết quả, `learning_preferences`,
`scope` của đồng ý. Nội dung câu hỏi, lựa chọn, đáp án, transcript, lời giải, HTML trang, phím gõ không có trường nào trong hợp đồng; khoá mang
các tên đó bị từ chối.

## 4. Ma trận tái dựng (event → thực thể)

Xem `DATABASE_ARCHITECTURE.md` §6. Tóm tắt: event đủ để tái dựng **thứ tự hành vi**; phiên, thời gian, liên kết kết quả lấy từ **ảnh chụp** đã kiểm tra.

## 5. Ánh xạ từng trường

<!-- GENERATED:FIELDS -->

### Event (28 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `eventId` | string | có | pattern | `learning_events.event_id` | uuid | không |  | SYS | stored | khoá (user_id, event_id) |
| `sessionId` | string | có | pattern | `learning_events.session_id` | uuid | không |  | SYS | stored | liên kết mềm |
| `sequence` | integer | có | 1…1000000000 | `learning_events.sequence` | int4 | không |  | ACT | stored |  |
| `globalSeq` | integer | có | 1…1000000000000 | `learning_events.global_seq` | int8 | không |  | CLI | stored | chỉ có nghĩa trong một thiết bị; không băm |
| `importedGlobalSeq` | integer \| null | không | 0…1000000000000 | `learning_events.imported_global_seq` | int8 | có |  | CLI | stored |  |
| `schemaVersion` | string | có | `^1\.\d{1,3}\.\d{1,3}$` | `learning_events.schema_version` | text | không |  | SYS | stored |  |
| `selectorVersion` | string | có | ≤80 ký tự | `learning_events.selector_version` | text | không |  | SYS | stored |  |
| `eventType` | string | có | enum(33) | `learning_events.event_type` | text | không |  | ACT | stored | 33 loại; HEARTBEAT không có |
| `timestamp` | string | có | ≤40 ký tự, date-time | `learning_events.client_ts` | timestamptz | không |  | ACT | stored | phải khớp ts ±1 s; ngày không tồn tại bị từ chối |
| `ts` | number | có | 946684800000…4102444800000 | `learning_events.client_ts` | timestamptz | không |  | ACT | stored | ms → timestamptz |
| `testId` | string \| null | có | `^\d{1,15}$` | `learning_events.test_id` | text | có |  | REF | stored | chuỗi số |
| `resultId` | string \| null | có | `^\d{1,15}$` | `learning_events.result_id` | text | có |  | REF | stored | chuỗi số |
| `pageType` | string \| null | không | enum(16) | `learning_events.page_type` | text | có |  | ACT | stored |  |
| `instanceId` | null \| string | không | pattern | `learning_events.instance_id` | uuid | có |  | SYS | stored |  |
| `localSeq` | integer \| null | không | 0…1000000000 | `learning_events.local_seq` | int4 | có |  | CLI | stored |  |
| `source` | string | không | enum(5) | `learning_events.source` | text | có |  | SYS | stored | không băm |
| `payload` | Payload | có |  | `learning_events.payload` | jsonb | không |  | ACT | stored | kiểm tra lồng nhau, cấm khoá nhạy cảm |
| `testData` | boolean | có |  | `learning_events.test_data` | bool | không | `false` | SYS | stored | chỉ false→true |
| `testDataReason` | string \| null | không | ≤60 ký tự | `learning_events.test_data_reason` | text | có |  | SYS | stored |  |
| `syncStatus` | string | có | enum(5) | — |  |  |  | CLI | excluded | trạng thái hàng đợi cục bộ; kiểm tra kiểu, không lưu |
| `syncAttempts` | integer | không | 0…1000000 | — |  |  |  | CLI | excluded | như trên |
| `nextAttemptAt` | number \| null | không | 946684800000…4102444800000 | — |  |  |  | CLI | excluded | như trên |
| `lastSyncError` | string \| null | không | ≤200 ký tự | — |  |  |  | CLI | excluded | có thể chứa văn bản lỗi (xem QA-02) → không lưu |
| `syncedAt` | number \| null | không | 946684800000…4102444800000 | — |  |  |  | CLI | excluded | như trên |
| `inflightAt` | number \| null | không | 946684800000…4102444800000 | — |  |  |  | CLI | excluded | như trên |
| `attemptId` | string \| null | không | ≤60 ký tự | — |  |  |  | CLI | excluded | như trên |
| `idempotencyKey` | string | có | pattern | `learning_events.idempotency_key` | uuid | không |  | SYS | stored | CHECK = event_id |
| `createdAt` | number | không | 946684800000…4102444800000 | `learning_events.client_created_at` | timestamptz | có |  | CLI | stored |  |

### Session (45 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `sessionId` | string | có | pattern | `learning_sessions.session_id` | uuid | không |  | SYS | stored |  |
| `kind` | string | có | enum(4) | `learning_sessions.kind` | text | không |  | ACT | stored |  |
| `status` | string | có | enum(5) | `learning_sessions.status` | text | không |  | ACT | stored | không hạ từ COMPLETED |
| `startKind` | string | có | enum(5) | `learning_sessions.start_kind` | text | không |  | ACT | stored |  |
| `endReason` | string \| null | không | ≤60 ký tự | `learning_sessions.end_reason` | text | có |  | ACT | stored |  |
| `schemaVersion` | string | có | `^1\.\d{1,3}\.\d{1,3}$` | `learning_sessions.schema_version` | text | không |  | SYS | stored |  |
| `selectorVersion` | string \| null | không | ≤80 ký tự | `learning_sessions.selector_version` | text | có |  | SYS | stored |  |
| `createdAt` | number | có | 946684800000…4102444800000 | `learning_sessions.client_created_at` | timestamptz | không |  | ACT | stored |  |
| `updatedAt` | number | có | 946684800000…4102444800000 | `learning_sessions.client_updated_at` | timestamptz | không |  | ACT | stored | chỉ dùng trong cùng thiết bị |
| `startedAt` | number | không | 946684800000…4102444800000 | `learning_sessions.started_at` | timestamptz | có |  | ACT | stored |  |
| `lastSeenAt` | number | không | 946684800000…4102444800000 | `learning_sessions.last_seen_at` | timestamptz | có |  | ACT | stored |  |
| `endedAt` | number \| null | không | 946684800000…4102444800000 | `learning_sessions.ended_at` | timestamptz | có |  | ACT | stored |  |
| `testId` | string \| null | có | `^\d{1,15}$` | `learning_sessions.test_id` | text | có |  | REF | stored |  |
| `testTitle` | string \| null | không | ≤300 ký tự | `learning_sessions.test_title` | text | có |  | REF | stored | tiêu đề đề công khai, ≤300 |
| `mode` | string \| null | không | enum(2) | `learning_sessions.mode` | text | có |  | ACT | stored |  |
| `layout` | string | không | ≤40 ký tự | `learning_sessions.layout` | text | có |  | SYS | stored |  |
| `partIds` | array | không | ≤20 phần tử | `learning_sessions.part_ids` | text[] | không | `'{}'::text[]` | REF | stored | text[] |
| `examKey` | string \| null | không | ≤300 ký tự | `learning_sessions.exam_key` | text | có |  | REF | stored |  |
| `timeLimitMin` | number \| null | không | 0…1000 | `learning_sessions.time_limit_min` | numeric | có |  | ACT | stored |  |
| `trackingLevel` | string | không | enum(2) | `learning_sessions.tracking_level` | text | có |  | SYS | stored |  |
| `examStarted` | boolean \| null | không |  | `learning_sessions.exam_started` | bool | có |  | ACT | stored |  |
| `instances` | object | không | ≤200 khoá | `learning_session_instances + learning_time_intervals` |  |  |  | ACT | stored | tách bảng; tabId/navType bị loại |
| `tabIds` | array | không | ≤200 phần tử | — |  |  |  | EPH | excluded | định danh tab Chrome tạm thời |
| `lastTabId` | integer \| null | không | -1…10000000000 | — |  |  |  | EPH | excluded | như trên |
| `reloadCount` | integer | không | 0…1000000 | `learning_sessions.reload_count` | int4 | không | `0` | ACT | stored |  |
| `concurrentWith` | array | không | ≤200 phần tử | `learning_sessions.concurrent_with` | uuid[] | không | `'{}'::uuid[]` | SYS | stored | uuid[] ≤200 |
| `linkCandidates` | array | không | ≤200 phần tử | `learning_sessions.link_candidates` | jsonb | không | `'[]'::jsonb` | SYS | stored | JSONB, khoá {sessionId, reason} |
| `resultCandidates` | array | không | ≤5 phần tử | `learning_sessions.result_candidates` | jsonb | không | `'[]'::jsonb` | REF | stored | JSONB ≤5, khoá kiểm tra; ứng viên không tự xác nhận |
| `study4RestoreUsed` | boolean | không |  | `learning_sessions.study4_restore_used` |  |  |  | ACT | stored |  |
| `progress` | object | không |  | `learning_sessions.progress` | jsonb | có |  | ACT | stored | khoá kiểm tra |
| `markedQuestions` | object | không | ≤1000 khoá | `learning_sessions.marked_questions` | jsonb | có |  | REF | stored | khoá qid số, ≤1000 |
| `currentPart` | string \| null | không | ≤80 ký tự | `learning_sessions.current_part` | text | có |  | ACT | stored |  |
| `partsVisited` | array | không | ≤50 phần tử | `learning_sessions.parts_visited` | text[] | không | `'{}'::text[]` | ACT | stored |  |
| `submit` | object | không |  | `learning_sessions.submit` | jsonb | có |  | ACT | stored | intents có khoá kiểm tra |
| `resultId` | string \| null | không | `^\d{1,15}$` | `learning_sessions.result_id` | text | có |  | REF | stored | một kết quả ↔ một phiên EXAM COMPLETED |
| `resultSummary` | null \| ResultSummary | không |  | — |  |  |  | ACT | derived | bản sao của exam_results.summary → không lưu (một nguồn sự thật) |
| `manualResultSummary` | ResultSummary | không |  | — |  |  |  | ACT | derived | bản sao của exam_results.manual_summary/summary → không lưu |
| `linkedExamSessionId` | null \| string | không | pattern | `learning_sessions.linked_exam_session_id` | uuid | có |  | SYS | stored |  |
| `reviewPages` | array | không | ≤2 phần tử | `learning_sessions.review_pages` | text[] | không | `'{}'::text[]` | ACT | stored |  |
| `testData` | boolean | có |  | `learning_sessions.test_data` | bool | không | `false` | SYS | stored | không bỏ cờ |
| `testDataReason` | string \| null | không | ≤60 ký tự | `learning_sessions.test_data_reason` | text | có |  | SYS | stored |  |
| `compat` | object | không |  | `learning_sessions.compat` | jsonb | có |  | SYS | stored | enum chặt (1.2.0) |
| `time` | TimeStats | có |  | `learning_sessions.wall_clock_ms … time_extra` |  |  |  | ACT | stored | 8 cột ms + time_is_estimate + time_extra |
| `nextSequence` | integer | có | 1…1000000000 | — |  |  |  | CLI | excluded | bộ đếm cục bộ; kiểm tra kiểu |
| `eventCount` | integer | không | 0…1000000000 | — |  |  |  | CLI | derived | đếm được từ learning_events |

### Instance (7 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `instanceId` | string | có | pattern | `learning_session_instances.instance_id` | uuid | không |  | SYS | stored |  |
| `tabId` | integer \| null | không | -1…10000000000 | — |  |  |  | EPH | excluded | không lưu |
| `navType` | string \| null | không | ≤40 ký tự | — |  |  |  | EPH | excluded | không lưu (vẫn kiểm tra kiểu) |
| `startedAt` | number | không | 946684800000…4102444800000 | `learning_session_instances.started_at` | timestamptz | có |  | ACT | stored |  |
| `lastSeenAt` | number | không | 946684800000…4102444800000 | `learning_session_instances.last_seen_at` | timestamptz | có |  | ACT | stored |  |
| `endedAt` | number \| null | không | 946684800000…4102444800000 | `learning_session_instances.ended_at` | timestamptz | có |  | ACT | stored |  |
| `time` | null \| TimeStats | không |  | `learning_session_instances.visible_ms/estimated_focused_ms + learning_time_intervals` |  |  |  | ACT | stored | has_time/has_intervals đánh dấu độ đầy đủ |

### TimeStats (17 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `wallClockMs` | number | có | 0…1000000000000 | `learning_sessions.wall_clock_ms` | int8 | không | `0` | ACT | stored | đo trực tiếp |
| `visibleMs` | number | có | 0…1000000000000 | `learning_sessions.visible_ms` | int8 | không | `0` | ACT | stored | đo trực tiếp |
| `hiddenMs` | number | có | 0…1000000000000 | `learning_sessions.hidden_ms` | int8 | không | `0` | ACT | stored |  |
| `interactionMs` | number | có | 0…1000000000000 | `learning_sessions.interaction_ms` | int8 | không | `0` | ACT | stored | ước tính |
| `audioMs` | number | có | 0…1000000000000 | `learning_sessions.audio_ms` | int8 | không | `0` | ACT | stored |  |
| `idleMs` | number | có | 0…1000000000000 | `learning_sessions.idle_ms` | int8 | không | `0` | ACT | stored | ước tính |
| `estimatedFocusedMs` | number | có | 0…1000000000000 | `learning_sessions.estimated_focused_ms` | int8 | không | `0` | ACT | stored | ước tính — không phải đo |
| `suspendedMs` | number | có | 0…1000000000000 | `learning_sessions.suspended_ms` | int8 | không | `0` | ACT | stored |  |
| `perPartVisibleMs` | object | không | ≤20 khoá | `learning_sessions.time_extra` | jsonb | có |  | ACT | stored |  |
| `measuredFrom` | number | không | 946684800000…4102444800000 | `learning_sessions.time_extra` | jsonb | có |  | ACT | stored |  |
| `measuredUntil` | number | không | 946684800000…4102444800000 | `learning_sessions.time_extra` | jsonb | có |  | ACT | stored |  |
| `params` | object | không |  | `learning_sessions.time_extra` | jsonb | có |  | SYS | stored |  |
| `isEstimate` | boolean | không |  | `learning_sessions.time_is_estimate` | bool | có |  | ACT | stored |  |
| `estimate` | object | không | ≤20 khoá | `learning_sessions.time_extra` | jsonb | có |  | ACT | stored |  |
| `focusIntervals` | array | không | ≤400 phần tử | `learning_time_intervals (kind=focus)` |  |  |  | ACT | stored | chỉ ở cấp instance |
| `visibleIntervals` | array | không | ≤400 phần tử | `learning_time_intervals (kind=visible)` |  |  |  | ACT | stored | chỉ ở cấp instance |
| `intervalsApproximate` | boolean | không |  | `*.intervals_approximate` |  |  |  | ACT | stored |  |

### Result (20 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `resultId` | string | có | `^\d{1,15}$` | `exam_results.external_result_id` | text | có |  | REF | stored | namespace study4; unique theo người dùng |
| `testId` | string | có | `^\d{1,15}$` | `exam_results.test_id` | text | có |  | REF | stored |  |
| `testTitle` | string \| null | không | ≤300 ký tự | `exam_results.test_title` | text | có |  | REF | stored |  |
| `modeHint` | string \| null | không | enum(2) | `exam_results.mode_hint` | text | có |  | ACT | stored |  |
| `origin` | string | có | enum(6) | `exam_results.origin` | text | không |  | SYS | stored | provenance |
| `sessionId` | null \| string | không | pattern | `exam_results.session_id` | uuid | có |  | SYS | stored | liên kết mềm |
| `candidateSessionIds` | array | không | ≤5 phần tử | `exam_results.candidate_session_ids` | uuid[] | không | `'{}'::uuid[]` | SYS | stored | ≤5 |
| `linkedAt` | number \| null | không | 946684800000…4102444800000 | `exam_results.linked_at` | timestamptz | có |  | ACT | stored |  |
| `reviewSessionIds` | array | không | ≤30 phần tử | `exam_results.review_session_ids` | uuid[] | không | `'{}'::uuid[]` | SYS | stored | ≤30 |
| `firstSeenAt` | number | có | 946684800000…4102444800000 | `exam_results.first_seen_at` | timestamptz | không |  | ACT | stored |  |
| `createdAt` | number | không | 946684800000…4102444800000 | `exam_results.client_created_at` | timestamptz | có |  | ACT | stored |  |
| `updatedAt` | number | không | 946684800000…4102444800000 | `exam_results.client_updated_at` | timestamptz | có |  | ACT | stored | mặc định createdAt/firstSeenAt nếu thiếu (bản 1.0.0) |
| `summary` | ResultSummary | có |  | `exam_results.summary` | jsonb | không |  | ACT | stored | eos.result_summary_error; điểm quy đổi phải null |
| `manualSummary` | ResultSummary | không |  | `exam_results.manual_summary` | jsonb | có |  | ACT | stored |  |
| `summaryStatus` | string | có | enum(3) | `exam_results.summary_status` | text | không |  | SYS | stored |  |
| `tagStats` | null \| TagStats | không |  | `exam_results.tag_stats` | jsonb | có |  | ACT | stored | ≤128 KB, an toàn |
| `questionStatuses` | null \| QuestionStatuses | không |  | `exam_results.question_statuses` | jsonb | có |  | REF | stored | ≤2000 câu, chỉ trạng thái |
| `testData` | boolean | có |  | `exam_results.test_data` | bool | không | `false` | SYS | stored |  |
| `testDataReason` | string \| null | không | ≤60 ký tự | `exam_results.test_data_reason` | text | có |  | SYS | stored |  |
| `schemaVersion` | string | không | `^1\.\d{1,3}\.\d{1,3}$` | `exam_results.schema_version` | text | không |  | SYS | stored | thiếu → 1.0.0 |

### ResultSummary (17 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `totalQuestions` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → totalQuestions` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `correctCount` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → correctCount` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `wrongCount` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → wrongCount` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `skippedCount` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → skippedCount` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `attemptedCount` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → attemptedCount` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `study4ReportedAccuracy` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → study4ReportedAccuracy` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `attemptedAccuracy` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → attemptedAccuracy` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `overallAccuracy` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → overallAccuracy` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `completionDurationSec` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → completionDurationSec` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `scaledScore` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → scaledScore` |  |  |  | ACT | stored | phải null (chưa xác minh) |
| `listeningScore` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → listeningScore` |  |  |  | ACT | stored | phải null (chưa xác minh) |
| `readingScore` | number \| null | có | -1000000000…1000000000 | `exam_results.summary → readingScore` |  |  |  | ACT | stored | phải null (chưa xác minh) |
| `fieldStatus` | object | có | ≤20 khoá | `exam_results.summary → fieldStatus` |  |  |  | ACT | stored | enum 7 giá trị |
| `consistency` | object | không |  | `exam_results.summary → consistency` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `source` | string | có | enum(4) | `exam_results.summary → source` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `parserVersion` | string \| null | không | ≤60 ký tự | `exam_results.summary → parserVersion` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |
| `selectorVersion` | string \| null | không | ≤80 ký tự | `exam_results.summary → selectorVersion` |  |  |  | ACT | stored | số hoặc null — không thay null bằng 0 |

### Note (13 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `noteId` | string | có | pattern | `learning_notes.note_id` | uuid | không |  | SYS | stored |  |
| `sessionId` | string | có | pattern | `learning_notes.session_id` | uuid | không |  | SYS | stored |  |
| `testId` | string \| null | không | `^\d{1,15}$` | `learning_notes.test_id` | text | có |  | REF | stored |  |
| `resultId` | string \| null | không | `^\d{1,15}$` | `learning_notes.result_id` | text | có |  | REF | stored |  |
| `scope` | string | có | enum(2) | `learning_notes.scope` | text | không |  | SYS | stored |  |
| `qid` | string \| null | không | `^\d{1,15}$` | `learning_notes.qid` | text | có |  | REF | stored |  |
| `questionNumber` | integer \| null | không | 0…1000000000 | `learning_notes.question_number` | int4 | có |  | REF | stored |  |
| `text` | string | có | ≤5000 ký tự | `learning_notes.body` | text | không |  | CNT | stored | cần đồng ý remote_sync_knowledge |
| `createdAt` | number | có | 946684800000…4102444800000 | `learning_notes.client_created_at` | timestamptz | không |  | ACT | stored |  |
| `updatedAt` | number | có | 946684800000…4102444800000 | `learning_notes.client_updated_at` | timestamptz | không |  | ACT | stored |  |
| `testData` | boolean | không |  | `learning_notes.test_data` | bool | không | `false` | SYS | stored |  |
| `testDataReason` | string \| null | không | ≤60 ký tự | `learning_notes.test_data_reason` | text | có |  | SYS | stored |  |
| `schemaVersion` | string | không | `^1\.\d{1,3}\.\d{1,3}$` | `learning_notes.schema_version` | text | không |  | SYS | stored |  |

### ReviewItem (16 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `reviewItemId` | string | có | pattern, ≤80 ký tự | `review_items.review_item_id` | text | không |  | SYS | stored | <resultId\|sessionId>:<q…\|n…> |
| `sessionId` | string | có | pattern | `review_items.session_id` | uuid | không |  | SYS | stored |  |
| `resultId` | string \| null | không | `^\d{1,15}$` | `review_items.result_id` | text | có |  | REF | stored |  |
| `testId` | string \| null | không | `^\d{1,15}$` | `review_items.test_id` | text | có |  | REF | stored |  |
| `qid` | string \| null | không | `^\d{1,15}$` | `review_items.qid` | text | có |  | REF | stored |  |
| `questionNumber` | integer \| null | không | 0…1000000000 | `review_items.question_number` | int4 | có |  | REF | stored |  |
| `partLabel` | string \| null | không | ≤80 ký tự | `review_items.part_label` | text | có |  | REF | stored |  |
| `sources` | array | không | ≤5 phần tử | `review_items.sources` | text[] | không | `'{}'::text[]` | ACT | stored |  |
| `errorCategory` | string \| null | không | enum(10) | `review_items.error_category` | text | có |  | CNT | stored | do người dùng gán |
| `note` | string | không | ≤2000 ký tự | `review_items.note` | text | không | `''::text` | CNT | stored |  |
| `status` | string | có | enum(2) | `review_items.status` | text | không |  | ACT | stored |  |
| `createdAt` | number | có | 946684800000…4102444800000 | `review_items.client_created_at` | timestamptz | không |  | ACT | stored |  |
| `updatedAt` | number | có | 946684800000…4102444800000 | `review_items.client_updated_at` | timestamptz | không |  | ACT | stored |  |
| `testData` | boolean | không |  | `review_items.test_data` | bool | không | `false` | SYS | stored |  |
| `testDataReason` | string \| null | không | ≤60 ký tự | `review_items.test_data_reason` | text | có |  | SYS | stored |  |
| `schemaVersion` | string | không | `^1\.\d{1,3}\.\d{1,3}$` | `review_items.schema_version` | text | không |  | SYS | stored |  |

### Knowledge (22 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `knowledgeId` | string | có | pattern | `knowledge_entries.knowledge_id` | uuid | không |  | SYS | stored |  |
| `type` | string | có | enum(10) | `knowledge_entries.type` | text | không |  | CNT | stored |  |
| `title` | string | không | ≤200 ký tự | `knowledge_entries.title (+ title_key, normalized_key sinh)` |  |  |  | CNT | stored | trùng: 1.2.x theo (type, title_key); ≥ 1.3 theo (type, normalized_key, sense_key) — chỉ khi tạo/đổi khoá |
| `fields` | object | có | ≤20 khoá | `knowledge_entries.fields` | jsonb | không | `'{}'::jsonb` | CNT | stored | ≤20 khoá an toàn, chuỗi ≤1000 |
| `note` | string | không | ≤3000 ký tự | `knowledge_entries.note` | text | không | `''::text` | CNT | stored |  |
| `tags` | array | không | ≤10 phần tử | `knowledge_tags + knowledge_entry_tags` |  |  |  | CNT | stored | chuẩn hoá, giữ thứ tự |
| `errorCategory` | string \| null | không | ≤40 ký tự | `knowledge_entries.error_category` | text | có |  | CNT | stored |  |
| `source` | object | không |  | `knowledge_entries.source_*` |  |  |  | REF | stored | 6 cột |
| `mastery` | object | có |  | `knowledge_entries.mastery_*` |  |  |  | CNT | stored | 4 cột |
| `origin` | string | không | enum(3) | `knowledge_entries.origin` | text | không | `'user'::text` | SYS | stored | user\|rules\|import (0011); bất biến; ảnh chụp < 1.3 không ghi; phép chiếu 1.2 luôn 'user' |
| `senseKey` | string | không | `^[^\u0000-\u001f<>A-Z]*$`, ≤40 ký tự | `knowledge_entries.sense_key` | text | không | `''::text` | CNT | stored | 1.3; phải đã chuẩn hoá (NFC, chữ thường, gộp khoảng trắng); ảnh chụp < 1.3 không ghi |
| `context` | null \| object | không |  | `knowledge_entries.context` | jsonb | có |  | CNT | stored | 1.3; chỉ câu người dùng tự soạn; ảnh chụp < 1.3 không ghi |
| `provenance` | null \| object | không |  | `knowledge_entries.provenance` | jsonb | có |  | SYS | stored | 1.3; bắt buộc khi origin ≠ user; bất biến trừ editedByUser (false→true) |
| `reviewState` | string | không | enum(1) | — |  |  |  | CLI | excluded | 1.3; chỉ 'confirmed' được nhận (draft/rejected → draft_not_syncable); không lưu cột |
| `learningStatus` | string | không | enum(5) | `knowledge_entries.learning_status` | text | không | `'new'::text` | ACT | stored | 1.3; client dẫn xuất từ nhật ký ôn; "Chờ bổ sung" không lưu |
| `srs` | null \| object | không |  | — |  |  |  | CLI | derived | dẫn xuất từ nhật ký ôn; client không gửi (unknown_field); máy chủ tính bằng eos.srs_replay |
| `normalizedKey` | string | không | ≤400 ký tự | `knowledge_entries.normalized_key` | text | có |  | SYS | derived | cột sinh từ (type, title); client không gửi |
| `testData` | boolean | không |  | `knowledge_entries.test_data` | bool | không | `false` | SYS | stored |  |
| `testDataReason` | string \| null | không | ≤60 ký tự | `knowledge_entries.test_data_reason` | text | có |  | SYS | stored |  |
| `createdAt` | number | có | 946684800000…4102444800000 | `knowledge_entries.client_created_at` | timestamptz | không |  | ACT | stored |  |
| `updatedAt` | number | có | 946684800000…4102444800000 | `knowledge_entries.client_updated_at` | timestamptz | không |  | ACT | stored |  |
| `schemaVersion` | string | không | `^1\.\d{1,3}\.\d{1,3}$` | `knowledge_entries.schema_version` | text | không | `'1.0.0'::text` | SYS | stored | thiếu → 1.0.0; ảnh chụp < 1.3 không hạ bản ≥ 1.3 đã lưu |

### ReviewEntry (13 trường)

| Trường client | Kiểu client | Bắt buộc | Kiểm tra (client + DB) | Đích DB | Kiểu DB | Nullable | Default | Phân loại | Xử lý | Ghi chú / migration |
|---|---|---|---|---|---|---|---|---|---|---|
| `reviewId` | string | có | pattern | `knowledge_review_log.review_id` | uuid | không |  | SYS | stored | khoá (user_id, review_id); trùng → duplicate; khác nội dung → review_conflict |
| `knowledgeId` | string | có | pattern | `knowledge_review_log.knowledge_id` | uuid | không |  | SYS | stored | FK → knowledge_entries (xoá cascade); bia mộ → deleted_on_server |
| `kind` | string | có | enum(2) | `knowledge_review_log.kind` | text | không |  | ACT | stored | graded \| status_set |
| `grade` | string \| null | không | enum(3) | `knowledge_review_log.grade` | text | có |  | ACT | stored | again \| hard \| good |
| `status` | string \| null | không | enum(5) | `knowledge_review_log.status` | text | có |  | ACT | stored | chỉ với status_set; null = bỏ đặt tay |
| `reviewedAt` | number | có | 946684800000…4102444800000 | `knowledge_review_log.reviewed_at` | timestamptz | không |  | ACT | stored | ms → timestamptz; ép đơn điệu theo bản cài |
| `installId` | string | có | pattern | `knowledge_review_log.install_id` | uuid | không |  | SYS | stored | uuid ngẫu nhiên của bản cài (không phải định danh thiết bị phần cứng) |
| `clientSeq` | integer | có | 1…1000000000000 | `knowledge_review_log.client_seq` | int8 | không |  | SYS | stored | 1…1e12, tăng trong một bản cài |
| `effectiveAt` | number \| null | không | 946684800000…4102444800000 | `knowledge_review_log.effective_at` | timestamptz | không |  | SYS | derived | máy chủ gán: reviewed_at, hoặc lúc nhận nếu đồng hồ nhanh > 5 phút; giá trị client bỏ qua |
| `clockSkew` | boolean | không |  | `knowledge_review_log.clock_skew` | bool | không | `false` | SYS | derived | máy chủ gán |
| `schemaVersion` | string | không | `^1\.\d{1,3}\.\d{1,3}$` | `knowledge_review_log.schema_version` | text | không | `'1.3.0'::text` | SYS | stored | ≥ 1.3.0 |
| `createdAt` | number | không | 946684800000…4102444800000 | — |  |  |  | CLI | excluded | kiểm kiểu, không lưu (received_at do máy chủ ghi) |
| `testData` | boolean | không |  | `knowledge_review_log.test_data` | bool | không | `false` | SYS | stored |  |
