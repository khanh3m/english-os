-- Nhóm B — Quyền sở hữu & bảo mật: RLS với người dùng A, người dùng B, chưa xác thực (anon), backend (service_role).
-- Không tin user_id do client gửi; không ghi trực tiếp; view giữ quyền sở hữu; hàm SECURITY DEFINER kiểm quyền tường minh.
begin;
\ir _helpers.psql
select plan(42);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
insert into ctx select 'a', uid::text from eos_test.ready_user() union all select 'a_dev', null;
update ctx set v = (select device_id::text from eos.devices where user_id = (select v::uuid from ctx where k = 'a')) where k = 'a_dev';
insert into ctx select 'b', uid::text from eos_test.ready_user();
insert into ctx values ('b_dev', (select device_id::text from eos.devices where user_id = (select v::uuid from ctx where k = 'b')));
insert into ctx values ('s', gen_random_uuid()::text);

-- Dữ liệu của A (qua hàm ingest — đường ghi duy nhất).
select eos_test.login((select v::uuid from ctx where k = 'a'));
select is((eos.ingest_event_batch((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(),
          jsonb_build_array(eos_test.ev((select v::uuid from ctx where k = 's'), 1),
                            eos_test.ev((select v::uuid from ctx where k = 's'), 2,
                                        p_over => jsonb_build_object('userId', 'kẻ-giả-mạo')))) -> 'counts' ->> 'accepted')::int,
          1, 'A: 1 event hợp lệ được nhận; event chứa userId do client gửi bị từ chối');
select is(eos.ingest_entity_snapshots((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(), 'session',
          eos_test.wrap(jsonb_build_array(eos_test.session((select v::uuid from ctx where k = 's'), p_instances =>
            eos_test.instance('[[1797386400000, 1797386580000]]'::jsonb)))))->'counts'->>'accepted', '1', 'A: phiên được nhận');
select is(eos.ingest_entity_snapshots((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(), 'result',
          eos_test.wrap(jsonb_build_array(eos_test.result('50000001', eos_test.summary(4, 1, 1, 6)))))->'counts'->>'accepted', '1', 'A: kết quả được nhận');
select is(eos.ingest_entity_snapshots((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(), 'note',
          eos_test.wrap(jsonb_build_array(jsonb_build_object('noteId', gen_random_uuid(), 'sessionId', (select v from ctx where k = 's'),
            'scope', 'session', 'text', 'ghi chú của A', 'createdAt', 1797386581000, 'updatedAt', 1797386581000)))) -> 'counts' ->> 'accepted',
          '1', 'A: ghi chú được nhận');
select is(eos.ingest_entity_snapshots((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(), 'review_item',
          eos_test.wrap(jsonb_build_array(jsonb_build_object('reviewItemId', '50000001:n2', 'sessionId', (select v from ctx where k = 's'),
            'status', 'todo', 'errorCategory', 'GRAMMAR', 'createdAt', 1797386581000, 'updatedAt', 1797386581000)))) -> 'counts' ->> 'accepted',
          '1', 'A: câu cần ôn được nhận');
select is(eos.ingest_entity_snapshots((select v::uuid from ctx where k = 'a_dev'), gen_random_uuid(), 'knowledge',
          eos_test.wrap(jsonb_build_array(eos_test.knowledge('collocation', 'take part in', '{"tags":["TOEIC"]}')))) -> 'counts' ->> 'accepted',
          '1', 'A: kiến thức được nhận');
select is((select count(*)::int from eos.learning_events), 1, 'A thấy event của mình');
select is((select user_id::text from eos.learning_events limit 1), (select v from ctx where k = 'a'), 'user_id lấy từ JWT, không từ payload');

-- B không thấy gì của A.
select eos_test.login((select v::uuid from ctx where k = 'b'));
select is((select count(*)::int from eos.learning_events), 0, 'B: 0 event của A');
select is((select count(*)::int from eos.learning_sessions), 0, 'B: 0 phiên của A');
select is((select count(*)::int from eos.learning_session_instances), 0, 'B: 0 instance của A');
select is((select count(*)::int from eos.learning_time_intervals), 0, 'B: 0 khoảng thời gian của A');
select is((select count(*)::int from eos.exam_results), 0, 'B: 0 kết quả của A');
select is((select count(*)::int from eos.learning_notes), 0, 'B: 0 ghi chú của A');
select is((select count(*)::int from eos.review_items), 0, 'B: 0 câu cần ôn của A');
select is((select count(*)::int from eos.knowledge_entries), 0, 'B: 0 kiến thức của A');
select is((select count(*)::int from eos.knowledge_tags) + (select count(*)::int from eos.knowledge_entry_tags), 0, 'B: 0 thẻ của A');
select is((select count(*)::int from eos.devices), 1, 'B: chỉ thấy thiết bị của mình');
select is((select count(*)::int from eos.consent_records where user_id <> (select v::uuid from ctx where k = 'b')), 0, 'B: không thấy đồng ý của A');
select is((select count(*)::int from eos.profiles), 1, 'B: chỉ thấy hồ sơ của mình');
select is((select count(*)::int from eos.sync_batches) + (select count(*)::int from eos.sync_receipts), 0, 'B: không thấy lô/biên nhận của A (B chưa đồng bộ gì)');
select is((select count(*)::int from eos.v_learning_time_daily) + (select count(*)::int from eos.v_practice_accuracy)
          + (select count(*)::int from eos.v_error_category_frequency) + (select count(*)::int from eos.v_knowledge_added_daily)
          + (select count(*)::int from eos.v_completed_exam_sessions) + (select count(*)::int from eos.v_consent_current
            where user_id <> (select v::uuid from ctx where k = 'b')), 0,
          'B: các view thống kê không lộ dữ liệu của A (security_invoker)');
select throws_ok(format($$select eos.ingest_event_batch(%L, gen_random_uuid(), jsonb_build_array(eos_test.ev(gen_random_uuid(), 1)))$$,
                        (select v from ctx where k = 'a_dev')), '42501', 'eos:device_not_registered', 'B không dùng được thiết bị của A');
select is((eos.delete_my_records('session', array[(select v from ctx where k = 's')]) ->> 'deleted')::int, 0, 'B "xoá" phiên của A → 0 dòng bị xoá');
select throws_ok(format($$select eos.revoke_device(%L)$$, (select v from ctx where k = 'a_dev')), '42501', 'eos:device_not_registered', 'B không thu hồi được thiết bị của A');
select throws_ok($$insert into eos.learning_events (user_id, event_id, idempotency_key, session_id, sequence, global_seq, schema_version,
    selector_version, event_type, client_ts, payload, content_hash, device_id) values
    (auth.uid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1, 1, '1.2.0', 's', 'PAGE_ENTERED', now(), '{}', repeat('a', 64), gen_random_uuid())$$,
    '42501', null, 'authenticated không INSERT trực tiếp được');
select throws_ok($$update eos.knowledge_entries set note = 'x'$$, '42501', null, 'authenticated không UPDATE trực tiếp bảng học tập');
select throws_ok($$delete from eos.learning_sessions$$, '42501', null, 'authenticated không DELETE trực tiếp');
select throws_ok($$update eos.profiles set data_generation = 99$$, '42501', null, 'không tự sửa data_generation');
select lives_ok($$update eos.profiles set timezone = 'Asia/Kuala_Lumpur', display_name = 'B'$$, 'B sửa được cột hồ sơ an toàn của mình');
select throws_ok($$update eos.profiles set timezone = 'Mars/Olympus'$$, '22023', 'eos:invalid_timezone', 'múi giờ không hợp lệ bị từ chối');
select throws_ok($$select eos.ensure_profile(gen_random_uuid())$$, '42501', null, 'hàm nội bộ ensure_profile không gọi được');
select throws_ok($$select eos.has_active_consent(auth.uid(), 'remote_sync_activity')$$, '42501', null, 'hàm nội bộ has_active_consent không gọi được');
select throws_ok($$select eos.purge_expired_sync_batches()$$, '42501', null, 'người dùng không gọi được hàm bảo trì của backend');

-- A vẫn còn nguyên dữ liệu sau các thao tác của B.
select eos_test.login((select v::uuid from ctx where k = 'a'));
select is((select count(*)::int from eos.learning_sessions), 1, 'A: phiên vẫn còn sau thao tác của B');
select is((select count(*)::int from eos.devices where revoked_at is null), 1, 'A: thiết bị vẫn hoạt động');

-- Chưa xác thực.
select eos_test.as_anon();
select throws_ok($$select count(*) from eos.learning_events$$, '42501', null, 'anon: không đọc được bảng');
select throws_ok($$select eos.ingest_event_batch(gen_random_uuid(), gen_random_uuid(), '[]')$$, '42501', null, 'anon: không gọi được ingest');
select throws_ok($$select * from eos.v_learning_time_daily$$, '42501', null, 'anon: không đọc được view');
-- authenticated nhưng thiếu sub (JWT không hợp lệ) → require_user từ chối.
select eos_test.logout();
select set_config('role', 'authenticated', true);
select throws_ok($$select eos.register_device('x', '0.2.0', '1.2.0')$$, '42501', 'eos:not_authenticated', 'không có auth.uid() → từ chối');

-- Backend tin cậy.
select eos_test.as_service();
select ok((select count(distinct user_id) from eos.learning_events) >= 1 and (select count(*) from eos.profiles) >= 2, 'service_role (BYPASSRLS) thấy dữ liệu nhiều người dùng để bảo trì');
select lives_ok($$select eos.purge_expired_sync_batches(now() - interval '1 day')$$, 'service_role gọi được hàm bảo trì');
select eos_test.logout();

select * from finish();
rollback;
