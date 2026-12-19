-- Nhóm S — WP1.2 Foundation Stabilization (migration tiến 0012 = 20261219000100_wp1_2_stabilization.sql). Dữ liệu 100% tổng hợp.
-- CODEX-QA-03 thời điểm RFC 3339 (t/z thường, bắt buộc giây + múi giờ); IDA-04-004 miền giá trị kết quả;
-- IDA-04-005 view phân tích loại dữ liệu thuộc phiên test_data, v_knowledge_duplicates tách senseKey; IDA-04-002 thẻ-only;
-- IDA-05-001 / IDA-04-006 xoá tài khoản chạy lại được + xoá bộ đếm giới hạn tần suất.
-- (Đồng thời 2 thiết bị / mất phản hồi / thử lại / client cũ + mới: tests/node/wp1_2_multidevice.test.js.)
begin;
\ir _helpers.psql
select plan(35);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.v(p text) returns text language sql as $$ select v from ctx where k = p $$;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = pg_temp.v('a')::uuid));
insert into ctx select 'b', uid::text from eos_test.ready_user();
insert into ctx values ('st', gen_random_uuid()::text), ('sr', gen_random_uuid()::text), ('kt', gen_random_uuid()::text);

create function pg_temp.push(p_type text, p_records jsonb) returns jsonb language sql as $$
  select eos.ingest_entity_snapshots(pg_temp.v('dev')::uuid, gen_random_uuid(), p_type, p_records)
$$;
create function pg_temp.reason(p jsonb) returns text language sql as $$ select p -> 'rejected' -> 0 ->> 'reason' $$;
create function pg_temp.acc(p jsonb) returns int language sql as $$ select (p -> 'counts' ->> 'accepted')::int $$;
create function pg_temp.k13(p_title text, p_over jsonb default '{}') returns jsonb language sql as $$
  select eos_test.knowledge('vocabulary', p_title, jsonb_build_object('schemaVersion', '1.3.0',
    'fields', jsonb_build_object('term', p_title), 'senseKey', '', 'context', null, 'provenance', null, 'reviewState', 'confirmed',
    'learningStatus', 'new') || p_over)
$$;
create function pg_temp.ri(p_id text, p_session text, p_cat text) returns jsonb language sql as $$
  select jsonb_build_object('reviewItemId', p_id, 'sessionId', p_session::uuid, 'status', 'todo', 'errorCategory', p_cat,
    'createdAt', 1797386581000, 'updatedAt', 1797386581000)
$$;

-- ------------------------------------------------------------------ S1 (CODEX-QA-03) try_timestamptz = DATE_TIME của extension
select ok(eos.try_timestamptz('2026-12-16t02:00:00.000z') = '2026-12-16T02:00:00Z'::timestamptz, 't/z thường được nhận, đúng thời điểm');
select ok(eos.try_timestamptz('2026-12-16T09:00:00+07:00') = '2026-12-16T02:00:00Z'::timestamptz, 'độ lệch +07:00 được nhận');
select ok(eos.try_timestamptz('2026-12-16T02:00:00.123456789Z') is not null, 'phần lẻ tới 9 chữ số được nhận');
select is(eos.try_timestamptz('2026-12-16T02:00Z'), null, 'thiếu giây → NULL');
select is(eos.try_timestamptz('2026-12-16T02:00:00'), null, 'thiếu múi giờ → NULL (không diễn giải theo TimeZone của phiên)');
select is(eos.try_timestamptz('2026-02-30T02:00:00Z'), null, 'ngày không tồn tại → NULL');
select is(eos.try_timestamptz('2026-12-16 02:00:00Z'), null, 'dấu cách thay T → NULL');
select is(eos.try_timestamptz('2026-12-16T02:00:00Z junk'), null, 'đuôi rác → NULL');

select eos_test.login(pg_temp.v('a')::uuid);
select is((eos.ingest_event_batch(pg_temp.v('dev')::uuid, gen_random_uuid(),
          jsonb_build_array((select jsonb_set(e, '{timestamp}', to_jsonb(lower(e ->> 'timestamp'))) from eos_test.ev(gen_random_uuid(), 1) e)))
          -> 'counts' ->> 'accepted')::int, 1, 'event có timestamp t/z thường được nhận (trước: dead vĩnh viễn)');
select is((eos.ingest_event_batch(pg_temp.v('dev')::uuid, gen_random_uuid(),
          jsonb_build_array(eos_test.ev(gen_random_uuid(), 1, p_over => '{"timestamp": "2026-12-16T02:00:00"}')))
          -> 'counts' ->> 'accepted')::int, 0, 'event có timestamp thiếu múi giờ bị từ chối');

-- ------------------------------------------------------------------ S2 (IDA-04-004) miền giá trị kết quả
select is(eos.result_summary_bounds_error(eos_test.summary(4, 1, 1, 6)), null, 'tóm tắt hợp lệ → NULL');
select is(eos.result_summary_bounds_error(eos_test.summary(null, null, null, 6)), null, 'unknown (NULL) không bị coi là lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(7, 0, 0, 6)), 'summary_counts_exceed_total', 'đúng > tổng → lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(3, 3, 1, 6)), 'summary_counts_exceed_total', 'đúng + sai + bỏ > tổng → lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(-1, 0, 0, 6)), 'summary_count_out_of_range', 'số âm → lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(4, 1, 1, 6) || '{"correctCount": 2.5}'), 'summary_count_out_of_range', 'số lẻ → lỗi');
select is(eos.result_summary_bounds_error(eos_test.summary(4, 1, 1, 6) || '{"study4ReportedAccuracy": 120}'), 'summary_percent_out_of_range', '% > 100 → lỗi');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('70000001', eos_test.summary(7, 0, 0, 6)))))),
          'invalid_field:summary', 'ingest: kết quả đúng > tổng bị từ chối (trước: được nhận, accuracy 116.67%)');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('70000002', eos_test.summary(4, 1, 1, 6),
          'manual', '{"origin": "manual", "manualSummary": {"totalQuestions": 5, "correctCount": 9}}'))))),
          'invalid_field:manualSummary', 'ingest: manualSummary vượt tổng bị từ chối');
