-- Nhóm L — Knowledge Bank 1.3 (migration 0011, Phase 6B WP1). Dữ liệu 100% tổng hợp.
-- Schema + RLS bảng mới, nhiều nghĩa (senseKey), chặn trùng theo (type, normalized_key, sense_key), nguồn gốc/ngữ cảnh,
-- bản nháp bị chặn, quyền sở hữu cột (client 1.2 không làm mất trường 1.3), phép chiếu 1.2 khi kéo, capabilities,
-- nhật ký ôn chỉ-thêm (trùng/xung đột/lệch đồng hồ/bia mộ/giới hạn đồng ý), SRS, xuất/xoá.
begin;
\ir _helpers.psql
select plan(64);

create temp table ctx (k text primary key, v text);
grant all on ctx to public;
create function pg_temp.v(p text) returns text language sql as $$ select v from ctx where k = p $$;
insert into ctx select 'a', uid::text from eos_test.ready_user();
insert into ctx values ('dev', (select device_id::text from eos.devices where user_id = pg_temp.v('a')::uuid));
insert into ctx select 'b', uid::text from eos_test.ready_user();
insert into ctx values ('bdev', (select device_id::text from eos.devices where user_id = pg_temp.v('b')::uuid));
insert into ctx values ('kn', gen_random_uuid()::text), ('kv', gen_random_uuid()::text), ('kr', gen_random_uuid()::text),
                       ('ki', gen_random_uuid()::text), ('kh1', gen_random_uuid()::text), ('kh2', gen_random_uuid()::text),
                       ('r1', gen_random_uuid()::text), ('inst', gen_random_uuid()::text);

create function pg_temp.push(p_records jsonb, p_dev text default 'dev') returns jsonb language sql as $$
  select eos.ingest_entity_snapshots(pg_temp.v(p_dev)::uuid, gen_random_uuid(), 'knowledge', p_records)
$$;
create function pg_temp.push1(p_rec jsonb, p_base int default null) returns jsonb language sql as $$
  select pg_temp.push(jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('record', p_rec, 'baseRevision', p_base))))
$$;
create function pg_temp.reason(p jsonb) returns text language sql as $$ select p -> 'rejected' -> 0 ->> 'reason' $$;
create function pg_temp.acc(p jsonb) returns int language sql as $$ select (p -> 'counts' ->> 'accepted')::int $$;
-- Kiến thức 1.3 tổng hợp hợp lệ.
create function pg_temp.k13(p_id text, p_type text, p_title text, p_over jsonb default '{}') returns jsonb language sql as $$
  select eos_test.knowledge(p_type, p_title, jsonb_build_object('knowledgeId', p_id::uuid, 'schemaVersion', '1.3.0',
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

-- ------------------------------------------------------------------ L1 schema + RLS
select has_table('eos', 'knowledge_review_log', 'bảng nhật ký ôn tồn tại');
select ok((select relrowsecurity from pg_class where oid = 'eos.knowledge_review_log'::regclass), 'RLS bật trên knowledge_review_log');
select ok(has_table_privilege('authenticated', 'eos.knowledge_review_log', 'select')
          and not has_table_privilege('authenticated', 'eos.knowledge_review_log', 'insert')
          and not has_table_privilege('authenticated', 'eos.knowledge_review_log', 'update')
          and not has_table_privilege('authenticated', 'eos.knowledge_review_log', 'delete'), 'authenticated chỉ SELECT (ghi qua hàm)');
select columns_are('eos', 'knowledge_review_log', array['user_id','review_id','knowledge_id','kind','grade','status','reviewed_at',
  'effective_at','clock_skew','install_id','client_seq','content_hash','test_data','schema_version','source_device_id','received_at','change_seq'],
  'cột nhật ký ôn: không có trường nội dung câu hỏi/đáp án');
select ok((select count(*) = 5 from information_schema.columns where table_schema = 'eos' and table_name = 'knowledge_entries'
           and column_name in ('sense_key','normalized_key','context','provenance','learning_status')), '5 cột 1.3 trên knowledge_entries');
select is(eos.classify_schema_version('1.3.0') || '|' || eos.classify_schema_version('1.4.0'), 'known|future_minor', '1.3 là known; 1.4 là tương lai');

-- ------------------------------------------------------------------ L2 nhiều nghĩa + chặn trùng
select eos_test.login(pg_temp.v('a')::uuid);
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kn'), 'vocabulary', 'Address', jsonb_build_object('senseKey', 'n. địa chỉ',
          'fields', jsonb_build_object('term', 'address', 'meaning', 'địa chỉ'),
          'context', jsonb_build_object('text', 'Write your address here.', 'authoredBy', 'user', 'sourceKind', 'own_sentence'))))), 1,
          'nghĩa 1 ("n. địa chỉ") được nhận');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kv'), 'vocabulary', 'to address', '{"senseKey":"v. giải quyết"}'))), 1,
          'nghĩa 2 ("v. giải quyết") của cùng thuật ngữ được nhận — không bị coi là trùng');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'vocabulary', 'The address.', '{"senseKey":"n. địa chỉ"}'))),
          'duplicate_knowledge', 'cùng loại + khoá chuẩn hoá + cùng nghĩa → duplicate_knowledge');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'phrasalVerb', 'address', '{"senseKey":"v. giải quyết"}'))), 1,
          'khác loại (phrasalVerb) → mục riêng');
