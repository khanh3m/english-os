-- =====================================================================================================
-- Migration 0300: phiên học, instance, khoảng thời gian, kho event
-- Chiến lược: Event là đơn vị đồng bộ BẤT BIẾN; Session là ẢNH CHỤP THỰC THỂ đã kiểm tra (không tái dựng hoàn toàn từ event —
-- xem DATA_CONTRACT_MAPPING.md §ma trận tái dựng). Liên kết chéo do client sinh (sessionId trong event/kết quả/ghi chú) là
-- liên kết MỀM (không FK) vì dữ liệu offline-first có thể đến lệch thứ tự; quan hệ do máy chủ sở hữu dùng FK cứng.
-- Mọi khoá chính bắt đầu bằng user_id: tính duy nhất theo chủ sở hữu, không có va chạm/rò rỉ giữa người dùng.
-- Roll-forward only.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- sessions
create table eos.learning_sessions (
  user_id                uuid not null references eos.profiles (user_id) on delete cascade,
  session_id             uuid not null,
  kind                   text not null check (kind in ('EXAM', 'REVIEW', 'VISIT', 'PERSONAL')),
  status                 text not null check (status in ('ACTIVE', 'SUBMIT_PENDING', 'COMPLETED', 'INTERRUPTED', 'ENDED')),
  start_kind             text not null check (start_kind in ('NEW', 'RELOAD', 'BACK_FORWARD', 'BFCACHE', 'RESTORED_STATE')),
  end_reason             text check (end_reason is null or char_length(end_reason) <= 60),
  schema_version         text not null check (eos.is_schema_version(schema_version)),
  selector_version       text check (selector_version is null or char_length(selector_version) <= 80),
  client_created_at      timestamptz not null,
  client_updated_at      timestamptz not null,
  started_at             timestamptz,
  last_seen_at           timestamptz,
  ended_at               timestamptz,
  test_id                text check (test_id is null or eos.is_study4_id(test_id)),
  test_title             text check (test_title is null or char_length(test_title) <= 300),
  mode                   text check (mode is null or mode in ('PRACTICE', 'FULL')),
  layout                 text check (layout is null or char_length(layout) <= 40),
  part_ids               text[] not null default '{}' check (cardinality(part_ids) <= 20 and eos.all_match(part_ids, '^[0-9]{1,15}$')),
  exam_key               text check (exam_key is null or char_length(exam_key) <= 300),
  time_limit_min         numeric check (time_limit_min is null or time_limit_min between 0 and 1000),
  tracking_level         text check (tracking_level is null or tracking_level in ('full', 'time_only')),
  exam_started           boolean,
  reload_count           integer not null default 0 check (reload_count between 0 and 1000000),
  concurrent_with        uuid[] not null default '{}' check (cardinality(concurrent_with) <= 200),
  link_candidates        jsonb not null default '[]'::jsonb
                         check (jsonb_typeof(link_candidates) = 'array' and jsonb_array_length(link_candidates) <= 200
                                and pg_column_size(link_candidates) <= 32768 and eos.is_safe_json(link_candidates)),
  result_candidates      jsonb not null default '[]'::jsonb
                         check (jsonb_typeof(result_candidates) = 'array' and jsonb_array_length(result_candidates) <= 5
                                and pg_column_size(result_candidates) <= 8192 and eos.is_safe_json(result_candidates)),
  study4_restore_used    boolean not null default false,
  progress               jsonb check (progress is null or (jsonb_typeof(progress) = 'object' and pg_column_size(progress) <= 2048
                                                           and eos.is_safe_json(progress))),
  marked_questions       jsonb check (marked_questions is null or (jsonb_typeof(marked_questions) = 'object'
                                      and pg_column_size(marked_questions) <= 262144)),
  current_part           text check (current_part is null or char_length(current_part) <= 80),
  parts_visited          text[] not null default '{}' check (cardinality(parts_visited) <= 50),
  submit                 jsonb check (submit is null or (jsonb_typeof(submit) = 'object' and pg_column_size(submit) <= 16384
                                                         and eos.is_safe_json(submit))),
  result_id              text check (result_id is null or eos.is_study4_id(result_id)),
  linked_exam_session_id uuid,
  review_pages           text[] not null default '{}' check (cardinality(review_pages) <= 2 and review_pages <@ array['RESULT', 'REVIEW']),
  compat                 jsonb check (eos.compat_error(compat) is null),
  -- TimeStats (đơn vị ms). Đo trực tiếp: wall/visible/hidden/audio/suspended. Ước tính: interaction/idle/estimated_focused.
  wall_clock_ms          bigint not null default 0 check (wall_clock_ms between 0 and 1000000000000),
  visible_ms             bigint not null default 0 check (visible_ms between 0 and 1000000000000),
  hidden_ms              bigint not null default 0 check (hidden_ms between 0 and 1000000000000),
  interaction_ms         bigint not null default 0 check (interaction_ms between 0 and 1000000000000),
  audio_ms               bigint not null default 0 check (audio_ms between 0 and 1000000000000),
  idle_ms                bigint not null default 0 check (idle_ms between 0 and 1000000000000),
  estimated_focused_ms   bigint not null default 0 check (estimated_focused_ms between 0 and 1000000000000),
  suspended_ms           bigint not null default 0 check (suspended_ms between 0 and 1000000000000),
  time_is_estimate       boolean,
  intervals_approximate  boolean not null default false,
  time_extra             jsonb check (time_extra is null or (jsonb_typeof(time_extra) = 'object' and pg_column_size(time_extra) <= 4096
                                                             and eos.is_safe_json(time_extra))),
  test_data              boolean not null default false,
  test_data_reason       text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  -- Siêu dữ liệu máy chủ (không do client đặt).
  source_device_id       uuid,
  revision               integer not null default 1 check (revision >= 1),
  server_created_at      timestamptz not null default now(),
  server_updated_at      timestamptz not null default now(),
  primary key (user_id, session_id),
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id),
  check (ended_at is null or started_at is null or ended_at >= started_at)
);
comment on table eos.learning_sessions is 'Ảnh chụp phiên học (Session) đã kiểm tra. tabId/tabIds/lastTabId KHÔNG được lưu (định danh tạm thời của Chrome).';
create index learning_sessions_user_started_idx on eos.learning_sessions (user_id, started_at desc);
create index learning_sessions_user_test_idx on eos.learning_sessions (user_id, test_id) where test_id is not null;
-- Một kết quả không thể là bằng chứng hoàn thành cho hai phiên làm bài.
create unique index learning_sessions_one_completed_exam_per_result
  on eos.learning_sessions (user_id, result_id) where kind = 'EXAM' and status = 'COMPLETED' and result_id is not null;

