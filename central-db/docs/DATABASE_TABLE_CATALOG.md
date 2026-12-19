# DATABASE TABLE CATALOG — schema `eos` (v0.2.0)

Danh mục 20 bảng (18 từ v0.1.0 + 2 bảng nội bộ của migration 0010, Phase 5): mục đích, khoá, lý do có mặt (thêm mới / gộp / tách từ IndexedDB), quyền. Danh sách cột đầy đủ ở cuối được sinh từ catalog
PostgreSQL thật (`node scripts/gen-contract-mapping.mjs`). Thực thể IndexedDB **bị bỏ**: `meta` (trạng thái cục bộ từng thiết bị), `settings`
(không đồng bộ ở v0.1.0).

| Bảng | Mục đích | Khoá chính | Nguồn / lý do | Đọc (authenticated) | Ghi |
|---|---|---|---|---|---|
| `db_meta` | Phiên bản DB, dải schema client, giới hạn đồng bộ | `key` | Mới | mọi người dùng đã xác thực | migration |
| `profiles` | Hồ sơ tối thiểu, múi giờ, thế hệ dữ liệu | `user_id` | Mới (thay cho userId — không dùng định danh STUDY4) | dòng của mình | `upsert_my_profile`, UPDATE 4 cột |
| `devices` | Bản cài extension đã đăng ký | `device_id` | Mới (thay `tabId`; không fingerprint) | của mình | `register_device`, `revoke_device` |
| `consent_records` | Sổ đồng ý chỉ-thêm | `consent_id` | Mới (Settings.consentGiven chỉ là cục bộ) | của mình | `record_consent` |
| `learning_sessions` | Ảnh chụp phiên học | `(user_id, session_id)` | IndexedDB `sessions` (bỏ tabIds/lastTabId/resultSummary/…) | của mình | `ingest_entity_snapshots('session')` |
| `learning_session_instances` | Lần tải trang trong phiên | `(user_id, session_id, instance_id)` | **Tách** từ `Session.instances` | của mình | qua ảnh chụp phiên |
| `learning_time_intervals` | Khoảng visible/focus UTC | `(user_id, session_id, instance_id, interval_kind, starts_at)` | **Tách** từ `instances.time.*Intervals` | của mình | qua ảnh chụp phiên |
| `learning_events` | Event bất biến | `(user_id, event_id)` | IndexedDB `events` (bỏ trường hàng đợi) | của mình | `ingest_event_batch` |
| `exam_results` | Kết quả + nguồn gốc | `(user_id, result_uid)`; unique `(user_id, source_namespace, external_result_id)` | IndexedDB `results` | của mình | `ingest_entity_snapshots('result')` |
| `learning_notes` | Ghi chú cá nhân | `(user_id, note_id)` | IndexedDB `notes` | của mình | `…('note')` |
| `review_items` | Câu cần ôn + loại lỗi | `(user_id, review_item_id)` | IndexedDB `reviewItems` | của mình | `…('review_item')` |
| `knowledge_entries` | Kho kiến thức cá nhân | `(user_id, knowledge_id)` | IndexedDB `knowledge` | của mình | `…('knowledge')` |
| `knowledge_tags` | Thẻ chuẩn hoá theo người dùng | `(user_id, tag_id)`; unique `(user_id, label_key)` | **Chuẩn hoá** từ `Knowledge.tags` | của mình | qua ảnh chụp kiến thức |
| `knowledge_entry_tags` | Gắn thẻ ↔ mục (thứ tự) | `(user_id, knowledge_id, tag_id)` | **Chuẩn hoá** | của mình | qua ảnh chụp kiến thức |
| `sync_batches` | Lô đồng bộ + hash yêu cầu | `(user_id, batch_id)` | Mới (idempotency của push) | của mình | hàm ingest |
| `sync_receipts` | Kết quả từng mục của lô | `(user_id, batch_id, item_index)` | Mới (ack bền vững) | của mình | hàm ingest |
| `data_tombstones` | Chặn tái tạo dữ liệu đã xoá | `(user_id, entity_type, entity_key)` | Mới | của mình | `delete_my_records` |
| `privacy_requests` | Nhật ký xuất/xoá/thu hồi (chỉ số lượng) | `request_id` | Mới | của mình | hàm quyền riêng tư |
| `change_counters` | Bộ đếm thay đổi đơn điệu theo người dùng (con trỏ kéo `change_seq`, `changeCursor` của `sync_status`) | `user_id` | Mới (0010) | **không** (không grant) | trigger `trg_change_seq` |
| `api_rate_counters` | Đếm yêu cầu API theo người dùng + phạm vi + cửa sổ | `(bucket_key, window_start)` | Mới (0010) | **không** (không grant) | `api_rate_hit`; dọn bởi `run_maintenance` |

