-- ============================================================================
-- MatchPoint AI — Migration 007: Move to schema matchpoint + security hardening
-- 007_security_hardening.sql
--
-- Run AFTER 006_fix_schema.sql in the Supabase SQL Editor.
-- This migration moves the application tables from public to the dedicated
-- schema "matchpoint" (idempotent; skipped when already moved) and then applies
-- the security fixes below against matchpoint.*. The Supabase project must list
-- "matchpoint" under Settings -> API -> Exposed schemas.
-- Status: applied to the shared Supabase project (upuhppsbolpdpaighzfq) on 2026-12-07
-- via migration name matchpoint_007_security_hardening. Local test DB: 001-007.
--
-- Fixes addressed (see docs/qa/AUDIT-2026-12-05.md):
--   F-03  Anonymous CV rows were readable with the public anon key.
--   F-04  Match / application rows with no owner were readable by anyone.
--   F-05  Browser sessions could update their own candidate row, including
--         tags and user_id (no WITH CHECK, no column restriction).
--   F-06  Agency owner UPDATE policy lacked WITH CHECK.
--   Schema  Tables live in schema matchpoint (shared project, one schema per app).
--   CLAUDE.md  Audit logs must be immutable (INSERT-only).
--   F-07  Agency policies queried agency_members from inside agency_members
--         policies, which Postgres rejects with "infinite recursion detected".
--         Membership is now read through SECURITY DEFINER helpers.
--
-- Before running on a database that already holds data, review:
--   select count(*) from matchpoint.candidates where user_id is null;
-- Those rows are no longer visible to any browser client after this migration.
-- Decide on retention/deletion per docs/adr/0001-authorization-model.md; this
-- script does not delete data.
-- ============================================================================

-- ── 0. Schema: create "matchpoint" and move the tables out of public ───────
create schema if not exists matchpoint;

do $$
declare
  t text;
begin
  foreach t in array array[
    'agency_members', 'agencies', 'jobs', 'candidates', 'matches',
    'applications', 'notification_log'
  ] loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) then
      execute format('alter table public.%I set schema matchpoint', t);
    end if;
  end loop;
end $$;

grant usage on schema matchpoint to authenticated, service_role;
revoke usage on schema matchpoint from anon;

-- ── 1. candidates ────────────────────────────────────────────────────────────
drop policy if exists "candidates_select_own" on matchpoint.candidates;
create policy "candidates_select_own"
  on matchpoint.candidates for select
  to authenticated
  using (auth.uid() = user_id);

-- Browser clients never write candidates. All writes go through server actions
-- using the service role (which bypasses RLS).
drop policy if exists "candidates_update_own" on matchpoint.candidates;

-- ── 2. matches ───────────────────────────────────────────────────────────────
drop policy if exists "matches_select_own" on matchpoint.matches;
create policy "matches_select_own"
  on matchpoint.matches for select
  to authenticated
  using (
    exists (
      select 1 from matchpoint.candidates c
      where c.id = matches.candidate_id
        and c.user_id = auth.uid()
    )
  );

-- ── 3. applications ──────────────────────────────────────────────────────────
drop policy if exists "applications_select_own" on matchpoint.applications;
create policy "applications_select_own"
  on matchpoint.applications for select
  to authenticated
  using (
    exists (
      select 1 from matchpoint.candidates c
      where c.id = applications.candidate_id
        and c.user_id = auth.uid()
    )
  );

-- ── 4. agencies ──────────────────────────────────────────────────────────────
-- Membership lookups run as SECURITY DEFINER so they bypass RLS on
-- agency_members. Policies that query agency_members directly recurse (F-07).
create or replace function matchpoint.current_agency_ids()
returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select agency_id from matchpoint.agency_members where user_id = auth.uid()
$$;

create or replace function matchpoint.current_owned_agency_ids()
returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select agency_id from matchpoint.agency_members where user_id = auth.uid() and role = 'owner'
$$;

revoke execute on function matchpoint.current_agency_ids(), matchpoint.current_owned_agency_ids() from public, anon;
grant execute on function matchpoint.current_agency_ids(), matchpoint.current_owned_agency_ids() to authenticated;

drop policy if exists "agency_members_can_read_agency" on matchpoint.agencies;
create policy "agency_members_can_read_agency"
  on matchpoint.agencies for select
  to authenticated
  using (id in (select matchpoint.current_agency_ids()));

drop policy if exists "agency_members_can_read_members" on matchpoint.agency_members;
create policy "agency_members_can_read_members"
  on matchpoint.agency_members for select
  to authenticated
  using (agency_id in (select matchpoint.current_agency_ids()));

drop policy if exists "agency_owners_can_update" on matchpoint.agencies;
create policy "agency_owners_can_update"
  on matchpoint.agencies for update
  to authenticated
  using (id in (select matchpoint.current_owned_agency_ids()))
  with check (id in (select matchpoint.current_owned_agency_ids()));

-- ── 5. anon: no direct table access on private data ─────────────────────────
revoke all on matchpoint.candidates, matchpoint.matches, matchpoint.applications,
              matchpoint.notification_log, matchpoint.agencies, matchpoint.agency_members
  from anon;

-- ── 6. CV storage: bucket must be private (access is via service role) ──────
update storage.buckets set public = false where id = 'matchpoint-cvs';

-- The commented snippet in 001_initial_schema.sql would let any signed-in user
-- write to (and, for cv_read_own, read) the CV bucket from the browser. CV
-- access is service-role only, so no policy for anon/authenticated may exist
-- on storage.objects (audit A-07). No replacement policy is created.
drop policy if exists "cv_upload_auth" on storage.objects;
drop policy if exists "cv_read_own" on storage.objects;

-- ── 7. Append-only audit log ─────────────────────────────────────────────────
create table if not exists matchpoint.audit_events (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid,                       -- auth.users.id of the caller (null = system)
  action       text not null,              -- e.g. cv.uploaded, application.stage_changed
  entity_type  text not null,
  entity_id    uuid,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_audit_events_entity on matchpoint.audit_events (entity_type, entity_id, created_at desc);
create index if not exists idx_audit_events_actor  on matchpoint.audit_events (actor_id, created_at desc);

alter table matchpoint.audit_events enable row level security;
-- No policies: only the service role (which bypasses RLS) can insert or read.
revoke all on matchpoint.audit_events from anon, authenticated;
-- New tables in a custom schema get no default grants: the service role needs them.
grant select, insert on matchpoint.audit_events to service_role;

create or replace function matchpoint.audit_events_reject_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'audit_events is append-only: % is not allowed', tg_op;
end;
$$;

drop trigger if exists trg_audit_events_no_update_delete on matchpoint.audit_events;
create trigger trg_audit_events_no_update_delete
  before update or delete on matchpoint.audit_events
  for each row execute function matchpoint.audit_events_reject_mutation();

drop trigger if exists trg_audit_events_no_truncate on matchpoint.audit_events;
create trigger trg_audit_events_no_truncate
  before truncate on matchpoint.audit_events
  for each statement execute function matchpoint.audit_events_reject_mutation();

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
