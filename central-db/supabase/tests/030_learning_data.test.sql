-- Nhóm E — Dữ liệu học tập: nguồn gốc kết quả, unknown ≠ 0, không điểm quy đổi, không đếm trùng, nhập tay, kiến thức người dùng,
-- trùng kiến thức, thẻ, ghi chú, câu cần ôn, quy tắc xung đột ảnh chụp.
begin;
\ir _helpers.psql
select plan(32);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = (select v::uuid from ctx where k = 'a')));
insert into ctx values ('dev2', null), ('s', gen_random_uuid()::text);
select eos_test.login((select v::uuid from ctx where k = 'a'));
update ctx set v = eos.register_device('Máy thứ hai', '0.2.0', '1.2.0')::text where k = 'dev2';

create function pg_temp.push(p_type text, p_records jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_entity_snapshots((select v::uuid from ctx where k = p_dev), gen_random_uuid(), p_type, p_records)
$$;
create function pg_temp.reason(p jsonb) returns text language sql as $$ select p -> 'rejected' -> 0 ->> 'reason' $$;

-- Kết quả
select is(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000001', eos_test.summary(null, null, null, 6), 'collected')))) -> 'counts' ->> 'accepted',
          '1', 'kết quả với giá trị chưa biết được nhận');
select ok((select summary -> 'correctCount' = 'null'::jsonb and summary -> 'fieldStatus' ->> 'totalQuestions' = 'verified'
           from eos.exam_results where external_result_id = '50000001'), 'giá trị chưa biết giữ NULL (không thành 0), fieldStatus giữ nguyên');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000002',
          eos_test.summary(4, 1, 1, 6) || '{"scaledScore": 495}'))))), 'scaled_score_not_allowed', 'điểm quy đổi không được lưu (chưa xác minh)');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000003',
          eos_test.summary(4, 1, 1, 6) || '{"fieldStatus": {"totalQuestions": "guessed"}}'))))), 'invalid_field:summary', 'fieldStatus ngoài enum bị từ chối');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000004',
          eos_test.summary(4, 1, 1, 6) || '{"correctCount": "4"}'))))), 'invalid_field:summary', 'số dạng chuỗi bị từ chối (không ép kiểu ngầm)');
select is(pg_temp.reason(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000005', eos_test.summary(4, 1, 1, 6),
          p_over => '{"origin": "guessed"}'))))), 'invalid_field:origin', 'origin ngoài enum bị từ chối');
select is(pg_temp.push('result', eos_test.wrap(jsonb_build_array(eos_test.result('50000001', eos_test.summary(null, null, null, 6), 'collected')))) -> 'counts' ->> 'duplicate',
          '1', 'gửi lại cùng kết quả → unchanged (không tạo bản thứ hai)');
select is((select count(*)::int from eos.exam_results where external_result_id = '50000001'), 1, 'một resultId STUDY4 = một dòng (không đếm trùng)');
select throws_ok($$insert into eos.exam_results (user_id, source_namespace, external_result_id, origin, first_seen_at, summary, summary_status, schema_version)
                   values (auth.uid(), 'manual', '123', 'manual', now(), eos_test.summary(1,0,0,1,'manual'), 'manual', '1.2.0')$$,
                 '42501', null, 'không chèn trực tiếp (kể cả bản nhập tay)');
select eos_test.logout();
select throws_ok(format($$insert into eos.exam_results (user_id, source_namespace, external_result_id, origin, first_seen_at, summary, summary_status, schema_version)
                   values (%L, 'manual', '123', 'manual', now(), eos_test.summary(1,0,0,1,'manual'), 'manual', '1.2.0')$$, (select v from ctx where k = 'a')),
                 '23514', null, 'bản nhập tay (namespace manual) không được mang resultId bịa ra');
select lives_ok(format($$insert into eos.exam_results (user_id, source_namespace, external_result_id, test_id, origin, first_seen_at, summary, summary_status, schema_version)
                   values (%L, 'manual', null, null, 'manual', now(), eos_test.summary(1,0,0,1,'manual'), 'manual', '1.2.0')$$, (select v from ctx where k = 'a')),
                 'bản nhập tay không có resultId bên ngoài là hợp lệ (result_uid do máy chủ sinh)');
select eos_test.login((select v::uuid from ctx where k = 'a'));

-- Phiên: không coi mở trang kết quả là nộp bài; không gộp phiên; một kết quả ↔ một phiên hoàn thành
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001"}')))) -> 'counts' ->> 'accepted', '1', 'phiên làm bài hoàn thành gắn kết quả');
select is(pg_temp.reason(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(),
          p_over => '{"resultId": "50000001"}'))))), 'constraint:learning_sessions_one_completed_exam_per_result',
          'phiên thứ hai không thể dùng cùng kết quả làm bằng chứng hoàn thành');
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session(gen_random_uuid(), 'EXAM', 'ACTIVE',
          p_over => '{"testId": "900001"}')))) -> 'counts' ->> 'accepted', '1', 'phiên khác cùng testId KHÔNG bị gộp (sessionId riêng)');
