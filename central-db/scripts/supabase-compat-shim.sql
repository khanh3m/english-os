-- =====================================================================================================
-- CHỈ DÙNG CHO CƠ SỞ DỮ LIỆU KIỂM THỬ DÙNG-MỘT-LẦN (không phải migration, không chạy trên Supabase thật).
-- Tạo tối thiểu những gì Supabase cung cấp sẵn (vai trò anon/authenticated/service_role, schema auth, auth.users, auth.uid())
-- khi chúng CHƯA tồn tại — ví dụ database mới tạo trong container supabase/postgres (schema auth chỉ có ở DB "postgres")
-- hoặc PostgreSQL thuần. Idempotent; không thay thế đối tượng đã có.
-- =====================================================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id         uuid primary key,
  aud        varchar(255),
  role       varchar(255),
  email      varchar(255),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'auth' and p.proname = 'uid') then
    execute $f$
      create function auth.uid() returns uuid language sql stable as $b$
        select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
      $b$ $f$;
    execute 'grant execute on function auth.uid() to anon, authenticated, service_role';
  end if;
end $$;

-- Supabase đặt extension trong schema "extensions". Migration của eos không cần extension nào (gen_random_uuid, sha256 là hàm lõi).
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
