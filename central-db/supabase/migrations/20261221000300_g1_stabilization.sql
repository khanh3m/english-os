-- ENGLISH OS Central Database v0.3.4 — Migration 0015 (G1 Stabilization, sau kiểm toán độc lập G1 của Antigravity tại 944fec8).
-- Migration TIẾN: không sửa 0001–0014 (giữ nguyên checksum đã ghim). Không thêm/bớt bảng, cột, hàm hay quyền; chỉ thay THÂN hàm
-- (create or replace, CÙNG chữ ký → giữ owner/grant). Không đổi, không xoá dữ liệu đã có. CHỈ áp local/DB test.
-- Áp lên dev thuộc gói G1 đề xuất = 0011 + 0012 + 0013 + 0014 + 0015, cần PO duyệt thực thi riêng (docs/phase6/WP1_G1_MIGRATION_PLAN.md).
--
-- Nội dung:
--   1. G1-F-01 (HIGH) — "split-brain" khi xoá chạy đồng thời với nạp lô: dòng sống + bia mộ cùng tồn tại (dữ liệu đã xoá hồi sinh).
--      Gốc: apply_snapshot kiểm bia mộ TRƯỚC khi khoá dòng; hàm xoá không lấy khoá nào chung với hàm nạp → lô đang chờ khoá dòng
--      tiếp tục INSERT sau khi lệnh xoá commit; xoá theo bộ lọc không thấy dòng do lô chưa commit chèn.
--      Sửa: khoá advisory DỮ LIỆU NGƯỜI DÙNG 'eos:user_data:<uid>' —
--        * mọi lô nạp (begin_sync_batch — dùng chung cho sự kiện, ảnh chụp thực thể, nhật ký ôn) lấy khoá CHIA SẺ → các lô vẫn chạy song song;
--        * mọi hàm xoá (delete_my_records, delete_my_knowledge_by_filter, delete_all_my_learning_data, delete_my_account_data) lấy khoá
--          ĐỘC QUYỀN ngay đầu → xoá và nạp của cùng người dùng được tuần tự hoá hoàn toàn theo một trong hai thứ tự:
--            nạp commit trước → lệnh xoá (câu lệnh sau khi có khoá thấy dữ liệu mới) xoá luôn và ghi bia mộ;
--            xoá commit trước → lô nạp (câu lệnh sau khi có khoá thấy bia mộ / thế hệ mới) bị từ chối deleted_on_server / resync_required.
--        * phòng thủ nhiều lớp: apply_snapshot kiểm lại bia mộ SAU khi khoá dòng, ngay trước INSERT.
--      Thứ tự khoá (không chu trình): [khoá loại lô 'eos:knowledge_cap:' / 'eos:snapshot:'] → user_data (S) → dòng thiết bị → dòng thực thể
--      → khoá chặn trùng nhật ký ôn. Hàm xoá chỉ lấy user_data (X) rồi khoá dòng; không bao giờ lấy khoá loại lô. Hàm nạp không bao giờ
--      lấy user_data (X). → không có chu trình chờ giữa xoá và nạp.
--      Bắt buộc READ COMMITTED (mặc định của Supabase/Postgres và của backend): ở REPEATABLE READ/SERIALIZABLE ảnh chụp không được làm
--      mới sau khi chờ khoá → bảo đảm trên không còn đúng → từ chối rõ ràng 'eos:isolation_unsupported' (0A000) thay vì âm thầm sai.
--   2. G1-F-02 (MEDIUM) — người dùng hợp lệ chưa có eos.profiles gọi hàm xoá → 23503 (privacy_requests_user_id_fkey) → HTTP 500.
--      Sửa: ba hàm xoá gọi eos.ensure_profile(uid) (như register_device/record_consent) trước khi ghi sổ yêu cầu. KHÔNG nới RLS, KHÔNG
--      bỏ khoá ngoại. Bia mộ của người dùng chưa có hồ sơ vẫn được ghi (chặn bản gửi muộn).
--   3. G1-F-03 (LOW) — srs_replay(jsonb) gọi trực tiếp với mảng có reviewId trùng: đếm/áp nhiều lần (applied 11 thay vì 8).
--      Sửa: khử trùng theo reviewId như ReviewLog.merge (JS): trùng y hệt nội dung → áp MỘT lần (effectiveAt/clockSkew lấy từ lần
--      xuất hiện đầu tiên có effectiveAt là số); cùng reviewId KHÁC nội dung → lỗi 'eos:review_conflict' (22023) — KHÔNG âm thầm chọn một.
--      Nội dung = các khoá CONTENT_KEYS của JS (reviewId, knowledgeId, kind, grade, status, reviewedAt, installId, clientSeq, testData).
--      Phần còn lại của thuật toán v2 (0014) giữ nguyên từng dòng.
--   4. WP12-F01 (LOW) — result_summary_bounds_error: attemptedCount > totalQuestions → 'summary_counts_exceed_total'.
--      An toàn với extension: attemptedCount luôn = correctCount + wrongCount (resultParser + nhập tay) ≤ totalQuestions.
--      CHECK của bảng không đổi (khôi phục bản sao lưu cũ không hỏng); view phân tích tự lọc phòng thủ dòng cũ ngoài miền.

