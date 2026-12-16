-- =====================================================================================================
-- Migration 0400: kết quả thi + nguồn gốc, ghi chú, câu cần ôn, kho kiến thức (Learning Memory), thẻ
-- Không có cột điểm quy đổi riêng: ResultSummary giữ scaledScore/listeningScore/readingScore = null (kiểm tra ở eos.result_summary_error).
-- Kiến thức chỉ do người dùng tạo (origin = 'user'); không có dữ liệu AI, không embedding, không lặp lại ngắt quãng.
-- Roll-forward only.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- helpers
-- Knowledge.fields: object, tối đa 20 khóa an toàn, mỗi giá trị là chuỗi ≤ 1000 ký tự (khớp DATA_SCHEMA.json).
create function eos.knowledge_fields_error(p jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; n int := 0;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return 'fields_not_object'; end if;
  for k, v in select * from jsonb_each(p) loop
    n := n + 1;
    if n > 20 then return 'fields_too_many_keys'; end if;
    if eos.is_forbidden_key(k) then return 'fields_forbidden_key'; end if;
    if not eos.is_safe_key(k) then return 'fields_unsafe_key'; end if;
    if jsonb_typeof(v) <> 'string' then return 'fields_value_not_string'; end if;
    if char_length(v #>> '{}') > 1000 then return 'fields_value_too_long'; end if;
  end loop;
  return null;
end $$;
grant execute on function eos.knowledge_fields_error(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------- exam results
create table eos.exam_results (
  user_id               uuid not null references eos.profiles (user_id) on delete cascade,
  result_uid            uuid not null default gen_random_uuid(),
  -- Không gian tên nguồn: 'study4' (resultId của STUDY4, chuỗi số) hoặc 'manual' (nhập tay, không có resultId bên ngoài).
  source_namespace      text not null default 'study4' check (source_namespace in ('study4', 'manual')),
  external_result_id    text check (external_result_id is null or eos.is_study4_id(external_result_id)),
  test_id               text check (test_id is null or eos.is_study4_id(test_id)),
  test_title            text check (test_title is null or char_length(test_title) <= 300),
  mode_hint             text check (mode_hint is null or mode_hint in ('PRACTICE', 'FULL')),
  origin                text not null check (origin in ('submitted', 'observed', 'observed_review', 'user_linked', 'manual', 'imported')),
  session_id            uuid,
  candidate_session_ids uuid[] not null default '{}' check (cardinality(candidate_session_ids) <= 5),
  review_session_ids    uuid[] not null default '{}' check (cardinality(review_session_ids) <= 30),
  linked_at             timestamptz,
  first_seen_at         timestamptz not null,
  summary               jsonb not null check (eos.result_summary_error(summary) is null),
  manual_summary        jsonb check (manual_summary is null or eos.result_summary_error(manual_summary) is null),
  summary_status        text not null check (summary_status in ('not_collected', 'collected', 'manual')),
  tag_stats             jsonb check (tag_stats is null or (jsonb_typeof(tag_stats) = 'object' and pg_column_size(tag_stats) <= 131072
                                                           and eos.is_safe_json(tag_stats))),
  question_statuses     jsonb check (question_statuses is null or (jsonb_typeof(question_statuses) = 'object'
                                     and pg_column_size(question_statuses) <= 262144)),
  test_data             boolean not null default false,
  test_data_reason      text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  schema_version        text not null check (eos.is_schema_version(schema_version)),
  client_created_at     timestamptz,
  client_updated_at     timestamptz,
  source_device_id      uuid,
  revision              integer not null default 1 check (revision >= 1),
  server_created_at     timestamptz not null default now(),
  server_updated_at     timestamptz not null default now(),
  primary key (user_id, result_uid),
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id),
  check ((source_namespace = 'study4') = (external_result_id is not null)),
  check (source_namespace <> 'study4' or test_id is not null)
);
comment on table eos.exam_results is
  'Kết quả thi. Một kết quả STUDY4 = một bản ghi theo (user, namespace, resultId) → không đếm một kết quả thành nhiều bài.';
create unique index exam_results_external_uq on eos.exam_results (user_id, source_namespace, external_result_id)
  where external_result_id is not null;
create index exam_results_user_session_idx on eos.exam_results (user_id, session_id) where session_id is not null;
create index exam_results_user_first_seen_idx on eos.exam_results (user_id, first_seen_at desc);

-- ---------------------------------------------------------------------------------------------- notes
create table eos.learning_notes (
  user_id           uuid not null references eos.profiles (user_id) on delete cascade,
  note_id           uuid not null,
  session_id        uuid not null,
  test_id           text check (test_id is null or eos.is_study4_id(test_id)),
  result_id         text check (result_id is null or eos.is_study4_id(result_id)),
  scope             text not null check (scope in ('session', 'question')),
  qid               text check (qid is null or eos.is_study4_id(qid)),
  question_number   integer check (question_number is null or question_number between 0 and 1000000000),
  body              text not null check (char_length(body) <= 5000),
  test_data         boolean not null default false,
  test_data_reason  text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  schema_version    text not null check (eos.is_schema_version(schema_version)),
  client_created_at timestamptz not null,
  client_updated_at timestamptz not null,
  source_device_id  uuid,
  revision          integer not null default 1 check (revision >= 1),
  server_created_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  primary key (user_id, note_id),
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id)
);
comment on table eos.learning_notes is 'Ghi chú cá nhân do người dùng tự viết (Note).';
create index learning_notes_user_session_idx on eos.learning_notes (user_id, session_id);
create index learning_notes_user_result_idx on eos.learning_notes (user_id, result_id) where result_id is not null;

-- ---------------------------------------------------------------------------------------------- review items
create table eos.review_items (
  user_id           uuid not null references eos.profiles (user_id) on delete cascade,
  review_item_id    text not null check (char_length(review_item_id) <= 80 and review_item_id ~ '^[0-9A-Za-z-]{1,40}:[0-9A-Za-z]{1,20}$'),
  session_id        uuid not null,
  result_id         text check (result_id is null or eos.is_study4_id(result_id)),
  test_id           text check (test_id is null or eos.is_study4_id(test_id)),
  qid               text check (qid is null or eos.is_study4_id(qid)),
  question_number   integer check (question_number is null or question_number between 0 and 1000000000),
  part_label        text check (part_label is null or char_length(part_label) <= 80),
  sources           text[] not null default '{}' check (cardinality(sources) <= 5
                    and sources <@ array['marked', 'wrong', 'unanswered', 'manual', 'saved']),
  error_category    text check (error_category is null or error_category in ('VOCABULARY', 'GRAMMAR', 'PARAPHRASE', 'TRAP',
                    'LISTENING_MISS', 'READING_MISS', 'TIME_PRESSURE', 'CARELESS', 'GUESS', 'OTHER')),
  note              text not null default '' check (char_length(note) <= 2000),
  status            text not null check (status in ('todo', 'done')),
  test_data         boolean not null default false,
  test_data_reason  text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  schema_version    text not null check (eos.is_schema_version(schema_version)),
  client_created_at timestamptz not null,
  client_updated_at timestamptz not null,
  source_device_id  uuid,
  revision          integer not null default 1 check (revision >= 1),
  server_created_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  primary key (user_id, review_item_id),
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id)
);
comment on table eos.review_items is 'Câu cần ôn (ReviewItem) do người dùng tự phân loại lỗi.';
create index review_items_user_session_idx on eos.review_items (user_id, session_id);
create index review_items_user_updated_idx on eos.review_items (user_id, client_updated_at desc);