select is(pg_temp.acc(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('70000003', eos_test.summary(4, 1, 1, 6)))))),
          1, 'kết quả hợp lệ vẫn được nhận');

-- ------------------------------------------------------------------ S3 (IDA-04-005) view loại dữ liệu thuộc phiên test_data
select is(pg_temp.acc(pg_temp.push('session', eos_test.wrap(jsonb_build_array(
          eos_test.session(pg_temp.v('st')::uuid, 'EXAM', 'ENDED', p_over => '{"testData": true, "testDataReason": "user_flagged"}'),
          eos_test.session(pg_temp.v('sr')::uuid, 'EXAM', 'ENDED'))))), 2, 'phiên test_data + phiên thật được nhận');
select is(pg_temp.acc(pg_temp.push('result', eos_test.wrap(jsonb_build_array(
          eos_test.result('70000010', eos_test.summary(2, 4, 0, 6), p_over => jsonb_build_object('sessionId', pg_temp.v('st'))),
          eos_test.result('70000011', eos_test.summary(5, 1, 0, 6), p_over => jsonb_build_object('sessionId', pg_temp.v('sr'))))))),
          2, 'kết quả (cờ riêng = false) của hai phiên được nhận');
select is(pg_temp.acc(pg_temp.push('review_item', eos_test.wrap(jsonb_build_array(
          pg_temp.ri('70000010:q1', pg_temp.v('st'), 'TRAP'), pg_temp.ri('70000011:q1', pg_temp.v('sr'), 'GRAMMAR'))))),
          2, 'câu cần ôn của hai phiên được nhận');
select is((select array_agg(external_result_id order by external_result_id) from eos.v_practice_accuracy where external_result_id like '700000%'),
          array['70000003', '70000011'], 'v_practice_accuracy: kết quả thuộc phiên test_data bị loại (chỉ còn kết quả thật)');
select is((select sum(items)::int from eos.v_error_category_frequency), 1, 'v_error_category_frequency: chỉ đếm câu của phiên thật');
select is((select error_category from eos.v_error_category_frequency), 'GRAMMAR', 'loại lỗi của phiên test_data (TRAP) không xuất hiện');
select is((select sum(items_created)::int from eos.v_review_activity_daily), 1, 'v_review_activity_daily: chỉ đếm câu của phiên thật');

-- ------------------------------------------------------------------ S4 (IDA-04-005) v_knowledge_duplicates phân biệt senseKey, bỏ test_data
select is(pg_temp.acc(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(
          pg_temp.k13('bank', '{"senseKey": "finance"}'), pg_temp.k13('bank', '{"senseKey": "river"}'),
          pg_temp.k13('run', '{"senseKey": ""}'), eos_test.knowledge('vocabulary', 'run', '{"schemaVersion": "1.1.0"}'),
          pg_temp.k13('demo', '{"testData": true}'), eos_test.knowledge('vocabulary', 'demo', '{"schemaVersion": "1.1.0", "testData": true}'))))),
          6, 'sáu mục kiến thức được nhận (trùng lịch sử chỉ có từ dữ liệu < 1.2.0 — 1.2/1.3 bị từ chối duplicate_knowledge)');
select is((select count(*)::int from eos.v_knowledge_duplicates where title_key = 'bank'), 0, 'bank (finance) ≠ bank (river): không bị coi là trùng');
select is((select entries::int from eos.v_knowledge_duplicates where title_key = 'run'), 2, 'run cùng senseKey: vẫn báo trùng');
select is((select count(*)::int from eos.v_knowledge_duplicates where title_key = 'demo'), 0, 'mục test_data không xuất hiện trong báo cáo trùng');

-- ------------------------------------------------------------------ S5 (IDA-05-001, IDA-04-006) xoá tài khoản chạy lại được
select eos_test.login(pg_temp.v('b')::uuid);
select eos.api_rate_hit('sync', 100, 60);
select eos_test.logout();
select is((select count(*)::int from eos.api_rate_counters where bucket_key like pg_temp.v('b') || ':%'), 1, 'B có 1 bộ đếm giới hạn tần suất');
select eos_test.login(pg_temp.v('b')::uuid);
select is(eos.delete_my_account_data('DELETE_MY_ACCOUNT') -> 'alreadyDeleted', 'false'::jsonb, 'lần xoá đầu: alreadyDeleted = false');
select is(eos.delete_my_account_data('DELETE_MY_ACCOUNT') -> 'alreadyDeleted', 'true'::jsonb,
          'lần thử lại (bước xoá Auth trước đó lỗi): không lỗi FK, alreadyDeleted = true');
select eos_test.logout();
select ok((select count(*) = 0 from eos.api_rate_counters where bucket_key like pg_temp.v('b') || ':%')
          and (select count(*) = 0 from eos.profiles where user_id = pg_temp.v('b')::uuid)
          and (select count(*) = 2 from eos.privacy_requests where request_type = 'delete_account'
               and (user_id is null) and (affected ->> 'scope') = 'eos_all'),
          'sau xoá: hồ sơ + bộ đếm của B không còn; hai yêu cầu xoá được ghi (không còn liên kết user_id)');

select * from finish();
rollback;
