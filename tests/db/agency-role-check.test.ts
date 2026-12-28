// ============================================================================
// Migration 012: CHECK on agency_members.role (owner | recruiter | viewer).
// Runs against PostgreSQL with the Supabase shim (tests/db/supabase-shim.sql).
// ============================================================================
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) throw new Error('TEST_DATABASE_URL is required for database tests (see tests/db/setup-test-db.sh)');

const AG = '98000000-0000-4000-8000-00000000000a';
const USERS = [1, 2, 3, 4].map((n) => `5${n}00000${n}-0000-4000-8000-00000000000${n}`);

const admin = new Client({ connectionString: URL_ });
const MIGRATION = readFileSync(join(__dirname, '../../sql/012_agency_members_role_check.sql'), 'utf8');

async function clean() {
  await admin.query('delete from matchpoint.agency_members where agency_id = $1', [AG]);
  await admin.query('delete from matchpoint.agencies where id = $1', [AG]);
  await admin.query('delete from auth.users where id = any($1::uuid[])', [USERS]);
}

beforeAll(async () => {
  await admin.connect();
  await clean();
  for (const [i, id] of USERS.entries()) await admin.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `rc${i}@t.local`]);
  await admin.query(`insert into matchpoint.agencies (id, name, slug, owner_email) values ($1, 'RC', 'rc-check', 'rc@t.local')`, [AG]);
});

afterAll(async () => {
  await clean();
  await admin.end();
});

const insertRole = (userId: string, role: string) =>
  admin.query('insert into matchpoint.agency_members (agency_id, user_id, role) values ($1, $2, $3)', [AG, userId, role]);

describe('migration 012: agency_members_role_check', () => {
  it('the constraint exists and is validated', async () => {
    const r = await admin.query(
      `select convalidated from pg_constraint where conname = 'agency_members_role_check' and conrelid = 'matchpoint.agency_members'::regclass`,
    );
    expect(r.rows).toEqual([{ convalidated: true }]);
  });

  it('rejects an unknown role', async () => {
    await expect(insertRole(USERS[0], 'admin')).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects an invalid role via UPDATE', async () => {
    await insertRole(USERS[0], 'viewer');
    await expect(
      admin.query(`update matchpoint.agency_members set role = 'admin' where agency_id = $1 and user_id = $2`, [AG, USERS[0]]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it.each(['owner', 'recruiter', 'viewer'])('accepts %s', async (role) => {
    const idx = ['owner', 'recruiter', 'viewer'].indexOf(role) + 1;
    await expect(insertRole(USERS[idx], role)).resolves.toBeDefined();
  });

  it('the migration is re-runnable (applied twice without error)', async () => {
    await admin.query(MIGRATION);
    await admin.query(MIGRATION);
    const r = await admin.query(`select count(*)::int as n from pg_constraint where conname = 'agency_members_role_check' and conrelid = 'matchpoint.agency_members'::regclass`);
    expect(r.rows[0].n).toBe(1);
  });
});
