-- Nhóm K — Hỗ trợ backend Phase 5 (migration 0010): vai trò eos_api tối thiểu, giới hạn tốc độ trong DB, change_seq + kéo
-- thực thể (định dạng client) + bia mộ, revision trong biên nhận, trạng thái đồng bộ, xuất phân trang, bảo trì biên nhận.
begin;
\ir _helpers.psql
select plan(48);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.v(p text) returns text language sql as $$ select v from ctx where k = p $$;

-- ------------------------------------------------------------------ vai trò eos_api
select ok(exists (select 1 from pg_roles where rolname = 'eos_api' and not rolinherit and not rolsuper and not rolbypassrls),
          'eos_api tồn tại: NOINHERIT, không superuser, không bypass RLS');
select ok(not (select rolcanlogin from pg_roles where rolname = 'eos_api'), 'eos_api mặc định NOLOGIN (mật khẩu/LOGIN đặt ngoài repo)');
select is((select array_agg(r.rolname order by r.rolname) from pg_auth_members m join pg_roles r on r.oid = m.roleid
           join pg_roles u on u.oid = m.member where u.rolname = 'eos_api'), array['authenticated']::name[],
          'eos_api CHỈ là thành viên authenticated (không service_role, không anon)');
select ok(not has_table_privilege('eos_api', 'eos.learning_events', 'select'), 'eos_api không có quyền bảng khi chưa SET ROLE (NOINHERIT)');
select ok((select relrowsecurity from pg_class where oid = 'eos.change_counters'::regclass)
          and (select relrowsecurity from pg_class where oid = 'eos.api_rate_counters'::regclass), 'RLS bật trên 2 bảng mới');
select ok(not has_table_privilege('authenticated', 'eos.api_rate_counters', 'select')
          and not has_table_privilege('authenticated', 'eos.change_counters', 'select'), 'authenticated không đọc trực tiếp bảng đếm');

-- ------------------------------------------------------------------ giới hạn tốc độ
insert into ctx select 'a', uid::text from eos_test.ready_user() r(uid, device);
insert into ctx select 'a_dev', d.device_id::text from eos.devices d where d.user_id = pg_temp.v('a')::uuid;
insert into ctx select 'b', uid::text from eos_test.ready_user() r(uid, device);
insert into ctx select 'b_dev', d.device_id::text from eos.devices d where d.user_id = pg_temp.v('b')::uuid;

select eos_test.as_anon();
select throws_ok($$select eos.api_rate_hit('sync', 2, 60)$$, '42501', null, 'anon không gọi được api_rate_hit');
select eos_test.login(pg_temp.v('a')::uuid);
select is((eos.api_rate_hit('sync', 2, 60) ->> 'allowed')::boolean, true, 'yêu cầu 1/2 được phép');
select is((eos.api_rate_hit('sync', 2, 60) ->> 'allowed')::boolean, true, 'yêu cầu 2/2 được phép');
select is((eos.api_rate_hit('sync', 2, 60) ->> 'allowed')::boolean, false, 'yêu cầu 3 vượt giới hạn → không được phép');
select ok((eos.api_rate_hit('sync', 2, 60) ->> 'retryAfterSeconds')::int between 1 and 60, 'trả retryAfterSeconds trong cửa sổ');
select throws_ok($$select eos.api_rate_hit('Bad Scope!', 2, 60)$$, '22023', 'eos:invalid_rate_limit', 'phạm vi không hợp lệ bị từ chối');
select eos_test.login(pg_temp.v('b')::uuid);
select is((eos.api_rate_hit('sync', 2, 60) ->> 'allowed')::boolean, true, 'bộ đếm theo từng người dùng (B không bị ảnh hưởng bởi A)');

-- ------------------------------------------------------------------ kéo thực thể + revision
select eos_test.login(pg_temp.v('a')::uuid);
insert into ctx values ('k1', gen_random_uuid()::text);
insert into ctx select 'r1', eos.ingest_entity_snapshots(pg_temp.v('a_dev')::uuid, gen_random_uuid(), 'knowledge', eos_test.wrap(jsonb_build_array(
  eos_test.knowledge('vocabulary', 'take into account', jsonb_build_object('knowledgeId', pg_temp.v('k1'), 'tags', '["Part 5","collocation"]'::jsonb,
                     'note', 'ghi chú tự viết', 'source', jsonb_build_object('testId', '900001', 'qid', '310880'))))))::text;
