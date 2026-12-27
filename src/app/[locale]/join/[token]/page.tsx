import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { acceptInvitation } from '@/lib/actions/agency';
import { Header } from '@/components/layout/Header';
import type { Locale } from '@/lib/i18n';

interface Props {
  params: Promise<{ locale: string; token: string }>;
}

export default async function JoinPage({ params }: Props) {
  const { locale: raw, token } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/login?next=/${locale}/join/${token}`);
  }

  const result = await acceptInvitation(token);

  if (result.success) {
    redirect(`/${locale}/agency`);
  }

  return (
    <>
      <Header locale={locale} />
      <div className="relative min-h-screen bg-base text-text font-body antialiased flex items-center justify-center px-6">
        <div className="ambient-glow" />
        <div className="glass rounded-2xl p-10 max-w-[420px] w-full text-center">
          <div className="text-4xl mb-4">⚠️</div>
          <h1 className="font-display text-2xl font-normal tracking-tight mb-3">
            Invitation unavailable
          </h1>
          <p className="text-text-muted text-sm leading-relaxed mb-6">
            {result.error ?? 'This invitation link is invalid or has expired.'}
          </p>
          <a
            href={`/${locale}`}
            className="inline-block px-6 py-2.5 rounded-xl border border-border-subtle text-text-muted text-sm hover:text-text hover:bg-surface-raised transition-all"
          >
            Go to homepage
          </a>
        </div>
      </div>
    </>
  );
}
