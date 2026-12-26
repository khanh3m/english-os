-- G1 (RB-08) — ảnh chụp BỔ SUNG, CHỈ ĐỌC: số dòng + md5 TOÀN BỘ nội dung của 16 bảng mà g1-integrity-snapshot.sql chỉ đếm dòng hoặc
-- không xem. Chạy TRƯỚC và SAU khi áp 0011–0017 trong cùng SQL Editor; hai kết quả phải giống hệt nhau. Không trả nội dung học tập.
-- Không gồm: knowledge_entries (có cột mới — đã băm các cột 1.2 ở ảnh chụp chính), db_meta (đổi có chủ đích),
-- change_counters (0011 chuyển mục mastery_level >= 4 từ 'new' sang 'reviewing' nên bộ đếm kéo dữ liệu tăng — có chủ đích),
-- api_rate_counters (bộ đếm tạm, đổi theo lưu lượng), knowledge_review_log (bảng mới).
select json_object_agg(t, json_build_object('n', n, 'md5', h) order by t) as g1_supplement from (
  select 'consent_records' t, count(*) n, md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) h from eos.consent_records x union all
  select 'data_tombstones', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.data_tombstones x union all
  select 'devices', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.devices x union all
  select 'exam_results', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.exam_results x union all
  select 'knowledge_entry_tags', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.knowledge_entry_tags x union all
  select 'knowledge_tags', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.knowledge_tags x union all
  select 'learning_events', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.learning_events x union all
  select 'learning_notes', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.learning_notes x union all
  select 'learning_session_instances', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.learning_session_instances x union all
  select 'learning_sessions', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.learning_sessions x union all
  select 'learning_time_intervals', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.learning_time_intervals x union all
  select 'privacy_requests', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.privacy_requests x union all
  select 'profiles', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.profiles x union all
  select 'review_items', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.review_items x union all
  select 'sync_batches', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.sync_batches x union all
  select 'sync_receipts', count(*), md5(coalesce(string_agg(x::text, E'\n' order by x::text collate "C"), '')) from eos.sync_receipts x) s;
