-- 0015 · G1 local. Preserve signatures, owners, ACLs and empty search paths.
-- Match 0012 ingest lock keys BEFORE touching profile, rows or tombstones.
-- Delete-all acquires the same locks in a fixed order.
create or replace function eos.delete_my_records(p_entity_type text, p_keys text[]) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user(); req uuid; k text; n_main int := 0; n_events int := 0; c int;
begin
  if p_entity_type not in ('session', 'event', 'result', 'note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_keys is null or cardinality(p_keys) = 0 or cardinality(p_keys) > 500 then
    raise exception 'eos:invalid_keys' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(case when p_entity_type = 'knowledge' then 'eos:knowledge_cap:' else 'eos:snapshot:' || p_entity_type || ':' end || uid::text, 0));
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
end $$;

create or replace function eos.delete_my_knowledge_by_filter(p_types text[], p_from timestamptz, p_to timestamptz, p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user(); req uuid; n int; t text; types text[] := coalesce(p_types, '{}');
begin
  if p_confirm is distinct from 'DELETE_KNOWLEDGE_SELECTION' then raise exception 'eos:confirmation_required' using errcode = '22023'; end if;
  if cardinality(types) > 10 then raise exception 'eos:invalid_types' using errcode = '22023'; end if;
  foreach t in array types loop
    if t is null or not (t = any (eos.knowledge_types())) then raise exception 'eos:invalid_types' using errcode = '22023'; end if;
  end loop;
  -- Bắt buộc có ít nhất một điều kiện: "xoá toàn bộ" đã có hàm riêng (delete_all_my_learning_data) với xác nhận riêng.
  if cardinality(types) = 0 and p_from is null and p_to is null then raise exception 'eos:filter_required' using errcode = '22023'; end if;
  if p_from is not null and p_to is not null and p_from >= p_to then raise exception 'eos:invalid_range' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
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

create or replace function eos.delete_all_my_learning_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid; counts jsonb := '{}'; c int; gen int;
begin
  if p_confirm is distinct from 'DELETE_ALL_MY_LEARNING_DATA' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:note:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:result:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:review_item:' || uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('eos:snapshot:session:' || uid::text, 0));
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

create or replace function eos.srs_replay(p_entries jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  applied_count int := 0; e jsonb; iv int := 0; ease int := 250; lapses int := 0; streak int := 0; cnt int := 0; status_set text; last_grade text;
  last_id text; last_at bigint; due bigint; at bigint; ls text; lvl int;
  max_iv constant int := 3650;          -- = KnowledgeLimits.maxIntervalDays (JS) = db_meta srs_max_interval_days (F-02)
  early_ms constant bigint := 86400000; -- = ReviewLog.EARLY_THRESHOLD_MS (ADR-0007)
begin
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

update eos.db_meta set value = '0.3.4', updated_at = now() where key = 'db_version';
