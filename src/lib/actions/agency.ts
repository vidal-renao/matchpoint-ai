'use server';

// ============================================================================
// MatchPoint AI — Agency Workspace Actions (multi-tenant)
// src/lib/actions/agency.ts
//
// Tenant isolation: every read or write takes an agency id from the caller
// and verifies membership against agency_members before touching data.
// Roles: owner / recruiter may post jobs and change stages; viewer is read-only.
// ============================================================================

import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { getServiceClient } from '@/lib/supabase/service';
import { getSessionUser } from '@/lib/auth/session';
import { createAgencySchema, postJobSchema } from '@/lib/validations/agency';
import { uuidSchema } from '@/lib/validations/common';
import type { Job } from '@/types/database';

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

export type AgencyRole = 'owner' | 'recruiter' | 'viewer';

export interface AgencyWithRole extends Agency {
  role: AgencyRole;
}

export interface AgencyStats {
  activeJobs: number;
  totalCandidates: number;
  eliteCandidates: number;
  avgMatchScore: number;
}

/** Raw input accepted by postJobForAgency (validated server-side by postJobSchema). */
export type PostJobPayload = z.input<typeof postJobSchema>;

const WRITE_ROLES: ReadonlySet<AgencyRole> = new Set(['owner', 'recruiter']);

/** Returns the caller's role in the agency, or null when they are not a member. */
async function membershipRole(userId: string, agencyId: string): Promise<AgencyRole | null> {
  const { data } = await getServiceClient()
    .from('agency_members')
    .select('role')
    .eq('agency_id', agencyId)
    .eq('user_id', userId)
    .maybeSingle();
  return (data?.role as AgencyRole | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Current user's agency
// ---------------------------------------------------------------------------

export async function getAgencyForUser(): Promise<AgencyWithRole | null> {
  const user = await getSessionUser();
  if (!user) return null;

  const supabase = getServiceClient();
  const { data: member } = await supabase
    .from('agency_members')
    .select('role, agency_id')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle();
  if (!member) return null;

  const { data: agency } = await supabase
    .from('agencies')
    .select('*')
    .eq('id', member.agency_id)
    .maybeSingle();
  if (!agency) return null;

  return { ...(agency as Agency), role: member.role as AgencyRole };
}

// ---------------------------------------------------------------------------
// Create agency workspace
// ---------------------------------------------------------------------------

export interface CreateAgencyResult {
  success: boolean;
  agency?: Agency;
  error?: string;
}

export async function createAgency(formData: FormData): Promise<CreateAgencyResult> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: 'Not authenticated.' };

  const parsed = createAgencySchema.safeParse({
    name: formData.get('name') ?? '',
    website: formData.get('website') ?? '',
    description: formData.get('description') ?? '',
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid data.' };

  const base = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'agency';

  const supabase = getServiceClient();
  const { data: existing } = await supabase.from('agencies').select('id').eq('slug', base).maybeSingle();
  const slug = existing ? `${base}-${Date.now().toString(36)}` : base;

  const { data: agency, error: agencyError } = await supabase
    .from('agencies')
    .insert({
      name: parsed.data.name,
      slug,
      owner_email: user.email ?? '',
      website: parsed.data.website,
      description: parsed.data.description,
      plan: 'trial',
      active_jobs_limit: 5,
      trial_ends_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    })
    .select()
    .single();

  if (agencyError || !agency) {
    console.error('[createAgency]', agencyError?.message);
    return { success: false, error: 'Could not create the agency.' };
  }

  const { error: memberError } = await supabase
    .from('agency_members')
    .insert({ agency_id: agency.id, user_id: user.id, role: 'owner' });

  if (memberError) {
    // Do not leave an ownerless workspace behind.
    await supabase.from('agencies').delete().eq('id', agency.id);
    console.error('[createAgency] membership:', memberError.message);
    return { success: false, error: 'Could not create the agency.' };
  }

  return { success: true, agency: agency as Agency };
}

// ---------------------------------------------------------------------------
// Post a job
// ---------------------------------------------------------------------------

export interface PostJobResult {
  success: boolean;
  jobId?: string;
  error?: string;
}

export async function postJobForAgency(agencyId: string, payload: PostJobPayload): Promise<PostJobResult> {
  const agencyParsed = uuidSchema.safeParse(agencyId);
  if (!agencyParsed.success) return { success: false, error: 'Invalid agency.' };

  const user = await getSessionUser();
  if (!user) return { success: false, error: 'Not authenticated.' };

  const role = await membershipRole(user.id, agencyParsed.data);
  if (!role || !WRITE_ROLES.has(role)) return { success: false, error: 'Not authorised for this agency.' };

  const parsed = postJobSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid job data.' };
  const job = parsed.data;

  // The sector key is stored as the first element of required_skills (see jobs.ts).
  const skills = [...new Set(job.required_skills.filter(Boolean))];
  const requiredSkills = [job.sector, ...skills.filter((s) => s !== job.sector)];

  const { data, error } = await getServiceClient()
    .from('jobs')
    .insert({
      title: job.title,
      company: job.company,
      location: job.location,
      remote_policy: job.remote_policy,
      description: job.description,
      required_skills: requiredSkills,
      experience_years: job.experience_years,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      salary_currency: job.salary_currency,
      salary_period: job.salary_period,
      employer_email: user.email,
      agency_id: agencyParsed.data,
      source: 'agency',
      status: 'active',
    })
    .select('id')
    .single();

  if (error || !data) {
    console.error('[postJobForAgency]', error?.message);
    return { success: false, error: 'Could not post the job.' };
  }

  return { success: true, jobId: data.id as string };
}

// ---------------------------------------------------------------------------
// Reads (membership required)
// ---------------------------------------------------------------------------

export async function getAgencyJobs(agencyId: string): Promise<Job[]> {
  const parsed = uuidSchema.safeParse(agencyId);
  const user = await getSessionUser();
  if (!parsed.success || !user) return [];
  if (!(await membershipRole(user.id, parsed.data))) return [];

  const { data } = await getServiceClient()
    .from('jobs')
    .select('*')
    .eq('agency_id', parsed.data)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  return (data ?? []) as Job[];
}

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

interface AgencyMatchRow {
  id: string;
  overall_score: number;
  hard_skills_score: number;
  experience_score: number;
  culture_score: number;
  logistics_score: number;
  ai_verdict: string;
  job_id: string;
  candidate: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
    location: string | null;
    skills: string[];
    tags: string[];
    deleted_at: string | null;
  } | null;
}

export async function getAgencyCandidates(
  agencyId: string,
  opts: { jobId?: string; minScore?: number } = {}
): Promise<GetAgencyCandidatesResult> {
  const parsedAgency = uuidSchema.safeParse(agencyId);
  const user = await getSessionUser();
  if (!parsedAgency.success || !user) return { success: false, error: 'Not authorised.' };
  if (!(await membershipRole(user.id, parsedAgency.data))) return { success: false, error: 'Not authorised.' };

  let jobFilter: string | undefined;
  if (opts.jobId !== undefined) {
    const parsedJob = uuidSchema.safeParse(opts.jobId);
    if (!parsedJob.success) return { success: false, error: 'Invalid job filter.' };
    jobFilter = parsedJob.data;
  }
  const minScore = Math.min(100, Math.max(0, Math.round(opts.minScore ?? 75)));

  try {
    const supabase = getServiceClient();

    let jobQuery = supabase.from('jobs').select('id, title').eq('agency_id', parsedAgency.data).is('deleted_at', null);
    if (jobFilter) jobQuery = jobQuery.eq('id', jobFilter);
    const { data: agencyJobs } = await jobQuery;
    const jobs = (agencyJobs ?? []) as { id: string; title: string }[];
    if (jobs.length === 0) return { success: true, candidates: [] };
    const jobIds = jobs.map((j) => j.id);
    const jobTitle = new Map(jobs.map((j) => [j.id, j.title]));

    const { data: matchRows, error } = await supabase
      .from('matches')
      .select(`
        id, overall_score, hard_skills_score, experience_score,
        culture_score, logistics_score, ai_verdict, job_id,
        candidate:candidates(id, full_name, email, phone, location, skills, tags, deleted_at)
      `)
      .in('job_id', jobIds)
      .gte('overall_score', minScore)
      .order('overall_score', { ascending: false })
      .limit(200);
    if (error) {
      console.error('[getAgencyCandidates]', error.message);
      return { success: false, error: 'Could not load candidates.' };
    }

    const rows = ((matchRows ?? []) as unknown as AgencyMatchRow[]).filter(
      (r) => r.candidate && r.candidate.deleted_at === null
    );

    const candidateIds = [...new Set(rows.map((r) => (r.candidate as { id: string }).id))];
    const { data: appRows } = candidateIds.length
      ? await supabase
          .from('applications')
          .select('id, candidate_id, job_id, stage')
          .in('candidate_id', candidateIds)
          .in('job_id', jobIds)
      : { data: [] as { id: string; candidate_id: string; job_id: string; stage: string }[] };

    const appMap = new Map((appRows ?? []).map((a) => [`${a.candidate_id}::${a.job_id}`, a]));

    const candidates: AgencyCandidate[] = rows.map((r) => {
      const c = r.candidate as NonNullable<AgencyMatchRow['candidate']>;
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
        jobTitle: jobTitle.get(r.job_id) ?? 'Unknown position',
        applicationId: app?.id ?? null,
        applicationStage: app?.stage ?? null,
      };
    });

    return { success: true, candidates };
  } catch (err) {
    console.error('[getAgencyCandidates]', err instanceof Error ? err.message : err);
    return { success: false, error: 'Could not load candidates.' };
  }
}

