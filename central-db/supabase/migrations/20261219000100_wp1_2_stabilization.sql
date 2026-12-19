-- ENGLISH OS Central Database v0.3.1 — Migration 0012 (Phase 6B WP1.2): ổn định nền tảng sau kiểm toán độc lập (IDA Wave 1–2).
-- Migration TIẾN: không sửa 0001–0011 (0011 giữ nguyên checksum WP1.1 đang được nghiệm thu). Không thêm/bớt bảng hay cột;
-- chỉ thay (create or replace) hàm/view với CÙNG chữ ký / CÙNG danh sách cột và thêm hàm thuần mới. Không đổi dữ liệu đã có.
-- Áp sau 0011 trong G1 (xem docs/phase6/WP1_G1_MIGRATION_PLAN.md). Dừng giữa 0011 và 0012 là trạng thái hợp lệ (0012 chỉ siết thêm).
--
-- Nội dung:
--   1. CODEX-QA-03: eos.try_timestamptz thống nhất với DATE_TIME của extension — bắt buộc có giây và múi giờ, chấp nhận t/z thường.
--   2. IDA-04-004: eos.result_summary_bounds_error — số đếm ≥ 0, đúng/sai/bỏ trống ≤ tổng, tỷ lệ trong [0, 100]. Chỉ áp cho dữ
--      liệu NHẬN MỚI (CHECK của bảng giữ nguyên → khôi phục bản sao lưu cũ không hỏng); view lọc phòng thủ dòng cũ ngoài miền.
--   3. IDA-04-001: tuần tự hoá các lô ảnh chụp của cùng người dùng + loại thực thể (khoá advisory, lấy TRƯỚC khoá thiết bị) →
--      hai thiết bị gửi cùng bản ghi mới không còn va chạm khoá chính (trước: 23505 → rejected, retryable=false).
--   4. IDA-04-002: apply_snapshot so sánh cả dữ liệu con (thẻ kiến thức; instance + khoảng thời gian của phiên) — thay đổi chỉ
--      ở dữ liệu con không còn bị báo "unchanged" rồi mất im lặng.
--   5. IDA-04-003: register_device khoá dòng hồ sơ trước khi đếm → không vượt 20 thiết bị khi đăng ký đồng thời.
--      (Nửa giới hạn 20 000 mục kiến thức đã sửa ở WP1.1 F-06.)
--   6. IDA-04-005: view phân tích loại kết quả / mục ôn thuộc PHIÊN thử nghiệm; v_knowledge_duplicates bỏ testData và phân biệt
--      sense_key (từ đồng âm khác nghĩa không bị coi là trùng).
--   7. IDA-05-001 + IDA-04-006: delete_my_account_data chạy lại an toàn khi hồ sơ đã bị xoá (bước 2 — xoá danh tính Auth — luôn
--      chạy được khi thử lại) và xoá bộ đếm giới hạn tần suất của người dùng.

update eos.db_meta set value = '0.3.1', updated_at = now() where key = 'db_version';

-- ---------------------------------------------------------------------------------------------- 1. timestamp (CODEX-QA-03)
-- Trước: chỉ kiểm 'YYYY-MM-DDTHH:MM' rồi ép kiểu → nhận chuỗi thiếu giây / thiếu múi giờ (diễn giải theo TimeZone phiên!),
-- từ chối 't'/'z' thường mà extension (DATE_TIME) chấp nhận → event hợp lệ từ file nhập bị dead. Nay cùng một hợp đồng RFC 3339.
create or replace function eos.try_timestamptz(p text) returns timestamptz
language plpgsql stable parallel safe set search_path = ''
as $$
begin
  if p is null or char_length(p) > 40
     or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?([Zz]|[+-][0-9]{2}:[0-9]{2})$' then
    return null;
  end if;
  return upper(p)::timestamptz;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------------------------- 2. miền giá trị kết quả (IDA-04-004)
create function eos.result_summary_bounds_error(p jsonb) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare
  k text; v numeric; tot numeric; c numeric; w numeric; s numeric;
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
  if tot is not null and (coalesce(c, 0) > tot or coalesce(w, 0) > tot or coalesce(s, 0) > tot
                          or coalesce(c, 0) + coalesce(w, 0) + coalesce(s, 0) > tot) then
    return 'summary_counts_exceed_total';
  end if;
  return null;
