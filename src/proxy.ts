import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { APP_DB_SCHEMA } from '@/lib/supabase/config';

// Next.js 16 renamed `middleware` to `proxy` (src/middleware.ts → src/proxy.ts).
// Responsibilities: refresh the Supabase session cookie and gate protected routes.
// Route handlers and Server Actions still enforce their own authorisation.

const LOCALES = ['es', 'en', 'de', 'it'];
const PROTECTED_SEGMENTS = ['/upload', '/profile', '/matches', '/applications', '/admin', '/agency'];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const response = NextResponse.next({ request });

  const segments = pathname.split('/');
  const locale = LOCALES.includes(segments[1]) ? segments[1] : 'es';
  const pathWithoutLocale = '/' + segments.slice(2).join('/');

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: APP_DB_SCHEMA },
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  const isProtected = PROTECTED_SEGMENTS.some((s) => pathWithoutLocale.startsWith(s));
  if (isProtected && !user) {
    const loginUrl = new URL(`/${locale}/login`, request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const isAuthPage = pathWithoutLocale === '/login' || pathWithoutLocale === '/signup';
  if (isAuthPage && user) {
    return NextResponse.redirect(new URL(`/${locale}/matches`, request.url));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api).*)'],
};
