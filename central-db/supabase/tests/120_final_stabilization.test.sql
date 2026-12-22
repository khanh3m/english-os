-- Nhóm FS — migration 0016 (Phase 6C Final Stabilization, DB 0.3.5). Dữ liệu tổng hợp. Kiểm tĩnh trong SQL: phiên bản, chữ ký/ACL
-- không đổi, khoá theo người dùng có mặt ở mọi đường nạp/xoá, WP12-F01, INT-G1-R03. Giao dịch đồng thời THẬT (cả hai thứ tự, nhiều
-- vòng, bão đồng thời) ở tests/node/final_stabilization.test.js (FS-0 … FS-18) vì pgTAP chạy trong một phiên.
begin;
\ir _helpers.psql
select plan(22);

select is((select value from eos.db_meta where key = 'db_version'), '0.3.6', 'FS0: db_version 0.3.6 (sau 0017)');
select is((select value from eos.db_meta where key = 'srs_algorithm_version'), '2', 'FS0: srs_algorithm_version vẫn 2');

-- INT-G1-R01: khoá eos:user_data có ở đường vào chung của lô nạp (chia sẻ) và ở cả 4 hàm xoá (độc quyền).
select ok((select prosrc like '%pg_advisory_xact_lock_shared(hashtextextended(''eos:user_data:''%' from pg_proc
           where oid = 'eos.begin_sync_batch(uuid,uuid,uuid,text,jsonb,text)'::regprocedure), 'FS1: begin_sync_batch lấy khoá người dùng CHIA SẺ');
select ok((select bool_and(prosrc like '%pg_advisory_xact_lock(hashtextextended(''eos:user_data:''%') from pg_proc where oid in (
           'eos.delete_my_records(text,text[])'::regprocedure, 'eos.delete_all_my_learning_data(text)'::regprocedure,
           'eos.delete_my_knowledge_by_filter(text[],timestamp with time zone,timestamp with time zone,text)'::regprocedure,
           'eos.delete_my_account_data(text)'::regprocedure)), 'FS1: bốn hàm xoá lấy khoá người dùng ĐỘC QUYỀN');
select ok((select bool_and(prosrc like '%eos:isolation_unsupported%') from pg_proc where oid in (
           'eos.begin_sync_batch(uuid,uuid,uuid,text,jsonb,text)'::regprocedure, 'eos.delete_my_records(text,text[])'::regprocedure,
           'eos.delete_all_my_learning_data(text)'::regprocedure, 'eos.delete_my_account_data(text)'::regprocedure,
           'eos.delete_my_knowledge_by_filter(text[],timestamp with time zone,timestamp with time zone,text)'::regprocedure)),
          'FS1: guard mức cô lập (INT-G1-R04) có ở đường nạp và bốn hàm xoá');
-- Ba hàm nạp đều đi qua begin_sync_batch (không đường ghi nào bỏ qua khoá).
select ok((select bool_and(prosrc like '%eos.begin_sync_batch(%') from pg_proc where oid in (
           'eos.ingest_event_batch(uuid,uuid,jsonb)'::regprocedure, 'eos.ingest_review_log(uuid,uuid,jsonb)'::regprocedure,
           'eos.ingest_entity_snapshots(uuid,uuid,text,jsonb)'::regprocedure)), 'FS1: ingest_event_batch / ingest_review_log / ingest_entity_snapshots đều gọi begin_sync_batch');

-- Thuộc tính + ACL giữ nguyên (create or replace không đổi quyền).
select is((select prosecdef::text || coalesce(array_to_string(proconfig, ','), '') from pg_proc
           where oid = 'eos.begin_sync_batch(uuid,uuid,uuid,text,jsonb,text)'::regprocedure), 'truesearch_path=""', 'FS2: begin_sync_batch SECURITY DEFINER, search_path rỗng');
