-- ENGLISH OS Central Database v0.2.0 — Migration 0010 (Phase 5): hỗ trợ backend & đồng bộ hai chiều.
-- Migration TIẾN: không sửa 9 migration đã áp dụng. Chỉ thêm đối tượng mới và thay (create or replace) hàm nội bộ
-- batch_receipt với cùng chữ ký để trả thêm `revisions`.
--
-- Nội dung:
--   1. Vai trò đăng nhập tối thiểu `eos_api` cho backend: NOLOGIN + NOINHERIT, chỉ là thành viên của `authenticated`.
--      Mật khẩu / quyền LOGIN được đặt THỦ CÔNG ngoài repo (xem SUPABASE_SETUP_GUIDE.md). Backend chỉ có thể
--      `SET LOCAL ROLE authenticated` trong từng giao dịch → mọi quyền đi qua RLS + hàm SECURITY DEFINER sẵn có.
--   2. Con trỏ thay đổi theo người dùng (`change_seq`) cho thực thể + bia mộ → kéo tăng dần từ máy chủ về thiết bị.
--      Bộ đếm theo người dùng khoá dòng → thứ tự change_seq của MỘT người dùng = thứ tự commit (không bỏ sót).
--   3. Giới hạn tốc độ lưu trong DB (cửa sổ cố định, nhất quán toàn cục giữa các instance backend).
--   4. Hàm đọc cho backend: kéo thực thể (định dạng client), kéo bia mộ, trạng thái đồng bộ, xuất dữ liệu phân trang.
--   5. Bảo trì: dọn bộ đếm tốc độ + biên nhận hết hạn (chỉ service_role; lịch chạy cần phê duyệt riêng).

-- ---------------------------------------------------------------------------------------------- 1. eos_api
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'eos_api') then
    create role eos_api nologin noinherit;
  end if;
end $$;
grant authenticated to eos_api;
comment on role eos_api is
  'ENGLISH OS backend (Phase 5). NOINHERIT, chỉ thành viên authenticated. LOGIN/mật khẩu đặt thủ công, không bao giờ trong repo.';

-- ---------------------------------------------------------------------------------------------- 2. change_seq
create table eos.change_counters (
  user_id  uuid primary key references eos.profiles (user_id) on delete cascade,
  last_seq bigint not null default 0 check (last_seq >= 0)
);
comment on table eos.change_counters is 'Bộ đếm thay đổi theo người dùng (con trỏ kéo dữ liệu). Không ai đọc/ghi trực tiếp.';
alter table eos.change_counters enable row level security;
revoke all on eos.change_counters from public, anon, authenticated;

create function eos.next_change_seq(p_user_id uuid) returns bigint
language sql security definer set search_path = ''
as $$
  insert into eos.change_counters as c (user_id, last_seq) values (p_user_id, 1)
  on conflict (user_id) do update set last_seq = c.last_seq + 1
  returning last_seq
$$;
revoke all on function eos.next_change_seq(uuid) from public, anon, authenticated;

create function eos.trg_change_seq() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.change_seq := eos.next_change_seq(new.user_id);
  return new;
