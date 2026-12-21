-- Nhóm R — WP1.1 Remediation & Security Hardening (migration 0011 đã sửa). Dữ liệu 100% tổng hợp.
-- F-01 nhật ký chỉ-thêm vs xoá thiết bị / xoá tài khoản / xoá auth.users (ngoại lệ hẹp, mọi UPDATE nội dung vẫn bị chặn);
-- F-02 kẹp 3650 ngày, số an toàn, thời điểm hợp lệ; F-05 provenance dạng chuẩn; F-07 testData tách biệt và đơn điệu;
-- F-09 upgradeRecommended chỉ khi đã có bản phát hành. (F-06 đồng thời: tests/node/wp1_1_concurrency.test.js.)
begin;
\ir _helpers.psql
select plan(50);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.v(p text) returns text language sql as $$ select v from ctx where k = p $$;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = pg_temp.v('a')::uuid));
insert into ctx select 'b', uid::text from eos_test.ready_user();
insert into ctx values ('bdev', (select device_id::text from eos.devices where user_id = pg_temp.v('b')::uuid));
insert into ctx select 'c', uid::text from eos_test.ready_user();
insert into ctx values ('cdev', (select device_id::text from eos.devices where user_id = pg_temp.v('c')::uuid));
insert into ctx values ('kn', gen_random_uuid()::text), ('kb', gen_random_uuid()::text), ('kc', gen_random_uuid()::text),
                       ('kp', gen_random_uuid()::text), ('kt', gen_random_uuid()::text), ('kx', gen_random_uuid()::text),
                       ('r1', gen_random_uuid()::text), ('rt', gen_random_uuid()::text), ('inst', gen_random_uuid()::text);

create function pg_temp.push(p_records jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_entity_snapshots(pg_temp.v(p_dev)::uuid, gen_random_uuid(), 'knowledge', p_records)
$$;
create function pg_temp.push1(p_rec jsonb, p_base int default null, p_dev text default 'dev') returns jsonb language sql as $$
  select pg_temp.push(jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('record', p_rec, 'baseRevision', p_base))), p_dev)
$$;
create function pg_temp.reason(p jsonb) returns text language sql as $$ select p -> 'rejected' -> 0 ->> 'reason' $$;
create function pg_temp.acc(p jsonb) returns int language sql as $$ select (p -> 'counts' ->> 'accepted')::int $$;
create function pg_temp.k13(p_id text, p_title text, p_over jsonb default '{}') returns jsonb language sql as $$
  select eos_test.knowledge('vocabulary', p_title, jsonb_build_object('knowledgeId', p_id::uuid, 'schemaVersion', '1.3.0',
    'fields', jsonb_build_object('term', p_title), 'senseKey', '', 'context', null, 'provenance', null, 'reviewState', 'confirmed',
    'learningStatus', 'new') || p_over)
