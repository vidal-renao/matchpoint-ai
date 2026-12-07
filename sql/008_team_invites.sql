-- ============================================================================
-- MatchPoint AI — Migration 008: Team Invitations
-- Run in Supabase SQL Editor AFTER 007_stripe_billing.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS agency_invitations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id   UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'recruiter',   -- recruiter | viewer
  token       TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(32), 'hex'),
  invited_by  UUID NOT NULL,                       -- auth.users.id
  accepted_at TIMESTAMPTZ,
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '7 days',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(agency_id, email)
);

CREATE INDEX IF NOT EXISTS idx_invitations_token     ON agency_invitations(token);
CREATE INDEX IF NOT EXISTS idx_invitations_agency_id ON agency_invitations(agency_id);
CREATE INDEX IF NOT EXISTS idx_invitations_email     ON agency_invitations(email);

ALTER TABLE agency_invitations ENABLE ROW LEVEL SECURITY;

-- Only agency members can read their agency's invitations
CREATE POLICY "members_can_read_invitations" ON agency_invitations
  FOR SELECT USING (
    agency_id IN (
      SELECT agency_id FROM agency_members WHERE user_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
