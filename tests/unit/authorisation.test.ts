// EARS-AUTHZ-001/002/003 — server action authorisation with doubles.
// Characterisation tests: written after the actions existed.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
type Db = Record<string, Row[]>;

const state = vi.hoisted(() => ({
  session: null as { id: string; email: string; email_confirmed_at?: string | null } | null,
  db: {} as Record<string, Record<string, unknown>[]>,
  accessed: [] as string[],
  order: [] as string[],
  auditError: null as Error | null,
  requestJsonCalls: 0,
  seq: 0,
}));

vi.mock('next/server', () => ({ after: () => undefined }));
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('NEXT_REDIRECT'); } }));
vi.mock('@/lib/auth/session', () => ({ getSessionUser: async () => state.session }));
vi.mock('@/lib/ai/claude', () => ({
  requestJson: vi.fn(async () => {
    state.requestJsonCalls++;
    return { full_name: 'x', email: null, phone: null, top_skills: ['a', 'b', 'c'], raw_confidence: 1 };
  }),
}));
vi.mock('@/lib/audit/events', () => ({
  recordAuditEvent: vi.fn(async (e: { action: string }) => {
    state.order.push(`audit:${e.action}`);
    if (state.auditError) throw state.auditError;
  }),
}));
vi.mock('@/lib/matching/engine', () => ({ runMatchingForCandidate: vi.fn(async () => ({ success: true })) }));

vi.mock('@/lib/supabase/service', () => {
  class Q {
    private filters: ((r: Record<string, unknown>) => boolean)[] = [];
    private op: 'select' | 'insert' | 'update' = 'select';
    private payload: Record<string, unknown> = {};
    private cols = '*';
    private lim: number | undefined;
    private mode: 'many' | 'one' | 'maybe' = 'many';
    constructor(private table: string) {}
    select(cols = '*') { this.cols = cols; return this; }
    eq(col: string, v: unknown) { this.filters.push((r) => r[col] === v); return this; }
    is(col: string, v: unknown) { this.filters.push((r) => (r[col] ?? null) === v); return this; }
    in(col: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[col])); return this; }
    gte(col: string, v: number) { this.filters.push((r) => Number(r[col]) >= v); return this; }
    order() { return this; }
    limit(n: number) { this.lim = n; return this; }
    single() { this.mode = 'one'; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }
    insert(p: Record<string, unknown>) { this.op = 'insert'; this.payload = p; return this; }
    update(p: Record<string, unknown>) { this.op = 'update'; this.payload = p; return this; }
    then<T1, T2>(ok: (v: unknown) => T1, fail?: (e: unknown) => T2) {
      return Promise.resolve(this.resolve()).then(ok, fail);
    }
    private resolve(): { data: unknown; error: { message: string; code?: string } | null } {
      state.accessed.push(this.table);
      const rows = (state.db[this.table] ?? []) as Record<string, unknown>[];
      if (this.op === 'insert') {
        if (this.table === 'applications') {
          const dup = rows.some((r) => r.candidate_id === this.payload.candidate_id && r.job_id === this.payload.job_id);
          if (dup) return { data: null, error: { message: 'duplicate', code: '23505' } };
        }
        const row = { id: `${this.table}-${++state.seq}`, ...this.payload };
        rows.push(row);
        state.order.push(`insert:${this.table}`);
        return { data: row, error: null };
      }
      if (this.op === 'update') {
        const hit = rows.filter((r) => this.filters.every((f) => f(r)));
        for (const r of hit) Object.assign(r, this.payload);
        state.order.push(`update:${this.table}`);
        return { data: hit, error: null };
      }
      let out = rows.filter((r) => this.filters.every((f) => f(r)));
      if (this.cols.includes('!inner(')) {
        out = out.map((r) => ({ ...r, jobs: (state.db.jobs ?? []).find((j) => j.id === r.job_id) }));
      }
      if (this.lim !== undefined) out = out.slice(0, this.lim);
      if (this.mode === 'one') return out[0] ? { data: out[0], error: null } : { data: null, error: { message: 'no rows' } };
      if (this.mode === 'maybe') return { data: out[0] ?? null, error: null };
      return { data: out, error: null };
    }
  }
  return {
    getServiceClient: () => ({
      from: (t: string) => new Q(t),
      auth: { admin: { getUserById: async () => ({ data: { user: null }, error: null }) } },
    }),
  };
});

