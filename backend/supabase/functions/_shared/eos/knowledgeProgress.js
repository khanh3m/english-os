// WP8.2 — GET /v1/knowledge/progress và GET /v1/knowledge/due (chỉ đọc). KHÔNG thêm migration: dùng lại bảng 0011 + hai hàm đã cấp
// EXECUTE cho authenticated: eos.knowledge_srs_replay(uuid) (SECURITY DEFINER, lọc theo auth.uid(), gọi eos.srs_replay = SRS v2 từ 0014,
// ADR-0007; bỏ lượt ôn test_data khi mục thật) và eos.knowledge_review_readiness. (eos.to_client_review_entry không gọi trực tiếp được
// dưới vai trò authenticated vì nó dùng eos.ts_ms chưa được cấp — không đổi quyền vì 0011–0014 đang được kiểm toán.)
// Truy vấn chạy trong giao dịch của người dùng (SET LOCAL ROLE authenticated + RLS): mọi bảng đều lọc thêm user_id = auth.uid().
//
// Phân nhóm GIỐNG HỆT ReviewEngine (lac-copilot/extension/src/shared/reviewEngine.js — eligibility/itemState/classify/progress),
// khác đúng một điểm: "hôm nay" theo MÚI GIỜ HỒ SƠ trên máy chủ (extension dùng giờ của máy). Có test so khớp với ReviewEngine thật.
//   • Không đưa vào ôn: dữ liệu thử (test_data), mục lưu trữ (theo nhật ký nếu có, không thì theo learning_status đã lưu),
//     "không ôn" (not_reviewable), "Chờ bổ sung" (incomplete). Máy chủ không có bản nháp AI (ingest từ chối draft_not_syncable)
//     và mục đã xoá không còn dòng (bia mộ) — nên không bao giờ xuất hiện.
//   • Lượt ôn test_data không bao giờ tính vào SRS của mục thật (= knowledge_srs_replay / ReviewLog.replay parentTestData).
//   • Đồng hồ thiết bị từng chạy nhanh: WP8-QA-F04 (Phase 6C Final Stabilization) — máy chủ đã kẹp effective_at về thời điểm nhận
//     và đánh dấu clock_skew khi nạp (0011), nên SRS phát lại không bao giờ có lượt ôn "ở tương lai"; điều kiện cũ
//     "lastReviewedAt > now + 5 phút" không bao giờ đúng (nhánh chết). clockAnomaly = mục có ÍT NHẤT một lượt ôn thật bị kẹp
//     (clock_skew = true); hạn ôn KHÔNG tính lại (đã đúng theo giờ máy chủ). Khác ReviewEngine của extension (phát lại cục bộ theo
//     reviewedAt của máy, nơi lượt ôn tương lai có thể xảy ra) — có chủ đích, kiểm bằng oracle riêng trong tests/wp8.test.js.

export const PROGRESS_LIMITS = Object.freeze({ historyWeeks: 6, upcomingDays: 7, trendMinWeeks: 3, trendMinReviews: 20, skewMs: 5 * 60000 });
export const DUE_GROUPS = Object.freeze(['due', 'overdue', 'dueToday', 'new', 'consolidate', 'mastered', 'upcoming', 'incomplete', 'note', 'archived', 'all']);
// = Constants.KnowledgeGroups của extension (bỏ 'insight' — không bao giờ vào ôn).
export const KNOWLEDGE_GROUPS = Object.freeze([
  { id: 'vocabulary', label: 'Từ vựng', types: ['vocabulary', 'paraphrase'] },
  { id: 'grammar', label: 'Ngữ pháp', types: ['grammar'] },
  { id: 'collocation', label: 'Collocation', types: ['collocation'] },
  { id: 'phrasalVerb', label: 'Phrasal verb', types: ['phrasalVerb'] },
  { id: 'idiom', label: 'Idiom', types: ['idiom'] },
  { id: 'tip', label: 'Mẹo TOEIC', types: ['tip'] },
  { id: 'errorPattern', label: 'Lỗi thường gặp', types: ['errorPattern'] },
  { id: 'personalNote', label: 'Ghi chú cá nhân', types: ['personalNote'] },
]);

const DAY_MS = 86400000;
const ms = (expr) => `floor(extract(epoch from ${expr}) * 1000)::bigint`;

