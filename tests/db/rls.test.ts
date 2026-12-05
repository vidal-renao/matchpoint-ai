// ============================================================================
// RLS and privilege tests — T2 (EARS-SEC-001..004, EARS-AUD-001)
// Runs against PostgreSQL with the Supabase shim (tests/db/supabase-shim.sql).
// ============================================================================
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) throw new Error('TEST_DATABASE_URL is required for database tests (see tests/db/setup-test-db.sh)');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const USER_C = '33333333-3333-4333-8333-333333333333'; // recruiter of agency one

const CAND_A = 'a0000000-0000-4000-8000-00000000000a';
const CAND_B = 'b0000000-0000-4000-8000-00000000000b';
const CAND_ANON = 'c0000000-0000-4000-8000-00000000000c';
const JOB_1 = 'd0000000-0000-4000-8000-000000000001';
const JOB_2 = 'd0000000-0000-4000-8000-000000000002';
const MATCH_A = 'e0000000-0000-4000-8000-00000000000a';
const MATCH_ANON = 'e0000000-0000-4000-8000-00000000000c';
const APP_A = 'f0000000-0000-4000-8000-00000000000a';
const APP_ANON = 'f0000000-0000-4000-8000-00000000000c';
const AGENCY_1 = '90000000-0000-4000-8000-000000000001';
const AGENCY_2 = '90000000-0000-4000-8000-000000000002';

const admin = new Client({ connectionString: URL_ });

type Outcome = { denied: true; code: string } | { denied: false; rows: Record<string, unknown>[]; rowCount: number };

