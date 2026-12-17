-- =====================================================================================================
-- ENGLISH OS Central Database v0.1.0 — Migration 0100: nền móng (schema eos, metadata, hàm kiểm tra dùng chung)
-- Tương thích: PostgreSQL 15+ (mục tiêu Supabase Postgres 17). Chỉ dùng tính năng có từ PG15.
-- Điều kiện trước: role Supabase `anon`, `authenticated`, `service_role` và schema `auth` (có sẵn trên Supabase;
--                   môi trường PostgreSQL thuần dùng scripts/supabase-compat-shim.sql — KHÔNG phải migration).
-- Roll-forward: migration mới, không sửa file này sau khi đã áp dụng.
-- An toàn dữ liệu: chỉ tạo đối tượng mới.
-- =====================================================================================================

create schema if not exists eos;
comment on schema eos is
  'ENGLISH OS Central Database — bộ nhớ học tập trung tâm. KHÔNG mở qua API ở Phase 4 (không có trong api.schemas). '
  'Mọi bảng có RLS; ghi dữ liệu chỉ qua hàm đã kiểm soát.';

revoke all on schema eos from public;
grant usage on schema eos to authenticated, service_role;

-- LƯU Ý QUYỀN HÀM: PostgreSQL mặc định cấp EXECUTE cho PUBLIC trên mọi hàm mới. "ALTER DEFAULT PRIVILEGES ... IN SCHEMA"
-- chỉ CỘNG THÊM vào mặc định toàn cục nên không thu hồi được quyền đó. Vì vậy mỗi migration tạo hàm phải tự REVOKE/GRANT
-- tường minh, và migration 0900 kết thúc bằng "revoke execute on all functions in schema eos from public, anon".
-- Bảng mới không có quyền mặc định cho PUBLIC (mặc định của PostgreSQL); quyền bảng được cấp tường minh ở 0600.

-- ---------------------------------------------------------------------------------------------- metadata
create table eos.db_meta (
  key        text primary key check (key ~ '^[a-z_]{1,40}$'),
  value      text not null check (char_length(value) <= 200),
  updated_at timestamptz not null default now()
);
comment on table eos.db_meta is 'Phiên bản database (độc lập với phiên bản extension) và dải schema client được hỗ trợ.';

insert into eos.db_meta (key, value) values
  ('db_version', '0.1.0'),
  ('client_schema_major', '1'),
  ('client_schema_min', '1.0.0'),
  ('client_schema_max_known', '1.2.0'),
  ('sync_max_batch_events', '50'),
  ('sync_max_batch_bytes', '1048576'),
  ('sync_max_event_bytes', '65536'),
  ('sync_receipt_retention_days', '30');