import { applyToJob, getApplicationsForUser, updateApplicationStage } from '@/lib/actions/applications';
import { getCurrentCandidate } from '@/lib/actions/candidates';
import { getAgencyForUser, getAgencyCandidates, postJobForAgency } from '@/lib/actions/agency';
import { getEliteCandidates, listJobsForAdmin } from '@/lib/actions/admin';
import { updateCandidateProfile, enhanceProfileWithAI } from '@/lib/actions/profile';
import { getMatchesForCurrentCandidate } from '@/lib/actions/matching';
import { getAdminUser } from '@/lib/auth/admin';

const ME = { id: 'a0000001-0000-4000-a000-000000000001', email: 'candidate@example.test' };
const OTHER = { id: 'a0000002-0000-4000-a000-000000000002', email: 'other@example.test' };
const ADMIN = { id: 'a0000009-0000-4000-a000-000000000009', email: 'Admin@Example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const RECRUITER = { id: 'a0000003-0000-4000-a000-000000000003', email: 'rec@example.test' };
const VIEWER = { id: 'a0000004-0000-4000-a000-000000000004', email: 'view@example.test' };
const AGENCY_A = 'a6e00001-0000-4000-a000-00000000000a';
const AGENCY_B = 'a6e00002-0000-4000-a000-00000000000b';
const JOB_A = 'b0000001-0000-4000-a000-000000000001';
const JOB_PUBLIC = 'b0000002-0000-4000-a000-000000000002';
const CAND_ME = 'c0000001-0000-4000-a000-000000000001';
const CAND_OTHER = 'c0000002-0000-4000-a000-000000000002';
const MATCH_OTHER = 'd0000002-0000-4000-a000-000000000002';
const APP_A = 'e0000001-0000-4000-a000-000000000001';
const APP_PUBLIC = 'e0000002-0000-4000-a000-000000000002';

function seed(over: Partial<Db> = {}) {
  state.db = {
    candidates: [
      { id: CAND_ME, user_id: ME.id, full_name: 'Me', tags: [], created_at: '2026-01-02', deleted_at: null, cv_structured: {}, skills: [] },
      { id: CAND_OTHER, user_id: OTHER.id, full_name: 'Other', tags: [], created_at: '2026-01-01', deleted_at: null, cv_structured: {}, skills: [] },
    ],
    jobs: [
      { id: JOB_A, title: 'Agency job', company: 'Co', status: 'active', deleted_at: null, agency_id: AGENCY_A, required_skills: [] },
      { id: JOB_PUBLIC, title: 'Public job', company: 'Co', status: 'active', deleted_at: null, agency_id: null, required_skills: [] },
    ],
    matches: [{ id: MATCH_OTHER, candidate_id: CAND_OTHER, job_id: JOB_PUBLIC, overall_score: 95 }],
    applications: [
      { id: APP_A, candidate_id: CAND_OTHER, job_id: JOB_A, stage: 'applied', notes: null },
      { id: APP_PUBLIC, candidate_id: CAND_OTHER, job_id: JOB_PUBLIC, stage: 'applied', notes: null },
    ],
    agencies: [{ id: AGENCY_A, name: 'Agency A' }, { id: AGENCY_B, name: 'Agency B' }],
    agency_members: [
      { agency_id: AGENCY_A, user_id: RECRUITER.id, role: 'recruiter' },
      { agency_id: AGENCY_A, user_id: VIEWER.id, role: 'viewer' },
      { agency_id: AGENCY_B, user_id: ME.id, role: 'owner' },
    ],
    ...over,
  } as Record<string, Record<string, unknown>[]>;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_EMAILS = 'admin@example.test';
  state.session = ME;
  state.accessed = [];
  state.order = [];
  state.auditError = null;
  state.requestJsonCalls = 0;
  seed();
});