Quy ước chung: UUID, FK tường minh, CHECK cho enum/độ dài/khoảng giá trị, `timestamptz` (UTC) cho mọi thời điểm, JSONB luôn có CHECK
(kích thước + `eos.is_safe_json` hoặc trình kiểm tra riêng). `service_role` có toàn quyền bảng (BYPASSRLS) cho bảo trì phía máy chủ.

## Cột (sinh tự động)

<!-- GENERATED:COLUMNS -->

### `eos.api_rate_counters` — RLS bật

> Đếm yêu cầu API theo người dùng + phạm vi + cửa sổ thời gian. Chỉ hàm eos.api_rate_hit ghi.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `bucket_key` | text | không |  |
| `window_start` | timestamptz | không |  |
| `hits` | int4 | không | `0` |

Khoá/ràng buộc: `api_rate_counters_pkey` PRIMARY KEY (bucket_key, window_start)

Index: `api_rate_counters_pkey`

### `eos.change_counters` — RLS bật

> Bộ đếm thay đổi theo người dùng (con trỏ kéo dữ liệu). Không ai đọc/ghi trực tiếp.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `last_seq` | int8 | không | `0` |

Khoá/ràng buộc: `change_counters_pkey` PRIMARY KEY (user_id); `change_counters_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `change_counters_pkey`

### `eos.consent_records` — RLS bật

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `consent_id` | uuid | không | `gen_random_uuid()` |
| `user_id` | uuid | không |  |
| `consent_type` | text | không |  |
| `status` | text | không |  |
| `policy_version` | text | không |  |
| `scope` | jsonb | không | `'{}'::jsonb` |
| `effective_at` | timestamptz | không | `now()` |
| `revoked_at` | timestamptz | có |  |
| `device_id` | uuid | có |  |
| `recorded_at` | timestamptz | không | `clock_timestamp()` |
| `record_seq` | int8 | không |  |

Khoá/ràng buộc: `consent_records_pkey` PRIMARY KEY (consent_id); `consent_records_user_id_device_id_fkey` FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (device_id); `consent_records_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `consent_records_pkey`, `consent_user_type_idx`

### `eos.data_tombstones` — RLS bật

