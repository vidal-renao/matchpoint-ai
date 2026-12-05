// ============================================================================
// MatchPoint AI — Admin authorisation (fail-closed)
// src/lib/auth/admin.ts
//
// ADMIN_EMAILS is an allow-list. If it is empty or missing, NOBODY is admin.
// ============================================================================

import { getSessionUser, type SessionUser } from './session';

/** Parses a comma-separated allow-list into normalised, lower-cased emails. */
export function parseAdminEmails(raw: string | undefined): ReadonlySet<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0)
  );
}

/** Pure check: fail-closed when the email is missing or the list is empty. */
export function isAdminEmail(
  email: string | null | undefined,
  rawAllowList: string | undefined = process.env.ADMIN_EMAILS
): boolean {
  if (!email) return false;
  return parseAdminEmails(rawAllowList).has(email.trim().toLowerCase());
}

/** Returns the session user only when on the admin allow-list with a confirmed email. */
export async function getAdminUser(): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user) return null;
  // An unconfirmed address proves nothing: anyone could sign up with an admin's email.
  if (!user.email_confirmed_at) return null;
  return isAdminEmail(user.email) ? user : null;
}
