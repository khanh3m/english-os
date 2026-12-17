-- =====================================================================================================
-- Migration 0700: nguyên hàm tiếp nhận đồng bộ (ingestion primitives) — KHÔNG phải HTTP API
--   eos.ingest_event_batch(device, batch, events)          → tương ứng push({batchId, events}) của SyncEngine v0.2.0
--   eos.ingest_entity_snapshots(device, batch, type, recs) → ảnh chụp thực thể (session/result/note/review_item/knowledge)
-- Đảm bảo:
--   • user_id luôn lấy từ auth.uid() (JWT), KHÔNG BAO GIỜ từ payload.
--   • Idempotent ở mức DB: khoá chính (user_id, event_id); gửi lại cùng nội dung = duplicate (ack), khác nội dung = event_conflict
--     (không ghi đè, không tiết lộ nội dung đã lưu).
--   • Từng mục được kiểm tra trong một subtransaction: một mục hỏng không làm hỏng cả lô (partial outcome).
--   • Biên nhận lô được ghi trong CÙNG giao dịch → ack chỉ tồn tại nếu giao dịch COMMIT thành công. Lớp HTTP (Phase 5) chỉ được
--     trả ack cho client SAU KHI commit.
--   • Lỗi toàn lô (chưa xác thực, thiết bị bị thu hồi, chưa đồng ý, lô quá lớn, cần đồng bộ lại) được RAISE → rollback toàn bộ.
-- Roll-forward only.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- reject helper
-- Mọi lỗi kiểm tra theo mục dùng SQLSTATE riêng 'EOS01' với thông điệp = mã lý do (không chứa dữ liệu người dùng).
create function eos.reject(p_reason text) returns void
language plpgsql immutable set search_path = ''
as $$ begin raise exception using errcode = 'EOS01', message = p_reason; end $$;

-- ---------------------------------------------------------------------------------------------- field readers
-- Đọc trường JSON theo kiểu chặt. Sai kiểu → reject('invalid_field:<key>'). Không ép kiểu ngầm (số ≠ chuỗi).
create function eos.f_uuid(o jsonb, k text, p_required boolean default true) returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'string' or not eos.is_client_uuid(o ->> k) then perform eos.reject('invalid_field:' || k); end if;
  return (o ->> k)::uuid;
end $$;

create function eos.f_ms(o jsonb, k text, p_required boolean default true) returns timestamptz
language plpgsql immutable set search_path = ''
as $$
declare t timestamptz;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  t := eos.ms_to_ts(eos.json_ms(o -> k));
  if t is null then perform eos.reject('invalid_field:' || k); end if;
  return t;
end $$;

create function eos.f_int(o jsonb, k text, p_min numeric, p_max numeric, p_required boolean default true) returns bigint
language plpgsql immutable set search_path = ''
as $$
declare n numeric;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'number' then perform eos.reject('invalid_field:' || k); end if;
  n := (o ->> k)::numeric;
  if n <> trunc(n) or n < p_min or n > p_max then perform eos.reject('invalid_field:' || k); end if;
  return n::bigint;
end $$;

create function eos.f_num(o jsonb, k text, p_min numeric, p_max numeric) returns numeric
language plpgsql immutable set search_path = ''
as $$
declare n numeric;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then return null; end if;
  if jsonb_typeof(o -> k) <> 'number' then perform eos.reject('invalid_field:' || k); end if;
  n := (o ->> k)::numeric;
  if n < p_min or n > p_max then perform eos.reject('invalid_field:' || k); end if;
  return n;
end $$;

create function eos.f_text(o jsonb, k text, p_max int, p_required boolean default false, p_pattern text default null) returns text
language plpgsql immutable set search_path = ''
as $$
declare v text;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'string' then perform eos.reject('invalid_field:' || k); end if;
  v := o ->> k;
  if char_length(v) > p_max or (p_pattern is not null and v !~ p_pattern) then perform eos.reject('invalid_field:' || k); end if;
  return v;
end $$;

create function eos.f_enum(o jsonb, k text, p_values text[], p_required boolean default true) returns text
language plpgsql immutable set search_path = ''
as $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'string' or not ((o ->> k) = any (p_values)) then perform eos.reject('invalid_field:' || k); end if;
  return o ->> k;
end $$;

create function eos.f_bool(o jsonb, k text, p_required boolean default false) returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'boolean' then perform eos.reject('invalid_field:' || k); end if;
  return (o -> k)::boolean;
end $$;

create function eos.f_s4id(o jsonb, k text, p_required boolean default false) returns text
language sql immutable set search_path = ''
as $$ select eos.f_text(o, k, 15, p_required, '^[0-9]{1,15}$') $$;

