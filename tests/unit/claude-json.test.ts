import { describe, expect, it } from 'vitest';
import { extractJsonObject } from '@/lib/ai/claude';
import { basicExtractionSchema } from '@/lib/validations/candidate';

describe('extractJsonObject', () => {
  it('parses plain JSON', () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
  });

  it('tolerates code fences and surrounding prose', () => {
    expect(extractJsonObject('Here you go:\n```json\n{"a":"b"}\n```')).toEqual({ a: 'b' });
  });

  it('throws when there is no object', () => {
    expect(() => extractJsonObject('no json here')).toThrow();
  });
});

describe('basicExtractionSchema', () => {
  const base = { full_name: 'Ana Test', email: 'ana@example.com', phone: '+41 79 000 00 00', top_skills: ['a', 'b', 'c'], raw_confidence: 0.9 };

  it('accepts a well-formed extraction', () => {
    const r = basicExtractionSchema.parse(base);
    expect(r.email).toBe('ana@example.com');
    expect(r.top_skills).toEqual(['a', 'b', 'c']);
  });

  it('normalises an invalid e-mail to null instead of storing it', () => {
    expect(basicExtractionSchema.parse({ ...base, email: 'not-an-email' }).email).toBeNull();
  });

  it('lower-cases a valid e-mail', () => {
    expect(basicExtractionSchema.parse({ ...base, email: 'Ana@Example.COM' }).email).toBe('ana@example.com');
  });

  it('keeps the first three skills when the model returns more', () => {
    const r = basicExtractionSchema.parse({ ...base, top_skills: ['a', 'b', 'c', 'd'] });
    expect(r.top_skills).toEqual(['a', 'b', 'c']);
  });

  it('rejects fewer than three skills', () => {
    expect(basicExtractionSchema.safeParse({ ...base, top_skills: ['a', 'b'] }).success).toBe(false);
  });

  it('rejects an empty name', () => {
    expect(basicExtractionSchema.safeParse({ ...base, full_name: '   ' }).success).toBe(false);
  });
});