-- ---------------------------------------------------------------------------------------------- knowledge
create table eos.knowledge_entries (
  user_id                  uuid not null references eos.profiles (user_id) on delete cascade,
  knowledge_id             uuid not null,
  type                     text not null check (type in ('vocabulary', 'grammar', 'collocation', 'paraphrase', 'tip',
                                                         'errorPattern', 'personalNote')),
  title                    text not null default '' check (char_length(title) <= 200),
  title_key                text generated always as (eos.knowledge_title_key(title)) stored,
  fields                   jsonb not null default '{}'::jsonb check (eos.knowledge_fields_error(fields) is null),
  note                     text not null default '' check (char_length(note) <= 3000),
  error_category           text check (error_category is null or char_length(error_category) <= 40),
  source_session_id        uuid,
  source_test_id           text check (source_test_id is null or eos.is_study4_id(source_test_id)),
  source_result_id         text check (source_result_id is null or eos.is_study4_id(source_result_id)),
  source_qid               text check (source_qid is null or eos.is_study4_id(source_qid)),
  source_question_number   integer check (source_question_number is null or source_question_number between 0 and 1000000000),
  source_part_label        text check (source_part_label is null or char_length(source_part_label) <= 80),
  mastery_level            smallint not null check (mastery_level between 0 and 5),
  mastery_label            text check (mastery_label is null or mastery_label in ('Mới gặp', 'Đã xem', 'Đang làm quen', 'Khá quen', 'Tự tin', 'Vững vàng')),
  mastery_review_count     integer check (mastery_review_count is null or mastery_review_count between 0 and 1000000),
  mastery_last_reviewed_at timestamptz,
  origin                   text not null default 'user' check (origin in ('user')),
  test_data                boolean not null default false,
  test_data_reason         text check (test_data_reason is null or char_length(test_data_reason) <= 60),
  schema_version           text not null default '1.0.0' check (eos.is_schema_version(schema_version)),
  client_created_at        timestamptz not null,
  client_updated_at        timestamptz not null,
  source_device_id         uuid,
  revision                 integer not null default 1 check (revision >= 1),
  server_created_at        timestamptz not null default now(),
  server_updated_at        timestamptz not null default now(),
  primary key (user_id, knowledge_id),
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id)
);
comment on table eos.knowledge_entries is
  'Kho kiến thức cá nhân (Knowledge) — nền tảng Learning Memory. Chỉ người dùng tạo; không sao chép đề/transcript/lời giải.';