end $$;
revoke all on function eos.trg_change_seq() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['learning_sessions','exam_results','learning_notes','review_items','knowledge_entries','data_tombstones'] loop
    execute format('alter table eos.%I add column change_seq bigint', t);
    execute format('create trigger %I before insert or update on eos.%I for each row execute function eos.trg_change_seq()',
                   t || '_change_seq', t);
    -- Gán con trỏ cho dòng đã có (nâng cấp database có dữ liệu): trigger tự cấp số.
    execute format('update eos.%I set change_seq = null', t);
    execute format('alter table eos.%I alter column change_seq set not null', t);
    execute format('create index %I on eos.%I (user_id, change_seq)', t || '_user_change_idx', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------- 3. rate limiting
create table eos.api_rate_counters (
  bucket_key   text not null check (char_length(bucket_key) between 1 and 120),
  window_start timestamptz not null,
  hits         integer not null default 0 check (hits >= 0),
  primary key (bucket_key, window_start)
);
comment on table eos.api_rate_counters is 'Đếm yêu cầu API theo người dùng + phạm vi + cửa sổ thời gian. Chỉ hàm eos.api_rate_hit ghi.';
alter table eos.api_rate_counters enable row level security;
revoke all on eos.api_rate_counters from public, anon, authenticated;

-- Ghi nhận một yêu cầu của người dùng hiện tại. Gọi trong giao dịch RIÊNG trước thao tác chính, để yêu cầu bị lỗi
-- vẫn bị đếm (không thể né giới hạn bằng cách cố tình gây lỗi).
create function eos.api_rate_hit(p_scope text, p_limit integer, p_window_seconds integer) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user(); ws timestamptz; n int; k text;
begin
  if p_scope is null or p_scope !~ '^[a-z][a-z0-9_]{0,39}$' or p_limit not between 1 and 100000
     or p_window_seconds not between 1 and 86400 then
    raise exception 'eos:invalid_rate_limit' using errcode = '22023';
  end if;
  k := uid::text || ':' || p_scope;
  ws := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  insert into eos.api_rate_counters as c (bucket_key, window_start, hits) values (k, ws, 1)
  on conflict (bucket_key, window_start) do update set hits = c.hits + 1
  returning hits into n;
  return jsonb_build_object(
    'allowed', n <= p_limit, 'hits', n, 'limit', p_limit,
    'retryAfterSeconds', greatest(1, ceil(extract(epoch from (ws + make_interval(secs => p_window_seconds) - clock_timestamp())))::int));
end $$;
revoke all on function eos.api_rate_hit(text, integer, integer) from public, anon;
grant execute on function eos.api_rate_hit(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------- 4a. batch receipt + revisions
-- Cùng chữ ký với 0700; thêm `revisions` {khoá: revision hiện tại} cho mục ảnh chụp được chấp nhận/không đổi,
-- để client lưu baseRevision cho lần sửa sau. Batch event không có revision → `revisions` = {}.
create or replace function eos.batch_receipt(p_user_id uuid, p_batch_id uuid, p_replayed boolean) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'batchId', b.batch_id,
    'acked', coalesce((select jsonb_agg(r.item_key order by r.item_index) from eos.sync_receipts r
                        where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome in ('accepted', 'duplicate', 'unchanged')), '[]'),
    'duplicates', coalesce((select jsonb_agg(r.item_key order by r.item_index) from eos.sync_receipts r
                        where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome in ('duplicate', 'unchanged')), '[]'),
    'rejected', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                             'eventId', r.item_key, 'index', r.item_index, 'retryable', r.retryable, 'reason', r.reason,
                             'currentRevision', r.current_revision)) order by r.item_index)
                        from eos.sync_receipts r
                        where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome = 'rejected'), '[]'),
    'ignoredFields', coalesce((select jsonb_agg(jsonb_build_object('eventId', r.item_key, 'fields', to_jsonb(r.ignored_fields))
                                                order by r.item_index)
                        from eos.sync_receipts r
                        where r.user_id = b.user_id and r.batch_id = b.batch_id and cardinality(r.ignored_fields) > 0), '[]'),
    'revisions', coalesce((select jsonb_object_agg(r.item_key, r.current_revision) from eos.sync_receipts r
                        where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome in ('accepted', 'unchanged')
                          and r.current_revision is not null and r.item_key is not null), '{}'),
    'counts', jsonb_build_object('accepted', b.accepted_count, 'duplicate', b.duplicate_count, 'rejected', b.rejected_count),
    'replayed', p_replayed,
    'serverReceivedAt', b.received_at
  )
  from eos.sync_batches b where b.user_id = p_user_id and b.batch_id = p_batch_id
$$;
revoke all on function eos.batch_receipt(uuid, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------- 4b. DB → định dạng client
create function eos.ts_ms(p timestamptz) returns bigint
language sql immutable set search_path = ''
as $$ select case when p is null then null else floor(extract(epoch from p) * 1000)::bigint end $$;

create function eos.to_client_note(n eos.learning_notes) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'noteId', n.note_id, 'sessionId', n.session_id, 'testId', n.test_id, 'resultId', n.result_id, 'scope', n.scope,
    'qid', n.qid, 'questionNumber', n.question_number, 'text', n.body,
    'createdAt', eos.ts_ms(n.client_created_at), 'updatedAt', eos.ts_ms(n.client_updated_at),
    'testData', n.test_data, 'testDataReason', n.test_data_reason, 'schemaVersion', n.schema_version)