select is((pg_temp.v('r1')::jsonb -> 'revisions' ->> pg_temp.v('k1'))::int, 1, 'biên nhận trả revisions {khoá: 1} cho ảnh chụp mới');
select is(jsonb_array_length(eos.pull_entities('knowledge', 0, 50) -> 'items'), 1, 'A kéo được 1 kiến thức của mình');
select is(eos.pull_entities('knowledge', 0, 50) -> 'items' -> 0 -> 'record' ->> 'title', 'take into account', 'bản ghi kéo về ở định dạng client');
select is(eos.pull_entities('knowledge', 0, 50) -> 'items' -> 0 -> 'record' -> 'tags', '["Part 5", "collocation"]'::jsonb, 'thẻ giữ đúng thứ tự');
select is(eos.pull_entities('knowledge', 0, 50) -> 'items' -> 0 -> 'record' -> 'source' ->> 'qid', '310880', 'nguồn giữ nguyên');
select is((eos.pull_entities('knowledge', 0, 50) -> 'items' -> 0 -> 'record' ->> 'createdAt')::bigint, 1797386581000::bigint, 'mốc thời gian client (ms) giữ nguyên');
insert into ctx values ('cur1', eos.pull_entities('knowledge', 0, 50) ->> 'nextCursor');
select is(jsonb_array_length(eos.pull_entities('knowledge', pg_temp.v('cur1')::bigint, 50) -> 'items'), 0, 'kéo từ con trỏ hiện tại → không có gì mới');

-- Thiết bị khác của A sửa với baseRevision = 1 → revision 2, xuất hiện sau con trỏ.
insert into ctx select 'a_dev2', eos.register_device('Máy thứ hai', '0.3.0', '1.2.0')::text;
select is((eos.ingest_entity_snapshots(pg_temp.v('a_dev2')::uuid, gen_random_uuid(), 'knowledge', jsonb_build_array(jsonb_build_object(
  'record', eos_test.knowledge('vocabulary', 'take into account', jsonb_build_object('knowledgeId', pg_temp.v('k1'), 'note', 'sửa ở máy 2',
            'updatedAt', 1797386600000)), 'baseRevision', 1))) -> 'revisions' ->> pg_temp.v('k1'))::int, 2, 'sửa có baseRevision → revision 2');
select is(eos.pull_entities('knowledge', pg_temp.v('cur1')::bigint, 50) -> 'items' -> 0 -> 'record' ->> 'note', 'sửa ở máy 2',
          'kéo tăng dần nhận bản đã sửa');
select is((eos.pull_entities('knowledge', pg_temp.v('cur1')::bigint, 50) -> 'items' -> 0 ->> 'revision')::int, 2, 'kèm revision máy chủ');

-- Phân trang: 3 ghi chú, limit 2.
select eos.ingest_entity_snapshots(pg_temp.v('a_dev')::uuid, gen_random_uuid(), 'note', eos_test.wrap(
  (select jsonb_agg(jsonb_build_object('noteId', gen_random_uuid(), 'sessionId', gen_random_uuid(), 'scope', 'session', 'text', 'ghi chú ' || g,
          'createdAt', 1797386581000, 'updatedAt', 1797386581000, 'testData', false, 'schemaVersion', '1.2.0')) from generate_series(1, 3) g)));
select is((eos.pull_entities('note', 0, 2) ->> 'hasMore')::boolean, true, 'trang 1 (limit 2) báo còn trang sau');
select is(jsonb_array_length(eos.pull_entities('note', (eos.pull_entities('note', 0, 2) ->> 'nextCursor')::bigint, 2) -> 'items'), 1,
          'trang 2 trả phần còn lại, không trùng không sót');
select throws_ok($$select eos.pull_entities('session', 0, 10)$$, '22023', 'eos:invalid_entity_type', 'chỉ kéo note/review_item/knowledge');
select throws_ok($$select eos.pull_entities('note', -1, 10)$$, '22023', 'eos:invalid_cursor', 'con trỏ âm bị từ chối');

-- Đọc một thực thể theo khoá (GET /v1/entities/{type}/{id}).
select is(eos.get_entity('knowledge', pg_temp.v('k1')) ->> 'revision', '2', 'get_entity trả revision hiện tại');
select is(eos.get_entity('knowledge', pg_temp.v('k1')) -> 'record' ->> 'note', 'sửa ở máy 2', 'get_entity trả bản ghi định dạng client');
select is(eos.get_entity('note', gen_random_uuid()::text), null, 'khoá không tồn tại → null (API trả 404)');
select throws_ok($$select eos.get_entity('note', 'bad key!')$$, '22023', 'eos:invalid_keys', 'khoá sai định dạng bị từ chối');

-- B không thấy gì của A.
select eos_test.login(pg_temp.v('b')::uuid);
select is(jsonb_array_length(eos.pull_entities('knowledge', 0, 50) -> 'items') + jsonb_array_length(eos.pull_entities('note', 0, 50) -> 'items'), 0,
          'B kéo về 0 bản ghi của A');
select is(eos.get_entity('knowledge', pg_temp.v('k1')), null, 'B không đọc được thực thể của A theo khoá');

