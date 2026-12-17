-- Nhóm G — Quyền riêng tư, đồng ý, xoá: không tự cấp đồng ý; đồng ý cục bộ ≠ đồng bộ; đồng ý kiến thức tách riêng; sổ đồng ý chỉ-thêm;
-- xoá chọn lọc + bia mộ chặn retry cũ; xoá toàn bộ + thế hệ dữ liệu; thu hồi thiết bị; xoá tài khoản; xuất dữ liệu.
begin;
\ir _helpers.psql
select plan(30);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
insert into ctx values ('a', eos_test.new_user()::text), ('s', gen_random_uuid()::text);
create function pg_temp.dev() returns uuid language sql as $$ select v::uuid from ctx where k = 'dev' $$;
create function pg_temp.sid() returns uuid language sql as $$ select v::uuid from ctx where k = 's' $$;

select eos_test.login((select v::uuid from ctx where k = 'a'));
insert into ctx values ('dev', eos.register_device('Thiết bị', '0.2.0', '1.2.0')::text);
select is((select count(*)::int from eos.consent_records), 0, 'đăng ký thiết bị KHÔNG tự cấp đồng ý nào');
select throws_ok($$select eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(pg_temp.sid(), 1)))$$,
                 '42501', 'eos:consent_required', 'chưa đồng ý đồng bộ → từ chối toàn lô');
select lives_ok($$select eos.record_consent('local_tracking', true, 'draft-0.1')$$, 'ghi đồng ý theo dõi cục bộ');
select throws_ok($$select eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(pg_temp.sid(), 1)))$$,
                 '42501', 'eos:consent_required', 'đồng ý cục bộ KHÔNG bao hàm đồng bộ từ xa');
select lives_ok($$select eos.record_consent('remote_sync_activity', true, 'draft-0.1', '{"includeTestData": false}')$$, 'đồng ý đồng bộ hoạt động');
select is((eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(pg_temp.sid(), 1), eos_test.ev(pg_temp.sid(), 2))) -> 'counts' ->> 'accepted')::int,
          2, 'sau khi đồng ý: event được nhận');
select is(eos.ingest_entity_snapshots(pg_temp.dev(), gen_random_uuid(), 'session', eos_test.wrap(jsonb_build_array(eos_test.session(pg_temp.sid(),
          p_instances => eos_test.instance('[[1797386400000, 1797386580000]]'::jsonb))))) -> 'counts' ->> 'accepted', '1', 'phiên (hoạt động) được nhận');
select throws_ok($$select eos.ingest_entity_snapshots(pg_temp.dev(), gen_random_uuid(), 'knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('tip', 'x'))))$$,
                 '42501', 'eos:consent_required', 'kiến thức cần đồng ý remote_sync_knowledge riêng');
select lives_ok($$select eos.record_consent('remote_sync_knowledge', true, 'draft-0.1')$$, 'đồng ý đồng bộ kiến thức');
select is(eos.ingest_entity_snapshots(pg_temp.dev(), gen_random_uuid(), 'knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('tip', 'đọc kỹ đề')))) -> 'counts' ->> 'accepted',
          '1', 'kiến thức được nhận sau khi đồng ý');
select is((select status from eos.v_consent_current where consent_type = 'ai_processing'), null, 'không có đồng ý AI nào được tạo ngầm');

-- Sổ đồng ý chỉ-thêm.
select eos_test.logout();
select throws_ok($$update eos.consent_records set status = 'granted'$$, '42501', 'eos:consent_records_append_only', 'sổ đồng ý không sửa được (kể cả quản trị)');
select eos_test.login((select v::uuid from ctx where k = 'a'));
select lives_ok($$select eos.record_consent('remote_sync_activity', false, 'draft-0.1')$$, 'thu hồi đồng ý = bản ghi mới');
select ok((select status = 'revoked' and revoked_at is not null and last_granted_at is not null from eos.v_consent_current where consent_type = 'remote_sync_activity'),
          'trạng thái hiện tại: revoked, vẫn giữ lịch sử lần cấp');
select throws_ok($$select eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(pg_temp.sid(), 3)))$$,
                 '42501', 'eos:consent_required', 'sau khi thu hồi: đồng bộ bị chặn');
select lives_ok($$select eos.record_consent('remote_sync_activity', true, 'draft-0.1')$$, 'cấp lại đồng ý');

-- Xoá chọn lọc + bia mộ.
select is((eos.delete_my_records('session', array[pg_temp.sid()::text]) ->> 'eventsDeleted')::int, 2, 'xoá phiên → xoá cả event của phiên');
select is((select count(*)::int from eos.learning_sessions) + (select count(*)::int from eos.learning_time_intervals), 0, 'phiên + khoảng thời gian đã bị xoá thật');
select is(eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(pg_temp.sid(), 9))) -> 'rejected' -> 0 ->> 'reason',
          'deleted_on_server', 'event muộn của phiên đã xoá bị từ chối (không tái tạo)');
select is(eos.ingest_entity_snapshots(pg_temp.dev(), gen_random_uuid(), 'session', eos_test.wrap(jsonb_build_array(eos_test.session(pg_temp.sid())))) -> 'rejected' -> 0 ->> 'reason',
          'deleted_on_server', 'ảnh chụp cũ của phiên đã xoá bị từ chối');
select is((select affected ->> 'deleted' from eos.privacy_requests where request_type = 'delete_selected'), '1', 'yêu cầu xoá được ghi nhận (chỉ số lượng)');

-- Xoá toàn bộ dữ liệu học tập.
select throws_ok($$select eos.delete_all_my_learning_data('yes')$$, '22023', 'eos:confirmation_required', 'xoá toàn bộ cần chuỗi xác nhận chính xác');
select is((eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA') ->> 'dataGeneration')::int, 2, 'xoá toàn bộ → thế hệ dữ liệu = 2');
select is((select count(*)::int from eos.knowledge_entries) + (select count(*)::int from eos.learning_events), 0, 'không còn dữ liệu học tập');
select is((select count(*)::int from eos.consent_records) > 0 and (select count(*)::int from eos.devices) = 1, true, 'giữ hồ sơ, thiết bị, sổ đồng ý');
select throws_ok($$select eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(gen_random_uuid(), 1)))$$,
                 'EOS10', 'eos:resync_required', 'thiết bị thế hệ cũ bị chặn → hàng đợi cũ không tái tạo dữ liệu đã xoá');
select is(eos.acknowledge_data_generation(pg_temp.dev()), 2, 'thiết bị xác nhận thế hệ mới');

-- Thu hồi thiết bị.
select lives_ok($$select eos.revoke_device(pg_temp.dev())$$, 'thu hồi thiết bị');
select throws_ok($$select eos.ingest_event_batch(pg_temp.dev(), gen_random_uuid(), jsonb_build_array(eos_test.ev(gen_random_uuid(), 1)))$$,
                 '42501', 'eos:device_revoked', 'thiết bị đã thu hồi không đồng bộ được');

-- Xoá tài khoản (tầng dữ liệu eos).
select is(eos.delete_my_account_data('DELETE_MY_ACCOUNT') ->> 'deleted', 'true', 'xoá dữ liệu tài khoản');

select * from finish();
rollback;
