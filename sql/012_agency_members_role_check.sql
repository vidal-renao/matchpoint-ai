-- ============================================================================
-- MatchPoint AI — Migration 012: agency_members.role CHECK
-- 012_agency_members_role_check.sql
--
-- Run AFTER 011_least_privilege_grants.sql (tables live in schema "matchpoint"). Idempotent.
--
-- agency_members.role was free text: the app (AgencyRole) and the RLS policies
-- assume owner | recruiter | viewer, and an unexpected value silently loses
-- every permission. The column is already NOT NULL (default 'recruiter').
-- The constraint is added NOT VALID (brief lock, no table scan) and validated
-- afterwards, so a bad legacy row fails VALIDATE instead of blocking writes.
-- ============================================================================

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'agency_members_role_check'
      and conrelid = 'matchpoint.agency_members'::regclass
  ) then
    alter table matchpoint.agency_members
      add constraint agency_members_role_check
      check (role in ('owner', 'recruiter', 'viewer')) not valid;
  end if;
end $$;

-- No-op when already validated.
alter table matchpoint.agency_members validate constraint agency_members_role_check;

notify pgrst, 'reload schema';
