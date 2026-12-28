// Deterministic primary-agency selection (src/lib/agency/membership.ts).
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/service', () => ({ getServiceClient: () => ({}) }));

import { pickPrimaryMembership, type Membership } from '@/lib/agency/membership';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

const m = (agency_id: string, role: Membership['role'], created_at: string | null): Membership => ({ agency_id, role, created_at });

describe('pickPrimaryMembership', () => {
  it('returns null without memberships', () => {
    expect(pickPrimaryMembership([])).toBeNull();
  });

  it('is independent of input order (two memberships, same role)', () => {
    const rows = [m(A, 'recruiter', '2026-02-01T00:00:00Z'), m(B, 'recruiter', '2026-01-01T00:00:00Z')];
    expect(pickPrimaryMembership(rows)?.agency_id).toBe(B);
    expect(pickPrimaryMembership([...rows].reverse())?.agency_id).toBe(B);
  });

  it('prefers owner over recruiter over viewer, even if newer', () => {
    const rows = [m(A, 'viewer', '2026-01-01T00:00:00Z'), m(B, 'recruiter', '2026-01-02T00:00:00Z'), m(C, 'owner', '2026-03-01T00:00:00Z')];
    expect(pickPrimaryMembership(rows)?.agency_id).toBe(C);
    expect(pickPrimaryMembership(rows.slice(0, 2))?.agency_id).toBe(B);
  });

  it('breaks ties by oldest created_at, then agency_id', () => {
    expect(pickPrimaryMembership([m(B, 'owner', '2026-01-01T00:00:00Z'), m(A, 'owner', '2026-01-01T00:00:00Z')])?.agency_id).toBe(A);
    expect(pickPrimaryMembership([m(A, 'owner', '2026-05-01T00:00:00Z'), m(B, 'owner', '2026-01-01T00:00:00Z')])?.agency_id).toBe(B);
  });

  it('puts missing dates and unknown roles last', () => {
    expect(pickPrimaryMembership([m(A, 'owner', null), m(B, 'owner', '2026-01-01T00:00:00Z')])?.agency_id).toBe(B);
    const odd = { agency_id: A, role: 'admin', created_at: null } as unknown as Membership;
    expect(pickPrimaryMembership([odd, m(B, 'viewer', null)])?.agency_id).toBe(B);
  });

  it('does not mutate its input', () => {
    const rows = [m(B, 'viewer', null), m(A, 'owner', null)];
    pickPrimaryMembership(rows);
    expect(rows.map((r) => r.agency_id)).toEqual([B, A]);
  });
});