-- Mảng chuỗi với giới hạn số phần tử/độ dài/mẫu.
create function eos.f_text_array(o jsonb, k text, p_max_items int, p_max_len int, p_pattern text default null) returns text[]
language plpgsql immutable set search_path = ''
as $$
declare out text[] := '{}'; v jsonb;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then return '{}'; end if;
  if jsonb_typeof(o -> k) <> 'array' or jsonb_array_length(o -> k) > p_max_items then perform eos.reject('invalid_field:' || k); end if;
  for v in select x from jsonb_array_elements(o -> k) as t(x) loop
    if jsonb_typeof(v) <> 'string' or char_length(v #>> '{}') > p_max_len
       or (p_pattern is not null and (v #>> '{}') !~ p_pattern) then
      perform eos.reject('invalid_field:' || k);
    end if;
    out := out || (v #>> '{}');
  end loop;
  return out;
end $$;

create function eos.f_uuid_array(o jsonb, k text, p_max_items int) returns uuid[]
language plpgsql immutable set search_path = ''
as $$
declare t text[];
begin
  t := eos.f_text_array(o, k, p_max_items, 36, '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
  return t::uuid[];
end $$;

-- Object con: chỉ cho phép tập khoá cho trước; reject nếu có khoá lạ (khoá nhạy cảm → sensitive_field).
create function eos.f_object_keys(o jsonb, p_path text, p_allowed text[]) returns void
language plpgsql immutable set search_path = ''
as $$
declare k text;
begin
  if o is null or jsonb_typeof(o) = 'null' then return; end if;
  if jsonb_typeof(o) <> 'object' then perform eos.reject('invalid_field:' || p_path); end if;
  for k in select jsonb_object_keys(o) loop
    if eos.is_forbidden_key(k) then perform eos.reject('sensitive_field'); end if;
    if not (k = any (p_allowed)) then perform eos.reject('unknown_field:' || p_path); end if;
  end loop;
end $$;

-- Kiểm tra khoá cấp cao nhất theo phiên bản schema:
--   known (≤1.2.x)  : khoá lạ → reject unknown_field
--   future_minor    : khoá lạ không nhạy cảm → bỏ qua (trả về tên để ghi vào biên nhận); khoá nhạy cảm → reject sensitive_field
--   incompatible    : reject incompatible_schema_major ; invalid → reject invalid_schema_version
-- Trả về: object chỉ gồm khoá đã biết + mảng tên khoá bị bỏ qua.
create function eos.filter_top_keys(o jsonb, p_allowed text[], p_schema_version text, out filtered jsonb, out ignored text[])
language plpgsql immutable set search_path = ''
as $$
declare k text; cls text;
begin
  if o is null or jsonb_typeof(o) <> 'object' then perform eos.reject('record_not_object'); end if;
  cls := case when p_schema_version is null then 'known' else eos.classify_schema_version(p_schema_version) end;
  if cls = 'invalid' then perform eos.reject('invalid_schema_version'); end if;
  if cls = 'incompatible_major' then perform eos.reject('incompatible_schema_major'); end if;
  filtered := o; ignored := '{}';
  for k in select jsonb_object_keys(o) loop
    if k = any (p_allowed) then continue; end if;
    if eos.is_forbidden_key(k) then perform eos.reject('sensitive_field'); end if;
    if cls = 'known' then perform eos.reject('unknown_field'); end if;
    if not eos.is_safe_key(k) or cardinality(ignored) >= 60 then perform eos.reject('invalid_field_name'); end if;
    ignored := ignored || k;
    filtered := filtered - k;
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------- event mapper
create function eos.event_allowed_keys() returns text[]
language sql immutable set search_path = ''
as $$
  select array['eventId','sessionId','sequence','globalSeq','importedGlobalSeq','schemaVersion','selectorVersion','eventType',
               'timestamp','ts','testId','resultId','pageType','instanceId','localSeq','source','payload','testData','testDataReason',
               'syncStatus','syncAttempts','nextAttemptAt','lastSyncError','syncedAt','inflightAt','attemptId','idempotencyKey','createdAt']
$$;

-- Event (client) → các cột eos.learning_events (jsonb theo tên cột) + "_ignored". Trường đồng bộ phía client
-- (syncStatus, syncAttempts, nextAttemptAt, lastSyncError, syncedAt, inflightAt, attemptId) được kiểm tra kiểu nhưng KHÔNG lưu.
create function eos.map_event(p_ev jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  f record; e jsonb; sv text; ts timestamptz; iso timestamptz; perr text; et text;
begin
  if p_ev is null or jsonb_typeof(p_ev) <> 'object' then perform eos.reject('record_not_object'); end if;
  if octet_length(p_ev::text) > 65536 then perform eos.reject('event_too_large'); end if;
  sv := eos.f_text(p_ev, 'schemaVersion', 11, true);
  select * into f from eos.filter_top_keys(p_ev, eos.event_allowed_keys(), sv);
  e := f.filtered;
  perform eos.f_uuid(e, 'eventId');   -- khoá bắt buộc được kiểm trước để mã lý do rõ ràng

  et := eos.f_text(e, 'eventType', 40, true);
  if not (et = any (eos.event_types())) then perform eos.reject('unknown_event_type'); end if;
  if jsonb_typeof(e -> 'idempotencyKey') is distinct from 'string' or (e ->> 'idempotencyKey') is distinct from (e ->> 'eventId') then
    perform eos.reject('idempotency_key_mismatch');
  end if;
  ts := eos.f_ms(e, 'ts');
  iso := eos.try_timestamptz(eos.f_text(e, 'timestamp', 40, true));
  if iso is null then perform eos.reject('invalid_field:timestamp'); end if;
  if abs(extract(epoch from (iso - ts))) > 1 then perform eos.reject('timestamp_mismatch'); end if;
  perr := eos.payload_error(e -> 'payload');
  if perr is not null then
    if perr = 'sensitive_key' then perform eos.reject('sensitive_field'); end if;
    perform eos.reject('invalid_payload:' || perr);
  end if;
  -- client-only sync fields: chỉ kiểm tra kiểu.
  perform eos.f_enum(e, 'syncStatus', array['pending','inflight','synced','failed','dead']);
  perform eos.f_int(e, 'syncAttempts', 0, 1000000, false);
  perform eos.f_ms(e, 'nextAttemptAt', false);
  perform eos.f_text(e, 'lastSyncError', 200);
  perform eos.f_ms(e, 'syncedAt', false);
  perform eos.f_ms(e, 'inflightAt', false);
  perform eos.f_text(e, 'attemptId', 60);

  return jsonb_build_object(
    'event_id',            eos.f_uuid(e, 'eventId'),
    'idempotency_key',     eos.f_uuid(e, 'idempotencyKey'),
    'session_id',          eos.f_uuid(e, 'sessionId'),
    'sequence',            eos.f_int(e, 'sequence', 1, 1000000000),
    'global_seq',          eos.f_int(e, 'globalSeq', 1, 1000000000000),
    'imported_global_seq', eos.f_int(e, 'importedGlobalSeq', 0, 1000000000000, false),
    'local_seq',           eos.f_int(e, 'localSeq', 0, 1000000000, false),
    'schema_version',      sv,
    'selector_version',    eos.f_text(e, 'selectorVersion', 80, true),
    'event_type',          et,
    'client_ts',           ts,
    'client_created_at',   eos.f_ms(e, 'createdAt', false),
    'test_id',             eos.f_s4id(e, 'testId'),
    'result_id',           eos.f_s4id(e, 'resultId'),
    'page_type',           eos.f_enum(e, 'pageType', eos.page_types(), false),
    'instance_id',         eos.f_uuid(e, 'instanceId', false),
    'source',              eos.f_enum(e, 'source', array['content','outbox','background','sidepanel','import'], false),
    'payload',             e -> 'payload',
    'test_data',           eos.f_bool(e, 'testData', true),
    'test_data_reason',    eos.f_text(e, 'testDataReason', 60),
    -- Băm các trường BẤT BIẾN. globalSeq/source/testData/trường đồng bộ có thể đổi hợp lệ khi nhập lại/gắn cờ → không băm.
    'content_hash',        eos.jsonb_sha256(jsonb_build_object(
                             'eventId', e -> 'eventId', 'sessionId', e -> 'sessionId', 'sequence', e -> 'sequence',
                             'eventType', e -> 'eventType', 'ts', e -> 'ts', 'testId', e -> 'testId', 'resultId', e -> 'resultId',
                             'pageType', coalesce(e -> 'pageType', 'null'::jsonb), 'instanceId', coalesce(e -> 'instanceId', 'null'::jsonb),
                             'payload', e -> 'payload', 'schemaVersion', e -> 'schemaVersion', 'selectorVersion', e -> 'selectorVersion')),
    '_ignored',            to_jsonb(f.ignored)
  );
end $$;

-- ---------------------------------------------------------------------------------------------- batch guard
create function eos.meta_int(p_key text) returns bigint
language sql stable set search_path = ''
as $$ select value::bigint from eos.db_meta where key = p_key $$;

-- Kiểm tra chung cho mọi lô: người dùng, thiết bị, đồng ý, thế hệ dữ liệu, kích thước, batch_id/replay.
-- Trả về NULL nếu lô mới (đã chèn dòng sync_batches), hoặc biên nhận đã lưu nếu là lần gửi lại cùng nội dung.
create function eos.begin_sync_batch(p_user_id uuid, p_device_id uuid, p_batch_id uuid, p_kind text, p_items jsonb,
                                     p_consent text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  d eos.devices; gen int; h text; existing eos.sync_batches; n int;
begin
  d := eos.assert_active_device(p_user_id, p_device_id);
  if not eos.has_active_consent(p_user_id, p_consent) then
    raise exception 'eos:consent_required' using errcode = '42501';
  end if;
  select data_generation into gen from eos.profiles where user_id = p_user_id;
  if d.data_generation <> gen then raise exception 'eos:resync_required' using errcode = 'EOS10'; end if;
  if p_batch_id is null then raise exception 'eos:invalid_batch' using errcode = '22023'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'eos:invalid_batch' using errcode = '22023'; end if;
  n := jsonb_array_length(p_items);
  if n = 0 then raise exception 'eos:empty_batch' using errcode = '22023'; end if;
  if n > eos.meta_int('sync_max_batch_events') then raise exception 'eos:batch_too_large' using errcode = '54000'; end if;
  if octet_length(p_items::text) > eos.meta_int('sync_max_batch_bytes') then raise exception 'eos:batch_too_large' using errcode = '54000'; end if;

  h := eos.jsonb_sha256(jsonb_build_object('kind', p_kind, 'items', p_items));
  insert into eos.sync_batches (user_id, batch_id, device_id, batch_kind, request_hash, item_count, expires_at)
  values (p_user_id, p_batch_id, p_device_id, p_kind, h, n, now() + make_interval(days => eos.meta_int('sync_receipt_retention_days')::int))
  on conflict (user_id, batch_id) do nothing;
  if found then
    update eos.devices set last_seen_at = now() where device_id = p_device_id;
    return null;
  end if;

  select * into existing from eos.sync_batches where user_id = p_user_id and batch_id = p_batch_id;
  if existing.request_hash <> h or existing.device_id <> p_device_id then
    raise exception 'eos:batch_id_conflict' using errcode = '23505';
  end if;
  return eos.batch_receipt(p_user_id, p_batch_id, true);
end $$;
revoke all on function eos.begin_sync_batch(uuid, uuid, uuid, text, jsonb, text) from public, anon, authenticated;

-- Dựng phản hồi từ biên nhận đã lưu (dùng cho cả lần đầu và lần gửi lại).
create function eos.batch_receipt(p_user_id uuid, p_batch_id uuid, p_replayed boolean) returns jsonb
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
    'counts', jsonb_build_object('accepted', b.accepted_count, 'duplicate', b.duplicate_count, 'rejected', b.rejected_count),
    'replayed', p_replayed,
    'serverReceivedAt', b.received_at
  )
  from eos.sync_batches b where b.user_id = p_user_id and b.batch_id = p_batch_id
$$;
revoke all on function eos.batch_receipt(uuid, uuid, boolean) from public, anon, authenticated;

create function eos.finish_sync_batch(p_user_id uuid, p_batch_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  update eos.sync_batches b set
    accepted_count  = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome = 'accepted'),
    duplicate_count = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome in ('duplicate', 'unchanged')),
    rejected_count  = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome = 'rejected')
  where b.user_id = p_user_id and b.batch_id = p_batch_id;
  return eos.batch_receipt(p_user_id, p_batch_id, false);
end $$;
revoke all on function eos.finish_sync_batch(uuid, uuid) from public, anon, authenticated;

-- Khoá đọc được của mục (chỉ để báo lại trong biên nhận; cắt ≤ 80 ký tự; không phải chuỗi → NULL).
create function eos.item_key(p jsonb, k text) returns text
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(p) = 'object' and jsonb_typeof(p -> k) = 'string' and (p ->> k) ~ '^[0-9A-Za-z:-]{1,80}$'
                  then p ->> k end $$;

-- ---------------------------------------------------------------------------------------------- ingest events
create function eos.ingest_event_batch(p_device_id uuid, p_batch_id uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user();
  replay jsonb; ev jsonb; i int := -1; row jsonb; key text; ignored text[];
  outcome text; reason text; retryable boolean; existing record; ins_id uuid; cname text;
begin
  replay := eos.begin_sync_batch(uid, p_device_id, p_batch_id, 'events', p_events, 'remote_sync_activity');
  if replay is not null then return replay; end if;

  for ev in select x from jsonb_array_elements(p_events) as t(x) loop
    i := i + 1;
    key := eos.item_key(ev, 'eventId');
    outcome := null; reason := null; retryable := false; ignored := '{}';
    begin
      row := eos.map_event(ev);
      ignored := array(select jsonb_array_elements_text(row -> '_ignored'));
      if exists (select 1 from eos.data_tombstones t where t.user_id = uid and (
                   (t.entity_type = 'event' and t.entity_key = row ->> 'event_id') or
                   (t.entity_type = 'session' and t.entity_key = row ->> 'session_id'))) then
        perform eos.reject('deleted_on_server');
      end if;
      insert into eos.learning_events (user_id, event_id, idempotency_key, session_id, sequence, global_seq, imported_global_seq,
        local_seq, schema_version, selector_version, event_type, client_ts, client_created_at, test_id, result_id, page_type,
        instance_id, source, payload, content_hash, test_data, test_data_reason, device_id, batch_id)
      select uid, r.event_id, r.idempotency_key, r.session_id, r.sequence, r.global_seq, r.imported_global_seq, r.local_seq,
        r.schema_version, r.selector_version, r.event_type, r.client_ts, r.client_created_at, r.test_id, r.result_id, r.page_type,
        r.instance_id, r.source, r.payload, r.content_hash, r.test_data, r.test_data_reason, p_device_id, p_batch_id
      from jsonb_populate_record(null::eos.learning_events, row - '_ignored') r
      on conflict (user_id, event_id) do nothing
      returning event_id into ins_id;
      if ins_id is not null then
        outcome := 'accepted';
      else
        select content_hash, test_data into existing from eos.learning_events
        where user_id = uid and event_id = (row ->> 'event_id')::uuid;
        if existing.content_hash = row ->> 'content_hash' then
          outcome := 'duplicate';
          -- Gắn cờ dữ liệu test chỉ một chiều (false → true), không bao giờ bỏ cờ.
          if (row ->> 'test_data')::boolean and not existing.test_data then
            update eos.learning_events set test_data = true, test_data_reason = coalesce(row ->> 'test_data_reason', test_data_reason)
            where user_id = uid and event_id = (row ->> 'event_id')::uuid;
          end if;
        else
          outcome := 'rejected'; reason := 'event_conflict'; retryable := false;
        end if;
      end if;
    exception
      when sqlstate 'EOS01' then
        outcome := 'rejected'; reason := left(sqlerrm, 120); retryable := false; ignored := '{}';
      when integrity_constraint_violation or data_exception then
        get stacked diagnostics cname = constraint_name;
        outcome := 'rejected'; retryable := false; ignored := '{}';
        reason := case when cname is not null and cname <> '' then left('constraint:' || cname, 120) else 'invalid_event' end;
    end;
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, ignored);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

-- ---------------------------------------------------------------------------------------------- entity mappers
-- Mỗi mapper: bản ghi client → jsonb theo tên cột (không gồm user_id/revision/source_device_id/server_*) + "_key" + "_ignored"
-- + "_children" (chỉ session: instances/intervals). Trường loại trừ có chủ đích được liệt kê trong DATA_CONTRACT_MAPPING.md.

create function eos.map_time_stats(t jsonb, p_path text, p_required boolean) returns jsonb
language plpgsql immutable set search_path = ''
as $$
begin
  if t is null or jsonb_typeof(t) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || p_path); end if;
    return null;
  end if;
  perform eos.f_object_keys(t, p_path, array['wallClockMs','visibleMs','hiddenMs','interactionMs','audioMs','idleMs','estimatedFocusedMs',
    'suspendedMs','perPartVisibleMs','measuredFrom','measuredUntil','params','isEstimate','estimate','focusIntervals','visibleIntervals',
    'intervalsApproximate']);
  if eos.safe_json_error(t - 'focusIntervals' - 'visibleIntervals') is not null then perform eos.reject('invalid_field:' || p_path); end if;
  return jsonb_build_object(
    'wall_clock_ms', eos.f_int(t, 'wallClockMs', 0, 1000000000000), 'visible_ms', eos.f_int(t, 'visibleMs', 0, 1000000000000),
    'hidden_ms', eos.f_int(t, 'hiddenMs', 0, 1000000000000), 'interaction_ms', eos.f_int(t, 'interactionMs', 0, 1000000000000),
    'audio_ms', eos.f_int(t, 'audioMs', 0, 1000000000000), 'idle_ms', eos.f_int(t, 'idleMs', 0, 1000000000000),
    'estimated_focused_ms', eos.f_int(t, 'estimatedFocusedMs', 0, 1000000000000),
    'suspended_ms', eos.f_int(t, 'suspendedMs', 0, 1000000000000),
    'time_is_estimate', eos.f_bool(t, 'isEstimate'),
    'intervals_approximate', coalesce(eos.f_bool(t, 'intervalsApproximate'), false),
    'time_extra', nullif(jsonb_strip_nulls(jsonb_build_object('perPartVisibleMs', t -> 'perPartVisibleMs', 'measuredFrom', t -> 'measuredFrom',
                    'measuredUntil', t -> 'measuredUntil', 'params', t -> 'params', 'estimate', t -> 'estimate')), '{}'::jsonb)
  );
end $$;

-- Khoảng [start, end] ms → mảng object {starts_at, ends_at}. Tối đa 400 khoảng, end ≥ start.
create function eos.map_intervals(a jsonb, p_path text) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare out jsonb := '[]'; v jsonb; s timestamptz; e timestamptz;
begin
  if a is null or jsonb_typeof(a) = 'null' then return out; end if;
  if jsonb_typeof(a) <> 'array' or jsonb_array_length(a) > 400 then perform eos.reject('invalid_field:' || p_path); end if;
  for v in select x from jsonb_array_elements(a) as t(x) loop
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2 then perform eos.reject('invalid_field:' || p_path); end if;
    s := eos.ms_to_ts(eos.json_ms(v -> 0)); e := eos.ms_to_ts(eos.json_ms(v -> 1));
    if s is null or e is null or e < s then perform eos.reject('invalid_field:' || p_path); end if;
    out := out || jsonb_build_array(jsonb_build_object('starts_at', s, 'ends_at', e));
  end loop;
  return out;
end $$;

create function eos.map_session(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  f record; s jsonb; sv text; tm jsonb; inst jsonb := '[]'; k text; v jsonb; it jsonb; vis jsonb; foc jsonb; x jsonb;
begin
  sv := eos.f_text(p, 'schemaVersion', 11, true);
  select * into f from eos.filter_top_keys(p, array['sessionId','kind','status','startKind','endReason','schemaVersion','selectorVersion',
    'createdAt','updatedAt','startedAt','lastSeenAt','endedAt','testId','testTitle','mode','layout','partIds','examKey','timeLimitMin',
    'trackingLevel','examStarted','instances','tabIds','lastTabId','reloadCount','concurrentWith','linkCandidates','resultCandidates',
    'study4RestoreUsed','progress','markedQuestions','currentPart','partsVisited','submit','resultId','resultSummary','manualResultSummary',
    'linkedExamSessionId','reviewPages','testData','testDataReason','compat','time','nextSequence','eventCount'], sv);
  s := f.filtered;
  -- Bắt buộc theo DATA_SCHEMA (kể cả trường không lưu).
  if not (s ? 'testId') then perform eos.reject('invalid_field:testId'); end if;
  perform eos.f_int(s, 'nextSequence', 1, 1000000001);
  perform eos.f_int(s, 'eventCount', 0, 1000000000, false);
  -- Kiểm tra cấu trúc object con.
  perform eos.f_object_keys(s -> 'progress', 'progress', array['totalQuestions','answeredCount','markedCount','fieldStatus']);
  perform eos.f_object_keys(s -> 'submit', 'submit', array['intents','confirmedAt']);
  if jsonb_typeof(s -> 'submit') = 'object' and jsonb_typeof(s -> 'submit' -> 'intents') = 'array' then
    for x in select y from jsonb_array_elements(s -> 'submit' -> 'intents') as t(y) loop
      perform eos.f_object_keys(x, 'submit.intents', array['intentId','eventId','at','updatedAt','outcome','answeredCount']);
    end loop;
  end if;
  if jsonb_typeof(s -> 'linkCandidates') = 'array' then
    for x in select y from jsonb_array_elements(s -> 'linkCandidates') as t(y) loop
      perform eos.f_object_keys(x, 'linkCandidates', array['sessionId','reason']);
    end loop;
  end if;
  if jsonb_typeof(s -> 'resultCandidates') = 'array' then
    for x in select y from jsonb_array_elements(s -> 'resultCandidates') as t(y) loop
      perform eos.f_object_keys(x, 'resultCandidates', array['resultId','at','reason','matchedBy','sameTab','referrer','reviewSessionId']);
    end loop;
  end if;
  if jsonb_typeof(s -> 'markedQuestions') = 'object' then
    if (select count(*) from jsonb_object_keys(s -> 'markedQuestions')) > 1000 then perform eos.reject('invalid_field:markedQuestions'); end if;
    for k, v in select key, value from jsonb_each(s -> 'markedQuestions') loop
      if k !~ '^[0-9]{1,15}$' then perform eos.reject('invalid_field:markedQuestions'); end if;
      perform eos.f_object_keys(v, 'markedQuestions', array['qid','questionNumber','partLabel','markedAt']);
    end loop;
    if eos.safe_json_error(s -> 'markedQuestions') is not null then perform eos.reject('invalid_field:markedQuestions'); end if;
  elsif s ? 'markedQuestions' and jsonb_typeof(s -> 'markedQuestions') <> 'null' then
    perform eos.reject('invalid_field:markedQuestions');
  end if;
  perform eos.f_int(s, 'lastTabId', -1, 1000000000000, false);  -- kiểm tra kiểu, không lưu
  tm := eos.map_time_stats(s -> 'time', 'time', true);

  -- instances (không lưu tabId/navType).
  if s ? 'instances' and jsonb_typeof(s -> 'instances') not in ('object', 'null') then perform eos.reject('invalid_field:instances'); end if;
  if jsonb_typeof(s -> 'instances') = 'object' then
    if (select count(*) from jsonb_object_keys(s -> 'instances')) > 200 then perform eos.reject('invalid_field:instances'); end if;
    for k, v in select key, value from jsonb_each(s -> 'instances') loop
      perform eos.f_object_keys(v, 'instances', array['instanceId','tabId','navType','startedAt','lastSeenAt','endedAt','time']);
      if eos.f_uuid(v, 'instanceId')::text <> k then perform eos.reject('invalid_field:instances'); end if;
      perform eos.f_text(v, 'navType', 40);
      it := eos.map_time_stats(v -> 'time', 'instances.time', false);
      vis := case when it is null then '[]' else eos.map_intervals(v -> 'time' -> 'visibleIntervals', 'instances.time.visibleIntervals') end;
      foc := case when it is null then '[]' else eos.map_intervals(v -> 'time' -> 'focusIntervals', 'instances.time.focusIntervals') end;
      inst := inst || jsonb_build_array(jsonb_build_object(
        'instance_id', k, 'started_at', eos.f_ms(v, 'startedAt', false), 'last_seen_at', eos.f_ms(v, 'lastSeenAt', false),
        'ended_at', eos.f_ms(v, 'endedAt', false), 'has_time', it is not null,
        'has_intervals', coalesce((v -> 'time') ? 'visibleIntervals' or (v -> 'time') ? 'focusIntervals', false),
        'intervals_approximate', coalesce((it ->> 'intervals_approximate')::boolean, false),
        'visible_ms', it -> 'visible_ms', 'estimated_focused_ms', it -> 'estimated_focused_ms',
        'visible', vis, 'focus', foc));
    end loop;
  end if;

  return jsonb_build_object(
    'session_id', eos.f_uuid(s, 'sessionId'),
    'kind', eos.f_enum(s, 'kind', array['EXAM','REVIEW','VISIT','PERSONAL']),
    'status', eos.f_enum(s, 'status', array['ACTIVE','SUBMIT_PENDING','COMPLETED','INTERRUPTED','ENDED']),
    'start_kind', eos.f_enum(s, 'startKind', array['NEW','RELOAD','BACK_FORWARD','BFCACHE','RESTORED_STATE']),
    'end_reason', eos.f_text(s, 'endReason', 60),
    'schema_version', sv,
    'selector_version', eos.f_text(s, 'selectorVersion', 80),
    'client_created_at', eos.f_ms(s, 'createdAt'),
    'client_updated_at', eos.f_ms(s, 'updatedAt'),
    'started_at', eos.f_ms(s, 'startedAt', false),
    'last_seen_at', eos.f_ms(s, 'lastSeenAt', false),
    'ended_at', eos.f_ms(s, 'endedAt', false),
    'test_id', eos.f_s4id(s, 'testId'),
    'test_title', eos.f_text(s, 'testTitle', 300),
    'mode', eos.f_enum(s, 'mode', array['PRACTICE','FULL'], false),
    'layout', eos.f_text(s, 'layout', 40),
    'part_ids', to_jsonb(eos.f_text_array(s, 'partIds', 20, 15, '^[0-9]{1,15}$')),
    'exam_key', eos.f_text(s, 'examKey', 300),
    'time_limit_min', eos.f_num(s, 'timeLimitMin', 0, 1000),
    'tracking_level', eos.f_enum(s, 'trackingLevel', array['full','time_only'], false),
    'exam_started', eos.f_bool(s, 'examStarted'),
    'reload_count', coalesce(eos.f_int(s, 'reloadCount', 0, 1000000, false), 0),
    'concurrent_with', to_jsonb(eos.f_uuid_array(s, 'concurrentWith', 200)),
    'link_candidates', coalesce(nullif(s -> 'linkCandidates', 'null'::jsonb), '[]'),
    'result_candidates', coalesce(nullif(s -> 'resultCandidates', 'null'::jsonb), '[]'),
    'study4_restore_used', coalesce(eos.f_bool(s, 'study4RestoreUsed'), false),
    'progress', nullif(s -> 'progress', 'null'::jsonb),
    'marked_questions', nullif(s -> 'markedQuestions', 'null'::jsonb),
    'current_part', eos.f_text(s, 'currentPart', 80),
    'parts_visited', to_jsonb(eos.f_text_array(s, 'partsVisited', 50, 80)),
    'submit', nullif(s -> 'submit', 'null'::jsonb),
    'result_id', eos.f_s4id(s, 'resultId'),
    'linked_exam_session_id', eos.f_uuid(s, 'linkedExamSessionId', false),
    'review_pages', to_jsonb(eos.f_text_array(s, 'reviewPages', 2, 6, '^(RESULT|REVIEW)$')),
    'compat', nullif(s -> 'compat', 'null'::jsonb),
    'test_data', eos.f_bool(s, 'testData', true),
    'test_data_reason', eos.f_text(s, 'testDataReason', 60),
    '_key', s ->> 'sessionId',
    '_ignored', to_jsonb(f.ignored),
    '_children', inst
  ) || tm;
end $$;

create function eos.map_result(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare f record; r jsonb; sv text; ss text; ms text; ts_err text;
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  select * into f from eos.filter_top_keys(p, array['resultId','testId','testTitle','modeHint','origin','sessionId','candidateSessionIds',
    'linkedAt','reviewSessionIds','firstSeenAt','createdAt','updatedAt','summary','manualSummary','summaryStatus','tagStats',
    'questionStatuses','testData','testDataReason','schemaVersion'], sv);
  r := f.filtered;
  ss := eos.result_summary_error(r -> 'summary');
  if ss = 'scaled_score_not_allowed' then perform eos.reject('scaled_score_not_allowed'); end if;
  if ss is not null then perform eos.reject('invalid_field:summary'); end if;
  if jsonb_typeof(r -> 'manualSummary') is not null and jsonb_typeof(r -> 'manualSummary') <> 'null' then
    ms := eos.result_summary_error(r -> 'manualSummary');
    if ms = 'scaled_score_not_allowed' then perform eos.reject('scaled_score_not_allowed'); end if;
    if ms is not null then perform eos.reject('invalid_field:manualSummary'); end if;
  end if;
  if jsonb_typeof(r -> 'tagStats') = 'object' then
    perform eos.f_object_keys(r -> 'tagStats', 'tagStats', array['status','parserVersion','groups']);
    ts_err := eos.safe_json_error(r -> 'tagStats');
    if ts_err is not null then perform eos.reject('invalid_field:tagStats'); end if;
  end if;
  if jsonb_typeof(r -> 'questionStatuses') = 'object' then
    perform eos.f_object_keys(r -> 'questionStatuses', 'questionStatuses', array['total','counts','questions']);
    if jsonb_typeof(r -> 'questionStatuses' -> 'questions') = 'array' and jsonb_array_length(r -> 'questionStatuses' -> 'questions') > 2000 then
      perform eos.reject('invalid_field:questionStatuses');
    end if;
  end if;
  return jsonb_build_object(
    'source_namespace', 'study4',
    'external_result_id', eos.f_s4id(r, 'resultId', true),
    'test_id', eos.f_s4id(r, 'testId', true),
    'test_title', eos.f_text(r, 'testTitle', 300),
    'mode_hint', eos.f_enum(r, 'modeHint', array['PRACTICE','FULL'], false),
    'origin', eos.f_enum(r, 'origin', array['submitted','observed','observed_review','user_linked','manual','imported']),
    'session_id', eos.f_uuid(r, 'sessionId', false),
    'candidate_session_ids', to_jsonb(eos.f_uuid_array(r, 'candidateSessionIds', 5)),
    'review_session_ids', to_jsonb(eos.f_uuid_array(r, 'reviewSessionIds', 30)),
    'linked_at', eos.f_ms(r, 'linkedAt', false),
    'first_seen_at', eos.f_ms(r, 'firstSeenAt'),
    'summary', r -> 'summary',
    'manual_summary', nullif(r -> 'manualSummary', 'null'::jsonb),
    'summary_status', eos.f_enum(r, 'summaryStatus', array['not_collected','collected','manual']),
    'tag_stats', nullif(r -> 'tagStats', 'null'::jsonb),
    'question_statuses', nullif(r -> 'questionStatuses', 'null'::jsonb),
    'test_data', eos.f_bool(r, 'testData', true),
    'test_data_reason', eos.f_text(r, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(r, 'createdAt', false),
    'client_updated_at', coalesce(eos.f_ms(r, 'updatedAt', false), eos.f_ms(r, 'createdAt', false), eos.f_ms(r, 'firstSeenAt')),
    '_key', r ->> 'resultId',
    '_ignored', to_jsonb(f.ignored)
  );
end $$;

create function eos.map_note(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare f record; n jsonb; sv text;
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  select * into f from eos.filter_top_keys(p, array['noteId','sessionId','testId','resultId','scope','qid','questionNumber','text',
    'createdAt','updatedAt','testData','testDataReason','schemaVersion'], sv);
  n := f.filtered;
  return jsonb_build_object(
    'note_id', eos.f_uuid(n, 'noteId'),
    'session_id', eos.f_uuid(n, 'sessionId'),
    'test_id', eos.f_s4id(n, 'testId'),
    'result_id', eos.f_s4id(n, 'resultId'),
    'scope', eos.f_enum(n, 'scope', array['session','question']),
    'qid', eos.f_s4id(n, 'qid'),
    'question_number', eos.f_int(n, 'questionNumber', 0, 1000000000, false),
    'body', eos.f_text(n, 'text', 5000, true),
    'test_data', coalesce(eos.f_bool(n, 'testData'), false),
    'test_data_reason', eos.f_text(n, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(n, 'createdAt'),
    'client_updated_at', eos.f_ms(n, 'updatedAt'),
    '_key', n ->> 'noteId',
    '_ignored', to_jsonb(f.ignored)
  );
end $$;

create function eos.map_review_item(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare f record; r jsonb; sv text;
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  select * into f from eos.filter_top_keys(p, array['reviewItemId','sessionId','resultId','testId','qid','questionNumber','partLabel',
    'sources','errorCategory','note','status','createdAt','updatedAt','testData','testDataReason','schemaVersion'], sv);
  r := f.filtered;
  return jsonb_build_object(
    'review_item_id', eos.f_text(r, 'reviewItemId', 80, true, '^[0-9A-Za-z-]{1,40}:[0-9A-Za-z]{1,20}$'),
    'session_id', eos.f_uuid(r, 'sessionId'),
    'result_id', eos.f_s4id(r, 'resultId'),
    'test_id', eos.f_s4id(r, 'testId'),
    'qid', eos.f_s4id(r, 'qid'),
    'question_number', eos.f_int(r, 'questionNumber', 0, 1000000000, false),
    'part_label', eos.f_text(r, 'partLabel', 80),
    'sources', to_jsonb(eos.f_text_array(r, 'sources', 5, 20, '^(marked|wrong|unanswered|manual|saved)$')),
    'error_category', eos.f_enum(r, 'errorCategory', array['VOCABULARY','GRAMMAR','PARAPHRASE','TRAP','LISTENING_MISS','READING_MISS',
                                                          'TIME_PRESSURE','CARELESS','GUESS','OTHER'], false),
    'note', coalesce(eos.f_text(r, 'note', 2000), ''),
    'status', eos.f_enum(r, 'status', array['todo','done']),
    'test_data', coalesce(eos.f_bool(r, 'testData'), false),
    'test_data_reason', eos.f_text(r, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(r, 'createdAt'),
    'client_updated_at', eos.f_ms(r, 'updatedAt'),
    '_key', r ->> 'reviewItemId',
    '_ignored', to_jsonb(f.ignored)
  );
end $$;

create function eos.map_knowledge(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare f record; k jsonb; sv text; src jsonb; m jsonb; tags text[];
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  select * into f from eos.filter_top_keys(p, array['knowledgeId','type','title','fields','note','tags','errorCategory','source',
    'mastery','origin','testData','testDataReason','createdAt','updatedAt','schemaVersion'], sv);
  k := f.filtered;
  if eos.knowledge_fields_error(k -> 'fields') is not null then
    if eos.knowledge_fields_error(k -> 'fields') = 'fields_forbidden_key' then perform eos.reject('sensitive_field'); end if;
    perform eos.reject('invalid_field:fields');
  end if;
  src := coalesce(nullif(k -> 'source', 'null'::jsonb), '{}'::jsonb);
  perform eos.f_object_keys(src, 'source', array['sessionId','testId','resultId','qid','questionNumber','partLabel']);
  m := k -> 'mastery';
  if m is null or jsonb_typeof(m) <> 'object' then perform eos.reject('invalid_field:mastery'); end if;
  perform eos.f_object_keys(m, 'mastery', array['level','label','reviewCount','lastReviewedAt']);
  if k ? 'origin' and jsonb_typeof(k -> 'origin') <> 'null' and (k ->> 'origin') is distinct from 'user' then
    perform eos.reject('invalid_field:origin');   -- chỉ chấp nhận kiến thức do người dùng tạo
  end if;
  tags := eos.f_text_array(k, 'tags', 10, 40, '^[^[:cntrl:]<>]+$');
  return jsonb_build_object(
    'knowledge_id', eos.f_uuid(k, 'knowledgeId'),
    'type', eos.f_enum(k, 'type', array['vocabulary','grammar','collocation','paraphrase','tip','errorPattern','personalNote']),
    'title', coalesce(eos.f_text(k, 'title', 200), ''),
    'fields', k -> 'fields',
    'note', coalesce(eos.f_text(k, 'note', 3000), ''),
    'error_category', eos.f_text(k, 'errorCategory', 40),
    'source_session_id', eos.f_uuid(src, 'sessionId', false),
    'source_test_id', eos.f_s4id(src, 'testId'),
    'source_result_id', eos.f_s4id(src, 'resultId'),
    'source_qid', eos.f_s4id(src, 'qid'),
    'source_question_number', eos.f_int(src, 'questionNumber', 0, 1000000000, false),
    'source_part_label', eos.f_text(src, 'partLabel', 80),
    'mastery_level', eos.f_int(m, 'level', 0, 5),
    'mastery_label', eos.f_enum(m, 'label', array['Mới gặp','Đã xem','Đang làm quen','Khá quen','Tự tin','Vững vàng'], false),
    'mastery_review_count', eos.f_int(m, 'reviewCount', 0, 1000000, false),
    'mastery_last_reviewed_at', eos.f_ms(m, 'lastReviewedAt', false),
    'origin', 'user',
    'test_data', coalesce(eos.f_bool(k, 'testData'), false),
    'test_data_reason', eos.f_text(k, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(k, 'createdAt'),
    'client_updated_at', eos.f_ms(k, 'updatedAt'),
    '_key', k ->> 'knowledgeId',
    '_ignored', to_jsonb(f.ignored),
    '_tags', to_jsonb(tags)
  );
end $$;

-- ---------------------------------------------------------------------------------------------- snapshot apply
-- Bảng & khoá theo loại thực thể (danh sách cố định — không có SQL động từ dữ liệu người dùng).
create function eos.entity_table(p_type text, out tbl text, out key_col text, out consent text)
language plpgsql immutable set search_path = ''
as $$
begin
  case p_type
    when 'session'     then tbl := 'learning_sessions'; key_col := 'session_id';     consent := 'remote_sync_activity';
    when 'result'      then tbl := 'exam_results';      key_col := 'result_uid';     consent := 'remote_sync_activity';
    when 'note'        then tbl := 'learning_notes';    key_col := 'note_id';        consent := 'remote_sync_knowledge';
    when 'review_item' then tbl := 'review_items';      key_col := 'review_item_id'; consent := 'remote_sync_knowledge';
    when 'knowledge'   then tbl := 'knowledge_entries'; key_col := 'knowledge_id';   consent := 'remote_sync_knowledge';
    else raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end case;
end $$;

-- Quy tắc xung đột (xem CONFLICT_STRATEGY trong DATABASE_ARCHITECTURE.md):
--   chưa có                                  → insert (rev 1)
--   baseRevision = revision hiện tại          → update (rev + 1)
--   baseRevision khác                         → revision_conflict (trả currentRevision; không ghi đè)
--   không có baseRevision:
--     nội dung giống hệt                      → unchanged (retry an toàn)
--     cùng thiết bị nguồn & updatedAt mới hơn → update (dòng thời gian của một thiết bị là tuần tự)
--     cùng thiết bị & updatedAt cũ hơn/bằng   → stale_snapshot (ảnh chụp cũ KHÔNG ghi đè bản mới)
--     thiết bị khác                           → revision_required (Phase 5: client tải bản hiện tại, gộp, gửi kèm baseRevision)
create function eos.apply_snapshot(p_user_id uuid, p_device_id uuid, p_type text, p_row jsonb, p_base_revision int,
                                   out outcome text, out reason text, out current_revision int)
language plpgsql security definer set search_path = ''
as $$
declare
  t record; cols text; key_val text; cur jsonb; cur_rev int; cur_dev uuid; cur_upd timestamptz; new_upd timestamptz;
  meta text[] := array['user_id','revision','source_device_id','server_created_at','server_updated_at','result_uid','title_key'];
  data jsonb; same boolean; where_sql text; uid_res uuid;
begin
  select * into t from eos.entity_table(p_type);
  data := p_row - '_key' - '_ignored' - '_children' - '_tags';
  new_upd := (data ->> 'client_updated_at')::timestamptz;

  if p_type = 'result' then
    select result_uid into uid_res from eos.exam_results
    where user_id = p_user_id and source_namespace = 'study4' and external_result_id = data ->> 'external_result_id';
    key_val := uid_res::text;
  else
    key_val := data ->> t.key_col;
  end if;

  if exists (select 1 from eos.data_tombstones x where x.user_id = p_user_id and x.entity_type = p_type and x.entity_key = p_row ->> '_key') then
    outcome := 'rejected'; reason := 'deleted_on_server'; return;
  end if;

  if key_val is not null then
    where_sql := format('user_id = $1 and %I::text = $2', t.key_col);
    execute format('select to_jsonb(x) from eos.%I x where %s for update', t.tbl, where_sql) into cur using p_user_id, key_val;
  end if;

  select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(data) k;

  if cur is null then
    execute format('insert into eos.%I (user_id, source_device_id, %s) select $1, $2, %s from jsonb_populate_record(null::eos.%I, $3)',
                   t.tbl, cols, cols, t.tbl)
      using p_user_id, p_device_id, data;
    outcome := 'accepted'; current_revision := 1; return;
  end if;

  cur_rev := (cur ->> 'revision')::int;
  cur_dev := (cur ->> 'source_device_id')::uuid;
  cur_upd := (cur ->> 'client_updated_at')::timestamptz;
  current_revision := cur_rev;
  -- So sánh nội dung (bỏ siêu dữ liệu máy chủ). Chuẩn hoá qua populate_record để so cùng kiểu.
  execute format('select (to_jsonb(r) - $2) = ($3 - $2) from jsonb_populate_record(null::eos.%I, $1) r', t.tbl)
    into same using cur || data, meta, cur;

  if p_base_revision is not null then
    if p_base_revision <> cur_rev then outcome := 'rejected'; reason := 'revision_conflict'; return; end if;
  elsif same then
    outcome := 'unchanged'; return;
  elsif cur_dev is distinct from p_device_id then
    outcome := 'rejected'; reason := 'revision_required'; return;
  elsif new_upd is null or new_upd <= cur_upd then
    outcome := 'rejected'; reason := 'stale_snapshot'; return;
  end if;

  if same then outcome := 'unchanged'; return; end if;

  -- Không hạ trạng thái phiên đã hoàn thành.
  if p_type = 'session' and cur ->> 'status' = 'COMPLETED' and data ->> 'status' <> 'COMPLETED' then
    outcome := 'rejected'; reason := 'status_regression'; return;
  end if;
  -- Không bỏ cờ testData một khi đã gắn.
  if (cur ->> 'test_data')::boolean and not (data ->> 'test_data')::boolean then
    data := data || jsonb_build_object('test_data', true, 'test_data_reason', cur -> 'test_data_reason');
  end if;

  execute format('update eos.%I x set (%s, source_device_id, revision, server_updated_at) = '
                 '(select %s, $3, x.revision + 1, now() from jsonb_populate_record(null::eos.%I, $4)) where %s',
                 t.tbl, cols, cols, t.tbl, where_sql)
    using p_user_id, key_val, p_device_id, data;
  outcome := 'accepted'; current_revision := cur_rev + 1;
end $$;
revoke all on function eos.apply_snapshot(uuid, uuid, text, jsonb, int) from public, anon, authenticated;

-- Con của phiên: thay toàn bộ instances + intervals theo ảnh chụp mới nhất đã được chấp nhận.
create function eos.replace_session_children(p_user_id uuid, p_session_id uuid, p_children jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare c jsonb; iv jsonb; kind text;
begin
  delete from eos.learning_session_instances where user_id = p_user_id and session_id = p_session_id;
  for c in select x from jsonb_array_elements(coalesce(p_children, '[]')) as t(x) loop
    insert into eos.learning_session_instances (user_id, session_id, instance_id, started_at, last_seen_at, ended_at, has_time,
      has_intervals, intervals_approximate, visible_ms, estimated_focused_ms)
    values (p_user_id, p_session_id, (c ->> 'instance_id')::uuid, (c ->> 'started_at')::timestamptz, (c ->> 'last_seen_at')::timestamptz,
      (c ->> 'ended_at')::timestamptz, (c ->> 'has_time')::boolean, (c ->> 'has_intervals')::boolean,
      (c ->> 'intervals_approximate')::boolean, (c ->> 'visible_ms')::bigint, (c ->> 'estimated_focused_ms')::bigint);
    foreach kind in array array['visible', 'focus'] loop
      for iv in select x from jsonb_array_elements(c -> kind) as t(x) loop
        insert into eos.learning_time_intervals (user_id, session_id, instance_id, interval_kind, starts_at, ends_at, approximate)
        values (p_user_id, p_session_id, (c ->> 'instance_id')::uuid, kind, (iv ->> 'starts_at')::timestamptz,
                (iv ->> 'ends_at')::timestamptz, (c ->> 'intervals_approximate')::boolean)
        on conflict (user_id, session_id, instance_id, interval_kind, starts_at)
        do update set ends_at = greatest(eos.learning_time_intervals.ends_at, excluded.ends_at);
      end loop;
    end loop;
  end loop;
end $$;
revoke all on function eos.replace_session_children(uuid, uuid, jsonb) from public, anon, authenticated;

-- Thẻ kiến thức: thay danh sách thẻ của một mục (giữ thứ tự).
create function eos.replace_knowledge_tags(p_user_id uuid, p_knowledge_id uuid, p_tags jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare lbl text; pos int := 0; tid uuid;
begin
  delete from eos.knowledge_entry_tags where user_id = p_user_id and knowledge_id = p_knowledge_id;
  for lbl in select jsonb_array_elements_text(coalesce(p_tags, '[]')) loop
    insert into eos.knowledge_tags (user_id, label) values (p_user_id, btrim(lbl))
    on conflict (user_id, label_key) do nothing;
    select tag_id into tid from eos.knowledge_tags where user_id = p_user_id and label_key = lower(normalize(btrim(lbl), NFC));
    insert into eos.knowledge_entry_tags (user_id, knowledge_id, tag_id, position) values (p_user_id, p_knowledge_id, tid, pos)
    on conflict (user_id, knowledge_id, tag_id) do nothing;
    pos := pos + 1;
  end loop;
end $$;
revoke all on function eos.replace_knowledge_tags(uuid, uuid, jsonb) from public, anon, authenticated;

-- p_records: mảng [{ "record": {...bản ghi client...}, "baseRevision": n|null }]
create function eos.ingest_entity_snapshots(p_device_id uuid, p_batch_id uuid, p_entity_type text, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user();
  t record; replay jsonb; item jsonb; rec jsonb; i int := -1; row jsonb; key text; ignored text[]; base int;
  res record; outcome text; reason text; retryable boolean; cur_rev int; cname text; dup_id uuid;
begin
  select * into t from eos.entity_table(p_entity_type);
  replay := eos.begin_sync_batch(uid, p_device_id, p_batch_id, p_entity_type, p_records, t.consent);
  if replay is not null then return replay; end if;

  for item in select x from jsonb_array_elements(p_records) as q(x) loop
    i := i + 1;
    rec := case when jsonb_typeof(item) = 'object' then item -> 'record' end;
    key := eos.item_key(rec, case p_entity_type when 'session' then 'sessionId' when 'result' then 'resultId' when 'note' then 'noteId'
                                                when 'review_item' then 'reviewItemId' else 'knowledgeId' end);
    outcome := null; reason := null; retryable := false; ignored := '{}'; cur_rev := null;
    begin
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(rec) <> 'object' then perform eos.reject('record_not_object'); end if;
      for cname in select jsonb_object_keys(item) loop
        if cname not in ('record', 'baseRevision') then perform eos.reject('unknown_field'); end if;
      end loop;
      base := eos.f_int(item, 'baseRevision', 1, 2147483647, false);
      if octet_length(rec::text) > 524288 then perform eos.reject('record_too_large'); end if;
      row := case p_entity_type
        when 'session' then eos.map_session(rec)
        when 'result' then eos.map_result(rec)
        when 'note' then eos.map_note(rec)
        when 'review_item' then eos.map_review_item(rec)
        else eos.map_knowledge(rec) end;
      ignored := array(select jsonb_array_elements_text(row -> '_ignored'));

      -- Trùng kiến thức (cùng loại + tiêu đề chuẩn hoá) — chỉ áp dụng cho bản ghi schema ≥ 1.2.0, nơi extension đã chặn trùng.
      -- Bản ghi cũ hơn được chấp nhận (dữ liệu lịch sử có thể đã trùng) và hiển thị qua eos.v_knowledge_duplicates.
      if p_entity_type = 'knowledge' and eos.knowledge_title_key(row ->> 'title') <> ''
         and eos.classify_schema_version(row ->> 'schema_version') in ('known', 'future_minor')
         and string_to_array(row ->> 'schema_version', '.')::int[] >= array[1, 2, 0] then
        perform pg_advisory_xact_lock(hashtextextended(uid::text || '|' || (row ->> 'type') || '|' || eos.knowledge_title_key(row ->> 'title'), 0));
        select knowledge_id into dup_id from eos.knowledge_entries
        where user_id = uid and type = row ->> 'type' and title_key = eos.knowledge_title_key(row ->> 'title')
          and knowledge_id <> (row ->> 'knowledge_id')::uuid
        limit 1;
        if dup_id is not null then perform eos.reject('duplicate_knowledge'); end if;
      end if;

      select * into res from eos.apply_snapshot(uid, p_device_id, p_entity_type, row, base);
      outcome := res.outcome; reason := res.reason; cur_rev := res.current_revision;
      if outcome = 'accepted' and p_entity_type = 'session' then
        perform eos.replace_session_children(uid, (row ->> 'session_id')::uuid, row -> '_children');
      elsif outcome = 'accepted' and p_entity_type = 'knowledge' then
        perform eos.replace_knowledge_tags(uid, (row ->> 'knowledge_id')::uuid, row -> '_tags');
      end if;
    exception
      when sqlstate 'EOS01' then
        outcome := 'rejected'; reason := left(sqlerrm, 120); ignored := '{}';
      when integrity_constraint_violation or data_exception then
        get stacked diagnostics cname = constraint_name;
        outcome := 'rejected'; ignored := '{}';
        reason := case when cname is not null and cname <> '' then left('constraint:' || cname, 120) else 'invalid_record' end;
    end;
    -- Có thể thử lại: chỉ khi client cần tải bản hiện tại rồi gửi lại kèm baseRevision.
    retryable := coalesce(reason in ('revision_conflict', 'revision_required'), false);
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields, current_revision)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, ignored, cur_rev);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

-- ---------------------------------------------------------------------------------------------- grants
revoke all on function eos.ingest_event_batch(uuid, uuid, jsonb) from public, anon;
revoke all on function eos.ingest_entity_snapshots(uuid, uuid, text, jsonb) from public, anon;
grant execute on function eos.ingest_event_batch(uuid, uuid, jsonb) to authenticated;
grant execute on function eos.ingest_entity_snapshots(uuid, uuid, text, jsonb) to authenticated;
