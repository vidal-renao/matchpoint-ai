-- ============================================================================
-- MatchPoint AI — Migration 010: column-level UPDATE grants on agencies
-- 010_agencies_column_grants.sql
--
-- Run AFTER 009_team_invites.sql (tables live in schema "matchpoint"). Idempotent.
--
-- Problem: policy "agency_owners_can_update" (007) restricts WHICH ROWS an owner
-- may update, but not which columns, and `authenticated` held a table-level
-- UPDATE grant. An owner could therefore write plan, active_jobs_limit,
-- subscription_status, current_period_end, stripe_customer_id and
-- stripe_subscription_id straight from the browser (plan escalation without
-- paying), or change slug / owner_email / status / trial_ends_at.
--
-- Fix: remove the table-level UPDATE grant and grant UPDATE only on the profile
-- columns an owner may edit. Billing and ownership columns are written only by
-- the service role (Stripe webhook, server actions), which is unaffected.
-- The app itself currently edits agencies through the service role after an
-- owner check (src/lib/actions/agency.ts updateAgency), so this grant is the
-- minimum needed for direct, session-scoped edits of the profile fields.
-- ============================================================================

revoke update on matchpoint.agencies from authenticated;
grant update (name, website, description, updated_at) on matchpoint.agencies to authenticated;

notify pgrst, 'reload schema';