$$;
create function pg_temp.rev(p_id text, p_k text, p_grade text, p_at bigint, p_seq int, p_over jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('reviewId', p_id::uuid, 'knowledgeId', p_k::uuid, 'kind', 'graded', 'grade', p_grade, 'status', null,
    'reviewedAt', p_at, 'installId', pg_temp.v('inst')::uuid, 'clientSeq', p_seq, 'effectiveAt', null, 'clockSkew', false,
    'schemaVersion', '1.3.0', 'createdAt', p_at, 'testData', false) || p_over
$$;
create function pg_temp.now_ms() returns bigint language sql as $$ select floor(extract(epoch from now()) * 1000)::bigint $$;
create function pg_temp.pushlog(p_entries jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_review_log(pg_temp.v(p_dev)::uuid, gen_random_uuid(), p_entries)
$$;
-- n lượt ôn cách nhau 1 ngày theo mẫu ('g','h','a' lặp), thời điểm hợp lệ cố định.
create function pg_temp.series(p_pattern text, p_n int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('reviewId', 'r' || lpad(i::text, 6, '0'), 'kind', 'graded',
    'grade', case substr(p_pattern, (i % length(p_pattern)) + 1, 1) when 'g' then 'good' when 'h' then 'hard' else 'again' end,
    'reviewedAt', 1797386581000 + i::bigint * 86400000, 'installId', 'x', 'clientSeq', i + 1) order by i), '[]')
  from generate_series(0, p_n - 1) i
$$;
-- ADR-0007 (SRS v2): n lượt ĐÚNG HẠN — lượt 0 ở t0, lượt i ở dueAt sau lượt i−1 (không lượt nào là ôn sớm) → giữ độ phủ phép tính kẹp.
create function pg_temp.ontime(p_pattern text, p_n int) returns jsonb language plpgsql as $$
declare es jsonb := '[]'; at bigint := 1797386581000; i int;
begin
  for i in 0 .. p_n - 1 loop
    es := es || jsonb_build_array(jsonb_build_object('reviewId', 'r' || lpad(i::text, 6, '0'), 'kind', 'graded',
      'grade', case substr(p_pattern, (i % length(p_pattern)) + 1, 1) when 'g' then 'good' when 'h' then 'hard' else 'again' end,
      'reviewedAt', at, 'installId', 'x', 'clientSeq', i + 1));
    at := (eos.srs_replay(es) -> 'srs' ->> 'dueAt')::bigint;
  end loop;
  return es;
end $$;
-- Ảnh nội dung nhật ký của một người dùng, KHÔNG gồm source_device_id (để so trước/sau xoá thiết bị).
create function pg_temp.log_digest(p_uid text) returns text language sql as $$
  select md5(coalesce(string_agg((to_jsonb(r) - 'source_device_id')::text, '|' order by r.review_id), ''))
  from eos.knowledge_review_log r where r.user_id = p_uid::uuid
$$;

-- ------------------------------------------------------------------ chuẩn bị: A, B, C mỗi người 1 mục + 2 lượt ôn
select eos_test.login(pg_temp.v('a')::uuid);
select pg_temp.push1(pg_temp.k13(pg_temp.v('kn'), 'alpha'));
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('r1'), pg_temp.v('kn'), 'good', pg_temp.now_ms() - 2 * 86400000, 1),
                                         pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms() - 86400000, 2)));
insert into ctx values ('dev2', eos.register_device('Thiết bị thứ hai', '0.4.0', '1.3.0')::text);
select eos_test.login(pg_temp.v('b')::uuid);
select pg_temp.push1(pg_temp.k13(pg_temp.v('kb'), 'beta'), null, 'bdev');
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kb'), 'good', pg_temp.now_ms() - 86400000, 1)), 'bdev');
select eos_test.login(pg_temp.v('c')::uuid);
select pg_temp.push1(pg_temp.k13(pg_temp.v('kc'), 'gamma'), null, 'cdev');
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kc'), 'hard', pg_temp.now_ms() - 86400000, 1)), 'cdev');
select eos_test.logout();

-- ------------------------------------------------------------------ R1 (F-01) bất biến vẫn giữ
select ok((select prosecdef and 'search_path=""' = any(proconfig) from pg_proc where oid = 'eos.trg_review_log_append_only()'::regprocedure),
          'trigger chỉ-thêm: SECURITY DEFINER + search_path rỗng');
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('a')::uuid and source_device_id = pg_temp.v('dev')::uuid), 2,
          'chuẩn bị: 2 lượt ôn của A gắn thiết bị nguồn');
select throws_ok(format($$ update eos.knowledge_review_log set source_device_id = null where user_id = %L $$, pg_temp.v('a')),
                 '42501', 'eos:review_log_append_only', 'chủ DB: null hoá thiết bị nguồn khi thiết bị CÒN tồn tại → bị chặn');
select throws_ok(format($$ update eos.knowledge_review_log set source_device_id = %L where user_id = %L $$, pg_temp.v('dev2'), pg_temp.v('a')),
                 '42501', 'eos:review_log_append_only', 'chủ DB: đổi sang thiết bị khác → bị chặn');
select throws_ok(format($$ update eos.knowledge_review_log set received_at = now() where user_id = %L $$, pg_temp.v('a')),
                 '42501', 'eos:review_log_append_only', 'chủ DB: sửa cột siêu dữ liệu → bị chặn');
select eos_test.as_service();
select throws_ok($$ update eos.knowledge_review_log set grade = 'again' $$, '42501', 'eos:review_log_append_only',
                 'service_role: sửa grade → bị chặn');
