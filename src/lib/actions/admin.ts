'use server';

// ============================================================================
// MatchPoint AI — Admin / Recruiter Dashboard Actions
// src/lib/actions/admin.ts
//
// Every action requires an admin session (fail-closed allow-list).
// ============================================================================

import { getServiceClient } from '@/lib/supabase/service';
import { getAdminUser } from '@/lib/auth/admin';
import { recordAuditEvent } from '@/lib/audit/events';
import { uuidSchema } from '@/lib/validations/common';
import type { Candidate, Job, Match, Application } from '@/types/database';

export interface EliteEntry {
  match: Match;
  candidate: Candidate;
  job: Job;
  application: Application | null;
}

export interface GetEliteCandidatesResult {
  success: boolean;
  entries?: EliteEntry[];
  error?: string;
}

export interface ListJobsForAdminResult {
  success: boolean;
  jobs?: Pick<Job, 'id' | 'title' | 'company'>[];
  error?: string;
}

const ADMIN_ONLY = 'Not authorised.';

export async function getEliteCandidates(
  opts: { jobId?: string; minScore?: number } = {}
): Promise<GetEliteCandidatesResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, error: ADMIN_ONLY };

  const minScore = Math.min(100, Math.max(0, Math.round(opts.minScore ?? 90)));
  let jobId: string | undefined;
  if (opts.jobId !== undefined) {
    const parsed = uuidSchema.safeParse(opts.jobId);
    if (!parsed.success) return { success: false, error: 'Invalid job filter.' };
    jobId = parsed.data;
  }

  try {
    const supabase = getServiceClient();

    let query = supabase
      .from('matches')
      .select('*, candidate:candidates(*), job:jobs(*)')
      .gte('overall_score', minScore)
      .order('overall_score', { ascending: false })
      .limit(100);
    if (jobId) query = query.eq('job_id', jobId);

    const { data: matchRows, error: matchError } = await query;
    if (matchError) {
      console.error('[getEliteCandidates]', matchError.message);
      return { success: false, error: 'Could not load candidates.' };
    }

    type Row = Match & { candidate: Candidate | null; job: Job | null };
    const rows = ((matchRows ?? []) as Row[]).filter(
      (r) => r.candidate && r.job && r.candidate.deleted_at == null
    );

    const candidateIds = [...new Set(rows.map((r) => (r.candidate as Candidate).id))];
    const { data: appRows } = candidateIds.length
      ? await supabase.from('applications').select('*').in('candidate_id', candidateIds)
      : { data: [] as Application[] };

    const appMap = new Map<string, Application>();
    for (const app of (appRows ?? []) as Application[]) {
      appMap.set(`${app.candidate_id}::${app.job_id}`, app);
    }

    const entries: EliteEntry[] = rows.map((r) => {
      const { candidate, job, ...matchOnly } = r;
      const c = candidate as Candidate;
      const j = job as Job;
      return {
        match: matchOnly as Match,
        candidate: c,
        job: j,
        application: appMap.get(`${c.id}::${j.id}`) ?? null,
      };
    });

    await recordAuditEvent({
      actorId: admin.id,
      action: 'admin.elite_list_viewed',
      entityType: 'matches',
      entityId: null,
      metadata: { min_score: minScore, job_filter: jobId ?? null, rows: entries.length },
    });

    return { success: true, entries };
  } catch (err) {
    console.error('[getEliteCandidates]', err instanceof Error ? err.message : err);
    return { success: false, error: 'Could not load candidates.' };
  }
}

export async function listJobsForAdmin(): Promise<ListJobsForAdminResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, error: ADMIN_ONLY };

  const { data, error } = await getServiceClient()
    .from('jobs')
    .select('id, title, company')
    .eq('status', 'active')
    .is('deleted_at', null)
    .order('title', { ascending: true });

  if (error) {
    console.error('[listJobsForAdmin]', error.message);
    return { success: false, error: 'Could not load jobs.' };
  }

  return { success: true, jobs: (data ?? []) as Pick<Job, 'id' | 'title' | 'company'>[] };
}