select is((select normalized_key || '|' || sense_key from eos.knowledge_entries where knowledge_id = pg_temp.v('kv')::uuid), 'address|v. giải quyết',
          'normalized_key sinh từ N1–N4 ("to address" → "address")');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'vocabulary', 'invoice', '{"senseKey":"N. Hoá đơn"}'))),
          'sense_key_not_normalized', 'senseKey chưa chuẩn hoá bị từ chối (không tự sửa khoá)');

-- ------------------------------------------------------------------ L3 validation + quyền riêng tư
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'idiom', 'draft idiom', '{"reviewState":"draft"}'))),
          'draft_not_syncable', 'bản nháp AI không bao giờ được lưu trên máy chủ');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'idiom', 'rejected idiom', '{"reviewState":"rejected"}'))),
          'draft_not_syncable', 'gợi ý bị từ chối không bao giờ được lưu trên máy chủ');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'tip', 'AI tip', '{"origin":"ai"}'))), 'invalid_field:origin',
          'origin "ai" chưa được phép (6D)');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'phrasalVerb', 'put off', '{"origin":"rules"}'))),
          'missing_provenance', 'origin rules thiếu provenance bị từ chối');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kr'), 'phrasalVerb', 'put off', jsonb_build_object('origin', 'rules',
          'provenance', jsonb_build_object('generator', 'rules', 'generatorVersion', 'e0-1', 'ruleId', 'pv.basic', 'inputHash', repeat('a', 64),
                                           'createdAt', 1797386581000, 'signal', 'weak', 'editedByUser', false))))), 1,
          'origin rules có provenance hợp lệ được nhận');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'idiom', 'x1', jsonb_build_object('context',
          jsonb_build_object('text', 'câu đề', 'authoredBy', 'user', 'sourceKind', 'study4_question'))))), 'invalid_context',
          'context từ nguồn STUDY4 không có loại hợp lệ → bị từ chối');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'idiom', 'x2', jsonb_build_object('provenance',
          jsonb_build_object('generator', 'rules'))))), 'unexpected_provenance', 'origin user kèm provenance bị từ chối');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'grammar', 'x3', '{"fields":{"explanation":"lời giải"}}'))),
          'sensitive_field', '"explanation" bị cấm trong fields (dùng usage/tipText)');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(gen_random_uuid()::text, 'idiom', 'x4', '{"srs":{"dueAt":1}}'))), 'unknown_field',
          'trường dẫn xuất (srs) không được gửi lên');
select is(pg_temp.reason(pg_temp.push1(eos_test.knowledge('idiom', 'old client idiom'))), 'invalid_field:type',
          'ảnh chụp 1.2 không được tạo loại mới');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('ki'), 'idiom', 'break the ice'))), 1, 'loại mới (idiom) được nhận ở 1.3');

-- ------------------------------------------------------------------ L4 quyền sở hữu cột / tương thích client 0.3.1
-- Client 0.3.1 (1.2) sửa ghi chú của mục rules qua bản kéo (phép chiếu 1.2: origin 'user', không có trường 1.3).
select is(pg_temp.reason(pg_temp.push1(eos_test.knowledge('collocation', 'break the ice') || jsonb_build_object('knowledgeId', pg_temp.v('ki')::uuid), 1)),
          'type_not_supported_by_client', 'client 1.2 không ghi được lên mục loại mới');
