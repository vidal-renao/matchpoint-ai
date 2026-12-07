import { Header } from '@/components/layout/Header';
import { getJobById, getRelatedJobs } from '@/lib/actions/jobs';
import { createClient } from '@/lib/supabase/server';
import { getCandidateByUserId } from '@/lib/actions/candidates';
import { JobApplyButton } from '@/components/jobs/JobApplyButton';
import type { Locale } from '@/lib/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? 'https://matchpoint.ai';
const LOCALES = ['es', 'en', 'de', 'it'] as const;

interface Props {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, id } = await params;
  const locale = (LOCALES.includes(raw as Locale) ? raw : 'es') as Locale;
  const job = await getJobById(id);
  if (!job) return { title: 'Job not found — MatchPoint AI' };

  const title = `${job.title} at ${job.company} — MatchPoint AI`;
  const description = job.description.slice(0, 160);

  return {
    title,
    description,
    openGraph: {
      title: `${job.title} — ${job.company}`,
      description,
      type: 'website',
      url: `${BASE}/${locale}/jobs/${id}`,
    },
    alternates: {
      canonical: `${BASE}/${locale}/jobs/${id}`,
      languages: Object.fromEntries(
        LOCALES.map((l) => [l, `${BASE}/${l}/jobs/${id}`])
      ),
    },
  };
}

const REMOTE_LABELS: Record<string, string> = {
  remote: '🌐 Fully Remote',
  hybrid: '🏠 Hybrid',
  onsite: '🏢 On-site',
  flexible: '🔄 Flexible',
};

// Maps our remote_policy to schema.org employmentType
const EMPLOYMENT_TYPE: Record<string, string> = {
  remote: 'TELECOMMUTE',
  hybrid: 'FULL_TIME',
  onsite: 'FULL_TIME',
  flexible: 'FULL_TIME',
};

