import { Header } from '@/components/layout/Header';
import { requireAgency } from '@/lib/actions/agency';
import { AgencyBilling } from '@/components/agency/AgencyBilling';
import type { Locale } from '@/lib/i18n';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Billing — MatchPoint AI',
  robots: { index: false, follow: false },
};

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ success?: string; canceled?: string }>;
}

export default async function AgencyBillingPage({ params, searchParams }: Props) {
  const { locale: raw } = await params;
  const { success, canceled } = await searchParams;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const agency = await requireAgency(locale);

  return (
    <>
      <Header locale={locale} section="agency" />
      <div className="relative min-h-screen bg-base text-text font-body antialiased">
        <div className="ambient-glow" />
        <div className="max-w-[800px] mx-auto px-6 pt-28 pb-20">
          <div className="mb-8">
            <a href={`/${locale}/agency`} className="text-xs text-text-dim hover:text-text-muted transition-colors">
              ← Dashboard
            </a>
            <h1 className="font-display text-3xl font-normal tracking-tight mt-3 mb-1">
              Billing & Plans
            </h1>
            <p className="text-text-muted text-sm">
              Manage your subscription and unlock more features.
            </p>
          </div>

          {success && (
            <div className="mb-6 text-sm text-success px-4 py-3 rounded-xl border border-success/20 bg-success/8">
              Payment successful. Your plan has been activated.
            </div>
          )}
          {canceled && (
            <div className="mb-6 text-sm text-text-muted px-4 py-3 rounded-xl border border-border-subtle bg-surface">
              Payment canceled. Your plan was not changed.
            </div>
          )}

          <AgencyBilling agency={agency} locale={locale} />
        </div>
      </div>
    </>
  );
}