select is(pg_temp.acc(pg_temp.push1((eos.get_entity('knowledge', pg_temp.v('kn')) -> 'record')
          || '{"note":"sửa ở máy cũ","updatedAt":1797386999000}', 1)), 1, 'client 1.2 sửa mục 1.3 bằng phép chiếu → được nhận');
select is((select sense_key || '|' || (context ->> 'text') || '|' || schema_version || '|' || note from eos.knowledge_entries
           where knowledge_id = pg_temp.v('kn')::uuid), 'n. địa chỉ|Write your address here.|1.3.0|sửa ở máy cũ',
          'senseKey/context/schema_version 1.3 được GIỮ; ghi chú 1.2 được nhận');
select ok((select origin = 'rules' and provenance ->> 'ruleId' = 'pv.basic' from eos.knowledge_entries where knowledge_id = pg_temp.v('kr')::uuid),
          'origin/provenance thật không bị phép chiếu 1.2 ghi đè');
select is(pg_temp.reason(pg_temp.push1(pg_temp.k13(pg_temp.v('kr'), 'phrasalVerb', 'put off', '{"origin":"user"}'), 1)), 'origin_immutable',
          'origin bất biến sau khi tạo');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kr'), 'phrasalVerb', 'put off', jsonb_build_object('origin', 'rules',
          'provenance', jsonb_build_object('generator', 'rules', 'generatorVersion', 'e0-1', 'ruleId', 'pv.basic', 'inputHash', repeat('a', 64),
                                           'createdAt', 1797386581000, 'signal', 'weak', 'editedByUser', true),
          'fields', jsonb_build_object('term', 'put off', 'meaning', 'hoãn'), 'updatedAt', 1797387000000)), 1)), 1,
          'người dùng sửa mục rules → editedByUser = true');
select is(pg_temp.acc(pg_temp.push1(pg_temp.k13(pg_temp.v('kr'), 'phrasalVerb', 'put off', jsonb_build_object('origin', 'rules',
          'provenance', jsonb_build_object('generator', 'rules', 'generatorVersion', 'e0-1', 'ruleId', 'pv.basic', 'inputHash', repeat('a', 64),
                                           'createdAt', 1797386581000, 'signal', 'weak', 'editedByUser', false),
          'fields', jsonb_build_object('term', 'put off', 'meaning', 'trì hoãn'), 'updatedAt', 1797387100000)), 2)), 1, 'sửa tiếp với editedByUser=false');
select is((select provenance ->> 'editedByUser' from eos.knowledge_entries where knowledge_id = pg_temp.v('kr')::uuid), 'true',
          'editedByUser chỉ đổi một chiều (không quay về false)');
-- Sửa mục không đổi khoá luôn được, kể cả khi dữ liệu lịch sử đã trùng (1.1.0).
select is(pg_temp.acc(pg_temp.push(jsonb_build_array(
          jsonb_build_object('record', eos_test.knowledge('grammar', 'Hist dup', jsonb_build_object('knowledgeId', pg_temp.v('kh1')::uuid, 'schemaVersion', '1.1.0'))),
          jsonb_build_object('record', eos_test.knowledge('grammar', 'hist dup', jsonb_build_object('knowledgeId', pg_temp.v('kh2')::uuid, 'schemaVersion', '1.1.0')))))), 2,
          'chuẩn bị: 2 mục trùng lịch sử (< 1.2)');
select is(pg_temp.acc(pg_temp.push1(eos_test.knowledge('grammar', 'Hist dup', jsonb_build_object('knowledgeId', pg_temp.v('kh1')::uuid,
          'note', 'sửa không đổi tiêu đề', 'updatedAt', 1797387200000)), 1)), 1,
          'sửa mục (1.2) không đổi tiêu đề không bị chặn bởi bản trùng lịch sử');

select ok(exists (select 1 from eos.v_knowledge_progress where user_id = pg_temp.v('a')::uuid and display_status = 'incomplete'),
          'v_knowledge_progress: idiom chưa có nghĩa → "Chờ bổ sung" (dẫn xuất, không lưu)');

-- ------------------------------------------------------------------ L5 kéo: phép chiếu 1.2 / hình dạng 1.3 / capabilities
select ok((select bool_and((i -> 'record' ->> 'type') = any (eos.knowledge_types_v12()) and (i -> 'record' ->> 'origin') = 'user'
                           and not (i -> 'record' ? 'senseKey') and (i -> 'record' ->> 'schemaVersion') <> '1.3.0')
           from jsonb_array_elements(eos.pull_entities('knowledge', 0, 200) -> 'items') i),
          'pull 3 tham số (backend 0.1): chỉ loại 1.2, origin user, không trường 1.3, schemaVersion ≤ 1.2');
