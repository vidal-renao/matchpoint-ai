// ============================================================================
// MatchPoint AI — Application pipeline schemas (Zod)
// src/lib/validations/application.ts
// ============================================================================

import { z } from 'zod';
import { uuidSchema } from './common';

export const APPLICATION_STAGES = [
  'applied',
  'shortlisted',
  'filter_passed',
  'interview_passed',
  'offer_sent',
  'hired',
  'rejected',
] as const;

export const applicationStageSchema = z.enum(APPLICATION_STAGES);

export const updateStageSchema = z.object({
  applicationId: uuidSchema,
  stage: applicationStageSchema,
  notes: z.string().trim().max(2000).optional(),
});
