// ============================================================================
// MatchPoint AI — Service-role Supabase client (server only)
// src/lib/supabase/service.ts
//
// Single place where the service-role key is read. It bypasses RLS, so every
// caller MUST authorise the request first (see src/lib/auth/*).
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import { APP_DB_SCHEMA } from './config';

type ServiceClient = ReturnType<typeof createServiceClient>;

function createServiceClient(url: string, key: string) {
  return createClient(url, key, {
    db: { schema: APP_DB_SCHEMA },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

let cached: ServiceClient | null = null;

export function getServiceClient(): ServiceClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars');

  cached = createServiceClient(url, key);
  return cached;
}