select ok(not has_function_privilege('authenticated', 'eos.begin_sync_batch(uuid,uuid,uuid,text,jsonb,text)', 'execute'), 'FS2: authenticated không gọi trực tiếp begin_sync_batch');
select ok(not has_function_privilege('anon', 'eos.delete_my_records(text,text[])', 'execute')
          and has_function_privilege('authenticated', 'eos.delete_my_records(text,text[])', 'execute'), 'FS2: delete_my_records chỉ authenticated');
select ok(not has_function_privilege('anon', 'eos.delete_my_account_data(text)', 'execute')
          and has_function_privilege('authenticated', 'eos.delete_my_account_data(text)', 'execute'), 'FS2: delete_my_account_data chỉ authenticated');
select ok(not has_function_privilege('anon', 'eos.srs_replay(jsonb)', 'execute'), 'FS2: anon không gọi được srs_replay');
select is((select provolatile::text || case when prosecdef then 't' else 'f' end from pg_proc
           where oid = 'eos.result_summary_bounds_error(jsonb)'::regprocedure), 'if', 'FS2: result_summary_bounds_error immutable, không SECURITY DEFINER');

-- WP12-F01: attemptedCount > totalQuestions bị từ chối; = tổng và unknown (NULL) vẫn hợp lệ.
select is(eos.result_summary_bounds_error(eos_test.summary(3, 2, 0, 6) || '{"attemptedCount": 7}'), 'summary_counts_exceed_total', 'FS3: attempted 7 > tổng 6 → lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(4, 2, 0, 6)), null, 'FS3: attempted = tổng → hợp lệ');
select is(eos.result_summary_bounds_error(eos_test.summary(3, 2, 0, 6) || '{"attemptedCount": null}'), null, 'FS3: attempted unknown (NULL) → hợp lệ, không thành 0');
select is(eos.result_summary_bounds_error(eos_test.summary(3, 2, 0, null) || '{"attemptedCount": 99}'), null, 'FS3: tổng unknown → không so được, giữ hợp lệ');
select is(eos.result_summary_bounds_error(eos_test.summary(7, 0, 0, 6)), 'summary_counts_exceed_total', 'FS3: quy tắc cũ (đúng > tổng) giữ nguyên');

-- INT-G1-R03: srs_replay — bản y hệt áp một lần; cùng reviewId khác nội dung → eos:review_conflict.
create function pg_temp.e(p_id text, p_grade text, p_seq int, p_at bigint) returns jsonb language sql as $$
  select jsonb_build_object('reviewId', p_id, 'knowledgeId', '00000000-0000-4000-8000-0000000000aa', 'kind', 'graded', 'grade', p_grade,
    'reviewedAt', p_at, 'installId', '00000000-0000-4000-9000-000000000001', 'clientSeq', p_seq)
$$;
select is((eos.srs_replay(jsonb_build_array(pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000),
                                            pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000))) ->> 'applied')::int,
          1, 'FS4: bản trùng y hệt áp một lần (khử trùng 0015 giữ nguyên)');
select throws_ok($$ select eos.srs_replay(jsonb_build_array(pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000),
                                            pg_temp.e('00000000-0000-4000-8000-000000000001', 'again', 1, 1799024400000))) $$,
                 '22023', 'eos:review_conflict', 'FS4: cùng reviewId, khác grade → eos:review_conflict');
select throws_ok($$ select eos.srs_replay(jsonb_build_array(pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000),
                                            pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000) || '{"testData": true}')) $$,
                 '22023', 'eos:review_conflict', 'FS4: testData là nội dung (F-07) → khác cờ là xung đột');
select is((eos.srs_replay(jsonb_build_array(pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000),
                                            pg_temp.e('00000000-0000-4000-8000-000000000001', 'good', 1, 1799024400000)
                                              || '{"effectiveAt": 1799024300000, "clockSkew": true}')) ->> 'applied')::int,
          1, 'FS4: effectiveAt/clockSkew do máy chủ gán không phải nội dung → vẫn là bản trùng');
select is(eos.srs_replay('[]'::jsonb) ->> 'applied', '0', 'FS4: nhật ký rỗng → applied 0');

select * from finish();
rollback;