> Chặn bản ghi đã xoá bị tái tạo bởi hàng đợi/thiết bị cũ. Xoá toàn bộ dữ liệu dùng data_generation thay vì tombstone từng dòng.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `entity_type` | text | không |  |
| `entity_key` | text | không |  |
| `deleted_at` | timestamptz | không | `now()` |
| `reason` | text | không | `'user_request'::text` |
| `request_id` | uuid | có |  |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `data_tombstones_pkey` PRIMARY KEY (user_id, entity_type, entity_key); `data_tombstones_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `data_tombstones_pkey`, `data_tombstones_user_change_idx`

### `eos.db_meta` — RLS bật

> Phiên bản database (độc lập với phiên bản extension) và dải schema client được hỗ trợ.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `key` | text | không |  |
| `value` | text | không |  |
| `updated_at` | timestamptz | không | `now()` |

Khoá/ràng buộc: `db_meta_pkey` PRIMARY KEY (key)

Index: `db_meta_pkey`

### `eos.devices` — RLS bật

> Thiết bị (một cài đặt extension) của người học. Không phải sessionId/instanceId/tabId; không thu serial, MAC hay fingerprint.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `device_id` | uuid | không | `gen_random_uuid()` |
| `user_id` | uuid | không |  |
| `label` | text | không |  |
| `client_kind` | text | không | `'lac-copilot-extension'::text` |
| `extension_version` | text | không |  |
| `schema_version` | text | không |  |
| `data_generation` | int4 | không | `1` |
| `registered_at` | timestamptz | không | `now()` |
| `last_seen_at` | timestamptz | không | `now()` |
| `revoked_at` | timestamptz | có |  |
| `revoked_reason` | text | có |  |

Khoá/ràng buộc: `devices_pkey` PRIMARY KEY (device_id); `devices_user_id_device_id_key` UNIQUE (user_id, device_id); `devices_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `devices_pkey`, `devices_user_id_device_id_key`, `devices_user_last_seen_idx`

### `eos.exam_results` — RLS bật

> Kết quả thi. Một kết quả STUDY4 = một bản ghi theo (user, namespace, resultId) → không đếm một kết quả thành nhiều bài.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `result_uid` | uuid | không | `gen_random_uuid()` |
| `source_namespace` | text | không | `'study4'::text` |
| `external_result_id` | text | có |  |
| `test_id` | text | có |  |
| `test_title` | text | có |  |
| `mode_hint` | text | có |  |
| `origin` | text | không |  |
| `session_id` | uuid | có |  |
| `candidate_session_ids` | uuid[] | không | `'{}'::uuid[]` |
| `review_session_ids` | uuid[] | không | `'{}'::uuid[]` |
| `linked_at` | timestamptz | có |  |
| `first_seen_at` | timestamptz | không |  |
| `summary` | jsonb | không |  |
| `manual_summary` | jsonb | có |  |
| `summary_status` | text | không |  |
| `tag_stats` | jsonb | có |  |
| `question_statuses` | jsonb | có |  |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `schema_version` | text | không |  |
| `client_created_at` | timestamptz | có |  |
| `client_updated_at` | timestamptz | có |  |
| `source_device_id` | uuid | có |  |
| `revision` | int4 | không | `1` |
| `server_created_at` | timestamptz | không | `now()` |
| `server_updated_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `exam_results_pkey` PRIMARY KEY (user_id, result_uid); `exam_results_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `exam_results_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `exam_results_external_uq`, `exam_results_pkey`, `exam_results_user_change_idx`, `exam_results_user_first_seen_idx`, `exam_results_user_session_idx`

### `eos.knowledge_entries` — RLS bật

> Kho kiến thức cá nhân (Knowledge) — nền tảng Learning Memory. Chỉ người dùng tạo; không sao chép đề/transcript/lời giải.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `knowledge_id` | uuid | không |  |
| `type` | text | không |  |
| `title` | text | không | `''::text` |
| `title_key` | text (sinh) | có |  |
| `fields` | jsonb | không | `'{}'::jsonb` |
| `note` | text | không | `''::text` |
| `error_category` | text | có |  |
| `source_session_id` | uuid | có |  |
| `source_test_id` | text | có |  |
| `source_result_id` | text | có |  |
| `source_qid` | text | có |  |
| `source_question_number` | int4 | có |  |
| `source_part_label` | text | có |  |
| `mastery_level` | int2 | không |  |
| `mastery_label` | text | có |  |
| `mastery_review_count` | int4 | có |  |
| `mastery_last_reviewed_at` | timestamptz | có |  |
| `origin` | text | không | `'user'::text` |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `schema_version` | text | không | `'1.0.0'::text` |
| `client_created_at` | timestamptz | không |  |
| `client_updated_at` | timestamptz | không |  |
| `source_device_id` | uuid | có |  |
| `revision` | int4 | không | `1` |
| `server_created_at` | timestamptz | không | `now()` |
| `server_updated_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |
| `sense_key` | text | không | `''::text` |
| `normalized_key` | text (sinh) | có |  |
| `context` | jsonb | có |  |
| `provenance` | jsonb | có |  |
| `learning_status` | text | không | `'new'::text` |