$$;

create function eos.to_client_review_item(r eos.review_items) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'reviewItemId', r.review_item_id, 'sessionId', r.session_id, 'resultId', r.result_id, 'testId', r.test_id, 'qid', r.qid,
    'questionNumber', r.question_number, 'partLabel', r.part_label, 'sources', to_jsonb(coalesce(r.sources, '{}'::text[])),
    'errorCategory', r.error_category, 'note', r.note, 'status', r.status,
    'createdAt', eos.ts_ms(r.client_created_at), 'updatedAt', eos.ts_ms(r.client_updated_at),
    'testData', r.test_data, 'testDataReason', r.test_data_reason, 'schemaVersion', r.schema_version)
$$;

create function eos.to_client_knowledge(k eos.knowledge_entries) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'knowledgeId', k.knowledge_id, 'type', k.type, 'title', k.title, 'fields', k.fields, 'note', k.note,
    'tags', coalesce((select jsonb_agg(t.label order by et.position)
                      from eos.knowledge_entry_tags et join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
                      where et.user_id = k.user_id and et.knowledge_id = k.knowledge_id), '[]'::jsonb),
    'errorCategory', k.error_category,
    'source', case when coalesce(k.source_session_id::text, k.source_test_id, k.source_result_id, k.source_qid,
                                 k.source_question_number::text, k.source_part_label) is null then null
                   else jsonb_build_object('sessionId', k.source_session_id, 'testId', k.source_test_id, 'resultId', k.source_result_id,
                                           'qid', k.source_qid, 'questionNumber', k.source_question_number, 'partLabel', k.source_part_label) end,
    'mastery', jsonb_build_object('level', k.mastery_level, 'label', k.mastery_label, 'reviewCount', k.mastery_review_count,
                                  'lastReviewedAt', eos.ts_ms(k.mastery_last_reviewed_at)),
    'origin', k.origin, 'testData', k.test_data, 'testDataReason', k.test_data_reason,
    'createdAt', eos.ts_ms(k.client_created_at), 'updatedAt', eos.ts_ms(k.client_updated_at), 'schemaVersion', k.schema_version)
$$;

-- ---------------------------------------------------------------------------------------------- 4c. kéo thay đổi
-- Chỉ thực thể do người dùng soạn và có thể sửa ở nhiều thiết bị: note, review_item, knowledge.
-- Phiên/kết quả được đọc qua API danh sách (không ghi đè dữ liệu cục bộ của thiết bị khác).
create function eos.pull_entities(p_entity_type text, p_after bigint, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); items jsonb; lim int; gen bigint; last bigint; more boolean;
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_after is null or p_after < 0 then raise exception 'eos:invalid_cursor' using errcode = '22023'; end if;
  lim := least(greatest(coalesce(p_limit, 100), 1), 200);
  select data_generation into gen from eos.profiles where user_id = uid;
  if p_entity_type = 'note' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), max(x.seq) into items, last from (
      select n.change_seq seq, jsonb_build_object('key', n.note_id, 'changeSeq', n.change_seq, 'revision', n.revision,
             'serverUpdatedAt', n.server_updated_at, 'sourceDeviceId', n.source_device_id, 'record', eos.to_client_note(n)) item
      from eos.learning_notes n where n.user_id = uid and n.change_seq > p_after order by n.change_seq limit lim + 1) x;
  elsif p_entity_type = 'review_item' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), max(x.seq) into items, last from (
      select r.change_seq seq, jsonb_build_object('key', r.review_item_id, 'changeSeq', r.change_seq, 'revision', r.revision,
             'serverUpdatedAt', r.server_updated_at, 'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_item(r)) item
      from eos.review_items r where r.user_id = uid and r.change_seq > p_after order by r.change_seq limit lim + 1) x;
  else
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), max(x.seq) into items, last from (
      select k.change_seq seq, jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision,
             'serverUpdatedAt', k.server_updated_at, 'sourceDeviceId', k.source_device_id, 'record', eos.to_client_knowledge(k)) item
      from eos.knowledge_entries k where k.user_id = uid and k.change_seq > p_after order by k.change_seq limit lim + 1) x;
  end if;
  more := jsonb_array_length(items) > lim;
  if more then
    items := items - lim;  -- bỏ phần tử thừa (dùng để biết còn trang sau)
    last := (items -> (lim - 1) ->> 'changeSeq')::bigint;
  end if;
  return jsonb_build_object('entityType', p_entity_type, 'items', items, 'nextCursor', coalesce(last, p_after),
                            'hasMore', more, 'dataGeneration', coalesce(gen, 0));
