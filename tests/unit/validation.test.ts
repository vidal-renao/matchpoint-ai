import { describe, expect, it } from 'vitest';
import { profileUpdateSchema } from '@/lib/validations/candidate';
import { createAgencySchema, postJobSchema } from '@/lib/validations/agency';
import { signUpSchema } from '@/lib/validations/auth';
import { sanitizeSearchTerm, uuidSchema } from '@/lib/validations/common';
import { updateStageSchema } from '@/lib/validations/application';
import { mapWithConcurrency } from '@/lib/concurrency';

describe('profileUpdateSchema (write whitelist)', () => {
  it('accepts editable profile fields', () => {
    expect(profileUpdateSchema.safeParse({ full_name: 'Ana Test', skills: ['SQL'], years_of_experience: 4 }).success).toBe(true);
  });

  it('rejects fields the candidate must never write', () => {
    for (const field of ['user_id', 'tags', 'processing_status', 'deleted_at', 'source']) {
      expect(profileUpdateSchema.safeParse({ [field]: 'x' }).success, field).toBe(false);
    }
  });

  it('rejects out-of-range years and oversized text', () => {
    expect(profileUpdateSchema.safeParse({ years_of_experience: 200 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ location: 'x'.repeat(500) }).success).toBe(false);
  });
});

describe('postJobSchema', () => {
  const job = {
    title: 'Backend Engineer',
    company: 'Acme AG',
    location: 'Basel, BS',
    remote_policy: 'hybrid',
    description: 'Build and operate APIs for our clients in Switzerland.',
    required_skills: ['technology', 'TypeScript'],
    experience_years: 3,
    salary_min: 90000,
    salary_max: 120000,
    salary_currency: 'CHF',
    sector: 'technology',
  };

  it('accepts a valid posting and defaults the salary period', () => {
    const r = postJobSchema.parse(job);
    expect(r.salary_period).toBe('annual');
  });

  it('rejects an inverted salary range', () => {
    expect(postJobSchema.safeParse({ ...job, salary_min: 100, salary_max: 50 }).success).toBe(false);
  });

  it('rejects an unknown sector or currency', () => {
    expect(postJobSchema.safeParse({ ...job, sector: 'crypto' }).success).toBe(false);
    expect(postJobSchema.safeParse({ ...job, salary_currency: 'BTC' }).success).toBe(false);
  });
});

describe('createAgencySchema', () => {
  it('requires https for the website', () => {
    expect(createAgencySchema.safeParse({ name: 'Talent AG', website: 'http://x.ch', description: '' }).success).toBe(false);
    expect(createAgencySchema.safeParse({ name: 'Talent AG', website: 'https://x.ch', description: '' }).success).toBe(true);
  });

  it('treats an empty website as null', () => {
    expect(createAgencySchema.parse({ name: 'Talent AG', website: '', description: '' }).website).toBeNull();
  });
});

describe('auth and identifiers', () => {
  it('enforces an 8–72 character password', () => {
    expect(signUpSchema.safeParse({ email: 'a@b.ch', password: 'short' }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: 'a@b.ch', password: 'long-enough-pw' }).success).toBe(true);
  });

  it('accepts only UUID-shaped identifiers', () => {
    expect(uuidSchema.safeParse('b1000001-0000-4000-a000-000000000001').success).toBe(true);
    expect(uuidSchema.safeParse("1' or '1'='1").success).toBe(false);
  });

  it('validates the stage update payload', () => {
    const id = 'b1000001-0000-4000-a000-000000000001';
    expect(updateStageSchema.safeParse({ applicationId: id, stage: 'offer_sent' }).success).toBe(true);
    expect(updateStageSchema.safeParse({ applicationId: id, stage: 'deleted' }).success).toBe(false);
  });
});

describe('sanitizeSearchTerm', () => {
  it('strips PostgREST filter metacharacters', () => {
    expect(sanitizeSearchTerm('dev,id.eq.1)(x')).toBe('dev' + 'id.eq.1' + 'x');
    expect(sanitizeSearchTerm('a%b*c')).toBe('abc');
  });

  it('keeps letters, digits, spaces and common punctuation', () => {
    expect(sanitizeSearchTerm('Zürich Software-Engineer')).toBe('Zürich Software-Engineer');
  });

  it('caps length', () => {
    expect(sanitizeSearchTerm('a'.repeat(300))).toHaveLength(80);
  });
});

describe('mapWithConcurrency', () => {
  it('never runs more than the limit at once and keeps order', async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 10;
    });
    expect(peak).toBeLessThanOrEqual(3);
    expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
  });

  it('propagates rejections to the caller', async () => {
    await expect(
      mapWithConcurrency([1, 2], 2, async (n) => {
        if (n === 2) throw new Error('boom');
        return n;
      })
    ).rejects.toThrow('boom');
  });
});