Khoá/ràng buộc: `knowledge_entries_pkey` PRIMARY KEY (user_id, knowledge_id); `knowledge_entries_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `knowledge_entries_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `knowledge_entries_pkey`, `knowledge_entries_user_change_idx`, `knowledge_user_norm_sense_idx`, `knowledge_user_source_session_idx`, `knowledge_user_status_idx`, `knowledge_user_title_key_idx`, `knowledge_user_type_idx`

### `eos.knowledge_entry_tags` — RLS bật

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `knowledge_id` | uuid | không |  |
| `tag_id` | uuid | không |  |
| `position` | int2 | không |  |

Khoá/ràng buộc: `knowledge_entry_tags_pkey` PRIMARY KEY (user_id, knowledge_id, tag_id); `knowledge_entry_tags_user_id_knowledge_id_fkey` FOREIGN KEY (user_id, knowledge_id) REFERENCES eos.knowledge_entries(user_id, knowledge_id) ON DELETE CASCADE; `knowledge_entry_tags_user_id_knowledge_id_position_key` UNIQUE (user_id, knowledge_id, "position"); `knowledge_entry_tags_user_id_tag_id_fkey` FOREIGN KEY (user_id, tag_id) REFERENCES eos.knowledge_tags(user_id, tag_id) ON DELETE CASCADE

Index: `knowledge_entry_tags_pkey`, `knowledge_entry_tags_tag_idx`, `knowledge_entry_tags_user_id_knowledge_id_position_key`

### `eos.knowledge_review_log` — RLS bật

> Nhật ký ôn chỉ-thêm (1.3). Mỗi lượt ôn / đặt trạng thái là một dòng bất biến; SRS = phát lại theo (effective_at, install_id, client_seq, review_id). Không chứa nội dung câu hỏi/đáp án. Xoá mục kiến thức xoá nhật ký của mục (bia mộ thắng).

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `review_id` | uuid | không |  |
| `knowledge_id` | uuid | không |  |
| `kind` | text | không |  |
| `grade` | text | có |  |
| `status` | text | có |  |
| `reviewed_at` | timestamptz | không |  |
| `effective_at` | timestamptz | không |  |
| `clock_skew` | bool | không | `false` |
| `install_id` | uuid | không |  |
| `client_seq` | int8 | không |  |
| `content_hash` | text | không |  |
| `test_data` | bool | không | `false` |
| `schema_version` | text | không | `'1.3.0'::text` |
| `source_device_id` | uuid | có |  |
| `received_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `knowledge_review_log_pkey` PRIMARY KEY (user_id, review_id); `knowledge_review_log_user_id_knowledge_id_fkey` FOREIGN KEY (user_id, knowledge_id) REFERENCES eos.knowledge_entries(user_id, knowledge_id) ON DELETE CASCADE; `knowledge_review_log_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `knowledge_review_log_order_idx`, `knowledge_review_log_pkey`, `knowledge_review_log_user_change_idx`

### `eos.knowledge_tags` — RLS bật

> Thẻ do người dùng đặt, dùng chung giữa nhiều mục kiến thức.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `tag_id` | uuid | không | `gen_random_uuid()` |
| `label` | text | không |  |
| `label_key` | text (sinh) | có |  |
| `created_at` | timestamptz | không | `now()` |

