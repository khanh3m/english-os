-- Nhóm A — Schema: bảng, khoá, ràng buộc, kiểu thời gian, JSONB có giới hạn, RLS bật, view security_invoker,
-- hàm SECURITY DEFINER có search_path an toàn, anon không có quyền.
begin;
\ir _helpers.psql
select plan(30);

select has_schema('eos', 'schema eos tồn tại');
select tables_are('eos', array['db_meta','profiles','devices','consent_records','learning_sessions','learning_session_instances',
  'learning_time_intervals','learning_events','exam_results','learning_notes','review_items','knowledge_entries','knowledge_tags',
  'knowledge_entry_tags','sync_batches','sync_receipts','data_tombstones','privacy_requests','change_counters','api_rate_counters',
  'knowledge_review_log'],
  'đúng 21 bảng như DATABASE_TABLE_CATALOG (18 của v0.1.0 + 2 của migration 0010 + 1 của migration 0011)');
select is((select value from eos.db_meta where key = 'db_version'), '0.3.4', 'db_version = 0.3.4 (0011 + 0012 WP1.2 + 0013 WP4 + 0014 SRS v2 + 0015 G1 Stabilization; độc lập với extension 0.4.0)');
select is((select value from eos.db_meta where key = 'client_schema_max_known'), '1.3.0', 'schema client tối đa đã biết = 1.3.0');

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'eos' and c.relkind = 'r' and not c.relrowsecurity), 0, 'RLS bật trên MỌI bảng eos');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'eos' and c.relkind = 'v' and not coalesce('security_invoker=true' = any (c.reloptions), false)), 0,
          'MỌI view eos dùng security_invoker = true');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'eos'::regnamespace and p.prosecdef
           and not coalesce('search_path=""' = any (p.proconfig), false)), 0,
          'MỌI hàm SECURITY DEFINER đặt search_path rỗng');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'eos'::regnamespace
           and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon không thực thi được hàm eos nào');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'eos' and grantee in ('anon', 'PUBLIC')), 0,
          'anon/PUBLIC không có quyền bảng nào trong eos');
select ok(not has_schema_privilege('anon', 'eos', 'usage'), 'anon không có USAGE trên schema eos');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'eos' and grantee = 'authenticated'
           and privilege_type in ('INSERT', 'DELETE', 'TRUNCATE')), 0, 'authenticated không có INSERT/DELETE/TRUNCATE trực tiếp');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'eos' and grantee = 'authenticated'
           and privilege_type = 'UPDATE'), 0, 'authenticated không có UPDATE cấp bảng (chỉ cột hồ sơ)');
select ok(has_column_privilege('authenticated', 'eos.profiles', 'timezone', 'UPDATE')
          and not has_column_privilege('authenticated', 'eos.profiles', 'data_generation', 'UPDATE')
          and not has_column_privilege('authenticated', 'eos.profiles', 'user_id', 'UPDATE'),
          'authenticated chỉ UPDATE được cột hồ sơ an toàn');

select is((select count(*)::int from information_schema.columns where table_schema = 'eos'
           and data_type = 'timestamp without time zone'), 0, 'không có cột timestamp không múi giờ (luôn timestamptz/UTC)');
select is((select count(*)::int from information_schema.columns c where c.table_schema = 'eos' and c.data_type = 'jsonb'
           and c.table_name in (select relname from pg_class where relkind = 'r' and relnamespace = 'eos'::regnamespace)
           and not exists (select 1 from pg_constraint k where k.conrelid = ('eos.' || c.table_name)::regclass and k.contype = 'c'
                           and pg_get_constraintdef(k.oid) like '%' || c.column_name || '%')), 0,
          'mọi cột JSONB đều có CHECK giới hạn/kiểm tra');

select col_is_pk('eos', 'learning_events', array['user_id', 'event_id'], 'event: khoá chính theo chủ sở hữu (user_id, event_id)');
select col_is_pk('eos', 'learning_sessions', array['user_id', 'session_id'], 'session: khoá chính (user_id, session_id)');
select col_is_pk('eos', 'knowledge_entries', array['user_id', 'knowledge_id'], 'knowledge: khoá chính (user_id, knowledge_id)');
select col_type_is('eos', 'learning_events', 'test_id', 'text', 'testId STUDY4 lưu dạng chuỗi');
select col_type_is('eos', 'exam_results', 'external_result_id', 'text', 'resultId STUDY4 lưu dạng chuỗi');
select hasnt_column('eos', 'profiles', 'email', 'hồ sơ không có email');
select hasnt_column('eos', 'learning_sessions', 'tab_ids', 'không lưu tabIds');
select hasnt_column('eos', 'learning_session_instances', 'tab_id', 'không lưu tabId của instance');
select hasnt_column('eos', 'devices', 'fingerprint', 'thiết bị không có fingerprint');
select has_index('eos', 'exam_results', 'exam_results_external_uq', 'một kết quả STUDY4 = một dòng / người dùng');
select has_index('eos', 'learning_sessions', 'learning_sessions_one_completed_exam_per_result', 'một kết quả ↔ tối đa một phiên làm bài hoàn thành');
select fk_ok('eos', 'learning_events', array['user_id', 'device_id'], 'eos', 'devices', array['user_id', 'device_id'], 'event gắn thiết bị CÙNG chủ sở hữu');
select fk_ok('eos', 'profiles', 'user_id', 'auth', 'users', 'id', 'hồ sơ gắn danh tính ENGLISH OS (auth.users)');
select throws_ok($$insert into eos.learning_events (user_id, event_id, idempotency_key, session_id, sequence, global_seq, schema_version,
    selector_version, event_type, client_ts, payload, content_hash, device_id)
  values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1, 1, '1.2.0', 's', 'PAGE_ENTERED', now(), '{}',
          repeat('a', 64), gen_random_uuid())$$, '23514', null, 'CHECK idempotency_key = event_id được thực thi ở DB');
select ok(eos.try_timestamptz('2026-02-30T12:00:00Z') is null and eos.try_timestamptz('2026-02-28T12:00:00Z') is not null,
          'ngày không tồn tại (QA-01: 2026-02-30) bị từ chối, ngày hợp lệ được chấp nhận');

select * from finish();
rollback;
