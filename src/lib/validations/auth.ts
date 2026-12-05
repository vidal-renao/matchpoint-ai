// ============================================================================
// MatchPoint AI — Auth form schemas (Zod)
// src/lib/validations/auth.ts
// ============================================================================

import { z } from 'zod';
import { emailSchema, passwordSchema } from './common';

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});
