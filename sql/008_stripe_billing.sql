-- ============================================================================
-- MatchPoint AI — Migration 008: Stripe Billing
-- 008_stripe_billing.sql
--
-- Run AFTER 007_security_hardening.sql (tables live in schema "matchpoint").
-- Renumbered from 007 when integrating setup-ecommerce: 007 is already taken by
-- the security hardening migration, which is applied in the shared project.
-- Idempotent.
-- ============================================================================

alter table matchpoint.agencies
  add column if not exists stripe_customer_id      text unique,
  add column if not exists stripe_subscription_id  text unique,
  add column if not exists subscription_status     text not null default 'trial',
  add column if not exists current_period_end      timestamptz;

-- Indexes for webhook lookups by Stripe ids
create index if not exists idx_agencies_stripe_customer     on matchpoint.agencies (stripe_customer_id);
create index if not exists idx_agencies_stripe_subscription on matchpoint.agencies (stripe_subscription_id);

-- Notify PostgREST to reload schema
notify pgrst, 'reload schema';
