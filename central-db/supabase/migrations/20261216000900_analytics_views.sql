-- =====================================================================================================
-- Migration 0900: view thống kê học tập (security_invoker = true → RLS của bảng gốc áp dụng cho NGƯỜI GỌI)
-- Quy tắc chung:
--   • Loại trừ dữ liệu test (test_data = true) khỏi mọi chỉ số.
--   • Thời gian KHÔNG cộng dồn giữa tab/cửa sổ/thiết bị: dùng HỢP các khoảng (interval union) theo ngày địa phương.
--   • visible = đo trực tiếp (tab hiển thị); focus = ƯỚC TÍNH (suy từ tương tác) — luôn tách riêng, không trộn.
--   • Ngày địa phương theo múi giờ HIỆN TẠI của hồ sơ; khoảng qua nửa đêm được cắt cho từng ngày. Đổi múi giờ → lịch sử được
--     tính lại theo múi giờ mới (dữ liệu gốc lưu UTC, không mất mát) — xem DATABASE_ARCHITECTURE.md §Thời gian.
--   • Giá trị chưa biết giữ NULL (không thay bằng 0). Mỗi tỷ lệ công bố tử số/mẫu số.
--   • Không có đánh giá điểm yếu bằng AI.
-- Roll-forward only.
-- =====================================================================================================

-- Khoảng thời gian đã cắt theo ngày địa phương (không gồm dữ liệu test).
create view eos.v_time_intervals_by_day with (security_invoker = true) as
select i.user_id, i.session_id, i.instance_id, i.interval_kind, i.approximate, p.timezone, d.local_day,
       greatest(i.starts_at, d.day_start) as starts_at,
       least(i.ends_at, d.day_end) as ends_at
from eos.learning_time_intervals i
join eos.learning_sessions s on s.user_id = i.user_id and s.session_id = i.session_id
join eos.profiles p on p.user_id = i.user_id
cross join lateral (
  select g::date as local_day,
         (g::date)::timestamp at time zone p.timezone as day_start,
         ((g::date) + 1)::timestamp at time zone p.timezone as day_end
  from generate_series((i.starts_at at time zone p.timezone)::date, (i.ends_at at time zone p.timezone)::date, interval '1 day') as g
) d
where s.test_data = false
  and i.ends_at > i.starts_at
  and least(i.ends_at, d.day_end) > greatest(i.starts_at, d.day_start);

-- Hợp các khoảng (gaps-and-islands) theo người dùng × loại × ngày.
create view eos.v_time_union_by_day with (security_invoker = true) as
with iv as materialized (
  select * from eos.v_time_intervals_by_day
), ordered as (
  select iv.*,
         max(iv.ends_at) over (partition by iv.user_id, iv.interval_kind, iv.local_day order by iv.starts_at, iv.ends_at
                               rows between unbounded preceding and 1 preceding) as prev_max_end
  from iv
), islands as (
  select o.*,
         sum(case when o.prev_max_end is null or o.starts_at > o.prev_max_end then 1 else 0 end)
           over (partition by o.user_id, o.interval_kind, o.local_day order by o.starts_at, o.ends_at) as island
  from ordered o
), merged as (
  select user_id, interval_kind, local_day, island, min(starts_at) as s, max(ends_at) as e
  from islands group by user_id, interval_kind, local_day, island
), merged_sum as (
  select user_id, interval_kind, local_day, sum((extract(epoch from (e - s)) * 1000)::bigint)::bigint as union_ms
  from merged group by user_id, interval_kind, local_day
), raw as (
  select user_id, interval_kind, local_day,
         sum((extract(epoch from (ends_at - starts_at)) * 1000)::bigint)::bigint as sum_ms,
         count(distinct session_id) as sessions,
         count(distinct instance_id) as instances,
         bool_or(approximate) as approximate
  from iv group by user_id, interval_kind, local_day
)
select r.user_id, r.interval_kind, r.local_day, m.union_ms, r.sum_ms, r.sessions, r.instances, r.approximate
from raw r
join merged_sum m on m.user_id = r.user_id and m.interval_kind = r.interval_kind and m.local_day = r.local_day;

-- Thời gian học theo ngày.
--   visible_union_ms : thời gian tab STUDY4 hiển thị (đo trực tiếp), không trùng lặp giữa tab/thiết bị
--   focus_union_ms   : thời gian tập trung ƯỚC TÍNH, không trùng lặp
--   visible_sum_ms   : tổng thô (để thấy phần chồng lấn) ; overlap_ms = sum − union
create view eos.v_learning_time_daily with (security_invoker = true) as
select u.user_id, u.local_day,
       max(u.union_ms) filter (where u.interval_kind = 'visible') as visible_union_ms,
       max(u.union_ms) filter (where u.interval_kind = 'focus') as focus_union_ms,
       max(u.sum_ms) filter (where u.interval_kind = 'visible') as visible_sum_ms,
       max(u.sum_ms - u.union_ms) filter (where u.interval_kind = 'visible') as visible_overlap_ms,
       max(u.sessions) filter (where u.interval_kind = 'visible') as sessions_with_intervals,
       bool_or(u.approximate) as approximate,
       true as focus_is_estimate