update eos.db_meta set value = '0.3.4', updated_at = now() where key = 'db_version';

-- ---------------------------------------------------------------------------------------------- 1a. lô nạp: khoá chia sẻ (G1-F-01)
-- Cùng chữ ký/quyền với 0700. Thêm: kiểm mức cô lập + khoá chia sẻ 'eos:user_data:' ở câu lệnh ĐẦU TIÊN; mọi kiểm tra sau đó
-- (thiết bị, đồng ý, thế hệ dữ liệu, bia mộ trong apply_snapshot / ingest_review_log) là câu lệnh mới → thấy dữ liệu đã commit.
create or replace function eos.begin_sync_batch(p_user_id uuid, p_device_id uuid, p_batch_id uuid, p_kind text, p_items jsonb,
                                     p_consent text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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
revoke all on function eos.begin_sync_batch(uuid, uuid, uuid, text, jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------- 1b. apply_snapshot: kiểm lại bia mộ
-- Cùng chữ ký/quyền với 0012. Thay đổi DUY NHẤT: khi không có dòng hiện hành (cur is null), kiểm lại bia mộ ngay trước INSERT
-- (sau khi đã khoá dòng) — lớp phòng thủ thứ hai bên cạnh khoá user_data.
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
    -- G1-F-01: kiểm lại SAU khi khoá — một lệnh xoá có thể đã commit trong lúc chờ (dòng biến mất, bia mộ xuất hiện).
    if exists (select 1 from eos.data_tombstones x where x.user_id = p_user_id and x.entity_type = p_type and x.entity_key = p_row ->> '_key') then
      outcome := 'rejected'; reason := 'deleted_on_server'; return;
    end if;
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

-- ---------------------------------------------------------------------------------------------- 1c+2. hàm xoá: khoá độc quyền + hồ sơ
-- Cùng chữ ký/quyền với 0800. Thêm (trước mọi đọc/ghi dữ liệu): kiểm mức cô lập, khoá ĐỘC QUYỀN user_data, ensure_profile (G1-F-02).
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
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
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
end $$;

create or replace function eos.delete_all_my_learning_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid; counts jsonb := '{}'; c int; gen int;
begin
  if p_confirm is distinct from 'DELETE_ALL_MY_LEARNING_DATA' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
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
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
  end if;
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

-- Cùng chữ ký/quyền với 0012. Thêm khoá độc quyền user_data (xoá tài khoản tuần tự với lô nạp đang chạy). Không gọi ensure_profile:
-- hàm đã xử lý sạch trường hợp hồ sơ không còn (chạy lại sau khi bước 2 thất bại — IDA-05-001).
create or replace function eos.delete_my_account_data(p_confirm text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); req uuid; had_profile boolean;
begin
  if p_confirm is distinct from 'DELETE_MY_ACCOUNT' then
    raise exception 'eos:confirmation_required' using errcode = '22023';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'eos:isolation_unsupported' using errcode = '0A000';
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

-- ---------------------------------------------------------------------------------------------- 3. srs_replay: khử trùng reviewId (G1-F-03)
-- Cùng chữ ký/quyền với 0014. Thêm bước khử trùng ĐẦU hàm; vòng lặp thuật toán v2 giữ nguyên từng dòng, chạy trên mảng đã khử trùng.
create or replace function eos.srs_replay(p_entries jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb; iv int := 0; ease int := 250; lapses int := 0; streak int := 0; cnt int := 0; status_set text; last_grade text;
  last_id text; last_at bigint; due bigint; at bigint; ls text; lvl int; entries jsonb;
  max_iv constant int := 3650;          -- = KnowledgeLimits.maxIntervalDays (JS) = db_meta srs_max_interval_days (F-02)
  early_ms constant bigint := 86400000; -- = ReviewLog.EARLY_THRESHOLD_MS (ADR-0007)
begin
  -- G1-F-03: khoá nhận dạng = reviewId (mục thiếu reviewId giữ nguyên từng mục); nội dung = CONTENT_KEYS của ReviewLog (JS),
  -- testData chuẩn hoá như !!testData. Cùng khoá, khác nội dung → lỗi (không âm thầm chọn một bản).
  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) with ordinality as s(x, o)
    group by coalesce(x ->> 'reviewId', '#' || o::text)
    having count(distinct jsonb_build_object(
      'reviewId', x -> 'reviewId', 'knowledgeId', x -> 'knowledgeId', 'kind', x -> 'kind', 'grade', x -> 'grade',
      'status', x -> 'status', 'reviewedAt', x -> 'reviewedAt', 'installId', x -> 'installId', 'clientSeq', x -> 'clientSeq',
      'testData', not (x -> 'testData' is null or x -> 'testData' in ('false'::jsonb, 'null'::jsonb, '0'::jsonb, '""'::jsonb)))) > 1
  ) then
    raise exception 'eos:review_conflict' using errcode = '22023';
  end if;
  -- Trùng y hệt → giữ lần xuất hiện đầu; nếu lần đầu thiếu effectiveAt dạng số mà một lần sau có → lấy effectiveAt + clockSkew
  -- của lần sớm nhất có (= ReviewLog.merge).
  select coalesce(jsonb_agg(m.v order by m.o), '[]'::jsonb) into entries
  from (
    select distinct on (k.rk) k.o,
           case when jsonb_typeof(k.x -> 'effectiveAt') = 'number' then k.x
                else k.x || coalesce((select jsonb_build_object('effectiveAt', y.x -> 'effectiveAt', 'clockSkew', y.x -> 'clockSkew')
                                      from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) with ordinality as y(x, o)
                                      where coalesce(y.x ->> 'reviewId', '#' || y.o::text) = k.rk
                                        and jsonb_typeof(y.x -> 'effectiveAt') = 'number'
                                      order by y.o limit 1), '{}'::jsonb) end as v
    from (select s.x, s.o, coalesce(s.x ->> 'reviewId', '#' || s.o::text) as rk
          from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) with ordinality as s(x, o)) k
    order by k.rk, k.o
  ) m;

  for e in
    select x from jsonb_array_elements(entries) as t(x)
    order by coalesce((x ->> 'effectiveAt')::numeric, (x ->> 'reviewedAt')::numeric), (x ->> 'installId') collate "C",
             (x ->> 'clientSeq')::bigint, (x ->> 'reviewId') collate "C"
  loop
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
    'applied', jsonb_array_length(entries));
end $$;
comment on function eos.srs_replay(jsonb) is
  'Phát lại SRS thuần (số nguyên) — thuật toán v2 (ADR-0007, migration 0014); khử trùng reviewId, reviewId xung đột → eos:review_conflict (0015). = ReviewLog.replay JS.';

-- ---------------------------------------------------------------------------------------------- 4. miền kết quả (WP12-F01)
-- Cùng chữ ký/quyền với 0012. Thêm: attemptedCount > totalQuestions → summary_counts_exceed_total.
create or replace function eos.result_summary_bounds_error(p jsonb) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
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
