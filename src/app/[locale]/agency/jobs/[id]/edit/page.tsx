import { notFound } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { requireAgency, getAgencyJobs } from '@/lib/actions/agency';
import { AgencyJobEditForm } from '@/components/agency/AgencyJobEditForm';
import type { Locale } from '@/lib/i18n';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Edit Job — MatchPoint AI',
  robots: { index: false, follow: false },
};

interface Props {
  params: Promise<{ locale: string; id: string }>;
}

export default async function EditJobPage({ params }: Props) {
  const { locale: raw, id } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const agency = await requireAgency(locale);
  const jobs = await getAgencyJobs(agency.id);
  const job = jobs.find((j) => j.id === id);
  if (!job) notFound();

  return (
    <>
      <Header locale={locale} section="agency" />
      <div className="relative min-h-screen bg-base text-text font-body antialiased">
        <div className="ambient-glow" />
        <div className="max-w-[720px] mx-auto px-6 pt-28 pb-20">
          <div className="mb-8">
            <a href={`/${locale}/agency`} className="text-xs text-text-dim hover:text-text-muted transition-colors">
              ← Dashboard
            </a>
            <h1 className="font-display text-3xl font-normal tracking-tight mt-3 mb-1">
              Edit job
            </h1>
            <p className="text-text-muted text-sm">
              {job.title} · <span className="text-accent">{agency.name}</span>
            </p>
          </div>
          <AgencyJobEditForm job={job} agencyId={agency.id} locale={locale} />
        </div>
      </div>
    </>
  );
}