// CTE dùng chung: lịch theo múi giờ hồ sơ (DST đúng nhờ "date::timestamp at time zone tz"), trạng thái từng mục (phát lại nhật ký),
// nhóm. $1 = độ lệch ngày nhỏ nhất cần (âm), $2 = lớn nhất.
const STATE_CTE = `
  cal as (
    select z.tz, (now() at time zone z.tz)::date as today, ${ms('now()')} as now_ms
    from (select coalesce((select nullif(p.timezone, '') from eos.profiles p where p.user_id = (select auth.uid())), 'UTC') as tz) z
  ),
  days as (
    select d, ${ms('((c.today + d)::timestamp at time zone c.tz)')} as at from cal c, generate_series($1::int, $2::int) d
  ),
  -- MATERIALIZED: mỗi mục phát lại nhật ký đúng MỘT lần (không có nó Postgres nhân bản biểu thức rp cho từng tham chiếu → chậm ~15×).
  items as materialized (
    select k.knowledge_id, k.type, k.title, k.sense_key, k.learning_status as stored_ls, ${ms('k.client_created_at')} as created_ms,
           eos.knowledge_review_readiness(k.type, k.title, k.fields, 'new') as readiness,
           eos.knowledge_srs_replay(k.knowledge_id) as rp
    from eos.knowledge_entries k
    where k.user_id = (select auth.uid()) and not k.test_data
  ),
  st0 as (
    select i.*, (i.rp ->> 'applied')::int > 0 as has_log, nullif(i.rp -> 'srs', 'null'::jsonb) as srs,
           case when (i.rp ->> 'applied')::int > 0 then i.rp ->> 'learningStatus' else i.stored_ls end as ls,
           case when (i.rp ->> 'applied')::int > 0 then i.rp ->> 'statusSet' end as status_set,
           (i.rp -> 'srs' ->> 'dueAt')::bigint as raw_due,
           (i.rp -> 'srs' ->> 'lastReviewedAt')::bigint as last_at,
           (i.rp -> 'srs' ->> 'intervalDays')::int as iv
    from items i
  ),
  st as (
    select s.*,
           exists (select 1 from eos.knowledge_review_log r
                   where r.user_id = (select auth.uid()) and r.knowledge_id = s.knowledge_id and r.clock_skew and not r.test_data) as clock_anomaly,
           s.raw_due as due,
           case when (case when s.has_log then s.status_set = 'archived' else s.stored_ls = 'archived' end) then 'archived'
                when s.readiness = 'not_reviewable' then 'note'
                when s.readiness = 'incomplete' then 'incomplete'
                else 'ok' end as why
    from st0 s, cal c
  ),
  grp as (
    select s.*,
           case when (s.has_log and s.status_set = 'mastered') or (not s.has_log and s.stored_ls = 'mastered') then 'mastered'
                when s.srs is null then 'new'
                when s.due < (select at from days where d = 0) then 'overdue'
                when s.due < (select at from days where d = 1) then 'dueToday'
                when s.ls = 'mastered' then 'mastered'
                when s.srs ->> 'lastGrade' in ('again', 'hard')
                     or ((s.srs ->> 'lapses')::int > 0 and (s.srs ->> 'streak')::int < 2) then 'consolidate'
                else 'upcoming' end as grp,
           case ${KNOWLEDGE_GROUPS.map((g) => `when s.type in (${g.types.map((t) => `'${t}'`).join(', ')}) then '${g.id}'`).join(' ')} else 'other' end as kgroup
    from st s where s.why = 'ok'
  )`;

