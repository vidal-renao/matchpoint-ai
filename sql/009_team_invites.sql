-- ============================================================================
-- MatchPoint AI — Migration 009: Team Invitations
-- 009_team_invites.sql
--
-- Run AFTER 008_stripe_billing.sql (tables live in schema "matchpoint").
-- Renumbered from 008 when integrating setup-ecommerce. Idempotent.
--
-- Invitation tokens are bearer secrets. Browser clients cannot read them: only
-- agency owners may SELECT, and the app itself uses the service role.
-- ============================================================================

create table if not exists matchpoint.agency_invitations (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references matchpoint.agencies(id) on delete cascade,
  email       text not null,
  role        text not null default 'recruiter' check (role in ('recruiter', 'viewer')),
  -- 64 hex chars from two random UUIDs; avoids a pgcrypto dependency.
  token       text not null unique
              default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  invited_by  uuid not null,                       -- auth.users.id
  accepted_at timestamptz,
  expires_at  timestamptz not null default now() + interval '7 days',
  created_at  timestamptz not null default now(),
  unique (agency_id, email)
);

create index if not exists idx_invitations_agency_id on matchpoint.agency_invitations (agency_id);
create index if not exists idx_invitations_email     on matchpoint.agency_invitations (email);
-- token already has a unique index.

alter table matchpoint.agency_invitations enable row level security;

drop policy if exists "members_can_read_invitations" on matchpoint.agency_invitations;
drop policy if exists "owners_can_read_invitations" on matchpoint.agency_invitations;
create policy "owners_can_read_invitations"
  on matchpoint.agency_invitations for select
  to authenticated
  using (agency_id in (select matchpoint.current_owned_agency_ids()));

revoke all on matchpoint.agency_invitations from anon, authenticated;
grant select on matchpoint.agency_invitations to authenticated;
-- New tables in a custom schema get no default grants: the service role needs them.
grant select, insert, update, delete on matchpoint.agency_invitations to service_role;

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
