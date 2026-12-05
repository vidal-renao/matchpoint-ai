// ============================================================================
// MatchPoint AI — Shared validation primitives (Zod)
// src/lib/validations/common.ts
// ============================================================================

import { z } from 'zod';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z
  .string()
  .regex(UUID_RE, 'Invalid identifier');

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email('Invalid email address')
  .transform((e) => e.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters');

/** Free text with a length cap; empty strings become undefined. */
export function boundedText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s.length === 0 ? undefined : s));
}

/** Returns a copy of `term` that is safe to embed in a PostgREST .or() filter. */
export function sanitizeSearchTerm(term: string | undefined | null): string {
  if (!term) return '';
  return term
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}\s.@+-]/gu, '')
    .trim();
}
