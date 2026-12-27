-- ENGLISH OS Central Database — Migration 0018 (Email Notification, EN-1). CHỜ: nằm ở migrations-next/, KHÔNG thuộc gói G1 (0011–0017).
-- Thiết kế: docs/mvp/EMAIL_NOTIFICATION_PLAN.md.
--   1. Loại đồng ý mới `email_notifications` (mặc định chưa cấp).
--   2. notification_prefs: tuỳ chọn của người dùng. notification_outbox: hàng đợi = nhật ký gửi. KHÔNG bảng nào giữ địa chỉ email
--      hay nội dung thư. Địa chỉ chỉ được trả ra bởi notify_begin_send, đúng lúc sắp gửi, từ auth.users đã xác minh.
--   3. Vai trò eos_notifier: NOLOGIN + NOINHERIT; chỉ gọi được các hàm notify_*; đọc số liệu bằng SET LOCAL ROLE authenticated (RLS).
--   4. Xoá toàn bộ dữ liệu học → xoá luôn tuỳ chọn và hàng đợi. Xuất dữ liệu có thêm hai phần này.
-- Mọi hàm nhận p_now để test được thời gian; bản chạy thật truyền NULL = now().

-- ---------------------------------------------------------------------------------------------- 1. đồng ý
alter table eos.consent_records drop constraint consent_records_consent_type_check;
alter table eos.consent_records add constraint consent_records_consent_type_check check (consent_type in
  ('local_tracking', 'remote_sync_activity', 'remote_sync_knowledge', 'optional_analytics', 'ai_processing', 'email_notifications'));

-- ---------------------------------------------------------------------------------------------- 2. bảng
-- Khoảng [bắt đầu, kết thúc), có thể qua nửa đêm; hai đầu bằng nhau = không có giờ yên lặng.
create function eos.notify_in_quiet(p_t time, p_start time, p_end time) returns boolean
language sql immutable set search_path = ''
as $$ select case when p_start = p_end then false when p_start < p_end then p_t >= p_start and p_t < p_end else p_t >= p_start or p_t < p_end end $$;

create table eos.notification_prefs (
  user_id       uuid primary key references eos.profiles (user_id) on delete cascade,
  study_on      boolean  not null default true,
  study_time    time     not null default '19:30',
  review_on     boolean  not null default true,
  review_time   time     not null default '19:30',
  weekly_on     boolean  not null default true,
  weekly_dow    smallint not null default 0 check (weekly_dow between 0 and 6),   -- 0 = Chủ nhật
  weekly_time   time     not null default '09:00',
  coach_on      boolean  not null default true,
  quiet_start   time     not null default '22:00',
  quiet_end     time     not null default '07:00',
  updated_at    timestamptz not null default now(),
  constraint notification_time_in_quiet check (
    not eos.notify_in_quiet(study_time, quiet_start, quiet_end) and not eos.notify_in_quiet(review_time, quiet_start, quiet_end)
    and not eos.notify_in_quiet(weekly_time, quiet_start, quiet_end))
);
comment on table eos.notification_prefs is 'Tuỳ chọn email thông báo. Không chứa địa chỉ email. Công tắc chung = đồng ý email_notifications.';

create table eos.notification_outbox (
  job_id          uuid primary key default gen_random_uuid(),
  user_id         uuid not null references eos.profiles (user_id) on delete cascade,
  kind            text not null check (kind in ('study', 'review', 'weekly', 'test')),
  period_key      text not null check (period_key ~ '^[0-9A-Za-z:._-]{1,80}$'),
  includes        text[] not null check (cardinality(includes) between 1 and 2),
  -- queued → claimed → sending → sent | failed | unknown; hoặc skipped / merged (đã gộp vào thư khác cùng kỳ).
  status          text not null default 'queued' check (status in ('queued', 'claimed', 'sending', 'sent', 'failed', 'unknown', 'skipped', 'merged')),
  reason          text check (reason ~ '^[a-z0-9_]{1,40}$'),
  attempts        smallint not null default 0 check (attempts between 0 and 10),
  next_attempt_at timestamptz not null,
  expires_at      timestamptz not null,
  lease_token     uuid,
  lease_until     timestamptz,
  sending_at      timestamptz,   -- có giá trị = thư này tính vào hạn mức
  sent_at         timestamptz,
  created_at      timestamptz not null,
  unique (user_id, kind, period_key)          -- chống trùng: mỗi (người, loại, kỳ) nhiều nhất một việc
);
comment on table eos.notification_outbox is 'Hàng đợi và nhật ký email thông báo (giữ 90 ngày). Không chứa địa chỉ email hay nội dung thư.';
create index notification_outbox_due_idx on eos.notification_outbox (next_attempt_at) where status in ('queued', 'claimed', 'sending');
create index notification_outbox_user_idx on eos.notification_outbox (user_id, created_at desc);
create index notification_outbox_sending_idx on eos.notification_outbox (sending_at) where sending_at is not null;

