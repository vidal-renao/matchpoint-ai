-- ============================================================================
-- MatchPoint AI — Migration 007: Security hardening (RLS + audit log)
-- 007_security_hardening.sql
--
-- Run AFTER 006_fix_schema.sql in the Supabase SQL Editor.
-- Status: committed to the repository, NOT applied to any environment yet.
--
-- Fixes addressed (see docs/qa/AUDIT-2026-12-05.md):
--   F-03  Anonymous CV rows were readable with the public anon key.
--   F-04  Match / application rows with no owner were readable by anyone.
--   F-05  Browser sessions could update their own candidate row, including
--         tags and user_id (no WITH CHECK, no column restriction).
--   F-06  Agency owner UPDATE policy lacked WITH CHECK.
--   CLAUDE.md  Audit logs must be immutable (INSERT-only).
--   F-07  Agency policies queried agency_members from inside agency_members
--         policies, which Postgres rejects with "infinite recursion detected".
--         Membership is now read through SECURITY DEFINER helpers.
--
-- Before running on a database that already holds data, review:
--   select count(*) from candidates where user_id is null;
-- Those rows are no longer visible to any browser client after this migration.
-- Decide on retention/deletion per docs/adr/0001-authorization-model.md; this
-- script does not delete data.
-- ============================================================================

-- ── 1. candidates ────────────────────────────────────────────────────────────
drop policy if exists "candidates_select_own" on candidates;
create policy "candidates_select_own"
  on candidates for select
  to authenticated
  using (auth.uid() = user_id);

-- Browser clients never write candidates. All writes go through server actions
-- using the service role (which bypasses RLS).
drop policy if exists "candidates_update_own" on candidates;

-- ── 2. matches ───────────────────────────────────────────────────────────────
drop policy if exists "matches_select_own" on matches;
create policy "matches_select_own"
  on matches for select
  to authenticated
  using (
    exists (
      select 1 from candidates c
      where c.id = matches.candidate_id
        and c.user_id = auth.uid()
    )
  );

-- ── 3. applications ──────────────────────────────────────────────────────────
drop policy if exists "applications_select_own" on applications;
create policy "applications_select_own"
  on applications for select
  to authenticated
  using (
    exists (
      select 1 from candidates c
      where c.id = applications.candidate_id
        and c.user_id = auth.uid()
    )
  );

-- ── 4. agencies ──────────────────────────────────────────────────────────────
-- Membership lookups run as SECURITY DEFINER so they bypass RLS on
-- agency_members. Policies that query agency_members directly recurse (F-07).
create or replace function public.current_agency_ids()
returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select agency_id from agency_members where user_id = auth.uid()
$$;

create or replace function public.current_owned_agency_ids()
returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  select agency_id from agency_members where user_id = auth.uid() and role = 'owner'
$$;

revoke execute on function public.current_agency_ids(), public.current_owned_agency_ids() from public, anon;
grant execute on function public.current_agency_ids(), public.current_owned_agency_ids() to authenticated;

drop policy if exists "agency_members_can_read_agency" on agencies;
create policy "agency_members_can_read_agency"
  on agencies for select
  to authenticated
  using (id in (select public.current_agency_ids()));

drop policy if exists "agency_members_can_read_members" on agency_members;
create policy "agency_members_can_read_members"
  on agency_members for select
  to authenticated
  using (agency_id in (select public.current_agency_ids()));

drop policy if exists "agency_owners_can_update" on agencies;
create policy "agency_owners_can_update"
  on agencies for update
  to authenticated
  using (id in (select public.current_owned_agency_ids()))
  with check (id in (select public.current_owned_agency_ids()));

-- ── 5. anon: no direct table access on private data ─────────────────────────
revoke all on candidates, matches, applications, notification_log,
              agencies, agency_members from anon;

-- ── 6. CV storage: bucket must be private (access is via service role) ──────
update storage.buckets set public = false where id = 'matchpoint-cvs';

-- The commented snippet in 001_initial_schema.sql would let any signed-in user
-- write to (and, for cv_read_own, read) the CV bucket from the browser. CV
-- access is service-role only, so no policy for anon/authenticated may exist
-- on storage.objects (audit A-07). No replacement policy is created.
drop policy if exists "cv_upload_auth" on storage.objects;
drop policy if exists "cv_read_own" on storage.objects;

-- ── 7. Append-only audit log ─────────────────────────────────────────────────
create table if not exists audit_events (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid,                       -- auth.users.id of the caller (null = system)
  action       text not null,              -- e.g. cv.uploaded, application.stage_changed
  entity_type  text not null,
  entity_id    uuid,
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_audit_events_entity on audit_events (entity_type, entity_id, created_at desc);
create index if not exists idx_audit_events_actor  on audit_events (actor_id, created_at desc);

alter table audit_events enable row level security;
-- No policies: only the service role (which bypasses RLS) can insert or read.
revoke all on audit_events from anon, authenticated;

create or replace function audit_events_reject_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_events is append-only: % is not allowed', tg_op;
end;
$$;

drop trigger if exists trg_audit_events_no_update_delete on audit_events;
create trigger trg_audit_events_no_update_delete
  before update or delete on audit_events
  for each row execute function audit_events_reject_mutation();

drop trigger if exists trg_audit_events_no_truncate on audit_events;
create trigger trg_audit_events_no_truncate
  before truncate on audit_events
  for each statement execute function audit_events_reject_mutation();

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
