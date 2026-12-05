'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { signInSchema, signUpSchema } from '@/lib/validations/auth';
import { safeRedirectPath } from '@/lib/security/redirect';

const SUPPORTED = ['es', 'en', 'de', 'it'] as const;

function localeOf(raw: FormDataEntryValue | null): string {
  const value = typeof raw === 'string' ? raw : '';
  return (SUPPORTED as readonly string[]).includes(value) ? value : 'es';
}

export async function signIn(formData: FormData): Promise<{ error: string } | void> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) return { error: 'Enter a valid email and password.' };

  const locale = localeOf(formData.get('locale'));
  const next = safeRedirectPath(formData.get('next') as string | null, `/${locale}/matches`);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: 'Invalid email or password.' };

  redirect(next);
}

export async function signUp(formData: FormData): Promise<{ error: string } | void> {
  const parsed = signUpSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid sign-up data.' };
  }

  const locale = localeOf(formData.get('locale'));

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp(parsed.data);
  if (error) return { error: error.message };

  redirect(`/${locale}/upload`);
}

export async function signOut(locale = 'es'): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${localeOf(locale)}/login`);
}

/** Session user, or null. Safe to call from any server component. */
export async function getUser() {
  return getSessionUser();
}