Khoá/ràng buộc: `knowledge_tags_pkey` PRIMARY KEY (user_id, tag_id); `knowledge_tags_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `knowledge_tags_user_id_label_key_key` UNIQUE (user_id, label_key)

Index: `knowledge_tags_pkey`, `knowledge_tags_user_id_label_key_key`

### `eos.learning_events` — RLS bật

> Kho event bất biến. Không bao giờ ghi đè khi gửi lại. client_ts là đồng hồ client (không tuyệt đối); received_at là đồng hồ máy chủ.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `event_id` | uuid | không |  |
| `idempotency_key` | uuid | không |  |
| `session_id` | uuid | không |  |
| `sequence` | int4 | không |  |
| `global_seq` | int8 | không |  |
| `imported_global_seq` | int8 | có |  |
| `local_seq` | int4 | có |  |
| `schema_version` | text | không |  |
| `selector_version` | text | không |  |
| `event_type` | text | không |  |
| `client_ts` | timestamptz | không |  |
| `client_created_at` | timestamptz | có |  |
| `test_id` | text | có |  |
| `result_id` | text | có |  |
| `page_type` | text | có |  |
| `instance_id` | uuid | có |  |
| `source` | text | có |  |
| `payload` | jsonb | không |  |
| `content_hash` | text | không |  |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `device_id` | uuid | không |  |
| `batch_id` | uuid | có |  |
| `received_at` | timestamptz | không | `now()` |

Khoá/ràng buộc: `learning_events_pkey` PRIMARY KEY (user_id, event_id); `learning_events_user_id_device_id_fkey` FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id); `learning_events_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `learning_events_device_seq_idx`, `learning_events_pkey`, `learning_events_session_seq_idx`, `learning_events_user_client_ts_idx`

### `eos.learning_notes` — RLS bật

> Ghi chú cá nhân do người dùng tự viết (Note).

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `note_id` | uuid | không |  |
| `session_id` | uuid | không |  |
| `test_id` | text | có |  |
| `result_id` | text | có |  |
| `scope` | text | không |  |
| `qid` | text | có |  |
| `question_number` | int4 | có |  |
| `body` | text | không |  |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `schema_version` | text | không |  |
| `client_created_at` | timestamptz | không |  |
| `client_updated_at` | timestamptz | không |  |
| `source_device_id` | uuid | có |  |
| `revision` | int4 | không | `1` |
| `server_created_at` | timestamptz | không | `now()` |
| `server_updated_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `learning_notes_pkey` PRIMARY KEY (user_id, note_id); `learning_notes_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `learning_notes_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `learning_notes_pkey`, `learning_notes_user_change_idx`, `learning_notes_user_result_idx`, `learning_notes_user_session_idx`

### `eos.learning_session_instances` — RLS bật

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `session_id` | uuid | không |  |
| `instance_id` | uuid | không |  |
| `started_at` | timestamptz | có |  |
| `last_seen_at` | timestamptz | có |  |
| `ended_at` | timestamptz | có |  |
| `has_time` | bool | không | `false` |
| `has_intervals` | bool | không | `false` |
| `intervals_approximate` | bool | không | `false` |
| `visible_ms` | int8 | có |  |
| `estimated_focused_ms` | int8 | có |  |

Khoá/ràng buộc: `learning_session_instances_pkey` PRIMARY KEY (user_id, session_id, instance_id); `learning_session_instances_user_id_session_id_fkey` FOREIGN KEY (user_id, session_id) REFERENCES eos.learning_sessions(user_id, session_id) ON DELETE CASCADE

Index: `learning_session_instances_pkey`

### `eos.learning_sessions` — RLS bật

> Ảnh chụp phiên học (Session) đã kiểm tra. tabId/tabIds/lastTabId KHÔNG được lưu (định danh tạm thời của Chrome).

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `session_id` | uuid | không |  |
| `kind` | text | không |  |
| `status` | text | không |  |
| `start_kind` | text | không |  |
| `end_reason` | text | có |  |
| `schema_version` | text | không |  |
| `selector_version` | text | có |  |
| `client_created_at` | timestamptz | không |  |
| `client_updated_at` | timestamptz | không |  |
| `started_at` | timestamptz | có |  |
| `last_seen_at` | timestamptz | có |  |
| `ended_at` | timestamptz | có |  |
| `test_id` | text | có |  |
| `test_title` | text | có |  |
| `mode` | text | có |  |
| `layout` | text | có |  |
| `part_ids` | text[] | không | `'{}'::text[]` |
| `exam_key` | text | có |  |
| `time_limit_min` | numeric | có |  |
| `tracking_level` | text | có |  |
| `exam_started` | bool | có |  |
| `reload_count` | int4 | không | `0` |
| `concurrent_with` | uuid[] | không | `'{}'::uuid[]` |
| `link_candidates` | jsonb | không | `'[]'::jsonb` |
| `result_candidates` | jsonb | không | `'[]'::jsonb` |
| `study4_restore_used` | bool | không | `false` |
| `progress` | jsonb | có |  |
| `marked_questions` | jsonb | có |  |
| `current_part` | text | có |  |
| `parts_visited` | text[] | không | `'{}'::text[]` |
| `submit` | jsonb | có |  |
| `result_id` | text | có |  |
| `linked_exam_session_id` | uuid | có |  |
| `review_pages` | text[] | không | `'{}'::text[]` |
| `compat` | jsonb | có |  |
| `wall_clock_ms` | int8 | không | `0` |
| `visible_ms` | int8 | không | `0` |
| `hidden_ms` | int8 | không | `0` |
| `interaction_ms` | int8 | không | `0` |
| `audio_ms` | int8 | không | `0` |
| `idle_ms` | int8 | không | `0` |
| `estimated_focused_ms` | int8 | không | `0` |
| `suspended_ms` | int8 | không | `0` |
| `time_is_estimate` | bool | có |  |
| `intervals_approximate` | bool | không | `false` |
| `time_extra` | jsonb | có |  |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `source_device_id` | uuid | có |  |
| `revision` | int4 | không | `1` |
| `server_created_at` | timestamptz | không | `now()` |
| `server_updated_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `learning_sessions_pkey` PRIMARY KEY (user_id, session_id); `learning_sessions_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `learning_sessions_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `learning_sessions_one_completed_exam_per_result`, `learning_sessions_pkey`, `learning_sessions_user_change_idx`, `learning_sessions_user_started_idx`, `learning_sessions_user_test_idx`

