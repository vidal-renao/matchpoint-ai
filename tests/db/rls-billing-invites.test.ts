// ============================================================================
// RLS and privilege tests for migration 008 (Stripe billing columns),
// migration 009 (agency_invitations) and migration 010 (column-level UPDATE on agencies). Runs against PostgreSQL with the
// Supabase shim (tests/db/supabase-shim.sql). Tests express the DESIRED
// security posture.
// ============================================================================
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) throw new Error('TEST_DATABASE_URL is required for database tests (see tests/db/setup-test-db.sh)');

const OWNER_A = '41111111-1111-4111-8111-111111111111';
const OWNER_B = '42222222-2222-4222-8222-222222222222';
const RECRUITER_A = '43333333-3333-4333-8333-333333333333';
const VIEWER_A = '44444444-4444-4444-8444-444444444444';
const AG_A = '94000000-0000-4000-8000-00000000000a';
const AG_B = '94000000-0000-4000-8000-00000000000b';
const INV_A = '95000000-0000-4000-8000-00000000000a';
const INV_B = '95000000-0000-4000-8000-00000000000b';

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

function noAccess(o: Outcome) {
  return o.denied || o.rowCount === 0;
}

async function cleanFixtures() {
  await admin.query('delete from matchpoint.agency_invitations where agency_id in ($1,$2)', [AG_A, AG_B]);
  await admin.query('delete from matchpoint.agency_members where agency_id in ($1,$2)', [AG_A, AG_B]);
  await admin.query('delete from matchpoint.agencies where id in ($1,$2)', [AG_A, AG_B]);
  await admin.query('delete from auth.users where id in ($1,$2,$3,$4)', [OWNER_A, OWNER_B, RECRUITER_A, VIEWER_A]);
}

beforeAll(async () => {
  await admin.connect();
  await cleanFixtures();
  await admin.query(
    `insert into auth.users (id, email) values ($1,'oa@t.local'), ($2,'ob@t.local'), ($3,'ra@t.local'), ($4,'va@t.local')`,
    [OWNER_A, OWNER_B, RECRUITER_A, VIEWER_A]
  );
  await admin.query(
    `insert into matchpoint.agencies (id, name, slug, owner_email, stripe_customer_id, stripe_subscription_id, subscription_status)
     values ($1,'Billing A','billing-a','oa@t.local','cus_A','sub_A','active'), ($2,'Billing B','billing-b','ob@t.local','cus_B','sub_B','active')`,
    [AG_A, AG_B]
  );
  await admin.query(
    `insert into matchpoint.agency_members (agency_id, user_id, role) values
      ($1,$3,'owner'), ($1,$5,'recruiter'), ($1,$6,'viewer'), ($2,$4,'owner')`,
    [AG_A, AG_B, OWNER_A, OWNER_B, RECRUITER_A, VIEWER_A]
  );
  await admin.query(
    `insert into matchpoint.agency_invitations (id, agency_id, email, role, invited_by) values
      ($1,$2,'new-a@t.local','recruiter',$3), ($4,$5,'new-b@t.local','viewer',$6)`,
    [INV_A, AG_A, OWNER_A, INV_B, AG_B, OWNER_B]
  );
});

afterAll(async () => {
  await cleanFixtures().catch(() => undefined);
  await admin.end();
});

