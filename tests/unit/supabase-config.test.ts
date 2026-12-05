// All Supabase clients must query the dedicated "matchpoint" Postgres schema.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  js: [] as unknown[][],
  ssrServer: [] as unknown[][],
  ssrBrowser: [] as unknown[][],
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => { calls.js.push(args); return {}; },
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => { calls.ssrServer.push(args); return {}; },
  createBrowserClient: (...args: unknown[]) => { calls.ssrBrowser.push(args); return {}; },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => [], set: () => undefined }) }));

beforeEach(() => {
  calls.js.length = 0;
  calls.ssrServer.length = 0;
  calls.ssrBrowser.length = 0;
  vi.resetModules();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.test';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
});

describe('supabase db schema', () => {
  it('exports APP_DB_SCHEMA = matchpoint', async () => {
    const { APP_DB_SCHEMA } = await import('@/lib/supabase/config');
    expect(APP_DB_SCHEMA).toBe('matchpoint');
  });

  it('service client selects schema matchpoint and keeps its auth options', async () => {
    const { getServiceClient } = await import('@/lib/supabase/service');
    getServiceClient();
    const options = calls.js[0][2] as { db?: { schema?: string }; auth?: Record<string, unknown> };
    expect(options.db?.schema).toBe('matchpoint');
    expect(options.auth).toEqual({ autoRefreshToken: false, persistSession: false });
  });

  it('server client selects schema matchpoint and keeps cookies', async () => {
    const { createClient } = await import('@/lib/supabase/server');
    await createClient();
    const options = calls.ssrServer[0][2] as { db?: { schema?: string }; cookies?: unknown };
    expect(options.db?.schema).toBe('matchpoint');
    expect(options.cookies).toBeDefined();
  });

  it('browser client selects schema matchpoint', async () => {
    const { createClient } = await import('@/lib/supabase/browser');
    createClient();
    const options = calls.ssrBrowser[0][2] as { db?: { schema?: string } };
    expect(options.db?.schema).toBe('matchpoint');
  });
});
