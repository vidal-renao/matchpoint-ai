// EARS-MAT-001 / EARS-MAT-002 — matching engine with doubles.
// Characterisation tests: written after src/lib/matching/engine.ts existed.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  candidate: null as Record<string, unknown> | null,
  jobs: [] as Record<string, unknown>[],
  jobQueryError: null as { message: string } | null,
  jobLimit: undefined as number | undefined,
  scoreByJob: {} as Record<string, number>,
  aiFailJobs: new Set<string>(),
  persistFailJobs: new Set<string>(),
  duplicateNotification: false,
  accountEmail: 'owner@example.test' as string | null,
  upserts: [] as { job_id: string; payload: Record<string, unknown>; onConflict: unknown }[],
  notificationInserts: [] as Record<string, unknown>[],
  candidateUpdates: [] as Record<string, unknown>[],
  aiInFlight: 0,
  aiPeak: 0,
  aiCalls: 0,
}));

vi.mock('@/lib/ai/claude', () => ({
  requestJson: vi.fn(async ({ label }: { label: string }) => {
    const jobId = label.replace('match:', '');
    state.aiCalls++;
    state.aiInFlight++;
    state.aiPeak = Math.max(state.aiPeak, state.aiInFlight);
    await new Promise((r) => setTimeout(r, 5));
    state.aiInFlight--;
    if (state.aiFailJobs.has(jobId)) throw new Error('AI unavailable');
    const n = state.scoreByJob[jobId] ?? 50;
    const dim = { score: n, reasoning: 'synthetic' };
    return {
      hard_skills: dim, experience: dim, culture: dim, logistics: dim,
      ai_verdict: 'synthetic verdict', strengths: ['s'], gaps: ['g'],
    };
  }),
}));

