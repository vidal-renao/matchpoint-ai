-- ============================================================================
-- MatchPoint AI — Migration 007: Stripe Billing
-- Run in Supabase SQL Editor AFTER 006_fix_schema.sql
-- ============================================================================

ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS stripe_customer_id      TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id  TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS subscription_status     TEXT NOT NULL DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS current_period_end      TIMESTAMPTZ;

-- Index for webhook lookups by stripe IDs
CREATE INDEX IF NOT EXISTS idx_agencies_stripe_customer      ON agencies(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_agencies_stripe_subscription  ON agencies(stripe_subscription_id);

-- Notify PostgREST to reload schema
NOTIFY pgrst, 'reload schema';