from eos.v_time_union_by_day u
group by u.user_id, u.local_day;

create view eos.v_learning_time_weekly with (security_invoker = true) as
select user_id, date_trunc('week', local_day)::date as week_start,
       sum(visible_union_ms)::bigint as visible_union_ms, sum(focus_union_ms)::bigint as focus_union_ms,
       sum(visible_overlap_ms)::bigint as visible_overlap_ms, count(*) as active_days, bool_or(approximate) as approximate
from eos.v_learning_time_daily group by user_id, date_trunc('week', local_day);

create view eos.v_learning_time_monthly with (security_invoker = true) as
select user_id, date_trunc('month', local_day)::date as month_start,
       sum(visible_union_ms)::bigint as visible_union_ms, sum(focus_union_ms)::bigint as focus_union_ms,
       sum(visible_overlap_ms)::bigint as visible_overlap_ms, count(*) as active_days, bool_or(approximate) as approximate
from eos.v_learning_time_daily group by user_id, date_trunc('month', local_day);

-- Độ đầy đủ dữ liệu thời gian theo phiên: phiên không có khoảng thời gian (schema 1.0.0 hoặc instance thiếu time) KHÔNG
-- được quy vào ngày nào trong view trên → được báo là "incomplete" ở đây thay vì bị coi là 0.
create view eos.v_time_completeness with (security_invoker = true) as
select s.user_id, s.session_id, s.kind, s.started_at, s.schema_version,
       count(i.instance_id) as instances,
       count(i.instance_id) filter (where i.has_intervals) as instances_with_intervals,
       case when count(i.instance_id) = 0 then 'incomplete'
            when count(i.instance_id) filter (where not i.has_intervals) > 0 then 'incomplete'
            when bool_or(i.intervals_approximate) then 'approximate'
            else 'complete' end as completeness,
       s.visible_ms as session_visible_ms_reported,
       s.estimated_focused_ms as session_estimated_focused_ms_reported,
       s.time_is_estimate
from eos.learning_sessions s
left join eos.learning_session_instances i on i.user_id = s.user_id and i.session_id = s.session_id
where s.test_data = false
group by s.user_id, s.session_id;

-- Phiên làm bài đã hoàn thành (nộp bài được xác nhận). Mở trang kết quả KHÔNG được tính là nộp bài.
create view eos.v_completed_exam_sessions with (security_invoker = true) as
select s.user_id, s.session_id, s.test_id, s.test_title, s.mode, s.started_at, s.ended_at,
       (s.ended_at at time zone p.timezone)::date as local_day,
       s.wall_clock_ms, s.visible_ms, s.estimated_focused_ms, s.time_is_estimate,
       s.result_id, r.result_uid, r.origin as result_origin, r.summary_status
from eos.learning_sessions s
join eos.profiles p on p.user_id = s.user_id
left join eos.exam_results r on r.user_id = s.user_id and r.source_namespace = 'study4' and r.external_result_id = s.result_id
where s.kind = 'EXAM' and s.status = 'COMPLETED' and s.test_data = false;

-- Độ chính xác theo từng kết quả (mỗi kết quả đếm MỘT lần). Không suy ra điểm quy đổi.
--   reported_accuracy  : % STUDY4 báo (nếu đã thu) — nguồn: summary.study4ReportedAccuracy
--   attempted_accuracy : correct / (correct + wrong) — chỉ khi cả hai đã biết và mẫu số > 0
--   overall_accuracy   : correct / total — chỉ khi cả hai đã biết và total > 0
create view eos.v_practice_accuracy with (security_invoker = true) as
with base as (
  select r.user_id, r.result_uid, r.external_result_id, r.test_id, r.origin, r.summary_status, r.first_seen_at,
         (r.summary ->> 'source') as summary_source,
         case when jsonb_typeof(r.summary -> 'correctCount') = 'number' then (r.summary ->> 'correctCount')::numeric end as correct,
         case when jsonb_typeof(r.summary -> 'wrongCount') = 'number' then (r.summary ->> 'wrongCount')::numeric end as wrong,
         case when jsonb_typeof(r.summary -> 'skippedCount') = 'number' then (r.summary ->> 'skippedCount')::numeric end as skipped,
         case when jsonb_typeof(r.summary -> 'totalQuestions') = 'number' then (r.summary ->> 'totalQuestions')::numeric end as total,
         case when jsonb_typeof(r.summary -> 'study4ReportedAccuracy') = 'number' then (r.summary ->> 'study4ReportedAccuracy')::numeric end as reported,
         r.summary -> 'fieldStatus' as field_status
  from eos.exam_results r
  where r.test_data = false and r.summary_status in ('collected', 'manual')
)
select b.*,
       case when b.correct is not null and b.wrong is not null and b.correct + b.wrong > 0
            then round(100 * b.correct / (b.correct + b.wrong), 2) end as attempted_accuracy,
       case when b.correct is not null and b.total is not null and b.total > 0
            then round(100 * b.correct / b.total, 2) end as overall_accuracy,
       b.reported as reported_accuracy
