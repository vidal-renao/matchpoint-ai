'use server';

// ============================================================================
// MatchPoint AI — Applications Pipeline Actions
// src/lib/actions/applications.ts
//
// Authorisation model (see docs/adr/0001-authorization-model.md):
//   • applyToJob / getApplicationsForUser → the signed-in candidate only.
//   • updateApplicationStage → platform admin, or a recruiter/owner of the
//     agency that posted the job.
// ============================================================================

import { getServiceClient } from '@/lib/supabase/service';
import { getSessionUser } from '@/lib/auth/session';
import { getAdminUser } from '@/lib/auth/admin';
import { recordAuditEvent } from '@/lib/audit/events';
import { getCurrentCandidate } from './candidates';
import { updateStageSchema } from '@/lib/validations/application';
import { uuidSchema } from '@/lib/validations/common';
import type { ApplicationStage, ApplicationWithJob } from '@/types/database';

const UNIQUE_VIOLATION = '23505';

export interface ApplyResult {
  success: boolean;
  applicationId?: string;
  error?: string;
}

export async function applyToJob(jobId: string, matchId?: string): Promise<ApplyResult> {
  const parsedJob = uuidSchema.safeParse(jobId);
  if (!parsedJob.success) return { success: false, error: 'Invalid job.' };
  const parsedMatch = matchId === undefined ? null : uuidSchema.safeParse(matchId);
  if (parsedMatch && !parsedMatch.success) return { success: false, error: 'Invalid match.' };

  const candidate = await getCurrentCandidate();
  if (!candidate) return { success: false, error: 'Upload your CV before applying.' };

  const supabase = getServiceClient();

  const { data: job } = await supabase
    .from('jobs')
    .select('id')
    .eq('id', parsedJob.data)
    .eq('status', 'active')
    .is('deleted_at', null)
    .maybeSingle();
  if (!job) return { success: false, error: 'This job is no longer open.' };

  let verifiedMatchId: string | null = null;
  if (parsedMatch) {
    const { data: match } = await supabase
      .from('matches')
      .select('id')
      .eq('id', parsedMatch.data)
      .eq('candidate_id', candidate.id)
      .eq('job_id', parsedJob.data)
      .maybeSingle();
    if (!match) return { success: false, error: 'Match not found for this candidate.' };
    verifiedMatchId = match.id as string;
  }

  const { data: existing } = await supabase
    .from('applications')
    .select('id')
    .eq('candidate_id', candidate.id)
    .eq('job_id', parsedJob.data)
    .maybeSingle();
  if (existing) return { success: true, applicationId: existing.id as string };

  const { data, error } = await supabase
    .from('applications')
    .insert({
      candidate_id: candidate.id,
      job_id: parsedJob.data,
      match_id: verifiedMatchId,
      stage: 'applied' as ApplicationStage,
    })
    .select('id')
    .single();

  if (error?.code === UNIQUE_VIOLATION) {
    const { data: raced } = await supabase
      .from('applications')
      .select('id')
      .eq('candidate_id', candidate.id)
      .eq('job_id', parsedJob.data)
      .maybeSingle();
    if (raced) return { success: true, applicationId: raced.id as string };
  }

  if (error || !data) {
    console.error('[applyToJob]', error?.message);
    return { success: false, error: 'Could not submit application.' };
  }

  return { success: true, applicationId: data.id as string };
}

export interface GetApplicationsResult {
  success: boolean;
  applications?: ApplicationWithJob[];
  error?: string;
}

export async function getApplicationsForUser(): Promise<GetApplicationsResult> {
  const candidate = await getCurrentCandidate();
  if (!candidate) {
    const user = await getSessionUser();
    return user ? { success: true, applications: [] } : { success: false, error: 'Not authenticated.' };
  }

  const { data, error } = await getServiceClient()
    .from('applications')
    .select('*, job:jobs(*)')
    .eq('candidate_id', candidate.id)
    .order('updated_at', { ascending: false });

  if (error) {
    console.error('[getApplicationsForUser]', error.message);
    return { success: false, error: 'Could not load applications.' };
  }

  return { success: true, applications: (data ?? []) as ApplicationWithJob[] };
}

export interface UpdateStageResult {
  success: boolean;
  error?: string;
}

/** Admins may act on any application; agency members only on their agency's jobs. */
async function callerMayManageApplication(
  userId: string,
  isAdmin: boolean,
  agencyId: string | null
): Promise<boolean> {
  if (isAdmin) return true;
  if (!agencyId) return false;

  const { data } = await getServiceClient()
    .from('agency_members')
    .select('role')
    .eq('agency_id', agencyId)
    .eq('user_id', userId)
    .maybeSingle();

  return data?.role === 'owner' || data?.role === 'recruiter';
}

export async function updateApplicationStage(
  applicationId: string,
  stage: ApplicationStage,
  notes?: string
): Promise<UpdateStageResult> {
  const parsed = updateStageSchema.safeParse({ applicationId, stage, notes });
  if (!parsed.success) return { success: false, error: 'Invalid stage update.' };

  const user = await getSessionUser();
  if (!user) return { success: false, error: 'Not authenticated.' };
  const admin = await getAdminUser();

  const supabase = getServiceClient();
  const { data: application } = await supabase
    .from('applications')
    .select('id, stage, job_id, jobs!inner(agency_id)')
    .eq('id', parsed.data.applicationId)
    .maybeSingle();
  if (!application) return { success: false, error: 'Application not found.' };

  const agencyId = (application as unknown as { jobs: { agency_id: string | null } }).jobs.agency_id;
  const allowed = await callerMayManageApplication(user.id, admin !== null, agencyId);
  if (!allowed) return { success: false, error: 'Not authorised for this application.' };

  try {
    await recordAuditEvent({
      actorId: user.id,
      action: 'application.stage_changed',
      entityType: 'application',
      entityId: parsed.data.applicationId,
      metadata: { from: application.stage as string, to: parsed.data.stage },
    });
  } catch (err) {
    console.error('[updateApplicationStage] audit:', err instanceof Error ? err.message : err);
    return { success: false, error: 'Could not record the change. Nothing was updated.' };
  }

  const { error } = await supabase
    .from('applications')
    .update({
      stage: parsed.data.stage,
      notes: parsed.data.notes ?? null,
      stage_updated_at: new Date().toISOString(),
    })
    .eq('id', parsed.data.applicationId);

  if (error) {
    console.error('[updateApplicationStage]', error.message);
    return { success: false, error: 'Could not update the application.' };
  }

  return { success: true };
}
