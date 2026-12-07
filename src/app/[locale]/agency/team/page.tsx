import { Header } from '@/components/layout/Header';
import { requireAgency, getTeamMembers } from '@/lib/actions/agency';
import { AgencyTeamManager } from '@/components/agency/AgencyTeamManager';
import type { Locale } from '@/lib/i18n';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Team — MatchPoint AI',
  robots: { index: false, follow: false },
};

interface Props { params: Promise<{ locale: string }> }

export default async function AgencyTeamPage({ params }: Props) {
  const { locale: raw } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const agency = await requireAgency(locale);
  const { members, invitations } = await getTeamMembers(agency.id);

  return (
    <>
      <Header locale={locale} section="agency" />
      <div className="relative min-h-screen bg-base text-text font-body antialiased">
        <div className="ambient-glow" />
        <div className="max-w-[700px] mx-auto px-6 pt-28 pb-20">
          <div className="mb-8">
            <a href={`/${locale}/agency`} className="text-xs text-text-dim hover:text-text-muted transition-colors">
              ← Dashboard
            </a>
            <h1 className="font-display text-3xl font-normal tracking-tight mt-3 mb-1">Team</h1>
            <p className="text-text-muted text-sm">
              Invite recruiters and viewers to collaborate in your workspace.
            </p>
          </div>
          <AgencyTeamManager
            agency={agency}
            members={members}
            invitations={invitations}
            locale={locale}
          />
        </div>
      </div>
    </>
  );
}
