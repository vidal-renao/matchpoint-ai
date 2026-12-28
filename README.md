<div align="center">

# MatchPoint AI

### AI-Assisted Recruitment Prototype

**Explore CV extraction, explainable match scores and recruitment workflow design.**

[![Next.js](https://img.shields.io/badge/Next.js_16-black?logo=next.js)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Claude AI](https://img.shields.io/badge/Claude_Sonnet_4.6-D97706?logo=anthropic&logoColor=white)](https://anthropic.com)
[![Stripe](https://img.shields.io/badge/Stripe-635BFF?logo=stripe&logoColor=white)](https://stripe.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Vercel](https://img.shields.io/badge/Deployed_on_Vercel-black?logo=vercel)](https://vercel.com)

[Documentation](docs/) · [Report a Bug](https://github.com/vidal-renao/matchpoint-ai/issues) · [Request a Feature](https://github.com/vidal-renao/matchpoint-ai/issues)

</div>

---

## What is MatchPoint AI?

MatchPoint AI is a recruitment portfolio prototype exploring CV extraction, job matching and application tracking.

**Status:** development prototype. The roadmap below distinguishes completed work from planned integrations. Billing and agency features have not been validated end to end against a live Stripe account. No current public demo is linked.

Match scores are model-generated workflow signals, not validated probabilities of hiring success or candidate suitability. Recruitment decisions require human assessment. Integration behavior depends on configured providers and the deployed environment.

```
CV upload → Structured profile → Job match explanation → Human review
```

---

## Key Features

### For Candidates
- **CV upload** — PDF or image; Claude extracts full structured profile (processing time depends on the provider and input)
- **AI match scores** — see your personal match % next to every job listing, live
- **4-dimension scoring** — Hard Skills · Experience · Culture Fit · Logistics (location, salary, remote)
- **Applications pipeline** — Kanban view of every application's status
- **Profile editor** — edit skills, experience, or let AI enhance your profile from free text
- **Print-to-PDF** — generate a clean CV from your MatchPoint profile in one click
- **Automatic notifications** — email when you hit ≥90% on any role

### For Recruiters / Agencies
- **Recruiter Dashboard** — review candidates above the configured score threshold
- **Job filter** — select any open position and see its ranked candidate list instantly
- **WhatsApp deep link** — contact a candidate directly from the dashboard with a pre-filled message
- **Ready to Sign** — update application stage to `offer_sent` in one click
- **AI verdict + score breakdown** — Hard Skills, Experience, Culture, Logistics bars per candidate
- **Agency workspaces** — each agency sees only its own jobs and candidates (membership checks in server actions plus RLS)
- **Self-serve job posting** — post, edit and archive jobs without engineering, within plan limits
- **Team invitations** — owners invite recruiters and viewers by email; invitations are bound to the invited address
- **Agency analytics** — KPIs, score distribution, pipeline funnel and top jobs
- **White-label portal** — public `/portal/[slug]` page per agency
- **Stripe billing** — Starter €199/mo · Growth €599/mo · Enterprise custom (Checkout, Billing Portal, webhooks)

### Platform
- **Multi-sector job board** — Technology, Finance, Healthcare, Engineering, Legal, Marketing, Construction, Education, Hospitality, Logistics
- **Job data examples** — Swiss market job records; ongoing live Indeed synchronization remains on the roadmap
- **i18n** — Spanish · English · German · Italian
- **SEO-ready** — JSON-LD JobPosting schema, sitemap, robots.txt
- **JobPosting structured data** — included on job detail pages; search inclusion is not guaranteed

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 App Router (Server Components + Server Actions) |
| **AI Engine** | Anthropic Claude Sonnet 4.6 |
| **Database** | Supabase (PostgreSQL + Row Level Security) |
| **Auth** | Supabase Auth (cookie-based via `@supabase/ssr`) |
| **Storage** | Supabase Storage (CV files) |
| **Payments** | Stripe (Checkout + Billing Portal + Webhooks) |
| **Email** | Resend SDK |
| **WhatsApp** | Twilio REST API |
| **Styling** | Tailwind CSS v4 (custom design tokens) |
| **Animations** | Framer Motion v12 |
| **Deployment** | Vercel (Edge + Serverless) |
| **Language** | TypeScript (strict) |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Next.js 16                           │
│                                                             │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │  Candidate  │  │  Job Board   │  │  Agency Portal   │  │
│  │  Portal     │  │  /jobs       │  │  /agency/*       │  │
│  │  /upload    │  │  /jobs/[id]  │  │  /portal/[slug]  │  │
│  │  /profile   │  │  /employer   │  │  (white-label)   │  │
│  │  /matches   │  │              │  │                  │  │
│  │  /apps      │  │              │  │                  │  │
│  └──────┬──────┘  └──────┬───────┘  └────────┬─────────┘  │
│         └────────────────┴───────────────────┘             │
│                          │                                  │
│              Server Actions ('use server')                  │
│    candidates · matching · jobs · applications · agency    │
│    billing (Stripe checkout + webhooks)                    │
└──────────────────────────┬──────────────────────────────────┘
                           │
     ┌─────────────────────┼──────────────────────┐
     │                     │                      │
┌────▼─────┐    ┌──────────▼─────┐   ┌────────────▼───┐
│ Supabase │    │   Anthropic    │   │ Stripe + Twilio │
│ Postgres │    │  Claude API    │   │ + Resend        │
│ + Auth   │    │  (matching +   │   │ (payments +     │
│ + Storage│    │   extraction)  │   │  alerts)        │
└──────────┘    └────────────────┘   └────────────────┘
```

---

## Getting Started

### Prerequisites

- Node.js ≥ 20.9 (required by Next.js 16)
- A [Supabase](https://supabase.com) project (free tier works)
- An [Anthropic](https://console.anthropic.com) API key
- A [Stripe](https://stripe.com) account (test mode for development)
- (Optional) [Resend](https://resend.com) for email notifications
- (Optional) [Twilio](https://twilio.com) for WhatsApp alerts

### 1. Clone and install

```bash
git clone https://github.com/vidal-renao/matchpoint-ai.git
cd matchpoint-ai
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Anthropic Claude
ANTHROPIC_API_KEY=sk-ant-...

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_DEFAULT_LOCALE=es

# Stripe
STRIPE_SECRET_KEY=sk_test_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_STARTER_PRICE_ID=price_...
STRIPE_GROWTH_PRICE_ID=price_...

# Email (optional)
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=noreply@yourdomain.com

# WhatsApp (optional)
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
ADMIN_PHONE_NUMBER=+34600000000

# Admin portal guard (comma-separated emails)
ADMIN_EMAILS=admin@yourdomain.com
NEXT_PUBLIC_ADMIN_EMAILS=admin@yourdomain.com
```

> `ADMIN_EMAILS` is fail-closed: if it is empty, nobody can open `/admin`.

### 3. Database setup

Run the migrations in order in the Supabase SQL Editor:

```bash
sql/001_initial_schema.sql       # Core tables, RLS policies, storage bucket
sql/002_applications.sql         # Applications pipeline + notification_log
sql/004_indeed_jobs.sql          # Real Swiss market jobs + apply_url column
sql/005_agencies.sql             # Multi-tenant agency workspaces
sql/006_fix_schema.sql           # Schema fixes (match_id, salary_period)
sql/007_security_hardening.sql   # Moves tables to schema matchpoint, RLS tightening, private CV bucket, audit_events
sql/008_stripe_billing.sql       # Stripe customer + subscription columns on agencies
sql/009_team_invites.sql         # Agency team invitations (agency_invitations)
sql/010_agencies_column_grants.sql # Restrict UPDATE on agencies to profile columns (NOT yet applied in Supabase)
sql/011_least_privilege_grants.sql # Least-privilege grants + helper search_path (NOT yet applied in Supabase)
sql/012_agency_members_role_check.sql # CHECK on agency_members.role (NOT yet applied in Supabase)

# Optional demo data: sql/003_seed_jobs_multisector.sql
```

> The app uses the Postgres schema `matchpoint` (all clients pass `db.schema = 'matchpoint'`, see `src/lib/supabase/config.ts`). Migration 007 creates it and moves the tables out of `public`. Before the app works, add `matchpoint` under **Settings → API → Exposed schemas** in the Supabase dashboard. Migrations 008 to 012 are written against `matchpoint.*` and must run after 007.
>
> `sql/schema.sql` is a legacy pre-hardening snapshot that creates tables in `public`. Do not use it on a project that already runs 007.

### 4. Create Stripe products

In [Stripe Dashboard → Products](https://dashboard.stripe.com/products), create two recurring prices:

| Product | Price | Billing | Copy the `price_...` ID into |
|---|---|---|---|
| **MatchPoint Starter** | €199 / month | Recurring | `STRIPE_STARTER_PRICE_ID` |
| **MatchPoint Growth** | €599 / month | Recurring | `STRIPE_GROWTH_PRICE_ID` |

### 5. Configure Stripe webhook (local dev)

```bash
npm install -g stripe     # or: brew install stripe/stripe-cli/stripe
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
# Copy the whsec_... secret shown → paste into STRIPE_WEBHOOK_SECRET
```

**Production webhook** (Vercel): add `https://yourdomain.com/api/webhooks/stripe` in
[Stripe Dashboard → Webhooks](https://dashboard.stripe.com/webhooks). Enable events:
`checkout.session.completed`, `customer.subscription.updated`,
`customer.subscription.deleted`, `invoice.payment_failed`.

### 6. Run locally

```bash
npm run dev
# → http://localhost:3000/es
```

---

## Deploy to Vercel

```bash
npm i -g vercel
vercel                   # follow the prompts; framework auto-detected
```

Then add all variables from `.env.example` in
[Vercel Dashboard → Settings → Environment Variables](https://vercel.com/dashboard).

Change `NEXT_PUBLIC_APP_URL` to your production URL (e.g. `https://matchpoint.ai`).

### Quick checklist before going live

- [ ] SQL migrations 001, 002, 004–012 applied in Supabase (in order; 007 moves tables to schema `matchpoint`)
- [ ] `matchpoint` listed under Settings → API → Exposed schemas
- [ ] Supabase Auth → Email enabled + "Confirm email" configured
- [ ] Supabase Storage bucket `cv-uploads` exists (created by migration 001)
- [ ] Stripe products created, price IDs in env vars
- [ ] Stripe production webhook pointing to `https://yourdomain.com/api/webhooks/stripe`
- [ ] `NEXT_PUBLIC_APP_URL` set to the real domain
- [ ] `ADMIN_EMAILS` set to your admin email(s)
- [ ] `ANTHROPIC_API_KEY` valid and has balance
- [ ] (Optional) Resend domain verified for email sending
- [ ] (Optional) Twilio WhatsApp sandbox / production number configured

---

## Project Structure

```
matchpoint-ai/
├── src/
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── page.tsx              # Landing — job board home
│   │   │   ├── (auth)/               # Login · Signup
│   │   │   ├── (candidate)/          # Upload · Profile · Matches · Applications
│   │   │   ├── jobs/                 # Job listing + [id] detail page
│   │   │   ├── employer/             # B2B landing with pricing
│   │   │   ├── agency/               # Agency portal (multi-tenant)
│   │   │   │   ├── page.tsx          # Dashboard
│   │   │   │   ├── register/         # Onboarding
│   │   │   │   ├── settings/         # Agency profile editor
│   │   │   │   ├── billing/          # Stripe checkout + plan management
│   │   │   │   └── jobs/
│   │   │   │       ├── new/          # Post job form
│   │   │   │       └── [id]/edit/    # Edit + archive job
│   │   │   ├── portal/[slug]/        # White-label candidate portal
│   │   │   └── admin/                # Recruiter dashboard (email-gated)
│   │   ├── api/
│   │   │   └── webhooks/stripe/      # Stripe webhook handler
│   │   ├── robots.ts
│   │   └── sitemap.ts
│   ├── components/
│   │   ├── layout/Header.tsx
│   │   ├── candidates/               # CvUploadForm, MatchCard, ProfileEditor...
│   │   ├── jobs/                     # JobListRow, JobsList, JobFilters...
│   │   ├── admin/                    # AdminDashboard
│   │   └── agency/                   # Agency portal components
│   │       ├── AgencyDashboard.tsx
│   │       ├── AgencyRegisterForm.tsx
│   │       ├── AgencyPostJobForm.tsx
│   │       ├── AgencyJobEditForm.tsx
│   │       ├── AgencySettingsForm.tsx
│   │       ├── AgencyBilling.tsx
│   │       └── AgencyPortal.tsx      # White-label portal
│   ├── lib/
│   │   ├── actions/
│   │   │   ├── candidates.ts         # CV upload + extraction pipeline
│   │   │   ├── matching.ts           # Claude scoring engine
│   │   │   ├── jobs.ts               # Job listing queries
│   │   │   ├── applications.ts       # Pipeline actions
│   │   │   ├── admin.ts              # Elite candidate queries
│   │   │   ├── profile.ts            # Profile edit + AI enhance
│   │   │   ├── agency.ts             # Multi-tenant agency actions (workspace, jobs, team, portal)
│   │   │   ├── billing.ts            # Stripe checkout + portal
│   │   │   └── analytics.ts          # Agency analytics
│   │   ├── stripe.ts                 # Stripe client + plan definitions
│   │   ├── auth/ · matching/ · ai/ · audit/ · validations/ · security/
│   │   ├── constants/jobs.ts         # SECTORS (plain module, no 'use server')
│   │   ├── email/resend.ts           # Resend email service
│   │   ├── notifications/whatsapp.ts # Twilio WhatsApp service
│   │   └── supabase/                 # Browser + Server clients
│   └── types/database.ts
├── sql/                              # Ordered migration files (001–012)
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DEPLOYMENT.md
│   └── API.md
├── .env.example
├── CHANGELOG.md
└── CONTRIBUTING.md
```

---

## Roadmap

### ✅ Phase 1 — AI Matching Core
- [x] CV upload + Claude Sonnet 4.6 extraction (PDF + image)
- [x] 4-dimension AI scoring engine with reasoning
- [x] Match scores visible on every job listing (per-candidate, real-time)
- [x] Applications Kanban pipeline
- [x] Email notifications via Resend at ≥90% match
- [x] WhatsApp recruiter alerts via Twilio at ≥90% match
- [x] Recruiter dashboard — elite candidates only, no noise
- [x] "Ready to Sign" one-click workflow
- [x] Candidate profile editor + AI text enhancement
- [x] Print-to-PDF CV generation

### ✅ Phase 2 — Job Board
- [x] Multi-sector job board (10 sectors, 50+ real Swiss market jobs)
- [x] Per-candidate AI match score on job listing rows
- [x] Sector tab navigation
- [x] SEO: JSON-LD JobPosting, sitemap.ts, robots.ts
- [x] Google Jobs structured data on every detail page
- [x] i18n — Spanish · English · German · Italian
- [x] Employer B2B landing page with competitive pricing
- [x] Admin portal with email whitelist guard

### ✅ Phase 3 — Multi-Tenant Agency SaaS
- [x] Agency database schema + RLS isolation
- [x] Agency onboarding + workspace creation (`/agency/register`)
- [x] Self-serve job posting portal (`/agency/jobs/new`)
- [x] Job edit & archive (`/agency/jobs/[id]/edit`)
- [x] Agency dashboard with candidate pipeline view
- [x] Agency settings page (`/agency/settings`)
- [x] White-label candidate portal (`/portal/[slug]`)
- [x] Stripe billing — Checkout + Billing Portal + Webhooks
- [x] Team member invitations (recruiter + viewer roles)
- [x] Analytics dashboard per agency

### 📋 Phase 4 — Scale & Integrations
- [ ] Indeed Publisher API — live job sync
- [ ] ATS webhooks (Greenhouse, Lever, Teamtailor)
- [ ] Video interview scheduling
- [ ] Mobile app (React Native)

---

## Scope & data handling

Security review and open items: [docs/qa/AUDIT-2026-12-05.md](docs/qa/AUDIT-2026-12-05.md). Authorisation model: [docs/adr/0001-authorization-model.md](docs/adr/0001-authorization-model.md).


This prototype explores candidate-visible match explanations and recruiter workflows. No competitor comparison, measured workload reduction or legal compliance certification is claimed.

The project documents access-control and deletion-related mechanisms. Soft deletion alone is not evidence of complete data erasure. Review provider configuration, retention and operational controls before using real candidate data.

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). All PRs must pass:

```bash
npx tsc --noEmit   # TypeScript — zero errors
npm test           # Unit tests (Vitest)
npm run build      # Next.js build — must succeed
```

---

## License

No standalone LICENSE file is currently included. Contact the author for licensing information.

---

## Author

**Vidal Reñao Lopelo** — IT Systems Administrator & Full-Stack Developer.

[Portfolio](https://vidal-pro-portfolio.vercel.app/en) · [LinkedIn](https://www.linkedin.com/in/vidalrenao/)

Built end-to-end with [Claude Code](https://claude.ai/code) — Anthropic's AI software engineering CLI.

---

<div align="center">

*MatchPoint AI — Recruitment workflow exploration with human review.*

**⭐ Star this repo** if it was useful · **🐛 [Report issues](https://github.com/vidal-renao/matchpoint-ai/issues)**

</div>
