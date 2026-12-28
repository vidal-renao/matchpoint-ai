// ============================================================================
// Primary agency of a user (deterministic).
// A user may belong to several agencies, but the UI works with one at a time.
// Order: role priority (owner > recruiter > viewer), then oldest membership
// (created_at ascending, missing dates last), then agency_id ascending.
// Billing reuses this so it acts on the same agency the UI shows.
// ============================================================================

import { getServiceClient } from '@/lib/supabase/service';

export type MembershipRole = 'owner' | 'recruiter' | 'viewer';

export interface Membership {
  agency_id: string;
  role: MembershipRole;
  created_at: string | null;
}

const ROLE_PRIORITY: Record<MembershipRole, number> = { owner: 0, recruiter: 1, viewer: 2 };

function rank(role: string): number {
  return role in ROLE_PRIORITY ? ROLE_PRIORITY[role as MembershipRole] : Number.MAX_SAFE_INTEGER;
}

function time(value: string | null): number {
  const t = value ? Date.parse(value) : NaN;
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

/** Returns the preferred membership, independent of the input order. */
export function pickPrimaryMembership(memberships: readonly Membership[]): Membership | null {
  const sorted = [...memberships].sort(
    (a, b) =>
      rank(a.role) - rank(b.role) ||
      time(a.created_at) - time(b.created_at) ||
      (a.agency_id < b.agency_id ? -1 : a.agency_id > b.agency_id ? 1 : 0),
  );
  return sorted[0] ?? null;
}

/** Loads the user's memberships and returns the primary one (null when none). */
export async function getPrimaryMembership(userId: string): Promise<Membership | null> {
  const { data } = await getServiceClient()
    .from('agency_members')
    .select('agency_id, role, created_at')
    .eq('user_id', userId);
  return pickPrimaryMembership((data ?? []) as Membership[]);
}
