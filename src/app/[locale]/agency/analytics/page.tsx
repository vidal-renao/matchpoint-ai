import { Header } from '@/components/layout/Header';
import { requireAgency } from '@/lib/actions/agency';
import { getAgencyAnalytics } from '@/lib/actions/analytics';
import { AgencyAnalytics } from '@/components/agency/AgencyAnalytics';
import type { Locale } from '@/lib/i18n';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Analytics — MatchPoint AI',
  robots: { index: false, follow: false },
};

interface Props { params: Promise<{ locale: string }> }

export default async function AgencyAnalyticsPage({ params }: Props) {
  const { locale: raw } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const agency = await requireAgency(locale);
  const analytics = await getAgencyAnalytics(agency.id);

  return (
    <>
      <Header locale={locale} section="agency" />
      <div className="relative min-h-screen bg-base text-text font-body antialiased">
        <div className="ambient-glow" />
        <AgencyAnalytics agency={agency} data={analytics} locale={locale} />
      </div>
    </>
  );
}
