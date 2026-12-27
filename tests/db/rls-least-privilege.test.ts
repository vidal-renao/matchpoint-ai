// ============================================================================
// Privilege tests for migration 011 (least-privilege grants, helper hardening).
// Runs against PostgreSQL with the Supabase shim (tests/db/supabase-shim.sql).
// ============================================================================
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) throw new Error('TEST_DATABASE_URL is required for database tests (see tests/db/setup-test-db.sh)');

const OWNER_A = '51111111-1111-4111-8111-111111111111';
const OWNER_B = '52222222-2222-4222-8222-222222222222';
const AG_A = '96000000-0000-4000-8000-00000000000a';
const AG_B = '96000000-0000-4000-8000-00000000000b';
const AUDIT_ID = '97000000-0000-4000-8000-00000000000a';

const admin = new Client({ connectionString: URL_ });

type Outcome = { denied: true; code: string } | { denied: false; rows: Record<string, unknown>[]; rowCount: number };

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

const TABLES = ['agencies', 'agency_invitations', 'agency_members', 'applications', 'audit_events', 'candidates', 'jobs', 'matches', 'notification_log'];

async function hasTablePriv(role: string, table: string, priv: string): Promise<boolean> {
  const r = await admin.query('select has_table_privilege($1, $2, $3) as ok', [role, `matchpoint.${table}`, priv]);
  return r.rows[0].ok as boolean;
}

async function cleanFixtures() {
  await admin.query('delete from matchpoint.agency_members where agency_id in ($1,$2)', [AG_A, AG_B]);
  await admin.query('delete from matchpoint.agencies where id in ($1,$2)', [AG_A, AG_B]);
  await admin.query('delete from auth.users where id in ($1,$2)', [OWNER_A, OWNER_B]);
  // audit_events is append-only (trigger); disable it only for fixture cleanup.
  await admin.query('alter table matchpoint.audit_events disable trigger trg_audit_events_no_update_delete');
  await admin.query('delete from matchpoint.audit_events where id = $1', [AUDIT_ID]);
  await admin.query('alter table matchpoint.audit_events enable trigger trg_audit_events_no_update_delete');
}

beforeAll(async () => {
  await admin.connect();
  await cleanFixtures();
  await admin.query(`insert into auth.users (id, email) values ($1,'lpa@t.local'), ($2,'lpb@t.local')`, [OWNER_A, OWNER_B]);
  await admin.query(
    `insert into matchpoint.agencies (id, name, slug, owner_email) values ($1,'LP A','lp-a','lpa@t.local'), ($2,'LP B','lp-b','lpb@t.local')`,
    [AG_A, AG_B]
  );
  await admin.query(
    `insert into matchpoint.agency_members (agency_id, user_id, role) values ($1,$3,'owner'), ($2,$4,'owner')`,
    [AG_A, AG_B, OWNER_A, OWNER_B]
  );
  await admin.query(`insert into matchpoint.audit_events (id, action, entity_type) values ($1,'test.lp','test')`, [AUDIT_ID]);
});

afterAll(async () => {
  await cleanFixtures().catch(() => undefined);
  await admin.end();
});