### `eos.learning_time_intervals` — RLS bật

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `session_id` | uuid | không |  |
| `instance_id` | uuid | không |  |
| `interval_kind` | text | không |  |
| `starts_at` | timestamptz | không |  |
| `ends_at` | timestamptz | không |  |
| `approximate` | bool | không | `false` |

Khoá/ràng buộc: `learning_time_intervals_pkey` PRIMARY KEY (user_id, session_id, instance_id, interval_kind, starts_at); `learning_time_intervals_user_id_session_id_instance_id_fkey` FOREIGN KEY (user_id, session_id, instance_id) REFERENCES eos.learning_session_instances(user_id, session_id, instance_id) ON DELETE CASCADE

Index: `learning_time_intervals_pkey`, `learning_time_intervals_user_kind_start_idx`

### `eos.privacy_requests` — RLS bật

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `request_id` | uuid | không | `gen_random_uuid()` |
| `user_id` | uuid | có |  |
| `request_type` | text | không |  |
| `status` | text | không |  |
| `requested_at` | timestamptz | không | `now()` |
| `completed_at` | timestamptz | có |  |
| `affected` | jsonb | không | `'{}'::jsonb` |

Khoá/ràng buộc: `privacy_requests_pkey` PRIMARY KEY (request_id); `privacy_requests_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE SET NULL

Index: `privacy_requests_pkey`, `privacy_requests_user_idx`

### `eos.profiles` — RLS bật

> Hồ sơ người học tối thiểu. Không chứa email, số điện thoại hay định danh STUDY4.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `display_name` | text | có |  |
| `preferred_language` | text | không | `'vi'::text` |
| `timezone` | text | không | `'Asia/Ho_Chi_Minh'::text` |
| `learning_preferences` | jsonb | không | `'{}'::jsonb` |
| `data_generation` | int4 | không | `1` |
| `data_cleared_at` | timestamptz | có |  |
| `created_at` | timestamptz | không | `now()` |
| `updated_at` | timestamptz | không | `now()` |

Khoá/ràng buộc: `profiles_pkey` PRIMARY KEY (user_id); `profiles_user_id_fkey` FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE

Index: `profiles_pkey`

### `eos.review_items` — RLS bật

> Câu cần ôn (ReviewItem) do người dùng tự phân loại lỗi.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `review_item_id` | text | không |  |
| `session_id` | uuid | không |  |
| `result_id` | text | có |  |
| `test_id` | text | có |  |
| `qid` | text | có |  |
| `question_number` | int4 | có |  |
| `part_label` | text | có |  |
| `sources` | text[] | không | `'{}'::text[]` |
| `error_category` | text | có |  |
| `note` | text | không | `''::text` |
| `status` | text | không |  |
| `test_data` | bool | không | `false` |
| `test_data_reason` | text | có |  |
| `schema_version` | text | không |  |
| `client_created_at` | timestamptz | không |  |
| `client_updated_at` | timestamptz | không |  |
| `source_device_id` | uuid | có |  |
| `revision` | int4 | không | `1` |
| `server_created_at` | timestamptz | không | `now()` |
| `server_updated_at` | timestamptz | không | `now()` |
| `change_seq` | int8 | không |  |

Khoá/ràng buộc: `review_items_pkey` PRIMARY KEY (user_id, review_item_id); `review_items_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE; `review_items_user_id_source_device_id_fkey` FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id)

