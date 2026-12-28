# Changelog

All notable changes to MatchPoint AI are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased] — Deterministic agency selection + migration 012

- `src/lib/agency/membership.ts`: single place that picks a user's primary agency when they belong to several (owner > recruiter > viewer, then oldest membership, then agency_id). `getAgencyForUser` and the billing actions both use it, so billing acts on the agency the UI shows (and still requires the owner role). Previously `limit(1)` without ordering returned an arbitrary membership. Limit: there is no agency switcher in the UI yet.
- `sql/012_agency_members_role_check.sql`: CHECK `role in ('owner','recruiter','viewer')` on `agency_members` (NOT VALID + VALIDATE, re-runnable). NOT applied to any Supabase project yet.
- Tests: `tests/unit/agency-selection.test.ts`, `tests/db/agency-role-check.test.ts`.

## Migration 011: least-privilege grants

- `sql/011_least_privilege_grants.sql`: revokes TRUNCATE/TRIGGER/REFERENCES from `authenticated` and `anon` on all `matchpoint` tables; INSERT/UPDATE/DELETE from `authenticated` on agency_members, applications, notification_log (and INSERT/DELETE on agencies; the 010 column-level UPDATE is kept); INSERT/UPDATE/DELETE on candidates, jobs, matches from both roles. Pins `search_path = pg_catalog, pg_temp` on `current_agency_ids` / `current_owned_agency_ids`; revokes EXECUTE on `audit_events_reject_mutation` from API roles; default privileges in the schema no longer grant to API roles.
- Tests: `tests/db/rls-least-privilege.test.ts` (29 cases). NOT applied to any Supabase project yet.

---

## [Unreleased] — Migration 010: agencies column grants

- Fixes: an agency owner could UPDATE `plan`, `active_jobs_limit`, `subscription_status`, `current_period_end`, `stripe_customer_id`, `stripe_subscription_id` (plus `slug`, `owner_email`, `status`, `trial_ends_at`) from the browser, because policy `agency_owners_can_update` is row-only and `authenticated` had a table-level UPDATE grant.
- `sql/010_agencies_column_grants.sql` revokes table-level UPDATE and grants UPDATE only on `name, website, description, updated_at`. Service role (Stripe webhook, server actions) is unaffected.
- Tests: 5 previously failing UPDATE-denial cases added to `tests/db/rls-billing-invites.test.ts` plus positive and negative role cases.
- NOT applied to any Supabase project yet.

---

## [Unreleased] — Phase 1: MVP security (2026-12-05)
Spec and plan approved by the owner. Evidence: [docs/qa/PHASE-1-QA.md](docs/qa/PHASE-1-QA.md).

- Migration 007: agency RLS policies no longer recurse on `agency_members` (F-07); membership is read through `SECURITY DEFINER` helpers.
- RLS suite: 19 tests against PostgreSQL 16 (`npm run test:db`). RED against 001–006 (12 failing), GREEN with 001–007.
- Unit suite: 143 tests (schemas, matching engine, CV upload, action authorisation) using doubles. Several mutations checked to confirm the tests catch regressions.
- Tests are characterisation tests for the existing code, except the RLS suite, which was RED first.
- Not applied to any Supabase project. Not deployed. Gate 0 and Gate 1 open.

---

## [Unreleased] — Audit & MVP hardening (2026-12-05)

Audit report: [docs/qa/AUDIT-2026-12-05.md](docs/qa/AUDIT-2026-12-05.md). Authorisation rules: [docs/adr/0001-authorization-model.md](docs/adr/0001-authorization-model.md).

### Security
- Admin area is fail-closed: an empty `ADMIN_EMAILS` denies all users (was: allowed all signed-in users).
- Every server action that reads or writes candidate, application or agency data resolves the caller from the session; client-supplied ids no longer grant access.
- Removed the `?id=` fallback on `/matches` and `/profile`, and removed `getCandidateById`.
- Matching engine is no longer a callable server action; it runs via `after()` after an authorised CV upload.
- Profile updates accept only whitelisted fields (strict Zod schema).
- JSON-LD output is escaped (stored XSS via job descriptions).
- Sign-in redirect accepts same-origin paths only (open redirect).
- Search input is sanitised before it reaches a PostgREST filter.
- CV uploads are identified by magic bytes, require a session, and are limited to 5 per account per 24 h.
- Model output is validated with Zod; overall score and recommendation are computed in code.
- Candidate notifications go to the account e-mail; WhatsApp alerts no longer include candidate contact data.
- Baseline security headers (`next.config.ts`).
- `sql/007_security_hardening.sql`: RLS tightening, private CV bucket, append-only `audit_events` (not yet applied).

