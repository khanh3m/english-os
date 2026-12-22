-- 0017 · Phase 6C Final Remediation (chỉ local; đề xuất gói G1 = 0011 … 0017). Không sửa 0001–0016.
-- G1-FINAL-F01 (Antigravity, probe DEEP-04): deadlock 40P01 giữa các lô nạp của NHIỀU THIẾT BỊ cùng người dùng. 0016 chỉ bảo đảm không
-- chu trình cho xoá ↔ nạp; ghi chú "không chu trình" ở đầu 0016 KHÔNG đúng cho nạp ↔ nạp. Ba chu trình tái hiện được trên 0016
-- (30/30 vòng mỗi loại, central-db/tests/node/final_remediation.test.js):
--   a. nhật ký ↔ nhật ký: khoá '|review|<kid>' theo thứ tự đầu vào, xen change_counters → [K1..Kn] ↔ [Kn..K1];
--   b. nhật ký ↔ bản chụp kiến thức: change_counters rồi FOR KEY SHARE dòng mục (khoá ngoại) ↔ FOR UPDATE dòng mục rồi change_counters;
--   c. event ↔ event: hai thiết bị gửi cùng eventId theo thứ tự ngược → chờ nhau ở unique (user_id, event_id).
-- Sắp xếp knowledgeId chỉ đóng (a). Sửa cả ba bằng khoá theo LOẠI, đúng cách 0012 đã làm cho bản chụp:
--   ingest_review_log  → 'eos:knowledge_cap:<uid>'  (chung với bản chụp kiến thức vì cùng khoá các dòng knowledge_entries);
--   ingest_event_batch → 'eos:snapshot:event:<uid>' (chung với delete_my_records('event')).
-- Thứ tự khoá toàn cục (mọi hàm nạp/xoá lấy theo thứ tự tăng dần):
--   eos:knowledge_cap < eos:snapshot:note < :result < :review_item < :session < :event < eos:user_data (nạp: chia sẻ; xoá: độc quyền)
--   < dòng devices < dòng thực thể / unique / khoá chi tiết ↔ change_counters. Hai giao dịch cùng loại không chạy song song; hai giao
--   dịch khác loại không dùng chung dòng thực thể nào, chỉ gặp nhau ở change_counters (một dòng, giữ tới commit) → không chu trình.
-- Đánh đổi: lô cùng loại của các thiết bị CÙNG người dùng chờ nhau (vốn đã vậy với bản chụp từ 0012, và với nhật ký từ dòng đầu tiên
-- vì change_counters). Người dùng khác nhau không ảnh hưởng nhau.
-- Thân hai hàm giữ nguyên bản 0011 / 0007, chỉ thêm một câu lệnh khoá. Cùng chữ ký, chủ sở hữu, quyền, search_path rỗng.
-- Không đổi: bảng, cột, RLS, grant, SRS v2 (srs_algorithm_version 2), quy tắc xoá Q1, hợp đồng client.

create or replace function eos.ingest_review_log(p_device_id uuid, p_batch_id uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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

create or replace function eos.ingest_event_batch(p_device_id uuid, p_batch_id uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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

update eos.db_meta set value = '0.3.6', updated_at = now() where key = 'db_version';
