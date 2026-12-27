import type { Metadata } from 'next';
import './globals.css';
import { APP_NAME, APP_VERSION, COPYRIGHT_OWNER } from '@/lib/version';

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'AI-powered talent matching — find your perfect role',
  generator: `${APP_NAME} v${APP_VERSION} · ${COPYRIGHT_OWNER}`,
  applicationName: APP_NAME,
  authors: [{ name: COPYRIGHT_OWNER }],
  keywords: ['recruitment', 'AI matching', 'jobs', 'talent', 'CV scoring', 'MatchPoint'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,300&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-base text-text font-body antialiased">
        {children}
      </body>
    </html>
  );
}