select is((select count(*)::int from eos.learning_sessions where test_id = '900001'), 2, 'hai phiên cùng testId tồn tại riêng');
select is((select count(*)::int from eos.v_completed_exam_sessions), 1, 'chỉ phiên COMPLETED được tính là bài đã nộp');

-- Xung đột ảnh chụp
select is(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001", "updatedAt": 1797386590000, "testTitle": "Bản mới"}')))) -> 'counts' ->> 'accepted', '1',
          'cùng thiết bị + updatedAt mới hơn → cập nhật');
select is((select revision from eos.learning_sessions where session_id = (select v::uuid from ctx where k = 's')), 2, 'revision tăng lên 2');
select is(pg_temp.reason(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001", "updatedAt": 1797386585000, "testTitle": "Bản cũ"}'))))), 'stale_snapshot',
          'ảnh chụp cũ hơn KHÔNG ghi đè bản mới');
select is(pg_temp.reason(pg_temp.push('session', eos_test.wrap(jsonb_build_array(eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001", "updatedAt": 1797386999000, "testTitle": "Máy 2"}'))), 'dev2')), 'revision_required',
          'thiết bị khác không có baseRevision → revision_required (không dùng đồng hồ client để thắng)');
select is((pg_temp.push('session', jsonb_build_array(jsonb_build_object('record', eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001", "updatedAt": 1797386999000, "testTitle": "Máy 2"}'), 'baseRevision', 1)), 'dev2') -> 'rejected' -> 0 ->> 'currentRevision'),
          '2', 'baseRevision cũ → revision_conflict kèm currentRevision');
select is(pg_temp.push('session', jsonb_build_array(jsonb_build_object('record', eos_test.session((select v::uuid from ctx where k = 's'),
          p_over => '{"resultId": "50000001", "updatedAt": 1797386999000, "testTitle": "Máy 2"}'), 'baseRevision', 2)), 'dev2') -> 'counts' ->> 'accepted',
          '1', 'baseRevision đúng → chấp nhận (optimistic concurrency)');
select is(pg_temp.reason(pg_temp.push('session', jsonb_build_array(jsonb_build_object('record', eos_test.session((select v::uuid from ctx where k = 's'), 'EXAM', 'ACTIVE',
          p_over => '{"resultId": "50000001", "updatedAt": 1797387999000}'), 'baseRevision', 3)), 'dev2')), 'status_regression',
          'không hạ phiên COMPLETED về ACTIVE');

-- Kiến thức
select is(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('collocation', 'Take part in.', '{"tags":["TOEIC","toeic ","Part 5"]}')))) -> 'counts' ->> 'accepted',
          '1', 'kiến thức của người dùng được nhận');
select is((select count(*)::int from eos.knowledge_tags), 2, 'thẻ chuẩn hoá không phân biệt hoa thường/khoảng trắng (TOEIC = toeic)');
select is(pg_temp.reason(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('collocation', '  take   PART in ')))) ), 'duplicate_knowledge',
          'trùng kiến thức (schema 1.2.0, cùng loại + tiêu đề chuẩn hoá) bị từ chối');
select is(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('collocation', 'take part in', '{"schemaVersion":"1.1.0"}')))) -> 'counts' ->> 'accepted',
          '1', 'dữ liệu cũ < 1.2.0 trùng vẫn được nhận (không mất dữ liệu lịch sử)');
select is((select entries::int from eos.v_knowledge_duplicates), 2, 'trùng lịch sử hiển thị trong v_knowledge_duplicates (không tự gộp)');
select is(pg_temp.reason(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('tip', 'AI tip', '{"origin":"ai"}'))))), 'invalid_field:origin',
          'không nhận kiến thức không do người dùng tạo');
select is(pg_temp.reason(pg_temp.push('knowledge', eos_test.wrap(jsonb_build_array(eos_test.knowledge('tip', 'x', '{"fields":{"correctAnswer":"B"}}'))))), 'sensitive_field',
          'trường đáp án trong fields bị từ chối');

-- Ghi chú & câu cần ôn
select is(pg_temp.reason(pg_temp.push('note', eos_test.wrap(jsonb_build_array(jsonb_build_object('noteId', gen_random_uuid(), 'sessionId', gen_random_uuid(),
          'scope', 'session', 'text', repeat('x', 5001), 'createdAt', 1797386581000, 'updatedAt', 1797386581000))))), 'invalid_field:text', 'ghi chú > 5000 ký tự bị từ chối');
select is(pg_temp.reason(pg_temp.push('review_item', eos_test.wrap(jsonb_build_array(jsonb_build_object('reviewItemId', '50000001:n3', 'sessionId', gen_random_uuid(),
          'status', 'todo', 'errorCategory', 'LAZY', 'createdAt', 1797386581000, 'updatedAt', 1797386581000))))), 'invalid_field:errorCategory', 'loại lỗi ngoài danh mục bị từ chối');

select * from finish();
rollback;
