-- Nhóm S — Phase 6B WP4 (Track B): migration 0013 — kéo nhật ký ôn, kho kiến thức cho web, xoá kiến thức theo bộ lọc. Dữ liệu tổng hợp.
begin;
\ir _helpers.psql
select plan(34);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.v(p text) returns text language sql as $$ select v from ctx where k = p $$;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = pg_temp.v('a')::uuid));
insert into ctx select 'b', uid::text from eos_test.ready_user();
insert into ctx values ('bdev', (select device_id::text from eos.devices where user_id = pg_temp.v('b')::uuid));
insert into ctx values ('k1', gen_random_uuid()::text), ('k2', gen_random_uuid()::text), ('k3', gen_random_uuid()::text),
                       ('k4', gen_random_uuid()::text), ('kb', gen_random_uuid()::text), ('inst', gen_random_uuid()::text);

create function pg_temp.k13(p_id text, p_type text, p_title text, p_created bigint, p_over jsonb default '{}') returns jsonb language sql as $$
  select eos_test.knowledge(p_type, p_title, jsonb_build_object('knowledgeId', p_id::uuid, 'schemaVersion', '1.3.0',
    'fields', jsonb_build_object('term', p_title, 'meaning', 'nghĩa tổng hợp'), 'senseKey', '', 'context', null, 'provenance', null,
    'reviewState', 'confirmed', 'learningStatus', 'new', 'createdAt', p_created, 'updatedAt', p_created) || p_over)
$$;
create function pg_temp.push(p_recs jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_entity_snapshots(pg_temp.v(p_dev)::uuid, gen_random_uuid(), 'knowledge', eos_test.wrap(p_recs))
$$;
create function pg_temp.rev(p_k text, p_seq int, p_at bigint) returns jsonb language sql as $$
  select jsonb_build_object('reviewId', gen_random_uuid(), 'knowledgeId', p_k::uuid, 'kind', 'graded', 'grade', 'good', 'status', null,
    'reviewedAt', p_at, 'installId', pg_temp.v('inst')::uuid, 'clientSeq', p_seq, 'effectiveAt', null, 'clockSkew', false,
    'schemaVersion', '1.3.0', 'createdAt', p_at, 'testData', false)
$$;
create function pg_temp.pushlog(p_entries jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_review_log(pg_temp.v(p_dev)::uuid, gen_random_uuid(), p_entries)
$$;
-- 2026-12-01, 2026-12-10, 2026-12-15 (UTC, ms)
insert into ctx values ('d1', '1796083200000'), ('d10', '1796860800000'), ('d15', '1797292800000');

-- ------------------------------------------------------------------ chuẩn bị
select eos_test.login(pg_temp.v('a')::uuid);
select is((pg_temp.push(jsonb_build_array(
  pg_temp.k13(pg_temp.v('k1'), 'vocabulary', 'The Address', pg_temp.v('d1')::bigint, '{"senseKey":"n. địa chỉ"}'),
  pg_temp.k13(pg_temp.v('k2'), 'idiom', 'give someone a hand', pg_temp.v('d10')::bigint),
  pg_temp.k13(pg_temp.v('k3'), 'vocabulary', 'invoice', pg_temp.v('d15')::bigint),
  pg_temp.k13(pg_temp.v('k4'), 'grammar', 'present perfect', pg_temp.v('d10')::bigint, '{"fields":{"pattern":"have + V3"}}'))) -> 'counts' ->> 'accepted'),
  '4', 'A: 4 mục 1.3 được nhận');
select is((pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('k1'), 1, pg_temp.v('d10')::bigint),
  pg_temp.rev(pg_temp.v('k2'), 2, pg_temp.v('d10')::bigint + 1000), pg_temp.rev(pg_temp.v('k3'), 3, pg_temp.v('d15')::bigint),
  pg_temp.rev(pg_temp.v('k1'), 4, pg_temp.v('d15')::bigint + 1000))) -> 'counts' ->> 'accepted'), '4', 'A: 4 lượt ôn được nhận');
