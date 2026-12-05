// ============================================================================
// MatchPoint AI — Candidate schemas (Zod, single source of truth)
// src/lib/validations/candidate.ts
// ============================================================================

import { z } from 'zod';
import { boundedText, emailSchema } from './common';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Extraction output from Claude: lenient on optional fields, strict on shape. */
export const basicExtractionSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  email: z
    .string()
    .nullish()
    .transform((v) => {
      const t = v?.trim().toLowerCase() ?? '';
      return t.length > 0 && t.length <= 254 && EMAIL_RE.test(t) ? t : null;
    }),
  phone: z
    .string()
    .nullish()
    .transform((v) => {
      const t = v?.trim() ?? '';
      return t.length > 0 && t.length <= 40 ? t : null;
    }),
  top_skills: z
    .array(z.string().trim().min(1).max(60))
    .transform((a) => a.slice(0, 3))
    .refine((a) => a.length === 3, 'Expected exactly 3 skills'),
  raw_confidence: z.number().min(0).max(1).catch(0),
});

export type BasicExtraction = z.infer<typeof basicExtractionSchema>;

const experienceSchema = z.object({
  title: z.string().trim().max(160),
  company: z.string().trim().max(160),
  start_date: z.string().trim().max(40),
  end_date: z.string().trim().max(40).nullish(),
  description: z.string().trim().max(2000).optional(),
  highlights: z.array(z.string().trim().max(300)).max(20).optional(),
});

const educationSchema = z.object({
  degree: z.string().trim().max(200),
  institution: z.string().trim().max(200),
  year: z.string().trim().max(20).optional(),
});

const languageSchema = z.object({
  language: z.string().trim().max(60),
  level: z.string().trim().max(60),
});

/** Unknown keys are stripped (Zod default), so only these fields are stored. */
export const cvStructuredSchema = z.object({
  experience: z.array(experienceSchema).max(30).optional(),
  education: z.array(educationSchema).max(20).optional(),
  languages: z.array(languageSchema).max(20).optional(),
  certifications: z.array(z.string().trim().max(200)).max(40).optional(),
  summary: z.string().trim().max(1500).optional(),
});

export type CvStructuredInput = z.infer<typeof cvStructuredSchema>;

/** Fields a candidate may edit about themselves. Nothing else is writable. */
export const profileUpdateSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120).optional(),
    email: emailSchema.optional(),
    phone: boundedText(40).optional(),
    location: boundedText(120).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    years_of_experience: z.number().int().min(0).max(60).nullable().optional(),
    seniority_level: boundedText(40).nullish(),
    cv_structured: cvStructuredSchema.optional(),
  })
  .strict();

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

/** Output of the free-text enhancement prompt. */
export const enhancedProfileSchema = cvStructuredSchema;