describe('EARS-AUTHZ-001 identity comes from the session', () => {
  it('applyToJob needs a candidate linked to the session user', async () => {
    state.session = null;
    const r = await applyToJob(JOB_PUBLIC);
    expect(r.success).toBe(false);
    expect(state.db.applications).toHaveLength(2);
  });

  it('applyToJob creates the application for the session candidate only', async () => {
    const r = await applyToJob(JOB_PUBLIC);
    expect(r.success).toBe(true);
    const created = state.db.applications.find((a) => a.job_id === JOB_PUBLIC && a.candidate_id === CAND_ME);
    expect(created).toBeDefined();
    expect(state.db.applications.some((a) => a.candidate_id === CAND_OTHER && a.job_id === JOB_PUBLIC && a.id !== APP_PUBLIC)).toBe(false);
  });

  it('applyToJob rejects another candidate\'s match id', async () => {
    const r = await applyToJob(JOB_PUBLIC, MATCH_OTHER);
    expect(r).toEqual({ success: false, error: 'Match not found for this candidate.' });
    expect(state.db.applications.filter((a) => a.candidate_id === CAND_ME)).toHaveLength(0);
  });

  it('applyToJob rejects malformed ids before any database read', async () => {
    const r = await applyToJob("1' or '1'='1");
    expect(r).toEqual({ success: false, error: 'Invalid job.' });
    expect(state.accessed).toHaveLength(0);
  });

  it('applyToJob refuses closed or deleted jobs', async () => {
    state.db.jobs[1].status = 'closed';
    expect(await applyToJob(JOB_PUBLIC)).toEqual({ success: false, error: 'This job is no longer open.' });
  });

  it('applyToJob returns the existing application instead of duplicating it', async () => {
    state.db.applications.push({ id: 'mine-1', candidate_id: CAND_ME, job_id: JOB_PUBLIC, stage: 'applied' });
    const r = await applyToJob(JOB_PUBLIC);
    expect(r).toEqual({ success: true, applicationId: 'mine-1' });
    expect(state.db.applications.filter((a) => a.candidate_id === CAND_ME)).toHaveLength(1);
  });

  it('getCurrentCandidate returns null without a session and does not query candidates', async () => {
    state.session = null;
    expect(await getCurrentCandidate()).toBeNull();
    expect(state.accessed).not.toContain('candidates');
  });

  it('getCurrentCandidate returns only the session user\'s row', async () => {
    expect((await getCurrentCandidate())?.id).toBe(CAND_ME);
  });

  it('getApplicationsForUser fails without a session', async () => {
    state.session = null;
    const r = await getApplicationsForUser();
    expect(r.success).toBe(false);
  });

  it('getMatchesForCurrentCandidate never returns another candidate\'s matches', async () => {
    state.db.matches.push({ id: 'm-me', candidate_id: CAND_ME, job_id: JOB_PUBLIC, overall_score: 10 });
    const r = await getMatchesForCurrentCandidate();
    expect(r.success).toBe(true);
    const ids = (r.matches ?? []).map((m: { id: string }) => m.id);
    expect(ids).toEqual(['m-me']);
  });

  it('updateCandidateProfile without a candidate row writes nothing', async () => {
    state.db.candidates = state.db.candidates.filter((c) => c.user_id !== ME.id);
    const r = await updateCandidateProfile({ full_name: 'Changed Name' });
    expect(r.success).toBe(false);
    expect(state.order.some((o) => o.startsWith('update:'))).toBe(false);
  });

  it('updateCandidateProfile updates only the session candidate, never another row', async () => {
    const r = await updateCandidateProfile({ full_name: 'Changed Name' });
    expect(r.success).toBe(true);
    expect(state.db.candidates.find((c) => c.id === CAND_ME)?.full_name).toBe('Changed Name');
    expect(state.db.candidates.find((c) => c.id === CAND_OTHER)?.full_name).toBe('Other');
  });

  it('enhanceProfileWithAI without a candidate does not call the model', async () => {
    state.session = { id: 'a0000099-0000-4000-a000-000000000099', email: 'nobody@example.test' };
    const r = await enhanceProfileWithAI('Some free text about my career');
    expect(r.success).toBe(false);
    expect(state.requestJsonCalls).toBe(0);
  });
});