select is((eos.pull_entities('knowledge', 0, 200) ->> 'nextCursor')::bigint,
          (select max(change_seq) from eos.knowledge_entries where user_id = pg_temp.v('a')::uuid), 'con trỏ tiến qua cả dòng bị ẩn (không kẹt)');
select is((select count(*)::int from jsonb_array_elements(eos.pull_entities('knowledge',
           (select change_seq - 1 from eos.knowledge_entries where knowledge_id = pg_temp.v('ki')::uuid), 1) -> 'items')), 0,
          'trang chỉ chứa dòng ẩn → items rỗng nhưng con trỏ vẫn tiến');
select is((eos.pull_entities('knowledge', (select change_seq - 1 from eos.knowledge_entries where knowledge_id = pg_temp.v('ki')::uuid), 1) ->> 'nextCursor')::bigint,
          (select change_seq from eos.knowledge_entries where knowledge_id = pg_temp.v('ki')::uuid), 'nextCursor = change_seq của dòng ẩn');
select ok((select bool_or(i -> 'record' ->> 'type' = 'idiom') and bool_and(i -> 'record' ->> 'schemaVersion' = '1.3.0' and i -> 'record' ? 'senseKey')
           from jsonb_array_elements(eos.pull_entities('knowledge', 0, 200, '1.3.0') -> 'items') i), 'pull 4 tham số (client 1.3): đủ loại + trường 1.3');
select is((select i -> 'record' ->> 'origin' from jsonb_array_elements(eos.pull_entities('knowledge', 0, 200, '1.3.0') -> 'items') i
           where i ->> 'key' = pg_temp.v('kr')), 'rules', 'hình dạng 1.3 trả origin thật');
select ok(eos.get_entity('knowledge', pg_temp.v('ki')) is null and eos.get_entity('knowledge', pg_temp.v('ki'), '1.3.0') -> 'record' ->> 'type' = 'idiom',
          'get_entity: client cũ không thấy loại mới; client 1.3 thấy');
select is(eos.sync_status(pg_temp.v('dev')::uuid) -> 'capabilities',
          '{"knowledgeSchema":"1.3.0","reviewLog":true,"knowledgePull":"legacy_1_2"}'::jsonb, 'capabilities báo cho client 1.3');
select ok(not (eos.sync_status(pg_temp.v('dev')::uuid) ->> 'upgradeRecommended')::boolean,
          'thiết bị 1.2: CHƯA có bản phát hành tương thích → không khuyến nghị nâng cấp (WP1.1 F-09; trường hợp có bản phát hành: 080)');
select is(eos.touch_device(pg_temp.v('dev')::uuid, '0.4.0', '1.3.0') ->> 'schemaVersion', '1.3.0', 'touch_device cập nhật phiên bản thiết bị');
select ok(not (eos.sync_status(pg_temp.v('dev')::uuid) ->> 'upgradeRecommended')::boolean, 'sau khi nâng cấp → không còn khuyến nghị');

-- ------------------------------------------------------------------ L6 nhật ký ôn chỉ-thêm
select is(pg_temp.acc(pg_temp.pushlog(jsonb_build_array(
          pg_temp.rev(pg_temp.v('r1'), pg_temp.v('kn'), 'good', pg_temp.now_ms() - 5 * 86400000, 1),
          pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms() - 4 * 86400000, 2),
          pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms() - 1 * 86400000, 3)))), 3, '3 lượt ôn (đúng hạn: ngày −5, −4, −1) được nhận');
select is((pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('r1'), pg_temp.v('kn'), 'good', pg_temp.now_ms() - 5 * 86400000, 1)))
          -> 'counts' ->> 'duplicate')::int, 1, 'gửi lại cùng lượt → duplicate (idempotent)');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(pg_temp.v('r1'), pg_temp.v('kn'), 'again', pg_temp.now_ms() - 5 * 86400000, 1)))),
          'review_conflict', 'cùng reviewId khác nội dung → review_conflict, không ghi đè');