end $$;
revoke all on function eos.result_summary_bounds_error(jsonb) from public, anon;
grant execute on function eos.result_summary_bounds_error(jsonb) to authenticated; -- hàm thuần, dùng trong view security_invoker

-- ---------------------------------------------------------------------------------------------- 4. dữ liệu con (IDA-04-002)
-- Dạng chuẩn để so sánh: thứ tự cố định, kiểu đã ép như khi ghi (replace_session_children / replace_knowledge_tags).
create function eos.knowledge_tags_canon(p_tags jsonb) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select coalesce(jsonb_agg(k order by first_pos), '[]'::jsonb)
  from (select lower(normalize(btrim(x), NFC)) as k, min(o) as first_pos
        from jsonb_array_elements_text(coalesce(p_tags, '[]'::jsonb)) with ordinality as t(x, o)
        group by 1) q
$$;
revoke all on function eos.knowledge_tags_canon(jsonb) from public, anon, authenticated;

create function eos.knowledge_tags_stored(p_user_id uuid, p_knowledge_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(t.label_key order by et.position), '[]'::jsonb)
  from eos.knowledge_entry_tags et join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
  where et.user_id = p_user_id and et.knowledge_id = p_knowledge_id
$$;
revoke all on function eos.knowledge_tags_stored(uuid, uuid) from public, anon, authenticated;

create function eos.session_children_canon(p_children jsonb) returns jsonb
language sql stable parallel safe set search_path = ''
as $$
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
revoke all on function eos.session_children_canon(jsonb) from public, anon, authenticated;

create function eos.session_children_stored(p_user_id uuid, p_session_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'instances', (select coalesce(jsonb_agg(jsonb_build_object('i', instance_id, 's', started_at, 'l', last_seen_at, 'e', ended_at,
        'ht', has_time, 'hi', has_intervals, 'ia', intervals_approximate, 'v', visible_ms, 'f', estimated_focused_ms) order by instance_id), '[]'::jsonb)
      from eos.learning_session_instances where user_id = p_user_id and session_id = p_session_id),
    'intervals', (select coalesce(jsonb_agg(jsonb_build_object('i', instance_id, 'k', interval_kind, 's', starts_at, 'e', ends_at)
        order by instance_id, interval_kind, starts_at), '[]'::jsonb)
      from eos.learning_time_intervals where user_id = p_user_id and session_id = p_session_id))
$$;
revoke all on function eos.session_children_stored(uuid, uuid) from public, anon, authenticated;

-- Cùng chữ ký và cùng quy tắc với 0700, thêm: "giống hệt" = cột vô hướng giống VÀ dữ liệu con giống.
--   cùng thiết bị, updatedAt BẰNG nhau, chỉ dữ liệu con khác → update (sửa trong cùng mili-giây / thẻ đổi mà updatedAt không đổi)
--   cùng thiết bị, updatedAt cũ hơn, hoặc bằng nhau nhưng cột vô hướng khác → stale_snapshot (như cũ)
-- Bản ghi không gửi _tags / _children (client cũ không có khoá này) → không so dữ liệu con (giữ hành vi cũ).
create or replace function eos.apply_snapshot(p_user_id uuid, p_device_id uuid, p_type text, p_row jsonb, p_base_revision int,
                                   out outcome text, out reason text, out current_revision int)