vi.mock('@/lib/supabase/service', () => {
  class Query {
    private op: 'select' | 'upsert' | 'insert' | 'update' = 'select';
    private payload: Record<string, unknown> = {};
    private limitN: number | undefined;
    private opts: unknown;
    constructor(private table: string) {}
    select() { return this; }
    eq() { return this; }
    is() { return this; }
    order() { return this; }
    single() { return this; }
    limit(n: number) { this.limitN = n; return this; }
    upsert(p: Record<string, unknown>, opts: unknown) { this.op = 'upsert'; this.payload = p; this.opts = opts; return this; }
    insert(p: Record<string, unknown>) { this.op = 'insert'; this.payload = p; return this; }
    update(p: Record<string, unknown>) { this.op = 'update'; this.payload = p; return this; }
    then<T1, T2>(ok: (v: unknown) => T1, fail?: (e: unknown) => T2) {
      return Promise.resolve(this.resolve()).then(ok, fail);
    }
    private resolve(): { data: unknown; error: { message: string; code?: string } | null } {
      if (this.table === 'candidates' && this.op === 'select') {
        return state.candidate ? { data: state.candidate, error: null } : { data: null, error: { message: 'not found' } };
      }
      if (this.table === 'jobs') {
        state.jobLimit = this.limitN;
        if (state.jobQueryError) return { data: null, error: state.jobQueryError };
        return { data: state.jobs, error: null };
      }
      if (this.table === 'matches' && this.op === 'upsert') {
        const jobId = String(this.payload.job_id);
        state.upserts.push({ job_id: jobId, payload: this.payload, onConflict: (this.opts as { onConflict: unknown }).onConflict });
        if (state.persistFailJobs.has(jobId)) return { data: null, error: { message: 'db down' } };
        return { data: { id: `match-${jobId}` }, error: null };
      }
      if (this.table === 'notification_log' && this.op === 'insert') {
        state.notificationInserts.push(this.payload);
        return state.duplicateNotification ? { data: null, error: { message: 'duplicate', code: '23505' } } : { data: null, error: null };
      }
      if (this.table === 'candidates' && this.op === 'update') {
        state.candidateUpdates.push(this.payload);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }
  }
  return {
    getServiceClient: () => ({
      from: (table: string) => new Query(table),
      auth: {
        admin: {
          getUserById: async () =>
            state.accountEmail
              ? { data: { user: { email: state.accountEmail } }, error: null }
              : { data: { user: null }, error: null },
        },
      },
    }),
  };
});

const sendEmail = vi.fn(async (_payload: Record<string, unknown>) => undefined);
vi.mock('@/lib/email/resend', () => ({ sendHighScoreMatchEmail: (p: Record<string, unknown>) => sendEmail(p) }));

const sendWhatsApp = vi.fn(async (_payload: Record<string, unknown>) => undefined);
vi.mock('@/lib/notifications/whatsapp', () => ({ sendAdminWhatsAppAlert: (p: Record<string, unknown>) => sendWhatsApp(p) }));

const recordAudit = vi.fn(async (_event: Record<string, unknown>) => undefined);
vi.mock('@/lib/audit/events', () => ({ recordAuditEvent: (e: Record<string, unknown>) => recordAudit(e) }));

import { runMatchingForCandidate } from '@/lib/matching/engine';

const CAND = 'c0000001-0000-4000-a000-000000000001';
const USER = 'u0000001-0000-4000-a000-000000000001';

function job(id: string) {
  return {
    id, title: `Job ${id}`, company: 'Example AG', location: 'Basel', remote_policy: 'hybrid',
    required_skills: ['SQL'], experience_years: 2, salary_min: null, salary_max: null,
    salary_currency: 'CHF', company_culture: null, description: 'Synthetic job.', status: 'active',
    created_at: '2026-01-01T00:00:00Z',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.candidate = {
    id: CAND, user_id: USER, full_name: 'Ana Muster', email: 'cv-address@example.test',
    skills: ['SQL'], years_of_experience: 4, seniority_level: 'mid', location: 'Zürich',
    cv_structured: { experience: [] }, tags: [], processing_status: 'enriching',
  };
  state.jobs = [job('j1'), job('j2'), job('j3')];
  state.jobQueryError = null;
  state.jobLimit = undefined;
  state.scoreByJob = {};
  state.aiFailJobs = new Set();
  state.persistFailJobs = new Set();
  state.duplicateNotification = false;
  state.accountEmail = 'owner@example.test';
  state.upserts = [];
  state.notificationInserts = [];
  state.candidateUpdates = [];
  state.aiInFlight = 0;
  state.aiPeak = 0;
  state.aiCalls = 0;
});

describe('EARS-MAT-001 runMatchingForCandidate — scope and concurrency', () => {
  it('returns not found without calling the AI when the candidate does not exist', async () => {
    state.candidate = null;
    const r = await runMatchingForCandidate(CAND);
    expect(r.success).toBe(false);
    expect(state.aiCalls).toBe(0);
  });

  it('requests at most 50 active jobs from the database', async () => {
    await runMatchingForCandidate(CAND);
    expect(state.jobLimit).toBe(50);
  });

  it('never runs more than 4 analyses at once', async () => {
    state.jobs = Array.from({ length: 10 }, (_, i) => job(`j${i}`));
    const r = await runMatchingForCandidate(CAND);
    expect(r.matchesCreated).toBe(10);
    expect(state.aiPeak).toBeLessThanOrEqual(4);
    expect(state.aiPeak).toBeGreaterThan(1);
  });

  it('upserts each match on (candidate_id, job_id) with the mapped recommendation', async () => {
    state.scoreByJob = { j1: 85 };
    await runMatchingForCandidate(CAND);
    expect(state.upserts).toHaveLength(3);
    for (const u of state.upserts) expect(u.onConflict).toBe('candidate_id,job_id');
    const j1 = state.upserts.find((u) => u.job_id === 'j1')!;
    expect(j1.payload.overall_score).toBe(85);
    expect(j1.payload.recommendation).toBe('strong_match');
  });

  it('isolates a failing AI analysis: the other jobs are still persisted', async () => {
    state.aiFailJobs = new Set(['j2']);
    const r = await runMatchingForCandidate(CAND);
    expect(r).toEqual({ success: true, matchesCreated: 2 });
    expect(state.upserts.map((u) => u.job_id).sort()).toEqual(['j1', 'j3']);
  });

  it('isolates a failing persistence write', async () => {
    state.persistFailJobs = new Set(['j1']);
    const r = await runMatchingForCandidate(CAND);
    expect(r.matchesCreated).toBe(2);
  });

  it('marks the candidate with a failure reason when every analysis fails', async () => {
    state.aiFailJobs = new Set(['j1', 'j2', 'j3']);
    const r = await runMatchingForCandidate(CAND);
    expect(r).toEqual({ success: true, matchesCreated: 0 });
    const last = state.candidateUpdates.at(-1)!;
    expect(last.processing_status).toBe('ready');
    expect(last.failure_reason).toBe('All job analyses failed');
  });

  it('finishes as ready with zero matches when there are no active jobs', async () => {
    state.jobs = [];
    const r = await runMatchingForCandidate(CAND);
    expect(r).toEqual({ success: true, matchesCreated: 0 });
    expect(state.aiCalls).toBe(0);
    expect(state.candidateUpdates.at(-1)).toEqual({ processing_status: 'ready' });
  });

  it('marks the candidate failed and returns an error when the job query breaks', async () => {
    state.jobQueryError = { message: 'timeout' };
    const r = await runMatchingForCandidate(CAND);
    expect(r.success).toBe(false);
    const last = state.candidateUpdates.at(-1)!;
    expect(last).toEqual({ processing_status: 'failed', failure_reason: 'Matching failed' });
  });

  it('does not fail the run when the audit write fails after persistence', async () => {
    recordAudit.mockRejectedValueOnce(new Error('audit down'));
    const r = await runMatchingForCandidate(CAND);
    expect(r).toEqual({ success: true, matchesCreated: 3 });
  });
});

describe('EARS-MAT-002 high-score notifications', () => {
  it('notifies at exactly 90 with an account e-mail and a whatsapp alert without candidate e-mail', async () => {
    state.scoreByJob = { j1: 90, j2: 40, j3: 40 };
    await runMatchingForCandidate(CAND);
    expect(state.notificationInserts).toHaveLength(1);
    expect(state.notificationInserts[0]).toMatchObject({ candidate_id: CAND, event_type: 'high_score_match' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: 'owner@example.test', overallScore: 90 });
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
    expect(sendWhatsApp.mock.calls[0][0]).toMatchObject({ candidateEmail: null, overallScore: 90 });
    expect(state.candidateUpdates.some((u) => Array.isArray(u.tags) && u.tags.includes('ready_for_hire'))).toBe(true);
  });

  it('does not notify at 89', async () => {
    state.scoreByJob = { j1: 89, j2: 89, j3: 89 };
    await runMatchingForCandidate(CAND);
    expect(state.notificationInserts).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendWhatsApp).not.toHaveBeenCalled();
  });

  it('sends nothing when the notification log rejects a duplicate', async () => {
    state.scoreByJob = { j1: 95, j2: 95, j3: 95 };
    state.duplicateNotification = true;
    await runMatchingForCandidate(CAND);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendWhatsApp).not.toHaveBeenCalled();
    expect(state.candidateUpdates.some((u) => 'tags' in u)).toBe(false);
  });

  it('does not e-mail the CV address when there is no account e-mail', async () => {
    state.accountEmail = null;
    state.scoreByJob = { j1: 95, j2: 10, j3: 10 };
    await runMatchingForCandidate(CAND);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
  });

  it('still alerts and tags when the candidate e-mail fails', async () => {
    sendEmail.mockRejectedValueOnce(new Error('resend down'));
    state.scoreByJob = { j1: 95, j2: 10, j3: 10 };
    const r = await runMatchingForCandidate(CAND);
    expect(r.success).toBe(true);
    expect(sendWhatsApp).toHaveBeenCalledTimes(1);
    expect(state.candidateUpdates.some((u) => Array.isArray(u.tags))).toBe(true);
  });
});