alter table eos.notification_prefs  enable row level security;
alter table eos.notification_outbox enable row level security;
create policy notification_prefs_select_own  on eos.notification_prefs  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_outbox_select_own on eos.notification_outbox for select to authenticated using (user_id = (select auth.uid()));
revoke all on eos.notification_prefs, eos.notification_outbox from public, anon, authenticated;
grant select on eos.notification_prefs to authenticated;
grant select (job_id, user_id, kind, period_key, includes, status, reason, attempts, sent_at, created_at) on eos.notification_outbox to authenticated;

-- Xoá toàn bộ dữ liệu học (data_generation tăng) → xoá luôn tuỳ chọn và hàng đợi, kể cả thư đang chờ.
create function eos.trg_profiles_clear_notifications() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from eos.notification_outbox where user_id = new.user_id;
  delete from eos.notification_prefs where user_id = new.user_id;
  return null;
end $$;
create trigger profiles_clear_notifications after update of data_generation on eos.profiles
  for each row when (new.data_generation > old.data_generation) execute function eos.trg_profiles_clear_notifications();

-- ---------------------------------------------------------------------------------------------- 3. hàm cho người dùng
-- Cập nhật từng phần. Khoá lạ (vd. email, user_id) bị từ chối, không bỏ qua im lặng.
create function eos.save_my_notification_prefs(p_patch jsonb) returns eos.notification_prefs
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); cur eos.notification_prefs;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'eos:invalid_prefs' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('study_on', 'study_time', 'review_on', 'review_time', 'weekly_on',
      'weekly_dow', 'weekly_time', 'coach_on', 'quiet_start', 'quiet_end')) then
    raise exception 'eos:unknown_field' using errcode = '22023';
  end if;
  perform eos.ensure_profile(uid);
  insert into eos.notification_prefs (user_id) values (uid) on conflict (user_id) do nothing;
  select * into cur from eos.notification_prefs where user_id = uid for update;
  cur := jsonb_populate_record(cur, p_patch);
  update eos.notification_prefs set (study_on, study_time, review_on, review_time, weekly_on, weekly_dow, weekly_time, coach_on, quiet_start, quiet_end, updated_at)
    = (cur.study_on, cur.study_time, cur.review_on, cur.review_time, cur.weekly_on, cur.weekly_dow, cur.weekly_time, cur.coach_on, cur.quiet_start, cur.quiet_end, now())
  where user_id = uid returning * into cur;
  return cur;
end $$;

-- Gửi thử: xếp hàng một thư "test" cho chính mình, tối đa 3 lần trong 24 giờ.
create function eos.request_my_test_email() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); id uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtextextended('eos:notify', 0));
  if not eos.has_active_consent(uid, 'email_notifications') then raise exception 'eos:consent_required' using errcode = '42501'; end if;
  if (select count(*) from eos.notification_outbox where user_id = uid and kind = 'test' and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'eos:test_email_limit' using errcode = '22023';
  end if;
  insert into eos.notification_prefs (user_id) values (uid) on conflict (user_id) do nothing;
  insert into eos.notification_outbox (job_id, user_id, kind, period_key, includes, next_attempt_at, expires_at, created_at)
  values (id, uid, 'test', 'test:' || id, array['test'], now(), now() + interval '1 hour', now());
  return id;
end $$;

-- ---------------------------------------------------------------------------------------------- 4. hàm cho eos-notify
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'eos_notifier') then
    create role eos_notifier nologin noinherit;
  end if;
end $$;
grant authenticated to eos_notifier;
grant usage on schema eos to eos_notifier;
comment on role eos_notifier is 'Edge Function eos-notify. NOINHERIT; chỉ gọi hàm notify_*. LOGIN/mật khẩu đặt thủ công, không bao giờ trong repo.';

