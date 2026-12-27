-- ============================================================================
-- MatchPoint AI — Migration 011: least-privilege grants + helper hardening
-- 011_least_privilege_grants.sql
--
-- Run AFTER 010_agencies_column_grants.sql (tables live in schema "matchpoint"). Idempotent.
--
-- The app only reads through browser/session (authenticated) clients; every
-- write goes through the service role (src/lib/supabase/service.ts). Remaining
-- table privileges held by authenticated/anon were never needed and widen the
-- attack surface if an RLS policy is ever added by mistake:
--   a) TRUNCATE / TRIGGER / REFERENCES are never needed by API roles.
--      (TRUNCATE is not subject to RLS at all.)
--   b) agency_members, applications, notification_log: INSERT/UPDATE/DELETE
--      are not needed by authenticated (SELECT stays, filtered by RLS).
--   c) agencies: INSERT/DELETE are not needed. UPDATE is NOT touched here: the
--      column-level grant from 010 (name, website, description, updated_at) stays.
--   d) SECURITY DEFINER helpers pin search_path to pg_catalog, pg_temp. Their
--      bodies reference only matchpoint.* and auth.uid() (schema-qualified).
--   e) The audit trigger function is not callable by API roles (triggers do not
--      need EXECUTE by the invoking user).
-- ============================================================================

-- a) never needed by API roles
revoke truncate, trigger, references on all tables in schema matchpoint from authenticated, anon;

-- b) writes only via service role
revoke insert, update, delete on matchpoint.agency_members, matchpoint.applications, matchpoint.notification_log from authenticated;

-- c) agencies: keep SELECT and the 010 column-level UPDATE; drop INSERT/DELETE
revoke insert, delete on matchpoint.agencies from authenticated;

-- candidates, jobs, matches: browser clients never write (service role only).
-- No-op on a project where these grants were never given; closes them where
-- Supabase default privileges added them. SELECT is left as is.
revoke insert, update, delete on matchpoint.candidates, matchpoint.jobs, matchpoint.matches from authenticated, anon;

-- Future tables/functions created by the migration role get no API grants.
alter default privileges in schema matchpoint revoke all on tables from anon, authenticated;
alter default privileges in schema matchpoint revoke all on sequences from anon, authenticated;
alter default privileges in schema matchpoint revoke execute on functions from public, anon, authenticated;

-- d) pin search_path of SECURITY DEFINER helpers (bodies are fully qualified)
alter function matchpoint.current_agency_ids() set search_path = pg_catalog, pg_temp;
alter function matchpoint.current_owned_agency_ids() set search_path = pg_catalog, pg_temp;
-- keep: execute for authenticated (used by RLS policies), none for anon/public
revoke execute on function matchpoint.current_agency_ids(), matchpoint.current_owned_agency_ids() from public, anon;
grant execute on function matchpoint.current_agency_ids(), matchpoint.current_owned_agency_ids() to authenticated;

-- e) trigger function is not an API surface
revoke execute on function matchpoint.audit_events_reject_mutation() from public, anon, authenticated;

notify pgrst, 'reload schema';