select eos_test.login(pg_temp.v('a')::uuid);
select throws_ok($$ update eos.knowledge_review_log set grade = 'again' $$, '42501', null, 'authenticated: không có quyền UPDATE');
select throws_ok($$ delete from eos.knowledge_review_log $$, '42501', null, 'authenticated: không có quyền DELETE trực tiếp');
select eos_test.logout();
-- UPDATE ở độ sâu trigger > 1 nhưng KHÔNG phải hành động RI (thiết bị còn tồn tại / đổi nội dung) → vẫn bị chặn.
create temp table pg_temp.poke (what text);
create function pg_temp.poke_fn() returns trigger language plpgsql as $$
begin
  if new.what = 'null_src' then
    update eos.knowledge_review_log set source_device_id = null where user_id = (select v from ctx where k = 'a')::uuid;
  else
    update eos.knowledge_review_log set grade = 'again', source_device_id = null where user_id = (select v from ctx where k = 'a')::uuid;
  end if;
  return new;
end $$;
create trigger poke_t after insert on pg_temp.poke for each row execute function pg_temp.poke_fn();
select throws_ok($$ insert into pg_temp.poke values ('null_src') $$, '42501', 'eos:review_log_append_only',
                 'độ sâu trigger 2, thiết bị còn tồn tại → bị chặn (không dựa riêng pg_trigger_depth)');
select throws_ok($$ insert into pg_temp.poke values ('grade') $$, '42501', 'eos:review_log_append_only',
                 'độ sâu trigger 2, đổi grade kèm null hoá → bị chặn');

-- ------------------------------------------------------------------ R2 (F-01) xoá thiết bị / tài khoản / auth.users thành công
insert into ctx values ('digest_a', pg_temp.log_digest(pg_temp.v('a')));
select lives_ok(format($$ delete from eos.devices where user_id = %L and device_id = %L $$, pg_temp.v('a'), pg_temp.v('dev')),
                'xoá thiết bị nguồn của nhật ký ôn → thành công');
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('a')::uuid and source_device_id is null), 2,
          'nhật ký giữ nguyên số dòng, chỉ mất liên kết thiết bị');
select is(pg_temp.log_digest(pg_temp.v('a')), pg_temp.v('digest_a'), 'nội dung nhật ký (mọi cột trừ source_device_id) không đổi');
select is((select grade from eos.knowledge_review_log where review_id = pg_temp.v('r1')::uuid), 'good', 'grade lượt ôn giữ nguyên');
select throws_ok(format($$ update eos.knowledge_review_log set grade = 'again' where user_id = %L $$, pg_temp.v('a')),
                 '42501', 'eos:review_log_append_only', 'sau khi xoá thiết bị: vẫn không sửa được nội dung');
select eos_test.login(pg_temp.v('b')::uuid);
select lives_ok($$ select eos.delete_my_account_data('DELETE_MY_ACCOUNT') $$, 'B xoá dữ liệu tài khoản khi có nhật ký ôn → thành công');
select eos_test.logout();
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('b')::uuid), 0, 'nhật ký của B bị xoá sạch');
select is((select count(*)::int from eos.devices where user_id = pg_temp.v('b')::uuid), 0, 'thiết bị của B bị xoá');
select lives_ok(format($$ delete from auth.users where id = %L $$, pg_temp.v('c')), 'xoá auth.users (Admin/Dashboard) khi có nhật ký ôn → thành công');
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('c')::uuid)
          + (select count(*)::int from eos.profiles where user_id = pg_temp.v('c')::uuid), 0, 'cascade sạch nhật ký + hồ sơ của C');
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('a')::uuid), 2, 'không ảnh hưởng người dùng khác (A)');