select is((select grade from eos.knowledge_review_log where review_id = pg_temp.v('r1')::uuid), 'good', 'bản đã lưu giữ nguyên');
select is((eos.knowledge_srs_replay(pg_temp.v('kn')::uuid) -> 'srs' ->> 'intervalDays')::int, 8, 'phát lại SRS phía máy chủ: ggg đúng hạn → 8 ngày (khớp JS)');
select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kv'), 'good', pg_temp.now_ms() + 3600000, 1)));
select ok((select clock_skew and effective_at <= received_at from eos.knowledge_review_log where knowledge_id = pg_temp.v('kv')::uuid),
          'đồng hồ thiết bị nhanh > 5 phút → effective_at = lúc nhận, gắn cờ clock_skew');
select is(pg_temp.acc(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kv'), 'hard', pg_temp.now_ms() - 40::bigint * 86400000, 2)))), 1,
          'ôn ngoại tuyến lâu (40 ngày trước) vẫn hợp lệ');
select ok((select (p -> 'rejected' -> 0 ->> 'reason') = 'knowledge_not_found' and (p -> 'rejected' -> 0 ->> 'retryable')::boolean
           from (select pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, gen_random_uuid()::text, 'good', pg_temp.now_ms(), 9))) p) x),
          'mục chưa có trên máy chủ → knowledge_not_found (thử lại được)');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms(), 10,
          '{"kind":"status_set","status":"mastered"}')))), 'invalid_field:status', 'status_set kèm grade bị từ chối');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms(), 11,
          '{"answerText":"B"}')))), 'unknown_field', 'trường lạ trong mục nhật ký bị từ chối');
select eos_test.as_service();
select throws_ok($$ update eos.knowledge_review_log set grade = 'again' $$, '42501', 'eos:review_log_append_only',
                 'nhật ký bất biến: kể cả service_role cũng không UPDATE được');
select eos_test.login(pg_temp.v('a')::uuid);
-- WP1.1 F-02: thời điểm phải là ms hợp lệ (2000–2100); trước đây test dùng 1 và 2.
select is(eos.srs_replay('[{"reviewId":"b","kind":"graded","grade":"again","reviewedAt":1800000000002,"installId":"x","clientSeq":2},
                           {"reviewId":"a","kind":"graded","grade":"good","reviewedAt":1800000000001,"installId":"x","clientSeq":1}]'::jsonb),
          eos.srs_replay('[{"reviewId":"a","kind":"graded","grade":"good","reviewedAt":1800000000001,"installId":"x","clientSeq":1},
                           {"reviewId":"b","kind":"graded","grade":"again","reviewedAt":1800000000002,"installId":"x","clientSeq":2}]'::jsonb),
          'phát lại không phụ thuộc thứ tự nhận');

-- ------------------------------------------------------------------ L7 RLS / đồng ý / xoá / xuất
select eos_test.login(pg_temp.v('b')::uuid);
select is((select count(*)::int from eos.knowledge_review_log), 0, 'B không thấy nhật ký của A');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms(), 1)), 'bdev')),
          'knowledge_not_found', 'B không ghi được nhật ký vào mục của A (không lộ sự tồn tại)');
select eos.record_consent('remote_sync_knowledge', false, 'draft-0.1');
select throws_ok($$ select pg_temp.pushlog('[{"reviewId":"x"}]'::jsonb, 'bdev') $$, '42501', 'eos:consent_required', 'thu hồi đồng ý kiến thức → chặn nhật ký ôn');
select eos_test.login(pg_temp.v('a')::uuid);
select ok((select jsonb_array_length(eos.export_my_data() -> 'knowledgeReviewLog') = 5), 'xuất dữ liệu cá nhân có nhật ký ôn');
select eos.delete_my_records('knowledge', array[pg_temp.v('kn')]);
select is((select count(*)::int from eos.knowledge_review_log where knowledge_id = pg_temp.v('kn')::uuid), 0, 'xoá mục → xoá nhật ký của mục');
select is(pg_temp.reason(pg_temp.pushlog(jsonb_build_array(pg_temp.rev(gen_random_uuid()::text, pg_temp.v('kn'), 'good', pg_temp.now_ms(), 12)))),
          'deleted_on_server', 'lượt ôn đến muộn cho mục đã xoá → deleted_on_server (không hồi sinh)');
select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA');
select is((select count(*)::int from eos.knowledge_review_log), 0, 'xoá toàn bộ dữ liệu học tập xoá cả nhật ký ôn');

select * from finish();
rollback;
