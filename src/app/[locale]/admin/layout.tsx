import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth/admin';
import { getSessionUser } from '@/lib/auth/session';
import type { Locale } from '@/lib/i18n';

interface Props {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

// Fail-closed: only accounts on ADMIN_EMAILS get through. An empty allow-list denies everyone.
export default async function AdminLayout({ children, params }: Props) {
  const { locale: raw } = await params;
  const locale = (['en', 'es', 'de', 'it'].includes(raw) ? raw : 'es') as Locale;

  const user = await getSessionUser();
  if (!user) redirect(`/${locale}/login?next=/${locale}/admin`);

  const admin = await getAdminUser();
  if (!admin) redirect(`/${locale}/matches`);

  return <>{children}</>;
}
