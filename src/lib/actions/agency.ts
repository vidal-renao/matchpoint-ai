'use server';

// ============================================================================
// MatchPoint AI — Agency Workspace Actions (Multi-tenant)
// src/lib/actions/agency.ts
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import type { Job, RemotePolicy } from '@/types/database';

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Agency {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  website: string | null;
  description: string | null;
  plan: string;
  active_jobs_limit: number;
  owner_email: string;
  status: string;
  trial_ends_at: string | null;
  created_at: string;
}

export interface AgencyMember {
  id: string;
  agency_id: string;
  user_id: string;
  role: 'owner' | 'recruiter' | 'viewer';
  created_at: string;
}

export interface AgencyWithRole extends Agency {
  role: 'owner' | 'recruiter' | 'viewer';
}

export interface AgencyStats {
  activeJobs: number;
  totalCandidates: number;
  eliteCandidates: number;
  avgMatchScore: number;
}

export interface PostJobPayload {
  title: string;
  company: string;
  location: string;
  remote_policy: RemotePolicy;
  description: string;
  required_skills: string[];
  experience_years: number | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string;
  salary_period?: string;
  sector: string;
}

// ---------------------------------------------------------------------------
// Get current user's agency
// ---------------------------------------------------------------------------

export async function getAgencyForUser(): Promise<AgencyWithRole | null> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return null;

    const supabase = getSupabase();
    const { data: member } = await supabase
      .from('agency_members')
      .select('role, agency_id')
      .eq('user_id', user.id)
      .single();

    if (!member) return null;

    const { data: agency } = await supabase
      .from('agencies')
      .select('*')
      .eq('id', member.agency_id)
      .single();

    if (!agency) return null;

    return { ...agency, role: member.role } as AgencyWithRole;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Create a new agency workspace
// ---------------------------------------------------------------------------

export interface CreateAgencyResult {
  success: boolean;
  agency?: Agency;
  error?: string;
}

