-- Nhóm F — Thống kê thời gian & học tập: hợp khoảng (không cộng dồn) giữa tab/thiết bị/phiên, cắt nửa đêm theo múi giờ người dùng,
-- đổi múi giờ, ước tính ≠ đo trực tiếp, dữ liệu thiếu/xấp xỉ, loại dữ liệu test, mẫu số rõ ràng, NULL không thành 0.
begin;
\ir _helpers.psql
select plan(26);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = (select v::uuid from ctx where k = 'a')));
create function pg_temp.ms(t text) returns bigint language sql as $$ select (extract(epoch from t::timestamptz) * 1000)::bigint $$;
create function pg_temp.iv(a text, b text) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_array(pg_temp.ms(a), pg_temp.ms(b))) $$;
create function pg_temp.push(p_type text, p_records jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_entity_snapshots((select v::uuid from ctx where k = p_dev), gen_random_uuid(), p_type, p_records) $$;

select eos_test.login((select v::uuid from ctx where k = 'a'));
insert into ctx values ('dev2', eos.register_device('Máy 2', '0.2.0', '1.2.0')::text);
-- Múi giờ mặc định Asia/Ho_Chi_Minh (UTC+7).
select is((select timezone from eos.profiles), 'Asia/Ho_Chi_Minh', 'múi giờ mặc định của hồ sơ: Asia/Ho_Chi_Minh');

-- Phiên 1, hai tab chồng lấn: [10:00–10:30] và [10:15–10:45] UTC; focus ước tính ngắn hơn.
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), p_instances =>
          eos_test.instance(pg_temp.iv('2026-12-16 10:00Z', '2026-12-16 10:30Z'), pg_temp.iv('2026-12-16 10:00Z', '2026-12-16 10:20Z'))
          || eos_test.instance(pg_temp.iv('2026-12-16 10:15Z', '2026-12-16 10:45Z'), pg_temp.iv('2026-12-16 10:15Z', '2026-12-16 10:25Z'))))))
          -> 'counts' ->> 'accepted', '1', 'phiên có hai tab chồng lấn được nhận');
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 45 * 60000::bigint,
          'hai tab chồng lấn: 45 phút (hợp khoảng), không phải 60');
select is((select visible_overlap_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 15 * 60000::bigint, 'phần chồng lấn được báo: 15 phút');
select is((select focus_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 25 * 60000::bigint,
          'focus (ước tính) tính riêng: hợp [10:00–10:20]∪[10:15–10:25] = 25 phút');
select ok((select focus_is_estimate from eos.v_learning_time_daily where local_day = '2026-12-16'), 'focus luôn được đánh dấu là ước tính');

-- Phiên 2 trên thiết bị khác chồng lấn [10:40–11:00].
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), 'REVIEW', 'ENDED', p_instances =>
          eos_test.instance(pg_temp.iv('2026-12-16 10:40Z', '2026-12-16 11:00Z'))))), 'dev2') -> 'counts' ->> 'accepted', '1', 'phiên thiết bị 2 được nhận');
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 60 * 60000::bigint,
          'nhiều phiên + nhiều thiết bị: hợp = 60 phút (tổng thô 80)');
select is((select visible_sum_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 80 * 60000::bigint, 'tổng thô vẫn công bố để kiểm tra');

-- Qua nửa đêm địa phương: 16:30–17:30 UTC = 23:30–00:30 giờ Việt Nam.
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), 'EXAM', 'ACTIVE', p_instances =>
          eos_test.instance(pg_temp.iv('2026-12-16 16:30Z', '2026-12-16 17:30Z'), p_approx => true))))) -> 'counts' ->> 'accepted', '1', 'phiên qua nửa đêm được nhận');
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 90 * 60000::bigint, 'ngày 16/12 (giờ VN): 60 + 30 phút trước nửa đêm');
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-17'), 30 * 60000::bigint, 'ngày 17/12 (giờ VN): 30 phút sau nửa đêm');
select ok((select approximate from eos.v_learning_time_daily where local_day = '2026-12-17'), 'khoảng xấp xỉ được gắn cờ approximate');
select is((select visible_union_ms from eos.v_learning_time_weekly), 120 * 60000::bigint, 'tuần = tổng các ngày (các ngày không giao nhau)');
select is((select active_days from eos.v_learning_time_monthly)::int, 2, 'tháng: 2 ngày có học');

-- Dữ liệu test bị loại.
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), p_instances =>
          eos_test.instance(pg_temp.iv('2026-12-16 12:00Z', '2026-12-16 13:00Z')), p_over => '{"testData": true, "testDataReason": "phase1_survey_result"}'))))
          -> 'counts' ->> 'accepted', '1', 'phiên dữ liệu test được lưu');
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 90 * 60000::bigint, 'dữ liệu test KHÔNG được tính vào thời gian học');

-- Phiên không có khoảng thời gian → incomplete (không coi là 0).
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), 'VISIT', 'ENDED',
          p_instances => jsonb_build_object(gen_random_uuid()::text, jsonb_build_object('instanceId', null)) - 'x', p_over => '{"instances": {}}'))))
          -> 'counts' ->> 'accepted', '1', 'phiên không có instance/khoảng thời gian được nhận');
select is((select count(*)::int from eos.v_time_completeness where completeness = 'incomplete'), 1, 'phiên thiếu khoảng thời gian được báo incomplete');
select is((select count(*)::int from eos.v_time_completeness where completeness = 'approximate'), 1, 'phiên có khoảng xấp xỉ được báo approximate');

-- Đổi múi giờ: lịch sử được tính lại theo múi giờ mới (dữ liệu gốc UTC không đổi).
update eos.profiles set timezone = 'UTC';
select is((select visible_union_ms from eos.v_learning_time_daily where local_day = '2026-12-16'), 120 * 60000::bigint, 'sau khi đổi sang UTC: cả 120 phút thuộc ngày 16/12');
select is((select count(*)::int from eos.v_learning_time_daily where local_day = '2026-12-17'), 0, 'không còn phút nào ở ngày 17/12 theo UTC');

-- Độ chính xác: NULL không thành 0; mẫu số rõ ràng.
select is(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('60000001', eos_test.summary(4, 1, 1, 6)),
          eos_test.result('60000002', eos_test.summary(null, null, null, 10)),
          eos_test.result('39997781', eos_test.summary(9, 0, 0, 9), p_over => '{"testData": true, "testDataReason": "phase1_survey_result"}'))))
          -> 'counts' ->> 'accepted', '3', 'ba kết quả được nhận');
select ok((select attempted_accuracy = 80.00 and overall_accuracy = 66.67 from eos.v_practice_accuracy where external_result_id = '60000001'),
          'độ chính xác tính từ số đã biết: 4/5 = 80%, 4/6 = 66.67%');
select ok((select attempted_accuracy is null and overall_accuracy is null from eos.v_practice_accuracy where external_result_id = '60000002'),
          'thiếu số liệu → NULL (không phải 0%)');
select ok((select results_considered = 2 and results_with_overall_data = 1 and results_excluded_missing_data = 1 and pooled_total = 6 and pooled_overall_accuracy = 66.67
           from eos.v_practice_accuracy_summary), 'tổng hợp công bố mẫu số, số kết quả bị loại; dữ liệu test 39997781 bị loại');

select * from finish();
rollback;
