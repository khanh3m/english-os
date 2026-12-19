-- G1 — ảnh chụp toàn vẹn CHỈ ĐỌC (chạy TRƯỚC và SAU khi áp 0011; hai kết quả phải giống hệt nhau ở mọi khoá).
-- Không trả nội dung học tập: chỉ số dòng và băm md5 của các cột 1.2 (sắp xếp theo khoá). An toàn để dán vào báo cáo.
select json_build_object(
  'tables', (select json_object_agg(t, n order by t) from (
     select 'learning_events' t, count(*) n from eos.learning_events union all
     select 'learning_sessions', count(*) from eos.learning_sessions union all
     select 'exam_results', count(*) from eos.exam_results union all
     select 'learning_notes', count(*) from eos.learning_notes union all
     select 'review_items', count(*) from eos.review_items union all
     select 'knowledge_entries', count(*) from eos.knowledge_entries union all
     select 'knowledge_entry_tags', count(*) from eos.knowledge_entry_tags union all
     select 'data_tombstones', count(*) from eos.data_tombstones union all
     select 'consent_records', count(*) from eos.consent_records union all
     select 'devices', count(*) from eos.devices union all
     select 'profiles', count(*) from eos.profiles) x),
  'knowledge_v12_md5', (select md5(coalesce(string_agg(concat_ws('|', user_id, knowledge_id, type, title, fields::text, note, error_category,
       source_session_id, source_test_id, source_result_id, source_qid, source_question_number, source_part_label, mastery_level, mastery_label,
       mastery_review_count, mastery_last_reviewed_at, origin, test_data, test_data_reason, schema_version, client_created_at, client_updated_at,
       revision, source_device_id), E'\n' order by user_id, knowledge_id), '')) from eos.knowledge_entries),
  'events_md5', (select md5(coalesce(string_agg(concat_ws('|', user_id, event_id, payload::text), E'\n' order by user_id, event_id), '')) from eos.learning_events),
  'consent_md5', (select md5(coalesce(string_agg(concat_ws('|', user_id, consent_id, consent_type, status, effective_at), E'\n' order by user_id, consent_id), '')) from eos.consent_records)
) as g1_snapshot;