language plpgsql security definer set search_path = ''
as $$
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
end $$;
revoke all on function eos.apply_snapshot(uuid, uuid, text, jsonb, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------- 3. tuần tự hoá lô (IDA-04-001)
-- Cùng chữ ký với 0011. Thay đổi: (a) khoá advisory theo người dùng + loại thực thể cho MỌI loại (kiến thức giữ đúng khoá F-06
-- 'eos:knowledge_cap:' — tương thích, không đổi thứ tự khoá); (b) kiểm miền ResultSummary (IDA-04-004).
-- Thứ tự khoá cố định: advisory (lô) → dòng thiết bị (begin_sync_batch) → dòng thực thể (apply_snapshot) → khoá chặn trùng.
create or replace function eos.ingest_entity_snapshots(p_device_id uuid, p_batch_id uuid, p_entity_type text, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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

-- ---------------------------------------------------------------------------------------------- 5. giới hạn thiết bị (IDA-04-003)
create or replace function eos.register_device(p_label text, p_extension_version text, p_schema_version text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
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

-- ---------------------------------------------------------------------------------------------- 6. view phân tích (IDA-04-005)
-- Cùng danh sách cột (create or replace view). Thêm: loại bản ghi thuộc phiên test_data; loại summary ngoài miền (dòng cũ).
create or replace view eos.v_practice_accuracy with (security_invoker = true) as
with base as (
  select r.user_id, r.result_uid, r.external_result_id, r.test_id, r.origin, r.summary_status, r.first_seen_at,
         (r.summary ->> 'source') as summary_source,
         case when jsonb_typeof(r.summary -> 'correctCount') = 'number' then (r.summary ->> 'correctCount')::numeric end as correct,
         case when jsonb_typeof(r.summary -> 'wrongCount') = 'number' then (r.summary ->> 'wrongCount')::numeric end as wrong,
         case when jsonb_typeof(r.summary -> 'skippedCount') = 'number' then (r.summary ->> 'skippedCount')::numeric end as skipped,
         case when jsonb_typeof(r.summary -> 'totalQuestions') = 'number' then (r.summary ->> 'totalQuestions')::numeric end as total,
         case when jsonb_typeof(r.summary -> 'study4ReportedAccuracy') = 'number' then (r.summary ->> 'study4ReportedAccuracy')::numeric end as reported,
         r.summary -> 'fieldStatus' as field_status
  from eos.exam_results r
  where r.test_data = false and r.summary_status in ('collected', 'manual')
    and eos.result_summary_bounds_error(r.summary) is null
    and not exists (select 1 from eos.learning_sessions s
                    where s.user_id = r.user_id and s.session_id = r.session_id and s.test_data)
)
select b.*,
       case when b.correct is not null and b.wrong is not null and b.correct + b.wrong > 0
            then round(100 * b.correct / (b.correct + b.wrong), 2) end as attempted_accuracy,
       case when b.correct is not null and b.total is not null and b.total > 0
            then round(100 * b.correct / b.total, 2) end as overall_accuracy,
       b.reported as reported_accuracy
from base b;

create or replace view eos.v_review_activity_daily with (security_invoker = true) as
select ri.user_id, d.local_day,
       count(*) filter (where d.kind = 'created') as items_created,
       count(*) filter (where d.kind = 'done') as items_marked_done
from eos.review_items ri
join eos.profiles p on p.user_id = ri.user_id
cross join lateral (
  select 'created'::text as kind, (ri.client_created_at at time zone p.timezone)::date as local_day
  union all
  select 'done', (ri.client_updated_at at time zone p.timezone)::date where ri.status = 'done'
) d
where ri.test_data = false
  and not exists (select 1 from eos.learning_sessions s where s.user_id = ri.user_id and s.session_id = ri.session_id and s.test_data)
group by ri.user_id, d.local_day;

create or replace view eos.v_error_category_frequency with (security_invoker = true) as
select ri.user_id, ri.error_category, count(*) as items,
       round(100.0 * count(*) / sum(count(*)) over (partition by ri.user_id), 2) as share_pct
from eos.review_items ri
where ri.test_data = false and ri.error_category is not null
  and not exists (select 1 from eos.learning_sessions s where s.user_id = ri.user_id and s.session_id = ri.session_id and s.test_data)
group by ri.user_id, ri.error_category;

-- Thêm cột sense_key ở CUỐI (create or replace view chỉ cho phép thêm cột cuối). Từ đồng âm khác nghĩa không bị gộp.
create or replace view eos.v_knowledge_duplicates with (security_invoker = true) as
select user_id, type, title_key, count(*) as entries, array_agg(knowledge_id order by client_created_at) as knowledge_ids, sense_key
from eos.knowledge_entries
where title_key <> '' and test_data = false
group by user_id, type, title_key, sense_key
having count(*) > 1;

-- ---------------------------------------------------------------------------------------------- 7. xoá tài khoản (IDA-05-001, IDA-04-006)
-- Chạy lại được: nếu hồ sơ đã bị xoá ở lần trước (bước 2 — xoá danh tính Auth — thất bại), không chèn user_id (FK tới profiles)
-- mà ghi yêu cầu ẩn danh và trả alreadyDeleted = true để backend tiếp tục bước 2.
create or replace function eos.delete_my_account_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid; had_profile boolean;
begin
  if p_confirm is distinct from 'DELETE_MY_ACCOUNT' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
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
