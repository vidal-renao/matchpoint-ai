// ============================================================================
// Profile Page — Server Component
// Route: /[locale]/(candidate)/profile
// Auth: the candidate is resolved from the session only (no id parameter).
// ============================================================================

import { getCurrentCandidate } from '@/lib/actions/candidates';
import { getSessionUser } from '@/lib/auth/session';
import { getTranslations, type Locale } from '@/lib/i18n';
import { ProfileClient } from '@/components/candidates/ProfileClient';
import { Header } from '@/components/layout/Header';

interface ProfilePageProps {
  params: Promise<{ locale: string }>;
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  const { locale: raw } = await params;
  const locale = ((['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es')) as Locale;
  const t = getTranslations(locale);

  const user = await getSessionUser();
  const candidate = user ? await getCurrentCandidate() : null;

  if (!candidate) {
    return (
      <>
        <Header locale={locale} />
        <ErrorPage message={t('common.noData')} back={`/${locale}/upload`} />
      </>
    );
  }

  return (
    <>
      <Header locale={locale} />
      <ProfileClient candidate={candidate} locale={locale} />
    </>
  );
}

function ErrorPage({ message, back }: { message: string; back: string }) {
  return (
    <div className="min-h-screen bg-base flex flex-col items-center justify-center gap-4 text-center px-4">
      <p className="text-text-muted">{message}</p>
      <a href={back} className="text-sm text-accent hover:underline">← Upload CV</a>
    </div>
  );
}
