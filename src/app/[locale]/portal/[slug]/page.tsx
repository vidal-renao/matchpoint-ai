import { notFound } from 'next/navigation';
import { getAgencyBySlug, getPublicAgencyJobs } from '@/lib/actions/agency';
import { AgencyPortal } from '@/components/agency/AgencyPortal';
import type { Metadata } from 'next';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const agency = await getAgencyBySlug(slug);
  if (!agency) return { title: 'Not Found' };

  return {
    title: `${agency.name} — Open Positions`,
    description: agency.description ?? `Browse open roles at ${agency.name}, powered by MatchPoint AI.`,
    openGraph: {
      title: `${agency.name} — Open Positions`,
      description: agency.description ?? `Find your next role at ${agency.name}.`,
      type: 'website',
    },
    robots: { index: true, follow: true },
  };
}

export default async function AgencyPortalPage({ params }: Props) {
  const { locale: raw, slug } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es');

  const agency = await getAgencyBySlug(slug);
  if (!agency) notFound();

  const jobs = await getPublicAgencyJobs(agency.id);
  const activeJobs = jobs.filter((j) => j.status === 'active');

  return (
    <AgencyPortal agency={agency} jobs={activeJobs} locale={locale} />
  );
}
