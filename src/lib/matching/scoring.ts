// ============================================================================
// MatchPoint AI — Deterministic scoring rules (pure, no I/O)
// src/lib/matching/scoring.ts
//
// The overall score is computed here from the four dimensions, not taken from
// the model, so the weighting documented in the README is what is stored.
// ============================================================================

import { z } from 'zod';
import type { MatchRecommendation } from '@/types/database';

export const DIMENSION_WEIGHTS = {
  hard_skills: 0.4,
  experience: 0.3,
  culture: 0.15,
  logistics: 0.15,
} as const;

export type DimensionKey = keyof typeof DIMENSION_WEIGHTS;

export const HIGH_SCORE_THRESHOLD = 90;

const clampScore = (n: number): number => Math.min(100, Math.max(0, Math.round(n)));

const dimensionSchema = z.object({
  score: z.number().transform(clampScore),
  reasoning: z.string().trim().max(600).catch(''),
});

/** Model output for one candidate↔job pair. Invalid arrays degrade to []. */
export const matchAnalysisSchema = z.object({
  hard_skills: dimensionSchema,
  experience: dimensionSchema,
  culture: dimensionSchema,
  logistics: dimensionSchema,
  ai_verdict: z.string().trim().min(1).max(800),
  strengths: z.array(z.string().trim().min(1).max(200)).catch([]).transform((a) => a.slice(0, 5)),
  gaps: z.array(z.string().trim().min(1).max(200)).catch([]).transform((a) => a.slice(0, 5)),
});

export type MatchAnalysis = z.infer<typeof matchAnalysisSchema>;

export function computeOverallScore(scores: Record<DimensionKey, number>): number {
  const weighted = (Object.keys(DIMENSION_WEIGHTS) as DimensionKey[]).reduce(
    (sum, key) => sum + scores[key] * DIMENSION_WEIGHTS[key],
    0
  );
  return clampScore(weighted);
}

export function recommendationFor(overall: number): MatchRecommendation {
  if (overall >= 80) return 'strong_match';
  if (overall >= 65) return 'good_match';
  if (overall >= 45) return 'partial_match';
  return 'poor_match';
}

export function isHighScore(overall: number): boolean {
  return overall >= HIGH_SCORE_THRESHOLD;
}