-- ---------------------------------------------------------------------------------------------- hàm kiểm tra
-- UUID theo đúng mẫu của DATA_SCHEMA.json (phiên bản 1–8, biến thể RFC 4122), chữ thường.
create function eos.is_client_uuid(p text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$ select p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' $$;

-- Định danh STUDY4 (testId, resultId, qid, partId): chuỗi số 1–15 chữ số. Lưu dạng TEXT, không bao giờ đổi sang số.
create function eos.is_study4_id(p text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$ select p ~ '^[0-9]{1,15}$' $$;

create function eos.is_schema_version(p text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$ select p ~ '^1\.[0-9]{1,3}\.[0-9]{1,3}$' $$;

-- Phân loại schemaVersion của client: known (1.0.x–1.2.x), future_minor (1.3+), incompatible_major, invalid.
create function eos.classify_schema_version(p text) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare m text[];
begin
  if p is null then return 'invalid'; end if;
  m := regexp_match(p, '^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$');
  if m is null then return 'invalid'; end if;
  if m[1]::int <> 1 then return 'incompatible_major'; end if;
  if m[2]::int <= 2 then return 'known'; end if;
  return 'future_minor';
end $$;

-- Tên khoá nhạy cảm — cùng danh sách với DATA_SCHEMA.json (Payload.propertyNames.not.pattern), không phân biệt hoa thường.
create function eos.is_forbidden_key(p text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select p ~* '(password|passwd|cookie|token|secret|csrf|xsrf|authorization|apikey|api_key|credential|answerkey|correctanswer|transcript|explanation|innerhtml|outerhtml|userid|email|phone|__proto__|constructor|prototype)'
$$;

-- Tên khoá hợp lệ: 1–80 ký tự, không ký tự điều khiển, không < >, không nhạy cảm.
create function eos.is_safe_key(p text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select p is not null and char_length(p) between 1 and 80 and p !~ '[[:cntrl:]<>]' and not eos.is_forbidden_key(p)
$$;

-- Kiểm tra giá trị JSON an toàn (tương đương SafeValue của DATA_SCHEMA.json): chuỗi ≤ 2000 ký tự, mảng ≤ 500 phần tử,
-- object ≤ 60 khoá (tên khoá an toàn), số trong ±1e13, độ sâu ≤ 12. Trả NULL nếu hợp lệ, ngược lại trả mã lỗi.
create function eos.safe_json_error(p jsonb, p_depth int default 1) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare
  k text; v jsonb; e text; n int;
begin
  if p_depth > 12 then return 'too_deep'; end if;
  case jsonb_typeof(p)
    when 'null', 'boolean' then return null;
    when 'number' then
      if (p #>> '{}')::numeric not between -10000000000000 and 10000000000000 then return 'number_out_of_range'; end if;
      return null;
    when 'string' then
      if char_length(p #>> '{}') > 2000 then return 'string_too_long'; end if;
      return null;
    when 'array' then
      if jsonb_array_length(p) > 500 then return 'array_too_long'; end if;
      for v in select x from jsonb_array_elements(p) as t(x) loop
        e := eos.safe_json_error(v, p_depth + 1);
        if e is not null then return e; end if;
      end loop;
      return null;
    when 'object' then
      select count(*) into n from jsonb_object_keys(p);
      if n > 60 then return 'too_many_keys'; end if;
      for k, v in select key, value from jsonb_each(p) loop
        if not eos.is_safe_key(k) then
          if eos.is_forbidden_key(k) then return 'sensitive_key'; end if;
          return 'invalid_key';
        end if;
        e := eos.safe_json_error(v, p_depth + 1);
        if e is not null then return e; end if;
      end loop;
      return null;
    else return 'invalid_json';
  end case;
end $$;

-- Payload của event: phải là object hợp lệ theo safe_json_error.
create function eos.payload_error(p jsonb) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'object' then 'payload_not_object'
    when pg_column_size(p) > 32768 then 'payload_too_large'
    else eos.safe_json_error(p)
  end
$$;

create function eos.is_safe_json(p jsonb) returns boolean
language sql immutable parallel safe set search_path = ''
as $$ select p is null or eos.safe_json_error(p) is null $$;

-- Unix epoch (ms) của client → timestamptz. Ngoài khoảng 2000-01-01 … 2100-01-01 → NULL (gây lỗi ở ràng buộc NOT NULL / kiểm tra).
create function eos.ms_to_ts(p numeric) returns timestamptz
language sql immutable parallel safe set search_path = ''
as $$
  select case when p is null or p < 946684800000 or p > 4102444800000 then null
              else to_timestamp(p / 1000.0) end
$$;

-- Lấy epoch ms từ JSON: chỉ chấp nhận kiểu number.
create function eos.json_ms(p jsonb) returns numeric
language sql immutable parallel safe set search_path = ''
as $$ select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric else null end $$;

-- Chuỗi JSON (chỉ chấp nhận kiểu string; số bị từ chối để không biến testId thành số thực).
create function eos.json_text(p jsonb) returns text
language sql immutable parallel safe set search_path = ''
as $$ select case when jsonb_typeof(p) = 'string' then p #>> '{}' else null end $$;

-- Mọi phần tử mảng text khớp mẫu.
create function eos.all_match(p text[], p_pattern text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$ select coalesce(bool_and(x ~ p_pattern), true) from unnest(p) as t(x) $$;

-- Mảng text từ JSON array of strings (NULL nếu không phải mảng hoặc có phần tử không phải chuỗi).
create function eos.json_text_array(p jsonb) returns text[]
language plpgsql immutable parallel safe set search_path = ''
as $$
declare out text[] := '{}'; v jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) <> 'array' then return null; end if;
  for v in select x from jsonb_array_elements(p) as t(x) loop
    if jsonb_typeof(v) <> 'string' then return null; end if;
    out := out || (v #>> '{}');
  end loop;
  return out;
end $$;

-- Thời điểm ISO-8601 của client: phải parse được (ngày không tồn tại như 2026-02-30 bị từ chối).
create function eos.try_timestamptz(p text) returns timestamptz
language plpgsql stable parallel safe set search_path = ''
as $$
begin
  if p is null or char_length(p) > 40 or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' then return null; end if;
  return p::timestamptz;
exception when others then
  return null;
end $$;

-- Chuẩn hoá tiêu đề kiến thức — tương đương SessionTracker.knowledgeKey (v0.2.0): chữ thường, NFC, gộp khoảng trắng,
-- bỏ dấu câu cuối. Dùng để phát hiện trùng.
create function eos.knowledge_title_key(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(lower(normalize(coalesce(p, ''), NFC)), '\s+', ' ', 'g'), '[\s.,;:!?…]+$', ''))
$$;

-- sha256 hex của jsonb (biểu diễn văn bản của jsonb là chuẩn hoá: khoá được sắp xếp, không trùng).
create function eos.jsonb_sha256(p jsonb) returns text
language sql immutable parallel safe set search_path = ''
as $$ select encode(sha256(convert_to(p::text, 'UTF8')), 'hex') $$;

-- Danh sách loại event (giữ nguyên taxonomy của extension v0.2.0 — DATA_SCHEMA.json Event.eventType).
-- HEARTBEAT không có ở đây: extension không lưu nó thành Event (EPHEMERAL_EVENTS).
create function eos.event_types() returns text[]
language sql immutable parallel safe set search_path = ''
as $$
  select array['PAGE_ENTERED','PAGE_LEFT','PAGE_HIDDEN','PAGE_VISIBLE','PART_CHANGED','QUESTION_ANSWERED','QUESTION_MARKED',
               'QUESTION_UNMARKED','PROGRESS_RECOUNTED','AUDIO_PLAY','AUDIO_PAUSE','AUDIO_ENDED','STUDY4_RESTORE_CLICKED',
               'SUBMIT_INTENT','SUBMIT_DIALOG_OPENED','SUBMIT_CANCELED','SUBMIT_NAVIGATION','QUESTION_REVIEWED','SESSION_STARTED',
               'SESSION_RESUMED','SESSION_INTERRUPTED','EXAM_SUBMITTED','RESULT_VIEWED','RESULT_OBSERVED','RESULT_PARSED',
               'REVIEW_STARTED','REVIEW_STATUS_PARSED','NOTE_SAVED','REVIEW_ITEM_SAVED','KNOWLEDGE_SAVED','KNOWLEDGE_DELETED',
               'RESULT_MANUAL_ENTRY','SESSION_TEST_DATA_FLAGGED']::text[]
$$;

create function eos.page_types() returns text[]
language sql immutable parallel safe set search_path = ''
as $$
  select array['HOME','TEST_LIST','TEST_INFO','EXAM_PRACTICE','EXAM_FULL','EXAM_V2','EXAM_RETAKE','RESULT','REVIEW',
               'REVIEW_EMBED','ANALYTICS','ACCOUNT','AUTH','ERROR','UNKNOWN','NOT_STUDY4']::text[]
$$;

-- Trạng thái trường dữ liệu (fieldStatus) — phân biệt rõ đã thu / suy ra / tự nhập / thiếu / không thu / chưa xác minh.
create function eos.field_status_values() returns text[]
language sql immutable parallel safe set search_path = ''
as $$ select array['verified','derived','missing','unverified','manual','not_collected','undefined']::text[] $$;

-- ResultSummary hợp lệ: đủ khoá bắt buộc, giá trị số hoặc null (KHÔNG thay null bằng 0), điểm quy đổi luôn null ở v0.1.0,
-- fieldStatus thuộc enum, source thuộc enum.
create function eos.result_summary_error(p jsonb) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare
  k text;
  numeric_keys text[] := array['totalQuestions','correctCount','wrongCount','skippedCount','attemptedCount',
    'study4ReportedAccuracy','attemptedAccuracy','overallAccuracy','completionDurationSec','scaledScore','listeningScore','readingScore'];
  allowed text[] := numeric_keys || array['fieldStatus','consistency','source','parserVersion','selectorVersion'];
begin
  if p is null or jsonb_typeof(p) <> 'object' then return 'summary_not_object'; end if;
  for k in select jsonb_object_keys(p) loop
    if not (k = any(allowed)) then return 'summary_unknown_field'; end if;
  end loop;
  foreach k in array numeric_keys loop
    if not (p ? k) then return 'summary_missing_field'; end if;
    if jsonb_typeof(p -> k) not in ('number', 'null') then return 'summary_not_number'; end if;
    if jsonb_typeof(p -> k) = 'number' and (p ->> k)::numeric not between -1000000000 and 1000000000 then return 'summary_out_of_range'; end if;
  end loop;
  -- Không suy ra điểm quy đổi (TOEIC/IELTS) — giữ null cho tới khi có nguồn được phép và đã xác minh.
  if jsonb_typeof(p -> 'scaledScore') <> 'null' or jsonb_typeof(p -> 'listeningScore') <> 'null'
     or jsonb_typeof(p -> 'readingScore') <> 'null' then
    return 'scaled_score_not_allowed';
  end if;
  if not (p ? 'fieldStatus') or jsonb_typeof(p -> 'fieldStatus') <> 'object' then return 'summary_missing_field_status'; end if;
  for k in select jsonb_object_keys(p -> 'fieldStatus') loop
    if not (k = any(numeric_keys)) then return 'field_status_unknown_key'; end if;
    if jsonb_typeof(p -> 'fieldStatus' -> k) <> 'string' or not ((p -> 'fieldStatus' ->> k) = any(eos.field_status_values())) then
      return 'field_status_invalid';
    end if;
  end loop;
  if not (p ? 'source') or (p ->> 'source') not in ('study4_result_page', 'manual_entry', 'manual', 'not_collected') then
    return 'summary_invalid_source';
  end if;
  if p ? 'consistency' and jsonb_typeof(p -> 'consistency') <> 'object' then return 'summary_invalid_consistency'; end if;
  if p ? 'parserVersion' and jsonb_typeof(p -> 'parserVersion') not in ('string', 'null') then return 'summary_invalid_parser_version'; end if;
  if p ? 'selectorVersion' and jsonb_typeof(p -> 'selectorVersion') not in ('string', 'null') then return 'summary_invalid_selector_version'; end if;
  return null;
end $$;

-- compat (Session.compat, schema 1.2.0): enum chặt chẽ.
create function eos.compat_error(p jsonb) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare k text;
begin
  if p is null then return null; end if;
  if jsonb_typeof(p) <> 'object' then return 'compat_not_object'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('examFamily', 'section', 'layoutFamily', 'supportLevel', 'source') then return 'compat_unknown_field'; end if;
  end loop;
  if (p ->> 'examFamily') is null or (p ->> 'examFamily') not in ('TOEIC', 'IELTS', 'OTHER', 'UNKNOWN') then return 'compat_invalid'; end if;
  if (p ->> 'layoutFamily') is null or (p ->> 'layoutFamily') not in ('TOEIC_DEFAULT', 'TOEIC_V2', 'IELTS_LISTENING', 'IELTS_READING',
      'IELTS_WRITING', 'IELTS_OTHER', 'DEFAULT_UNKNOWN_EXAM', 'OTHER', 'NONE') then return 'compat_invalid'; end if;
  if (p ->> 'supportLevel') is null or (p ->> 'supportLevel') not in ('SUPPORTED', 'LIMITED_SUPPORT', 'UNVERIFIED', 'NOT_APPLICABLE') then return 'compat_invalid'; end if;
  if (p ->> 'source') is null or (p ->> 'source') not in ('detection', 'migration') then return 'compat_invalid'; end if;
  if p ? 'section' and jsonb_typeof(p -> 'section') <> 'null' and (p ->> 'section') not in ('LISTENING', 'READING', 'WRITING', 'SPEAKING') then
    return 'compat_invalid';
  end if;
  return null;
end $$;

-- Người dùng hiện tại (từ JWT đã xác thực). KHÔNG BAO GIỜ lấy user_id từ payload của client.
create function eos.require_user() returns uuid
language plpgsql stable set search_path = ''
as $$
declare uid uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'eos:not_authenticated' using errcode = '42501';
  end if;
  return uid;
end $$;

grant execute on function
  eos.is_client_uuid(text), eos.is_study4_id(text), eos.is_schema_version(text), eos.classify_schema_version(text),
  eos.is_forbidden_key(text), eos.is_safe_key(text), eos.safe_json_error(jsonb, int), eos.payload_error(jsonb),
  eos.is_safe_json(jsonb), eos.ms_to_ts(numeric), eos.json_ms(jsonb), eos.json_text(jsonb), eos.all_match(text[], text),
  eos.json_text_array(jsonb), eos.try_timestamptz(text), eos.knowledge_title_key(text), eos.jsonb_sha256(jsonb),
  eos.event_types(), eos.page_types(), eos.field_status_values(), eos.result_summary_error(jsonb), eos.compat_error(jsonb),
  eos.require_user()
to authenticated, service_role;