-- Loại đang bật theo tuỳ chọn hiện tại.
create function eos.notify_kind_on(p eos.notification_prefs, p_kind text) returns boolean
language sql immutable set search_path = ''
as $$ select case p_kind when 'study' then p.study_on when 'review' then p.review_on when 'weekly' then p.weekly_on when 'test' then true else false end $$;

-- Lập kế hoạch: ai đến giờ thì có đúng một việc. Gọi lại bao nhiêu lần cũng không sinh thêm (khoá duy nhất).
create function eos.notify_plan(p_now timestamptz default null) returns integer
language plpgsql security definer set search_path = ''
as $$
declare t timestamptz := coalesce(p_now, now()); n int;
begin
  -- Một người lập kế hoạch tại một thời điểm: nếu không, hai lượt chạy lệch nhịp có thể đánh dấu 'merged' mà không thư nào chứa nó.
  perform pg_advisory_xact_lock(hashtextextended('eos:notify', 0));
  delete from eos.notification_outbox where created_at < t - interval '90 days';

  with u as (
    select p.*, pr.timezone as tz, (t at time zone pr.timezone)::date as today
    from eos.notification_prefs p join eos.profiles pr on pr.user_id = p.user_id join auth.users a on a.id = p.user_id
    where a.email_confirmed_at is not null and nullif(a.email, '') is not null and eos.has_active_consent(p.user_id, 'email_notifications')
  ),
  slot as (
    -- Xét cả hôm qua: cửa sổ gửi có thể qua nửa đêm. slot_at tính theo múi giờ người dùng nên đúng cả ngày đổi giờ mùa hè.
    select u.user_id, k.kind, to_char(d.day, 'YYYY-MM-DD') as period_key, (d.day + k.at) at time zone u.tz as slot_at, k.win
    from u cross join lateral (values (u.today), (u.today - 1)) d(day)
    cross join lateral (values
      ('study', u.study_on, u.study_time, null::smallint, interval '2 hours'), ('review', u.review_on, u.review_time, null, interval '2 hours'),
      ('weekly', u.weekly_on, u.weekly_time, u.weekly_dow, interval '24 hours')) k(kind, is_on, at, dow, win)
    where k.is_on and (k.dow is null or k.dow = extract(dow from d.day))
  ),
  fresh as (
    select s.*, s.slot_at + s.win as expires_at from slot s
    where s.slot_at <= t and t < s.slot_at + s.win
      and not exists (select 1 from eos.notification_outbox o where o.user_id = s.user_id and o.kind = s.kind and o.period_key = s.period_key)
  )
  insert into eos.notification_outbox (user_id, kind, period_key, includes, status, next_attempt_at, expires_at, created_at)
  select f.user_id, f.kind, f.period_key,
         case when f.kind = 'study' and exists (select 1 from fresh g where g.user_id = f.user_id and g.kind = 'review') then array['study', 'review'] else array[f.kind] end,
         case when f.kind = 'review' and exists (select 1 from fresh g where g.user_id = f.user_id and g.kind = 'study') then 'merged' else 'queued' end,
         t, f.expires_at, t
  from fresh f
  on conflict (user_id, kind, period_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Nhận việc. `sending` quá hạn giữ chỗ = tiến trình chết giữa lúc gửi → KHÔNG biết thư đã đi chưa → unknown, không gửi lại.
create function eos.notify_claim(p_limit integer default 5, p_now timestamptz default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare t timestamptz := coalesce(p_now, now()); out jsonb;
begin
  update eos.notification_outbox set status = 'unknown', reason = 'lease_lost', lease_token = null, lease_until = null
  where status = 'sending' and lease_until < t;
  update eos.notification_outbox set status = 'skipped', reason = 'expired', lease_token = null, lease_until = null
  where expires_at <= t and (status = 'queued' or (status = 'claimed' and lease_until < t));
  with pick as (
    select job_id from eos.notification_outbox
    where (status = 'queued' and next_attempt_at <= t) or (status = 'claimed' and lease_until < t)
    order by next_attempt_at, job_id limit least(greatest(p_limit, 1), 20) for update skip locked
  ), got as (
    update eos.notification_outbox o set status = 'claimed', reason = null, lease_token = gen_random_uuid(), lease_until = t + interval '5 minutes'
    from pick where o.job_id = pick.job_id returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('jobId', g.job_id, 'token', g.lease_token, 'userId', g.user_id, 'kind', g.kind, 'periodKey', g.period_key,
           'kinds', array(select k from unnest(g.includes) k where coalesce(eos.notify_kind_on(p, k), false)),
           'coach', coalesce(p.coach_on, false),
           -- Ngày của kỳ, không phải ngày lúc chạy: thư 23:30 gửi lúc 00:10 vẫn nói về ngày hôm trước.
           'today', case when g.kind = 'test' then (t at time zone pr.timezone)::date else g.period_key::date end) order by g.next_attempt_at, g.job_id), '[]'::jsonb)
  into out
  from got g join eos.profiles pr on pr.user_id = g.user_id left join eos.notification_prefs p on p.user_id = g.user_id;
  return out;
end $$;

-- Cổng cuối ngay trước khi gửi: kiểm lại mọi điều kiện trong một giao dịch, và là nơi DUY NHẤT trả địa chỉ email.
create function eos.notify_begin_send(p_job uuid, p_token uuid, p_kinds text[], p_now timestamptz default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare t timestamptz := coalesce(p_now, now()); o eos.notification_outbox; p eos.notification_prefs; tz text; addr text; lt timestamp;
        day0 timestamptz; q timestamptz; why text;
begin
  perform pg_advisory_xact_lock(hashtextextended('eos:notify', 0));   -- hạn mức được đếm và ghi nguyên tử
  select * into o from eos.notification_outbox where job_id = p_job for update;
  if not found or o.status <> 'claimed' or o.lease_token is distinct from p_token then return jsonb_build_object('ok', false, 'reason', 'lease_lost'); end if;
  select * into p from eos.notification_prefs where user_id = o.user_id;
  select timezone into tz from eos.profiles where user_id = o.user_id;
  select a.email into addr from auth.users a where a.id = o.user_id and a.email_confirmed_at is not null and nullif(a.email, '') is not null;
  lt := t at time zone tz;
  day0 := lt::date::timestamp at time zone tz;

  if o.expires_at <= t then why := 'expired';
  elsif not eos.has_active_consent(o.user_id, 'email_notifications') then why := 'consent_revoked';
  elsif addr is null then why := 'no_verified_email';
  elsif coalesce(cardinality(p_kinds), 0) = 0 or not p_kinds <@ o.includes
        or exists (select 1 from unnest(p_kinds) k where not coalesce(eos.notify_kind_on(p, k), false)) then why := 'turned_off';
  elsif (select count(*) from eos.notification_outbox where sending_at > t - interval '24 hours') >= 20 then why := 'cap_global';
  elsif o.kind <> 'test' then
    if (select count(*) from eos.notification_outbox where user_id = o.user_id and sending_at >= day0 and kind <> 'test') >= 3 then why := 'cap_user';
    elsif o.kind in ('study', 'review') and (select count(*) from eos.notification_outbox where user_id = o.user_id and sending_at >= day0
           and kind in ('study', 'review')) >= 2 then why := 'cap_reminder';
    elsif eos.notify_in_quiet(lt::time, p.quiet_start, p.quiet_end) then
      q := (lt::date + p.quiet_end) at time zone tz;
      if q <= t then q := (lt::date + 1 + p.quiet_end) at time zone tz; end if;
      if q < o.expires_at then
        update eos.notification_outbox set status = 'queued', reason = 'quiet_hours', next_attempt_at = q, lease_token = null, lease_until = null where job_id = p_job;
        return jsonb_build_object('ok', false, 'reason', 'quiet_hours', 'deferred', true);
      end if;
      why := 'quiet_hours';
    end if;
  end if;
  if why is not null then
    update eos.notification_outbox set status = 'skipped', reason = why, lease_token = null, lease_until = null where job_id = p_job;
    return jsonb_build_object('ok', false, 'reason', why);
  end if;
  update eos.notification_outbox set status = 'sending', attempts = attempts + 1, sending_at = t, lease_until = t + interval '5 minutes' where job_id = p_job;
  return jsonb_build_object('ok', true, 'email', addr);
end $$;

-- Ghi kết quả. retry: 5, 15, 60 phút, tối đa 4 lần gửi và không quá hạn thư.
create function eos.notify_finish(p_job uuid, p_token uuid, p_outcome text, p_reason text default null, p_now timestamptz default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare t timestamptz := coalesce(p_now, now()); o eos.notification_outbox; st text := p_outcome; why text := p_reason; nx timestamptz;
begin
  if p_outcome not in ('sent', 'retry', 'failed', 'unknown', 'skipped') then raise exception 'eos:invalid_outcome' using errcode = '22023'; end if;
  select * into o from eos.notification_outbox where job_id = p_job for update;
  if not found or o.lease_token is distinct from p_token or not (o.status = 'sending' or (o.status = 'claimed' and p_outcome = 'skipped')) then return 'lease_lost'; end if;
  if p_outcome = 'retry' then
    nx := t + case o.attempts when 1 then interval '5 minutes' when 2 then interval '15 minutes' else interval '60 minutes' end;
    if o.attempts >= 4 or nx >= o.expires_at then st := 'failed'; else st := 'queued'; end if;
  end if;
  update eos.notification_outbox set status = st, reason = why, lease_token = null, lease_until = null,
    next_attempt_at = case when st = 'queued' then nx else next_attempt_at end,
    -- Chắc chắn chưa gửi thì trả lại hạn mức; 'unknown' vẫn tính vì có thể đã gửi.
    sending_at = case when st in ('sent', 'unknown') then sending_at end, sent_at = case when st = 'sent' then t end
  where job_id = p_job;
  return st;
end $$;

-- Huỷ đăng ký từ link trong thư (mã đã được eos-notify kiểm chữ ký). Chỉ TẮT, không bao giờ bật.
create function eos.notify_unsubscribe(p_user uuid, p_kinds text[]) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from eos.profiles where user_id = p_user) then return false; end if;
  if 'test' = any (p_kinds) then
    if eos.has_active_consent(p_user, 'email_notifications') then
      insert into eos.consent_records (user_id, consent_type, status, policy_version, revoked_at) values (p_user, 'email_notifications', 'revoked', 'unsubscribe-link', now());
    end if;
    return true;
  end if;
  update eos.notification_prefs set study_on = study_on and not 'study' = any (p_kinds), review_on = review_on and not 'review' = any (p_kinds),
    weekly_on = weekly_on and not 'weekly' = any (p_kinds), updated_at = now() where user_id = p_user;
  return true;
end $$;

-- ---------------------------------------------------------------------------------------------- 5. xuất dữ liệu
create or replace function eos.export_sections() returns text[]
language sql immutable set search_path = ''
as $$ select array['profile','devices','consent_records','learning_sessions','learning_session_instances','learning_time_intervals',
                   'learning_events','exam_results','learning_notes','review_items','knowledge_entries','knowledge_tags',
                   'knowledge_entry_tags','knowledge_review_log','data_tombstones','privacy_requests','notification_prefs','notification_outbox'] $$;
alter function eos.export_sort_key(text) rename to export_sort_key_0011;
create function eos.export_sort_key(p_section text) returns text
language sql immutable set search_path = ''
as $$ select case p_section when 'notification_prefs' then 't.user_id::text' when 'notification_outbox' then 't.job_id::text'
                            else eos.export_sort_key_0011(p_section) end $$;

-- ---------------------------------------------------------------------------------------------- 6. quyền
revoke execute on all functions in schema eos from public, anon;
revoke all on function eos.trg_profiles_clear_notifications(), eos.export_sort_key(text), eos.export_sort_key_0011(text) from authenticated;
revoke all on function eos.notify_kind_on(eos.notification_prefs, text), eos.notify_plan(timestamptz), eos.notify_claim(integer, timestamptz),
  eos.notify_begin_send(uuid, uuid, text[], timestamptz), eos.notify_finish(uuid, uuid, text, text, timestamptz), eos.notify_unsubscribe(uuid, text[])
  from authenticated, service_role;
grant execute on function eos.notify_in_quiet(time, time, time), eos.save_my_notification_prefs(jsonb), eos.request_my_test_email() to authenticated;
grant execute on function eos.notify_plan(timestamptz), eos.notify_claim(integer, timestamptz), eos.notify_begin_send(uuid, uuid, text[], timestamptz),
  eos.notify_finish(uuid, uuid, text, text, timestamptz), eos.notify_unsubscribe(uuid, text[]) to eos_notifier;

update eos.db_meta set value = '0.4.0', updated_at = now() where key = 'db_version';
