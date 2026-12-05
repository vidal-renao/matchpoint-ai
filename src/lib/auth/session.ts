// ============================================================================
// MatchPoint AI — Session resolution (server only)
// src/lib/auth/session.ts
//
// Identity is ALWAYS derived from the Supabase session cookie. Never accept a
// user or candidate id from the client as proof of identity.
// ============================================================================

import { createClient } from '@/lib/supabase/server';

export interface SessionUser {
  id: string;
  email: string | null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const supabase = await createClient();
    // getUser() validates the JWT with Supabase Auth (getSession() does not).
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;
    return { id: user.id, email: user.email ?? null };
  } catch {
    return null;
  }
}