/** Runs one statement as a PostgREST-like role inside a rolled-back transaction. */
async function runAs(role: 'anon' | 'authenticated' | 'service_role', uid: string | null, sql: string, params: unknown[] = []): Promise<Outcome> {
  const c = new Client({ connectionString: URL_ });
  await c.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${role}`);
    if (uid) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    try {
      const r = await c.query(sql, params);
      return { denied: false, rows: r.rows, rowCount: r.rowCount ?? 0 };
    } catch (err) {
      return { denied: true, code: (err as { code?: string; message: string }).code ?? (err as Error).message };
    }
  } finally {
    await c.query('rollback').catch(() => undefined);
    await c.end();
  }
}

/** Expectation helper: no rows are visible/affected, or the role has no privilege. */
function noAccess(o: Outcome) {
  return o.denied || o.rowCount === 0;
}

async function cleanFixtures() {
  const ids = (xs: string[]) => xs;
  const steps: [string, string[]][] = [
    ['delete from matchpoint.notification_log where candidate_id in ($1,$2,$3)', ids([CAND_A, CAND_B, CAND_ANON])],
    ['delete from matchpoint.applications where id in ($1,$2)', ids([APP_A, APP_ANON])],
    ['delete from matchpoint.matches where id in ($1,$2)', ids([MATCH_A, MATCH_ANON])],
    ['delete from matchpoint.agency_members where agency_id in ($1,$2)', ids([AGENCY_1, AGENCY_2])],
    ['delete from matchpoint.agencies where id in ($1,$2)', ids([AGENCY_1, AGENCY_2])],
    ['delete from matchpoint.candidates where id in ($1,$2,$3)', ids([CAND_A, CAND_B, CAND_ANON])],
    ['delete from matchpoint.jobs where id in ($1,$2)', ids([JOB_1, JOB_2])],
    ['delete from auth.users where id in ($1,$2,$3)', ids([USER_A, USER_B, USER_C])],
  ];
  for (const [sql, params] of steps) await admin.query(sql, params);
}

beforeAll(async () => {
  await admin.connect();
  await cleanFixtures();
  await admin.query(`insert into auth.users (id, email) values ($1,'a@test.local'), ($2,'b@test.local'), ($3,'c@test.local')`, [USER_A, USER_B, USER_C]);
  await admin.query(
    `insert into matchpoint.candidates (id, user_id, full_name, cv_file_url, cv_file_type) values
      ($1, $2, 'Cand A', 'cvs/a.pdf', 'pdf'),
      ($3, $4, 'Cand B', 'cvs/b.pdf', 'pdf'),
      ($5, null, 'Anonymous', 'cvs/anon.pdf', 'pdf')`,
    [CAND_A, USER_A, CAND_B, USER_B, CAND_ANON]
  );
  await admin.query(
    `insert into matchpoint.jobs (id, title, company, description, status) values
      ($1, 'Job 1', 'Acme', 'desc', 'active'), ($2, 'Job 2', 'Acme', 'desc', 'active')`,
    [JOB_1, JOB_2]
  );
  await admin.query(
    `insert into matchpoint.matches (id, candidate_id, job_id, overall_score, hard_skills_score, experience_score, culture_score, logistics_score, ai_verdict, recommendation) values
      ($1, $2, $3, 91, 90, 90, 90, 90, 'ok', 'strong_match'),
      ($4, $5, $3, 95, 95, 95, 95, 95, 'ok', 'strong_match')`,
    [MATCH_A, CAND_A, JOB_1, MATCH_ANON, CAND_ANON]
  );
  await admin.query(`insert into matchpoint.applications (id, candidate_id, job_id) values ($1, $2, $3), ($4, $5, $6)`, [APP_A, CAND_A, JOB_1, APP_ANON, CAND_ANON, JOB_2]);
  await admin.query(
    `insert into matchpoint.agencies (id, name, slug, owner_email) values ($1, 'Agency One', 'agency-one', 'a@test.local'), ($2, 'Agency Two', 'agency-two', 'b@test.local')`,
    [AGENCY_1, AGENCY_2]
  );
  await admin.query(
    `insert into matchpoint.agency_members (agency_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'recruiter'), ($4, $5, 'owner')`,
    [AGENCY_1, USER_A, USER_C, AGENCY_2, USER_B]
  );
});

afterAll(async () => {
  await cleanFixtures().catch(() => undefined);
  await admin.end();
});

describe('candidates (EARS-SEC-001, EARS-SEC-002)', () => {
  it('anonymous visitors cannot read any candidate row', async () => {
    const r = await runAs('anon', null, 'select id from matchpoint.candidates where id = $1', [CAND_ANON]);
    expect(noAccess(r)).toBe(true);
  });

  it('anonymous-upload rows (user_id IS NULL) are invisible to signed-in users', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.candidates where id = $1', [CAND_ANON]);
    expect(noAccess(r)).toBe(true);
  });

  it('a signed-in candidate can read their own row (positive control)', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.candidates where id = $1', [CAND_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('a candidate cannot read another candidate', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.candidates where id = $1', [CAND_B]);
    expect(noAccess(r)).toBe(true);
  });

  it('a candidate cannot add the ready_for_hire tag to their own row', async () => {
    const r = await runAs('authenticated', USER_A, `update matchpoint.candidates set tags = array['ready_for_hire'] where id = $1`, [CAND_A]);
    expect(noAccess(r)).toBe(true);
    const check = await admin.query('select tags from matchpoint.candidates where id = $1', [CAND_A]);
    expect(check.rows[0].tags).not.toContain('ready_for_hire');
  });

  it('a candidate cannot reassign ownership of their row (user_id)', async () => {
    const r = await runAs('authenticated', USER_A, `update matchpoint.candidates set user_id = $2 where id = $1`, [CAND_A, USER_B]);
    expect(noAccess(r)).toBe(true);
    const check = await admin.query('select user_id from matchpoint.candidates where id = $1', [CAND_A]);
    expect(check.rows[0].user_id).toBe(USER_A);
  });
});

describe('matches and applications (EARS-SEC-002)', () => {
  it('anonymous visitors cannot read matches', async () => {
    const r = await runAs('anon', null, 'select id from matchpoint.matches');
    expect(noAccess(r)).toBe(true);
  });

  it('signed-in users cannot read matches of anonymous candidates', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.matches where id = $1', [MATCH_ANON]);
    expect(noAccess(r)).toBe(true);
  });

  it('signed-in users see only their own matches (positive control)', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.matches where id = $1', [MATCH_A]);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('anonymous visitors cannot read applications', async () => {
    const r = await runAs('anon', null, 'select id from matchpoint.applications');
    expect(noAccess(r)).toBe(true);
  });

  it('signed-in users cannot read applications of anonymous candidates', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.applications where id = $1', [APP_ANON]);
    expect(noAccess(r)).toBe(true);
  });
});

describe('agencies (EARS-SEC-003)', () => {
  it('a member can read their own agency (positive control)', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.agencies where id = $1', [AGENCY_1]);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('a member cannot read another agency', async () => {
    const r = await runAs('authenticated', USER_A, 'select id from matchpoint.agencies where id = $1', [AGENCY_2]);
    expect(noAccess(r)).toBe(true);
  });

  it('a recruiter cannot rename the agency (owner-only update)', async () => {
    const r = await runAs('authenticated', USER_C, `update matchpoint.agencies set name = 'hacked' where id = $1`, [AGENCY_1]);
    expect(noAccess(r)).toBe(true);
  });

  it('an owner can rename their agency (positive control)', async () => {
    const r = await runAs('authenticated', USER_A, `update matchpoint.agencies set name = 'Agency One Renamed' where id = $1`, [AGENCY_1]);
    expect(r.denied === false && r.rowCount).toBe(1);
  });
});

describe('storage and audit (EARS-SEC-004, EARS-AUD-001)', () => {
  it('the CV bucket is private', async () => {
    const r = await admin.query(`select public from storage.buckets where id = 'matchpoint-cvs'`);
    expect(r.rows[0].public).toBe(false);
  });

  it('no storage.objects policy grants access to authenticated or anon (audit A-07)', async () => {
    const r = await admin.query(
      `select policyname from pg_policies
        where schemaname = 'storage' and tablename = 'objects'
          and (roles @> '{authenticated}' or roles @> '{anon}' or roles @> '{public}')`
    );
    expect(r.rows).toEqual([]);
  });

  it('audit_events exists, is hidden from browser roles, and accepts service-role inserts', async () => {
    const hidden = await runAs('authenticated', USER_A, 'select id from matchpoint.audit_events');
    expect(noAccess(hidden)).toBe(true);
    const insert = await runAs('service_role', null, `insert into matchpoint.audit_events (actor_id, action, entity_type) values ($1, 'cv.uploaded', 'candidate') returning id`, [USER_A]);
    expect(insert.denied === false && insert.rowCount).toBe(1);
  });

  it('audit_events rejects UPDATE and DELETE even for the service role', async () => {
    await admin.query(`insert into matchpoint.audit_events (actor_id, action, entity_type) values ($1, 'cv.uploaded', 'candidate')`, [USER_A]);
    const upd = await runAs('service_role', null, `update matchpoint.audit_events set action = 'x'`);
    expect(upd.denied).toBe(true);
    const del = await runAs('service_role', null, `delete from matchpoint.audit_events`);
    expect(del.denied).toBe(true);
  });
});

describe('search_path hardening (audit A-06)', () => {
  it('a temp table named agency_members cannot shadow the membership helpers', async () => {
    const c = new Client({ connectionString: URL_ });
    await c.connect();
    try {
      await c.query('begin');
      await c.query('set local role authenticated');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [USER_A]);
      await c.query('create temp table agency_members (agency_id uuid, user_id uuid, role text)');
      await c.query(`insert into pg_temp.agency_members values ($1, $2, 'owner')`, [AGENCY_2, USER_A]);
      const r = await c.query('select id from matchpoint.agencies where id = $1', [AGENCY_2]);
      expect(r.rowCount).toBe(0);
      const own = await c.query('select id from matchpoint.agencies where id = $1', [AGENCY_1]);
      expect(own.rowCount).toBe(1);
    } finally {
      await c.query('rollback').catch(() => undefined);
      await c.end();
    }
  });
});

describe('schema matchpoint', () => {
  const TABLES = ['agency_members', 'agencies', 'jobs', 'candidates', 'matches', 'applications', 'notification_log', 'audit_events'];

  it('all application tables live in schema matchpoint and none remain in public', async () => {
    const r = await admin.query(
      `select table_schema, table_name from information_schema.tables where table_name = any($1)`,
      [TABLES]
    );
    const inMatchpoint = r.rows.filter((x) => x.table_schema === 'matchpoint').map((x) => x.table_name).sort();
    const inPublic = r.rows.filter((x) => x.table_schema === 'public').map((x) => x.table_name);
    expect(inMatchpoint).toEqual([...TABLES].sort());
    expect(inPublic).toEqual([]);
  });

  it('anon has no USAGE on schema matchpoint; authenticated and service_role do', async () => {
    const r = await admin.query(
      `select has_schema_privilege('anon', 'matchpoint', 'USAGE') as anon,
              has_schema_privilege('authenticated', 'matchpoint', 'USAGE') as authenticated,
              has_schema_privilege('service_role', 'matchpoint', 'USAGE') as service_role`
    );
    expect(r.rows[0]).toEqual({ anon: false, authenticated: true, service_role: true });
  });
});

describe('RLS is the last line of defence (schema usage granted to anon)', () => {
  // Normally anon has no USAGE on schema matchpoint and no table privileges, so denial
  // comes from the schema and grants. This test grants USAGE and SELECT inside a
  // transaction that is rolled back, so only RLS can explain zero rows.
  it('anon with USAGE on matchpoint still sees no candidate, match, application or agency rows', async () => {
    const c = new Client({ connectionString: URL_ });
    await c.connect();
    try {
      await c.query('begin');
      await c.query('grant usage on schema matchpoint to anon');
      await c.query('grant select on matchpoint.candidates, matchpoint.matches, matchpoint.applications, matchpoint.agencies, matchpoint.agency_members to anon');
      await c.query('set local role anon');
      const counts: Record<string, number> = {};
      for (const t of ['candidates', 'matches', 'applications', 'agencies', 'agency_members']) {
        const r = await c.query(`select count(*)::int as n from matchpoint.${t}`);
        counts[t] = r.rows[0].n as number;
      }
      expect(counts).toEqual({ candidates: 0, matches: 0, applications: 0, agencies: 0, agency_members: 0 });
    } finally {
      await c.query('rollback').catch(() => undefined);
      await c.end();
    }
  });
});

describe('service role (sanity)', () => {
  it('bypasses RLS to read all candidates, as the server actions rely on', async () => {
    const r = await runAs('service_role', null, 'select id from matchpoint.candidates where id in ($1,$2,$3)', [CAND_A, CAND_B, CAND_ANON]);
    expect(r.denied === false && r.rowCount).toBe(3);
  });
});