export async function getAgencyStats(agencyId: string): Promise<AgencyStats> {
  const empty: AgencyStats = { activeJobs: 0, totalCandidates: 0, eliteCandidates: 0, avgMatchScore: 0 };
  const parsed = uuidSchema.safeParse(agencyId);
  const user = await getSessionUser();
  if (!parsed.success || !user) return empty;
  if (!(await membershipRole(user.id, parsed.data))) return empty;

  const supabase = getServiceClient();
  const { data: jobs } = await supabase
    .from('jobs')
    .select('id')
    .eq('agency_id', parsed.data)
    .eq('status', 'active')
    .is('deleted_at', null);

  const jobIds = (jobs ?? []).map((j) => j.id as string);
  if (jobIds.length === 0) return empty;

  const { data: matches } = await supabase.from('matches').select('overall_score').in('job_id', jobIds);
  const scores = (matches ?? []).map((m) => m.overall_score as number);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

  return {
    activeJobs: jobIds.length,
    totalCandidates: scores.length,
    eliteCandidates: scores.filter((s) => s >= 90).length,
    avgMatchScore: avg,
  };
}

// ---------------------------------------------------------------------------
// Page guard
// ---------------------------------------------------------------------------

export async function requireAgency(locale: string): Promise<AgencyWithRole> {
  const agency = await getAgencyForUser();
  if (!agency) redirect(`/${locale}/agency/register`);
  return agency;
}