export const PROGRESS_SQL = `with ${STATE_CTE},
  wk as (
    select w, (select at from days where d = 1 - (w + 1) * 7) as f, (select at from days where d = 1 - w * 7) as t
    from generate_series(0, ${PROGRESS_LIMITS.historyWeeks - 1}) w
  ),
  graded as (
    select r.knowledge_id, ${ms('r.effective_at')} as at
    from eos.knowledge_review_log r join grp g on g.knowledge_id = r.knowledge_id
    where r.user_id = (select auth.uid()) and r.kind = 'graded' and not r.test_data
  )
  select
    (select tz from cal) as timezone, (select today::text from cal) as today, (select at from days where d = 0) as day_start,
    (select now_ms from cal) as now_ms,
    (select value from eos.db_meta where key = 'srs_algorithm_version') as srs_version,
    (select count(*)::int from eos.knowledge_entries k where k.user_id = (select auth.uid())) as all_entries,
    (select count(*)::int from st) as knowledge,
    (select count(*)::int from grp) as eligible,
    (select coalesce(jsonb_object_agg(g, n), '{}') from (select grp g, count(*)::int n from grp group by grp) x) as by_grp,
    (select coalesce(jsonb_object_agg(w, n), '{}') from (select why w, count(*)::int n from st where why <> 'ok' group by why) x) as excluded,
    (select coalesce(jsonb_object_agg(s, n), '{}') from (
       select case when why = 'archived' then 'archived' when why = 'note' then 'note' when why = 'incomplete' then 'incomplete' else ls end s,
              count(*)::int n from st group by 1) x) as status,
    (select count(*)::int from graded where at >= (select at from days where d = 0) and at < (select at from days where d = 1)) as reviews_today,
    (select count(distinct knowledge_id)::int from graded where at >= (select at from days where d = 0) and at < (select at from days where d = 1)) as items_today,
    (select jsonb_agg(jsonb_build_object('w', wk.w, 'from', wk.f, 'to', wk.t,
                                         'reviews', (select count(*)::int from graded where at >= wk.f and at < wk.t)) order by wk.w desc) from wk) as weeks,
    (select jsonb_agg(jsonb_build_object('d', dd.d, 'from', dd.at,
                                         'count', (select count(*)::int from grp where grp <> 'mastered' and due >= dd.at
                                                   and due < (select at from days where d = dd.d + 1))) order by dd.d)
       from days dd where dd.d between 1 and ${PROGRESS_LIMITS.upcomingDays}) as upcoming,
    (select coalesce(jsonb_object_agg(kgroup, j), '{}') from (
       select kgroup, jsonb_build_object('total', count(*)::int,
         'due', count(*) filter (where grp in ('overdue', 'dueToday'))::int, 'new', count(*) filter (where grp = 'new')::int,
         'consolidate', count(*) filter (where grp = 'consolidate')::int, 'mastered', count(*) filter (where grp = 'mastered')::int,
         'upcoming', count(*) filter (where grp = 'upcoming')::int) j
       from grp group by kgroup) x) as by_kgroup,
    (select count(*)::int from grp where clock_anomaly) as clock_anomalies`;

// $3 = tập nhóm, $4/$5 = con trỏ (sort_ms, knowledge_id), $6 = limit + 1.
export const DUE_SQL = `with ${STATE_CTE},
  rows as (
    select x.*, case when x.grp = 'new' or x.due is null then x.created_ms else x.due end as sort_ms from (
      select g.knowledge_id, g.type, g.title, g.sense_key, g.grp, g.ls, g.due, g.iv, g.srs, g.last_at, g.clock_anomaly, g.created_ms from grp g
      union all
      -- Mục không vào ôn (chỉ khi được yêu cầu, vd. group=all cho Kho tri thức): nhóm = lý do.
      select s.knowledge_id, s.type, s.title, s.sense_key, s.why, s.ls, s.due, s.iv, s.srs, s.last_at, s.clock_anomaly, s.created_ms from st s where s.why <> 'ok'
    ) x
    where x.grp = any ($3::text[])
  )
  select (select tz from cal) as timezone, (select today::text from cal) as today,
         (select value from eos.db_meta where key = 'srs_algorithm_version') as srs_version,
         (select count(*)::int from rows) as total,
         coalesce((select jsonb_agg(jsonb_build_object(
             'knowledgeId', r.knowledge_id, 'type', r.type, 'title', r.title, 'senseKey', r.sense_key, 'group', r.grp,
             'learningStatus', r.ls, 'dueAt', r.due, 'intervalDays', r.iv, 'reviewCount', (r.srs ->> 'reviewCount')::int,
             'lapses', (r.srs ->> 'lapses')::int, 'streak', (r.srs ->> 'streak')::int, 'lastGrade', r.srs ->> 'lastGrade',
             'lastReviewedAt', r.last_at, 'clockAnomaly', r.clock_anomaly, 'sortKey', r.sort_ms) order by r.sort_ms, r.knowledge_id)
           from (select * from rows where $4::bigint is null or (sort_ms, knowledge_id) > ($4::bigint, $5::uuid)
                 order by sort_ms, knowledge_id limit $6) r), '[]'::jsonb) as items`;