-- ------------------------------------------------------------------ bia mộ + trạng thái đồng bộ
select eos_test.login(pg_temp.v('a')::uuid);
select eos.delete_my_records('knowledge', array[pg_temp.v('k1')]);
select is(eos.pull_tombstones(0, 50) -> 'items' -> 0 ->> 'entityKey', pg_temp.v('k1'), 'bia mộ xuất hiện trong luồng kéo');
select is((eos.get_entity('knowledge', pg_temp.v('k1')) ->> 'deleted')::boolean, true, 'get_entity sau khi xoá → {deleted:true} (API trả 410)');
select is((eos.sync_status(pg_temp.v('a_dev')::uuid) ->> 'resyncRequired')::boolean, false, 'sync_status: chưa cần đồng bộ lại');
select is((eos.sync_status(pg_temp.v('a_dev')::uuid) -> 'consent' ->> 'remote_sync_knowledge')::boolean, true, 'sync_status báo đồng ý hiện tại');

-- ------------------------------------------------------------------ xuất phân trang
select eos.ingest_event_batch(pg_temp.v('a_dev')::uuid, gen_random_uuid(),
  (select jsonb_agg(eos_test.ev(pg_temp.v('k1')::uuid, g)) from generate_series(1, 5) g));
-- asOf phải ≥ received_at: dùng thời điểm hiện tại cho test (manifest dùng now() − 2 phút).
insert into ctx values ('gen', (select data_generation::text from eos.profiles where user_id = pg_temp.v('a')::uuid));
select is((eos.export_page('learning_events', null, 2, now(), pg_temp.v('gen')::bigint) ->> 'hasMore')::boolean, true, 'xuất trang 1 (2/5 event) còn trang sau');
select is((select count(distinct e) from (
  select jsonb_array_elements(eos.export_page('learning_events', null, 2, now(), pg_temp.v('gen')::bigint) -> 'items') ->> 'event_id' e
  union all
  select jsonb_array_elements(eos.export_page('learning_events', eos.export_page('learning_events', null, 2, now(), pg_temp.v('gen')::bigint) ->> 'nextCursor', 10, now(), pg_temp.v('gen')::bigint) -> 'items') ->> 'event_id'
) x)::int, 5, 'hai trang ghép lại = đủ 5 event, không trùng');
select ok(not (eos.export_page('learning_events', null, 500, now(), pg_temp.v('gen')::bigint) -> 'items' -> 0 ? 'user_id'), 'dòng xuất không chứa user_id');
select throws_ok($$select eos.export_page('auth_users', null, 10, now(), 0)$$, '22023', 'eos:invalid_export_section', 'mục ngoài danh sách bị từ chối');
select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA');
select throws_ok(format($$select eos.export_page('learning_events', null, 10, now(), %s)$$, pg_temp.v('gen')), 'EOS11', 'eos:export_generation_changed',
                 'dữ liệu bị xoá toàn bộ giữa chừng → phải xuất lại');
select is((eos.sync_status(pg_temp.v('a_dev')::uuid) ->> 'resyncRequired')::boolean, true, 'sau xoá toàn bộ: sync_status báo resyncRequired');
select eos_test.login(pg_temp.v('b')::uuid);
select is((eos.export_manifest() -> 'counts' ->> 'learning_events')::int, 0, 'manifest của B không đếm dữ liệu của A');

-- ------------------------------------------------------------------ bảo trì biên nhận
select eos_test.login(pg_temp.v('b')::uuid);
insert into ctx values ('ev_b', (select jsonb_agg(eos_test.ev(gen_random_uuid(), 1)) from generate_series(1, 1))::text);
insert into ctx values ('batch_old', gen_random_uuid()::text), ('batch_new', gen_random_uuid()::text);
select eos.ingest_event_batch(pg_temp.v('b_dev')::uuid, pg_temp.v('batch_old')::uuid, pg_temp.v('ev_b')::jsonb);
select eos.ingest_event_batch(pg_temp.v('b_dev')::uuid, pg_temp.v('batch_new')::uuid, jsonb_build_array(eos_test.ev(gen_random_uuid(), 1)));
select throws_ok($$select eos.run_maintenance(now())$$, '42501', null, 'authenticated không chạy được bảo trì');
select eos_test.logout();
update eos.sync_batches set received_at = now() - interval '31 days', expires_at = now() - interval '1 day' where batch_id = pg_temp.v('batch_old')::uuid;
select eos_test.as_service();
select is((eos.run_maintenance(now()) ->> 'syncBatchesDeleted')::int, 1, 'service_role dọn đúng 1 biên nhận đã hết hạn');
select eos_test.logout();
select is((select count(*)::int from eos.sync_batches where batch_id = pg_temp.v('batch_new')::uuid), 1, 'biên nhận chưa hết hạn còn nguyên');
select eos_test.login(pg_temp.v('b')::uuid);
select is((eos.ingest_event_batch(pg_temp.v('b_dev')::uuid, pg_temp.v('batch_old')::uuid, pg_temp.v('ev_b')::jsonb) -> 'counts' ->> 'duplicate')::int, 1,
          'sau khi dọn biên nhận: gửi lại lô cũ → event vẫn được nhận là duplicate (idempotency mức event còn hiệu lực)');

select * from finish();
rollback;
