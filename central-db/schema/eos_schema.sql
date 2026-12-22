--
-- PostgreSQL database dump
--

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: eos; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA eos;

--
-- Name: SCHEMA eos; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA eos IS 'ENGLISH OS Central Database — bộ nhớ học tập trung tâm. KHÔNG mở qua API ở Phase 4 (không có trong api.schemas). Mọi bảng có RLS; ghi dữ liệu chỉ qua hàm đã kiểm soát.';

--
-- Name: acknowledge_data_generation(uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.acknowledge_data_generation(p_device_id uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); gen int;
begin
  perform eos.assert_active_device(uid, p_device_id);
  select data_generation into gen from eos.profiles where user_id = uid;
  update eos.devices set data_generation = gen, last_seen_at = now() where user_id = uid and device_id = p_device_id;
  return gen;
end $$;

--
-- Name: all_match(text[], text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.all_match(p text[], p_pattern text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select coalesce(bool_and(x ~ p_pattern), true) from unnest(p) as t(x) $$;

--
-- Name: api_rate_hit(text, integer, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.api_rate_hit(p_scope text, p_limit integer, p_window_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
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
end $_$;

--
-- Name: apply_snapshot(uuid, uuid, text, jsonb, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.apply_snapshot(p_user_id uuid, p_device_id uuid, p_type text, p_row jsonb, p_base_revision integer, OUT outcome text, OUT reason text, OUT current_revision integer) RETURNS record
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  t record; cols text; key_val text; cur jsonb; cur_rev int; cur_dev uuid; cur_upd timestamptz; new_upd timestamptz;
  meta text[] := array['user_id','revision','source_device_id','server_created_at','server_updated_at','result_uid','title_key'];
  data jsonb; scalar_same boolean; child_same boolean := true; same boolean; where_sql text; uid_res uuid;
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
  execute format('select (to_jsonb(r) - $2) = ($3 - $2) from jsonb_populate_record(null::eos.%I, $1) r', t.tbl)
    into scalar_same using cur || data, meta, cur;
  if p_type = 'knowledge' and p_row ? '_tags' then
    child_same := eos.knowledge_tags_canon(p_row -> '_tags') = eos.knowledge_tags_stored(p_user_id, (cur ->> 'knowledge_id')::uuid);
  elsif p_type = 'session' and p_row ? '_children' then
    child_same := eos.session_children_canon(p_row -> '_children') = eos.session_children_stored(p_user_id, (cur ->> 'session_id')::uuid);
  end if;
  same := scalar_same and child_same;

  if p_base_revision is not null then
    if p_base_revision <> cur_rev then outcome := 'rejected'; reason := 'revision_conflict'; return; end if;
  elsif same then
    outcome := 'unchanged'; return;
  elsif cur_dev is distinct from p_device_id then
    outcome := 'rejected'; reason := 'revision_required'; return;
  elsif new_upd is null or new_upd < cur_upd or (new_upd = cur_upd and not scalar_same) then
    outcome := 'rejected'; reason := 'stale_snapshot'; return;
  end if;

  if same then outcome := 'unchanged'; return; end if;

  if p_type = 'session' and cur ->> 'status' = 'COMPLETED' and data ->> 'status' <> 'COMPLETED' then
    outcome := 'rejected'; reason := 'status_regression'; return;
  end if;
  if (cur ->> 'test_data')::boolean and not (data ->> 'test_data')::boolean then
    data := data || jsonb_build_object('test_data', true, 'test_data_reason', cur -> 'test_data_reason');
  end if;

  execute format('update eos.%I x set (%s, source_device_id, revision, server_updated_at) = '
                 '(select %s, $3, x.revision + 1, now() from jsonb_populate_record(null::eos.%I, $4)) where %s',
                 t.tbl, cols, cols, t.tbl, where_sql)
    using p_user_id, key_val, p_device_id, data;
  outcome := 'accepted'; current_revision := cur_rev + 1;
end $_$;

--
-- Name: is_schema_version(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_schema_version(p text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$ select p ~ '^1\.[0-9]{1,3}\.[0-9]{1,3}$' $_$;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: devices; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.devices (
    device_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    label text NOT NULL,
    client_kind text DEFAULT 'lac-copilot-extension'::text NOT NULL,
    extension_version text NOT NULL,
    schema_version text NOT NULL,
    data_generation integer DEFAULT 1 NOT NULL,
    registered_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    revoked_reason text,
    CONSTRAINT devices_client_kind_check CHECK ((client_kind = 'lac-copilot-extension'::text)),
    CONSTRAINT devices_data_generation_check CHECK ((data_generation >= 1)),
    CONSTRAINT devices_extension_version_check CHECK ((extension_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'::text)),
    CONSTRAINT devices_label_check CHECK ((((char_length(label) >= 1) AND (char_length(label) <= 60)) AND (label !~ '[[:cntrl:]<>]'::text))),
    CONSTRAINT devices_revoked_reason_check CHECK (((revoked_reason IS NULL) OR (char_length(revoked_reason) <= 120))),
    CONSTRAINT devices_schema_version_check CHECK (eos.is_schema_version(schema_version))
);

--
-- Name: TABLE devices; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.devices IS 'Thiết bị (một cài đặt extension) của người học. Không phải sessionId/instanceId/tabId; không thu serial, MAC hay fingerprint.';

--
-- Name: assert_active_device(uuid, uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.assert_active_device(p_user_id uuid, p_device_id uuid) RETURNS eos.devices
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare d eos.devices;
begin
  select * into d from eos.devices where device_id = p_device_id and user_id = p_user_id;
  if not found then raise exception 'eos:device_not_registered' using errcode = '42501'; end if;
  if d.revoked_at is not null then raise exception 'eos:device_revoked' using errcode = '42501'; end if;
  return d;
end $$;

--
-- Name: batch_receipt(uuid, uuid, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.batch_receipt(p_user_id uuid, p_batch_id uuid, p_replayed boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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

--
-- Name: begin_sync_batch(uuid, uuid, uuid, text, jsonb, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.begin_sync_batch(p_user_id uuid, p_device_id uuid, p_batch_id uuid, p_kind text, p_items jsonb, p_consent text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  d eos.devices; gen int; h text; existing eos.sync_batches; n int;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('eos:user_data:' || p_user_id::text, 0));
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

--
-- Name: classify_schema_version(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.classify_schema_version(p text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
declare m text[];
begin
  if p is null then return 'invalid'; end if;
  m := regexp_match(p, '^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$');
  if m is null then return 'invalid'; end if;
  if m[1]::int <> 1 then return 'incompatible_major'; end if;
  if m[2]::int <= 3 then return 'known'; end if;
  return 'future_minor';
end $_$;

--
-- Name: compat_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.compat_error(p jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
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

--
-- Name: delete_all_my_learning_data(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.delete_all_my_learning_data(p_confirm text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); req uuid; counts jsonb := '{}'; c int; gen int;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
  if p_confirm is distinct from 'DELETE_ALL_MY_LEARNING_DATA' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:note:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:result:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:review_item:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:session:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:user_data:' || uid::text, 0));
  perform eos.ensure_profile(uid);
  insert into eos.privacy_requests (user_id, request_type, status) values (uid, 'delete_all', 'pending') returning request_id into req;
  delete from eos.learning_events where user_id = uid;    get diagnostics c = row_count; counts := counts || jsonb_build_object('events', c);
  delete from eos.learning_sessions where user_id = uid;  get diagnostics c = row_count; counts := counts || jsonb_build_object('sessions', c);
  delete from eos.exam_results where user_id = uid;       get diagnostics c = row_count; counts := counts || jsonb_build_object('results', c);
  delete from eos.learning_notes where user_id = uid;     get diagnostics c = row_count; counts := counts || jsonb_build_object('notes', c);
  delete from eos.review_items where user_id = uid;       get diagnostics c = row_count; counts := counts || jsonb_build_object('reviewItems', c);
  delete from eos.knowledge_entries where user_id = uid;  get diagnostics c = row_count; counts := counts || jsonb_build_object('knowledge', c);
  delete from eos.knowledge_tags where user_id = uid;
  delete from eos.sync_batches where user_id = uid;
  delete from eos.data_tombstones where user_id = uid;
  update eos.profiles set data_generation = data_generation + 1, data_cleared_at = now() where user_id = uid
  returning data_generation into gen;
  update eos.privacy_requests set status = 'completed', completed_at = now(), affected = counts where request_id = req;
  return jsonb_build_object('requestId', req, 'deleted', counts, 'dataGeneration', gen);
end $$;

--
-- Name: delete_my_account_data(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.delete_my_account_data(p_confirm text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); req uuid; had_profile boolean;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
  if p_confirm is distinct from 'DELETE_MY_ACCOUNT' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('eos:user_data:' || uid::text, 0));
  perform 1 from eos.profiles where user_id = uid for update;
  had_profile := found;
  insert into eos.privacy_requests (user_id, request_type, status, completed_at, affected)
  values (case when had_profile then uid end, 'delete_account', 'completed', now(),
          jsonb_build_object('scope', 'eos_all', 'retry', not had_profile))
  returning request_id into req;
  delete from eos.profiles where user_id = uid;
  delete from eos.api_rate_counters where bucket_key like uid::text || ':%';
  return jsonb_build_object('requestId', req, 'deleted', true, 'alreadyDeleted', not had_profile, 'authIdentityRemoved', false);
end $$;

--
-- Name: delete_my_knowledge_by_filter(text[], timestamp with time zone, timestamp with time zone, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.delete_my_knowledge_by_filter(p_types text[], p_from timestamp with time zone, p_to timestamp with time zone, p_confirm text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user(); req uuid; n int; t text; types text[] := coalesce(p_types, '{}');
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
  if p_confirm is distinct from 'DELETE_KNOWLEDGE_SELECTION' then raise exception 'eos:confirmation_required' using errcode = '22023'; end if;
  if cardinality(types) > 10 then raise exception 'eos:invalid_types' using errcode = '22023'; end if;
  foreach t in array types loop
    if t is null or not (t = any (eos.knowledge_types())) then raise exception 'eos:invalid_types' using errcode = '22023'; end if;
  end loop;
  -- Bắt buộc có ít nhất một điều kiện: "xoá toàn bộ" đã có hàm riêng (delete_all_my_learning_data) với xác nhận riêng.
  if cardinality(types) = 0 and p_from is null and p_to is null then raise exception 'eos:filter_required' using errcode = '22023'; end if;
  if p_from is not null and p_to is not null and p_from >= p_to then raise exception 'eos:invalid_range' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:user_data:' || uid::text, 0));
  perform eos.ensure_profile(uid);
  insert into eos.privacy_requests (user_id, request_type, status) values (uid, 'delete_selected', 'pending') returning request_id into req;
  with del as (
    delete from eos.knowledge_entries k
    where k.user_id = uid
      and (cardinality(types) = 0 or k.type = any (types))
      and (p_from is null or k.client_created_at >= p_from)
      and (p_to is null or k.client_created_at < p_to)
    returning k.knowledge_id
  )
  insert into eos.data_tombstones (user_id, entity_type, entity_key, reason, request_id)
  select uid, 'knowledge', d.knowledge_id::text, 'user_request', req from del d
  on conflict (user_id, entity_type, entity_key) do update set deleted_at = now(), request_id = excluded.request_id;
  get diagnostics n = row_count;

  update eos.privacy_requests set status = 'completed', completed_at = now(),
    affected = jsonb_build_object('entityType', 'knowledge', 'filter', jsonb_build_object('types', to_jsonb(types),
               'from', p_from, 'to', p_to), 'deleted', n)
  where request_id = req;
  return jsonb_build_object('requestId', req, 'entityType', 'knowledge', 'deleted', n, 'types', to_jsonb(types),
                            'from', p_from, 'to', p_to);
end $$;

--
-- Name: FUNCTION delete_my_knowledge_by_filter(p_types text[], p_from timestamp with time zone, p_to timestamp with time zone, p_confirm text); Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON FUNCTION eos.delete_my_knowledge_by_filter(p_types text[], p_from timestamp with time zone, p_to timestamp with time zone, p_confirm text) IS 'WP4 (R11/K10): xoá kiến thức của CHÍNH người dùng theo loại và/hoặc khoảng ngày tạo [from, to). Bia mộ từng mục. Không xoá dữ liệu cục bộ.';

--
-- Name: delete_my_records(text, text[]); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.delete_my_records(p_entity_type text, p_keys text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  uid uuid := eos.require_user(); req uuid; k text; n_main int := 0; n_events int := 0; c int;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
  if p_entity_type not in ('session', 'event', 'result', 'note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_keys is null or cardinality(p_keys) = 0 or cardinality(p_keys) > 500 then
    raise exception 'eos:invalid_keys' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(case when p_entity_type = 'knowledge' then 'eos:knowledge_cap:' else 'eos:snapshot:' || p_entity_type || ':' end || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:user_data:' || uid::text, 0));
  perform eos.ensure_profile(uid);
  insert into eos.privacy_requests (user_id, request_type, status) values (uid, 'delete_selected', 'pending') returning request_id into req;

  foreach k in array p_keys loop
    if k is null or char_length(k) not between 1 and 80 or k !~ '^[0-9A-Za-z:-]+$' then
      raise exception 'eos:invalid_keys' using errcode = '22023';
    end if;
    case p_entity_type
      when 'session' then
        if not eos.is_client_uuid(k) then raise exception 'eos:invalid_keys' using errcode = '22023'; end if;
        delete from eos.learning_events where user_id = uid and session_id = k::uuid; get diagnostics c = row_count; n_events := n_events + c;
        delete from eos.learning_sessions where user_id = uid and session_id = k::uuid; get diagnostics c = row_count; n_main := n_main + c;
      when 'event' then
        if not eos.is_client_uuid(k) then raise exception 'eos:invalid_keys' using errcode = '22023'; end if;
        delete from eos.learning_events where user_id = uid and event_id = k::uuid; get diagnostics c = row_count; n_main := n_main + c;
      when 'result' then
        delete from eos.exam_results where user_id = uid and source_namespace = 'study4' and external_result_id = k;
        get diagnostics c = row_count; n_main := n_main + c;
      when 'note' then
        if not eos.is_client_uuid(k) then raise exception 'eos:invalid_keys' using errcode = '22023'; end if;
        delete from eos.learning_notes where user_id = uid and note_id = k::uuid; get diagnostics c = row_count; n_main := n_main + c;
      when 'review_item' then
        delete from eos.review_items where user_id = uid and review_item_id = k; get diagnostics c = row_count; n_main := n_main + c;
      when 'knowledge' then
        if not eos.is_client_uuid(k) then raise exception 'eos:invalid_keys' using errcode = '22023'; end if;
        delete from eos.knowledge_entries where user_id = uid and knowledge_id = k::uuid; get diagnostics c = row_count; n_main := n_main + c;
    end case;
    -- Bia mộ được ghi kể cả khi dòng chưa có trên máy chủ (chặn bản gửi muộn từ hàng đợi).
    insert into eos.data_tombstones (user_id, entity_type, entity_key, reason, request_id)
    values (uid, p_entity_type, k, 'user_request', req)
    on conflict (user_id, entity_type, entity_key) do update set deleted_at = now(), request_id = excluded.request_id;
  end loop;

  update eos.privacy_requests set status = 'completed', completed_at = now(),
    affected = jsonb_build_object('entityType', p_entity_type, 'requested', cardinality(p_keys), 'deleted', n_main, 'eventsDeleted', n_events)
  where request_id = req;
  return jsonb_build_object('requestId', req, 'entityType', p_entity_type, 'deleted', n_main, 'eventsDeleted', n_events,
                            'tombstoned', cardinality(p_keys));
end $_$;

--
-- Name: ensure_profile(uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ensure_profile(p_user_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$ insert into eos.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing $$;

--
-- Name: entity_table(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.entity_table(p_type text, OUT tbl text, OUT key_col text, OUT consent text) RETURNS record
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: event_allowed_keys(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.event_allowed_keys() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select array['eventId','sessionId','sequence','globalSeq','importedGlobalSeq','schemaVersion','selectorVersion','eventType',
               'timestamp','ts','testId','resultId','pageType','instanceId','localSeq','source','payload','testData','testDataReason',
               'syncStatus','syncAttempts','nextAttemptAt','lastSyncError','syncedAt','inflightAt','attemptId','idempotencyKey','createdAt']
$$;

--
-- Name: event_types(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.event_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select array['PAGE_ENTERED','PAGE_LEFT','PAGE_HIDDEN','PAGE_VISIBLE','PART_CHANGED','QUESTION_ANSWERED','QUESTION_MARKED',
               'QUESTION_UNMARKED','PROGRESS_RECOUNTED','AUDIO_PLAY','AUDIO_PAUSE','AUDIO_ENDED','STUDY4_RESTORE_CLICKED',
               'SUBMIT_INTENT','SUBMIT_DIALOG_OPENED','SUBMIT_CANCELED','SUBMIT_NAVIGATION','QUESTION_REVIEWED','SESSION_STARTED',
               'SESSION_RESUMED','SESSION_INTERRUPTED','EXAM_SUBMITTED','RESULT_VIEWED','RESULT_OBSERVED','RESULT_PARSED',
               'REVIEW_STARTED','REVIEW_STATUS_PARSED','NOTE_SAVED','REVIEW_ITEM_SAVED','KNOWLEDGE_SAVED','KNOWLEDGE_DELETED',
               'RESULT_MANUAL_ENTRY','SESSION_TEST_DATA_FLAGGED']::text[]
$$;

--
-- Name: export_manifest(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.export_manifest() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
      'knowledge_entries', (select count(*) from eos.knowledge_entries where user_id = uid),
      'knowledge_review_log', (select count(*) from eos.knowledge_review_log where user_id = uid)));
end $$;

--
-- Name: export_my_data(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.export_my_data() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); out jsonb;
begin
  insert into eos.privacy_requests (user_id, request_type, status, completed_at) values (uid, 'export', 'completed', now());
  select jsonb_build_object(
    'format', 'english-os-central-export',
    'dbVersion', (select value from eos.db_meta where key = 'db_version'),
    'exportedAt', now(),
    'profile', (select to_jsonb(p) from eos.profiles p where p.user_id = uid),
    'devices', coalesce((select jsonb_agg(to_jsonb(d) order by d.registered_at) from eos.devices d where d.user_id = uid), '[]'),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.effective_at, c.recorded_at) from eos.consent_records c where c.user_id = uid), '[]'),
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object(
        'instances', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('intervals',
            coalesce((select jsonb_agg(jsonb_build_object('kind', t.interval_kind, 'startsAt', t.starts_at, 'endsAt', t.ends_at, 'approximate', t.approximate)
                                       order by t.interval_kind, t.starts_at)
                      from eos.learning_time_intervals t
                      where t.user_id = i.user_id and t.session_id = i.session_id and t.instance_id = i.instance_id), '[]')))
          from eos.learning_session_instances i where i.user_id = s.user_id and i.session_id = s.session_id), '[]'))
        order by s.client_created_at)
      from eos.learning_sessions s where s.user_id = uid), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.device_id, e.global_seq) from eos.learning_events e where e.user_id = uid), '[]'),
    'results', coalesce((select jsonb_agg(to_jsonb(r) order by r.first_seen_at) from eos.exam_results r where r.user_id = uid), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.client_created_at) from eos.learning_notes n where n.user_id = uid), '[]'),
    'reviewItems', coalesce((select jsonb_agg(to_jsonb(ri) order by ri.client_created_at) from eos.review_items ri where ri.user_id = uid), '[]'),
    'knowledge', coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('tags',
        coalesce((select jsonb_agg(t.label order by et.position) from eos.knowledge_entry_tags et
                  join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
                  where et.user_id = k.user_id and et.knowledge_id = k.knowledge_id), '[]'))
        order by k.client_created_at) from eos.knowledge_entries k where k.user_id = uid), '[]'),
    'knowledgeReviewLog', coalesce((select jsonb_agg(to_jsonb(r) order by r.knowledge_id, r.effective_at, r.install_id, r.client_seq, r.review_id)
        from eos.knowledge_review_log r where r.user_id = uid), '[]'),
    'tombstones', coalesce((select jsonb_agg(to_jsonb(t) order by t.deleted_at) from eos.data_tombstones t where t.user_id = uid), '[]'),
    'privacyRequests', coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at) from eos.privacy_requests q where q.user_id = uid), '[]')
  ) into out;
  return out;
end $$;

--
-- Name: export_page(text, text, integer, timestamp with time zone, bigint); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.export_page(p_section text, p_after text, p_limit integer, p_as_of timestamp with time zone, p_generation bigint) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $_$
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
end $_$;

--
-- Name: export_sections(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.export_sections() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$ select array['profile','devices','consent_records','learning_sessions','learning_session_instances','learning_time_intervals',
                   'learning_events','exam_results','learning_notes','review_items','knowledge_entries','knowledge_tags',
                   'knowledge_entry_tags','knowledge_review_log','data_tombstones','privacy_requests'] $$;

--
-- Name: export_sort_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.export_sort_key(p_section text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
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
    when 'knowledge_review_log' then 't.review_id::text'
    when 'data_tombstones' then 't.entity_type || ''|'' || t.entity_key'
    when 'privacy_requests' then 't.request_id::text'
  end
$$;

--
-- Name: f_bool(jsonb, text, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_bool(o jsonb, k text, p_required boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'boolean' then perform eos.reject('invalid_field:' || k); end if;
  return (o -> k)::boolean;
end $$;

--
-- Name: f_enum(jsonb, text, text[], boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_enum(o jsonb, k text, p_values text[], p_required boolean DEFAULT true) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'string' or not ((o ->> k) = any (p_values)) then perform eos.reject('invalid_field:' || k); end if;
  return o ->> k;
end $$;

--
-- Name: f_int(jsonb, text, numeric, numeric, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_int(o jsonb, k text, p_min numeric, p_max numeric, p_required boolean DEFAULT true) RETURNS bigint
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: f_ms(jsonb, text, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_ms(o jsonb, k text, p_required boolean DEFAULT true) RETURNS timestamp with time zone
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: f_num(jsonb, text, numeric, numeric); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_num(o jsonb, k text, p_min numeric, p_max numeric) RETURNS numeric
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare n numeric;
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then return null; end if;
  if jsonb_typeof(o -> k) <> 'number' then perform eos.reject('invalid_field:' || k); end if;
  n := (o ->> k)::numeric;
  if n < p_min or n > p_max then perform eos.reject('invalid_field:' || k); end if;
  return n;
end $$;

--
-- Name: f_object_keys(jsonb, text, text[]); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_object_keys(o jsonb, p_path text, p_allowed text[]) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare k text;
begin
  if o is null or jsonb_typeof(o) = 'null' then return; end if;
  if jsonb_typeof(o) <> 'object' then perform eos.reject('invalid_field:' || p_path); end if;
  for k in select jsonb_object_keys(o) loop
    if eos.is_forbidden_key(k) then perform eos.reject('sensitive_field'); end if;
    if not (k = any (p_allowed)) then perform eos.reject('unknown_field:' || p_path); end if;
  end loop;
end $$;

--
-- Name: f_s4id(jsonb, text, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_s4id(o jsonb, k text, p_required boolean DEFAULT false) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$ select eos.f_text(o, k, 15, p_required, '^[0-9]{1,15}$') $_$;

--
-- Name: f_text(jsonb, text, integer, boolean, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_text(o jsonb, k text, p_max integer, p_required boolean DEFAULT false, p_pattern text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: f_text_array(jsonb, text, integer, integer, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_text_array(o jsonb, k text, p_max_items integer, p_max_len integer, p_pattern text DEFAULT NULL::text) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: f_uuid(jsonb, text, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_uuid(o jsonb, k text, p_required boolean DEFAULT true) RETURNS uuid
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
begin
  if not (o ? k) or jsonb_typeof(o -> k) = 'null' then
    if p_required then perform eos.reject('invalid_field:' || k); end if;
    return null;
  end if;
  if jsonb_typeof(o -> k) <> 'string' or not eos.is_client_uuid(o ->> k) then perform eos.reject('invalid_field:' || k); end if;
  return (o ->> k)::uuid;
end $$;

--
-- Name: f_uuid_array(jsonb, text, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.f_uuid_array(o jsonb, k text, p_max_items integer) RETURNS uuid[]
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $_$
declare t text[];
begin
  t := eos.f_text_array(o, k, p_max_items, 36, '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
  return t::uuid[];
end $_$;

--
-- Name: field_status_values(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.field_status_values() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select array['verified','derived','missing','unverified','manual','not_collected','undefined']::text[] $$;

--
-- Name: filter_top_keys(jsonb, text[], text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.filter_top_keys(o jsonb, p_allowed text[], p_schema_version text, OUT filtered jsonb, OUT ignored text[]) RETURNS record
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: finish_sync_batch(uuid, uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.finish_sync_batch(p_user_id uuid, p_batch_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  update eos.sync_batches b set
    accepted_count  = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome = 'accepted'),
    duplicate_count = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome in ('duplicate', 'unchanged')),
    rejected_count  = (select count(*) from eos.sync_receipts r where r.user_id = b.user_id and r.batch_id = b.batch_id and r.outcome = 'rejected')
  where b.user_id = p_user_id and b.batch_id = p_batch_id;
  return eos.batch_receipt(p_user_id, p_batch_id, false);
end $$;

--
-- Name: get_entity(text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.get_entity(p_entity_type text, p_key text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$ select eos.get_entity(p_entity_type, p_key, null) $$;

--
-- Name: get_entity(text, text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.get_entity(p_entity_type text, p_key text, p_client_schema text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare uid uuid := eos.require_user(); out jsonb; k eos.knowledge_entries;
        v13 boolean := p_client_schema is not null and eos.schema_at_least(p_client_schema, '1.3.0');
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_key is null or char_length(p_key) not between 1 and 80 or p_key !~ '^[0-9A-Za-z:-]+$' then
    raise exception 'eos:invalid_keys' using errcode = '22023';
  end if;
  if p_client_schema is not null and not eos.is_schema_version(p_client_schema) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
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
    select * into k from eos.knowledge_entries x where x.user_id = uid and x.knowledge_id::text = p_key;
    -- client < 1.3 không biết loại mới → coi như không có (không lộ hình dạng nó không xử lý được).
    if found and (v13 or k.type = any (eos.knowledge_types_v12())) then
      out := jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision, 'serverUpdatedAt', k.server_updated_at,
             'sourceDeviceId', k.source_device_id,
             'record', case when v13 then eos.to_client_knowledge_v13(k) else eos.to_client_knowledge(k) end);
    end if;
  end if;
  if out is null and exists (select 1 from eos.data_tombstones t where t.user_id = uid and t.entity_type = p_entity_type and t.entity_key = p_key) then
    return jsonb_build_object('key', p_key, 'deleted', true);
  end if;
  return out;
end $_$;

--
-- Name: has_active_consent(uuid, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.has_active_consent(p_user_id uuid, p_type text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select coalesce((select status = 'granted' from eos.consent_records
                   where user_id = p_user_id and consent_type = p_type
                   order by effective_at desc, record_seq desc limit 1), false)
$$;

--
-- Name: ingest_entity_snapshots(uuid, uuid, text, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ingest_entity_snapshots(p_device_id uuid, p_batch_id uuid, p_entity_type text, p_records jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user();
  t record; replay jsonb; item jsonb; rec jsonb; i int := -1; row jsonb; key text; ignored text[]; base int;
  res record; outcome text; reason text; retryable boolean; cur_rev int; cname text;
begin
  select * into t from eos.entity_table(p_entity_type);
  if p_entity_type = 'knowledge' then
    perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  else
    perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:' || p_entity_type || ':' || uid::text, 0));
  end if;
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
      if p_entity_type = 'result' then
        if eos.result_summary_bounds_error(row -> 'summary') is not null then perform eos.reject('invalid_field:summary'); end if;
        if eos.result_summary_bounds_error(row -> 'manual_summary') is not null then perform eos.reject('invalid_field:manualSummary'); end if;
      end if;
      ignored := array(select jsonb_array_elements_text(row -> '_ignored'));
      if p_entity_type = 'knowledge' then row := eos.knowledge_precheck(uid, row); end if;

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
    retryable := coalesce(reason in ('revision_conflict', 'revision_required'), false);
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields, current_revision)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, ignored, cur_rev);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

--
-- Name: ingest_event_batch(uuid, uuid, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ingest_event_batch(p_device_id uuid, p_batch_id uuid, p_events jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user();
  replay jsonb; ev jsonb; i int := -1; row jsonb; key text; ignored text[];
  outcome text; reason text; retryable boolean; existing record; ins_id uuid; cname text;
begin
  -- G1-FINAL-F01 (0017): cùng khoá với delete_my_records('event'), lấy TRƯỚC begin_sync_batch.
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:event:' || uid::text, 0));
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

--
-- Name: ingest_review_log(uuid, uuid, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ingest_review_log(p_device_id uuid, p_batch_id uuid, p_entries jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user(); replay jsonb; e jsonb; i int := -1; key text; outcome text; reason text; retryable boolean;
  cname text; rid uuid; kid uuid; kind text; grade text; status text; rat timestamptz; eff timestamptz; skew boolean; seq bigint;
  h text; prev text; sv text; td boolean; recv timestamptz := date_trunc('milliseconds', now());
begin
  -- G1-FINAL-F01 (0017): cùng khoá với bản chụp kiến thức, lấy TRƯỚC begin_sync_batch (thứ tự khoá toàn cục của 0016).
  perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  replay := eos.begin_sync_batch(uid, p_device_id, p_batch_id, 'review_log', p_entries, 'remote_sync_knowledge');
  if replay is not null then return replay; end if;

  for e in select x from jsonb_array_elements(p_entries) as q(x) loop
    i := i + 1;
    key := eos.item_key(e, 'reviewId');
    outcome := null; reason := null; retryable := false;
    begin
      if jsonb_typeof(e) <> 'object' then perform eos.reject('record_not_object'); end if;
      for cname in select jsonb_object_keys(e) loop
        if eos.is_forbidden_key(cname) then perform eos.reject('sensitive_field'); end if;
        if cname not in ('reviewId','knowledgeId','kind','grade','status','reviewedAt','installId','clientSeq','effectiveAt',
                         'clockSkew','schemaVersion','createdAt','testData') then perform eos.reject('unknown_field'); end if;
      end loop;
      sv := coalesce(eos.f_text(e, 'schemaVersion', 11), '1.3.0');
      if eos.classify_schema_version(sv) not in ('known', 'future_minor') or not eos.schema_at_least(sv, '1.3.0') then
        perform eos.reject('invalid_schema_version');
      end if;
      rid := eos.f_uuid(e, 'reviewId');
      kid := eos.f_uuid(e, 'knowledgeId');
      kind := eos.f_enum(e, 'kind', array['graded', 'status_set']);
      grade := eos.f_enum(e, 'grade', array['again', 'hard', 'good'], false);
      status := eos.f_enum(e, 'status', array['new', 'learning', 'reviewing', 'mastered', 'archived'], false);
      if kind = 'graded' and (grade is null or status is not null) then perform eos.reject('invalid_field:grade'); end if;
      if kind = 'status_set' and grade is not null then perform eos.reject('invalid_field:status'); end if;
      rat := eos.f_ms(e, 'reviewedAt');
      seq := eos.f_int(e, 'clientSeq', 1, 1000000000000);
      perform eos.f_uuid(e, 'installId');
      perform eos.f_ms(e, 'effectiveAt', false);
      perform eos.f_bool(e, 'clockSkew');
      perform eos.f_ms(e, 'createdAt', false);
      td := coalesce(eos.f_bool(e, 'testData'), false);
      -- F-07: testData là NỘI DUNG — cùng reviewId mà đổi cờ (theo cả hai chiều) → review_conflict, không âm thầm bỏ/đổi cờ.
      h := eos.jsonb_sha256(jsonb_build_object('reviewId', rid, 'knowledgeId', kid, 'kind', kind, 'grade', grade, 'status', status,
                                               'reviewedAt', eos.ts_ms(rat), 'installId', (e ->> 'installId')::uuid, 'clientSeq', seq,
                                               'testData', td));

      select r.content_hash into prev from eos.knowledge_review_log r where r.user_id = uid and r.review_id = rid;
      if prev is not null then
        if prev = h then outcome := 'duplicate'; else perform eos.reject('review_conflict'); end if;
      elsif exists (select 1 from eos.data_tombstones x where x.user_id = uid and x.entity_type = 'knowledge' and x.entity_key = kid::text) then
        perform eos.reject('deleted_on_server');
      elsif not exists (select 1 from eos.knowledge_entries k where k.user_id = uid and k.knowledge_id = kid) then
        perform eos.reject('knowledge_not_found');
      elsif td and exists (select 1 from eos.knowledge_entries k where k.user_id = uid and k.knowledge_id = kid and not k.test_data) then
        -- F-07: lượt ôn dữ liệu test không được gắn vào mục học thật (tách biệt; không thể làm sai thống kê/SRS).
        perform eos.reject('test_data_mismatch');
      else
        perform pg_advisory_xact_lock(hashtextextended(uid::text || '|review|' || kid::text, 0));
        if (select count(*) from eos.knowledge_review_log r where r.user_id = uid and r.knowledge_id = kid) >= 10000 then
          perform eos.reject('review_log_full');
        end if;
        skew := rat > recv + interval '5 minutes';
        eff := case when skew then recv else rat end;
        insert into eos.knowledge_review_log (user_id, review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew,
          install_id, client_seq, content_hash, test_data, schema_version, source_device_id, received_at)
        values (uid, rid, kid, kind, grade, status, rat, eff, skew, (e ->> 'installId')::uuid, seq, h,
          td, sv, p_device_id, recv)
        on conflict (user_id, review_id) do nothing;
        if found then outcome := 'accepted';
        else
          select r.content_hash into prev from eos.knowledge_review_log r where r.user_id = uid and r.review_id = rid;
          if prev = h then outcome := 'duplicate'; else perform eos.reject('review_conflict'); end if;
        end if;
      end if;
    exception
      when sqlstate 'EOS01' then
        outcome := 'rejected'; reason := left(sqlerrm, 120);
      when integrity_constraint_violation or data_exception then
        get stacked diagnostics cname = constraint_name;
        outcome := 'rejected';
        reason := case when cname is not null and cname <> '' then left('constraint:' || cname, 120) else 'invalid_record' end;
    end;
    retryable := coalesce(reason = 'knowledge_not_found', false);
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields, current_revision)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, '{}', null);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

--
-- Name: is_client_uuid(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_client_uuid(p text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$ select p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' $_$;

--
-- Name: is_forbidden_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_forbidden_key(p text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select p ~* '(password|passwd|cookie|token|secret|csrf|xsrf|authorization|apikey|api_key|credential|answerkey|correctanswer|transcript|explanation|innerhtml|outerhtml|userid|email|phone|__proto__|constructor|prototype)'
$$;

--
-- Name: is_safe_json(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_safe_json(p jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select p is null or eos.safe_json_error(p) is null $$;

--
-- Name: is_safe_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_safe_key(p text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select p is not null and char_length(p) between 1 and 80 and p !~ '[[:cntrl:]<>]' and not eos.is_forbidden_key(p)
$$;

--
-- Name: is_study4_id(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.is_study4_id(p text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$ select p ~ '^[0-9]{1,15}$' $_$;

--
-- Name: item_key(jsonb, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.item_key(p jsonb, k text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $_$ select case when jsonb_typeof(p) = 'object' and jsonb_typeof(p -> k) = 'string' and (p ->> k) ~ '^[0-9A-Za-z:-]{1,80}$'
                  then p ->> k end $_$;

--
-- Name: json_ms(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.json_ms(p jsonb) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select case when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric else null end $$;

--
-- Name: json_text(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.json_text(p jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select case when jsonb_typeof(p) = 'string' then p #>> '{}' else null end $$;

--
-- Name: json_text_array(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.json_text_array(p jsonb) RETURNS text[]
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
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

--
-- Name: jsonb_sha256(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.jsonb_sha256(p jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select encode(sha256(convert_to(p::text, 'UTF8')), 'hex') $$;

--
-- Name: knowledge_base_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_base_key(p text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
  select btrim(regexp_replace(btrim(regexp_replace(lower(normalize(translate(coalesce(p, ''),
           U&'\2018\2019\201A\201B\02BC\0060\00B4\201C\201D\201E\201F\2010\2011\2012\2013\2014\2015\2212',
           repeat(chr(39), 7) || repeat('"', 4) || repeat('-', 7)), NFC)), '\s+', ' ', 'g')), '[\s.,;:!?' || chr(8230) || ']+$', ''))
$_$;

--
-- Name: knowledge_context_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_context_error(p jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare k text; t text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'object' then return 'invalid_context'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('text', 'authoredBy', 'sourceKind') then return 'invalid_context'; end if;
  end loop;
  if jsonb_typeof(p -> 'text') is distinct from 'string' then return 'invalid_context'; end if;
  t := p ->> 'text';
  if char_length(t) > 500 or t ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then return 'invalid_context'; end if;
  if (p ->> 'authoredBy') is distinct from 'user' or jsonb_typeof(p -> 'authoredBy') <> 'string' then return 'invalid_context'; end if;
  if jsonb_typeof(p -> 'sourceKind') is distinct from 'string'
     or (p ->> 'sourceKind') not in ('own_sentence', 'user_typed', 'none') then return 'invalid_context'; end if;
  if (p ->> 'sourceKind') = 'none' and t <> '' then return 'invalid_context'; end if;
  if (p ->> 'sourceKind') <> 'none' and t !~ '\S' then return 'invalid_context'; end if;
  return null;
end $$;

--
-- Name: knowledge_fields_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_fields_error(p jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: knowledge_normalized_key(text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_normalized_key(p_type text, p_title text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
declare k text := eos.knowledge_base_key(p_title); m text[];
begin
  if k = '' then return ''; end if;
  if p_type in ('vocabulary', 'phrasalVerb') then
    m := regexp_match(k, '^to (.+)$');
    if m is not null then k := m[1]; end if;
  end if;
  if p_type = 'vocabulary' then
    m := regexp_match(k, '^(?:a|an|the) (.+)$');
    if m is not null then k := m[1]; end if;
  end if;
  if p_type in ('idiom', 'collocation') then
    k := array_to_string(array(
      select case when w in ('sb', 'sb.', 'someone', 'somebody', 'smb', 'smb.') then 'sb'
                  when w in ('sth', 'sth.', 'something', 'smth', 'smth.') then 'sth' else w end
      from unnest(string_to_array(k, ' ')) with ordinality as t(w, i) order by i), ' ');
  end if;
  return btrim(k);
end $_$;

--
-- Name: knowledge_precheck(uuid, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_precheck(p_user_id uuid, p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  cur eos.knowledge_entries; has_cur boolean; v13 boolean := coalesce((p_row ->> '_v13')::boolean, false); out jsonb := p_row - '_v13';
  typ text := p_row ->> 'type'; nk text; sk text; tk text; dup uuid; kid uuid := (p_row ->> 'knowledge_id')::uuid;
begin
  select * into cur from eos.knowledge_entries where user_id = p_user_id and knowledge_id = kid;
  has_cur := found;
  if not has_cur then
    if (select count(*) from eos.knowledge_entries where user_id = p_user_id) >= 20000 then perform eos.reject('knowledge_limit_reached'); end if;
  elsif not v13 then
    if not (cur.type = any (eos.knowledge_types_v12())) then perform eos.reject('type_not_supported_by_client'); end if;
    if eos.schema_at_least(cur.schema_version, '1.3.0') then out := out - 'schema_version'; end if;
  else
    if (p_row ->> 'origin') is distinct from cur.origin then perform eos.reject('origin_immutable'); end if;
    if cur.provenance is not null then
      if jsonb_strip_nulls(p_row -> 'provenance') - 'editedByUser' is distinct from jsonb_strip_nulls(cur.provenance) - 'editedByUser' then
        perform eos.reject('provenance_immutable');
      end if;
      if (cur.provenance ->> 'editedByUser')::boolean then
        out := jsonb_set(out, '{provenance,editedByUser}', 'true'::jsonb);
      end if;
    end if;
  end if;

  if v13 then
    nk := eos.knowledge_normalized_key(typ, p_row ->> 'title');
    sk := coalesce(p_row ->> 'sense_key', '');
    if nk <> '' and (not has_cur or (cur.type, cur.normalized_key, cur.sense_key) is distinct from (typ, nk, sk)) then
      perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|' || typ || '|' || nk || '|' || sk, 0));
      select knowledge_id into dup from eos.knowledge_entries
      where user_id = p_user_id and type = typ and normalized_key = nk and sense_key = sk and knowledge_id <> kid limit 1;
      if dup is not null then perform eos.reject('duplicate_knowledge'); end if;
    end if;
  elsif eos.schema_at_least(p_row ->> 'schema_version', '1.2.0') then
    tk := eos.knowledge_title_key(p_row ->> 'title');
    if tk <> '' and (not has_cur or (cur.type, cur.title_key) is distinct from (typ, tk)) then
      perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|' || typ || '|' || tk, 0));
      select knowledge_id into dup from eos.knowledge_entries
      where user_id = p_user_id and type = typ and title_key = tk and knowledge_id <> kid limit 1;
      if dup is not null then perform eos.reject('duplicate_knowledge'); end if;
    end if;
  end if;
  return out;
end $$;

--
-- Name: knowledge_provenance_error(jsonb, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_provenance_error(p jsonb, p_origin text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $_$
declare k text; c numeric;
begin
  if p_origin is null or p_origin = 'user' then
    return case when p is null or jsonb_typeof(p) = 'null' then null else 'unexpected_provenance' end;
  end if;
  if p is null or jsonb_typeof(p) = 'null' then return 'missing_provenance'; end if;
  if jsonb_typeof(p) <> 'object' then return 'invalid_provenance'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('generator', 'generatorVersion', 'ruleId', 'inputHash', 'createdAt', 'signal', 'editedByUser') then
      return 'invalid_provenance';
    end if;
  end loop;
  if jsonb_typeof(p -> 'generator') is distinct from 'string' or (p ->> 'generator') <> p_origin then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'generatorVersion') is distinct from 'string' or (p ->> 'generatorVersion') !~ '^[0-9A-Za-z._-]{1,20}$' then
    return 'invalid_provenance';
  end if;
  if coalesce(jsonb_typeof(p -> 'ruleId'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'ruleId') <> 'string' or (p ->> 'ruleId') !~ '^[A-Za-z0-9._:-]{1,60}$') then return 'invalid_provenance'; end if;
  if coalesce(jsonb_typeof(p -> 'inputHash'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'inputHash') <> 'string' or (p ->> 'inputHash') !~ '^[0-9a-f]{64}$') then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'createdAt') is distinct from 'number' then return 'invalid_provenance'; end if;
  c := (p ->> 'createdAt')::numeric;
  if c < 946684800000 or c > 4102444800000 or c <> trunc(c) then return 'invalid_provenance'; end if;
  if coalesce(jsonb_typeof(p -> 'signal'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'signal') <> 'string' or (p ->> 'signal') not in ('strong', 'weak')) then return 'invalid_provenance'; end if;
  if p_origin = 'rules' and (coalesce(jsonb_typeof(p -> 'ruleId'), 'null') = 'null' or coalesce(jsonb_typeof(p -> 'inputHash'), 'null') = 'null'
                             or coalesce(jsonb_typeof(p -> 'signal'), 'null') = 'null') then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'editedByUser') is distinct from 'boolean' then return 'invalid_provenance'; end if;
  return null;
end $_$;

--
-- Name: knowledge_review_readiness(text, text, jsonb, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_review_readiness(p_type text, p_title text, p_fields jsonb, p_learning_status text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare spec text[][]; g int; ok boolean; k text; f jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if p_learning_status = 'archived' then return 'archived'; end if;
  spec := case p_type
    when 'vocabulary'   then array[array['meaning', 'meaningVi', '']]
    when 'paraphrase'   then array[array['meaning', 'meaningVi', 'paraphrase']]
    when 'collocation'  then array[array['meaning', 'meaningVi', '']]
    when 'phrasalVerb'  then array[array['meaning', 'meaningVi', '']]
    when 'idiom'        then array[array['meaning', 'meaningVi', '']]
    when 'grammar'      then array[array['pattern', 'usage', 'rule']]
    when 'tip'          then array[array['tipText', 'content', '']]
    when 'errorPattern' then array[array['wrong', 'description'], array['right', 'remedy']]
    when 'personalNote' then array[array['text', 'content', '']]
    else null end;
  if spec is null then return 'not_reviewable'; end if;
  if coalesce(p_title, '') !~ '\S' then return 'incomplete'; end if;
  for g in 1 .. array_length(spec, 1) loop
    ok := false;
    foreach k in array spec[g:g] loop
      if k <> '' and jsonb_typeof(f -> k) = 'string' and (f ->> k) ~ '\S' then ok := true; end if;
    end loop;
    if not ok then return 'incomplete'; end if;
  end loop;
  return 'ready';
end $$;

--
-- Name: knowledge_sense_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_sense_key(p text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select btrim(regexp_replace(lower(normalize(coalesce(p, ''), NFC)), '\s+', ' ', 'g')) $$;

--
-- Name: knowledge_srs_replay(uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_srs_replay(p_knowledge_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user();
begin
  -- F-07: lượt ôn testData KHÔNG BAO GIỜ ảnh hưởng SRS của mục học thật (= ReviewLog.replay JS với parentTestData).
  return eos.srs_replay(coalesce((select jsonb_agg(eos.to_client_review_entry(r)) from eos.knowledge_review_log r
                                  join eos.knowledge_entries k on k.user_id = r.user_id and k.knowledge_id = r.knowledge_id
                                  where r.user_id = uid and r.knowledge_id = p_knowledge_id and (not r.test_data or k.test_data)),
                                 '[]'::jsonb));
end $$;

--
-- Name: knowledge_tags_canon(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_tags_canon(p_tags jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select coalesce(jsonb_agg(k order by first_pos), '[]'::jsonb)
  from (select lower(normalize(btrim(x), NFC)) as k, min(o) as first_pos
        from jsonb_array_elements_text(coalesce(p_tags, '[]'::jsonb)) with ordinality as t(x, o)
        group by 1) q
$$;

--
-- Name: knowledge_tags_stored(uuid, uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_tags_stored(p_user_id uuid, p_knowledge_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select coalesce(jsonb_agg(t.label_key order by et.position), '[]'::jsonb)
  from eos.knowledge_entry_tags et join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
  where et.user_id = p_user_id and et.knowledge_id = p_knowledge_id
$$;

--
-- Name: knowledge_title_key(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_title_key(p text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
  select btrim(regexp_replace(regexp_replace(lower(normalize(coalesce(p, ''), NFC)), '\s+', ' ', 'g'), '[\s.,;:!?…]+$', ''))
$_$;

--
-- Name: knowledge_types(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select eos.knowledge_types_v12() || array['phrasalVerb','idiom','insight'] $$;

--
-- Name: knowledge_types_v12(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.knowledge_types_v12() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$ select array['vocabulary','grammar','collocation','paraphrase','tip','errorPattern','personalNote'] $$;

--
-- Name: list_my_knowledge(bigint, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.list_my_knowledge(p_after bigint, p_limit integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); p jsonb;
begin
  p := eos.pull_entities('knowledge', p_after, p_limit, '1.3.0');
  return jsonb_set(p, '{items}', coalesce((
    select jsonb_agg(i || jsonb_build_object('record', (i -> 'record') || jsonb_build_object('normalizedKey', k.normalized_key)) order by o)
    from jsonb_array_elements(p -> 'items') with ordinality as a(i, o)
    join eos.knowledge_entries k on k.user_id = uid and k.knowledge_id = (i ->> 'key')::uuid), '[]'::jsonb));
end $$;

--
-- Name: FUNCTION list_my_knowledge(p_after bigint, p_limit integer); Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON FUNCTION eos.list_my_knowledge(p_after bigint, p_limit integer) IS 'WP4 (T5): kho kiến thức hình dạng 1.3 + normalizedKey (dẫn xuất) cho trang web CHỈ ĐỌC. Không dùng cho đồng bộ ghi.';

--
-- Name: map_event(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_event(p_ev jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: map_intervals(jsonb, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_intervals(a jsonb, p_path text) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: map_knowledge(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_knowledge(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
declare
  f record; k jsonb; sv text; src jsonb; m jsonb; tags text[]; v13 boolean; origin text; sk text; e text; out jsonb;
  allowed text[] := array['knowledgeId','type','title','fields','note','tags','errorCategory','source','mastery','origin','testData',
                          'testDataReason','createdAt','updatedAt','schemaVersion'];
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  v13 := sv is not null and eos.classify_schema_version(sv) in ('known', 'future_minor') and eos.schema_at_least(sv, '1.3.0');
  if v13 then allowed := allowed || array['senseKey','context','provenance','reviewState','learningStatus']; end if;
  select * into f from eos.filter_top_keys(p, allowed, sv);
  k := f.filtered;
  e := eos.knowledge_fields_error(k -> 'fields');
  if e is not null then
    if e = 'fields_forbidden_key' then perform eos.reject('sensitive_field'); end if;
    perform eos.reject('invalid_field:fields');
  end if;
  src := coalesce(nullif(k -> 'source', 'null'::jsonb), '{}'::jsonb);
  perform eos.f_object_keys(src, 'source', array['sessionId','testId','resultId','qid','questionNumber','partLabel']);
  m := k -> 'mastery';
  if m is null or jsonb_typeof(m) <> 'object' then perform eos.reject('invalid_field:mastery'); end if;
  perform eos.f_object_keys(m, 'mastery', array['level','label','reviewCount','lastReviewedAt']);
  tags := eos.f_text_array(k, 'tags', 10, 40, '^[^[:cntrl:]<>]+$');

  if v13 then
    -- Bản nháp AI / gợi ý bị từ chối không bao giờ được đồng bộ.
    if coalesce(jsonb_typeof(k -> 'reviewState'), 'null') <> 'null' and (k ->> 'reviewState') is distinct from 'confirmed' then
      perform eos.reject('draft_not_syncable');
    end if;
    origin := coalesce(eos.f_enum(k, 'origin', array['user','rules','import'], false), 'user');
    if coalesce(jsonb_typeof(k -> 'senseKey'), 'null') not in ('null', 'string') then perform eos.reject('invalid_sense_key'); end if;
    sk := coalesce(k ->> 'senseKey', '');
    if char_length(sk) > 40 or sk ~ '[[:cntrl:]<>]' then perform eos.reject('invalid_sense_key'); end if;
    if sk <> eos.knowledge_sense_key(sk) then perform eos.reject('sense_key_not_normalized'); end if;
    e := eos.knowledge_context_error(k -> 'context');
    if e is not null then perform eos.reject(e); end if;
    e := eos.knowledge_provenance_error(nullif(k -> 'provenance', 'null'::jsonb), origin);
    if e is not null then perform eos.reject(e); end if;
  elsif k ? 'origin' and jsonb_typeof(k -> 'origin') <> 'null' and (k ->> 'origin') is distinct from 'user' then
    perform eos.reject('invalid_field:origin');   -- lược đồ ≤ 1.2 chỉ có kiến thức do người dùng tạo
  end if;

  out := jsonb_build_object(
    'knowledge_id', eos.f_uuid(k, 'knowledgeId'),
    'type', eos.f_enum(k, 'type', case when v13 then eos.knowledge_types() else eos.knowledge_types_v12() end),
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
    'test_data', coalesce(eos.f_bool(k, 'testData'), false),
    'test_data_reason', eos.f_text(k, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(k, 'createdAt'),
    'client_updated_at', eos.f_ms(k, 'updatedAt'),
    '_key', k ->> 'knowledgeId',
    '_ignored', to_jsonb(f.ignored),
    '_tags', to_jsonb(tags),
    '_v13', v13);
  if v13 then
    out := out || jsonb_build_object('origin', origin, 'sense_key', sk, 'context', nullif(k -> 'context', 'null'::jsonb),
                                     -- F-05: dạng chuẩn — khoá giá trị null ≡ khoá vắng mặt (khớp knowledgeModel.canonicalProvenance JS).
                                     'provenance', jsonb_strip_nulls(nullif(k -> 'provenance', 'null'::jsonb)));
    if coalesce(jsonb_typeof(k -> 'learningStatus'), 'null') <> 'null' then
      out := out || jsonb_build_object('learning_status',
        eos.f_enum(k, 'learningStatus', array['new','learning','reviewing','mastered','archived']));
    end if;
  end if;
  return out;
end $_$;

--
-- Name: map_note(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_note(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: map_result(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_result(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: map_review_item(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_review_item(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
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
end $_$;

--
-- Name: map_session(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_session(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $_$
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
end $_$;

--
-- Name: map_time_stats(jsonb, text, boolean); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.map_time_stats(t jsonb, p_path text, p_required boolean) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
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

--
-- Name: meta_int(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.meta_int(p_key text) RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$ select value::bigint from eos.db_meta where key = p_key $$;

--
-- Name: ms_to_ts(numeric); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ms_to_ts(p numeric) RETURNS timestamp with time zone
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select case when p is null or p < 946684800000 or p > 4102444800000 then null
              else to_timestamp(p / 1000.0) end
$$;

--
-- Name: next_change_seq(uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.next_change_seq(p_user_id uuid) RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$
  insert into eos.change_counters as c (user_id, last_seq) values (p_user_id, 1)
  on conflict (user_id) do update set last_seq = c.last_seq + 1
  returning last_seq
$$;

--
-- Name: page_types(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.page_types() RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select array['HOME','TEST_LIST','TEST_INFO','EXAM_PRACTICE','EXAM_FULL','EXAM_V2','EXAM_RETAKE','RESULT','REVIEW',
               'REVIEW_EMBED','ANALYTICS','ACCOUNT','AUTH','ERROR','UNKNOWN','NOT_STUDY4']::text[]
$$;

--
-- Name: payload_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.payload_error(p jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select case
    when p is null or jsonb_typeof(p) <> 'object' then 'payload_not_object'
    when pg_column_size(p) > 32768 then 'payload_too_large'
    else eos.safe_json_error(p)
  end
$$;

--
-- Name: pull_entities(text, bigint, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.pull_entities(p_entity_type text, p_after bigint, p_limit integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$ select eos.pull_entities(p_entity_type, p_after, p_limit, null) - 'knowledgeShape' $$;

--
-- Name: pull_entities(text, bigint, integer, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.pull_entities(p_entity_type text, p_after bigint, p_limit integer, p_client_schema text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user(); items jsonb; lim int; gen bigint; last bigint; more boolean; scanned int;
  v13 boolean := p_client_schema is not null and eos.schema_at_least(p_client_schema, '1.3.0');
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_after is null or p_after < 0 then raise exception 'eos:invalid_cursor' using errcode = '22023'; end if;
  if p_client_schema is not null and not eos.is_schema_version(p_client_schema) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
  end if;
  lim := least(greatest(coalesce(p_limit, 100), 1), 200);
  select data_generation into gen from eos.profiles where user_id = uid;
  if p_entity_type = 'note' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), count(*), max(x.seq) into items, scanned, last from (
      select n.change_seq seq, jsonb_build_object('key', n.note_id, 'changeSeq', n.change_seq, 'revision', n.revision,
             'serverUpdatedAt', n.server_updated_at, 'sourceDeviceId', n.source_device_id, 'record', eos.to_client_note(n)) item
      from eos.learning_notes n where n.user_id = uid and n.change_seq > p_after order by n.change_seq limit lim + 1) x;
  elsif p_entity_type = 'review_item' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), count(*), max(x.seq) into items, scanned, last from (
      select r.change_seq seq, jsonb_build_object('key', r.review_item_id, 'changeSeq', r.change_seq, 'revision', r.revision,
             'serverUpdatedAt', r.server_updated_at, 'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_item(r)) item
      from eos.review_items r where r.user_id = uid and r.change_seq > p_after order by r.change_seq limit lim + 1) x;
  else
    -- Quét lim+1 dòng theo change_seq; chỉ đưa vào items dòng hiển thị được với schema client.
    select coalesce(jsonb_agg(x.item order by x.seq) filter (where x.visible and x.rn <= lim), '[]'), count(*),
           max(x.seq) filter (where x.rn <= lim) into items, scanned, last from (
      select k.change_seq seq, row_number() over (order by k.change_seq) rn,
             (v13 or k.type = any (eos.knowledge_types_v12())) visible,
             jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision,
               'serverUpdatedAt', k.server_updated_at, 'sourceDeviceId', k.source_device_id,
               'record', case when v13 then eos.to_client_knowledge_v13(k) else eos.to_client_knowledge(k) end) item
      from eos.knowledge_entries k where k.user_id = uid and k.change_seq > p_after order by k.change_seq limit lim + 1) x;
    more := scanned > lim;
    return jsonb_build_object('entityType', p_entity_type, 'items', items, 'nextCursor', coalesce(last, p_after),
                              'hasMore', more, 'dataGeneration', coalesce(gen, 0),
                              'knowledgeShape', case when v13 then '1.3.0' else '1.2.0' end);
  end if;
  more := scanned > lim;
  if more then
    items := items - lim;
    last := (items -> (lim - 1) ->> 'changeSeq')::bigint;
  end if;
  return jsonb_build_object('entityType', p_entity_type, 'items', items, 'nextCursor', coalesce(last, p_after),
                            'hasMore', more, 'dataGeneration', coalesce(gen, 0));
end $$;

--
-- Name: pull_review_log(bigint, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.pull_review_log(p_after bigint, p_limit integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := eos.require_user(); lim int; items jsonb; scanned int; last bigint; gen bigint;
begin
  if p_after is null or p_after < 0 then raise exception 'eos:invalid_cursor' using errcode = '22023'; end if;
  lim := least(greatest(coalesce(p_limit, 200), 1), 500);
  select data_generation into gen from eos.profiles where user_id = uid;
  select coalesce(jsonb_agg(x.item order by x.seq) filter (where x.rn <= lim), '[]'), count(*), max(x.seq) filter (where x.rn <= lim)
    into items, scanned, last
  from (
    select r.change_seq seq, row_number() over (order by r.change_seq) rn,
           jsonb_build_object('key', r.review_id, 'changeSeq', r.change_seq, 'receivedAt', eos.ts_ms(r.received_at),
                              'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_entry(r)) item
    from eos.knowledge_review_log r
    where r.user_id = uid and r.change_seq > p_after
    order by r.change_seq
    limit lim + 1
  ) x;
  return jsonb_build_object('entityType', 'review_log', 'items', items, 'nextCursor', coalesce(last, p_after),
                            'hasMore', scanned > lim, 'dataGeneration', coalesce(gen, 0));
end $$;

--
-- Name: FUNCTION pull_review_log(p_after bigint, p_limit integer); Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON FUNCTION eos.pull_review_log(p_after bigint, p_limit integer) IS 'WP4: nhật ký ôn của CHÍNH người dùng theo change_seq (tăng dần, phân trang 1..500). Không chứa nội dung câu hỏi/đáp án.';

--
-- Name: pull_tombstones(bigint, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.pull_tombstones(p_after bigint, p_limit integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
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

--
-- Name: purge_expired_sync_batches(timestamp with time zone); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.purge_expired_sync_batches(p_now timestamp with time zone DEFAULT now()) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare c int;
begin
  delete from eos.sync_batches where expires_at < p_now;
  get diagnostics c = row_count;
  return c;
end $$;

--
-- Name: record_consent(text, boolean, text, jsonb, uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.record_consent(p_type text, p_granted boolean, p_policy_version text, p_scope jsonb DEFAULT '{}'::jsonb, p_device_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); cid uuid;
begin
  perform eos.ensure_profile(uid);
  if p_device_id is not null then perform eos.assert_active_device(uid, p_device_id); end if;
  insert into eos.consent_records (user_id, consent_type, status, policy_version, scope, revoked_at, device_id)
  values (uid, p_type, case when p_granted then 'granted' else 'revoked' end, p_policy_version, coalesce(p_scope, '{}'::jsonb),
          case when p_granted then null else now() end, p_device_id)
  returning consent_id into cid;
  return cid;
end $$;

--
-- Name: register_device(text, text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.register_device(p_label text, p_extension_version text, p_schema_version text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); gen int; did uuid; n int;
begin
  perform eos.ensure_profile(uid);
  -- Khoá dòng hồ sơ: các lần đăng ký đồng thời của cùng người dùng xếp hàng, phép đếm bên dưới luôn thấy thiết bị vừa thêm.
  select data_generation into gen from eos.profiles where user_id = uid for update;
  select count(*) into n from eos.devices where user_id = uid and revoked_at is null;
  if n >= 20 then raise exception 'eos:too_many_devices' using errcode = '54000'; end if;
  insert into eos.devices (user_id, label, extension_version, schema_version, data_generation)
  values (uid, p_label, p_extension_version, p_schema_version, gen)
  returning device_id into did;
  return did;
end $$;

--
-- Name: reject(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.reject(p_reason text) RETURNS void
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$ begin raise exception using errcode = 'EOS01', message = p_reason; end $$;

--
-- Name: replace_knowledge_tags(uuid, uuid, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.replace_knowledge_tags(p_user_id uuid, p_knowledge_id uuid, p_tags jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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

--
-- Name: replace_session_children(uuid, uuid, jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.replace_session_children(p_user_id uuid, p_session_id uuid, p_children jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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

--
-- Name: require_user(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.require_user() RETURNS uuid
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare uid uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'eos:not_authenticated' using errcode = '42501';
  end if;
  return uid;
end $$;

--
-- Name: result_summary_bounds_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.result_summary_bounds_error(p jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
declare
  k text; v numeric; tot numeric; c numeric; w numeric; s numeric; a numeric;
  num jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return null; end if; -- hình dạng do result_summary_error kiểm
  foreach k in array array['totalQuestions','correctCount','wrongCount','skippedCount','attemptedCount','completionDurationSec'] loop
    num := p -> k;
    if jsonb_typeof(num) = 'number' then
      v := (num #>> '{}')::numeric;
      if v < 0 or v <> trunc(v) then return 'summary_count_out_of_range'; end if;
    end if;
  end loop;
  foreach k in array array['study4ReportedAccuracy','attemptedAccuracy','overallAccuracy'] loop
    num := p -> k;
    if jsonb_typeof(num) = 'number' and (num #>> '{}')::numeric not between 0 and 100 then return 'summary_percent_out_of_range'; end if;
  end loop;
  tot := case when jsonb_typeof(p -> 'totalQuestions') = 'number' then (p ->> 'totalQuestions')::numeric end;
  c := case when jsonb_typeof(p -> 'correctCount') = 'number' then (p ->> 'correctCount')::numeric end;
  w := case when jsonb_typeof(p -> 'wrongCount') = 'number' then (p ->> 'wrongCount')::numeric end;
  s := case when jsonb_typeof(p -> 'skippedCount') = 'number' then (p ->> 'skippedCount')::numeric end;
  a := case when jsonb_typeof(p -> 'attemptedCount') = 'number' then (p ->> 'attemptedCount')::numeric end;
  if tot is not null and (coalesce(c, 0) > tot or coalesce(w, 0) > tot or coalesce(s, 0) > tot or coalesce(a, 0) > tot
                          or coalesce(c, 0) + coalesce(w, 0) + coalesce(s, 0) > tot) then
    return 'summary_counts_exceed_total';
  end if;
  return null;
end $$;

--
-- Name: result_summary_error(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.result_summary_error(p jsonb) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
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

--
-- Name: revoke_device(uuid, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.revoke_device(p_device_id uuid, p_reason text DEFAULT 'user_request'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user();
begin
  update eos.devices set revoked_at = coalesce(revoked_at, now()), revoked_reason = left(coalesce(p_reason, 'user_request'), 120)
  where device_id = p_device_id and user_id = uid;
  if not found then raise exception 'eos:device_not_registered' using errcode = '42501'; end if;
  insert into eos.privacy_requests (user_id, request_type, status, completed_at, affected)
  values (uid, 'revoke_device', 'completed', now(), jsonb_build_object('devices', 1));
end $$;

--
-- Name: run_maintenance(timestamp with time zone); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.run_maintenance(p_now timestamp with time zone DEFAULT now()) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare n_rate int; n_batches int;
begin
  delete from eos.api_rate_counters where window_start < p_now - interval '1 day';
  get diagnostics n_rate = row_count;
  n_batches := eos.purge_expired_sync_batches(p_now);
  return jsonb_build_object('rateCountersDeleted', n_rate, 'syncBatchesDeleted', n_batches, 'ranAt', p_now);
end $$;

--
-- Name: safe_json_error(jsonb, integer); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.safe_json_error(p jsonb, p_depth integer DEFAULT 1) RETURNS text
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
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

--
-- Name: schema_at_least(text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.schema_at_least(p text, p_min text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
  select case when p ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' and p_min ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
              then string_to_array(p, '.')::int[] >= string_to_array(p_min, '.')::int[] else false end
$_$;

--
-- Name: session_children_canon(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.session_children_canon(p_children jsonb) RETURNS jsonb
    LANGUAGE sql STABLE PARALLEL SAFE
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'instances', (select coalesce(jsonb_agg(jsonb_build_object(
        'i', (c ->> 'instance_id')::uuid, 's', (c ->> 'started_at')::timestamptz, 'l', (c ->> 'last_seen_at')::timestamptz,
        'e', (c ->> 'ended_at')::timestamptz, 'ht', (c ->> 'has_time')::boolean, 'hi', (c ->> 'has_intervals')::boolean,
        'ia', (c ->> 'intervals_approximate')::boolean, 'v', (c ->> 'visible_ms')::bigint, 'f', (c ->> 'estimated_focused_ms')::bigint)
        order by (c ->> 'instance_id')::uuid), '[]'::jsonb)
      from jsonb_array_elements(coalesce(p_children, '[]'::jsonb)) as t(c)),
    'intervals', (select coalesce(jsonb_agg(jsonb_build_object('i', i, 'k', k, 's', s, 'e', e) order by i, k, s), '[]'::jsonb)
      from (select (c ->> 'instance_id')::uuid as i, kind as k, (iv ->> 'starts_at')::timestamptz as s, max((iv ->> 'ends_at')::timestamptz) as e
            from jsonb_array_elements(coalesce(p_children, '[]'::jsonb)) as t(c)
            cross join unnest(array['visible', 'focus']) as kind
            cross join lateral jsonb_array_elements(coalesce(c -> kind, '[]'::jsonb)) as u(iv)
            group by 1, 2, 3) q))
$$;

--
-- Name: session_children_stored(uuid, uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.session_children_stored(p_user_id uuid, p_session_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'instances', (select coalesce(jsonb_agg(jsonb_build_object('i', instance_id, 's', started_at, 'l', last_seen_at, 'e', ended_at,
        'ht', has_time, 'hi', has_intervals, 'ia', intervals_approximate, 'v', visible_ms, 'f', estimated_focused_ms) order by instance_id), '[]'::jsonb)
      from eos.learning_session_instances where user_id = p_user_id and session_id = p_session_id),
    'intervals', (select coalesce(jsonb_agg(jsonb_build_object('i', instance_id, 'k', interval_kind, 's', starts_at, 'e', ends_at)
        order by instance_id, interval_kind, starts_at), '[]'::jsonb)
      from eos.learning_time_intervals where user_id = p_user_id and session_id = p_session_id))
$$;

--
-- Name: srs_replay(jsonb); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.srs_replay(p_entries jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
declare
  applied_count int := 0; e jsonb; iv int := 0; ease int := 250; lapses int := 0; streak int := 0; cnt int := 0; status_set text; last_grade text;
  last_id text; last_at bigint; due bigint; at bigint; ls text; lvl int;
  max_iv constant int := 3650;          -- = KnowledgeLimits.maxIntervalDays (JS) = db_meta srs_max_interval_days (F-02)
  early_ms constant bigint := 86400000; -- = ReviewLog.EARLY_THRESHOLD_MS (ADR-0007)
begin
  -- INT-G1-R03 (0016): cùng reviewId mà KHÁC nội dung → lỗi rõ ràng, không âm thầm chọn một bản (yêu cầu PO G1-F-03; JS merge
  -- cũng báo danh sách xung đột). Nội dung = đúng bộ trường dùng để khử trùng bên dưới (effectiveAt/clockSkew của máy chủ không phải
  -- nội dung). Nhật ký đã lưu không thể có cặp này (khoá chính + ingest_review_log → review_conflict), nên knowledge_srs_replay không đổi.
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as t(x)
    where x ->> 'reviewId' is not null
    group by x ->> 'reviewId'
    having count(distinct jsonb_build_array(x->'knowledgeId', x->'kind', x->'grade', x->'status', x->'reviewedAt',
             x->'installId', x->'clientSeq', coalesce(x->'testData','false'::jsonb))::text) > 1
  ) then
    raise exception 'eos:review_conflict' using errcode = '22023';
  end if;
  for e in
    -- Valid review entries: mirror ReviewLog.merge before chronological replay.
    -- Keep distinct legacy entries without IDs. Prefer server time for identical content.
    select x from (
      select distinct on (x ->> 'reviewId', legacy) x
      from (
        select x, case when x ->> 'reviewId' is null then ord end as legacy, ord
        from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) with ordinality as t(x, ord)
      ) src
      order by x ->> 'reviewId', legacy,
        jsonb_build_array(x->'knowledgeId', x->'kind', x->'grade', x->'status', x->'reviewedAt',
          x->'installId', x->'clientSeq', coalesce(x->'testData','false'::jsonb))::text collate "C",
        (jsonb_typeof(x->'effectiveAt') = 'number') desc nulls last, ord
    ) merged
    order by coalesce((x ->> 'effectiveAt')::numeric, (x ->> 'reviewedAt')::numeric), (x ->> 'installId') collate "C",
             (x ->> 'clientSeq')::bigint, (x ->> 'reviewId') collate "C"
  loop
    applied_count := applied_count + 1;
    if e ->> 'kind' = 'status_set' then
      status_set := e ->> 'status';
      continue;
    end if;
    -- Thời điểm phải nằm trong [2000-01-01, 2100-01-01] (ms) — như isMs của JS; ngoài phạm vi → lỗi, không tính tiếp.
    if coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric) is null
       or coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric) not between 946684800000 and 4102444800000 then
      raise exception 'eos:invalid_review_time' using errcode = '22023';
    end if;
    at := coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric)::bigint;
    if e ->> 'grade' is distinct from 'again' and cnt > 0 and due is not null and at < due - early_ms then
      -- v2 (ADR-0007): ôn SỚM được ghi nhận nhưng không giãn (cũng không rút) lịch; hard sớm chỉ đặt lại chuỗi nhớ.
      if e ->> 'grade' = 'hard' then streak := 0; end if;
    else
      -- Tính bằng bigint TRƯỚC khi kẹp max_iv (F-02: iv*ease tràn int4 ở lượt good thứ 20 trước đây).
      if e ->> 'grade' = 'again' then
        iv := 1; lapses := lapses + 1; ease := greatest(130, ease - 20); streak := 0;
      elsif e ->> 'grade' = 'hard' then
        iv := least(max_iv::bigint, greatest(1::bigint, (greatest(iv, 1)::bigint * 120 + 50) / 100))::int; streak := 0;
      else
        iv := case when iv = 0 then 1 when iv = 1 then 3 else least(max_iv::bigint, (iv::bigint * ease + 50) / 100)::int end;
        streak := streak + 1;
      end if;
      due := at + iv::bigint * 86400000;
    end if;
    cnt := cnt + 1; last_grade := e ->> 'grade'; last_id := e ->> 'reviewId'; last_at := at;
    if status_set is distinct from 'archived' then status_set := null; end if;
  end loop;
  ls := case when status_set is not null then status_set when cnt = 0 then 'new'
             when iv >= 30 and streak >= 2 then 'mastered' when iv >= 7 then 'reviewing' else 'learning' end;
  lvl := case when ls = 'mastered' and status_set = 'mastered' then 5 else least(5, streak + case when iv >= 30 then 1 else 0 end) end;
  return jsonb_build_object(
    'srs', case when cnt = 0 then null else jsonb_build_object('dueAt', due, 'intervalDays', iv, 'ease', (ease::numeric / 100)::float8,
                'lapses', lapses, 'streak', streak, 'reviewCount', cnt, 'lastGrade', last_grade, 'lastReviewId', last_id,
                'lastReviewedAt', last_at) end,
    'statusSet', status_set, 'learningStatus', ls, 'masteryLevel', lvl,
    'applied', applied_count);
end $$;

--
-- Name: FUNCTION srs_replay(p_entries jsonb); Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON FUNCTION eos.srs_replay(p_entries jsonb) IS 'Phát lại SRS thuần (số nguyên) — thuật toán v2 (ADR-0007, migration 0014): ôn sớm > 24 giờ trước hạn không giãn lịch. = ReviewLog.replay JS.';

--
-- Name: sync_status(uuid); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.sync_status(p_device_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare uid uuid := eos.require_user(); d record; gen bigint;
begin
  select data_generation into gen from eos.profiles where user_id = uid;
  select device_id, label, data_generation, revoked_at, last_seen_at, schema_version, extension_version into d
  from eos.devices where user_id = uid and device_id = p_device_id;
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
    'changeCursor', coalesce((select last_seq from eos.change_counters where user_id = uid), 0),
    'capabilities', jsonb_build_object('knowledgeSchema', (select value from eos.db_meta where key = 'client_schema_max_known'),
                                       'reviewLog', true, 'knowledgePull', 'legacy_1_2'),
    -- F-09: chỉ đề xuất nâng cấp khi ĐÃ có bản phát hành tương thích (db_meta extension_recommended_version ≠ ''), và thiết bị
    -- đang chạy bản cũ hơn. Mặc định '' → không bao giờ đề xuất (0011 áp trước backend 0.2 / extension 0.4.0). Đặt giá trị bằng
    -- một thao tác riêng khi phát hành (cần PO duyệt), không phải trong migration này.
    'recommendedExtensionVersion', nullif((select value from eos.db_meta where key = 'extension_recommended_version'), ''),
    'upgradeRecommended', coalesce(d.device_id is not null
      and (select value from eos.db_meta where key = 'extension_recommended_version') ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
      and not eos.schema_at_least(d.extension_version, (select value from eos.db_meta where key = 'extension_recommended_version')), false));
end $_$;

--
-- Name: knowledge_entries; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.knowledge_entries (
    user_id uuid NOT NULL,
    knowledge_id uuid NOT NULL,
    type text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    title_key text GENERATED ALWAYS AS (eos.knowledge_title_key(title)) STORED,
    fields jsonb DEFAULT '{}'::jsonb NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    error_category text,
    source_session_id uuid,
    source_test_id text,
    source_result_id text,
    source_qid text,
    source_question_number integer,
    source_part_label text,
    mastery_level smallint NOT NULL,
    mastery_label text,
    mastery_review_count integer,
    mastery_last_reviewed_at timestamp with time zone,
    origin text DEFAULT 'user'::text NOT NULL,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    schema_version text DEFAULT '1.0.0'::text NOT NULL,
    client_created_at timestamp with time zone NOT NULL,
    client_updated_at timestamp with time zone NOT NULL,
    source_device_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    server_created_at timestamp with time zone DEFAULT now() NOT NULL,
    server_updated_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    sense_key text DEFAULT ''::text NOT NULL,
    normalized_key text GENERATED ALWAYS AS (eos.knowledge_normalized_key(type, title)) STORED,
    context jsonb,
    provenance jsonb,
    learning_status text DEFAULT 'new'::text NOT NULL,
    CONSTRAINT knowledge_entries_context_check CHECK ((eos.knowledge_context_error(context) IS NULL)),
    CONSTRAINT knowledge_entries_error_category_check CHECK (((error_category IS NULL) OR (char_length(error_category) <= 40))),
    CONSTRAINT knowledge_entries_fields_check CHECK ((eos.knowledge_fields_error(fields) IS NULL)),
    CONSTRAINT knowledge_entries_learning_status_check CHECK ((learning_status = ANY (ARRAY['new'::text, 'learning'::text, 'reviewing'::text, 'mastered'::text, 'archived'::text]))),
    CONSTRAINT knowledge_entries_mastery_label_check CHECK (((mastery_label IS NULL) OR (mastery_label = ANY (ARRAY['Mới gặp'::text, 'Đã xem'::text, 'Đang làm quen'::text, 'Khá quen'::text, 'Tự tin'::text, 'Vững vàng'::text])))),
    CONSTRAINT knowledge_entries_mastery_level_check CHECK (((mastery_level >= 0) AND (mastery_level <= 5))),
    CONSTRAINT knowledge_entries_mastery_review_count_check CHECK (((mastery_review_count IS NULL) OR ((mastery_review_count >= 0) AND (mastery_review_count <= 1000000)))),
    CONSTRAINT knowledge_entries_note_check CHECK ((char_length(note) <= 3000)),
    CONSTRAINT knowledge_entries_origin_check CHECK ((origin = ANY (ARRAY['user'::text, 'rules'::text, 'import'::text]))),
    CONSTRAINT knowledge_entries_provenance_check CHECK ((eos.knowledge_provenance_error(provenance, origin) IS NULL)),
    CONSTRAINT knowledge_entries_revision_check CHECK ((revision >= 1)),
    CONSTRAINT knowledge_entries_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT knowledge_entries_sense_key_check CHECK (((char_length(sense_key) <= 40) AND (sense_key !~ '[[:cntrl:]<>]'::text) AND (sense_key = eos.knowledge_sense_key(sense_key)))),
    CONSTRAINT knowledge_entries_source_part_label_check CHECK (((source_part_label IS NULL) OR (char_length(source_part_label) <= 80))),
    CONSTRAINT knowledge_entries_source_qid_check CHECK (((source_qid IS NULL) OR eos.is_study4_id(source_qid))),
    CONSTRAINT knowledge_entries_source_question_number_check CHECK (((source_question_number IS NULL) OR ((source_question_number >= 0) AND (source_question_number <= 1000000000)))),
    CONSTRAINT knowledge_entries_source_result_id_check CHECK (((source_result_id IS NULL) OR eos.is_study4_id(source_result_id))),
    CONSTRAINT knowledge_entries_source_test_id_check CHECK (((source_test_id IS NULL) OR eos.is_study4_id(source_test_id))),
    CONSTRAINT knowledge_entries_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT knowledge_entries_title_check CHECK ((char_length(title) <= 200)),
    CONSTRAINT knowledge_entries_type_check CHECK ((type = ANY (ARRAY['vocabulary'::text, 'grammar'::text, 'collocation'::text, 'paraphrase'::text, 'tip'::text, 'errorPattern'::text, 'personalNote'::text, 'phrasalVerb'::text, 'idiom'::text, 'insight'::text])))
);

--
-- Name: TABLE knowledge_entries; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.knowledge_entries IS 'Kho kiến thức cá nhân (Knowledge) — nền tảng Learning Memory. Chỉ người dùng tạo; không sao chép đề/transcript/lời giải.';

--
-- Name: COLUMN knowledge_entries.sense_key; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON COLUMN eos.knowledge_entries.sense_key IS 'Khoá nghĩa (1.3): phân biệt các nghĩa của cùng thuật ngữ. "" = chưa phân nghĩa.';

--
-- Name: COLUMN knowledge_entries.normalized_key; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON COLUMN eos.knowledge_entries.normalized_key IS 'Khoá chuẩn hoá N1–N4 (sinh từ type + title) — chặn trùng cùng (type, normalized_key, sense_key).';

--
-- Name: COLUMN knowledge_entries.context; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON COLUMN eos.knowledge_entries.context IS 'Ngữ cảnh do người dùng tự soạn {text, authoredBy:user, sourceKind}. Không bao giờ là nội dung STUDY4.';

--
-- Name: COLUMN knowledge_entries.provenance; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON COLUMN eos.knowledge_entries.provenance IS 'Nguồn gốc khi origin ≠ user (rules/import): bộ sinh, phiên bản, ruleId, băm đầu vào, signal, editedByUser.';

--
-- Name: COLUMN knowledge_entries.learning_status; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON COLUMN eos.knowledge_entries.learning_status IS 'Trạng thái học (client dẫn xuất từ nhật ký ôn). "Chờ bổ sung" KHÔNG lưu — xem knowledge_review_readiness.';

--
-- Name: to_client_knowledge(eos.knowledge_entries); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.to_client_knowledge(k eos.knowledge_entries) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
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
    'origin', 'user', 'testData', k.test_data, 'testDataReason', k.test_data_reason,
    'createdAt', eos.ts_ms(k.client_created_at), 'updatedAt', eos.ts_ms(k.client_updated_at),
    'schemaVersion', case when eos.schema_at_least(k.schema_version, '1.3.0') then '1.2.0' else k.schema_version end)
$$;

--
-- Name: to_client_knowledge_v13(eos.knowledge_entries); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.to_client_knowledge_v13(k eos.knowledge_entries) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select eos.to_client_knowledge(k) || jsonb_build_object(
    'origin', k.origin, 'senseKey', k.sense_key, 'context', k.context, 'provenance', k.provenance,
    'learningStatus', k.learning_status, 'reviewState', 'confirmed', 'schemaVersion', '1.3.0')
$$;

--
-- Name: learning_notes; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.learning_notes (
    user_id uuid NOT NULL,
    note_id uuid NOT NULL,
    session_id uuid NOT NULL,
    test_id text,
    result_id text,
    scope text NOT NULL,
    qid text,
    question_number integer,
    body text NOT NULL,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    schema_version text NOT NULL,
    client_created_at timestamp with time zone NOT NULL,
    client_updated_at timestamp with time zone NOT NULL,
    source_device_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    server_created_at timestamp with time zone DEFAULT now() NOT NULL,
    server_updated_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT learning_notes_body_check CHECK ((char_length(body) <= 5000)),
    CONSTRAINT learning_notes_qid_check CHECK (((qid IS NULL) OR eos.is_study4_id(qid))),
    CONSTRAINT learning_notes_question_number_check CHECK (((question_number IS NULL) OR ((question_number >= 0) AND (question_number <= 1000000000)))),
    CONSTRAINT learning_notes_result_id_check CHECK (((result_id IS NULL) OR eos.is_study4_id(result_id))),
    CONSTRAINT learning_notes_revision_check CHECK ((revision >= 1)),
    CONSTRAINT learning_notes_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT learning_notes_scope_check CHECK ((scope = ANY (ARRAY['session'::text, 'question'::text]))),
    CONSTRAINT learning_notes_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT learning_notes_test_id_check CHECK (((test_id IS NULL) OR eos.is_study4_id(test_id)))
);

--
-- Name: TABLE learning_notes; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.learning_notes IS 'Ghi chú cá nhân do người dùng tự viết (Note).';

--
-- Name: to_client_note(eos.learning_notes); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.to_client_note(n eos.learning_notes) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'noteId', n.note_id, 'sessionId', n.session_id, 'testId', n.test_id, 'resultId', n.result_id, 'scope', n.scope,
    'qid', n.qid, 'questionNumber', n.question_number, 'text', n.body,
    'createdAt', eos.ts_ms(n.client_created_at), 'updatedAt', eos.ts_ms(n.client_updated_at),
    'testData', n.test_data, 'testDataReason', n.test_data_reason, 'schemaVersion', n.schema_version)
$$;

--
-- Name: knowledge_review_log; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.knowledge_review_log (
    user_id uuid NOT NULL,
    review_id uuid NOT NULL,
    knowledge_id uuid NOT NULL,
    kind text NOT NULL,
    grade text,
    status text,
    reviewed_at timestamp with time zone NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    clock_skew boolean DEFAULT false NOT NULL,
    install_id uuid NOT NULL,
    client_seq bigint NOT NULL,
    content_hash text NOT NULL,
    test_data boolean DEFAULT false NOT NULL,
    schema_version text DEFAULT '1.3.0'::text NOT NULL,
    source_device_id uuid,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT knowledge_review_log_check CHECK ((((kind = 'graded'::text) AND (grade IS NOT NULL) AND (status IS NULL)) OR ((kind = 'status_set'::text) AND (grade IS NULL)))),
    CONSTRAINT knowledge_review_log_check1 CHECK ((effective_at <= (received_at + '00:05:00'::interval))),
    CONSTRAINT knowledge_review_log_client_seq_check CHECK (((client_seq >= 1) AND (client_seq <= '1000000000000'::bigint))),
    CONSTRAINT knowledge_review_log_content_hash_check CHECK ((content_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT knowledge_review_log_grade_check CHECK (((grade IS NULL) OR (grade = ANY (ARRAY['again'::text, 'hard'::text, 'good'::text])))),
    CONSTRAINT knowledge_review_log_kind_check CHECK ((kind = ANY (ARRAY['graded'::text, 'status_set'::text]))),
    CONSTRAINT knowledge_review_log_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT knowledge_review_log_status_check CHECK (((status IS NULL) OR (status = ANY (ARRAY['new'::text, 'learning'::text, 'reviewing'::text, 'mastered'::text, 'archived'::text]))))
);

--
-- Name: TABLE knowledge_review_log; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.knowledge_review_log IS 'Nhật ký ôn chỉ-thêm (1.3). Mỗi lượt ôn / đặt trạng thái là một dòng bất biến; SRS = phát lại theo (effective_at, install_id, client_seq, review_id). Không chứa nội dung câu hỏi/đáp án. Xoá mục kiến thức xoá nhật ký của mục (bia mộ thắng).';

--
-- Name: to_client_review_entry(eos.knowledge_review_log); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.to_client_review_entry(r eos.knowledge_review_log) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_build_object('reviewId', r.review_id, 'knowledgeId', r.knowledge_id, 'kind', r.kind, 'grade', r.grade, 'status', r.status,
    'reviewedAt', eos.ts_ms(r.reviewed_at), 'effectiveAt', eos.ts_ms(r.effective_at), 'clockSkew', r.clock_skew,
    'installId', r.install_id, 'clientSeq', r.client_seq, 'testData', r.test_data, 'schemaVersion', r.schema_version)
$$;

--
-- Name: review_items; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.review_items (
    user_id uuid NOT NULL,
    review_item_id text NOT NULL,
    session_id uuid NOT NULL,
    result_id text,
    test_id text,
    qid text,
    question_number integer,
    part_label text,
    sources text[] DEFAULT '{}'::text[] NOT NULL,
    error_category text,
    note text DEFAULT ''::text NOT NULL,
    status text NOT NULL,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    schema_version text NOT NULL,
    client_created_at timestamp with time zone NOT NULL,
    client_updated_at timestamp with time zone NOT NULL,
    source_device_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    server_created_at timestamp with time zone DEFAULT now() NOT NULL,
    server_updated_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT review_items_error_category_check CHECK (((error_category IS NULL) OR (error_category = ANY (ARRAY['VOCABULARY'::text, 'GRAMMAR'::text, 'PARAPHRASE'::text, 'TRAP'::text, 'LISTENING_MISS'::text, 'READING_MISS'::text, 'TIME_PRESSURE'::text, 'CARELESS'::text, 'GUESS'::text, 'OTHER'::text])))),
    CONSTRAINT review_items_note_check CHECK ((char_length(note) <= 2000)),
    CONSTRAINT review_items_part_label_check CHECK (((part_label IS NULL) OR (char_length(part_label) <= 80))),
    CONSTRAINT review_items_qid_check CHECK (((qid IS NULL) OR eos.is_study4_id(qid))),
    CONSTRAINT review_items_question_number_check CHECK (((question_number IS NULL) OR ((question_number >= 0) AND (question_number <= 1000000000)))),
    CONSTRAINT review_items_result_id_check CHECK (((result_id IS NULL) OR eos.is_study4_id(result_id))),
    CONSTRAINT review_items_review_item_id_check CHECK (((char_length(review_item_id) <= 80) AND (review_item_id ~ '^[0-9A-Za-z-]{1,40}:[0-9A-Za-z]{1,20}$'::text))),
    CONSTRAINT review_items_revision_check CHECK ((revision >= 1)),
    CONSTRAINT review_items_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT review_items_sources_check CHECK (((cardinality(sources) <= 5) AND (sources <@ ARRAY['marked'::text, 'wrong'::text, 'unanswered'::text, 'manual'::text, 'saved'::text]))),
    CONSTRAINT review_items_status_check CHECK ((status = ANY (ARRAY['todo'::text, 'done'::text]))),
    CONSTRAINT review_items_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT review_items_test_id_check CHECK (((test_id IS NULL) OR eos.is_study4_id(test_id)))
);

--
-- Name: TABLE review_items; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.review_items IS 'Câu cần ôn (ReviewItem) do người dùng tự phân loại lỗi.';

--
-- Name: to_client_review_item(eos.review_items); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.to_client_review_item(r eos.review_items) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'reviewItemId', r.review_item_id, 'sessionId', r.session_id, 'resultId', r.result_id, 'testId', r.test_id, 'qid', r.qid,
    'questionNumber', r.question_number, 'partLabel', r.part_label, 'sources', to_jsonb(coalesce(r.sources, '{}'::text[])),
    'errorCategory', r.error_category, 'note', r.note, 'status', r.status,
    'createdAt', eos.ts_ms(r.client_created_at), 'updatedAt', eos.ts_ms(r.client_updated_at),
    'testData', r.test_data, 'testDataReason', r.test_data_reason, 'schemaVersion', r.schema_version)
$$;

--
-- Name: touch_device(uuid, text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.touch_device(p_device_id uuid, p_extension_version text, p_schema_version text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare uid uuid := eos.require_user();
begin
  perform eos.assert_active_device(uid, p_device_id);
  if p_extension_version is null or p_extension_version !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'eos:invalid_extension_version' using errcode = '22023';
  end if;
  if not coalesce(eos.is_schema_version(p_schema_version), false) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
  end if;
  update eos.devices set extension_version = p_extension_version, schema_version = p_schema_version, last_seen_at = now()
  where user_id = uid and device_id = p_device_id;
  return jsonb_build_object('deviceId', p_device_id, 'extensionVersion', p_extension_version, 'schemaVersion', p_schema_version);
end $_$;

--
-- Name: trg_change_seq(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.trg_change_seq() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  new.change_seq := eos.next_change_seq(new.user_id);
  return new;
end $$;

--
-- Name: trg_consent_append_only(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.trg_consent_append_only() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  -- Ngoại lệ duy nhất: khoá ngoại ON DELETE SET NULL (device_id) khi thiết bị bị xoá (xoá tài khoản).
  if new.device_id is null and old.device_id is not null
     and (to_jsonb(new) - 'device_id') = (to_jsonb(old) - 'device_id') then
    return new;
  end if;
  raise exception 'eos:consent_records_append_only' using errcode = '42501';
end $$;

--
-- Name: trg_profiles_validate(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.trg_profiles_validate() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'eos:invalid_timezone' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    -- Các cột hệ thống không được đổi qua UPDATE trực tiếp.
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- data_generation / data_cleared_at: người dùng không có quyền UPDATE cột (column-level grant, migration 0600);
    -- chỉ hàm eos.delete_all_learning_data() (SECURITY DEFINER) thay đổi, và chỉ tăng.
    if new.data_generation < old.data_generation then
      raise exception 'eos:data_generation_cannot_decrease' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

--
-- Name: trg_review_log_append_only(); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.trg_review_log_append_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if pg_trigger_depth() > 1
     and old.source_device_id is not null and new.source_device_id is null
     and (to_jsonb(new) - 'source_device_id') = (to_jsonb(old) - 'source_device_id')
     and not exists (select 1 from eos.devices d where d.user_id = old.user_id and d.device_id = old.source_device_id) then
    return new;
  end if;
  raise exception 'eos:review_log_append_only' using errcode = '42501';
end $$;

--
-- Name: try_timestamptz(text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.try_timestamptz(p text) RETURNS timestamp with time zone
    LANGUAGE plpgsql STABLE PARALLEL SAFE
    SET search_path TO ''
    AS $_$
begin
  if p is null or char_length(p) > 40
     or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?([Zz]|[+-][0-9]{2}:[0-9]{2})$' then
    return null;
  end if;
  return upper(p)::timestamptz;
exception when others then
  return null;
end $_$;

--
-- Name: ts_ms(timestamp with time zone); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.ts_ms(p timestamp with time zone) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$ select case when p is null then null else floor(extract(epoch from p) * 1000)::bigint end $$;

--
-- Name: profiles; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.profiles (
    user_id uuid NOT NULL,
    display_name text,
    preferred_language text DEFAULT 'vi'::text NOT NULL,
    timezone text DEFAULT 'Asia/Ho_Chi_Minh'::text NOT NULL,
    learning_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    data_generation integer DEFAULT 1 NOT NULL,
    data_cleared_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profiles_data_generation_check CHECK ((data_generation >= 1)),
    CONSTRAINT profiles_display_name_check CHECK (((display_name IS NULL) OR (((char_length(display_name) >= 1) AND (char_length(display_name) <= 80)) AND (display_name !~ '[[:cntrl:]<>]'::text)))),
    CONSTRAINT profiles_learning_preferences_check CHECK (((jsonb_typeof(learning_preferences) = 'object'::text) AND (pg_column_size(learning_preferences) <= 4096) AND eos.is_safe_json(learning_preferences))),
    CONSTRAINT profiles_preferred_language_check CHECK ((preferred_language ~ '^[a-z]{2}(-[A-Z]{2})?$'::text)),
    CONSTRAINT profiles_timezone_check CHECK (((char_length(timezone) >= 1) AND (char_length(timezone) <= 64)))
);

--
-- Name: TABLE profiles; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.profiles IS 'Hồ sơ người học tối thiểu. Không chứa email, số điện thoại hay định danh STUDY4.';

--
-- Name: upsert_my_profile(text, text, text); Type: FUNCTION; Schema: eos; Owner: -
--

CREATE FUNCTION eos.upsert_my_profile(p_display_name text DEFAULT NULL::text, p_timezone text DEFAULT NULL::text, p_preferred_language text DEFAULT NULL::text) RETURNS eos.profiles
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare uid uuid := eos.require_user(); r eos.profiles;
begin
  perform eos.ensure_profile(uid);
  update eos.profiles set
    display_name = coalesce(p_display_name, display_name),
    timezone = coalesce(p_timezone, timezone),
    preferred_language = coalesce(p_preferred_language, preferred_language)
  where user_id = uid
  returning * into r;
  return r;
end $$;

--
-- Name: api_rate_counters; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.api_rate_counters (
    bucket_key text NOT NULL,
    window_start timestamp with time zone NOT NULL,
    hits integer DEFAULT 0 NOT NULL,
    CONSTRAINT api_rate_counters_bucket_key_check CHECK (((char_length(bucket_key) >= 1) AND (char_length(bucket_key) <= 120))),
    CONSTRAINT api_rate_counters_hits_check CHECK ((hits >= 0))
);

--
-- Name: TABLE api_rate_counters; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.api_rate_counters IS 'Đếm yêu cầu API theo người dùng + phạm vi + cửa sổ thời gian. Chỉ hàm eos.api_rate_hit ghi.';

--
-- Name: change_counters; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.change_counters (
    user_id uuid NOT NULL,
    last_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT change_counters_last_seq_check CHECK ((last_seq >= 0))
);

--
-- Name: TABLE change_counters; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.change_counters IS 'Bộ đếm thay đổi theo người dùng (con trỏ kéo dữ liệu). Không ai đọc/ghi trực tiếp.';

--
-- Name: consent_records; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.consent_records (
    consent_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    consent_type text NOT NULL,
    status text NOT NULL,
    policy_version text NOT NULL,
    scope jsonb DEFAULT '{}'::jsonb NOT NULL,
    effective_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone,
    device_id uuid,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    record_seq bigint NOT NULL,
    CONSTRAINT consent_records_check CHECK (((status = 'revoked'::text) = (revoked_at IS NOT NULL))),
    CONSTRAINT consent_records_consent_type_check CHECK ((consent_type = ANY (ARRAY['local_tracking'::text, 'remote_sync_activity'::text, 'remote_sync_knowledge'::text, 'optional_analytics'::text, 'ai_processing'::text]))),
    CONSTRAINT consent_records_policy_version_check CHECK ((policy_version ~ '^[0-9A-Za-z._-]{1,40}$'::text)),
    CONSTRAINT consent_records_scope_check CHECK (((jsonb_typeof(scope) = 'object'::text) AND (pg_column_size(scope) <= 2048) AND eos.is_safe_json(scope))),
    CONSTRAINT consent_records_status_check CHECK ((status = ANY (ARRAY['granted'::text, 'revoked'::text])))
);

--
-- Name: consent_records_record_seq_seq; Type: SEQUENCE; Schema: eos; Owner: -
--

ALTER TABLE eos.consent_records ALTER COLUMN record_seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME eos.consent_records_record_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

--
-- Name: data_tombstones; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.data_tombstones (
    user_id uuid NOT NULL,
    entity_type text NOT NULL,
    entity_key text NOT NULL,
    deleted_at timestamp with time zone DEFAULT now() NOT NULL,
    reason text DEFAULT 'user_request'::text NOT NULL,
    request_id uuid,
    change_seq bigint NOT NULL,
    CONSTRAINT data_tombstones_entity_key_check CHECK (((char_length(entity_key) >= 1) AND (char_length(entity_key) <= 80))),
    CONSTRAINT data_tombstones_entity_type_check CHECK ((entity_type = ANY (ARRAY['session'::text, 'event'::text, 'result'::text, 'note'::text, 'review_item'::text, 'knowledge'::text]))),
    CONSTRAINT data_tombstones_reason_check CHECK ((reason ~ '^[a-z0-9_]{1,40}$'::text))
);

--
-- Name: TABLE data_tombstones; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.data_tombstones IS 'Chặn bản ghi đã xoá bị tái tạo bởi hàng đợi/thiết bị cũ. Xoá toàn bộ dữ liệu dùng data_generation thay vì tombstone từng dòng.';

--
-- Name: db_meta; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.db_meta (
    key text NOT NULL,
    value text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT db_meta_key_check CHECK ((key ~ '^[a-z_]{1,40}$'::text)),
    CONSTRAINT db_meta_value_check CHECK ((char_length(value) <= 200))
);

--
-- Name: TABLE db_meta; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.db_meta IS 'Phiên bản database (độc lập với phiên bản extension) và dải schema client được hỗ trợ.';

--
-- Name: exam_results; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.exam_results (
    user_id uuid NOT NULL,
    result_uid uuid DEFAULT gen_random_uuid() NOT NULL,
    source_namespace text DEFAULT 'study4'::text NOT NULL,
    external_result_id text,
    test_id text,
    test_title text,
    mode_hint text,
    origin text NOT NULL,
    session_id uuid,
    candidate_session_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    review_session_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    linked_at timestamp with time zone,
    first_seen_at timestamp with time zone NOT NULL,
    summary jsonb NOT NULL,
    manual_summary jsonb,
    summary_status text NOT NULL,
    tag_stats jsonb,
    question_statuses jsonb,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    schema_version text NOT NULL,
    client_created_at timestamp with time zone,
    client_updated_at timestamp with time zone,
    source_device_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    server_created_at timestamp with time zone DEFAULT now() NOT NULL,
    server_updated_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT exam_results_candidate_session_ids_check CHECK ((cardinality(candidate_session_ids) <= 5)),
    CONSTRAINT exam_results_check CHECK (((source_namespace = 'study4'::text) = (external_result_id IS NOT NULL))),
    CONSTRAINT exam_results_check1 CHECK (((source_namespace <> 'study4'::text) OR (test_id IS NOT NULL))),
    CONSTRAINT exam_results_external_result_id_check CHECK (((external_result_id IS NULL) OR eos.is_study4_id(external_result_id))),
    CONSTRAINT exam_results_manual_summary_check CHECK (((manual_summary IS NULL) OR (eos.result_summary_error(manual_summary) IS NULL))),
    CONSTRAINT exam_results_mode_hint_check CHECK (((mode_hint IS NULL) OR (mode_hint = ANY (ARRAY['PRACTICE'::text, 'FULL'::text])))),
    CONSTRAINT exam_results_origin_check CHECK ((origin = ANY (ARRAY['submitted'::text, 'observed'::text, 'observed_review'::text, 'user_linked'::text, 'manual'::text, 'imported'::text]))),
    CONSTRAINT exam_results_question_statuses_check CHECK (((question_statuses IS NULL) OR ((jsonb_typeof(question_statuses) = 'object'::text) AND (pg_column_size(question_statuses) <= 262144)))),
    CONSTRAINT exam_results_review_session_ids_check CHECK ((cardinality(review_session_ids) <= 30)),
    CONSTRAINT exam_results_revision_check CHECK ((revision >= 1)),
    CONSTRAINT exam_results_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT exam_results_source_namespace_check CHECK ((source_namespace = ANY (ARRAY['study4'::text, 'manual'::text]))),
    CONSTRAINT exam_results_summary_check CHECK ((eos.result_summary_error(summary) IS NULL)),
    CONSTRAINT exam_results_summary_status_check CHECK ((summary_status = ANY (ARRAY['not_collected'::text, 'collected'::text, 'manual'::text]))),
    CONSTRAINT exam_results_tag_stats_check CHECK (((tag_stats IS NULL) OR ((jsonb_typeof(tag_stats) = 'object'::text) AND (pg_column_size(tag_stats) <= 131072) AND eos.is_safe_json(tag_stats)))),
    CONSTRAINT exam_results_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT exam_results_test_id_check CHECK (((test_id IS NULL) OR eos.is_study4_id(test_id))),
    CONSTRAINT exam_results_test_title_check CHECK (((test_title IS NULL) OR (char_length(test_title) <= 300)))
);

--
-- Name: TABLE exam_results; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.exam_results IS 'Kết quả thi. Một kết quả STUDY4 = một bản ghi theo (user, namespace, resultId) → không đếm một kết quả thành nhiều bài.';

--
-- Name: knowledge_entry_tags; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.knowledge_entry_tags (
    user_id uuid NOT NULL,
    knowledge_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    "position" smallint NOT NULL,
    CONSTRAINT knowledge_entry_tags_position_check CHECK ((("position" >= 0) AND ("position" <= 9)))
);

--
-- Name: knowledge_tags; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.knowledge_tags (
    user_id uuid NOT NULL,
    tag_id uuid DEFAULT gen_random_uuid() NOT NULL,
    label text NOT NULL,
    label_key text GENERATED ALWAYS AS (lower(NORMALIZE(btrim(label), NFC))) STORED,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT knowledge_tags_label_check CHECK ((((char_length(label) >= 1) AND (char_length(label) <= 40)) AND (label !~ '[[:cntrl:]<>]'::text)))
);

--
-- Name: TABLE knowledge_tags; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.knowledge_tags IS 'Thẻ do người dùng đặt, dùng chung giữa nhiều mục kiến thức.';

--
-- Name: learning_events; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.learning_events (
    user_id uuid NOT NULL,
    event_id uuid NOT NULL,
    idempotency_key uuid NOT NULL,
    session_id uuid NOT NULL,
    sequence integer NOT NULL,
    global_seq bigint NOT NULL,
    imported_global_seq bigint,
    local_seq integer,
    schema_version text NOT NULL,
    selector_version text NOT NULL,
    event_type text NOT NULL,
    client_ts timestamp with time zone NOT NULL,
    client_created_at timestamp with time zone,
    test_id text,
    result_id text,
    page_type text,
    instance_id uuid,
    source text,
    payload jsonb NOT NULL,
    content_hash text NOT NULL,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    device_id uuid NOT NULL,
    batch_id uuid,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT learning_events_check CHECK ((idempotency_key = event_id)),
    CONSTRAINT learning_events_content_hash_check CHECK ((content_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT learning_events_event_type_check CHECK ((event_type = ANY (eos.event_types()))),
    CONSTRAINT learning_events_global_seq_check CHECK (((global_seq >= 1) AND (global_seq <= '1000000000000'::bigint))),
    CONSTRAINT learning_events_imported_global_seq_check CHECK (((imported_global_seq IS NULL) OR ((imported_global_seq >= 0) AND (imported_global_seq <= '1000000000000'::bigint)))),
    CONSTRAINT learning_events_local_seq_check CHECK (((local_seq IS NULL) OR ((local_seq >= 0) AND (local_seq <= 1000000000)))),
    CONSTRAINT learning_events_page_type_check CHECK (((page_type IS NULL) OR (page_type = ANY (eos.page_types())))),
    CONSTRAINT learning_events_payload_check CHECK ((eos.payload_error(payload) IS NULL)),
    CONSTRAINT learning_events_result_id_check CHECK (((result_id IS NULL) OR eos.is_study4_id(result_id))),
    CONSTRAINT learning_events_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT learning_events_selector_version_check CHECK ((char_length(selector_version) <= 80)),
    CONSTRAINT learning_events_sequence_check CHECK (((sequence >= 1) AND (sequence <= 1000000000))),
    CONSTRAINT learning_events_source_check CHECK (((source IS NULL) OR (source = ANY (ARRAY['content'::text, 'outbox'::text, 'background'::text, 'sidepanel'::text, 'import'::text])))),
    CONSTRAINT learning_events_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT learning_events_test_id_check CHECK (((test_id IS NULL) OR eos.is_study4_id(test_id)))
);

--
-- Name: TABLE learning_events; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.learning_events IS 'Kho event bất biến. Không bao giờ ghi đè khi gửi lại. client_ts là đồng hồ client (không tuyệt đối); received_at là đồng hồ máy chủ.';

--
-- Name: learning_session_instances; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.learning_session_instances (
    user_id uuid NOT NULL,
    session_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    started_at timestamp with time zone,
    last_seen_at timestamp with time zone,
    ended_at timestamp with time zone,
    has_time boolean DEFAULT false NOT NULL,
    has_intervals boolean DEFAULT false NOT NULL,
    intervals_approximate boolean DEFAULT false NOT NULL,
    visible_ms bigint,
    estimated_focused_ms bigint,
    CONSTRAINT learning_session_instances_estimated_focused_ms_check CHECK (((estimated_focused_ms IS NULL) OR ((estimated_focused_ms >= 0) AND (estimated_focused_ms <= '1000000000000'::bigint)))),
    CONSTRAINT learning_session_instances_visible_ms_check CHECK (((visible_ms IS NULL) OR ((visible_ms >= 0) AND (visible_ms <= '1000000000000'::bigint))))
);

--
-- Name: learning_sessions; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.learning_sessions (
    user_id uuid NOT NULL,
    session_id uuid NOT NULL,
    kind text NOT NULL,
    status text NOT NULL,
    start_kind text NOT NULL,
    end_reason text,
    schema_version text NOT NULL,
    selector_version text,
    client_created_at timestamp with time zone NOT NULL,
    client_updated_at timestamp with time zone NOT NULL,
    started_at timestamp with time zone,
    last_seen_at timestamp with time zone,
    ended_at timestamp with time zone,
    test_id text,
    test_title text,
    mode text,
    layout text,
    part_ids text[] DEFAULT '{}'::text[] NOT NULL,
    exam_key text,
    time_limit_min numeric,
    tracking_level text,
    exam_started boolean,
    reload_count integer DEFAULT 0 NOT NULL,
    concurrent_with uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    link_candidates jsonb DEFAULT '[]'::jsonb NOT NULL,
    result_candidates jsonb DEFAULT '[]'::jsonb NOT NULL,
    study4_restore_used boolean DEFAULT false NOT NULL,
    progress jsonb,
    marked_questions jsonb,
    current_part text,
    parts_visited text[] DEFAULT '{}'::text[] NOT NULL,
    submit jsonb,
    result_id text,
    linked_exam_session_id uuid,
    review_pages text[] DEFAULT '{}'::text[] NOT NULL,
    compat jsonb,
    wall_clock_ms bigint DEFAULT 0 NOT NULL,
    visible_ms bigint DEFAULT 0 NOT NULL,
    hidden_ms bigint DEFAULT 0 NOT NULL,
    interaction_ms bigint DEFAULT 0 NOT NULL,
    audio_ms bigint DEFAULT 0 NOT NULL,
    idle_ms bigint DEFAULT 0 NOT NULL,
    estimated_focused_ms bigint DEFAULT 0 NOT NULL,
    suspended_ms bigint DEFAULT 0 NOT NULL,
    time_is_estimate boolean,
    intervals_approximate boolean DEFAULT false NOT NULL,
    time_extra jsonb,
    test_data boolean DEFAULT false NOT NULL,
    test_data_reason text,
    source_device_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    server_created_at timestamp with time zone DEFAULT now() NOT NULL,
    server_updated_at timestamp with time zone DEFAULT now() NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT learning_sessions_audio_ms_check CHECK (((audio_ms >= 0) AND (audio_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_check CHECK (((ended_at IS NULL) OR (started_at IS NULL) OR (ended_at >= started_at))),
    CONSTRAINT learning_sessions_compat_check CHECK ((eos.compat_error(compat) IS NULL)),
    CONSTRAINT learning_sessions_concurrent_with_check CHECK ((cardinality(concurrent_with) <= 200)),
    CONSTRAINT learning_sessions_current_part_check CHECK (((current_part IS NULL) OR (char_length(current_part) <= 80))),
    CONSTRAINT learning_sessions_end_reason_check CHECK (((end_reason IS NULL) OR (char_length(end_reason) <= 60))),
    CONSTRAINT learning_sessions_estimated_focused_ms_check CHECK (((estimated_focused_ms >= 0) AND (estimated_focused_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_exam_key_check CHECK (((exam_key IS NULL) OR (char_length(exam_key) <= 300))),
    CONSTRAINT learning_sessions_hidden_ms_check CHECK (((hidden_ms >= 0) AND (hidden_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_idle_ms_check CHECK (((idle_ms >= 0) AND (idle_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_interaction_ms_check CHECK (((interaction_ms >= 0) AND (interaction_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_kind_check CHECK ((kind = ANY (ARRAY['EXAM'::text, 'REVIEW'::text, 'VISIT'::text, 'PERSONAL'::text]))),
    CONSTRAINT learning_sessions_layout_check CHECK (((layout IS NULL) OR (char_length(layout) <= 40))),
    CONSTRAINT learning_sessions_link_candidates_check CHECK (((jsonb_typeof(link_candidates) = 'array'::text) AND (jsonb_array_length(link_candidates) <= 200) AND (pg_column_size(link_candidates) <= 32768) AND eos.is_safe_json(link_candidates))),
    CONSTRAINT learning_sessions_marked_questions_check CHECK (((marked_questions IS NULL) OR ((jsonb_typeof(marked_questions) = 'object'::text) AND (pg_column_size(marked_questions) <= 262144)))),
    CONSTRAINT learning_sessions_mode_check CHECK (((mode IS NULL) OR (mode = ANY (ARRAY['PRACTICE'::text, 'FULL'::text])))),
    CONSTRAINT learning_sessions_part_ids_check CHECK (((cardinality(part_ids) <= 20) AND eos.all_match(part_ids, '^[0-9]{1,15}$'::text))),
    CONSTRAINT learning_sessions_parts_visited_check CHECK ((cardinality(parts_visited) <= 50)),
    CONSTRAINT learning_sessions_progress_check CHECK (((progress IS NULL) OR ((jsonb_typeof(progress) = 'object'::text) AND (pg_column_size(progress) <= 2048) AND eos.is_safe_json(progress)))),
    CONSTRAINT learning_sessions_reload_count_check CHECK (((reload_count >= 0) AND (reload_count <= 1000000))),
    CONSTRAINT learning_sessions_result_candidates_check CHECK (((jsonb_typeof(result_candidates) = 'array'::text) AND (jsonb_array_length(result_candidates) <= 5) AND (pg_column_size(result_candidates) <= 8192) AND eos.is_safe_json(result_candidates))),
    CONSTRAINT learning_sessions_result_id_check CHECK (((result_id IS NULL) OR eos.is_study4_id(result_id))),
    CONSTRAINT learning_sessions_review_pages_check CHECK (((cardinality(review_pages) <= 2) AND (review_pages <@ ARRAY['RESULT'::text, 'REVIEW'::text]))),
    CONSTRAINT learning_sessions_revision_check CHECK ((revision >= 1)),
    CONSTRAINT learning_sessions_schema_version_check CHECK (eos.is_schema_version(schema_version)),
    CONSTRAINT learning_sessions_selector_version_check CHECK (((selector_version IS NULL) OR (char_length(selector_version) <= 80))),
    CONSTRAINT learning_sessions_start_kind_check CHECK ((start_kind = ANY (ARRAY['NEW'::text, 'RELOAD'::text, 'BACK_FORWARD'::text, 'BFCACHE'::text, 'RESTORED_STATE'::text]))),
    CONSTRAINT learning_sessions_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'SUBMIT_PENDING'::text, 'COMPLETED'::text, 'INTERRUPTED'::text, 'ENDED'::text]))),
    CONSTRAINT learning_sessions_submit_check CHECK (((submit IS NULL) OR ((jsonb_typeof(submit) = 'object'::text) AND (pg_column_size(submit) <= 16384) AND eos.is_safe_json(submit)))),
    CONSTRAINT learning_sessions_suspended_ms_check CHECK (((suspended_ms >= 0) AND (suspended_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_test_data_reason_check CHECK (((test_data_reason IS NULL) OR (char_length(test_data_reason) <= 60))),
    CONSTRAINT learning_sessions_test_id_check CHECK (((test_id IS NULL) OR eos.is_study4_id(test_id))),
    CONSTRAINT learning_sessions_test_title_check CHECK (((test_title IS NULL) OR (char_length(test_title) <= 300))),
    CONSTRAINT learning_sessions_time_extra_check CHECK (((time_extra IS NULL) OR ((jsonb_typeof(time_extra) = 'object'::text) AND (pg_column_size(time_extra) <= 4096) AND eos.is_safe_json(time_extra)))),
    CONSTRAINT learning_sessions_time_limit_min_check CHECK (((time_limit_min IS NULL) OR ((time_limit_min >= (0)::numeric) AND (time_limit_min <= (1000)::numeric)))),
    CONSTRAINT learning_sessions_tracking_level_check CHECK (((tracking_level IS NULL) OR (tracking_level = ANY (ARRAY['full'::text, 'time_only'::text])))),
    CONSTRAINT learning_sessions_visible_ms_check CHECK (((visible_ms >= 0) AND (visible_ms <= '1000000000000'::bigint))),
    CONSTRAINT learning_sessions_wall_clock_ms_check CHECK (((wall_clock_ms >= 0) AND (wall_clock_ms <= '1000000000000'::bigint)))
);

--
-- Name: TABLE learning_sessions; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.learning_sessions IS 'Ảnh chụp phiên học (Session) đã kiểm tra. tabId/tabIds/lastTabId KHÔNG được lưu (định danh tạm thời của Chrome).';

--
-- Name: learning_time_intervals; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.learning_time_intervals (
    user_id uuid NOT NULL,
    session_id uuid NOT NULL,
    instance_id uuid NOT NULL,
    interval_kind text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    approximate boolean DEFAULT false NOT NULL,
    CONSTRAINT learning_time_intervals_check CHECK ((ends_at >= starts_at)),
    CONSTRAINT learning_time_intervals_check1 CHECK (((ends_at - starts_at) <= '24:00:00'::interval)),
    CONSTRAINT learning_time_intervals_interval_kind_check CHECK ((interval_kind = ANY (ARRAY['visible'::text, 'focus'::text])))
);

--
-- Name: privacy_requests; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.privacy_requests (
    request_id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    request_type text NOT NULL,
    status text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    affected jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT privacy_requests_affected_check CHECK (((jsonb_typeof(affected) = 'object'::text) AND (pg_column_size(affected) <= 2048) AND eos.is_safe_json(affected))),
    CONSTRAINT privacy_requests_check CHECK ((((status = 'completed'::text) = (completed_at IS NOT NULL)) OR (status = 'failed'::text))),
    CONSTRAINT privacy_requests_request_type_check CHECK ((request_type = ANY (ARRAY['export'::text, 'delete_selected'::text, 'delete_all'::text, 'revoke_device'::text, 'delete_account'::text]))),
    CONSTRAINT privacy_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text])))
);

--
-- Name: sync_batches; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.sync_batches (
    user_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    device_id uuid NOT NULL,
    batch_kind text DEFAULT 'events'::text NOT NULL,
    request_hash text NOT NULL,
    item_count integer NOT NULL,
    accepted_count integer DEFAULT 0 NOT NULL,
    duplicate_count integer DEFAULT 0 NOT NULL,
    rejected_count integer DEFAULT 0 NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT sync_batches_accepted_count_check CHECK ((accepted_count >= 0)),
    CONSTRAINT sync_batches_batch_kind_check CHECK ((batch_kind = ANY (ARRAY['events'::text, 'session'::text, 'result'::text, 'note'::text, 'review_item'::text, 'knowledge'::text, 'review_log'::text]))),
    CONSTRAINT sync_batches_check CHECK ((expires_at > received_at)),
    CONSTRAINT sync_batches_duplicate_count_check CHECK ((duplicate_count >= 0)),
    CONSTRAINT sync_batches_item_count_check CHECK (((item_count >= 0) AND (item_count <= 50))),
    CONSTRAINT sync_batches_rejected_count_check CHECK ((rejected_count >= 0)),
    CONSTRAINT sync_batches_request_hash_check CHECK ((request_hash ~ '^[0-9a-f]{64}$'::text))
);

--
-- Name: TABLE sync_batches; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.sync_batches IS 'Biên nhận lô đồng bộ. Chỉ tồn tại khi giao dịch ingest đã COMMIT → ack chỉ có thật sau commit. Giữ có hạn (expires_at).';

--
-- Name: sync_receipts; Type: TABLE; Schema: eos; Owner: -
--

CREATE TABLE eos.sync_receipts (
    user_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    item_index integer NOT NULL,
    item_key text,
    outcome text NOT NULL,
    reason text,
    retryable boolean DEFAULT false NOT NULL,
    ignored_fields text[] DEFAULT '{}'::text[] NOT NULL,
    current_revision integer,
    CONSTRAINT sync_receipts_check CHECK ((((outcome = 'rejected'::text) = (reason IS NOT NULL)) OR (outcome = 'unchanged'::text))),
    CONSTRAINT sync_receipts_ignored_fields_check CHECK ((cardinality(ignored_fields) <= 60)),
    CONSTRAINT sync_receipts_item_index_check CHECK (((item_index >= 0) AND (item_index <= 49))),
    CONSTRAINT sync_receipts_item_key_check CHECK (((item_key IS NULL) OR (char_length(item_key) <= 80))),
    CONSTRAINT sync_receipts_outcome_check CHECK ((outcome = ANY (ARRAY['accepted'::text, 'duplicate'::text, 'unchanged'::text, 'rejected'::text]))),
    CONSTRAINT sync_receipts_reason_check CHECK (((reason IS NULL) OR (reason ~ '^[A-Za-z0-9_:.-]{1,120}$'::text)))
);

--
-- Name: TABLE sync_receipts; Type: COMMENT; Schema: eos; Owner: -
--

COMMENT ON TABLE eos.sync_receipts IS 'Kết quả từng mục trong lô. Không chứa payload — chỉ khoá, kết quả và mã lý do.';

--
-- Name: v_completed_exam_sessions; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_completed_exam_sessions WITH (security_invoker='true') AS
 SELECT s.user_id,
    s.session_id,
    s.test_id,
    s.test_title,
    s.mode,
    s.started_at,
    s.ended_at,
    ((s.ended_at AT TIME ZONE p.timezone))::date AS local_day,
    s.wall_clock_ms,
    s.visible_ms,
    s.estimated_focused_ms,
    s.time_is_estimate,
    s.result_id,
    r.result_uid,
    r.origin AS result_origin,
    r.summary_status
   FROM ((eos.learning_sessions s
     JOIN eos.profiles p ON ((p.user_id = s.user_id)))
     LEFT JOIN eos.exam_results r ON (((r.user_id = s.user_id) AND (r.source_namespace = 'study4'::text) AND (r.external_result_id = s.result_id))))
  WHERE ((s.kind = 'EXAM'::text) AND (s.status = 'COMPLETED'::text) AND (s.test_data = false));

--
-- Name: v_consent_current; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_consent_current WITH (security_invoker='true') AS
 SELECT DISTINCT ON (user_id, consent_type) user_id,
    consent_type,
    status,
    policy_version,
    scope,
    effective_at,
        CASE
            WHEN (status = 'revoked'::text) THEN revoked_at
            ELSE NULL::timestamp with time zone
        END AS revoked_at,
    ( SELECT max(g.effective_at) AS max
           FROM eos.consent_records g
          WHERE ((g.user_id = c.user_id) AND (g.consent_type = c.consent_type) AND (g.status = 'granted'::text))) AS last_granted_at
   FROM eos.consent_records c
  ORDER BY user_id, consent_type, effective_at DESC, record_seq DESC;

--
-- Name: v_error_category_frequency; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_error_category_frequency WITH (security_invoker='true') AS
 SELECT user_id,
    error_category,
    count(*) AS items,
    round(((100.0 * (count(*))::numeric) / sum(count(*)) OVER (PARTITION BY user_id)), 2) AS share_pct
   FROM eos.review_items ri
  WHERE ((test_data = false) AND (error_category IS NOT NULL) AND (NOT (EXISTS ( SELECT 1
           FROM eos.learning_sessions s
          WHERE ((s.user_id = ri.user_id) AND (s.session_id = ri.session_id) AND s.test_data)))))
  GROUP BY user_id, error_category;

--
-- Name: v_knowledge_added_daily; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_knowledge_added_daily WITH (security_invoker='true') AS
 SELECT k.user_id,
    ((k.client_created_at AT TIME ZONE p.timezone))::date AS local_day,
    k.type,
    count(*) AS entries_added
   FROM (eos.knowledge_entries k
     JOIN eos.profiles p ON ((p.user_id = k.user_id)))
  WHERE (k.test_data = false)
  GROUP BY k.user_id, (((k.client_created_at AT TIME ZONE p.timezone))::date), k.type;

--
-- Name: v_knowledge_duplicates; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_knowledge_duplicates WITH (security_invoker='true') AS
 SELECT user_id,
    type,
    title_key,
    count(*) AS entries,
    array_agg(knowledge_id ORDER BY client_created_at) AS knowledge_ids,
    sense_key
   FROM eos.knowledge_entries
  WHERE ((title_key <> ''::text) AND (test_data = false))
  GROUP BY user_id, type, title_key, sense_key
 HAVING (count(*) > 1);

--
-- Name: v_knowledge_progress; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_knowledge_progress WITH (security_invoker='true') AS
 SELECT user_id,
        CASE eos.knowledge_review_readiness(type, title, fields, learning_status)
            WHEN 'archived'::text THEN 'archived'::text
            WHEN 'not_reviewable'::text THEN 'note'::text
            WHEN 'incomplete'::text THEN 'incomplete'::text
            ELSE learning_status
        END AS display_status,
    (count(*))::integer AS entries
   FROM eos.knowledge_entries k
  WHERE (test_data = false)
  GROUP BY user_id,
        CASE eos.knowledge_review_readiness(type, title, fields, learning_status)
            WHEN 'archived'::text THEN 'archived'::text
            WHEN 'not_reviewable'::text THEN 'note'::text
            WHEN 'incomplete'::text THEN 'incomplete'::text
            ELSE learning_status
        END;

--
-- Name: v_time_intervals_by_day; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_time_intervals_by_day WITH (security_invoker='true') AS
 SELECT i.user_id,
    i.session_id,
    i.instance_id,
    i.interval_kind,
    i.approximate,
    p.timezone,
    d.local_day,
    GREATEST(i.starts_at, d.day_start) AS starts_at,
    LEAST(i.ends_at, d.day_end) AS ends_at
   FROM (((eos.learning_time_intervals i
     JOIN eos.learning_sessions s ON (((s.user_id = i.user_id) AND (s.session_id = i.session_id))))
     JOIN eos.profiles p ON ((p.user_id = i.user_id)))
     CROSS JOIN LATERAL ( SELECT (g.g)::date AS local_day,
            (((g.g)::date)::timestamp without time zone AT TIME ZONE p.timezone) AS day_start,
            ((((g.g)::date + 1))::timestamp without time zone AT TIME ZONE p.timezone) AS day_end
           FROM generate_series((((i.starts_at AT TIME ZONE p.timezone))::date)::timestamp with time zone, (((i.ends_at AT TIME ZONE p.timezone))::date)::timestamp with time zone, '1 day'::interval) g(g)) d)
  WHERE ((s.test_data = false) AND (i.ends_at > i.starts_at) AND (LEAST(i.ends_at, d.day_end) > GREATEST(i.starts_at, d.day_start)));

--
-- Name: v_time_union_by_day; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_time_union_by_day WITH (security_invoker='true') AS
 WITH iv AS MATERIALIZED (
         SELECT v_time_intervals_by_day.user_id,
            v_time_intervals_by_day.session_id,
            v_time_intervals_by_day.instance_id,
            v_time_intervals_by_day.interval_kind,
            v_time_intervals_by_day.approximate,
            v_time_intervals_by_day.timezone,
            v_time_intervals_by_day.local_day,
            v_time_intervals_by_day.starts_at,
            v_time_intervals_by_day.ends_at
           FROM eos.v_time_intervals_by_day
        ), ordered AS (
         SELECT iv.user_id,
            iv.session_id,
            iv.instance_id,
            iv.interval_kind,
            iv.approximate,
            iv.timezone,
            iv.local_day,
            iv.starts_at,
            iv.ends_at,
            max(iv.ends_at) OVER (PARTITION BY iv.user_id, iv.interval_kind, iv.local_day ORDER BY iv.starts_at, iv.ends_at ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max_end
           FROM iv
        ), islands AS (
         SELECT o.user_id,
            o.session_id,
            o.instance_id,
            o.interval_kind,
            o.approximate,
            o.timezone,
            o.local_day,
            o.starts_at,
            o.ends_at,
            o.prev_max_end,
            sum(
                CASE
                    WHEN ((o.prev_max_end IS NULL) OR (o.starts_at > o.prev_max_end)) THEN 1
                    ELSE 0
                END) OVER (PARTITION BY o.user_id, o.interval_kind, o.local_day ORDER BY o.starts_at, o.ends_at) AS island
           FROM ordered o
        ), merged AS (
         SELECT islands.user_id,
            islands.interval_kind,
            islands.local_day,
            islands.island,
            min(islands.starts_at) AS s,
            max(islands.ends_at) AS e
           FROM islands
          GROUP BY islands.user_id, islands.interval_kind, islands.local_day, islands.island
        ), merged_sum AS (
         SELECT merged.user_id,
            merged.interval_kind,
            merged.local_day,
            (sum(((EXTRACT(epoch FROM (merged.e - merged.s)) * (1000)::numeric))::bigint))::bigint AS union_ms
           FROM merged
          GROUP BY merged.user_id, merged.interval_kind, merged.local_day
        ), raw AS (
         SELECT iv.user_id,
            iv.interval_kind,
            iv.local_day,
            (sum(((EXTRACT(epoch FROM (iv.ends_at - iv.starts_at)) * (1000)::numeric))::bigint))::bigint AS sum_ms,
            count(DISTINCT iv.session_id) AS sessions,
            count(DISTINCT iv.instance_id) AS instances,
            bool_or(iv.approximate) AS approximate
           FROM iv
          GROUP BY iv.user_id, iv.interval_kind, iv.local_day
        )
 SELECT r.user_id,
    r.interval_kind,
    r.local_day,
    m.union_ms,
    r.sum_ms,
    r.sessions,
    r.instances,
    r.approximate
   FROM (raw r
     JOIN merged_sum m ON (((m.user_id = r.user_id) AND (m.interval_kind = r.interval_kind) AND (m.local_day = r.local_day))));

--
-- Name: v_learning_time_daily; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_learning_time_daily WITH (security_invoker='true') AS
 SELECT user_id,
    local_day,
    max(union_ms) FILTER (WHERE (interval_kind = 'visible'::text)) AS visible_union_ms,
    max(union_ms) FILTER (WHERE (interval_kind = 'focus'::text)) AS focus_union_ms,
    max(sum_ms) FILTER (WHERE (interval_kind = 'visible'::text)) AS visible_sum_ms,
    max((sum_ms - union_ms)) FILTER (WHERE (interval_kind = 'visible'::text)) AS visible_overlap_ms,
    max(sessions) FILTER (WHERE (interval_kind = 'visible'::text)) AS sessions_with_intervals,
    bool_or(approximate) AS approximate,
    true AS focus_is_estimate
   FROM eos.v_time_union_by_day u
  GROUP BY user_id, local_day;

--
-- Name: v_learning_time_monthly; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_learning_time_monthly WITH (security_invoker='true') AS
 SELECT user_id,
    (date_trunc('month'::text, (local_day)::timestamp with time zone))::date AS month_start,
    (sum(visible_union_ms))::bigint AS visible_union_ms,
    (sum(focus_union_ms))::bigint AS focus_union_ms,
    (sum(visible_overlap_ms))::bigint AS visible_overlap_ms,
    count(*) AS active_days,
    bool_or(approximate) AS approximate
   FROM eos.v_learning_time_daily
  GROUP BY user_id, (date_trunc('month'::text, (local_day)::timestamp with time zone));

--
-- Name: v_learning_time_weekly; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_learning_time_weekly WITH (security_invoker='true') AS
 SELECT user_id,
    (date_trunc('week'::text, (local_day)::timestamp with time zone))::date AS week_start,
    (sum(visible_union_ms))::bigint AS visible_union_ms,
    (sum(focus_union_ms))::bigint AS focus_union_ms,
    (sum(visible_overlap_ms))::bigint AS visible_overlap_ms,
    count(*) AS active_days,
    bool_or(approximate) AS approximate
   FROM eos.v_learning_time_daily
  GROUP BY user_id, (date_trunc('week'::text, (local_day)::timestamp with time zone));

--
-- Name: v_practice_accuracy; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_practice_accuracy WITH (security_invoker='true') AS
 WITH base AS (
         SELECT r.user_id,
            r.result_uid,
            r.external_result_id,
            r.test_id,
            r.origin,
            r.summary_status,
            r.first_seen_at,
            (r.summary ->> 'source'::text) AS summary_source,
                CASE
                    WHEN (jsonb_typeof((r.summary -> 'correctCount'::text)) = 'number'::text) THEN ((r.summary ->> 'correctCount'::text))::numeric
                    ELSE NULL::numeric
                END AS correct,
                CASE
                    WHEN (jsonb_typeof((r.summary -> 'wrongCount'::text)) = 'number'::text) THEN ((r.summary ->> 'wrongCount'::text))::numeric
                    ELSE NULL::numeric
                END AS wrong,
                CASE
                    WHEN (jsonb_typeof((r.summary -> 'skippedCount'::text)) = 'number'::text) THEN ((r.summary ->> 'skippedCount'::text))::numeric
                    ELSE NULL::numeric
                END AS skipped,
                CASE
                    WHEN (jsonb_typeof((r.summary -> 'totalQuestions'::text)) = 'number'::text) THEN ((r.summary ->> 'totalQuestions'::text))::numeric
                    ELSE NULL::numeric
                END AS total,
                CASE
                    WHEN (jsonb_typeof((r.summary -> 'study4ReportedAccuracy'::text)) = 'number'::text) THEN ((r.summary ->> 'study4ReportedAccuracy'::text))::numeric
                    ELSE NULL::numeric
                END AS reported,
            (r.summary -> 'fieldStatus'::text) AS field_status
           FROM eos.exam_results r
          WHERE ((r.test_data = false) AND (r.summary_status = ANY (ARRAY['collected'::text, 'manual'::text])) AND (eos.result_summary_bounds_error(r.summary) IS NULL) AND (NOT (EXISTS ( SELECT 1
                   FROM eos.learning_sessions s
                  WHERE ((s.user_id = r.user_id) AND (s.session_id = r.session_id) AND s.test_data)))))
        )
 SELECT user_id,
    result_uid,
    external_result_id,
    test_id,
    origin,
    summary_status,
    first_seen_at,
    summary_source,
    correct,
    wrong,
    skipped,
    total,
    reported,
    field_status,
        CASE
            WHEN ((correct IS NOT NULL) AND (wrong IS NOT NULL) AND ((correct + wrong) > (0)::numeric)) THEN round((((100)::numeric * correct) / (correct + wrong)), 2)
            ELSE NULL::numeric
        END AS attempted_accuracy,
        CASE
            WHEN ((correct IS NOT NULL) AND (total IS NOT NULL) AND (total > (0)::numeric)) THEN round((((100)::numeric * correct) / total), 2)
            ELSE NULL::numeric
        END AS overall_accuracy,
    reported AS reported_accuracy
   FROM base b;

--
-- Name: v_practice_accuracy_summary; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_practice_accuracy_summary WITH (security_invoker='true') AS
 SELECT r.user_id,
    count(*) AS results_considered,
    count(*) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric))) AS results_with_overall_data,
    count(*) FILTER (WHERE ((a.correct IS NULL) OR (a.total IS NULL) OR (a.total = (0)::numeric))) AS results_excluded_missing_data,
    sum(a.correct) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric))) AS pooled_correct,
    sum(a.total) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric))) AS pooled_total,
        CASE
            WHEN (sum(a.total) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric))) > (0)::numeric) THEN round((((100)::numeric * sum(a.correct) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric)))) / sum(a.total) FILTER (WHERE ((a.correct IS NOT NULL) AND (a.total IS NOT NULL) AND (a.total > (0)::numeric)))), 2)
            ELSE NULL::numeric
        END AS pooled_overall_accuracy
   FROM (eos.profiles r
     JOIN eos.v_practice_accuracy a ON ((a.user_id = r.user_id)))
  GROUP BY r.user_id;

--
-- Name: v_review_activity_daily; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_review_activity_daily WITH (security_invoker='true') AS
 SELECT ri.user_id,
    d.local_day,
    count(*) FILTER (WHERE (d.kind = 'created'::text)) AS items_created,
    count(*) FILTER (WHERE (d.kind = 'done'::text)) AS items_marked_done
   FROM ((eos.review_items ri
     JOIN eos.profiles p ON ((p.user_id = ri.user_id)))
     CROSS JOIN LATERAL ( SELECT 'created'::text AS kind,
            ((ri.client_created_at AT TIME ZONE p.timezone))::date AS local_day
        UNION ALL
         SELECT 'done'::text,
            ((ri.client_updated_at AT TIME ZONE p.timezone))::date AS timezone
          WHERE (ri.status = 'done'::text)) d)
  WHERE ((ri.test_data = false) AND (NOT (EXISTS ( SELECT 1
           FROM eos.learning_sessions s
          WHERE ((s.user_id = ri.user_id) AND (s.session_id = ri.session_id) AND s.test_data)))))
  GROUP BY ri.user_id, d.local_day;

--
-- Name: v_time_completeness; Type: VIEW; Schema: eos; Owner: -
--

CREATE VIEW eos.v_time_completeness AS
SELECT
    NULL::uuid AS user_id,
    NULL::uuid AS session_id,
    NULL::text AS kind,
    NULL::timestamp with time zone AS started_at,
    NULL::text AS schema_version,
    NULL::bigint AS instances,
    NULL::bigint AS instances_with_intervals,
    NULL::text AS completeness,
    NULL::bigint AS session_visible_ms_reported,
    NULL::bigint AS session_estimated_focused_ms_reported,
    NULL::boolean AS time_is_estimate;

--
-- Name: api_rate_counters api_rate_counters_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.api_rate_counters
    ADD CONSTRAINT api_rate_counters_pkey PRIMARY KEY (bucket_key, window_start);

--
-- Name: change_counters change_counters_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.change_counters
    ADD CONSTRAINT change_counters_pkey PRIMARY KEY (user_id);

--
-- Name: consent_records consent_records_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.consent_records
    ADD CONSTRAINT consent_records_pkey PRIMARY KEY (consent_id);

--
-- Name: data_tombstones data_tombstones_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.data_tombstones
    ADD CONSTRAINT data_tombstones_pkey PRIMARY KEY (user_id, entity_type, entity_key);

--
-- Name: db_meta db_meta_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.db_meta
    ADD CONSTRAINT db_meta_pkey PRIMARY KEY (key);

--
-- Name: devices devices_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.devices
    ADD CONSTRAINT devices_pkey PRIMARY KEY (device_id);

--
-- Name: devices devices_user_id_device_id_key; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.devices
    ADD CONSTRAINT devices_user_id_device_id_key UNIQUE (user_id, device_id);

--
-- Name: exam_results exam_results_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.exam_results
    ADD CONSTRAINT exam_results_pkey PRIMARY KEY (user_id, result_uid);

--
-- Name: knowledge_entries knowledge_entries_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entries
    ADD CONSTRAINT knowledge_entries_pkey PRIMARY KEY (user_id, knowledge_id);

--
-- Name: knowledge_entry_tags knowledge_entry_tags_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entry_tags
    ADD CONSTRAINT knowledge_entry_tags_pkey PRIMARY KEY (user_id, knowledge_id, tag_id);

--
-- Name: knowledge_entry_tags knowledge_entry_tags_user_id_knowledge_id_position_key; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entry_tags
    ADD CONSTRAINT knowledge_entry_tags_user_id_knowledge_id_position_key UNIQUE (user_id, knowledge_id, "position");

--
-- Name: knowledge_review_log knowledge_review_log_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_review_log
    ADD CONSTRAINT knowledge_review_log_pkey PRIMARY KEY (user_id, review_id);

--
-- Name: knowledge_tags knowledge_tags_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_tags
    ADD CONSTRAINT knowledge_tags_pkey PRIMARY KEY (user_id, tag_id);

--
-- Name: knowledge_tags knowledge_tags_user_id_label_key_key; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_tags
    ADD CONSTRAINT knowledge_tags_user_id_label_key_key UNIQUE (user_id, label_key);

--
-- Name: learning_events learning_events_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_events
    ADD CONSTRAINT learning_events_pkey PRIMARY KEY (user_id, event_id);

--
-- Name: learning_notes learning_notes_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_notes
    ADD CONSTRAINT learning_notes_pkey PRIMARY KEY (user_id, note_id);

--
-- Name: learning_session_instances learning_session_instances_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_session_instances
    ADD CONSTRAINT learning_session_instances_pkey PRIMARY KEY (user_id, session_id, instance_id);

--
-- Name: learning_sessions learning_sessions_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_sessions
    ADD CONSTRAINT learning_sessions_pkey PRIMARY KEY (user_id, session_id);

--
-- Name: learning_time_intervals learning_time_intervals_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_time_intervals
    ADD CONSTRAINT learning_time_intervals_pkey PRIMARY KEY (user_id, session_id, instance_id, interval_kind, starts_at);

--
-- Name: privacy_requests privacy_requests_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.privacy_requests
    ADD CONSTRAINT privacy_requests_pkey PRIMARY KEY (request_id);

--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (user_id);

--
-- Name: review_items review_items_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.review_items
    ADD CONSTRAINT review_items_pkey PRIMARY KEY (user_id, review_item_id);

--
-- Name: sync_batches sync_batches_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.sync_batches
    ADD CONSTRAINT sync_batches_pkey PRIMARY KEY (user_id, batch_id);

--
-- Name: sync_receipts sync_receipts_pkey; Type: CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.sync_receipts
    ADD CONSTRAINT sync_receipts_pkey PRIMARY KEY (user_id, batch_id, item_index);

--
-- Name: consent_user_type_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX consent_user_type_idx ON eos.consent_records USING btree (user_id, consent_type, effective_at DESC, record_seq DESC);

--
-- Name: data_tombstones_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX data_tombstones_user_change_idx ON eos.data_tombstones USING btree (user_id, change_seq);

--
-- Name: devices_user_last_seen_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX devices_user_last_seen_idx ON eos.devices USING btree (user_id, last_seen_at DESC);

--
-- Name: exam_results_external_uq; Type: INDEX; Schema: eos; Owner: -
--

CREATE UNIQUE INDEX exam_results_external_uq ON eos.exam_results USING btree (user_id, source_namespace, external_result_id) WHERE (external_result_id IS NOT NULL);

--
-- Name: exam_results_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX exam_results_user_change_idx ON eos.exam_results USING btree (user_id, change_seq);

--
-- Name: exam_results_user_first_seen_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX exam_results_user_first_seen_idx ON eos.exam_results USING btree (user_id, first_seen_at DESC);

--
-- Name: exam_results_user_session_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX exam_results_user_session_idx ON eos.exam_results USING btree (user_id, session_id) WHERE (session_id IS NOT NULL);

--
-- Name: knowledge_entries_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_entries_user_change_idx ON eos.knowledge_entries USING btree (user_id, change_seq);

--
-- Name: knowledge_entry_tags_tag_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_entry_tags_tag_idx ON eos.knowledge_entry_tags USING btree (user_id, tag_id);

--
-- Name: knowledge_review_log_order_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_review_log_order_idx ON eos.knowledge_review_log USING btree (user_id, knowledge_id, effective_at, install_id, client_seq, review_id);

--
-- Name: knowledge_review_log_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_review_log_user_change_idx ON eos.knowledge_review_log USING btree (user_id, change_seq);

--
-- Name: knowledge_user_norm_sense_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_user_norm_sense_idx ON eos.knowledge_entries USING btree (user_id, type, normalized_key, sense_key) WHERE (normalized_key <> ''::text);

--
-- Name: knowledge_user_source_session_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_user_source_session_idx ON eos.knowledge_entries USING btree (user_id, source_session_id) WHERE (source_session_id IS NOT NULL);

--
-- Name: knowledge_user_status_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_user_status_idx ON eos.knowledge_entries USING btree (user_id, learning_status);

--
-- Name: knowledge_user_title_key_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_user_title_key_idx ON eos.knowledge_entries USING btree (user_id, type, title_key) WHERE (title_key <> ''::text);

--
-- Name: knowledge_user_type_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX knowledge_user_type_idx ON eos.knowledge_entries USING btree (user_id, type, client_updated_at DESC);

--
-- Name: learning_events_device_seq_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_events_device_seq_idx ON eos.learning_events USING btree (user_id, device_id, global_seq);

--
-- Name: learning_events_session_seq_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_events_session_seq_idx ON eos.learning_events USING btree (user_id, session_id, sequence);

--
-- Name: learning_events_user_client_ts_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_events_user_client_ts_idx ON eos.learning_events USING btree (user_id, client_ts);

--
-- Name: learning_notes_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_notes_user_change_idx ON eos.learning_notes USING btree (user_id, change_seq);

--
-- Name: learning_notes_user_result_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_notes_user_result_idx ON eos.learning_notes USING btree (user_id, result_id) WHERE (result_id IS NOT NULL);

--
-- Name: learning_notes_user_session_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_notes_user_session_idx ON eos.learning_notes USING btree (user_id, session_id);

--
-- Name: learning_sessions_one_completed_exam_per_result; Type: INDEX; Schema: eos; Owner: -
--

CREATE UNIQUE INDEX learning_sessions_one_completed_exam_per_result ON eos.learning_sessions USING btree (user_id, result_id) WHERE ((kind = 'EXAM'::text) AND (status = 'COMPLETED'::text) AND (result_id IS NOT NULL));

--
-- Name: learning_sessions_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_sessions_user_change_idx ON eos.learning_sessions USING btree (user_id, change_seq);

--
-- Name: learning_sessions_user_started_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_sessions_user_started_idx ON eos.learning_sessions USING btree (user_id, started_at DESC);

--
-- Name: learning_sessions_user_test_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_sessions_user_test_idx ON eos.learning_sessions USING btree (user_id, test_id) WHERE (test_id IS NOT NULL);

--
-- Name: learning_time_intervals_user_kind_start_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX learning_time_intervals_user_kind_start_idx ON eos.learning_time_intervals USING btree (user_id, interval_kind, starts_at);

--
-- Name: privacy_requests_user_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX privacy_requests_user_idx ON eos.privacy_requests USING btree (user_id, requested_at DESC);

--
-- Name: review_items_user_change_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX review_items_user_change_idx ON eos.review_items USING btree (user_id, change_seq);

--
-- Name: review_items_user_session_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX review_items_user_session_idx ON eos.review_items USING btree (user_id, session_id);

--
-- Name: review_items_user_updated_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX review_items_user_updated_idx ON eos.review_items USING btree (user_id, client_updated_at DESC);

--
-- Name: sync_batches_device_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX sync_batches_device_idx ON eos.sync_batches USING btree (user_id, device_id, received_at DESC);

--
-- Name: sync_batches_expires_idx; Type: INDEX; Schema: eos; Owner: -
--

CREATE INDEX sync_batches_expires_idx ON eos.sync_batches USING btree (expires_at);

--
-- Name: v_time_completeness _RETURN; Type: RULE; Schema: eos; Owner: -
--

CREATE OR REPLACE VIEW eos.v_time_completeness WITH (security_invoker='true') AS
 SELECT s.user_id,
    s.session_id,
    s.kind,
    s.started_at,
    s.schema_version,
    count(i.instance_id) AS instances,
    count(i.instance_id) FILTER (WHERE i.has_intervals) AS instances_with_intervals,
        CASE
            WHEN (count(i.instance_id) = 0) THEN 'incomplete'::text
            WHEN (count(i.instance_id) FILTER (WHERE (NOT i.has_intervals)) > 0) THEN 'incomplete'::text
            WHEN bool_or(i.intervals_approximate) THEN 'approximate'::text
            ELSE 'complete'::text
        END AS completeness,
    s.visible_ms AS session_visible_ms_reported,
    s.estimated_focused_ms AS session_estimated_focused_ms_reported,
    s.time_is_estimate
   FROM (eos.learning_sessions s
     LEFT JOIN eos.learning_session_instances i ON (((i.user_id = s.user_id) AND (i.session_id = s.session_id))))
  WHERE (s.test_data = false)
  GROUP BY s.user_id, s.session_id;

--
-- Name: consent_records consent_append_only; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER consent_append_only BEFORE UPDATE ON eos.consent_records FOR EACH ROW EXECUTE FUNCTION eos.trg_consent_append_only();

--
-- Name: data_tombstones data_tombstones_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER data_tombstones_change_seq BEFORE INSERT OR UPDATE ON eos.data_tombstones FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: exam_results exam_results_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER exam_results_change_seq BEFORE INSERT OR UPDATE ON eos.exam_results FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: knowledge_entries knowledge_entries_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER knowledge_entries_change_seq BEFORE INSERT OR UPDATE ON eos.knowledge_entries FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: knowledge_review_log knowledge_review_log_append_only; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER knowledge_review_log_append_only BEFORE UPDATE ON eos.knowledge_review_log FOR EACH ROW EXECUTE FUNCTION eos.trg_review_log_append_only();

--
-- Name: knowledge_review_log knowledge_review_log_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER knowledge_review_log_change_seq BEFORE INSERT ON eos.knowledge_review_log FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: learning_notes learning_notes_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER learning_notes_change_seq BEFORE INSERT OR UPDATE ON eos.learning_notes FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: learning_sessions learning_sessions_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER learning_sessions_change_seq BEFORE INSERT OR UPDATE ON eos.learning_sessions FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: profiles profiles_validate; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER profiles_validate BEFORE INSERT OR UPDATE ON eos.profiles FOR EACH ROW EXECUTE FUNCTION eos.trg_profiles_validate();

--
-- Name: review_items review_items_change_seq; Type: TRIGGER; Schema: eos; Owner: -
--

CREATE TRIGGER review_items_change_seq BEFORE INSERT OR UPDATE ON eos.review_items FOR EACH ROW EXECUTE FUNCTION eos.trg_change_seq();

--
-- Name: change_counters change_counters_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.change_counters
    ADD CONSTRAINT change_counters_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: consent_records consent_records_user_id_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.consent_records
    ADD CONSTRAINT consent_records_user_id_device_id_fkey FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (device_id);

--
-- Name: consent_records consent_records_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.consent_records
    ADD CONSTRAINT consent_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: data_tombstones data_tombstones_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.data_tombstones
    ADD CONSTRAINT data_tombstones_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: devices devices_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.devices
    ADD CONSTRAINT devices_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: exam_results exam_results_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.exam_results
    ADD CONSTRAINT exam_results_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: exam_results exam_results_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.exam_results
    ADD CONSTRAINT exam_results_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: knowledge_entries knowledge_entries_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entries
    ADD CONSTRAINT knowledge_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: knowledge_entries knowledge_entries_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entries
    ADD CONSTRAINT knowledge_entries_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: knowledge_entry_tags knowledge_entry_tags_user_id_knowledge_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entry_tags
    ADD CONSTRAINT knowledge_entry_tags_user_id_knowledge_id_fkey FOREIGN KEY (user_id, knowledge_id) REFERENCES eos.knowledge_entries(user_id, knowledge_id) ON DELETE CASCADE;

--
-- Name: knowledge_entry_tags knowledge_entry_tags_user_id_tag_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_entry_tags
    ADD CONSTRAINT knowledge_entry_tags_user_id_tag_id_fkey FOREIGN KEY (user_id, tag_id) REFERENCES eos.knowledge_tags(user_id, tag_id) ON DELETE CASCADE;

--
-- Name: knowledge_review_log knowledge_review_log_user_id_knowledge_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_review_log
    ADD CONSTRAINT knowledge_review_log_user_id_knowledge_id_fkey FOREIGN KEY (user_id, knowledge_id) REFERENCES eos.knowledge_entries(user_id, knowledge_id) ON DELETE CASCADE;

--
-- Name: knowledge_review_log knowledge_review_log_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_review_log
    ADD CONSTRAINT knowledge_review_log_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: knowledge_tags knowledge_tags_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.knowledge_tags
    ADD CONSTRAINT knowledge_tags_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: learning_events learning_events_user_id_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_events
    ADD CONSTRAINT learning_events_user_id_device_id_fkey FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id);

--
-- Name: learning_events learning_events_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_events
    ADD CONSTRAINT learning_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: learning_notes learning_notes_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_notes
    ADD CONSTRAINT learning_notes_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: learning_notes learning_notes_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_notes
    ADD CONSTRAINT learning_notes_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: learning_session_instances learning_session_instances_user_id_session_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_session_instances
    ADD CONSTRAINT learning_session_instances_user_id_session_id_fkey FOREIGN KEY (user_id, session_id) REFERENCES eos.learning_sessions(user_id, session_id) ON DELETE CASCADE;

--
-- Name: learning_sessions learning_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_sessions
    ADD CONSTRAINT learning_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: learning_sessions learning_sessions_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_sessions
    ADD CONSTRAINT learning_sessions_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: learning_time_intervals learning_time_intervals_user_id_session_id_instance_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.learning_time_intervals
    ADD CONSTRAINT learning_time_intervals_user_id_session_id_instance_id_fkey FOREIGN KEY (user_id, session_id, instance_id) REFERENCES eos.learning_session_instances(user_id, session_id, instance_id) ON DELETE CASCADE;

--
-- Name: privacy_requests privacy_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.privacy_requests
    ADD CONSTRAINT privacy_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE SET NULL;

--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

--
-- Name: review_items review_items_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.review_items
    ADD CONSTRAINT review_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: review_items review_items_user_id_source_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.review_items
    ADD CONSTRAINT review_items_user_id_source_device_id_fkey FOREIGN KEY (user_id, source_device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE SET NULL (source_device_id);

--
-- Name: sync_batches sync_batches_user_id_device_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.sync_batches
    ADD CONSTRAINT sync_batches_user_id_device_id_fkey FOREIGN KEY (user_id, device_id) REFERENCES eos.devices(user_id, device_id) ON DELETE CASCADE;

--
-- Name: sync_batches sync_batches_user_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.sync_batches
    ADD CONSTRAINT sync_batches_user_id_fkey FOREIGN KEY (user_id) REFERENCES eos.profiles(user_id) ON DELETE CASCADE;

--
-- Name: sync_receipts sync_receipts_user_id_batch_id_fkey; Type: FK CONSTRAINT; Schema: eos; Owner: -
--

ALTER TABLE ONLY eos.sync_receipts
    ADD CONSTRAINT sync_receipts_user_id_batch_id_fkey FOREIGN KEY (user_id, batch_id) REFERENCES eos.sync_batches(user_id, batch_id) ON DELETE CASCADE;

--
-- Name: api_rate_counters; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.api_rate_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: sync_batches batches_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY batches_select_own ON eos.sync_batches FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: change_counters; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.change_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: consent_records; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.consent_records ENABLE ROW LEVEL SECURITY;

--
-- Name: consent_records consent_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY consent_select_own ON eos.consent_records FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: data_tombstones; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.data_tombstones ENABLE ROW LEVEL SECURITY;

--
-- Name: db_meta; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.db_meta ENABLE ROW LEVEL SECURITY;

--
-- Name: db_meta db_meta_read; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY db_meta_read ON eos.db_meta FOR SELECT TO authenticated USING (true);

--
-- Name: devices; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.devices ENABLE ROW LEVEL SECURITY;

--
-- Name: devices devices_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY devices_select_own ON eos.devices FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: knowledge_entry_tags entry_tags_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY entry_tags_select_own ON eos.knowledge_entry_tags FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: learning_events events_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY events_select_own ON eos.learning_events FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: exam_results; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.exam_results ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_session_instances instances_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY instances_select_own ON eos.learning_session_instances FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: learning_time_intervals intervals_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY intervals_select_own ON eos.learning_time_intervals FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: knowledge_entries; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.knowledge_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: knowledge_entry_tags; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.knowledge_entry_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: knowledge_review_log; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.knowledge_review_log ENABLE ROW LEVEL SECURITY;

--
-- Name: knowledge_review_log knowledge_review_log_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY knowledge_review_log_select_own ON eos.knowledge_review_log FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: knowledge_entries knowledge_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY knowledge_select_own ON eos.knowledge_entries FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: knowledge_tags; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.knowledge_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_events; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.learning_events ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_notes; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.learning_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_session_instances; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.learning_session_instances ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_sessions; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.learning_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_time_intervals; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.learning_time_intervals ENABLE ROW LEVEL SECURITY;

--
-- Name: learning_notes notes_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY notes_select_own ON eos.learning_notes FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: privacy_requests; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.privacy_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: privacy_requests privacy_requests_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY privacy_requests_select_own ON eos.privacy_requests FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: profiles; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY profiles_select_own ON eos.profiles FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: profiles profiles_update_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY profiles_update_own ON eos.profiles FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: sync_receipts receipts_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY receipts_select_own ON eos.sync_receipts FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: exam_results results_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY results_select_own ON eos.exam_results FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: review_items; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.review_items ENABLE ROW LEVEL SECURITY;

--
-- Name: review_items review_items_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY review_items_select_own ON eos.review_items FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: learning_sessions sessions_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY sessions_select_own ON eos.learning_sessions FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: sync_batches; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.sync_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: sync_receipts; Type: ROW SECURITY; Schema: eos; Owner: -
--

ALTER TABLE eos.sync_receipts ENABLE ROW LEVEL SECURITY;

--
-- Name: knowledge_tags tags_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY tags_select_own ON eos.knowledge_tags FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- Name: data_tombstones tombstones_select_own; Type: POLICY; Schema: eos; Owner: -
--

CREATE POLICY tombstones_select_own ON eos.data_tombstones FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

--
-- PostgreSQL database dump complete
--

