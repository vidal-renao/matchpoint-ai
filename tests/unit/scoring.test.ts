import { describe, expect, it } from 'vitest';
import {
  computeOverallScore,
  isHighScore,
  matchAnalysisSchema,
  recommendationFor,
} from '@/lib/matching/scoring';

describe('computeOverallScore', () => {
  it('applies the documented weights 40/30/15/15', () => {
    const overall = computeOverallScore({ hard_skills: 100, experience: 0, culture: 0, logistics: 0 });
    expect(overall).toBe(40);
    expect(
      computeOverallScore({ hard_skills: 80, experience: 70, culture: 60, logistics: 50 })
    ).toBe(Math.round(80 * 0.4 + 70 * 0.3 + 60 * 0.15 + 50 * 0.15));
  });

  it('returns 0 and 100 at the bounds', () => {
    expect(computeOverallScore({ hard_skills: 0, experience: 0, culture: 0, logistics: 0 })).toBe(0);
    expect(computeOverallScore({ hard_skills: 100, experience: 100, culture: 100, logistics: 100 })).toBe(100);
  });
});

describe('recommendationFor', () => {
  it.each([
    [100, 'strong_match'],
    [80, 'strong_match'],
    [79, 'good_match'],
    [65, 'good_match'],
    [64, 'partial_match'],
    [45, 'partial_match'],
    [44, 'poor_match'],
    [0, 'poor_match'],
  ])('maps %i to %s', (score, expected) => {
    expect(recommendationFor(score)).toBe(expected);
  });
});

describe('isHighScore', () => {
  it('flags 90 and above only', () => {
    expect(isHighScore(90)).toBe(true);
    expect(isHighScore(89)).toBe(false);
  });
});

describe('matchAnalysisSchema', () => {
  const valid = {
    hard_skills: { score: 88.4, reasoning: 'TypeScript and React match.' },
    experience: { score: 70, reasoning: 'Six years.' },
    culture: { score: 55, reasoning: 'Unknown.' },
    logistics: { score: 120, reasoning: 'Remote-friendly.' },
    ai_verdict: 'Good fit.',
    strengths: ['a', 'b', 'c', 'd', 'e', 'f'],
    gaps: ['x'],
  };

  it('rounds and clamps dimension scores into 0–100', () => {
    const parsed = matchAnalysisSchema.parse(valid);
    expect(parsed.hard_skills.score).toBe(88);
    expect(parsed.logistics.score).toBe(100);
  });

  it('caps strengths at five items', () => {
    expect(matchAnalysisSchema.parse(valid).strengths).toHaveLength(5);
  });

  it('degrades malformed reasoning and lists instead of failing the whole match', () => {
    const parsed = matchAnalysisSchema.parse({ ...valid, gaps: 'not-an-array', culture: { score: 40, reasoning: 42 } });
    expect(parsed.gaps).toEqual([]);
    expect(parsed.culture.reasoning).toBe('');
  });

  it('rejects a response without a verdict', () => {
    const { ai_verdict: _omit, ...rest } = valid;
    expect(matchAnalysisSchema.safeParse(rest).success).toBe(false);
  });
});