end $$;
revoke all on function eos.pull_entities(text, bigint, integer) from public, anon;
grant execute on function eos.pull_entities(text, bigint, integer) to authenticated;

create function eos.pull_tombstones(p_after bigint, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); items jsonb; lim int; gen bigint; last bigint; more boolean;
begin
  if p_after is null or p_after < 0 then raise exception 'eos:invalid_cursor' using errcode = '22023'; end if;
  lim := least(greatest(coalesce(p_limit, 100), 1), 500);
  select data_generation into gen from eos.profiles where user_id = uid;
  select coalesce(jsonb_agg(x.item order by x.seq), '[]'), max(x.seq) into items, last from (
    select t.change_seq seq, jsonb_build_object('entityType', t.entity_type, 'entityKey', t.entity_key,
           'deletedAt', t.deleted_at, 'changeSeq', t.change_seq) item
    from eos.data_tombstones t where t.user_id = uid and t.change_seq > p_after order by t.change_seq limit lim + 1) x;
  more := jsonb_array_length(items) > lim;
  if more then items := items - lim; last := (items -> (lim - 1) ->> 'changeSeq')::bigint; end if;
  return jsonb_build_object('items', items, 'nextCursor', coalesce(last, p_after), 'hasMore', more, 'dataGeneration', coalesce(gen, 0));
end $$;
revoke all on function eos.pull_tombstones(bigint, integer) from public, anon;
grant execute on function eos.pull_tombstones(bigint, integer) to authenticated;

-- Một bản ghi (để client gộp khi revision_required / revision_conflict). null nếu không có.
create function eos.get_entity(p_entity_type text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); out jsonb;
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_key is null or char_length(p_key) not between 1 and 80 or p_key !~ '^[0-9A-Za-z:-]+$' then
    raise exception 'eos:invalid_keys' using errcode = '22023';
  end if;
  if p_entity_type = 'note' then
    select jsonb_build_object('key', n.note_id, 'changeSeq', n.change_seq, 'revision', n.revision, 'serverUpdatedAt', n.server_updated_at,
           'sourceDeviceId', n.source_device_id, 'record', eos.to_client_note(n)) into out
    from eos.learning_notes n where n.user_id = uid and n.note_id::text = p_key;
  elsif p_entity_type = 'review_item' then
    select jsonb_build_object('key', r.review_item_id, 'changeSeq', r.change_seq, 'revision', r.revision, 'serverUpdatedAt', r.server_updated_at,
           'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_item(r)) into out
    from eos.review_items r where r.user_id = uid and r.review_item_id = p_key;
  else
    select jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision, 'serverUpdatedAt', k.server_updated_at,
           'sourceDeviceId', k.source_device_id, 'record', eos.to_client_knowledge(k)) into out
    from eos.knowledge_entries k where k.user_id = uid and k.knowledge_id::text = p_key;
  end if;
  if out is null and exists (select 1 from eos.data_tombstones t where t.user_id = uid and t.entity_type = p_entity_type and t.entity_key = p_key) then
    return jsonb_build_object('key', p_key, 'deleted', true);
  end if;
  return out;