create index knowledge_user_type_idx on eos.knowledge_entries (user_id, type, client_updated_at desc);
create index knowledge_user_title_key_idx on eos.knowledge_entries (user_id, type, title_key) where title_key <> '';
create index knowledge_user_source_session_idx on eos.knowledge_entries (user_id, source_session_id) where source_session_id is not null;

-- ---------------------------------------------------------------------------------------------- tags
create table eos.knowledge_tags (
  user_id    uuid not null references eos.profiles (user_id) on delete cascade,
  tag_id     uuid not null default gen_random_uuid(),
  label      text not null check (char_length(label) between 1 and 40 and label !~ '[[:cntrl:]<>]'),
  label_key  text generated always as (lower(normalize(btrim(label), NFC))) stored,
  created_at timestamptz not null default now(),
  primary key (user_id, tag_id),
  unique (user_id, label_key)
);
comment on table eos.knowledge_tags is 'Thẻ do người dùng đặt, dùng chung giữa nhiều mục kiến thức.';

create table eos.knowledge_entry_tags (
  user_id      uuid not null,
  knowledge_id uuid not null,
  tag_id       uuid not null,
  position     smallint not null check (position between 0 and 9),
  primary key (user_id, knowledge_id, tag_id),
  unique (user_id, knowledge_id, position),
  foreign key (user_id, knowledge_id) references eos.knowledge_entries (user_id, knowledge_id) on delete cascade,
  foreign key (user_id, tag_id) references eos.knowledge_tags (user_id, tag_id) on delete cascade
);
create index knowledge_entry_tags_tag_idx on eos.knowledge_entry_tags (user_id, tag_id);
