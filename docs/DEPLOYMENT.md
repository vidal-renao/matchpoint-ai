# Deployment Guide

## Vercel (Recommended)

### Steps

1. Push your code to GitHub
2. Go to [vercel.com/new](https://vercel.com/new) → Import repository
3. Framework preset: **Next.js** (auto-detected)
4. Add all environment variables (see `.env.example`)
5. Click **Deploy**

Vercel handles:
- Edge middleware (session refresh)
- Serverless functions for Server Actions
- Automatic HTTPS
- Preview deployments per PR

### Important Vercel settings

- **Node.js version**: 18.x or 20.x
- **Build command**: `npm run build` (default)
- **Output directory**: `.next` (default)

### Environment variables for Vercel

Add all variables from `.env.example` in **Settings → Environment Variables**.

Set scope to **Production + Preview + Development** for most variables.
Set `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` to **Production only** for security.

---

## Supabase Setup

### 1. Create project
- Go to [supabase.com](https://supabase.com) → New project
- Choose a region close to your users (e.g., `eu-central-1` for Europe)

### 2. Run migrations
In the Supabase SQL Editor, run each file in order:

```
sql/001_initial_schema.sql
sql/002_applications.sql
sql/003_seed_jobs_multisector.sql   # optional demo data
sql/004_indeed_jobs.sql
sql/005_agencies.sql
sql/006_fix_schema.sql
sql/007_security_hardening.sql      # Moves tables to schema matchpoint, RLS tightening, private bucket, audit_events
sql/008_stripe_billing.sql          # Stripe columns on matchpoint.agencies (after 007)
sql/009_team_invites.sql            # matchpoint.agency_invitations (after 008)
sql/010_agencies_column_grants.sql  # Column-level UPDATE on matchpoint.agencies (after 009; NOT yet applied in Supabase)
sql/011_least_privilege_grants.sql # Least-privilege grants, pinned search_path on helpers (after 010; NOT yet applied in Supabase)
sql/012_agency_members_role_check.sql # CHECK on agency_members.role (after 011; NOT yet applied in Supabase)
```

Run 007 in a **test project first**. Before running it on a database with data, check
`select count(*) from matchpoint.candidates where user_id is null;` (see `docs/qa/AUDIT-2026-12-05.md`, P-09; run it after 007, or use `public.candidates` before).

**Schema `matchpoint`.** The app queries the Postgres schema `matchpoint` (migration 007 creates it and moves the tables from `public`; it is re-runnable). The Supabase project must have `matchpoint` added under **Settings → API → Exposed schemas** before the app works; otherwise PostgREST rejects every request. Storage is unaffected by this setting.

### 3. Storage bucket
The bucket is `matchpoint-cvs` (created manually; see the comment block in `001_initial_schema.sql`). Verify it exists in **Storage → Buckets**.

Migration 007 sets it to private. Files are stored under `cvs/<user_id>/…` and read only by the server.

### 4. Admin access
Set `ADMIN_EMAILS` to the comma-separated list of administrator accounts. **If it is empty, nobody can open `/admin`** (fail-closed by design).

### 5. Auth settings
In **Authentication → URL Configuration**:
- Site URL: `https://your-domain.com`
- Redirect URLs: `https://your-domain.com/**`

### 6. Email auth
In **Authentication → Providers → Email**:
- Enable email confirmations (recommended for production)

---

## Custom Domain

In Vercel → Settings → Domains, add your domain.

Update `NEXT_PUBLIC_APP_URL` in environment variables to your production domain.

---

## Monitoring

- **Vercel Analytics** — enable in project settings (free tier available)
- **Supabase Logs** — available in the Supabase dashboard under Logs
- **Error tracking** — add [Sentry](https://sentry.io) by wrapping Server Actions in try/catch and calling `Sentry.captureException()`

---

## Scaling Considerations

### When you hit Supabase free tier limits
- Upgrade to Supabase Pro ($25/mo) for more compute and storage
- Enable connection pooling (PgBouncer) in Supabase settings

### When you hit Vercel function timeouts
- Matching analyses up to 50 jobs (4 in parallel) after the upload response. Large job counts may exceed the platform's function duration limit.
- Solution: move the engine (`src/lib/matching/engine.ts`) to a background queue (Inngest, Trigger.dev or a Supabase Edge Function). See audit item P-05.

### Multi-agency scale
- Each agency has isolated data via `agency_id` FK and RLS policies
- No additional infrastructure needed until >100 agencies
