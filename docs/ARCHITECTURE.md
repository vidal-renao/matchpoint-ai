# MatchPoint AI — Architecture

## Overview

MatchPoint AI is built on **Next.js 16 App Router** with three layers:

- **Server Components** read data for a page.
- **Server Actions** (`'use server'`) perform mutations and session-bound reads.
- **Client Components** handle interaction only and never hold secrets.

All AI calls run server-side. The browser never sees the Anthropic key, the Supabase service-role key or another candidate's data.

---

## System context

```mermaid
flowchart LR
  subgraph Browser
    UI[Client Components]
  end
  subgraph Next[Next.js 16 on Vercel]
    PX[proxy.ts<br/>session refresh + route gate]
    SC[Server Components]
    SA[Server Actions<br/>authz per call]
    EN[Matching engine<br/>after&#40;&#41; background]
  end
  DB[(Supabase Postgres<br/>RLS + audit_events)]
  ST[(Supabase Storage<br/>private bucket)]
  AI[Claude API<br/>Sonnet 4.6]
  MAIL[Resend e-mail]
  WA[Twilio WhatsApp<br/>admin alert]

  UI --> PX --> SC
  UI --> SA
  SA --> DB
  SA --> ST
  SA --> AI
  SA -. after() .-> EN
  EN --> DB
  EN --> AI
  EN --> MAIL
  EN --> WA
```

---

## Data flows

### 1. CV upload and extraction

```mermaid
sequenceDiagram
  participant C as Candidate browser
  participant A as uploadAndExtractCv()
  participant S as Storage (private)
  participant D as Postgres
  participant L as Claude
  participant E as Matching engine
  C->>A: FormData(cv)
  A->>A: session required · size ≤ 10 MB · magic-byte check · 5 uploads / 24 h
  A->>S: put cvs/<user_id>/<ts>_<name>
  A->>D: insert candidate (user_id = caller, status extracting)
  A->>L: extraction (schema-validated, 1 retry)
  A->>D: update profile fields, status review_needed
  A->>D: audit_events cv.uploaded (fail-closed)
  A-->>C: { success, extraction }
  A-->>E: after(): runMatchingForCandidate
```

The browser does **not** start matching. Matching runs on the server after the response is sent.

### 2. Matching engine

```
runMatchingForCandidate(candidateId)          src/lib/matching/engine.ts
  ├─ load candidate (service role) and ≤ 50 active jobs
  ├─ for each job, bounded concurrency = 4:
  │    Claude → matchAnalysisSchema (Zod) → computeOverallScore → recommendationFor
  │    upsert matches (candidate_id, job_id)
  ├─ for overall ≥ 90 (sequential):
  │    notification_log insert (unique) → e-mail to ACCOUNT address
  │                                    → WhatsApp admin alert (no contact data)
  │                                    → tag candidate 'ready_for_hire'
  ├─ audit_events matching.completed (logged, not fatal)
  └─ candidate.processing_status = ready | failed
```

Scoring weights and thresholds are defined once in `src/lib/matching/scoring.ts`.

### 3. Job board with live match scores

```
/[locale]/jobs (Server Component)
  ├─ listJobs(filters)            — public, active jobs, validated filters
  └─ getCurrentCandidate()        — session only → matches → matchMap{jobId: score}
```

### 4. Agency workspace

```
/[locale]/agency (Server Component)
  requireAgency(locale)           — session → agency_members → agency or redirect
  getAgencyJobs(agencyId)         — membership check inside the action
  getAgencyCandidates(agencyId)   — membership check inside the action
```

---

## Module layout

