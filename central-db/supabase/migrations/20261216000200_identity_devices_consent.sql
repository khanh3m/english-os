-- =====================================================================================================
-- Migration 0200: danh tính người học (ENGLISH OS, tương thích Supabase Auth), thiết bị, đồng ý (consent)
-- Danh tính = auth.users.id (ENGLISH OS). KHÔNG dùng định danh tài khoản STUDY4. KHÔNG thu email/SĐT trong eos.
-- Roll-forward only. Chỉ tạo đối tượng mới.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- profiles
create table eos.profiles (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  display_name         text check (display_name is null or (char_length(display_name) between 1 and 80 and display_name !~ '[[:cntrl:]<>]')),
  preferred_language   text not null default 'vi' check (preferred_language ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  timezone             text not null default 'Asia/Ho_Chi_Minh' check (char_length(timezone) between 1 and 64),
  learning_preferences jsonb not null default '{}'::jsonb
                       check (jsonb_typeof(learning_preferences) = 'object' and pg_column_size(learning_preferences) <= 4096
                              and eos.is_safe_json(learning_preferences)),
  -- Thế hệ dữ liệu: tăng khi người dùng xoá TOÀN BỘ dữ liệu học tập trên máy chủ. Thiết bị có thế hệ cũ bị chặn đồng bộ
  -- (resync_required) để hàng đợi cũ không tái tạo dữ liệu đã xoá.
  data_generation      integer not null default 1 check (data_generation >= 1),
  data_cleared_at      timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
comment on table eos.profiles is 'Hồ sơ người học tối thiểu. Không chứa email, số điện thoại hay định danh STUDY4.';

-- Múi giờ phải là tên IANA PostgreSQL biết (dùng cho tổng hợp theo ngày).
create function eos.trg_profiles_validate() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'eos:invalid_timezone' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    -- Các cột hệ thống không được đổi qua UPDATE trực tiếp.
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- data_generation / data_cleared_at: người dùng không có quyền UPDATE cột (column-level grant, migration 0600);
    -- chỉ hàm eos.delete_all_learning_data() (SECURITY DEFINER) thay đổi, và chỉ tăng.
    if new.data_generation < old.data_generation then
      raise exception 'eos:data_generation_cannot_decrease' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_validate before insert or update on eos.profiles
  for each row execute function eos.trg_profiles_validate();

-- Tạo hồ sơ khi cần (không đặt trigger trên auth.users để không phụ thuộc quyền sở hữu schema auth).
create function eos.ensure_profile(p_user_id uuid) returns void
language sql security definer set search_path = ''
as $$ insert into eos.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing $$;
revoke all on function eos.ensure_profile(uuid) from public, anon, authenticated;

-- Người dùng đã xác thực tự tạo/cập nhật hồ sơ của mình.
create function eos.upsert_my_profile(p_display_name text default null, p_timezone text default null,
                                      p_preferred_language text default null)
returns eos.profiles
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); r eos.profiles;
begin
  perform eos.ensure_profile(uid);
  update eos.profiles set
    display_name = coalesce(p_display_name, display_name),
    timezone = coalesce(p_timezone, timezone),
    preferred_language = coalesce(p_preferred_language, preferred_language)
  where user_id = uid
  returning * into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------------------------- devices
create table eos.devices (
  device_id          uuid not null default gen_random_uuid() primary key,
  user_id            uuid not null references eos.profiles (user_id) on delete cascade,
  label              text not null check (char_length(label) between 1 and 60 and label !~ '[[:cntrl:]<>]'),
  client_kind        text not null default 'lac-copilot-extension' check (client_kind in ('lac-copilot-extension')),
  extension_version  text not null check (extension_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  schema_version     text not null check (eos.is_schema_version(schema_version)),
  data_generation    integer not null default 1 check (data_generation >= 1),
  registered_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  revoked_at         timestamptz,
  revoked_reason     text check (revoked_reason is null or char_length(revoked_reason) <= 120),
  unique (user_id, device_id)
);
comment on table eos.devices is
  'Thiết bị (một cài đặt extension) của người học. Không phải sessionId/instanceId/tabId; không thu serial, MAC hay fingerprint.';
create index devices_user_last_seen_idx on eos.devices (user_id, last_seen_at desc);

create function eos.register_device(p_label text, p_extension_version text, p_schema_version text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); gen int; did uuid; n int;
begin
  perform eos.ensure_profile(uid);
  select count(*) into n from eos.devices where user_id = uid and revoked_at is null;
  if n >= 20 then raise exception 'eos:too_many_devices' using errcode = '54000'; end if;
  select data_generation into gen from eos.profiles where user_id = uid;
  insert into eos.devices (user_id, label, extension_version, schema_version, data_generation)
  values (uid, p_label, p_extension_version, p_schema_version, gen)
  returning device_id into did;
  return did;
end $$;

-- Trả về thiết bị nếu thuộc người dùng hiện tại và chưa bị thu hồi; ngược lại báo lỗi (không tiết lộ thiết bị người khác).
create function eos.assert_active_device(p_user_id uuid, p_device_id uuid) returns eos.devices
language plpgsql security definer set search_path = ''
as $$
declare d eos.devices;
begin
  select * into d from eos.devices where device_id = p_device_id and user_id = p_user_id;
  if not found then raise exception 'eos:device_not_registered' using errcode = '42501'; end if;
  if d.revoked_at is not null then raise exception 'eos:device_revoked' using errcode = '42501'; end if;
  return d;
end $$;
revoke all on function eos.assert_active_device(uuid, uuid) from public, anon, authenticated;

create function eos.revoke_device(p_device_id uuid, p_reason text default 'user_request') returns void
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user();
begin
  update eos.devices set revoked_at = coalesce(revoked_at, now()), revoked_reason = left(coalesce(p_reason, 'user_request'), 120)
  where device_id = p_device_id and user_id = uid;
  if not found then raise exception 'eos:device_not_registered' using errcode = '42501'; end if;
  insert into eos.privacy_requests (user_id, request_type, status, completed_at, affected)
  values (uid, 'revoke_device', 'completed', now(), jsonb_build_object('devices', 1));
end $$;

-- ---------------------------------------------------------------------------------------------- consent
-- Sổ ghi đồng ý chỉ-thêm (append-only). Trạng thái hiện tại = bản ghi mới nhất theo từng loại.
-- Đồng ý theo dõi CỤC BỘ (local_tracking) KHÔNG bao hàm đồng ý đồng bộ lên máy chủ.
create table eos.consent_records (
  consent_id     uuid not null default gen_random_uuid() primary key,
  user_id        uuid not null references eos.profiles (user_id) on delete cascade,
  consent_type   text not null check (consent_type in ('local_tracking', 'remote_sync_activity', 'remote_sync_knowledge',
                                                         'optional_analytics', 'ai_processing')),
  status         text not null check (status in ('granted', 'revoked')),
  policy_version text not null check (policy_version ~ '^[0-9A-Za-z._-]{1,40}$'),
  scope          jsonb not null default '{}'::jsonb
                 check (jsonb_typeof(scope) = 'object' and pg_column_size(scope) <= 2048 and eos.is_safe_json(scope)),
  effective_at   timestamptz not null default now(),
  -- Chỉ có ở bản ghi status = 'revoked' (= thời điểm thu hồi).
  revoked_at     timestamptz,
  device_id      uuid,
  recorded_at    timestamptz not null default clock_timestamp(),
  -- Thứ tự ghi đơn điệu: phân định bản ghi mới nhất kể cả khi effective_at trùng nhau (cùng giao dịch).
  record_seq     bigint generated always as identity,
  check ((status = 'revoked') = (revoked_at is not null)),
  foreign key (user_id, device_id) references eos.devices (user_id, device_id) on delete set null (device_id)
);
create index consent_user_type_idx on eos.consent_records (user_id, consent_type, effective_at desc, record_seq desc);

create function eos.trg_consent_append_only() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Ngoại lệ duy nhất: khoá ngoại ON DELETE SET NULL (device_id) khi thiết bị bị xoá (xoá tài khoản).
  if new.device_id is null and old.device_id is not null
     and (to_jsonb(new) - 'device_id') = (to_jsonb(old) - 'device_id') then
    return new;
  end if;
  raise exception 'eos:consent_records_append_only' using errcode = '42501';
end $$;
create trigger consent_append_only before update on eos.consent_records
  for each row execute function eos.trg_consent_append_only();

create function eos.has_active_consent(p_user_id uuid, p_type text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select status = 'granted' from eos.consent_records
                   where user_id = p_user_id and consent_type = p_type
                   order by effective_at desc, record_seq desc limit 1), false)
$$;
revoke all on function eos.has_active_consent(uuid, text) from public, anon, authenticated;

create function eos.record_consent(p_type text, p_granted boolean, p_policy_version text,
                                   p_scope jsonb default '{}'::jsonb, p_device_id uuid default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); cid uuid;
begin
  perform eos.ensure_profile(uid);
  if p_device_id is not null then perform eos.assert_active_device(uid, p_device_id); end if;
  insert into eos.consent_records (user_id, consent_type, status, policy_version, scope, revoked_at, device_id)
  values (uid, p_type, case when p_granted then 'granted' else 'revoked' end, p_policy_version, coalesce(p_scope, '{}'::jsonb),
          case when p_granted then null else now() end, p_device_id)
  returning consent_id into cid;
  return cid;
end $$;

create view eos.v_consent_current with (security_invoker = true) as
select distinct on (c.user_id, c.consent_type)
  c.user_id, c.consent_type, c.status, c.policy_version, c.scope, c.effective_at,
  case when c.status = 'revoked' then c.revoked_at end as revoked_at,
  (select max(g.effective_at) from eos.consent_records g
    where g.user_id = c.user_id and g.consent_type = c.consent_type and g.status = 'granted') as last_granted_at
from eos.consent_records c
order by c.user_id, c.consent_type, c.effective_at desc, c.record_seq desc;

-- ---------------------------------------------------------------------------------------------- grants
revoke all on function eos.upsert_my_profile(text, text, text), eos.register_device(text, text, text),
  eos.revoke_device(uuid, text), eos.record_consent(text, boolean, text, jsonb, uuid) from public, anon;
grant execute on function eos.upsert_my_profile(text, text, text), eos.register_device(text, text, text),
  eos.revoke_device(uuid, text), eos.record_consent(text, boolean, text, jsonb, uuid) to authenticated;
revoke all on function eos.trg_profiles_validate(), eos.trg_consent_append_only() from public, anon, authenticated;