from base b;

-- Tổng hợp độ chính xác (gộp câu): mẫu số là tổng câu của CÁC KẾT QUẢ CÓ ĐỦ dữ liệu — số kết quả bị loại được công bố.
create view eos.v_practice_accuracy_summary with (security_invoker = true) as
select r.user_id,
       count(*) as results_considered,
       count(*) filter (where a.correct is not null and a.total is not null and a.total > 0) as results_with_overall_data,
       count(*) filter (where a.correct is null or a.total is null or a.total = 0) as results_excluded_missing_data,
       sum(a.correct) filter (where a.correct is not null and a.total is not null and a.total > 0) as pooled_correct,
       sum(a.total) filter (where a.correct is not null and a.total is not null and a.total > 0) as pooled_total,
       case when sum(a.total) filter (where a.correct is not null and a.total is not null and a.total > 0) > 0
            then round(100 * sum(a.correct) filter (where a.correct is not null and a.total is not null and a.total > 0)
                       / sum(a.total) filter (where a.correct is not null and a.total is not null and a.total > 0), 2) end as pooled_overall_accuracy
from eos.profiles r
join eos.v_practice_accuracy a on a.user_id = r.user_id
group by r.user_id;

create view eos.v_review_activity_daily with (security_invoker = true) as
select ri.user_id, d.local_day,
       count(*) filter (where d.kind = 'created') as items_created,
       count(*) filter (where d.kind = 'done') as items_marked_done
from eos.review_items ri
join eos.profiles p on p.user_id = ri.user_id
cross join lateral (
  select 'created'::text as kind, (ri.client_created_at at time zone p.timezone)::date as local_day
  union all
  select 'done', (ri.client_updated_at at time zone p.timezone)::date where ri.status = 'done'
) d
where ri.test_data = false
group by ri.user_id, d.local_day;

create view eos.v_knowledge_added_daily with (security_invoker = true) as
select k.user_id, (k.client_created_at at time zone p.timezone)::date as local_day, k.type, count(*) as entries_added
from eos.knowledge_entries k
join eos.profiles p on p.user_id = k.user_id
where k.test_data = false
group by k.user_id, (k.client_created_at at time zone p.timezone)::date, k.type;

-- Tần suất loại lỗi do NGƯỜI DÙNG tự gán cho câu cần ôn (không phải đánh giá tự động).
create view eos.v_error_category_frequency with (security_invoker = true) as
select ri.user_id, ri.error_category, count(*) as items,
       round(100.0 * count(*) / sum(count(*)) over (partition by ri.user_id), 2) as share_pct
from eos.review_items ri
where ri.test_data = false and ri.error_category is not null
group by ri.user_id, ri.error_category;

-- Kiến thức có thể trùng (cùng loại + tiêu đề chuẩn hoá) — chủ yếu dữ liệu cũ < 1.2.0. Không tự gộp.
create view eos.v_knowledge_duplicates with (security_invoker = true) as
select user_id, type, title_key, count(*) as entries, array_agg(knowledge_id order by client_created_at) as knowledge_ids
from eos.knowledge_entries
where title_key <> ''
group by user_id, type, title_key
having count(*) > 1;

grant select on eos.v_time_intervals_by_day, eos.v_time_union_by_day, eos.v_learning_time_daily, eos.v_learning_time_weekly,
  eos.v_learning_time_monthly, eos.v_time_completeness, eos.v_completed_exam_sessions, eos.v_practice_accuracy,
  eos.v_practice_accuracy_summary, eos.v_review_activity_daily, eos.v_knowledge_added_daily, eos.v_error_category_frequency,
  eos.v_knowledge_duplicates
to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------- hardening cuối
-- anon không được thực thi bất kỳ hàm nào của eos (kể cả nếu môi trường có default privileges khác).
revoke execute on all functions in schema eos from public, anon;
