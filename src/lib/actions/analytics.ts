'use server';

import { getServiceClient } from '@/lib/supabase/service';
import { getSessionUser } from '@/lib/auth/session';
import { uuidSchema } from '@/lib/validations/common';

const getSupabase = getServiceClient;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AnalyticsKpis {
  activeJobs: number;
  totalMatches: number;
  eliteMatches: number;       // score ≥ 90
  avgScore: number;
  hired: number;
  conversionRate: number;     // hired / totalMatches %
}

export interface ScoreBucket {
  label: string;              // e.g. "80–90"
  count: number;
  pct: number;                // 0–100
}

export interface FunnelStage {
  stage: string;
  label: string;
  count: number;
  pct: number;                // relative to first stage
}

export interface TopJob {
  id: string;
  title: string;
  company: string;
  matchCount: number;
  avgScore: number;
  eliteCount: number;
}

export interface DailyMatches {
  date: string;               // YYYY-MM-DD
  count: number;
}

export interface AgencyAnalytics {
  kpis: AnalyticsKpis;
  scoreDistribution: ScoreBucket[];
  funnel: FunnelStage[];
  topJobs: TopJob[];
  matchesByDay: DailyMatches[];
}

// ---------------------------------------------------------------------------
// Main query
// ---------------------------------------------------------------------------

export async function getAgencyAnalytics(agencyId: string): Promise<AgencyAnalytics> {
  const parsedAgency = uuidSchema.safeParse(agencyId);
  const user = await getSessionUser();
  if (!parsedAgency.success || !user) return emptyAnalytics();

  const supabase = getSupabase();
  const { data: membership } = await supabase
    .from('agency_members')
    .select('id')
    .eq('agency_id', parsedAgency.data)
    .eq('user_id', user.id)
    .maybeSingle();
  if (!membership) return emptyAnalytics();

  // Get all agency job IDs
  const { data: jobRows } = await supabase
    .from('jobs')
    .select('id, title, company')
    .eq('agency_id', agencyId)
    .is('deleted_at', null);

  const jobs = jobRows ?? [];
  const jobIds = jobs.map((j: { id: string }) => j.id);

  if (jobIds.length === 0) {
    return emptyAnalytics();
  }

  // Fetch matches + applications in parallel
  const [matchesRes, appsRes] = await Promise.all([
    supabase
      .from('matches')
      .select('id, job_id, overall_score, created_at')
      .in('job_id', jobIds),
    supabase
      .from('applications')
      .select('id, job_id, stage')
      .in('job_id', jobIds),
  ]);

  const matches = matchesRes.data ?? [];
  const applications = appsRes.data ?? [];

  // ── KPIs ────────────────────────────────────────────────────────────────
  const scores = matches.map((m) => m.overall_score as number);
  const eliteMatches = scores.filter((s) => s >= 90).length;
  const avgScore = scores.length
    ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
    : 0;
  const hired = applications.filter((a) => a.stage === 'hired').length;
  const conversionRate = matches.length
    ? Math.round((hired / matches.length) * 100)
    : 0;

  const { count: activeJobsCount } = await supabase
    .from('jobs')
    .select('id', { count: 'exact', head: true })
    .eq('agency_id', agencyId)
    .eq('status', 'active')
    .is('deleted_at', null);

  const activeJobs = activeJobsCount ?? 0;

  const kpis: AnalyticsKpis = {
    activeJobs,
    totalMatches: matches.length,
    eliteMatches,
    avgScore,
    hired,
    conversionRate,
  };

  // ── Score distribution ───────────────────────────────────────────────────
  const buckets = [
    '0–20', '20–40', '40–60', '60–70', '70–80', '80–90', '90–100',
  ];
  const ranges = [[0,20],[20,40],[40,60],[60,70],[70,80],[80,90],[90,101]];
  const bucketCounts = ranges.map(([lo, hi]) =>
    scores.filter((s) => s >= lo && s < hi).length
  );
  const maxBucket = Math.max(...bucketCounts, 1);
  const scoreDistribution: ScoreBucket[] = buckets.map((label, i) => ({
    label,
    count: bucketCounts[i],
    pct: Math.round((bucketCounts[i] / maxBucket) * 100),
  }));

  // ── Application funnel ───────────────────────────────────────────────────
  const STAGES = [
    { stage: 'applied',          label: 'Applied' },
    { stage: 'shortlisted',      label: 'Shortlisted' },
    { stage: 'filter_passed',    label: 'Filter Passed' },
    { stage: 'interview_passed', label: 'Interview' },
    { stage: 'offer_sent',       label: 'Offer Sent' },
    { stage: 'hired',            label: 'Hired' },
  ];

  // Cumulative: a candidate who reached "interview" was also "applied"
  const STAGE_ORDER = ['applied','shortlisted','filter_passed','interview_passed','offer_sent','hired'];
  const stageCounts: Record<string, number> = {};
  for (const app of applications) {
    const appIdx = STAGE_ORDER.indexOf(app.stage);
    if (appIdx < 0) continue;
    for (let i = 0; i <= appIdx; i++) {
      stageCounts[STAGE_ORDER[i]] = (stageCounts[STAGE_ORDER[i]] ?? 0) + 1;
    }
  }

  const firstCount = stageCounts['applied'] ?? 0;
  const funnel: FunnelStage[] = STAGES.map(({ stage, label }) => {
    const count = stageCounts[stage] ?? 0;
    return {
      stage,
      label,
      count,
      pct: firstCount > 0 ? Math.round((count / firstCount) * 100) : 0,
    };
  });

  // ── Top jobs ─────────────────────────────────────────────────────────────
  const jobMatchMap = new Map<string, number[]>();
  for (const m of matches) {
    if (!jobMatchMap.has(m.job_id)) jobMatchMap.set(m.job_id, []);
    jobMatchMap.get(m.job_id)!.push(m.overall_score);
  }

  const topJobs: TopJob[] = jobs
    .map((j: { id: string; title: string; company: string }) => {
      const jScores = jobMatchMap.get(j.id) ?? [];
      const jAvg = jScores.length
        ? Math.round(jScores.reduce((a, b) => a + b, 0) / jScores.length)
        : 0;
      return {
        id: j.id,
        title: j.title,
        company: j.company,
        matchCount: jScores.length,
        avgScore: jAvg,
        eliteCount: jScores.filter((s) => s >= 90).length,
      };
    })
    .sort((a, b) => b.matchCount - a.matchCount)
    .slice(0, 6);

  // ── Matches by day (last 30 days) ────────────────────────────────────────
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const recentMatches = matches.filter(
    (m) => (m.created_at as string).split('T')[0] >= thirtyDaysAgo
  );

  const dayMap = new Map<string, number>();
  for (const m of recentMatches) {
    const day = (m.created_at as string).split('T')[0];
    dayMap.set(day, (dayMap.get(day) ?? 0) + 1);
  }

  // Fill all 30 days (zero-fill missing days)
  const matchesByDay: DailyMatches[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().split('T')[0];
    matchesByDay.push({ date: key, count: dayMap.get(key) ?? 0 });
  }

  return { kpis, scoreDistribution, funnel, topJobs, matchesByDay };
}

function emptyAnalytics(): AgencyAnalytics {
  return {
    kpis: { activeJobs: 0, totalMatches: 0, eliteMatches: 0, avgScore: 0, hired: 0, conversionRate: 0 },
    scoreDistribution: [],
    funnel: [],
    topJobs: [],
    matchesByDay: [],
  };
}