describe('EARS-AUTHZ-002 admin allow-list fails closed', () => {
  it('denies every user when ADMIN_EMAILS is unset', async () => {
    delete process.env.ADMIN_EMAILS;
    state.session = ADMIN;
    expect(await getAdminUser()).toBeNull();
  });

  it('denies every user when ADMIN_EMAILS is empty or only separators', async () => {
    process.env.ADMIN_EMAILS = ' , ,';
    state.session = ADMIN;
    expect(await getAdminUser()).toBeNull();
  });

  it('denies a signed-in user who is not on the list', async () => {
    expect(await getAdminUser()).toBeNull();
  });

  it('admits a listed address regardless of case', async () => {
    state.session = ADMIN;
    expect((await getAdminUser())?.id).toBe(ADMIN.id);
  });

  it('denies a session without any user', async () => {
    state.session = null;
    expect(await getAdminUser()).toBeNull();
  });

  it('denies an allow-listed email that is not confirmed (audit A-08)', async () => {
    state.session = { ...ADMIN, email_confirmed_at: null };
    expect(await getAdminUser()).toBeNull();
    state.session = { id: ADMIN.id, email: ADMIN.email };
    expect(await getAdminUser()).toBeNull();
  });

  it('allows an allow-listed email once it is confirmed (audit A-08)', async () => {
    state.session = { ...ADMIN, email_confirmed_at: '2026-02-02T10:00:00Z' };
    expect((await getAdminUser())?.id).toBe(ADMIN.id);
  });

  it('getEliteCandidates refuses non-admins without reading candidates', async () => {
    const r = await getEliteCandidates({});
    expect(r).toEqual({ success: false, error: 'Not authorised.' });
    expect(state.accessed).toHaveLength(0);
  });

  it('listJobsForAdmin refuses non-admins without reading jobs', async () => {
    const r = await listJobsForAdmin();
    expect(r.success).toBe(false);
    expect(state.accessed).toHaveLength(0);
  });

  it('listJobsForAdmin serves an admin', async () => {
    state.session = ADMIN;
    const r = await listJobsForAdmin();
    expect(r.success).toBe(true);
    expect(r.jobs?.length).toBeGreaterThan(0);
  });
});

