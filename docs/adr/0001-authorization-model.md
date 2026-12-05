# ADR 0001 — Authorization model for server actions and data access

- **Status:** Implemented in code · SQL part pending application (see [AUDIT-2026-12-05](../qa/AUDIT-2026-12-05.md), P-01)
- **Date:** 2026-12-05
- **Scope:** matchpoint-ai

## Context

MatchPoint AI uses Supabase with the service-role key inside Server Actions. The service-role key bypasses Row Level Security, and every Server Action is a public POST endpoint. Before this decision, several actions accepted a `candidateId`, `agencyId` or `applicationId` from the client and used the service role without checking who was calling. The audit found candidate-data reads, application-stage changes and paid AI runs that any caller could trigger (see F-02 in the audit).

## Decision

1. **Identity comes from the session.** The caller is resolved with `getSessionUser()` (`supabase.auth.getUser()`, which validates the JWT). Client-supplied ids identify *data*, never the *caller*.
2. **Each action authorises its own resource.**
   - Candidate data: the action resolves the candidate of the signed-in user (`getCurrentCandidate()`).
   - Admin data: `getAdminUser()`, which is fail-closed. An empty `ADMIN_EMAILS` denies everyone.
   - Agency data: membership in `agency_members` must be verified for the supplied `agencyId`. Write roles are `owner` and `recruiter`.
   - Application stage: platform admin, or an `owner`/`recruiter` of the agency that posted the job.
3. **Internal engines are not actions.** The matching engine lives in `src/lib/matching/engine.ts`, which has no `'use server'` directive. It can only be started by an authorised flow via `after()`.
4. **Inputs are validated at the boundary with Zod.** Writable fields are whitelisted (`profileUpdateSchema` is `.strict()`). Model output is validated before persistence.
5. **Browser clients have minimal database access.** RLS (migration 007) limits `authenticated` users to their own rows and removes `anon` access to private tables. Browser clients do not write candidate, match or application rows.
6. **Sensitive operations are audited.** Writes to `audit_events` are append-only, enforced by triggers. Upload, stage change and admin list access are fail-closed: if the audit row cannot be written, the operation does not proceed.

## Consequences

- Positive: a leaked anon key no longer exposes candidate data; an authenticated candidate cannot read or change another candidate; an agency cannot read another agency's jobs or candidates.
- Positive: paid AI runs cannot be started by an unauthenticated caller, and each account is limited to 5 CV uploads per 24 h.
- Cost: each action performs an extra membership or ownership query. Acceptable at MVP scale.
- Operational: `ADMIN_EMAILS` must be set in every environment that needs an administrator. An empty value locks the admin area.
- Residual risk: the service-role key still bypasses RLS. Any future action that uses it must perform the checks above in code, and code review must verify this.

## Alternatives considered

- **Move everything to RLS with the user's own JWT.** Rejected for the MVP. The matching engine writes across candidates and jobs, and the agency model needs cross-table checks that are simpler to test in code. This can be revisited for the Phase 3 multi-tenant work.
- **Keep `?id=` fallbacks for support.** Rejected. A support role should be a separate, audited path, not a URL parameter.

## Verification

- Unit tests for admin allow-list parsing, redirect targets, file signatures and validation schemas (`tests/unit`, 59 passing).
- Production-server smoke test: protected routes redirect unauthenticated requests to login; security headers present.
- Not yet verified: row-level behaviour of RLS and the server-action authorisation checks against a live Supabase project. Required before production (AUDIT P-08).
