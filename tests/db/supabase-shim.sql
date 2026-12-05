-- ============================================================================
-- Test-only shim that reproduces the parts of Supabase the migrations rely on.
-- It is NOT Supabase. It exists so RLS can be exercised on plain PostgreSQL.
--   • roles anon / authenticated (NOLOGIN, no inheritance)
--   • service_role with BYPASSRLS (as in Supabase)
--   • auth.users and auth.uid() reading request.jwt.claim.sub
--   • storage.buckets / storage.objects
--   • default privileges granting public tables to all three roles (Supabase default)
-- ============================================================================
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean not null default false);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
insert into storage.buckets (id, name, public) values ('matchpoint-cvs', 'matchpoint-cvs', true)
  on conflict (id) do nothing;

grant usage on schema public, auth, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
