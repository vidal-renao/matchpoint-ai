import type { PublicAgency } from '@/lib/actions/agency';
import type { Job } from '@/types/database';

interface Props {
  agency: PublicAgency;
  jobs: Job[];
  locale: string;
}

function formatSalary(job: Job): string {
  if (!job.salary_min && !job.salary_max) return '';
  const currency = job.salary_currency ?? 'EUR';
  const period = job.salary_period === 'monthly' ? '/mo' : '/yr';
  const fmt = (n: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(n);
  if (job.salary_min && job.salary_max) return `${currency} ${fmt(job.salary_min)}–${fmt(job.salary_max)}${period}`;
  if (job.salary_min) return `${currency} ${fmt(job.salary_min)}+${period}`;
  return `Up to ${currency} ${fmt(job.salary_max!)}${period}`;
}

const REMOTE_BADGE: Record<string, string> = {
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
  flexible: 'Flexible',
};

export function AgencyPortal({ agency, jobs, locale }: Props) {
  return (
    <div className="min-h-screen bg-base text-text font-body antialiased">

      {/* Header / Hero */}
      <header className="border-b border-border-subtle bg-surface/50">
        <div className="max-w-[860px] mx-auto px-6 py-12">
          {agency.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={agency.logo_url} alt={agency.name} className="h-10 mb-6 object-contain" />
          )}
          <h1 className="font-display text-3xl sm:text-4xl font-normal tracking-tight mb-2">
            {agency.name}
          </h1>
          {agency.description && (
            <p className="text-text-muted text-base leading-relaxed max-w-[560px]">{agency.description}</p>
          )}
          {agency.website && (
            <a
              href={agency.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block mt-4 text-xs text-accent hover:text-accent-hover transition-colors"
            >
              {agency.website.replace(/^https?:\/\//, '')} ↗
            </a>
          )}
        </div>
      </header>

      {/* Jobs list */}
      <main className="max-w-[860px] mx-auto px-6 py-12">
        <div className="flex items-baseline justify-between mb-6">
          <h2 className="text-lg font-medium text-text">
            Open Positions
            <span className="ml-2.5 text-sm text-text-dim font-normal">{jobs.length}</span>
          </h2>
        </div>

        {jobs.length === 0 ? (
          <div className="text-center py-20 text-text-dim">
            <p className="text-lg mb-2">No open positions right now.</p>
            <p className="text-sm">Check back soon for new opportunities.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <a
                key={job.id}
                href={`/${locale}/jobs/${job.id}`}
                className="block glass rounded-2xl px-6 py-5 hover:border-accent/20 transition-all group"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-text group-hover:text-accent transition-colors truncate">
                      {job.title}
                    </h3>
                    <p className="text-sm text-text-muted mt-0.5">{job.company}</p>
                  </div>
                  <span className="shrink-0 text-accent group-hover:translate-x-0.5 transition-transform">→</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-3">
                  {job.location && (
                    <span className="text-xs text-text-dim">{job.location}</span>
                  )}
                  {job.location && job.remote_policy && (
                    <span className="text-text-dim text-xs">·</span>
                  )}
                  <span className="text-xs px-2 py-0.5 rounded-full border border-border-subtle text-text-dim">
                    {REMOTE_BADGE[job.remote_policy] ?? job.remote_policy}
                  </span>
                  {formatSalary(job) && (
                    <span className="text-xs text-text-muted">{formatSalary(job)}</span>
                  )}
                  {job.required_skills.slice(1, 4).map((s) => (
                    <span key={s} className="text-xs px-2 py-0.5 rounded-full bg-surface border border-border-subtle text-text-dim">
                      {s}
                    </span>
                  ))}
                </div>
              </a>
            ))}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-border-subtle mt-12">
        <div className="max-w-[860px] mx-auto px-6 py-6 flex items-center justify-between">
          <p className="text-xs text-text-dim">© {new Date().getFullYear()} {agency.name}</p>
          <a
            href="/"
            className="text-xs text-text-dim hover:text-text-muted transition-colors"
          >
            Powered by MatchPoint AI · Vidal Ecosystem
          </a>
        </div>
      </footer>
    </div>
  );
}
