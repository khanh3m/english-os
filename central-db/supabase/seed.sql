-- ENGLISH OS Central Database v0.1.0 — seed CHỈ cho phát triển cục bộ.
-- • 100% dữ liệu tổng hợp: một người dùng giả, không email, không dữ liệu STUDY4 thật, testId 900001 không có thật.
-- • Đồng ý trong seed thuộc về NGƯỜI DÙNG GIẢ với policy_version 'synthetic-seed' — không bao giờ cấp đồng ý cho người dùng thật.
-- • Tự từ chối nếu database đã có hồ sơ khác (không seed vào database có dữ liệu thật).
-- • Chạy lại được: nếu người dùng giả đã tồn tại thì không làm gì.
-- Dùng: `supabase db reset` (config.jsonc → db.seed) hoặc psql -f supabase/seed.sql vào database eos_* cục bộ.
begin;

do $seed$
declare
  v_uid constant uuid := '00000000-0000-4000-8000-00000000e05d';
  v_dev uuid;
  v_s1  constant uuid := '00000000-0000-4000-8000-0000000051a1';
  v_r   jsonb;
begin
  if exists (select 1 from eos.profiles where user_id <> v_uid) then
    raise exception 'seed: database đã có hồ sơ người dùng khác — từ chối seed (chỉ seed database phát triển trống).';
  end if;
  if exists (select 1 from eos.profiles where user_id = v_uid) then
    raise notice 'seed: người dùng tổng hợp đã tồn tại — bỏ qua.';
    return;
  end if;

  insert into auth.users (id, aud, role) values (v_uid, 'authenticated', 'authenticated') on conflict (id) do nothing;

  -- Mô phỏng JWT của người dùng giả (giống cơ chế PostgREST) để mọi ghi đi qua API của eos.
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  perform eos.upsert_my_profile('Người học tổng hợp', 'Asia/Ho_Chi_Minh', 'vi');
  v_dev := eos.register_device('Thiết bị tổng hợp (seed)', '0.2.0', '1.2.0');
  perform eos.record_consent('remote_sync_activity', true, 'synthetic-seed');

  v_r := eos.ingest_event_batch(v_dev, '00000000-0000-4000-8000-00000000ba01', jsonb_build_array(
    jsonb_build_object(
      'eventId', '00000000-0000-4000-8000-0000000e0001', 'idempotencyKey', '00000000-0000-4000-8000-0000000e0001',
      'sessionId', v_s1, 'sequence', 1, 'globalSeq', 1, 'localSeq', 1, 'schemaVersion', '1.2.0',
      'selectorVersion', 's4-default-2026.12.16.2', 'eventType', 'SESSION_STARTED',
      'timestamp', '2026-12-16T02:00:00.000Z', 'ts', 1797386400000, 'testId', '900001', 'resultId', null,
      'pageType', 'EXAM_PRACTICE', 'instanceId', '00000000-0000-4000-8000-00000000a001', 'source', 'content',
      'payload', '{}'::jsonb, 'testData', false, 'syncStatus', 'pending', 'syncAttempts', 0, 'nextAttemptAt', null,
      'lastSyncError', null, 'syncedAt', null, 'createdAt', 1797386400000),
    jsonb_build_object(
      'eventId', '00000000-0000-4000-8000-0000000e0002', 'idempotencyKey', '00000000-0000-4000-8000-0000000e0002',
      'sessionId', v_s1, 'sequence', 2, 'globalSeq', 2, 'localSeq', 2, 'schemaVersion', '1.2.0',
      'selectorVersion', 's4-default-2026.12.16.2', 'eventType', 'QUESTION_ANSWERED',
      'timestamp', '2026-12-16T02:01:00.000Z', 'ts', 1797386460000, 'testId', '900001', 'resultId', null,
      'pageType', 'EXAM_PRACTICE', 'instanceId', '00000000-0000-4000-8000-00000000a001', 'source', 'content',
      'payload', jsonb_build_object('qid', '310880', 'answeredCount', 1), 'testData', false, 'syncStatus', 'pending',
      'syncAttempts', 0, 'nextAttemptAt', null, 'lastSyncError', null, 'syncedAt', null, 'createdAt', 1797386460000)
  ));
  if jsonb_array_length(v_r -> 'rejected') > 0 then
    raise exception 'seed: event tổng hợp bị từ chối: %', v_r -> 'rejected';
  end if;

  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'seed: đã tạo người dùng tổng hợp %, thiết bị %, % event.', v_uid, v_dev, v_r -> 'counts' ->> 'accepted';
end
$seed$;

commit;