describe('agency_invitations (migration 009)', () => {
  const SEL = 'select id, token from matchpoint.agency_invitations where agency_id = $1';

  it('the owner of agency A sees its invitations (positive control)', async () => {
    const r = await runAs('authenticated', OWNER_A, SEL, [AG_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('the owner of agency B cannot see invitations of agency A', async () => {
    const r = await runAs('authenticated', OWNER_B, SEL, [AG_A]);
    expect(noAccess(r)).toBe(true);
  });

  it('a recruiter of agency A cannot see invitations', async () => {
    expect(noAccess(await runAs('authenticated', RECRUITER_A, SEL, [AG_A]))).toBe(true);
  });

  it('a viewer of agency A cannot see invitations', async () => {
    expect(noAccess(await runAs('authenticated', VIEWER_A, SEL, [AG_A]))).toBe(true);
  });

  it('anon cannot SELECT invitations', async () => {
    expect(noAccess(await runAs('anon', null, SEL, [AG_A]))).toBe(true);
  });

  it('authenticated owner cannot INSERT invitations', async () => {
    const r = await runAs('authenticated', OWNER_A, `insert into matchpoint.agency_invitations (agency_id, email, invited_by) values ($1,'x@t.local',$2)`, [AG_A, OWNER_A]);
    expect(noAccess(r)).toBe(true);
  });

  it('authenticated owner cannot UPDATE invitations', async () => {
    const r = await runAs('authenticated', OWNER_A, `update matchpoint.agency_invitations set role = 'viewer' where id = $1`, [INV_A]);
    expect(noAccess(r)).toBe(true);
    const check = await admin.query('select role from matchpoint.agency_invitations where id = $1', [INV_A]);
    expect(check.rows[0].role).toBe('recruiter');
  });

  it('authenticated owner cannot DELETE invitations', async () => {
    const r = await runAs('authenticated', OWNER_A, 'delete from matchpoint.agency_invitations where id = $1', [INV_A]);
    expect(noAccess(r)).toBe(true);
    const check = await admin.query('select 1 from matchpoint.agency_invitations where id = $1', [INV_A]);
    expect(check.rowCount).toBe(1);
  });

  it('service_role can insert and the default token is 64 hex chars', async () => {
    const r = await runAs('service_role', null, `insert into matchpoint.agency_invitations (agency_id, email, invited_by) values ($1,'svc@t.local',$2) returning token, role`, [AG_A, OWNER_A]);
    expect(r.denied).toBe(false);
    if (!r.denied) {
      expect(r.rows[0].token).toMatch(/^[0-9a-f]{64}$/);
      expect(r.rows[0].role).toBe('recruiter');
    }
  });

  it('role check rejects values outside recruiter/viewer', async () => {
    for (const role of ['owner', 'admin']) {
      const r = await runAs('service_role', null, `insert into matchpoint.agency_invitations (agency_id, email, role, invited_by) values ($1,'r@t.local',$2,$3)`, [AG_A, role, OWNER_A]);
      expect(r.denied && r.code).toBe('23514');
    }
  });

  it('(agency_id, email) is unique', async () => {
    const r = await runAs('service_role', null, `insert into matchpoint.agency_invitations (agency_id, email, invited_by) values ($1,'new-a@t.local',$2)`, [AG_A, OWNER_A]);
    expect(r.denied && r.code).toBe('23505');
  });
});

describe('agencies billing columns (migration 008)', () => {
  const STRIPE_COLS = 'stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end';

  it('anon cannot read stripe_* columns', async () => {
    const r = await runAs('anon', null, `select ${STRIPE_COLS} from matchpoint.agencies where id = $1`, [AG_A]);
    expect(noAccess(r)).toBe(true);
  });

  it('the owner can read their own billing columns (positive control)', async () => {
    const r = await runAs('authenticated', OWNER_A, `select ${STRIPE_COLS} from matchpoint.agencies where id = $1`, [AG_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rows[0]?.subscription_status).toBe('active');
  });

  const WRITES: [string, string, unknown][] = [
    ['stripe_customer_id', `stripe_customer_id = 'cus_HACK'`, 'cus_A'],
    ['stripe_subscription_id', `stripe_subscription_id = 'sub_HACK'`, 'sub_A'],
    ['subscription_status', `subscription_status = 'canceled'`, 'active'],
    ['current_period_end', `current_period_end = now() + interval '10 years'`, null],
  ];
  for (const [col, assignment, original] of WRITES) {
    it(`an owner cannot UPDATE ${col} (plan escalation without webhook)`, async () => {
      const r = await runAs('authenticated', OWNER_A, `update matchpoint.agencies set ${assignment} where id = $1`, [AG_A]);
      expect(noAccess(r)).toBe(true);
      const check = await admin.query(`select ${col} as v from matchpoint.agencies where id = $1`, [AG_A]);
      expect(check.rows[0].v).toBe(original);
    });
  }

  it('an owner cannot UPDATE plan or active_jobs_limit', async () => {
    const r = await runAs('authenticated', OWNER_A, `update matchpoint.agencies set plan = 'enterprise', active_jobs_limit = 100000 where id = $1`, [AG_A]);
    expect(noAccess(r)).toBe(true);
  });

  it('an owner cannot UPDATE slug, owner_email, status or trial_ends_at', async () => {
    for (const set of [`slug = 'hijack'`, `owner_email = 'x@t.local'`, `status = 'active'`, `trial_ends_at = now()`]) {
      const r = await runAs('authenticated', OWNER_A, `update matchpoint.agencies set ${set} where id = $1`, [AG_A]);
      expect(noAccess(r)).toBe(true);
    }
  });

  it('an owner CAN update the editable profile columns (positive control)', async () => {
    const r = await runAs('authenticated', OWNER_A, `update matchpoint.agencies set name = 'New name', website = 'https://x.local', description = 'd', updated_at = now() where id = $1 returning name`, [AG_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rowCount).toBe(1);
    expect(r.denied === false && r.rows[0]?.name).toBe('New name');
  });

  it('an owner of agency B cannot update the profile of agency A', async () => {
    const r = await runAs('authenticated', OWNER_B, `update matchpoint.agencies set name = 'Pwned' where id = $1`, [AG_A]);
    expect(noAccess(r)).toBe(true);
  });

  it('a recruiter or viewer cannot update any agency column', async () => {
    for (const uid of [RECRUITER_A, VIEWER_A]) {
      for (const set of [`name = 'x'`, `website = 'x'`, `description = 'x'`, `updated_at = now()`, `plan = 'enterprise'`]) {
        const r = await runAs('authenticated', uid, `update matchpoint.agencies set ${set} where id = $1`, [AG_A]);
        expect(noAccess(r)).toBe(true);
      }
    }
    const check = await admin.query('select name, plan from matchpoint.agencies where id = $1', [AG_A]);
    expect(check.rows[0].name).toBe('Billing A');
    expect(check.rows[0].plan).toBe('starter');
  });

  it('anon cannot update agencies', async () => {
    expect(noAccess(await runAs('anon', null, `update matchpoint.agencies set name = 'x' where id = $1`, [AG_A]))).toBe(true);
  });

  it('service_role can write plan and active_jobs_limit', async () => {
    const r = await runAs('service_role', null, `update matchpoint.agencies set plan = 'growth', active_jobs_limit = 50 where id = $1 returning id`, [AG_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('service_role can write the billing columns', async () => {
    const r = await runAs('service_role', null, `update matchpoint.agencies set stripe_customer_id = 'cus_NEW', subscription_status = 'past_due', current_period_end = now() where id = $1 returning id`, [AG_A]);
    expect(r.denied).toBe(false);
    expect(r.denied === false && r.rowCount).toBe(1);
  });

  it('stripe_customer_id and stripe_subscription_id are unique', async () => {
    const c = await runAs('service_role', null, `update matchpoint.agencies set stripe_customer_id = 'cus_B' where id = $1`, [AG_A]);
    expect(c.denied && c.code).toBe('23505');
    const s = await runAs('service_role', null, `update matchpoint.agencies set stripe_subscription_id = 'sub_B' where id = $1`, [AG_A]);
    expect(s.denied && s.code).toBe('23505');
  });
});
