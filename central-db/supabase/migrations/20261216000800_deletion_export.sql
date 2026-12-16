-- =====================================================================================================
-- Migration 0800: xoá dữ liệu theo yêu cầu người dùng, bia mộ, thế hệ dữ liệu, xuất dữ liệu cá nhân, dọn biên nhận
-- KHÔNG có API xoá công khai. Đây là nguyên hàm DB để Phase 5 gọi sau khi xác thực.
-- Quyền riêng tư được ưu tiên hơn tính bất biến của event: xoá theo yêu cầu XOÁ THẬT các dòng (kể cả event).
-- Xoá dữ liệu cục bộ trên extension KHÔNG gọi các hàm này (không tự động xoá dữ liệu máy chủ) — xem CONSENT_MODEL.md.
-- Roll-forward only.
-- =====================================================================================================

-- Xoá bản ghi được chọn + ghi bia mộ để retry/thiết bị cũ không tái tạo.
--   session     : xoá phiên (instances/intervals theo FK) + MỌI event của phiên; bia mộ phiên chặn event muộn của phiên đó
--   event       : xoá một event
--   result      : xoá kết quả theo resultId STUDY4
--   note / review_item / knowledge : xoá theo khoá client (thẻ của kiến thức xoá theo FK)
create function eos.delete_my_records(p_entity_type text, p_keys text[]) returns jsonb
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

-- Xoá TOÀN BỘ dữ liệu học tập trên máy chủ (giữ tài khoản, hồ sơ, thiết bị, sổ đồng ý).
-- Tăng data_generation: mọi thiết bị có thế hệ cũ bị chặn đồng bộ (resync_required) cho tới khi xác nhận — hàng đợi cũ
-- không thể tái tạo dữ liệu vừa xoá. Không cần bia mộ từng dòng.
create function eos.delete_all_my_learning_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid; counts jsonb := '{}'; c int; gen int;
begin
  if p_confirm is distinct from 'DELETE_ALL_MY_LEARNING_DATA' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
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

-- Thiết bị xác nhận đã biết việc xoá toàn bộ (Phase 5: client phải loại bỏ/đánh dấu cục bộ hàng đợi cũ TRƯỚC khi gọi).
create function eos.acknowledge_data_generation(p_device_id uuid) returns integer
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); gen int;
begin
  perform eos.assert_active_device(uid, p_device_id);
  select data_generation into gen from eos.profiles where user_id = uid;
  update eos.devices set data_generation = gen, last_seen_at = now() where user_id = uid and device_id = p_device_id;
  return gen;
end $$;

-- Xoá tài khoản ở tầng dữ liệu ENGLISH OS: xoá hồ sơ → FK cascade xoá mọi dữ liệu eos của người dùng.
-- Bản ghi privacy_requests được giữ ở dạng ẩn danh (user_id → NULL). Việc xoá danh tính trong auth.users thuộc về backend
-- Phase 5 (Supabase Auth Admin API, bằng khoá service-role CHỈ ở máy chủ); xoá auth.users cũng cascade xoá hồ sơ.
create function eos.delete_my_account_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid;
begin
  if p_confirm is distinct from 'DELETE_MY_ACCOUNT' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  insert into eos.privacy_requests (user_id, request_type, status, completed_at, affected)
  values (uid, 'delete_account', 'completed', now(), jsonb_build_object('scope', 'eos_all'))
  returning request_id into req;
  delete from eos.profiles where user_id = uid;
  return jsonb_build_object('requestId', req, 'deleted', true, 'authIdentityRemoved', false);
end $$;

-- Xuất toàn bộ dữ liệu của CHÍNH người dùng (quyền truy cập dữ liệu). Không gồm dữ liệu của người khác, không gồm bí mật.
create function eos.export_my_data() returns jsonb
language plpgsql security definer set search_path = ''
as $$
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
    'tombstones', coalesce((select jsonb_agg(to_jsonb(t) order by t.deleted_at) from eos.data_tombstones t where t.user_id = uid), '[]'),
    'privacyRequests', coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at) from eos.privacy_requests q where q.user_id = uid), '[]')
  ) into out;
  return out;
end $$;

-- Dọn biên nhận lô hết hạn (giữ có giới hạn). Chỉ backend tin cậy (service_role) — ví dụ chạy định kỳ ở Phase 5.
create function eos.purge_expired_sync_batches(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = ''
as $$
declare c int;
begin
  delete from eos.sync_batches where expires_at < p_now;
  get diagnostics c = row_count;
  return c;
end $$;

-- ---------------------------------------------------------------------------------------------- grants
revoke all on function eos.delete_my_records(text, text[]), eos.delete_all_my_learning_data(text),
  eos.acknowledge_data_generation(uuid), eos.delete_my_account_data(text), eos.export_my_data(),
  eos.purge_expired_sync_batches(timestamptz) from public, anon;
grant execute on function eos.delete_my_records(text, text[]), eos.delete_all_my_learning_data(text),
  eos.acknowledge_data_generation(uuid), eos.delete_my_account_data(text), eos.export_my_data() to authenticated;
revoke all on function eos.purge_expired_sync_batches(timestamptz) from authenticated;
grant execute on function eos.purge_expired_sync_batches(timestamptz) to service_role;
