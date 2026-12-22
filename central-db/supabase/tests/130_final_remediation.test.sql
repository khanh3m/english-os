-- Nhóm FR — migration 0017 (Phase 6C Final Remediation, DB 0.3.6): thứ tự khoá nạp ↔ nạp. Hành vi đồng thời thật: tests/node/final_remediation.test.js.
\ir _helpers.psql
begin;
select plan(6);

select ok(strpos(prosrc, 'eos:knowledge_cap:') between 1 and strpos(prosrc, 'eos.begin_sync_batch') - 1,
  'FR: ingest_review_log lấy khoá eos:knowledge_cap TRƯỚC begin_sync_batch') from pg_proc where oid = 'eos.ingest_review_log(uuid,uuid,jsonb)'::regprocedure;
select ok(strpos(prosrc, 'eos:snapshot:event:') between 1 and strpos(prosrc, 'eos.begin_sync_batch') - 1,
  'FR: ingest_event_batch lấy khoá eos:snapshot:event TRƯỚC begin_sync_batch') from pg_proc where oid = 'eos.ingest_event_batch(uuid,uuid,jsonb)'::regprocedure;
select ok(prosecdef and proconfig = array['search_path=""'], 'FR: ' || proname || ' SECURITY DEFINER, search_path rỗng')
  from pg_proc where oid in ('eos.ingest_review_log(uuid,uuid,jsonb)'::regprocedure, 'eos.ingest_event_batch(uuid,uuid,jsonb)'::regprocedure) order by proname;
select ok(not has_function_privilege('anon', 'eos.ingest_review_log(uuid,uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'eos.ingest_event_batch(uuid,uuid,jsonb)', 'execute'), 'FR: anon không chạy được hai hàm nạp');
select is((select value from eos.db_meta where key = 'srs_algorithm_version'), '2', 'FR: SRS v2 không đổi');

select * from finish();
rollback;
