// EARS-VAL-001 / EARS-VAL-002 — schema contracts with synthetic fixtures.
import { describe, expect, it } from 'vitest';
import fixtures from '../fixtures/synthetic-candidates.json';
import {
  basicExtractionSchema,
  cvStructuredSchema,
  enhancedProfileSchema,
  profileUpdateSchema,
} from '@/lib/validations/candidate';
import { updateStageSchema } from '@/lib/validations/application';
import { sanitizeSearchTerm } from '@/lib/validations/common';

const ID = 'b1000001-0000-4000-a000-000000000001';

describe('EARS-VAL-001 basicExtractionSchema (Claude extraction output)', () => {
  it('normalises email and phone and keeps the first three skills', () => {
    const r = basicExtractionSchema.parse(fixtures.extraction_valid);
    expect(r.email).toBe('ana.muster@example.test');
    expect(r.phone).toBe('+41 00 000 00 00');
    expect(r.top_skills).toEqual(['SQL', 'Python', 'Data Modelling']);
  });

  it('rejects fewer than three skills', () => {
    expect(basicExtractionSchema.safeParse(fixtures.extraction_two_skills).success).toBe(false);
  });

  it('nulls an invalid email and an empty phone, and clamps confidence', () => {
    const r = basicExtractionSchema.parse(fixtures.extraction_bad_email);
    expect(r.email).toBeNull();
    expect(r.phone).toBeNull();
    expect(r.raw_confidence).toBe(0);
  });

  it('rejects a missing name', () => {
    const { full_name: _omit, ...rest } = fixtures.extraction_valid;
    expect(basicExtractionSchema.safeParse(rest).success).toBe(false);
  });
});

describe('EARS-VAL-001 cvStructuredSchema', () => {
  it('accepts a valid structure and strips unknown keys', () => {
    const r = cvStructuredSchema.parse(fixtures.cv_structured_valid);
    expect(r).not.toHaveProperty('unknown_key');
    expect(r.experience?.[0]?.title).toBe('Data Analyst');
  });

  it('rejects more than 30 experience entries', () => {
    const exp = Array.from({ length: 31 }, () => ({ title: 'T', company: 'C', start_date: '2020' }));
    expect(cvStructuredSchema.safeParse({ experience: exp }).success).toBe(false);
  });

  it('rejects an oversized summary', () => {
    expect(cvStructuredSchema.safeParse({ summary: 'x'.repeat(1501) }).success).toBe(false);
  });

  it('enhancedProfileSchema shares the same contract', () => {
    expect(enhancedProfileSchema).toBe(cvStructuredSchema);
  });
});

describe('EARS-VAL-001 profileUpdateSchema boundaries', () => {
  it('rejects a single-character name', () => {
    expect(profileUpdateSchema.safeParse({ full_name: 'A' }).success).toBe(false);
  });

  it('normalises the email to lower case', () => {
    const r = profileUpdateSchema.parse({ email: 'Ana@Example.TEST' });
    expect(r.email).toBe('ana@example.test');
  });

  it('accepts null years_of_experience and rejects fractional years', () => {
    expect(profileUpdateSchema.safeParse({ years_of_experience: null }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ years_of_experience: 2.5 }).success).toBe(false);
  });

  it('rejects more than 40 skills', () => {
    const skills = Array.from({ length: 41 }, (_, i) => `s${i}`);
    expect(profileUpdateSchema.safeParse({ skills }).success).toBe(false);
  });

  it('rejects a nested cv_structured with an unknown-typed field', () => {
    expect(profileUpdateSchema.safeParse({ cv_structured: { experience: 'nope' } }).success).toBe(false);
  });
});

describe('EARS-VAL-001 updateStageSchema', () => {
  it('rejects a non-UUID application id', () => {
    expect(updateStageSchema.safeParse({ applicationId: 'abc', stage: 'offer_sent' }).success).toBe(false);
  });

  it('rejects an unknown stage value', () => {
    expect(updateStageSchema.safeParse({ applicationId: ID, stage: 'hired_forever' }).success).toBe(false);
  });
});

describe('EARS-VAL-002 sanitizeSearchTerm', () => {
  it('removes characters that could alter a PostgREST filter', () => {
    expect(sanitizeSearchTerm("x') or (1=1 --")).not.toMatch(/[()'=]/);
  });

  it('returns an empty string for null, undefined or empty input', () => {
    expect(sanitizeSearchTerm(null)).toBe('');
    expect(sanitizeSearchTerm(undefined)).toBe('');
    expect(sanitizeSearchTerm('')).toBe('');
  });

  it('keeps unicode letters', () => {
    expect(sanitizeSearchTerm('Genève')).toBe('Genève');
  });
});