select eos_test.login(pg_temp.v('b')::uuid);
select pg_temp.push(jsonb_build_array(pg_temp.k13(pg_temp.v('kb'), 'vocabulary', 'invoice', pg_temp.v('d15')::bigint)), 'bdev');
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('kb'), 1, pg_temp.v('d15')::bigint)), 'bdev');

-- ------------------------------------------------------------------ S1 pull_review_log
select eos_test.login(pg_temp.v('a')::uuid);
select is(jsonb_array_length(eos.pull_review_log(0, 100) -> 'items'), 4, 'S1: A thấy đúng 4 lượt ôn của mình (không thấy của B)');
select ok((select bool_and((i -> 'record' ->> 'knowledgeId') <> pg_temp.v('kb')) from jsonb_array_elements(eos.pull_review_log(0, 100) -> 'items') i),
  'S1: không có lượt ôn của người dùng khác');
select ok((select bool_and((x.i ->> 'changeSeq')::bigint > coalesce((y.i ->> 'changeSeq')::bigint, 0))
           from jsonb_array_elements(eos.pull_review_log(0, 100) -> 'items') with ordinality x(i, o)
           left join jsonb_array_elements(eos.pull_review_log(0, 100) -> 'items') with ordinality y(i, o) on y.o = x.o - 1),
  'S1: tăng dần theo changeSeq');
select is((select count(*)::int from jsonb_object_keys((eos.pull_review_log(0, 1) -> 'items' -> 0 -> 'record'))),
  12, 'S1: bản ghi đúng hình dạng client (12 khoá, không có nội dung câu hỏi/đáp án)');
select is(eos.pull_review_log(0, 2) -> 'hasMore', 'true'::jsonb, 'S1: phân trang — trang 1 (2/4) còn tiếp');
select is(jsonb_array_length(eos.pull_review_log((eos.pull_review_log(0, 2) ->> 'nextCursor')::bigint, 2) -> 'items'), 2, 'S1: trang 2 có 2 mục');
select is(eos.pull_review_log((eos.pull_review_log(0, 2) ->> 'nextCursor')::bigint, 2) -> 'hasMore', 'false'::jsonb, 'S1: trang 2 là trang cuối');
select is(jsonb_array_length(eos.pull_review_log((eos.pull_review_log(0, 100) ->> 'nextCursor')::bigint, 100) -> 'items'), 0, 'S1: hết dữ liệu → rỗng, con trỏ giữ nguyên');
select throws_ok($$ select eos.pull_review_log(-1, 10) $$, '22023', 'eos:invalid_cursor', 'S1: con trỏ âm bị từ chối');
select is(jsonb_array_length(eos.pull_review_log(0, 100000) -> 'items'), 4, 'S1: limit bị kẹp (≤ 500), không lỗi');

-- ------------------------------------------------------------------ S2 list_my_knowledge (web chỉ đọc)
select is(jsonb_array_length(eos.list_my_knowledge(0, 50) -> 'items'), 4, 'S2: 4 mục, gồm cả loại 1.3 (idiom)');
select is((select i -> 'record' ->> 'normalizedKey' from jsonb_array_elements(eos.list_my_knowledge(0, 50) -> 'items') i where i ->> 'key' = pg_temp.v('k1')),
  'address', 'S2: normalizedKey (N3: bỏ mạo từ) có trong bản web');
select is((select i -> 'record' ->> 'senseKey' from jsonb_array_elements(eos.list_my_knowledge(0, 50) -> 'items') i where i ->> 'key' = pg_temp.v('k1')),
  'n. địa chỉ', 'S2: senseKey có trong bản web');
select is((select i -> 'record' ->> 'normalizedKey' from jsonb_array_elements(eos.list_my_knowledge(0, 50) -> 'items') i where i ->> 'key' = pg_temp.v('k2')),
  'give sb a hand', 'S2: N4 placeholder');
select is(eos.list_my_knowledge(0, 50) ->> 'knowledgeShape', '1.3.0', 'S2: hình dạng 1.3');
select is(jsonb_array_length(eos.list_my_knowledge(0, 2) -> 'items'), 2, 'S2: phân trang giữ nguyên thứ tự/giới hạn của pull_entities');