```
src/
├── proxy.ts                      session refresh + protected-route redirect
├── app/[locale]/…                pages (Server Components)
├── components/…                  client components (no secrets)
├── lib/
│   ├── actions/                  'use server' — only async exports
│   │   ├── admin.ts  agency.ts  applications.ts  auth.ts
│   │   ├── candidates.ts  jobs.ts  matching.ts  profile.ts
│   ├── auth/                     session.ts (getSessionUser) · admin.ts (fail-closed allow-list)
│   ├── supabase/                 server.ts (cookie client) · browser.ts · service.ts (service role)
│   ├── ai/claude.ts              Claude client · JSON extraction · schema guard
│   ├── matching/                 scoring.ts (pure) · engine.ts (server-only, not an action)
│   ├── audit/events.ts           append-only audit writer
│   ├── validations/              Zod schemas — single source of truth for inputs
│   ├── security/                 redirect.ts · json-ld.ts · file-signature.ts
│   ├── constants/jobs.ts         plain module (sectors, salary periods)
│   └── concurrency.ts            bounded parallel map
└── types/database.ts             row and domain types
sql/                              ordered migrations (001 → 007)
tests/unit/                       Vitest unit tests for pure logic
```

---

## Database

```
candidates         CV data, extracted profile, tags, processing status
jobs               postings (internal, Indeed-sourced, agency-posted)
matches            AI scores per candidate × job (unique pair)
applications       candidate applications with pipeline stage
notification_log   dedup log for high-score alerts (unique)
agencies           agency workspaces
agency_members     user ↔ agency with role owner | recruiter | viewer
audit_events       append-only audit trail (007)
```

### Row Level Security (after migration 007)

| Table | Browser (`authenticated`) | Anonymous | Writes |
|---|---|---|---|
| `candidates` | own rows (`auth.uid() = user_id`) | none | service role |
| `matches` | rows of own candidate | none | service role |
| `applications` | rows of own candidate | none | service role |
| `jobs` | active, not deleted | none (via server) | service role |
| `agencies` | member read · owner update (checked) | none | service role |
| `agency_members` | member read | none | service role |
| `audit_events` | none | none | service role; UPDATE/DELETE/TRUNCATE rejected by trigger |
| `notification_log` | none | none | service role |

The service-role key bypasses RLS. Every server action that uses it authorises the caller first; RLS is the second line of defence for browser clients.

---

## Module boundaries

- `'use server'` files export **only async functions** and types. Constants live in plain modules.
- `src/lib/matching/engine.ts` is deliberately **not** a Server Action, so a client cannot start matching for an arbitrary candidate.
- `src/lib/actions/candidates.ts` exports `getCurrentCandidate()`, which is session-scoped. There is no `getCandidateById`.
- Client components import actions; actions never import client components.

---

## Key decisions

| Decision | Reason | Reference |
|---|---|---|
| Identity from session, never from client input | Prevents IDOR on candidates, applications, agencies | [ADR 0001](adr/0001-authorization-model.md) |
| Overall score computed in code | Documented weights are what is stored; the model cannot inflate a score | `scoring.ts` |
| Model output validated with Zod, one retry | Untrusted output must not reach the database unchecked | `lib/ai/claude.ts` |
| Matching via `after()` | Browser cannot trigger paid work; response is not blocked | `actions/candidates.ts` |
| Account e-mail for candidate notifications | CV-extracted addresses are not verified | `matching/engine.ts` |
| Audit writes fail-closed for upload, stage change and admin reads | Traceability for personal data access (nDSG) | `audit/events.ts` |
| Sector key stored as `required_skills[0]` | Avoids a migration; PostgREST `contains` filter works | `actions/jobs.ts` |

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Public anon key (browser + proxy) |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Service role — server only, never prefixed `NEXT_PUBLIC_` |
| `ANTHROPIC_API_KEY` | ✅ | Claude API key — server only |
| `NEXT_PUBLIC_APP_URL` | ✅ | Base URL |
| `ADMIN_EMAILS` | ✅ for admin | Comma-separated allow-list. **Empty = no admins (fail-closed).** |
| `NEXT_PUBLIC_ADMIN_EMAILS` | Optional | Only controls the Header button; the server guard is `ADMIN_EMAILS` |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Optional | Candidate notification e-mail |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `ADMIN_PHONE_NUMBER` | Optional | Admin WhatsApp alert |