export const GROUP_SETS = Object.freeze({
  due: ['overdue', 'dueToday'], overdue: ['overdue'], dueToday: ['dueToday'], new: ['new'], consolidate: ['consolidate'],
  mastered: ['mastered'], upcoming: ['upcoming'], incomplete: ['incomplete'], note: ['note'], archived: ['archived'], all: ['overdue', 'dueToday', 'new', 'consolidate', 'mastered', 'upcoming'],
});

const iso = (msv) => new Date(Number(msv)).toISOString();

/** Ghép kết quả SQL thành phản hồi /progress (thêm xu hướng theo đúng ngưỡng của ReviewEngine.progress). */
export function shapeProgress(r) {
  const L = PROGRESS_LIMITS;
  const g = r.by_grp || {};
  const n = (k) => g[k] || 0;
  const weeks = (r.weeks || []).map((w) => ({ from: iso(w.from), to: iso(w.to), weeksAgo: w.w, label: w.w === 0 ? 'Tuần này' : `${w.w} tuần trước`, reviews: w.reviews }));
  const activeWeeks = weeks.filter((w) => w.reviews > 0).length;
  const totalReviews = weeks.reduce((s, w) => s + w.reviews, 0);
  const trendReady = activeWeeks >= L.trendMinWeeks && totalReviews >= L.trendMinReviews;
  const cur = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];
  const kg = r.by_kgroup || {};
  const empty = { total: 0, due: 0, new: 0, consolidate: 0, mastered: 0, upcoming: 0 };
  const ex = r.excluded || {};
  return {
    generatedAt: new Date(Number(r.now_ms)).toISOString(),
    timezone: r.timezone, today: r.today, dayStart: iso(r.day_start),
    srsAlgorithmVersion: r.srs_version == null ? null : Number(r.srs_version),
    testDataExcluded: true,
    totals: { knowledge: r.knowledge, eligible: r.eligible, testData: r.all_entries - r.knowledge },
    counts: { overdue: n('overdue'), dueToday: n('dueToday'), due: n('overdue') + n('dueToday'), new: n('new'), consolidate: n('consolidate'), mastered: n('mastered'), upcoming: n('upcoming') },
    excluded: { archived: ex.archived || 0, note: ex.note || 0, incomplete: ex.incomplete || 0 },
    status: { new: 0, learning: 0, reviewing: 0, mastered: 0, archived: 0, incomplete: 0, note: 0, ...(r.status || {}) },
    reviewsToday: r.reviews_today, itemsToday: r.items_today,
    weeks, activeWeeks, totalReviews, trendReady,
    trend: trendReady ? { direction: cur.reviews > prev.reviews ? 'more' : cur.reviews < prev.reviews ? 'less' : 'same', thisWeek: cur.reviews, lastWeek: prev.reviews } : null,
    upcoming: (r.upcoming || []).map((u) => ({ daysAhead: u.d, from: iso(u.from), count: u.count })),
    byGroup: KNOWLEDGE_GROUPS.map((x) => ({ id: x.id, label: x.label, ...(kg[x.id] || empty) })),
    clockAnomalies: r.clock_anomalies,
    thresholds: { trendMinWeeks: L.trendMinWeeks, trendMinReviews: L.trendMinReviews, earlyReviewThresholdHours: 24, upcomingDays: L.upcomingDays },
    notes: 'Mô tả việc ôn từ nhật ký ôn (SRS phát lại trên máy chủ). Không phần trăm năng lực, không dự đoán điểm TOEIC. "Hôm nay" theo múi giờ hồ sơ.',
  };
}

export function shapeDue(r, group, limit) {
  const all = r.items || [];
  const more = all.length > limit;
  const items = all.slice(0, limit).map(({ sortKey, ...x }) => x);
  const last = all[limit - 1];
  return {
    items, hasMore: more, nextCursor: more && last ? `${last.sortKey}|${last.knowledgeId}` : null,
    group, total: r.total, timezone: r.timezone, today: r.today,
    srsAlgorithmVersion: r.srs_version == null ? null : Number(r.srs_version), testDataExcluded: true,
    generatedAt: new Date().toISOString(),
  };
}
