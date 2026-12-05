// ============================================================================
// MatchPoint AI — Service-role Supabase client (server only)
// src/lib/supabase/service.ts
//
// Single place where the service-role key is read. It bypasses RLS, so every
// caller MUST authorise the request first (see src/lib/auth/*).
// ============================================================================

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cached: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars');

  cached = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cached;
}