-- ------------------------------------------------------------------ S3 delete_my_knowledge_by_filter
select throws_ok($$ select eos.delete_my_knowledge_by_filter(array['idiom'], null, null, 'yes') $$, '22023', 'eos:confirmation_required', 'S3: thiếu xác nhận');
select throws_ok($$ select eos.delete_my_knowledge_by_filter(null, null, null, 'DELETE_KNOWLEDGE_SELECTION') $$, '22023', 'eos:filter_required',
  'S3: không có điều kiện nào → từ chối (xoá toàn bộ có hàm riêng)');
select throws_ok($$ select eos.delete_my_knowledge_by_filter(array['quiz'], null, null, 'DELETE_KNOWLEDGE_SELECTION') $$, '22023', 'eos:invalid_types', 'S3: loại lạ');
select throws_ok($$ select eos.delete_my_knowledge_by_filter(null, '2026-12-10', '2026-12-01', 'DELETE_KNOWLEDGE_SELECTION') $$, '22023', 'eos:invalid_range', 'S3: from ≥ to');
select is((eos.delete_my_knowledge_by_filter(array['idiom'], null, null, 'DELETE_KNOWLEDGE_SELECTION') ->> 'deleted')::int, 1, 'S3: xoá theo loại (idiom) → 1');
select is((eos.delete_my_knowledge_by_filter(array['vocabulary'], '2026-12-01', '2026-12-10', 'DELETE_KNOWLEDGE_SELECTION') ->> 'deleted')::int, 1,
  'S3: loại + khoảng [from, to) → chỉ mục tạo 01/12 (mục 15/12 giữ lại)');
select is((select count(*)::int from eos.knowledge_entries where user_id = pg_temp.v('a')::uuid), 2, 'S3: còn 2 mục (invoice 15/12, grammar 10/12)');
select is((select count(*)::int from eos.knowledge_review_log where user_id = pg_temp.v('a')::uuid), 1, 'S3: nhật ký ôn của mục đã xoá bị xoá theo (cascade)');
select is((select count(*)::int from eos.data_tombstones where user_id = pg_temp.v('a')::uuid and entity_type = 'knowledge'
           and entity_key in (pg_temp.v('k1'), pg_temp.v('k2'))), 2, 'S3: bia mộ cho từng mục đã xoá');
select is(pg_temp.push(jsonb_build_array(pg_temp.k13(pg_temp.v('k2'), 'idiom', 'give someone a hand', pg_temp.v('d10')::bigint))) -> 'rejected' -> 0 ->> 'reason',
  'deleted_on_server', 'S3: thiết bị khác đẩy lại mục đã xoá → deleted_on_server (không hồi sinh)');
select is(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('k1'), 9, pg_temp.v('d15')::bigint))) -> 'rejected' -> 0 ->> 'reason',
  'deleted_on_server', 'S3: lượt ôn muộn của mục đã xoá → deleted_on_server');
select is((eos.delete_my_knowledge_by_filter(null, '2026-12-14', null, 'DELETE_KNOWLEDGE_SELECTION') ->> 'deleted')::int, 1, 'S3: chỉ "từ ngày" → mục 15/12');
select is((select status from eos.privacy_requests where user_id = pg_temp.v('a')::uuid and request_type = 'delete_selected' order by requested_at desc, request_id limit 1),
  'completed', 'S3: ghi sổ yêu cầu quyền riêng tư');
select eos_test.login(pg_temp.v('b')::uuid);
select is((select count(*)::int from eos.knowledge_entries where user_id = pg_temp.v('b')::uuid), 1, 'S3: dữ liệu người dùng B không bị đụng');

-- ------------------------------------------------------------------ S4 quyền
select eos_test.as_anon();
select throws_ok($$ select eos.pull_review_log(0, 10) $$, '42501', null, 'S4: anon không gọi được pull_review_log');
select throws_ok($$ select eos.delete_my_knowledge_by_filter(array['idiom'], null, null, 'DELETE_KNOWLEDGE_SELECTION') $$, '42501', null,
  'S4: anon không gọi được delete_my_knowledge_by_filter');
select eos_test.logout();

select * from finish();
rollback;