Index: `review_items_pkey`, `review_items_user_change_idx`, `review_items_user_session_idx`, `review_items_user_updated_idx`

### `eos.sync_batches` — RLS bật

> Biên nhận lô đồng bộ. Chỉ tồn tại khi giao dịch ingest đã COMMIT → ack chỉ có thật sau commit. Giữ có hạn (expires_at).

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `batch_id` | uuid | không |  |
| `device_id` | uuid | không |  |
| `batch_kind` | text | không | `'events'::text` |
| `request_hash` | text | không |  |
| `item_count` | int4 | không |  |
| `accepted_count` | int4 | không | `0` |
| `duplicate_count` | int4 | không | `0` |
| `rejected_count` | int4 | không | `0` |
| `received_at` | timestamptz | không | `now()` |
| `expires_at` | timestamptz | không |  |

Khoá/ràng buộc: `sync_batches_pkey` PRIMARY KEY (user_id, batch_id); `sync_batches_user_id_device_id_fkey` FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE CASCADE; `sync_batches_user_id_fkey` FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE

Index: `sync_batches_device_idx`, `sync_batches_expires_idx`, `sync_batches_pkey`

### `eos.sync_receipts` — RLS bật

> Kết quả từng mục trong lô. Không chứa payload — chỉ khoá, kết quả và mã lý do.

| Cột | Kiểu | Nullable | Default |
|---|---|---|---|
| `user_id` | uuid | không |  |
| `batch_id` | uuid | không |  |
| `item_index` | int4 | không |  |
| `item_key` | text | có |  |
| `outcome` | text | không |  |
| `reason` | text | có |  |
| `retryable` | bool | không | `false` |
| `ignored_fields` | text[] | không | `'{}'::text[]` |
| `current_revision` | int4 | có |  |

Khoá/ràng buộc: `sync_receipts_pkey` PRIMARY KEY (user_id, batch_id, item_index); `sync_receipts_user_id_batch_id_fkey` FOREIGN KEY (user_id, batch_id) REFERENCES eos.sync_batches(user_id, batch_id) ON DELETE CASCADE

Index: `sync_receipts_pkey`