describe('EARS-AUTHZ-003 application stage changes', () => {
  const STAGE = 'shortlisted' as const;

  it('requires a session', async () => {
    state.session = null;
    expect(await updateApplicationStage(APP_A, STAGE)).toEqual({ success: false, error: 'Not authenticated.' });
  });

  it('rejects an unknown stage before any read', async () => {
    const r = await updateApplicationStage(APP_A, 'deleted' as never);
    expect(r).toEqual({ success: false, error: 'Invalid stage update.' });
    expect(state.accessed).toHaveLength(0);
  });

  it('denies a candidate acting on their own application', async () => {
    const MINE = 'e0000003-0000-4000-a000-000000000003';
    state.db.applications.push({ id: MINE, candidate_id: CAND_ME, job_id: JOB_A, stage: 'applied' });
    expect(await updateApplicationStage(MINE, STAGE)).toEqual({ success: false, error: 'Not authorised for this application.' });
  });

  it('denies a recruiter of another agency', async () => {
    state.session = { id: RECRUITER.id, email: RECRUITER.email };
    state.db.agency_members.push({ agency_id: AGENCY_B, user_id: RECRUITER.id, role: 'recruiter' });
    state.db.jobs[0].agency_id = AGENCY_A;
    expect((await updateApplicationStage(APP_A, STAGE)).success).toBe(true); // control: own agency
    state.db.agency_members = state.db.agency_members.filter((m) => m.user_id !== RECRUITER.id || m.agency_id !== AGENCY_A);
    expect((await updateApplicationStage(APP_A, STAGE)).success).toBe(false);
  });

  it('denies a viewer of the agency', async () => {
    state.session = VIEWER;
    expect(await updateApplicationStage(APP_A, STAGE)).toEqual({ success: false, error: 'Not authorised for this application.' });
  });

  it('allows an agency recruiter of the job\'s agency, after recording the audit event', async () => {
    state.session = RECRUITER;
    const r = await updateApplicationStage(APP_A, STAGE, 'panel on Monday');
    expect(r).toEqual({ success: true });
    expect(state.order.indexOf('audit:application.stage_changed')).toBeGreaterThanOrEqual(0);
    expect(state.order.indexOf('audit:application.stage_changed')).toBeLessThan(state.order.indexOf('update:applications'));
    expect(state.db.applications.find((a) => a.id === APP_A)).toMatchObject({ stage: STAGE, notes: 'panel on Monday' });
  });

  it('allows an admin on any application, even without agency membership', async () => {
    state.session = ADMIN;
    expect((await updateApplicationStage(APP_A, STAGE)).success).toBe(true);
  });

  it('does not update the application when the audit write fails', async () => {
    state.session = RECRUITER;
    state.auditError = new Error('audit down');
    const r = await updateApplicationStage(APP_A, STAGE);
    expect(r).toEqual({ success: false, error: 'Could not record the change. Nothing was updated.' });
    expect(state.order.some((o) => o === 'update:applications')).toBe(false);
    expect(state.db.applications.find((a) => a.id === APP_A)?.stage).toBe('applied');
  });

  it('denies changes to applications on jobs with no agency for non-admins', async () => {
    state.session = RECRUITER;
    expect((await updateApplicationStage(APP_PUBLIC, STAGE)).success).toBe(false);
  });
});

describe('EARS-AUTHZ-001 agency membership guards', () => {
  it('getAgencyForUser returns null for a user without membership', async () => {
    state.session = OTHER;
    expect(await getAgencyForUser()).toBeNull();
  });

  it('postJobForAgency denies a non-member', async () => {
    state.session = OTHER;
    const r = await postJobForAgency(AGENCY_A, {} as never);
    expect(r).toEqual({ success: false, error: 'Not authorised for this agency.' });
    expect(state.order.some((o) => o.startsWith('insert:jobs'))).toBe(false);
  });

  it('postJobForAgency denies a viewer (write roles only)', async () => {
    state.session = VIEWER;
    const r = await postJobForAgency(AGENCY_A, {} as never);
    expect(r.error).toBe('Not authorised for this agency.');
  });

  it('postJobForAgency denies an owner of another agency', async () => {
    // ME owns AGENCY_B only.
    const r = await postJobForAgency(AGENCY_A, {} as never);
    expect(r.error).toBe('Not authorised for this agency.');
  });

  it('getAgencyCandidates denies a non-member without reading matches', async () => {
    state.session = OTHER;
    const r = await getAgencyCandidates(AGENCY_A);
    expect(r).toEqual({ success: false, error: 'Not authorised.' });
    expect(state.accessed).not.toContain('matches');
  });

  it('getAgencyCandidates lets any member role read, including viewer (current behaviour, see open question)', async () => {
    state.session = VIEWER;
    const r = await getAgencyCandidates(AGENCY_A);
    expect(r.success).toBe(true);
  });
});