-- ---------------------------------------------------------------------------------------------- instances
-- Một lần tải trang trong phiên (Session.instances). Không lưu tabId / navType.
create table eos.learning_session_instances (
  user_id               uuid not null,
  session_id            uuid not null,
  instance_id           uuid not null,
  started_at            timestamptz,
  last_seen_at          timestamptz,
  ended_at              timestamptz,
  has_time              boolean not null default false,
  has_intervals         boolean not null default false,
  intervals_approximate boolean not null default false,
  visible_ms            bigint check (visible_ms is null or visible_ms between 0 and 1000000000000),
  estimated_focused_ms  bigint check (estimated_focused_ms is null or estimated_focused_ms between 0 and 1000000000000),
  primary key (user_id, session_id, instance_id),
  foreign key (user_id, session_id) references eos.learning_sessions (user_id, session_id) on delete cascade
);

-- ---------------------------------------------------------------------------------------------- time intervals
-- Khoảng thời gian tuyệt đối (UTC) — nền tảng tính thời gian học KHÔNG TRÙNG LẶP (hợp các khoảng).
-- visible = tab hiển thị (đo trực tiếp); focus = ước tính tập trung (suy từ tương tác) — không phải đo trực tiếp.
create table eos.learning_time_intervals (
  user_id       uuid not null,
  session_id    uuid not null,
  instance_id   uuid not null,
  interval_kind text not null check (interval_kind in ('visible', 'focus')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  approximate   boolean not null default false,
  primary key (user_id, session_id, instance_id, interval_kind, starts_at),
  foreign key (user_id, session_id, instance_id)
    references eos.learning_session_instances (user_id, session_id, instance_id) on delete cascade,
  check (ends_at >= starts_at),
  check (ends_at - starts_at <= interval '24 hours')
);
create index learning_time_intervals_user_kind_start_idx on eos.learning_time_intervals (user_id, interval_kind, starts_at);

-- ---------------------------------------------------------------------------------------------- events
create table eos.learning_events (
  user_id             uuid not null references eos.profiles (user_id) on delete cascade,
  event_id            uuid not null,
  idempotency_key     uuid not null,
  session_id          uuid not null,
  sequence            integer not null check (sequence between 1 and 1000000000),
  -- Thứ tự cục bộ của MỘT thiết bị. Không so sánh giữa các thiết bị.
  global_seq          bigint not null check (global_seq between 1 and 1000000000000),
  imported_global_seq bigint check (imported_global_seq is null or imported_global_seq between 0 and 1000000000000),
  local_seq           integer check (local_seq is null or local_seq between 0 and 1000000000),
  schema_version      text not null check (eos.is_schema_version(schema_version)),
  selector_version    text not null check (char_length(selector_version) <= 80),
  event_type          text not null check (event_type = any (eos.event_types())),
  client_ts           timestamptz not null,
  client_created_at   timestamptz,
  test_id             text check (test_id is null or eos.is_study4_id(test_id)),
  result_id           text check (result_id is null or eos.is_study4_id(result_id)),
  page_type           text check (page_type is null or page_type = any (eos.page_types())),
  instance_id         uuid,
  source              text check (source is null or source in ('content', 'outbox', 'background', 'sidepanel', 'import')),
  payload             jsonb not null check (eos.payload_error(payload) is null),
  -- sha256 của các trường BẤT BIẾN (xem eos.event_content_hash). Cùng eventId + khác hash = xung đột, không ghi đè.
  content_hash        text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  test_data           boolean not null default false,
  test_data_reason    text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  device_id           uuid not null,
  batch_id            uuid,
  received_at         timestamptz not null default now(),
  primary key (user_id, event_id),
  check (idempotency_key = event_id),
  foreign key (user_id, device_id) references eos.devices (user_id, device_id)
);
comment on table eos.learning_events is
  'Kho event bất biến. Không bao giờ ghi đè khi gửi lại. client_ts là đồng hồ client (không tuyệt đối); received_at là đồng hồ máy chủ.';
create index learning_events_session_seq_idx on eos.learning_events (user_id, session_id, sequence);
create index learning_events_user_client_ts_idx on eos.learning_events (user_id, client_ts);
create index learning_events_device_seq_idx on eos.learning_events (user_id, device_id, global_seq);