-- ------------------------------------------------------------------ R3 (F-02) số an toàn + kẹp 3650 + thời điểm hợp lệ
select is((select value from eos.db_meta where key = 'srs_max_interval_days'), '3650', 'db_meta srs_max_interval_days = 3650 (= JS)');
select is((eos.srs_replay(pg_temp.ontime('g', 10)) -> 'srs' ->> 'intervalDays')::int, 3650, '10 good đúng hạn → chạm trần 3650 (trước F-02: tràn 18 673 833 ở 19 lượt)');
select is((eos.srs_replay(pg_temp.ontime('g', 16)) -> 'srs' ->> 'intervalDays')::int, 3650, '16 good đúng hạn (tới năm ~2088) → không tràn int4, giữ 3650');
select is(eos.srs_replay(pg_temp.series('g', 10000)) -> 'srs' ->> 'reviewCount', '10000', '10 000 good cách 1 ngày → không tràn, ghi nhận đủ 10 000 lượt (v2: lượt sớm không giãn)');
select is((eos.srs_replay(pg_temp.ontime('gggggh', 12)) -> 'srs' ->> 'intervalDays')::int, 3650, 'hard đúng hạn sau mức kẹp vẫn ≤ 3650');
select ok((select bool_and((eos.srs_replay(pg_temp.series(p, n)) -> 'srs' ->> 'intervalDays')::int between 1 and 3650)
           from (values ('gha', 100), ('ggggh', 250), ('gggga', 1000), ('ghhga', 25)) t(p, n)), 'chuỗi hỗn hợp: khoảng luôn trong [1, 3650]');
select throws_ok($$ select eos.srs_replay('[{"reviewId":"a","kind":"graded","grade":"good","reviewedAt":1,"installId":"x","clientSeq":1}]') $$,
                 '22023', 'eos:invalid_review_time', 'reviewedAt trước năm 2000 → lỗi');
select throws_ok($$ select eos.srs_replay('[{"reviewId":"a","kind":"graded","grade":"good","reviewedAt":4102444800001,"installId":"x","clientSeq":1}]') $$,
                 '22023', 'eos:invalid_review_time', 'reviewedAt sau năm 2100 → lỗi');
select ok((eos.srs_replay(pg_temp.series('g', 10000)) -> 'srs' ->> 'dueAt')::bigint <= 4102444800000 + 3650::bigint * 86400000,
          'dueAt ≤ 2100-01-01 + 3650 ngày');

-- ------------------------------------------------------------------ R4 (F-05) provenance dạng chuẩn
-- thiết bị 'dev' của A đã bị xoá ở R2 → các bước sau dùng thiết bị thứ hai.
update ctx set v = pg_temp.v('dev2') where k = 'dev';
select eos_test.login(pg_temp.v('a')::uuid);
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kp'), 'provenance r4', jsonb_build_object('origin', 'import',
          'provenance', '{"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":false,"ruleId":null,"signal":null}'::jsonb)))),
          1, 'provenance có khoá null được nhận');
select is((select provenance from eos.knowledge_entries where knowledge_id = pg_temp.v('kp')::uuid),
          '{"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":false}'::jsonb, 'lưu dạng chuẩn: không khoá null');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kp'), 'provenance r4', jsonb_build_object('origin', 'import', 'updatedAt', 1797386582000,
          'provenance', '{"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":true}'::jsonb)), 1)),
          1, 'gửi lại không có khoá (≡ null) + editedByUser true → nhận, không bị chặn nhầm');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(pg_temp.v('kp'), 'provenance r4', jsonb_build_object('origin', 'import', 'updatedAt', 1797386583000,
          'provenance', '{"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":true,"ruleId":"r.1"}'::jsonb)), 2)),
          'provenance_immutable', 'thêm ruleId có giá trị → provenance_immutable (bất biến giữ nguyên)');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kp'), 'provenance r4', jsonb_build_object('origin', 'import', 'updatedAt', 1797386584000,
          'provenance', '{"generator":"import","generatorVersion":"1.0.0","createdAt":1797386400000,"editedByUser":false,"signal":null}'::jsonb)), 2)),
          1, 'gửi editedByUser false sau khi đã true → nhận nhưng…');
select is((select provenance ->> 'editedByUser' from eos.knowledge_entries where knowledge_id = pg_temp.v('kp')::uuid), 'true', '…editedByUser giữ true (đơn điệu)');