export default async function JobDetailPage({ params }: Props) {
  const { locale: raw, id } = await params;
  const locale = (LOCALES.includes(raw as Locale) ? raw : 'es') as Locale;

  const [job, relatedJobs] = await Promise.all([
    getJobById(id),
    // relatedJobs resolved after job, but we can't parallelize without job — OK: getJobById is fast
    getJobById(id).then((j) =>
      j ? getRelatedJobs(j.id, j.required_skills ?? [], 3) : []
    ),
  ]);

  if (!job) notFound();

  // Auth state (no redirect — public page)
  let candidateId: string | null = null;
  let isLoggedIn = false;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      isLoggedIn = true;
      const candidate = await getCandidateByUserId(user.id);
      if (candidate) candidateId = candidate.id;
    }
  } catch { /* not authenticated */ }

  const salary = job.salary_min
    ? `${job.salary_currency} ${Math.round(job.salary_min / 1000)}k${job.salary_max ? `–${Math.round(job.salary_max / 1000)}k` : '+'}`
    : null;

  const datePosted = job.created_at.split('T')[0];
  // validThrough = 60 days after posting (Google Jobs best practice)
  const validThrough = new Date(new Date(job.created_at).getTime() + 60 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  // JSON-LD: JobPosting (complete for Google Jobs)
  const jobPostingLd = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    identifier: { '@type': 'PropertyValue', name: 'MatchPoint AI', value: job.id },
    title: job.title,
    description: job.description,
    datePosted,
    validThrough,
    employmentType: EMPLOYMENT_TYPE[job.remote_policy] ?? 'FULL_TIME',
    hiringOrganization: {
      '@type': 'Organization',
      name: job.company,
      sameAs: `${BASE}/${locale}/jobs?search=${encodeURIComponent(job.company)}`,
    },
    jobLocation: job.remote_policy === 'remote'
      ? { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'ES' } }
      : job.location
      ? { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location } }
      : undefined,
    ...(job.remote_policy === 'remote' || job.remote_policy === 'hybrid'
      ? { applicantLocationRequirements: { '@type': 'Country', name: 'Spain' },
          jobLocationType: 'TELECOMMUTE' }
      : {}),
    ...(job.experience_years ? { experienceRequirements: `${job.experience_years}+ years of experience` } : {}),
    ...(job.salary_min ? {
      baseSalary: {
        '@type': 'MonetaryAmount',
        currency: job.salary_currency ?? 'EUR',
        value: {
          '@type': 'QuantitativeValue',
          minValue: job.salary_min,
          maxValue: job.salary_max ?? job.salary_min,
          unitText: 'YEAR',
        },
      },
    } : {}),
    url: `${BASE}/${locale}/jobs/${job.id}`,
  };

  // JSON-LD: BreadcrumbList
  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/${locale}` },
      { '@type': 'ListItem', position: 2, name: 'Jobs', item: `${BASE}/${locale}/jobs` },
      { '@type': 'ListItem', position: 3, name: job.title, item: `${BASE}/${locale}/jobs/${job.id}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jobPostingLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <Header locale={locale} />
      <div className="relative min-h-screen bg-base text-text font-body antialiased">
        <div className="ambient-glow" />
        <div className="max-w-[900px] mx-auto px-6 pt-24 pb-20">

          {/* Breadcrumb */}
          <nav className="flex items-center gap-2 text-xs text-text-dim mb-8" aria-label="Breadcrumb">
            <a href={`/${locale}/jobs`} className="hover:text-text-muted transition-colors">Jobs</a>
            <span aria-hidden>/</span>
            <span className="text-text-muted truncate">{job.title}</span>
          </nav>

          <div className="flex flex-col lg:flex-row gap-8 items-start">
            {/* Main content */}
            <div className="flex-1 min-w-0">
              {/* Job header */}
              <div className="glass rounded-2xl p-8 mb-6">
                <div className="flex items-start gap-5">
                  <div className="w-14 h-14 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center flex-shrink-0">
                    <span className="font-display text-xl font-semibold text-accent">
                      {job.company.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h1 className="font-display text-2xl font-normal tracking-tight mb-1">{job.title}</h1>
                    <p className="text-accent font-medium">{job.company}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mt-5">
                  {job.location && (
                    <span className="text-xs px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle text-text-muted">
                      📍 {job.location}
                    </span>
                  )}
                  <span className="text-xs px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle text-text-muted">
                    {REMOTE_LABELS[job.remote_policy] ?? job.remote_policy}
                  </span>
                  {job.experience_years && (
                    <span className="text-xs px-3 py-1.5 rounded-lg bg-surface-raised border border-border-subtle text-text-muted">
                      📅 {job.experience_years}+ years exp.
                    </span>
                  )}
                  {salary && (
                    <span className="text-xs px-3 py-1.5 rounded-lg bg-accent/8 border border-accent/15 text-accent">
                      💰 {salary}
                    </span>
                  )}
                </div>
              </div>

              {/* Description */}
              <div className="glass rounded-2xl p-8 mb-6">
                <h2 className="font-display text-lg font-normal mb-4">About the role</h2>
                <div className="text-sm text-text-muted leading-relaxed whitespace-pre-wrap">
                  {job.description}
                </div>
              </div>

              {/* Required skills */}
              {job.required_skills?.length > 0 && (
                <div className="glass rounded-2xl p-8 mb-6">
                  <h2 className="font-display text-lg font-normal mb-4">Required skills</h2>
                  <div className="flex flex-wrap gap-2">
                    {job.required_skills.map((skill) => (
                      <span key={skill} className="text-sm px-3 py-1.5 rounded-full bg-accent/8 text-accent border border-accent/15">
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Culture */}
              {job.company_culture && (
                <div className="glass rounded-2xl p-8 mb-6">
                  <h2 className="font-display text-lg font-normal mb-3">Company culture</h2>
                  <p className="text-sm text-text-muted leading-relaxed">{job.company_culture}</p>
                </div>
              )}

              {/* Related jobs */}
              {relatedJobs.length > 0 && (
                <div className="glass rounded-2xl p-6">
                  <h2 className="font-display text-base font-normal mb-4 text-text-muted">Similar roles</h2>
                  <div className="flex flex-col gap-2">
                    {relatedJobs.map((rj) => (
                      <a
                        key={rj.id}
                        href={`/${locale}/jobs/${rj.id}`}
                        className="flex items-center justify-between py-2.5 px-3 rounded-xl hover:bg-surface-raised transition-colors group"
                      >
                        <div className="min-w-0">
                          <p className="text-sm text-text group-hover:text-accent transition-colors truncate">{rj.title}</p>
                          <p className="text-xs text-text-dim truncate">{rj.company}{rj.location ? ` · ${rj.location}` : ''}</p>
                        </div>
                        <span className="text-text-dim group-hover:text-accent transition-colors ml-3 text-xs shrink-0">→</span>
                      </a>
                    ))}
                  </div>
                  <a
                    href={`/${locale}/jobs`}
                    className="block text-center text-xs text-text-dim hover:text-text-muted transition-colors mt-3 pt-3 border-t border-border-subtle"
                  >
                    Browse all jobs →
                  </a>
                </div>
              )}
            </div>

            {/* Sticky sidebar: apply */}
            <div className="lg:w-72 flex-shrink-0 lg:sticky lg:top-24">
              <div className="glass rounded-2xl p-6 flex flex-col gap-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-text-dim mb-1">AI Match Score</p>
                  <p className="text-sm text-text-muted">
                    {candidateId
                      ? 'Apply and get instantly scored against this role.'
                      : isLoggedIn
                      ? 'Upload your CV to see how well you match this role before applying.'
                      : 'Create a free account to apply. AI scores you instantly.'}
                  </p>
                </div>

                <JobApplyButton
                  jobId={job.id}
                  candidateId={candidateId}
                  locale={locale}
                  isLoggedIn={isLoggedIn}
                />

                <div className="border-t border-border-subtle pt-4 flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-text-dim">AI screening</span>
                    <span className="text-success">✓ Automated</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-text-dim">Response time</span>
                    <span className="text-text-muted">Within 48h</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-text-dim">Posted</span>
                    <span className="text-text-muted">
                      {new Date(job.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-text-dim">Valid until</span>
                    <span className="text-text-muted">
                      {new Date(validThrough).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