### Changed
- `src/middleware.ts` renamed to `src/proxy.ts` (Next.js 16 convention).
- Single service-role client (`src/lib/supabase/service.ts`) replaces eight copies.
- Agency creation rolls back when the membership insert fails.
- Privacy copy on the settings page no longer claims GDPR processing that is not implemented.
- `docs/API.md` and `docs/ARCHITECTURE.md` rewritten to match the code.

### Added
- Zod validation schemas (`src/lib/validations/`) and Vitest unit tests (`npm test`, 59 tests).

### Known gaps
- Migrations 006 and 007 not yet applied to any database.
- Next.js 16.2.1 has advisories; upgrade pending approval.
- End-to-end flow not yet run against a live Supabase project.

---

## [Unreleased] — Phase 3: Multi-Tenant Agency SaaS

### Added
- `sql/005_agencies.sql` — agency workspaces with RLS isolation
- `src/lib/actions/agency.ts` — createAgency, postJob, getAgencyCandidates
- `/[locale]/agency/` — self-serve agency portal (dashboard, post job, candidates, settings)
- Agency onboarding flow `/agency/register`

---

## [2.0.0] — 2026-03-27 — Phase 2: Job Board + Real Market Data

### Added
- Multi-sector job board with 10 sectors and real Swiss market jobs from Indeed
- `JobListRow` component — ictjobs.ch-style list view replacing card grid
- `JobsList` component — clean bordered list container
- Per-candidate AI match score badge on every job row (server-side, real-time)
- Sector tab bar (fixed at top of jobs page) — one-click sector filtering
- `sql/004_indeed_jobs.sql` — 50 real jobs: Microsoft, Apple, Anthropic, Roche, Deutsche Bank, Mandarin Oriental, ABB, Morgan Stanley, DHL, and more
- `apply_url` and `source` columns on `jobs` table (Indeed jobs link to original posting)
- `src/lib/constants/jobs.ts` — SECTORS moved out of 'use server' file (Vercel build fix)
- Recruiter Dashboard (`/admin`) with email whitelist guard (`ADMIN_EMAILS` env var)
- "Panel Jefe" button in Header (visible only for admin email)
- Agency portal foundation (database schema)

### Fixed
- Vercel build failure: `SECTORS` constant exported from `'use server'` file
- `JobApplyButton` dead-code state: `isLoggedIn` now tracked separately from `candidateId`
- `sql/002_applications.sql` PGRST204 error: `match_id` column not found

### Changed
- Landing page: sector navigation strip with live job counts, featured jobs as list
- Jobs listing page: list view, sector tabs, match score CTA for non-logged users
- Header: "Panel Jefe" link added for admin users

---

## [1.0.0] — 2026-03-20 — Phase 1: AI Matching Core

### Added
- CV upload (PDF + image) with two-phase Claude Sonnet 4.6 extraction
- 4-dimension AI matching engine: Hard Skills · Experience · Culture · Logistics
- Match scores with full reasoning, strengths, gaps, and verdict
- Applications pipeline — Kanban with stage tracking
- Email notifications via Resend at ≥90% match score
- WhatsApp recruiter alerts via Twilio at ≥90% match score
- `ready_for_hire` tag stamped on candidate at ≥90% (no extra migration)
- `notification_log` table with unique constraint (deduplication)
- Candidate profile editor with inline field editing
- AI profile enhancement from free text via Claude
- Print-to-PDF CV from MatchPoint profile
- Session-based profile and matches pages (no `?id=` required)
- Auth: Supabase cookie-based (login, signup, signout)
- Middleware: protected routes `/upload`, `/profile`, `/matches`, `/applications`, `/admin`
- i18n: Spanish (default), English, German
- SEO: `sitemap.ts`, `robots.ts`, JSON-LD JobPosting schema on job detail pages
- Employer B2B landing page with pricing tiers (€199/€599/Enterprise)
- `sql/001_initial_schema.sql` — candidates, jobs, matches tables + RLS
- `sql/002_applications.sql` — applications, notification_log tables
- `sql/003_seed_jobs.sql` — 30 seeded jobs across 10 sectors
