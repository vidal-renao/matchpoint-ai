// ============================================================================
// MatchPoint AI — Match queries (Server Actions)
// src/lib/actions/matching.ts
//
// The matching engine itself lives in src/lib/matching/engine.ts and is NOT
// callable from the browser. This module only exposes read access to the
// caller's own matches.
// ============================================================================

'use server';

import { getServiceClient } from '@/lib/supabase/service';
import { getCurrentCandidate } from './candidates';
import type { MatchWithJob, GetMatchesResult } from '@/types/database';

/** Matches of the signed-in candidate, best first. */
export async function getMatchesForCurrentCandidate(): Promise<GetMatchesResult> {
  const candidate = await getCurrentCandidate();
  if (!candidate) return { success: false, error: 'Candidate profile not found.' };

  const { data, error } = await getServiceClient()
    .from('matches')
    .select('*, job:jobs(*)')
    .eq('candidate_id', candidate.id)
    .order('overall_score', { ascending: false });

  if (error) {
    console.error('[getMatchesForCurrentCandidate]', error.message);
    return { success: false, error: 'Could not load matches.' };
  }

  return { success: true, matches: (data ?? []) as MatchWithJob[] };
}