end $$;
revoke all on function eos.get_entity(text, text) from public, anon;
grant execute on function eos.get_entity(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------- 4d. trạng thái đồng bộ
create function eos.sync_status(p_device_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); d record; gen bigint;
begin
  select data_generation into gen from eos.profiles where user_id = uid;
  select device_id, label, data_generation, revoked_at, last_seen_at into d from eos.devices where user_id = uid and device_id = p_device_id;
  return jsonb_build_object(
    'dataGeneration', coalesce(gen, 0),
    'device', case when d.device_id is null then null else jsonb_build_object(
      'deviceId', d.device_id, 'label', d.label, 'dataGeneration', d.data_generation, 'revoked', d.revoked_at is not null,
      'lastSeenAt', d.last_seen_at) end,
    'resyncRequired', d.device_id is not null and d.revoked_at is null and d.data_generation < coalesce(gen, 0),
    'consent', jsonb_build_object(
      'remote_sync_activity', eos.has_active_consent(uid, 'remote_sync_activity'),
      'remote_sync_knowledge', eos.has_active_consent(uid, 'remote_sync_knowledge')),
    'lastBatchAt', (select max(received_at) from eos.sync_batches where user_id = uid and device_id = p_device_id),
    'serverCounts', jsonb_build_object(
      'events', (select count(*) from eos.learning_events where user_id = uid),
      'sessions', (select count(*) from eos.learning_sessions where user_id = uid),
      'results', (select count(*) from eos.exam_results where user_id = uid),
      'knowledge', (select count(*) from eos.knowledge_entries where user_id = uid)),
    'changeCursor', coalesce((select last_seq from eos.change_counters where user_id = uid), 0));
end $$;
revoke all on function eos.sync_status(uuid) from public, anon;
grant execute on function eos.sync_status(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------- 4e. xuất dữ liệu phân trang
-- Thay cho một JSON khổng lồ (~101 MB ở 100k event): manifest + từng trang theo mục, thứ tự xác định (khoá chính),
-- con trỏ keyset. Nhất quán: chỉ dòng có thời điểm máy chủ ≤ asOf (asOf = lúc tạo manifest − 2 phút; mọi giao dịch API
-- bị giới hạn statement_timeout 15 s nên giao dịch bắt đầu trước asOf đã commit). Nếu dữ liệu bị xoá toàn bộ giữa chừng
-- (data_generation đổi) → eos:export_generation_changed, client bắt đầu lại.
create function eos.export_sections() returns text[]
language sql immutable set search_path = ''
as $$ select array['profile','devices','consent_records','learning_sessions','learning_session_instances','learning_time_intervals',
                   'learning_events','exam_results','learning_notes','review_items','knowledge_entries','knowledge_tags',
                   'knowledge_entry_tags','data_tombstones','privacy_requests'] $$;

create function eos.export_manifest() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); gen bigint; as_of timestamptz := now() - interval '2 minutes';
begin
  select data_generation into gen from eos.profiles where user_id = uid;
  return jsonb_build_object(
    'format', 'english-os-cloud-export', 'formatVersion', '1.0.0', 'dbVersion', (select value from eos.db_meta where key = 'db_version'),
    'asOf', as_of, 'generatedAt', now(), 'dataGeneration', coalesce(gen, 0), 'sections', to_jsonb(eos.export_sections()),
    'pageLimitMax', 500,
    'counts', jsonb_build_object(
      'learning_events', (select count(*) from eos.learning_events where user_id = uid and received_at <= as_of),
      'learning_sessions', (select count(*) from eos.learning_sessions where user_id = uid),
      'exam_results', (select count(*) from eos.exam_results where user_id = uid),
      'learning_notes', (select count(*) from eos.learning_notes where user_id = uid),
      'review_items', (select count(*) from eos.review_items where user_id = uid),
      'knowledge_entries', (select count(*) from eos.knowledge_entries where user_id = uid)));
end $$;
revoke all on function eos.export_manifest() from public, anon;
grant execute on function eos.export_manifest() to authenticated;

create function eos.export_sort_key(p_section text) returns text
language sql immutable set search_path = ''
as $$
  select case p_section
    when 'profile' then 't.user_id::text'
    when 'devices' then 't.device_id::text'
    when 'consent_records' then 'lpad(t.record_seq::text, 20, ''0'')'
    when 'learning_sessions' then 't.session_id::text'
    when 'learning_session_instances' then 't.session_id::text || ''|'' || t.instance_id::text'
    when 'learning_time_intervals' then 't.session_id::text || ''|'' || t.instance_id::text || ''|'' || t.interval_kind || ''|'' || to_char(t.starts_at at time zone ''UTC'', ''YYYYMMDDHH24MISSUS'')'
    when 'learning_events' then 't.event_id::text'
    when 'exam_results' then 't.result_uid::text'
    when 'learning_notes' then 't.note_id::text'
    when 'review_items' then 't.review_item_id'
    when 'knowledge_entries' then 't.knowledge_id::text'
    when 'knowledge_tags' then 't.tag_id::text'
    when 'knowledge_entry_tags' then 't.knowledge_id::text || ''|'' || lpad(t.position::text, 6, ''0'')'
    when 'data_tombstones' then 't.entity_type || ''|'' || t.entity_key'
    when 'privacy_requests' then 't.request_id::text'
  end
$$;

create function eos.export_page(p_section text, p_after text, p_limit integer, p_as_of timestamptz, p_generation bigint) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); gen bigint; lim int; items jsonb; keys jsonb; more boolean; nxt text;
        aft text := coalesce(p_after, ''); sk text;
