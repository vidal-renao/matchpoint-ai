'use server';

// ============================================================================
// MatchPoint AI — Jobs Actions (public job board)
// src/lib/actions/jobs.ts
//
// Public reads of ACTIVE jobs only. Filters are validated against allow-lists
// and free-text search is sanitised before it reaches a PostgREST filter.
// ============================================================================

import { cache } from 'react';
import { getServiceClient } from '@/lib/supabase/service';
import { SECTORS } from '@/lib/constants/jobs';
import { sanitizeSearchTerm, uuidSchema } from '@/lib/validations/common';
import type { Job } from '@/types/database';

export interface JobWithSector extends Job {
  sector: string | null;
  applicant_count?: number;
}

const SECTOR_KEYS = new Set<string>(SECTORS.map((s) => s.key));
const REMOTE_POLICIES = new Set(['onsite', 'hybrid', 'remote', 'flexible']);

export interface ListJobsOptions {
  sector?: string;
  search?: string;
  remote?: string;
  limit?: number;
  offset?: number;
}

export interface ListJobsResult {
  jobs: JobWithSector[];
  total: number;
}

export async function listJobs(opts: ListJobsOptions = {}): Promise<ListJobsResult> {
  const limit = Math.min(Math.max(1, opts.limit ?? 24), 50);
  const offset = Math.max(0, opts.offset ?? 0);
  const supabase = getServiceClient();

  let query = supabase
    .from('jobs')
    .select('*', { count: 'exact' })
    .eq('status', 'active')
    .is('deleted_at', null);

  // Sector is stored as the first element of required_skills.
  if (opts.sector && SECTOR_KEYS.has(opts.sector)) {
    query = query.contains('required_skills', [opts.sector]);
  }

  const term = sanitizeSearchTerm(opts.search);
  if (term) {
    query = query.or(`title.ilike.%${term}%,company.ilike.%${term}%,description.ilike.%${term}%`);
  }

  if (opts.remote && opts.remote !== 'all' && REMOTE_POLICIES.has(opts.remote)) {
    query = query.eq('remote_policy', opts.remote);
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    console.error('[listJobs]', error.message);
    return { jobs: [], total: 0 };
  }

  return { jobs: (data ?? []) as JobWithSector[], total: count ?? 0 };
}

export async function getFeaturedJobs(limit = 6): Promise<JobWithSector[]> {
  const { data, error } = await getServiceClient()
    .from('jobs')
    .select('*')
    .eq('status', 'active')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(1, limit), 50));

  if (error) {
    console.error('[getFeaturedJobs]', error.message);
    return [];
  }
  return (data ?? []) as JobWithSector[];
}

// cache() deduplicates repeated calls within a request (generateMetadata + page render).
export const getJobById = cache(async function getJobById(id: string): Promise<JobWithSector | null> {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) return null;

  const { data, error } = await getServiceClient()
    .from('jobs')
    .select('*')
    .eq('id', parsed.data)
    .eq('status', 'active')
    .is('deleted_at', null)
    .maybeSingle();

  if (error) {
    console.error('[getJobById]', error.message);
    return null;
  }
  return (data as JobWithSector | null) ?? null;
});

export async function getRelatedJobs(jobId: string, requiredSkills: string[], limit = 3): Promise<JobWithSector[]> {
  const parsedId = uuidSchema.safeParse(jobId);
  if (!parsedId.success) return [];
  const take = Math.min(Math.max(Math.trunc(limit) || 3, 1), 10);

  // Jobs in the same sector (stored as the first element of required_skills).
  const sector = requiredSkills.find((s) => SECTOR_KEYS.has(s));

  let query = getServiceClient()
    .from('jobs')
    .select('*')
    .eq('status', 'active')
    .is('deleted_at', null)
    .neq('id', parsedId.data)
    .order('created_at', { ascending: false })
    .limit(take);

  if (sector) query = query.contains('required_skills', [sector]);

  const { data, error } = await query;
  if (error) {
    console.error('[getRelatedJobs]', error.message);
    return [];
  }
  return (data ?? []) as JobWithSector[];
}

export async function getJobCountBySector(): Promise<Record<string, number>> {
  const { data, error } = await getServiceClient()
    .from('jobs')
    .select('required_skills')
    .eq('status', 'active')
    .is('deleted_at', null);

  if (error || !data) return {};

  const counts: Record<string, number> = {};
  for (const row of data) {
    for (const skill of (row.required_skills ?? []) as string[]) {
      if (SECTOR_KEYS.has(skill)) counts[skill] = (counts[skill] ?? 0) + 1;
    }
  }
  return counts;
}