export async function createAgency(formData: FormData): Promise<CreateAgencyResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const name = (formData.get('name') as string)?.trim();
    if (!name || name.length < 2) return { success: false, error: 'Agency name is required.' };

    // Generate slug from name
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 50);

    const supabase = getSupabase();

    // Check slug uniqueness
    const { data: existing } = await supabase
      .from('agencies')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();

    const finalSlug = existing ? `${slug}-${Date.now().toString(36)}` : slug;

    const { data: agency, error: agencyError } = await supabase
      .from('agencies')
      .insert({
        name,
        slug: finalSlug,
        owner_email: user.email ?? '',
        website: (formData.get('website') as string)?.trim() || null,
        description: (formData.get('description') as string)?.trim() || null,
        plan: 'trial',
        active_jobs_limit: 5,
        trial_ends_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (agencyError || !agency) {
      console.error('[createAgency]', agencyError);
      return { success: false, error: agencyError?.message ?? 'Failed to create agency.' };
    }

    // Add user as owner
    await supabase.from('agency_members').insert({
      agency_id: agency.id,
      user_id: user.id,
      role: 'owner',
    });

    return { success: true, agency: agency as Agency };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Post a job for the agency
// ---------------------------------------------------------------------------

export interface PostJobResult {
  success: boolean;
  jobId?: string;
  error?: string;
}

export async function postJobForAgency(
  agencyId: string,
  payload: PostJobPayload
): Promise<PostJobResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    // Verify user is a member of this agency
    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', agencyId)
      .eq('user_id', user.id)
      .single();

    if (!member) return { success: false, error: 'Not a member of this agency.' };
    if (member.role === 'viewer') return { success: false, error: 'Viewers cannot post jobs.' };

    // Enforce subscription limits
    const { data: agency } = await supabase
      .from('agencies')
      .select('subscription_status, active_jobs_limit')
      .eq('id', agencyId)
      .single();

    if (agency && agency.subscription_status === 'canceled') {
      return { success: false, error: 'Your subscription has been canceled. Please reactivate to post jobs.' };
    }

    if (agency?.active_jobs_limit != null) {
      const { count: activeCount } = await supabase
        .from('jobs')
        .select('id', { count: 'exact', head: true })
        .eq('agency_id', agencyId)
        .eq('status', 'active')
        .is('deleted_at', null);

      if ((activeCount ?? 0) >= agency.active_jobs_limit) {
        return { success: false, error: `You have reached your plan limit of ${agency.active_jobs_limit} active jobs. Archive a job or upgrade your plan.` };
      }
    }

    // Sector key as first element of required_skills
    const skills = payload.required_skills.filter(Boolean);
    const requiredSkills = [payload.sector, ...skills.filter((s) => s !== payload.sector)];

    const { data: job, error } = await supabase
      .from('jobs')
      .insert({
        title: payload.title,
        company: payload.company,
        location: payload.location,
        remote_policy: payload.remote_policy,
        description: payload.description,
        required_skills: requiredSkills,
        experience_years: payload.experience_years,
        salary_min: payload.salary_min,
        salary_max: payload.salary_max,
        salary_currency: payload.salary_currency || 'EUR',
        salary_period: payload.salary_period || 'annual',
        employer_email: user.email,
        agency_id: agencyId,
        source: 'agency',
        status: 'active',
      })
      .select('id')
      .single();

    if (error || !job) {
      console.error('[postJobForAgency]', error);
      return { success: false, error: error?.message ?? 'Failed to post job.' };
    }

    return { success: true, jobId: job.id };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Get agency's jobs
// ---------------------------------------------------------------------------

export async function getAgencyJobs(agencyId: string): Promise<Job[]> {
  try {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('jobs')
      .select('*')
      .eq('agency_id', agencyId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    return (data ?? []) as Job[];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Get agency candidate matches (≥ minScore)
// ---------------------------------------------------------------------------

export interface AgencyCandidate {
  matchId: string;
  overallScore: number;
  hardSkillsScore: number;
  experienceScore: number;
  cultureScore: number;
  logisticsScore: number;
  aiVerdict: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string | null;
  candidatePhone: string | null;
  candidateLocation: string | null;
  candidateSkills: string[];
  candidateTags: string[];
  jobId: string;
  jobTitle: string;
  applicationId: string | null;
  applicationStage: string | null;
}

export interface GetAgencyCandidatesResult {
  success: boolean;
  candidates?: AgencyCandidate[];
  error?: string;
}

export async function getAgencyCandidates(
  agencyId: string,
  opts: { jobId?: string; minScore?: number } = {}
): Promise<GetAgencyCandidatesResult> {
  const { jobId, minScore = 75 } = opts;

  try {
    const supabase = getSupabase();

    // Get agency's job IDs
    let jobQuery = supabase.from('jobs').select('id').eq('agency_id', agencyId).is('deleted_at', null);
    if (jobId) jobQuery = jobQuery.eq('id', jobId);
    const { data: agencyJobs } = await jobQuery;
    const jobIds = (agencyJobs ?? []).map((j: { id: string }) => j.id);
    if (jobIds.length === 0) return { success: true, candidates: [] };

    // Get matches for those jobs
    const { data: matchRows, error } = await supabase
      .from('matches')
      .select(`
        id, overall_score, hard_skills_score, experience_score,
        culture_score, logistics_score, ai_verdict, job_id,
        candidate:candidates(id, full_name, email, phone, location, skills, tags)
      `)
      .in('job_id', jobIds)
      .gte('overall_score', minScore)
      .order('overall_score', { ascending: false })
      .limit(200);

    if (error) return { success: false, error: error.message };

    // Get jobs for labels
    const { data: jobRows } = await supabase
      .from('jobs')
      .select('id, title')
      .in('id', jobIds);
    const jobMap = new Map((jobRows ?? []).map((j: { id: string; title: string }) => [j.id, j.title]));

    // Get applications
    const candidateIds = (matchRows ?? [])
      .map((r) => (r.candidate as unknown as { id: string } | null)?.id)
      .filter(Boolean) as string[];

    const { data: appRows } = await supabase
      .from('applications')
      .select('id, candidate_id, job_id, stage')
      .in('candidate_id', candidateIds)
      .in('job_id', jobIds);

    const appMap = new Map(
      (appRows ?? []).map((a) => [`${a.candidate_id}::${a.job_id}`, a])
    );

    const candidates: AgencyCandidate[] = (matchRows ?? [])
      .filter((r) => r.candidate)
      .map((r) => {
        const c = r.candidate as unknown as {
          id: string; full_name: string; email: string | null;
          phone: string | null; location: string | null;
          skills: string[]; tags: string[];
        };
        const app = appMap.get(`${c.id}::${r.job_id}`);
        return {
          matchId: r.id,
          overallScore: r.overall_score,
          hardSkillsScore: r.hard_skills_score,
          experienceScore: r.experience_score,
          cultureScore: r.culture_score,
          logisticsScore: r.logistics_score,
          aiVerdict: r.ai_verdict,
          candidateId: c.id,
          candidateName: c.full_name,
          candidateEmail: c.email,
          candidatePhone: c.phone,
          candidateLocation: c.location,
          candidateSkills: c.skills ?? [],
          candidateTags: c.tags ?? [],
          jobId: r.job_id,
          jobTitle: jobMap.get(r.job_id) ?? 'Unknown position',
          applicationId: app?.id ?? null,
          applicationStage: app?.stage ?? null,
        };
      });

    return { success: true, candidates };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Get agency stats
// ---------------------------------------------------------------------------

export async function getAgencyStats(agencyId: string): Promise<AgencyStats> {
  try {
    const supabase = getSupabase();

    const { data: jobs } = await supabase
      .from('jobs')
      .select('id')
      .eq('agency_id', agencyId)
      .eq('status', 'active')
      .is('deleted_at', null);

    const jobIds = (jobs ?? []).map((j: { id: string }) => j.id);
    if (jobIds.length === 0) return { activeJobs: 0, totalCandidates: 0, eliteCandidates: 0, avgMatchScore: 0 };

    const { data: matches } = await supabase
      .from('matches')
      .select('overall_score')
      .in('job_id', jobIds);

    const scores = (matches ?? []).map((m) => m.overall_score as number);
    const elite = scores.filter((s) => s >= 90).length;
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

    const { data: matchesFull } = await supabase
      .from('matches')
      .select('candidate_id')
      .in('job_id', jobIds);
    const uniqueCandidates = new Set((matchesFull ?? []).map((m) => m.candidate_id)).size;

    return {
      activeJobs: jobIds.length,
      totalCandidates: scores.length,
      eliteCandidates: elite,
      avgMatchScore: avg,
    };
  } catch {
    return { activeJobs: 0, totalCandidates: 0, eliteCandidates: 0, avgMatchScore: 0 };
  }
}

// ---------------------------------------------------------------------------
// Update agency profile
// ---------------------------------------------------------------------------

export async function updateAgency(
  agencyId: string,
  formData: FormData
): Promise<CreateAgencyResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', agencyId)
      .eq('user_id', user.id)
      .single();
    if (!member || member.role !== 'owner') return { success: false, error: 'Only owners can edit the agency.' };

    const name = (formData.get('name') as string)?.trim();
    if (!name || name.length < 2) return { success: false, error: 'Agency name is required.' };

    const { data: agency, error } = await supabase
      .from('agencies')
      .update({
        name,
        website: (formData.get('website') as string)?.trim() || null,
        description: (formData.get('description') as string)?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', agencyId)
      .select()
      .single();

    if (error || !agency) return { success: false, error: error?.message ?? 'Failed to update agency.' };
    return { success: true, agency: agency as Agency };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Update a job
// ---------------------------------------------------------------------------

export async function updateJob(
  jobId: string,
  payload: PostJobPayload
): Promise<PostJobResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    const { data: job } = await supabase
      .from('jobs')
      .select('agency_id')
      .eq('id', jobId)
      .single();
    if (!job?.agency_id) return { success: false, error: 'Job not found.' };

    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', job.agency_id)
      .eq('user_id', user.id)
      .single();
    if (!member) return { success: false, error: 'Not a member of this agency.' };

    const skills = payload.required_skills.filter(Boolean);
    const requiredSkills = [payload.sector, ...skills.filter((s) => s !== payload.sector)];

    const { error } = await supabase
      .from('jobs')
      .update({
        title: payload.title,
        company: payload.company,
        location: payload.location,
        remote_policy: payload.remote_policy,
        description: payload.description,
        required_skills: requiredSkills,
        experience_years: payload.experience_years,
        salary_min: payload.salary_min,
        salary_max: payload.salary_max,
        salary_currency: payload.salary_currency || 'EUR',
        salary_period: payload.salary_period || 'annual',
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    if (error) return { success: false, error: error.message };
    return { success: true, jobId };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Archive a job
// ---------------------------------------------------------------------------

export async function archiveJob(jobId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    const { data: job } = await supabase
      .from('jobs')
      .select('agency_id')
      .eq('id', jobId)
      .single();
    if (!job?.agency_id) return { success: false, error: 'Job not found.' };

    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', job.agency_id)
      .eq('user_id', user.id)
      .single();
    if (!member) return { success: false, error: 'Not a member of this agency.' };

    const { error } = await supabase
      .from('jobs')
      .update({ status: 'archived', updated_at: new Date().toISOString() })
      .eq('id', jobId);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Get agency by slug (for white-label portal)
// ---------------------------------------------------------------------------

export async function getAgencyBySlug(slug: string): Promise<Agency | null> {
  try {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('agencies')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'active')
      .single();
    return data as Agency | null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Team management
// ---------------------------------------------------------------------------

export interface TeamMember {
  id: string;
  user_id: string;
  role: 'owner' | 'recruiter' | 'viewer';
  email: string | null;
  created_at: string;
}

export interface PendingInvitation {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  created_at: string;
}

export interface GetTeamResult {
  members: TeamMember[];
  invitations: PendingInvitation[];
}

export async function getTeamMembers(agencyId: string): Promise<GetTeamResult> {
  try {
    const supabase = getSupabase();

    const { data: members } = await supabase
      .from('agency_members')
      .select('id, user_id, role, created_at')
      .eq('agency_id', agencyId)
      .order('created_at', { ascending: true });

    // Fetch emails from auth.users via service role
    const userIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
    const emailMap = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: users } = await supabase.auth.admin.listUsers();
      for (const u of users?.users ?? []) {
        if (userIds.includes(u.id)) emailMap.set(u.id, u.email ?? '');
      }
    }

    const { data: invitations } = await supabase
      .from('agency_invitations')
      .select('id, email, role, expires_at, created_at')
      .eq('agency_id', agencyId)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    return {
      members: (members ?? []).map((m: { id: string; user_id: string; role: string; created_at: string }) => ({
        ...m,
        role: m.role as 'owner' | 'recruiter' | 'viewer',
        email: emailMap.get(m.user_id) ?? null,
      })),
      invitations: (invitations ?? []) as PendingInvitation[],
    };
  } catch {
    return { members: [], invitations: [] };
  }
}

export interface InviteResult {
  success: boolean;
  error?: string;
}

export async function inviteTeamMember(
  agencyId: string,
  email: string,
  role: 'recruiter' | 'viewer'
): Promise<InviteResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', agencyId)
      .eq('user_id', user.id)
      .single();
    if (!member || member.role !== 'owner') return { success: false, error: 'Only owners can invite members.' };

    const { data: agency } = await supabase
      .from('agencies')
      .select('name')
      .eq('id', agencyId)
      .single();

    // Upsert invitation (refresh if already invited)
    const { data: invite, error } = await supabase
      .from('agency_invitations')
      .upsert({
        agency_id: agencyId,
        email: email.toLowerCase().trim(),
        role,
        invited_by: user.id,
        accepted_at: null,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }, { onConflict: 'agency_id,email' })
      .select('token')
      .single();

    if (error || !invite) return { success: false, error: error?.message ?? 'Failed to create invitation.' };

    // Send invite email if Resend is configured
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    const inviteUrl = `${appUrl}/join/${invite.token}`;

    if (process.env.RESEND_API_KEY) {
      const { Resend } = await import('resend');
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL ?? 'noreply@matchpoint.ai',
        to: email,
        subject: `You're invited to join ${agency?.name ?? 'an agency'} on MatchPoint AI`,
        html: `
          <p>You have been invited to join <strong>${agency?.name}</strong> as a <strong>${role}</strong> on MatchPoint AI.</p>
          <p><a href="${inviteUrl}" style="background:#f59e0b;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">Accept invitation</a></p>
          <p style="color:#666;font-size:12px;">This link expires in 7 days. If you don't have an account, you'll be asked to create one first.</p>
        `,
      });
    }

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function acceptInvitation(token: string): Promise<{ success: boolean; agencyId?: string; locale?: string; error?: string }> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'You must be logged in to accept an invitation.' };

    const supabase = getSupabase();

    const { data: invite } = await supabase
      .from('agency_invitations')
      .select('*')
      .eq('token', token)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .single();

    if (!invite) return { success: false, error: 'Invitation not found or has expired.' };

    // Check not already a member
    const { data: existing } = await supabase
      .from('agency_members')
      .select('id')
      .eq('agency_id', invite.agency_id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) return { success: false, error: 'You are already a member of this agency.' };

    await supabase.from('agency_members').insert({
      agency_id: invite.agency_id,
      user_id: user.id,
      role: invite.role,
    });

    await supabase
      .from('agency_invitations')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invite.id);

    return { success: true, agencyId: invite.agency_id };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function removeMember(agencyId: string, memberId: string): Promise<InviteResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    const { data: requester } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', agencyId)
      .eq('user_id', user.id)
      .single();
    if (!requester || requester.role !== 'owner') return { success: false, error: 'Only owners can remove members.' };

    const { data: target } = await supabase
      .from('agency_members')
      .select('role')
      .eq('id', memberId)
      .eq('agency_id', agencyId)   // prevent cross-agency removal
      .single();
    if (!target) return { success: false, error: 'Member not found in this agency.' };
    if (target.role === 'owner') return { success: false, error: 'Cannot remove the agency owner.' };

    await supabase.from('agency_members').delete().eq('id', memberId).eq('agency_id', agencyId);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function cancelInvitation(invitationId: string): Promise<InviteResult> {
  try {
    const sessionClient = await createServerClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated.' };

    const supabase = getSupabase();

    // Verify caller is owner of the agency this invitation belongs to
    const { data: invite } = await supabase
      .from('agency_invitations')
      .select('agency_id')
      .eq('id', invitationId)
      .single();
    if (!invite) return { success: false, error: 'Invitation not found.' };

    const { data: member } = await supabase
      .from('agency_members')
      .select('role')
      .eq('agency_id', invite.agency_id)
      .eq('user_id', user.id)
      .single();
    if (!member || member.role !== 'owner') return { success: false, error: 'Only owners can cancel invitations.' };

    await supabase.from('agency_invitations').delete().eq('id', invitationId);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ---------------------------------------------------------------------------
// Require agency membership (use in server components)
// ---------------------------------------------------------------------------

export async function requireAgency(locale: string): Promise<AgencyWithRole> {
  const agency = await getAgencyForUser();
  if (!agency) {
    redirect(`/${locale}/agency/register`);
  }
  return agency;
}