describe('migration 011: table privileges', () => {
  for (const role of ['authenticated', 'anon']) {
    for (const priv of ['TRUNCATE', 'TRIGGER', 'REFERENCES']) {
      it(`${role} has no ${priv} on any matchpoint table`, async () => {
        for (const t of TABLES) expect(await hasTablePriv(role, t, priv), `${role} ${priv} ${t}`).toBe(false);
      });
    }
  }

  for (const t of ['agency_members', 'applications', 'notification_log']) {
    for (const priv of ['INSERT', 'UPDATE', 'DELETE']) {
      it(`authenticated cannot ${priv} on ${t}`, async () => {
        expect(await hasTablePriv('authenticated', t, priv)).toBe(false);
      });
    }
  }

  it('authenticated cannot INSERT or DELETE on agencies', async () => {
    expect(await hasTablePriv('authenticated', 'agencies', 'INSERT')).toBe(false);
    expect(await hasTablePriv('authenticated', 'agencies', 'DELETE')).toBe(false);
  });

  it('runtime: statements are rejected with insufficient_privilege (42501)', async () => {
    const stmts = [
      'truncate matchpoint.agency_members',
      'truncate matchpoint.agencies',
      'insert into matchpoint.agency_members default values',
      'update matchpoint.applications set id = id where false',
      'delete from matchpoint.notification_log where false',
      'insert into matchpoint.agencies default values',
      'delete from matchpoint.agencies where false',
    ];
    for (const s of stmts) {
      const r = await runAs('authenticated', OWNER_A, s);
      expect(r.denied && r.code, s).toBe('42501');
    }
  });

  it('authenticated keeps SELECT where it had it', async () => {
    for (const t of ['agencies', 'agency_invitations', 'agency_members', 'applications', 'notification_log']) {
      expect(await hasTablePriv('authenticated', t, 'SELECT'), t).toBe(true);
    }
  });

  it('authenticated UPDATE on agencies stays limited to the 010 columns', async () => {
    const r = await admin.query(
      `select a.attname, has_column_privilege('authenticated', 'matchpoint.agencies', a.attnum, 'UPDATE') as ok
         from pg_attribute a where a.attrelid = 'matchpoint.agencies'::regclass and a.attnum > 0 and not a.attisdropped`
    );
    const allowed = r.rows.filter((x) => x.ok).map((x) => x.attname).sort();
    expect(allowed).toEqual(['description', 'name', 'updated_at', 'website']);
  });

  it('owner can still UPDATE name on own agency and not billing columns', async () => {
    const ok = await runAs('authenticated', OWNER_A, 'update matchpoint.agencies set name = $2 where id = $1', [AG_A, 'LP A2']);
    expect(ok.denied === false && ok.rowCount).toBe(1);
    const bad = await runAs('authenticated', OWNER_A, `update matchpoint.agencies set plan = 'enterprise' where id = $1`, [AG_A]);
    expect(bad.denied && bad.code).toBe('42501');
  });

  it('anon has no access to any matchpoint table', async () => {
    for (const t of TABLES) {
      // anon SELECT on jobs is not asserted here (public listing is governed by RLS, outside 011).
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        if (t === 'jobs' && priv === 'SELECT') continue;
        expect(await hasTablePriv('anon', t, priv), `anon ${priv} ${t}`).toBe(false);
      }
    }
  });

  it('service_role keeps full access', async () => {
    for (const t of TABLES) {
      for (const priv of ['SELECT', 'INSERT']) expect(await hasTablePriv('service_role', t, priv), `${priv} ${t}`).toBe(true);
    }
    for (const t of ['agencies', 'agency_members', 'applications', 'notification_log']) {
      for (const priv of ['UPDATE', 'DELETE']) expect(await hasTablePriv('service_role', t, priv), `${priv} ${t}`).toBe(true);
    }
    const r = await runAs('service_role', null, 'select count(*)::int as n from matchpoint.agencies where id in ($1,$2)', [AG_A, AG_B]);
    expect(r.denied === false && r.rows[0].n).toBe(2);
  });
});

describe('migration 011: SECURITY DEFINER helpers', () => {
  it('RLS reads still work through the helpers', async () => {
    const own = await runAs('authenticated', OWNER_A, 'select id from matchpoint.agencies where id in ($1,$2)', [AG_A, AG_B]);
    expect(own.denied === false && own.rows.map((x) => x.id)).toEqual([AG_A]);
    const mem = await runAs('authenticated', OWNER_B, 'select agency_id from matchpoint.agency_members where agency_id in ($1,$2)', [AG_A, AG_B]);
    expect(mem.denied === false && mem.rows.map((x) => x.agency_id)).toEqual([AG_B]);
    const fn = await runAs('authenticated', OWNER_A, 'select * from matchpoint.current_owned_agency_ids()');
    expect(fn.denied === false && fn.rows.length).toBe(1);
  });

  it('search_path is pinned to pg_catalog, pg_temp', async () => {
    const r = await admin.query(
      `select proname, proconfig from pg_proc where pronamespace = 'matchpoint'::regnamespace
         and proname in ('current_agency_ids','current_owned_agency_ids')`
    );
    expect(r.rows.length).toBe(2);
    for (const row of r.rows) expect(row.proconfig).toEqual(['search_path=pg_catalog, pg_temp']);
  });

  it('anon cannot execute the helpers', async () => {
    for (const f of ['current_agency_ids', 'current_owned_agency_ids']) {
      const r = await runAs('anon', null, `select * from matchpoint.${f}()`);
      expect(r.denied && r.code, f).toBe('42501');
    }
  });
});

describe('migration 011: audit trigger function', () => {
  it('authenticated and anon cannot execute audit_events_reject_mutation directly', async () => {
    for (const role of ['authenticated', 'anon'] as const) {
      const r = await runAs(role, OWNER_A, 'select matchpoint.audit_events_reject_mutation()');
      expect(r.denied && r.code, role).toBe('42501');
    }
  });

  it('service_role has no UPDATE/DELETE grant on audit_events (privilege layer)', async () => {
    for (const sql of [`update matchpoint.audit_events set action = 'x' where id = $1`, 'delete from matchpoint.audit_events where id = $1']) {
      const r = await runAs('service_role', null, sql, [AUDIT_ID]);
      expect(r.denied && r.code).toBe('42501');
    }
  });

  it('the trigger still fires after revoking EXECUTE (table owner path: UPDATE/DELETE/TRUNCATE rejected)', async () => {
    for (const sql of [`update matchpoint.audit_events set action = 'x' where id = $1`, 'delete from matchpoint.audit_events where id = $1']) {
      await expect(admin.query(sql, [AUDIT_ID])).rejects.toMatchObject({ code: 'P0001' });
    }
    await expect(admin.query('truncate matchpoint.audit_events')).rejects.toMatchObject({ code: 'P0001' });
  });

  it('service_role can still INSERT audit events', async () => {
    const r = await runAs('service_role', null, `insert into matchpoint.audit_events (action, entity_type) values ('x','y')`);
    expect(r.denied).toBe(false);
  });
});