-- ------------------------------------------------------------------ R5 (F-07) testData tách biệt + đơn điệu
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('r1'), pg_temp.v('kn'), 'good', pg_temp.now_ms() - 2 * 86400000, 1,
          '{"testData":true}')))), 'review_conflict', 'cùng reviewId, false → true → review_conflict (testData nằm trong content_hash)');
select ok((select (p -> 'rejected' -> 0 ->> 'reason') = 'test_data_mismatch' and not (p -> 'rejected' -> 0 ->> 'retryable')::boolean
           from (select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'again', pg_temp.now_ms(), 3,
           '{"testData":true}'))) p) x), 'lượt ôn testData trên mục học thật → test_data_mismatch (không thử lại)');
select pg_temp.push1(pg_temp.k13(pg_temp.v('kt'), 'mục test r5', '{"testData":true,"testDataReason":"synthetic"}'));
select is(pg_temp.acc(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('rt'), pg_temp.v('kt'), 'good', pg_temp.now_ms() - 1000, 4, '{"testData":true}')))),
          1, 'lượt ôn test trên mục test → nhận');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('rt'), pg_temp.v('kt'), 'good', pg_temp.now_ms() - 1000, 4, '{"testData":false}')))),
          'review_conflict', 'cùng reviewId, true → false → review_conflict (không âm thầm biến test thành thật)');
select is((eos.knowledge_srs_replay(pg_temp.v('kt')::uuid) -> 'srs' ->> 'reviewCount')::int, 1, 'SRS của mục test tính lượt test của chính nó');
select is((select coalesce(sum(entries), 0)::int from eos.v_knowledge_progress), (select count(*)::int from eos.knowledge_entries where not test_data),
          'v_knowledge_progress không đếm mục testData');
-- mục cha đổi false → true: nhật ký thật vẫn được phát lại cho mục (giờ là test), mục rời khỏi thống kê
select pg_temp.push1(pg_temp.k13(pg_temp.v('kx'), 'mục đổi cờ'));
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kx'), 'good', pg_temp.now_ms() - 3000, 5),
                                         pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kx'), 'good', pg_temp.now_ms() - 2000, 6)));
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kx'), 'mục đổi cờ', '{"testData":true,"testDataReason":"synthetic","updatedAt":1797386590000}'), 1)),
          1, 'mục cha false → true được nhận');
select is((eos.knowledge_srs_replay(pg_temp.v('kx')::uuid) -> 'srs' ->> 'reviewCount')::int, 2, 'mục cha thành test: SRS vẫn gồm 2 lượt của nó');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kx'), 'mục đổi cờ', '{"testData":false,"updatedAt":1797386591000}'), 2)), 1,
          'gửi lại testData false (true → false)…');
select ok((select test_data from eos.knowledge_entries where knowledge_id = pg_temp.v('kx')::uuid)
          and (select coalesce(sum(entries), 0)::int from eos.v_knowledge_progress) = (select count(*)::int from eos.knowledge_entries where not test_data),
          '…cờ testData của mục giữ true (đơn điệu) và mục không quay lại thống kê');

-- ------------------------------------------------------------------ R6 (F-09) chỉ đề xuất nâng cấp khi đã có bản phát hành
insert into ctx values ('adev', eos.register_device('Thiết bị 0.3.1', '0.3.1', '1.2.0')::text);
select is(eos.sync_status(pg_temp.v('adev')::uuid) -> 'upgradeRecommended', 'false'::jsonb, 'mặc định (chưa có bản phát hành): không đề xuất');
select is(eos.sync_status(pg_temp.v('adev')::uuid) -> 'recommendedExtensionVersion', 'null'::jsonb, 'recommendedExtensionVersion = null');
select eos_test.logout();
update eos.db_meta set value = '0.4.0' where key = 'extension_recommended_version';
select eos_test.login(pg_temp.v('a')::uuid);
select is(eos.sync_status(pg_temp.v('adev')::uuid) -> 'upgradeRecommended', 'true'::jsonb, 'đã đặt bản 0.4.0: thiết bị 0.3.1 → đề xuất (cơ chế vẫn giữ)');
select is(eos.sync_status(pg_temp.v('dev2')::uuid) -> 'upgradeRecommended', 'false'::jsonb, 'thiết bị đã 0.4.0 → không đề xuất');

select * from finish();
rollback;