begin
  if p_section is null or not (p_section = any (eos.export_sections())) then
    raise exception 'eos:invalid_export_section' using errcode = '22023';
  end if;
  if p_as_of is null or p_as_of > now() or char_length(aft) > 200 then
    raise exception 'eos:invalid_cursor' using errcode = '22023';
  end if;
  select data_generation into gen from eos.profiles where user_id = uid;
  if coalesce(gen, 0) <> coalesce(p_generation, -1) then
    raise exception 'eos:export_generation_changed' using errcode = 'EOS11';
  end if;
  lim := least(greatest(coalesce(p_limit, 200), 1), 500);
  sk := eos.export_sort_key(p_section);   -- danh sách cố định ở trên, không lấy từ dữ liệu người dùng
  execute format($q$
    select coalesce(jsonb_agg(x.r order by x.k collate "C"), '[]'), coalesce(jsonb_agg(x.k order by x.k collate "C"), '[]') from (
      select %1$s as k, to_jsonb(t) - 'user_id' as r from eos.%2$I t
      where t.user_id = $1 and (%1$s) collate "C" > $2 collate "C" %3$s
      order by (%1$s) collate "C" limit $3 + 1) x $q$,
    sk, case p_section when 'profile' then 'profiles' else p_section end,
    case p_section when 'learning_events' then 'and t.received_at <= $4' else '' end)
  into items, keys using uid, aft, lim, p_as_of;
  more := jsonb_array_length(items) > lim;
  if more then
    items := items - lim; keys := keys - lim;
  end if;
  nxt := case when jsonb_array_length(keys) > 0 then keys ->> (jsonb_array_length(keys) - 1) else aft end;
  return jsonb_build_object('section', p_section, 'items', items, 'count', jsonb_array_length(items),
                            'hasMore', more, 'nextCursor', nxt, 'limit', lim);
end $$;
revoke all on function eos.export_page(text, text, integer, timestamptz, bigint) from public, anon;
grant execute on function eos.export_page(text, text, integer, timestamptz, bigint) to authenticated;

-- ---------------------------------------------------------------------------------------------- 5. bảo trì
create function eos.run_maintenance(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare n_rate int; n_batches int;
begin
  delete from eos.api_rate_counters where window_start < p_now - interval '1 day';
  get diagnostics n_rate = row_count;
  n_batches := eos.purge_expired_sync_batches(p_now);
  return jsonb_build_object('rateCountersDeleted', n_rate, 'syncBatchesDeleted', n_batches, 'ranAt', p_now);
end $$;
revoke all on function eos.run_maintenance(timestamptz) from public, anon, authenticated;
grant execute on function eos.run_maintenance(timestamptz) to service_role;

update eos.db_meta set value = '0.2.0', updated_at = now() where key = 'db_version';

-- Như cuối 0900: không hàm nào trong eos thực thi được bởi PUBLIC/anon trừ khi grant tường minh ở trên.
revoke execute on all functions in schema eos from public, anon;
