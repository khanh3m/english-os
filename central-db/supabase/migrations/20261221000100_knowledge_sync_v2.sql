-- ENGLISH OS Central Database v0.3.2 — Migration 0013 (Phase 6B WP4, Track B): đồng bộ Knowledge 1.3 + nhật ký ôn giữa các thiết bị.
-- Migration TIẾN: không sửa 0001–0012 (0011/0012 giữ nguyên checksum đang được nghiệm thu). Không thêm/bớt bảng hay cột; không đổi
-- dữ liệu đã có. Chỉ thêm hàm mới (đọc / xoá theo bộ lọc) cho eos-api 0.2.0 và nâng db_version. An toàn với backend 0.1 và client 0.3.1:
-- không hàm cũ nào đổi chữ ký hay hành vi (ma trận tương thích C2/C6 giữ nguyên).
-- CHỈ áp local/DB test. Áp lên dev cần PO duyệt (G1 hiện = 0011 + 0012; gộp 0013 vào G1 là quyết định riêng).
--
-- Nội dung:
--   1. eos.pull_review_log(after, limit): kéo tăng dần nhật ký ôn theo change_seq (cột + trigger đã có từ 0011) → hai thiết bị hội tụ SRS.
--   2. eos.list_my_knowledge(after, limit): kho kiến thức hình dạng 1.3 kèm normalizedKey/senseKey cho trang web chỉ đọc (WP1 T5).
--   3. eos.delete_my_knowledge_by_filter(types, from, to, confirm): xoá kiến thức theo nhóm loại và/hoặc khoảng ngày tạo (PRD R11,
--      Acceptance K10) — một giao dịch, bia mộ cho từng mục (thiết bị khác không hồi sinh), nhật ký ôn + thẻ xoá theo FK cascade.

update eos.db_meta set value = '0.3.2', updated_at = now() where key = 'db_version';

-- ---------------------------------------------------------------------------------------------- 1. kéo nhật ký ôn
create function eos.pull_review_log(p_after bigint, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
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
comment on function eos.pull_review_log(bigint, integer) is
  'WP4: nhật ký ôn của CHÍNH người dùng theo change_seq (tăng dần, phân trang 1..500). Không chứa nội dung câu hỏi/đáp án.';
revoke all on function eos.pull_review_log(bigint, integer) from public, anon;
grant execute on function eos.pull_review_log(bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------- 2. kho kiến thức cho web (chỉ đọc)
create function eos.list_my_knowledge(p_after bigint, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); p jsonb;
begin
  p := eos.pull_entities('knowledge', p_after, p_limit, '1.3.0');
  return jsonb_set(p, '{items}', coalesce((
    select jsonb_agg(i || jsonb_build_object('record', (i -> 'record') || jsonb_build_object('normalizedKey', k.normalized_key)) order by o)
    from jsonb_array_elements(p -> 'items') with ordinality as a(i, o)
    join eos.knowledge_entries k on k.user_id = uid and k.knowledge_id = (i ->> 'key')::uuid), '[]'::jsonb));
end $$;
comment on function eos.list_my_knowledge(bigint, integer) is
  'WP4 (T5): kho kiến thức hình dạng 1.3 + normalizedKey (dẫn xuất) cho trang web CHỈ ĐỌC. Không dùng cho đồng bộ ghi.';
revoke all on function eos.list_my_knowledge(bigint, integer) from public, anon;
grant execute on function eos.list_my_knowledge(bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------- 3. xoá theo bộ lọc
create function eos.delete_my_knowledge_by_filter(p_types text[], p_from timestamptz, p_to timestamptz, p_confirm text) returns jsonb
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
comment on function eos.delete_my_knowledge_by_filter(text[], timestamptz, timestamptz, text) is
  'WP4 (R11/K10): xoá kiến thức của CHÍNH người dùng theo loại và/hoặc khoảng ngày tạo [from, to). Bia mộ từng mục. Không xoá dữ liệu cục bộ.';
revoke all on function eos.delete_my_knowledge_by_filter(text[], timestamptz, timestamptz, text) from public, anon;
grant execute on function eos.delete_my_knowledge_by_filter(text[], timestamptz, timestamptz, text) to authenticated;
