# Server Actions Reference

All mutations and session-bound reads use Next.js Server Actions (`'use server'`).
Every action that touches candidate, agency or application data **resolves the caller from the Supabase session** (`getSessionUser()`, `getAdminUser()`, or agency membership). No action accepts a user or candidate id as proof of identity.

See [ADR 0001 — Authorization model](adr/0001-authorization-model.md) for the rules.

---

## Candidates — `src/lib/actions/candidates.ts`

### `uploadAndExtractCv(formData: FormData): Promise<UploadCvResult>`
Requires an authenticated session. Form field: `cv` (PDF, PNG, JPEG or WebP, ≤ 10 MB).

1. Detects the real file type from magic bytes (the declared MIME type is ignored).
2. Enforces the daily quota: **5 uploads per account per 24 h** (counted in `audit_events`).
3. Stores the file at `matchpoint-cvs/cvs/<user_id>/<timestamp>_<name>`.
4. Extracts name, e-mail, phone and top-3 skills with Claude (schema-validated, one retry).
5. Writes an audit event `cv.uploaded` (fail-closed).
6. Schedules the matching run with `after()`. The browser never triggers matching.

```ts
const result = await uploadAndExtractCv(formData);
// result.success      — boolean
// result.candidateId  — string | undefined
// result.extraction   — { full_name, email, phone, top_skills, raw_confidence } | undefined
// result.error        — generic, user-safe message | undefined
```

### `getCurrentCandidate(): Promise<Candidate | null>`
The signed-in user's most recent non-deleted candidate profile.

---

## Matching — `src/lib/actions/matching.ts`

### `getMatchesForCurrentCandidate(): Promise<GetMatchesResult>`
Matches of the signed-in candidate, joined with job data, best score first.

> The engine (`runMatchingForCandidate`, `src/lib/matching/engine.ts`) is **not** a Server Action and cannot be called from the browser.

Engine behaviour (server-side, started by the upload flow):
- Analyses up to 50 active jobs with bounded concurrency (4).
- Overall score = `0.40·hard_skills + 0.30·experience + 0.15·culture + 0.15·logistics`, computed in code, not taken from the model.
- Recommendation from thresholds: ≥80 `strong_match`, ≥65 `good_match`, ≥45 `partial_match`, else `poor_match`.
- Score ≥ 90: candidate e-mail to the **account** address (not the CV-extracted one), admin WhatsApp alert without candidate contact details, `ready_for_hire` tag. Deduplicated by `notification_log`.

---

## Jobs — `src/lib/actions/jobs.ts` (public, active jobs only)

### `listJobs(opts: ListJobsOptions): Promise<ListJobsResult>`
```ts
interface ListJobsOptions {
  sector?: string;   // must be a SECTORS key, otherwise ignored
  search?: string;   // sanitised: max 80 chars, letters/digits/space/.@+- only
  remote?: string;   // 'onsite' | 'hybrid' | 'remote' | 'flexible' | 'all'
  limit?: number;    // default 24, max 50
  offset?: number;
}
```

### `getFeaturedJobs(limit?: number)`
### `getJobById(id: string)` — returns `null` for non-UUID or inactive jobs.
### `getJobCountBySector()` — `Record<sectorKey, count>`.

---

## Applications — `src/lib/actions/applications.ts`

### `applyToJob(jobId: string, matchId?: string): Promise<ApplyResult>`
Applies as the **signed-in candidate**. Verifies that the job is active and, if given, that `matchId` belongs to the caller. Idempotent.

### `getApplicationsForUser(): Promise<GetApplicationsResult>`
Applications of the signed-in candidate, with job data.

### `updateApplicationStage(applicationId: string, stage: ApplicationStage, notes?: string)`
Allowed for: platform admins (`ADMIN_EMAILS`) and `owner`/`recruiter` members of the agency that posted the job. Writes an `application.stage_changed` audit event first; if the audit write fails, nothing is updated.

```ts
type ApplicationStage =
  | 'applied' | 'shortlisted' | 'filter_passed'
  | 'interview_passed' | 'offer_sent' | 'hired' | 'rejected';
```

---

## Admin — `src/lib/actions/admin.ts`

Both actions require an admin session. An empty `ADMIN_EMAILS` denies everyone.

### `getEliteCandidates(opts?: { jobId?: string; minScore?: number })`
Matches ≥ `minScore` (default 90, clamped 0–100), max 100 rows, with candidate, job and application. Writes an `admin.elite_list_viewed` audit event.

### `listJobsForAdmin()`
Active jobs as `{ id, title, company }[]`.

---

## Profile — `src/lib/actions/profile.ts`

### `updateCandidateProfile(input: ProfileUpdateInput)`
Strict whitelist (`profileUpdateSchema`): `full_name`, `email`, `phone`, `location`, `skills`, `years_of_experience`, `seniority_level`, `cv_structured`. Any other key (for example `user_id`, `tags`, `processing_status`) is rejected.

### `enhanceProfileWithAI(freeText: string)`
Up to 3 000 characters. Claude returns `cv_structured` (experience, education, languages, certifications, summary), validated before it is saved to the signed-in candidate. Unknown keys are stripped.

---

## Auth — `src/lib/actions/auth.ts`

| Action | Input validation | Notes |
|---|---|---|
| `signIn(formData)` | e-mail + password schema | `next` must be a same-origin path (`safeRedirectPath`); otherwise `/{locale}/matches`. |
| `signUp(formData)` | e-mail + password 8–72 chars | Redirects to `/{locale}/upload`. |
| `signOut(locale)` | — | Redirects to login. |

---

## Agency — `src/lib/actions/agency.ts`

Every read and write verifies membership in `agency_members` for the agency id supplied.

| Action | Required role |
|---|---|
| `getAgencyForUser()` | any signed-in user (own agency only) |
| `createAgency(formData)` | any signed-in user; becomes `owner`. Rolled back if membership insert fails. |
| `postJobForAgency(agencyId, payload)` | `owner`, `recruiter`. Payload validated by `postJobSchema`. |
| `getAgencyJobs(agencyId)` | any member |
| `getAgencyCandidates(agencyId, opts?)` | any member; matches ≥ `minScore` (default 75) |
| `getAgencyStats(agencyId)` | any member |
| `requireAgency(locale)` | redirects to `/{locale}/agency/register` when the user has no agency |

> Candidate contact details are returned to agency members for matched candidates. Before production use, confirm the legal basis and consent flow (see the audit report, pending item P-03).
