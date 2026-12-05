// ============================================================================
// MatchPoint AI — Agency & job posting schemas (Zod)
// src/lib/validations/agency.ts
// ============================================================================

import { z } from 'zod';
import { SECTORS } from '@/lib/constants/jobs';

const SECTOR_KEYS = SECTORS.map((s) => s.key) as [string, ...string[]];

export const createAgencySchema = z.object({
  name: z.string().trim().min(2).max(120),
  website: z
    .string()
    .trim()
    .max(255)
    .transform((v) => (v.length === 0 ? null : v))
    .refine((v) => v === null || /^https:\/\/[^\s]+$/i.test(v), 'Website must be an https URL')
    .nullable(),
  description: z
    .string()
    .trim()
    .max(1000)
    .transform((v) => (v.length === 0 ? null : v)),
});

export type CreateAgencyInput = z.infer<typeof createAgencySchema>;

export const postJobSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    company: z.string().trim().min(2).max(120),
    location: z.string().trim().min(2).max(120),
    remote_policy: z.enum(['onsite', 'hybrid', 'remote', 'flexible']),
    description: z.string().trim().min(20).max(8000),
    required_skills: z.array(z.string().trim().min(1).max(60)).max(25),
    experience_years: z.number().int().min(0).max(40).nullable(),
    salary_min: z.number().int().min(0).max(10_000_000).nullable(),
    salary_max: z.number().int().min(0).max(10_000_000).nullable(),
    salary_currency: z.enum(['CHF', 'EUR', 'USD', 'GBP']),
    salary_period: z.enum(['hourly', 'daily', 'weekly', 'monthly', 'annual']).default('annual'),
    sector: z.enum(SECTOR_KEYS),
  })
  .refine(
    (p) => p.salary_min === null || p.salary_max === null || p.salary_max >= p.salary_min,
    { message: 'salary_max must be greater than or equal to salary_min', path: ['salary_max'] }
  );

export type PostJobInput = z.infer<typeof postJobSchema>;
