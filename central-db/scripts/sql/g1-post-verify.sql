-- G1 — HẬU KIỂM CHỈ ĐỌC sau G1-B. Dán toàn bộ vào SQL Editor của english-os-dev, chạy một lần, gửi lại ô g1_post_verify.
-- Không trả nội dung học tập, email, user_id hay device_id: chỉ số đếm, phiên bản, mã lý do và mốc giờ. Không ghi gì.
-- Chạy được cả khi G1-B CHƯA áp (khi đó pass = false và nói rõ thiếu gì). Test: central-db/tests/node/g1_post_verify.test.js.
with pinned(version, sha256) as (values
    ('20261216000100', 'cb60a13385301eb318a89a86a4513c503aa4ddbd3063a48274d3071b346aa3e2'),
    ('20261216000200', 'c1cb9ab09d13ffd5e68d6fd207454f637c2f51067486d582a92f6893a05f65db'),
    ('20261216000300', 'c7e649a1040aaeee4277820aa10962ac2105913e91516ca63b2745b4aea120b2'),
    ('20261216000400', '835396287cf7c7d3640ad871221951d7881f58d051b78b8097695b46f57e7938'),
    ('20261216000500', 'b4d5827516393c4645c92b0be57341ff93054b09818664b7c4c783a6688c3038'),
    ('20261216000600', '2dc4654fca29c67b22793a6fa79e05b3765d3bca2c266589e91811802bedeb1e'),
    ('20261216000700', '8737bf85f1b20e48e087e27f69b79713c1b82be0952422b9785ae458956e1c9c'),
    ('20261216000800', '445f651a85b820b0d4db587d5505134a9f55b6d8dff196dee4a14e105511e272'),
    ('20261216000900', 'b1eba3d8548e8a2988dbfdbdc41e6ea18f184b1978992d6818472e19875f94f7'),
    ('20261217000100', 'd8042d28b4295b57644db09984d4ab142d39ab007093bfc6f7add8a42d5bb03d'),
    ('20261218000100', 'ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff'),
    ('20261219000100', '13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f'),
    ('20261221000100', 'e43551dd1e4d215d2bf4b721b936c603a7b03a0c95adf71327961f324a6ebdcc'),
    ('20261221000200', '35bf7e93adbcdf74d4fefe4d41f5775619958bad4964b96a1a80c570109fc1b9'),
    ('20261222000100', '40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2'),
    ('20261222000200', '051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc'),
    ('20261222000300', '11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d')
), f as (
  select
    (select count(*) from supabase_migrations.schema_migrations where version >= '20261216000100')::int as migrations,
    (select max(version) from supabase_migrations.schema_migrations) as last_version,
    (select count(*) from pinned p join supabase_migrations.eos_migration_checksums c on c.version = p.version and c.sha256 = p.sha256)::int as checksum_ok,
    (select value from eos.db_meta where key = 'db_version') as db_version,
    (select value from eos.db_meta where key = 'srs_algorithm_version') as srs_version,
    (select count(*) from pg_class where relnamespace = 'eos'::regnamespace and relkind = 'r')::int as tables,
    (select count(*) from pg_class where relnamespace = 'eos'::regnamespace and relkind = 'r' and not relrowsecurity)::int as tables_without_rls,
    has_schema_privilege('anon', 'eos', 'usage') as anon_usage,
    (select count(*) from pg_proc where pronamespace = 'eos'::regnamespace and proname in ('ingest_review_log', 'ingest_event_batch')
       and strpos(prosrc, case proname when 'ingest_review_log' then 'eos:knowledge_cap:' else 'eos:snapshot:event:' end)
           between 1 and strpos(prosrc, 'eos.begin_sync_batch'))::int as locks_0017,
    (select count(*) from pg_constraint where connamespace = 'eos'::regnamespace and not convalidated)::int as constraints_not_validated,
    -- Trùng: cùng nội dung nhưng khác mã (khoá chính đã chặn trùng mã).
    (select count(*) from (select 1 from eos.learning_events where local_seq is not null group by user_id, session_id, instance_id, local_seq, event_type, client_ts having count(*) > 1) x)::int as dup_events,
    (select count(*) from (select 1 from eos.exam_results where external_result_id is not null
       group by user_id, source_namespace, external_result_id having count(*) > 1) x)::int as dup_results,
    -- Chỉ để xem, không làm trượt: mục trùng có từ trước 0011 được giữ nguyên có chủ đích, người dùng tự gộp.
    (select count(*) from (select 1 from eos.knowledge_entries k where not test_data
       group by user_id, type, coalesce(to_jsonb(k) ->> 'normalized_key', lower(btrim(title))), to_jsonb(k) ->> 'sense_key' having count(*) > 1) x)::int as dup_knowledge,
    -- Mồ côi / hồi sinh: dữ liệu còn sống trong khi có bia mộ cùng khoá.
    (select count(*) from eos.data_tombstones t where (t.entity_type = 'knowledge' and exists (select 1 from eos.knowledge_entries k where k.user_id = t.user_id and k.knowledge_id::text = t.entity_key))
       or (t.entity_type = 'session' and exists (select 1 from eos.learning_sessions s where s.user_id = t.user_id and s.session_id::text = t.entity_key)))::int as resurrected,
    (select count(*) from eos.sync_batches b where b.accepted_count > 0 and b.batch_kind = 'events' and not exists
       (select 1 from eos.learning_events e where e.user_id = b.user_id and e.batch_id = b.batch_id)
       and not exists (select 1 from eos.profiles p where p.user_id = b.user_id and p.data_cleared_at > b.received_at)
       and not exists (select 1 from eos.privacy_requests q where q.user_id = b.user_id and q.requested_at > b.received_at))::int as acked_but_missing
)
select jsonb_build_object(
  'pass', f.migrations = 17 and f.checksum_ok = 17 and f.db_version = '0.3.6' and f.srs_version = '2' and f.tables = 21 and f.tables_without_rls = 0
          and not f.anon_usage and f.locks_0017 = 2 and f.constraints_not_validated = 0
          and f.dup_events + f.dup_results + f.resurrected + f.acked_but_missing = 0,
  'checkedAt', now(), 'schema', to_jsonb(f),
  'rows', (select jsonb_object_agg(t, n) from (
     select 'learning_events' t, count(*) n from eos.learning_events union all select 'learning_sessions', count(*) from eos.learning_sessions union all
     select 'exam_results', count(*) from eos.exam_results union all select 'learning_notes', count(*) from eos.learning_notes union all
     select 'review_items', count(*) from eos.review_items union all select 'knowledge_entries', count(*) from eos.knowledge_entries union all
     select 'data_tombstones', count(*) from eos.data_tombstones union all select 'consent_records', count(*) from eos.consent_records union all
     select 'devices', count(*) from eos.devices union all select 'profiles', count(*) from eos.profiles union all
     select 'sync_batches', count(*) from eos.sync_batches) x),
  'lastBatchAt', (select max(received_at) from eos.sync_batches),
  'rejected', (select coalesce(jsonb_object_agg(reason, n), '{}') from (select reason, count(*) n from eos.sync_receipts where outcome = 'rejected' group by reason) x),
  'devices', (select coalesce(jsonb_agg(jsonb_build_object('extension', extension_version, 'schema', schema_version, 'active', revoked_at is null, 'lastSeen', last_seen_at) order by last_seen_at), '[]') from eos.devices),
  'activeConsents', (select coalesce(jsonb_object_agg(consent_type, n), '{}') from (select consent_type, count(*) n from eos.v_consent_current where status = 'granted' group by consent_type) x)
) as g1_post_verify from f;
